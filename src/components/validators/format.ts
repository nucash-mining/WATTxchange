export const pct = (n: number, dp = 1) => `${(n * 100).toFixed(dp)}%`;
export function ago(t: number | null): string {
  if (!t) return '';
  const s = Math.max(0, Date.now() / 1000 - t);
  return s < 60 ? `${Math.round(s)}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}
