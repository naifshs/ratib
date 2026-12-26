import { describe, expect, it } from 'vitest'
import type { Call } from './api'
import { canRetry, createOutbox, ServerError } from './outbox'

const change = (id: string): Call => ({ name: 'deleteExpense', args: [id] })
/** `answer` decides what the server says to each change. */
function setup(answer: (id: string) => Error | null = () => null) {
  const sent: unknown[] = [], settled: unknown[] = []
  const box = createOutbox(async ({ args }) => {
    await Promise.resolve()
    const error = answer(args[0] as string)
    if (error) throw error
    sent.push(args[0])
  }, (w) => settled.push(w.args[0]))
  return { box, sent, settled, left: () => box.waiting.map((w) => w.args[0]) }
}

describe('waiting changes', () => {
  it('are sent in order, once, also when flushed twice', async () => {
    const { box, sent, settled } = setup()
    box.add([change('1'), change('2')])
    const both = [box.flush(), box.flush()]
    box.add([change('3')])
    await Promise.all(both)
    expect(sent).toEqual(['1', '2', '3'])
    expect(settled).toEqual(['1', '2', '3'])
  })
  it('stay, in order, while there is no internet', async () => {
    let online = false
    const { box, sent, left } = setup((id) => (id === '2' && !online ? new ServerError('no answer', 0) : null))
    box.add([change('1'), change('2'), change('3')])
    expect(await box.flush()).toEqual({ refused: false, blocked: true })
    expect([sent, left()]).toEqual([['1'], ['2', '3']])
    online = true
    expect(await box.flush()).toEqual({ refused: false, blocked: false })
    expect(sent).toEqual(['1', '2', '3'])
  })
  it('are dropped only when the server refuses them', async () => {
    const { box, sent, settled, left } = setup((id) => (id === '1' ? new ServerError('bad value', 400) : null))
    box.add([change('1'), change('2')])
    expect((await box.flush()).refused).toBe(true)
    expect([sent, settled, left()]).toEqual([['2'], ['1', '2'], []])
  })
  it('come before newer ones after a restart', async () => {
    const { box, sent } = setup()
    box.add([change('new')])
    box.restore([{ ...change('old'), seq: 5 }])
    await box.flush()
    expect(sent).toEqual(['old', 'new'])
  })
  it('keep rising numbers even if the clock moves back', () => {
    const { box } = setup()
    box.restore([{ ...change('old'), seq: Date.now() + 1e9 }])
    box.add([change('a'), change('b')])
    const seq = box.waiting.map((w) => w.seq)
    expect(seq).toEqual([...seq].sort((a, b) => a - b))
    expect(new Set(seq).size).toBe(3)
  })
  it('can be tried again after lost connections, expired sessions and server trouble', () => {
    expect([0, 401, 408, 429, 500, 503].map((s) => canRetry(new ServerError('', s)))).not.toContain(false)
    expect([400, 403, 404, 409, 422].map((s) => canRetry(new ServerError('', s)))).not.toContain(true)
    expect(canRetry(new TypeError('Failed to fetch'))).toBe(true)
  })
})
