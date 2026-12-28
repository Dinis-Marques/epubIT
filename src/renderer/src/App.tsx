import { useCallback, useEffect, useRef, useState } from 'react'
import { type ConversionResult, type EngineId, ENGINES, type Progress, type Result, type Settings } from '../../shared/types'
import { ReportDialog } from './ReportDialog'
import { ResultView } from './ResultView'
import { SettingsDialog } from './SettingsDialog'

const STAGES: Array<{ id: Progress['stage']; label: string; ai?: boolean }> = [
  { id: 'read', label: 'A ler o documento' },
  { id: 'analyse', label: 'A perceber o livro', ai: true },
  { id: 'format', label: 'A rever a formatação', ai: true },
  { id: 'build', label: 'A montar o EPUB' }
]

type Busy = { name: string; engine: EngineId; refining: boolean }

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [progress, setProgress] = useState<Progress>({ stage: 'read', value: 0 })
  const [result, setResult] = useState<ConversionResult | null>(null)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<'settings' | 'report' | null>(null)
  const [chapter, setChapter] = useState(0)
  const [over, setOver] = useState(false)
  const depth = useRef(0)

  useEffect(() => {
    void window.api.getSettings().then(setSettings)
    return window.api.onProgress(setProgress)
  }, [])

  const engine = settings?.engine ?? 'rules'
  const ready = !!settings?.ready[engine]

  const track = useCallback(async (b: Busy, job: () => Promise<Result<ConversionResult>>) => {
    setError('')
    setProgress({ stage: b.refining ? 'analyse' : 'read', value: 0 })
    setBusy(b)
    const r = await job()
    setBusy(null)
    if (r.ok) { setResult(r.value); setChapter(0); setVersion((v) => v + 1) }
    else if (!r.cancelled) setError(r.error)
  }, [])

  const convert = useCallback((path: string) => {
    if (!path) { setError('Não foi possível ler esse ficheiro.'); return }
    if (!ready) { setDialog('settings'); return }
    void track({ name: path.split(/[\\/]/).pop()!, engine, refining: false }, () => window.api.convert(path))
  }, [engine, ready, track])

  const pick = async (): Promise<void> => {
    if (!ready) { setDialog('settings'); return }
    const p = await window.api.pickFile()
    if (p) convert(p)
  }

  const canDrop = !busy && !result && !dialog
  const dragProps = {
    onDragEnter: (e: React.DragEvent) => { e.preventDefault(); depth.current++; if (canDrop) setOver(true) },
    onDragLeave: () => { if (--depth.current <= 0) { depth.current = 0; setOver(false) } },
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = canDrop ? 'copy' : 'none' },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      depth.current = 0
      setOver(false)
      const files = e.dataTransfer.files
      if (!canDrop || !files.length) return
      if (files.length > 1) setError('Larga um ficheiro de cada vez.')
      else convert(window.api.pathForFile(files[0]))
    }
  }

  const steps = STAGES.filter((s) => (!s.ai || busy?.engine !== 'rules') && !(busy?.refining && s.id === 'read'))
  const current = steps.findIndex((s) => s.id === progress.stage)

  return (
    <div className="app" {...dragProps}>
      <header className="bar">
        <span className="logo">epub<b>IT!</b></span>
        <div className="grow" />
        {result && !busy && <button className="ghost" onClick={() => { setResult(null); setError('') }}>Novo documento</button>}
        <button className="ghost" onClick={() => setDialog('settings')} disabled={!!busy}>Definições</button>
      </header>

      {error && (
        <div className="error" role="alert">
          <span>{error}</span>
          <button className="ghost" onClick={() => setError('')} aria-label="Fechar aviso">Fechar</button>
        </div>
      )}

      {busy ? (
        <main className="center">
          <div className="working">
            <h1>{busy.name}</h1>
            <ol className="steps" aria-live="polite">
              {steps.map((s, i) => (
                <li key={s.id} className={i < current ? 'done' : i === current ? 'now' : ''}>
                  <span>{s.label}</span>
                  <span className="track"><span style={{ transform: `scaleX(${i < current ? 1 : i === current ? Math.max(0.04, progress.value) : 0})` }} /></span>
                </li>
              ))}
            </ol>
            {busy.engine === 'claude' && <p className="hint">Um livro longo pode levar alguns minutos.</p>}
            {busy.engine === 'ollama' && <p className="hint">A IA corre no teu computador. Um livro longo pode demorar bastante, sobretudo sem placa gráfica.</p>}
            <button onClick={() => void window.api.cancel()}>Cancelar</button>
          </div>
        </main>
      ) : result ? (
        <ResultView key={version} result={result} chapter={chapter} onChapter={setChapter} onReport={() => setDialog('report')} onError={setError} />
      ) : (
        <main className="center">
          <button className={`drop ${over ? 'over' : ''}`} onClick={() => void pick()}>
            <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
              <path d="M24 12c-4-3-9-4-16-4v28c7 0 12 1 16 4 4-3 9-4 16-4V8c-7 0-12 1-16 4Zm0 0v28" />
            </svg>
            <strong>{over ? 'Larga para converter' : 'Arrasta um documento para aqui'}</strong>
            <span>ou clica para escolher. PDF, DOCX, Markdown, HTML ou TXT.</span>
          </button>
          {settings && (
            <fieldset className="engines">
              <legend>Como formatar</legend>
              {ENGINES.map((e) => (
                <label key={e.id} className={e.id === engine ? 'on' : ''}>
                  <input type="radio" name="engine" checked={e.id === engine}
                    onChange={() => void window.api.setOptions({ engine: e.id }).then(setSettings)} />
                  <strong>{e.label}</strong>
                  <span>{e.hint}</span>
                </label>
              ))}
            </fieldset>
          )}
          {settings && (
            <p className="hint setup">
              {!ready && <>{engine === 'ollama' ? 'Falta preparar o Ollama e o modelo.' : 'Falta adicionar a chave da API.'}{' '}
                <button className="link" onClick={() => setDialog('settings')}>Configurar</button></>}
            </p>
          )}
        </main>
      )}

      {dialog === 'settings' && settings && <SettingsDialog settings={settings} onChange={setSettings} onClose={() => {
        setDialog(null)
        void window.api.getSettings().then(setSettings)
      }} />}
      {dialog === 'report' && result && settings && (
        <ReportDialog
          result={result} chapter={chapter} settings={settings}
          onClose={() => setDialog(null)}
          onSetup={() => setDialog('settings')}
          onFix={(report, ai) => {
            setDialog(null)
            void track({ name: result.sourceName, engine: ai, refining: true }, () => window.api.fix(report, ai))
          }}
        />
      )}
    </div>
  )
}
