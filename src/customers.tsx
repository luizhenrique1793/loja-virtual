import { CalendarDays, CreditCard, ShoppingBag } from 'lucide-react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { paidOrdersTotal, type Order } from './order-data'
import { OrderDate, OrderStorageNotice, OrderTable, useOrders } from './order-view'
import { EmptyState, ListFooter, MissingPage, PageHeading, PanelHeading, SearchField, Stat, listLocation, listPage, money, pageSize, searchKey } from './ui'

interface Customer {
  id: string
  name: string
  email: string
  latest: string
  orders: Order[]
}

function groupCustomers(orders: readonly Order[]) {
  const customers = new Map<string, Customer>()
  for (const order of [...orders].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))) {
    const customer = customers.get(order.customerId)
    if (customer) {
      customer.orders.push(order)
    } else {
      customers.set(order.customerId, {
        id: order.customerId, name: order.customer, email: order.email, latest: order.date, orders: [order],
      })
    }
  }
  return customers
}

const dateShort = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' })
const nameOrder = new Intl.Collator('pt-BR', { sensitivity: 'base' })

export function CustomerList() {
  const { orders, unavailable } = useOrders()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const query = params.get('busca') ?? ''
  const key = searchKey(query)
  const matching = [...groupCustomers(orders).values()]
    .filter(({ name, email }) => searchKey(`${name} ${email}`).includes(key))
    .sort((a, b) => nameOrder.compare(a.name, b.name))
  const page = listPage(params.get('pagina'), matching.length)
  const pageCustomers = matching.slice((page - 1) * pageSize, page * pageSize)
  const returnState = { returnTo: location.pathname + location.search }

  return <>
    <PageHeading title="Clientes" description="Compare frequência de compra, último pedido e total pago por cliente."
      action={<div className="heading-search">
        <SearchField label="Buscar por nome ou e-mail" value={query} onChange={(value) => setParams(value ? { busca: value } : {}, { replace: true })} />
      </div>} />
    {unavailable && <OrderStorageNotice />}
    <section className="panel" aria-label="Lista de clientes">
      {pageCustomers.length > 0 ? <div className="table-wrap">
        <table className="record-table" aria-label="Clientes">
          <thead><tr><th scope="col">Cliente</th><th scope="col" className="align-end">Pedidos</th><th scope="col">Último pedido</th><th scope="col" className="align-end">Total pago</th></tr></thead>
          <tbody>{pageCustomers.map((customer) => <tr key={customer.id}>
            <th scope="row" className="record-primary">
              <Link to={`/clientes/${customer.id}`} state={returnState}>{customer.name}</Link>
              <span className="record-meta">{customer.email}</span>
            </th>
            <td data-label="Pedidos" className="metric align-end">{customer.orders.length}</td>
            <td data-label="Último pedido"><OrderDate date={customer.latest} /></td>
            <td data-label="Total pago" className="amount align-end">{money(paidOrdersTotal(customer.orders))}</td>
          </tr>)}</tbody>
        </table>
      </div> : <EmptyState title="Nenhum cliente encontrado" description="Tente outro nome ou e-mail."
        action={query && <button className="button button-secondary" type="button" onClick={() => setParams({}, { replace: true })}>Limpar busca</button>} />}
      <ListFooter count={matching.length} page={page} label={matching.length === 1 ? 'cliente' : 'clientes'} onPage={(value) => {
        const next = new URLSearchParams(params)
        if (value === 1) next.delete('pagina')
        else next.set('pagina', String(value))
        setParams(next, { replace: true })
      }} />
    </section>
  </>
}

export function CustomerDetail() {
  const { id } = useParams()
  const location = useLocation()
  const { orders, unavailable } = useOrders()
  const customer = id ? groupCustomers(orders).get(id) : undefined
  if (!customer) return <MissingPage type="customer" />
  const returnTo = listLocation(location.state, '/clientes')

  return <>
    <Link className="back-link" to={returnTo}>Voltar aos clientes</Link>
    <PageHeading title={customer.name} description={customer.email} />
    {unavailable && <OrderStorageNotice />}
    <div className="stats" aria-label="Resumo do cliente">
      <Stat icon={<ShoppingBag size={20} />} tone="purple" label="Pedidos" value={customer.orders.length} />
      <Stat icon={<CreditCard size={20} />} tone="green" label="Total pago" value={money(paidOrdersTotal(customer.orders))} />
      <Stat icon={<CalendarDays size={20} />} tone="blue" label="Último pedido" value={dateShort.format(new Date(customer.latest))} />
    </div>
    <section className="panel" aria-labelledby="customer-orders">
      <PanelHeading id="customer-orders" title="Histórico de pedidos" icon={<ShoppingBag size={18} />} />
      <OrderTable orders={customer.orders} label="Pedidos do cliente" returnTo={location.pathname} returnState={{ returnTo }} showCustomer={false} />
    </section>
  </>
}
