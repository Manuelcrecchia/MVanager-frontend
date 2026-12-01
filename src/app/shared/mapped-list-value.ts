// Legacy records may contain a JSON array encoded more than once. Decode only
// the container, preserving order, empty rows and literal text inside each item.
export function decodeListArray(value: unknown): any[] | null {
  let current: unknown = value;
  for (let depth = 0; depth <= 8; depth++) {
    if (Array.isArray(current)) return current;
    if (typeof current !== 'string' || depth === 8) return null;
    try { current = JSON.parse(current); } catch { return null; }
  }
  return null;
}
