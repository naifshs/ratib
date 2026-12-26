import { generic } from './generic.ts'
import type { Parsed, Parser } from './types.ts'

/**
 * One file per bank, tried in order before the generic parser.
 * Empty until real messages show what each bank writes: add `parsers/<bank>.ts` and list it here.
 */
const banks: Parser[] = []

export function parse(text: string, sender: string, receivedAt: Date): Parsed {
  for (const bank of banks) {
    const parsed = bank.parse(text, sender, receivedAt)
    if (parsed) return parsed
  }
  return generic.parse(text, sender, receivedAt)!
}
