import Dexie, { type EntityTable } from 'dexie'
import type { Data } from '../store'
import type { Waiting } from './outbox'

interface Copy {
  key: 'data'
  data: Data
  /** when the server last confirmed it */
  syncedAt: string | null
}

/** The copy of one user's data on this device, and the changes that still have to be sent. */
export function openDevice(userId: string) {
  const db = new Dexie(`ratib-${userId}`) as Dexie & {
    copy: EntityTable<Copy, 'key'>
    outbox: EntityTable<Waiting, 'seq'>
  }
  db.version(1).stores({ copy: 'key', outbox: 'seq' })
  // One at a time, in the order they were asked for
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => PromiseLike<T>) => {
    const result = last.then(work)
    last = result.catch(() => undefined)
    return result
  }
  return {
    read: () => inTurn(async () => ({ copy: await db.copy.get('data'), waiting: await db.outbox.orderBy('seq').toArray() })),
    /** The data and the changes it includes are stored together, or not at all. */
    save: (data: Data, syncedAt: string | null, waiting: readonly Waiting[]) =>
      inTurn(() => db.transaction('rw', db.copy, db.outbox, async () => {
        await db.copy.put({ key: 'data', data, syncedAt })
        await db.outbox.bulkPut([...waiting])
      })),
    settled: (seq: number) => inTurn(() => db.outbox.delete(seq)),
    erase: () => inTurn(() => db.delete()),
    close: () => inTurn(async () => db.close()),
  }
}
export type Device = ReturnType<typeof openDevice>
