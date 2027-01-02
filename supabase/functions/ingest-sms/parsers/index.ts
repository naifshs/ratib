import { alrajhi } from './alrajhi.ts'
import { barq } from './barq.ts'
import { compact } from './compact.ts'
import { generic } from './generic.ts'
import { snb } from './snb.ts'
import type { Parsed, Parser } from './types.ts'

/** One file for each way banks write, tried in order before the generic parser. Add a new one when real messages show it. */
const banks: Parser[] = [alrajhi, barq, snb, compact]

export function parse(text: string, sender: string, receivedAt: Date): Parsed {
  for (const bank of banks) {
    const parsed = bank.parse(text, sender, receivedAt)
    if (parsed) return parsed
  }
  return generic.parse(text, sender, receivedAt)!
}
