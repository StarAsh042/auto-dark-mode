# ADR-0001：TypeScript + esbuild 构建与 1.1.0 行为语义

- 状态：已采纳（1.1.0）
- 日期：2027-01-01
- 关联：docs/audit/REPORT.md、docs/audit/FINDINGS.md、docs/audit/RFC-DRAFT.md

## 背景

审计确认扩展为单一手写 IIFE（`content.js` 915 行）加全局 `DMConfig`、字符串替换注入测试，并存在排除列表、站点规则匹配、站点记忆等确定缺陷与工程前提缺失。经评审确认后采纳第一波 P0 修复与工程化改造，范围与语义记录如下。

## 决策

### 构建与代码结构

- 全部运行源码迁入 `src/` 的 TypeScript（strict），不再提交根目录手写分发 JS；`vendor/darkrule.js` 的规则数据生成 `src/content/darkrule/rules.ts`。
- esbuild 逐入口打包：`background`、`content`、`options`、`popup` 四个 IIFE，目标 `chrome105`，压缩、无 source map；运行时依赖仅 `tldts`，只被打包进 `popup`。
- `dist/` 只含 manifest 可达的运行文件：`manifest.json`、`options.html`、`popup.html`、3 个 PNG 图标与 4 个入口 JS；删除未引用 `icons/icon.svg`。
- 共享逻辑集中在 `src/shared/{types,config,hostResults,filters}.ts`，站点规则解析与匹配在 `src/content/darkrule/`。
- 测试使用 `node:test` + jsdom；生产包不暴露测试钩子，测试专用入口由 `scripts/build-tests.mjs` 单独打包到 `tests/.build/`。

### 兼容性

- `manifest.json` 声明 `minimum_chrome_version: "105"`，仅支持 Chrome / Edge 105+；不面向 Firefox。

### 行为语义

- 排除列表：`normalizeList` 逐行 trim、去 `http(s)://`、路径、前导尾点，转小写，去空去重保序；`isExcluded(host, list)` 使用 `location.hostname`，命中条件为 `host === entry || host.endsWith('.' + entry)`，不校验公共后缀（设置页提示 `com`、`co.uk` 的风险）。
- 站点规则：`darkModeRule(url)` 解析规则块；普通域名只命中自身和标签边界上的子域（`notyoutube.com` 不命中 `youtube.com`）；含 `*` 的模式转标签级正则（`ebay.*` 命中 `ebay.com`/`www.ebay.com`/`ebay.co.uk`，不命中 `ebayx.com`）；同块任一 URL 行命中即选中该块，按块顺序取首个命中；无效 URL 返回空串；INVERT 输出使用 `FILTER_IDS.reverse = #adm-reverse-filter`；规则块顺序与自定义 CSS 文本保持原样。
- 站点记忆：`hostResults` 为 `Record<host, { result: 'dark' | 'light', ts: number }>`；TTL 30 天（2,592,000,000 ms），最多 500 条（按 ts 新到旧、同 ts 按 host 字典序）；同一结果且距今不足 24 小时不写，否则刷新 ts 并按最旧淘汰；非法或过期记录丢弃；旧版字符串记录按 `ts = now` 迁移并回写；content 以 `location.host` 为键。1.1.0 暂缓的多 frame 并发丢写已在下方 1.2.2 串行化。
- `manifest.json` 在 1.1.0 仅保留 `storage` 权限并移除无代码使用的 `host_permissions: ["<all_urls>"]`；1.2.0 为弹窗读取当前标签 URL 新增 `activeTab`（见下）；`content_scripts.matches`、`all_frames`、`run_at` 不变。
- 背景色解析支持带 alpha 的 3/4/6/8 位 hex、legacy/modern `rgb()/rgba()`、百分比通道、`transparent`、`color(srgb ...)` 与 `oklch(...)`；非法或不支持的格式返回 null，由调用方回退默认判断。
- 本波不包含运行时 observer 生命周期、状态校验、并发保护、SPA 重分类与主色调归一化，这些由后续 wave 2 / wave 3 追加。

### 工程门禁

- 根 `package.json` 集中 devDependencies；脚本：`build`、`build:test`、`pretest`、`test`、`lint`、`typecheck`、`verify`、`pack`。
- `scripts/pack.mjs`：先构建，按 manifest 收集可达文件并递归解析 HTML 引用的本地脚本/样式，校验存在与版本一致；生成 `artifacts/auto-dark-mode-<version>.zip`，打印逐文件 raw/deflate 与总量；zip 超过 81,920 B 以非零退出。
- CI 使用 Node 24：`npm ci` → `lint` → `typecheck` → `test` → `pack` → 上传 zip → 安装 Chrome for Testing 并运行 `visual:fixture` → 始终上传 `artifacts/visual/`；不自动打 tag、推送或发布 Release。
- 旧审计工作区 `tools/audit` 的依赖框架与测试已迁出或删除，审计结论与证据保留在 `docs/audit/`。

### 运行时稳健性与内容脚本改进（wave 2）

- Shadow DOM observer 以 `WeakMap<ShadowRoot, MutationObserver>` 按 root 复用；`clearShadowStyles` 断开全部 observer 并移除注入节点。
- 活动期间包装 `Element.prototype.attachShadow`，对新 root 在微任务中补注；宿主被替换时重新注入；清理时仅当原型方法仍是本扩展的包装函数才恢复原方法。
- 新增节点经 MutationObserver 进入待扫 `Set` 去重，200ms 合批处理；移除 `setInterval` 每秒全量扫描与点击补扫。
- 标签页状态只接受 `auto | on | off`；后台返回 `invalid-tab-id` / `invalid-state` 且不写入，内容脚本与弹窗忽略非法响应，损坏的存储值按 `auto` 读取。
- S3：`setupObservers` 与 Shadow DOM observer 在 `active` 时监听 `class/style/data-theme/data-color-mode/color-scheme` 属性变化，收集受影响元素后调用 `reclassifyElement`：目标元素按当前 computed style 重新计算，类变化时同时重算其后代。分类是幂等的，只增删差异类。
- S9：`removeDark` 在断开 observer、移除注入节点后，清理 document 与各 shadow root 上的 `adm-media-bg`、`adm-dark-surface`、`adm-host-reverse`、`adm-dim-surface`、`adm-scrim`，并重置 scanned WeakSet，下一次启用会重新扫描。

### 并发与配置校验（wave 3）

- S1：后台标签页状态的读改写全部经过同一 Promise 队列 `withStateLock`，`adm-set-state`、读取与 `tabs.onRemoved` 清理不会并发覆盖；徽标更新也在锁内按顺序执行。
- S6：`normalizeDarkTint` 只接受 `#rrggbb`（忽略首尾空白与大小写，回存小写），非法存储值显示/使用 `#1a1a1a`；设置页保存前归一化。

### 弹窗快速排除当前网站（1.2.0）

- `src/shared/site.ts` 以 `tldts.getDomain(host, { allowPrivateDomains: true })` 计算站点键；无注册域名（IP、localhost、内网单标签等）回退到归一化主机名；`hostnameFromUrl` 仅接受 `http:`/`https:` URL。
- 开关状态：`exact`（排除列表含站点键）可开/关且只增删站点键；被更具体条目覆盖（如 `mail.google.com` 覆盖站点键为 `google.com` 的页面）时开关锁定并显示来源条目，避免误删；未覆盖时开启会追加站点键。
- 开关复用 `saveConfig({ excludeList })`；background 的 storage 监听向所有标签广播 `adm-config-changed`，内容脚本重新读取配置后 `isExcluded` 立即生效，不新增消息类型。
- `manifest.json` 新增 `activeTab` 以在点击工具栏图标时读取当前标签 URL；不恢复 `host_permissions`，不新增 `tabs` 权限。
- zip 预算随 `tldts` 放宽到 81,920 B（当前约 78.6 KB，余量约 3.3 KB）；若继续增长优先评估仅打包所需后缀数据或懒加载，而不是继续放宽。

### 弹窗与设置页共享主题（1.2.1）

- 新增静态资源 `theme.css` 定义深色 + 金色主题变量；`scripts/build.mjs` 将其复制到 `dist/`，`scripts/pack.mjs` 通过 HTML `href` 可达性校验自动纳入打包。
- `options.html` 与 `popup.html` 均先引用 `theme.css` 再写页面内联布局样式；options 把原有颜色字面量替换为同一组变量（视觉不变），popup 从旧浅色 + 绿/红配色切换为设置页配色。
- 语义映射：自动/开启选中态与排除开关开启使用 `--accent` `#e8b04b`，关闭选中态使用 `--danger` `#ff7b72` 配深色面板，其余面板、边框、正文、提示分别取 `--surface`、`--border`、`--text`、`--muted`/`--hint`。
- 不新增主题切换设置，不跟随系统浅色偏好；弹窗 DOM 结构、尺寸、脚本逻辑、权限与版本之外的行为不变。

### 站点记忆写入串行化（1.2.2）

- 后台成为 `hostResults` 的唯一写入方，使用独立于标签页状态队列的 `withHostResultsLock` Promise 队列串行执行所有读改写。
- 新增消息：`adm-record-host-result { host, result }`、`adm-remove-host-result { host }`、`adm-clear-host-results`、`adm-migrate-host-results`；主机名必须为非空字符串，结果必须为 `dark` / `light`，非法返回 `invalid-host` / `invalid-result`，存储失败返回 `storage-error`。
- 内容脚本检测记录与旧记录迁移、设置页删除/清空/迁移均改为发消息并依赖 `chrome.storage.onChanged` 刷新界面；内容脚本失败通过 `reportError` 诊断日志输出，设置页失败输出控制台警告。

### 配置优先启动（1.2.2）

- `init` 先并行等待 `loadConfig`（含站点记忆）与 `getTabState`，拿到真实配置与标签状态后才做首轮 `refresh`、注入样式、显示覆盖层或垫底背景；移除原先用默认配置做的同步阶段 0 与第二次标签状态读取。
- 只有首轮决定为注入时才显示 `adm-gate`；等待 body 就绪后沿用原有渐隐与兜底计时器。已缓存为暗色并跳过注入的页面不再注入或显示覆盖层。
- 首轮读取完成前到达的 `adm-set-state` 与 `adm-config-changed` 只合并记录最新状态，不触发刷新；首轮决定后统一补齐。若补齐后不再注入，立即撤掉尚未显示完的覆盖层与垫底背景。
- 权衡：禁用、排除或标签关闭只闪原页面，不会先出现暗色；启用且首次访问浅色页面在存储读取完成前可能短暂保持原浅色（白闪）。产品评审选择优先保证不误注入暗色。

### 视觉验证（1.2.2）

- 用两层验证替代 D9 的人工真机像素对比：`visual:fixture` 是 CI 门禁，拦截 `https://www.bilibili.com/` 返回固定 960×640 页面，断言根反色、站点 `INVERT` `.img-icon` 与普通 `<img>`/`img.media` 的像素结果；`visual:live` 是公开站点诊断，不阻断 CI。
- 统一按实际渲染管线 `A(clamp(B(x)))` 建立期望值：fixture 用实测裁剪参考断言纯红/纯蓝媒体，live 用裁剪感知模型逐像素比较不透明媒体，并要求页面整体亮度下降与图片矩形漂移不超过 2px。
- live 只选稳定且不透明的图片：前置两次截图基线 MAE ≤2、差异像素占比 ≤0.03；再隐藏元素截背景，要求内容覆盖背景 ≥90%（排除透出页面背景的透明 Logo），动态开启扩展后重试一次布局漂移。目标为公开站点（优先哔哩哔哩热门与新浪），至少 2 个通过；因网络/页面布局/登录弹窗/轮播动画造成的失败只记录，不作发布门禁。
- 已知边界：fixture 与 live 均使用默认主色调 `#1a1a1a`；live 不覆盖透明媒体、CSS 背景图、iframe、Shadow DOM 与自定义主色调，只证明代表性真实页面的整页反色与不透明媒体合成。

## 暂缓与后续

- 运行时稳定与性能：S2 首屏闪烁已按「配置优先」采纳（1.2.2），权衡见上节；不保留旧同步默认注入路径。
- 检测质量：S5 采样偏差评估需要真实站点语料，暂缓。
- 兼容性与运维：Firefox 兼容、i18n 暂缓。
- D9 已由 `visual:fixture`（CI）与 `visual:live`（诊断）覆盖到默认主色调下的真实无头浏览器渲染；饱和纯色仍受浏览器中间裁剪影响，像素级保真并非目标。
- 生产包 minify 后仍受 zip 预算约束；若未来站点规则显著增长，优先评审规则数据裁剪或外部数据加载，而非放宽预算。
