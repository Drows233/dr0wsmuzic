/* dr0ws admin — local browser draft provider (IndexedDB, no server)
   Used for the "本地试玩" mode and read by /?preview=local on the public page. */
(function (global) {
  'use strict';

  const DB_NAME = 'dr0ws-admin';
  const DB_VERSION = 1;
  const STORE = 'kv';
  const DRAFT_KEY = 'draft';

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('当前浏览器不支持 IndexedDB'));
        return;
      }
      let request;
      try {
        request = global.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onerror = () => reject(request.error || new Error('无法打开本地数据库'));
      request.onblocked = () => reject(new Error('本地数据库被其他标签页占用，请关闭后重试'));
      request.onsuccess = () => resolve(request.result);
    });
  }

  function idbGet(key) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          try {
            const tx = db.transaction(STORE, 'readonly');
            const request = tx.objectStore(STORE).get(key);
            request.onsuccess = () => {
              db.close();
              resolve(request.result === undefined ? null : request.result);
            };
            request.onerror = () => {
              db.close();
              reject(request.error || new Error('读取本地草稿失败'));
            };
          } catch (error) {
            db.close();
            reject(error);
          }
        })
    );
  }

  function idbSet(key, value) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          try {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(value, key);
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error || new Error('写入本地草稿失败'));
            };
            tx.onabort = () => {
              db.close();
              reject(tx.error || new Error('写入本地草稿被中止'));
            };
          } catch (error) {
            db.close();
            reject(error);
          }
        })
    );
  }

  function idbDelete(key) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          try {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).delete(key);
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error || new Error('删除本地草稿失败'));
            };
          } catch (error) {
            db.close();
            reject(error);
          }
        })
    );
  }

  async function getDraft() {
    return idbGet(DRAFT_KEY);
  }

  async function saveDraft(draft) {
    await idbSet(DRAFT_KEY, draft);
  }

  async function clearDraft() {
    await idbDelete(DRAFT_KEY);
  }

  /** Read the static seed shipped with the repo (used before the first local draft exists). */
  async function loadSeed(siteBaseUrl) {
    const base = siteBaseUrl || new URL('../', global.location.href).href;
    const siteRes = await fetch(new URL('data/site.json', base), { cache: 'no-store' });
    if (!siteRes.ok) throw new Error(`无法读取 data/site.json（HTTP ${siteRes.status}）`);
    const data = await siteRes.json();

    let images = [];
    try {
      const imgRes = await fetch(new URL('data/images.json', base), { cache: 'no-store' });
      if (imgRes.ok) {
        const list = await imgRes.json();
        if (Array.isArray(list)) images = list.filter((item) => typeof item === 'string' && item);
      }
    } catch (_error) {
      /* images.json is optional */
    }

    let videos = [];
    try {
      const videoRes = await fetch(new URL('data/videos.json', base), { cache: 'no-store' });
      if (videoRes.ok) {
        const list = await videoRes.json();
        if (Array.isArray(list)) videos = list.filter((item) => typeof item === 'string' && item);
      }
    } catch (_error) {
      /* videos.json is optional */
    }
    return { data, images, videos };
  }

  const LocalProvider = { getDraft, saveDraft, clearDraft, loadSeed, DB_NAME, DB_VERSION };

  global.Dr0wsAdmin = Object.assign(global.Dr0wsAdmin || {}, { LocalProvider });
  if (typeof module !== 'undefined' && module.exports) module.exports = { LocalProvider };
})(typeof window !== 'undefined' ? window : globalThis);
