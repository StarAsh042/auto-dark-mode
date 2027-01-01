# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 新增

- 新增 `scripts/visual-check.mjs` 与 npm 脚本：`visual:fixture` 在无头 Chromium 中加载构建后的扩展，用固定 960×640 页面验证整页反色、站点 `INVERT` 媒体与普通 `<img>` 的 `A(clamp(B(x)))` 合成，异常时非零退出；`visual:live` 访问公开站点并动态开关扩展，结果写入 `artifacts/visual/live-report.json`（非 CI 门禁）。
- CI 在打包后安装 Chrome for Testing 并运行 `npm run visual:fixture`，始终上传 `artifacts/visual/`（截图与报告）。
- 新增 `docs/audit/VISUAL-VERIFICATION.md`，记录浏览器版本、命令、阈值、实测指标与限制。

### 变更

- 修正文档中媒体「像素级还原」的表述：SVG 滤镜中间输出逐通道裁剪，饱和纯色经 `A(clamp(B(x)))` 后与原色存在偏差；中低饱和色可保持原色。fixture 使用裁剪后的参考值，live 诊断按裁剪感知模型比较不透明媒体。

### 修复

- 站点记忆的全部写入（记录检测结果、迁移旧记录、设置页删除与清空）改由后台通过独立 Promise 队列串行处理；内容脚本各 frame 只发送 `adm-record-host-result` / `adm-migrate-host-results` 消息，设置页删除/清空发送 `adm-remove-host-result` / `adm-clear-host-results`，多 frame 并发写入不再互相覆盖。后台校验消息中的主机名与结果值，失败返回 `{ ok: false, error }`。
- 启动改为配置优先：内容脚本先并行等待真实配置、站点记忆与标签页手动状态，再做首次决定；禁用、已排除或手动关闭的页面不再先注入暗色或显示覆盖层。读取期间到达的配置变更与标签状态消息会合并后在首轮决定后补齐，补齐为不注入时立即撤掉覆盖层。启用且首次访问的浅色页面等待存储期间可能短暂显示原页面色。

## [1.2.1] - 2027-01-02

### 变更

- 工具栏弹窗改用与设置页共享的 `theme.css` 深色 + 金色主题：背景 `#14161b`、正文 `#e3e6eb`、面板 `#1c1f26`、边框 `#2f3440`、强调色 `#e8b04b`；自动/开启选中态使用金色，关闭选中态使用设置页红色 `#ff7b72`，排除开关开启同样使用金色。
- 设置页内联样式改为引用同一组主题变量，视觉保持不变；`dist/` 新增 `theme.css` 并由构建复制、打包可达性校验覆盖。
- 主题测试与 Edge headless 冒烟增加配色断言：两页背景色均为 `rgb(20, 22, 27)`，弹窗选中态为 `rgb(232, 176, 75)`。

## [1.2.0] - 2027-01-02

### 新增

- 弹窗新增「排除当前网站」开关：按可注册域名（如 `mail.google.com` → `google.com`）加入或移出排除列表；已有更具体条目覆盖当前页面时开关锁定并显示来源条目，不直接删除该条目。IP、localhost 等无注册域名场景回退到主机名；`chrome://`、`file://` 等不支持页面禁用开关。
- 弹窗通过 `activeTab` 权限在打开时读取当前标签 URL；保存后沿用配置变更广播立即在页面生效。
- 新增运行时依赖 `tldts`（仅打包进 popup），按公共后缀与私有后缀边界计算站点键（`alice.github.io` 独立成条）。

### 变更

- zip 体积预算由 35,840 B 调整为 81,920 B；当前打包约 78.6 KB。
- `manifest.json` 权限由仅 `storage` 调整为 `storage` 与 `activeTab`，不新增 `host_permissions` 或 `tabs` 权限。

## [1.1.0] - 2027-01-01

### 新增

- TypeScript 源码与 esbuild 构建：`src/` 为唯一源码，`npm run build` 生成 `dist/`，`npm run pack` 按 manifest 可达性打包并校验 35,840 B 的 zip 体积预算。
- 站点规则按主机名标签边界匹配：普通域名（如 `youtube.com`）只匹配自身与子域，`notyoutube.com` 不再误命中；`ebay.*` 等通配只匹配标签级主机，`ebayx.com` 不再误命中。
- 单条规则内的多条 URL 行全部参与匹配（此前只取第一条），`rubydoc.info` 等站点可正常命中。
- `manifest.json` 声明 `minimum_chrome_version: "105"`，明确支持 Chrome / Edge 105 及以上。
- `npm run verify`（lint + typecheck + test）与 CI（Node 24）串联 lint、类型检查、测试、打包与体积门禁。

### 变更

- 排除列表改为域名语义：条目匹配自身及所有子域，忽略大小写，自动清理协议、路径与前导尾点；公共后缀（如 `com`、`co.uk`）会排除全部站点，设置页已加警示。
- 站点记忆改为带时间戳的记录 `{ result, ts }`，保留 30 天、最多 500 个域名；同一结果 24 小时内不重复写入，超出上限按最近写入淘汰最旧记录；旧版字符串记录在读取时自动迁移。
- 站点规则的 INVERT 输出改用与内容脚本一致的滤镜 id `#adm-reverse-filter`，站点反色规则不再失配。
- 移除未引用图标 `icons/icon.svg`，`dist/` 只包含 manifest 可达的运行文件。

### 修复

- 设置页与内容脚本共用同一套配置归一化、排除判断、站点匹配与站点记忆逻辑，消除多处重复实现。
- 站点规则解析不再把大写 CSS 行误判为命令；规则块顺序与 CSS 文本保持原样。
- 内容脚本新增可选诊断日志：`chrome.storage.local` 中 `diagnostics: true` 时把错误输出到页面控制台，默认静默。
- Shadow DOM 注入改为事件驱动：活动期间使用 `attachShadow` 钩子与 MutationObserver 待扫集合合批，不再有每秒全量扫描；observer 按 root 复用并在关闭或清理时断开、恢复原钩子。
- 后台、弹窗与内容脚本校验标签页状态值，非法的 `state` 不再写入存储或覆盖当前页状态；损坏的存储记录按 `auto` 读取。
- 后台标签页状态的读改写串行化，并发切换或标签关闭时不再丢失更新；设置页校验暗色主色调，仅接受 `#rrggbb` 并归一化为小写，非法值回退默认。
- 内容脚本在 SPA 修改 class/style 等属性时重新判定受影响节点及子树的媒体背景/暗色表面分类；关闭时移除全部 `adm-*` 分类类并清空扫描缓存，再次开启重新扫描。
- 背景色解析支持带 alpha 的 3/4/6/8 位 hex、legacy/modern `rgb()/rgba()`、百分比通道、`transparent`、`color(srgb ...)` 与 `oklch(...)`，提升已暗表面与高亮区域的判定覆盖。

### 移除

- 仓库根目录的旧版手写分发 JS（`background.js`、`content.js`、`config.js`、`options.js`、`popup.js`）与 `vendor/darkrule.js`，改由 `src/` 构建产物提供。
- `manifest.json` 中未使用的 `host_permissions: ["<all_urls>"]`，扩展仅保留 `storage` 权限。

## [1.0.0] - 2026-12-08

首个版本。

### 新增

- 自动检测网页是否已是暗色主题：暗色页面完全跳过，浅色页面自动套用夜间滤镜。
- 三阶段启动：`document_start` 同步注入（消除浅色页面首屏闪白）→ 读取配置与站点记忆 → 读取标签页手动状态。
- 站点主题记忆：按 hostname 记住上次检测结果，再次访问时首屏即可选对主题；设置页可查看与清除。
- 反色使用 SVG `feColorMatrix` 矩阵 A，媒体使用其精确逆矩阵 B（`A×B = I`），图片/视频像素级还原。
- 媒体保色：图片、视频、canvas、iframe、表情包、头像、头像框（含 CSS `background-image` / `mask-image` / `border-image` 形式）。
- Shadow DOM 支持：逐层注入滤镜定义与规则，覆盖懒挂载的 shadow root。
- iframe 支持：每个 frame 独立检测；父页面把 iframe 视为媒体，净效果 `A∘B∘A = A` 仍然正确。
- 弹窗蒙层保持暗色，对话框子元素恢复正常反色。
- 大面积高亮彩色区域适度压暗：只压暗 20%，色相不变。
- 局部暗色表面豁免：混合主题页面中原生暗色区块不被翻白。
- 暗色主色调可配置，默认 `#1a1a1a`（约 10% 白）。
- 工具栏弹窗：本页「自动 / 开启 / 关闭」；后台按标签页维护状态并显示徽标。
- 设置页：总开关、暗色跳过开关、暗色主色调、排除域名列表、已记住主题的站点管理。
- 本地打包站点规则数据，不依赖 Tampermonkey 或任何远程代码。

### 修复

- 暗色页面在没有原始 `theme-color` 时，移除滤镜后残留 `#131313`。
- `<picture>` 与 `<img>` 双重逆滤镜，导致视频封面反而反色。
- `[class*="face"]` 误伤含 `surface` / `interface` 的亮色卡片。
- `document_start` 时 body 尚未存在，首次扫描扫不到内容，暗色表面漏标。
- 页面加载早期的浅色采样会覆盖已记住的暗色站点。
