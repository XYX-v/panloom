# 用法

研究与教学用途。不用于临床决策。

界面是一张图，不是工作台。人类窗口仍没有单倍型走法。训练关口关着时，`panloom train` 会退出，不会拟合。

## 本机看图

在 PowerShell 里逐行执行：

```
Set-Location E:\生物信息学\panloom\web
npm install
npm test
npm run dev
```

打开 `http://127.0.0.1:5191/`。不要占用 5173。

## REST

仓库根目录：

```
Set-Location E:\生物信息学\panloom
D:\Anaconda\python.exe -m panloom serve --port 8088
```

可编辑安装：

```
D:\Anaconda\python.exe -m pip install -e .
panloom serve --port 8088
```

健康检查与对账（人类窗口仍是 `not_compared`）：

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
| `panloom train` | 人类关口关闭时改跑大肠杆菌 M1/M2；`make train` 相同 |
| `panloom export --region ecoli --out out\ecoli` | 复制该区 `results/` 下的 JSON |

Windows 上 odgi / vg / minigraph / minimap2 只走 Docker，不假设本机有这些二进制。

## Docker Compose

```
Set-Location E:\生物信息学\panloom
docker compose up --build
```

图页 `http://127.0.0.1:8080/`。API `http://127.0.0.1:8081/api/health`。nginx 把 `/api/` 转到 API 容器。

本机构建时 Docker Hub 对 `nginx:1.27-alpine` 返回了 401。能拉官方镜像时再用 compose；拉不到时用上一节的 `panloom serve`。minigraph / minimap2 仍走已经拉过的 `quay.io/biocontainers` 镜像。

## 不要做的事

- 不要把 wave VCF 当成独立线性变异集。
- 不要在关口关闭时训练。
- 不要把界面数字写进 README；以 `results/` 为准。
