export const DEMO_REGION = "c4";
export const DEMO_MS = 1500;

export const DEMO_STEPS: readonly { region: string; level: "overview" | "chain" | "node" }[] = [
  { region: DEMO_REGION, level: "overview" },
  { region: DEMO_REGION, level: "chain" },
  { region: DEMO_REGION, level: "node" },
];

export function bubbleMembers(id: string): string[] {
  return id.replace(/^b:/, "").split(".").filter(Boolean);
}

export function bubbleForNode(bubbleIds: readonly string[], nodeId: string): string | null {
  return bubbleIds.find((id) => bubbleMembers(id).includes(nodeId)) ?? null;
}

export function demoFocusId(nodeIds: readonly string[]): string | null {
  if (nodeIds.includes("s349695")) return "s349695";
  return nodeIds[0] ?? null;
}
