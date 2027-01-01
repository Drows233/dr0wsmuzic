/* dr0ws admin — workspace logic
   - GitHub mode: fine-grained token in sessionStorage, one atomic commit per publish
   - Local mode: IndexedDB draft, previewable via /?preview=local */
(() => {
  'use strict';

  const NS = window.Dr0wsAdmin || {};
  const GitHubProvider = NS.GitHubProvider;
  const LocalProvider = NS.LocalProvider;
  const CoverReader = NS.CoverReader;

  if (!GitHubProvider || !LocalProvider) {
    const boot = document.getElementById('bootText');
    if (boot) boot.textContent = '脚本没有加载成功，请刷新页面重试。';
    return;
  }

  /* ------------------------------------------------------------------------
     Constants
     ------------------------------------------------------------------------ */

  const SITE_BASE = new URL('../', window.location.href);
  const LS_CONFIG = 'dr0ws.admin.repo';
  const LS_CREDS = 'dr0ws.admin.creds';
  const SS_TOKEN = 'dr0ws.admin.token';
  const SS_MODE = 'dr0ws.admin.mode';
  const DEFAULT_REPO = { owner: 'Drows233', repo: 'dr0wsmuzic', branch: 'main' };

  const THEMES = [
    { id: 'teal', name: '经典青', code: 'TEAL', sw: { desktop: '#008080', a: '#000080', b: '#1084d0' } },
    { id: 'plum', name: '梅子紫', code: 'PLUM', sw: { desktop: '#5a2a60', a: '#2b0f3e', b: '#91418f' } },
    { id: 'ocean', name: '深海蓝', code: 'OCEAN', sw: { desktop: '#0a3c61', a: '#04203b', b: '#1a78b8' } },
    { id: 'mono', name: '单色灰', code: 'MONO', sw: { desktop: '#2c2c2c', a: '#101010', b: '#5e5e5e' } },
  ];

  const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'];
  const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'webm'];
  const IMAGE_MIME = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'image/avif': 'avif',
  };
  const AUDIO_MIME = {
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/wave': 'wav',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/aac': 'aac',
    'audio/flac': 'flac',
    'audio/x-flac': 'flac',
    'audio/opus': 'opus',
    'audio/webm': 'webm',
  };
  const VIDEO_EXTENSIONS = ['mp4', 'webm'];
  const VIDEO_MIME = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
  };
  const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
  const MAX_AUDIO_BYTES = 30 * 1024 * 1024;
  const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
  const VIDEO_PATH_RE = /^assets\/video\/[A-Za-z0-9._-]+\.(?:mp4|webm)$/i;
  const BACKGROUND_TYPES = ['video', 'image', 'theme'];
  const FOLDS = ['tracks', 'beats', 'images', 'display'];
  const reducedMotionAdmin = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  /* ------------------------------------------------------------------------
     DOM references
     ------------------------------------------------------------------------ */

  const $ = (id) => document.getElementById(id);
  const ui = {
    adminWindow: $('adminWindow'),
    adminDesktop: $('adminDesktop'),
    adminBackdrop: $('adminBackdrop'),
    adminBackdropVideo: $('adminBackdropVideo'),
    adminIcon: $('adminIcon'),
    adminBrand: $('adminBrand'),
    modeBadge: $('modeBadge'),
    bootView: $('bootView'),
    bootText: $('bootText'),
    setupView: $('setupView'),
    connectForm: $('connectForm'),
    ghOwner: $('ghOwner'),
    ghRepo: $('ghRepo'),
    ghBranch: $('ghBranch'),
    ghToken: $('ghToken'),
    ghRemember: $('ghRemember'),
    connectError: $('connectError'),
    connectBtn: $('connectBtn'),
    localBtn: $('localBtn'),
    workspaceView: $('workspaceView'),
    modeText: $('modeText'),
    clearDraftBtn: $('clearDraftBtn'),
    previewDraftBtn: $('previewDraftBtn'),
    openSiteBtn: $('openSiteBtn'),
    disconnectBtn: $('disconnectBtn'),
    foldTracks: $('fold-tracks'),
    foldBeats: $('fold-beats'),
    foldImages: $('fold-images'),
    foldDisplay: $('fold-display'),
    countTracks: $('countTracks'),
    countBeats: $('countBeats'),
    countImages: $('countImages'),
    dirtyText: $('dirtyText'),
    undoBtn: $('undoBtn'),
    publishBtn: $('publishBtn'),
    panelTracks: $('panel-tracks'),
    panelBeats: $('panel-beats'),
    panelImages: $('panel-images'),
    panelDisplay: $('panel-display'),
    listTracks: $('list-tracks'),
    listBeats: $('list-beats'),
    uploadImagesBtn: $('uploadImagesBtn'),
    imageDropzone: $('imageDropzone'),
    assetGrid: $('assetGrid'),
    assetEmpty: $('assetEmpty'),
    displayForm: $('displayForm'),
    siteNameInput: $('siteNameInput'),
    themeGrid: $('themeGrid'),
    iconPreview: $('iconPreview'),
    pickIconBtn: $('pickIconBtn'),
    resetIconBtn: $('resetIconBtn'),
    wallPreview: $('wallPreview'),
    pickWallBtn: $('pickWallBtn'),
    clearWallBtn: $('clearWallBtn'),
    bgTypeGroup: $('bgTypeGroup'),
    bgVideoPreview: $('bgVideoPreview'),
    bgVideoPreviewEl: $('bgVideoPreviewEl'),
    bgVideoName: $('bgVideoName'),
    pickVideoBtn: $('pickVideoBtn'),
    removeVideoBtn: $('removeVideoBtn'),
    trackDialog: $('trackDialog'),
    trackForm: $('trackForm'),
    trackDialogTitle: $('trackDialogTitle'),
    trackDialogClose: $('trackDialogClose'),
    trackError: $('trackError'),
    trackTitle: $('trackTitle'),
    trackCoverPreview: $('trackCoverPreview'),
    trackCoverName: $('trackCoverName'),
    trackCoverPick: $('trackCoverPick'),
    trackCoverClear: $('trackCoverClear'),
    trackCoverNote: $('trackCoverNote'),
    trackAudioInfo: $('trackAudioInfo'),
    trackAudioPick: $('trackAudioPick'),
    trackCancel: $('trackCancel'),
    assetDialog: $('assetDialog'),
    assetDialogTitle: $('assetDialogTitle'),
    assetDialogClose: $('assetDialogClose'),
    pickerGrid: $('pickerGrid'),
    pickerEmpty: $('pickerEmpty'),
    pickerNoneBtn: $('pickerNoneBtn'),
    pickerCancelBtn: $('pickerCancelBtn'),
    videoDialog: $('videoDialog'),
    videoDialogClose: $('videoDialogClose'),
    videoPickerGrid: $('videoPickerGrid'),
    videoPickerEmpty: $('videoPickerEmpty'),
    videoPickerCancelBtn: $('videoPickerCancelBtn'),
    confirmDialog: $('confirmDialog'),
    confirmTitle: $('confirmTitle'),
    confirmClose: $('confirmClose'),
    confirmMessage: $('confirmMessage'),
    confirmCancel: $('confirmCancel'),
    confirmOk: $('confirmOk'),
    toastRegion: $('toastRegion'),
    audioUploadInput: $('audioUploadInput'),
    imageUploadInput: $('imageUploadInput'),
    replaceImageInput: $('replaceImageInput'),
    pickerUploadInput: $('pickerUploadInput'),
    videoUploadInput: $('videoUploadInput'),
  };

  const foldButtons = {
    tracks: ui.foldTracks,
    beats: ui.foldBeats,
    images: ui.foldImages,
    display: ui.foldDisplay,
  };
  const foldPanels = {
    tracks: ui.panelTracks,
    beats: ui.panelBeats,
    images: ui.panelImages,
    display: ui.panelDisplay,
  };

  /* ------------------------------------------------------------------------
     Inline placeholders
     ------------------------------------------------------------------------ */

  const svgData = (svg) =>
    'data:image/svg+xml,' + encodeURIComponent(svg.replace(/\s{2,}/g, ' ').trim());

  const DEFAULT_ICON = svgData(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">
      <rect width="16" height="16" fill="#0b1030"/>
      <rect x="2" y="2" width="12" height="10" fill="#c0c0c0"/>
      <rect x="1" y="12" width="14" height="2" fill="#5a5a5a"/>
      <rect x="3" y="3" width="10" height="7" fill="#03170f"/>
      <path d="M4 7h1v1h1V5h1v4h1V6h1v2h1V5h1v3h1" fill="none" stroke="#62ffae" stroke-width="1"/>
    </svg>`);

  const PLACEHOLDER_TRACK = svgData(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">
      <rect width="32" height="32" fill="#062118"/>
      <path d="M0 8h32M0 16h32M0 24h32M8 0v32M16 0v32M24 0v32" stroke="#0e4a35" stroke-width="1"/>
      <path d="M2 18h4v-4h5v8h5V10h5v12h4v-6h5" fill="none" stroke="#62ffae" stroke-width="2"/>
    </svg>`);

  const PLACEHOLDER_BEAT = svgData(`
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

  const PLACEHOLDER_IMAGE = svgData(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">
      <rect width="32" height="32" fill="#c0c0c0"/>
      <rect x="2" y="2" width="28" height="28" fill="#e9e9e9"/>
      <path d="M5 24l6-8 4 5 4-7 8 10z" fill="#8a8a8a"/>
      <rect x="20" y="6" width="4" height="4" fill="#8a8a8a"/>
    </svg>`);

  /* ------------------------------------------------------------------------
     State
     ------------------------------------------------------------------------ */

  let mode = null; // 'github' | 'local' | null
  let provider = null;
  let repoConfig = null;
  let view = 'loading';

  let state = emptyData();
  let assets = [];
  let videos = []; // background video library (assets/video/*.mp4|webm)
  let pendingFiles = new Map(); // path -> Blob (new / staged uploads)
  let pendingDeletes = new Set(); // existing paths to remove on publish
  let baselineAudio = new Set(); // audio files present at the last load/publish
  let baselineVideos = new Set(); // video files present at the last load/publish
  let savedSignature = '';
  let activeFold = 'tracks';
  let publishing = false;
  let hasLocalDraft = false;

  let dlg = null; // track dialog working state
  let pickerState = null; // { resolve, current }
  let videoPicker = null; // { resolve } for the background video dialog
  let confirmResolver = null;
  let replaceTarget = null;
  let dragInfo = null;

  const previewUrls = new Map();

  /* ------------------------------------------------------------------------
     Tiny helpers
     ------------------------------------------------------------------------ */

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value === undefined || value === null) continue;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else if (key === 'attrs') {
          for (const [name, raw] of Object.entries(value)) {
            if (raw === undefined || raw === null || raw === false) continue;
            if (raw === true) node.setAttribute(name, '');
            else node.setAttribute(name, String(raw));
          }
        } else if (key in node) {
          try {
            node[key] = value;
          } catch (_err) {
            if (value !== false) node.setAttribute(key, String(value));
          }
        } else if (value !== false) {
          node.setAttribute(key, value === true ? '' : String(value));
        }
      }
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function formatTime(seconds) {
    const total = Number(seconds);
    if (!Number.isFinite(total) || total <= 0) return '0:00';
    const s = Math.floor(total);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    return `${m}:${String(sec).padStart(2, '0')}`;
  }

  function formatBytes(size) {
    const n = Number(size) || 0;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB`;
    return `${n} B`;
  }

  function randomToken(length = 6) {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, length);
  }

  function extensionOf(name) {
    const match = /\.([a-zA-Z0-9]+)$/.exec(String(name || ''));
    return match ? match[1].toLowerCase() : '';
  }

  function slugFromName(name) {
    return String(name || '')
      .replace(/\.[^.]+$/, '')
      .normalize('NFKD')
      .replace(/[^\x00-\x7F]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24)
      .replace(/-+$/g, '');
  }

  function fileName(path) {
    const parts = String(path || '').split('/');
    return parts[parts.length - 1] || '';
  }

  function safeCssUrl(url) {
    return String(url).replace(/["\\\n\r]/g, (char) => encodeURIComponent(char));
  }

  function attachFallback(img, fallback) {
    img.addEventListener(
      'error',
      () => {
        if (img.dataset.fb === '1') return;
        img.dataset.fb = '1';
        img.src = fallback;
      },
      { once: true }
    );
  }

  /* ------------------------------------------------------------------------
     Toasts + confirm dialog
     ------------------------------------------------------------------------ */

  function toast(message, type = 'info', timeout = 3800) {
    const node = el('div', {
      class: `toast toast--${type}`,
      attrs: { role: type === 'error' ? 'alert' : 'status' },
      text: message,
    });
    ui.toastRegion.append(node);
    while (ui.toastRegion.children.length > 4) ui.toastRegion.firstElementChild.remove();
    window.setTimeout(() => node.remove(), timeout);
  }

  function askConfirm({ title = '请确认', message = '', okLabel = '确定', cancelLabel = '取消' }) {
    return new Promise((resolve) => {
      if (confirmResolver) {
        const previous = confirmResolver;
        confirmResolver = null;
        previous(false);
      }
      ui.confirmTitle.textContent = title;
      ui.confirmMessage.textContent = message;
      ui.confirmOk.textContent = okLabel;
      ui.confirmCancel.textContent = cancelLabel;
      confirmResolver = resolve;
      if (!ui.confirmDialog.open) ui.confirmDialog.showModal();
      ui.confirmOk.focus();
    });
  }

  function closeConfirm(result) {
    if (!ui.confirmDialog.open) {
      if (confirmResolver) {
        const resolve = confirmResolver;
        confirmResolver = null;
        resolve(result);
      }
      return;
    }
    ui.confirmDialog.close();
    const resolve = confirmResolver;
    confirmResolver = null;
    if (resolve) resolve(result);
  }

  /* ------------------------------------------------------------------------
     Data helpers
     ------------------------------------------------------------------------ */

  function emptyData() {
    return {
      version: 1,
      site: { name: 'dr0ws', theme: 'teal', icon: '', wallpaper: '', background: { type: 'theme', video: '' } },
      tracks: [],
      beats: [],
    };
  }

  function normalizeBackground(raw, wallpaper) {
    const bg = raw && typeof raw === 'object' ? raw : {};
    const video = typeof bg.video === 'string' && VIDEO_PATH_RE.test(bg.video.trim()) ? bg.video.trim() : '';
    let type = BACKGROUND_TYPES.includes(bg.type) ? bg.type : '';
    if (!type) type = video ? 'video' : wallpaper ? 'image' : 'theme';
    if (type === 'video' && !video) type = wallpaper ? 'image' : 'theme';
    if (type === 'image' && !wallpaper) type = bg.video ? 'video' : 'theme';
    return { type, video };
  }

  function repairBackgroundType() {
    const bg = state.site.background;
    if (!bg) return;
    if (bg.type === 'video' && !bg.video) bg.type = state.site.wallpaper ? 'image' : 'theme';
    if (bg.type === 'image' && !state.site.wallpaper) bg.type = bg.video ? 'video' : 'theme';
  }

  function normalizeItem(raw, index, prefix) {
    if (!raw || typeof raw !== 'object') return null;
    const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 80) : '';
    const audio = typeof raw.audio === 'string' ? raw.audio.trim() : '';
    if (!title || !audio) return null;
    const dur = Number(raw.duration);
    const id = typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 80) : `${prefix}_${index}`;
    return {
      id,
      title,
      audio,
      cover: typeof raw.cover === 'string' ? raw.cover.trim() : '',
      duration: Number.isFinite(dur) && dur > 0 ? Math.round(dur * 1000) / 1000 : 0,
    };
  }

  function normalizeAdminData(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const s = src.site && typeof src.site === 'object' ? src.site : {};
    const theme = THEMES.some((entry) => entry.id === s.theme) ? s.theme : 'teal';
    const name = typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 48) : 'dr0ws';

    const normalizeList = (list, prefix) => {
      if (!Array.isArray(list)) return [];
      const out = [];
      const seen = new Set();
      list.forEach((entry, index) => {
        const item = normalizeItem(entry, index, prefix);
        if (!item) return;
        if (seen.has(item.id)) item.id = `${item.id}_${index}`;
        seen.add(item.id);
        out.push(item);
      });
      return out;
    };

    const wallpaper = typeof s.wallpaper === 'string' ? s.wallpaper.trim() : '';
    return {
      version: 1,
      site: {
        name,
        theme,
        icon: typeof s.icon === 'string' ? s.icon.trim() : '',
        wallpaper,
        background: normalizeBackground(s.background, wallpaper),
      },
      tracks: normalizeList(src.tracks, 'trk'),
      beats: normalizeList(src.beats, 'bt'),
    };
  }

  function serializeData() {
    const cleanList = (list) =>
      (Array.isArray(list) ? list : [])
        .map((item) => {
          const dur = Number(item.duration);
          return {
            id: String(item.id || ''),
            title: String(item.title || '').trim().slice(0, 80),
            audio: String(item.audio || ''),
            cover: String(item.cover || ''),
            duration: Number.isFinite(dur) && dur > 0 ? Math.round(dur * 1000) / 1000 : 0,
          };
        })
        .filter((item) => item.id && item.title && item.audio);

    const theme = THEMES.some((entry) => entry.id === state.site.theme) ? state.site.theme : 'teal';
    const wallpaper = String(state.site.wallpaper || '');
    return {
      version: 1,
      site: {
        name: (String(state.site.name || '').trim() || 'dr0ws').slice(0, 48),
        theme,
        icon: String(state.site.icon || ''),
        wallpaper,
        background: normalizeBackground(state.site.background, wallpaper),
      },
      tracks: cleanList(state.tracks),
      beats: cleanList(state.beats),
    };
  }

  function collectAudioPaths(data) {
    const set = new Set();
    [...(data.tracks || []), ...(data.beats || [])].forEach((item) => {
      if (item && item.audio) set.add(item.audio);
    });
    return set;
  }

  function collectVideoPaths(data) {
    const set = new Set();
    const bg = data && data.site && data.site.background;
    if (bg && typeof bg.video === 'string' && VIDEO_PATH_RE.test(bg.video)) set.add(bg.video);
    return set;
  }

  function sanitizeAssets(list, data) {
    const set = new Set();
    (Array.isArray(list) ? list : []).forEach((path) => {
      if (typeof path === 'string' && path.startsWith('assets/images/')) set.add(path);
    });
    // Make sure every in-repo image referenced by the data is represented in the library.
    const referenced = [data.site && data.site.icon, data.site && data.site.wallpaper];
    [...(data.tracks || []), ...(data.beats || [])].forEach((item) => referenced.push(item && item.cover));
    referenced.forEach((path) => {
      if (typeof path === 'string' && path.startsWith('assets/images/') && !set.has(path)) set.add(path);
    });
    return Array.from(set).sort();
  }

  function imagesList() {
    return Array.from(new Set(assets)).sort();
  }

  function sanitizeVideos(list, data) {
    const set = new Set();
    (Array.isArray(list) ? list : []).forEach((path) => {
      if (typeof path === 'string' && VIDEO_PATH_RE.test(path.trim())) set.add(path.trim());
    });
    collectVideoPaths(data).forEach((path) => set.add(path));
    return Array.from(set).sort();
  }

  function videosList() {
    const set = new Set();
    videos.forEach((path) => {
      if (typeof path === 'string' && VIDEO_PATH_RE.test(path)) set.add(path);
    });
    return Array.from(set).sort();
  }

  function videoPathFor(file, ext) {
    const base = slugFromName(file.name) || 'background';
    const taken = new Set([...videosList(), ...pendingFiles.keys(), ...pendingDeletes, ...baselineVideos]);
    let path;
    do {
      path = `assets/video/${base}-${randomToken(6)}.${ext}`;
    } while (taken.has(path));
    return path;
  }

  function uniqueId(prefix) {
    const taken = new Set([...state.tracks, ...state.beats].map((item) => item.id));
    let id;
    do {
      id = `${prefix}_${Date.now().toString(36)}${randomToken(4)}`;
    } while (taken.has(id));
    return id;
  }

  function imagePathFor(file, ext) {
    const base = slugFromName(file.name) || 'image';
    const taken = new Set([...assets, ...pendingFiles.keys(), ...pendingDeletes]);
    let path;
    do {
      path = `assets/images/${base}-${randomToken(6)}.${ext}`;
    } while (taken.has(path));
    return path;
  }

  function audioPathFor(filename, ext, type) {
    const base = slugFromName(filename) || (type === 'beats' ? 'beat' : 'track');
    const taken = new Set([...pendingFiles.keys(), ...collectAudioPaths(serializeData()), ...baselineAudio]);
    let path;
    do {
      path = `assets/audio/${base}-${randomToken(6)}.${ext}`;
    } while (taken.has(path));
    return path;
  }

  /* ------------------------------------------------------------------------
     Staged file URLs
     ------------------------------------------------------------------------ */

  function assetUrl(path) {
    if (!path) return '';
    if (pendingFiles.has(path)) {
      if (!previewUrls.has(path)) {
        try {
          previewUrls.set(path, URL.createObjectURL(pendingFiles.get(path)));
        } catch (_err) {
          return '';
        }
      }
      return previewUrls.get(path);
    }
    try {
      return new URL(path, SITE_BASE).href;
    } catch (_err) {
      return '';
    }
  }

  function revokePreview(path) {
    if (!previewUrls.has(path)) return;
    try {
      URL.revokeObjectURL(previewUrls.get(path));
    } catch (_err) {
      /* ignore */
    }
    previewUrls.delete(path);
  }

  function clearAllPreviewUrls() {
    for (const url of previewUrls.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch (_err) {
        /* ignore */
      }
    }
    previewUrls.clear();
  }

  /* ------------------------------------------------------------------------
     Dirty tracking + publish button state
     ------------------------------------------------------------------------ */

  function currentSignature() {
    return JSON.stringify({
      data: serializeData(),
      images: imagesList(),
      videos: videosList(),
      files: Array.from(pendingFiles.keys()).sort(),
      deletes: Array.from(pendingDeletes).sort(),
    });
  }

  function isDirty() {
    return Boolean(savedSignature) && currentSignature() !== savedSignature;
  }

  function prunePendingMedia() {
    const data = serializeData();
    const audioRefs = collectAudioPaths(data);
    const videoRefs = collectVideoPaths(data);
    const removed = [];
    for (const path of Array.from(pendingFiles.keys())) {
      if (path.startsWith('assets/audio/') && !audioRefs.has(path)) {
        pendingFiles.delete(path);
        removed.push(path);
      } else if (path.startsWith('assets/video/') && !videoRefs.has(path)) {
        pendingFiles.delete(path);
        removed.push(path);
      }
    }
    removed.forEach(revokePreview);
    if (removed.some((path) => path.startsWith('assets/video/'))) {
      videos = videos.filter((path) => !removed.includes(path));
    }
    return removed;
  }

  function updateDirtyUI(dirty) {
    const dirtyNow = typeof dirty === 'boolean' ? dirty : isDirty();
    ui.publishBtn.disabled = publishing || !dirtyNow;
    ui.undoBtn.disabled = publishing || !dirtyNow;

    let text;
    if (publishing) text = mode === 'local' ? '正在保存…' : '正在发布…';
    else if (dirtyNow) text = mode === 'local' ? '有未保存的更改' : '有未发布的更改';
    else if (mode === 'local') text = hasLocalDraft ? '草稿已保存' : '尚未保存';
    else text = '全部更改已发布';

    ui.dirtyText.textContent = text;
    ui.dirtyText.classList.toggle('is-dirty', dirtyNow && !publishing);
  }

  function syncDirtyState() {
    if (!mode) return;
    prunePendingMedia();
    updateDirtyUI(currentSignature() !== savedSignature);
  }

  /* ------------------------------------------------------------------------
     Error messages
     ------------------------------------------------------------------------ */

  function describeGitHubError(error) {
    if (!error) return '操作失败，请重试。';
    const message = String(error.message || '');
    if (/[\u4e00-\u9fff]/.test(message)) return message;

    const status = Number(error.status) || 0;
    const lower = message.toLowerCase();
    if (lower.includes('rate limit')) return 'GitHub API 请求次数超限了，请等几分钟再试。';
    if (status === 401) return 'Token 无效或已过期（401）。请重新生成一个 Token 后再连接。';
    if (status === 403) {
      const tokenDenied = /not accessible by personal access token|write access to repository not granted|resource not accessible/i.test(
        message
      );
      const needsContents = error.acceptedPermissions && /contents=write/i.test(error.acceptedPermissions);
      if (tokenDenied || needsContents) {
        return 'Token 没有本站仓库的写入权限（403，缺少 Contents: Read and write）。请到 GitHub → Settings → Developer settings → Fine-grained tokens 打开这个 Token，把 Contents 改为 Read and write，保存后直接再点一次发布（若重新生成了 Token 则需要重新连接）。';
      }
      return 'Token 权限不足（403）。请确认已为本仓库授予 Contents: Read and write；如果确认权限已开，请检查 Token 是否过期或需要组织 SSO 授权。';
    }
    if (status === 404) {
      return '找不到仓库或 Token 无权访问（404）。请检查 Owner、Repository，以及 Token 是否授权给这个仓库。';
    }
    if (status === 409) return message || '发布冲突：仓库刚刚有了新提交，请重新连接后再试。';
    if (status === 422) return `GitHub 无法处理这次请求（422）：${message || '请检查分支与内容'}`;
    if (status === 0) return message || '无法连接 GitHub API，请检查网络后重试。';
    return message || `GitHub 请求失败（${status}）。`;
  }

  /* ------------------------------------------------------------------------
     View switching + setup
     ------------------------------------------------------------------------ */

  function setView(next) {
    view = next;
    ui.adminWindow.dataset.view = next;
    ui.bootView.hidden = next !== 'loading';
    ui.setupView.hidden = next !== 'setup';
    ui.workspaceView.hidden = next !== 'workspace';
  }

  function guessRepoConfig() {
    const host = window.location.hostname;
    if (host.endsWith('.github.io')) {
      const owner = host.slice(0, -'.github.io'.length);
      const first = decodeURIComponent(window.location.pathname.split('/').filter(Boolean)[0] || '');
      const repo = first && first !== 'admin' ? first : `${owner}.github.io`;
      return { owner, repo, branch: 'main' };
    }
    return { ...DEFAULT_REPO };
  }

  function readStoredConfig() {
    try {
      const raw = window.localStorage.getItem(LS_CONFIG);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.owner !== 'string' || typeof parsed.repo !== 'string') return null;
      if (!parsed.owner || !parsed.repo) return null;
      return {
        owner: parsed.owner,
        repo: parsed.repo,
        branch: typeof parsed.branch === 'string' && parsed.branch ? parsed.branch : 'main',
      };
    } catch (_err) {
      return null;
    }
  }

  function saveStoredConfig(config) {
    try {
      window.localStorage.setItem(LS_CONFIG, JSON.stringify(config));
    } catch (_err) {
      /* private mode — connection still works for this tab */
    }
  }

  /* "Remember on this device": owner/repo/branch + token in this browser's
     localStorage, so the console reconnects by itself next time it is opened.
     Only written when the user ticks the checkbox on their own machine. */
  function readStoredCreds() {
    try {
      const raw = window.localStorage.getItem(LS_CREDS);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const owner = typeof parsed.owner === 'string' ? parsed.owner.trim() : '';
      const repo = typeof parsed.repo === 'string' ? parsed.repo.trim() : '';
      const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
      if (!owner || !repo || !token) return null;
      const branch = typeof parsed.branch === 'string' && parsed.branch.trim() ? parsed.branch.trim() : 'main';
      return { owner, repo, branch, token };
    } catch (_err) {
      return null;
    }
  }

  function saveStoredCreds(creds) {
    try {
      window.localStorage.setItem(LS_CREDS, JSON.stringify(creds));
    } catch (_err) {
      /* private mode — connection still works for this tab */
    }
  }

  function clearStoredCreds() {
    try {
      window.localStorage.removeItem(LS_CREDS);
    } catch (_err) {
      /* ignore */
    }
  }

  function fillSetup(config, token) {
    ui.ghOwner.value = (config && config.owner) || '';
    ui.ghRepo.value = (config && config.repo) || '';
    ui.ghBranch.value = (config && config.branch) || 'main';
    ui.ghToken.value = token || '';
  }

  function showConnectError(message) {
    ui.connectError.textContent = message;
    ui.connectError.hidden = false;
  }

  function hideConnectError() {
    ui.connectError.hidden = true;
    ui.connectError.textContent = '';
  }

  function setConnectBusy(busy) {
    ui.connectBtn.disabled = busy;
    ui.localBtn.disabled = busy;
    ui.connectBtn.textContent = busy ? '连接中…' : '连接仓库';
    ui.localBtn.textContent = busy ? '请稍候…' : '本地试玩（仅此浏览器）';
  }

  function setAdminIcon(url) {
    ui.adminIcon.dataset.fb = '0';
    ui.adminIcon.src = url || DEFAULT_ICON;
    const favicon = document.querySelector('link[rel="icon"]');
    if (favicon) favicon.href = url || DEFAULT_ICON;
  }

  function showSetup(message) {
    provider = null;
    mode = null;
    repoConfig = null;
    ui.modeBadge.hidden = true;
    ui.workspaceView.classList.remove('is-busy');
    if (message) showConnectError(message);
    setAdminIcon('');
    ui.adminBrand.textContent = 'dr0ws';
    document.title = 'dr0ws · 控制台';
    resetAdminBackdrop();
    setView('setup');
  }

  async function connectGitHub({ silent = false } = {}) {
    if (ui.connectBtn.disabled) return;

    const owner = ui.ghOwner.value.trim();
    const repo = ui.ghRepo.value.trim();
    const branch = ui.ghBranch.value.trim() || 'main';
    const token = ui.ghToken.value.trim();

    hideConnectError();
    if (!owner) {
      showConnectError('请填写仓库 Owner。');
      if (!silent) ui.ghOwner.focus();
      return;
    }
    if (!repo) {
      showConnectError('请填写 Repository 名称。');
      if (!silent) ui.ghRepo.focus();
      return;
    }
    if (!token) {
      showConnectError('请填写 Fine-grained personal access token。');
      if (!silent) ui.ghToken.focus();
      return;
    }

    setConnectBusy(true);
    if (view === 'loading') ui.bootText.textContent = '正在恢复 GitHub 连接…';

    try {
      const client = new GitHubProvider({ owner, repo, branch, token });
      const loaded = await client.load();
      if (!silent) await client.verifyWrite();

      provider = client;
      mode = 'github';
      repoConfig = { owner, repo, branch };
      saveStoredConfig(repoConfig);
      try {
        window.sessionStorage.setItem(SS_TOKEN, token);
        window.sessionStorage.removeItem(SS_MODE);
      } catch (_err) {
        /* ignore */
      }
      if (ui.ghRemember && ui.ghRemember.checked) {
        saveStoredCreds({ owner, repo, branch, token });
      } else {
        clearStoredCreds();
      }
      ui.ghToken.value = '';

      applyGithubLoaded(loaded);
      enterWorkspace();
    } catch (error) {
      if (silent && [401, 403, 404].includes(Number(error && error.status))) {
        clearStoredCreds();
        try {
          window.sessionStorage.removeItem(SS_TOKEN);
        } catch (_err) {
          /* ignore */
        }
      }
      if (view === 'loading') setView('setup');
      showConnectError(describeGitHubError(error));
      if (!silent) ui.ghToken.focus();
    } finally {
      setConnectBusy(false);
    }
  }

  function applyGithubLoaded(loaded) {
    state = normalizeAdminData(loaded.data);
    assets = sanitizeAssets(loaded.images, state);
    videos = sanitizeVideos(loaded.videos, state);
    pendingFiles = new Map();
    pendingDeletes = new Set();
    clearAllPreviewUrls();
    baselineAudio = new Set(collectAudioPaths(serializeData()));
    baselineVideos = new Set(videosList());
    savedSignature = currentSignature();
    hasLocalDraft = false;
    activeFold = 'tracks';
  }

  /* ------------------------------------------------------------------------
     Local draft mode
     ------------------------------------------------------------------------ */

  async function readLocalBundle() {
    const draft = await LocalProvider.getDraft();
    if (draft && draft.data) {
      const data = normalizeAdminData(draft.data);
      const files = new Map();
      if (draft.files && typeof draft.files === 'object') {
        Object.entries(draft.files).forEach(([path, blob]) => {
          if (typeof path === 'string' && blob instanceof Blob) files.set(path, blob);
        });
      }
      const deleted = new Set(
        Array.isArray(draft.deletedPaths) ? draft.deletedPaths.filter((path) => typeof path === 'string') : []
      );
      return {
        data,
        images: sanitizeAssets(draft.assets, data),
        videos: sanitizeVideos(draft.videos, data),
        files,
        deleted,
        hasDraft: true,
      };
    }

    const seed = await LocalProvider.loadSeed(SITE_BASE.href);
    const data = normalizeAdminData(seed.data);
    return {
      data,
      images: sanitizeAssets(seed.images, data),
      videos: sanitizeVideos(seed.videos, data),
      files: new Map(),
      deleted: new Set(),
      hasDraft: false,
    };
  }

  function applyLocalBundle(bundle) {
    clearAllPreviewUrls();
    state = bundle.data;
    assets = bundle.images;
    videos = sanitizeVideos(bundle.videos, state);
    pendingFiles = bundle.files;
    pendingDeletes = bundle.deleted;
    baselineAudio = new Set(collectAudioPaths(serializeData()));
    baselineVideos = new Set(videosList());
    hasLocalDraft = bundle.hasDraft;
    savedSignature = currentSignature();
  }

  async function enterLocalMode() {
    if (ui.localBtn.disabled) return;
    hideConnectError();
    ui.localBtn.disabled = true;
    ui.connectBtn.disabled = true;
    ui.localBtn.textContent = '正在准备本地草稿…';

    try {
      const bundle = await readLocalBundle();
      applyLocalBundle(bundle);
      provider = null;
      mode = 'local';
      repoConfig = null;
      activeFold = 'tracks';
      try {
        window.sessionStorage.setItem(SS_MODE, 'local');
      } catch (_err) {
        /* ignore */
      }
      enterWorkspace();
    } catch (error) {
      if (view === 'loading') setView('setup');
      showConnectError(`无法读取本地试玩数据：${error && error.message ? error.message : error}`);
    } finally {
      ui.localBtn.disabled = false;
      ui.connectBtn.disabled = false;
      ui.localBtn.textContent = '本地试玩（仅此浏览器）';
    }
  }

  async function clearLocalDraft() {
    if (mode !== 'local' || publishing) return;
    const ok = await askConfirm({
      title: '清除本地草稿',
      message: '确定清除当前浏览器里的本地草稿吗？\n清除后会回到仓库自带的初始内容，不会影响 GitHub 上的文件。',
      okLabel: '清除草稿',
      cancelLabel: '取消',
    });
    if (!ok) return;

    try {
      // build the seed bundle explicitly, ignoring any saved draft
      const seed = await LocalProvider.loadSeed(SITE_BASE.href);
      const data = normalizeAdminData(seed.data);
      await LocalProvider.clearDraft();
      applyLocalBundle({
        data,
        images: sanitizeAssets(seed.images, data),
        videos: sanitizeVideos(seed.videos, data),
        files: new Map(),
        deleted: new Set(),
        hasDraft: false,
      });
      refreshAll();
      toast('本地草稿已清除，已回到初始内容。', 'success');
    } catch (error) {
      toast(`清除本地草稿失败：${error && error.message ? error.message : error}`, 'error', 5600);
    }
  }

  /* ------------------------------------------------------------------------
     Entering / leaving the workspace
     ------------------------------------------------------------------------ */

  function enterWorkspace() {
    const isLocal = mode === 'local';
    document.querySelector('.statusbar').classList.toggle('is-local', isLocal);

    if (isLocal) {
      ui.modeText.textContent = '本地草稿 · 仅保存在当前浏览器';
      ui.modeBadge.textContent = 'LOCAL';
      ui.previewDraftBtn.hidden = false;
      ui.clearDraftBtn.hidden = false;
      ui.publishBtn.textContent = '保存草稿';
      ui.disconnectBtn.textContent = '退出';
    } else {
      ui.modeText.textContent = `GitHub · ${repoConfig.owner}/${repoConfig.repo}@${repoConfig.branch}`;
      ui.modeBadge.textContent = 'GITHUB';
      ui.previewDraftBtn.hidden = true;
      ui.clearDraftBtn.hidden = true;
      ui.publishBtn.textContent = '发布更改';
      ui.disconnectBtn.textContent = '断开';
    }
    ui.modeBadge.hidden = false;
    ui.workspaceView.classList.remove('is-busy');

    setView('workspace');
    refreshAll();
    selectFold(activeFold || 'tracks');
  }

  async function disconnect() {
    if (!mode || publishing) return;
    const wasLocal = mode === 'local';
    if (isDirty()) {
      const ok = await askConfirm({
        title: wasLocal ? '退出本地试玩' : '断开连接',
        message: wasLocal
          ? '还有未保存的更改，退出后这些更改会丢失（已经保存过的本地草稿会保留）。'
          : '还有未发布的更改，断开后这些更改会丢失。',
        okLabel: '仍然退出',
        cancelLabel: '取消',
      });
      if (!ok) return;
    }

    const nextConfig = repoConfig ? { ...repoConfig } : readStoredConfig() || guessRepoConfig();
    try {
      window.sessionStorage.removeItem(SS_MODE);
      if (mode === 'github') window.sessionStorage.removeItem(SS_TOKEN);
    } catch (_err) {
      /* ignore */
    }
    if (mode === 'github') clearStoredCreds();

    pendingFiles = new Map();
    pendingDeletes = new Set();
    clearAllPreviewUrls();
    savedSignature = '';
    activeFold = 'tracks';
    fillSetup(nextConfig, '');
    hideConnectError();
    showSetup();
    ui.ghToken.value = '';
  }

  /* ------------------------------------------------------------------------
     Workspace rendering
     ------------------------------------------------------------------------ */

  function updateCounts() {
    ui.countTracks.textContent = String(state.tracks.length);
    ui.countBeats.textContent = String(state.beats.length);
    ui.countImages.textContent = String(assets.length);
  }

  function refreshAll() {
    const name = (state.site.name || '').trim() || 'dr0ws';
    ui.adminBrand.textContent = name;
    document.title = `${name} · 控制台`;

    const iconUrl = state.site.icon ? assetUrl(state.site.icon) : '';
    setAdminIcon(iconUrl || DEFAULT_ICON);

    renderItems('tracks');
    renderItems('beats');
    renderImages();
    renderDisplay();
    updateCounts();
    syncDirtyState();
  }

  function selectFold(name, { focus = false } = {}) {
    const next = FOLDS.includes(name) ? name : 'tracks';
    activeFold = next;
    FOLDS.forEach((key) => {
      const button = foldButtons[key];
      const panel = foldPanels[key];
      const active = key === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      panel.hidden = !active;
    });
    if (focus) foldButtons[next].focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------------------
     Tracks / beats list
     ------------------------------------------------------------------------ */

  function placeholderFor(type) {
    return type === 'beats' ? PLACEHOLDER_BEAT : PLACEHOLDER_TRACK;
  }

  function coverSrc(item, type) {
    if (item && item.cover) {
      const url = assetUrl(item.cover);
      if (url) return url;
    }
    return placeholderFor(type);
  }

  function renderItems(type) {
    const container = type === 'tracks' ? ui.listTracks : ui.listBeats;
    const items = state[type] || [];
    const label = type === 'tracks' ? '曲目' : '伴奏';
    container.replaceChildren();

    if (!items.length) {
      container.append(
        el('div', {
          class: 'empty-box',
          text: type === 'tracks' ? '还没有曲目。点击右上角「添加曲目」开始。' : '还没有伴奏。点击右上角「添加伴奏」开始。',
        })
      );
      return;
    }

    const placeholder = placeholderFor(type);
    items.forEach((item, index) => {
      const cover = el('img', {
        class: 'item-row__cover',
        src: coverSrc(item, type),
        alt: '',
        draggable: false,
        attrs: { loading: 'lazy' },
      });
      attachFallback(cover, placeholder);

      const metaChildren = [
        el('span', { class: 'item-row__file', text: fileName(item.audio), title: item.audio }),
        el('span', { class: 'item-row__dot', text: '·', attrs: { 'aria-hidden': 'true' } }),
        el('span', { class: 'item-row__dur', text: formatTime(item.duration) }),
      ];
      const meta = el('div', { class: 'item-row__meta' }, ...metaChildren);

      const main = el(
        'div',
        { class: 'item-row__main' },
        el('div', { class: 'item-row__title', text: item.title, title: item.title }),
        meta
      );

      const handle = el('span', {
        class: 'drag-handle',
        attrs: { draggable: 'true', title: '拖动排序', 'aria-hidden': 'true' },
      });

      const upBtn = el('button', {
        type: 'button',
        class: 'btn btn--small move-btn',
        text: '\u2191',
        disabled: index === 0,
        attrs: { 'data-act': 'up', title: `上移 ${item.title}`, 'aria-label': `上移 ${item.title}` },
      });
      const downBtn = el('button', {
        type: 'button',
        class: 'btn btn--small move-btn',
        text: '\u2193',
        disabled: index === items.length - 1,
        attrs: { 'data-act': 'down', title: `下移 ${item.title}`, 'aria-label': `下移 ${item.title}` },
      });
      const editBtn = el('button', {
        type: 'button',
        class: 'btn btn--small',
        text: '编辑',
        attrs: { 'data-act': 'edit', 'aria-label': `编辑${label} ${item.title}` },
      });
      const delBtn = el('button', {
        type: 'button',
        class: 'btn btn--small btn--danger',
        text: '删除',
        attrs: { 'data-act': 'delete', 'aria-label': `删除${label} ${item.title}` },
      });

      const actions = el('div', { class: 'item-row__actions' }, upBtn, downBtn, editBtn, delBtn);
      const row = el(
        'div',
        { class: 'item-row', dataset: { id: item.id, type } },
        handle,
        cover,
        main,
        actions
      );
      container.append(row);
    });
  }

  function findRow(type, id) {
    const container = type === 'tracks' ? ui.listTracks : ui.listBeats;
    return (
      Array.from(container.querySelectorAll('.item-row')).find((row) => row.dataset.id === id) || null
    );
  }

  function onItemListClick(event) {
    if (publishing) return;
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const row = button.closest('.item-row');
    if (!row) return;
    const type = row.dataset.type;
    const id = row.dataset.id;
    const act = button.dataset.act;

    if (act === 'up') moveItem(type, id, -1);
    else if (act === 'down') moveItem(type, id, 1);
    else if (act === 'edit') openTrackDialog(type, id);
    else if (act === 'delete') deleteItem(type, id);
  }

  function moveItem(type, id, delta) {
    if (publishing) return;
    const list = state[type];
    const from = list.findIndex((item) => item.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    renderItems(type);
    syncDirtyState();

    const row = findRow(type, id);
    if (!row) return;
    const preferred = row.querySelector(
      `[data-act="${delta < 0 ? 'up' : 'down'}"]:not(:disabled)`
    );
    const fallback = row.querySelector('[data-act="edit"]');
    const target = preferred || fallback;
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
    if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
  }

  /* ---- drag & drop reorder (desktop pointer) ---- */

  function clearDropMarks() {
    document
      .querySelectorAll('.item-row.drop-before, .item-row.drop-after')
      .forEach((row) => row.classList.remove('drop-before', 'drop-after'));
  }

  function clearDragVisuals() {
    clearDropMarks();
    document.querySelectorAll('.item-row.is-dragging').forEach((row) => row.classList.remove('is-dragging'));
  }

  function onItemDragStart(event) {
    if (publishing) {
      event.preventDefault();
      return;
    }
    const handle = event.target && event.target.closest ? event.target.closest('.drag-handle') : null;
    if (!handle) {
      event.preventDefault();
      return;
    }
    const row = handle.closest('.item-row');
    if (!row) return;
    dragInfo = { type: row.dataset.type, id: row.dataset.id };
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      try {
        event.dataTransfer.setData('text/plain', row.dataset.id);
        event.dataTransfer.setDragImage(row, 28, 22);
      } catch (_err) {
        /* some browsers are picky about setDragImage during synthetic events */
      }
    }
    window.requestAnimationFrame(() => {
      if (dragInfo) row.classList.add('is-dragging');
    });
  }

  function onItemDragOver(event) {
    if (!dragInfo) return;
    const container = event.currentTarget;
    const type = container === ui.listTracks ? 'tracks' : 'beats';
    if (dragInfo.type !== type) return;
    if (!container.querySelector('.item-row')) return;

    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';

    clearDropMarks();
    const target = event.target && event.target.closest ? event.target.closest('.item-row') : null;
    if (target && target.dataset.id !== dragInfo.id) {
      const rect = target.getBoundingClientRect();
      const after = event.clientY > rect.top + rect.height / 2;
      target.classList.add(after ? 'drop-after' : 'drop-before');
    } else if (!target) {
      const rows = container.querySelectorAll('.item-row:not(.is-dragging)');
      const last = rows[rows.length - 1];
      if (last) last.classList.add('drop-after');
    }
  }

  function onItemDrop(event) {
    if (!dragInfo) return;
    const container = event.currentTarget;
    const type = container === ui.listTracks ? 'tracks' : 'beats';
    if (dragInfo.type !== type) return;
    event.preventDefault();

    const marker = container.querySelector('.item-row.drop-before, .item-row.drop-after');
    const dragged = dragInfo;
    // Read the marker before clearDragVisuals() strips its drop-* class.
    const beforeId = marker && marker.classList.contains('drop-before') ? marker.dataset.id : null;
    const afterId = marker && marker.classList.contains('drop-after') ? marker.dataset.id : null;
    dragInfo = null;
    clearDragVisuals();

    if (!beforeId && !afterId) return;
    reorderByDrop(type, dragged.id, beforeId, afterId);
  }

  function onItemDragEnd() {
    dragInfo = null;
    clearDragVisuals();
  }

  function reorderByDrop(type, draggedId, beforeId, afterId) {
    if (publishing) return;
    if (!beforeId && !afterId) return;
    const list = state[type];
    const from = list.findIndex((item) => item.id === draggedId);
    if (from < 0) return;

    const [moved] = list.splice(from, 1);
    let to;
    if (beforeId) {
      to = list.findIndex((item) => item.id === beforeId);
      if (to < 0) to = list.length;
    } else {
      to = list.findIndex((item) => item.id === afterId);
      to = to < 0 ? list.length : to + 1;
    }
    list.splice(to, 0, moved);
    renderItems(type);
    syncDirtyState();
  }

  async function deleteItem(type, id) {
    if (publishing) return;
    const list = state[type];
    const index = list.findIndex((item) => item.id === id);
    if (index < 0) return;
    const item = list[index];
    const label = type === 'tracks' ? '曲目' : '伴奏';

    const ok = await askConfirm({
      title: `删除${label}`,
      message: `确定删除${label}「${item.title}」吗？\n发布后，它的音频文件会从仓库中移除（如果未被其他条目使用）。`,
      okLabel: '删除',
      cancelLabel: '取消',
    });
    if (!ok) return;

    const currentIndex = state[type].findIndex((entry) => entry.id === id);
    if (currentIndex < 0) return;
    state[type].splice(currentIndex, 1);
    renderItems(type);
    renderImages();
    updateCounts();
    syncDirtyState();
    toast(`已删除${label}「${item.title}」，发布后生效。`, 'info');
  }

  /* ------------------------------------------------------------------------
     Track dialog
     ------------------------------------------------------------------------ */

  function showTrackError(message) {
    ui.trackError.textContent = message;
    ui.trackError.hidden = false;
  }

  function hideTrackError() {
    ui.trackError.hidden = true;
    ui.trackError.textContent = '';
  }

  function renderCoverNote() {
    const note = dlg && dlg.coverNote;
    if (!note || !note.text) {
      ui.trackCoverNote.hidden = true;
      ui.trackCoverNote.textContent = '';
      delete ui.trackCoverNote.dataset.tone;
      return;
    }
    ui.trackCoverNote.hidden = false;
    ui.trackCoverNote.textContent = note.text;
    ui.trackCoverNote.dataset.tone = note.tone || 'info';
  }

  function renderTrackDialogCover() {
    if (!dlg) return;
    const placeholder = placeholderFor(dlg.type);
    const url = dlg.cover ? assetUrl(dlg.cover) || placeholder : placeholder;
    ui.trackCoverPreview.dataset.fb = '0';
    ui.trackCoverPreview.src = url;
    ui.trackCoverName.textContent = dlg.cover ? fileName(dlg.cover) : '未选择封面';
    ui.trackCoverName.title = dlg.cover || '';
    ui.trackCoverClear.disabled = !dlg.cover;
    renderCoverNote();
  }

  function renderTrackAudioInfo() {
    if (!dlg) return;
    if (dlg.audioBusy) {
      ui.trackAudioInfo.textContent = `正在读取音频信息（时长与内置封面）：${dlg.audioName}…`;
      return;
    }
    if (dlg.audioFile) {
      const prefix = dlg.id ? '新文件' : '已选择';
      const suffix = dlg.id ? ' · 确定后替换' : '';
      ui.trackAudioInfo.textContent = `${prefix}：${dlg.audioName} · ${formatTime(dlg.audioDuration)}${suffix}`;
      return;
    }
    if (dlg.audioPath) {
      ui.trackAudioInfo.textContent = `当前文件：${fileName(dlg.audioPath)} · ${formatTime(dlg.audioDuration)}`;
      return;
    }
    ui.trackAudioInfo.textContent = '尚未选择音频';
  }

  function openTrackDialog(type, id) {
    if (publishing) return;
    if (!state[type]) return;
    const label = type === 'tracks' ? '曲目' : '伴奏';
    const existing = id ? state[type].find((item) => item.id === id) : null;
    if (id && !existing) return;

    if (ui.trackDialog.open) {
      dlg = null;
      ui.trackDialog.close();
    }

    dlg = existing
      ? {
          type,
          id: existing.id,
          cover: existing.cover || '',
          coverTouched: false,
          autoCoverPath: '',
          coverNote: {
            tone: 'info',
            text: existing.cover
              ? '当前封面。替换音频时会自动读取新音频的内置封面；也可以手动选择图片。'
              : '选择音频后会自动读取其内置封面；也可以手动选择图片。',
          },
          audioPath: existing.audio,
          audioFile: null,
          audioName: '',
          audioExt: extensionOf(existing.audio) || 'mp3',
          audioDuration: Number(existing.duration) || 0,
          audioBusy: false,
          seq: 0,
        }
      : {
          type,
          id: null,
          cover: '',
          coverTouched: false,
          autoCoverPath: '',
          coverNote: {
            tone: 'info',
            text: '选择音频后会自动读取音频自带的封面（MP3 / FLAC / M4A / OGG）；也可以先手动选择图片。',
          },
          audioPath: '',
          audioFile: null,
          audioName: '',
          audioExt: '',
          audioDuration: 0,
          audioBusy: false,
          seq: 0,
        };

    ui.trackDialogTitle.textContent = `${existing ? '编辑' : '添加'}${label}`;
    ui.trackTitle.value = existing ? existing.title : '';
    hideTrackError();
    renderTrackDialogCover();
    renderTrackAudioInfo();

    ui.trackDialog.showModal();
    window.setTimeout(() => {
      if (dlg && ui.trackDialog.open) {
        ui.trackTitle.focus();
        ui.trackTitle.select();
      }
    }, 0);
  }

  function closeTrackDialog() {
    if (!ui.trackDialog.open) {
      dlg = null;
      return;
    }
    // If the dialog is cancelled, drop a cover that was auto-staged from the
    // audio file and never attached to an item. Saved items keep their cover.
    if (dlg) dropAutoCover();
    dlg = null;
    ui.trackDialog.close();
  }

  function getFileExtFor(file, allowed, mimeMap) {
    const fromName = extensionOf(file.name);
    if (fromName) return allowed.includes(fromName) ? fromName : '';
    const fromMime = mimeMap[file.type];
    return fromMime && allowed.includes(fromMime) ? fromMime : '';
  }

  function validateAudioFile(file) {
    const ext = getFileExtFor(file, AUDIO_EXTENSIONS, AUDIO_MIME);
    if (!ext) {
      return { ok: false, error: '只支持 MP3 / WAV / OGG / M4A / AAC / FLAC / OPUS / WEBM 音频文件。' };
    }
    if (file.size === 0) return { ok: false, error: '这个音频文件是空的，请换一个文件。' };
    if (file.size > MAX_AUDIO_BYTES) {
      return { ok: false, error: '音频文件不能超过 30 MB。过大的文件建议先压缩成 MP3（128–192 kbps）再上传。' };
    }
    return { ok: true, ext };
  }

  function validateImageFile(file) {
    const ext = getFileExtFor(file, IMAGE_EXTENSIONS, IMAGE_MIME);
    if (!ext) {
      return { ok: false, error: `「${file.name}」不是支持的图片格式（PNG / JPG / WebP / GIF / SVG / AVIF）。` };
    }
    if (file.size === 0) return { ok: false, error: `「${file.name}」是空文件，无法使用。` };
    if (file.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: `「${file.name}」超过 8 MB，请压缩后再上传。` };
    }
    return { ok: true, ext };
  }

  function validateVideoFile(file) {
    const ext = getFileExtFor(file, VIDEO_EXTENSIONS, VIDEO_MIME);
    if (!ext) {
      return { ok: false, error: `「${file.name}」不是支持的视频格式（MP4 / WebM）。` };
    }
    if (file.size === 0) return { ok: false, error: `「${file.name}」是空文件，无法使用。` };
    if (file.size > MAX_VIDEO_BYTES) {
      return { ok: false, error: `「${file.name}」超过 50 MB，请压缩或裁剪后再上传。` };
    }
    return { ok: true, ext };
  }

  function probeAudioDuration(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const probe = new Audio();
      let settled = false;
      let timer = 0;

      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        probe.removeAttribute('src');
        try {
          probe.load();
        } catch (_err) {
          /* ignore */
        }
        URL.revokeObjectURL(url);
        fn(value);
      };

      timer = window.setTimeout(() => {
        finish(reject, new Error('读取音频时长超时，请确认文件可以正常播放（推荐 MP3）。'));
      }, 15000);

      probe.preload = 'metadata';
      probe.addEventListener(
        'loadedmetadata',
        () => {
          const total = Number(probe.duration);
          if (Number.isFinite(total) && total > 0) finish(resolve, Math.round(total * 1000) / 1000);
          else finish(reject, new Error('无法读取音频时长，请换一个文件（推荐 MP3）。'));
        },
        { once: true }
      );
      probe.addEventListener(
        'error',
        () => finish(reject, new Error('浏览器无法解码这个音频文件，请换成常见格式（MP3 / WAV / OGG / M4A）。')),
        { once: true }
      );
      probe.src = url;
      probe.load();
    });
  }

  function readAudioCover(file) {
    if (!CoverReader || typeof CoverReader.readEmbeddedCover !== 'function') {
      return Promise.resolve({ ok: false, reason: 'error', message: '封面读取组件未加载' });
    }
    return CoverReader.readEmbeddedCover(file).catch((error) => ({
      ok: false,
      reason: 'error',
      message: error && error.message ? error.message : '',
    }));
  }

  function coverFailureNote(result, keepCurrent) {
    const keep = keepCurrent ? '沿用当前封面；' : '';
    const reason = result && result.reason;
    if (reason === 'none') {
      return {
        tone: 'warn',
        text: `这个音频里没有内置封面，${keep}请点「选择图片」手动添加封面（不影响音频导入）。`,
      };
    }
    if (reason === 'unsupported') {
      return {
        tone: 'warn',
        text: `这种音频格式通常不带内置封面，${keep}请点「选择图片」手动添加封面（不影响音频导入）。`,
      };
    }
    if (reason === 'unsupported-image') {
      return {
        tone: 'warn',
        text: `内置封面是浏览器不能直接使用的图片格式（如 BMP），${keep}请手动转换成 JPG / PNG 后再选择（不影响音频导入）。`,
      };
    }
    if (reason === 'too-large') {
      const size = result && result.size ? `（${formatBytes(result.size)}）` : '';
      return {
        tone: 'warn',
        text: `内置封面超过 8 MB${size}，无法自动使用，${keep}请手动选择一张较小的封面（不影响音频导入）。`,
      };
    }
    return {
      tone: 'warn',
      text: `读取内置封面失败${result && result.message ? `（${result.message}）` : ''}，${keep}不影响音频导入，可手动选择封面。`,
    };
  }

  function refreshImageLibrary() {
    renderImages();
    updateCounts();
    if (mode) syncDirtyState();
  }

  // Removes an auto-extracted cover that is staged as a pending upload but no
  // longer referenced by any item. Never touches images from the repository.
  function releaseStagedCover(path) {
    if (!path || !pendingFiles.has(path)) return false;
    if ([...state.tracks, ...state.beats].some((item) => item.cover === path)) return false;
    pendingFiles.delete(path);
    revokePreview(path);
    assets = assets.filter((p) => p !== path);
    refreshImageLibrary();
    return true;
  }

  function dropAutoCover() {
    if (!dlg || !dlg.autoCoverPath) return;
    const path = dlg.autoCoverPath;
    dlg.autoCoverPath = '';
    if (dlg.cover === path) dlg.cover = '';
    releaseStagedCover(path);
  }

  function applyEmbeddedCover(file, result) {
    if (!dlg) return;
    const hadCover = Boolean(dlg.cover);
    if (!result || !result.ok) {
      dlg.coverNote = coverFailureNote(result, hadCover);
      return;
    }
    if (!result.ext || !IMAGE_EXTENSIONS.includes(result.ext) || !result.bytes) {
      dlg.coverNote = coverFailureNote({ reason: 'unsupported-image' }, hadCover);
      return;
    }
    if (result.bytes.length > MAX_IMAGE_BYTES) {
      dlg.coverNote = coverFailureNote({ reason: 'too-large', size: result.bytes.length }, hadCover);
      return;
    }
    const label = `${result.label || String(result.ext).toUpperCase()} · ${formatBytes(result.bytes.length)}`;
    if (dlg.coverTouched) {
      dlg.coverNote = {
        tone: 'info',
        text: `音频里带有内置封面（${label}），但你已经手动指定了封面，保留手动选择。点「移除封面」后重新选择音频可再次自动读取。`,
      };
      return;
    }
    const prevAuto = dlg.autoCoverPath;
    if (prevAuto) {
      dlg.autoCoverPath = '';
      if (dlg.cover === prevAuto) dlg.cover = '';
      releaseStagedCover(prevAuto);
    }
    // imagePathFor() slugifies + truncates to 24 chars, so keep "-cover" inside that budget.
    const base = (slugFromName(file.name) || 'audio').slice(0, 18).replace(/-+$/, '') || 'audio';
    const coverFile = new File([result.bytes], `${base}-cover.${result.ext}`, { type: result.mime });
    const path = storeNewImage(coverFile, result.ext);
    dlg.autoCoverPath = path;
    dlg.cover = path;
    dlg.coverNote = {
      tone: 'ok',
      text: `已自动读取音频内置封面（${label}），无需再手动选图；想换图可点「选择图片」。`,
    };
    refreshImageLibrary();
  }

  function onAudioChosen() {
    const file = ui.audioUploadInput.files && ui.audioUploadInput.files[0];
    ui.audioUploadInput.value = '';
    if (!file || !dlg) return;

    hideTrackError();
    const check = validateAudioFile(file);
    if (!check.ok) {
      showTrackError(check.error);
      return;
    }

    const previous = {
      audioFile: dlg.audioFile,
      audioPath: dlg.audioPath,
      audioName: dlg.audioName,
      audioExt: dlg.audioExt,
      audioDuration: dlg.audioDuration,
      coverNote: dlg.coverNote,
    };
    const seq = ++dlg.seq;
    dlg.audioBusy = true;
    dlg.audioName = file.name;
    dlg.coverNote = { tone: 'info', text: '正在读取音频内置封面…' };
    renderTrackAudioInfo();
    renderCoverNote();

    // Duration and embedded cover are read in parallel; a cover failure never
    // blocks the audio import.
    const coverTask = readAudioCover(file);
    const durationTask = probeAudioDuration(file);

    Promise.all([durationTask, coverTask])
      .then(([total, coverResult]) => {
        if (!dlg || dlg.seq !== seq) return;
        dlg.audioBusy = false;
        dlg.audioFile = file;
        dlg.audioPath = '';
        dlg.audioExt = check.ext;
        dlg.audioName = file.name;
        dlg.audioDuration = total;

        if (!ui.trackTitle.value.trim()) {
          const guess = file.name
            .replace(/\.[^.]+$/, '')
            .replace(/_+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 80);
          if (guess) ui.trackTitle.value = guess;
        }
        applyEmbeddedCover(file, coverResult);
        renderTrackAudioInfo();
        renderTrackDialogCover();
      })
      .catch((error) => {
        if (!dlg || dlg.seq !== seq) return;
        dlg.audioBusy = false;
        Object.assign(dlg, previous);
        renderTrackAudioInfo();
        renderCoverNote();
        showTrackError(error && error.message ? error.message : '无法读取音频文件，请换一个文件试试。');
      });
  }

  async function onTrackCoverPick() {
    if (!dlg) return;
    const picked = await pickAsset({
      title: '选择封面',
      current: dlg.cover,
      noneLabel: '不使用封面',
    });
    if (!dlg || picked === null) return;
    const prevAuto = dlg.autoCoverPath;
    dlg.coverTouched = true;
    dlg.cover = picked || '';
    dlg.autoCoverPath = picked && picked === prevAuto ? prevAuto : '';
    if (prevAuto && picked !== prevAuto) releaseStagedCover(prevAuto);
    dlg.coverNote = picked
      ? { tone: 'info', text: '已手动选择封面。' }
      : { tone: 'info', text: '已设为不使用封面；之后可随时手动选择，或重新选择音频来读取内置封面。' };
    renderTrackDialogCover();
  }

  function onTrackSubmit(event) {
    event.preventDefault();
    if (!dlg || publishing) return;

    const title = ui.trackTitle.value.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!title) {
      showTrackError('请填写标题。');
      ui.trackTitle.focus();
      return;
    }
    if (dlg.audioBusy) {
      showTrackError('正在读取音频信息，请稍候再点确定。');
      return;
    }
    if (!dlg.audioFile && !dlg.audioPath) {
      showTrackError('请选择一个音频文件。');
      ui.trackAudioPick.focus();
      return;
    }

    const type = dlg.type;
    const editingId = dlg.id;
    let audio = dlg.audioPath;
    let total = Number(dlg.audioDuration) || 0;

    if (dlg.audioFile) {
      audio = audioPathFor(dlg.audioName || 'audio', dlg.audioExt || 'mp3', type);
      pendingFiles.set(audio, dlg.audioFile);
    }

    const prev = editingId ? state[type].find((item) => item.id === editingId) : null;
    if (prev) {
      prev.title = title;
      prev.audio = audio;
      prev.cover = dlg.cover || '';
      prev.duration = Math.round(total * 1000) / 1000;
    } else {
      state[type].push({
        id: uniqueId(type === 'tracks' ? 'trk' : 'bt'),
        title,
        audio,
        cover: dlg.cover || '',
        duration: Math.round(total * 1000) / 1000,
      });
    }

    const wasEdit = Boolean(prev);
    const newId = wasEdit ? prev.id : state[type][state[type].length - 1].id;
    const label = type === 'tracks' ? '曲目' : '伴奏';
    closeTrackDialog();

    renderItems(type);
    renderImages();
    updateCounts();
    syncDirtyState();

    if (!wasEdit) {
      const row = findRow(type, newId);
      if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
    }
    toast(wasEdit ? `已更新${label}「${title}」。` : `已添加${label}「${title}」。`, 'success');
  }

  /* ------------------------------------------------------------------------
     Image library
     ------------------------------------------------------------------------ */

  function usagesOf(path) {
    const usages = [];
    if (state.site.icon === path) usages.push('站点图标');
    if (state.site.wallpaper === path) usages.push('背景图片');
    if (state.tracks.some((item) => item.cover === path)) {
      const first = state.tracks.find((item) => item.cover === path);
      const count = state.tracks.filter((item) => item.cover === path).length;
      usages.push(count > 1 ? `曲目封面 ×${count}` : `曲目「${first.title}」`);
    }
    if (state.beats.some((item) => item.cover === path)) {
      const first = state.beats.find((item) => item.cover === path);
      const count = state.beats.filter((item) => item.cover === path).length;
      usages.push(count > 1 ? `伴奏封面 ×${count}` : `伴奏「${first.title}」`);
    }
    return usages;
  }

  function renderImages() {
    ui.assetGrid.replaceChildren();
    const list = imagesList();
    ui.assetEmpty.hidden = list.length > 0;

    list.forEach((path) => {
      const thumb = el('img', {
        src: assetUrl(path) || PLACEHOLDER_IMAGE,
        alt: '',
        draggable: false,
        attrs: { loading: 'lazy' },
      });
      attachFallback(thumb, PLACEHOLDER_IMAGE);

      const badges = [];
      if (pendingFiles.has(path)) badges.push(el('span', { class: 'badge badge--new', text: '待发布' }));
      const usages = usagesOf(path);
      usages.slice(0, 2).forEach((usage) => badges.push(el('span', { class: 'badge', text: usage, title: usage })));
      if (usages.length > 2) {
        badges.push(
          el('span', { class: 'badge badge--muted', text: `+${usages.length - 2}`, title: usages.join('、') })
        );
      }
      if (!badges.length) badges.push(el('span', { class: 'badge badge--muted', text: '未使用' }));

      const card = el(
        'div',
        { class: 'asset-card', dataset: { path }, attrs: { title: path } },
        el('div', { class: 'asset-card__thumb' }, thumb),
        el('div', { class: 'asset-card__name', text: fileName(path), title: path }),
        el('div', { class: 'asset-card__badges' }, badges),
        el(
          'div',
          { class: 'asset-card__actions' },
          el('button', {
            type: 'button',
            class: 'btn btn--small',
            text: '替换',
            attrs: { 'data-act': 'replace', 'aria-label': `替换图片 ${fileName(path)}` },
          }),
          el('button', {
            type: 'button',
            class: 'btn btn--small btn--danger',
            text: '删除',
            attrs: { 'data-act': 'delete', 'aria-label': `删除图片 ${fileName(path)}` },
          })
        )
      );
      ui.assetGrid.append(card);
    });
  }

  function refreshAfterAssetChange() {
    renderImages();
    renderItems('tracks');
    renderItems('beats');
    renderDisplay();
    updateCounts();
    syncDirtyState();
  }

  function storeNewImage(file, ext) {
    const path = imagePathFor(file, ext);
    pendingFiles.set(path, file);
    assets.push(path);
    assets.sort();
    return path;
  }

  async function handleImageFiles(fileList) {
    if (publishing) return [];
    const files = Array.from(fileList || []);
    if (!files.length) return [];

    const added = [];
    const errors = [];
    for (const file of files) {
      const check = validateImageFile(file);
      if (!check.ok) {
        errors.push(check.error);
        continue;
      }
      added.push(storeNewImage(file, check.ext));
    }

    if (added.length) {
      refreshAfterAssetChange();
      toast(
        added.length === 1
          ? `已添加图片 ${fileName(added[0])}，发布后生效。`
          : `已添加 ${added.length} 张图片，发布后生效。`,
        'success'
      );
    }
    errors.slice(0, 3).forEach((message) => toast(message, 'error', 5600));
    if (errors.length > 3) toast(`另有 ${errors.length - 3} 个文件未通过检查。`, 'error', 5400);
    return added;
  }

  async function addImageFromPicker(file) {
    const check = validateImageFile(file);
    if (!check.ok) return { ok: false, error: check.error };
    const path = storeNewImage(file, check.ext);
    refreshAfterAssetChange();
    return { ok: true, path };
  }

  function clearImageRefs(path) {
    if (state.site.icon === path) state.site.icon = '';
    if (state.site.wallpaper === path) state.site.wallpaper = '';
    ['tracks', 'beats'].forEach((type) => {
      state[type].forEach((item) => {
        if (item.cover === path) item.cover = '';
      });
    });
    repairBackgroundType();
  }

  function replaceAsset(oldPath, file, ext) {
    if (!assets.includes(oldPath)) return;
    const newPath = imagePathFor(file, ext);

    pendingFiles.set(newPath, file);
    const index = assets.indexOf(oldPath);
    if (index >= 0) assets[index] = newPath;
    else assets.push(newPath);
    assets = imagesList();

    if (pendingFiles.has(oldPath) && oldPath !== newPath) {
      pendingFiles.delete(oldPath);
      revokePreview(oldPath);
    } else {
      pendingDeletes.add(oldPath);
    }

    let refs = 0;
    if (state.site.icon === oldPath) {
      state.site.icon = newPath;
      refs += 1;
    }
    if (state.site.wallpaper === oldPath) {
      state.site.wallpaper = newPath;
      refs += 1;
    }
    ['tracks', 'beats'].forEach((type) => {
      state[type].forEach((item) => {
        if (item.cover === oldPath) {
          item.cover = newPath;
          refs += 1;
        }
      });
    });

    refreshAfterAssetChange();
    toast(
      `已替换为 ${fileName(newPath)}${refs ? '，并同步了引用它的位置' : ''}。发布后生效。`,
      'success'
    );
  }

  async function removeAsset(path) {
    if (publishing) return;
    if (!assets.includes(path)) return;
    const usages = usagesOf(path);
    const usageLine = usages.length
      ? `\n它正被以下位置使用：${usages.join('、')}。删除后，这些位置会恢复默认样式。`
      : '';

    const ok = await askConfirm({
      title: '删除图片',
      message: `确定删除图片 ${fileName(path)} 吗？${usageLine}\n发布后，这个文件会从仓库中移除。`,
      okLabel: '删除',
      cancelLabel: '取消',
    });
    if (!ok) return;
    if (!assets.includes(path)) return;

    clearImageRefs(path);
    assets = assets.filter((item) => item !== path);
    if (pendingFiles.has(path)) {
      pendingFiles.delete(path);
      revokePreview(path);
    } else {
      pendingDeletes.add(path);
    }
    refreshAfterAssetChange();
    toast('图片已删除，发布后生效。', 'info');
  }

  function onAssetGridClick(event) {
    if (publishing) return;
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const card = button.closest('.asset-card');
    if (!card) return;
    const path = card.dataset.path;
    if (button.dataset.act === 'replace') {
      replaceTarget = path;
      ui.replaceImageInput.value = '';
      ui.replaceImageInput.click();
    } else if (button.dataset.act === 'delete') {
      removeAsset(path);
    }
  }

  function onReplaceImageChosen() {
    const file = ui.replaceImageInput.files && ui.replaceImageInput.files[0];
    ui.replaceImageInput.value = '';
    const oldPath = replaceTarget;
    replaceTarget = null;
    if (!file || !oldPath || !assets.includes(oldPath)) return;

    const check = validateImageFile(file);
    if (!check.ok) {
      toast(check.error, 'error', 5600);
      return;
    }
    replaceAsset(oldPath, file, check.ext);
  }

  function hasDraggedFiles(event) {
    const dt = event.dataTransfer;
    if (!dt) return false;
    if (dt.files && dt.files.length) return true;
    return Array.from(dt.types || []).includes('Files');
  }

  function onDropzoneDragOver(event) {
    if (dragInfo || !hasDraggedFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    ui.imageDropzone.classList.add('is-over');
  }

  function onDropzoneDrop(event) {
    ui.imageDropzone.classList.remove('is-over');
    if (dragInfo) return;
    const files = event.dataTransfer && event.dataTransfer.files;
    if (!files || !files.length) return;
    event.preventDefault();
    handleImageFiles(Array.from(files));
  }

  /* ------------------------------------------------------------------------
     Asset picker dialog
     ------------------------------------------------------------------------ */

  function pickAsset({ title = '选择图片', current = '', noneLabel = null }) {
    if (pickerState) {
      const previous = pickerState;
      pickerState = null;
      previous.resolve(null);
      if (ui.assetDialog.open) ui.assetDialog.close();
    }
    return new Promise((resolve) => {
      pickerState = { resolve, current: current || '' };
      ui.assetDialogTitle.textContent = title;
      ui.pickerNoneBtn.hidden = noneLabel === null;
      ui.pickerNoneBtn.textContent = noneLabel || '不使用';
      renderPickerGrid();
      if (!ui.assetDialog.open) ui.assetDialog.showModal();
    });
  }

  function renderPickerGrid() {
    if (!pickerState) return;
    ui.pickerGrid.replaceChildren();

    const uploadTile = el(
      'button',
      {
        type: 'button',
        class: 'picker-item picker-upload',
        attrs: { title: '上传新图片' },
      },
      el('span', { class: 'picker-upload__plus', text: '+', attrs: { 'aria-hidden': 'true' } }),
      el('span', { text: '上传新图片' }),
      el('span', { class: 'picker-upload__hint', text: 'PNG / JPG / WebP / GIF / SVG' })
    );
    uploadTile.addEventListener('click', () => {
      if (publishing) return;
      ui.pickerUploadInput.value = '';
      ui.pickerUploadInput.click();
    });
    ui.pickerGrid.append(uploadTile);

    const list = imagesList();
    list.forEach((path) => {
      const image = el('img', {
        src: assetUrl(path) || PLACEHOLDER_IMAGE,
        alt: '',
        draggable: false,
        attrs: { loading: 'lazy' },
      });
      attachFallback(image, PLACEHOLDER_IMAGE);

      const current = path === pickerState.current;
      const item = el(
        'button',
        {
          type: 'button',
          class: `picker-item${current ? ' is-current' : ''}`,
          attrs: {
            title: path,
            'aria-label': fileName(path),
            'aria-pressed': current ? 'true' : 'false',
          },
        },
        el('span', { class: 'picker-item__thumb' }, image),
        el('span', { class: 'picker-item__name', text: fileName(path) })
      );
      item.addEventListener('click', () => finishPicker(path));
      ui.pickerGrid.append(item);
    });

    ui.pickerEmpty.hidden = list.length > 0;
  }

  function finishPicker(value) {
    if (!pickerState) {
      if (ui.assetDialog.open) ui.assetDialog.close();
      return;
    }
    const resolve = pickerState.resolve;
    pickerState = null;
    if (ui.assetDialog.open) ui.assetDialog.close();
    resolve(value);
  }

  async function onPickerUploadChosen() {
    const file = ui.pickerUploadInput.files && ui.pickerUploadInput.files[0];
    ui.pickerUploadInput.value = '';
    if (!file || !pickerState) return;

    const tile = ui.pickerGrid.querySelector('.picker-upload');
    if (tile) tile.classList.add('is-uploading');

    const result = await addImageFromPicker(file);
    if (!pickerState) return;

    if (!result.ok) {
      toast(result.error, 'error', 5600);
      if (tile) tile.classList.remove('is-uploading');
      return;
    }
    finishPicker(result.path);
    toast(`已添加并选择 ${fileName(result.path)}，发布后生效。`, 'success');
  }

  /* ------------------------------------------------------------------------
     Background video picker dialog
     ------------------------------------------------------------------------ */

  function pickVideo() {
    if (videoPicker) {
      const previous = videoPicker;
      videoPicker = null;
      previous.resolve(null);
      if (ui.videoDialog.open) ui.videoDialog.close();
    }
    return new Promise((resolve) => {
      videoPicker = { resolve };
      renderVideoPickerGrid();
      if (!ui.videoDialog.open) ui.videoDialog.showModal();
    });
  }

  function finishVideoPicker(value) {
    const current = videoPicker;
    videoPicker = null;
    if (ui.videoDialog.open) ui.videoDialog.close();
    if (current) current.resolve(value);
  }

  function renderVideoPickerGrid() {
    if (!videoPicker) return;
    ui.videoPickerGrid.replaceChildren();

    const uploadTile = el(
      'button',
      {
        type: 'button',
        class: 'picker-item picker-upload picker-upload--video',
        attrs: { title: '上传新视频' },
      },
      el('span', { class: 'picker-upload__plus', text: '+', attrs: { 'aria-hidden': 'true' } }),
      el('span', { text: '上传新视频' }),
      el('span', { class: 'picker-upload__hint', text: 'MP4 / WebM' })
    );
    uploadTile.addEventListener('click', () => {
      if (publishing) return;
      ui.videoUploadInput.value = '';
      ui.videoUploadInput.click();
    });
    ui.videoPickerGrid.append(uploadTile);

    const list = videosList();
    list.forEach((path) => {
      const url = assetUrl(path);
      const thumb = el('video', {
        class: 'picker-video-thumb',
        muted: true,
        loop: true,
        playsinline: true,
        preload: 'metadata',
        tabindex: '-1',
        attrs: { 'aria-hidden': 'true' },
      });
      if (url) thumb.src = url;
      thumb.addEventListener('loadedmetadata', () => {
        try {
          thumb.currentTime = Math.min(0.15, (Number(thumb.duration) || 0.3) / 2);
        } catch (_err) {
          /* ignore */
        }
      });

      const current = path === state.site.background.video;
      const item = el(
        'button',
        {
          type: 'button',
          class: `picker-item${current ? ' is-current' : ''}`,
          attrs: {
            title: path,
            'aria-label': fileName(path),
            'aria-pressed': current ? 'true' : 'false',
          },
        },
        el('span', { class: 'picker-item__thumb picker-item__thumb--video' }, thumb),
        el('span', { class: 'picker-item__name', text: fileName(path) })
      );
      item.addEventListener('click', () => finishVideoPicker(path));
      ui.videoPickerGrid.append(item);
    });

    ui.videoPickerEmpty.hidden = list.length > 0;
  }

  function stageVideoFile(file) {
    const check = validateVideoFile(file);
    if (!check.ok) {
      toast(check.error, 'error', 5600);
      return '';
    }
    const path = videoPathFor(file, check.ext);
    pendingFiles.set(path, file);
    videos = sanitizeVideos([...videos, path], serializeData());
    return path;
  }

  function onVideoUploadChosen() {
    const file = ui.videoUploadInput.files && ui.videoUploadInput.files[0];
    ui.videoUploadInput.value = '';
    if (!file) return;
    const tile = ui.videoPickerGrid.querySelector('.picker-upload');
    const path = stageVideoFile(file);
    if (!path) {
      if (tile) tile.classList.remove('is-uploading');
      return;
    }
    if (videoPicker) {
      finishVideoPicker(path);
      toast(`已选择新视频 ${fileName(path)}，发布后生效。`, 'success');
    } else {
      applyBackgroundVideo(path);
      toast(`已选择新视频 ${fileName(path)}，发布后生效。`, 'success');
    }
  }

  /* ------------------------------------------------------------------------
     Display panel
     ------------------------------------------------------------------------ */

  function renderDisplay() {
    ui.siteNameInput.value = state.site.name || '';

    ui.themeGrid.replaceChildren();
    THEMES.forEach((theme) => {
      const selected = state.site.theme === theme.id;
      const swatch = el('span', { class: 'theme-swatch' });
      swatch.style.setProperty('--sw-desktop', theme.sw.desktop);
      swatch.style.setProperty('--sw-a', theme.sw.a);
      swatch.style.setProperty('--sw-b', theme.sw.b);

      const button = el(
        'button',
        {
          type: 'button',
          class: `theme-option${selected ? ' is-active' : ''}`,
          dataset: { theme: theme.id },
          attrs: {
            role: 'radio',
            'aria-checked': selected ? 'true' : 'false',
            tabindex: selected ? '0' : '-1',
            title: `${theme.name}配色`,
          },
        },
        swatch,
        el(
          'span',
          { class: 'theme-option__label' },
          el('span', { text: theme.name }),
          el('span', { class: 'theme-option__id', text: theme.code })
        )
      );
      ui.themeGrid.append(button);
    });

    ui.iconPreview.dataset.fb = '0';
    ui.iconPreview.src = state.site.icon ? assetUrl(state.site.icon) || DEFAULT_ICON : DEFAULT_ICON;
    ui.iconPreview.title = state.site.icon ? fileName(state.site.icon) : '默认图标';

    const wall = state.site.wallpaper;
    if (wall) {
      const url = assetUrl(wall);
      ui.wallPreview.classList.remove('is-empty');
      ui.wallPreview.style.backgroundImage = url ? `url("${safeCssUrl(url)}")` : '';
      ui.wallPreview.title = fileName(wall);
      ui.wallPreview.setAttribute('aria-label', '已设置背景图片');
    } else {
      ui.wallPreview.classList.add('is-empty');
      ui.wallPreview.style.backgroundImage = '';
      ui.wallPreview.title = '未设置背景图片';
      ui.wallPreview.setAttribute('aria-label', '未设置背景图片');
    }
    ui.clearWallBtn.disabled = !wall;

    const bg = state.site.background;
    Array.from(ui.bgTypeGroup.querySelectorAll('.bg-type')).forEach((button) => {
      const active = button.dataset.bgType === bg.type;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', active ? 'true' : 'false');
      button.tabIndex = active ? 0 : -1;
    });
    document.querySelectorAll('.bg-pane').forEach((pane) => {
      pane.hidden = pane.dataset.bgPane !== bg.type;
    });

    renderVideoPreview(bg.video);
    ui.bgVideoName.textContent = bg.video
      ? `${fileName(bg.video)}${pendingFiles.has(bg.video) ? ' · 待发布' : ''}`
      : '未选择视频';
    ui.removeVideoBtn.disabled = !bg.video;

    applyAdminBackdrop();
  }

  function renderVideoPreview(path) {
    const box = ui.bgVideoPreview;
    const video = ui.bgVideoPreviewEl;
    if (!box || !video) return;
    const url = path ? assetUrl(path) : '';
    if (!url) {
      box.classList.add('is-empty');
      box.title = '未选择视频';
      if (video.dataset.src) {
        video.removeAttribute('src');
        video.dataset.src = '';
        try { video.load(); } catch (_err) { /* ignore */ }
      }
      return;
    }
    box.classList.remove('is-empty');
    box.title = fileName(path);
    if (video.dataset.src === url) return;
    video.dataset.src = url;
    video.src = url;
    try { video.load(); } catch (_err) { /* ignore */ }
  }

  /* ------------------------------------------------------------------------
     Admin window desktop background (mirrors the public page)
     ------------------------------------------------------------------------ */

  const adminVideo = { src: '', failed: false };

  function adminCssUrl(url) {
    return `url("${String(url).replace(/["\\\n\r]/g, (c) => encodeURIComponent(c))}")`;
  }

  function resetAdminBackdrop() {
    adminVideo.src = '';
    adminVideo.failed = false;
    if (!ui.adminBackdrop) return;
    const v = ui.adminBackdropVideo;
    ui.adminBackdrop.classList.remove('is-ready');
    ui.adminBackdrop.hidden = true;
    if (v) {
      try { v.pause(); } catch (_err) { /* ignore */ }
      if (v.getAttribute('src')) {
        v.removeAttribute('src');
        try { v.load(); } catch (_err) { /* ignore */ }
      }
    }
    if (ui.adminDesktop) {
      ui.adminDesktop.classList.remove('has-wallpaper');
      ui.adminDesktop.style.removeProperty('--wallpaper');
    }
  }

  function setAdminWallpaper(url) {
    if (!ui.adminDesktop) return false;
    if (url) {
      ui.adminDesktop.classList.add('has-wallpaper');
      ui.adminDesktop.style.setProperty('--wallpaper', adminCssUrl(url));
      return true;
    }
    ui.adminDesktop.classList.remove('has-wallpaper');
    ui.adminDesktop.style.removeProperty('--wallpaper');
    return false;
  }

  function playAdminVideo() {
    const v = ui.adminBackdropVideo;
    if (!v || !adminVideo.src || adminVideo.failed || !ui.adminBackdrop || ui.adminBackdrop.hidden) return;
    if (reducedMotionAdmin.matches || document.hidden) {
      if (!v.paused) v.pause();
      return;
    }
    if (!v.paused) return;
    try {
      const attempt = v.play();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {});
    } catch (_err) {
      /* ignore */
    }
  }

  function applyAdminBackdrop() {
    if (!ui.adminBackdrop || !ui.adminDesktop) return;
    if (view !== 'workspace' || !mode) {
      resetAdminBackdrop();
      return;
    }
    const bg = state.site.background || { type: 'theme', video: '' };
    const wallUrl = state.site.wallpaper ? assetUrl(state.site.wallpaper) : '';

    if (bg.type === 'video' && bg.video) {
      const src = assetUrl(bg.video);
      if (!src) {
        resetAdminBackdrop();
        setAdminWallpaper(wallUrl);
        return;
      }
      setAdminWallpaper('');
      const v = ui.adminBackdropVideo;
      ui.adminBackdrop.hidden = false;
      if (adminVideo.src !== src) {
        adminVideo.src = src;
        adminVideo.failed = false;
        ui.adminBackdrop.classList.remove('is-ready');
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = reducedMotionAdmin.matches ? 'metadata' : 'auto';
        v.src = src;
        try { v.load(); } catch (_err) { /* ignore */ }
      }
      playAdminVideo();
      return;
    }

    resetAdminBackdrop();
    if (bg.type === 'image') setAdminWallpaper(wallUrl);
  }

  function onSiteNameInput() {
    state.site.name = ui.siteNameInput.value;
    syncDirtyState();
  }

  function normalizeSiteNameInput() {
    const trimmed = ui.siteNameInput.value.trim().replace(/\s+/g, ' ').slice(0, 48);
    const finalName = trimmed || 'dr0ws';
    if (ui.siteNameInput.value !== finalName) ui.siteNameInput.value = finalName;
    if (state.site.name !== finalName) {
      state.site.name = finalName;
      syncDirtyState();
    }
  }

  function selectTheme(id, shouldFocus = false) {
    if (publishing) return;
    if (!THEMES.some((theme) => theme.id === id)) return;
    if (state.site.theme !== id) {
      state.site.theme = id;
      renderDisplay();
      syncDirtyState();
    }
    if (shouldFocus) {
      const button = ui.themeGrid.querySelector(`.theme-option[data-theme="${id}"]`);
      if (button) button.focus({ preventScroll: true });
    }
  }

  function onThemeKeydown(event) {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    if (!keys.includes(event.key)) return;
    const current = event.target.closest('.theme-option');
    if (!current) return;
    const index = THEMES.findIndex((theme) => theme.id === current.dataset.theme);
    if (index < 0) return;
    event.preventDefault();
    let next;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + THEMES.length) % THEMES.length;
    else next = (index + 1) % THEMES.length;
    selectTheme(THEMES[next].id, true);
  }

  async function pickIcon() {
    if (publishing) return;
    const picked = await pickAsset({
      title: '选择站点图标',
      current: state.site.icon,
      noneLabel: '使用默认图标',
    });
    if (picked === null || publishing) return;
    state.site.icon = picked || '';
    renderDisplay();
    syncDirtyState();
  }

  function resetIcon() {
    if (publishing) return;
    state.site.icon = '';
    renderDisplay();
    syncDirtyState();
  }

  async function pickWallpaper() {
    if (publishing) return;
    const picked = await pickAsset({
      title: '选择背景图片',
      current: state.site.wallpaper,
      noneLabel: '不使用图片',
    });
    if (picked === null || publishing) return;
    state.site.wallpaper = picked || '';
    if (picked) state.site.background.type = 'image';
    repairBackgroundType();
    renderDisplay();
    syncDirtyState();
  }

  function clearWallpaper() {
    if (publishing || !state.site.wallpaper) return;
    state.site.wallpaper = '';
    repairBackgroundType();
    renderDisplay();
    syncDirtyState();
  }

  /* ---- Background type + video ---- */

  function applyBackgroundVideo(path) {
    state.site.background.video = path || '';
    if (path) state.site.background.type = 'video';
    else repairBackgroundType();
    renderDisplay();
    syncDirtyState();
  }

  async function chooseBackgroundVideo() {
    if (publishing) return;
    const picked = await pickVideo();
    if (!picked || publishing) return;
    applyBackgroundVideo(picked);
  }

  function removeBackgroundVideo() {
    if (publishing || !state.site.background.video) return;
    applyBackgroundVideo('');
  }

  async function selectBackgroundType(type) {
    if (publishing || !BACKGROUND_TYPES.includes(type)) return;
    if (state.site.background.type === type) return;
    if (type === 'video' && !state.site.background.video) {
      await chooseBackgroundVideo();
      return;
    }
    if (type === 'image' && !state.site.wallpaper) {
      await pickWallpaper();
      return;
    }
    state.site.background.type = type;
    renderDisplay();
    syncDirtyState();
  }

  function onBgTypeKeydown(event) {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    if (!keys.includes(event.key)) return;
    const current = event.target.closest('.bg-type');
    if (!current) return;
    const order = Array.from(ui.bgTypeGroup.querySelectorAll('.bg-type'));
    const index = order.indexOf(current);
    if (index < 0) return;
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const next = order[(index + delta + order.length) % order.length];
    selectBackgroundType(next.dataset.bgType).then(() => {
      const active = ui.bgTypeGroup.querySelector('.bg-type.is-active') || next;
      if (active && typeof active.focus === 'function') active.focus({ preventScroll: true });
    });
  }

  function bindAdminBackdrop() {
    const v = ui.adminBackdropVideo;
    if (!v || !ui.adminBackdrop) return;
    v.addEventListener('loadedmetadata', () => {
      if (!adminVideo.src || adminVideo.failed) return;
      if (reducedMotionAdmin.matches) {
        try {
          if (v.readyState < 2) v.currentTime = Math.min(0.05, Number(v.duration) || 0.05);
        } catch (_err) {
          /* ignore */
        }
      }
    });
    v.addEventListener('loadeddata', () => {
      if (!adminVideo.src || adminVideo.failed) return;
      ui.adminBackdrop.classList.add('is-ready');
      playAdminVideo();
    });
    v.addEventListener('playing', () => {
      if (adminVideo.src && !adminVideo.failed) ui.adminBackdrop.classList.add('is-ready');
    });
    let retryTimer = 0;
    let retriesLeft = 3;
    v.addEventListener('error', () => {
      if (!adminVideo.src) return;
      adminVideo.failed = true;
      ui.adminBackdrop.classList.remove('is-ready');
      ui.adminBackdrop.hidden = true;
      try { v.pause(); } catch (_err) { /* ignore */ }
      const wallUrl = state.site.wallpaper ? assetUrl(state.site.wallpaper) : '';
      if (wallUrl) setAdminWallpaper(wallUrl);
      // Right after publishing, GitHub Pages may still be serving the old tree;
      // try the new file again a little later.
      if (retriesLeft > 0 && !retryTimer) {
        retriesLeft -= 1;
        retryTimer = window.setTimeout(() => {
          retryTimer = 0;
          if (!adminVideo.src || !adminVideo.failed) return;
          adminVideo.failed = false;
          try { v.load(); } catch (_err) { /* ignore */ }
          playAdminVideo();
        }, 20000);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (adminVideo.src) playAdminVideo();
    });
    if (reducedMotionAdmin && typeof reducedMotionAdmin.addEventListener === 'function') {
      reducedMotionAdmin.addEventListener('change', () => {
        if (!adminVideo.src) return;
        if (reducedMotionAdmin.matches) {
          if (!v.paused) v.pause();
        } else {
          v.preload = 'auto';
          playAdminVideo();
        }
      });
    }
  }

  /* ------------------------------------------------------------------------
     Publish / save draft / undo
     ------------------------------------------------------------------------ */

  function applyPublishedLocally(data, images, videoPaths) {
    state = normalizeAdminData(data);
    assets = sanitizeAssets(images, state);
    videos = sanitizeVideos(videoPaths, state);
    pendingFiles = new Map();
    pendingDeletes = new Set();
    clearAllPreviewUrls();
    baselineAudio = new Set(collectAudioPaths(serializeData()));
    baselineVideos = new Set(videosList());
    savedSignature = currentSignature();
    hasLocalDraft = false;
    refreshAll();
  }

  async function publishChanges() {
    if (!mode || publishing) return;
    syncDirtyState();
    if (!isDirty()) {
      updateDirtyUI();
      return;
    }
    if (mode === 'local') {
      await saveLocalDraft();
      return;
    }
    await publishGitHub();
  }

  async function saveLocalDraft() {
    publishing = true;
    ui.workspaceView.classList.add('is-busy');
    syncDirtyState();

    try {
      prunePendingMedia();
      const draft = {
        version: 1,
        data: serializeData(),
        assets: imagesList(),
        videos: videosList(),
        files: Object.fromEntries(pendingFiles),
        deletedPaths: Array.from(pendingDeletes).sort(),
        updatedAt: new Date().toISOString(),
      };
      await LocalProvider.saveDraft(draft);
      hasLocalDraft = true;
      savedSignature = currentSignature();
      toast('草稿已保存。点击「预览草稿」查看效果；关闭页面前请先保存。', 'success', 4600);
    } catch (error) {
      toast(`保存草稿失败：${error && error.message ? error.message : error}`, 'error', 5600);
    } finally {
      publishing = false;
      ui.workspaceView.classList.remove('is-busy');
      syncDirtyState();
    }
  }

  async function publishGitHub() {
    if (!provider) return;
    publishing = true;
    ui.workspaceView.classList.add('is-busy');
    updateDirtyUI();

    try {
      prunePendingMedia();
      const data = serializeData();
      const images = imagesList();
      const finalAudio = collectAudioPaths(data);
      const finalVideos = collectVideoPaths(data);
      const publishedVideos = Array.from(finalVideos).sort();

      const files = new Map();
      pendingFiles.forEach((blob, path) => {
        if (path.startsWith('assets/audio/') && !finalAudio.has(path)) return;
        if (path.startsWith('assets/video/') && !finalVideos.has(path)) return;
        files.set(path, blob);
      });

      const deletes = new Set(pendingDeletes);
      baselineAudio.forEach((path) => {
        if (!finalAudio.has(path) && !files.has(path)) deletes.add(path);
      });
      baselineVideos.forEach((path) => {
        if (!finalVideos.has(path) && !files.has(path)) deletes.add(path);
      });
      Array.from(deletes).forEach((path) => {
        if (files.has(path)) deletes.delete(path);
        else if (path.startsWith('assets/audio/') && finalAudio.has(path)) deletes.delete(path);
        else if (path.startsWith('assets/video/') && finalVideos.has(path)) deletes.delete(path);
      });

      const message = `dr0ws admin: update site (${data.tracks.length} tracks, ${data.beats.length} beats, ${images.length} images)`;
      const result = await provider.publish({
        data,
        images,
        videos: publishedVideos,
        files,
        deletes: Array.from(deletes),
        message,
      });

      applyPublishedLocally(data, images, publishedVideos);
      toast(
        `已发布到 GitHub（提交 ${String(result.sha).slice(0, 7)}）。GitHub Pages 通常会在 1 分钟内更新。`,
        'success',
        5600
      );
    } catch (error) {
      toast(describeGitHubError(error), 'error', 10000);
    } finally {
      publishing = false;
      ui.workspaceView.classList.remove('is-busy');
      syncDirtyState();
    }
  }

  async function undoChanges() {
    if (!mode || publishing || !isDirty()) return;
    const wasLocal = mode === 'local';
    const ok = await askConfirm({
      title: wasLocal ? '撤销未保存的更改' : '撤销未发布的更改',
      message: wasLocal
        ? '确定放弃当前未保存的更改，回到上次保存的草稿吗？'
        : '确定放弃当前未发布的更改，恢复成仓库里的内容吗？',
      okLabel: '撤销更改',
      cancelLabel: '取消',
    });
    if (!ok) return;

    publishing = true;
    ui.workspaceView.classList.add('is-busy');
    updateDirtyUI();
    try {
      if (wasLocal) {
        const bundle = await readLocalBundle();
        applyLocalBundle(bundle);
        refreshAll();
      } else {
        const loaded = await provider.load();
        applyGithubLoaded(loaded);
        refreshAll();
      }
      toast('已恢复到上次保存的状态。', 'info');
    } catch (error) {
      toast(`撤销失败：${describeGitHubError(error)}`, 'error', 5600);
    } finally {
      publishing = false;
      ui.workspaceView.classList.remove('is-busy');
      syncDirtyState();
    }
  }

  /* ------------------------------------------------------------------------
     Event wiring
     ------------------------------------------------------------------------ */

  function bindEvents() {
    bindAdminBackdrop();
    ui.connectForm.addEventListener('submit', (event) => {
      event.preventDefault();
      connectGitHub({ silent: false });
    });
    ui.localBtn.addEventListener('click', enterLocalMode);
    ui.disconnectBtn.addEventListener('click', disconnect);
    ui.clearDraftBtn.addEventListener('click', clearLocalDraft);
    ui.undoBtn.addEventListener('click', undoChanges);
    ui.publishBtn.addEventListener('click', publishChanges);

    // folds
    Object.values(foldButtons).forEach((button) => {
      button.addEventListener('click', () => selectFold(button.dataset.fold));
    });
    document.querySelector('.folders').addEventListener('keydown', (event) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      let index = FOLDS.indexOf(activeFold);
      if (index < 0) index = 0;
      if (event.key === 'ArrowLeft') index = (index - 1 + FOLDS.length) % FOLDS.length;
      else if (event.key === 'ArrowRight') index = (index + 1) % FOLDS.length;
      else if (event.key === 'Home') index = 0;
      else index = FOLDS.length - 1;
      selectFold(FOLDS[index], { focus: true });
    });

    // add buttons
    document.querySelectorAll('[data-add]').forEach((button) => {
      button.addEventListener('click', () => openTrackDialog(button.dataset.add, null));
    });

    // item lists
    [ui.listTracks, ui.listBeats].forEach((container) => {
      container.addEventListener('click', onItemListClick);
      container.addEventListener('dragstart', onItemDragStart);
      container.addEventListener('dragover', onItemDragOver);
      container.addEventListener('drop', onItemDrop);
      container.addEventListener('dragend', onItemDragEnd);
    });

    // image library
    ui.uploadImagesBtn.addEventListener('click', () => {
      if (publishing) return;
      ui.imageUploadInput.value = '';
      ui.imageUploadInput.click();
    });
    ui.imageUploadInput.addEventListener('change', () => {
      const files = Array.from(ui.imageUploadInput.files || []);
      ui.imageUploadInput.value = '';
      handleImageFiles(files);
    });
    ui.imageDropzone.addEventListener('click', () => {
      if (publishing) return;
      ui.imageUploadInput.value = '';
      ui.imageUploadInput.click();
    });
    ui.imageDropzone.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (publishing) return;
      ui.imageUploadInput.value = '';
      ui.imageUploadInput.click();
    });
    ui.imageDropzone.addEventListener('dragenter', onDropzoneDragOver);
    ui.imageDropzone.addEventListener('dragover', onDropzoneDragOver);
    ui.imageDropzone.addEventListener('dragleave', (event) => {
      if (!ui.imageDropzone.contains(event.relatedTarget)) ui.imageDropzone.classList.remove('is-over');
    });
    ui.imageDropzone.addEventListener('drop', onDropzoneDrop);
    ui.assetGrid.addEventListener('click', onAssetGridClick);
    ui.replaceImageInput.addEventListener('change', onReplaceImageChosen);

    // prevent the browser from navigating away when files are dropped outside the dropzone
    window.addEventListener('dragover', (event) => {
      if (dragInfo) return;
      if (hasDraggedFiles(event)) event.preventDefault();
    });
    window.addEventListener('drop', (event) => {
      if (dragInfo) return;
      if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length) event.preventDefault();
    });

    // display panel
    ui.displayForm.addEventListener('submit', (event) => event.preventDefault());
    ui.siteNameInput.addEventListener('input', onSiteNameInput);
    ui.siteNameInput.addEventListener('change', normalizeSiteNameInput);
    ui.themeGrid.addEventListener('click', (event) => {
      const button = event.target.closest('.theme-option');
      if (button) selectTheme(button.dataset.theme, true);
    });
    ui.themeGrid.addEventListener('keydown', onThemeKeydown);
    ui.pickIconBtn.addEventListener('click', pickIcon);
    ui.resetIconBtn.addEventListener('click', resetIcon);
    ui.pickWallBtn.addEventListener('click', pickWallpaper);
    ui.clearWallBtn.addEventListener('click', clearWallpaper);
    ui.bgTypeGroup.addEventListener('click', (event) => {
      const button = event.target.closest('.bg-type');
      if (button) selectBackgroundType(button.dataset.bgType);
    });
    ui.bgTypeGroup.addEventListener('keydown', onBgTypeKeydown);
    ui.pickVideoBtn.addEventListener('click', chooseBackgroundVideo);
    ui.removeVideoBtn.addEventListener('click', removeBackgroundVideo);
    ui.bgVideoPreviewEl.addEventListener('loadedmetadata', () => {
      const v = ui.bgVideoPreviewEl;
      try {
        v.currentTime = Math.min(0.15, (Number(v.duration) || 0.3) / 2);
      } catch (_err) {
        /* ignore */
      }
    });
    ui.iconPreview.addEventListener('error', () => {
      if (ui.iconPreview.dataset.fb === '1') return;
      ui.iconPreview.dataset.fb = '1';
      ui.iconPreview.src = DEFAULT_ICON;
    });

    // track dialog
    ui.trackDialogClose.addEventListener('click', closeTrackDialog);
    ui.trackCancel.addEventListener('click', closeTrackDialog);
    ui.trackDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeTrackDialog();
    });
    ui.trackDialog.addEventListener('close', () => {
      dlg = null;
    });
    ui.trackForm.addEventListener('submit', onTrackSubmit);
    ui.trackAudioPick.addEventListener('click', () => {
      if (!dlg || dlg.audioBusy) return;
      ui.audioUploadInput.value = '';
      ui.audioUploadInput.click();
    });
    ui.audioUploadInput.addEventListener('change', onAudioChosen);
    ui.trackCoverPick.addEventListener('click', onTrackCoverPick);
    ui.trackCoverClear.addEventListener('click', () => {
      if (!dlg) return;
      const prevAuto = dlg.autoCoverPath;
      dlg.coverTouched = true;
      dlg.autoCoverPath = '';
      dlg.cover = '';
      if (prevAuto) releaseStagedCover(prevAuto);
      dlg.coverNote = { tone: 'info', text: '已移除封面，可点「选择图片」手动添加。' };
      renderTrackDialogCover();
    });
    ui.trackCoverPreview.addEventListener('error', () => {
      if (ui.trackCoverPreview.dataset.fb === '1') return;
      ui.trackCoverPreview.dataset.fb = '1';
      ui.trackCoverPreview.src = dlg && dlg.type === 'beats' ? PLACEHOLDER_BEAT : PLACEHOLDER_TRACK;
    });

    // asset picker
    ui.assetDialogClose.addEventListener('click', () => finishPicker(null));
    ui.pickerCancelBtn.addEventListener('click', () => finishPicker(null));
    ui.pickerNoneBtn.addEventListener('click', () => finishPicker(''));
    ui.assetDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finishPicker(null);
    });
    ui.assetDialog.addEventListener('close', () => {
      if (pickerState) {
        const resolve = pickerState.resolve;
        pickerState = null;
        resolve(null);
      }
    });
    ui.pickerUploadInput.addEventListener('change', onPickerUploadChosen);

    // background video dialog
    ui.videoDialogClose.addEventListener('click', () => finishVideoPicker(null));
    ui.videoPickerCancelBtn.addEventListener('click', () => finishVideoPicker(null));
    ui.videoDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finishVideoPicker(null);
    });
    ui.videoDialog.addEventListener('close', () => {
      if (videoPicker) {
        const current = videoPicker;
        videoPicker = null;
        current.resolve(null);
      }
    });
    ui.videoUploadInput.addEventListener('change', onVideoUploadChosen);

    // confirm dialog
    ui.confirmOk.addEventListener('click', () => closeConfirm(true));
    ui.confirmCancel.addEventListener('click', () => closeConfirm(false));
    ui.confirmClose.addEventListener('click', () => closeConfirm(false));
    ui.confirmDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeConfirm(false);
    });
    ui.confirmDialog.addEventListener('close', () => {
      if (confirmResolver) {
        const resolve = confirmResolver;
        confirmResolver = null;
        resolve(false);
      }
    });

    // warn before losing unsaved work
    window.addEventListener('beforeunload', (event) => {
      if (mode && !publishing && isDirty()) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */

  async function init() {
    bindEvents();

    const stored = readStoredConfig();
    const creds = readStoredCreds();
    const guess = guessRepoConfig();
    fillSetup(creds || stored || guess, '');
    hideConnectError();

    let token = '';
    let lastMode = '';
    try {
      token = window.sessionStorage.getItem(SS_TOKEN) || '';
      lastMode = window.sessionStorage.getItem(SS_MODE) || '';
    } catch (_err) {
      token = '';
      lastMode = '';
    }

    // A remembered connection (this browser) always wins; otherwise reuse the
    // token of the current tab, then fall back to an active local draft.
    const auto = creds || (stored && token ? { ...stored, token } : null);
    if (auto) {
      ui.ghToken.value = auto.token;
      setView('loading');
      ui.bootText.textContent = '正在恢复 GitHub 连接…';
      await connectGitHub({ silent: true });
    } else if (lastMode === 'local') {
      setView('loading');
      ui.bootText.textContent = '正在恢复本地草稿…';
      await enterLocalMode();
    } else {
      setView('setup');
    }
  }

  init();
})();
