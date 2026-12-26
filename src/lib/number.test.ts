import { expect, it } from 'vitest'
import { parseAmount } from './number'

it.each([
  ['1,250.50', 1250.5], ['١٬٢٥٠٫٥', 1250.5], ['٣٠٠', 300], ['0', 0], ['', null], ['12a', null], ['-5', null], ['1.2.3', null],
])('parseAmount(%s)', (text, want) => expect(parseAmount(text)).toBe(want))
