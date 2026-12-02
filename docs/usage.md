# 用法

公开页：https://xyx-v.github.io/panloom/

研究与教学用途。不用于临床决策。

界面是一张图，不是工作台。人类窗口仍没有单倍型走法。人类位点级 `m1_train` 打开时，`panloom train` 拟合 `type_snp`。大肠杆菌 `ecoli_m1_train` 仍关。区间覆盖关口 `ecoli_coverage_train` 打开时，数字来自 `results/models/ecoli_coverage.json`，图页着色仍是类型诊断。

## 本机看图

在 PowerShell 里逐行执行：

```
Set-Location E:\生物信息学\panloom\web
npm install
npm test
npm run dev
```

打开 `http://127.0.0.1:5191/`。不要占用 5173。阶段 F 的预览和 Playwright 用 `http://127.0.0.1:5192/`。CI 的 web 作业跑 `npx playwright test e2e/link.spec.ts`，不跑 Lighthouse。

## REST

仓库根目录：

```
Set-Location E:\生物信息学\panloom
D:\Anaconda\python.exe -m panloom serve --port 8088
```

可编辑安装（2026-12-01 在临时 venv `--system-site-packages` 实测通过：`pip install -e .`，随后 `panloom --help` 以及 serve/build/reconcile/train/export 的 `--help` 均退出 0）：

```
D:\Anaconda\python.exe -m pip install -e .
panloom serve --port 8088
```

健康检查与对账（人类窗口是 `compared`，对照 HGSVC3）：

```
curl http://127.0.0.1:8088/api/health
curl http://127.0.0.1:8088/api/regions/ecoli/reconcile
curl http://127.0.0.1:8088/api/regions/c4/reconcile
curl http://127.0.0.1:8088/api/feasibility
```

契约在 `docs/openapi.yaml`，服务也挂在 `http://127.0.0.1:8088/openapi.yaml`。返回的就是 `results/` 里的文件，不另算分数。

## CLI

| 命令 | 做什么 |
|---|---|
| `panloom serve` | REST；若已有 `web/dist` 也提供图页 |
| `panloom build` | 只打印如何重跑切开，不下载 |
| `panloom reconcile` | 重跑大肠杆菌图侧 vs minimap2 |
| `panloom train` | 人类 `m1_train` 打开时拟合位点级 M1；大肠杆菌仍是探索 |
| `make stage-e` | 大肠杆菌补强：重复分层、位点级对账、失败归因、气泡核对。不重训 GCN |
| `make stage-f` | 10 万点坐标往返、构建图页、Playwright 联动/性能/axe。预览端口 5192，不要占用 5173 |
| `panloom export --region c4 --out out\c4` | 写出 HTML、气泡 BED/CSV、子图 GFA、对账 VCF、`reproduce.sh` 和 JSON |

Windows 上 odgi / vg / minigraph / minimap2 只走 Docker，不假设本机有这些二进制。

## Docker Compose

```
Set-Location E:\生物信息学\panloom
docker compose up --build
```

图页 `http://127.0.0.1:8080/`。API `http://127.0.0.1:8081/api/health`。nginx 把 `/api/` 转到 API 容器。

2026-12-01 实测：`docker compose config` 通过；`docker compose build` 拉到 `nginx:1.27-alpine` 和 `node:22-alpine` 并构建成功（此前 Docker Hub 对 nginx 曾 401，这次没有复现）。未跑 `docker compose up`。`panloom serve --port 8099` 后 `GET /api/health` 为 ok，`GET /api/regions/c4/reconcile` 为 compared。minigraph / minimap2 仍走已经拉过的 `quay.io/biocontainers` 镜像。GBZ 整文件不进本机仓库。GitHub Actions 工作流 `gbz-walks.yml` 把文件下到 runner 临时目录，环境变量 `PANLOOM_HPRC` 指向该目录，切五个窗口后只把 `results/human/gbz_walks.json` 和 `results/human/walks/` 提交回仓库。

## 五个界面案例

1. **切开的图。** 顶栏选 C4。织床上是 SV rGFA 切片。`path_count` 为 0，没有单倍型走法。占用栏是 GBZ 窗口子图的节点计数，不涂在这张图上。
2. **气泡表。** 打开气泡栏。表可以按基因名或起点过滤，未匹配的行和图上节点变淡。可导出 CSV，或导出本窗 BED/GFA/HTML。
3. **矩阵与对照。** 矩阵行是 wave VCF 单倍型。勾选按等位聚类排序。点一行再点对照栏的加入，比较的是两行等位，不是图上的走法。
4. **对账五类。** 对账栏列出 match / graph_only / linear_only / allele_mismatch / incomparable。位点级 SNV/indel 对账已经打开人类 `m1_train`。覆盖度仍未定义，除非 `results/human/giab_highconf.json` 为 `compared`。某一窗 match 为 0 时，那句话只说明这一窗，不是覆盖度。默认着色按 wave 气泡等位频率，不是走法。
5. **导出会话。** 顶栏会话菜单导出 JSON 或 HTML。完整区段包用 `panloom export --region c4 --out out\c4`。

## GitHub Actions 大文件（本机不下）

红线 6：HPRC GBZ 和 40 株大肠杆菌装配只在 Actions runner 上下载。本机不存 GBZ，也不在本机跑这些 workflow。`PANLOOM_HPRC` / `PANLOOM_ECOLI_EXT` 是 runner 环境路径，不是仓库 Secret。推送经用户同意之后，在仓库根目录逐条执行（不要在同一行用 `&&`）：

```
gh workflow run gbz-walks.yml -f window=c4
gh workflow run ecoli-ext.yml
gh run watch
gh run download
```

`gbz-walks.yml` 先在 C4 上跑 `chunk_t` / `chunk_paths` / `gbwt_samples` 以及样本名探查，写出 `results/human/walks/c4.methods.json`；`window=all` 再切五个窗口。上传的只是小 JSON，任何输出超过 20 MB 会失败。`ecoli-ext.yml` 用 NCBI Datasets v2 拉已有 18 株加 `results/ecoli_ext/extra_accessions.json` 的 22 株，minigraph 编 40 株图，写出 `results/ecoli_ext/graph40_summary.json`，不覆盖 `results/ecoli/`。2026-12-03 已跑 `gbz-walks.yml -f window=c4`（https://github.com/XYX-v/panloom/actions/runs/46932622924）。vg version v1.64.0。`chunk_t` obtained（thread_count 384，path_count 434）；`chunk_paths` not_obtained（SAMPLE 列空）；`gbwt_samples` obtained（n_samples 231，只是队列名单）。`paths_list_metadata` 与 `gbwt_path_names` obtained：chr6 上 4 条命名路径，样本只有 HG002（n_mapped 4），contig 范围，不是 384 条 thread_i 的窗口映射。`chunk_gbwt_name` not_obtained（vg 1.64 的 `--gbwt-name` 是 `-T` 的输入 GBWT；窗口 `.vg` 没有 haplotype SAMPLE）。`find_paths_by` not_obtained（`vg find` 没有 `--paths-by`；窗口子图没有 haplotype SAMPLE）。界面仍写窗口样本名未取得，未改词典。`ecoli-ext.yml` 正在重跑，尚未写出 `graph40_summary.json`。

GBZ 走法：`PANLOOM_HPRC` 是 Actions 里的目录环境变量，不是仓库 Secret，也不把整份 GBZ 存进 git。抽到的是 `thread_i` 局部走法，不是样本名单。占用数字在 `results/human/gbz_walks.json` 和 `web/public/regions/<id>.gbz.json`。SV rGFA 的 `path_count` 仍为 0。本机若已有该文件，仍可设置 `PANLOOM_HPRC` 后运行 `pipeline/gbz_walks.py`。

GIAB 高置信 BED：HEAD 通过后由 `pipeline/giab_highconf.py` 下到 `overnight_raw/giab/`，只把五窗切片写入 `results/human/giab_highconf.json`。覆盖度关口仍关，直到另有脚本在区内标签上训练并写入 `ml_feasibility.json`。

## 不要做的事

- 不要把 wave VCF 当成独立线性变异集。
- 不要在关口关闭时训练。
- 不要把界面数字写进 README；以 `results/` 为准。
