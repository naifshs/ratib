import { expect, it } from 'vitest'
import ar from './ar.json'
import en from './en.json'

/** Plural suffixes differ by language, so they are compared without them. */
const keys = (o: object, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`.replace(/_(zero|one|two|few|many|other)$/, '')])

it('Arabic and English have the same strings', () => {
  expect([...new Set(keys(ar))].sort()).toEqual([...new Set(keys(en))].sort())
})
