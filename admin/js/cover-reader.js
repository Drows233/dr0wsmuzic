/* dr0ws admin — read cover art embedded inside audio files (no dependencies)
   Supports: MP3 (ID3v2.2/2.3/2.4 APIC/PIC), FLAC (PICTURE block or Vorbis comment),
   MP4/M4A (covr atom), OGG / Opus (METADATA_BLOCK_PICTURE comment).
   Never throws to the caller: always resolves to a result object. */
(function (global) {
  'use strict';

  const NS = (global.Dr0wsAdmin = global.Dr0wsAdmin || {});
  const MAX_COVER_BYTES = 8 * 1024 * 1024;

  /* ------------------------------------------------------------------------
     Byte helpers
     ------------------------------------------------------------------------ */

  const u16 = (b, o) => (b[o] << 8) | b[o + 1];
  const u24 = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
  const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  const syncsafe = (b, o) =>
    ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);

  function ascii(bytes, start, end) {
    let out = '';
    const stop = Math.min(bytes.length, end);
    for (let i = Math.max(0, start); i < stop; i += 1) out += String.fromCharCode(bytes[i]);
    return out;
  }

  function utf8(bytes, start, end) {
    const slice = bytes.subarray(Math.max(0, start), Math.min(bytes.length, end));
    try {
      return new TextDecoder('utf-8').decode(slice);
    } catch (_err) {
      let out = '';
      for (let i = 0; i < slice.length; i += 1) out += String.fromCharCode(slice[i]);
      return out;
    }
  }

  function base64ToBytes(str) {
    try {
      const clean = String(str || '').replace(/\s+/g, '');
      if (!clean) return null;
      const bin = atob(clean);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
      return out;
    } catch (_err) {
      return null;
    }
  }

  function sniffImage(bytes) {
    if (!bytes || bytes.length < 12) return null;
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { mime: 'image/jpeg', ext: 'jpg', label: 'JPG' };
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return { mime: 'image/png', ext: 'png', label: 'PNG' };
    }
    if (ascii(bytes, 0, 4) === 'GIF8') {
      return { mime: 'image/gif', ext: 'gif', label: 'GIF' };
    }
    if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') {
      return { mime: 'image/webp', ext: 'webp', label: 'WebP' };
    }
    if (ascii(bytes, 4, 8) === 'ftyp') {
      const brand = ascii(bytes, 8, 12).toLowerCase();
      if (brand === 'avif' || brand === 'avis') return { mime: 'image/avif', ext: 'avif', label: 'AVIF' };
    }
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return { mime: 'image/bmp', ext: '', label: 'BMP' };
    }
    return null;
  }

  function sniffFromMime(mime) {
    const m = String(mime || '').toLowerCase();
    if (m.includes('png')) return { mime: 'image/png', ext: 'png', label: 'PNG' };
    if (m.includes('jpeg') || m.includes('jpg')) return { mime: 'image/jpeg', ext: 'jpg', label: 'JPG' };
    if (m.includes('webp')) return { mime: 'image/webp', ext: 'webp', label: 'WebP' };
    if (m.includes('gif')) return { mime: 'image/gif', ext: 'gif', label: 'GIF' };
    if (m.includes('avif')) return { mime: 'image/avif', ext: 'avif', label: 'AVIF' };
    if (m.includes('bmp')) return { mime: 'image/bmp', ext: '', label: 'BMP' };
    return null;
  }

  /* ------------------------------------------------------------------------
     MP3 — ID3v2 APIC / PIC frames
     ------------------------------------------------------------------------ */

  function skipTerminated(body, start, wide) {
    let o = start;
    if (wide) {
      while (o + 1 < body.length) {
        if (body[o] === 0 && body[o + 1] === 0) return o + 2;
        o += 2;
      }
      return body.length;
    }
    while (o < body.length && body[o] !== 0) o += 1;
    return Math.min(body.length, o + 1);
  }

  function parsePictureFrame(body, isV2) {
    if (body.length < 8) return null;
    let o = 0;
    const enc = body[o];
    o += 1;
    let mime = '';
    if (isV2) {
      if (o + 3 > body.length) return null;
      const fmt = ascii(body, o, o + 3).toLowerCase();
      o += 3;
      mime = fmt === 'jpg' ? 'image/jpeg' : fmt === 'png' ? 'image/png' : fmt === 'gif' ? 'image/gif' : '';
    } else {
      const end = skipTerminated(body, o, false);
      mime = ascii(body, o, Math.max(o, end - 1)).toLowerCase();
      o = end;
    }
    if (o >= body.length) return null;
    const picType = body[o];
    o += 1;
    o = skipTerminated(body, o, enc === 1 || enc === 2);
    if (o >= body.length) return null;
    return { bytes: body.subarray(o), mime, picType };
  }

  function parseId3v2(bytes) {
    if (bytes.length < 10 || ascii(bytes, 0, 3) !== 'ID3') return null;
    const major = bytes[3];
    if (major < 2 || major > 4) return null;
    const flags = bytes[5];
    const tagSize = syncsafe(bytes, 6);
    const tagEnd = Math.min(bytes.length, 10 + tagSize);
    let pos = 10;
    if (flags & 0x40) {
      if (tagEnd - pos < 4) return null;
      if (major === 4) pos += Math.max(6, syncsafe(bytes, pos));
      else pos += 4 + u32(bytes, pos);
    }

    const found = [];
    while (pos + (major === 2 ? 6 : 10) <= tagEnd) {
      let id;
      let size;
      let headerSize;
      let frameFlags = 0;
      if (major === 2) {
        id = ascii(bytes, pos, pos + 3);
        headerSize = 6;
        size = u24(bytes, pos + 3);
      } else {
        id = ascii(bytes, pos, pos + 4);
        headerSize = 10;
        size = major === 4 ? syncsafe(bytes, pos + 4) : u32(bytes, pos + 4);
        frameFlags = u16(bytes, pos + 8);
        if (major === 4 && size > tagEnd - pos - headerSize) {
          // Some encoders write plain (non-syncsafe) sizes in v2.4 tags.
          const plain = u32(bytes, pos + 4);
          if (plain <= tagEnd - pos - headerSize) size = plain;
        }
      }
      if (!id || id.charCodeAt(0) === 0) break;
      if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
      if (size <= 0 || size > tagEnd - pos - headerSize) {
        if (id === 'APIC' || id === 'PIC') break;
        // Malformed frame size: stop walking rather than read garbage.
        break;
      }
      const bodyStart = pos + headerSize;
      const bodyEnd = bodyStart + size;
      const isPicture = major === 2 ? id === 'PIC' : id === 'APIC';
      // v2.3/2.4 frame format flags: compression (0x0080) / encryption (0x0040) make the body unreadable here.
      const unreadable = major !== 2 && (frameFlags & 0x00c0) !== 0;
      if (isPicture && !unreadable) {
        const parsed = parsePictureFrame(bytes.subarray(bodyStart, bodyEnd), major === 2);
        if (parsed && parsed.bytes.length > 16) found.push(parsed);
      }
      pos = bodyEnd;
    }
    if (!found.length) return null;
    return found.find((entry) => entry.picType === 3) || found[0];
  }

  /* ------------------------------------------------------------------------
     FLAC — PICTURE metadata block + Vorbis comment
     ------------------------------------------------------------------------ */

  function parseFlacPicture(buf) {
    if (!buf || buf.length < 32) return null;
    let o = 0;
    const picType = u32(buf, o);
    o += 4;
    const mimeLen = u32(buf, o);
    o += 4;
    if (mimeLen > 255 || o + mimeLen + 4 > buf.length) return null;
    const mime = ascii(buf, o, o + mimeLen);
    o += mimeLen;
    const descLen = u32(buf, o);
    o += 4;
    if (descLen > buf.length - o) return null;
    o += descLen;
    if (o + 20 > buf.length) return null;
    o += 16; // width, height, depth, colors
    const dataLen = u32(buf, o);
    o += 4;
    if (dataLen < 16 || dataLen > buf.length - o) return null;
    return { bytes: buf.subarray(o, o + dataLen), mime, picType };
  }

  function parseVorbisComments(buf, offset) {
    const out = [];
    let o = offset;
    if (o + 8 > buf.length) return out;
    const vendorLen = u32(buf, o);
    o += 4 + vendorLen;
    if (o + 4 > buf.length) return out;
    const count = u32(buf, o);
    o += 4;
    const limit = Math.min(count, 1024);
    for (let i = 0; i < limit; i += 1) {
      if (o + 4 > buf.length) break;
      const len = u32(buf, o);
      o += 4;
      if (len > buf.length - o) break;
      const entry = utf8(buf, o, o + len);
      o += len;
      const eq = entry.indexOf('=');
      if (eq > 0) out.push({ key: entry.slice(0, eq).trim().toUpperCase(), value: entry.slice(eq + 1) });
    }
    return out;
  }

  function pictureFromComments(comments) {
    for (const entry of comments) {
      if (entry.key !== 'METADATA_BLOCK_PICTURE') continue;
      const raw = base64ToBytes(entry.value);
      const pic = raw && parseFlacPicture(raw);
      if (pic) return pic;
    }
    return null;
  }

  function parseFlac(bytes) {
    if (bytes.length < 8 || ascii(bytes, 0, 4) !== 'fLaC') return null;
    let pos = 4;
    const pictures = [];
    let commentBlock = null;
    let guard = 0;
    while (pos + 4 <= bytes.length && guard < 64) {
      guard += 1;
      const header = bytes[pos];
      const last = (header & 0x80) !== 0;
      const type = header & 0x7f;
      const size = u24(bytes, pos + 1);
      const start = pos + 4;
      if (start + size > bytes.length) break;
      if (type === 6) {
        const pic = parseFlacPicture(bytes.subarray(start, start + size));
        if (pic) pictures.push(pic);
      } else if (type === 4 && !commentBlock) {
        commentBlock = bytes.subarray(start, start + size);
      }
      pos = start + size;
      if (last) break;
    }
    const fromComment = commentBlock ? pictureFromComments(parseVorbisComments(commentBlock, 0)) : null;
    if (fromComment) pictures.push(fromComment);
    if (!pictures.length) return null;
    return pictures.find((entry) => entry.picType === 3) || pictures[0];
  }

  /* ------------------------------------------------------------------------
     MP4 / M4A — covr atom (inside moov > udta > meta > ilst)
     ------------------------------------------------------------------------ */

  function findAscii(bytes, needle, from) {
    const first = needle.charCodeAt(0);
    const last = bytes.length - needle.length;
    for (let i = Math.max(0, from); i <= last; i += 1) {
      if (bytes[i] !== first) continue;
      let hit = true;
      for (let j = 1; j < needle.length; j += 1) {
        if (bytes[i + j] !== needle.charCodeAt(j)) {
          hit = false;
          break;
        }
      }
      if (hit) return i;
    }
    return -1;
  }

  function parseMp4(bytes) {
    let from = 4;
    for (let guard = 0; guard < 8; guard += 1) {
      const idx = findAscii(bytes, 'covr', from);
      if (idx < 0) return null;
      from = idx + 4;
      if (idx < 4) continue;
      const atomStart = idx - 4;
      const size = u32(bytes, atomStart);
      if (size < 16 || atomStart + size > bytes.length) continue;
      const atomEnd = atomStart + size;
      let p = idx + 4;
      while (p + 16 <= atomEnd) {
        const dataSize = u32(bytes, p);
        if (dataSize < 16 || p + dataSize > atomEnd) break;
        if (ascii(bytes, p + 4, p + 8) === 'data') {
          const kind = u32(bytes, p + 8);
          const payload = bytes.subarray(p + 16, p + dataSize);
          if (payload.length > 16) {
            const mime = kind === 14 ? 'image/png' : kind === 13 ? 'image/jpeg' : kind === 27 ? 'image/bmp' : '';
            return { bytes: payload, mime };
          }
        }
        p += dataSize;
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     OGG / Opus — Vorbis comment METADATA_BLOCK_PICTURE
     ------------------------------------------------------------------------ */

  function collectOggPackets(bytes, wanted) {
    const packets = [];
    let pos = 0;
    let current = [];
    let guard = 0;
    while (pos + 27 <= bytes.length && packets.length < wanted && guard < 4096) {
      guard += 1;
      if (ascii(bytes, pos, pos + 4) !== 'OggS') break;
      const segCount = bytes[pos + 26];
      const tableStart = pos + 27;
      if (tableStart + segCount > bytes.length) break;
      let dataPos = tableStart + segCount;
      let pageOk = true;
      for (let i = 0; i < segCount; i += 1) {
        const len = bytes[tableStart + i];
        if (dataPos + len > bytes.length) {
          pageOk = false;
          break;
        }
        for (let j = 0; j < len; j += 1) current.push(bytes[dataPos + j]);
        dataPos += len;
        if (len < 255) {
          packets.push(Uint8Array.from(current));
          current = [];
          if (packets.length >= wanted) break;
        }
      }
      if (!pageOk) break;
      pos = dataPos;
    }
    return packets;
  }

  function parseOgg(bytes) {
    if (bytes.length < 64 || ascii(bytes, 0, 4) !== 'OggS') return null;
    const packets = collectOggPackets(bytes, 3);
    if (packets.length < 2) return null;
    const first = packets[0];
    const comment = packets[1];
    let commentOffset;
    if (ascii(first, 0, 8) === 'OpusHead') {
      if (ascii(comment, 0, 8) !== 'OpusTags') return null;
      commentOffset = 8;
    } else if (first[0] === 1 && ascii(first, 1, 7) === 'vorbis') {
      if (comment.length < 7 || comment[0] !== 3 || ascii(comment, 1, 7) !== 'vorbis') return null;
      commentOffset = 7;
    } else {
      return null;
    }
    return pictureFromComments(parseVorbisComments(comment, commentOffset));
  }

  /* ------------------------------------------------------------------------
     Format detection + entry point
     ------------------------------------------------------------------------ */

  function detectFormat(bytes, file) {
    if (bytes.length >= 3 && ascii(bytes, 0, 3) === 'ID3') return 'mp3';
    if (bytes.length >= 4 && ascii(bytes, 0, 4) === 'fLaC') return 'flac';
    if (bytes.length >= 4 && ascii(bytes, 0, 4) === 'OggS') return 'ogg';
    if (bytes.length >= 12 && ascii(bytes, 4, 8) === 'ftyp') return 'mp4';
    if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return 'mp3';
    const name = String(file && file.name ? file.name : '').toLowerCase();
    const ext = (name.match(/\.([a-z0-9]+)$/) || [])[1] || '';
    const mime = String(file && file.type ? file.type : '').toLowerCase();
    if (ext === 'mp3' || mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
    if (ext === 'flac' || mime.includes('flac')) return 'flac';
    if (ext === 'm4a' || ext === 'mp4' || mime.includes('mp4') || mime.includes('m4a')) return 'mp4';
    if (ext === 'ogg' || ext === 'oga' || ext === 'opus' || mime.includes('ogg') || mime.includes('opus')) return 'ogg';
    if (ext === 'wav' || mime.includes('wav')) return 'wav';
    if (ext === 'webm' || mime.includes('webm')) return 'webm';
    return 'unknown';
  }

  async function extract(file) {
    if (!file || typeof file.arrayBuffer !== 'function') {
      return { ok: false, reason: 'error', message: '无法读取文件内容。' };
    }
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (err) {
      return { ok: false, reason: 'error', message: '无法读取文件内容。' };
    }
    if (!bytes.length) return { ok: false, reason: 'unreadable', message: '' };

    const kind = detectFormat(bytes, file);
    let pic = null;
    try {
      if (kind === 'mp3') pic = parseId3v2(bytes);
      else if (kind === 'flac') pic = parseFlac(bytes);
      else if (kind === 'mp4') pic = parseMp4(bytes);
      else if (kind === 'ogg') pic = parseOgg(bytes);
    } catch (err) {
      return {
        ok: false,
        reason: 'error',
        message: err && err.message ? err.message : '解析音频标签时出错',
      };
    }

    if (kind === 'wav' || kind === 'webm' || kind === 'unknown' || (kind !== 'mp3' && kind !== 'flac' && kind !== 'mp4' && kind !== 'ogg')) {
      return { ok: false, reason: 'unsupported', format: kind, message: '' };
    }
    if (!pic || !pic.bytes || pic.bytes.length < 16) {
      return { ok: false, reason: 'none', format: kind, message: '' };
    }

    const info = sniffImage(pic.bytes) || sniffFromMime(pic.mime);
    if (!info) return { ok: false, reason: 'unsupported-image', format: kind, message: '' };
    if (!info.ext) return { ok: false, reason: 'unsupported-image', format: kind, message: '' };
    if (pic.bytes.length > MAX_COVER_BYTES) {
      return { ok: false, reason: 'too-large', format: kind, size: pic.bytes.length, message: '' };
    }
    return {
      ok: true,
      bytes: pic.bytes,
      mime: info.mime,
      ext: info.ext,
      label: info.label,
      size: pic.bytes.length,
      format: kind,
    };
  }

  NS.CoverReader = {
    MAX_COVER_BYTES,
    readEmbeddedCover(file) {
      return extract(file).catch((err) => ({
        ok: false,
        reason: 'error',
        message: err && err.message ? err.message : '',
      }));
    },
  };
})(window);
