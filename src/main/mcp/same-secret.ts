import { timingSafeEqual } from 'node:crypto'

/** Whether a client supplied the expected token or key, compared in a time that says nothing of where they differ. */
export function sameSecret(supplied: string, expected: string): boolean {
  const suppliedBytes = Buffer.from(supplied, 'utf8')
  const expectedBytes = Buffer.from(expected, 'utf8')
  return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes)
}
