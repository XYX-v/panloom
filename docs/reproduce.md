# 复现已有分析

课堂第二步。脚本是 `pipeline/reproduce.py`。数字以 `results/reproduce.json` 为准，图在 `results/reproduce/`。界面上的「文献」页读同一份公开切片。

发表过的整数冻在 `config/literature.json`，带着 DOI。本仓库测得的整数只从 `results/` 读。GBZ 走法的名字是 `thread_i`，SAMPLE 未映射，所以 C4 不写拷贝数。

重跑：

```
python pipeline/reproduce.py
```

## 对照表

| 项 | 本仓库 | 文献 | 差异 |
|---|---|---|---|
| 大肠杆菌核心 / 泛基因组 | 18 株，基因名核心与泛基因组见 `results/ecoli/pangenome.json` | Touchon 等 2009：20 株直系同源，核心 1976，泛 17838。DOI `10.1371/journal.pgen.1000344` | 方法不同。未聚类，核心和泛基因组都会偏大。株数仍少于文献。 |
| stx2A | 18 株里 Sakai 的 GFF 有基因名 stx2A，K-12 没有 | Hayashi 等 2001：Sakai 编码志贺毒素，实验室 K-12 没有。DOI `10.1093/dnares/8.1.11` | 一致。 |
| C4 / RCCX | GENCODE 切片含 STK19、C4A、CYP21A1P、TNXA、STK19B、C4B、CYP21A2、TNXB；切出的图有嵌套气泡 | Yang 等 1999 定义 RCCX 模块；Bánlaki 等 2021 给出双模块顺序。DOI `10.1074/jbc.274.17.12147`、`10.3389/fendo.2021.709758` | 参考基因内容一致。GBZ 走法未映射到样本，不算单倍型拷贝数，也不对照人群模块频率。 |

图：

- `results/reproduce/ecoli-core.svg`
- `results/reproduce/stx2a.svg`
- `results/reproduce/c4-rccx.svg`
