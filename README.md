# dr0ws

个人音乐作品站：无构建步骤的纯静态站点（Windows 95 / 极简风），包含公开播放页与浏览器端管理控制台。

- 公开页：`/`（上下两个独立播放器窗口 `TRACKS` / `BEATS`，各自带示波器，列表平铺；底部是账号链接窗口；整页可滚动）
- 控制台：`/admin/`（增删改排序、上传/替换/删除图片、站点展示设置、发布到 GitHub）

所有内容都放在仓库里，由 GitHub Pages 免费托管；控制台直接调用 GitHub API 提交，不需要任何后端或付费服务。

当前线上地址：

- 仓库：<https://github.com/Drows233/dr0wsmuzic>
- 公开页：<https://drows233.github.io/dr0wsmuzic/>
- 控制台：<https://drows233.github.io/dr0wsmuzic/admin/>

---

## 1. 目录结构

```
.
├── index.html                 公开播放页
├── styles.css                 公开页样式（含 4 套配色主题 + 背景层）
├── app.js                     两个独立播放器、示波器、背景切换、本地草稿读取
├── data/
│   ├── site.json              站点内容（站点名、配色、图标、背景、曲目、伴奏）
│   ├── images.json            图片素材清单（控制台会自动维护）
│   └── videos.json            背景视频清单（控制台会自动维护）
├── assets/
│   ├── audio/                 音频文件（mp3 / wav / ogg / m4a / aac / flac / opus / webm）
│   ├── images/                封面、站点图标等图片
│   ├── video/                 背景视频（mp4 / webm）
│   ├── fonts/                 本地字体（Silkscreen、Pixelify Sans，均为 OFL 许可）
│   └── icon.ico               桌面快捷方式用的图标
├── admin/
│   ├── index.html             控制台页面
│   ├── admin.css              控制台样式
│   ├── admin.js               控制台逻辑
│   └── js/
│       ├── github-provider.js GitHub API 读写（一次提交发布整批改动）
│       ├── local-provider.js  本地草稿（IndexedDB）
│       └── cover-reader.js    读取音频文件内置封面（ID3 APIC / FLAC PICTURE / M4A covr / OGG 注释）
├── tools/
│   ├── serve.mjs              零依赖本地静态服务器（支持 Range，音频/视频可拖动）
│   ├── open-admin.ps1         启动器：没运行就起服务，就绪后打开 /admin/
│   └── start-admin.cmd        双击调用 open-admin.ps1 的批处理
├── .nojekyll                  告诉 GitHub Pages 不要用 Jekyll 处理（原样发布）
└── .gitignore
```

---

## 2. 本地预览与桌面快捷方式

页面通过 `fetch` 读取 `data/*.json`，直接双击 `index.html`（`file://`）无法运行，需要起一个本地静态服务。在项目根目录执行：

```bash
# 推荐：项目自带，零依赖，音频/视频支持拖动（Range 请求）
node tools/serve.mjs 8765

# 或者用 npx
npx --yes serve . -l 8765
```

然后打开：

- 公开页：<http://localhost:8765/>
- 控制台：<http://localhost:8765/admin/>

> 本机（Windows）的 `python` 是 Microsoft Store 的占位程序，`python -m http.server` 用不了，用上面的命令即可。

### 桌面快捷方式「dr0ws 控制台」

双击桌面上的 `dr0ws 控制台.lnk`：

1. 先看 `http://127.0.0.1:8765/admin/` 是不是已经在跑（在跑就直接打开浏览器）；
2. 没跑就让 `node tools/serve.mjs` 在后台静默启动（8765 被别的程序占着时会顺延试 8766–8770）；
3. 服务就绪后用默认浏览器打开控制台。

- 快捷方式指向 `tools/open-admin.ps1`（用 PowerShell 隐藏窗口运行，不会留黑框），图标是 `assets/icon.ico`；
- 也可以直接双击 `tools/start-admin.cmd`，效果一样；
- 启动器优先用系统里的 `C:\Program Files\nodejs\node.exe`，找不到再用 PATH 里的 `node`；
- 服务进程会一直在后台运行到关机或手动结束，之后再次双击快捷方式只会新开一个控制台标签页；
- 启动记录在 `%TEMP%\dr0ws-open-admin.log`，打不开时先看这里；
- 如果挪动了整个项目文件夹，快捷方式会失效，把它重新指向新的 `tools\open-admin.ps1` 即可；
- 公开页（`/`）不需要快捷方式，线上直接访问 GitHub Pages。

---

## 3. 部署到 GitHub Pages

1. 在 GitHub 新建一个**公开**仓库（例如 `dr0wsbeatz`）。
2. 把本目录里的全部文件推到仓库默认分支（`main`）：

   ```bash
   git init
   git add .
   git commit -m "init dr0ws site"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```

   也可以直接在网页上上传文件，或把仓库作为模板导入。
3. 打开仓库 **Settings → Pages**：
   - **Source** 选 `Deploy from a branch`
   - **Branch** 选 `main`，目录选 `/ (root)`
   - 保存。
4. 等 1–2 分钟，访问 `https://<你的用户名>.github.io/<仓库名>/`。
   控制台地址是 `https://<你的用户名>.github.io/<仓库名>/admin/`。

> 仓库名如果是 `<你的用户名>.github.io`，站点地址就是 `https://<你的用户名>.github.io/`。
> 以后每次在控制台发布，GitHub Pages 通常会在 1 分钟内更新。

---

## 4. 连接控制台用的 Token

控制台需要一个 **Fine-grained personal access token**（细粒度令牌）：

1. 打开 <https://github.com/settings/personal-access-tokens/new>。
2. **Token name** 随便填，**Expiration** 按需选（过期后需要重新生成并连接）。
3. **Repository access** 选 `Only select repositories`，只勾选本站仓库。
4. **Permissions → Repository permissions** 把 **Contents** 设为 `Read and write`（这是唯一必需的权限）。
5. 生成并复制 Token，回到控制台的连接表单：

   | 字段 | 填什么 |
   | --- | --- |
   | Owner | 你的 GitHub 用户名 |
   | Repository | 仓库名 |
   | Branch | 默认 `main`（Pages 分支） |
   | Token | 刚才生成的 `github_pat_…` |

Token 的保存位置由连接表单里的「在这台电脑上记住连接」决定：

- **勾选（默认）**：Owner / Repository / Branch / Token 存在这台电脑浏览器的 `localStorage`（`dr0ws.admin.creds`），下次打开控制台（线上或桌面快捷方式）会**自动连上仓库**，不用再填；点「断开」或清除浏览器数据即删除。令牌失效（401）时也会自动清掉并退回连接页。
- **不勾选**：Token 只存在当前标签页的 `sessionStorage`，关闭标签页或点「断开」即清除，下次需要重新粘贴。

Token 只用于访问 GitHub API，不会写入仓库，也不会发到 GitHub 以外的地方。连接时控制台会先验证 Token 真的有写入权限（发一个空 blob 探测，不会产生提交或改动分支内容），权限不够会直接拦在连接页并提示怎么改；也可以从连接页的「管理已有 Token ↗」直接打开 <https://github.com/settings/personal-access-tokens> 修改现有 Token 的权限。
连接表单会预填当前仓库（Owner `Drows233`、Repository `dr0wsmuzic`、Branch `main`），本地打开控制台时同样如此，正常情况只需要粘贴 Token 一次。

连接失败时控制台会说明原因：401 = Token 无效或过期；403 = 没给 Contents 写权限（修改同一个 Token 的权限后即可重试，无需重新生成）；404 = 仓库名/分支不对或 Token 没授权给这个仓库。

---

## 5. 控制台怎么用

- **曲目 / 伴奏**：「＋ 添加」选择音频文件（自动探测时长并猜标题）和封面；每行可以上移、下移、拖动左侧点阵排序、编辑、删除。列表里的顺序就是公开页的显示顺序（公开页按数组顺序平铺，不再按日期分组）。
- **封面自动读取**：在「添加 / 编辑」弹窗里选好音频后，控制台会立刻读取音频文件自带的内嵌封面（MP3 的 ID3v2 `APIC`/`PIC`、FLAC 的 `PICTURE` 块或 Vorbis 注释、M4A/MP4 的 `covr`、OGG/Opus 的 `METADATA_BLOCK_PICTURE`），直接设为该条目的封面并显示缩略图：封面区绿字提示「已自动读取音频内置封面（JPG · 44 KB）」。确定后封面对应的图片文件会以 `assets/images/<名字>-cover-<token>.<ext>` 加入图片素材库，随条目一起保存 / 发布，不需要再单独导入封面图片。
  - 音频里没有封面、格式不支持（WAV / AAC 等通常不带封面）、封面超过 8 MB 或读到损坏数据时：封面区会给出黄字提示（例如「这个音频里没有内置封面，请点「选择图片」手动添加封面（不影响音频导入）」），**音频导入不受影响**，仍可照常点「选择图片」手动补封面。
  - 手动优先：如果先手动选了封面（或在弹窗里点过「选择图片 / 移除封面」），再选带封面的音频不会覆盖你的选择，只会提示音频里带有内置封面；想重新自动读取可先「移除封面」再重选音频。编辑已有条目时替换音频，新音频的内置封面会替换旧封面（未手动干预的前提下）。
  - 自动读到的封面若在弹窗里被取消 / 替换，会从待发布素材里清理掉，不会在仓库里留下没用的图片。
- **图片**：拖拽或点「上传图片」添加（PNG / JPG / WebP / GIF / SVG / AVIF，单张 ≤ 8 MB）；每张卡片可以「替换」「删除」，并显示它正被哪些位置使用。替换会生成新文件名，让浏览器缓存自动失效；删除被使用的图片时，那些位置会恢复默认样式。
- **展示**：站点名称、配色（`经典青 teal` / `梅子紫 plum` / `深海蓝 ocean` / `单色灰 mono`）、站点图标、桌面背景（见下）。
- **发布更改**：一次发布 = 一个提交。所有新增文件、修改后的 `data/site.json` / `data/images.json` / `data/videos.json`、删除项打包成一个 commit 推到分支；中途失败不会留下半截状态。
- 遇到「发布冲突」（别人刚推了新提交）：重新连接后再发布即可。

### 桌面背景

「展示 → 背景」三种类型单选切换，改动会立刻镜像到控制台自己的桌面，所见即所得：

| 类型 | 说明 |
| --- | --- |
| 动态视频 | 用一段 mp4 / webm 做公开页桌面背景，静音、循环、铺满（`object-fit: cover`）；还没有视频时会直接弹出视频选择框 |
| 静态图片 | 用「图片」里的任意一张图铺满桌面；还没有图片时会弹出图片选择框 |
| 主题纯色 | 配色主题自带的纯色点阵桌面（默认） |

- 视频从 `assets/video/` 里选，或点「上传视频」新增（MP4 / WebM，单个 ≤ 50 MB）。
- 当前项目使用的背景视频是 `assets/video/glitch-zoom-2ee7e6.mp4`（竖屏 720×1280，约 12.6 MB，17.9 秒）。
- 「移除」会解除背景视频，回退到静态图片（有壁纸时）或主题纯色；发布时不再被引用的视频文件会一并从仓库删除。
- 背景视频在公开页的处理：
  - 自动播放被浏览器拦截时，在用户第一次点击/按键后重试播放；
  - 系统开启「减少动态效果」时只显示首帧、不播放；
  - 标签页切到后台自动暂停，回到前台恢复；
  - 视频加载失败（404、格式不支持）时自动回退到背景图片（若配置了）或主题纯色，控制台桌面遇到这种情况会每隔 20 秒重试最多 3 次，以兼容 GitHub Pages 发布后的短暂延迟。
- 背景层之上固定有一层半透明暗角/遮罩，保证标题栏、列表与播放器文字在任何视频上都清晰可读。

### 本地试玩（不碰 GitHub）

连接页的「本地试玩」把改动保存到当前浏览器的 IndexedDB，不需要 Token：

- 「保存草稿」写入本地草稿；「预览草稿 ↗」打开 `/?preview=local`，用草稿内容渲染公开页（未发布的音频/图片也能直接预览，含新上传的）。
- 「撤销」回到上次保存的状态；「清除本地草稿」回到仓库自带的内容。
- 本地草稿只在当前浏览器、当前域名下可见（同一标签页里刷新会自动回到草稿；新开标签页需要再点一次「本地试玩」）；正式上线仍需连接 GitHub 发布。

### 大小与格式

| 类型 | 建议 | 上限 |
| --- | --- | --- |
| 图片 | 正方形封面 512–1024 px，背景图 1920 px 左右 | 单张 8 MB |
| 音频 | MP3 128–192 kbps | 单个 30 MB |
| 背景视频 | MP4（H.264）/ WebM，720p–1080p，10–30 秒，10–30 MB | 单个 50 MB |

控制台会拒绝超过上限的文件。GitHub 单文件硬上限 100 MB，Pages 站点建议保持在 1 GB 以内（目前仓库只有图标、背景视频和字体，远小于这个量级）。

---

## 6. 数据结构

`data/site.json`：

```json
{
  "version": 1,
  "site": {
    "name": "dr0ws",
    "theme": "teal",
    "icon": "assets/images/icon.svg",
    "wallpaper": "",
    "background": {
      "type": "video",
      "video": "assets/video/glitch-zoom-2ee7e6.mp4"
    }
  },
  "tracks": [
    {
      "id": "trk_example",
      "title": "example",
      "audio": "assets/audio/example-1a2b3c.mp3",
      "cover": "assets/images/example-4d5e6f.png",
      "duration": 168.2
    }
  ],
  "beats": []
}
```

- `site.theme`：`teal` / `plum` / `ocean` / `mono`。
- `site.background.type`：桌面背景类型，`video`（动态视频）/ `image`（静态图片）/ `theme`（主题纯色）。
- `site.background.video`：背景视频路径（`assets/video/…`），仅 `type` 为 `video` 时生效。
- `site.wallpaper`：背景图片路径，仅 `type` 为 `image` 时生效；为空字符串表示没有背景图。
- 兼容旧数据：`site.json` 里没有 `background` 字段时，有 `wallpaper` 就按 `image` 处理，否则按 `theme` 处理。
- `site.icon`：站点图标（标题栏与浏览器标签页）。
- `tracks` 是主曲目，`beats` 是伴奏；`id` 建议保持唯一，`title` 和 `audio` 为空的条目会被公开页忽略。初始状态两者都是空数组，没有预置曲目。
- `date`：已停用（公开页取消了年份/月份分组）。旧数据里残留的 `date` 字段会被忽略，下次在控制台保存/发布时自动清掉。
- `duration` 只用于列表未加载好时显示总时长，单位秒，控制台会自动写入。
- `data/images.json` 是 `assets/images/` 下的图片路径数组（排序后的清单），`data/videos.json` 是 `assets/video/` 下的视频路径数组；两者都由控制台发布时自动重建。图片/视频建议一律通过控制台上传；直接丢进 `assets/images/` 或 `assets/video/` 的文件要等下次连接仓库时才会出现在选择列表里。

音频路径规则：`assets/audio/<名字>-<6位随机token>.<扩展名>`；图片是 `assets/images/<名字>-<6位随机token>.<扩展名>`；视频是 `assets/video/<名字>-<6位随机token>.<扩展名>`。**不要手动改文件名**，要换文件请用控制台的「替换」或重新选择，否则公开页会引用不到。

---

## 7. 公开页行为说明

- 页面结构：`TRACKS` 窗口在上、`BEATS` 窗口在下、`LINKS` 账号链接窗口在最底部，整页上下滚动（滚轮 / 触控板 / 触摸拖动）。每个播放器窗口都有独立的示波器、封面、进度条、上一首/播放/下一首、音量与静音按钮。
- 每个窗口首次进入会选中本窗口队列的第一首（不自动播放，避免被浏览器拦截）；点任意一行即播放，再点当前行或按播放键暂停。
- 同一时间只有一个窗口发声：一个窗口开始播放时，另一个窗口自动暂停并同步按钮状态。音量与静音是共用的，两个窗口的滑块会同步移动，状态记在 `localStorage`。
- 列表是平铺的单一列表，顺序与控制台里的一致。播放队列就是列表顺序，播完自动接下一首，最后一首之后回到第一首。
- 示波器是真实音频波形（`AnalyserNode.getByteTimeDomainData`），暂停时显示缓慢起伏的基线；开启「减少动态效果」的系统设置时基线静止、只画一帧。**性能约定**：霓虹光晕用几层半透明宽描边叠出来，不使用 `shadowBlur`（2D 画布最贵的一档）；播放时按帧重绘，空闲时约 20 fps 只更新漂移基线，滚动到屏幕外或页面切到后台时完全不重绘。
- 键盘（焦点不在按钮/输入框上时）：空格控制最近操作的那个窗口的播放/暂停，`← / →` 后退/前进 5 秒；锁屏/媒体键通过 `MediaSession` 与当前发声的窗口同步歌名与封面。
- 地址栏 hash `#tracks` / `#beats` / `#links` 打开时会滚动到对应窗口，可直接分享。
- 窗口是静止的悬浮卡片：带多层柔和投影（悬浮阴影），但没有任何浮动、上浮或过渡动画，鼠标悬停不会移动窗口。
- 底部 `LINKS` 窗口列出 Instagram、哔哩哔哩、网易云音乐、抖音、SoundCloud，点击在新标签页打开（`target="_blank" rel="noopener noreferrer"`）。每条左侧显示对应平台的官网 logo（`assets/images/links/` 下的 `instagram.png`、`bilibili.ico`、`netease.ico`、`douyin.ico`、`soundcloud.ico`），文字与链接直接写在 `index.html` 的 `.links` 里。
- 桌面背景按 `site.background` 渲染：动态视频（静音循环、铺满、加载完成后淡入）/ 静态图片 / 主题纯色；视频或图片加载失败时逐级回退，不会出现空桌面。系统开启「减少动态效果」时视频停在首帧不播放。
- 页面不含任何宣传语、统计或第三方脚本；标题栏只显示 `site.name` 加窗口名（`TRACKS` / `BEATS` / `LINKS`）。

### 配色主题

`index.html` 的 `<html data-theme="teal">` 或 `site.json` 的 `site.theme` 控制。主题色定义在 `styles.css` 顶部的 `html[data-theme="…"]` 块里，想微调颜色直接改 CSS 变量即可（`--desktop`、`--title-a/b`、`--accent`、`--scope-*`）。

---

## 8. 初始内容与账号链接

- 仓库不再预置任何示例曲目或伴奏：`tracks` / `beats` 里只放真实作品。当前 `data/site.json` 的 `tracks` 为空，`beats` 收录了 14 首伴奏（`assets/audio/`，封面从各 MP3 内嵌的 ID3 封面提取到 `assets/images/`，同专辑共用同一张封面文件）。列表为空时播放器窗口显示 `NO SIGNAL`，播放按钮置灰。
- 其余素材：站点图标 `assets/images/icon.svg`、五个账号平台 logo（`assets/images/links/`）、桌面背景视频 `assets/video/glitch-zoom-2ee7e6.mp4` 和本地字体。
- 添加作品：在控制台「曲目」或「伴奏」页签点「＋ 添加」，选择音频文件（带内置封面的音频会自动读取封面，读不到再手动选封面），确定后点「保存草稿 / 发布更改」。
- 账号链接窗口是静态内容：改链接或增删平台直接编辑 `index.html` 里 `<ul class="links">` 的对应 `<a class="link-card" href="…">`；换 logo 替换 `<span class="link-card__logo">` 里的 `<img src="…">` 即可（显示尺寸 28×28）。
- 注意：**替换图片 ≠ 自动删除旧图**，旧图会在「图片」页签里保留（标记为「未使用」），确认不再需要后手动删除再发布，仓库不会留下垃圾文件。

---

## 9. 常见问题

| 现象 | 处理 |
| --- | --- |
| 打开站点 404 | 确认仓库是 public、Pages 的 Branch 选了 `main` 和 `/ (root)`、等 1–2 分钟 |
| 改了内容但网站还是旧的 | GitHub Pages CDN 有约 1 分钟延迟；音频/图片用了带随机新文件名，强制刷新（Ctrl+F5）一般就能看到 |
| 控制台发布报 401 | Token 过期或复制不完整，重新生成后连接 |
| 控制台报 403 | Token 的 Contents 权限不是 Read and write，或 Repository access 没包含这个仓库；去 <https://github.com/settings/personal-access-tokens> 编辑那个 Token，把 Contents 改成 Read and write，保存后直接重试（连接被拦时先重新点一次「连接」） |
| 发布报冲突 | 仓库在发布前又有了新提交，重新连接后再发布 |
| 本地试玩看不到草稿 | 草稿按浏览器 + 域名隔离；换浏览器/无痕窗口看不到 |
| 中文/空格文件名 | 上传后的文件名只保留英文字母数字和连字符，不会出错 |
| 音频时长显示 `--:--` | 该音频在浏览器里解码失败，确认是未损坏的受支持格式（推荐 MP3） |
| 背景视频不动 / 只有首帧 | 系统开了「减少动态效果」会停在首帧；或视频加载失败，已在控制台重新选择后发布 |
| 刚发布的视频背景 404 | GitHub Pages 有几十秒延迟，控制台会自动重试 3 次，稍等刷新即可 |
| 双击桌面快捷方式没反应 | 看 `%TEMP%\dr0ws-open-admin.log`；确认装了 Node.js 且 `tools\open-admin.ps1` 还在原路径 |
| 快捷方式打开了旧地址 / 提示连接失败 | 项目文件夹挪过位置，重新生成快捷方式指向新的 `tools\open-admin.ps1` |

---

## 10. 许可与声明

- 字体：**Silkscreen** 与 **Pixelify Sans** 均为 SIL Open Font License 1.1，许可文本在 `assets/fonts/OFL-*.txt`。
- 站点不含任何预置音频与示例封面；除字体（OFL）外，其余代码与素材的版权归仓库所有者所有。
