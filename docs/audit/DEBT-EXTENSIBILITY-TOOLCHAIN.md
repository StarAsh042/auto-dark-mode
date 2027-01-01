# 技术债、可扩展性与工具链演进（阶段 5-6）

标注同上：实测/推断/猜测。目标是不改外部行为、由测试保护的演进。

## 1. 技术债清单（按 维护成本/故障风险 × 修复成本 排序）

排序依据：先按 故障风险×维护成本 降序，同级按修复成本低优先。每项给出不改变外部行为、由测试保护的重构动作。

| 序 | ID | 债项 | 风险/成本 | 修复成本 | 不改行为的重构动作 + 保护测试 |
|---|---|---|---|---|---|
| 1 | D4 | shadow observer 泄漏与重复注入路径（content.js:264-271, 455-462, 465-480） | 高（长会话页面每切换累积 observer，内存与回调开销线性增长）/实测 22→222 | 低 | 模块内 WeakMap<ShadowRoot, MutationObserver> 复用，注入前 disconnect 旧 observer；clearShadowStyles 同步清理；保护：runtime bench 加不变量「切换后 observer 数 == shadow root 数」，+ content.test 加 observe 复用断言（不依赖实现细节则用 bench 不变量） |
| 2 | S4 | 全量扫描轮询（content.js:427-447, 478） | 中（主线程每秒 3–4 ms/5k 节点，大 DOM 线性增长）/实测 | 中 | 把 sweepShadowRoots 的两次全量 querySelectorAll('*') 改为「待扫集合」：MutationObserver 记录新增/变更节点（含 shadow host 列表），sweep 只处理 pending；行为保持不变（仍覆盖 attachShadow 后新开的已有 shadow root 可由遍历 host 收窄）；保护：content.test 加 shadow 注入覆盖、bench 对比 active=true 与注入数量不变 |
| 3 | D1 | 排除列表语义缺陷（config.js:35-46） | 高（用户配置失效，隐私/体验）/实测 | 低 | normalizeList lowercase；isExcluded 支持 apex↔子域（先与用户确认语义）；保护：config.test golden 表 + content.test 的 www.youku.com 用例翻转为 active=false |
| 4 | D2 | darkrule 站规则子串/未转义匹配（darkrule.js:948） | 中（误匹配站点规则）/实测 | 中 | g() 改为 hostname 边界匹配（host===site 或 host.endsWith('.'+site)），规则里的正则（如 ebay.*）在解析时编译并锚定到 host；保护：darkrule.test 的 notyoutube/ebayx 用例翻转 + 8 URL golden 对比（允许预期差异清单） |
| 5 | D5 | parseColor 覆盖不全（content.js:499-517） | 中（检测/调暗精度）/实测行为 | 中 | 扩展 hex8/oklch/color(srgb)/百分比 rgb/transparent 解析，返回 alpha；保护：当前 content.test 的 2 条固定行为先改为新契约测试，bench 检测结果不变或记录变化 |
| 6 | D6 | 内部消息不校验（background.js:83-88） | 低-中（状态污染）/实测 | 低 | 校验 state∈{auto,on,off}；保护：background.test |
| 7 | D7 | 无最低浏览器版本声明（manifest.json） | 中（旧 Chrome 静默失效）/推断 | 低 | 加 minimum_chrome_version: "105"；保护：ci.yml 校验字段存在且 ≥105（或 tools/audit lint） |
| 8 | D8 | CI 无测试/lint/体积门槛（ci.yml） | 中（回归无人拦）/实测 | 低 | 新增 job：npm ci --prefix tools/audit；node --test；eslint；size 脚本输出 zip 体积并与预算比较；保护：CI 本身即保护 |
| 9 | D3 | darkrule 死代码（darkrule.js:948） | 低（可读性与体积）/实测 | 低 | 删除 d/c/n；保护：check-deadrule 8 URL 逐字对比 + darkrule.test |
| 10 | S3 | 扫描节点不复扫（content.js:291） | 中（SPA 漏判）/推断 | 中 | MutationObserver 的 attributeFilter 回调里对变更节点重跑分类（限 BG_MEDIA/DIM/SCRIM 判定函数），并维护「已分类缓存」随 class/style 失效；保护：新增 SPA 变更测试（jsdom 可复现） |
| 11 | S2 | 首屏阶段 0 用 DEFAULTS 注入（content.js:125, 875-894） | 低-中（禁用用户闪一下）/推断 | 低 | 阶段 0 只做 detectSafely 与 gate，fetch 存储后再 applyDark；保护：content.test 加「enabled:false 时 init 期间 style 从未出现」断言（需记录注入时机） |
| 12 | S1 | setTabState 丢失更新（background.js:33-38） | 低（偶发状态错）/推断 | 低 | service worker 内以内存 Map 为真相源、写入时合并序列化（或对 per-tab 串行化 promise 链）；保护：background.test 并发用例（构造两个并发 setTabState 断言两者都保留） |
| 13 | S5 | 检测采样偏差（content.js:551-577） | 中（站点误判）/推断 | 中-高 | sampleElements 增加滚动/整页分布采样（滚动到 3 个深度）或加入可见区域密度判定；需要真实站点语料验证；保护：用录制 DOM fixture 的回归测试 |
| 14 | S6 | darkTint 未校验（options.js:59-70） | 低 / 猜测 | 低 | 保存前用正则校验 #rrggbb；保护：options.test |
| 15 | 架构 | content.js 单文件 IIFE 不可测试（915 行；tests 靠字符串替换 init()） | 高维护成本/实测 | 中 | 抽取纯函数模块（parseColor/detect/buildStyle）到单独 JS，content.js 仅做装配；不引入构建、仍用 script 标签；保护：现有 42 条测试改用真实脚本加载（去掉字符串替换 hack） |

## 2. 可扩展性（基于现有扩展点与质量属性场景）

现有扩展点 [实测]：
- 站点规则表 vendor/darkrule.js 文本（新增站点：改数据，不改逻辑）。
- config.js DEFAULTS 与 storage 契约（新增配置项：config + options.html/options.js + content 读取）。
- content.js MEDIA_LIST / DIM_MIN_AREA / DIM_MIN_LIGHTNESS / 阈值常量（检测调参）。
- 消息协议 adm-get-state / adm-get-tab-state / adm-set-state / adm-config-changed（popup↔background↔content）。
- background storage.onChanged 广播（配置热更新）。

低成本扩展（改动 ≤1–2 文件，不改架构）：
| 场景 | 成本 | 触及 |
|---|---|---|
| 新增站点白/黑名单、增加规则站点 | 低 | darkrule.js 数据 或 options 排除列表（取决于 D1/D2 修复） |
| 新增被调暗媒体选择器/容器类名 | 低 | content.js MEDIA_SELECTORS / SHADOW_CSS |
| 新增设置项（布尔/枚举） | 低-中 | DEFAULTS + options.html + options.js + content 消费处；有 storage 广播可热更新 |
| 检测启发式调参（阈值/投票） | 低 | content.js 574-627 |
| 新 popup 状态 | 低 | popup.js render + background 消息（但 state 校验需同步） |
| 新页面消息类型 | 低 | content.js:785 / background.js:61（无统一协议定义，易漂移） |

需要结构性改动（高成本）：
| 场景 | 为什么 | 结构改动 |
|---|---|---|
| Firefox / Safari 支持 | 代码散落直接 chrome.* 调用（5 个文件）、:has()/storage.session 语义不同、manifest 不同 | 引入 browser 命名空间适配层或 webextension-polyfill（破坏零运行时依赖，需构建），manifest 分平台 |
| 界面国际化 | popup/options 中文硬编码，manifest 无 default_locale/_locales | 抽出 _locales + chrome.i18n 消息键，全部 UI 字符串替换 |
| 可选的构建/TS 类型 | 当前无 package.json、无模块系统、全局 DMConfig/darkModeRule 跨文件共享 | 引入 package.json + esbuild 构建；需决定零依赖与构建链取舍（见 §3） |
| 单元测试脱离 DOM hack | IIFE 不导出符号，测试靠替换 init() 字符串 | 拆模块或暴露 test hook（生产 build 剥除） |
| 规则分站点覆盖配置 UI | 仅有 excludeList 全站排除 | storage schema 升级（per-site config）+ options UI + background/content 协议扩展 |
| 多标签/多 frame 配置一致性 | all_frames true，各 frame 独立拉配置、tab 状态按 tabId | 需事件溯源或版本号协议，避免广播风暴 |
| 性能预算门禁 | 无性能度量，扫描轮询线性于 DOM | 需先改 S4，再在 CI 加 bench 基线（headless）|

质量属性场景小结 [推断]：
- 体积：当前已极小（zip 31.4 KB）；esbuild minify 可再减 41.6%（JS 61.7→36.0 KB），但 zip 收益需实测（deflate 后 JS 18.9 KB，minify 后 deflate 预计省 ~5–7 KB）——收益有限，代价是构建链与可读性。
- 可维护性：最大单点 content.js 915 行；拆分收益 >> minify。
- 可扩展性：纯 JS + 全局 + chrome.* 直调，跨浏览器与 i18n 是结构性成本；站点规则/配置/选择器扩展便宜。
- 性能：S4 是唯一实测热点（每秒 3.5 ms/5k 节点，init 0.6 s）；D4 内存泄漏随切换次数累积。

## 3. 语言与工具链演进

现状 [实测]：语法基线 ES2015–ES2017（acorn），无 package.json、无构建、无 lint/测试在 CI；CI Node 20，语法检查用 node --check；本机 Node 24.13；目标仅 Chrome MV3（无 minimum_chrome_version）。

演进选项与建议：
| 选项 | 内容 | 破坏性/兼容 | 成本 | 建议 |
|---|---|---|---|---|
| A 声明平台基线 | manifest 加 minimum_chrome_version "105"；CI 校验 | 无（只拒绝过旧 Chrome） | 低 | 立即采纳：:has() 与 storage.session 已隐含要求 |
| B 开发期静态门禁，不引入运行时/构建依赖 | tools/audit 的 ESLint 9 + node:test + acorn + size 脚本纳入 CI；Node 版本对齐（CI 用 22 或 24，声明 engines） | 无 | 低 | 采纳：不改发布产物 |
| C 引入 esbuild 打包（minify，target chrome105） | 实测 JS -41.6%（61.7→36.0 KB）；可加 tree-shaking/TS | 发布流程改为构建后打包；源码可读性下降需 sourcemap；零运行时依赖仍成立（esbuild 仅 devDependency） | 中 | 暂缓，视用户是否接受构建步骤：zip 已 31 KB，CWS 无体积压力；只有在要上 TS/模块化时顺带引入划算 |
| D TypeScript 迁移 | 类型安全（消息协议、DMConfig 契约、DOM 泛型）；需 C + tsconfig + 类型声明 @types/chrome（仅 dev） | 编译目标 chrome105；需重写文件为 TS（5 个 JS 文件 + 15KB darkrule 保持 JS 数据模块） | 中-高 | 暂缓：当前规模 77 KB 源码、42 条测试已锁定行为；先完成 A/B 与重构 1-3，再评估 |
| E 现代语法特性（optional chaining、||=、Object.hasOwn 等 ES2020+） | Chrome 105+ 支持 | 无 | 低 | 可随手采用，但 acorn 基线仍 ES2017；不需要 polyfill |

破坏性变更与依赖生态：无运行时依赖是最大资产（无供应链风险、无需锁版本）。若引入 TS/esbuild，需新增 package-lock 与 devDependencies 审计（当前 tools/audit 已有 9 个 dev 包）。Chrome MV3 侧无已知迁移（已在 MV3）；注意 Chrome 对 storage.session 的默认仅信任扩展页面访问策略变化不影响本扩展（BACKGROUND 不在 content script 用 storage.session）。扩展 API 无弃用项 [推断：基于代码只用了 storage/tabs/runtime/action 基础 API]。
