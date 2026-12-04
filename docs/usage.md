# 用法

公开页：https://xyx-v.github.io/panloom/

研究与教学用途。不用于临床决策。

网站是一条主叙事长页，不是工作台。顶部三个锚点：看图、做补全、看审计。主按钮开始试用，次链跳过看结果。数字全部来自 `results/` 与 `web/public` JSON。

## 本机看网站

在 PowerShell 里逐行执行：

```
Set-Location E:\生物信息学\panloom\web
npm install
npm test
npm run dev
```

打开 `http://127.0.0.1:5191/`。不要占用 5173。预览和 Playwright 用 `http://127.0.0.1:5192/`。CI 的 web 作业跑 `npx playwright test`。

## 试用路径

1. **看图。** 滚轮缩放、拖动画布、点选 C4 节点。分叉与汇合是图结构。可导出当前图 PNG/SVG。
2. **做补全。** 选个体、拖遮蔽比例、切换众数 / 最近邻 / 注意力 v2。实心格是观测，斜线格是预测。曲线与分层分数来自 `api/demo/completion.json`。可导出 CSV，复制 `python -m panloom eval-m2`。
3. **看审计。** 切换含/不含队列频率，或 indel/SNV。AUROC 同步变。HG002 是单样本自召回；去掉频率后图侧模型不再超过类型基线。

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
