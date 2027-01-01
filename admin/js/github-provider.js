/* dr0ws admin — GitHub REST provider (no build step, no backend)
   Publishes a whole batch as ONE atomic commit through the Git Data API. */
(function (global) {
  'use strict';

  const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif'];
  const VIDEO_EXTENSIONS = ['.mp4', '.webm'];

  class GitHubError extends Error {
    constructor(message, status, payload) {
      super(message);
      this.name = 'GitHubError';
      this.status = status || 0;
      this.payload = payload || null;
    }
  }

  function encodePath(path) {
    return String(path).split('/').map(encodeURIComponent).join('/');
  }

  function encodeBranch(branch) {
    return String(branch).split('/').map(encodeURIComponent).join('/');
  }

  function isImagePath(path) {
    if (typeof path !== 'string' || !path.startsWith('assets/images/')) return false;
    const lower = path.toLowerCase();
    return IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
  }

  function isVideoPath(path) {
    if (typeof path !== 'string' || !path.startsWith('assets/video/')) return false;
    const lower = path.toLowerCase();
    return VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
  }

  function decodeBase64Utf8(base64) {
    const clean = String(base64 || '').replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  async function contentToBase64(content) {
    let bytes;
    if (typeof content === 'string') {
      bytes = new TextEncoder().encode(content);
    } else if (content instanceof Uint8Array) {
      bytes = content;
    } else if (content instanceof ArrayBuffer) {
      bytes = new Uint8Array(content);
    } else if (content && typeof content.arrayBuffer === 'function') {
      bytes = new Uint8Array(await content.arrayBuffer());
    } else {
      bytes = new TextEncoder().encode(String(content));
    }
    const chunk = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  class GitHubProvider {
    constructor({ owner, repo, branch = 'main', token, fetchImpl, apiBase = 'https://api.github.com' }) {
      this.owner = String(owner || '').trim();
      this.repo = String(repo || '').trim();
      this.branch = String(branch || 'main').trim() || 'main';
      this.token = String(token || '').trim();
      this.fetchImpl = fetchImpl || global.fetch.bind(global);
      this.apiBase = apiBase.replace(/\/+$/, '');
      this.slug = `${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`;

      if (!this.owner || !this.repo) throw new GitHubError('请填写 Owner 和 Repository。', 0);
      if (!this.token) throw new GitHubError('请填写 Fine-grained personal access token。', 0);
    }

    async request(method, path, { body, allow404 = false } = {}) {
      const url = /^https?:\/\//i.test(path) ? path : this.apiBase + path;
      const headers = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      };
      if (body !== undefined) headers['Content-Type'] = 'application/json';

      let response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (_cause) {
        throw new GitHubError('无法连接 GitHub API，请检查网络后重试。', 0, null);
      }

      const text = await response.text();
      let payload = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch (_err) {
          payload = null;
        }
      }

      if (!response.ok) {
        if (allow404 && response.status === 404) return null;
        const detail = payload && typeof payload.message === 'string' ? payload.message : text.slice(0, 180);
        const error = new GitHubError(detail || `GitHub API 请求失败（HTTP ${response.status}）`, response.status, payload);
        // Keep the permission hints GitHub sends so 403s can be explained precisely.
        if (response.headers && typeof response.headers.get === 'function') {
          error.acceptedPermissions = response.headers.get('x-accepted-github-permissions') || '';
          error.oauthScopes = response.headers.get('x-oauth-scopes') || '';
        }
        throw error;
      }
      return payload;
    }

    /**
     * Probe the token's write permission with an empty, unreferenced blob.
     * Fine-grained tokens can read the repo while lacking Contents: read and write,
     * and GitHub's repo `permissions` field reflects the account, not the token.
     */
    async verifyWrite() {
      try {
        await this.request('POST', `/repos/${this.slug}/git/blobs`, {
          body: { content: '', encoding: 'base64' },
        });
        return true;
      } catch (error) {
        if (error instanceof GitHubError && error.status === 403) {
          if (/rate limit/i.test(String(error.message || ''))) throw error;
          throw new GitHubError(
            '这个 Token 没有本站仓库的写入权限（GitHub 返回 403）。请到 GitHub → Settings → Developer settings → Fine-grained tokens 打开这个 Token，把 Repository permissions → Contents 设为 Read and write（若用的是 classic Token 则勾选 repo），保存后再回来连接。',
            403,
            error.payload
          );
        }
        // Any other failure here (network hiccup, 5xx, proxy) should not block
        // entering the console when the read-only load already succeeded.
        return true;
      }
    }

    /** Validate access and read site.json + the image library. */
    async load() {
      const repoInfo = await this.request('GET', `/repos/${this.slug}`);
      if (repoInfo && repoInfo.permissions && repoInfo.permissions.push === false) {
        throw new GitHubError('这个 Token 没有写入权限。请为它授予本仓库的 Contents: Read and write 权限。', 403);
      }

      const ref = encodeURIComponent(this.branch);
      const siteFile = await this.request(
        'GET',
        `/repos/${this.slug}/contents/${encodePath('data/site.json')}?ref=${ref}`,
        { allow404: true }
      );
      if (!siteFile) {
        throw new GitHubError(
          '仓库里找不到 data/site.json。请确认这是完整的站点仓库，并且分支填写正确。',
          404
        );
      }

      let data;
      try {
        data = JSON.parse(decodeBase64Utf8(siteFile.content).replace(/^\uFEFF/, ''));
      } catch (_err) {
        throw new GitHubError('data/site.json 不是有效的 JSON，请先在仓库里修复它。', 422);
      }

      let images = [];
      const dir = await this.request(
        'GET',
        `/repos/${this.slug}/contents/${encodePath('assets/images')}?ref=${ref}`,
        { allow404: true }
      );
      if (Array.isArray(dir)) {
        images = dir
          .filter((entry) => entry && entry.type === 'file' && isImagePath(entry.path))
          .map((entry) => entry.path);
      }

      const manifest = await this.request(
        'GET',
        `/repos/${this.slug}/contents/${encodePath('data/images.json')}?ref=${ref}`,
        { allow404: true }
      );
      if (manifest && typeof manifest.content === 'string') {
        try {
          const list = JSON.parse(decodeBase64Utf8(manifest.content).replace(/^\uFEFF/, ''));
          if (Array.isArray(list)) images = images.concat(list.filter(isImagePath));
        } catch (_err) {
          /* a broken manifest should not block the admin */
        }
      }
      images = Array.from(new Set(images)).sort();

      // Background video library: the folder listing plus the manifest written by the admin.
      let videos = [];
      const videoDir = await this.request(
        'GET',
        `/repos/${this.slug}/contents/${encodePath('assets/video')}?ref=${ref}`,
        { allow404: true }
      );
      if (Array.isArray(videoDir)) {
        videos = videoDir
          .filter((entry) => entry && entry.type === 'file' && isVideoPath(entry.path))
          .map((entry) => entry.path);
      }
      const videoManifest = await this.request(
        'GET',
        `/repos/${this.slug}/contents/${encodePath('data/videos.json')}?ref=${ref}`,
        { allow404: true }
      );
      if (videoManifest && typeof videoManifest.content === 'string') {
        try {
          const list = JSON.parse(decodeBase64Utf8(videoManifest.content).replace(/^\uFEFF/, ''));
          if (Array.isArray(list)) videos = videos.concat(list.filter(isVideoPath));
        } catch (_err) {
          /* a broken manifest should not block the admin */
        }
      }
      videos = Array.from(new Set(videos)).sort();

      return { repo: repoInfo, data, images, videos };
    }

    /**
     * Publish one atomic commit.
     * @param {object} payload
     * @param {object} payload.data        site.json contents
     * @param {string[]} payload.images    final assets/images listing
     * @param {string[]} [payload.videos]  final assets/video listing (omit to leave data/videos.json untouched)
     * @param {Map<string, Blob|string>|object} payload.files  new/replaced files (relative paths)
     * @param {string[]} payload.deletes   paths to remove
     * @param {string} [payload.message]   commit message
     */
    async publish({ data, images = [], videos, files = new Map(), deletes = [], message = 'dr0ws admin: publish site updates' }) {
      const refPath = encodeBranch(this.branch);
      const writes = new Map(files instanceof Map ? files : Object.entries(files || {}));
      writes.set('data/site.json', `${JSON.stringify(data, null, 2)}\n`);
      writes.set('data/images.json', `${JSON.stringify(Array.from(new Set(images)).sort(), null, 2)}\n`);
      if (Array.isArray(videos)) {
        writes.set('data/videos.json', `${JSON.stringify(Array.from(new Set(videos)).sort(), null, 2)}\n`);
      }

      const reference = await this.request('GET', `/repos/${this.slug}/git/ref/heads/${refPath}`);
      if (!reference || !reference.object || !reference.object.sha) {
        throw new GitHubError(`找不到分支 ${this.branch}，请检查分支名称。`, 404);
      }
      const headSha = reference.object.sha;
      const head = await this.request('GET', `/repos/${this.slug}/git/commits/${headSha}`);
      const baseTree = head && head.tree ? head.tree.sha : null;
      if (!baseTree) throw new GitHubError('无法读取最新提交的目录树。', 500);

      // 1) upload every new / changed file as a blob
      const treeEntries = [];
      for (const [filePath, content] of writes.entries()) {
        const base64 = await contentToBase64(content);
        const blob = await this.request('POST', `/repos/${this.slug}/git/blobs`, {
          body: { content: base64, encoding: 'base64' },
        });
        treeEntries.push({ path: filePath, mode: '100644', type: 'blob', sha: blob.sha });
      }

      // 2) deletions are tree entries with sha:null
      for (const filePath of Array.from(new Set(deletes))) {
        if (!filePath || writes.has(filePath)) continue;
        treeEntries.push({ path: filePath, mode: '100644', type: 'blob', sha: null });
      }

      // 3) tree → commit → fast-forward the branch
      const tree = await this.request('POST', `/repos/${this.slug}/git/trees`, {
        body: { base_tree: baseTree, tree: treeEntries },
      });
      const commit = await this.request('POST', `/repos/${this.slug}/git/commits`, {
        body: { message, tree: tree.sha, parents: [headSha] },
      });

      try {
        await this.request('PATCH', `/repos/${this.slug}/git/refs/heads/${refPath}`, {
          body: { sha: commit.sha, force: false },
        });
      } catch (error) {
        if (error instanceof GitHubError && (error.status === 422 || error.status === 409)) {
          throw new GitHubError('发布冲突：仓库刚刚有了新的提交。请重新连接后再发布。', 409, error.payload);
        }
        throw error;
      }

      return {
        sha: commit.sha,
        url: commit.html_url || `https://github.com/${this.owner}/${this.repo}/commit/${commit.sha}`,
      };
    }
  }

  const exported = { GitHubProvider, GitHubError, isImagePath, isVideoPath };
  global.Dr0wsAdmin = Object.assign(global.Dr0wsAdmin || {}, exported);
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
