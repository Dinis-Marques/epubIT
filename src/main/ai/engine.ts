import type { z } from 'zod'
import type { EngineId } from '../../shared/types'

/** Uma IA capaz de responder a um pedido com JSON que respeita um esquema. */
export interface Engine {
  id: Exclude<EngineId, 'rules'>
  limits: { chunkChars: number; chunkBlocks: number; sampleChars: number; concurrency: number }
  /** Modelos pequenos enganam-se mais: as decisões que podem perder texto são confirmadas. */
  cautious: boolean
  ask<T>(system: string, schema: z.ZodType<T>, prompt: string, signal?: AbortSignal): Promise<{ data: T; costUSD: number }>
}

/** A IA respondeu, mas a resposta não serve. */
export class Unusable extends Error {}
