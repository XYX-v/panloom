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

人类五个窗口有两套对账。SV 尺度对照 HGSVC3 插入/缺失，`match` 仍为 0，留在 `results/human/hgsvc3_overlap.json`。位点级对照 HGSVC3 SNV/indel：图侧是同一张 Minigraph-Cactus 图的 wave 位点，不是独立短读长集。完整合池在 `results/human/hgsvc3_snv.json`，分层在 `results/human/reconcile_strata.json`。各窗公开 `reconcile.json` 的 `status` 是 `compared`，条数可能截断。界面点一类会列出位点。

大肠杆菌的线性侧是 minimap2 把非参考株染色体对照 K-12，图侧是同一株的 minigraph `--call` BED（丢掉走参考路径的行）。单碱基替换不进对账。产物在 `results/ecoli/reconcile.json`。这不是人类窗口的对账。大肠杆菌 `ecoli_m1_train` 仍关。
