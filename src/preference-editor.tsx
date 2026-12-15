import { SlidersHorizontal } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { isVisible, readPreferences, savePreferences, type Preferences } from './store-preferences'
import { Notice, PageHeading, PanelHeading } from './ui'

export function PreferenceEditor({ preferences }: { preferences: Preferences }) {
  const [values, setValues] = useState(() => {
    try {
      return readPreferences(preferences)
    } catch {
      return undefined
    }
  })
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string }>()

  function change(name: string, value: string | boolean) {
    setValues((current) => ({ ...current, [name]: value }))
    setFeedback(undefined)
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!values) return
    try {
      const error = savePreferences(preferences, values)
      setFeedback(error ? { tone: 'error', text: error } : { tone: 'success', text: 'Preferências salvas neste navegador.' })
      if (!error) setValues(readPreferences(preferences))
    } catch {
      setFeedback({ tone: 'error', text: 'Não foi possível salvar as preferências neste navegador.' })
    }
  }

  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title={preferences.title} description={preferences.description} />
    {!values ? <Notice tone="error">Não foi possível carregar as preferências neste navegador.</Notice>
      : <form id="preferencias-da-loja" className="editor-form" onSubmit={save}>
        <p className="settings-field-help">Preferências locais de demonstração. Para aplicá-las na vitrine ou processar pedidos, conecte os serviços da loja.</p>
        {preferences.groups.map(({ title, fields }, index) => <section className="panel" aria-labelledby={`preference-${index}`} key={title}>
          <PanelHeading title={title} id={`preference-${index}`} icon={<SlidersHorizontal size={17} />} />
          <div className="form-grid settings-page-grid">
            {fields.filter((field) => isVisible(field, values)).map((field) => {
              const value = values[field.name]
              if (typeof field.initial === 'boolean') return <label className="settings-check span-two" key={field.name}>
                <input type="checkbox" name={field.name} checked={value === true} onChange={(event) => change(field.name, event.target.checked)} />
                {field.label}
              </label>

              const common = {
                name: field.name,
                value: String(value),
                required: field.required,
                onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => change(field.name, event.target.value),
                'aria-describedby': field.hint ? `hint-${field.name}` : undefined,
              }
              return <label className={field.kind === 'textarea' ? 'field span-two' : 'field'} key={field.name}>
                {field.label}
                {field.options ? <select {...common}>{field.options.map(([option, label]) => <option value={option} key={option}>{label}</option>)}</select>
                  : field.kind === 'textarea' ? <textarea {...common} rows={3} maxLength={field.max} />
                  : <input {...common} type={field.kind ?? 'text'}
                    min={field.kind === 'number' ? 0 : undefined} max={field.kind === 'number' ? field.max : undefined}
                    maxLength={field.kind !== 'number' ? field.max ?? (field.kind === 'email' ? 254 : 160) : undefined} />}
                {field.hint && <span className="settings-field-help" id={`hint-${field.name}`}>{field.hint}</span>}
              </label>
            })}
          </div>
        </section>)}
        {feedback && <Notice tone={feedback.tone}>{feedback.text}</Notice>}
        <div className="form-actions"><button className="button button-primary" type="submit">Salvar preferências</button></div>
      </form>}
  </>
}
