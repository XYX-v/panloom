# 大肠杆菌对账失败归因

脚本统计失败 6803 条，下列 30 条按类别轮转抽取。原因只引用对账类别、长度和 K-12 GFF 重复重叠，不编生物学故事。

graph_only 4450，linear_only 2090，allele_mismatch 263，incomparable 0。

| strain | pos | category | kind | in_repeat | reason |
|---|---|---|---|---|---|
| Sakai | 19796 | graph_only | other | True | minigraph --call allele not in minimap2 cs alleles; overlaps K-12 mobile_genetic_element insertion sequence:IS1A |
| Sakai | 226 | linear_only | ins | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 111424 | allele_mismatch | other | False | overlapping graph and linear alleles, different sequence |
| Sakai | 34697 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 302 | linear_only | del | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 192631 | allele_mismatch | other | False | overlapping graph and linear alleles, different sequence |
| Sakai | 50312 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 21299 | linear_only | ins | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 257908 | allele_mismatch | other | True | overlapping graph and linear alleles, different sequence; overlaps K-12 mobile_genetic_element insertion sequence:IS1I |
| Sakai | 75646 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 25715 | linear_only | del | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 349586 | allele_mismatch | other | False | overlapping graph and linear alleles, different sequence |
| Sakai | 77554 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 25766 | linear_only | del | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 367581 | allele_mismatch | other | False | overlapping graph and linear alleles, different sequence |
| Sakai | 127736 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 25805 | linear_only | ins | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 377430 | allele_mismatch | other | False | overlapping graph and linear alleles, different sequence |
| Sakai | 147938 | graph_only | ins | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 34112 | linear_only | del | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 408596 | allele_mismatch | other | False | overlapping graph and linear alleles, different sequence |
| Sakai | 149615 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 42113 | linear_only | ins | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 411076 | allele_mismatch | del | False | overlapping graph and linear alleles, different sequence |
| Sakai | 173446 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 42144 | linear_only | ins | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 438150 | allele_mismatch | other | False | overlapping graph and linear alleles, different sequence |
| Sakai | 184237 | graph_only | other | False | minigraph --call allele not in minimap2 cs alleles |
| Sakai | 42164 | linear_only | ins | False | minimap2 indel/MNV not in minigraph --call |
| Sakai | 564802 | allele_mismatch | other | True | overlapping graph and linear alleles, different sequence; overlaps K-12 mobile_genetic_element insertion sequence:IS3C |
