# 分块专家评审（v1.6.0 → v1.7.0）

作业硬条件保留：单页工作台、≥5 联动视图、URL、导出、M1/M2 诚实数字、中英亮暗、Pages。规格可破。不读 landfall。不编样本名/走法/AUROC。不承诺星数。

v1.7.0 已落地下面每块裁决。未做的写在块末。

## 1. 图 / 矩阵（基因组）— P0 — done

**现状（1.6）：** GBZ 节点 id 是整数；矩阵等位和气泡成员是 SV `sNNNN`。点矩阵行去亮 GBZ 路径是错的。基因着色用 `gene.backbone` 的 SV id，GBZ 上全空。

**已改：**
- 两个公民：`thread_i` 走图；`HG002#1` 走矩阵。GBZ 上不再把矩阵行画成路径（`pathOf` 不回退到气泡成员）。
- 坐标联结：`site.pos` / `gene.start-end` / 对账 `pos` ↔ 主干节点 `so`（layout 把主干累计长度写成 so，origin=窗口 start）。点矩阵列或基因 → 选中覆盖该 pos 的 GBZ 节点并缩放到 node。点 GBZ 节点 → 高亮 pos 落在 [so, so+length) 的矩阵列。
- Gene ColorBy 在 GBZ 上按坐标重叠着色，不用 SV backbone id。
- 状态栏：`threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped`。`data-join=pos`、`data-thread`、`data-hap` 分开。

**未做：** 非主干 GBZ 节点 `so=null`，点它们不会高亮矩阵列。SAMPLE 仍未映射。

## 2. 复杂区 MHC-II（性能）— P0 — done

**已改：** 打开 `region=mhc-ii` 的 GBZ 显示 `node_count>=1000`（20729）。点 thread 加载 `mhc-ii.walks.paths.json` 且 `data-pathcount>=1`。边数>4000 时总览抽稀边，选中后再画邻接。`Math.max(...20k)` 改为循环，避免栈溢出。

**未做：** AMY1/KIR 走法仍是 `dropped_over_size`，未编路径。MHC-II 的 `paths_asset` 仍是 3.7 MB，第一次解 blob 会顿一下。

## 3. 矩阵（群体遗传）— P0 — done

- 行可按与当前 hap 的 Hamming（抽样最多 64 列）聚类排序，开关 Cluster。
- 位点矩阵保持 464 行；虚拟滚动仍在。
- 补全仍是浏览器众数/NN + 预计算气泡 M2；没有 per-site attention 格子。

## 4. 缩放（可视化）— P1 — done

四级：`overview / chain / bubble / node`。bubble 级：有 `regions/<id>.hierarchy.json` 时聚焦嵌套气泡成员（SV）；GBZ 图 bubble 级 = 缩放到选中节点 ± 邻域（与 chain 相同）。PLAY 走四级。1/2/3 仍是总览/链/节点，4 是气泡，帮助层已写。

## 5. 导出 / 会话（平台）— P1 — done

工作台「导出会话」`data-surface=export-session`：JSON（region, graph, thread, hap, hap2, node, method, mask, url）+ 已有 PNG/CSV/eval-m2。没有假 GFA 走法文件。

## 6. 死代码（工程）— P1 — done

已删 `Hero.tsx` `CoverField.tsx` `Chapter.tsx` `TaskA.tsx` `TaskB.tsx` `TaskC.tsx` `Results.tsx` `content/chapters.ts`。保留 `Explorer.tsx` 的 Field/Pills、`Data.tsx`。

## 7. 科学诚实（统计/模型）— 保持

稀有位点输 NN、M1 自召回、40 株 n_neg 277、AMY1/KIR walks dropped：保持可见。CFH 无 wave 矩阵保持 not_obtained。未发明 AUROC / 样本名 / 走法。

## 8. 设计 — 保持

未换色板。未新封面。Wow = MHC-II 能走 + 点位点图跟着动（pos 联结）。
