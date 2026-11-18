export const DEMO_REGION = "c4";
export const DEMO_MS = 1500;

export const DEMO_STEPS: readonly { region: string; level: "overview" | "chain" | "node" | "base" }[] = [
  { region: DEMO_REGION, level: "overview" },
  { region: DEMO_REGION, level: "chain" },
  { region: DEMO_REGION, level: "node" },
  { region: DEMO_REGION, level: "base" },
];
