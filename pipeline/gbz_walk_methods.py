"""Three GBZ window walk extract methods. Run only where the GBZ file exists.

This machine does not download the 5.49 GB GBZ. GitHub Actions or a
user-placed file may call main(). Methods:

1. vg chunk -T — collapses identical local walks to thread_i (current).
2. vg chunk without -T, then vg paths --fasta / --extract-gbwt names.
3. vg gbwt -S -L -Z roster, then try named sample extract. If names do not
   appear on the window subgraph, sample_map stays not_obtained.

Never invent haplotype walks from the SV rGFA.
"""

from __future__ import annotations

IMAGE = "quay.io/vgteam/vg:v1.64.0"
METHODS = (
    {
        "id": "chunk_t",
        "command": "vg chunk -x graph.gbz -p GRCh38#0#{chrom}:{start}-{end} -T -t 1",
        "note": "Writes thread_i plus frequencies to .annotate.txt. Does not recover sample IDs.",
    },
    {
        "id": "chunk_paths",
        "command": "vg chunk -x graph.gbz -p GRCh38#0#{chrom}:{start}-{end} -t 1 | vg paths -v - -M",
        "note": "Metadata TSV SAMPLE column. Empty SAMPLE stays not_obtained.",
    },
    {
        "id": "gbwt_samples",
        "command": "vg gbwt -S -L -Z graph.gbz",
        "note": "Cohort roster only. Does not map window thread_i onto those samples.",
    },
    {
        "id": "paths_list_metadata",
        "command": "vg paths -x graph.gbz --metadata --haplotype-paths",
        "note": "Haplotype metadata TSV. vg 1.64 treats --list and --metadata as two output formats, so they are not combined. Window filter is chrom in NAME/LOCUS.",
    },
    {
        "id": "gbwt_path_names",
        "command": "vg gbwt -Z graph.gbz -T",
        "note": "vg gbwt --path-names. --list-names only lists contig/sample names with -C or -S.",
    },
    {
        "id": "chunk_gbwt_name",
        "command": "vg chunk -x graph.gbz -e region.bed -c 0 --gbwt-name FILE",
        "note": "On vg 1.64 --gbwt-name is an input GBWT for -T, not an output of path names. Without -T, haplotype names are read from the chunk .vg.",
    },
    {
        "id": "find_paths_by",
        "command": "vg find -x graph.gbz -n NODE; vg paths --extract-gaf --haplotype-paths",
        "note": "vg find has no --paths-by. Window node from vg find -p, then vg paths on that subgraph.",
    },
)


def method_ids() -> list[str]:
    return [item["id"] for item in METHODS]


if __name__ == "__main__":
    import json

    print(json.dumps({"image": IMAGE, "methods": METHODS, "local_gbz": "not_obtained"}, indent=2))
