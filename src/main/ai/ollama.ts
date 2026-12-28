import { request } from 'node:http'
import { z } from 'zod'
import type { OllamaStatus } from '../../shared/types'
import { UserError } from '../errors'
import { type Engine, Unusable } from './engine'

/** Respeita OLLAMA_HOST, como o próprio Ollama. 0.0.0.0 serve para escutar, não para ligar. */
export function ollamaUrl(host = process.env.OLLAMA_HOST ?? ''): URL {
  const fallback = new URL('http://127.0.0.1:11434')
  if (!host) return fallback
  try {
    const u = new URL(/^https?:\/\//.test(host) ? host : `http://${host}`)
    if (u.protocol !== 'http:') return fallback
    if (u.hostname === '0.0.0.0' || u.hostname === '[::]') u.hostname = '127.0.0.1'
    if (!u.port && !/^http:\/\//.test(host)) u.port = '11434'
    return u
  } catch { return fallback }
}

interface Line { error?: string; message?: { content?: string }; done?: boolean; done_reason?: string; status?: string; total?: number; completed?: number; digest?: string }

/**
 * Pedido com resposta em linhas de JSON. Usa node:http porque o fetch desiste ao fim de
 * 5 minutos sem resposta, e um computador lento pode demorar mais do que isso a ler um excerto.
 */
function stream(path: string, body: unknown, onLine: (l: Line) => void, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const fail = (e: Error & { code?: string }): void => {
      if (signal?.aborted) reject(signal.reason)
      else if (e.code === 'ECONNREFUSED') reject(new UserError('O Ollama não está a correr. Abre-o e tenta de novo.'))
      else if (e.code) reject(new UserError('A ligação ao Ollama foi interrompida. Confirma que está aberto e tenta de novo.'))
      else reject(e)
    }
    const req = request(new URL(path, ollamaUrl()), { method: 'POST', headers: { 'content-type': 'application/json' }, signal }, (res) => {
      let buf = ''
      const take = (s: string): void => {
        if (!s.trim()) return
        const l = JSON.parse(s) as Line
        if (l.error) throw new UserError(ollamaMessage(l.error))
        onLine(l)
      }
      res.setEncoding('utf8')
      res.on('data', (d: string) => {
        buf += d
        const parts = buf.split('\n')
        buf = parts.pop()!
        try { parts.forEach(take) } catch (e) { reject(e); req.destroy() }
      })
      res.on('error', fail)
      res.on('end', () => {
        try { take(buf); resolve() } catch (e) { reject(e) }
      })
    })
    req.on('error', fail)
    req.end(JSON.stringify(body))
  })
}

function ollamaMessage(error: string): string {
  if (/not found/i.test(error)) return 'O modelo escolhido ainda não está instalado. Instala-o nas definições.'
  if (/memory/i.test(error)) return 'Não há memória suficiente para este modelo. Escolhe um mais leve nas definições.'
  if (/no space|disk/i.test(error)) return 'Não há espaço suficiente no disco para o modelo.'
  if (/newer version|requires/i.test(error)) return 'Este modelo precisa de uma versão mais recente do Ollama. Atualiza-o e tenta de novo.'
  return `O Ollama devolveu um erro: ${error}`
}

export async function ollamaStatus(): Promise<OllamaStatus> {
  try {
    const r = await fetch(new URL('/api/tags', ollamaUrl()), { signal: AbortSignal.timeout(1500) })
    const { models } = (await r.json()) as { models?: Array<{ name: string }> }
    return { running: r.ok, installed: (models ?? []).map((m) => m.name) }
  } catch { return { running: false, installed: [] } }
}

/** Instala um modelo. O Ollama retoma uma transferência interrompida. */
export async function pullModel(model: string, onProgress: (v: number) => void, signal: AbortSignal): Promise<void> {
  const layers = new Map<string, { total: number; completed: number }>()
  let done = false
  await stream('/api/pull', { model }, (l) => {
    if (l.status === 'success') done = true
    if (!l.digest || !l.total) return
    layers.set(l.digest, { total: l.total, completed: l.completed ?? 0 })
    const all = [...layers.values()]
    onProgress(all.reduce((n, x) => n + x.completed, 0) / all.reduce((n, x) => n + x.total, 0))
  }, signal)
  if (!done) throw new UserError('A transferência do modelo não terminou. Tenta de novo: continua de onde ficou.')
}

export function ollamaEngine(model: string): Engine {
  return {
    id: 'ollama',
    limits: { chunkChars: 12_000, chunkBlocks: 90, sampleChars: 16_000, concurrency: 1 },
    cautious: true,
    async ask(system, schema, prompt, signal) {
      let text = ''
      let reason = ''
      await stream('/api/chat', {
        model,
        stream: true,
        think: false,
        keep_alive: '10m',
        format: z.toJSONSchema(schema),
        options: { num_ctx: 16_384, num_predict: 4_096, temperature: 0 },
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }]
      }, (l) => {
        text += l.message?.content ?? ''
        if (l.done) reason = l.done_reason ?? 'stop'
      }, signal)
      if (reason !== 'stop') throw new Unusable(reason || 'cortado')
      let json: unknown
      try { json = JSON.parse(text) } catch { throw new Unusable('json') }
      const parsed = schema.safeParse(json)
      if (!parsed.success) throw new Unusable('schema')
      return { data: parsed.data, costUSD: 0 }
    }
  }
}
