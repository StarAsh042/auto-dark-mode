# FINDINGS：正确性与冗余（基于证据）

标注：[确定] 有脚本/测试复现；[可疑] 推理未复现；[好设计] 保留。证据见 docs/audit/EVIDENCE.md 与 docs/audit/evidence/*.json，复现命令在 tools/audit。

## 确定缺陷

| ID | 严重 | 位置 | 问题 | 复现/证据 |
|---|---|---|---|---|
| D1 | 中 | config.js:44-46, config.js:35-42 | isExcluded 仅精确匹配 host；默认 excludeList 用 apex 条目（youku.com、mail.qq.com 等），不匹配 www 子域；normalizeList 不做 lowercase | tests/content.test.mjs：www.youku.com active=true、v.youku.com active=false；tests/config.test.mjs：isExcluded("a.com",["A.com"])===false |
| D2 | 中 | vendor/darkrule.js:948（function g） | 站点规则 new RegExp(site,"ig").test(location.href)：子串匹配 + 未转义 '.'，notyoutube.com 命中 youtube.com 规则，ebay.* 命中 ebayx.com | tests/darkrule.test.mjs（2 条测试 + check-deadrule.mjs） |
| D3 | 低 | vendor/darkrule.js:948 | 死代码 d/c/n（d 未调用；c、n 只被 d 引用） | ESLint no-unused-vars 'd'；调用图；原型剥离后 8 URL 输出逐字一致，-713 B 原始 / -660 B min |
| D4 | 中 | content.js:264-271, 455-462, 465-480 | observeShadow 每次注入新建 MutationObserver 且不保存/不 disconnect；clearShadowStyles 不清理 → 每次 off/on 每个 shadow root 泄漏一个 observer | runtime.json：20 shadow root ×10 次切换，observer 22→222；interval 正确 1→1 |
| D5 | 低 | content.js:499-517 | parseColor：8 位 hex 丢 alpha（#11223380→a=1）；oklch/color(srgb)/百分比 rgb/transparent→null，参与投票与 dim 判定的颜色被忽略 | tests/content.test.mjs（2 条） |
| D6 | 低 | background.js:83-88 | adm-set-state 不校验 msg.state，任意值写入 tabStates，popup 之外来源可污染；badge 空白 | tests/background.test.mjs |
| D7 | 低 | manifest.json（无 minimum_chrome_version） | 使用 :has()（Chrome 105+，content.js:54,66）与 chrome.storage.session（Chrome 102+）但未声明最低版本；旧浏览器安装后规则静默失效 [推断，依赖官方文档版本表] | manifest.json 全文；CI 未校验 |
| D8 | 低 | .github/workflows/ci.yml | 仅 JSON.parse manifest + node --check + 图标存在；无 lint、无测试、无打包/体积门槛；Node 20（本机 24） | ci.yml 全文 |
| D9 | 高 | vendor/darkrule.js:948（p()）与 content.js:214-216, 35-37 | 站点规则 INVERT 段输出 filter: url(#dark-mode-reverse-filter)，而 content.js 创建的 SVG 滤镜 id 是 adm-filter/adm-reverse-filter/adm-dim-filter，全仓无 dark-mode-reverse-filter 定义；按 CSS Filter 规范无效引用被忽略，站点级反相豁免实际不生效，只剩 filter:none 与 background:white 生效 | check-filterid.mjs + tools/audit/scripts/check-filterid.mjs（实测 youtube/github/ruby.sketchup 输出含悬空 id，content.js 无该字符串）。视觉像素效果未在 Chrome 真机确认 [影响推断] |
| D10 | 中 | vendor/darkrule.js:948（g()） | 同段多条 url 仅取 url[0] 匹配；与 ruby.sketchup.com 同段的 rubydoc.info 输出空串（该有规则）；匹配按文本顺序无优先级 | check-filterid.mjs 实测 |
| D11 | 中 | content.js:54, 66, 115, 236 + manifest.json | :has() 与其余选择器拼在同一条逗号规则里；<105 的浏览器对含无效选择器的选择器列表整条丢弃，导致媒体逆滤镜整体失效（不止 avatar 豁免）；manifest 未声明 minimum_chrome_version | 推断（CSS 选择器列表容错规则 + 源码拼接方式）；需真机/版本解析器验证 |
| D12 | 中 | manifest.json:4, CHANGELOG.md, tools/audit/package.json | 发布漂移：tag v1.0.0 后仍有 4 次提交（含两次行为修复），manifest 仍 1.0.0；CHANGELOG 未发布段为空；原 package.json 声明的 pack/reach/cdp 脚本不存在（本次已改为实际存在的 static/size/bench/check:deadrule）；无 pack 脚本按 manifest 推导发布集 | git tag/log + 文件实测；tag 距今 4 提交来自维护者子代理复核，未由主线再次核对 |
| D13 | 低 | manifest.json:9-11 | host_permissions <all_urls> 在代码中无使用者（无 fetch/scripting/tabs.url 读取；tabs.query 只取 id 发消息），content_scripts.matches 单独决定注入；最小权限可删 | 实测代码路径 + 推断不影响功能（未在 Chrome 装载验证） |

## 可疑点（需验证）

| ID | 严重 | 位置 | 假设 | 证据强度 |
|---|---|---|---|---|
| S1 | 低 | background.js:33-38 | setTabState 读-改-写无锁；onUpdated(loading) 与 adm-set-state 并发会丢更新 | 推断（代码路径） |
| S2 | 低-中 | content.js:125, 875-894 | 阶段 0 用 DEFAULTS 同步注入 + 遮罩，再读存储；禁用扩展或暗色页可能先闪暗色/遮罩再撤销 | 推断（初始化顺序） |
| S3 | 中 | content.js:291-373 | WeakSet scanned 永不复扫；SPA 动态改 class/style 的节点不再做 BG_MEDIA/DIM/SCRIM 分类 | 推断（WeakSet 语义） |
| S4 | 中 | content.js:427-447, 478, 449-453 | 每秒全量 querySelectorAll('*') 扫描 + 点击后 150ms 再扫；实测 5,035 元素单次 2.9–4.2 ms，init 605.4 ms | 实测（合成页） |
| S5 | 低 | content.js:551-577 | sampleElements 用最多 5 个 elementFromPoint 固定点 + 选择器列表，检测投票受全屏 canvas/iframe/滚动位置影响 | 推断 |
| S6 | 低 | options.js:59-70 | darkTint 未做格式校验，非法值进入滤镜矩阵 NaN | 猜测，未测 |
| S7 | 低 | config.js:22-27 | 存储值类型损坏（如 excludeList 为字符串）时静默走默认分支，无提示 | 推断 |
| S8 | 中 | content.js:642-650, 886 | hostResults 无 TTL/无上限，且 all_frames 每帧读改写整表：本地持久浏览痕迹、条目线性增长、多帧并发可能丢更新 | 推断（代码路径） |
| S9 | 低 | content.js:482-496 | removeDark 不撤 .adm-* 类、不复位 scanned WeakSet；off→站点换主题→on 可能沿用旧分类留下亮块 | 推断（全文件无 classList.remove） |
| S10 | 低 | manifest.json:30-42 | all_frames 未设 match_about_blank，content.js 无 srcdoc 处理；about:blank/srcdoc 子帧不注入却按媒体 B 处理 | 推断 |
| S11 | 低 | content.js:651, 764 | 空 catch 静默吞错，故障不可观测 | 推断 |

## 已是好设计（保留，勿“修复”）

- G1 config.js:22-27 以一次 storage.local.get(defaults) 合并配置，content/options 共享同一契约。
- G2 content.js:114-122 SHADOW_CSS 与 buildStyle 共享 MEDIA_SELECTORS/规则常量，无选择器文本重复；boost() 统一提特异性。
- G3 background.js:99-100 对 tabs.sendMessage 做 catch 防护；content.js:785-802 同时处理 adm-set-state 与 adm-config-changed。
- G4 无跨文件重复函数：jscpd 0 克隆；工具链只在 tools/audit，不引入运行时依赖。
- G5 fullscreenchange 时 removeDark/refresh（content.js:766-776）与 gate 1.2s 兜底（content.js:807-822）是合理的闪烁防护。
- 评审纠正：D6「popup 之外来源可污染」不成立（无 externally_connectable，消息只能来自扩展自身 context）；枚举校验仍应作为防御补齐，background.js:83 与 content.js:788 需同步。S6 darkTint 由 options.html:53 input[type=color] 产生，正常 UI 只会给 #rrggbb，风险仅限存储损坏。内容脚本注入的 style/内联样式不受页面 CSP 限制（w3c/webextensions#337），不需要 CSP 绕行。
- 基线修正：发布文件 77,195 B 中包含未被 manifest 引用的 icons/icon.svg（476 B）；按 manifest 可达性计为 76,719 B。发布集应由 manifest 推导，而非 size.mjs 的手工清单。

## 修复方向（不改外部行为、测试保护）
- D1：normalizeList 统一 lowercase；isExcluded 支持 apex↔子域匹配（host===entry || host.endsWith("." + entry)），补测试；产品语义（是否允许子域继承排除）待用户确认。
- D2：站点匹配改用 hostname 锚定（host===site || host.endsWith("."+site)）+ 转义正则或改为纯字符串匹配；'ebay.*' 类规则改成显式后缀列表，输出与原版差异需更新 golden 测试。
- D3：删除 d/c/n；darkrule.test.mjs + check-deadrule.mjs 保护。
- D4：以 WeakMap<ShadowRoot, MutationObserver> 复用，clearShadowStyles 时 disconnect 并清空；验收：同 bench 切换后 observer 计数保持 20。
- D5：parseColor 支持 8 位 hex alpha 与 oklch/color(srgb)/百分比 rgb；补特征化与回归测试，检测阈值重新评估。
- D6：background 校验 state ∈ {auto,on,off}，非法回落 auto；popup 契约测试保护。
- D7：manifest 增加 minimum_chrome_version（如 105）；CI 校验。
- D8：把 tools/audit 的 eslint + node --test 接入 CI（Node 22/24 或保留 20 并声明要求）。
