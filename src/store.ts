import i18n from 'i18next'
import { create } from 'zustand'
import { accountOf, ownTransfer } from './domain/accounts'
import { toISO } from './domain/cycle'
import { BUILT_IN, optionsToSave, upgrade } from './domain/options'
import { canRecord, enteredByHand, planCommitment, readPlan } from './domain/plans'
import type { Salary } from './domain/salary'
import { autoSpendType, messageDate } from './domain/sms'
import type {
  AccountKey, Budget, Commitment, DailyExpense, IngestToken, ListOption, MerchantRule, OptionKind, Payment, Settings, SmsMessage,
} from './domain/types'
import * as api from './lib/api'
import { openDevice, type Device } from './lib/device'
import { canRetry, createOutbox } from './lib/outbox'

const DEFAULTS: Settings = { payday: 27, savingsTargetPct: 10, language: 'ar', digits: 'latn', autoConfirm: false, mainAccount: '' }

/** What the device keeps a copy of */
export interface Data {
  settings: Settings
  /** one for each update */
  salaries: Salary[]
  commitments: Commitment[]
  payments: Payment[]
  budgets: Budget[]
  /** the current cycle and the ones before it, as far as api.PAST_CYCLES */
  expenses: DailyExpense[]
  options: ListOption[]
  rules: MerchantRule[]
  /** what shows the user's own accounts in bank messages */
  accountKeys: AccountKey[]
  /** every pending bank message, and the latest handled ones */
  messages: SmsMessage[]
  /** the working ingest token, without its value */
  token: IngestToken | null
}

interface Toast {
  text: string
  undo?: () => void
}

interface Store extends Data {
  today: string
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** the server could not be reached the last time */
  offline: boolean
  /** changes that are only on this device so far */
  waiting: number
  /** when the server last confirmed the data shown */
  syncedAt: string | null
  /** false = the device refused to store changes, so they live only while the app is open */
  stored: boolean
  /** why the last change did not go through */
  problem: 'refused' | 'offline' | null
  toast: Toast | null
  /** Opens the user's copy on this device, then updates it. */
  start: (userId: string) => Promise<void>
  /** Sends waiting changes, then loads the server's data. */
  load: () => Promise<void>
  clear: () => void
  /** Deletes this device's copy, with any changes that were not sent. */
  forget: () => Promise<void>
  dismissProblem: () => void
  showToast: (t: Toast | null) => void

  // These show at once and are sent as soon as there is internet.
  /** Replaces the list of updates; only the ones that differ are sent. */
  setSalaries: (list: Salary[]) => void
  /** Also keeps any new list values it uses. */
  saveCommitments: (c: Commitment[]) => void
  deleteCommitment: (id: string) => void
  /** Adds payments, replacing any already recorded for the same commitment and cycle. They count as made today unless `paidAt` says otherwise. */
  pay: (entries: { commitmentId: string; cycleIndex: number; actualAmount: number; paidAt?: string }[]) => void
  unpay: (ids: string[]) => void
  /** The ids of payments recorded for these commitments and cycles */
  paymentIds: (entries: { commitmentId: string; cycleIndex: number }[]) => string[]
  saveExpense: (e: DailyExpense) => void
  deleteExpense: (id: string) => void
  /** An amount of 0 means no budget. */
  saveBudget: (b: Budget) => void
  saveOptions: (o: ListOption[]) => void
  saveAccountKeys: (k: AccountKey[]) => void
  deleteAccountKeys: (keys: string[]) => void
  /** Marks a bank message as handled together with what it records. */
  confirmMessage: (id: string, effects: api.SmsEffects) => void
  ignoreMessage: (id: string) => void
  /** Takes back what a message recorded and puts it on the pending list again. */
  reopenMessage: (id: string) => void

  // These wait for the server, and need internet.
  /** Only a new payday needs internet. */
  saveSettings: (s: Settings) => Promise<boolean>
  /** Renames a list value everywhere; an existing `to` merges the two. */
  renameOption: (kind: OptionKind, from: string, to: string) => Promise<boolean>
  /** Stops the old token and returns a new one, or null if that failed. */
  createToken: () => Promise<string | null>
  revokeToken: () => Promise<boolean>
  /** Deletes everything except settings and the token. */
  resetData: () => Promise<boolean>
  loadBackup: () => Promise<Backup | null>
}
export type Backup = Awaited<ReturnType<typeof api.loadBackup>>

const EMPTY: Data = { settings: DEFAULTS, salaries: [], commitments: [], payments: [], budgets: [], expenses: [], options: [], rules: [], accountKeys: [], messages: [], token: null }
const FRESH = { ...EMPTY, status: 'idle', offline: false, waiting: 0, syncedAt: null, stored: true, problem: null, toast: null } as const
const RETRY_MS = 30_000
/** No answer for this long is shown as no connection, while the request goes on. */
const SLOW_MS = 5_000
const now = () => toISO(new Date())

const merge = (old: ListOption[], rows: ListOption[]) =>
  rows.reduce((all, r) => [...all.filter((o) => o.kind !== r.kind || o.value !== r.value), r], old)
const swap = <T extends { id: string }>(list: T[], row: T) => [...list.filter((x) => x.id !== row.id), row]

export const useStore = create<Store>()((set, get) => {
  /** The open copy. A new one is made for each sign-in, so late answers for an old one are recognised. */
  let open: { device: Device; outbox: ReturnType<typeof createOutbox> } | null = null
  /** Goes up with every change, so a load that overlaps one is not trusted. */
  let changes = 0
  let retry: ReturnType<typeof setTimeout> | undefined

  const data = () => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, get()[k as keyof Data]])) as unknown as Data
  const store = () => open?.device.save(data(), get().syncedAt, open.outbox.waiting)
    .then(() => { if (!get().stored) set({ stored: true }) }, () => set({ stored: false }))

  function lostConnection() {
    set({ offline: true })
    clearTimeout(retry)
    retry = setTimeout(() => void get().load(), RETRY_MS)
  }

  async function noticeSlow<T>(request: Promise<T>): Promise<T> {
    const current = open
    const timer = setTimeout(() => { if (open === current && get().status === 'ready') set({ offline: true }) }, SLOW_MS)
    try { return await request } finally { clearTimeout(timer) }
  }

  /** Shows a change, keeps it on the device, and sends it when possible. */
  function commit(change: Partial<Data>, ...calls: api.Call[]) {
    if (!open) return
    changes++
    open.outbox.add(calls)
    set({ ...change, problem: null, waiting: open.outbox.waiting.length })
    void store()
    void sync()
  }

  /** Sends what is waiting. True when nothing is left. */
  async function sync(): Promise<boolean> {
    const current = open
    if (!current) return false
    if (current.outbox.waiting.length === 0) return true
    const { refused } = await noticeSlow(current.outbox.flush())
    if (open !== current) return false
    const waiting = current.outbox.waiting.length
    set({ waiting })
    if (waiting) lostConnection()
    else set({ offline: false })
    if (refused) {
      // The screen still shows the refused change; the server has the truth.
      set({ problem: 'refused' })
      if (!waiting) void get().load()
    }
    return waiting === 0
  }

  /** For changes only the server can make. Waiting ones go first. */
  async function ask<T>(request: () => Promise<T>): Promise<{ answer: T } | null> {
    set({ problem: null })
    try {
      if (!(await sync())) throw new Error('offline')
      const answer = await request()
      changes++
      await get().load()
      return { answer }
    } catch (e) {
      set({ problem: canRetry(e) ? 'offline' : 'refused' })
      void get().load()
      return null
    }
  }

  const withStatus = (id: string, status: SmsMessage['status']) =>
    get().messages.map((m) => (m.id === id ? { ...m, status } : m))

  /** Not to be filed again: ones the server refused, and ones the user took back. */
  const filed = new Set<string>()
  /** Files purchases from known merchants and transfers between known accounts, if the user turned that on. */
  function fileKnown() {
    if (!get().settings.autoConfirm) return
    for (const m of get().messages) {
      if (readPlan(m)) continue
      if (m.status === 'pending' && !filed.has(m.id) && ownTransfer(m, get().accountKeys)) {
        filed.add(m.id)
        get().confirmMessage(m.id, {})
        continue
      }
      const spendType = autoSpendType(m, get(), get().rules, get().today)
      if (spendType === null || filed.has(m.id)) continue
      filed.add(m.id)
      get().confirmMessage(m.id, { expense: {
        id: crypto.randomUUID(), date: messageDate(m), description: m.merchant!, spendType, amount: m.amount!,
        method: accountOf(m, get().accountKeys) ?? '', smsId: m.id,
      } })
    }
  }

  /**
   * Adds new Tabby and Tamara purchases to the commitments, so that they count right away.
   * Their messages keep waiting until the user has completed them.
   */
  function filePlans() {
    for (const m of get().messages) {
      if (m.status !== 'pending' || filed.has(m.id) || get().commitments.some((c) => c.id === m.id)) continue
      const plan = readPlan(m)
      if (!plan || !canRecord(plan) || enteredByHand(m, plan, get())) continue
      filed.add(m.id)
      get().saveCommitments([planCommitment(m, plan, get(), get().settings.payday, i18n.t(`category.${plan.service}`))])
    }
  }

  return {
    ...FRESH,
    today: now(),

    start: async (userId) => {
      get().clear()
      const device = openDevice(userId)
      const current = open = { device, outbox: createOutbox(api.send, (w) => void device.settled(w.seq).catch(() => undefined)) }
      const saved = await device.read().catch(() => null)
      if (open !== current) return
      if (saved) {
        current.outbox.restore(saved.waiting)
        set({ waiting: saved.waiting.length })
      }
      if (saved?.copy) {
        const { data: d, syncedAt } = saved.copy
        // Copies made before salaries had parts kept one net amount in the settings.
        const { netSalary = 0, ...settings } = d.settings as Settings & { netSalary?: number }
        const legacy: Salary[] = netSalary ? [{ fromCycle: 0, reason: 'first', basic: netSalary, review: null, items: [] }] : []
        set({ ...EMPTY, ...d, commitments: d.commitments.map(upgrade), salaries: d.salaries ?? legacy, settings: { ...DEFAULTS, ...settings }, syncedAt, status: 'ready' })
      }
      // Asks the browser not to clear the copy when space runs low
      void navigator.storage?.persist?.().catch(() => undefined)
      await get().load()
    },
    load: async () => {
      const current = open
      if (!current) return
      clearTimeout(retry)
      const today = now()
      set({ today, ...(get().status === 'ready' ? {} : { status: 'loading' as const }) })
      if (!navigator.onLine && get().status === 'ready') set({ offline: true })
      // The server's data lacks the waiting changes, so it must not replace what is shown.
      if (!(await sync())) return void (open === current && get().status !== 'ready' && set({ status: 'error' }))
      try {
        const seen = changes
        const fresh = await noticeSlow(api.loadAll(today, DEFAULTS))
        if (open !== current) return
        if (seen !== changes) return void setTimeout(() => void get().load(), 500)
        set({ ...fresh, status: 'ready', offline: false, syncedAt: new Date().toISOString() })
        void store()
        filePlans()
        fileKnown()
      } catch {
        if (open !== current) return
        // Keep showing data that is already on screen
        if (get().status === 'ready') lostConnection()
        else set({ status: 'error' })
      }
    },
    clear: () => {
      clearTimeout(retry)
      void open?.device.close().catch(() => undefined)
      open = null
      filed.clear()
      set(FRESH)
    },
    forget: async () => {
      const device = open?.device
      open = null
      await device?.erase().catch(() => undefined)
      get().clear()
    },
    dismissProblem: () => set({ problem: null }),
    showToast: (toast) => set({ toast }),

    setSalaries: (salaries) => {
      const before = get().salaries
      commit({ salaries },
        ...before.filter((x) => !salaries.some((s) => s.fromCycle === x.fromCycle)).map((x) => api.call('deleteSalary', x.fromCycle)),
        ...salaries.filter((s) => !before.includes(s)).map((s) => api.call('saveSalary', s)))
    },
    saveCommitments: (list) => {
      const { commitments, options } = get()
      const added = list.flatMap((c) => optionsToSave(c, options))
      const rest = commitments.filter((x) => !list.some((c) => c.id === x.id))
      commit(
        { commitments: [...rest, ...list], options: merge(options, added) },
        api.call('saveCommitments', list), ...(added.length ? [api.call('saveOptions', merge([], added))] : []),
      )
    },
    deleteCommitment: (id) => {
      // One recorded from a message that still waits would come back with the next load.
      const waits = get().messages.some((m) => m.id === id && m.status === 'pending')
      commit({
        commitments: get().commitments.filter((c) => c.id !== id),
        payments: get().payments.filter((p) => p.commitmentId !== id),
        ...(waits ? { messages: withStatus(id, 'ignored') } : {}),
      }, api.call('deleteCommitment', id), ...(waits ? [api.call('ignoreSms', id)] : []))
    },
    pay: (entries) => {
      const existing = get().payments
      const same = (a: Payment, b: { commitmentId: string; cycleIndex: number }) =>
        a.commitmentId === b.commitmentId && a.cycleIndex === b.cycleIndex
      const added = entries.map((e): Payment => {
        const old = existing.find((p) => same(p, e))
        return { ...e, id: old?.id ?? crypto.randomUUID(), paidAt: e.paidAt ?? get().today, smsId: old?.smsId ?? null }
      })
      commit({ payments: [...existing.filter((p) => !entries.some((e) => same(p, e))), ...added] }, api.call('savePayments', added))
    },
    paymentIds: (entries) => get().payments
      .filter((p) => entries.some((e) => e.commitmentId === p.commitmentId && e.cycleIndex === p.cycleIndex))
      .map((p) => p.id),
    unpay: (ids) => commit({ payments: get().payments.filter((p) => !ids.includes(p.id)) }, api.call('deletePayments', ids)),

    saveExpense: (e) => commit({ expenses: swap(get().expenses, e) }, api.call('saveExpense', e)),
    deleteExpense: (id) => commit({ expenses: get().expenses.filter((e) => e.id !== id) }, api.call('deleteExpense', id)),
    saveBudget: (b) => commit(
      { budgets: [...get().budgets.filter((x) => x.spendType !== b.spendType), b] }, api.call('saveBudget', b)),
    saveOptions: (rows) => commit({ options: merge(get().options, rows) }, api.call('saveOptions', rows)),
    saveAccountKeys: (rows) => {
      commit({ accountKeys: [...get().accountKeys.filter((k) => !rows.some((r) => r.key === k.key)), ...rows] }, api.call('saveAccountKeys', rows))
      fileKnown()
    },
    deleteAccountKeys: (keys) => {
      if (keys.length) commit({ accountKeys: get().accountKeys.filter((k) => !keys.includes(k.key)) }, api.call('deleteAccountKeys', keys))
    },

    confirmMessage: (id, effects) => {
      const { payments, expenses, rules } = get()
      const isNew = (p: Payment) => !payments.some((x) => x.commitmentId === p.commitmentId && x.cycleIndex === p.cycleIndex)
      const { rule } = effects
      commit({
        messages: withStatus(id, 'confirmed'),
        payments: [...payments, ...(effects.payments ?? []).filter(isNew)],
        expenses: effects.expense ? [...expenses, effects.expense] : expenses,
        rules: rule ? [...rules.filter((r) => r.merchantPattern !== rule.merchantPattern), rule] : rules,
      }, api.call('confirmSms', id, effects))
    },
    ignoreMessage: (id) => commit({ messages: withStatus(id, 'ignored') }, api.call('ignoreSms', id)),
    reopenMessage: (id) => {
      filed.add(id)
      commit({
        messages: withStatus(id, 'pending'),
        payments: get().payments.filter((p) => p.smsId !== id),
        expenses: get().expenses.filter((e) => e.smsId !== id),
      }, api.call('reopenSms', id))
    },

    saveSettings: async (settings) => {
      if (settings.payday !== get().settings.payday) return (await ask(() => api.savePayday(settings))) !== null
      if (settings.autoConfirm && !get().settings.autoConfirm) filed.clear()
      commit({ settings }, api.call('saveSettings', settings))
      fileKnown()
      return true
    },
    renameOption: async (kind, from, to) =>
      (await ask(() => api.renameOption(kind, from, to, BUILT_IN[kind].includes(from)))) !== null,
    createToken: async () => (await ask(api.createToken))?.answer ?? null,
    revokeToken: async () => (await ask(api.revokeTokens)) !== null,
    resetData: async () => (await ask(api.resetData)) !== null,
    loadBackup: async () => (await ask(() => api.loadBackup(get().today, DEFAULTS)))?.answer ?? null,
  }
})
