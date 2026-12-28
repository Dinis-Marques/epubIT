import { useState } from 'react'
import { type ConversionResult, type EngineId, ENGINES, type NewReport, REPORT_CATEGORIES, type Settings } from '../../shared/types'
import { Dialog } from './Dialog'

interface Props {
  result: ConversionResult
  chapter: number
  settings: Settings
  onClose: () => void
  onFix: (report: NewReport, engine: EngineId) => void
  onSetup: () => void
}

export function ReportDialog({ result, chapter, settings, onClose, onFix, onSetup }: Props) {
  const ais = ENGINES.filter((e) => e.id !== 'rules' && settings.ready[e.id])
  const [category, setCategory] = useState(0)
  const [where, setWhere] = useState(chapter)
  const [description, setDescription] = useState('')
  const [ai, setAi] = useState<EngineId | undefined>(ais.find((e) => e.id === result.engine)?.id ?? ais[0]?.id)
  const [excerpt, setExcerpt] = useState(false)
  const [error, setError] = useState('')

  const fromRules = result.engine === 'rules'
  const { label, rules } = REPORT_CATEGORIES[category]
  const empty = !description.trim()
  const report: NewReport = {
    category: label,
    chapter: where < 0 ? 'livro inteiro' : where === 0 ? 'folha de rosto' : result.chapters[where].title,
    chapterIndex: where < 0 ? null : where,
    description: description.trim()
  }

  const send = async (): Promise<void> => {
    const r = await window.api.openIssue(report, excerpt && where >= 0)
    if (r.ok) onClose()
    else setError(r.error)
  }

  return (
    <Dialog title="Resolver um problema" onClose={onClose}>
      <label>O que correu mal
        <select value={category} onChange={(e) => setCategory(Number(e.target.value))}>
          {REPORT_CATEGORIES.map((c, i) => <option key={c.label} value={i}>{c.label}</option>)}
        </select>
      </label>
      <label>Onde
        <select value={where} onChange={(e) => setWhere(Number(e.target.value))}>
          <option value={-1}>Livro inteiro</option>
          {result.chapters.map((c, i) => <option key={i} value={i}>{i === 0 ? 'Folha de rosto' : c.title}</option>)}
        </select>
      </label>
      <label>Descrição
        <textarea rows={4} autoFocus value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="Ex.: os títulos das secções aparecem como texto normal." />
      </label>
      {ais.length > 1 && (
        <label>Corrigir com
          <select value={ai} onChange={(e) => setAi(e.target.value as EngineId)}>
            {ais.map((e) => <option key={e.id} value={e.id}>{e.label}{e.id === 'claude' ? ' (envia texto à Anthropic)' : ''}</option>)}
          </select>
        </label>
      )}

      {error && <p className="warn" role="alert">{error}</p>}
      <div className="actions">
        <button className="ghost" onClick={onClose}>Cancelar</button>
        {ai
          ? <button className="primary" disabled={empty} onClick={() => onFix(report, ai)}>Corrigir com IA</button>
          : <button className="primary" onClick={onSetup}>Configurar uma IA para corrigir</button>}
      </div>

      {fromRules && (
        <div className="github">
          {rules ? (
            <>
              <p>As regras simples devem acertar em {rules}. Se falharam nisso, ajuda a melhorá-las para todos.</p>
              <label className="switch">
                <input type="checkbox" checked={excerpt} disabled={where < 0} onChange={(e) => setExcerpt(e.target.checked)} />
                <span>Juntar um excerto do capítulo. O reporte é público.</span>
              </label>
              <button disabled={empty || !settings.repo} onClick={() => void send()}>Reportar no GitHub</button>
              {!settings.repo && <p className="hint">Esta versão ainda não tem um repositório do GitHub associado.</p>}
            </>
          ) : <p>Isto depende da interpretação do livro, que as regras simples não fazem. Só uma IA o pode resolver.</p>}
        </div>
      )}
    </Dialog>
  )
}
