# 对账

比较的是两份已经标准化的等位，不是两份原始 VCF。类别：

| 类别 | 含义 |
|---|---|
| match | 同一参考位置、同一 REF/ALT |
| graph_only | 只有图这一侧有这条等位 |
| linear_only | 只有线性这一侧有这条等位 |
| allele_mismatch | 位置交上了，碱基不同 |
| incomparable | 符号等位（例如 `<DEL>`）或缺失的 REF/ALT |

等长替换先拆成单碱基。插入和缺失先去掉两端相同的碱基，再在参考上向左滑到不能再滑。合成例子在 `pipeline/test_reconcile.py`。

仓库里还没有独立的线性变异集。同一张 Minigraph-Cactus 图派生的 wave VCF 不拿来当线性结果。每个已切开窗口的 `results/<id>/reconcile.json` 里 `status` 是 `not_compared`，记录为空。界面上五类都显示 0，点一类不会列出位点。
