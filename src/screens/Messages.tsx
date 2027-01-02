import { ChevronDown, CreditCard, ArrowLeftRight, Ban, CircleHelp, MessageSquareText, ReceiptText, ShoppingBag, Undo2, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import MessageSheet from '../components/MessageSheet'
import { Segments } from '../components/ui'
import { useMessages, type Reading } from '../lib/messages'
import { readPlan } from '../domain/plans'
import type { SmsKind, SmsMessage } from '../domain/types'
import { unknownNumbers } from '../domain/accounts'
import { messageDate } from '../domain/sms'
import { useFormat } from '../lib/format'
import { useStore } from '../store'

const ICONS: Record<SmsKind, LucideIcon> = {
  purchase: ShoppingBag, bill_payment: ReceiptText, transfer_out: ArrowLeftRight, transfer_in: ArrowLeftRight,
  refund: Undo2, declined: Ban, unknown: CircleHelp,
}
const VIEWS = ['pending', 'handled'] as const
type View = (typeof VIEWS)[number]

export default function Messages() {
  const { t } = useTranslation()
  const f = useFormat()
  const { messages, token, accountKeys } = useStore()
  const unlinked = unknownNumbers(messages, accountKeys)
  const { read } = useMessages()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState<string | null>(null)
  const view: View = params.get('view') === 'handled' ? 'handled' : 'pending'
  const pending = messages.filter((m) => m.status === 'pending')
  const handled = messages.filter((m) => m.status !== 'pending').sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
  const shown = messages.find((m) => m.id === open)

  return (
    <>
      <h1 className="mb-4 px-1 text-2xl font-bold">{t('sms.title')}</h1>
      <Segments label={t('sms.title')} value={view} onChange={(v: View) => setParams({ view: v }, { replace: true })}
        options={[['pending', pending.length ? t('sms.pendingCount', { n: f.num(pending.length) }) : t('sms.pending')], ['handled', t('sms.handled')]]} />

      {unlinked.length > 0 && (
        <Link to="/accounts" className="card mt-4 flex min-h-16 items-center gap-3 px-5 py-3">
          <CreditCard size={22} strokeWidth={1.8} className="shrink-0 text-main" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t('accounts.unknown')}</span>
            <span dir="ltr" className="block truncate text-sm text-muted rtl:text-end">{unlinked.flatMap((g) => g.numbers).map((n) => `*${n}`).join('  ·  ')}</span>
          </span>
          <ChevronDown size={18} className="-rotate-90 text-muted rtl:rotate-90" aria-hidden />
        </Link>
      )}

      {view === 'pending' ? (
        pending.length ? (
          <ul className="mt-4 space-y-3">
            {pending.map((m) => <li key={m.id}><Pending m={m} reading={read(m)} onOpen={() => setOpen(m.id)} /></li>)}
          </ul>
        ) : (
          <div className="card mt-4 p-6 text-center">
            <MessageSquareText size={28} strokeWidth={1.6} className="mx-auto text-muted" aria-hidden />
            <p className="mt-3">{t(token ? 'sms.none' : 'sms.notConnected')}</p>
            {!token && <Link to="/settings" className="btn-main mt-4">{t('sms.connect')}</Link>}
          </div>
        )
      ) : handled.length ? (
        <ul className="card mt-4 py-1">
          {handled.map((m) => <li key={m.id}><Handled m={m} onOpen={() => setOpen(m.id)} /></li>)}
        </ul>
      ) : <p className="card mt-4 p-5 text-muted">{t('sms.noneHandled')}</p>}
      {shown && <MessageSheet m={shown} onClose={() => setOpen(null)} />}
    </>
  )
}

function Icon({ kind }: { kind: SmsKind }) {
  const I = ICONS[kind]
  return <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sunk text-muted"><I size={20} strokeWidth={1.8} /></span>
}

/** The amount as the message states it, in its own currency */
function Amount({ m }: { m: SmsMessage }) {
  const { t } = useTranslation()
  const f = useFormat()
  const plan = readPlan(m)
  const amount = plan ? plan.each ?? plan.total : m.amount
  if (amount === null) return <span className="shrink-0 text-sm text-muted">{t('sms.noAmount')}</span>
  return (
    <span className={`shrink-0 font-semibold whitespace-nowrap ${m.kind === 'declined' ? 'text-muted line-through' : ''}`}>
      <bdi>{f.num(amount)}</bdi> <span className="text-[0.7em] font-normal opacity-75">{plan || m.currency === null || m.currency === 'SAR' ? f.currency : m.currency}</span>
    </span>
  )
}

function Pending({ m, reading, onOpen }: { m: SmsMessage; reading: Reading; onOpen: () => void }) {
  const { t } = useTranslation()
  const f = useFormat()
  const { ignore, accountOf, nameOf } = useMessages()
  const account = accountOf(m)
  const { question, quick, plan, second } = reading
  const name = nameOf(m)
  const kind = plan ? t(`category.${plan.service}`) : m.merchant && t(`sms.kind.${m.kind}`)
  return (
    <article className="card p-4" aria-label={name}>
      <div className="flex items-center gap-3">
        <Icon kind={m.kind} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-sm text-muted">{kind && `${kind} · `}{f.date(messageDate(m))}{account && ` · ${account}`}</p>
        </div>
        <Amount m={m} />
      </div>
      <div className="mt-3 rounded-2xl bg-sunk px-4 py-3">
        <p dir="auto" className="line-clamp-3 text-sm break-words whitespace-pre-line">{m.redactedText}</p>
      </div>
      {question && <p className="mt-3 px-1 text-[0.9375rem]">{question}</p>}
      <div className="mt-3 flex gap-2">
        {quick && <button className="btn-main min-w-0 flex-1" onClick={quick.run}><span className="truncate">{quick.label}</span></button>}
        {second ? <button className="btn-soft" onClick={second.run}>{second.label}</button>
          : !plan && <button className={`${quick ? 'btn-soft' : 'btn-main flex-1'}`} onClick={onOpen}>{t(quick ? 'sms.edit' : 'sms.review')}</button>}
        <button className="btn px-3 text-muted" onClick={() => ignore(m)}>{t('sms.ignore')}</button>
      </div>
    </article>
  )
}

function Handled({ m, onOpen }: { m: SmsMessage; onOpen: () => void }) {
  const f = useFormat()
  const { outcome, nameOf } = useMessages()
  return (
    <button type="button" onClick={onOpen} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-start">
      <Icon kind={m.kind} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{nameOf(m)}</span>
        <span className="block truncate text-sm text-muted">{f.date(messageDate(m))} · {outcome(m)}</span>
      </span>
      <Amount m={m} />
    </button>
  )
}
