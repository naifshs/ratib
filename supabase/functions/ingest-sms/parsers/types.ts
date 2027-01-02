export type Kind = 'purchase' | 'bill_payment' | 'transfer_out' | 'transfer_in' | 'refund' | 'declined' | 'unknown'

export interface Parsed {
  kind: Kind
  /** null when the message does not state one clear amount: it is never guessed */
  amount: number | null
  currency: string | null
  merchant: string | null
  /** yyyy-MM-dd, or null when the message has no date or the date can be read in two ways */
  occurredOn: string | null
  /** the bank, when only its messages look like this. Used if the iPhone does not say who sent it. */
  sender?: string
}

export interface Parser {
  name: string
  /** null = this is not one of this parser's messages */
  parse: (text: string, sender: string, receivedAt: Date) => Parsed | null
}
