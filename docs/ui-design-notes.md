# PanLoom 网站设计决策（v2，对齐冻结 brief）

> 冻结稿：`docs/ui-brief.md` v2。交互对照 [The Pudding / random](https://pudding.cool/2022/04/random/)；整站壳对照 [Our World in Data Explorers](https://ourworldindata.org/explorers)。v1.1.0 的「标题 + 三个薄控件 + 数字列表」作废。`legacy-ui` 只移植 `GraphCanvas` 渲染与 E. coli 图，不移植 TopBar / Figure 工作台壳。

## 1. 一句话

OWID 式科学站：白底、衬线标题、每个任务是可操作的 Explorer。Pudding 式试用路径把三件事串起来。旧工作台的科学功能全部以控件回来，布局不回来。

## 2. 失败与改法

v1.1.0 密度低于旧工作台，又不像 Explorer。本版：

- 顶栏学 OWID：衬线词标、任务锚点、实心深蓝「开始试用」、中/EN、亮/暗。无毛玻璃、无阴影。
- 每个任务共用 Explorer 壳：左 240px 控件 + 右大图（最小高 420）+ 图注/来源/下载 + 结果句 + 下一步。
- 试用学 Pudding：开始试用 / 跳过 / 顶栏下进度 / 做完有结论句 / 下一步。
- Hero 不再放一张不可用的装饰图。真实图画在任务 A 的主画布。

## 3. 借鉴（打开对照，不凭记忆）

**Pudding（交互）**

- 主按钮「开始试用 / Let’s do it」，次链「跳过，直接看结果」。
- 步骤可前进，可跳过；做完有一句结论，不是空白停住。
- 默认一条主叙事长页，不是仪表盘。

**OWID Explorers（形态与视觉）**

- 白底、1px `#dadada` 顶栏底边、深蓝按钮、克制黄点。
- 衬线大标题 + 无衬线正文；左侧/上方控件，主图占满。
- 图注写来源路径，并提供 PNG / SVG / CSV 下载。

**禁止**：工作台/停靠面板/命令面板/多窗口 IDE；读 landfall；紫渐变；SaaS 卡片墙；Bootstrap/Material；Bodoni 时尚杂志风；再做成「kicker + h2 + 一段话 + 一个小 widget」。

## 4. 色板（严格按 brief）

| 名称 | hex | 角色 |
|---|---|---|
| Paper | `#ffffff` | 页面底 |
| Ink | `#1d2433` | 正文 |
| Navy | `#1d3f66` | 主按钮、主干、强调 |
| Link | `#3e6d8a` | 文字链、次级图元 |
| Gold | `#e5a50a` | 选中点、当前遮蔽 |
| Alert | `#b13507` | 输给基线、预测错、未部署 |
| Rule | `#d0d0d0` | 1px 线 |
| Soft | `#f7f7f7` | 控件栏、浅底 |
| Mast rule | `#dadada` | 顶栏底边 |

暗色：底 `#121212`、墨 `#eaeaea`、主蓝提亮 `#9ec3e6`。不要霓虹。

数字 `tabular-nums`。Ink/白、Navy/白按钮对比保持可读。

## 5. 字体 / 按钮 / 动效

- **标题** Playfair Display（自托管）+ 中文宋/黑体。
- **正文** Lato（自托管）16px / 1.6；中文系统黑体。
- **数字与路径** IBM Plex Mono。
- 主按钮：`#1d3f66` 白字、3px 圆角、上下 9px 左右 16px、字重 700、无阴影无渐变；hover 略深。
- 次操作：链蓝下划线。
- 控件：select / pill / checkbox，不要原生 radio 墙。
- 动效只响应操作。`prefers-reduced-motion: reduce` 与 `data-motion=off` 关时长。

## 6. 信息架构

```
[ 顶栏：PanLoom | 看图 | 做补全 | 看审计 | 结果 | 数据     开始试用    中/EN  亮/暗 ]
[ 试用进度：看图 — 做补全 — 看审计 ]
[ Hero：衬线标题 + 三步清单 + 开始试用 + 跳过 ]
[ Explorer A 看图：区段/着色/缩放 · GraphCanvas · 图注下载 ]
[ Explorer B 做补全：区段/个体/遮蔽/方法 · 矩阵+曲线 · 稀有位点警示 ]
[ Explorer C 看审计：频率轴或 indel/SNV · 对比图 · 局限当图注 ]
[ Explorer 结果：左侧选图，数字只出 JSON ]
[ Explorer 数据：端点列表 + JSON 预览 + curl + CLI ]
```

URL 可分享：`?region=&method=&mask=&lang=&theme=`。

## 7. 旧功能对照（功能回来，布局不回来）

| 旧工作台 | v2 |
|---|---|
| 多区段图 | 任务 A 区段控件：C4 / MHC II / AMY1 / LPA / KIR / E. coli |
| 着色 | 主干、长度、基因、对账、盲区、补全置信、占用；无数据则 disable 并写原因 |
| 矩阵 | 任务 B 观测/预测格 |
| 对账 | 任务 A 对账着色 + 结果页 |
| E. coli 图 | GraphCanvas + occupancy 循环 |
| 模型对比 | 任务 C 对比图 + 结果 Explorer |
| 导出 | PNG / SVG / CSV、复制命令 |
| API 预览 | `#data` playground |

## 8. 必须看见的科学句子

- 稀有位点注意力 v2 仍低于最近邻（警示色）。
- M1 是 HG002 单样本自召回，不是群体覆盖度。
- E. coli 区间覆盖用构建 occupancy；occupancy 着色必须看得见。
- 所有数字从 JSON 读出，不手打。
