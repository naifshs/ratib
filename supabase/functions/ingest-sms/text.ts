/** Western digits, no invisible marks, diacritics or tatweel. Banks mix all of these into Arabic messages. */
export const normalize = (s: string) =>
  s.normalize('NFKC')
    .replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u0640\u064B-\u0652\u0670]/g, '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/\u06CC/g, 'ي').replace(/\u06A9/g, 'ك')
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .trim()

/** One letter for each letter, so a position in the folded text is the same position in the original. */
export const fold = (s: string) =>
  [...s].map((c) => {
    const l = c.toLowerCase()
    return l.length === c.length ? l : c
  }).join('').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')

/** Codes and passwords. Too strict is fine here: a rejected message is only not stored. */
const CODE = /رمز|كلمه (?:ال)?(?:مرور|سر)|رقم (?:ال)?(?:تحقق|سري)|كود (?:ال)?(?:تحقق|تفعيل)|(?<![a-z])(?:otp|(?:pass|pin)?codes?|passwords?|one[- ]time (?:pass|pin)|verification)(?![a-z])/

export const isCode = (text: string) => CODE.test(fold(text))

const last4 = (s: string) => `**${s.replace(/[^0-9a-z]/gi, '').slice(-4)}`

/** Hides card, account and IBAN numbers, keeping the last 4 characters. Expects normalized text. */
export const redact = (text: string) =>
  text
    // IBAN, with or without spaces
    .replace(/(?<![a-z0-9])SA\d{2}(?:[ -]?[a-z0-9]){20}(?![a-z0-9])/gi, last4)
    .replace(/(?<![a-z0-9])[a-z]{2}\d{2}[a-z0-9]{11,30}(?![a-z0-9])/gi, last4)
    .replace(/(?<![a-z0-9])[a-z]{2}\d{2}(?:[ -][a-z0-9]{4}){3,7}(?:[ -][a-z0-9]{1,3})?(?![a-z0-9])/gi, last4)
    // Card numbers in groups, and ones the bank has only partly hidden
    .replace(/(?<!\d)\d{4}(?:[ -]\d{4}){2,3}(?:[ -]\d{1,3})?(?!\d)/g, last4)
    .replace(/(?<!\d)\d{4}[ -]\d{6}[ -]\d{5}(?!\d)/g, last4)
    .replace(/(?<!\d)\d{4,8}[*xX•]{2,}\d{2,8}(?!\d)/g, last4)
    // Account numbers written with dashes. A date has 8 digits at most.
    .replace(/(?<!\d)\d{2,9}(?:-\d{2,9}){1,4}(?!\d)/g, (n) => (n.replace(/-/g, '').length > 8 ? last4(n) : n))
    // Shorter numbers named as an account or card
    .replace(/((?:حساب|بطاق[ةه]|[اآ]يبان|account|acct|a\/c|card|iban)[^\s\d]{0,3}(?: ?(?:رقم|no|number))?[ :.#*]{0,4})(\d{5,})/gi,
      (_, label: string, n: string) => label + last4(n))
    // Any other long number, unless it is clearly money such as 1234567.50
    .replace(/(?<!\d)(?!\d{7,9}\.\d{2}(?!\d))\d{7,}/g, last4)
