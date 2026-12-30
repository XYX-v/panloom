# Changelog

## Unreleased

- 文档对齐当前结果：`docs/model-card-m2.md` 写明决策包六窗（含 CFH）、M2 分窗评估五窗；`docs/model-card-m1.md` 标明 GBDT 0.596 与 0.798 各自的特征集；`docs/decision-protocol-c4.md` 新增 §16 记录实现口径。代码与结果未改。

## 1.12.1

- 样本名册改用 HPRC Release 2 官方表：232/232 对上。1000 Genomes phase 3 仍是 100/232。CHM13 标 reference，HG002 标 GIAB（alternative_id NA24385）。没有手写别名。C 的 64 个目标仍是当时按 1000G 0.431 冻结的随机抽，没有重抽。
- CFH 从本机 wave VCF 抽出 464×2481 等位，用冻结 attention_v2 做决策包（未重训）。主标签 I 1,135,222。
- 拷贝数仍是 null：Yilmaz et al. 2024 的 1KG AMY1 表只对上 99/232，未过 ≥100 关口，不填 cn。
- 额外做了按 HPRC 人群分层的 C 重抽，不替换冻结的随机 64。
- GBZ 抽取在 20 MB 收缩之前先写出 `*.walks.json` / `*.walks.paths.json`。Actions 提交这些 packed 文件，不再从已收缩的 graph.json 重 pack。thread→sample 仍是 not_obtained。AMY1/KIR 已从本机 GBZ 重新抽出：占用按真实 GBWT thread 计数；路径体放到 deferred sidecar（约 8.1 MB / 10.7 MB），不编 SAMPLE。
- 工作台默认链级视口；欢迎卡写已加载 JSON 里的可补计数与稀有位点输给最近邻；5 步路线含对照与结果页；会话导出一个 zip；GitHub Pages 构建复制 `data.html` 等深链；compose 默认 `8088`。人类节点不再显示「无预计算 M1」。状态栏 `v1.12.1`。
- `docs/acceptance.md` 改到当前口径：GBZ 六窗走法已取得，SAMPLE 仍未映射，Pages 已开。Playwright 覆盖 AMY1/KIR deferred sidecar。
- 不做临床声明。

## 1.12.0

- 五窗决策台（C4 / MHC-II / AMY1 / LPA / KIR）来自冻结 `attention_v2` 新推理，未重训。CFH 无 M2，未做。
- 结果页默认同时给出 k=100 与 k=200；A 另报 0.90/0.80 敏感性计数，不替换 0.95/0.90 主标签；C 有个体主排序和 hap 次排序，以及亲缘分层。
- `python -m pip install -e .` 后 `panloom eval-m2` / `panloom export --region c4` 实测通过。镜像能构建；本机 8080 已被 landfall-web 占用，API 在 8081 健康，工作台镜像在 8088 返回 200。见 `results/release_smoke.json`。
- 状态栏 `v1.12.0`。数字仍只来自 JSON。不编 SAMPLE、不编拷贝数、不把合池稀有 0.495 当窗口数。

## 1.11.0

- 工作台壳改为 CSS grid：顶栏 44、Rail、可拖宽侧栏/详情、主区含 Dock、24px 状态栏。窄屏 Rail 改底栏、侧栏/详情改抽屉。
- 顶栏：区段切换、Omnibox、工作流分段、PLAY、分享、导出、帮助、语言、主题。案例入口并入 Rail 任务。复制/导出/切区/重置走 Toast。
- Dock：标签带计数、拖高度、最大化/折叠；矩阵工具条与列悬停高亮。状态栏压缩为版本/区段/选中/计数。首次访问欢迎卡不挡操作。
- 状态栏 `v1.11.0`。数字仍只来自 JSON。

## 1.10.1

- 独立评审共识：浅色占用改成低/中/高色阶，深色 `--navy` 与 `--link` 不再撞色；悬停卡片下移，切主题会重绘。
- 空详情不再复述同一句；对照标题写成 `hap vs hap2`；点矩阵列会打开节点详情；点 thread 说明这是 GBWT 走法。
- 顶栏「快捷键」「数据」可见；开关有边框；搜索占位改短；状态条可换行且去掉重复 caveat。
- 数据页标题改为「发表用 JSON」，去掉「这页本身」和本机 `E:\` 复现命令。数字仍只来自 JSON。web 85、Playwright 23 通过（截图跳过）。

## 1.10.0

- `panloom serve` 与 GitHub Pages 共用静态 `/api/*.json`。OpenAPI 1.10.0。保留 `/api/health` 与 `results/` 旧路径。
- 工作台拆到 `web/src/workbench/`。删除未用的 `C4Graph.tsx`、`DataFlow.tsx`。
- 会话进 Zustand：hydrate 自 URL，`UrlSync` 单向写 query。`useTrial` 读 store。
- ESLint（typescript-eslint + 经典 react-hooks；Compiler 规则未开）。Playwright 按 workbench / linkage / export 拆文件。CI web 跑 `npm run lint`。
- 状态栏 `v1.10.0`。web 85、Playwright 23 通过（截图 1 跳过），lint 0 error。e2e 在 5192，未动 5173。未编 AMY1/KIR 走法、未编 SAMPLE、未开 40 株 n_neg 关口、未编 CFH wave 等位。

## 1.9.0

- 工作台词标、控件、表改用 `--font-text` / `--font-mono`，不再用 Playfair Display。色板仍是 `#1d3f66` `#3e6d8a` `#e5a50a` `#b13507`。状态栏可见 `v1.9.0`、MIT、`不能用于临床` / `not for clinical use`，并保留 threads≠haplotypes、join=GRCh38 pos、SAMPLE not mapped。
- 对账五类按钮：`match` `graph_only` `linear_only` `allele_mismatch` `incomparable`。计数来自 `reconcile.totals`（有则用 totals，禁止手改）。点类过滤底栏；`reason` 有则显示。C4 totals：match 533 / graph_only 597 / linear_only 90 / allele_mismatch 18 / incomparable 0。
- 导出会话一次下载 HTML、JSON、CSV、BED、GFA、VCF-like、`reproduce.sh`。GFA 只写已加载图的 H/S/L；有走法且 path_count>0 才写 P。VCF 不是基因型 VCF。不编 SAMPLE、不写 AUROC。
- 详情栏：重叠基因符号、节点 M1 分数（`regions/<id>.m1.json` 的 `nodes[id]`，没有则写「本节点无预计算分数」）、非主干 so 标 interpolated so、单倍型对照 hap2。
- 含补全矩阵的预测格 `data-predicted=1` 加点斜纹；观测格无该属性。
- 失败 tab 显示 `n=…`，人类非 match 用 `api/failures.json`（80 条）。基因/多样性/气泡轨道保持可见。
- OpenAPI 1.9.0。pipeline 201、web 81、Playwright 23 通过（截图 1 跳过）。e2e 在 5192，未动 5173。未编 AMY1/KIR 走法、未编 SAMPLE、未开 40 株 n_neg 关口、未编 CFH wave 等位。

## 1.8.0

- GBZ 非主干节点 `so` 等于已放置邻接的平均 x（与 x 相同），`backbone` 仍为 false。插值不是 rGFA SO。分叉点可以按 so 对上矩阵列。
- `api/regions.json` 每区有 `sv{node_count,edge_count,path_count}` 与 `gbz{node_count,path_count,named_sample_paths,walks: inline|deferred|dropped_over_size|none}`。顶层 `node_count` 在有 walks 切片时用 GBZ。C4 GBZ 节点数 ≥1000，不再把 35 当成产品默认。由 `pipeline/export_regions_api.py` 从 SV json + walks.json 生成，禁止手改。OpenAPI 同步。`api/failures.json` 由脚本从对账与 `results/models` examples 拷出。
- 工作台底栏 **失败** tab：人类非 match 对账前 80 条（pos、category、ref/alt）；大肠杆菌用 reconcile/m1 examples（含 reason）。点 pos 走 join。`data-surface=failures`。
- 底栏 **气泡** tab：bubble ids + `hierarchy.json` 根/嵌套。点行走 SV 成员或 pos join。
- 导出会话同时下载 `panloom-<region>-session.html`：url、region、graph、thread、hap、node、method、`python -m panloom eval-m2`、一句诚实限制。不写假数字。
- `path_names` 同时含 GRCh38 与 CHM13 时，工具行可切换 `ref=` 写入 URL 并重布局；否则禁用。CHM13 布局 so 不是 GRCh38。
- 轨道按钮不再用 `role=listitem` + `aria-pressed`（axe critical）。pipeline 201、web 74、Playwright 20 通过。e2e 在 5192，未动 5173。
- 未换色板、未编 AMY1/KIR 走法、未编 SAMPLE、未开 40 株关口、未编 CFH 等位。

## 1.7.0

- 坐标联结：`thread_i` 走 GBZ 图，`HG002#1` 走矩阵。禁止把矩阵行画成 GBZ 路径。点矩阵列或基因按 GRCh38 `pos` 选中覆盖该位点的 GBZ 节点（整数 id）并缩放到 node；点 GBZ 节点高亮 `pos ∈ [so, so+length)` 的矩阵列。Gene ColorBy 在 GBZ 上按基因 start–end 与节点 so 重叠着色，不用 `gene.backbone` 的 SV id。状态栏 `threads≠haplotypes · join=GRCh38 pos · SAMPLE not mapped`。`data-join=pos`、`data-thread`、`data-hap` 分开。
- MHC-II GBZ 默认可开（20729 节点）。点 `thread_0` 加载 `paths_asset` 并画出 packed walk。总览边数>4000 时抽稀（每 N 条画 1 条），选中后再画邻接。未编 AMY1/KIR 走法。
- 矩阵可按与当前 hap 的 Hamming（最多抽样 64 列）聚类排序，开关 Cluster，仍虚拟滚动 464 行。补全仍是浏览器众数/NN + 预计算气泡 M2，没有 per-site attention 格子。
- 缩放四级：overview / chain / bubble / node。SV 的 bubble 级聚焦 `bubbles.hierarchy.json` 嵌套成员；GBZ 的 bubble 级与 chain 一样垫在选中节点周围。PLAY 走四级。快捷键 1/2/3 仍是总览/链/节点，4 是气泡。
- 导出会话 JSON（region, graph, thread, hap, hap2, node, method, mask, url）。保留 PNG/CSV/eval-m2。不写假 GFA 走法。
- 删除未路由的 `Hero.tsx` `CoverField.tsx` `Chapter.tsx` `TaskA/B/C.tsx` `Results.tsx` 与 `content/chapters.ts`。保留 Explorer Field/Pills 与 Data.tsx。

## 1.6.0

- 工作台默认打开 C4 GBZ 窗口（1921 节点 / 434 thread），不是 35 节点 SV 示意。`graph=sv|gbz` 可切换。占用是有多少 packed GBWT thread 经过该节点；状态栏写 `SAMPLE not mapped` / `thread_i` 不是样本 ID。`named_sample_paths=0`。
- `pipeline/pack_walks.py` 把 `results/human/walks/<id>.graph.json` 压成 `web/public/regions/<id>.walks.json`：节点整数下标，路径为下标数组（JSON ints 或更小的 Uint16/Uint32 base64）。C4 未压缩 < 2.5 MB 且带全部走法。CFH / LPA / MHC-II 主文件只带节点+边+占用，走法在按需 `*.walks.paths.json`。AMY1 / KIR 走法仍是 `dropped_over_size`，未编路径。
- 客户端 `gbzLayout.ts`：主干 path 名字含 GRCh38 或 CHM13 或最长 path，x 为沿主干累计长度，其余点邻接均值 + hop y。Canvas LOD：总览只画节点和边，最多 2 条实线 + 8 条浅带，禁止描 434 条。thread 选择器点 `thread_0` 高亮 packed walk。Ctrl/Cmd+K 命令面板。C4 六步案例条默认收起，逻辑仍在。
- 大肠杆菌仍是 18 条有序 GAF 走法。人类 SV JSON `path_count` 仍为 0。

## 1.5.1

- GBZ 窗口子图转 GFA 后解析 S/L 与 P/W，写出 `results/human/walks/<id>.graph.json`（节点 id/length/so/preview≤48 bp，不要全长序列；paths 为节点 id 列表）。thread_i 保持 thread_i。窗口子图 `vg paths --metadata` SAMPLE 为空，`named_sample_paths=0`，未发明样本名。
- C4：https://github.com/XYX-v/panloom/actions/runs/47282798625 `node_count` 1921 / `path_count` 434 / `path_status` obtained，约 7.1 MB，带 thread_0 节点走法。`window=all` 首次因 AMY1/LPA/KIR 超过 20 MB 失败（https://github.com/XYX-v/panloom/actions/runs/47285241665）；shrink 后 https://github.com/XYX-v/panloom/actions/runs/47288947390 通过。AMY1/KIR 走法列表在丢掉序列后仍超 20 MB，写 `walks: dropped_over_size`，保留节点与路径名。LPA/MHC-II/CFH 图 obtained 且单文件 < 20 MB。未改界面。
- 40 株大肠杆菌 `ecoli-ext.yml`：https://github.com/XYX-v/panloom/actions/runs/47282804645 成功（1h57m）。`graph40_summary.json` graph finished（GFA 18 874 078 字节，40 FASTA）；事件 n_neg 277 / n_pos 3132，`n_neg_ge_300` false。18 株 `results/ecoli` 未覆盖。

## 1.5.0

- 位点级矩阵进产品：从 `results/<id>/alleles.json` 写出无缩进 `web/public/regions/<id>.sites.json`（单倍型、等位串、pos/mapping/bubble_ids；不带 REF/ALT）。五窗 site_count 与 results 一致：C4 970、MHC-II 9782、AMY1 3409、LPA 3320、KIR 5664。工作台有 `sites.json` 时矩阵用位点 `calls`（464 行），否则回退气泡列。
- 大肠杆菌构图 GAF 走法进 web 图：`paths[].nodes` 按 query 坐标拼接 `nodes_on_path`，禁止 `sorted(set)`。`path_count=18`，每条非空。占用仍是构图 GAF，不是独立样本。
- 气泡嵌套摘要写入 `results/<id>/bubbles.hierarchy.json`（C4 已有 parent）。
- 公开 CFH/CFHR 窗 `chr1:196740001-196850000` 已从本地 SV rGFA 切出：30 节点 / 41 边 / 19 主干，GENCODE 基因 CFH、CFHR3、CFHR1。wave 等位矩阵 `not_obtained`（本机 Docker 引擎未开）。未加 CYP2D6/SMN1/RHD。人类 SV 图 `path_count` 仍为 0。
- pipeline 192、web 54、Playwright 12 通过。e2e 在 5192，未动 5173。

## 1.4.0

- 工作台按 Nextstrain Auspice / Sequence Tube Map / JBrowse 2 的密度补齐：顶栏 `/` 搜索（节点、单倍型、基因、chr:pos），C4 矩阵用满 `regions/c4.alleles.json` 的 **464** 条单倍型（不再用 12 人 demo 或 `slice(0,16)`），矩阵虚拟行，悬停卡片与路径，Blocks|Tubes 布局，基因/多样性/气泡轨道与可点 minimap，详情按 node|hap|gene 换页，底栏五表，URL 写入 color/hap/hap2/node/bubble/layout/q，快捷键 `/?fjk Esc`，状态栏数字只出 JSON。
- C4 六步案例条可折叠，逻辑保留。路径仍是气泡成员近似，不是 GBZ walk。Playwright 覆盖搜索跳转、464 行、HG002 对照、悬停 tip、Tubes、节点表、`hap=` URL，以及旧的点节点 / 斜线格 / 观测补全 / 导出。

## 1.3.1

- 工作台按 C4 作业闭环：顶栏下任务条 1–6（看分叉 / 联动矩阵 / 对照两条单倍型 / 点格补全 / 对账 / 导出），当前步写「现在请：…」，做完打勾。
- 图工具条移到图画布上方工具行，不再叠在图上挡点击。点节点 → 右栏详情、矩阵列、图下气泡轨道。点矩阵行只亮该单倍型的等位气泡成员（不是从节点 DFS 整张图）；再点第二行双色对照。点斜线格补全；「仅观测 / 含补全」开关；换方法格子立刻变。着色对账可点类别列出位点并跳回图。
- Playwright 覆盖选节点、矩阵行高亮路径、点预测格、观测/补全开关、导出。数字仍 JSON。不改动标签 `v1.3.0`。

## 1.3.0

- 首页改成 Nextstrain Auspice 式全屏工作台：顶栏 50px、左栏 266px 可收起、主图画满、底栏第二视图、右栏详情。封面不再挡内容。`/look` `/impute` `/audit` `/results` 重定向进工作台并打开对应左栏状态；`/data` 仍是 API 页。
- 从 `legacy-ui` 找回工作台动效：`--motion: 180ms`、PLAY 每 1500ms 走 overview→chain→node、点图与矩阵联动、骨架。GraphCanvas 对级别 / 聚焦 / PLAY 做 rAF 插值（250ms，`cubic-bezier(0, 0, 0.25, 1)`）；`prefers-reduced-motion` 瞬时到位。左栏收起主画布 `left` 0.3s ease-out。快捷键 1/2/3、D、R。色板仍是 OWID 深蓝白底。
- Playwright 按工作台壳、左栏、PLAY、联动、深链、API 页验收。不改动标签 `v1.0.0` / `v1.1.0` / `v1.1.1` / `v1.2.0`。

## 1.2.1

- 封面动效对齐 Pudding：超大主按钮 0.1s 跟手、跳过链下划线、文字入场、指针带动经纬线、路由用 View Transition 让封面让位给任务（`prefers-reduced-motion` 关掉）。

## 1.2.0

- 真分页：`react-router-dom` + `BrowserRouter`，`basename` 跟随 Vite `base`（Pages 上 `/panloom/`）。路由：`/` 封面，`/look` `/impute` `/audit` 三任务，`/results` `/data`。构建复制 `index.html` → `404.html`，刷新深链不 404。
- 封面学 Pudding 交互、视觉仍 OWID：无五段导航，只有词标、中/EN、亮/暗、大标题、开始试用、跳过看结果。开始试用进 `/look`，跳过进 `/results`，不是本页锚点。试用顶栏只有任务 n/3 与跳过；完整站点导航（`<Link>` + `aria-current`）出现在结果/数据页，以及试用结束之后。
- Playwright 按新路由验收。不改动标签 `v1.0.0` / `v1.1.0` / `v1.1.1`。

## 1.1.1

- 按 `docs/ui-brief.md` v2 整站重做 app 层：OWID Explorer 壳（左控件 + 右大图 + 图注下载）+ Pudding 试用路径（开始试用 / 跳过 / 进度 / 结论句 / 下一步）。旧工作台功能以控件回来（多区段图、着色、矩阵、对账、E. coli occupancy、模型对比、导出、API 预览），布局不回来。
- 标题改自托管 Playfair Display，正文 Lato；色板改 `#1d3f66` / `#3e6d8a` / `#e5a50a` / `#b13507`。URL 同步 `region` `method` `mask` `lang` `theme`。结果页与 `#data` playground 共用 Explorer 壳。
- GraphCanvas 从 `legacy-ui` 移植渲染（不移植 TopBar/Figure）。稀有位点输 NN、M1 自召回、occupancy 循环写在可操作的图上。不改动标签 `v1.0.0` / `v1.1.0`。

## 1.1.0

- 网站按冻结 brief 重做：Pudding 式三任务长页（看图 / 做补全 / 看审计）+ OWID 式白底深蓝学术视觉。主按钮开始试用，次链跳过看结果；每任务结束一句结果提示。
- 导出当前图 PNG/SVG、补全 CSV、复制复现命令。PWA 可安装，demo JSON 离线可读。
- 静态只读 API：`web/public/api/regions.json`、`models/m1.json`、`models/m2.json`、`demo/completion.json`、`openapi.yaml`。`panloom eval-m2` / `panloom export-demo` 包现有 JSON，不新开训练服务。
- 数字仍只来自 `results/` 与 `web/public` JSON。稀有位点输 NN、M1 单样本自召回、E. coli 覆盖用构建占用均写在页上。不改动标签 `v1.0.0`。

## 0.2.1

- 人类 M2 先验校正注意力：C4 内层交叉验证锁定 tau=0.002、beta=0、k=all、m=10。合池 attention_v2 0.99064 / attention 0.99034 / nn 0.98764。配对 v2−attention 0.00030（0.00010–0.00052）不含 0；v2−nn 0.00300（0.00256–0.00350）不含 0。稀有箱 0.495 / 0.448 / 0.541（n 见 json）。beta>0 与局部窗口未超过合池内层，未入选。合池超过注意力、稀有箱不低于注意力、中/常见无显著掉点，由脚本部署 `attention_v2`。数字见 `results/models/human_m2_attention_v2.json`，未手改 `models.json` / `ml_feasibility.json`。pipeline 179、web 52、Playwright `e2e/link.spec.ts` 10 通过。

## 0.2.0

- C4 窗口样本名探查（vg v1.64.0，https://github.com/XYX-v/panloom/actions/runs/46932622924）：`paths_list_metadata` 与 `gbwt_path_names` 从工具输出读到 4 条 HG002#hap#chr6 路径（n_mapped 4，n_samples 1），contig 范围，不是 384 条 thread_i 的映射。`chunk_gbwt_name` not_obtained（`--gbwt-name` 是 `-T` 的输入 GBWT）。`find_paths_by` not_obtained（`vg find` 没有 `--paths-by`）。数字见 `results/human/walks/c4.methods.json`。界面样本句未改。
- 40 株大肠杆菌图：`ecoli-ext.yml` 已加上 xgboost 与失败即停步骤，正在重跑，事件级 n_neg 尚未写入。

## 1.0.0

- 公开页 https://xyx-v.github.io/panloom/ 。`curl` 首页与 `/regions/c4.json` 均为 HTTP 200。
- C4 GBZ 三种走法写入 `results/human/walks/c4.methods.json`：`chunk_t` obtained（thread_count 384，path_count 434），`chunk_paths` not_obtained（`vg paths --metadata SAMPLE column empty`），`gbwt_samples` obtained（n_samples 231）。窗口 status obtained。GBZ 5492627216 字节，只在 Actions runner 上下。
- 40 株大肠杆菌图未取得：`ecoli-ext.yml` 三次失败，最后一次 `ModuleNotFoundError: No module named 'sklearn'`。未写出 `results/ecoli_ext/graph40_summary.json`，事件级 n_neg 未取得。18 株 `results/ecoli/` 未改。
- GitHub Actions CI（python + web `e2e/link.spec.ts`）在 `1c76930` 上通过。Pages 工作流 `VITE_BASE=/panloom/`。

## 0.1.12

- 人类 M2 稀有位点混合：训练折 alt-allele 频率阈值由 C4 内层交叉验证锁定 0.005（网格 0.005/0.01/0.02/0.05），稀有用最近邻、其余用注意力。合池 hybrid 0.99014 / attention 0.99034 / nn 0.98764 / majority 0.90366。配对 hybrid−attention −0.00020（−0.00029–−0.00012）不含 0；hybrid−nn 0.00250（0.00204–0.00300）不含 0。稀有箱 hybrid 0.461 / attention 0.448 / nn 0.541（n=52023）。未同时超过注意力和最近邻且各箱不掉点，仍部署 `attention`。数字见 `results/models/human_m2_hybrid.json`，由脚本写入，未手改 `models.json` / `ml_feasibility.json`。
- Actions 大文件只在 runner 上下：`gbz-walks.yml` 增加 `window=c4|all`、三种走法、20 MB 体积守卫、`PANLOOM_HPRC` 环境路径不是 Secret；新建 `ecoli-ext.yml` 写 `results/ecoli_ext/graph40_summary.json`，不覆盖 18 株结果。本机未跑 `gh workflow run`。YAML `safe_load` 通过；`rhysd/actionlint` 因 Docker 引擎未开跳过。
- pipeline 170、web 51、Playwright `e2e/link.spec.ts` 10 通过。

## 0.1.11

- HG002 v2 自召回：65 窗共 60470005 bp，n=61716（正 1075 / 负 60641），leave-chromosome-out。A+D GBDT AUROC 0.647 vs 最强基线 D 逻辑回归 0.635，差 0.012（0.00017–0.026）不含 0。indel-only 0.834 vs 0.799，部署 `indel_gbdt`。SNV-only 0.568 vs repeat_rule 0.561，配对区间含 0，未部署。合池部署 `gbdt`。`hg002_m1_train` 开。`coverage_m1_train` 未动。构图成员自召回，不是群体覆盖度。数字见 `results/models/human_m1_hg002_v2.json`。
- M2 审计：近亲 408 对（327 对跨折）。强制同折后注意力 0.989 vs NN 0.986。稀有箱注意力 0.448 低于 NN 0.541。合池置信均 0.994、准确率 0.992。原部署 `attention` 仍有效，未改 `models.json` 部署规则。数字见 `results/models/human_m2_audit.json`。
- 缺陷审计 `docs/audit-2026-12-02.md`：gitignore 扩窗标签、DATA_MANIFEST 补 GIAB VCF 行、catalog 补 NOTICE 已列来源。pipeline 157、web 51、Playwright 18 通过。

## 0.1.10

- HG002 无标签邻接特征：UCSC REST 只拉 29 个窗（整基因组未下）。1 Mb 试点 sequence 1000157 字节、simpleRepeat 55276、rmsk 440354、genomicSuperDups 289。同批 n=23667（正 459 / 负 23208），leave-chromosome-out。A+D AUROC 0.623 vs type_snp 0.554，差 0.069（0.042–0.099）；只留 D 0.616 vs 只留 A 0.478，差 0.139（0.105–0.169）。`hg002_m1_train` 开，部署 A+D `gbdt`。`coverage_m1_train` 未动。这是构图成员自召回，不是群体覆盖度。
- 页面模型栏数字来自 `human_m1_hg002_clean.json`。旧 `human_m1_hg002.json` 未改。
- pipeline 150、web 51、Playwright `e2e/link.spec.ts` 10 通过。

## 0.1.9

- HG002 GIAB 自召回扩窗：wave tabix 覆盖 22 条常染色体。5 Mb 高置信试点正 69 / 负 4058（每 Mb 正 13.8），60 Mb 外推正 828。扩窗后 n=23667（正 459 / 负 23208），leave-chromosome-out。GBDT AUROC 0.897 vs type_snp 0.554，差 0.342（0.308–0.371）；去密度 0.501，塌到只留类型。`hg002_m1_train` 关，部署 `type_snp`。这是构图成员自召回，不是群体覆盖度。
- 页面模型栏数字来自 `human_m1_hg002.json` 与 `hg002_expand_pilot.json`。
- pipeline 146、web 51、Playwright `e2e/link.spec.ts` 10 通过。

## 0.1.8

- HG002 GIAB v4.2.1 小变异真值对照 wave `HG002` 单倍型：真值 VCF HEAD 156252944 字节，只切五个窗口。区内标签 n=275（正 60 / 负 215），未过 300/300，未训练。`hg002_m1_train` 关。这是构图成员自召回，不是群体覆盖度。
- 页面模型栏增加自召回一行与一句限制，数字来自 `human_m1_hg002.json`。
- pipeline 140、web 51、Playwright `e2e/link.spec.ts` 10 通过。

## 0.1.7

- 人类 M1 去混杂：限制 wave_af≥0.05 全量 n=14772（正 7516 / 负 7256），去掉频率特征后 GBDT AUROC 0.779 vs type_snp 0.764，差 0.015（0.010–0.020）不含 0；≥0.10 时 0.783 vs 0.777。区内正类 236/227 未过 300，`coverage_m1_train` 仍关，全量仍部署 `type_snp`。频率匹配加权箱内 minus_freq 0.684 vs type_snp 0.698。
- 大肠杆菌事件级类型内：插入 GBDT 0.544（n=49）、缺失 0.413（n=221）、替换与 complex 无负类。只留类型在单类内部按构造为 0.5。合池无类型 0.980 是用长度重建类型，不是类型内剩余信号。`ecoli_m1_train` 仍关。
- 额外 22 株完整大肠杆菌（NCBI Datasets v2 核实后）minimap2 对 K-12：1 kb 箱 n=102124，正 8950 / 负 93174。40 株 minigraph 超过 40 分钟未完成，未出事件级 n_neg。18 株上线结果未改。
- pipeline 134、web 50、Playwright `e2e/link.spec.ts` 10 通过。

## 0.1.6

- `models.json` 从 `human_m2_attention.json` 读入部署方法：人类 M2 部署 `attention`（tau 0.002，合池 0.990 vs NN 0.988 / 众数 0.904）。
- 部署方法遮蔽曲线（五窗、repeats=5）：随机 5/20/50% 注意力 0.995/0.995/0.995（NN 0.991/0.991/0.991）；连续 20% 注意力 0.992（NN 0.988）。去掉最近 1/3/5 人后注意力下降 0.003/0.008/0.014，仍高于众数。
- 图侧特征人类 M1 消融：全特征 GBDT AUROC 0.798 vs type_snp 0.682，但去掉 `{wave_af, n_alleles, missing_rate}` 后 0.621，差 −0.061（−0.065–−0.056）不含 0，未超过类型基线。freq_only 0.705 才带增益。判定为 HGSVC3/队列可检出性，不是线性盲区。恢复部署 `type_snp`，`coverage_m1_train` 关。区内全特征 0.888，minus_freq 0.604 vs type_snp 0.609。
- 临时 venv `pip install -e .` 通过；`panloom --help` 与各子命令 `--help` 通过；`serve --port 8099` 健康检查 ok，C4 对账 compared。`docker compose config` 通过；`docker compose build` 拉到 nginx/node 并构建成功（此前 401 未复现）。未跑 `compose up`。
- `DATA_MANIFEST.json` 由脚本刷新；GIAB BED 已填 sha256；GBZ 仍 null。pipeline 126、web 49、Playwright 联动 10 通过。

## 0.1.5

- 大肠杆菌 1 kb 区间覆盖：负类 69446，GBDT AUROC 0.920，打开 `ecoli_coverage_train`。事件级 `ecoli_m1_train` 仍关。
- Mash 最近株非核心 0.883，低于基因块 MLP 0.948，未部署。
- 单倍型注意力：首轮 tau 0.5–10 退化成众数（0.933）；改网格 0.0005–0.01 后 tau=0.002，合池 0.990，超过最近邻 0.988，已部署。
- 图画布频率着色、GIAB 占用栏、联动 e2e 接到 CI。三种 GBZ 走法命令只记脚本，本机不执行。

## 0.1.4

- 人类图画布默认频率着色改用 wave 气泡非参考等位比例，图例写明不是走法、不是 GBZ 占用。
- 允许本机下已核实的 GIAB HG002 高置信 BED（小于约 50 MB）。五窗重叠写入 `results/human/giab_highconf.json`。覆盖度关口仍关。
- 位点级 `type_snp` 仍是部署模型；区内子集另记在 `human_m1_coverage.json`，不手改 `ml_feasibility.json`。

## 0.1.3

- 图页增加占用栏：GBZ 窗口核心/壳/云/未访问条形，不涂到 SV rGFA。
- `thread_i` 对不上样本名，写成 `sample_map: not_obtained`。追迹低于五窗最高值一半的窗口标 `incomplete`。
- 导出 HTML 带上 GBZ 占用表。数字仍来自 `results/`。

## 0.1.2

- 文档与 `results/` 对齐：人类位点级 M1 关口打开，部署 `type_snp`；等位补全部署 `nn`；大肠杆菌 18 株。
- `panloom export` 与图页写出对账 VCF。HTML 报告含五类表。
- 按窗、SNP/indel 分层写入 `results/human/reconcile_strata.json`，图页用条形展示。
- 文献对照按 18 株重跑；stx2A 图改成网格。

## 0.1.1

- 图页：气泡表与 CSV、wave 两行对照、矩阵聚类、着色模式接到画布、对账五类与 match=0 说明。
- `panloom export` 写出 HTML、BED、GFA、`reproduce.sh`。
- 大肠杆菌装配列表解冻，可追加公开完整基因组。负类未到 300 不断言过线。
- GBZ 走法脚本与 Actions 工作流。抽不到保持 path_count 0。
- CI、demo-data 说明、架构/数据字典/评估文档。

## 0.1.0

- 五个公开窗口从本地 SV rGFA 切开，图画在一张图页上。
- 大肠杆菌五株：基因名与图节点核心/壳/云，minimap2 对照 K-12 的独立线性对账。
- 三项文献对照写在 `results/reproduce.json`。
- 人类窗口没有走法。线性侧是 HGSVC3 SV，对账 `compared`。盲区关口关闭；等位补全关口打开。
- 大肠杆菌页面着色改为类型诊断。M1 按 K-12 IS/repeat 分层。对账写出位点级 records。失败归因与气泡核对写入 `results/models/`。
- 五个窗口 10 万点坐标往返写入 `results/coordinates_roundtrip.json`。C4 首屏与缩放、Lighthouse/axe 写入 `results/perf.json`、`results/lighthouse.json`、`results/axe.json`。Playwright 按联动表逐行覆盖；没有走法的路径切换不编路径。
- 本地 REST（`docs/openapi.yaml`）、`panloom` CLI、`docker compose up`。
- 大肠杆菌 M1/M2 作为探索任务写出指标；负类低于 300，人类关口关闭。判定见 `docs/acceptance.md`。
