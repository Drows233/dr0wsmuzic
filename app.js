/* dr0ws — public player + realtime oscilloscope */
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

  const $ = (id) => document.getElementById(id);
  const els = {
    desktop: $('desktop'),
    backdrop: $('backdrop'),
    bgVideo: $('backdropVideo'),
    app: $('app'),
    siteIcon: $('siteIcon'),
    siteName: $('siteName'),
    favicon: $('favicon'),
    themeColor: $('themeColor'),
    scope: $('scope'),
    canvas: $('oscilloscope'),
    audio: $('audio'),
    nowCover: $('nowCover'),
    nowTitle: $('nowTitle'),
    timeCurrent: $('timeCurrent'),
    timeTotal: $('timeTotal'),
    seek: $('seek'),
    prevBtn: $('prevBtn'),
    playBtn: $('playBtn'),
    nextBtn: $('nextBtn'),
    muteBtn: $('muteBtn'),
    volume: $('volume'),
    tabTracks: $('tab-tracks'),
    tabBeats: $('tab-beats'),
    countTracks: $('countTracks'),
    countBeats: $('countBeats'),
    panel: $('panel'),
    list: $('panel'),
    trackList: $('trackList'),
    emptyState: $('emptyState'),
    iconPlay: document.querySelector('#playBtn .icon-play'),
    iconPause: document.querySelector('#playBtn .icon-pause'),
    iconVolume: document.querySelector('#muteBtn .icon-volume'),
    iconMuted: document.querySelector('#muteBtn .icon-muted'),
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
      <rect x="1" y="12" width="14" height="2" fill="#5a5a5a"/>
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
  let tab = 'tracks';
  let currentId = null;
  let currentType = null;
  let currentItem = null;
  let duration = 0;
  let isPlaying = false;
  let isSeeking = false;
  let trackError = false;
  let volume = 0.8;
  let muted = false;

  let localFiles = null;
  const localBlobUrls = new Map();

  let audioGraph = null;
  let waveData = null;
  const scope = { canvas: els.canvas, ctx: null, w: 0, h: 0, dpr: 1, energy: 0, gain: 1, palette: null, ro: null };
  const reducedMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  const tabButtons = [els.tabTracks, els.tabBeats];
  const audio = els.audio;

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

  function getItems(type = tab) {
    return library[type] || [];
  }

  function findItem(id, type = null) {
    if (id == null) return null;
    const types = type ? [type] : SECTION_KEYS;
    for (const key of types) {
      const item = getItems(key).find((entry) => entry.id === id);
      if (item) return { item, type: key };
    }
    return null;
  }

  function getDuration() {
    return Number.isFinite(duration) && duration > 0 ? duration : 0;
  }

  function setFill(input, pct) {
    input.style.setProperty('--fill', `${clamp(pct, 0, 100).toFixed(2)}%`);
  }

  function coverFor(item, type) {
    if (item && item.cover) {
      const url = resolveAsset(item.cover);
      if (url) return url;
    }
    return type === 'beats' ? FALLBACK_BEAT : FALLBACK_TRACK;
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

  let iconFallbackArmed = true;

  els.siteIcon.addEventListener('error', () => {
    if (!iconFallbackArmed) return;
    iconFallbackArmed = false;
    els.siteIcon.src = FALLBACK_ICON;
    els.favicon.href = FALLBACK_ICON;
  });

  function applySite() {
    document.documentElement.dataset.theme = site.theme;
    document.title = site.name;
    els.siteName.textContent = site.name;
    els.app.setAttribute('aria-label', site.name);

    const iconUrl = site.icon ? resolveAsset(site.icon) : '';
    iconFallbackArmed = true;
    els.siteIcon.src = iconUrl || FALLBACK_ICON;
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
    const cs = window.getComputedStyle(els.scope);
    const pick = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
    scope.palette = {
      rgb: pick('--scope-rgb', '98, 255, 174'),
      line: pick('--scope-line', '#8dffc6'),
      core: pick('--scope-core', '#f2fff8'),
      glow: pick('--scope-glow', '#25ff96'),
    };
  }

  /* ------------------------------------------------------------------------
     Library rendering
     ------------------------------------------------------------------------ */

  function rowFor(id) {
    if (id == null) return null;
    return Array.from(els.trackList.children)
      .map((li) => li.firstElementChild)
      .find((btn) => btn && btn.dataset.id === id) || null;
  }

  function scrollRowIntoView(row, smooth = false) {
    if (!row) return;
    const listRect = els.list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const topEdge = listRect.top + 2;
    const bottomEdge = listRect.bottom - 2;
    let delta = 0;
    if (rowRect.top < topEdge) delta = rowRect.top - topEdge;
    else if (rowRect.bottom > bottomEdge) delta = rowRect.bottom - bottomEdge;
    if (!delta) return;
    const behavior = smooth && !reducedMotion.matches ? 'smooth' : 'auto';
    const target = clamp(els.list.scrollTop + delta, 0, Math.max(0, els.list.scrollHeight - els.list.clientHeight));
    if (typeof els.list.scrollTo === 'function') els.list.scrollTo({ top: target, behavior });
    else els.list.scrollTop = target;
  }

  function makeRow(item, index) {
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
    btn.addEventListener('click', () => handleRowClick(item.id));
    li.appendChild(btn);
    return li;
  }

  function renderList() {
    const items = getItems();
    const fragment = document.createDocumentFragment();
    items.forEach((item, index) => fragment.appendChild(makeRow(item, index)));
    els.trackList.replaceChildren(fragment);

    els.countTracks.textContent = padCount(library.tracks.length);
    els.countBeats.textContent = padCount(library.beats.length);

    const empty = items.length === 0;
    els.emptyState.hidden = !empty;
    els.trackList.hidden = empty;
    els.panel.setAttribute('aria-busy', 'false');
    els.panel.scrollTop = 0;

    syncRows();
    if (!empty) scrollRowIntoView(rowFor(currentType === tab ? currentId : null));
  }

  function syncRows() {
    Array.from(els.trackList.children).forEach((li) => {
      const btn = li.firstElementChild;
      if (!btn) return;
      const isCurrent = currentId != null && btn.dataset.id === currentId && currentType === tab;
      btn.classList.toggle('is-current', isCurrent);
      btn.classList.toggle('is-playing', isCurrent && isPlaying);
      if (isCurrent) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
      const found = findItem(btn.dataset.id, tab);
      const name = found ? found.item.title : '';
      const label = `${isCurrent && isPlaying ? 'Pause' : 'Play'} ${name}`.trim();
      btn.setAttribute('aria-label', label);
    });
  }

  function updateTransportDisabled() {
    const queueLength = getItems().length;
    els.prevBtn.disabled = queueLength === 0;
    els.nextBtn.disabled = queueLength === 0;
    els.playBtn.disabled = !currentItem && queueLength === 0;
    els.muteBtn.disabled = false;
  }

  /* ------------------------------------------------------------------------
     Tabs
     ------------------------------------------------------------------------ */

  function tabFromHash() {
    const hash = window.location.hash.replace(/^#/, '').toLowerCase();
    return SECTION_KEYS.includes(hash) ? hash : null;
  }

  function setTab(next, { updateHash = true } = {}) {
    tab = SECTION_KEYS.includes(next) ? next : 'tracks';

    tabButtons.forEach((btn) => {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
    });
    els.panel.setAttribute('aria-labelledby', `tab-${tab}`);

    renderList();

    if (updateHash && window.location.hash !== `#${tab}`) {
      try {
        window.history.replaceState(null, '', `#${tab}`);
      } catch (_) {
        window.location.hash = tab;
      }
    }

    if (!currentItem) {
      const items = getItems();
      if (items.length) selectItem(items[0].id, tab, { autoplay: false, scroll: false });
    }
    updateTransportDisabled();
  }

  function bindTabs() {
    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.dataset.tab));
    });

    document.querySelector('.tabs').addEventListener('keydown', (event) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      let idx = tabButtons.indexOf(document.activeElement);
      if (idx === -1) idx = tab === 'tracks' ? 0 : 1;
      if (event.key === 'ArrowLeft') idx = (idx + tabButtons.length - 1) % tabButtons.length;
      else if (event.key === 'ArrowRight') idx = (idx + 1) % tabButtons.length;
      else if (event.key === 'Home') idx = 0;
      else idx = tabButtons.length - 1;
      const next = tabButtons[idx];
      setTab(next.dataset.tab);
      next.focus();
    });

    window.addEventListener('hashchange', () => {
      const next = tabFromHash();
      if (next && next !== tab) setTab(next, { updateHash: false });
    });
  }

  /* ------------------------------------------------------------------------
     Volume
     ------------------------------------------------------------------------ */

  function applyVolume() {
    audio.volume = clamp(volume, 0, 1);
    audio.muted = muted;
    const pct = Math.round(clamp(volume, 0, 1) * 100);
    els.volume.value = String(pct);
    setFill(els.volume, pct);

    const quiet = muted || volume === 0;
    els.iconVolume.hidden = quiet;
    els.iconMuted.hidden = !quiet;
    els.muteBtn.classList.toggle('is-pressed', quiet);
    els.muteBtn.setAttribute('aria-pressed', String(quiet));
    const label = quiet ? 'Unmute' : 'Mute';
    els.muteBtn.setAttribute('aria-label', label);
    els.muteBtn.title = label;
  }

  function initVolume() {
    const savedVolume = parseFloat(storageGet(STORAGE_VOLUME));
    volume = Number.isFinite(savedVolume) ? clamp(savedVolume, 0, 1) : 0.8;
    muted = storageGet(STORAGE_MUTED) === '1';
    applyVolume();
  }

  function bindVolume() {
    els.volume.addEventListener('input', () => {
      const value = Number(els.volume.value);
      volume = clamp(Number.isFinite(value) ? value / 100 : 0.8, 0, 1);
      if (volume > 0 && muted) muted = false;
      storageSet(STORAGE_VOLUME, volume.toFixed(2));
      storageSet(STORAGE_MUTED, muted ? '1' : '0');
      applyVolume();
    });

    els.muteBtn.addEventListener('click', () => {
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
  }

  /* ------------------------------------------------------------------------
     Audio graph (lazy, created inside the first play gesture)
     ------------------------------------------------------------------------ */

  function ensureAudioGraph() {
    if (audioGraph) {
      if (audioGraph.ctx.state === 'suspended') audioGraph.ctx.resume().catch(() => {});
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.65;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -10;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      audioGraph = { ctx, source, analyser };
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch (error) {
      audioGraph = null;
      console.warn('dr0ws: visualizer unavailable', error);
    }
  }

  /* ------------------------------------------------------------------------
     Transport
     ------------------------------------------------------------------------ */

  function updatePlayButton() {
    const playing = isPlaying;
    els.iconPlay.hidden = playing;
    els.iconPause.hidden = !playing;
    const label = playing ? 'Pause' : 'Play';
    els.playBtn.setAttribute('aria-label', label);
    els.playBtn.title = label;
    els.playBtn.classList.toggle('is-pressed', playing);
  }

  function resetProgressUI() {
    els.timeCurrent.textContent = '0:00';
    els.seek.value = '0';
    setFill(els.seek, 0);
    els.seek.disabled = true;
  }

  function renderCurrentTime() {
    const total = getDuration();
    const current = total > 0 ? clamp(Number(audio.currentTime) || 0, 0, total) : 0;
    const pct = total > 0 ? (current / total) * 100 : 0;
    els.timeCurrent.textContent = formatTime(current);
    els.seek.value = String(Math.round(pct * 10));
    setFill(els.seek, pct);
  }

  function setNowCover() {
    els.nowCover.src = currentItem ? coverFor(currentItem, currentType) : FALLBACK_TRACK;
    els.nowCover.alt = '';
  }

  els.nowCover.addEventListener('error', () => {
    const fallback = currentType === 'beats' ? FALLBACK_BEAT : FALLBACK_TRACK;
    if (els.nowCover.src !== fallback) els.nowCover.src = fallback;
  });

  function updateMediaSession() {
    if (!('mediaSession' in navigator) || typeof window.MediaMetadata !== 'function') return;
    if (!currentItem) {
      try {
        navigator.mediaSession.metadata = null;
      } catch (_) {
        /* ignore */
      }
      return;
    }
    const artwork = [];
    const cover = currentItem.cover ? resolveAsset(currentItem.cover) : '';
    if (/^https?:/i.test(cover)) artwork.push({ src: cover, sizes: '600x600' });
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: currentItem.title,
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
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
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
      playCurrent();
    });
    set('pause', () => {
      audio.pause();
    });
    set('previoustrack', () => {
      playAdjacent(-1);
    });
    set('nexttrack', () => {
      playAdjacent(1);
    });
    set('seekto', (details) => {
      if (!details || !Number.isFinite(details.seekTime) || getDuration() <= 0) return;
      try {
        audio.currentTime = clamp(details.seekTime, 0, getDuration());
        renderCurrentTime();
      } catch (_) {
        /* ignore */
      }
    });
  }

  function selectItem(id, type, { autoplay = false, scroll = true } = {}) {
    const found = findItem(id, type);
    if (!found) return;
    const { item, type: itemType } = found;

    currentId = item.id;
    currentType = itemType;
    currentItem = item;
    trackError = false;
    isSeeking = false;
    duration = Number(item.duration) > 0 ? Number(item.duration) : 0;
    waveData = null;
    scope.gain = 1;

    els.nowTitle.textContent = item.title;
    els.nowTitle.title = item.title;
    setNowCover();

    els.timeCurrent.textContent = '0:00';
    els.timeTotal.textContent = formatTime(duration);
    els.seek.value = '0';
    els.seek.disabled = true;
    setFill(els.seek, 0);

    audio.pause();
    const src = resolveAsset(item.audio);
    if (src) {
      audio.src = src;
      audio.load();
    } else {
      audio.removeAttribute('src');
      audio.load();
      trackError = true;
    }

    updateMediaSession();
    syncRows();
    updateTransportDisabled();

    if (scroll && itemType === tab) scrollRowIntoView(rowFor(item.id), true);

    if (autoplay) playCurrent();
  }

  async function playCurrent() {
    if (!currentItem) {
      const items = getItems();
      if (items.length) selectItem(items[0].id, tab, { autoplay: true });
      return;
    }

    ensureAudioGraph();

    if (trackError) {
      const src = resolveAsset(currentItem.audio);
      if (!src) return;
      trackError = false;
      audio.src = src;
      audio.load();
      resetProgressUI();
    }

    try {
      const attempt = audio.play();
      if (attempt && typeof attempt.then === 'function') await attempt;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      console.warn('dr0ws: playback could not start', error);
      isPlaying = false;
      updatePlayButton();
      syncRows();
    }
  }

  function togglePlay() {
    if (!currentItem) {
      const items = getItems();
      if (items.length) selectItem(items[0].id, tab, { autoplay: true });
      return;
    }
    if (audio.paused) playCurrent();
    else audio.pause();
  }

  function playAdjacent(delta) {
    const queue = getItems();
    if (!queue.length) return;

    if (currentItem && currentType === tab) {
      const index = queue.findIndex((entry) => entry.id === currentId);
      if (index !== -1) {
        const next = queue[(index + delta + queue.length) % queue.length];
        if (next.id === currentId) {
          // single-item queue — restart it
          try {
            audio.currentTime = 0;
          } catch (_) {
            /* ignore */
          }
          renderCurrentTime();
          if (audio.paused) playCurrent();
          return;
        }
        selectItem(next.id, tab, { autoplay: true });
        return;
      }
    }

    const next = delta > 0 ? queue[0] : queue[queue.length - 1];
    selectItem(next.id, tab, { autoplay: true });
  }

  function handleRowClick(id) {
    if (currentItem && id === currentId && currentType === tab) {
      togglePlay();
      return;
    }
    selectItem(id, tab, { autoplay: true });
  }

  function handleEnded() {
    isPlaying = false;
    updatePlayButton();
    syncRows();

    const queue = getItems();
    if (!queue.length) return;

    let index = -1;
    if (currentItem && currentType === tab) index = queue.findIndex((entry) => entry.id === currentId);
    const next = queue[(index + 1) % queue.length];
    if (next && next.id !== currentId) selectItem(next.id, tab, { autoplay: true });
    else if (next) {
      try {
        audio.currentTime = 0;
      } catch (_) {
        /* ignore */
      }
      renderCurrentTime();
      playCurrent();
    }
  }

  /* ------------------------------------------------------------------------
     Audio events
     ------------------------------------------------------------------------ */

  function bindAudio() {
    audio.addEventListener('play', () => {
      isPlaying = true;
      updatePlayButton();
      syncRows();
      updateMediaSessionState();
    });

    audio.addEventListener('pause', () => {
      isPlaying = false;
      updatePlayButton();
      syncRows();
      updateMediaSessionState();
    });

    audio.addEventListener('ended', handleEnded);

    audio.addEventListener('loadedmetadata', () => {
      if (!currentItem) return;
      const known = Number(audio.duration);
      const total = Number.isFinite(known) && known > 0 ? known : Number(currentItem.duration) > 0 ? Number(currentItem.duration) : 0;
      duration = total;
      trackError = false;
      els.timeTotal.textContent = total > 0 ? formatTime(total) : '0:00';
      els.seek.disabled = !(total > 0);
      if (!isSeeking) renderCurrentTime();
    });

    audio.addEventListener('durationchange', () => {
      if (!currentItem) return;
      const known = Number(audio.duration);
      if (Number.isFinite(known) && known > 0) {
        duration = known;
        els.timeTotal.textContent = formatTime(known);
        els.seek.disabled = false;
      }
    });

    audio.addEventListener('timeupdate', () => {
      if (!isSeeking) renderCurrentTime();
    });

    audio.addEventListener('error', () => {
      if (!currentItem || !audio.getAttribute('src')) return;
      trackError = true;
      isPlaying = false;
      duration = 0;
      els.timeCurrent.textContent = '0:00';
      els.timeTotal.textContent = '--:--';
      els.seek.value = '0';
      setFill(els.seek, 0);
      els.seek.disabled = true;
      updatePlayButton();
      syncRows();
      updateTransportDisabled();
      console.warn('dr0ws: audio failed to load', currentItem.audio);
    });
  }

  function bindTransport() {
    els.playBtn.addEventListener('click', togglePlay);
    els.prevBtn.addEventListener('click', () => playAdjacent(-1));
    els.nextBtn.addEventListener('click', () => playAdjacent(1));

    els.seek.addEventListener('pointerdown', () => {
      if (!els.seek.disabled) isSeeking = true;
    });
    els.seek.addEventListener('input', () => {
      const total = getDuration();
      if (!currentItem || total <= 0) return;
      const pct = clamp(Number(els.seek.value) / 1000, 0, 1);
      els.timeCurrent.textContent = formatTime(total * pct);
      setFill(els.seek, pct * 100);
      try {
        audio.currentTime = total * pct;
      } catch (_) {
        /* metadata may still be loading on some browsers */
      }
    });
    els.seek.addEventListener('change', () => {
      isSeeking = false;
      renderCurrentTime();
    });
    const endSeeking = () => {
      if (!isSeeking) return;
      isSeeking = false;
      renderCurrentTime();
    };
    window.addEventListener('pointerup', endSeeking);
    window.addEventListener('pointercancel', endSeeking);

    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const interactive = target instanceof Element && target.closest('input, button, a, textarea, select, [contenteditable="true"]');
      if (interactive) return;

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const total = getDuration();
        if (!currentItem || total <= 0) return;
        event.preventDefault();
        const step = event.key === 'ArrowLeft' ? -5 : 5;
        try {
          audio.currentTime = clamp((Number(audio.currentTime) || 0) + step, 0, total);
          renderCurrentTime();
        } catch (_) {
          /* ignore */
        }
      }
    });
  }

  /* ------------------------------------------------------------------------
     Oscilloscope
     ------------------------------------------------------------------------ */

  function resizeScope() {
    const rect = els.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    if (w === scope.w && h === scope.h && dpr === scope.dpr) return;
    scope.w = w;
    scope.h = h;
    scope.dpr = dpr;
    els.canvas.width = Math.round(w * dpr);
    els.canvas.height = Math.round(h * dpr);
  }

  function drawScope(nowMs) {
    const ctx = scope.ctx;
    const palette = scope.palette;
    if (!ctx || !palette || scope.w <= 0 || scope.h <= 0) return;

    const w = scope.w;
    const h = scope.h;
    const t = nowMs / 1000;

    ctx.setTransform(scope.dpr, 0, 0, scope.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const analyser = audioGraph ? audioGraph.analyser : null;
    const active = Boolean(analyser) && !audio.paused && !audio.ended && !trackError && audio.readyState >= 1;

    scope.energy += ((active ? 1 : 0) - scope.energy) * 0.11;
    if (!active && scope.energy < 0.002) scope.energy = 0;

    if (active && analyser) {
      if (!waveData || waveData.length !== analyser.fftSize) waveData = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(waveData);
      let peak = 0;
      for (let i = 0; i < waveData.length; i += 4) {
        const v = Math.abs(waveData[i] - 128) / 128;
        if (v > peak) peak = v;
      }
      const targetGain = Math.min(2.4, Math.max(1, 0.62 / Math.max(peak, 0.06)));
      scope.gain += (targetGain - scope.gain) * 0.06;
    }

    const energy = scope.energy;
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

    const samples = waveData ? waveData.length : 0;
    const steps = Math.max(96, Math.round(innerW * 1.35));
    const points = new Array(steps + 1);

    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const x = padX + u * innerW;
      const idle = idleAt(x);
      let y = mid + idle;
      if (samples > 0) {
        const idx = Math.min(samples - 1, Math.round(u * (samples - 1)));
        const v = (waveData[idx] - 128) / 128;
        const realY = clamp(mid + v * amp * scope.gain, 4, h - 4);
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
    drawScope(nowMs);
  }

  function initScope() {
    try {
      scope.ctx = els.canvas.getContext('2d');
    } catch (_) {
      scope.ctx = null;
    }
    readScopePalette();
    resizeScope();

    if ('ResizeObserver' in window) {
      scope.ro = new ResizeObserver(() => resizeScope());
      scope.ro.observe(els.scope);
    }
    window.addEventListener('resize', resizeScope);
    window.requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */

  async function init() {
    initVolume();
    initScope();
    bindTabs();
    bindVolume();
    bindTransport();
    bindAudio();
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

    // initial UI before the first selection
    els.nowTitle.textContent = '\u2014';
    setNowCover();
    resetProgressUI();
    updatePlayButton();

    const initialTab = tabFromHash() || 'tracks';
    const initialQueue = getItems(initialTab);
    if (initialQueue.length) {
      // select before painting the list so the first row is born highlighted
      currentId = initialQueue[0].id;
      currentType = initialTab;
      currentItem = initialQueue[0];
      duration = Number(initialQueue[0].duration) > 0 ? Number(initialQueue[0].duration) : 0;
      els.nowTitle.textContent = currentItem.title;
      els.nowTitle.title = currentItem.title;
      setNowCover();
      els.timeTotal.textContent = formatTime(duration);
      updateMediaSession();
    }
    setTab(initialTab, { updateHash: false });

    // load metadata for the pre-selected item without playing
    if (initialQueue.length) {
      const src = resolveAsset(currentItem.audio);
      if (src) {
        audio.src = src;
        audio.load();
      }
    }
    updateTransportDisabled();
  }

  init();
})();
