# PanLoom 网站重做 · 执行任务书（冻结）

## 0. 一句话
做成**可操作的科学网站**（不是工作台、不是 IDE）：老师只看网站也能理解科学；同学 3 分钟能完成试用任务；另有只读 API 可供 curl/脚本使用。

## 1. 参考冻结（必须遵守）
- **交互学 5**：https://pudding.cool/2022/04/random/
  - 一进来就有事做；主按钮「开始试用 / Let’s do it」；次链「跳过，直接看结果」
  - 默认一条主叙事长页；顶部固定 3 个任务锚点，点跳到互动段
  - 每个任务结束有一句结果提示
- **视觉学 6**：https://ourworldindata.org/explorers
  - 整体感觉：干净学术站、大留白、白底、深蓝强调、衬线大标题 + 无衬线正文
  - 按钮：实心深蓝主按钮、文字次链、克制圆角；不要紫渐变、不要 SaaS 卡片墙、不要 Bootstrap/Material 味
  - 图表区清晰、图注完整；目录/入口用轻量预览，不要厚阴影卡片堆
- **禁止**：查看/模仿 `E:\生物信息学\landfall`；深色科技仪表盘；工作台/侧栏停靠/多窗口 IDE

## 2. 推倒范围
- 删除旧 `web/src/ui/*`、旧 UI 文案与 e2e、文档中工作台/面板描述。规格里 UI 条款作废。
- **保留** `pipeline/`、`results/`、`web/public` 数据 JSON、与 UI 无关的数据加载/类型逻辑、CI/Pages 流程。
- 不碰 landfall；不强推；不动 v1.0.0。预览 5192 / 开发 5191；**不要杀 5173**。

## 3. 信息架构
1. **Hero**：PanLoom 是什么 + 会动的真实数据图主角 + 双 CTA（开始试用 / 跳过看结果）
2. **3 分钟试用路径**（固定导航锚点）
   - 任务 A 看图：缩放/点选节点或气泡，看分叉汇合与详情
   - 任务 B 做补全：选个体 + 遮蔽比例滑块；观测格/预测格区分；切换 众数/最近邻/注意力v2；曲线与分层分数联动
   - 任务 C 看审计：切换「含/不含队列频率」或 indel/SNV 分层，分数同步变，标明局限
3. **方法总览**（数据流一图）
4. **M2 / M1 / E. coli** 结果章节（数字全来自 JSON）
5. **诚实与审计**（未部署模型、部署规则、泄漏检查）
6. **复现与数据** + **API** 说明
7. 子页可有：`/reproduce`、`/api`（或页内折叠）；中英；亮/暗；`prefers-reduced-motion`

## 4. 用户可使用的功能（必做）
浏览器内：
- 图探索、M2 补全交互、M1 审计切换
- 导出：当前图 PNG/SVG、补全结果 CSV、复制复现命令
- PWA：可安装、主要页面与 demo 数据离线可读

只读 API（静态，GitHub/Gitee Pages 可部署）：
- `web/public/api/` JSON，例如：
  - `regions.json`、`models/m1.json`、`models/m2.json`
  - `demo/completion.json`（或按个体预计算表）
  - `openapi.yaml`
- README / 站内 API 页给出实测 `curl` 示例
- 可选最小 CLI：`panloom eval-m2` / `panloom export-demo`（包现有 pipeline，不新开服务端）

**禁止**：用户上传重数据后服务端构图/训练；登录/数据库；常驻后端。

## 5. 数字与诚实
全部数字来自 `results/` 或 `web/public/` JSON。稀有位点仍输 NN、M1 单样本自召回、E. coli 覆盖用构建占用等局限必须写明。

## 6. 设计调研交付
阶段 1 写出 `docs/ui-design-notes.md`（≤2 页）：字体、色板（对齐 OWID 深蓝/白/黄点缀可换染料感但保持学术干净）、网格、按钮规格、动效原则、3 任务线框；附 5/6 借鉴点。等确认后再写大段 UI（若本任务书已冻结参考，阶段 1 可缩短为 notes + 立即进入阶段 2）。

## 7. 验收
①无旧 UI/工作台残留 ②主叙事 + 3 任务可用 ③静态 OpenAPI + curl 通 ④PWA 可装 ⑤中英+reduced-motion ⑥Playwright+CI+Pages 绿 ⑦`docs/screens/` 桌面/手机截图 ⑧CHANGELOG；发版前全绿，建议 tag `v1.1.0`（不改动 v1.0.0）

## 8. 执行
grok 4.6 high；分阶段：①notes ②清旧+骨架+PWA+api 目录 ③三任务+章节+测试+推送。每阶段回报要点。旧 UI 已有或先建 `legacy-ui` 分支备份。
