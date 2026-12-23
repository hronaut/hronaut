import { z } from 'zod'
import { utils } from 'tronweb'

// TRON transactions and their integrity check, which the adapter in main and the signer process both make.

const TronContractSchema = z.object({
  type: z.string().min(1).max(128),
  parameter: z.object({
    type_url: z.string().max(256).optional(),
    value: z.record(z.string(), z.unknown())
  }).passthrough()
}).passthrough()

export const TronTransactionSchema = z.object({
  txID: z.string().regex(/^[a-fA-F0-9]{64}$/),
  raw_data_hex: z.string().regex(/^[a-fA-F0-9]+$/),
  raw_data: z.object({
    contract: z.array(TronContractSchema).min(1).max(64),
    ref_block_bytes: z.string().max(32).optional(),
    ref_block_hash: z.string().max(64).optional(),
    expiration: z.number().int().positive().optional(),
    timestamp: z.number().int().positive().optional()
  }).passthrough(),
  signature: z.array(z.string()).max(16).optional(),
  visible: z.boolean().optional()
}).passthrough()

export type TronContract = z.infer<typeof TronContractSchema>
type TronTransaction = z.infer<typeof TronTransactionSchema>

function cloneTransaction(value: unknown): Record<string, unknown> {
  let serialized: string
  try {
    serialized = JSON.stringify(value)
  } catch {
    throw new Error('Tron transaction must be serializable')
  }
  if (Buffer.byteLength(serialized) > 1_000_000) throw new Error('Tron transaction is too large')
  return JSON.parse(serialized) as Record<string, unknown>
}

export function parsedTronTransaction(value: unknown): TronTransaction {
  return TronTransactionSchema.parse(cloneTransaction(value))
}

export function assertTronTransactionIntegrity(transaction: TronTransaction): void {
  try {
    if (utils.transaction.txCheck(transaction)) return
  } catch {
    // Report one sanitized integrity error for malformed or substituted representations.
  }
  throw new Error('Tron transaction integrity check failed')
}

export function validatedTronTransaction(value: unknown): TronTransaction {
  const transaction = parsedTronTransaction(value)
  assertTronTransactionIntegrity(transaction)
  return transaction
}
