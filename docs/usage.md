# 用法

公开页：https://xyx-v.github.io/panloom/

研究与教学用途。不用于临床决策。

## 打开就能用

打开 [工作台](https://xyx-v.github.io/panloom/)。第一次访问会弹出导览，大约一分钟，可随时跳过。右上角问号可以重看。地址加上 `?guide=1` 也会打开导览。

默认区段是 C4。首页就是工作台。`/look` `/impute` `/audit` `/results` 会进入对应任务；`/data` 是 API 预览页。当前画面可以写进地址，例如 `?region=mhc-ii`、`?graph=sv`。分享按钮复制的就是这条链接。

图上的 GBZ 走法是 `thread_i`，不是样本名。矩阵行是 wave VCF 的 464 条单倍型。数字来自 `results/` 与 `web/public` 里的 JSON。

## 工作台怎么用

1. **选区段。** 点顶栏区段名。可选 C4、MHC-II、AMY1、LPA、KIR、CFH，以及大肠杆菌示例。换区段后，图、矩阵和任务按钮一起换。
2. **搜索。** 顶栏搜索框，或按 `/`、`Ctrl/Cmd+K`。可搜基因、节点、单倍型、坐标。点一条结果会跳到图上对应位置。
3. **看图。** 顶栏点「看图」。任务条上有「找 C4A」（当前区段有代表基因时）、「看一处分叉」、「对照两条」。左栏「路径」列出 GBWT thread。点 `thread_0` 会高亮这一条走法。点 A / B 可把两条 thread 放进对照槽。
4. **对照单倍型。** 点「对照两条」，或在底栏矩阵里点两行。图上出现两条彩线，右侧列出不同处。矩阵行是单倍型名，例如 `HG002#1`，不会被画成 GBZ 路径。点矩阵列会按 GRCh38 坐标选中覆盖该位点的 GBZ 节点。
5. **补全。** 顶栏点「补全」。人类窗口可点「补全我的样本」，粘贴已测位点后推测其余位点并下载。也可打开「位点与分型清单」，或在矩阵里切换观测值和补全结果。
6. **审计。** 顶栏点「审计」。点「图 vs 线性分歧」查看图和线性参考说法不同的位点；点「模型失败位点」查看当前区段里补错或查不清的位点。
7. **结果。** 顶栏点「结果」。可下载必须分型清单，或打开底栏分数页看窗口对比。
8. **导出和分享。** 右上角「导出」可带走图、表或整包（HTML、JSON、CSV、BED、GFA、VCF-like 与 `reproduce.sh`）。旁边的分享按钮复制当前链接。
9. **不知道做什么时。** 点左上角 PanLoom，打开任务列表：补全样本、查位点、找基因、对照、审计，以及「带我走一遍」。

左栏还有数据、图层、模型。右侧是详情。底栏有矩阵、单倍型、节点、对照、失败、气泡、分数。窄屏时语言和主题在「更多」里。

常用快捷键：`/` 搜索，`Ctrl/Cmd+K` 命令面板，`1` `2` `3` `4` 切换总览 / 链 / 气泡 / 节点，`D` 演示，`R` 复位，`?` 打开帮助。

## 本机看网站

需要 Node.js 20 或更新版本。在克隆后的仓库里执行：

```
cd panloom/web
npm install
npm run dev
```

打开 `http://127.0.0.1:5191/`。`web/public/` 已包含演示切片，不必另下原始图。

```
npm test
npm run lint
```

预览和 Playwright 使用 `http://127.0.0.1:5192/`。CI 的 web 作业会跑 `npx playwright test`。GitHub Pages 构建会把 `index.html` 复制为 `404.html`，刷新深链不会 404。

## 静态只读 API

不启服务也能 curl（Pages 或本机 5191/5192）：

```
curl -s https://xyx-v.github.io/panloom/api/regions.json
curl -s https://xyx-v.github.io/panloom/api/failures.json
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

## 本机 REST（与 Pages 同一契约）

需要 Python 3.11 或更新版本。在仓库根目录：

```
python -m pip install -e .
python -m panloom serve --port 8088
```

`serve` 默认提供 `/api/*.json`。只有已经生成 `web/dist` 时，`http://127.0.0.1:8088/` 才会打开工作台。生成方法：在 `web/` 里执行 `npm run build`，然后重新运行 `serve`。只看网站时，用上面的 `npm run dev` 即可。

```
curl -s http://127.0.0.1:8088/api/health
curl -s http://127.0.0.1:8088/api/regions.json
curl -s http://127.0.0.1:8088/api/models/m2.json
curl -s http://127.0.0.1:8088/api/regions/c4/reconcile
```

`/api/*.json` 来自 `web/public/api/`，与 Pages 相同。`/api/regions/{id}/…` 仍是 `results/` 的兼容别名。契约在 `web/public/api/openapi.yaml`（`export-demo` 同步到 `docs/openapi.yaml`）。

## CLI

| 命令 | 做什么 |
|---|---|
| `panloom eval-m2` | 打印已发表的 human M2 attention_v2 分数 |
| `panloom export-demo` | 写出 `web/public/api/` 静态 JSON |
| `panloom serve` | 与 Pages 相同的 `/api/*.json`；若已有 `web/dist` 也提供工作台 |
| `panloom build` | 只打印如何重跑切开，不下载 |
| `panloom reconcile` | 重跑大肠杆菌图侧 vs minimap2 |
| `panloom train` | 人类 `m1_train` 打开时拟合位点级 M1；大肠杆菌仍是探索 |
| `panloom export --region c4 --out out/c4` | 写出 HTML、气泡 BED/CSV、子图 GFA、对账 VCF、`reproduce.sh` 和 JSON |

Windows 上 odgi / vg / minigraph / minimap2 只走 Docker。不要上传重数据做服务端训练。

## Docker Compose

在仓库根目录：

```
docker compose up --build
```

打开 `http://127.0.0.1:8088/`（`PANLOOM_WEB_PORT` 可改）。

## 局限（必须读）

- 稀有位点注意力 v2 仍低于最近邻，数字见 `human_m2_attention_v2.json`。
- M1 是 HG002 GIAB 自召回，不是群体覆盖度。
- E. coli 区间覆盖使用构建占用。
- GBZ 走法已写入 `web/public/regions/*.walks.json`。`thread_i` 不是样本名，SAMPLE 仍未映射。
- GBZ 原始二进制不进仓库。
