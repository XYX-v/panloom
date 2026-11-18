# NOTICE

PanLoom 是研究与教学用的泛基因组图工作区。不用于临床决策，不提供诊断、治疗或预后判断。

## 本仓库代码

代码与原创界面文案采用 MIT 许可证，见 `LICENSE`。版权持有人写为 PanLoom contributors，因为本文件创建时没有另行登记个人姓名。

## 数据还没有进入本仓库

M0 不携带图、序列、注释切片或模型分数。下面的 URL 来自开工时已核对的公开地址，供后续管线使用。文件体积、校验和、单倍型复算结果在写入 `DATA_MANIFEST.json` 与 `results/` 之前，不在 README 或界面里当成数字引用。

- HPRC 资源索引：https://github.com/human-pangenomics/hpp_pangenome_resources
- SV 分辨率 rGFA（计划中的默认图入口）：https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.sv.gfa.gz
- 同目录 wave VCF：https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.wave.vcf.gz
- GENCODE v47 注释（计划用于把基因映射到图上，不是图本身）：https://ftp.ebi.ac.uk/pub/databases/gencode/Gencode_human/release_47/gencode.v47.annotation.gtf.gz

wave VCF 与 SV 图来自同一次 Minigraph-Cactus 构建。它不能被写成独立的短读长变异集。真正的线性基线要另外准备，并在 manifest 里写明流程和版本。

各数据文件的许可证以发布方原文为准。本仓库尚未逐份核对许可证文本，因此这里不转写许可条款。核对后写入 `DATA_MANIFEST.json` 和本文件。

## 配置里的起点

- 人类区段起点窗口：`config/regions.yaml`（公开窗口，尚未抽取）
- 大肠杆菌装配登录号：`config/ecoli.yaml`（尚未下载，只计划用于核心/壳/云演示）

## 外部程序

odgi、vg、minimap2、bcftools 只计划在 Docker 镜像里运行。M0 没有运行它们，也不把任何版本号写成已经检测过。

## 界面

视觉语法是本项目自己的，见 `docs/visual-grammar.md`。交互上使用停靠、命令面板和多视图联动这些通用做法。不复制现有基因组浏览器或泛基因组网站的版式、配色、图标和文案。
