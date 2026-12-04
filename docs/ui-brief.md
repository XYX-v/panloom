# PanLoom v1.4.0 — 按真工作台标准，不是按作业步骤

用户明确：可以不按规格；现在壳像工作台，内容太少，用户干不了活。对照的是 **Nextstrain Auspice**、**Sequence Tube Map**、**JBrowse 2** 的内容密度与交互，不是再加一条任务条。

作业 C4 六步保留为可收起的「案例」条，**不再是产品身份**。产品身份是：打开就能搜、筛、跟路径、对照、导出。

## 0. 现状为什么假

| 真工作台 | PanLoom v1.3.1 |
|---|---|
| Nextstrain：搜样本、ColorBy、多条件 filter、图+多样性面板联动、URL 即会话、图例可点 | 左栏一堆 pill；filter 只能打节点 id；无悬停卡片；URL 只有 region/method/mask |
| Tube Map：区段跳转 `chr:start-end` / `node:id`；悬停整条单倍型；双击当参考 | 图画色块；选了单倍型才画两条折线；无悬停跟路径 |
| JBrowse：搜索基因/位点；轨道栈；可排序特征表；会话 URL | 矩阵只给 **12（C4 demo）或 slice(0,16)**；等位 JSON 里其实有 **464** 条；MHC-II 79 列被切到 40 |
| 详情栏：点谁看谁（tip / gene / 位点） | 右栏几行字，邻居不可点，序列 preview 在 JSON 里却不展示 |

C4 `alleles.json`：**464 haplotypes × 7 bubbles**。C4 窗口图：**35 节点 / 47 边**，节点带 `preview` 序列。这些数据已经在 `web/public`，界面故意藏了。

## 1. 对照后必须加上的能力（没有就不算做完）

### A. 搜索并跳转（JBrowse + Tube Map）

顶栏中央搜索框，`/` 聚焦。可解析：

- 节点 id：`s349695`
- 单倍型：`HG002#1`、`HG002`
- 基因：`C4A`、`STK19`（来自 `regions/<id>.genes.json`）
- 位点：`chr6:31991051`、`31991051`、`GRCh38#0#chr6:31991051`

下拉最多 12 条结果，Enter 跳到第一条。跳节点则选中+缩放到 node；跳单倍型则选为 hap1 并高亮路径；跳基因则选中其 backbone 第一个节点并 ColorBy gene。`data-surface="search"`。

### B. 把 464 条单倍型拿出来（不是 12/16）

- **禁止** `slice(0, 16)` / C4 只用 `api/demo/completion.json` 的 12 人。
- 矩阵宇宙 = `regions/<id>.alleles.json`（C4 464×7，MHC-II 464×79，KIR 464×40…）。
- 预测/遮蔽：若 `m2.json` 或 demo 有同 id 行则 overlay；没有则用现有 `predictRow` / `maskPattern`。
- 底栏矩阵 **虚拟滚动**：只渲染可见 ~24 行 + 缓冲；横向可滚全部气泡列。表头 sticky。
- 过滤输入：按 haplotype id 子串。计数显示 `显示 24 / 464`。
- 排序：id / 缺失数 / 与当前 hap 的差异数。
- C4 demo 的 12 人不再是唯一数据源；可在 hap 过滤里预置 `HG002` 当快捷芯片。

### C. 悬停即工作（Tube Map + Nextstrain）

- 图画：未拖动时 pointermove 命中节点 → 浮动卡片（id、长度、基因、occupancy、是否 backbone、bubble）。`data-surface="graph-tip"`。
- 悬停矩阵行（未点击）→ 图上临时高亮该路径（比选中淡）。移开恢复。
- 悬停矩阵列 / 气泡轨道 → 图上临时高亮该 bubble 成员。
- 点击行为保持 v1.3.1：点节点联动列；点行选 hap / hap2。

### D. 图布局：色块 / 管道（Tube Map）

工具行增加 `Blocks | Tubes`。`data-layout`。

- Blocks = 现在。
- Tubes = 沿节点中线画选中（及 hover）单倍型的圆角色带；节点画成圆角槽。未选中时默认画缺失最少的 8 条浅色带（可关）。双击一条 hap（矩阵行或色带）把它设为参考（hap1），第二条为对照。

### E. 轨道栈（JBrowse）

图画布下方，从上到下：

1. **基因轨道**：`genes.json` 按 `start/end` 画块，点基因 = 搜索跳转。`data-surface="gene-track"`。
2. **多样性轨道**（Nextstrain entropy）：每列气泡算观测等位熵或缺失率，柱高编码，点柱 = 选该气泡。`data-surface="div-track"`。
3. 现有气泡编号轨道。
4. **可点 minimap**：点击/拖框跳视窗，不能只是装饰。

### F. 详情栏按选中对象换页（Nextstrain tip card）

三种 inspector，`data-inspect="node|hap|gene"`：

- **节点**：id、length、so–so+len、backbone、occupancy、preview 序列（等宽可复制）、入/出邻居 **可点击跳转**、所属基因、所属 bubble、复制 id。
- **单倍型**：id、观测串、预测串、缺失数、与对照差异位点列表（可点列）。
- **基因**：symbol、区间、backbone 节点列表可点。

空态写「搜 C4A，或点图，或点矩阵一行」而不是「未选中」。

### G. 底栏四视图，可干活的表

tabs：`矩阵 | 单倍型表 | 节点表 | 对账 | 分数`

- 单倍型表：id、missing、n_diff（相对 hap1）、click 选中。可键盘 j/k。
- 节点表：id、bp、backbone、gene、occupancy。排序。点行跳图。
- 对账：保持 v1.3.1 位点列表跳转。
- 分数：保持条形。

### H. 会话 URL（Nextstrain / JBrowse）

除已有 `region method mask lang theme panel` 外，写入并读出：

`color`, `hap`, `hap2`, `node`, `bubble`, `layout=blocks|tubes`, `q`（搜索框值）, `inspect`

复制「复制视图链接」按钮。`data-surface="copy-view"`。

### I. 快捷键与帮助

| 键 | 作用 |
|---|---|
| `/` | 聚焦搜索 |
| `?` | 打开快捷键层 `data-surface="help"` |
| `1/2/3` | 总览/链/节点（已有） |
| `d` `r` | PLAY / RESET（已有） |
| `f` | 只保留选中路径（isolate），再按恢复 |
| `j` / `k` | 下一条 / 上一条方法不一致的格或对账位点 |
| `Esc` | 关帮助、关搜索下拉、清 hover |

### J. 状态栏

底最下一行等宽：`C4 · GRCh38 chr6:31,980,000–32,050,000 · 35 nodes · 47 edges · 464 hap · 7 bubbles · selected s349695 34 bp · C4A`。数字来自当前 JSON，禁止写死。

### K. 案例条降级

任务条可折叠，默认仍显示一次，但不占主身份。折叠按钮 `data-surface="case-toggle"`。六步点击逻辑保持，Playwright 旧用例不能全删，但新用例以搜索/464 行/悬停/管道/表为准。

## 2. 视觉

保持 OWID 色板与现字体（Playfair + Lato + IBM Plex Mono）。不要新做一套封面。不要紫色 SaaS。不要再加装饰卡片。密度来自 **数据与控件**，不是来自阴影。

读并运用：

- `C:\Users\XYX-v.v\AppData\Local\Temp\lf-ui-research\frontend-design-skill.md`（克制、别模板）
- 已有 `web/src/styles/{tokens,site,base}.css`

参考站（打开对照，不抄皮肤）：https://nextstrain.org/zika ； Sequence Tube Map； JBrowse 2 linear view。禁止读 `E:\生物信息学\landfall`。

## 3. 工程约束

- 只改 `e:\生物信息学\panloom`。
- 数字只来自已有 JSON。不发明 AUROC、不手改 results。
- 不杀 5173。dev 可用 5191；e2e 仍 5192 preview。
- 虚拟列表不要新依赖（不要 tanstack/react-window）。自己按 scrollTop 切窗口即可。
- 464×79 矩阵不要一次挂 3 万个 button：虚拟行 + 列可全渲染（79）或列窗口；C4 7 列全渲染。
- 中英文字典同步。
- vitest：搜索解析、hap 统计、熵/缺失率。
- Playwright 必须覆盖：
  1. 搜索 `C4A` 或 `s349695` 后 `data-selected` 有值
  2. 矩阵行数属性 `data-hap-total` ≥ 100（C4）
  3. 过滤 `HG002` 后仍能点两行对照
  4. 悬停画布后 `data-surface=graph-tip` 出现
  5. 切 Tubes 后 `data-layout=tubes`
  6. 节点表点一行跳图
  7. URL 含 `hap=`
  8. 旧：点节点、点斜线格、观测/补全、导出仍过
- `CHANGELOG` 写 1.4.0。commit + push master。tag **`v1.4.0`**（不改 v1.0.0–v1.3.1）。
- 截图覆盖 `docs/screens/desktop-bench.png`、`desktop-play.png`、`mobile-bench.png`。
- 更新 `docs/ui-design-notes.md`：写清对照了三家、加了什么、464 不再裁。

## 4. 不做

- 不恢复封面长页 / Pudding 叙事站。
- 不接上传 BAM/GBZ（静态站）。
- 不编 GBZ walk；路径仍由气泡等位成员近似，状态栏可写「路径=气泡成员，非 GBZ walk」。
- 不读 landfall。
- 不 force-push。
