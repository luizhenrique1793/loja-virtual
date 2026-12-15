import { ShoppingBag, Truck } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { isLowStock, stockText } from './catalog'
import { orderDay, orderStatuses, paidOrdersTotal, type Order } from './order-data'
import { OrderStorageNotice, OrderTable, useOrders } from './order-view'
import { lowStockRoute, useCatalog } from './products'
import { Badge, EmptyState, FilterGroup, Notice, PageHeading, PanelHeading, Stat, money } from './ui'

export function Overview() {
  const { orders, unavailable: ordersUnavailable } = useOrders()
  const { products, unavailable: catalogUnavailable } = useCatalog()
  const location = useLocation()
  const lowStock = products.filter(isLowStock).sort((a, b) => a.stock - b.stock)
  const recentOrders = [...orders].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 5)

  return <>
    <PageHeading title="Visão geral" description="Acompanhe pedidos, pagamentos, movimentação da loja e estoque." />
    {ordersUnavailable && <OrderStorageNotice />}
    {catalogUnavailable && <Notice tone="error" role="status">O catálogo local está indisponível.</Notice>}
    <section className="stats" aria-label="Indicadores da loja">
      <Stat label="Pedidos registrados" value={orders.length} to="/pedidos" />
      <Stat label="Total pago" value={money(paidOrdersTotal(orders))} />
      <Stat label="Estoque baixo ou zerado" value={catalogUnavailable ? '—' : lowStock.length}
        to={catalogUnavailable ? undefined : lowStockRoute} />
    </section>
    <div className="overview-grid">
      <section className="panel" aria-labelledby="recent-orders">
        <PanelHeading id="recent-orders" title="Pedidos recentes" action={<Link className="text-button" to="/pedidos">Ver todos</Link>} />
        {recentOrders.length > 0
          ? <OrderTable orders={recentOrders} label="Pedidos recentes" returnTo={location.pathname + location.search} />
          : <EmptyState title="Nenhum pedido registrado" />}
      </section>
      <div className="detail-stack">
        {!catalogUnavailable && <section className="panel" aria-labelledby="stock-attention">
          <PanelHeading id="stock-attention" title="Atenção ao estoque" action={<Link className="text-button" to={lowStockRoute}>Gerenciar</Link>} />
          {lowStock.length > 0 ?
            <ul className="overview-list overview-stock-list">
              {lowStock.slice(0, 4).map((product) => <li key={product.id}>
                <Link to={`/produtos/${product.id}/editar`} state={{ returnTo: lowStockRoute }} className="stock-summary">
                  <span><strong>{product.name}</strong><small className="record-meta code">{product.sku}</small></span>
                  <Badge tone={product.stock === 0 ? 'red' : 'amber'} dot={false}>{stockText(product)}</Badge>
                </Link>
              </li>)}
            </ul>
            : <p className="detail-body">Nenhum produto com até 5 unidades em estoque.</p>}
        </section>}
        <section className="panel" aria-labelledby="order-status">
          <PanelHeading id="order-status" title="Pedidos por status" />
          <ul className="overview-list">
            {Object.entries(orderStatuses).map(([id, status]) => {
              const count = orders.filter((order) => order.status === id).length
              const percent = orders.length > 0 ? (count / orders.length) * 100 : 0
              return <li key={id}>
                <Link className="status-summary" to={`/pedidos?status=${id}`}>
                  <span>{status.label}</span><strong className="metric">{count}</strong>
                  <span className={`status-track tone-${status.tone}`} aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
                </Link>
              </li>
            })}
          </ul>
        </section>
      </div>
    </div>
    <StoreMovement orders={orders} />
  </>
}

const periods = [{ value: 'hoje', label: 'Hoje' }, { value: '7dias', label: 'Últimos 7 dias' }] as const

function StoreMovement({ orders }: { orders: readonly Order[] }) {
  const [params, setParams] = useSearchParams()
  const period = params.get('periodo') === '7dias' ? '7dias' : 'hoje'
  const end = orderDay(new Date())
  const startDate = new Date(`${end}T12:00:00Z`)
  if (period === '7dias') startDate.setUTCDate(startDate.getUTCDate() - 6)
  const start = orderDay(startDate)
  const periodOrders = orders.filter(({ date }) => {
    const day = orderDay(date)
    return day >= start && day <= end
  })
  const shipping = periodOrders.filter(({ status }) => status === 'enviado').length
  const ordersPath = `/pedidos?inicio=${start}&fim=${end}`

  return <section className="movement" aria-labelledby="movement-title">
    <div className="movement-heading">
      <h2 id="movement-title">Movimentação da loja</h2>
      <FilterGroup label="Período da movimentação" selected={period} options={periods}
        onSelect={(value) => setParams(value === '7dias' ? { periodo: value } : {}, { replace: true })} />
    </div>
    <div className="stats movement-stats">
      <Stat label="Pedidos do período" value={periodOrders.length} icon={<ShoppingBag size={18} />} to={ordersPath} />
      <Stat label="Envios em trânsito" value={shipping} icon={<Truck size={18} />} tone="blue" to={ordersPath + '&status=enviado'} />
    </div>
  </section>
}
