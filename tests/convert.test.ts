import { mkdtemp, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { load } from 'cheerio'
import JSZip from 'jszip'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { claudeEngine } from '../src/main/ai/claude'
import { ollamaEngine, ollamaStatus, ollamaUrl, pullModel } from '../src/main/ai/ollama'
import { Converter } from '../src/main/converter'
import { issueUrl } from '../src/main/issue'
import { setLanguage } from '../src/shared/i18n'
import type { Progress } from '../src/shared/types'
import { emptyPdf, MARKDOWN, novelPdf, reportDocx, sentence } from './fixtures'

let dir = ''
const put = async (name: string, data: Uint8Array | string): Promise<string> => {
  const p = join(dir, name)
  await writeFile(p, data)
  return p
}
const conv = (log: Progress[] = []): Converter => new Converter((p) => log.push(p))
const bodyOf = (c: Converter): string => c.session!.book.sections.map((s) => s.body).join('\n')
const plain = (html: string): string => load(html).text().replace(/\s+/g, ' ')

beforeAll(async () => {
  // EPUBIT_OUT permite guardar os EPUB para os validar com o epubcheck.
  dir = process.env.EPUBIT_OUT || (await mkdtemp(join(tmpdir(), 'epubit-')))
})

const finish = async (c: Converter, name: string): Promise<JSZip> => {
  const data = await c.pack()
  await put(name, data)
  const zip = await JSZip.loadAsync(data)
  expect(Object.keys(zip.files)[0]).toBe('mimetype')
  for (const f of Object.values(zip.files)) {
    if (/\.(xhtml|opf|ncx)$/.test(f.name)) expect(await f.async('string')).not.toMatch(/undefined|NaN/)
  }
  return zip
}

describe('PDF', () => {
  let c: Converter
  beforeAll(async () => {
    c = conv()
    await c.convert(await put('romance.pdf', await novelPdf()), null)
  })

  it('encontra o título e os capítulos', () => {
    expect(c.session!.profile.title).toBe('A Casa do Fim')
    expect(c.session!.book.chapters.map((x) => x.title).filter((t) => /^Cap/.test(t))).toEqual(['Capítulo 1', 'Capítulo 2', 'Capítulo 3'])
  })
  it('mantém cada parágrafo inteiro, mesmo entre páginas', () => {
    const ps = load(bodyOf(c))('p').toArray().map((p) => load(p).text().replace(/\s+/g, ' ').trim())
    for (let n = 1; n <= 21; n++) expect(ps, `parágrafo ${n}`).toContain(sentence(n))
  })
  it('retira cabeçalhos e números de página', () => {
    const inner = c.session!.book.sections.filter((s) => s.type === 'chapter').map((s) => plain(s.body)).join(' ')
    expect(inner).not.toContain('A Casa do Fim')
  })
  it('guarda a imagem, o separador e a nota no sítio certo', () => {
    const [one, two] = c.session!.book.sections.filter((s) => s.type === 'chapter')
    expect(one.body).toMatch(/class="scene"[\s\S]*Depois da pausa[\s\S]*<img[\s\S]*Depois da imagem/)
    expect(two.body).toContain('epub:type="noteref"')
    expect(two.body).toMatch(/epub:type="footnote"[\s\S]*Esta é a nota de rodapé\./)
  })
  it('conserva o itálico', () => { expect(bodyOf(c)).toContain('<em>Uma carta em itálico.</em>') })
  it('gera um EPUB', async () => { await finish(c, 'romance.epub') })
  it('explica quando o PDF é só imagem', async () => {
    await expect(conv().convert(await put('scan.pdf', await emptyPdf()), null)).rejects.toThrow(/digitalização/)
  })
  it('explica quando o PDF está danificado', async () => {
    await expect(conv().convert(await put('mau.pdf', 'isto não é um pdf'), null)).rejects.toThrow(/danificado/)
  })
})

describe('DOCX', () => {
  for (const styled of [true, false]) {
    it(`converte um documento ${styled ? 'com' : 'sem'} estilos de título`, async () => {
      const c = conv()
      const name = styled ? 'estilos' : 'sem-estilos'
      await c.convert(await put(`${name}.docx`, await reportDocx(styled)), null)
      expect(c.session!.profile).toMatchObject({ title: 'Relatório & Contas', author: 'João "Teste"' })
      expect(c.session!.book.chapters.map((x) => x.title)).toEqual(expect.arrayContaining(['Introdução', 'Método']))
      const html = bodyOf(c)
      expect(html).toMatch(/<h2[^>]*>Recolha/)
      expect(html).toContain('<strong>negrito</strong> &amp; &lt;sinais&gt;')
      expect(html).toContain('<li>Um item</li>')
      expect(html).toContain('<table>')
      expect(html).toContain('Nota do Word.')
      await finish(c, `${name}.epub`)
    })
  }
})

describe('Markdown e TXT', () => {
  it('converte Markdown e descarta scripts e âncoras mortas', async () => {
    const c = conv()
    await c.convert(await put('guia.md', MARKDOWN), null)
    const html = bodyOf(c)
    expect(html).toContain('  corre()')
    expect(html).toContain('<blockquote><p>Citação importante.')
    expect(html).not.toMatch(/script|alert|href="#x-nada"/)
    expect(html).toContain('href="https://exemplo.pt/a?b=1&amp;c=2"')
    await finish(c, 'guia.epub')
  })
  it('lê texto em Windows-1252', async () => {
    const c = conv()
    await c.convert(await put('nota.txt', Uint8Array.from(Buffer.from('Capítulo 1\n\nNão há ação.', 'latin1'))), null)
    expect(plain(bodyOf(c))).toContain('Não há ação.')
    await finish(c, 'nota.epub')
  })
})

/** Responde como a API, em streaming, para exercitar o SDK verdadeiro sem rede. */
function fakeClient(reply: (prompt: string, call: number) => { json?: unknown; stop?: string; status?: number }): { client: Anthropic; bodies: Array<Record<string, any>> } {
  const bodies: Array<Record<string, any>> = []
  const fetch = async (_url: unknown, init?: { body?: unknown }): Promise<Response> => {
    const body = JSON.parse(String(init?.body))
    bodies.push(body)
    const r = reply(body.messages[0].content, bodies.length)
    if (r.status) return new Response(JSON.stringify({ type: 'error', error: { type: 'x', message: 'x' } }), { status: r.status, headers: { 'content-type': 'application/json' } })
    const events = [
      { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: JSON.stringify(r.json ?? {}) } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: r.stop ?? 'end_turn', stop_sequence: null }, usage: { output_tokens: 100 } },
      { type: 'message_stop' }
    ]
    return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
  }
  return { client: new Anthropic({ apiKey: 'teste', fetch: fetch as never, maxRetries: 0 }), bodies }
}

const PROFILE = {
  title: 'Título da IA', author: 'Autora', language: 'pt-PT', genre: 'fiction',
  style: { font: 'serif', paragraphs: 'indented', justify: true, dropCaps: true, headingAlign: 'center', sceneBreak: 'line' },
  styleRoles: [], conventions: '', notes: ['Romance em três capítulos.']
}

describe('IA', () => {
  const text = 'Um começo\n\nPrimeira linha.\n\ncontinua aqui.\n\nPágina 3'

  it('aplica perfil, alterações e junções, e repete uma resposta inutilizável', async () => {
    const { client, bodies } = fakeClient((p, call) => {
      if (call === 1) return { stop: 'schema_enforcement_failed' }
      if (p.includes('Define o perfil')) return { json: PROFILE }
      return { json: { changes: [{ id: 0, role: 'chapter' }, { id: 3, role: 'drop' }, { id: 999, role: 'drop' }], joins: [2], splits: [] } }
    })
    const c = conv()
    const r = await c.convert(await put('ia.txt', text), { engine: claudeEngine(client, 'claude-opus-5-6'), pastReports: ['Títulos: errados'] })
    expect(r.profile.title).toBe('Título da IA')
    expect(r.removed).toEqual(['Página 3'])
    expect(r.costUSD).toBeGreaterThan(0)
    expect(bodyOf(c)).toContain('<h1>Um começo</h1>')
    expect(bodyOf(c)).toContain('<p>Primeira linha. continua aqui.</p>')
    expect(bodies).toHaveLength(3)
    expect(bodies[0].output_config.format.type).toBe('json_schema')
    expect(bodies[1].messages[0].content).toContain('Títulos: errados')
    await finish(c, 'ia.epub')

    const before = c.session
    const bad = fakeClient(() => ({ status: 401 }))
    await expect(c.refine('x', { engine: claudeEngine(bad.client, 'claude-opus-5-6'), pastReports: [] })).rejects.toThrow()
    expect(c.session).toBe(before)

    const again = fakeClient((p) => ({ json: p.includes('Define o perfil') ? PROFILE : { changes: [{ id: 3, role: 'paragraph' }], joins: [], splits: [2] } }))
    await c.refine('A última linha faz falta', { engine: claudeEngine(again.client, 'claude-opus-5-6'), pastReports: [] })
    expect(again.bodies[1].messages[0].content).toContain('A última linha faz falta')
    expect(bodyOf(c)).toContain('<p>Página 3</p>')
    expect(bodyOf(c)).toContain('<p>continua aqui.</p>')
  })

  it('mantém as regras automáticas e avisa quando um excerto falha', async () => {
    const { client } = fakeClient((p) => (p.includes('Define o perfil') ? { json: PROFILE } : { stop: 'refusal' }))
    const r = await conv().convert(await put('ia2.txt', text), { engine: claudeEngine(client, 'claude-opus-5-6'), pastReports: [] })
    expect(r.warnings).toHaveLength(1)
  })

  it('traduz uma chave inválida', async () => {
    const { client } = fakeClient(() => ({ status: 401 }))
    await expect(conv().convert(await put('ia3.txt', text), { engine: claudeEngine(client, 'claude-opus-5-6'), pastReports: [] })).rejects.toThrow(/chave da API/)
  })
})

describe('Ollama', () => {
  let server: Server | undefined
  const bodies: Array<Record<string, any>> = []
  const serve = async (lines: (path: string, body: any) => unknown[]): Promise<void> => {
    server = createServer((req, res) => {
      let raw = ''
      req.on('data', (d) => { raw += d })
      req.on('end', () => {
        const body = raw ? JSON.parse(raw) : {}
        bodies.push(body)
        // Corta as linhas a meio, como acontece numa ligação real.
        const out = Buffer.from(lines(req.url!, body).map((l) => JSON.stringify(l)).join('\n') + '\n')
        const mid = Math.floor(out.length / 2)
        res.write(out.subarray(0, mid))
        setTimeout(() => res.end(out.subarray(mid)), 10)
      })
    })
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r))
    process.env.OLLAMA_HOST = `127.0.0.1:${(server.address() as AddressInfo).port}`
  }
  const say = (json: unknown): unknown[] => {
    const t = JSON.stringify(json)
    return [{ message: { content: t.slice(0, 9) } }, { message: { content: t.slice(9) } }, { done: true, done_reason: 'stop' }]
  }
  afterEach(() => { server?.close(); server = undefined; bodies.length = 0; delete process.env.OLLAMA_HOST })

  it('converte, mas não deixa um modelo pequeno apagar texto nem inventar o autor', async () => {
    const long = 'Texto longo do autor que não pode desaparecer. '.repeat(6).trim()
    await serve((_p, b) => say(b.messages[1].content.includes('Define o perfil')
      ? { ...PROFILE, title: 'Inventado', author: 'Ninguém' }
      : { changes: [{ id: 0, role: 'chapter' }, { id: 1, role: 'drop' }, { id: 2, role: 'drop' }, { id: 3, role: 'drop' }], joins: [], splits: [] }))
    const c = conv()
    const r = await c.convert(await put('local.txt', `Um começo\n\n${long}\n\nE = mc²\n\nPágina 3`), { engine: ollamaEngine('qwen3.5:4b'), pastReports: [] })
    expect(r).toMatchObject({ engine: 'ollama', profile: { title: 'local', author: '' } })
    expect(r.costUSD).toBeUndefined()
    expect(bodyOf(c)).toContain('<h1>Um começo</h1>')
    expect(bodyOf(c)).toContain(long)
    expect(bodyOf(c)).toContain('E = mc²')
    expect(r.removed).toEqual(['Página 3'])
    expect(bodies[0]).toMatchObject({ model: 'qwen3.5:4b', think: false, format: { type: 'object' } })
  })
  it('só junta parágrafos que estão mesmo a meio, e nunca a um título', async () => {
    await serve((_p, b) => say(b.messages[1].content.includes('Define o perfil') ? PROFILE
      : { changes: [], joins: [1, 2, 3, 4], splits: [] }))
    const c = conv()
    await c.convert(await put('juntar.txt', 'Capítulo 1\n\nEla abriu a porta,\n\ne saiu.\n\nChovia.\n\nOutra frase.'), { engine: ollamaEngine('x'), pastReports: [] })
    expect(bodyOf(c)).toContain('<h1>Capítulo 1</h1>\n<p>Ela abriu a porta, e saiu.</p>\n<p>Chovia.</p>\n<p>Outra frase.</p>')
  })
  it('instala um modelo e mostra o progresso', async () => {
    await serve(() => [{ status: 'a', digest: 'x', total: 100, completed: 50 }, { status: 'a', digest: 'x', total: 100, completed: 100 }, { status: 'success' }])
    const seen: number[] = []
    await pullModel('m', (v) => seen.push(v), new AbortController().signal)
    expect(seen).toEqual([0.5, 1])
  })
  it('explica quando falta o modelo ou o Ollama', async () => {
    await serve(() => [{ error: "model 'x' not found" }])
    const run = async () => conv().convert(await put('l2.txt', 'Olá'), { engine: ollamaEngine('x'), pastReports: [] })
    await expect(run()).rejects.toThrow(/ainda não está instalado/)
    process.env.OLLAMA_HOST = '127.0.0.1:1'
    await expect(run()).rejects.toThrow(/não está a correr/)
    expect(await ollamaStatus()).toEqual({ running: false, installed: [] })
  })
  it('interpreta OLLAMA_HOST', () => {
    expect(ollamaUrl('').href).toBe('http://127.0.0.1:11434/')
    expect(ollamaUrl('0.0.0.0').href).toBe('http://127.0.0.1:11434/')
    expect(ollamaUrl('0.0.0.0:5000').href).toBe('http://127.0.0.1:5000/')
  })
})

describe('GitHub', () => {
  it('preenche o issue sem texto do livro, e só com excerto quando pedido, dentro do limite', async () => {
    const c = conv()
    await c.convert(await put('segredo.txt', 'Capítulo 1\n\nFrase privada do livro.'), null)
    const info = {
      report: { category: 'notes' as const, chapter: 'Capítulo 1', chapterIndex: 1, description: 'Não aparecem & faltam #2' },
      version: '1', platform: 'win32', format: 'txt', blocks: c.session!.doc.blocks, excerpt: ''
    }
    const url = new URL(issueUrl('a/b', info))
    expect(url.pathname).toBe('/a/b/issues/new')
    expect(url.searchParams.get('body')).toContain('Não aparecem & faltam #2')
    expect(url.href).not.toMatch(/privada|segredo/)
    expect(issueUrl('a/b', { ...info, excerpt: c.excerpt(1) })).toMatch(/privada/)
    const huge = { ...info, excerpt: 'ção '.repeat(5000), report: { ...info.report, description: 'ã'.repeat(4000) } }
    expect(issueUrl('a/b', huge).length).toBeLessThanOrEqual(7500)
  })
})

describe('Língua', () => {
  afterEach(() => { setLanguage('pt') })
  it('dá os erros e as notas em inglês', async () => {
    setLanguage('en')
    await expect(conv().convert(await put('x.xyz', 'a'), null)).rejects.toThrow('".xyz" files are not supported')
    const r = await conv().convert(await put('en.txt', 'Chapter 1\n\nHello.'), null)
    expect(r.notes[0]).toMatch(/^Converted with simple rules/)
    expect(r.chapters.map((c) => c.kind)).toEqual(['title', 'chapter'])
    const { client, bodies } = fakeClient((p) => ({ json: p.includes('Define o perfil') ? PROFILE : { changes: [], joins: [], splits: [] } }))
    await conv().convert(await put('en2.txt', 'Hello.'), { engine: claudeEngine(client, 'claude-opus-5-6'), pastReports: [] })
    expect(bodies[0].messages[0].content).toContain('Escreve as notas em inglês')
  })
})
