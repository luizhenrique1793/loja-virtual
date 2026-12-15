import { ShoppingCart, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { carts, cartStatuses, cartTotals } from './cart-data'
import { orderDay } from './order-data'
import { Badge, DateField, EmptyState, FilterGroup, ListFooter, MissingPage, PageHeading, PanelHeading, SearchField, listLocation, listPage, money, pageSize, searchKey } from './ui'

const cartPath = '/carrinhos-abandonados'
const cartDate = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
})

export function CartList() {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [resetVersion, setResetVersion] = useState(0)
  const query = params.get('busca') ?? ''
  const from = params.get('inicio') ?? ''
  const to = params.get('fim') ?? ''
  const status = params.get('status') ?? ''
  const invalidPeriod = Boolean(from && to && from > to)
  const search = searchKey(query).replace(/^#/, '')
  const filtered = carts.filter((cart) => {
    const day = orderDay(cart.abandonedAt)
    return !invalidPeriod && (!from || day >= from) && (!to || day <= to)
      && searchKey([cart.id, cart.customer?.name, cart.customer?.email].filter(Boolean).join(' ')).includes(search)
  })
  const matching = filtered.filter((cart) => !status || cart.status === status)
  const page = listPage(params.get('pagina'), matching.length)
  const pageCarts = matching.slice((page - 1) * pageSize, page * pageSize)
  const returnState = { returnTo: location.pathname + location.search }
  const options = [
    { value: '', label: 'Todos', count: filtered.length },
    ...Object.entries(cartStatuses).map(([value, state]) => ({
      value, label: state.label, count: filtered.filter((cart) => cart.status === value).length,
    })),
  ]

  function filter(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    next.delete('pagina')
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  function clearPeriod() {
    setResetVersion((version) => version + 1)
    filter({ inicio: '', fim: '' })
  }

  function clearFilters() {
    setResetVersion((version) => version + 1)
    setParams({}, { replace: true })
  }

  return <>
    <PageHeading title="Carrinhos abandonados" description="Consulte os itens deixados no carrinho e acompanhe a situação de cada compra iniciada." />
    <FilterGroup label="Filtrar carrinhos por situação" selected={status} options={options} onSelect={(value) => filter({ status: value })} />
    <section className="panel" aria-label="Lista de carrinhos abandonados">
      <div className="filters order-search">
        <SearchField caption="Buscar" label="Buscar por número, cliente ou e-mail" value={query} onChange={(value) => filter({ busca: value })} />
        <DateField key={`from-${resetVersion}`} label="Data inicial" value={from} onChange={(value) => filter({ inicio: value })} />
        <DateField key={`to-${resetVersion}`} label="Data final" value={to} onChange={(value) => filter({ fim: value })} />
      </div>
      {(from || to) && <div className="filter-reset">
        {invalidPeriod && <span className="field-hint" role="alert">A data final deve ser igual ou posterior à inicial.</span>}
        <button className="text-button" type="button" onClick={clearPeriod}>Limpar período</button>
      </div>}
      {pageCarts.length > 0 ? <div className="table-wrap">
        <table className="record-table" aria-label="Carrinhos abandonados">
          <thead><tr>
            <th scope="col">Carrinho</th><th scope="col">Cliente</th><th scope="col">Abandono</th>
            <th scope="col" className="align-end">Itens</th><th scope="col" className="align-end">Valor estimado</th><th scope="col">Situação</th>
          </tr></thead>
          <tbody>{pageCarts.map((cart) => {
            const { quantity, value } = cartTotals(cart)
            const state = cartStatuses[cart.status]
            return <tr key={cart.id}>
              <th scope="row" className="record-primary order-id">
                <Link to={`${cartPath}/${cart.id}`} state={returnState} aria-label={`Abrir carrinho #${cart.id}`}>#{cart.id}</Link>
              </th>
              <td data-label="Cliente">{cart.customer?.name ?? 'Visitante'}</td>
              <td data-label="Abandono"><time dateTime={cart.abandonedAt}>{cartDate.format(new Date(cart.abandonedAt))}</time></td>
              <td data-label="Itens" className="metric align-end">{quantity}</td>
              <td data-label="Valor estimado" className="amount align-end">{money(value)}</td>
              <td data-label="Situação"><Badge tone={state.tone}>{state.label}</Badge></td>
            </tr>
          })}</tbody>
        </table>
      </div> : <EmptyState title="Nenhum carrinho encontrado" description="Ajuste a busca, o período ou a situação."
        action={<button className="button button-secondary" type="button" onClick={clearFilters}>Limpar filtros</button>} />}
      <ListFooter count={matching.length} page={page} label={matching.length === 1 ? 'carrinho' : 'carrinhos'} onPage={(value) => {
        const next = new URLSearchParams(params)
        if (value === 1) next.delete('pagina')
        else next.set('pagina', String(value))
        setParams(next, { replace: true })
      }} />
    </section>
  </>
}

export function CartDetail() {
  const { id } = useParams()
  const location = useLocation()
  const cart = carts.find((item) => item.id === id)
  if (!cart) return <MissingPage type="cart" />
  const status = cartStatuses[cart.status]
  const { quantity, value } = cartTotals(cart)

  return <>
    <Link className="back-link" to={listLocation(location.state, cartPath)}>Voltar aos carrinhos</Link>
    <PageHeading title={`Carrinho #${cart.id}`} description={`Abandonado em ${cartDate.format(new Date(cart.abandonedAt))}`}
      action={<Badge tone={status.tone}>{status.label}</Badge>} />
    <div className="detail-grid">
      <section className="panel" aria-labelledby="cart-items">
        <PanelHeading id="cart-items" title="Itens do carrinho" icon={<ShoppingCart size={18} />} />
        <div className="table-wrap">
          <table className="record-table" aria-label="Itens do carrinho">
            <thead><tr><th scope="col">Produto</th><th scope="col">Qtd.</th><th scope="col">Preço unitário</th><th scope="col" className="align-end">Subtotal</th></tr></thead>
            <tbody>{cart.items.map((item) => <tr key={item.sku}>
              <th scope="row" className="record-primary">{item.name}<span className="record-meta code">{item.sku}</span></th>
              <td data-label="Qtd." className="metric">{item.quantity}</td>
              <td data-label="Preço unitário" className="amount">{money(item.price)}</td>
              <td data-label="Subtotal" className="amount align-end">{money(item.price * item.quantity)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <dl className="totals">
          <div><dt>Itens</dt><dd>{quantity}</dd></div>
          <div className="grand-total"><dt>Valor estimado</dt><dd>{money(value)}</dd></div>
        </dl>
      </section>
      <section className="panel" aria-labelledby="cart-customer">
        <PanelHeading id="cart-customer" title="Cliente" icon={<UserRound size={18} />} />
        <div className="detail-body">
          <strong>{cart.customer?.name ?? 'Visitante'}</strong>
          <p>{cart.customer?.email ?? 'Contato não informado'}</p>
        </div>
      </section>
    </div>
  </>
}
