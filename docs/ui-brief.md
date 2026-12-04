# PanLoom 网站重做 v2（冻结）

上一版（v1.1.0）失败原因：做成了「标题 + 三个薄控件 + 数字列表」。密度低于旧工作台，又不像 Our World in Data 那种可探索的科学站。本版整站重做，**保留数据/API/PWA/pipeline，推倒 app 层视觉与信息架构**。

## 参考（必须打开对照，不要凭记忆）
- 交互：https://pudding.cool/2022/04/random/（Let’s do it / 可跳过 / 做完有结论 / 步骤前进）
- 整站感觉：https://ourworldindata.org/explorers 以及点进任意 Explorer（如 Air Pollution）
  - 顶栏、衬线标题、左侧/上方控件、主图占满、图注+来源+下载、深蓝按钮、白底、克制黄点
- GitHub skill（已读，必须执行）：
  - https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md
  - https://github.com/vercel-labs/web-interface-guidelines/blob/main/command.md

禁止：工作台/停靠面板/命令面板/多窗口 IDE；读 landfall；紫渐变；SaaS 卡片墙；Bootstrap/Material；Bodoni 时尚杂志风；把内容再做成「kicker + h2 + 一段话 + 一个小 widget」。

## 形态
一条主叙事长页 + 顶栏 3 个任务锚点。每个任务是 **OWID 式 Explorer**（控件 + 大图 + 图注），不是博客段落。试用路径学 Pudding。旧工作台的**功能**全部以 Explorer 控件形式回来，布局不回来。

## 顶栏（学 OWID）
```
PanLoom(衬线) | 看图 | 做补全 | 看审计 | 结果 | 数据     [开始试用 实心深蓝按钮]  中/EN  亮/暗
```
- 白底、1px `#dadada` 底边、无毛玻璃、无阴影
- 试用进行中时，顶栏下方一条细进度：`看图 — 做补全 — 看审计`，当前步深蓝下划线，完成后打勾
- 滚动时 `scroll-margin-top` 避开 sticky header

## Hero（学 Pudding 开场 + OWID 标题）
- 衬线大标题、Lato 导语、**主按钮「开始试用」**、**次链「跳过，直接看结果」**
- 不要把图当装饰底纹。Hero 里放一句任务清单（3 步），点开始试用平滑滚到 `#task-graph` 并点亮进度
- 真实 C4 图放到任务 A 的 Explorer 主画布，Hero 不再重复一张不可用的图

## Explorer 外壳（三个任务 + 结果页共用同一组件）
```
[serif 标题]
[一行 lead]
┌ controls (左 240px / 移动端上叠) ┐ ┌ visualization (其余全宽, 最小高 420) ┐
│ 实体/区段/方法/着色/开关       │ │ 图或矩阵或曲线，必须可操作            │
└────────────────────────────────┘ └──────────────────────────────────────┘
[图注 · 来源 JSON 路径 · 下载 PNG/SVG/CSV]
[结果句 role=status]
[下一步 →]
```
控件用 OWID 的 select / pill / checkbox，不要原生 radio 墙。数字 `tabular-nums`。

## 任务 A 看图 — 必须把旧图功能带回来
数据：`regions/{c4,mhc-ii,amy1,lpa,kir,ecoli}.json`（ecoli 用 `ecoli.graph.json`）、`*.genes.json`、`*.reconcile.json`、`*.alleles.json`、`*.m2.json`
控件：
- 区段：C4 / MHC class II / AMY1 / LPA / KIR / E. coli
- 着色：主干、长度、基因、对账类别、盲区、补全置信（有数据的才启用，没有的 disable 并写原因）
- 缩放级别若数据支持：总览 / 链 / 节点
交互：滚轮缩放、拖移、点选节点显示 id/长度/邻接/基因；小地图或坐标轴 Mb 刻度；导出 PNG/SVG
结果句：选中后描述分叉。完成条件：点过一个节点后进度勾上，出现「下一步：做补全」
可从 `legacy-ui` 移植 `GraphCanvas` **渲染**，不要移植 TopBar/Figure 工作台壳。

## 任务 B 做补全
数据：`api/demo/completion.json` + 各 `regions/*.alleles.json` / `*.m2.json` / `human_m2_attention_v2.json` / `human_m2_attention_masks.json`
控件：区段、个体、遮蔽 5/20/50%、方法 众数/最近邻/注意力 v2（pill）
主图：观测/预测矩阵（实心=观测，斜线=预测，错=茜红）+ 遮蔽曲线（当前方法加粗，当前遮蔽打黄点）
右侧或下方：rare / mid / common 分数，稀有位点输 NN 必须用警示色写明
导出 CSV、复制 `python -m panloom eval-m2`
完成条件：切换过方法或拖过遮蔽。

## 任务 C 看审计
不要「一个大数字 + radio」。做成 OWID 对比图：
- 轴 A 队列频率：含频率 GBDT vs 去掉频率 vs type_snp 基线（条形或斜率）
- 轴 B 事件类型：indel / SNV / 合池 A+D，部署/未部署用颜色区分
切换时图和数字一起动。局限列表当图注，不是独立 bullet 墙。
完成条件：切换过一次频率或类型。

## 结果 Explorer（#results）
一个 Explorer，左侧选图：M2 合池与分层、M1 HG002、E. coli 覆盖/基因块/Mash、未部署（GRU/GNN/hybrid/Mash）。每张图有图注、来源、部署判定。数字只来自 JSON。

## 数据 / API（#data）
- 可点的端点列表：`regions.json`、`models/m1.json`、`models/m2.json`、`demo/completion.json`、`openapi.yaml`
- 点开后右侧预览 JSON（截断）、复制 curl（线上 `https://xyx-v.github.io/panloom/...` 与相对路径）
- 复现命令复制
- CLI `panloom eval-m2` / `export-demo` 说明

## 视觉 token（对齐 OWID，替换 Bodoni）
- 底 `#ffffff`  墨 `#1d2433`  主蓝 `#1d3f66`  链蓝 `#3e6d8a`  黄点 `#e5a50a`  警示 `#b13507`  线 `#d0d0d0`  浅底 `#f7f7f7`
- 标题 **Playfair Display**（自托管，替换 Bodoni）+ 中文宋/黑体；正文 **Lato** 或 Source Sans 3（自托管）16px/1.6；数字 IBM Plex Mono / tabular-nums
- 主按钮：`#1d3f66` 白字、3px 圆角、上下 9px 左右 16px、字重 700、无阴影无渐变；hover 略深
- 次操作：下划线链，颜色链蓝
- 暗色：底 `#121212` 墨 `#eaeaea` 主蓝提亮为 `#9ec3e6`，不要霓虹
- 动效：只响应操作；`prefers-reduced-motion` 关时长

## 文案
句子、不用 ALL CAPS kicker、不用「WORD — fragment」模板、不用中间点堆砌元数据。中英双语。

## 工程
- 工作目录 `e:\生物信息学\panloom`
- 端口 5191/5192，**不杀 5173**
- 不强推，不动 v1.0.0；可提交 master，tag 用 v1.1.1（不删 v1.1.0）
- URL 同步筛选：`?region=&method=&mask=&lang=&theme=` 可分享
- 更新 Playwright（锚点、三任务、Explorer 控件、API 预览、离线、无 console error）
- `docs/ui-design-notes.md` 重写；`docs/usage.md`；CHANGELOG；`docs/screens/` 桌面+手机（hero、三个 explorer、结果、API）
- 数字全部 JSON；稀有位点输 NN、M1 自召回、覆盖用 occupancy 必须可见

## 验收
打开站点应立刻像 OWID 科学站，而不是空文章。3 分钟能做完三任务。旧工作台里老师能看到的科学（多区段图、着色、矩阵、对账、E.coli、模型对比、复现、API）在本页都能点到。无工作台壳。
