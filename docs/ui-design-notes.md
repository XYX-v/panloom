# PanLoom 网站设计决策（v1.4.0 工作台）

> 现行 brief：`docs/ui-brief.md`（v1.4.0）。产品身份是可干活的图工作台，不是试用封面。交互对照 [Nextstrain Auspice](https://nextstrain.org/zika)、[Sequence Tube Map](https://github.com/vgteam/sequenceTubeMap)、[JBrowse 2](https://jbrowse.org/jb2/) 的内容密度；视觉仍是 OWID 深蓝白底（Playfair + Lato + IBM Plex Mono）。禁止读 landfall。

## 1. 一句话

打开就能搜、筛、跟路径、对照、导出。C4 作业六步是可收起的案例条，不再是产品身份。

## 2. 对照了三家（打开看过，不抄皮肤）

**Nextstrain Auspice**

- 顶栏搜索 + ColorBy + 图例可点。
- 图与多样性面板联动。
- URL 即会话（color / hap / node / layout 写进 query）。

**Sequence Tube Map**

- `chr:pos` / `node:id` / 单倍型跳转。
- 悬停跟路径；未选中时浅色带；双击当参考。
- Blocks | Tubes：管道是圆角槽加单倍型色带，不是新皮肤。

**JBrowse 2**

- 搜基因符号与位点。
- 轨道栈：基因 → 多样性/缺失 → 气泡编号 → 可点 minimap。
- 可排序特征表（单倍型表、节点表）；点行跳图。

## 3. 464 不再裁

C4 `regions/c4.alleles.json` 是 **464 haplotypes × 7 bubbles**。MHC-II 是 464 × 79。工作台矩阵宇宙就是这份 JSON，预测在同 id 时 overlay `m2.json` / demo，没有则 `predictRow`。禁止 `slice(0,16)`，禁止只拿 demo 的 12 人。底栏虚拟行（按 scrollTop 切窗口，无新依赖）。

路径高亮仍是气泡等位成员，不是 GBZ walk。状态栏写明这一点。数字只从当前 JSON 读出。

## 4. 色板与字体（不变）

| 名称 | hex | 角色 |
|---|---|---|
| Paper | `#ffffff` | 页面底 |
| Ink | `#1d2433` | 正文 |
| Navy | `#1d3f66` | 主干、强调 |
| Link | `#3e6d8a` | 次级图元 |
| Gold | `#e5a50a` | 选中 |
| Alert | `#b13507` | 预测错、未部署 |
| Rule | `#d0d0d0` | 1px 线 |
| Soft | `#f7f7f7` | 控件栏 |

标题 Playfair Display，正文 Lato，数字 IBM Plex Mono。不要紫色，不要 SaaS 卡片，不要封面长页。

## 5. 信息架构

```
[ 顶栏：词标 | 搜索 / | PLAY RESET 复制视图 | 中/EN 亮/暗 ]
[ 案例条 1–6，可折叠 ]
[ 左控件 | 主图 + 轨道栈 | 详情 node/hap/gene ]
[ 底栏：矩阵 | 单倍型表 | 节点表 | 对账 | 分数 ]
[ 状态栏：区段 · 参考区间 · nodes/edges/haps/bubbles · 选中 ]
```

URL：`region method mask lang theme panel` 加上 `color hap hap2 node bubble layout q inspect`。
