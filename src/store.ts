import { create } from 'zustand'
import { toISO } from './domain/cycle'
import type { Budget, Commitment, DailyExpense, Payment, Settings } from './domain/types'
import * as api from './lib/api'

const DEFAULTS: Settings = { payday: 27, netSalary: 0, savingsTargetPct: 10, language: 'ar', digits: 'latn' }

interface Data {
  settings: Settings
  commitments: Commitment[]
  payments: Payment[]
  budgets: Budget[]
  expenses: DailyExpense[]
}

interface Store extends Data {
  today: string
  status: 'idle' | 'loading' | 'ready' | 'error'
  saveFailed: boolean
  load: () => Promise<void>
  clear: () => void
  dismissError: () => void
  saveSettings: (s: Settings) => Promise<boolean>
  saveCommitment: (c: Commitment) => Promise<boolean>
  deleteCommitment: (id: string) => Promise<boolean>
  /** Adds payments, replacing any already recorded for the same commitment and cycle. */
  pay: (entries: { commitmentId: string; cycleIndex: number; actualAmount: number }[]) => Promise<boolean>
  unpay: (ids: string[]) => Promise<boolean>
}

const EMPTY: Data = { settings: DEFAULTS, commitments: [], payments: [], budgets: [], expenses: [] }
const now = () => toISO(new Date())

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
    clear: () => set({ ...EMPTY, status: 'idle', saveFailed: false }),
    dismissError: () => set({ saveFailed: false }),

    saveSettings: async (settings) => {
      const paydayChanged = settings.payday !== get().settings.payday
      const ok = await commit({ settings }, () => api.saveSettings(settings, paydayChanged))
      if (ok && paydayChanged) await get().load()
      return ok
    },
    saveCommitment: (c) => {
      const rest = get().commitments.filter((x) => x.id !== c.id)
      return commit({ commitments: [...rest, c] }, () => api.saveCommitment(c))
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
    unpay: (ids) =>
      commit({ payments: get().payments.filter((p) => !ids.includes(p.id)) }, () => api.deletePayments(ids)),
  }
})
