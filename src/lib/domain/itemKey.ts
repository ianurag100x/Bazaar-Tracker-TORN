/** Normalized item name: trimmed, lower-case, single spaces. FIFO groups by this. */
export function itemKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}
