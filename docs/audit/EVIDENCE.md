# 审计证据包（shared evidence package）

仓库：D:\VibeCode\ChromeExtension\auto-dark-mode（Chrome MV3 扩展，零运行时依赖，无 package.json / 无原测试）。
审计约束：不改变外部行为、扩展保持零运行时依赖、工具链只在 tools/audit/ 下。
测量环境：Windows，Node v24.13.0，Edge headless（C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe）；本机无 Chrome。
基线测试：tools/audit/tests/ 下 42 条特征化测试全部通过（node --test tests/*.test.mjs；content 20 + config 7 + background 8 + darkrule 5 + popup 1 + options 1）。
证据文件：docs/audit/evidence/{size.json, runtime.json, eslint.json, ast.json, keylines.json, jscpd/jscpd-report.json, static.out.json}；原型：tools/audit/prototypes/darkrule.nodead.js；可重跑脚本：tools/audit/scripts/{static,size,bench-runtime,probe-darkrule,check-deadrule}.mjs。
标注约定：结论标 [确定]/[可疑]/[好设计] + [实测]/[推断]/[猜测]。

## 1. 结构事实 [实测]
- 发布文件总字节 77,195 B（不含 README/CHANGELOG/.github）；deflate 后 29,813 B；zip 包 31,430 B。
- 最大文件：content.js 35,766 B（914 行，占发布体积 46.3%）；vendor/darkrule.js 16,132 B（20.9%）；options.html 5,049 B；icons 7,398 B；其余 <3.5 KB。
- manifest.json: MV3, permissions ["storage"], host_permissions ["<all_urls>"], content_scripts run_at document_start, all_frames true, js [config.js, vendor/darkrule.js, content.js]；无 minimum_chrome_version。
- CI（.github/workflows/ci.yml）：仅 JSON.parse manifest、node --check 每个 *.js、检查 manifest 图标存在；node 20；无 lint / 无单元测试 / 无打包。
- 源码语法解析基线（acorn）：config.js/darkrule.js 为 ES2015，background/options/popup/content 最低 ES2017（async/await）；现用语法不含 optional chaining/nullish。
- 运行时 API 依赖（引文档推断）：:has() 选择器（content.js:54, 66）需 Chrome/Edge ≥105；chrome.storage.session（background.js）≥102；MV3 ≥88；未在 manifest 声明最低版本 [推断]。

## 2. 静态分析 [实测]
- ESLint 9.39（no-undef/no-unused-vars/no-unreachable 等）：除跨文件全局 DMConfig（content/options）与 darkModeRule（content 引用、darkrule 定义）外，唯一真命中是 vendor/darkrule.js:948 的 function d 未使用；c/n 仅被 d 调用 → d/c/n 为死代码（7 个函数之外的序列化器路径）。
- jscpd 4.3（min 50 tokens）：全仓 17 源文件 0 克隆、0 重复行；函数级重复不存在。CSS 字符串常量内部复用的选择器由 boost()/模板变量共享，属复用而非重复。
- 结构复制不明显；实际维护成本集中在 content.js 单文件 IIFE（915 行、50 个函数、206 个唯一标识符）与 darkrule.js 单行压缩数据。

## 3. 缺陷台账（详见 docs/audit/FINDINGS.md）
确定缺陷（有测试/脚本复现）：
D1 config.js:44-46 isExcluded 精确匹配；默认 excludeList 的 apex 条目 'youku.com' 不匹配 www.youku.com（tests/content.test.mjs，实测 www.youku.com active=true）。config.js:35-42 normalizeList 不做小写化（'A.com' 无法匹配 host 'a.com'）。
D2 vendor/darkrule.js:948 站点规则用 new RegExp(站点,'ig').test(location.href) 子串+未转义点号匹配：notyoutube.com 命中 youtube.com 规则；ebay.* 命中 ebayx.com（tests/darkrule.test.mjs）。
D3 vendor/darkrule.js:948 死代码 d/c/n（ESLint + 调用图）；剥离原型：16,132→15,419 B（-713 B），minify 15,982→15,322 B（-660 B）；8 个 URL 输出与原版逐字一致（check-deadrule.mjs 实测）。
D4 content.js:264-271 observeShadow 每次新建 MutationObserver 不保存、不 disconnect；clearShadowStyles(455-462) 只删 style/svg，不清理 observer。实测 20 个 shadow root 页面做 10 次 off/on 切换后 MutationObserver 累计 22→222（+200），活动 interval 保持 1（定时器清理正确）（runtime.json）。[实测]
D5 content.js:499-517 parseColor：8 位 hex 丢弃 alpha（#11223380 → a=1）；oklch/color(srgb)/百分比 rgb/transparent 返回 null（tests/content.test.mjs 固定）。影响检测投票与 dim 分类精度（确定行为，用户影响面 [可疑]）。
D6 background.js:83-88 adm-set-state 对 msg.state 无校验，任意字符串写入 tabStates（tests/background.test.mjs 固定 'garbage' 持久化、badge 不更新）。
D7 manifest.json 缺 minimum_chrome_version，而 :has()/storage.session 要求较新 Chrome（见 §1）[推断]。
D8 CI 仅语法检查：无 lint、无测试、无打包/体积门槛，且 Node 20 与本机 24 不一致（.github/workflows/ci.yml 实测）。

可疑点（推理/未复现）：
S1 background.js:33-38 setTabState 读-改-写无锁，onUpdated(loading) 与 adm-set-state 并发可丢更新 [推断]。
S2 content.js:125,880-894 阶段 0 用 DEFAULTS 同步注入，再读存储；用户禁用扩展或暗色跳过时可能先闪一下暗色/遮罩再撤销 [推断]。
S3 content.js:291 markBackgroundMedia：WeakSet scanned 永不复扫，SPA 后改 class/style 的节点不会再被分类 [推断]。
S4 content.js:427-447 sweepShadowRoots 每秒 setInterval 全量 querySelectorAll('*') + 点击后 150ms 再扫；实测 5,035 元素/20 shadow root 页面单次 2.9–4.2 ms，init 605.4 ms（headless Edge，合成页面）[实测]。
S5 content.js:551 sampleElements 依赖最多 5 个 elementFromPoint 采样，固定视口点受全屏 canvas/iframe/滚动位置影响，检测投票可能偏差 [推断]。
S6 options.js:59-70 保存 darkTint 未校验格式；非法值会进入矩阵计算（NaN）[猜测，未测]。
S7 config.js:22-27 依赖 chrome.storage.local.get(defaultsObject) 回填缺省；若存储类型损坏（如 excludeList 为字符串）isExcluded 静默返回 false，无校验提示 [推断，风险低]。

已是好设计（保留）：
G1 config.js:22-27 用一次 storage.local.get(defaults) 返回合并配置，选项页/content 复用同一契约。
G2 content.js:114-122 SHADOW_CSS 复用 MEDIA_SELECTORS/各类规则常量，与 buildStyle 共享定义，无重复选择器文本 [实测]。
G3 content.js:785-802 消息处理对 adm-set-state 先更新 tabState 再 refresh，消息与 storage.onChanged 双通道；background.js:99-100 对 tabs.sendMessage 做 catch 防护，避免无 content script 页面报错。
G4 tools/audit 工具链完全在仓库外挂目录，未引入任何运行时依赖。

## 4. 产物体积（size.json，实测）
| 文件 | 原始 | deflate-9 | esbuild minify |
|---|---:|---:|---:|
| content.js | 35,766 | 10,379 | 14,761 |
| vendor/darkrule.js | 16,132 | 5,183 | 15,982 |
| options.html | 5,049 | 2,074 | - |
| background.js | 3,423 | 1,064 | 1,480 |
| options.js | 3,202 | 1,025 | 1,987 |
| popup.js | 1,927 | 771 | 1,197 |
| popup.html | 1,510 | 660 | - |
| config.js | 1,297 | 512 | 633 |
| icons/* | 7,398 | 7,643 | - |
| manifest.json | 1,015 | 502 | - |
| 合计（6 个 JS） | 61,747 | - | 36,040（-41.6%） |
- 整包 zip：31,430 B（deflate 全量 29,813 B）。icons PNG 已压缩，deflate 后反增约 0.3 KB（PNG 已压缩，重打包无收益）。
- esbuild 原型（bundle:false, minify, target chrome105）：6 个 JS 合计 61,747→36,040 B（-41.6%），content.js 35,766→14,761 B。darkrule.js 本身已压缩，minify 几乎无收益（16,132→15,982）。
- 死代码原型剥离 d/c/n：darkrule.js -713 B（min -660 B）；对整包 zip 的收益 <1 KB 量级 [推断，未重打 zip 实测]。
- 无链接时优化概念可谈：JS 无 LTO；如引入 TS/bundle，可做 tree-shaking（当前 dead rule 未导出，IIFE 内保留需显式删）。sourceless。

## 5. 运行时（runtime.json，实测，headless Edge，合成页 5,035 元素 + 20 shadow root）
- init 到 active：605.4 ms（含全量 markBackgroundMedia、检测采样、gate 逻辑；合成 DOM 5,035 节点）。
- 单次 sweepShadowRoots：3.7 / 3.5 / 4.2 / 3.1 / 2.9 ms（每秒一次 → 约 3.5 ms/s 主线程）；20 个 shadow root 均已注入（shadowInjections=20）。
- 10 次 off/on 切换后：MutationObserver 累计创建 22→222（+200 = 10×20）；活动 interval 1→1（created 11, cleared 10）；shadowInjections 20→20。
- 检测结果：浅色合成页 active=true，style/svg 存在；无页面错误。
- 未验证：真实站点的检测准确率、Chrome 实际扩展打包（本机无 Chrome，未在真实扩展上下文加载）。

## 6. 多角色评审结果（子代理评审，只读）
四名独立子代理（维护者、新贡献者、构建/发布工程师、安全与运维）已评审，备忘原文摘录见 docs/audit/REPORT.md。评审新增证据：
- [确定] D9 滤镜 id 不匹配：darkrule 输出 url(#dark-mode-reverse-filter)，content.js 仅有 adm-reverse-filter（tools/audit/scripts/check-filterid.mjs）。
- [确定] D10 g() 只取 url[0]：rubydoc.info 输出空串（check-filterid.mjs）。
- [推断] D11 :has() 同组选择器在旧浏览器整条丢弃。
- [确定] 仓库健康：tools/audit 未入库、缺 node_modules 忽略、package.json 原声明脚本不存在（test 入口已修正为 tests/*.test.mjs；已加 tools/audit/.gitignore；已把脚本改为 static/size/bench/check:deadrule）。
- [实测-评审] tag v1.0.0 后仍有 4 次提交且 manifest 版本未升、CHANGELOG 未发布段为空。
- [推断] D13 host_permissions <all_urls> 无代码使用者，可删。
- [推断] S8 hostResults 无上限/TTL、每帧读改写。
- 评审纠正：D6 外部来源不成立（无 externally_connectable）；CSP 无需绕行。

## 7. 复现入口
cd tools/audit && npm test（42 条）；npm run static；npm run size；npm run bench；npm run check:deadrule；node scripts/check-filterid.mjs。
证据 zip（extension.zip）与日志被根 .gitignore 的 *.zip/*.log 忽略，可按 npm run size 重新生成。
