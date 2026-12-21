// Match the product's trim and NFC rules before comparing with the current name.
export function normalizeName(raw: string) {
  const bytes = new TextEncoder()
  if (bytes.encode(raw).length > 4096 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(raw) ||
    /(?![\u200c\u200d])\p{Cf}/u.test(raw)) return null
  const name = raw.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '').normalize('NFC')
  if (bytes.encode(name).length > 1024 || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)) return null
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name)
  return Array.from(segments).length <= 24 ? name : null
}
