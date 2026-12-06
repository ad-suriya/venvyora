import { useState } from 'react'
import { Check, Loader2, Sparkles } from 'lucide-react'
import { Card, CardHead, Badge, Button } from '@/components/ui/index.jsx'
import { useVenture, pct } from '@/lib/venture.jsx'
import { buyerPanel, modelContext } from '../model-api/api.js'
import { aiPanelNote } from '../model-api/adapters.js'
import { hidePrices, rangeForAssumption } from './audience.js'

const rupee = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`

/**
 * The server's AI buyer panel (POST /api/model/panel): synthetic buyers built in code from sourced audience profiles and
 * interviewed by a model, price questions first. `audience` comes from audienceFor(); the parent keys this by venture, so one
 * idea's result can never be applied to another.
 */
export default function AiPanel({ audience }) {
  const { venture, results, update } = useVenture()
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState(null)
  const [error, setError] = useState('')
  if (!venture || !results) return null

  const priceA = venture.assumptions.find((a) => a.key === 'price')
  const applied = panel?.status === 'ok' && priceA?.note === aiPanelNote(panel)

  async function run() {
    setBusy(true); setError(''); setPanel(null)
    try {
      const ctx = modelContext(venture, results)
      ctx.idea = { ...ctx.idea, pitch: hidePrices(ctx.idea.pitch) }
      setPanel(await buyerPanel(ctx, audience.template))
    } catch { setError('The panel could not run. Check the server and AI key in Settings, then try again.') }
    setBusy(false)
  }
  const apply = () => update((v) => ({
    assumptions: v.assumptions.map((a) => (a.key === 'price' ? { ...a, ...rangeForAssumption(panel, a.likely, v.levers.priceMult ?? 1), source: 'ai', note: aiPanelNote(panel) } : a)),
  }))

  return (
    <Card as="section" aria-labelledby="ai-panel-title">
      <CardHead title="AI buyer panel" meta={`Buyers for this idea: ${audience.label}.`}>
        <Button size="sm" variant="white" onClick={run} disabled={busy}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} {panel ? 'Run again' : 'Run the AI panel'}</Button>
      </CardHead>
      <h2 id="ai-panel-title" className="sr-only">AI buyer panel</h2>
      {error && <p role="alert" className="text-[13px] text-down">{error}</p>}
      {!panel && !error && <p role="status" className="text-[13px] text-ink-3">{busy ? 'Interviewing buyers. This can take a few minutes.' : 'Not run yet. This needs the server and an AI key.'}</p>}

      {panel?.status === 'skipped' && (
        <div role="status" className="rounded-[14px] bg-wash p-3.5 text-[13.5px]">
          <Badge tone="warn">skipped</Badge>
          <p className="mt-2 text-ink-2">{panel.note}</p>
        </div>
      )}

      {panel?.status === 'ok' && (
        <div className="grid gap-4">
          <p className="text-[12px] text-ink-3">{panel.label}</p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[['Acceptable from', rupee(panel.low)], ['Acceptable up to', rupee(panel.high)], ['Optimal price', rupee(panel.optimal)], ['Would buy', pct(panel.buyRate)]].map(([l, v]) => (
              <div key={l} className="rounded-[14px] bg-wash p-3"><dt className="text-[12px] text-ink-3">{l}</dt><dd className="num mt-1 text-[20px] tracking-[-.03em]">{v}</dd></div>
            ))}
          </dl>
          <p className="text-[13.5px] text-ink-2">
            {panel.valid} of {panel.seats} interviews passed the checks. Your price, {rupee(panel.founderPriceInr)}, is {panel.priceInsideRange ? 'inside' : 'outside'} the acceptable range.
            About <span className="num">{pct(panel.trialShare)}</span> of your reachable market would ever try it (a weak AI guess; the simulation does not use it).
          </p>
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Buyer panel results by audience profile</caption>
            <thead><tr className="text-[11.5px] uppercase tracking-[.06em] text-ink-3"><th scope="col" className="pb-2 pr-3 font-normal">Audience</th><th scope="col" className="pb-2 pr-3 font-normal">Seats</th><th scope="col" className="pb-2 pr-3 font-normal">Would buy</th><th scope="col" className="pb-2 font-normal">Top objection</th></tr></thead>
            <tbody>
              {panel.byProfile.map((p) => (
                <tr key={p.profile_id} className="border-t border-rule align-top">
                  <th scope="row" className="py-2 pr-3 font-medium">{p.name}</th>
                  <td className="num py-2 pr-3">{p.seats}</td>
                  <td className="num py-2 pr-3">{pct(p.buyRate)}</td>
                  <td className="py-2 text-ink-2">{p.topObjection}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {panel.quotes?.length > 0 && <ul className="space-y-1 text-[13px] text-ink-2">{panel.quotes.map((q) => <li key={q.who}><span className="text-ink-3">{q.who}:</span> {q.text}</li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            {applied ? <Badge tone="up"><Check size={12} /> Applied to the price assumption</Badge> : <Button onClick={apply}>Use {rupee(panel.low)}–{rupee(panel.high)} as the price range</Button>}
          </div>
        </div>
      )}
    </Card>
  )
}
