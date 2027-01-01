# 视觉验证记录（D9，1.2.2）

本文件记录浏览器内真实渲染验证的目标、环境、指标与限制。验证由 `scripts/visual-check.mjs` 自动执行，分为 CI 门禁 `visual:fixture` 与公开站点诊断 `visual:live` 两种模式。

## 范围与判定

- 验证扩展在真实无头 Chromium 渲染管线中：整页反色、站点规则 `INVERT` 的媒体豁免、普通 `<img>` 媒体保持、覆盖层撤除与扩展动态启用。
- 媒体期望值按浏览器实际执行顺序计算：根元素先应用逆矩阵 B，中间颜色逐通道裁剪到 `[0,1]`，再应用根矩阵 A。因此期望值是 `A(clamp(B(x)))`，不是理想化的 `x`。
- 本验证不宣称饱和纯色像素级无损。纯红、纯蓝等中间结果越界的颜色会被裁剪，详见「已知限制」。

## 本地实测环境

- 浏览器：Microsoft Edge 138.0.3351.55（`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`，无头模式，960×640，设备缩放 1，sRGB）。
- Node.js v24.13.0，npm 11.9.0，Windows。
- 构建：`scripts/build.mjs`（esbuild，目标 chrome105，IIFE，minify）。默认主色调 `#1a1a1a`。
- 公开站点诊断依赖网络与页面当时状态，结果随时间变化；下表是 2027-01-02 本轮实测。

## 确定性 fixture（`npm run visual:fixture`，CI 门禁）

命令在进程内构建 `dist/` 后启动无头浏览器加载扩展。请求拦截 `https://www.bilibili.com/` 返回固定 960×640 白底页面，其余跨域资源拒绝或返回空响应，不访问真实站点。

CI 环境（ubuntu-latest，Node 24）从 Chrome for Testing 的 `last-known-good-versions-with-downloads.json` 读取 `channels.Stable.version`，把精确的四段版本号交给 `browser-actions/setup-chrome@v1`，从而下载 Chrome for Testing 构建。不能传 `stable` 频道：该输入下载的是品牌 Chrome，Chrome 137+ 会忽略 `--load-extension`，表现为等待扩展 service worker 超时、测试失败。

页面元素与断言：

| 元素 | 输入颜色 | 预期/实测 | 阈值 |
| --- | --- | --- | --- |
| 页面背景 | 白 | 变暗为 `rgb(26,26,26)`，亮度 26 | 亮度 ≤ 80 |
| `#icon-pure`（命中站点 `INVERT .img-icon` 规则） | 纯红 `[255,0,0]` | 裁剪参考 `[218,74,74]`，MAE 0 | 参考 MAE ≤ 12，且红色通道主导 |
| `#icon-midtone`（`.img-icon.midtone`） | `[255,128,128]` | 原色 `[255,128,128]`，MAE 0 | MAE ≤ 8 |
| `img.media`（普通媒体） | 纯蓝 `[0,0,255]` | 裁剪参考 `[74,74,218]`，MAE 0 | 参考 MAE ≤ 12，且蓝色通道主导 |
| `img.media.midtone`（普通媒体） | `[77,128,230]` | 原色 `[77,128,230]`，MAE 0 | MAE ≤ 8 |

同时断言样式表与 SVG 滤镜已注入、`#adm-gate` 已移除、根 `html` 的 filter 为 `url("#adm-filter")`，以及各媒体 computed filter 为 `url("#adm-reverse-filter")`。本轮 `ok=true`，`pageErrors=[]`。

由于元素带深色表面类（纯红、纯蓝亮度低于分类阈值）与站点规则覆盖，两个纯色断言可同时捕捉站点 `INVERT` 规则缺失或普通媒体 reverse 缺失；中调色元素不带深色表面类，用于验证不被规则覆盖的元素也应用 reverse。

产物：`artifacts/visual/fixture-report.json`、`artifacts/visual/fixture-on.png`。

CI 实测（运行 [53203012398](https://github.com/StarAsh042/auto-dark-mode/actions/runs/53203012398)）：Chrome for Testing 159.0.8154.112，`visual:fixture` 通过，报告 `ok=true`、`pageErrors=[]`，`visual-verification` 工件（1362 B zip，含报告与截图）已上传。

## 公开站点诊断（`npm run visual:live`，非 CI 门禁）

命令依次访问目标列表，每个站点：

1. 在扩展设置页关闭扩展并清空站点记忆，加载页面后截图；
2. 在视口内且完整可见的图片中取前 10 个，要求自然尺寸与显示尺寸均 ≥ 80×60。间隔 250ms 截两次，要求基线 MAE ≤ 2、差异像素占比 ≤ 0.03；
3. 隐藏该图片再截图，比较图片区域与背景截图，要求覆盖像素 ≥ 90%，排除透明 Logo 与背景图叠加；
4. 动态启用扩展（不刷新页面），等待样式注入与覆盖层消失；图片矩形漂移超过 2px 时再等一次，仍漂移则跳过；
5. 要求整页平均亮度比关闭时低至少 3；将图片区域与 `A(clamp(B(x)))` 模型逐像素比较，阈值 MAE ≤ 6、差异像素占比（单通道差 > 12）≤ 5%。

至少 2 个站点通过即返回成功；未通过项记录原因，不阻断 CI。

本轮结果（`artifacts/visual/live-report.json`，`passes=2/2`）：

| 站点 | 选中图片 | 隐藏图片后覆盖率 | 整页亮度（关→开） | 媒体对比 MAE / 像素差占比 | 最大矩形漂移 | 结果 |
| --- | --- | --- | --- | --- | --- | --- |
| 哔哩哔哩热门 `bilibili.com/v/popular/all` | index 9，206×116 显示缩略图（412×232 AVIF） | 0.92706 | 193.82 → 86.41（-107.41） | 0.08 / 0.0005 | 0 px | pass |
| 新浪首页 `sina.com.cn` | index 2，105×70 显示缩略图（210×140 JPEG） | 1.0 | 207.35 → 78.79（-128.56） | 0.111 / 0 | 0 px | pass |

截图：`artifacts/visual/live-<site>-off.png`、`live-<site>-on.png` 以及 `live-<site>-full-off.png`、`full-on.png`。

## 已知限制与未覆盖项

- **中间裁剪**：SVG `feComponentTransfer`/`feColorMatrix` 的中间结果逐通道裁剪。纯红经逆矩阵后约 `[255,98,98]`，经根矩阵变为 `[218,74,74]`（而非回到 `[255,0,0]`）；纯蓝变为 `[74,74,218]`。单独根反色约为 `[255,98,98]`/`[98,98,255]`，与裁剪参考 MAE 约 28，fixture 的参考 MAE ≤ 12 可区分逆滤镜是否存在。中低饱和色在范围内可保持原色。
- **透明媒体**：透明 PNG Logo 会透出已变暗的页面背景，off/on 整块对比无法区分背景变化与媒体偏色。live 通过隐藏元素测量覆盖率过滤这类图片；它不证明透明图片像素保持，只验证其背景随页面变暗。
- **动态页面**：登录弹窗、轮播、动画、懒加载、广告与 A/B 实验都会让公开站点诊断失败或跳过。哔哩哔哩首页、搜狐等站曾因弹窗覆盖、轮播横向位移或媒体区域动画未能通过，因此只保留为诊断目标，不作发布门禁。
- **网络依赖**：live 依赖公开站点可访问性与当时布局；本轮目标顺序为哔哩哔哩热门、新浪、哔哩哔哩首页，达到 2 个通过后停止，因此第三项本轮未执行。
- **仅默认主色调**：fixture 与 live 只验证 `#1a1a1a`；自定义 `#rrggbb` 主色调的公式和参数化由单元测试覆盖，未做像素级实测。
- **未覆盖**：CSS 背景图、Canvas/WebGL、iframe、Shadow DOM 内媒体、视频、Firefox/旧版浏览器、硬件加速/GPU 差异、手动 GUI 与商店发布流程。CI 使用 Chrome for Testing stable，版本随运行日变化，需以 CI 产物中的浏览器版本为准。
- **live 非门禁**：`visual:live` 仅报告结果，除未捕获异常外始终以 0 退出；不要将其退出码作为质量通过依据。
