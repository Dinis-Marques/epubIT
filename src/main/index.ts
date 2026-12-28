import { writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, shell } from 'electron'
import type { EngineId, NewReport, Options, Result, Settings } from '../shared/types'
import { claudeEngine, claudeError } from './ai/claude'
import { ollamaEngine, ollamaStatus, pullModel } from './ai/ollama'
import { type AIConfig, Converter } from './converter'
import { UserError } from './errors'
import { EXTENSIONS } from './extract'
import { encodePng } from './extract/png'
import { issueUrl } from './issue'
import { addReport, getKey, getOptions, listReports, saveKey, saveOptions } from './store'
import { setLanguage, t } from '../shared/i18n'

declare const __REPO__: string

const here = fileURLToPath(new URL('.', import.meta.url))
let win: BrowserWindow | null = null
let lastSaved = ''

/** Fotografias ficam muito mais pequenas em JPEG; gráficos e transparências ficam em PNG. */
const encodeImage = async (rgba: Uint8Array, w: number, h: number) => {
  let opaque = true
  const bgra = Buffer.alloc(rgba.length)
  for (let i = 0; i < rgba.length; i += 4) {
    bgra[i] = rgba[i + 2]; bgra[i + 1] = rgba[i + 1]; bgra[i + 2] = rgba[i]; bgra[i + 3] = rgba[i + 3]
    if (rgba[i + 3] !== 255) opaque = false
  }
  let img = nativeImage.createFromBitmap(bgra, { width: w, height: h })
  const big = Math.max(w, h) > 2000
  if (big) img = w >= h ? img.resize({ width: 2000, quality: 'best' }) : img.resize({ height: 2000, quality: 'best' })
  const png = big ? new Uint8Array(img.toPNG()) : await encodePng(rgba, w, h, 4)
  if (!opaque || png.length < 100_000) return { data: png, mime: 'image/png' }
  const jpg = new Uint8Array(img.toJPEG(88))
  return jpg.length * 2 < png.length ? { data: jpg, mime: 'image/jpeg' } : { data: png, mime: 'image/png' }
}

const converter = new Converter((p) => win?.webContents.send('progress', p), encodeImage)

async function attempt<T>(fn: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return { ok: true, value: await fn() }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError' || e instanceof Anthropic.APIUserAbortError) return { ok: false, error: '', cancelled: true }
    const err = claudeError(e)
    if (!(err instanceof UserError)) console.error(err)
    return { ok: false, error: err instanceof UserError ? err.message : t.unexpected(err.message) }
  }
}

async function getSettings(): Promise<Settings> {
  const o = getOptions()
  const { source } = getKey()
  const { installed } = await ollamaStatus()
  return {
    ...o,
    keySource: source,
    ready: { rules: true, claude: source !== 'none', ollama: installed.includes(o.ollamaModel) },
    repo: __REPO__
  }
}

function aiConfig(id: EngineId): AIConfig | null {
  if (id === 'rules') return null
  const o = getOptions()
  const pastReports = o.useReports ? listReports().slice(-10).map((r) => `${r.category}: ${r.description}`.slice(0, 400)) : []
  if (id === 'ollama') return { engine: ollamaEngine(o.ollamaModel), pastReports }
  const { key } = getKey()
  if (!key) throw new UserError(t.claudeNoKey)
  return { engine: claudeEngine(new Anthropic({ apiKey: key, maxRetries: 4 }), o.model), pastReports }
}

let pulling: AbortController | null = null

function registerIpc(): void {
  ipcMain.handle('pickFile', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: t.chooseDocument,
      properties: ['openFile'],
      filters: [{ name: t.documents, extensions: EXTENSIONS }]
    })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('convert', (_e, path: string) => attempt(() => converter.convert(String(path), aiConfig(getOptions().engine))))
  ipcMain.handle('fix', (_e, r: NewReport, engine: EngineId) => attempt(async () => {
    const ai = aiConfig(engine)
    if (!ai) throw new UserError(t.chooseAi)
    const description = String(r.description).slice(0, 4000)
    const result = await converter.refine(`${t.categories[r.category].label} (${r.chapter}): ${description}`, ai, r.category === 'text')
    // Só depois de resolvido passa a orientar as próximas conversões.
    addReport(t.categories[r.category].label, description)
    return result
  }))
  ipcMain.handle('openIssue', (_e, r: NewReport, includeExcerpt: boolean) => attempt(async () => {
    const s = converter.session
    if (!s || s.engine !== 'rules') throw new UserError(t.onlyRulesToGithub)
    if (!__REPO__) throw new UserError(t.noRepo)
    await shell.openExternal(issueUrl(__REPO__, {
      report: r,
      version: app.getVersion(),
      platform: `${process.platform} ${process.arch}`,
      format: extname(s.path).slice(1).toLowerCase(),
      blocks: s.doc.blocks,
      excerpt: includeExcerpt ? converter.excerpt(r.chapterIndex) : ''
    }))
  }))
  ipcMain.handle('cancel', () => converter.cancel())
  ipcMain.handle('preview', (_e, i: number) => converter.preview(Number(i)))

  ipcMain.handle('save', (_e, meta: { title: string; author: string }) => attempt(async () => {
    converter.setMeta(String(meta.title), String(meta.author))
    const r = await dialog.showSaveDialog(win!, {
      title: t.saveEpub,
      defaultPath: join(app.getPath('documents'), converter.suggestedName()),
      filters: [{ name: 'EPUB', extensions: ['epub'] }]
    })
    if (r.canceled || !r.filePath) return null
    try { await writeFile(r.filePath, await converter.pack()) }
    catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') throw new UserError(t.cannotSaveThere)
      if (code === 'ENOSPC') throw new UserError(t.diskFull)
      throw e
    }
    lastSaved = r.filePath
    return r.filePath
  }))
  ipcMain.handle('reveal', () => { if (lastSaved) shell.showItemInFolder(lastSaved) })

  ipcMain.handle('getSettings', () => getSettings())
  ipcMain.handle('setOptions', (_e, o: Partial<Options>) => { saveOptions(o); setLanguage(getOptions().language); return getSettings() })
  ipcMain.handle('setKey', (_e, raw: string) => attempt(async () => {
    const key = String(raw).trim()
    // Listar modelos é gratuito e confirma a chave antes de a guardar.
    if (key) await new Anthropic({ apiKey: key, maxRetries: 1, timeout: 20_000 }).models.list({ limit: 1 })
    saveKey(key)
    return getSettings()
  }))

  ipcMain.handle('ollamaStatus', () => ollamaStatus())
  ipcMain.handle('pullModel', (_e, model: string) => attempt(async () => {
    if (pulling) throw new UserError(t.alreadyPulling)
    pulling = new AbortController()
    try { await pullModel(String(model), (v) => win?.webContents.send('pull-progress', v), pulling.signal) }
    finally { pulling = null }
  }))
  ipcMain.handle('cancelPull', () => pulling?.abort())
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1080, height: 740, minWidth: 720, minHeight: 540,
    show: false,
    title: 'epubIT!',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#171614' : '#faf9f6',
    autoHideMenuBar: true,
    webPreferences: { preload: join(here, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false }
  })
  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => { converter.cancel(); pulling?.abort(); win = null })
  // Largar um ficheiro fora do sítio, ou uma ligação do livro, nunca pode navegar a janela.
  win.webContents.on('will-frame-navigate', (e) => { if (e.url !== 'about:srcdoc') e.preventDefault() })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(platform\.claude\.com|ollama\.com)\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(here, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() })
  void app.whenReady().then(() => {
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
    setLanguage(getOptions().language)
    registerIpc()
    createWindow()
    app.on('activate', () => { if (!win) createWindow() })
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
}
