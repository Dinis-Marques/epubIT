import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { MODELS } from '../../shared/types'
import { UserError } from '../errors'
import { type Engine, Unusable } from './engine'

export function claudeEngine(client: Anthropic, model: string): Engine {
  const price = MODELS.find((m) => m.id === model) ?? MODELS[0]
  return {
    id: 'claude',
    limits: { chunkChars: 45_000, chunkBlocks: 400, sampleChars: 120_000, concurrency: 4 },
    cautious: false,
    async ask(system, schema, prompt, signal) {
      try {
        const msg = await client.beta.messages.stream({
          model,
          max_tokens: 32_000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system,
          output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
          messages: [{ role: 'user', content: prompt }]
        }, { signal }).finalMessage()
        const u = msg.usage
        const costUSD = ((u.input_tokens + (u.cache_creation_input_tokens ?? 0)) * price.input + u.output_tokens * price.output) / 1e6
        if (msg.stop_reason !== 'end_turn') throw new Unusable(String(msg.stop_reason))
        const text = msg.content.filter((b) => b.type === 'text').at(-1)?.text ?? ''
        const parsed = schema.safeParse(JSON.parse(text))
        if (!parsed.success) throw new Unusable('schema')
        return { data: parsed.data, costUSD }
      } catch (e) {
        signal?.throwIfAborted()
        // Os erros da API já foram repetidos pelo SDK. O resto são respostas inutilizáveis.
        if (e instanceof Anthropic.APIError) throw claudeError(e)
        throw e instanceof Unusable ? e : new Unusable((e as Error).message)
      }
    }
  }
}

export function claudeError(e: unknown): Error {
  if (e instanceof Anthropic.AuthenticationError) return new UserError('A chave da API não é válida. Verifica-a nas definições.')
  if (e instanceof Anthropic.PermissionDeniedError) return new UserError('Esta chave não tem acesso ao modelo escolhido.')
  if (e instanceof Anthropic.RateLimitError) return new UserError('Limite de pedidos atingido. Espera um pouco e tenta de novo.')
  if (e instanceof Anthropic.APIConnectionError) return new UserError('Sem ligação ao serviço de IA. Verifica a internet, ou usa outro modo.')
  if (e instanceof Anthropic.APIError) {
    if (/credit balance/i.test(e.message)) return new UserError('A conta da API não tem créditos. Carrega-a na consola da Anthropic, ou usa outro modo.')
    if ((e.status ?? 0) >= 500) return new UserError('O serviço de IA está com problemas de momento. Tenta de novo daqui a pouco.')
    return new UserError(`O serviço de IA recusou o pedido: ${e.message}`)
  }
  return e as Error
}
