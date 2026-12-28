/** Papéis que um bloco pode ter no EPUB final. A IA escolhe sempre de entre estes. */
export const ROLES = [
  'book-title', 'book-subtitle', 'book-author',
  'part', 'chapter', 'section', 'subsection',
  'paragraph', 'quote', 'verse', 'epigraph', 'dedication', 'centered', 'signature',
  'list-item', 'ordered-item', 'caption', 'code', 'footnote', 'scene-break',
  'drop'
] as const
export type Role = (typeof ROLES)[number]

export interface Block {
  id: number
  kind: 'text' | 'raw' | 'image'
  /** XHTML inline já limpo. "\n" marca uma quebra de linha do original. */
  html: string
  /** Texto simples, para análise. */
  text: string
  page?: number
  /** Assinatura visual (tamanho, peso, alinhamento), ex.: "1.6x bold center". */
  style: string
  role: Role
  /** Este bloco continua o parágrafo anterior. */
  join?: boolean
  imageId?: string
}

export interface BookImage {
  id: string
  data: Uint8Array
  mime: string
}

export interface ExtractedDoc {
  title: string
  author: string
  language: string
  blocks: Block[]
  images: BookImage[]
  coverImageId?: string
}

export const GENRES = ['fiction', 'non-fiction', 'poetry', 'drama', 'technical', 'academic', 'children', 'other'] as const

export interface BookStyle {
  font: 'serif' | 'sans'
  paragraphs: 'indented' | 'spaced'
  justify: boolean
  dropCaps: boolean
  headingAlign: 'left' | 'center'
  sceneBreak: 'asterisks' | 'line' | 'space'
}

export interface BookProfile {
  title: string
  author: string
  language: string
  genre: (typeof GENRES)[number]
  style: BookStyle
}

export interface ChapterInfo {
  title: string
  level: number
}

export interface ConversionResult {
  profile: BookProfile
  chapters: ChapterInfo[]
  engine: EngineId
  /** Explicação das decisões, para o utilizador. */
  notes: string[]
  warnings: string[]
  /** Texto do original que não entrou no EPUB (cabeçalhos, números de página…). */
  removed: string[]
  stats: { blocks: number; images: number; words: number }
  costUSD?: number
  sourceName: string
}

export interface Progress {
  stage: 'read' | 'analyse' | 'format' | 'build'
  /** 0–1 */
  value: number
}

export const MODELS = [
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 — melhor qualidade', input: 4, output: 20 },
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 — mais económico', input: 2, output: 10 }
] as const

export type EngineId = 'rules' | 'ollama' | 'claude'

export const ENGINES: Array<{ id: EngineId; label: string; hint: string }> = [
  { id: 'rules', label: 'Regras simples', hint: 'Grátis e imediato. Nada sai do teu computador.' },
  { id: 'ollama', label: 'IA local', hint: 'Grátis, com o Ollama. Mais lenta, mas nada sai do teu computador.' },
  { id: 'claude', label: 'IA com chave', hint: 'O melhor resultado. Pagas o que usas e o texto é enviado à Anthropic.' }
]

export const OLLAMA_MODELS = [
  { id: 'qwen3.5:4b', label: 'Qwen 3.5 4B: leve, para 8 GB de memória', size: '3,3 GB' },
  { id: 'qwen3.5:9b', label: 'Qwen 3.5 9B: mais certeiro, para 16 GB', size: '6,6 GB' },
  { id: 'gemma4:12b', label: 'Gemma 4 12B: o mais capaz, para 24 GB', size: '7,7 GB' }
] as const

export interface OllamaStatus { running: boolean; installed: string[] }

export interface Settings {
  engine: EngineId
  ready: Record<EngineId, boolean>
  keySource: 'saved' | 'session' | 'env' | 'none'
  model: string
  ollamaModel: string
  useReports: boolean
  /** "dono/repositório" no GitHub; vazio se esta versão não tiver nenhum. */
  repo: string
}
export type Options = Pick<Settings, 'engine' | 'model' | 'ollamaModel' | 'useReports'>

/** `rules` diz o que as regras simples têm obrigação de acertar. Sem ele, só uma IA pode resolver. */
export const REPORT_CATEGORIES: Array<{ label: string; rules?: string }> = [
  { label: 'Capítulos ou títulos errados', rules: 'títulos com letra maior ou a negrito, numerados, ou do tipo "Capítulo 3"' },
  { label: 'Parágrafos partidos ou colados', rules: 'parágrafos com avanço ou espaço entre eles, mesmo a meio de uma mudança de página' },
  { label: 'Texto em falta ou a mais', rules: 'todo o texto do livro, sem cabeçalhos repetidos nem números de página' },
  { label: 'Imagens ou tabelas', rules: 'imagens de qualquer formato, e tabelas de DOCX, HTML e Markdown' },
  { label: 'Notas de rodapé', rules: 'notas numeradas no fundo da página, em letra mais pequena' },
  { label: 'Estilo ou aparência' },
  { label: 'Outro' }
]

export interface Report {
  id: string
  date: string
  category: string
  description: string
}

export interface NewReport {
  category: string
  chapter: string
  /** null = livro inteiro */
  chapterIndex: number | null
  description: string
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; cancelled?: boolean }

export interface Api {
  pathForFile(file: File): string
  pickFile(): Promise<string | null>
  convert(path: string): Promise<Result<ConversionResult>>
  /** Resolve um problema com a IA, a partir do livro aberto. */
  fix(report: NewReport, engine: EngineId): Promise<Result<ConversionResult>>
  /** Abre no navegador um issue já preenchido, para o utilizador rever e enviar. */
  openIssue(report: NewReport, includeExcerpt: boolean): Promise<Result<void>>
  cancel(): Promise<void>
  onProgress(cb: (p: Progress) => void): () => void
  preview(index: number): Promise<string>
  save(meta: { title: string; author: string }): Promise<Result<string | null>>
  reveal(): Promise<void>
  getSettings(): Promise<Settings>
  setKey(key: string): Promise<Result<Settings>>
  setOptions(o: Partial<Options>): Promise<Settings>
  ollamaStatus(): Promise<OllamaStatus>
  pullModel(model: string): Promise<Result<void>>
  cancelPull(): Promise<void>
  onPullProgress(cb: (v: number) => void): () => void
}
