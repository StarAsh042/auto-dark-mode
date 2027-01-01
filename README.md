# 自动夜间模式（Chrome MV3 扩展）

自动检测网页是否已经是暗色主题：暗色页面完全跳过；浅色页面自动套用夜间滤镜。图片、视频、表情包、头像等媒体保持原色。

## 安装

要求 Chrome 或 Edge 105 及以上。仓库只提交源码，扩展运行文件由构建生成。

1. 在本目录执行 `npm ci` 与 `npm run build`（或直接使用 Release 中的 zip 解压后的目录）
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
3. 开启「开发者模式」
4. 点击「加载已解压的扩展程序」，选择构建出的 `dist` 文件夹（或解压后的发布目录）

## 使用

- **工具栏图标**：打开弹出层，可对当前页选择 **自动 / 开启 / 关闭**，也可用「排除当前网站」开关按可注册域名快速排除或取消排除。手动选择只在当前页面生效，刷新或跳转后恢复「自动」；排除列表是全局设置，立即对所有匹配页面生效。
- **界面主题**：工具栏弹窗与设置页共用 `theme.css` 的深色 + 金色主题（背景 `#14161b`、正文 `#e3e6eb`、强调色 `#e8b04b`、危险/关闭态红色 `#ff7b72`），两个界面配色保持一致。
- **设置页**（工具栏图标右键 →「选项」）：总开关、暗色跳过开关、暗色主色调、排除域名、已记住主题的站点。
- **排除域名**：条目不区分大小写，自动去掉 `http(s)://`、路径与前导尾点。每个条目会排除该域名自身及其所有子域，并按标签边界匹配（`youku.com` 排除 `www.youku.com`、`v.youku.com`，不排除 `notyouku.com`）。弹窗开关按可注册域名添加（`mail.google.com` → `google.com`；`alice.github.io` 因私有后缀边界独立成条），IP 与 localhost 回退到主机名；若当前页面已被更具体的条目（如 `mail.google.com`）排除，开关会锁定并显示来源，请到设置页管理。**不要填写 `com`、`co.uk` 这类公共后缀**，否则会排除全部或大批站点。
- **站点记忆**：按主机名记录最近检测结果是暗色还是浅色，用于下次首屏提前判断；记录保留 30 天、最多 500 个域名，同一结果 24 小时内不重复写入，旧版字符串记录读取时自动迁移。可在设置页逐条删除或全部清空。

## 本地开发与验证

环境：Node.js 24（见 `.github/workflows/ci.yml`）。

```bash
npm ci            # 安装开发依赖（esbuild、TypeScript、ESLint、jsdom 等）
npm run verify    # lint + typecheck + test（测试前会自动构建 dist 与测试入口）
npm run build     # 仅构建 dist/：manifest、HTML、共享 theme.css、PNG 图标与 4 个入口 JS
npm run pack      # 构建并生成 artifacts/auto-dark-mode-<version>.zip，校验可达文件与版本一致，zip 超过 81,920 B 失败
```

- `src/` 是唯一源码，TypeScript 严格模式；构建目标为 Chrome 105，esbuild 打成 IIFE 并压缩，不生成 source map。
- 界面颜色集中在根目录 `theme.css` 的 CSS 变量中，由 `options.html` 与 `popup.html` 共同引用；标题、正文、面板、边框、按钮和开关状态色均从该文件取值，避免两处配色漂移。
- `tests/` 使用 `node:test` + jsdom：`background`、`options`、`popup` 与 `config`、`hostResults`、`darkrule`、`site` 从 `dist/` 或测试 bundle 加载；`content` 测试通过 `tests/entries/content.ts` 暴露测试钩子。
- 运行时依赖仅 `tldts`（只被打包进 `popup.js`，用于可注册域名计算）；其余代码无运行时依赖。
- 修改 `manifest.json` 或 `package.json` 的版本时两处必须一致，`npm run pack` 会校验；发布产物只含 manifest 可达文件，不包含源码、测试与文档。
- 排查时可开启诊断日志：向扩展的 `chrome.storage.local` 写入 `diagnostics: true` 后刷新页面，内容脚本的警告会带 `[auto-dark-mode]` 前缀输出到页面控制台；默认关闭。

## 参与开发

> **给外部贡献者的重要说明**
>
> `main` 分支受保护，且仅维护者可直接推送。
> **请向 `dev` 分支提交 Pull Request；直接向 `main` 提交的 PR 大概率不会受理。**

推荐流程：

1. Fork 本仓库到你自己账号
2. 从 `dev` 分支切出特性分支（`git checkout -b feature/xxx`）
3. 提交改动并推送到你的 Fork
4. 向本仓库的 **`dev` 分支**开 Pull Request，等待 CI 通过与合并

分支流向：`feature/xxx` → `dev`（日常集成）→ `main`（发布版本）

## 实现说明

- **启动时序**：`document_start` 先同步注入并用深色覆盖层遮住页面（赶在首次绘制前，浅色页面不闪白），随后读取配置与站点记忆，再读取标签页手动状态并修正。由于页面最终呈现恒为暗色，覆盖层使用暗色主色调并在记忆返回后渐隐过渡，存储的明暗在首次绘制前即生效；实测存储读取约 30–40ms，另有 150ms 安全兜底。
- **暗色检测**：声明式提示（`meta color-scheme`、`color-scheme` 计算样式、html 深色背景）+ 对 `html/body/视口采样点` 做 WCAG 相对亮度多数投票；MutationObserver 与 `matchMedia` 持续重检，站点切换主题时自动跟随。
- **精确逆色**：反色使用 SVG `feColorMatrix` 矩阵 A；媒体使用 A 的精确逆矩阵 B（`A×B = I`），因滤镜按「子元素 → 祖先」合成，媒体最终像素级还原，不会偏色。
- **站点记忆**：检测结果按 hostname 存入 `chrome.storage.local`（`{ result, ts }`，30 天过期、最多 500 条、24 小时写入节流），再次访问时首屏即可决定是否注入；只是提示，每次加载仍会重新检测并纠正。
- **Shadow DOM**：遍历所有 open shadow root，逐层注入独立的滤镜定义与反向规则；活动期间钩住 `attachShadow` 并用 MutationObserver 记录新增节点（待扫集合去重、200ms 合批），页面延迟挂载或替换 shadow root 内容时即时补注，关闭或切换时断开所有 observer 并恢复原 `attachShadow`，不再每秒全量扫描。动态页面的 class/style 等属性变化会触发受影响节点重新分类；关闭时移除所有 `adm-*` 分类类并清空扫描缓存，再次开启会重新扫描。
- **iframe**：每个 frame 独立运行；父页面把 iframe 视为媒体（B），子文档自行反色（A），净效果 `A∘B∘A = A`，iframe 弹窗同样会变暗。
- **媒体保色**：覆盖 `img / video / canvas / iframe / object`、内联 `background-image`、常见表情包类名；并扫描 `background-image / mask-image / border-image` 中含 `url(...)` 的元素，让非 `<img>` 的头像框也保持原色。
- **宿主级兜底**：对 `bili-avatar`、`bili-emoji-picker` 等媒体组件宿主整体套逆滤镜，闭合 shadow root 下同样有效。
- **局部暗色表面**：混合主题页面中原生的暗色区块（播放器、深色卡片）套逆滤镜保持原样，不被翻白。
- **弹窗蒙层**：半透明黑色遮罩保持暗色，对话框子元素恢复正常反色。
- **大面积高亮压暗**：反色后仍然发白的高饱和色大块（HSL 明度 > 0.6 且面积够大）压暗 20%，色相不变。
- **暗色主色调**：白色背景映射到的目标颜色可配置，默认 `#1a1a1a`，仅接受 `#rrggbb`，非法值回退默认。三组滤镜矩阵随目标色同步生成，`A×B = I` 始终成立。
- **站点规则**：规则数据在 `src/content/darkrule/rules.ts` 随扩展打包，不依赖 Tampermonkey 或任何远程代码。按主机名标签边界匹配，普通域名命中自身与子域，通配（如 `ebay.*`）只匹配标签级主机；同一条规则块内任一 URL 行命中即生效，规则块顺序与自定义 CSS 文本保持原样。
- **存储与权限**：设置与站点记忆存于 `chrome.storage.local`；每标签状态存于 `chrome.storage.session`。弹窗通过 `activeTab` 权限在打开时读取当前标签 URL，不申请 `host_permissions` 或 `tabs` 权限。

## 已知限制

- 无 `meta color-scheme` 提示的暗色站会在 body 就绪后才被识别，可能有极短暂闪一下。
- 整页 `filter` 会改变 `position: fixed` 的包含块，带 `backdrop-filter` 的固定导航栏表现可能与原页面不同。
- 系统字体直接渲染的 emoji 属于文本字形，无法用 CSS 子元素规则豁免（图片形式的表情包不受影响）。
- 部分站点播放器使用较新的类名，本地打包的站点规则可能覆盖不到；可另加站点补充规则。
- 大量以 `currentColor` 绘制的 SVG 图标会随文字一起反色，这是刻意保留的（否则暗色下会看不见）；彩色 SVG Logo 可能显得颜色不自然。
- 多 frame 并发写入站点记忆时后写覆盖先写，最坏丢失一次提示记录（下次加载重新检测），暂未做合并写。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

[MIT](LICENSE) © 2026 StarAsh042
