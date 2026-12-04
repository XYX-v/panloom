export interface Region {
  id: string;
  symbol: string;
  chrom: string;
  start: number;
  end: number;
  status: "not_extracted" | "extracted";
}

export interface Assembly {
  strain: string;
  accession: string;
  status: "not_downloaded" | "downloaded";
}

export const ECOLI_ID = "ecoli";

export interface Source {
  id: string;
  url: string;
}

/** Public starting windows. Must match config/regions.yaml. */
export const REGIONS: readonly Region[] = [
  { id: "c4", symbol: "C4", chrom: "chr6", start: 31980000, end: 32050000, status: "extracted" },
  { id: "mhc-ii", symbol: "MHC class II", chrom: "chr6", start: 32510000, end: 32600000, status: "extracted" },
  { id: "amy1", symbol: "AMY1", chrom: "chr1", start: 103690000, end: 103780000, status: "extracted" },
  { id: "lpa", symbol: "LPA", chrom: "chr6", start: 160525000, end: 160655000, status: "extracted" },
  { id: "kir", symbol: "KIR", chrom: "chr19", start: 54750000, end: 54840000, status: "extracted" },
  { id: "cfh", symbol: "CFH/CFHR", chrom: "chr1", start: 196740001, end: 196850000, status: "extracted" },
];

/** Assemblies in config/ecoli.yaml. The first five are the original demo set. */
export const ASSEMBLIES: readonly Assembly[] = [
  { strain: "K-12 MG1655", accession: "GCF_000005845.2", status: "downloaded" },
  { strain: "Sakai", accession: "GCF_000008865.2", status: "downloaded" },
  { strain: "CFT073", accession: "GCF_000007445.1", status: "downloaded" },
  { strain: "NCTC86", accession: "GCF_002007705.1", status: "downloaded" },
  { strain: "IAI39", accession: "GCF_000026345.1", status: "downloaded" },
  { strain: "536", accession: "GCF_000013305.1", status: "downloaded" },
  { strain: "UTI89", accession: "GCF_000013265.1", status: "downloaded" },
  { strain: "APEC O1", accession: "GCF_000014845.1", status: "downloaded" },
  { strain: "E2348/69", accession: "GCF_000026545.1", status: "downloaded" },
  { strain: "EDL933", accession: "GCF_000732965.1", status: "downloaded" },
  { strain: "55989", accession: "GCF_000026245.1", status: "downloaded" },
  { strain: "IAI1", accession: "GCF_000026265.1", status: "downloaded" },
  { strain: "ED1a", accession: "GCF_000026305.1", status: "downloaded" },
  { strain: "UMN026", accession: "GCF_000026325.1", status: "downloaded" },
  { strain: "SE15", accession: "GCF_000010485.1", status: "downloaded" },
  { strain: "HS", accession: "GCF_000017765.1", status: "downloaded" },
  { strain: "BL21(DE3)", accession: "GCF_000009565.1", status: "downloaded" },
  { strain: "TW14359", accession: "GCF_000022225.1", status: "downloaded" },
];

/** URLs copied from the checked startup notes. Sizes are intentionally absent. */
export const SOURCES: readonly Source[] = [
  { id: "hprc", url: "https://github.com/human-pangenomics/hpp_pangenome_resources" },
  {
    id: "sv",
    url: "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.sv.gfa.gz",
  },
  {
    id: "wave",
    url: "https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/minigraph-cactus/v2.1/hprc-v2.1-mc-grch38/hprc-v2.1-mc-grch38.wave.vcf.gz",
  },
  {
    id: "gencode",
    url: "https://ftp.ebi.ac.uk/pub/databases/gencode/Gencode_human/release_47/gencode.v47.annotation.gtf.gz",
  },
  {
    id: "ncbi-ecoli",
    url: "https://api.ncbi.nlm.nih.gov/datasets/v2/genome/accession/",
  },
  {
    id: "giab-hg002-bed",
    url: "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark_noinconsistent.bed",
  },
  {
    id: "giab-hg002-vcf",
    url: "https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz",
  },
  {
    id: "hgsvc3",
    url: "https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/",
  },
  {
    id: "ucsc-rest",
    url: "https://api.genome.ucsc.edu",
  },
];

export function parseRegionsYaml(text: string): Region[] {
  return parseBlocks(text, (body) => {
    const status = field(body, "status");
    if (status !== "not_extracted" && status !== "extracted") throw new Error(`region status ${status}`);
    return {
      id: field(body, "id"),
      symbol: field(body, "symbol"),
      chrom: field(body, "chrom"),
      start: numberField(body, "start"),
      end: numberField(body, "end"),
      status,
    };
  });
}

export function parseAssembliesYaml(text: string): Assembly[] {
  return parseBlocks(text, (body) => {
    const status = field(body, "status");
    if (status !== "not_downloaded" && status !== "downloaded") throw new Error(`assembly status ${status}`);
    return {
      strain: field(body, "strain"),
      accession: field(body, "accession"),
      status,
    };
  });
}

function parseBlocks<T>(text: string, build: (body: string) => T): T[] {
  const parts = text.split(/\n(?=\s*- )/);
  const out: T[] = [];
  for (const part of parts) {
    if (!/^\s*- /.test(part)) continue;
    out.push(build(part));
  }
  if (out.length === 0) throw new Error("no blocks");
  return out;
}

function field(body: string, key: string): string {
  const match = body.match(new RegExp(`^\\s*(?:-\\s*)?${key}:\\s*(.+?)\\s*$`, "m"));
  if (!match) throw new Error(`missing ${key}`);
  return match[1];
}

function numberField(body: string, key: string): number {
  const value = Number(field(body, key));
  if (!Number.isInteger(value)) throw new Error(`bad ${key}`);
  return value;
}
