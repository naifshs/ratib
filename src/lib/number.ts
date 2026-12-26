/** Reads a typed amount, accepting Arabic-Indic digits and separators. null if it is not a number. */
export function parseAmount(text: string): number | null {
  const s = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/٫/g, '.')
    .replace(/[٬,\s]/g, '')
  return /^\d+(\.\d+)?$|^\.\d+$/.test(s) ? Number(s) : null
}
