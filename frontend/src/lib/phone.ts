/** Accepts 07..., 7..., 2567... or +2567... and returns +256 form, or null. */
export function normalizeUgPhone(raw: string): string | null {
  const d = raw.replace(/[^\d+]/g, "");
  let n = d.startsWith("+") ? d.slice(1) : d;
  if (n.startsWith("0")) n = `256${n.slice(1)}`;
  else if (n.length === 9) n = `256${n}`;
  return /^256[37]\d{8}$/.test(n) ? `+${n}` : null;
}
