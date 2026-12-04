export function acc(value: number | null | undefined, digits = 3): string {
  if (value == null || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function count(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return Math.round(value).toLocaleString("en-US");
}

export function ci(lo: number | null | undefined, hi: number | null | undefined, digits = 3): string {
  if (lo == null || hi == null || Number.isNaN(lo) || Number.isNaN(hi)) return "—";
  return `${lo.toFixed(digits)}–${hi.toFixed(digits)}`;
}
