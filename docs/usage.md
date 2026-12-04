# 用法

公开页：https://xyx-v.github.io/panloom/

研究与教学用途。不用于临床决策。

网站是多页，不是同一页五个锚点。封面 `/` 几乎全屏：小字、大标题、一段说明、主按钮「开始试用」、次链「跳过，直接看结果」。没有「看图 做补全 看审计 结果 数据」横排。开始试用进入 `/look`（任务 1/3）；跳过进入 `/results`。试用顶栏只有进度和跳过。结果页 `/results` 与数据页 `/data` 才有完整站点导航（真链）。每个任务是 Explorer（左控件 + 右大图 + 图注下载）。筛选可写进 URL：`?region=&method=&mask=&lang=&theme=`。数字全部来自 `results/` 与 `web/public` JSON。

## 本机看网站

在 PowerShell 里逐行执行：

```
Set-Location E:\生物信息学\panloom\web
npm install
npm test
npm run dev
```

打开 `http://127.0.0.1:5191/`。深链如 `/look` `/impute` `/audit` `/results` `/data`。不要占用 5173。预览和 Playwright 用 `http://127.0.0.1:5192/`。CI 的 web 作业跑 `npx playwright test`。GitHub Pages 构建复制 `index.html` 为 `404.html`，刷新深链不会 404。

## 试用路径

1. **封面** `/`。开始试用 → `/look`。跳过 → `/results`。
2. **看图** `/look`（任务 1/3）。区段切 C4 / MHC class II / AMY1 / LPA / KIR / E. coli。着色：主干、长度、基因、对账、盲区、补全置信、占用（无数据的控件会关掉并写原因）。滚轮缩放、拖移、点选节点。E. coli 必须能看见 occupancy 循环。导出 PNG/SVG。完成条件：点过节点。下一步进 `/impute`。这一步不能撤销，可跳过看结果。
3. **做补全** `/impute`（任务 2/3）。区段、个体、遮蔽 5/20/50%、众数 / 最近邻 / 注意力 v2。实心格是观测，斜线格是预测，错的是茜红。曲线当前方法加粗、当前遮蔽打黄点。稀有位点输给最近邻用警示色写出。导出 CSV，复制 `python -m panloom eval-m2`。完成条件：改过方法或遮蔽。下一步进 `/audit`。
4. **看审计** `/audit`（任务 3/3）。队列频率三条（含频率 GBDT / 去掉频率 / type_snp）或 indel / SNV / 合池。条形和数字一起动。局限写在图注。HG002 是单样本自召回。完成条件：切过审计轴。下一步进 `/results`。
5. **结果** `/results`。顶栏出现完整导航。左侧选图：M2 合池与分层、M1 HG002、E. coli 覆盖/基因块/Mash、未部署 GRU/GNN/hybrid/Mash。
6. **数据** `/data`。点开 `regions.json`、`models/m1.json`、`models/m2.json`、`demo/completion.json`、`openapi.yaml` 看 JSON 预览，复制 Pages 或本机 curl。

## 静态只读 API

不启服务也能 curl（Pages 或本机 5191/5192）：

```
curl -s https://xyx-v.github.io/panloom/api/regions.json
curl -s https://xyx-v.github.io/panloom/api/models/m1.json
curl -s https://xyx-v.github.io/panloom/api/models/m2.json
curl -s https://xyx-v.github.io/panloom/api/demo/completion.json
curl -s https://xyx-v.github.io/panloom/api/openapi.yaml
```

本机：

```
curl -s http://127.0.0.1:5191/api/models/m2.json
```

契约在 `web/public/api/openapi.yaml`。这些文件由 `python -m panloom export-demo` 从 `results/` 与 `web/public` 写出，不另算分数。

## 可选本地 REST（旧）

仓库根目录：

```
Set-Location E:\生物信息学\panloom
python -m panloom serve --port 8088
```

```
curl http://127.0.0.1:8088/api/health
curl http://127.0.0.1:8088/api/regions/c4/reconcile
```

旧契约在 `docs/openapi.yaml`。

## CLI

| 命令 | 做什么 |
|---|---|
| `panloom eval-m2` | 打印已发表的 human M2 attention_v2 分数 |
| `panloom export-demo` | 写出 `web/public/api/` 静态 JSON |
| `panloom serve` | 旧 REST；若已有 `web/dist` 也提供图页 |
| `panloom build` | 只打印如何重跑切开，不下载 |
| `panloom reconcile` | 重跑大肠杆菌图侧 vs minimap2 |
| `panloom train` | 人类 `m1_train` 打开时拟合位点级 M1；大肠杆菌仍是探索 |
| `panloom export --region c4 --out out\c4` | 写出 HTML、气泡 BED/CSV、子图 GFA、对账 VCF、`reproduce.sh` 和 JSON |

Windows 上 odgi / vg / minigraph / minimap2 只走 Docker。不要上传重数据做服务端训练。

## Docker Compose

```
Set-Location E:\生物信息学\panloom
docker compose up --build
```

图页 `http://127.0.0.1:8080/`。

## 局限（必须读）

- 稀有位点注意力 v2 仍低于最近邻，数字见 `human_m2_attention_v2.json`。
- M1 是 HG002 GIAB 自召回，不是群体覆盖度。
- E. coli 区间覆盖使用构建占用。
- GBZ 实体只在 Actions runner 上，不进仓库。
