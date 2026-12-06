/*
 * Two checks on a drafted assumption sheet that code makes, not the AI. Pure code: no AI call.
 *
 * 1. How the idea sells (channelOf). The cloud-kitchen platform fee band (18% to 30%) is the Swiggy / Zomato
 *    commission. It is only true when the founder sells through an aggregator. The channel is read from the
 *    founder's own words, never from the AI:
 *      aggregator named  -> the band applies, as before
 *      only direct sales -> the band is swapped for the band's `direct` range (payment gateway fees)
 *      neither           -> the band applies, with a caveat that says it assumes an aggregator
 *
 * 2. One unit everywhere (oneUnit). The engine multiplies price x purchases per customer, and reads capacity and
 *    cost per unit in that same unit. A monthly subscription priced "₹2,500 a month" with 24 lunches in it is ONE
 *    purchase a month at ₹2,500, not 24. Left alone, the AI's 24 makes every subscriber worth ₹60,000 a month.
 *    For a subscription, code sets purchases to 1 and converts capacity and cost written per delivery into
 *    subscriptions, using the AI's own deliveries per month. Every change says so in the assumption's note.
 */

const AGGREGATOR = /\b(swiggy|zomato|aggregators?|magicpin|eatsure|ondc|uber\s?eats|amazon|flipkart|meesho|myntra|nykaa|ajio|blinkit|zepto|instamart|bigbasket|jiomart|marketplaces?)\b/i
const DIRECT = /\b(whats\s?app|instagram|insta|telegram|facebook|own\s+(web)?site|our\s+(web)?site|website|own\s+app|our\s+app|direct(ly)?|walk-?ins?|over\s+the\s+phone|phone\s+orders?|call\s+to\s+order|dms?|in\s+person|door\s+to\s+door)\b/i

/** How the founder says they sell: 'aggregator', 'direct' or 'unknown'. Read from their words only. */
export function channelOf(idea) {
  const s = String(idea ?? '')
  if (AGGREGATOR.test(s)) return 'aggregator'
  if (DIRECT.test(s)) return 'direct'
  return 'unknown'
}

/**
 * The benchmark pack as it applies to this idea. A band marked `channel: "aggregator"` is replaced by its `direct`
 * range when the founder sells only direct. Returns the pack to use and a caveat (or null).
 */
export function packForIdea(pack, idea) {
  const fee = pack?.ranges?.platformFee
  if (!fee || fee.channel !== 'aggregator') return { pack, channel: channelOf(idea), caveat: null }
  const channel = channelOf(idea)
  if (channel === 'direct' && fee.direct) {
    return { pack: { ...pack, ranges: { ...pack.ranges, platformFee: fee.direct } }, channel, caveat: null }
  }
  const caveat = channel === 'unknown'
    ? `The platform fee assumes you sell on Swiggy or Zomato (${Math.round(fee.low * 100)}% to ${Math.round(fee.high * 100)}%). If you sell direct, on WhatsApp or your own site, change it to your payment gateway fee.`
    : null
  return { pack, channel, caveat }
}

const MONTHLY_PRICE = /(\/\s*(mo|month)\b|\b(a|per|each|every)\s+month\b|\bmonthly\b|\bp\.?\s?m\.?\b|\bmonthly\s+(plan|subscription|fee))/i
const SUBSCRIPTION = /\b(subscriptions?|subscribe|subscribers?|membership|monthly\s+plan)\b/i
// a capacity written per delivery, not per subscriber: "200 meals a day", "50 boxes a week"
const PER_DELIVERY = /\b(meals?|orders?|deliver(y|ies)|tiffins?|boxes|box|lunch(es)?|dinners?|breakfasts?|plates?|thalis?|bowls?|bottles?|packs?|sessions?|classes|class|rides?|washes|wash|visits?|units?)\b/i

const find = (list, key) => list.find((a) => a.key === key)
const words = (a) => `${a?.quote ?? ''} ${a?.note ?? ''}`

/** Is this a subscription billed once a month? From the unit, the founder's price words, or the idea itself. */
export function isMonthlySubscription({ unit, idea, assumptions }) {
  const price = find(assumptions, 'price')
  if (MONTHLY_PRICE.test(price?.quote ?? '')) return true
  if (unit === 'subscriber') return true
  return SUBSCRIPTION.test(String(idea ?? '')) && MONTHLY_PRICE.test(String(idea ?? ''))
}

const scale = (a, by, note) => ({
  ...a,
  low: Math.max(1, Math.round(a.low * by)),
  likely: Math.max(1, Math.round(a.likely * by)),
  high: Math.max(1, Math.round(a.high * by)),
  note: `${a.note} ${note}`.trim().slice(0, 300),
})

/**
 * Puts price, purchases per customer, capacity and cost per unit in one unit. Returns a new list; never mutates.
 * Only acts on a monthly subscription whose purchases per customer is clearly more than one a month.
 */
export function oneUnit(assumptions, { unit, idea }) {
  if (!isMonthlySubscription({ unit, idea, assumptions })) return assumptions
  const orders = find(assumptions, 'ordersPerCustomer')
  const price = find(assumptions, 'price')
  const cap = find(assumptions, 'capacity')
  // deliveries in one month of the subscription: the AI's own count when it gave one, else the founder's period
  // ("200 meals a day" is one a day, so 30 a month); null when neither says
  const counted = orders && orders.likely > 1.5 ? orders.likely : null
  const period = PERIOD_DELIVERIES[cap?.converted ?? ''] ?? PERIOD_DELIVERIES[periodOf(cap?.quote)] ?? null
  const per = counted ?? period
  const next = assumptions.map((a) => {
    if (a.key === 'ordersPerCustomer' && a.source !== 'your_input') {
      if (a.low === 1 && a.likely === 1 && a.high === 1) return a
      return {
        key: a.key, low: 1, likely: 1, high: 1, source: 'ai_guess',
        note: counted ? `A monthly subscription is one purchase a month; the AI had counted ${Math.round(counted)} deliveries.` : 'A monthly subscription is one purchase a month.',
        flag: 'subscription: one purchase a month',
      }
    }
    if (a.key === 'capacity' && PER_DELIVERY.test(words(a))) {
      if (!per) return { ...a, flag: 'check: capacity should count subscribers' }
      return { ...scale(a, 1 / per, `Converted to subscriptions: ${Math.round(a.likely).toLocaleString('en-IN')} a month ÷ ${Math.round(per)} deliveries per subscriber. Check it.`), flag: 'converted to subscriptions' }
    }
    // a cost far below what one delivery could cost at this price was written per delivery: make it per subscription
    if (a.key === 'unitCost' && price && per && a.likely * per <= price.likely * 1.5 && a.likely < price.likely / 3) {
      return { ...scale(a, per, `Converted to one month of the subscription (${Math.round(per)} deliveries a month each). Check it.`), flag: 'converted to subscriptions' }
    }
    return a
  })
  return next.every((a, i) => a === assumptions[i]) ? assumptions : next // nothing to fix: the same sheet back
}

// how many deliveries a month one subscriber gets, from the period the founder wrote their capacity in
const PERIOD_DELIVERIES = { 'per day x 30': 30, day: 30, 'per week x 4.33': 52 / 12, week: 52 / 12 }
const periodOf = (quote) => (/\b(a|per|each|every)\s+day\b|\bdaily\b/i.test(quote ?? '') ? 'day' : /\b(a|per|each|every)\s+week\b|\bweekly\b/i.test(quote ?? '') ? 'week' : '')
