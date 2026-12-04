"""Turn the E. coli minigraph GFA and GAF walks into a window view.

Occupancy is how many of the five GAF walks contain the node. Nodes on no
walk are unassigned, not cloud. Full sequences stay in the GFA on disk.
"""

from __future__ import annotations

import json
from pathlib import Path

from ecoli_download import fasta_name, parse_assemblies
from ecoli_gaf import MIN_MAPQ, allele_nodes, gaf_records, jaccard, map_interval, ordered_walk_from_gaf, walk_from_gaf
from ecoli_genes import gene_intervals
from ecoli_graph import FASTA, RAW, WORK
from extract_window import layout
from rgfa_cut import _meta

ROOT = Path(__file__).resolve().parents[1]
GFA = WORK / "ecoli.gfa"
EXAMPLES = ("lacZ", "stx2A", "eae")


def main() -> None:
    assemblies = parse_assemblies((ROOT / "config" / "ecoli.yaml").read_text(encoding="utf-8"))
    nodes, edges = load_gfa(GFA)
    lengths = {node["id"]: node["length"] for node in nodes}
    backbone = [
        node["id"]
        for node in sorted(
            (node for node in nodes if node["sr"] == 0 and node["so"] is not None),
            key=lambda node: (node["so"], node["id"]),
        )
    ]
    walks = {}
    ordered_walks = {}
    bed_walks = {}
    records_by_acc = {}
    compare = {}
    for item in assemblies:
        name = FASTA.get(item["accession"]) or fasta_name(item)
        raw_records = gaf_records(WORK / f"{name}.gaf", min_mapq=0, primary_only=False)
        records = gaf_records(WORK / f"{name}.gaf")
        records_by_acc[item["accession"]] = records
        gaf_walk = walk_from_gaf(records, lengths)
        ordered_walks[item["accession"]] = ordered_walk_from_gaf(records, lengths)
        bed = walk_nodes(backbone, WORK / f"{name}.call.bed")
        walks[item["accession"]] = gaf_walk
        bed_walks[item["accession"]] = bed
        compare[item["accession"]] = {
            "gaf_records_total": len(raw_records),
            "gaf_records_kept": len(records),
            "gaf_nodes": len(gaf_walk),
            "bed_nodes": len(bed),
            "gaf_only": len(gaf_walk - bed),
            "bed_only": len(bed - gaf_walk),
            "jaccard": round(jaccard(gaf_walk, bed), 4),
        }
    occupancy = {node["id"]: 0 for node in nodes}
    masks = {node["id"]: 0 for node in nodes}
    for index, item in enumerate(assemblies):
        for node_id in walks[item["accession"]]:
            if node_id in occupancy:
                occupancy[node_id] += 1
                masks[node_id] |= 1 << index
    n_strains = len(assemblies)
    core = shell = cloud = unassigned = 0
    for node in nodes:
        count = occupancy[node["id"]]
        node["occupancy"] = count
        node["mask"] = masks[node["id"]]
        if count == 0:
            unassigned += 1
        elif count == n_strains:
            core += 1
        elif count == 1:
            cloud += 1
        else:
            shell += 1
    graph = {
        "reference": "NC_000913.3",
        "start": 1,
        "end": (backbone_end(nodes, backbone) if backbone else 1),
        "nodes": nodes,
        "edges": edges,
        "backbone": backbone,
    }
    placed = layout(graph)
    payload = {
        "format": "panloom.minigraph-window",
        "format_version": 2,
        "region_id": "ecoli",
        "reference": "NC_000913.3",
        "start": graph["start"],
        "end": graph["end"],
        "layout": "reference-anchored. Rank-0 x is SO. Other x is the mean of placed neighbors. y is hop distance from the backbone. This is not an odgi layout.",
        "path_note": "Walks come from minigraph GAF vertex paths of the same assemblies that built the graph. Occupancy is the construction result, not an independent sample. --call BED is only a comparison. This is not pggb and not the haplotype imputation training set.",
        "gaf_filter": {"tp": "A:P", "min_mapq": MIN_MAPQ},
        "paths": [
            {
                "name": item["strain"],
                "accession": item["accession"],
                "nodes": ordered_walks[item["accession"]],
            }
            for item in assemblies
        ],
        "nodes": [
            {
                "id": node["id"],
                "length": node["length"],
                "sn": node["sn"],
                "so": node["so"],
                "sr": node["sr"],
                "x": placed[node["id"]][0],
                "y": placed[node["id"]][1],
                "backbone": node["id"] in set(backbone),
                "occupancy": occupancy[node["id"]],
                "mask": masks[node["id"]],
                "preview": node["preview"],
            }
            for node in nodes
        ],
        "edges": edges,
        "backbone": backbone,
        "node_classes": {"core": core, "shell": shell, "cloud": cloud, "unassigned": unassigned},
        "walk_compare": compare,
    }
    out = ROOT / "results" / "ecoli"
    out.mkdir(parents=True, exist_ok=True)
    (out / "graph.json").write_text(json.dumps(payload), encoding="utf-8")
    gene_payload = map_genes(assemblies, records_by_acc, lengths)
    (out / "gene_nodes.json").write_text(json.dumps(gene_payload), encoding="utf-8")
    unassigned_payload = unassigned_report(nodes, occupancy, walks)
    (out / "unassigned.json").write_text(json.dumps(unassigned_payload, indent=2), encoding="utf-8")
    view = {
        "region_id": "ecoli",
        "reference": payload["reference"],
        "start": payload["start"],
        "end": payload["end"],
        "node_count": len(payload["nodes"]),
        "edge_count": len(payload["edges"]),
        "backbone_count": len(backbone),
        "path_count": len(payload["paths"]),
        "node_classes": payload["node_classes"],
        "nodes": [
            {
                "id": node["id"],
                "length": node["length"],
                "so": node["so"],
                "sr": node["sr"],
                "x": node["x"],
                "y": node["y"],
                "backbone": node["backbone"],
                "occupancy": node["occupancy"],
                "mask": node["mask"],
                "preview": node["preview"],
            }
            for node in payload["nodes"]
        ],
        "edges": [{"from": edge["from"], "to": edge["to"]} for edge in payload["edges"]],
        "backbone": backbone,
        "paths": [
            {"name": path["name"], "accession": path["accession"], "nodes": path["nodes"]}
            for path in payload["paths"]
        ],
    }
    (ROOT / "web" / "public" / "regions" / "ecoli.graph.json").write_text(json.dumps(view), encoding="utf-8")
    pangenome = json.loads((out / "pangenome.json").read_text(encoding="utf-8"))
    pangenome["graph"] = {
        "minigraph": json.loads((out / "graph_manifest.json").read_text(encoding="utf-8"))["minigraph"],
        "node_count": view["node_count"],
        "edge_count": view["edge_count"],
        "path_count": view["path_count"],
        "node_classes": payload["node_classes"],
        "walk_compare": compare,
        "gaf_filter": payload["gaf_filter"],
        "same_assemblies": True,
    }
    (out / "pangenome.json").write_text(json.dumps(pangenome), encoding="utf-8")
    public = json.loads((ROOT / "web" / "public" / "regions" / "ecoli.json").read_text(encoding="utf-8"))
    public["graph"] = {
        "minigraph": pangenome["graph"]["minigraph"],
        "node_count": view["node_count"],
        "edge_count": view["edge_count"],
        "path_count": view["path_count"],
        "node_classes": payload["node_classes"],
        "same_assemblies": True,
    }
    by_example = {gene["name"]: gene for gene in gene_payload["examples"]}
    for row in public["examples"]:
        mapped = by_example.get(row["name"])
        if mapped:
            row["nodes"] = mapped["nodes"]
            row["by_strain"] = mapped["by_strain"]
            row["status"] = mapped["status"]
            row["unmapped"] = mapped["unmapped"]
    (ROOT / "web" / "public" / "regions" / "ecoli.json").write_text(json.dumps(public), encoding="utf-8")
    print(json.dumps({
        "node_count": view["node_count"],
        "node_classes": payload["node_classes"],
        "walk_compare": compare,
        "gene_counts": gene_payload["counts"],
        "unassigned": unassigned_payload["count"],
    }, indent=2))


def map_genes(assemblies: list[dict], records_by_acc: dict[str, list[dict]], lengths: dict[str, int]) -> dict:
    intervals = [gene_intervals(RAW / item["accession"] / "genomic.gff") for item in assemblies]
    names = sorted(set().union(*intervals))
    rows = []
    present_mapped = present_unmapped = absent = 0
    for name in names:
        by_strain = []
        status = []
        union: list[str] = []
        seen: set[str] = set()
        for index, item in enumerate(assemblies):
            interval = intervals[index].get(name)
            if interval is None:
                by_strain.append([])
                status.append("absent")
                absent += 1
                continue
            mapped = map_interval(
                records_by_acc[item["accession"]],
                lengths,
                interval["chrom"],
                interval["start"] - 1,
                interval["end"],
            )
            by_strain.append(mapped)
            if mapped:
                status.append("mapped")
                present_mapped += 1
                for node_id in mapped:
                    if node_id not in seen:
                        seen.add(node_id)
                        union.append(node_id)
            else:
                status.append("unmapped")
                present_unmapped += 1
        rows.append({"name": name, "by_strain": by_strain, "status": status, "nodes": union, "unmapped": [item == "unmapped" for item in status]})
    example_set = set(EXAMPLES)
    return {
        "method": "A RefSeq gene Name interval is mapped through minigraph GAF vertex walks. The gene sits inside the node; node bounds are not gene bounds. Names are not clustered by nucleotide identity. This is not pggb and not the haplotype imputation training set.",
        "counts": {
            "named_genes": len(names),
            "present_mapped": present_mapped,
            "present_unmapped": present_unmapped,
            "absent": absent,
        },
        "examples": [row for row in rows if row["name"] in example_set],
        "genes": rows,
    }


def unassigned_report(nodes: list[dict], occupancy: dict[str, int], walks: dict[str, set[str]]) -> dict:
    rows = []
    for node in nodes:
        if occupancy[node["id"]] != 0:
            continue
        rows.append({
            "id": node["id"],
            "sn": node["sn"],
            "so": node["so"],
            "length": node["length"],
            "sr": node["sr"],
            "in_any_gaf": any(node["id"] in walk for walk in walks.values()),
        })
    return {
        "count": len(rows),
        "note": "These GFA nodes are on no GAF walk, including a remap with -l 1000. They are leftover construction fragments, not a biological cloud class, and not caused by the mapping length cutoff. Sakai plasmids are not in the graph.",
        "nodes": rows,
    }


def load_gfa(path: Path) -> tuple[list[dict], list[dict]]:
    nodes: list[dict] = []
    edges: list[dict] = []
    with path.open(encoding="utf-8") as handle:
        for line in handle:
            if not line or line[0] in "H#":
                continue
            if line[0] == "S":
                node = _meta(line)
                tab1 = line.find("\t")
                tab2 = line.find("\t", tab1 + 1)
                tab3 = line.find("\t", tab2 + 1)
                end = tab3 if tab3 >= 0 else len(line) - 1
                node["preview"] = line[tab2 + 1 : end][:48]
                node["backbone"] = node["sr"] == 0
                nodes.append(node)
            elif line[0] == "L":
                parts = line.rstrip("\n").split("\t")
                edges.append({"from": parts[1], "to": parts[3], "from_orient": parts[2], "to_orient": parts[4]})
    return nodes, edges


def walk_nodes(backbone: list[str], bed: Path) -> set[str]:
    present = set(backbone)
    index = {node_id: i for i, node_id in enumerate(backbone)}
    for line in bed.read_text(encoding="utf-8").splitlines():
        if not line:
            continue
        cols = line.split("\t")
        src = cols[3].lstrip(">")
        sink = cols[4].lstrip(">")
        alleles = allele_nodes(cols[5])
        if src not in index or sink not in index:
            present.update(alleles)
            continue
        left, right = index[src], index[sink]
        if left > right:
            left, right = right, left
        for node_id in backbone[left + 1 : right]:
            present.discard(node_id)
        present.update(alleles)
        present.add(src)
        present.add(sink)
    return present


def backbone_end(nodes: list[dict], backbone: list[str]) -> int:
    by_id = {node["id"]: node for node in nodes}
    last = by_id[backbone[-1]]
    return last["so"] + last["length"]


if __name__ == "__main__":
    main()
