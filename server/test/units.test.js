import test from 'node:test'
import assert from 'node:assert/strict'
import { channelOf, oneUnit, packForIdea, isMonthlySubscription } from '../src/features/model/units.js'
import { benchmarkFor } from '../src/features/model/benchmarks.js'
import { builder } from '../src/features/model/agents.js'
import { buildFallback } from '../src/features/model/fallbacks.js'

const TIFFIN = 'A tiffin subscription for students near Anna University, home-style lunch delivered by 1 pm, ₹2,500 a month, ordered on WhatsApp. I have ₹5 lakh to start and can cook 200 meals a day.'
const MILLET = 'Healthy millet bowls for office workers in OMR, sold on Swiggy, Zomato and our own WhatsApp line.'

// what the AI actually returned for TIFFIN on 2026-12-06 (vertex, gemini-3.5-flash), trimmed to the fields that matter
const TIFFIN_DRAFT = {
  name: 'Anna University Tiffin Service', oneLiner: 'Home-style lunch subscription for students.', unit: 'subscriber',
  assumptions: [
    { key: 'unitCost', low: 625, likely: 1250, high: 1875, note: 'Food and packaging at 40% to 60% of price.' },
    { key: 'platformFee', low: 0.02, likely: 0.05, high: 0.1, note: 'Low since orders are via WhatsApp.' },
    { key: 'ordersPerCustomer', low: 12, likely: 24, high: 36, note: 'Weekday lunches delivered per subscriber in a month.' },
    { key: 'cac', low: 150, likely: 300, high: 500, note: 'WhatsApp groups and flyers.' },
    { key: 'churn', low: 0.125, likely: 0.25, high: 0.4, note: 'Exams and holidays.' },
    { key: 'marketSize', low: 2000, likely: 5000, high: 10000, note: 'Students near Guindy.' },
    { key: 'fixedCosts', low: 25000, likely: 50000, high: 80000, note: 'Kitchen rent and a helper.' },
  ],
  stated: [
    { key: 'price', value: 2500, quote: '₹2,500 a month' },
    { key: 'capacity', value: 6000, quote: 'cook 200 meals a day' },
    { key: 'capital', value: 500000, quote: '₹5 lakh to start' },
  ],
  competitors: [], caveats: [],
}
const get = (out, key) => out.assumptions.find((a) => a.key === key)

test('channel comes from the founder\'s words: aggregator wins, then direct, else unknown', () => {
  assert.equal(channelOf(MILLET), 'aggregator')
  assert.equal(channelOf(TIFFIN), 'direct')
  assert.equal(channelOf('Orders through our own website and Instagram DMs'), 'direct')
  assert.equal(channelOf('Healthy millet bowls for office workers'), 'unknown')
})

test('the kitchen fee band is the aggregator commission only when the founder sells on one', () => {
  const kitchen = benchmarkFor('kitchen')
  assert.equal(packForIdea(kitchen, MILLET).pack.ranges.platformFee.low, 0.18)
  assert.equal(packForIdea(kitchen, MILLET).caveat, null)
  const direct = packForIdea(kitchen, TIFFIN)
  assert.equal(direct.pack.ranges.platformFee.high, 0.025)
  assert.match(direct.pack.ranges.platformFee.url, /^https:\/\//)
  assert.equal(kitchen.ranges.platformFee.low, 0.18, 'the shared pack is never mutated')
  const unknown = packForIdea(kitchen, 'Healthy millet bowls for office workers')
  assert.equal(unknown.pack.ranges.platformFee.low, 0.18)
  assert.match(unknown.caveat, /assumes you sell on Swiggy or Zomato/)
  // a pack without a channel-bound band is left alone
  assert.equal(packForIdea(benchmarkFor('saas'), TIFFIN).pack, benchmarkFor('saas'))
})

test('the tiffin idea: one purchase a month, capacity in subscribers, fee is the gateway, price stays ₹2,500', () => {
  const out = builder.normalize(TIFFIN_DRAFT, { idea: TIFFIN, template: 'kitchen' })
  const orders = get(out, 'ordersPerCustomer')
  assert.deepEqual([orders.low, orders.likely, orders.high], [1, 1, 1])
  assert.equal(orders.flag, 'subscription: one purchase a month')
  const cap = get(out, 'capacity')
  assert.equal(cap.likely, 250, '6,000 meals a month / 24 per subscriber')
  assert.equal(cap.source, 'your_input', 'still the founder\'s figure, converted')
  assert.match(cap.note, /Converted to subscriptions/)
  assert.ok(get(out, 'platformFee').high <= 0.025, 'WhatsApp orders carry no aggregator commission')
  assert.equal(get(out, 'unitCost').likely, 1250, 'already per subscription: not converted')
  assert.equal(get(out, 'price').likely, 2500)
  // revenue per subscriber per month is what the founder charges, not 24 times it
  assert.equal(get(out, 'price').likely * orders.likely, 2500)
})

test('a cost written per delivery is converted to one month of the subscription', () => {
  const sheet = [
    { key: 'price', low: 2500, likely: 2500, high: 2500, source: 'your_input', quote: '₹2,500 a month', note: 'You wrote it.' },
    { key: 'ordersPerCustomer', low: 20, likely: 22, high: 26, source: 'ai_guess', note: 'Weekday lunches.' },
    { key: 'unitCost', low: 50, likely: 60, high: 80, source: 'ai_guess', note: 'Per meal: rice, dal, sabzi, box.' },
  ]
  const out = oneUnit(sheet, { unit: 'subscriber', idea: 'tiffin' })
  assert.equal(out.find((a) => a.key === 'unitCost').likely, 1320, '₹60 a meal x 22 meals')
  assert.equal(sheet[2].likely, 60, 'the input is never mutated')
})

test('per-order businesses are left exactly as drafted', () => {
  const sheet = [
    { key: 'price', low: 199, likely: 229, high: 269, source: 'ai_guess', note: 'Per bowl.' },
    { key: 'ordersPerCustomer', low: 3, likely: 5, high: 8, source: 'ai_guess', note: 'Orders a month.' },
    { key: 'capacity', low: 3000, likely: 3600, high: 4000, source: 'your_input', quote: '120 meals a day', note: 'You wrote it.' },
  ]
  assert.equal(oneUnit(sheet, { unit: 'order', idea: MILLET }), sheet)
  assert.equal(isMonthlySubscription({ unit: 'order', idea: MILLET, assumptions: sheet }), false)
})

test('a subscription already drafted as one purchase a month is left alone (the SaaS case)', () => {
  const sheet = [
    { key: 'price', low: 1499, likely: 1999, high: 2999, source: 'ai_guess', note: 'Per clinic per month.' },
    { key: 'ordersPerCustomer', low: 1, likely: 1, high: 1, source: 'ai_guess', note: 'One subscription a month.' },
    { key: 'capacity', low: 2000, likely: 3000, high: 4000, source: 'ai_guess', note: 'Clinics the team can support.' },
  ]
  assert.equal(oneUnit(sheet, { unit: 'subscriber', idea: 'Clinic booking, billed monthly' }), sheet)
})

test('a capacity already in subscribers is not divided again', () => {
  const sheet = [
    { key: 'price', low: 2500, likely: 2500, high: 2500, source: 'your_input', quote: '₹2,500 a month', note: 'x' },
    { key: 'ordersPerCustomer', low: 20, likely: 24, high: 26, source: 'ai_guess', note: 'Lunches.' },
    { key: 'capacity', low: 200, likely: 200, high: 200, source: 'your_input', quote: '200 subscribers', note: 'You wrote: "200 subscribers"' },
  ]
  assert.equal(oneUnit(sheet, { unit: 'subscriber', idea: 'tiffin' }).find((a) => a.key === 'capacity').likely, 200)
})

test('the no-AI fallback uses the gateway fee for a direct seller and says so for an unknown channel', () => {
  const direct = buildFallback({ idea: TIFFIN, template: 'kitchen' }, 'no key')
  assert.ok(get(direct, 'platformFee').high <= 0.025)
  const unknown = buildFallback({ idea: 'Healthy millet bowls for office workers in OMR', template: 'kitchen' }, 'no key')
  assert.ok(get(unknown, 'platformFee').low >= 0.18)
  assert.ok(unknown.caveats.some((c) => /Swiggy or Zomato/.test(c)))
})

test('the tiffin idea as the v2.3 prompt drafts it (one purchase, widened): exactly 1, and 200 meals a day is 200 subscribers', () => {
  const draft = {
    ...TIFFIN_DRAFT,
    assumptions: TIFFIN_DRAFT.assumptions.map((a) => (a.key === 'ordersPerCustomer' ? { ...a, low: 1, likely: 1, high: 1, note: 'One monthly subscription.' } : a)),
  }
  const out = builder.normalize(draft, { idea: TIFFIN, template: 'kitchen' })
  const orders = get(out, 'ordersPerCustomer')
  assert.deepEqual([orders.low, orders.likely, orders.high], [1, 1, 1], 'not widened to 0.5 to 1.5')
  assert.equal(get(out, 'capacity').likely, 200, '6,000 a month / 30 deliveries (one a day)')
  assert.equal(get(out, 'capacity').flag, 'converted to subscriptions')
})

test('a per-delivery capacity with no period and no delivery count is flagged, not guessed', () => {
  const sheet = [
    { key: 'price', low: 999, likely: 999, high: 999, source: 'your_input', quote: '₹999 a month', note: 'x' },
    { key: 'ordersPerCustomer', low: 1, likely: 1, high: 1, source: 'ai_guess', note: 'Monthly box.' },
    { key: 'capacity', low: 500, likely: 500, high: 500, source: 'your_input', quote: '500 boxes', note: 'You wrote: "500 boxes"' },
  ]
  const cap = oneUnit(sheet, { unit: 'subscriber', idea: 'snack box' }).find((a) => a.key === 'capacity')
  assert.equal(cap.likely, 500)
  assert.equal(cap.flag, 'check: capacity should count subscribers')
})
