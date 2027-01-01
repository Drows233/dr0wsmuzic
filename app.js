/* dr0ws — public players (tracks + beats), floating windows, links, backdrop */
(() => {
  'use strict';

  const SITE_BASE = new URL('./', window.location.href);
  const LOCAL_PREVIEW = new URLSearchParams(window.location.search).get('preview') === 'local';
  const DB_NAME = 'dr0ws-admin';
  const DB_VERSION = 1;
  const STORAGE_VOLUME = 'dr0ws.volume';
  const STORAGE_MUTED = 'dr0ws.muted';

  const THEME_COLORS = {
    teal: '#008080',
    plum: '#5a2a60',
    ocean: '#0a3c61',
    mono: '#2c2c2c',
  };
  const SECTION_KEYS = ['tracks', 'beats'];
  const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const UNDATED_LABEL = 'UNDATED';
  const DATE_PARSE_RE = /^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/;
  const DATE_KEY_RE = /^(\d{4})-(\d{2})$/;

  const $ = (id) => document.getElementById(id);
  const els = {
    desktop: $('desktop'),
    backdrop: $('backdrop'),
    bgVideo: $('backdropVideo'),
    stack: $('stack'),
    favicon: $('favicon'),
    themeColor: $('themeColor'),
  };

  /* ------------------------------------------------------------------------
     Inline fallbacks (used only when a configured image is removed/missing)
     ------------------------------------------------------------------------ */

  const svgData = (svg) =>
    'data:image/svg+xml,' + encodeURIComponent(svg.replace(/\s{2,}/g, ' ').trim());

  const FALLBACK_ICON = svgData(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
      <rect width="16" height="16" fill="#0b1030"/>
      <rect x="2" y="2" width="12" height="10" fill="#c0c0c0"/>
      <rect x="1" y="12" width="14" height="4" fill="#5a5a5a"/>
      <rect x="3" y="3" width="10" height="7" fill="#03170f"/>
      <path d="M4 7h1v1h1V5h1v4h1V6h1v2h1V5h1v3h1" fill="none" stroke="#62ffae" stroke-width="1"/>
    </svg>`);

  const FALLBACK_TRACK = svgData(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">
      <rect width="32" height="32" fill="#062118"/>
      <path d="M0 8h32M0 16h32M0 24h32M8 0v32M16 0v32M24 0v32" stroke="#0e4a35" stroke-width="1"/>
      <path d="M2 18h4v-4h5v8h5V10h5v12h4v-6h5" fill="none" stroke="#62ffae" stroke-width="2"/>
    </svg>`);

  const FALLBACK_BEAT = svgData(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">
      <rect width="32" height="32" fill="#c0c0c0"/>
      <rect x="0" y="0" width="32" height="1" fill="#ffffff"/>
      <rect x="0" y="31" width="32" height="1" fill="#404040"/>
      <rect x="1" y="1" width="30" height="4" fill="#000080"/>
      <rect x="4" y="8" width="24" height="15" fill="#808080"/>
      <rect x="5" y="9" width="22" height="13" fill="#02170f"/>
      <path d="M6 16h3v-3h3v5h3v-8h4v10h3v-6h4" fill="none" stroke="#62ffae" stroke-width="1.6"/>
      <rect x="6" y="26" width="8" height="2" fill="#ffffff"/>
      <rect x="18" y="26" width="8" height="2" fill="#ffffff"/>
    </svg>`);

  /* ------------------------------------------------------------------------
     State
     ------------------------------------------------------------------------ */

  const VIDEO_PATH_RE = /^assets\/video\/[A-Za-z0-9._-]+\.(?:mp4|webm)$/i;
  const BACKGROUND_TYPES = ['video', 'image', 'theme'];

  let site = { name: 'dr0ws', theme: 'teal', icon: '', wallpaper: '', background: { type: 'theme', video: '' } };
  let library = { tracks: [], beats: [] };
  let volume = 0.8;
  let muted = false;

  let localFiles = null;
  const localBlobUrls = new Map();

  let audioCtx = null;
  let scopePalette = { rgb: '98, 255, 174', line: '#8dffc6', core: '#f2fff8', glow: '#25ff96' };
  let scopeObserver = null;

  let players = null;
  let activePlayer = null;

  const reducedMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  /* ------------------------------------------------------------------------
     Small helpers
     ------------------------------------------------------------------------ */

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function padCount(n) {
    return n < 100 ? String(n).padStart(2, '0') : String(n);
  }

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch (_) {
      /* storage can be unavailable in private modes — playback still works */
    }
  }

  function getItems(section) {
    return library[section] || [];
  }

  function getDuration(p) {
    return Number.isFinite(p.duration) && p.duration > 0 ? p.duration : 0;
  }

  function setFill(input, pct) {
    input.style.setProperty('--fill', `${clamp(pct, 0, 100).toFixed(2)}%`);
  }

  function coverFor(item, section) {
    if (item && item.cover) {
      const url = resolveAsset(item.cover);
      if (url) return url;
    }
    return section === 'beats' ? FALLBACK_BEAT : FALLBACK_TRACK;
  }

  function normalizeDate(raw) {
    if (typeof raw !== 'string') return '';
    const match = DATE_PARSE_RE.exec(raw.trim());
    if (!match) return '';
    const month = Number(match[2]);
    if (month < 1 || month > 12) return '';
    return `${match[1]}-${String(month).padStart(2, '0')}`;
  }

  function parseDate(date) {
    const match = DATE_KEY_RE.exec(date || '');
    if (!match) return null;
    return { year: Number(match[1]), month: Number(match[2]) };
  }

  /* ------------------------------------------------------------------------
     Local draft preview (same IndexedDB as admin/)
     ------------------------------------------------------------------------ */

  function readLocalDraft() {
    return new Promise((resolve) => {
      if (!('indexedDB' in window)) {
        resolve(null);
        return;
      }
      let request;
      try {
        request = window.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (_) {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction('kv', 'readonly');
          const get = tx.objectStore('kv').get('draft');
          get.onsuccess = () => {
            db.close();
            resolve(get.result || null);
          };
          get.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch (_) {
          db.close();
          resolve(null);
        }
      };
    });
  }

  async function loadSiteData() {
    if (LOCAL_PREVIEW) {
      const draft = await readLocalDraft();
      if (draft && draft.data && typeof draft.data === 'object') {
        localFiles = draft.files && typeof draft.files === 'object' ? draft.files : {};
        return draft.data;
      }
    }
    const response = await fetch(new URL('data/site.json', SITE_BASE), { cache: 'no-store' });
    if (!response.ok) throw new Error(`site.json: HTTP ${response.status}`);
    return response.json();
  }

  function resolveAsset(path) {
    if (!path || typeof path !== 'string') return '';
    if (LOCAL_PREVIEW && localFiles && Object.prototype.hasOwnProperty.call(localFiles, path)) {
      if (!localBlobUrls.has(path)) {
        try {
          localBlobUrls.set(path, URL.createObjectURL(localFiles[path]));
        } catch (_) {
          return '';
        }
      }
      return localBlobUrls.get(path);
    }
    try {
      return new URL(path, SITE_BASE).href;
    } catch (_) {
      return '';
    }
  }

  /* ------------------------------------------------------------------------
     Data normalisation
     ------------------------------------------------------------------------ */

  function normalizeItems(list, prefix) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    list.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object') return;
      const title = typeof entry.title === 'string' ? entry.title.trim().slice(0, 120) : '';
      const src = typeof entry.audio === 'string' ? entry.audio.trim() : '';
      if (!title || !src) return;
      let id = typeof entry.id === 'string' && entry.id ? entry.id : `${prefix}_${index}`;
      if (seen.has(id)) id = `${id}_${index}`;
      seen.add(id);
      const dur = Number(entry.duration);
      out.push({
        id,
        title,
        audio: src,
        cover: typeof entry.cover === 'string' ? entry.cover.trim() : '',
        date: normalizeDate(entry.date),
        duration: Number.isFinite(dur) && dur > 0 ? dur : 0,
      });
    });
    return out;
  }

  function normalizeBackground(raw, wallpaper) {
    const bg = raw && typeof raw === 'object' ? raw : {};
    let type = BACKGROUND_TYPES.includes(bg.type) ? bg.type : '';
    const video = typeof bg.video === 'string' && VIDEO_PATH_RE.test(bg.video.trim()) ? bg.video.trim() : '';
    if (!type) type = wallpaper ? 'image' : 'theme';
    if (type === 'video' && !video) type = wallpaper ? 'image' : 'theme';
    if (type === 'image' && !wallpaper) type = 'theme';
    return { type, video };
  }

  function normalizeData(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const s = source.site && typeof source.site === 'object' ? source.site : {};
    const theme = Object.prototype.hasOwnProperty.call(THEME_COLORS, s.theme) ? s.theme : 'teal';
    const name = typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 48) : 'dr0ws';
    const wallpaper = typeof s.wallpaper === 'string' ? s.wallpaper : '';
    return {
      site: {
        name,
        theme,
        icon: typeof s.icon === 'string' ? s.icon : '',
        wallpaper,
        background: normalizeBackground(s.background, wallpaper),
      },
      tracks: normalizeItems(source.tracks, 't'),
      beats: normalizeItems(source.beats, 'b'),
    };
  }

  /* ------------------------------------------------------------------------
     Theme + site chrome
     ------------------------------------------------------------------------ */

  function bindIconFallbacks() {
    document.querySelectorAll('[data-site-icon]').forEach((img) => {
      img.addEventListener('error', () => {
        if (img.getAttribute('src') === FALLBACK_ICON) return;
        img.src = FALLBACK_ICON;
      });
    });
  }

  function applySite() {
    document.documentElement.dataset.theme = site.theme;
    document.title = site.name;
    document.querySelectorAll('[data-site-name]').forEach((node) => {
      node.textContent = site.name;
    });
    if (els.stack) els.stack.setAttribute('aria-label', site.name);

    const iconUrl = site.icon ? resolveAsset(site.icon) : '';
    document.querySelectorAll('[data-site-icon]').forEach((img) => {
      img.src = iconUrl || FALLBACK_ICON;
    });
    els.favicon.href = iconUrl || FALLBACK_ICON;
    els.favicon.removeAttribute('type');

    if (els.themeColor) els.themeColor.setAttribute('content', THEME_COLORS[site.theme] || '#008080');

    applyBackdrop();

    readScopePalette();
  }

  /* ------------------------------------------------------------------------
     Desktop background (video / image / theme colour)
     ------------------------------------------------------------------------ */

  const backdrop = { src: '', failed: false, gestureBound: false, frameForced: false, motion: null };

  function cssUrl(url) {
    return `url("${String(url).replace(/["\\\n\r]/g, (c) => encodeURIComponent(c))}")`;
  }

  function setWallpaper(on, url) {
    if (on && url) {
      els.desktop.classList.add('has-wallpaper');
      els.desktop.style.setProperty('--wallpaper', cssUrl(url));
      return true;
    }
    els.desktop.classList.remove('has-wallpaper');
    els.desktop.style.removeProperty('--wallpaper');
    return false;
  }

  function hideBackdrop() {
    const v = els.bgVideo;
    backdrop.src = '';
    backdrop.failed = false;
    backdrop.frameForced = false;
    els.backdrop.classList.remove('is-ready');
    els.backdrop.hidden = true;
    if (!v) return;
    try { v.pause(); } catch (_err) { /* ignore */ }
    if (v.getAttribute('src')) {
      v.removeAttribute('src');
      try { v.load(); } catch (_err) { /* ignore */ }
    }
  }

  function playBackdrop() {
    const v = els.bgVideo;
    if (!v || !backdrop.src || backdrop.failed || els.backdrop.hidden) return;
    if (reducedMotion.matches || document.hidden) {
      if (!v.paused) v.pause();
      return;
    }
    if (!v.paused) return;
    let attempt;
    try {
      attempt = v.play();
    } catch (_err) {
      return;
    }
    if (!attempt || typeof attempt.catch !== 'function') return;
    attempt.catch((error) => {
      // Autoplay blocked by battery saver / data saver: retry on the next user gesture.
      if (error && error.name === 'NotAllowedError' && !backdrop.gestureBound) {
        backdrop.gestureBound = true;
        const retry = () => {
          window.removeEventListener('pointerdown', retry, true);
          window.removeEventListener('keydown', retry, true);
          backdrop.gestureBound = false;
          playBackdrop();
        };
        window.addEventListener('pointerdown', retry, true);
        window.addEventListener('keydown', retry, true);
      }
    });
  }

  function applyBackdrop() {
    const bg = site.background || { type: 'theme', video: '' };
    const wallUrl = site.wallpaper ? resolveAsset(site.wallpaper) : '';

    if (bg.type === 'video' && bg.video) {
      const src = resolveAsset(bg.video);
      if (!src) {
        hideBackdrop();
        setWallpaper(true, wallUrl);
        return;
      }
      setWallpaper(false);
      const v = els.bgVideo;
      els.backdrop.hidden = false;
      if (backdrop.src !== src) {
        backdrop.src = src;
        backdrop.failed = false;
        backdrop.frameForced = false;
        els.backdrop.classList.remove('is-ready');
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = reducedMotion.matches ? 'metadata' : 'auto';
        v.src = src;
        try { v.load(); } catch (_err) { /* ignore */ }
      }
      playBackdrop();
      return;
    }

    hideBackdrop();
    if (bg.type === 'image') setWallpaper(true, wallUrl);
    else setWallpaper(false);
  }

  function onBackdropError() {
    if (!backdrop.src) return;
    backdrop.failed = true;
    els.backdrop.classList.remove('is-ready');
    els.backdrop.hidden = true;
    try { els.bgVideo.pause(); } catch (_err) { /* ignore */ }
    // Fall back to the image wallpaper when one is configured, otherwise the theme colour shows through.
    const wallUrl = site.wallpaper ? resolveAsset(site.wallpaper) : '';
    if (wallUrl) setWallpaper(true, wallUrl);
  }

  // Keeps playback in sync with the OS "reduce motion" switch. Called from the
  // animation loop (cheap early-return) as well as the media query listener.
  function syncBackdropMotion() {
    const reduced = Boolean(reducedMotion.matches);
    if (backdrop.motion === reduced) return;
    backdrop.motion = reduced;
    const v = els.bgVideo;
    if (!v || !backdrop.src) return;
    if (reduced) {
      if (!v.paused) v.pause();
    } else {
      v.preload = 'auto';
      playBackdrop();
    }
  }

  function bindBackdrop() {
    const v = els.bgVideo;
    if (!v || !els.backdrop) return;
    backdrop.motion = Boolean(reducedMotion.matches);
    v.addEventListener('loadedmetadata', () => {
      if (!backdrop.src || backdrop.failed) return;
      if (reducedMotion.matches && !backdrop.frameForced) {
        // Less motion requested: no autoplay, just paint the first frame
        // (the browser only fetches the byte range needed for it).
        backdrop.frameForced = true;
        try {
          if (v.readyState < 2) v.currentTime = Math.min(0.05, Number(v.duration) || 0.05);
        } catch (_err) { /* ignore */ }
      }
    });
    v.addEventListener('loadeddata', () => {
      if (!backdrop.src || backdrop.failed) return;
      els.backdrop.classList.add('is-ready');
      if (!reducedMotion.matches) playBackdrop();
    });
    v.addEventListener('playing', () => {
      if (backdrop.src && !backdrop.failed) els.backdrop.classList.add('is-ready');
    });
    v.addEventListener('error', onBackdropError);
    document.addEventListener('visibilitychange', () => {
      if (backdrop.src) playBackdrop();
    });
    if (reducedMotion && typeof reducedMotion.addEventListener === 'function') {
      reducedMotion.addEventListener('change', syncBackdropMotion);
    }
  }

  function readScopePalette() {
    const ref = (players && players.tracks && players.tracks.scopeEl) || document.querySelector('.scope');
    if (!ref) return;
    const cs = window.getComputedStyle(ref);
    const pick = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
    scopePalette = {
      rgb: pick('--scope-rgb', '98, 255, 174'),
      line: pick('--scope-line', '#8dffc6'),
      core: pick('--scope-core', '#f2fff8'),
      glow: pick('--scope-glow', '#25ff96'),
    };
  }

  /* ------------------------------------------------------------------------
     Players
     ------------------------------------------------------------------------ */

  function createPlayer(section) {
    const p = {
      section,
      audio: $('audio-' + section),
      cover: $('cover-' + section),
      nowTitle: $('now-title-' + section),
      timeCurrent: $('time-current-' + section),
      timeTotal: $('time-total-' + section),
      seek: $('seek-' + section),
      prevBtn: $('prev-' + section),
      playBtn: $('play-' + section),
      nextBtn: $('next-' + section),
      muteBtn: $('mute-' + section),
      volume: $('volume-' + section),
      scopeEl: $('scope-' + section),
      canvas: $('scope-canvas-' + section),
      list: $('list-' + section),
      groups: $('groups-' + section),
      empty: $('empty-' + section),
      count: $('count-' + section),
      win: $('win-' + section),
      currentId: null,
      currentItem: null,
      duration: 0,
      isPlaying: false,
      isSeeking: false,
      trackError: false,
      queue: [],
      graph: null,
      waveData: null,
      scope: { canvas: null, ctx: null, w: 0, h: 0, dpr: 1, energy: 0, gain: 1 },
    };
    p.scope.canvas = p.canvas;
    p.iconPlay = p.playBtn.querySelector('.icon-play');
    p.iconPause = p.playBtn.querySelector('.icon-pause');
    p.iconVolume = p.muteBtn.querySelector('.icon-volume');
    p.iconMuted = p.muteBtn.querySelector('.icon-muted');
    return p;
  }

  function otherPlayer(p) {
    return p.section === 'tracks' ? players.beats : players.tracks;
  }

  /* ------------------------------------------------------------------------
     Library ordering — grouped by year, then month (newest first)
     ------------------------------------------------------------------------ */

  function buildGroups(items) {
    const map = new Map();
    const undated = [];
    items.forEach((item) => {
      const d = parseDate(item.date);
      if (!d) {
        undated.push(item);
        return;
      }
      const key = `${d.year}-${String(d.month).padStart(2, '0')}`;
      if (!map.has(key)) map.set(key, { year: d.year, month: d.month, items: [] });
      map.get(key).items.push(item);
    });
    const groups = Array.from(map.values()).sort((a, b) => b.year - a.year || b.month - a.month);
    return { groups, undated };
  }

  /* ------------------------------------------------------------------------
     Library rendering
     ------------------------------------------------------------------------ */

  function rowFor(p, id) {
    if (id == null) return null;
    return (
      Array.from(p.list.querySelectorAll('.row')).find((btn) => btn.dataset.id === id) || null
    );
  }

  function scrollRowIntoView(p, row, smooth = false) {
    if (!row) return;
    const rect = row.getBoundingClientRect();
    const margin = 28;
    if (rect.top >= margin && rect.bottom <= window.innerHeight - margin) return;
    const behavior = smooth && !reducedMotion.matches ? 'smooth' : 'auto';
    try {
      row.scrollIntoView({ block: 'nearest', behavior });
    } catch (_) {
      row.scrollIntoView();
    }
  }

  function makeRow(p, item, index) {
    const li = document.createElement('li');
    li.className = 'tracks__item';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'row';
    btn.dataset.id = item.id;

    const lead = document.createElement('span');
    lead.className = 'row__lead';
    const num = document.createElement('span');
    num.className = 'row__num';
    num.textContent = padCount(index + 1);
    const eq = document.createElement('span');
    eq.className = 'row__eq';
    eq.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 4; i += 1) eq.appendChild(document.createElement('i'));
    lead.append(num, eq);

    const title = document.createElement('span');
    title.className = 'row__title';
    title.textContent = item.title;

    const dur = document.createElement('span');
    dur.className = 'row__dur';
    dur.textContent = formatTime(item.duration);

    btn.append(lead, title, dur);
    btn.addEventListener('click', () => handleRowClick(p, item.id));
    li.appendChild(btn);
    return li;
  }

  function renderList(p) {
    const items = getItems(p.section);
    const { groups, undated } = buildGroups(items);
    p.queue = [...groups.flatMap((group) => group.items), ...undated];

    const fragment = document.createDocumentFragment();
    let yearBox = null;
    let lastYear = null;
    let index = 0;

    groups.forEach((group) => {
      if (group.year !== lastYear) {
        lastYear = group.year;
        yearBox = document.createElement('section');
        yearBox.className = 'year-group';
        yearBox.dataset.year = String(group.year);
        const heading = document.createElement('h3');
        heading.className = 'year-group__title';
        heading.textContent = String(group.year);
        yearBox.appendChild(heading);
        fragment.appendChild(yearBox);
      }

      const monthBox = document.createElement('section');
      monthBox.className = 'month-group';
      monthBox.dataset.month = String(group.month).padStart(2, '0');

      const monthHeading = document.createElement('h4');
      monthHeading.className = 'month-group__title';
      monthHeading.textContent = MONTH_NAMES[group.month - 1];
      monthBox.appendChild(monthHeading);

      const list = document.createElement('ol');
      list.className = 'tracks';
      group.items.forEach((item) => {
        list.appendChild(makeRow(p, item, index));
        index += 1;
      });
      monthBox.appendChild(list);
      yearBox.appendChild(monthBox);
    });

    if (undated.length) {
      const box = document.createElement('section');
      box.className = 'year-group year-group--undated';
      box.dataset.year = 'undated';
      const heading = document.createElement('h3');
      heading.className = 'year-group__title';
      heading.textContent = UNDATED_LABEL;
      box.appendChild(heading);

      const list = document.createElement('ol');
      list.className = 'tracks';
      undated.forEach((item) => {
        list.appendChild(makeRow(p, item, index));
        index += 1;
      });
      box.appendChild(list);
      fragment.appendChild(box);
    }

    p.groups.replaceChildren(fragment);

    p.count.textContent = padCount(items.length);

    const empty = items.length === 0;
    p.empty.hidden = !empty;
    p.groups.hidden = empty;
    p.list.setAttribute('aria-busy', 'false');

    syncRows(p);
  }

  function syncRows(p) {
    Array.from(p.list.querySelectorAll('.row')).forEach((btn) => {
      const isCurrent = p.currentId != null && btn.dataset.id === p.currentId;
      btn.classList.toggle('is-current', isCurrent);
      btn.classList.toggle('is-playing', isCurrent && p.isPlaying);
      if (isCurrent) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
      const item = p.currentId === btn.dataset.id ? p.currentItem : null;
      const name = item ? item.title : '';
      const label = `${isCurrent && p.isPlaying ? 'Pause' : 'Play'} ${name}`.trim();
      btn.setAttribute('aria-label', label);
    });
  }

  function updateTransportDisabled(p) {
    const queueLength = p.queue.length;
    p.prevBtn.disabled = queueLength === 0;
    p.nextBtn.disabled = queueLength === 0;
    p.playBtn.disabled = !p.currentItem && queueLength === 0;
    p.muteBtn.disabled = false;
  }

  /* ------------------------------------------------------------------------
     Volume (shared by both players)
     ------------------------------------------------------------------------ */

  function applyVolume() {
    const value = clamp(volume, 0, 1);
    const pct = Math.round(value * 100);
    const quiet = muted || value === 0;
    const label = quiet ? 'Unmute' : 'Mute';
    if (!players) return;
    SECTION_KEYS.forEach((key) => {
      const p = players[key];
      if (!p) return;
      p.audio.volume = value;
      p.audio.muted = muted;
      p.volume.value = String(pct);
      setFill(p.volume, pct);
      p.iconVolume.hidden = quiet;
      p.iconMuted.hidden = !quiet;
      p.muteBtn.classList.toggle('is-pressed', quiet);
      p.muteBtn.setAttribute('aria-pressed', String(quiet));
      p.muteBtn.setAttribute('aria-label', label);
      p.muteBtn.title = label;
    });
  }

  function initVolume() {
    const savedVolume = parseFloat(storageGet(STORAGE_VOLUME));
    volume = Number.isFinite(savedVolume) ? clamp(savedVolume, 0, 1) : 0.8;
    muted = storageGet(STORAGE_MUTED) === '1';
    applyVolume();
  }

  function bindVolume() {
    SECTION_KEYS.forEach((key) => {
      const p = players[key];
      p.volume.addEventListener('input', () => {
        const value = Number(p.volume.value);
        volume = clamp(Number.isFinite(value) ? value / 100 : 0.8, 0, 1);
        if (volume > 0 && muted) muted = false;
        storageSet(STORAGE_VOLUME, volume.toFixed(2));
        storageSet(STORAGE_MUTED, muted ? '1' : '0');
        applyVolume();
      });

      p.muteBtn.addEventListener('click', () => {
        const quiet = muted || volume === 0;
        if (quiet) {
          muted = false;
          if (volume === 0) volume = 0.6;
        } else {
          muted = true;
        }
        storageSet(STORAGE_VOLUME, volume.toFixed(2));
        storageSet(STORAGE_MUTED, muted ? '1' : '0');
        applyVolume();
      });
    });
  }

  /* ------------------------------------------------------------------------
     Audio graph (lazy, created inside the first play gesture)
     ------------------------------------------------------------------------ */

  function ensureContext() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) {
      try {
        audioCtx = new Ctor();
      } catch (error) {
        audioCtx = null;
        console.warn('dr0ws: visualizer unavailable', error);
        return null;
      }
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function ensureAudioGraph(p) {
    const ctx = ensureContext();
    if (!ctx) return;
    if (p.graph) return;
    try {
      const source = ctx.createMediaElementSource(p.audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.65;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -10;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      p.graph = { source, analyser };
    } catch (error) {
      p.graph = null;
      console.warn('dr0ws: visualizer unavailable', error);
    }
  }

  /* ------------------------------------------------------------------------
     Transport
     ------------------------------------------------------------------------ */

  function updatePlayButton(p) {
    const playing = p.isPlaying;
    p.iconPlay.hidden = playing;
    p.iconPause.hidden = !playing;
    const label = playing ? 'Pause' : 'Play';
    p.playBtn.setAttribute('aria-label', label);
    p.playBtn.title = label;
    p.playBtn.classList.toggle('is-pressed', playing);
  }

  function resetProgressUI(p) {
    p.timeCurrent.textContent = '0:00';
    p.seek.value = '0';
    setFill(p.seek, 0);
    p.seek.disabled = true;
  }

  function renderCurrentTime(p) {
    const total = getDuration(p);
    const current = total > 0 ? clamp(Number(p.audio.currentTime) || 0, 0, total) : 0;
    const pct = total > 0 ? (current / total) * 100 : 0;
    p.timeCurrent.textContent = formatTime(current);
    p.seek.value = String(Math.round(pct * 10));
    setFill(p.seek, pct);
  }

  function setNowCover(p) {
    const fallback = p.section === 'beats' ? FALLBACK_BEAT : FALLBACK_TRACK;
    p.cover.src = p.currentItem ? coverFor(p.currentItem, p.section) : fallback;
    p.cover.alt = '';
  }

  function updateMediaSession(p) {
    if (!('mediaSession' in navigator) || typeof window.MediaMetadata !== 'function') return;
    if (!p || !p.currentItem) {
      try {
        navigator.mediaSession.metadata = null;
      } catch (_) {
        /* ignore */
      }
      return;
    }
    const artwork = [];
    const cover = p.currentItem.cover ? resolveAsset(p.currentItem.cover) : '';
    if (/^https?:/i.test(cover)) artwork.push({ src: cover, sizes: '600x600' });
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: p.currentItem.title,
        artist: site.name,
        album: site.name,
        artwork,
      });
    } catch (_) {
      /* ignore */
    }
  }

  function updateMediaSessionState() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState =
        activePlayer && activePlayer.isPlaying ? 'playing' : 'paused';
    } catch (_) {
      /* ignore */
    }
  }

  function initMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const set = (action, handler) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch (_) {
        /* unsupported action — ignore */
      }
    };
    set('play', () => {
      if (activePlayer) playCurrent(activePlayer);
    });
    set('pause', () => {
      if (activePlayer) activePlayer.audio.pause();
    });
    set('previoustrack', () => {
      if (activePlayer) playAdjacent(activePlayer, -1);
    });
    set('nexttrack', () => {
      if (activePlayer) playAdjacent(activePlayer, 1);
    });
    set('seekto', (details) => {
      const p = activePlayer;
      if (!p || !details || !Number.isFinite(details.seekTime) || getDuration(p) <= 0) return;
      try {
        p.audio.currentTime = clamp(details.seekTime, 0, getDuration(p));
        renderCurrentTime(p);
      } catch (_) {
        /* ignore */
      }
    });
  }

  function selectItem(p, id, { autoplay = false, scroll = true, activate = true } = {}) {
    const item =
      p.queue.find((entry) => entry.id === id) ||
      getItems(p.section).find((entry) => entry.id === id);
    if (!item) return;

    if (activate) activePlayer = p;
    p.currentId = item.id;
    p.currentItem = item;
    p.trackError = false;
    p.isSeeking = false;
    p.duration = Number(item.duration) > 0 ? Number(item.duration) : 0;
    p.waveData = null;
    p.scope.gain = 1;

    p.nowTitle.textContent = item.title;
    p.nowTitle.title = item.title;
    setNowCover(p);

    p.timeCurrent.textContent = '0:00';
    p.timeTotal.textContent = formatTime(p.duration);
    p.seek.value = '0';
    p.seek.disabled = true;
    setFill(p.seek, 0);

    p.audio.pause();
    const src = resolveAsset(item.audio);
    if (src) {
      p.audio.src = src;
      p.audio.load();
    } else {
      p.audio.removeAttribute('src');
      p.audio.load();
      p.trackError = true;
    }

    if (activate) updateMediaSession(p);
    syncRows(p);
    updateTransportDisabled(p);

    if (scroll) scrollRowIntoView(p, rowFor(p, item.id), true);

    if (autoplay) playCurrent(p);
  }

  function pauseOther(p) {
    const o = otherPlayer(p);
    if (o && !o.audio.paused) {
      try {
        o.audio.pause();
      } catch (_) {
        /* ignore */
      }
    }
  }

  async function playCurrent(p) {
    if (!p.currentItem) {
      const first = p.queue[0] || getItems(p.section)[0];
      if (first) selectItem(p, first.id, { autoplay: true });
      return;
    }

    pauseOther(p);
    ensureAudioGraph(p);

    if (p.trackError) {
      const src = resolveAsset(p.currentItem.audio);
      if (!src) return;
      p.trackError = false;
      p.audio.src = src;
      p.audio.load();
      resetProgressUI(p);
    }

    try {
      const attempt = p.audio.play();
      if (attempt && typeof attempt.then === 'function') await attempt;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      console.warn('dr0ws: playback could not start', error);
      p.isPlaying = false;
      updatePlayButton(p);
      syncRows(p);
    }
  }

  function togglePlay(p) {
    if (!p.currentItem) {
      const first = p.queue[0] || getItems(p.section)[0];
      if (first) selectItem(p, first.id, { autoplay: true });
      return;
    }
    if (p.audio.paused) playCurrent(p);
    else p.audio.pause();
  }

  function playAdjacent(p, delta) {
    const queue = p.queue;
    if (!queue.length) return;

    if (p.currentItem) {
      const index = queue.findIndex((entry) => entry.id === p.currentId);
      if (index !== -1) {
        const next = queue[(index + delta + queue.length) % queue.length];
        if (next.id === p.currentId) {
          // single-item queue — restart it
          try {
            p.audio.currentTime = 0;
          } catch (_) {
            /* ignore */
          }
          renderCurrentTime(p);
          if (p.audio.paused) playCurrent(p);
          return;
        }
        selectItem(p, next.id, { autoplay: true });
        return;
      }
    }

    const next = delta > 0 ? queue[0] : queue[queue.length - 1];
    selectItem(p, next.id, { autoplay: true });
  }

  function handleRowClick(p, id) {
    if (p.currentItem && id === p.currentId) {
      togglePlay(p);
      return;
    }
    selectItem(p, id, { autoplay: true });
  }

  function handleEnded(p) {
    p.isPlaying = false;
    updatePlayButton(p);
    syncRows(p);

    const queue = p.queue;
    if (!queue.length) return;

    let index = -1;
    if (p.currentItem) index = queue.findIndex((entry) => entry.id === p.currentId);
    const next = queue[(index + 1) % queue.length];
    if (next && next.id !== p.currentId) selectItem(p, next.id, { autoplay: true });
    else if (next) {
      try {
        p.audio.currentTime = 0;
      } catch (_) {
        /* ignore */
      }
      renderCurrentTime(p);
      playCurrent(p);
    }
  }

  /* ------------------------------------------------------------------------
     Audio events
     ------------------------------------------------------------------------ */

  function bindAudio(p) {
    const audio = p.audio;

    audio.addEventListener('play', () => {
      p.isPlaying = true;
      activePlayer = p;
      updatePlayButton(p);
      syncRows(p);
      updateMediaSession(p);
      updateMediaSessionState();
      const o = otherPlayer(p);
      if (o && !o.audio.paused) {
        try {
          o.audio.pause();
        } catch (_) {
          /* ignore */
        }
      }
    });

    audio.addEventListener('pause', () => {
      p.isPlaying = false;
      updatePlayButton(p);
      syncRows(p);
      updateMediaSessionState();
    });

    audio.addEventListener('ended', () => handleEnded(p));

    audio.addEventListener('loadedmetadata', () => {
      if (!p.currentItem) return;
      const known = Number(audio.duration);
      const total =
        Number.isFinite(known) && known > 0
          ? known
          : Number(p.currentItem.duration) > 0
            ? Number(p.currentItem.duration)
            : 0;
      p.duration = total;
      p.trackError = false;
      p.timeTotal.textContent = total > 0 ? formatTime(total) : '0:00';
      p.seek.disabled = !(total > 0);
      if (!p.isSeeking) renderCurrentTime(p);
    });

    audio.addEventListener('durationchange', () => {
      if (!p.currentItem) return;
      const known = Number(audio.duration);
      if (Number.isFinite(known) && known > 0) {
        p.duration = known;
        p.timeTotal.textContent = formatTime(known);
        p.seek.disabled = false;
      }
    });

    audio.addEventListener('timeupdate', () => {
      if (!p.isSeeking) renderCurrentTime(p);
    });

    audio.addEventListener('error', () => {
      if (!p.currentItem || !audio.getAttribute('src')) return;
      p.trackError = true;
      p.isPlaying = false;
      p.duration = 0;
      p.timeCurrent.textContent = '0:00';
      p.timeTotal.textContent = '--:--';
      p.seek.value = '0';
      setFill(p.seek, 0);
      p.seek.disabled = true;
      updatePlayButton(p);
      syncRows(p);
      updateTransportDisabled(p);
      console.warn('dr0ws: audio failed to load', p.currentItem.audio);
    });
  }

  function bindTransport(p) {
    p.playBtn.addEventListener('click', () => togglePlay(p));
    p.prevBtn.addEventListener('click', () => playAdjacent(p, -1));
    p.nextBtn.addEventListener('click', () => playAdjacent(p, 1));

    p.seek.addEventListener('pointerdown', () => {
      if (!p.seek.disabled) p.isSeeking = true;
    });
    p.seek.addEventListener('input', () => {
      const total = getDuration(p);
      if (!p.currentItem || total <= 0) return;
      const pct = clamp(Number(p.seek.value) / 1000, 0, 1);
      p.timeCurrent.textContent = formatTime(total * pct);
      setFill(p.seek, pct * 100);
      try {
        p.audio.currentTime = total * pct;
      } catch (_) {
        /* metadata may still be loading on some browsers */
      }
    });
    p.seek.addEventListener('change', () => {
      p.isSeeking = false;
      renderCurrentTime(p);
    });
    const endSeeking = () => {
      if (!p.isSeeking) return;
      p.isSeeking = false;
      renderCurrentTime(p);
    };
    window.addEventListener('pointerup', endSeeking);
    window.addEventListener('pointercancel', endSeeking);
  }

  function bindKeyboard() {
    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const interactive =
        target instanceof Element &&
        target.closest('input, button, a, textarea, select, [contenteditable="true"]');
      if (interactive) return;
      const p = activePlayer;
      if (!p) return;

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        togglePlay(p);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const total = getDuration(p);
        if (!p.currentItem || total <= 0) return;
        event.preventDefault();
        const step = event.key === 'ArrowLeft' ? -5 : 5;
        try {
          p.audio.currentTime = clamp((Number(p.audio.currentTime) || 0) + step, 0, total);
          renderCurrentTime(p);
        } catch (_) {
          /* ignore */
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Oscilloscope (one per player window)
     ------------------------------------------------------------------------ */

  function resizeScope(p) {
    const s = p.scope;
    const rect = p.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    if (w === s.w && h === s.h && dpr === s.dpr) return;
    s.w = w;
    s.h = h;
    s.dpr = dpr;
    p.canvas.width = Math.round(w * dpr);
    p.canvas.height = Math.round(h * dpr);
  }

  function drawScope(p, nowMs) {
    const s = p.scope;
    const ctx = s.ctx;
    const palette = scopePalette;
    if (!ctx || !palette || s.w <= 0 || s.h <= 0) return;

    const w = s.w;
    const h = s.h;
    const t = nowMs / 1000;

    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const analyser = p.graph ? p.graph.analyser : null;
    const audio = p.audio;
    const active =
      Boolean(analyser) && !audio.paused && !audio.ended && !p.trackError && audio.readyState >= 1;

    s.energy += ((active ? 1 : 0) - s.energy) * 0.11;
    if (!active && s.energy < 0.002) s.energy = 0;

    if (active && analyser) {
      if (!p.waveData || p.waveData.length !== analyser.fftSize) {
        p.waveData = new Uint8Array(analyser.fftSize);
      }
      analyser.getByteTimeDomainData(p.waveData);
      let peak = 0;
      for (let i = 0; i < p.waveData.length; i += 4) {
        const v = Math.abs(p.waveData[i] - 128) / 128;
        if (v > peak) peak = v;
      }
      const targetGain = Math.min(2.4, Math.max(1, 0.62 / Math.max(peak, 0.06)));
      s.gain += (targetGain - s.gain) * 0.06;
    }

    const energy = s.energy;
    const eased = energy * energy * (3 - 2 * energy);

    // faint phosphor bloom behind the trace
    const bloom = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.58);
    bloom.addColorStop(0, `rgba(${palette.rgb}, ${(0.055 + 0.11 * energy).toFixed(3)})`);
    bloom.addColorStop(1, `rgba(${palette.rgb}, 0)`);
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, w, h);

    const padX = 8;
    const innerW = Math.max(1, w - padX * 2);
    const mid = h / 2;
    const amp = Math.max(8, h / 2 - 12);
    const still = reducedMotion.matches;
    const drift = still ? 0 : t;

    const idleAt = (u) =>
      Math.sin(u * 0.016 + drift * 1.15) * 1.15 + Math.sin(u * 0.041 - drift * 0.72) * 0.5;

    const samples = p.waveData ? p.waveData.length : 0;
    const steps = Math.max(96, Math.round(innerW * 1.35));
    const points = new Array(steps + 1);

    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const x = padX + u * innerW;
      const idle = idleAt(x);
      let y = mid + idle;
      if (samples > 0) {
        const idx = Math.min(samples - 1, Math.round(u * (samples - 1)));
        const v = (p.waveData[idx] - 128) / 128;
        const realY = clamp(mid + v * amp * s.gain, 4, h - 4);
        y = mid + idle * (1 - eased) + (realY - mid) * eased;
      }
      points[i] = [x, y];
    }

    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
    };

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // wide phosphor halo
    ctx.save();
    ctx.globalAlpha = 0.3 + 0.34 * eased;
    ctx.strokeStyle = palette.glow;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 18;
    ctx.lineWidth = 3.8;
    trace();
    ctx.stroke();
    ctx.restore();

    // main trace
    ctx.save();
    ctx.globalAlpha = 0.58 + 0.42 * eased;
    ctx.strokeStyle = palette.line;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2;
    trace();
    ctx.stroke();
    ctx.restore();

    // white-hot core
    ctx.save();
    ctx.globalAlpha = 0.42 + 0.52 * eased;
    ctx.strokeStyle = palette.core;
    ctx.shadowBlur = 0;
    ctx.lineWidth = 0.85;
    trace();
    ctx.stroke();
    ctx.restore();
  }

  function frame(nowMs) {
    window.requestAnimationFrame(frame);
    syncBackdropMotion();
    if (document.hidden) return;
    if (!players) return;
    drawScope(players.tracks, nowMs);
    drawScope(players.beats, nowMs);
  }

  function initScopes() {
    SECTION_KEYS.forEach((key) => {
      const p = players[key];
      try {
        p.scope.ctx = p.canvas.getContext('2d');
      } catch (_) {
        p.scope.ctx = null;
      }
    });
    readScopePalette();
    SECTION_KEYS.forEach((key) => resizeScope(players[key]));

    if ('ResizeObserver' in window) {
      scopeObserver = new ResizeObserver(() => {
        SECTION_KEYS.forEach((key) => resizeScope(players[key]));
      });
      SECTION_KEYS.forEach((key) => scopeObserver.observe(players[key].scopeEl));
    }
    window.addEventListener('resize', () => {
      SECTION_KEYS.forEach((key) => resizeScope(players[key]));
    });
    window.requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------------
     Deep links (#tracks / #beats / #links)
     ------------------------------------------------------------------------ */

  function sectionFromHash() {
    const hash = window.location.hash.replace(/^#/, '').toLowerCase();
    if (SECTION_KEYS.includes(hash) || hash === 'links') return hash;
    return null;
  }

  function scrollToSection(section, smooth) {
    const target = $(`win-${section}`);
    if (!target) return;
    const behavior = smooth && !reducedMotion.matches ? 'smooth' : 'auto';
    try {
      target.scrollIntoView({ block: 'start', behavior });
    } catch (_) {
      target.scrollIntoView();
    }
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */

  async function init() {
    players = {
      tracks: createPlayer('tracks'),
      beats: createPlayer('beats'),
    };
    activePlayer = players.tracks;

    bindIconFallbacks();
    initVolume();
    initScopes();
    bindVolume();
    SECTION_KEYS.forEach((key) => {
      const p = players[key];
      bindTransport(p);
      bindAudio(p);
      p.cover.addEventListener('error', () => {
        const fallback = p.section === 'beats' ? FALLBACK_BEAT : FALLBACK_TRACK;
        if (p.cover.getAttribute('src') !== fallback) p.cover.src = fallback;
      });
    });
    bindKeyboard();
    bindBackdrop();
    initMediaSession();

    let data;
    try {
      data = normalizeData(await loadSiteData());
    } catch (error) {
      console.warn('dr0ws: library could not be loaded', error);
      data = normalizeData(null);
    }

    site = data.site;
    library = { tracks: data.tracks, beats: data.beats };
    applySite();

    SECTION_KEYS.forEach((key) => {
      const p = players[key];
      p.nowTitle.textContent = '\u2014';
      setNowCover(p);
      resetProgressUI(p);
      updatePlayButton(p);
      renderList(p);
      const first = p.queue[0];
      if (first) selectItem(p, first.id, { autoplay: false, scroll: false, activate: false });
      updateTransportDisabled(p);
    });

    activePlayer = players.tracks.queue.length || !players.beats.queue.length ? players.tracks : players.beats;
    updateMediaSession(activePlayer.currentItem ? activePlayer : null);
    updateMediaSessionState();

    const initialSection = sectionFromHash();
    if (initialSection) {
      window.setTimeout(() => scrollToSection(initialSection, false), 0);
    }
    window.addEventListener('hashchange', () => {
      const next = sectionFromHash();
      if (next) scrollToSection(next, true);
    });
  }

  init();
})();
