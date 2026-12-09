# 用法

公开页：https://xyx-v.github.io/panloom/

研究与教学用途。不用于临床决策。

## 30 秒试用

打开 [工作台](https://xyx-v.github.io/panloom/)。默认是 C4 窗口、占用着色的 GBZ 图。按 `/` 搜 `C4A` 或一条 thread。点矩阵两行做对照。导出 PNG。

图上的 GBZ 走法是 `thread_i`，不是样本名。矩阵仍是 wave VCF 的 464 条单倍型。首页 `/` 是全屏工作台，没有封面。数字来自 `results/` 与 `web/public` JSON。`/look` `/impute` `/audit` `/results` 会重定向进工作台；`/data` 仍是 API 预览页。筛选可写进 URL：`?region=&method=&mask=&lang=&theme=&panel=`。

## 本机看网站

在 PowerShell 里逐行执行：

```
Set-Location E:\生物信息学\panloom\web
npm install
npm test
npm run dev
```

打开 `http://127.0.0.1:5191/`。深链 `/look` `/impute` `/audit` `/results` 会进工作台；`/data` 仍是 API 页。不要占用 5173。预览和 Playwright 用 `http://127.0.0.1:5192/`。CI 的 web 作业跑 `npx playwright test`。GitHub Pages 构建复制 `index.html` 为 `404.html`，刷新深链不会 404。

## 工作台

1. **工作台** `/`。顶栏下任务条走 C4 案例：看分叉 → 联动矩阵 → 对照两条单倍型 → 点格补全 → 对账 → 导出。左栏：区段、Color By、Filter、总览/链/节点、M2 方法与遮蔽 5/20/50%、仅观测/含补全、M1 审计轴、结果图、Download。图工具条在画布上方。主图可滚轮缩放、拖移、点选；点节点联动右栏、矩阵列和图下气泡轨道。点矩阵行只亮该单倍型路径，再点第二行双色对照。点斜线格补全。对账类别列出位点并可跳回图。PLAY 每 1.5 秒走 C4 总览→链→节点；RESET 停并回总览。快捷键：1/2/3 级别，D 播放，R 复位。
2. **深链** `/look` `/impute` `/audit` `/results` 打开对应左栏状态（看图 / 补全 / 审计 / 结果）。
3. **数据** `/data`。点开 `regions.json`、`models/m1.json`、`models/m2.json`、`demo/completion.json`、`openapi.yaml` 看 JSON 预览，复制 Pages 或本机 curl。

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
