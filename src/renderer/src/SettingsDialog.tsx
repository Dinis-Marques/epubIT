import { useCallback, useEffect, useState } from 'react'
import { t } from '../../shared/i18n'
import { MODELS, OLLAMA_MODELS, type OllamaStatus, type Options, type Settings } from '../../shared/types'
import { Dialog } from './Dialog'

interface Props { settings: Settings; onChange: (s: Settings) => void; onClose: () => void }

export function SettingsDialog({ settings, onChange, onClose }: Props) {
  const options = async (o: Partial<Options>): Promise<void> => onChange(await window.api.setOptions(o))
  return (
    <Dialog title={t.settings} onClose={onClose}>
      <Ollama settings={settings} onChange={onChange} options={options} />
      <Claude settings={settings} onChange={onChange} options={options} />
      <section>
        <label className="switch">
          <input type="checkbox" checked={settings.useReports} onChange={(e) => void options({ useReports: e.target.checked })} />
          <span>{t.useReports}</span>
        </label>
      </section>
      <div className="actions"><button className="primary" onClick={onClose}>{t.done}</button></div>
    </Dialog>
  )
}

type PartProps = Omit<Props, 'onClose'> & { options: (o: Partial<Options>) => Promise<void> }

function Ollama({ settings, onChange, options }: PartProps) {
  const [status, setStatus] = useState<OllamaStatus | null>(null)
  const [pull, setPull] = useState<number | null>(null)
  const [error, setError] = useState('')

  const check = useCallback(async () => setStatus(await window.api.ollamaStatus()), [])
  // Enquanto não estiver a correr, vai verificando: assim deteta sozinho o fim da instalação.
  useEffect(() => {
    void check()
    if (status?.running) return
    const t = setInterval(() => void check(), 3000)
    return () => clearInterval(t)
  }, [check, status?.running])
  useEffect(() => window.api.onPullProgress(setPull), [])

  const model = OLLAMA_MODELS.find((m) => m.id === settings.ollamaModel)!
  const installed = !!status?.installed.includes(model.id)

  const install = async (): Promise<void> => {
    setError('')
    setPull(0)
    const r = await window.api.pullModel(model.id)
    setPull(null)
    if (!r.ok && !r.cancelled) setError(r.error)
    await check()
    onChange(await window.api.getSettings())
  }

  return (
    <section>
      <h3>{t.localAi}</h3>
      {status && !status.running && (
        <p className="hint">
          {t.ollamaNotRunning} <a href="https://ollama.com/download" target="_blank" rel="noreferrer">{t.ollamaDownload}</a>.{' '}
          {t.ollamaDetect}
        </p>
      )}
      {status?.running && (
        <>
          <label>{t.model}
            <select value={model.id} disabled={pull !== null} onChange={(e) => void options({ ollamaModel: e.target.value })}>
              {OLLAMA_MODELS.map((m) => <option key={m.id} value={m.id}>{t.ollamaModels[m.id]}</option>)}
            </select>
          </label>
          {pull !== null ? (
            <div className="row pull">
              <span className="track"><span style={{ transform: `scaleX(${pull})` }} /></span>
              <span className="hint">{Math.floor(pull * 100)}%</span>
              <button onClick={() => void window.api.cancelPull()}>{t.stop}</button>
            </div>
          ) : installed
            ? <p className="hint">{t.installed}</p>
            : <button onClick={() => void install()}>{t.installModel(model.size)}</button>}
        </>
      )}
      {error && <p className="warn" role="alert">{error}</p>}
    </section>
  )
}

function Claude({ settings, onChange, options }: PartProps) {
  const [key, setKey] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const { keySource } = settings

  const saveKey = async (value: string): Promise<void> => {
    setChecking(true)
    setError('')
    const r = await window.api.setKey(value)
    setChecking(false)
    if (r.ok) { onChange(r.value); setKey('') } else setError(r.error)
  }

  return (
    <section>
      <h3>{t.keyAi}</h3>
      <form onSubmit={(e) => { e.preventDefault(); if (key.trim()) void saveKey(key) }}>
        <label>{t.apiKey}
          <span className="row">
            <input type="password" autoComplete="off" value={key} placeholder={keySource === 'none' ? 'sk-ant-…' : '••••••••'} onChange={(e) => setKey(e.target.value)} />
            <button disabled={!key.trim() || checking}>{checking ? t.checking : t.save}</button>
          </span>
        </label>
      </form>
      <p className="hint">
        {t.keySource[keySource]}{' '}
        {keySource === 'none' && <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">{t.createKey}</a>}
        {(keySource === 'saved' || keySource === 'session') && <button className="link" onClick={() => void saveKey('')}>{t.remove}</button>}
      </p>
      {error && <p className="warn" role="alert">{error}</p>}
      {keySource !== 'none' && (
        <label>{t.model}
          <select value={settings.model} onChange={(e) => void options({ model: e.target.value })}>
            {MODELS.map((m) => <option key={m.id} value={m.id}>{t.claudeModels[m.id]}</option>)}
          </select>
        </label>
      )}
    </section>
  )
}
