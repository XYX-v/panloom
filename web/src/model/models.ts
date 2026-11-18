export interface ModelCard {
  generated_by: string;
  source: string;
  gates: { m1_train: boolean; m2_train: boolean };
  scores: null;
  metrics: null;
  threshold: null;
  blind_spot_count: number;
  imputed_cells: number;
  notes: string[];
}

export function trainingClosed(card: ModelCard): boolean {
  return !card.gates.m1_train && !card.gates.m2_train && card.scores == null && card.metrics == null;
}
