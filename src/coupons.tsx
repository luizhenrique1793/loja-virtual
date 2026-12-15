import { ClipboardList, Globe2, Plus, Tag, TicketPercent } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { type Product } from './catalog'
import { useCategories } from './category-store'
import {
  couponCodeLimit, couponMoneyLimit, couponPath, coupons, couponScopes, couponStatus, couponStatuses, couponUsage,
  couponUseLimit, defaultCoupon, normalizeCouponCode, publicCouponPath, useCoupons, type Coupon, type CouponDiscount, type CouponScope,
} from './coupon-store'
import { DecimalField } from './payment-rules'
import { useCatalog } from './products'
import { Badge, EmptyState, FilterGroup, ListFooter, money, Notice, PageHeading, PanelHeading, SearchField, listPage, pageSize, searchKey } from './ui'

const percentage = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const scopeLabels = { product: 'Produtos selecionados', category: 'Categorias selecionadas', brand: 'Marcas selecionadas' }

export function couponDiscountLabel(discount: CouponDiscount) {
  return discount.kind === 'fixed' ? money(discount.value) : `${percentage.format(discount.value / 100)}%`
}

function dateLabel(date: string) {
  return date.split('-').reverse().join('/')
}

export function CouponList() {
  const ledger = useCoupons()
  const [params, setParams] = useSearchParams()
  const query = params.get('busca') ?? ''
  const status = params.get('status') ?? ''
  const rows = ledger?.coupons.filter((coupon) => searchKey(`${coupon.code} ${coupon.description}`).includes(searchKey(query))) ?? []
  const filtered = ledger ? rows.filter((coupon) => !status || couponStatus(coupon, ledger) === status) : []
  const page = listPage(params.get('pagina'), filtered.length)

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params)
    next.delete('pagina')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return <>
    <Link className="back-link" to="/promocoes">Voltar às promoções</Link>
    <PageHeading title="Cupons de desconto" description="Gerencie códigos de campanha e acompanhe o uso na Loja Teste."
      action={<Link className="button button-primary" to={`${couponPath}/novo`}><Plus size={17} aria-hidden="true" /> Novo cupom</Link>} />
    {!ledger ? <Notice tone="error">Não foi possível carregar os cupons deste navegador.</Notice> : <>
      <FilterGroup label="Situação do cupom" selected={status} options={[
        { value: '', label: 'Todos' },
        ...Object.entries(couponStatuses).map(([value, { label }]) => ({ value, label })),
      ]} onSelect={(value) => setFilter('status', value)} />
      <section className="panel" aria-label="Lista de cupons">
        <div className="filters"><SearchField caption="Buscar" label="Buscar por código ou descrição" value={query} onChange={(value) => setFilter('busca', value)} /></div>
        {filtered.length ? <div className="table-wrap">
          <table className="record-table" aria-label="Cupons de desconto">
            <thead><tr><th scope="col">Código</th><th scope="col">Desconto</th><th scope="col">Validade final</th><th scope="col">Usos</th><th scope="col">Situação</th></tr></thead>
            <tbody>{filtered.slice((page - 1) * pageSize, page * pageSize).map((coupon) => {
              const { label, tone } = couponStatuses[couponStatus(coupon, ledger)]
              return <tr key={coupon.id}>
                <th scope="row" className="record-primary coupon-record"><Link to={`${couponPath}/${coupon.id}`} aria-label={`Editar cupom ${coupon.code}`}>{coupon.code}</Link>
                  {coupon.description && <small>{coupon.description}</small>}</th>
                <td data-label="Desconto">{[coupon.items && `${couponDiscountLabel(coupon.items)} em produtos`, coupon.shipping && `${couponDiscountLabel(coupon.shipping)} no frete`].filter(Boolean).join(' · ')}</td>
                <td data-label="Validade final">{coupon.endsOn ? <time dateTime={coupon.endsOn}>{dateLabel(coupon.endsOn)}</time> : 'Sem prazo'}</td>
                <td data-label="Usos">{couponUsage(ledger, coupon).uses}{coupon.maxUses !== null && ` / ${coupon.maxUses}`}</td>
                <td data-label="Situação"><Badge tone={tone}>{label}</Badge></td>
              </tr>
            })}</tbody>
          </table>
        </div> : <EmptyState title="Nenhum cupom encontrado" description="Altere a busca ou a situação selecionada." />}
        <ListFooter count={filtered.length} page={page} label={filtered.length === 1 ? 'cupom' : 'cupons'} onPage={(value) => setFilter('pagina', value === 1 ? '' : String(value))} />
      </section>
    </>}
  </>
}

export function CouponEditor() {
  const { id } = useParams()
  const ledger = useCoupons()
  const coupon = id ? ledger?.coupons.find((entry) => entry.id === id) : defaultCoupon
  if (!ledger || !coupon) return <><Link className="back-link" to={couponPath}>Voltar aos cupons</Link>
    <Notice tone="error">{ledger ? 'Cupom não encontrado.' : 'Não foi possível carregar os cupons.'}</Notice></>
  return <CouponForm key={id ?? 'new'} coupon={coupon} />
}

function CouponForm({ coupon }: { coupon: Coupon }) {
  const [draft, setDraft] = useState(coupon)
  const [error, setError] = useState('')
  const [showPublicly, setShowPublicly] = useState(Boolean(coupon.publicTitle))
  const { products } = useCatalog()
  const navigate = useNavigate()

  function update<K extends keyof Coupon>(key: K, value: Coupon[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
    setError('')
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (showPublicly && !draft.publicTitle.trim()) {
      setError('Informe um título para divulgar o cupom na vitrine.')
      return
    }
    try {
      coupons.save({
        ...draft, id: draft.id || crypto.randomUUID(), code: normalizeCouponCode(draft.code),
        description: draft.description.trim(), publicTitle: showPublicly ? draft.publicTitle.trim() : '',
      })
      navigate(couponPath)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível salvar o cupom.')
    }
  }

  return <>
    <Link className="back-link" to={couponPath}>Voltar aos cupons</Link>
    <PageHeading title={coupon.id ? `Editar ${coupon.code}` : 'Novo cupom'} description="Configure a campanha, o desconto e os itens elegíveis." />
    <form className="coupon-editor editor-form" onSubmit={save}>
      <div className="settings-split">
        <div className="settings-stack">
          <section className="panel">
            <PanelHeading title="Identificação e validade" icon={<TicketPercent size={18} />} />
            <div className="form-grid settings-page-grid">
              <label className="field span-two">Código do cupom
                <input required minLength={3} maxLength={couponCodeLimit} value={draft.code} onChange={(event) => update('code', event.target.value)} />
                <small className="settings-field-help">Use letras, números, hífen ou sublinhado.</small>
              </label>
              <button type="button" className="text-button coupon-generate span-two"
                onClick={() => update('code', `LOJA-${crypto.randomUUID().slice(0, 8).toUpperCase()}`)}>Gerar código</button>
              <label className="field span-two">Descrição interna<input maxLength={140} value={draft.description} onChange={(event) => update('description', event.target.value)} /></label>
              <label className="field">Início da validade<input type="date" value={draft.startsOn} onChange={(event) => update('startsOn', event.target.value)} /></label>
              <label className="field">Fim da validade<input type="date" value={draft.endsOn} onChange={(event) => update('endsOn', event.target.value)} /></label>
              <p className="settings-field-help span-two">Datas em branco deixam a validade em aberto.</p>
              <label className="theme-check span-two"><input type="checkbox" checked={draft.enabled} onChange={(event) => update('enabled', event.target.checked)} /> Cupom ativo</label>
            </div>
          </section>
          <section className="panel">
            <PanelHeading title="Limites da campanha" icon={<ClipboardList size={18} />} />
            <div className="form-grid settings-page-grid">
              <label className="field">Total de utilizações<input type="number" min={1} max={couponUseLimit} placeholder="Sem limite"
                value={draft.maxUses ?? ''} onChange={(event) => update('maxUses', event.target.value ? Number(event.target.value) : null)} /></label>
              <label className="field">Utilizações por cliente<input type="number" min={1} max={couponUseLimit} placeholder="Sem limite"
                value={draft.maxPerCustomer ?? ''} onChange={(event) => update('maxPerCustomer', event.target.value ? Number(event.target.value) : null)} /></label>
              <DecimalField label="Desconto acumulado máximo (R$)" limit={couponMoneyLimit} value={draft.budgetCents ?? 0} onChange={(value) => update('budgetCents', value || null)} />
              <DecimalField label="Valor mínimo da sacola (R$)" limit={couponMoneyLimit} value={draft.minimumCents ?? 0} onChange={(value) => update('minimumCents', value || null)} />
              <DecimalField label="Valor máximo da sacola (R$)" limit={couponMoneyLimit} value={draft.maximumCents ?? 0} onChange={(value) => update('maximumCents', value || null)} />
              <p className="settings-field-help span-two">Zero deixa o limite em aberto. Os valores da sacola consideram os produtos antes dos descontos e do frete.</p>
            </div>
          </section>
        </div>
        <div className="settings-stack">
          <section className="panel">
            <PanelHeading title="Valor do desconto" icon={<Tag size={18} />} />
            <div className="detail-body settings-stack">
              <DiscountFields label="Desconto em produtos" value={draft.items} onChange={(value) => update('items', value)} />
              <DiscountFields label="Desconto no frete" value={draft.shipping} onChange={(value) => update('shipping', value)} />
            </div>
          </section>
          <section className="panel">
            <PanelHeading title="Aplicação no catálogo" icon={<ClipboardList size={18} />} />
            <div className="detail-body settings-stack">
              <ScopeFields label="Aplicar desconto a" unrestricted="Toda a loja" value={draft.include} products={products} onChange={(value) => update('include', value)} />
              <ScopeFields label="Excluir do desconto" unrestricted="Nenhuma exclusão" value={draft.exclude} products={products} onChange={(value) => update('exclude', value)} />
            </div>
          </section>
          <section className="panel">
            <PanelHeading title="Divulgação na vitrine" icon={<Globe2 size={18} />} />
            <div className="detail-body settings-stack">
              <label className="theme-check"><input type="checkbox" checked={showPublicly} onChange={(event) => setShowPublicly(event.target.checked)} /> Exibir na página pública de cupons</label>
              {showPublicly && <label className="field">Título na vitrine<input required maxLength={70} value={draft.publicTitle} onChange={(event) => update('publicTitle', event.target.value)} /></label>}
              <Link className="text-button" to={publicCouponPath}>Ver página de cupons</Link>
            </div>
          </section>
        </div>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions"><Link className="button button-secondary" to={couponPath}>Cancelar</Link><button type="submit" className="button button-primary">Salvar cupom</button></div>
    </form>
  </>
}

function DiscountFields({ label, value, onChange }: { label: string; value: CouponDiscount | null; onChange: (value: CouponDiscount | null) => void }) {
  return <div className="settings-stack">
    <label className="theme-check"><input type="checkbox" checked={Boolean(value)}
      onChange={(event) => onChange(event.target.checked ? { kind: 'percentage', value: 0 } : null)} /> {label}</label>
    {value && <div className="coupon-discount-fields">
      <label className="field">Tipo de {label.toLowerCase()}
        <select value={value.kind} onChange={(event) => onChange({ kind: event.target.value === 'fixed' ? 'fixed' : 'percentage', value: 0 })}>
          <option value="percentage">Percentual</option><option value="fixed">Valor fixo</option>
        </select>
      </label>
      <DecimalField key={value.kind} label={`${label} (${value.kind === 'fixed' ? 'R$' : '%'})`} limit={value.kind === 'fixed' ? couponMoneyLimit : 10_000}
        value={value.value} onChange={(amount) => onChange({ ...value, value: amount })} />
    </div>}
  </div>
}

function ScopeFields({ label, unrestricted, value, products, onChange }: {
  label: string; unrestricted: string; value: CouponScope | null; products: Product[]; onChange: (value: CouponScope | null) => void
}) {
  const [query, setQuery] = useState('')
  const categories = useCategories() ?? []
  const entries = value?.kind === 'product' ? products.map(({ id, name, sku }) => [id, `${name} · ${sku}`] as const)
    : value?.kind === 'category' ? categories.map((item) => [item.id, item.name] as const)
      : [...new Set(products.map(({ brand }) => brand).filter(Boolean))].sort().map((entry) => [entry, entry] as const)
  const stale = value?.values.filter((selected) => !entries.some(([key]) => key === selected)) ?? []
  const options = [...entries, ...stale.map((key) => [key, `${key} (indisponível)`] as const)].filter(([key, text]) => {
    return value?.values.includes(key) || searchKey(text).includes(searchKey(query))
  })

  return <div className="settings-stack">
    <label className="field">{label}
      <select value={value?.kind ?? ''} onChange={(event) => {
        const kind = couponScopes.find((entry) => entry === event.target.value)
        onChange(kind ? { kind, values: [] } : null)
        setQuery('')
      }}>
        <option value="">{unrestricted}</option>
        {couponScopes.map((kind) => <option value={kind} key={kind}>{scopeLabels[kind]}</option>)}
      </select>
    </label>
    {value && <fieldset className="theme-options coupon-scope">
      <legend>{scopeLabels[value.kind]} ({value.values.length})</legend>
      <SearchField label={`Buscar opções para ${label.toLowerCase()}`} value={query} onChange={setQuery} />
      <div className="coupon-scope-items">{options.length ? options.map(([key, text]) => <label key={key} className="theme-check">
        <input type="checkbox" checked={value.values.includes(key)} onChange={(event) => onChange({ ...value,
          values: event.target.checked ? [...value.values, key] : value.values.filter((entry) => entry !== key),
        })} /> {text}
      </label>) : <p className="settings-field-help">Nenhuma opção encontrada.</p>}</div>
    </fieldset>}
  </div>
}
