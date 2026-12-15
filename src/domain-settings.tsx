import { Globe2, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Notice, PageHeading, PanelHeading } from './ui'

interface Domains {
  primary: string
  hosts: string[]
}

const key = 'rarissimo-shop:settings:domains:v1'
const example: Domains = { primary: 'loja.example.com', hosts: ['loja.example.com', 'vitrine.example.net'] }
const hostnamePattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$/

export function readDomains(): Domains | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return example
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === 'object' && 'hosts' in value && Array.isArray(value.hosts)
      && 'primary' in value && typeof value.primary === 'string' && value.hosts.includes(value.primary)
      && value.hosts.every((host) => typeof host === 'string' && hostnamePattern.test(host))
      && new Set(value.hosts).size === value.hosts.length) {
      return { primary: value.primary, hosts: value.hosts }
    }
  } catch {
    // A leitura com erro é informada na tela.
  }
}

export function DomainSettings() {
  const [domains, setDomains] = useState(readDomains)
  const [draft, setDraft] = useState('')
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string }>()

  function persist(next: Domains, message: string) {
    localStorage.setItem(key, JSON.stringify(next))
    setDomains(next)
    setFeedback({ tone: 'success', text: message })
  }

  function updateDomain(input: string, action: 'add' | 'primary') {
    const current = readDomains()
    if (!current) {
      setFeedback({ tone: 'error', text: 'Não foi possível ler os domínios locais.' })
      return
    }
    try {
      if (action === 'primary') {
        if (!current.hosts.includes(input)) {
          setFeedback({ tone: 'error', text: 'Cadastre esse endereço antes de defini-lo como principal.' })
          return
        }
        persist({ ...current, primary: input }, 'Domínio principal atualizado neste navegador.')
        return
      }
      const host = input.trim().toLowerCase().replace(/\.$/, '')
      if (!hostnamePattern.test(host)) {
        setFeedback({ tone: 'error', text: 'Informe somente o domínio, como loja.example.com.' })
        return
      }
      if (current.hosts.includes(host)) {
        setFeedback({ tone: 'error', text: 'Esse domínio já está cadastrado.' })
        return
      }
      persist({ ...current, hosts: [...current.hosts, host] }, 'Domínio adicionado neste navegador.')
      setDraft('')
    } catch {
      setFeedback({ tone: 'error', text: 'Não foi possível gravar os domínios neste navegador.' })
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    updateDomain(draft, 'add')
  }

  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title="Domínios" description="Cadastre os endereços da vitrine e escolha qual será o principal." />
    {!domains ? <Notice tone="error">Não foi possível carregar os domínios neste navegador.</Notice>
      : <div className="settings-stack">
        <section className="panel" aria-labelledby="domain-main">
          <PanelHeading id="domain-main" title="Endereço principal" icon={<Globe2 size={18} />} />
          <div className="detail-body">
            <strong className="settings-slug">{domains.primary}</strong>
            <p>Os endereços são rascunhos locais. A publicação depende de integração com DNS e hospedagem.</p>
          </div>
        </section>
        <section className="panel table-wrap" aria-label="Domínios cadastrados">
          <table className="record-table" aria-label="Domínios cadastrados">
            <thead><tr><th scope="col">Endereço</th><th scope="col">Situação local</th><th scope="col">Ações</th></tr></thead>
            <tbody>{domains.hosts.map((host) => <tr key={host}>
              <th scope="row" className="settings-slug">{host}</th>
              <td data-label="Situação local"><Badge tone={host === domains.primary ? 'purple' : 'neutral'}>{host === domains.primary ? 'Principal' : 'Cadastrado'}</Badge></td>
              <td data-label="Ações">{host !== domains.primary
                ? <button type="button" className="text-button" aria-label={`Definir ${host} como principal`} onClick={() => updateDomain(host, 'primary')}>Definir como principal</button>
                : '—'}</td>
            </tr>)}</tbody>
          </table>
        </section>
        {feedback && <Notice tone={feedback.tone}>{feedback.text}</Notice>}
        <section className="panel" aria-labelledby="domain-add">
          <PanelHeading id="domain-add" title="Adicionar domínio" icon={<Plus size={18} />} />
          <form className="detail-body settings-stack" onSubmit={add}>
            <label className="field">Endereço do domínio
              <input required maxLength={254} name="host" placeholder="loja.example.com" spellCheck={false} autoCapitalize="none"
                value={draft} onChange={(event) => { setDraft(event.target.value); setFeedback(undefined) }} />
            </label>
            <div className="form-actions"><button className="button button-primary" type="submit">Adicionar domínio</button></div>
          </form>
        </section>
      </div>}
  </>
}
