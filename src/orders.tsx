import { Archive, Box, CreditCard, History, Truck, UserRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useAccess } from './access'
import { OrderInvoicePanel } from './invoices'
import { OrderProfitPanel } from './profit'
import { formatPostalCode } from './customer-store'
import { carriers, shipmentStage, stages, suggestedCarrier, trackingStatuses, useShipments } from './shipment-store'
import { formatInvoiceKey, useStockMovements } from './stock-store'
import { orderDay, orderStatuses, orderTotals } from './order-data'
import { nextOrderAction, orderActions } from './order-store'
import { OrderStorageNotice, OrderTable, useOrders } from './order-view'
import { Badge, DateField, EmptyState, FilterGroup, ListFooter, MissingPage, Notice, PageHeading, PanelHeading, SearchField, listLocation, listPage, money, pageSize, searchKey } from './ui'

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const statusFilters = [['', { label: 'Todos' }] as const, ...Object.entries(orderStatuses)]

export function OrderList() {
  const location = useLocation()
  const { orders, unavailable } = useOrders()
  const [params, setParams] = useSearchParams()
  const [dateReset, setDateReset] = useState(0)
  const query = params.get('busca') ?? ''
  const selectedStatus = params.get('status') ?? ''
  const from = params.get('inicio') ?? ''
  const to = params.get('fim') ?? ''
  const invalidPeriod = Boolean(from && to && from > to)
  const key = searchKey(query).replace(/^#/, '')
  const matchingSearch = orders.filter((order) => {
    const day = orderDay(order.date)
    return !invalidPeriod && (!from || day >= from) && (!to || day <= to)
      && searchKey(`${order.id} ${order.customer}`).includes(key)
  })
  const matching = matchingSearch.filter((order) => !selectedStatus || order.status === selectedStatus)
  const page = listPage(params.get('pagina'), matching.length)
  const pageOrders = matching.slice((page - 1) * pageSize, page * pageSize)

  function filter(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    next.delete('pagina')
    for (const [field, value] of Object.entries(changes)) {
      if (value) next.set(field, value)
      else next.delete(field)
    }
    setParams(next, { replace: true })
  }

  function clearDates() {
    setDateReset((version) => version + 1)
    filter({ inicio: '', fim: '' })
  }

  function clearFilters() {
    setDateReset((version) => version + 1)
    setParams({}, { replace: true })
  }

  return <>
    <PageHeading title="Pedidos" description="Acompanhe pagamentos, separação e envios dos pedidos da loja." />
    {unavailable && <OrderStorageNotice />}
    <FilterGroup label="Filtrar pedidos por status" selected={selectedStatus} onSelect={(status) => filter({ status })}
      options={statusFilters.map(([id, status]) => ({
        value: id, label: status.label, count: id ? matchingSearch.filter((order) => order.status === id).length : matchingSearch.length,
      }))} />
    <section className="panel" aria-label="Lista de pedidos">
      <div className="filters order-search">
        <SearchField caption="Buscar" label="Buscar por número ou cliente" value={query} onChange={(value) => filter({ busca: value })} />
        <DateField key={`from-${dateReset}`} label="Data inicial" value={from} onChange={(value) => filter({ inicio: value })} />
        <DateField key={`to-${dateReset}`} label="Data final" value={to} onChange={(value) => filter({ fim: value })} />
      </div>
      {(from || to) && <div className="filter-reset">
        {invalidPeriod && <span className="field-hint" role="alert">A data final deve ser igual ou posterior à inicial.</span>}
        <button className="text-button" type="button" onClick={clearDates}>Limpar período</button>
      </div>}
      {pageOrders.length > 0
        ? <OrderTable orders={pageOrders} label="Pedidos" returnTo={location.pathname + location.search} showChannel />
        : <EmptyState title="Nenhum pedido encontrado" description="Ajuste a busca, o período ou o status."
          action={<button className="button button-secondary" type="button" onClick={clearFilters}>Limpar filtros</button>} />}
      <ListFooter count={matching.length} page={page} label={matching.length === 1 ? 'pedido' : 'pedidos'} onPage={(value) => {
        const next = new URLSearchParams(params)
        if (value === 1) next.delete('pagina')
        else next.set('pagina', String(value))
        setParams(next, { replace: true })
      }} />
    </section>
  </>
}

export function OrderDetail() {
  const { id } = useParams()
  return <OrderRecord key={id} id={id} />
}

function OrderRecord({ id }: { id?: string }) {
  const { orders, unavailable, advance } = useOrders()
  const { can } = useAccess()
  const location = useLocation()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const order = orders.find((item) => item.id === id)
  if (!order) return <MissingPage type="order" />
  const status = orderStatuses[order.status]
  const { subtotal, total } = orderTotals(order)
  const nextAction = nextOrderAction(order)
  const customerPath = `/clientes/${order.customerId}`
  const backTo = listLocation(location.state, '/pedidos', '/visao-geral', '/rentabilidade', customerPath)
  const fromCustomer = backTo === customerPath || backTo.startsWith(customerPath + '?')
  const backText = fromCustomer ? 'Voltar ao cliente' : backTo.startsWith('/visao-geral') ? 'Voltar à visão geral' : backTo.startsWith('/rentabilidade') ? 'Voltar à rentabilidade' : 'Voltar aos pedidos'
  const customerState = fromCustomer ? { returnTo: listLocation(location.state?.returnState, '/clientes') } : undefined

  return <>
    <Link className="back-link" to={backTo} state={customerState}>{backText}</Link>
    <PageHeading title={`Pedido #${order.id}`} description={`${order.channel} · ${dateTimeFormat.format(new Date(order.date))}`}
      action={<div className="heading-actions">
        <Badge tone={status.tone}>{status.label}</Badge>
        {nextAction && (nextAction === 'pagamento' || nextAction === 'separacao') && !unavailable && can('pedidos', 'editar') && <button type="button" className="button button-primary" onClick={() => {
          setNotice('')
          setError('')
          try {
            advance(order.id, nextAction)
            setNotice(`${orderActions[nextAction].event} neste navegador.`)
          } catch (cause) {
            setError(cause instanceof Error && !(cause instanceof DOMException) ? cause.message : 'Não foi possível atualizar o pedido local.')
          }
        }}>{orderActions[nextAction].button}</button>}
      </div>} />
    {unavailable && <OrderStorageNotice />}
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="detail-grid">
      <div className="detail-stack">
        <section className="panel" aria-labelledby="order-items">
          <PanelHeading id="order-items" title="Itens do pedido" icon={<Box size={18} />} />
          <div className="table-wrap">
            <table className="record-table items-table" aria-label="Itens do pedido">
              <thead><tr><th scope="col">Produto</th><th scope="col">Qtd.</th><th scope="col">Preço unitário</th><th scope="col">Subtotal</th></tr></thead>
              <tbody>{order.items.map((item) => (
                <tr key={item.sku}>
                  <th scope="row" className="record-primary">{item.name}{item.variant && <span className="record-meta">{item.variant}</span>}<span className="record-meta code">{item.sku}</span></th>
                  <td data-label="Qtd.">{item.quantity}</td><td data-label="Preço unitário">{money(item.unitPrice)}</td>
                  <td data-label="Subtotal" className="amount">{money(item.unitPrice * item.quantity)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <dl className="totals">
            <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
            <div><dt>Frete</dt><dd>{money(order.shipping)}</dd></div>
            {order.discount > 0 && <div><dt>Desconto</dt><dd>−{money(order.discount)}</dd></div>}
            <div className="grand-total"><dt>Total do pedido</dt><dd>{money(total)}</dd></div>
          </dl>
        </section>
        <OrderStock orderId={order.id} />
        <section className="panel" aria-labelledby="history-title">
          <PanelHeading id="history-title" title="Histórico do pedido" icon={<History size={18} />} />
          <ol className="order-history">
            <HistoryEntry label="Pedido registrado" date={order.date} />
            {order.updates.map(({ action, date }) => <HistoryEntry key={action} label={orderActions[action].event} date={date} />)}
          </ol>
        </section>
      </div>
      <div className="detail-stack">
        <DetailPanel icon={<UserRound size={19} />} title="Cliente"
          value={<Link className="detail-link" to={customerPath} state={customerState}>{order.customer}</Link>} description={order.email} />
        <DetailPanel icon={<CreditCard size={19} />} title="Pagamento" value={order.payment} description={order.paymentStatus} />
        <OrderInvoicePanel order={order} />
        <OrderShipment order={order} />
        {can('financeiro') && <OrderProfitPanel order={order} />}
      </div>
    </div>
  </>
}

/** Situação da entrega e atalho para a expedição. */
function OrderShipment({ order }: { order: ReturnType<typeof useOrders>['orders'][number] }) {
  const { shipments } = useShipments()
  const { can } = useAccess()
  const shipment = shipments.find((item) => item.orderId === order.id)
  const stage = shipmentStage(order, shipment)
  const last = shipment?.events.at(-1)
  return <section className="panel detail-panel">
    <PanelHeading title="Entrega" icon={<Truck size={19} />} action={stage && <Badge tone={stages[stage].tone}>{stages[stage].label}</Badge>} />
    <div className="detail-body">
      <strong>{order.shippingMethod}</strong>
      <p>{order.address}{order.postalCode && ` · CEP ${formatPostalCode(order.postalCode)}`}</p>
      <p>{carriers[shipment?.carrier ?? suggestedCarrier(order)].label}{shipment?.label && <> · <span className="code">{shipment.label.trackingCode}</span></>}</p>
      {last && <p>Último evento: {trackingStatuses[last.status].label} · {last.location}</p>}
      {stage && can('expedicao') && <Link className="detail-link" to={`/expedicao/${order.id}`}>Abrir na expedição</Link>}
    </div>
  </section>
}

/** Saídas de estoque do pedido e chave da NF-e, quando informada pela emissão. */
function OrderStock({ orderId }: { orderId: string }) {
  const { movements } = useStockMovements()
  const sale = movements.filter((item) => item.orderId === orderId)
  return <section className="panel" aria-labelledby="order-stock">
    <PanelHeading id="order-stock" title="Estoque e nota fiscal" icon={<Archive size={18} />} />
    {sale.length ? <ul className="order-history">{sale.map((item) => <li key={item.id}>
      <span><strong>{item.productName}{item.variantName && ` (${item.variantName})`}</strong> · saída de {item.quantity} · saldo {item.previousStock} → {item.resultingStock}</span>
      <span className="code">{item.invoiceKey ? formatInvoiceKey(item.invoiceKey) : 'NF-e pendente'}</span>
    </li>)}</ul> : <p className="detail-body">Nenhuma saída de estoque registrada para este pedido. Na operação, a baixa e a chave da NF-e virão do backend.</p>}
  </section>
}

function HistoryEntry({ label, date }: { label: string; date: string }) {
  return <li>
    <strong>{label}</strong>
    <time dateTime={date}>{dateTimeFormat.format(new Date(date))}</time>
  </li>
}

function DetailPanel({ icon, title, value, description }: { icon: ReactNode; title: string; value: ReactNode; description: string }) {
  return <section className="panel detail-panel">
    <PanelHeading title={title} icon={icon} />
    <div className="detail-body"><strong>{value}</strong><p>{description}</p></div>
  </section>
}
