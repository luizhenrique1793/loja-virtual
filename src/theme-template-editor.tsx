import { CodeXml, History } from 'lucide-react'
import { useRef } from 'react'
import { sameTheme, themeHistoryLimit, versionLabels, type StoreTheme, type ThemeVersion } from './theme-store'
import { templateClasses, templateDefinitions, templateLimit, templatePages, templateSource, type TemplatePage, type ThemeTemplates } from './theme-templates'
import { PanelHeading } from './ui'

interface TemplateEditorProps {
  templates?: ThemeTemplates
  page: TemplatePage
  onPage: (page: TemplatePage) => void
  onChange: (templates: ThemeTemplates) => void
}

export function ThemeTemplateEditor({ templates, page, onPage, onChange }: TemplateEditorProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const definition = templateDefinitions[page]
  const source = templateSource(page, templates)

  function update(value: string) {
    const next = { ...templates }
    if (value === definition.source) delete next[page]
    else next[page] = value
    onChange(next)
  }

  function insert(name: string, block: boolean) {
    const textarea = field.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const token = block ? `\n{{${name}}}\n` : `{{${name}}}`
    const next = source.slice(0, start) + token + source.slice(end)
    if (next.length > templateLimit) return
    update(next)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + token.length, start + token.length)
    })
  }

  return <section className="panel" aria-labelledby="theme-template-title">
    <PanelHeading id="theme-template-title" icon={<CodeXml size={18} />} title="Templates HTML" />
    <div className="detail-body settings-stack">
      <label className="field">Página do template
        <select value={page} onChange={(event) => {
          const next = templatePages.find((value) => value === event.target.value)
          if (next) onPage(next)
        }}>
          {templatePages.map((value) => <option key={value} value={value}>{templateDefinitions[value].label}</option>)}
        </select>
      </label>
      <label className="field">HTML do template
        <textarea ref={field} key={page} className="theme-html-code" rows={16} spellCheck={false} maxLength={templateLimit}
          value={source} onChange={(event) => update(event.target.value)} aria-describedby="template-help" />
      </label>
      <div className="theme-card-actions">
        <button type="button" className="button button-secondary" disabled={source === definition.source}
          onClick={() => update(definition.source)}>Usar HTML padrão desta página</button>
      </div>
      <p id="template-help" className="settings-field-help">
        Insira variáveis no conteúdo do HTML. Coloque os blocos dinâmicos em uma linha própria dentro de uma seção ou divisão.
      </p>
      <div className="template-insert">
        <h3>Variáveis da página</h3>
        {Object.entries(definition.blocks).map(([name, label]) => variableButton(name, label, true))}
        {Object.entries(definition.text).map(([name, label]) => variableButton(name, label, false))}
      </div>
      <p className="settings-field-help">Classes do tema {Object.keys(templateClasses).map((value) => <code key={value}> {value}</code>)}.</p>
    </div>
  </section>

  function variableButton(name: string, label: string, block: boolean) {
    const required = (definition.required as readonly string[]).includes(name)
    return <button key={name} type="button" className="button button-secondary" title={label}
      aria-label={`Inserir ${name}. ${label}${required ? '. Obrigatória' : ''}`} onClick={() => insert(name, block)}>
      <code>{`{{${name}}}`}</code><small>{required ? `${label} · obrigatória` : label}</small>
    </button>
  }
}

const versionDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function ThemeHistory({ theme, active, versions, dirty, onRestore }: {
  theme: StoreTheme; active: StoreTheme; versions: ThemeVersion[]; dirty: boolean; onRestore: (id: string) => void
}) {
  return <section className="panel" aria-labelledby="theme-history-title">
    <PanelHeading id="theme-history-title" icon={<History size={18} />} title="Histórico de versões" />
    <div className="detail-body settings-stack">
      <p className="settings-field-help">Até {themeHistoryLimit} versões neste navegador. Restaurar atualiza o rascunho. Publique para aplicar a versão à vitrine.</p>
      {dirty && <p className="settings-field-help">Salve ou descarte as alterações antes de restaurar uma versão.</p>}
      {versions.length ? <ol className="theme-history-list">{versions.map((version) => {
        const isDraft = sameTheme(theme, version.theme)
        const isActive = sameTheme(active, version.theme)
        return <li key={version.id}>
          <div>
            <strong>{versionLabels[version.event]}</strong>
            <p>{version.theme.name} · <time dateTime={version.date}>{versionDate.format(new Date(version.date))}</time></p>
            {(isDraft || isActive) && <small>{[isDraft && 'Rascunho atual', isActive && 'Conteúdo da vitrine ativa'].filter(Boolean).join(' · ')}</small>}
          </div>
          <button type="button" className="button button-secondary" disabled={dirty || isDraft} onClick={() => onRestore(version.id)}>Restaurar como rascunho</button>
        </li>
      })}</ol> : <p>A primeira versão é registrada ao salvar ou publicar este tema.</p>}
    </div>
  </section>
}
