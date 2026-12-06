import test from 'node:test'
import assert from 'node:assert/strict'
import { TEMPLATES } from '../../../lib/sim/templates.js'
import { audienceFor, hidePrices, rangeForAssumption } from '../../panel/audience.js'

test('only ideas with sourced buyers get a panel', () => {
  const got = Object.fromEntries(TEMPLATES.map((t) => [t.id, audienceFor({ ...t, template: t.id })?.template ?? null]))
  assert.deepEqual(got, { kitchen: 'kitchen', d2c: null, saas: 'saas', quick: null })
  assert.equal(audienceFor({ template: 'd2c', oneLiner: 'Millet snacks for kids' }).template, 'd2c')
  assert.equal(audienceFor({ template: 'saas', oneLiner: 'Fee collection app for schools' }), null)
  assert.equal(audienceFor({ template: 'kitchen', oneLiner: 'A hair salon' }), null)
  assert.equal(audienceFor({ template: 'kitchen', oneLiner: 'A neighbourhood café' }).template, 'kitchen')
  assert.equal(audienceFor({}), null)
})

test('the founder price in the pitch is hidden, other numbers stay', () => {
  assert.equal(hidePrices('Bowls at ₹1,299 for 22–35 year olds'), 'Bowls at [price hidden] for 22–35 year olds')
  assert.equal(hidePrices('Rs. 229 a bowl, or 500 rupees for two'), '[price hidden] a bowl, or [price hidden] for two')
  assert.equal(hidePrices(undefined), '')
})

test('applying the range divides out the price lever', () => {
  assert.deepEqual(rangeForAssumption({ low: 120, high: 240 }, 229, 1.2), { low: 100, likely: 200, high: 200 })
  assert.deepEqual(rangeForAssumption({ low: 150, high: 300 }, 229), { low: 150, likely: 229, high: 300 })
})
