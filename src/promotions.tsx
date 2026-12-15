import { ChevronRight, Plus, Tag, TrendingUp, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useCategories } from './category-store'
import { couponPath } from './coupon-store'
import { DecimalField } from './payment-rules'
import { useCatalog } from './products'
import { campaignStatus, campaignStatuses, defaultCampaign, progressivePath, promotionsPath, saveCampaign, thresholdLimit, tierLimit, useCampaigns, type Campaign } from './progressive-store'
import { Badge, EmptyState, FilterGroup, money, Notice, PageHeading, PanelHeading, SearchField, searchKey } from './ui'

const formatPercent = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
export const progressivePercent = (bps: number) => `${formatPercent.format(bps / 100)}%`

export function Promotions() {
  return <>
    <PageHeading title="Promoções" description="Gerencie descontos com código e campanhas automáticas da Loja Teste." />
    <nav className="settings-grid" aria-label="Áreas de promoções">
      <Link className="panel settings-card" to={couponPath}><Tag size={21} aria-hidden="true" /><span><strong>Cupons de desconto</strong>
        <small>Códigos, validade, regras de aplicação e limites de uso.</small></span><ChevronRight size={18} aria-hidden="true" /></Link>
      <Link className="panel settings-card" to={progressivePath}><TrendingUp size={21} aria-hidden="true" /><span><strong>Descontos progressivos</strong>
        <small>Descontos automáticos por quantidade ou subtotal elegível.</small></span><ChevronRight size={18} aria-hidden="true" /></Link>
    </nav>
  </>
}

export function ProgressiveList() {
  const campaigns = useCampaigns()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const rows = campaigns?.filter((campaign) => searchKey(campaign.name).includes(searchKey(query)) && (!status || campaignStatus(campaign) === status))
  return <>
    <Link className="back-link" to={promotionsPath}>Voltar às promoções</Link>
    <PageHeading title="Descontos progressivos" description="Crie campanhas que aplicam descontos automaticamente na sacola."
      action={<Link className="button button-primary" to={progressivePath + '/novo'}><Plus size={17} aria-hidden="true" /> Nova campanha</Link>} />
    {!rows ? <Notice tone="error">Não foi possível carregar as campanhas deste navegador.</Notice> : <>
      <FilterGroup label="Situação da campanha" selected={status} options={[{ value: '', label: 'Todas' },
        ...Object.entries(campaignStatuses).map(([value, { label }]) => ({ value, label }))]} onSelect={setStatus} />
      <section className="panel">
        <div className="filters"><SearchField caption="Buscar" label="Buscar campanha por nome" value={query} onChange={setQuery} /></div>
        {rows.length ? <div className="table-wrap"><table className="record-table" aria-label="Descontos progressivos">
          <thead><tr><th scope="col">Campanha</th><th scope="col">Regra</th><th scope="col">Maior desconto</th><th scope="col">Situação</th></tr></thead>
          <tbody>{rows.map((campaign) => {
            const state = campaignStatuses[campaignStatus(campaign)]
            return <tr key={campaign.id}><th scope="row" className="record-primary coupon-record"><Link to={`${progressivePath}/${campaign.id}`}>{campaign.name}</Link></th>
              <td data-label="Regra">{campaign.basis === 'quantity' ? 'Por quantidade' : 'Por subtotal'}</td>
              <td data-label="Maior desconto">{progressivePercent(campaign.tiers.at(-1)!.percentageBps)}</td>
              <td data-label="Situação"><Badge tone={state.tone}>{state.label}</Badge></td></tr>
          })}</tbody>
        </table></div> : <EmptyState title="Nenhuma campanha encontrada" description="Cadastre uma campanha ou ajuste a busca e os filtros." />}
      </section>
    </>}
  </>
}

export function ProgressiveEditor() {
  const { id } = useParams()
  const campaigns = useCampaigns()
  const campaign = id ? campaigns?.find((item) => item.id === id) : defaultCampaign
  if (!campaigns || !campaign) return <><Link className="back-link" to={progressivePath}>Voltar às campanhas</Link>
    <Notice tone="error">{campaigns ? 'Campanha não encontrada.' : 'Não foi possível carregar as campanhas.'}</Notice></>
  return <CampaignForm key={id ?? 'new'} campaign={campaign} />
}

function CampaignForm({ campaign }: { campaign: Campaign }) {
  const [draft, setDraft] = useState(campaign)
  const [error, setError] = useState('')
  const { products } = useCatalog()
  const categories = useCategories() ?? []
  const navigate = useNavigate()
  const options = draft.scope === 'category' ? categories.map((item) => [item.id, item.name] as const)
    : products.map(({ id, name, sku }) => [id, `${name} · ${sku}`] as const)
  const stale = draft.eligible.filter((key) => !options.some(([id]) => id === key)).map((key) => [key, `${key} (indisponível)`] as const)

  function update<K extends keyof Campaign>(key: K, value: Campaign[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
    setError('')
  }
  function updateTier(index: number, field: 'threshold' | 'percentageBps', value: number) {
    update('tiers', draft.tiers.map((tier, position) => position === index ? { ...tier, [field]: value } : tier))
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      saveCampaign({ ...draft, id: draft.id || crypto.randomUUID(), name: draft.name.trim() })
      navigate(progressivePath)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a campanha.') }
  }

  return <>
    <Link className="back-link" to={progressivePath}>Voltar às campanhas</Link>
    <PageHeading title={campaign.id ? 'Editar campanha' : 'Nova campanha progressiva'} />
    <form className="editor-form" onSubmit={save}>
      <section className="panel">
        <PanelHeading title="Identificação e validade" icon={<Tag size={18} />} />
        <div className="form-grid settings-page-grid">
          <label className="field span-two">Nome da campanha<input required maxLength={80} value={draft.name} onChange={(event) => update('name', event.target.value)} /></label>
          <label className="field">Início da validade<input type="date" value={draft.startsOn} onChange={(event) => update('startsOn', event.target.value)} /></label>
          <label className="field">Fim da validade<input type="date" value={draft.endsOn} onChange={(event) => update('endsOn', event.target.value)} /></label>
          <p className="settings-field-help span-two">Deixe as datas em branco para manter a validade em aberto.</p>
          <label className="theme-check span-two"><input type="checkbox" checked={draft.enabled} onChange={(event) => update('enabled', event.target.checked)} /> Campanha ativa</label>
        </div>
      </section>
      <section className="panel">
        <PanelHeading title="Produtos elegíveis" icon={<Tag size={18} />} />
        <div className="detail-body settings-stack">
          <label className="field">Aplicar a<select value={draft.scope} onChange={(event) => {
            const scope = event.target.value
            if (scope === 'all' || scope === 'category' || scope === 'product') {
              setDraft({ ...draft, scope, eligible: [] })
              setError('')
            }
          }}><option value="all">Toda a loja</option><option value="category">Categorias selecionadas</option><option value="product">Produtos selecionados</option></select></label>
          {draft.scope !== 'all' && <fieldset className="theme-options coupon-scope"><legend>Seleção ({draft.eligible.length})</legend>
            <div className="coupon-scope-items">{[...options, ...stale].map(([key, label]) => <label className="theme-check" key={key}>
              <input type="checkbox" checked={draft.eligible.includes(key)} onChange={(event) => update('eligible',
                event.target.checked ? [...draft.eligible, key] : draft.eligible.filter((item) => item !== key))} /> {label}
            </label>)}</div>
          </fieldset>}
        </div>
      </section>
      <section className="panel">
        <PanelHeading title="Faixas de desconto" icon={<TrendingUp size={18} />} />
        <div className="detail-body settings-stack">
          <label className="field">Calcular por<select value={draft.basis} onChange={(event) => {
            const basis = event.target.value === 'subtotal' ? 'subtotal' : 'quantity'
            setDraft({ ...draft, basis, tiers: draft.tiers.map((tier) => ({ ...tier, threshold: 0 })) })
            setError('')
          }}><option value="quantity">Quantidade de itens elegíveis</option><option value="subtotal">Subtotal dos itens elegíveis</option></select></label>
          <p className="settings-field-help">A maior faixa atingida vale sobre os itens elegíveis. Ao aplicar um cupom, o desconto progressivo é substituído.</p>
          {draft.tiers.map((tier, index) => <fieldset className="theme-options" key={index}>
            <legend>Faixa {index + 1}</legend>
            <div className="coupon-discount-fields">
              {draft.basis === 'quantity' ? <label className="field">Quantidade mínima<input required type="number" min={1} max={thresholdLimit} value={tier.threshold || ''}
                onChange={(event) => updateTier(index, 'threshold', Number(event.target.value))} /></label>
              : <DecimalField label="Subtotal mínimo (R$)" limit={thresholdLimit} value={tier.threshold} onChange={(value) => updateTier(index, 'threshold', value)} />}
              <DecimalField label="Desconto (%)" limit={10_000} value={tier.percentageBps} onChange={(value) => updateTier(index, 'percentageBps', value)} />
            </div>
            {draft.tiers.length > 1 && <button className="text-button progressive-action" type="button" onClick={() => update('tiers', draft.tiers.filter((_, position) => index !== position))}>
              <Trash2 size={15} aria-hidden="true" /> Remover faixa {index + 1}</button>}
          </fieldset>)}
          <button className="button button-secondary progressive-action" type="button" disabled={draft.tiers.length === tierLimit}
            onClick={() => update('tiers', [...draft.tiers, { threshold: 0, percentageBps: 0 }])}><Plus size={17} aria-hidden="true" /> Adicionar faixa</button>
        </div>
      </section>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions"><Link className="button button-secondary" to={progressivePath}>Cancelar</Link><button className="button button-primary" type="submit">Salvar campanha</button></div>
    </form>
  </>
}

export function nextTierMessage(campaign: NonNullable<ReturnType<typeof import('./progressive-store').evaluateProgressive>>) {
  if (!campaign.next) return ''
  const { remaining, percentageBps } = campaign.next
  const gap = campaign.basis === 'subtotal' ? `${money(remaining)} em itens elegíveis` : `${remaining} ${remaining === 1 ? 'item elegível' : 'itens elegíveis'}`
  return `Adicione ${gap} para chegar a ${progressivePercent(percentageBps)} de desconto.`
}
