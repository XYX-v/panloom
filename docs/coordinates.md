# 坐标

公开窗口写在 `config/regions.yaml` 里，是 1-based 闭区间。rGFA 的 SO 是 0-based。切开时，一个 rank-0 片段与窗口相交，当且仅当 `[SO, SO+length)` 与 `[start-1, end)` 相交。

参考骨架上的一个碱基：

- 1-based 位置 `P` 对应 SO `P-1`
- 落在骨架节点 `n` 上时，节点内偏移是 `(P-1) - n.SO`
- 反过来：`n.SO + offset + 1` 得到 1-based 位置

往返由 `pipeline/coordinates.py` 和 `web/src/model/coordinates.ts` 实现。不在骨架上的节点没有参考坐标，不编一个。五个公开窗口上 10 万个随机参考碱基的往返写入 `results/coordinates_roundtrip.json`：未映射不算不一致，只有映回去位置不对才算 mismatch。

SV rGFA 切开没有 P/W 走法，所以这张图没有“任意路径坐标”。GBZ 窗口另有 packed 走法，节点是 GBZ id，和 SV 节点不是同一套编号。基因外显子用的是 GENCODE 在 GRCh38 上的区间，再交到碰到的骨架节点。
