import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app, safeStorage } from 'electron'
import { LANGUAGES } from '../shared/i18n'
import { ENGINES, MODELS, OLLAMA_MODELS, type Options, type Report, type Settings } from '../shared/types'

const file = (name: string): string => join(app.getPath('userData'), name)

function readJson<T>(name: string, fallback: T): T {
  const p = file(name)
  if (!existsSync(p)) return fallback
  try { return JSON.parse(readFileSync(p, 'utf8')) as T }
  catch {
    renameSync(p, `${p}.corrompido`)
    return fallback
  }
}

function writeJson(name: string, value: unknown): void {
  const p = file(name)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(`${p}.tmp`, JSON.stringify(value, null, 2))
  renameSync(`${p}.tmp`, p)
}

interface Saved extends Partial<Options> { key?: string }
let sessionKey = ''

/** No Linux sem porta-chaves, o Electron "cifra" com uma chave fixa. Isso não conta como seguro. */
const canEncrypt = (): boolean =>
  safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')

export function getKey(): { key: string; source: Settings['keySource'] } {
  if (sessionKey) return { key: sessionKey, source: 'session' }
  const { key } = readJson<Saved>('settings.json', {})
  if (key) {
    try { return { key: safeStorage.decryptString(Buffer.from(key, 'base64')), source: 'saved' } }
    catch { /* cifrada noutra conta ou máquina */ }
  }
  const env = process.env.ANTHROPIC_API_KEY ?? ''
  return env ? { key: env, source: 'env' } : { key: '', source: 'none' }
}

export function saveKey(key: string): void {
  const s = readJson<Saved>('settings.json', {})
  sessionKey = ''
  delete s.key
  if (key && canEncrypt()) s.key = safeStorage.encryptString(key).toString('base64')
  else sessionKey = key
  writeJson('settings.json', s)
}

export function getOptions(): Options {
  const s = readJson<Saved>('settings.json', {})
  return {
    // Quem já tinha uma chave antes de haver escolha continua a usá-la.
    engine: ENGINES.find((e) => e === s.engine) ?? (s.key ? 'claude' : 'rules'),
    model: MODELS.find((m) => m.id === s.model)?.id ?? MODELS[0].id,
    ollamaModel: OLLAMA_MODELS.find((m) => m.id === s.ollamaModel)?.id ?? OLLAMA_MODELS[0].id,
    useReports: s.useReports ?? true,
    language: LANGUAGES.find((l) => l.id === s.language)?.id ?? (app.getLocale().startsWith('pt') ? 'pt' : 'en')
  }
}

export function saveOptions(o: Partial<Options>): void {
  const { engine, model, ollamaModel, useReports, language } = { ...getOptions(), ...o }
  writeJson('settings.json', { ...readJson<Saved>('settings.json', {}), engine, model, ollamaModel, useReports, language })
}

export const listReports = (): Report[] => readJson<Report[]>('reports.json', [])

export function addReport(category: string, description: string): void {
  writeJson('reports.json', [...listReports(), { id: randomUUID(), date: new Date().toISOString(), category, description }])
}
