import type { Call } from './api'

/** A change that has not reached the server yet. `seq` keeps the order in which changes were made. */
export interface Waiting extends Call {
  seq: number
}

/** An answer from the server that was not a success. Status 0 means there was no answer. */
export class ServerError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

/** Whether trying again can help. Anything unclear is kept, so that no change is lost. */
export const canRetry = (e: unknown) =>
  !(e instanceof ServerError) || e.status === 0 || e.status >= 500 || [401, 408, 429].includes(e.status)

/** Sends changes one by one, in order. A refused change is dropped; one that has to wait holds back the rest. */
export function createOutbox(send: (call: Call) => Promise<void>, onSettled: (w: Waiting) => void) {
  let queue: Waiting[] = []
  let running: Promise<{ refused: boolean; blocked: boolean }> | null = null

  async function run() {
    let refused = false, blocked = false
    while (queue[0]) {
      const next = queue[0]
      try {
        await send(next)
      } catch (e) {
        blocked = canRetry(e)
        if (blocked) break
        refused = true
      }
      queue = queue.slice(1)
      onSettled(next)
    }
    return { refused, blocked }
  }

  return {
    get waiting() { return queue },
    restore: (saved: Waiting[]) => { queue = [...saved, ...queue] },
    add(calls: Call[]) {
      // The clock can move back; the order must not.
      const first = Math.max(Date.now(), (queue.at(-1)?.seq ?? 0) + 1)
      queue = [...queue, ...calls.map((c, i): Waiting => ({ ...c, seq: first + i }))]
    },
    async flush() {
      let result
      // A change added just as a run ends needs another one.
      do result = await (running ??= run().finally(() => { running = null }))
      while (!result.blocked && queue.length)
      return result
    },
  }
}
