# 分块专家评审（v1.7.0 → v1.8.0）

作业硬条件保留：单页工作台、≥5 联动视图、URL、导出、M1/M2 诚实数字、中英亮暗、Pages。规格可破。不读 landfall。不编样本名/走法/AUROC。不承诺星数。

v1.8.0 已落地下面每块裁决。未做的写在块末。

## 1. 图布局（计算基因组）— done

**已改：** 非主干 GBZ 节点 `so` 等于已放置邻接平均 x（与 x 相同）。`backbone` 仍为 false。分叉点可按 so 对矩阵。

**诚实：** 插值不是 rGFA SO。CHM13 主干上的 so 也不是 GRCh38。

## 2. 公开 API（平台）— done

**已改：** `api/regions.json` 每区 `sv` + `gbz`。顶层 node_count 在有 walks 时用 GBZ。C4 `gbz.node_count>=1000`。`pipeline/export_regions_api.py` 从 SV json + walks.json 生成。OpenAPI 1.8.0。

**未做：** AMY1/KIR `walks: dropped_over_size`。`named_sample_paths=0`。

## 3. 失败案例（科学 QA）— done

底栏 **失败** tab。人类非 match 前 80 条；大肠杆菌 examples 带 reason。点 pos → join。`api/failures.json` 脚本拷贝。

## 4. 会话 HTML（可复现）— done

`export-session` 另写 `panloom-<region>-session.html`：url / region / graph / thread / hap / node / method / eval-m2 / 一句诚实限制。数字只出快照字段。

## 5. 参考路径（浏览器）— done

`path_names` 含 GRCh38 与 CHM13 时工具行切换 `ref=` 并重布局。没有第二条参考则禁用。

**诚实：** 矩阵位点仍是 GRCh38 pos。CHM13 布局 so 不能当成 GRCh38。

## 6. 气泡表（数据）— done

底栏 **气泡** tab：alleles bubble ids + hierarchy.json 根/嵌套。点行 join。未加新虚拟滚动依赖。

## 7. 测试 — done

vitest：插值 so；regions.json gbz。Playwright 5192：GBZ 矩阵列 `data-selected` 数字 id；失败 tab 可点；`c4.gbz.node_count>=1000`。`@axe-core/playwright` 已装，工作台无 critical。

## 8. 不做 — 保持

未换色板、未新封面、未编 AMY1/KIR 走法、未编 SAMPLE、未开 40 株关口、未编 CFH 等位。
