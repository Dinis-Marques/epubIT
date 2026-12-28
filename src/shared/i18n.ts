/** Every text the user sees, in every language. `en` must have the same shape as `pt`. */

export const LANGUAGES = [{ id: 'pt', label: 'Português' }, { id: 'en', label: 'English' }] as const
export type Language = (typeof LANGUAGES)[number]['id']

const pt = {
  // errors
  oldDoc: 'O formato .doc antigo não é suportado. Abre-o no Word ou LibreOffice e guarda como .docx.',
  unsupported: (ext: string) => `Formato ".${ext}" não suportado. Usa PDF, DOCX, Markdown, HTML ou TXT.`,
  fileNotFound: 'Não foi possível encontrar o ficheiro.',
  notAFile: 'Escolhe um ficheiro, não uma pasta.',
  tooBig: 'O ficheiro tem mais de 500 MB.',
  noText: 'O documento não tem texto.',
  badDocx: 'Não foi possível abrir o DOCX. O ficheiro pode estar danificado.',
  pdfPassword: 'Este PDF está protegido por palavra-passe. Remove a proteção e tenta de novo.',
  badPdf: 'Não foi possível abrir o PDF. O ficheiro pode estar danificado.',
  scannedPdf: 'Este PDF parece ser uma digitalização (só imagens, sem texto). Passa-o primeiro por um programa de OCR e tenta de novo.',
  noBook: 'Não há nenhum livro aberto.',
  alreadyConverting: 'Já há uma conversão em curso.',
  cannotSaveThere: 'Não foi possível guardar aí. O ficheiro pode estar aberto noutro programa, ou a pasta não permite escrita.',
  diskFull: 'Não há espaço suficiente no disco.',
  unexpected: (m: string) => `Ocorreu um erro inesperado: ${m}`,
  cannotRead: 'Não foi possível ler esse ficheiro.',
  oneFile: 'Larga um ficheiro de cada vez.',

  claudeBadKey: 'A chave da API não é válida. Verifica-a nas definições.',
  claudeNoAccess: 'Esta chave não tem acesso ao modelo escolhido.',
  claudeRateLimit: 'Limite de pedidos atingido. Espera um pouco e tenta de novo.',
  claudeOffline: 'Sem ligação ao serviço de IA. Verifica a internet, ou usa outro modo.',
  claudeNoCredit: 'A conta da API não tem créditos. Carrega-a na consola da Anthropic, ou usa outro modo.',
  claudeDown: 'O serviço de IA está com problemas de momento. Tenta de novo daqui a pouco.',
  claudeRefused: (m: string) => `O serviço de IA recusou o pedido: ${m}`,
  claudeNoKey: 'Falta a chave da API. Adiciona-a nas definições, ou usa outro modo.',

  ollamaClosed: 'O Ollama não está a correr. Abre-o e tenta de novo.',
  ollamaInterrupted: 'A ligação ao Ollama foi interrompida. Confirma que está aberto e tenta de novo.',
  ollamaNoModel: 'O modelo escolhido ainda não está instalado. Instala-o nas definições.',
  ollamaMemory: 'Não há memória suficiente para este modelo. Escolhe um mais leve nas definições.',
  ollamaDisk: 'Não há espaço suficiente no disco para o modelo.',
  ollamaOld: 'Este modelo precisa de uma versão mais recente do Ollama. Atualiza-o e tenta de novo.',
  ollamaError: (m: string) => `O Ollama devolveu um erro: ${m}`,
  ollamaUnfinished: 'A transferência do modelo não terminou. Tenta de novo: continua de onde ficou.',
  alreadyPulling: 'Já há um modelo a ser instalado.',

  aiUnusable: 'A IA não conseguiu analisar este documento. Tenta de novo, ou usa outro modo.',
  aiPartial: (failed: number, total: number) => `A IA não conseguiu rever ${failed} de ${total} excertos. Nesses foram usadas as regras automáticas.`,
  chooseAi: 'Escolhe uma IA para corrigir o problema.',
  onlyRulesToGithub: 'Só os problemas das regras simples são enviados para o GitHub.',

  // notes about the result
  rulesNote: 'Convertido com regras simples: a estrutura foi deduzida do tamanho, do peso e da posição do texto.',
  localNote: (genre: string) => `Formatado no teu computador, por um modelo local. Género identificado: ${genre}.`,
  /** Language the AI writes its notes in; goes into a Portuguese prompt. */
  notesLanguage: 'português europeu',
  genres: {
    fiction: 'ficção', 'non-fiction': 'não ficção', poetry: 'poesia', drama: 'teatro', technical: 'técnico',
    academic: 'académico', children: 'infantil', other: 'outro'
  },

  // system dialogs
  chooseDocument: 'Escolher documento',
  documents: 'Documentos',
  saveEpub: 'Guardar EPUB',
  untitled: 'Sem título',
  book: 'livro',

  // home
  newDocument: 'Novo documento',
  settings: 'Definições',
  close: 'Fechar',
  dropHere: 'Arrasta um documento para aqui',
  dropNow: 'Larga para converter',
  dropHint: 'ou clica para escolher. PDF, DOCX, Markdown, HTML ou TXT.',
  howToFormat: 'Como formatar',
  engines: {
    rules: { label: 'Regras simples', hint: 'Grátis e imediato. Nada sai do teu computador.' },
    ollama: { label: 'IA local', hint: 'Grátis, com o Ollama. Mais lenta, mas nada sai do teu computador.' },
    claude: { label: 'IA com chave', hint: 'O melhor resultado. Pagas o que usas e o texto é enviado à Anthropic.' }
  },
  ollamaMissing: 'Falta preparar o Ollama e o modelo.',
  keyMissing: 'Falta adicionar a chave da API.',
  setUp: 'Configurar',

  // progress
  stages: { read: 'A ler o documento', analyse: 'A perceber o livro', format: 'A rever a formatação', build: 'A montar o EPUB' },
  slowClaude: 'Um livro longo pode levar alguns minutos.',
  slowOllama: 'A IA corre no teu computador. Um livro longo pode demorar bastante, sobretudo sem placa gráfica.',
  cancel: 'Cancelar',

  // result
  title: 'Título',
  author: 'Autor',
  unknown: 'Desconhecido',
  chapters: 'Capítulos',
  titlePage: 'Folha de rosto',
  frontPages: 'Páginas iniciais',
  continued: 'Continuação',
  decisions: 'O que foi decidido',
  stats: (words: string, images: number) => `${words} palavras, ${images} ${images === 1 ? 'imagem' : 'imagens'}`,
  cost: (usd: string) => `, custo aproximado de ${usd} USD`,
  removed: (n: number) => `Texto retirado (${n})`,
  preview: 'Pré-visualização do capítulo',
  reportProblem: 'Reportar problema',
  saved: 'Guardado. Mostrar na pasta',

  // report
  solveProblem: 'Resolver um problema',
  whatWentWrong: 'O que correu mal',
  where: 'Onde',
  wholeBook: 'Livro inteiro',
  description: 'Descrição',
  descriptionExample: 'Ex.: os títulos das secções aparecem como texto normal.',
  fixWith: 'Corrigir com',
  sendsText: ' (envia texto à Anthropic)',
  fixWithAi: 'Corrigir com IA',
  setUpAi: 'Configurar uma IA para corrigir',
  rulesShould: (what: string) => `As regras simples devem acertar em ${what}. Se falharam nisso, ajuda a melhorá-las para todos.`,
  rulesCannot: 'Isto depende da interpretação do livro, que as regras simples não fazem. Só uma IA o pode resolver.',
  addExcerpt: 'Juntar um excerto do capítulo. O reporte é público.',
  reportOnGithub: 'Reportar no GitHub',
  noRepo: 'Esta versão ainda não tem um repositório do GitHub associado.',
  /** `rules` says what the simple rules must get right. Without it, only an AI can help. */
  categories: {
    headings: { label: 'Capítulos ou títulos errados', rules: 'títulos com letra maior ou a negrito, numerados, ou do tipo "Capítulo 3"' },
    paragraphs: { label: 'Parágrafos partidos ou colados', rules: 'parágrafos com avanço ou espaço entre eles, mesmo a meio de uma mudança de página' },
    text: { label: 'Texto em falta ou a mais', rules: 'todo o texto do livro, sem cabeçalhos repetidos nem números de página' },
    media: { label: 'Imagens ou tabelas', rules: 'imagens de qualquer formato, e tabelas de DOCX, HTML e Markdown' },
    notes: { label: 'Notas de rodapé', rules: 'notas numeradas no fundo da página, em letra mais pequena' },
    style: { label: 'Estilo ou aparência', rules: '' },
    other: { label: 'Outro', rules: '' }
  },

  // settings
  localAi: 'IA local, com o Ollama',
  ollamaNotRunning: 'O Ollama não está a correr.',
  ollamaDownload: 'Descarregar o Ollama',
  ollamaDetect: 'Depois de o instalares e abrires, esta janela deteta-o sozinha.',
  model: 'Modelo',
  ollamaModels: {
    'qwen3.5:4b': 'Qwen 3.5 4B: leve, para 8 GB de memória',
    'qwen3.5:9b': 'Qwen 3.5 9B: mais certeiro, para 16 GB',
    'gemma4:12b': 'Gemma 4 12B: o mais capaz, para 24 GB'
  },
  installModel: (size: string) => `Instalar modelo (${size.replace('.', ',')} GB)`,
  installed: 'Instalado e pronto a usar.',
  stop: 'Parar',
  keyAi: 'IA com chave, da Anthropic',
  apiKey: 'Chave da API',
  keySource: {
    saved: 'Chave guardada e cifrada neste computador.',
    session: 'Sem porta-chaves disponível: a chave dura só até fechares a aplicação.',
    env: 'A usar a chave da variável ANTHROPIC_API_KEY.',
    none: 'Sem chave.'
  },
  createKey: 'Criar uma chave',
  remove: 'Remover',
  checking: 'A verificar…',
  save: 'Guardar',
  claudeModels: {
    'claude-opus-5-6': 'Claude Opus 5.6: melhor qualidade',
    'claude-sonnet-5-6': 'Claude Sonnet 5.6: mais económico'
  },
  useReports: 'Usar as correções que já pedi para orientar a IA nas próximas conversões',
  done: 'Concluído'
}

export type Texts = typeof pt

const en: Texts = {
  oldDoc: 'The old .doc format is not supported. Open it in Word or LibreOffice and save it as .docx.',
  unsupported: (ext) => `".${ext}" files are not supported. Use PDF, DOCX, Markdown, HTML or TXT.`,
  fileNotFound: 'The file could not be found.',
  notAFile: 'Choose a file, not a folder.',
  tooBig: 'The file is larger than 500 MB.',
  noText: 'The document has no text.',
  badDocx: 'The DOCX could not be opened. The file may be damaged.',
  pdfPassword: 'This PDF is password-protected. Remove the protection and try again.',
  badPdf: 'The PDF could not be opened. The file may be damaged.',
  scannedPdf: 'This PDF looks like a scan (images only, no text). Run it through an OCR program first and try again.',
  noBook: 'No book is open.',
  alreadyConverting: 'A conversion is already running.',
  cannotSaveThere: 'The file could not be saved there. It may be open in another program, or the folder may be read-only.',
  diskFull: 'There is not enough disk space.',
  unexpected: (m) => `Something unexpected went wrong: ${m}`,
  cannotRead: 'That file could not be read.',
  oneFile: 'Drop one file at a time.',

  claudeBadKey: 'The API key is not valid. Check it in the settings.',
  claudeNoAccess: 'This key does not have access to the chosen model.',
  claudeRateLimit: 'Too many requests. Wait a moment and try again.',
  claudeOffline: 'The AI service could not be reached. Check your internet connection, or use another mode.',
  claudeNoCredit: 'The API account has no credit. Top it up in the Anthropic console, or use another mode.',
  claudeDown: 'The AI service is having problems. Try again in a little while.',
  claudeRefused: (m) => `The AI service rejected the request: ${m}`,
  claudeNoKey: 'There is no API key. Add one in the settings, or use another mode.',

  ollamaClosed: 'Ollama is not running. Open it and try again.',
  ollamaInterrupted: 'The connection to Ollama was interrupted. Make sure it is open and try again.',
  ollamaNoModel: 'The chosen model is not installed yet. Install it in the settings.',
  ollamaMemory: 'There is not enough memory for this model. Choose a lighter one in the settings.',
  ollamaDisk: 'There is not enough disk space for the model.',
  ollamaOld: 'This model needs a newer version of Ollama. Update it and try again.',
  ollamaError: (m) => `Ollama returned an error: ${m}`,
  ollamaUnfinished: 'The model download did not finish. Try again: it resumes where it stopped.',
  alreadyPulling: 'A model is already being installed.',

  aiUnusable: 'The AI could not analyse this document. Try again, or use another mode.',
  aiPartial: (failed, total) => `The AI could not review ${failed} of ${total} excerpts. The automatic rules were used for those.`,
  chooseAi: 'Choose an AI to fix the problem.',
  onlyRulesToGithub: 'Only problems with the simple rules are sent to GitHub.',

  rulesNote: 'Converted with simple rules: the structure was worked out from the size, weight and position of the text.',
  localNote: (genre) => `Formatted on your computer by a local model. Genre identified: ${genre}.`,
  notesLanguage: 'inglês',
  genres: {
    fiction: 'fiction', 'non-fiction': 'non-fiction', poetry: 'poetry', drama: 'drama', technical: 'technical',
    academic: 'academic', children: "children's", other: 'other'
  },

  chooseDocument: 'Choose a document',
  documents: 'Documents',
  saveEpub: 'Save EPUB',
  untitled: 'Untitled',
  book: 'book',

  newDocument: 'New document',
  settings: 'Settings',
  close: 'Close',
  dropHere: 'Drag a document here',
  dropNow: 'Drop to convert',
  dropHint: 'or click to choose one. PDF, DOCX, Markdown, HTML or TXT.',
  howToFormat: 'How to format',
  engines: {
    rules: { label: 'Simple rules', hint: 'Free and instant. Nothing leaves your computer.' },
    ollama: { label: 'Local AI', hint: 'Free, with Ollama. Slower, but nothing leaves your computer.' },
    claude: { label: 'AI with a key', hint: 'The best result. You pay for what you use, and the text is sent to Anthropic.' }
  },
  ollamaMissing: 'Ollama and its model are not set up yet.',
  keyMissing: 'No API key has been added yet.',
  setUp: 'Set up',

  stages: { read: 'Reading the document', analyse: 'Understanding the book', format: 'Reviewing the formatting', build: 'Building the EPUB' },
  slowClaude: 'A long book can take a few minutes.',
  slowOllama: 'The AI runs on your computer. A long book can take quite a while, especially without a graphics card.',
  cancel: 'Cancel',

  title: 'Title',
  author: 'Author',
  unknown: 'Unknown',
  chapters: 'Chapters',
  titlePage: 'Title page',
  frontPages: 'Opening pages',
  continued: 'Continued',
  decisions: 'What was decided',
  stats: (words, images) => `${words} words, ${images} ${images === 1 ? 'image' : 'images'}`,
  cost: (usd) => `, approximate cost ${usd} USD`,
  removed: (n) => `Removed text (${n})`,
  preview: 'Chapter preview',
  reportProblem: 'Report a problem',
  saved: 'Saved. Show in folder',

  solveProblem: 'Solve a problem',
  whatWentWrong: 'What went wrong',
  where: 'Where',
  wholeBook: 'Whole book',
  description: 'Description',
  descriptionExample: 'E.g. section headings show up as normal text.',
  fixWith: 'Fix with',
  sendsText: ' (sends text to Anthropic)',
  fixWithAi: 'Fix with AI',
  setUpAi: 'Set up an AI to fix it',
  rulesShould: (what) => `The simple rules should handle ${what}. If they got that wrong, help improve them for everyone.`,
  rulesCannot: 'This depends on interpreting the book, which the simple rules do not do. Only an AI can solve it.',
  addExcerpt: 'Include an excerpt of the chapter. The report is public.',
  reportOnGithub: 'Report on GitHub',
  noRepo: 'This build has no GitHub repository linked to it.',
  categories: {
    headings: { label: 'Wrong chapters or headings', rules: 'headings that are larger, bold, numbered, or like "Chapter 3"' },
    paragraphs: { label: 'Split or merged paragraphs', rules: 'paragraphs with an indent or a gap between them, even across a page break' },
    text: { label: 'Missing or extra text', rules: 'all the text of the book, without running headers or page numbers' },
    media: { label: 'Images or tables', rules: 'images of any format, and tables from DOCX, HTML and Markdown' },
    notes: { label: 'Footnotes', rules: 'numbered notes at the bottom of the page, in smaller type' },
    style: { label: 'Style or appearance', rules: '' },
    other: { label: 'Other', rules: '' }
  },

  localAi: 'Local AI, with Ollama',
  ollamaNotRunning: 'Ollama is not running.',
  ollamaDownload: 'Download Ollama',
  ollamaDetect: 'Once you install and open it, this window detects it on its own.',
  model: 'Model',
  ollamaModels: {
    'qwen3.5:4b': 'Qwen 3.5 4B: light, for 8 GB of memory',
    'qwen3.5:9b': 'Qwen 3.5 9B: more accurate, for 16 GB',
    'gemma4:12b': 'Gemma 4 12B: the most capable, for 24 GB'
  },
  installModel: (size) => `Install model (${size} GB)`,
  installed: 'Installed and ready to use.',
  stop: 'Stop',
  keyAi: 'AI with a key, from Anthropic',
  apiKey: 'API key',
  keySource: {
    saved: 'Key saved and encrypted on this computer.',
    session: 'No keychain available: the key only lasts until you close the app.',
    env: 'Using the key from the ANTHROPIC_API_KEY variable.',
    none: 'No key.'
  },
  createKey: 'Create a key',
  remove: 'Remove',
  checking: 'Checking…',
  save: 'Save',
  claudeModels: {
    'claude-opus-5-6': 'Claude Opus 5.6: best quality',
    'claude-sonnet-5-6': 'Claude Sonnet 5.6: cheaper'
  },
  useReports: 'Use the fixes I have asked for to guide the AI in future conversions',
  done: 'Done'
}

export const texts: Record<Language, Texts> = { pt, en }

/** Texts in the current language. The main process and the window each keep their own. */
export let t: Texts = pt
export function setLanguage(l: Language): void {
  t = texts[l]
}
