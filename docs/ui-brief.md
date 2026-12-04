# PanLoom · Nextstrain 式工作台（冻结）

用户选定参考 **1. Nextstrain Auspice**：https://nextstrain.org/zika  
旧工作台动效从 `legacy-ui` 找回，不要做成 IDE/多窗口；不要读 landfall。视觉仍用现有 OWID 色板（白底、`#1d3f66`），布局学 Nextstrain。

## 为什么
Pudding 长页信息太少。旧工作台密度够，但要换成 Auspice 壳：左栏控件 + 主图画满 + 底栏第二视图。

## 布局（对照 Nextstrain）
全屏 `100dvh`，不是文章。

```
顶栏 50px：PanLoom | 当前区段标题与坐标 | PLAY / RESET | 中/EN | 亮/暗
左栏 266px（可收起，0.3s ease-out）：
  区段（C4/MHC-II/AMY1/LPA/KIR/E.coli）
  Color By（主干/长度/占用/基因/对账/盲区/补全置信）
  Filter / 选中对象
  Tree/Zoom 级别：总览 / 链 / 节点（对应旧 overview/chain/node）
  M2 方法 + 遮蔽 5/20/50%
  M1 审计轴
  Download
主画布：GraphCanvas 占满剩余；ZOOM TO SELECTED / RESET ZOOM
底栏（可开关）：等位矩阵 或 分层条形（M2/M1/E.coli）——学 Auspice 下面 Transmissions
右栏窄：选中节点详情、分数、局限一句
```

首页 `/` 就是工作台。封面不要再挡内容。`/data` 保留 API 页。旧 `/look` `/impute` `/audit` `/results` 重定向进工作台并打开对应左栏状态。

## 必须找回的旧工作台动效（legacy-ui）
1. `--motion: 180ms`：按钮、pressed、tab、边框色；`prefers-reduced-motion` → 0ms。
2. **PLAY**：每 1500ms 走 `overview → chain → node`（`web/src/model/demo.ts`），画布 **lerp 缩放/平移** 不是跳切。RESET 停并回到总览。
3. 滚轮缩放、拖移；选中框金边；未高亮节点透明度 0.18（已有）。
4. 点图 ↔ 矩阵/底栏同步高亮（旧 Figure 联动）。
5. 左栏收起时主画布 `left` 0.3s ease-out（Auspice `.kAWYJz`）。
6. 快捷键：1/2/3 级别，D 或 PLAY，R RESET。不要命令面板。

GraphCanvas：级别切换、选中聚焦、PLAY 用 rAF 插值 `pan/scale`，时长 ~250ms，`cubic-bezier(0, 0, 0.25, 1)`（Auspice leaflet-zoom-anim）。reduced-motion 时瞬时到位。

## 内容密度（旧工作台功能全部进左栏/底栏，不新开文章页）
多区段图、着色、矩阵、对账、E.coli occupancy、M2 三方法、M1 审计、稀有位点输 NN、导出 PNG/SVG/CSV、数字只出 JSON。

## 工程
`e:\生物信息学\panloom`。可从 `legacy-ui` 移植 Figure 联动与 demo，不移植织机暗画布/亚麻纸。不杀 5173。Playwright 改成：工作台壳、左栏、PLAY、联动、深链重定向、API 页。commit + push；tag `v1.3.0`（旧 tag 不动）。
