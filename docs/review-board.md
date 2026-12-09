# 分块专家评审（v1.8.0 → v1.9.0）

作业硬条件保留：单页工作台、≥5 联动视图、URL、导出、M1/M2 诚实数字、中英亮暗、Pages。规格可破。不读 landfall。不编样本名/走法/AUROC。不承诺星数。

v1.9.0 已落地下面每块裁决。未做的写在块末。

## 1. 产品经理 — done

工作台能交作业：五类对账、导出会话带 BED/GFA/VCF/`reproduce.sh`、详情栏 M1 有则显示、状态栏许可与免责。

## 2. 信息架构 — done

底状态条 `data-surface=status` 可见 `v1.9.0`、MIT、`不能用于临床` / `not for clinical use`。无新封面。`/data` 仍是 API 预览。

## 3. 视觉系统 — done

工作台词标、控件、表用 `--font-text` / `--font-mono`。Playfair 只留文章页。OWID 色板未换。对账五类有 `data-cat` 与短标签。

## 4. 对账科学 — done

五类按钮都在。计数来自 `reconcile.totals`。点类过滤底栏；点 pos 走 join。`reason` 有则显示。C4 listed records 仍截断，allele_mismatch / incomparable 可能 totals>0 而 listed=0，空态写明。

## 5. 会话产物 — done

浏览器 `export-session` 下载 HTML/JSON/CSV/BED/GFA/VCF-like/`reproduce.sh`。GFA 不编 P；无走法不写 SAMPLE。VCF 声明不是基因型 VCF。

## 6. 详情栏 — done

节点：重叠基因、M1（缺则「本节点无预计算分数」）、非主干 interpolated so。单倍型：hap2 对照 id。人类区没有 `regions/<id>.m1.json`，不编分数。

## 7. 矩阵 — done

含补全下预测格 `data-predicted=1` 加点斜纹。观测格无该属性。矩阵行仍不是 GBZ 路径。

## 8. 轨道 — done

基因 / 多样性 / 气泡轨道保持 `data-surface`，默认可见可点。

## 9. 空态 / 加载 / 错误 — done

画布、矩阵、详情、底表：Loading、中英 fetch 失败、空态「搜 C4A…」或诚实无数据。

## 10. 失败案例 — done

失败 tab `n=…`。人类非 match 用 `api/failures.json` 80 条。不编 reason。

## 11. 测试 — done

Vitest：export GFA/BED/VCF/sh，五类常量，无 AUROC、无 SAMPLE。Playwright 5192：五类按钮、基因轨道、imputed `data-predicted`、状态条 not clinical、失败 n≥30。未改 5173。

## 12. API 文档 — done

`web/public/api/openapi.yaml` 与生成器 `panloom/static_api.py` 为 1.9.0。`docs/openapi.yaml` 版本同步。

## 13. 不做 — 保持

未编 AMY1/KIR 走法、未编 SAMPLE、未开 40 株 n_neg 关口（仍 277）、未编 CFH wave 等位。未写论文、未填可用性试验。未把 GBZ thread 当样本。未把 CHM13 so 当 GRCh38。
