/*
 * Which ideas the buyer panel has sourced buyers for, and the maths for applying its range. No imports, so it runs in Node tests.
 * Keep AUDIENCES in step with server/src/features/model/audiences/*.json: the template alone is not enough (the d2c file
 * holds snack buyers, so a skincare idea must not be priced by them).
 */
const AUDIENCES = {
  kitchen: { label: 'people who order food delivery', match: /\b(kitchens?|food|caf[eé]s?|restaurants?|meals?|lunch|dinner|bakery|tiffins?|juices?|tea|coffee|bowls?|biryani|thalis?|dosas?)(?![\p{L}])/iu },
  d2c: { label: 'healthy snack buyers', match: /\b(snacks?|snacking|makhana|millets?|namkeen|granola)\b/i },
  saas: { label: 'clinics and diagnostic labs', match: /\b(clinics?|dental|dentists?|diagnostics?|diagnostic labs?|pathology)\b/i },
}

export const COVERED = 'food delivery, healthy snacks, and software for clinics or labs'

/** { template, label } when sourced buyers exist for this idea, otherwise null. Never falls back to another market's buyers. */
export function audienceFor(venture) {
  const a = Object.hasOwn(AUDIENCES, venture.template) ? AUDIENCES[venture.template] : null
  return a?.match.test(`${venture.name ?? ''} ${venture.oneLiner ?? ''}`) ? { template: venture.template, label: a.label } : null
}

/** Rupee amounts in the pitch would show buyers the founder's price before the price questions. */
export const hidePrices = (text = '') => text.replace(/(?:₹|\brs\.?|\binr)\s*\d[\d,.]*(?:\s*(?:k|lakhs?)\b)?|\b\d[\d,.]*\s*(?:rupees|rs|inr)\b/gi, '[price hidden]')

/** The panel's prices are what buyers pay; the assumption is stored before the price lever, so the lever is divided out. */
export function rangeForAssumption(panel, likely, priceMult = 1) {
  const low = Math.round(panel.low / priceMult), high = Math.round(panel.high / priceMult)
  return { low, likely: Math.min(Math.max(likely, low), high), high }
}

/** Notes left by the removed sample panel, whose ranges were only multiples of the founder's own price. */
export const isOldPanelNote = (note) => Boolean(note?.startsWith('Customer panel (synthetic)'))
