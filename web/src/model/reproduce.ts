export interface ReproduceCitation {
  label: string;
  doi: string;
  url: string;
}

export interface ReproduceItem {
  id: string;
  region_ids: string[];
  title_zh: string;
  title_en: string;
  ours: Record<string, unknown>;
  published: Record<string, unknown>;
  verdict: string;
  difference_zh: string;
  difference_en: string;
  citation: ReproduceCitation | ReproduceCitation[];
}

export interface ReproduceFile {
  generated_by: string;
  items: ReproduceItem[];
}

export function citationsOf(item: ReproduceItem): ReproduceCitation[] {
  return Array.isArray(item.citation) ? item.citation : [item.citation];
}
