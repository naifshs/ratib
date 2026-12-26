import { create } from 'zustand'
import { toISO } from './domain/cycle'
import { BUILT_IN, optionsToSave } from './domain/options'
import type { Budget, Commitment, DailyExpense, ListOption, OptionKind, Payment, Settings } from './domain/types'
import * as api from './lib/api'

const DEFAULTS: Settings = { payday: 27, netSalary: 0, savingsTargetPct: 10, language: 'ar', digits: 'latn' }

interface Data {
  settings: Settings
  commitments: Commitment[]
  payments: Payment[]
  budgets: Budget[]
  expenses: DailyExpense[]
  options: ListOption[]
}

interface Toast {
  text: string
  undo?: () => void
}

interface Store extends Data {
  today: string
  status: 'idle' | 'loading' | 'ready' | 'error'
  saveFailed: boolean
  toast: Toast | null
  load: () => Promise<void>
  clear: () => void
  dismissError: () => void
  showToast: (t: Toast | null) => void
  saveSettings: (s: Settings) => Promise<boolean>
  /** Also keeps any new list values it uses. */
  saveCommitments: (c: Commitment[]) => Promise<boolean>
  saveOptions: (o: ListOption[]) => Promise<boolean>
  /** Renames a list value everywhere; an existing `to` merges the two. */
  renameOption: (kind: OptionKind, from: string, to: string) => Promise<boolean>
  deleteCommitment: (id: string) => Promise<boolean>
  /** Adds payments, replacing any already recorded for the same commitment and cycle. */
  pay: (entries: { commitmentId: string; cycleIndex: number; actualAmount: number }[]) => Promise<boolean>
  unpay: (ids: string[]) => Promise<boolean>
  /** The ids of payments recorded for these commitments and cycles */
  paymentIds: (entries: { commitmentId: string; cycleIndex: number }[]) => string[]
}

const EMPTY: Data = { settings: DEFAULTS, commitments: [], payments: [], budgets: [], expenses: [], options: [] }
const now = () => toISO(new Date())

const merge = (old: ListOption[], rows: ListOption[]) =>
  rows.reduce((all, r) => [...all.filter((o) => o.kind !== r.kind || o.value !== r.value), r], old)

export const useStore = create<Store>()((set, get) => {
  /** Goes up when a save starts and ends, so a load that overlaps one is not trusted. */
  let writes = 0

  /** Shows the change at once, then puts the old data back if the server refuses it. */
  async function commit(change: Partial<Data>, send: () => Promise<void>) {
    const before = Object.fromEntries(Object.keys(change).map((k) => [k, get()[k as keyof Data]])) as Partial<Data>
    set({ ...change, saveFailed: false })
    writes++
    try {
      await send()
      writes++
      return true
    } catch {
      writes++
      set({ ...before, saveFailed: true })
      // Another change may have been saved meanwhile; the server has the truth.
      void get().load()
      return false
    }
  }

  return {
    ...EMPTY,
    today: now(),
    status: 'idle',
    saveFailed: false,
    toast: null,

    load: async () => {
      const today = now()
      if (get().status !== 'ready') set({ status: 'loading' })
      set({ today })
      try {
        const seen = writes
        const data = await api.loadAll(today, DEFAULTS)
        if (seen !== writes) return void setTimeout(() => void get().load(), 500)
        set({ ...data, status: 'ready' })
      } catch {
        // Keep showing data that is already on screen
        if (get().status !== 'ready') set({ status: 'error' })
      }
    },
    clear: () => set({ ...EMPTY, status: 'idle', saveFailed: false, toast: null }),
    dismissError: () => set({ saveFailed: false }),
    showToast: (toast) => set({ toast }),

    saveSettings: async (settings) => {
      const paydayChanged = settings.payday !== get().settings.payday
      const ok = await commit({ settings }, () => api.saveSettings(settings, paydayChanged))
      if (ok && paydayChanged) await get().load()
      return ok
    },
    saveCommitments: (list) => {
      const { commitments, options } = get()
      const added = list.flatMap((c) => optionsToSave(c, options))
      const rest = commitments.filter((x) => !list.some((c) => c.id === x.id))
      return commit({ commitments: [...rest, ...list], options: merge(options, added) }, async () => {
        await api.saveCommitments(list)
        if (added.length) await api.saveOptions(merge([], added))
      })
    },
    saveOptions: (rows) => commit({ options: merge(get().options, rows) }, () => api.saveOptions(rows)),
    renameOption: async (kind, from, to) => {
      const ok = await commit({}, () => api.renameOption(kind, from, to, BUILT_IN[kind].includes(from)))
      if (ok) await get().load()
      return ok
    },
    deleteCommitment: (id) =>
      commit({
        commitments: get().commitments.filter((c) => c.id !== id),
        payments: get().payments.filter((p) => p.commitmentId !== id),
      }, () => api.deleteCommitment(id)),
    pay: (entries) => {
      const existing = get().payments
      const same = (a: Payment, b: { commitmentId: string; cycleIndex: number }) =>
        a.commitmentId === b.commitmentId && a.cycleIndex === b.cycleIndex
      const added = entries.map((e): Payment => ({
        ...e, id: existing.find((p) => same(p, e))?.id ?? crypto.randomUUID(), paidAt: get().today,
      }))
      return commit(
        { payments: [...existing.filter((p) => !entries.some((e) => same(p, e))), ...added] },
        () => api.savePayments(added),
      )
    },
    paymentIds: (entries) => get().payments
      .filter((p) => entries.some((e) => e.commitmentId === p.commitmentId && e.cycleIndex === p.cycleIndex))
      .map((p) => p.id),
    unpay: (ids) =>
      commit({ payments: get().payments.filter((p) => !ids.includes(p.id)) }, () => api.deletePayments(ids)),
  }
})
