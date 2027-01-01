# RFC-001：auto-dark-mode 审计后的演进路线（草案，待讨论）

- 状态：Draft（未提交决策）
- 作者：审计代理（汇总四角色评审）
- 日期：2026-01-01（会话内）
- 关联证据：docs/audit/EVIDENCE.md、FINDINGS.md、DEBT-EXTENSIBILITY-TOOLCHAIN.md、REPORT.md

## 背景与目标
一次基于 42 条特征化测试、静态分析、体积与运行时实测的审计，识别出功能缺陷（D1-D13）、技术债与工程前提缺失。本 RFC 给出决策项与推荐路径，不改变外部行为与零运行时依赖的约束保持不变。

## 决策项

### 1. 功能正确性第一波（推荐：立即采纳）
- D9：darkrule 的 INVERT 规则输出 #dark-mode-reverse-filter，与 content.js 的 #adm-reverse-filter 失配。改一处（p() 输出 id 或补别名 filter），golden 测试更新。
- D1：normalizeList lowercase；isExcluded 支持 apex↔子域（产品语义待确认：apex 排除是否覆盖全部子域）。
- D2/D10：站点规则按 hostname 边界匹配；同段多条 url 全部参与匹配；预期差异用 golden 清单记录。
- D7/D11：manifest 加 minimum_chrome_version "105"；CI 校验。
- 验收：新增/翻转测试通过；8 URL golden 对比输出差异清单。

### 2. 工程前提（推荐：立即采纳）
- 提交 tools/audit（已含 .gitignore 排除 node_modules，修正测试入口与脚本清单）。
- 最小 CI：npm ci + npm test（42 条）+ eslint + manifest 引用文件存在校验 + 版本/tag/CHANGELOG 一致性；体积信息打印不设门禁或设 zip ≤ 35 KB。
- 修正 D12：升 manifest 版本并补 CHANGELOG；新增按 manifest 可达性推导发布集的 pack 脚本，去除未引用 icon.svg。
- README 增加 8 行本地验证说明（测试命令、如何在 jsdom 环境跑单测）。
- 验收：干净 clone 后 CI 跑通；发布 zip 不含 tools/docs。

### 3. 运行时稳定与隐私（推荐：随后，可拆分）
- D4：WeakMap 复用 shadow observer，clear 时 disconnect；bench 不变量「切换后 observer 数 == shadow root 数」。
- S4：以 MutationObserver 待扫集合替代每秒全量 querySelectorAll('*')，保持覆盖测试通过（先补 5k 节点基准）。
- S8：hostResults 增加 TTL/上限与合并写；需要产品确定保留时长与上限（候选：30 天、每域 1 条、上限 500 域）。
- D6：background/content 消息两侧校验 state ∈ {auto,on,off}。
- S11：空 catch 改为可配置诊断输出（不引入 console 噪音，例如仅 storage/调试开关）。
- 验收：对应测试 + bench 复测（observer 数、单次 sweep 时间）。

### 4. 检测质量（推荐：随后）
- D5 parseColor 扩展支持 hex8/oklch/color(srgb)/百分比 rgb/transparent；更新特征化测试为新契约；检测阈值用真实站点语料复测（当前无真实站点数据，需录制 fixtures）。
- S3 不复扫：对 attributeFilter 命中的节点重跑分类；新增 SPA 变更测试。
- S2 首屏闪烁：阶段 0 只检测/建 gate，存储加载后再 applyDark；测试「enabled:false 时 init 过程从未注入 style」。
- 验收：平台测试通过，检测结果不变或差异有记录。

### 5. 构建与语言演进（推荐：暂缓，取决于产品是否接受构建步骤）
- 选项 A：保持不变（纯 JS、无构建、直接加载文件夹）；采纳 D7 声明与 A/B 项静态门禁。
- 选项 B：引入 esbuild 打包（minify, target chrome105）与 sourcemap，发布到 dist/；实测 JS -41.6%，但 zip 收益需实测，README 安装路径改为 dist/。
- 选项 C：B + TypeScript；需 @types/chrome（dev）与类型化消息契约，迁移 5 个 JS 文件（darkrule 保持 JS 数据模块）。
- 推荐：先 A；在完成第 1-3 项且决定要跨浏览器/强类型时再评估 C。

### 6. 权限与结构（推荐：验证后采纳 / 暂缓）
- D13：删除 host_permissions <all_urls>（代码未使用）。需在真实 Chrome 加载解压扩展验证 popup 切换、配置广播、徽标；不改变安装警告（content_scripts.matches 仍在）。
- 跨浏览器/i18n：结构性成本高，暂缓；若要做 Firefox，需 browser 命名空间适配层与 manifest 分平台，届时引入构建。
- content.js 拆模块：先解耦测试注入（env.mjs 字符串替换 init() 依赖内部名），再拆纯函数模块，不引入构建。

## 未决问题（需用户决定）
1) 排除列表语义：apex 条目是否覆盖子域（推荐覆盖）；是否需要子域反向例外？
2) hostResults 保留策略：TTL 与上限取值；是否改为不持久化？
3) 是否接受引入构建步骤（esbuild/TS）与相应目录结构改变？
4) 发布流程：是否要版本/tag/CHANGELOG 的 CI 门禁与自动 pack 脚本？
5) 浏览器目标：仅 Chrome/Edge 还是需要 Firefox/Safari（决定是否做适配层与 i18n）？
6) 优先级排序：D9+D1+CI 第一波是否现在开工？

## 后果与风险
- 采纳第 1 波：修复误匹配与失效规则可能改变现有站点的明暗表现（预期内），需要 golden 差异清单评审。
- 删 host_permissions：若存在未发现的权限隐式依赖，需真机回归。
- 引入构建：发布流程与 README 安装路径变化，需要 sourcemap 策略。
