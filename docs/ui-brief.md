# PanLoom 网站重做 · 交给执行 Agent 的任务书

## 0. 一句话
把 PanLoom 做成**一个真正的科学展示网站**（不是 App、不是工作台、不是 IDE）。老师只看网站：做过的科学工作必须在网站上被看到、被理解。

## 1. 推倒范围（先做）
- 删除 `web/src/ui/*`、`web/src/model/messages.ts` 中全部旧 UI 文案、`web/e2e/*`、旧样式、旧布局相关文档段落（`docs/plan-v2.md`、`acceptance.md`、`usage.md` 里关于工作台/面板/UI 的条目）。
- 规格文件里关于 UI 的要求一律作废，不再对照。
- **保留**：`pipeline/`、`results/`、`web/public/` 下的数据 JSON、`web/src` 中与数据加载/类型相关、与 UI 无关的纯逻辑（`models.ts` 等，先读后决定）、CI 中非 UI 的 job、Pages 部署流程。
- 不碰 `E:\生物信息学\landfall`。不要强推；不动 v1.0.0 标签。

## 2. 硬性要求
1. 形态：多段落/多页的静态网站（可单页滚动叙事 + 少量子页）。禁止出现"工作台、侧栏面板、多窗口、可拖拽布局、IDE 式标签页"。
2. 静态部署：GitHub Pages（`base: /panloom/`），同时保证可部署到 Gitee Pages（相对路径、不依赖服务端）。
3. PWA：manifest、图标（192/512/maskable）、service worker（离线可看主要页面与数据）、可安装；Lighthouse PWA 可通过。
4. 审美：高端、精致、互动强、动效好、新用户零说明就会用。
   - 禁止：卡片墙式 SaaS、紫色渐变模板、Bootstrap/Material 观感、默认组件库外观。
   - 要求：有明确的视觉语言（字体搭配、网格、留白、一个克制的主色体系）、滚动叙事、数据驱动的动画（图随滚动生长/过渡）、悬停与聚焦反馈、`prefers-reduced-motion` 降级、暗/亮主题。
5. 中英双语（zh 默认）。
6. 性能：首屏 < 2 s（本地预览），数据按需加载，图用 Canvas/SVG，不引入重型图库除非必要。
7. 无障碍：键盘可达、对比度达标、图有文字替代。
8. 测试：Playwright 冒烟（各章节渲染、PWA manifest、主要交互、无控制台报错）+ 构建通过 + CI 通过。预览端口 5192，开发 5191，**不要杀 5173**。

## 3. 网站要讲的故事（章节建议，执行 Agent 可重排但不可漏内容）
1. **Hero**：PanLoom 是什么——把泛基因组图"织"成可读的东西；一个会动的图作为视觉主角（真实数据，非装饰）。
2. **问题与方法总览**：M0 图构建/检视、M1 盲区预测、M2 等位补全；一张贯穿图说明数据流。
3. **泛基因组图可视**：E. coli 18 株图、人类 C4 区域图；可缩放、点击节点看路径/等位；颜色模式切换。
4. **M2 等位补全**：留一个体 + 5 位点块评估；曲线（可见位点比例 vs 准确度）、按频率分层（常见/中频/稀有）对比 众数/最近邻/注意力 v2；稀有位点仍输最近邻要如实标出。
5. **M1 盲区预测**：HG002 GIAB 真值；混杂审计（队列规模、事件类型、邻域召回）逐步展示"我们如何发现并排除假阳性"；indel 0.834 / SNV 0.568 / 总 0.647 如实呈现，标明单样本自召回。
6. **E. coli**：区间覆盖 GBDT 0.920（注明使用构建占用）、基因块 MLP 0.954 vs 众数 0.937、Mash 对比、40 株扩展状态。
7. **诚实与审计**：失败/未部署模型（GRU、GNN、混合）、部署规则（配对 CI 不含 0、计数≥300）、泄漏检查清单、局限。
8. **复现与数据**：数据字典、命令、Actions、GBZ 仅在 Actions 的说明、AI 使用声明、版本/CHANGELOG、仓库链接。

每个数字必须来自 `results/` 或 `web/public/` 的 JSON，不得手写。

## 4. 需要提供给执行 Agent 的材料
| 类别 | 路径 | 用途 |
|---|---|---|
| 数据 | `web/public/*.json`、`results/models/*.json`（含 human_m2_attention_v2、human_m2_audit、human_m1_hg002_clean、ecoli_* ）、`results/human/`、`results/ecoli/` | 全部图表与数字来源 |
| 文档 | `docs/plan-v2.md`（权威）、`model-card-m1.md`、`model-card-m2.md`、`evaluation.md`、`ecoli.md`、`data-dictionary.md`、`audit-2026-12-02.md`、`CHANGELOG.md` | 叙事与措辞，诚实表述的依据 |
| 规格（只读科学部分） | `E:\生物信息学\新选题\项目P_PanLoom泛基因组图_规格.md` | 仅取科学目标，忽略其中 UI 条款 |
| 现状 | 旧 `web/` 代码 | 仅用于识别可复用的数据加载逻辑，UI 不复用 |
| 部署 | `.github/workflows/pages.yml`、`ci.yml` | 调整构建与测试步骤 |
| 设计调研（执行 Agent 自行完成） | 见 §5 | 形成设计决策 |

## 5. 设计调研指令（让 Agent 自己做）
- 在 GitHub 搜索并阅读 star 高的前端设计类 skill/规范（关键词：frontend-design、design system、awesome-design-md、ui-ux-pro-max、Anthropic frontend-design skill、shadcn 设计原则、motion/animation guidelines），摘取可执行规则，写入 `docs/ui-design-notes.md`（附来源链接，≤1 页）。
- 打开 5–8 个真实同类网站学习（科学可视化/数据叙事/高端产品页）：如 Our World in Data、The Pudding、Distill.pub、Stripe Press、Nextstrain、HPRC 官网（领域对照）、UCSC Genome Browser（反例）。不选 Linear/Vercel 这类深色仪表盘风。用浏览器截图并在 notes 中写出"借鉴点/避免点"。
- **与另一个项目拉开差距**：不得查看、引用或模仿 `landfall`；参考站点不要选"深色科技风仪表盘 / 终端黑底荧光色 / 地图地形风"这一类。PanLoom 的视觉身份由自身主题推出：**织机（loom）**——经线与纬线、线束交汇、织物纹理、编织/展开的动效。
  - 方向：暖色纸感或亚麻底的**编辑式（editorial）排版**，大号衬线标题 + 等宽小字做标注；线条细而克制；主色取一种染料色（如靛蓝/茜红/赭石三选一，不用紫），配一个高亮线色。
  - 图形语言：所有图都用"线"作基本元素（路径=纱线，变异=结/断点，补全=补线），统一线宽、统一动效（线被拉出、穿梭、收紧）。
  - 备选参考类型（改选）：编辑式数据叙事与印刷美学——The Pudding、Pentagram 作品页、Kinfolk/Cereal 式排版、Are.na、Bartosz Ciechanowski 的交互文章、Stripe Press、Notion 手绘/纸感站、Nextstrain；避免 Linear/Vercel 式深色极简与仪表盘。
  - 验收加一条：把成品首屏与章节截图列出，自查"与 landfall 无共同视觉元素"（只自查配色/字体/布局类型，不读其代码）。
- 先出**设计决策**（字体、色板、网格、动效原则、图表风格），再写代码。

## 6. 交付与验收
- 目录：`web/` 重新构建；`docs/ui-design-notes.md`；`docs/usage.md` 更新为"网站浏览指引"（无工作台描述）；CHANGELOG 记一条。
- 验收清单：①无任何旧 UI 残留 ②8 个章节齐全且数字来自 JSON ③PWA 可安装、离线可开 ④Playwright 通过 ⑤CI 与 Pages 绿 ⑥桌面+手机截图各章节附在 `docs/screens/` ⑦中英切换 ⑧reduced-motion 正常。
- 提交：分小提交，pull --rebase 后推送，不强推；发布 v1.1.0 前先本地 `npm run build && npx playwright test` 全绿。

## 7. 执行方式
- 由主 Agent 派发给 grok 4.6 high（`cursor-grok-4.6-high`）；分三阶段：①调研与设计决策（交主 Agent 过目）②清理与骨架+PWA ③章节逐个实现+测试+部署。每阶段回报要点，不贴大段代码。
