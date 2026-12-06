import { Link } from 'react-router-dom'
import { Badge, Button, Card, CardHead, Empty } from '@/components/ui/index.jsx'
import { useVenture } from '@/lib/venture.jsx'
import AiPanel from './AiPanel.jsx'
import { audienceFor, COVERED, isOldPanelNote } from './audience.js'

const QUESTIONS = [
  'At what price would it be so cheap that you would doubt the quality?',
  'At what price would it feel like a bargain?',
  'At what price would it start to feel expensive, but you would still consider it?',
  'At what price would it be too expensive to consider?',
]

export default function Panel() {
  const { venture, results } = useVenture()
  if (!venture || !results) return null

  const audience = audienceFor(venture)
  const oldRange = isOldPanelNote(venture.assumptions.find((a) => a.key === 'price')?.note)

  return (
    <div className="grid gap-4">
      <div className="card-ink silk grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <Badge tone="warn">synthetic buyers</Badge>
          <h2 className="mt-4 text-[30px] leading-tight tracking-[-.035em]">Ask buyers what it should cost, before they see your price.</h2>
          <p className="mt-3 max-w-[56ch] text-[14px] text-white/65">An AI plays buyers built from sourced income and spending data. Each answers four price questions, then sees your price and says whether they would buy.</p>
        </div>
        <ol className="space-y-2 self-center">
          {QUESTIONS.map((q, i) => (
            <li key={q} className="flex gap-3 rounded-[14px] bg-white/[.06] p-3 text-[13.5px]">
              <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-white text-[11px] text-ink">{i + 1}</span>{q}
            </li>
          ))}
        </ol>
      </div>

      {oldRange && (
        <Card role="status">
          <CardHead title="Check your price range" meta="It came from an earlier sample panel that based its answers on your own price, so it is not evidence.">
            <Link to="/app/assumptions"><Button size="sm" variant="white">Edit the price</Button></Link>
          </CardHead>
        </Card>
      )}

      {audience
        ? <AiPanel key={venture.id} audience={audience} />
        : (
          <>
            <Empty title="No buyer panel for this idea yet" hint={`Sourced buyers cover ${COVERED}. Test your price with real customers instead.`} />
            <Link to="/app/validate" className="justify-self-center"><Button>Plan a price test</Button></Link>
          </>
        )}
      <p className="text-center text-[12px] text-ink-3">Synthetic answers count as an AI guess in the Evidence Score. A real pre-order test is still the proof.</p>
    </div>
  )
}
