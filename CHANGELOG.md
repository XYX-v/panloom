# Changelog

## 0.1.0

- 五个公开窗口从本地 SV rGFA 切开，图画在一张图页上。
- 大肠杆菌五株：基因名与图节点核心/壳/云，minimap2 对照 K-12 的独立线性对账。
- 三项文献对照写在 `results/reproduce.json`。
- 人类窗口没有走法，对账 `not_compared`。训练关口关闭。
- 本地 REST（`docs/openapi.yaml`）、`panloom` CLI、`docker compose up`。
- 大肠杆菌 M1/M2 作为探索任务写出指标；负类低于 300，人类关口关闭。判定见 `docs/acceptance.md`。
