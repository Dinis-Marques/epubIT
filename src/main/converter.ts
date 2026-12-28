import { basename, extname } from 'node:path'
import type { BookProfile, ConversionResult, EngineId, ExtractedDoc, Progress } from '../shared/types'
import type { Engine } from './ai/engine'
import { localProfile } from './ai/local'
import { planWithAI } from './ai/plan'
import { type Book, buildBook, packEpub, previewHtml } from './epub/build'
import { UserError } from './errors'
import { extract } from './extract'
import type { ImageEncoder } from './extract/pdf'

export interface AIConfig { engine: Engine; pastReports: string[] }

interface Session {
  path: string
  doc: ExtractedDoc
  profile: BookProfile
  book: Book
  engine: EngineId
}

/** Guarda o livro atual, para que corrigir ou mudar o título não obrigue a ler tudo de novo. */
export class Converter {
  session: Session | null = null
  private abort: AbortController | null = null

  constructor(private onProgress: (p: Progress) => void, private encode?: ImageEncoder) {}

  cancel(): void {
    this.abort?.abort()
  }

  async convert(path: string, ai: AIConfig | null): Promise<ConversionResult> {
    return this.run(async (signal) => {
      this.session = null
      this.onProgress({ stage: 'read', value: 0 })
      const doc = await extract(path, (value) => this.onProgress({ stage: 'read', value }), signal, this.encode)
      return this.finish(path, doc, ai, signal)
    })
  }

  async refine(feedback: string, ai: AIConfig, allowDrop = false): Promise<ConversionResult> {
    const s = this.session
    if (!s) throw new UserError('Não há nenhum livro aberto.')
    return this.run((signal) => {
      // Trabalha numa cópia: se falhar ou for cancelado, a versão atual mantém-se.
      const doc: ExtractedDoc = {
        ...s.doc, title: s.profile.title, author: s.profile.author, language: s.profile.language,
        blocks: s.doc.blocks.map((b) => ({ ...b }))
      }
      return this.finish(s.path, doc, ai, signal, feedback, allowDrop)
    })
  }

  private async run<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.abort) throw new UserError('Já há uma conversão em curso.')
    this.abort = new AbortController()
    try { return await fn(this.abort.signal) } finally { this.abort = null }
  }

  private async finish(path: string, doc: ExtractedDoc, ai: AIConfig | null, signal: AbortSignal, feedback?: string, allowDrop?: boolean): Promise<ConversionResult> {
    const plan = ai
      ? await planWithAI(doc, { ...ai, feedback, allowDrop, signal, onProgress: (stage, value) => this.onProgress({ stage, value }) })
      : { ...localProfile(doc), warnings: [], costUSD: undefined }
    signal.throwIfAborted()
    this.onProgress({ stage: 'build', value: 0 })
    const book = buildBook(doc, plan.profile)
    this.session = { path, doc, profile: plan.profile, book, engine: ai?.engine.id ?? 'rules' }
    this.onProgress({ stage: 'build', value: 1 })
    return {
      profile: plan.profile,
      chapters: book.chapters,
      engine: ai?.engine.id ?? 'rules',
      notes: plan.notes,
      warnings: plan.warnings,
      removed: book.removed,
      stats: {
        blocks: doc.blocks.length,
        images: doc.images.length,
        words: doc.blocks.reduce((n, b) => n + (b.role === 'drop' ? 0 : b.text.split(/\s+/).filter(Boolean).length), 0)
      },
      costUSD: ai?.engine.id === 'claude' ? plan.costUSD : undefined,
      sourceName: basename(path)
    }
  }

  preview(index: number): string {
    const s = this.session
    const section = s?.book.sections[index]
    return s && section ? previewHtml(s.doc, s.profile, section) : ''
  }

  excerpt(index: number | null): string {
    const s = this.session
    const section = index === null ? undefined : s?.book.sections[index]
    return section ? section.body : ''
  }

  setMeta(title: string, author: string): void {
    const s = this.session
    if (!s) return
    s.profile = { ...s.profile, title: title.trim() || s.profile.title, author: author.trim() }
    s.book = buildBook(s.doc, s.profile)
  }

  suggestedName(): string {
    const s = this.session
    const raw = s?.profile.title || (s ? basename(s.path, extname(s.path)) : 'livro')
    return (raw.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.+$/, '').slice(0, 120) || 'livro') + '.epub'
  }

  async pack(): Promise<Uint8Array> {
    const s = this.session
    if (!s) throw new UserError('Não há nenhum livro aberto.')
    return packEpub(s.doc, s.profile, s.book)
  }
}
