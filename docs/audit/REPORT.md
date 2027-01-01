# auto-dark-mode 代码库审计报告（基于证据）

审计对象：D:/VibeCode/ChromeExtension/auto-dark-mode（Chrome MV3 扩展，零运行时依赖，源 77 KB）。环境：Windows，Node v24.13，headless Edge；本机无 Chrome。基线：tools/audit/tests 42 条特征化测试全部通过（实测）。约束：工作区未提交任何产物（docs/、tools/ 均为未跟踪）；扩展本体未改动。

## 1. 结论速览

| 优先级 | 事项 | 证据 |
|---|---|---|
| P0 功能缺陷 | D9 站点规则滤镜 id 失配（INVERT 豁免空转） | darkrule 输出 url(#dark-mode-reverse-filter)，content.js 只定义 #adm-reverse-filter（实测输出） |
| P0 功能缺陷 | D1 排除列表 apex 条目匹配不了 www 子域；大小写敏感 | 测试实测 www.youku.com 仍被注入 |
| P0 功能缺陷 | D2 站点规则子串/未转义点号误匹配；D10 只取 url[0] | 测试实测 notyoutube.com、ebayx.com、rubydoc.info |
| P0 兼容 | D7/D11 未声明 minimum_chrome_version；:has() 同组选择器旧浏览器整条丢 | 源码推断 + manifest 实测 |
| P1 稳定性 | D4 shadow observer 泄漏（实测 22→222）；S4 每秒全量扫描（实测 3.5 ms/5k 节点，init 605 ms） | runtime.json |
| P1 发布/工程 | D8 CI 无测试/lint/体积门禁；D12 tag 后 4 次提交未升版；tools/audit 未入库且 node_modules 未忽略；发布集手工清单 | ci.yml、git、.gitignore 实测 |
| P1 安全/隐私 | D13 host_permissions <all_urls> 无使用者；S8 hostResults 无上限/TTL、每帧读写；D6 state 未校验（防御） | 代码路径实测 + 推断 |
| P2 技术债 | S3 不复扫、S2 首屏闪烁、S1 丢更新、D5 parseColor 覆盖不全、S9 撤类不全、S11 空 catch | 见 FINDINGS.md |
| 暂缓 | esbuild minify/TS（zip 仅 31.4 KB，CWS 无压力；minify 断 README 直接加载路径）、content.js 模块化需先处理测试耦合 | size.json、env.mjs |

## 2. 主题一 正确性与冗余
详见 docs/audit/FINDINGS.md（D1-D13 确定缺陷、S1-S11 可疑点、G1-G5 好设计）。要点：
- 确定缺陷 D1-D13 均有测试/脚本复现或源码实测；D9/D10/D11/D12/D13/S8/S9/S10/S11 来自多角色评审并已补进台账。
- 可疑点 S5（检测采样偏差）、S4 之外的性能曲线未验证；S6 已被评审降级（input[type=color] 约束）。
- 冗余：jscpd 全仓 0 克隆（实测）；唯一死代码 d/c/n（D3，-713 B 原始，8 URL 输出逐字一致）；真正的维护负担是 content.js 单文件 915 行与测试靠字符串替换 init() 注入。
- 评审纠正：无 externally_connectable，D6 外部污染不成立；内容脚本 style 不受页面 CSP 限制，无需绕行。

## 3. 主题二 产物体积
- 整包：按 manifest 可达性 76,719 B（77,195 含未引用 icons/icon.svg 476 B）；deflate 29,813 B；zip 31,430 B（实测）。
- 构成：content.js 35,766 B（46.3%）、darkrule 16,132 B（20.9%）、icons 7,398 B；deflate 后 content.js 10.4 KB、darkrule 5.2 KB。
- 可削减项与收益：
  1) D3 死代码 -713 B（-660 B min），零风险，已原型验证一致；
  2) esbuild minify 6 JS 61,747→36,040 B（-41.6%），但 zip 收益远小于此（deflate 已压缩），且 README 让用户直接加载文件夹，需改为构建产物目录；
  3) 删除 icon.svg 等未引用文件 -476 B；icons PNG 已压缩，重打包无收益（deflate 反增）；
  4) tree-shaking/LTO：当前单一 IIFE、无模块系统，不适用；引入打包后才可做；
  5) 大头的真实体积在 darkrule 数据本身（16 KB 中相当一部分因 D9 为不可执行规则），修 D9 不必然减字节，需产品决定保留哪些站点。
- 结论：维持零构建、不做 minify；先清未引用文件与死代码；体积预算建议 zip ≤ 35 KB 且 CI 校验（当前 31.4 KB）。

## 4. 主题三 技术债（排序与测试保护动作）
详见 DEBT-EXTENSIBILITY-TOOLCHAIN.md §1（15 项，含维护成本/风险/修复成本/保护测试）。前 5：
1) D4 shadow observer 泄漏（高/低）→ WeakMap 复用 + clear 时 disconnect；验收 observer 数 == shadow root 数。
2) S4 每秒全量扫描（中/中）→ 待扫集合适配 MutationObserver；保护：注入数量与覆盖测试。
3) D9 滤镜 id + D1 排除语义（高/低）→ 对齐 id、lowercase + apex↔子域；golden/行为测试翻转。
4) D2+D10 规则匹配（中/中）→ hostname 锚定 + 全部 url 参与匹配；8 URL golden 对比 + 预期差异清单。
5) D5 parseColor 覆盖（中/中）→ 扩展 hex8/oklch/color(srgb)/百分比/transparent；新契约测试 + bench 检测结果回归。
其余：D6、D7、D8、D3、S3、S2、S1、S5、S6、架构拆分（content.js 不可测）。

## 5. 主题四 可扩展性
低成本（1-2 文件）：加站点规则、加媒体选择器、加布尔/枚举设置（config+options+消费处）、调检测阈值、popup 状态、新消息（但需同步协议两端）。
结构性改动（高成本）：Firefox/Safari（chrome.* 散落 5 文件、:has()/storage.session 差异、manifest 分平台，需适配层或 polyfill）、i18n（硬编码中文，无 _locales）、TS/构建（无 package.json/模块系统/全局跨文件）、规则分站点配置 UI（storage schema 升级）、多帧一致性协议、性能门禁（需先改 S4）。
质量属性：体积已是极小（zip 31.4 KB）；维护性最大单点是 content.js；性能热点 S4 与 init 0.6 s；跨浏览器/i18n 是结构性成本。

## 6. 主题五 语言与工具链演进
- 基线 ES2017（实测 acorn），Chrome MV3 专用，无 package.json/无构建，CI 仅 node --check（Node 20），本机 Node 24。
- 建议：A 立即加 minimum_chrome_version "105"（:has()/storage.session 需求，且 D11 使其成为功能正确性前提）；B 立即把 tools/audit 的 ESLint 9 + node:test 接进 CI（不改发布产物）；C esbuild 暂缓（-41.6% 原始字节但 zip 收益有限，且破坏 README 直接加载路径；若采纳需产物目录 + sourcemap + pack 脚本）；D TypeScript 暂缓（42 条测试已锁行为，先做 A/B 与重构）；E ES2020+ 语法可随手用，无需 polyfill。依赖生态：零运行时依赖为最大资产，引入 TS/esbuild 仅 devDependencies，需 lockfile 与审计。

## 7. 主题六 多视角评审汇总
角色备忘原文（四份）由子代理输出，核心如下。
共识：
- D9 滤镜 id + 发布集从 manifest 推导 + 最小 CI 是最先要做的（维护者、构建/发布、安全/运维、新贡献者一致指向工程前提）。
- esbuild/TS/i18n 暂缓（维护者、新贡献者、安全/运维、构建均同意 zip 31 KB 无压力）。
- D4/S4 真实但应排于 D9/D1/CI 之后（维护者明确；新贡献者认为入门障碍优先于 S4/D4）。
分歧：
- 新贡献者：优先修工具入库/README 指引/gitignore（否则第一个 PR 就带 109 MB node_modules 且 CI 跑不了测试）；D8 药方太靠后。
- 维护者：D9 是首要功能缺陷（高），S3/S5 检测重做暂缓；警告改 content.js 会令字符串注入的 content 测试全红，需测试先解耦。
- 构建/发布：发布漂移（tag v1.0.0 后 4 次提交未升版、CHANGELOG 空）需先补；CI 还需校验 manifest 引用文件存在；删 icon.svg；兼容下限失效比 D7 写的重（:has() 同组整条丢 → 所有媒体逆滤镜失效）。
- 安全/运维：D6 外部污染不成立；删 host_permissions 缩小声明；hostResults 加 TTL/上限；空 catch 改可观测；init 性能需多规模拟合（2k/5k/10k）。
待验证假设：
1) D11 旧 Chrome 整条丢选择器（需真机 Chrome 104 或 CSS 解析器近似）；
2) D9 在真机 Chrome 的视觉表现（像素级验证）；
3) 删 host_permissions 后 popup/广播/徽标是否照旧（需加载解压扩展）；
4) init 是否超线性（2k/5k/10k 节点拟合）；
5) 多 iframe 并发 hostResults 是否丢更新及条目增长；
6) hostResults 隐私与 TTL 的产品语义；
7) v1.0.0 tag 后 4 次提交（评审提供，主线未复核）；
8) about:blank/srcdoc 子帧真实表现。

## 8. 交付物与复现
- 文档：EVIDENCE.md、FINDINGS.md、DEBT-EXTENSIBILITY-TOOLCHAIN.md、REPORT.md（本文件）、RFC-DRAFT.md。
- 证据：docs/audit/evidence/{size.json, runtime.json, eslint.json, ast.json, keylines.json, jscpd/jscpd-report.json, static.out.json}；extension.zip 被 *.zip 忽略，可 npm run size 重生成。
- 工具：tools/audit（42 条测试、static/size/bench/check:deadrule/check-filterid 脚本、原型 darkrule.nodead.js）；已加 tools/audit/.gitignore，修正 package.json 脚本。
- 复现：cd tools/audit && npm install && npm test && npm run static && npm run size && npm run bench && npm run check:deadrule && node scripts/check-filterid.mjs。

## 9. 优先级与取舍（待讨论）
立即（P0，低风险、测试保护）：D9 滤镜 id、D1 排除语义（确认 apex↔子域）、D7 最低版本、D8 最小 CI + 工具入库 + gitignore、D12 发布一致性（升版/pack 脚本从 manifest 推导）。
随后（P1）：D2+D10 规则匹配、D4 observer 复用、D6 state 校验 + content.js 同步、D13 删 host_permissions（真机验证后）、S8 hostResults TTL/上限、S11 空 catch 诊断。
再后（P2）：S4 扫描优化、S2 首屏闪烁、D5 parseColor、S3 不复扫、S1 丢更新、S9 撤类；content.js 模块化前先解耦测试注入。
暂缓：esbuild/TS/i18n/跨浏览器/性能门禁（除非你选择接受构建步骤或要跨浏览器）。
