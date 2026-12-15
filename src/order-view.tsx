import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { orderStatuses, orderTotals, type Order } from './order-data'
import { orderStore, type OrderAction } from './order-store'
import { Badge, Notice, money } from './ui'

const orderDateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'America/Sao_Paulo' })

export function OrderDate({ date }: { date: string }) {
  return <time dateTime={date}>{orderDateFormatter.format(new Date(date))}</time>
}

function readOrders() {
  try {
    return { orders: orderStore.read(), unavailable: false }
  } catch {
    return { orders: orderStore.samples(), unavailable: true }
  }
}

export function useOrders() {
  const [state, setState] = useState(readOrders)
  useEffect(() => orderStore.subscribe(() => setState(readOrders())), [])

  function advance(id: string, action: OrderAction) {
    try {
      const updated = orderStore.advance(id, action)
      setState((current) => ({ ...current, orders: current.orders.map((order) => order.id === id ? updated : order) }))
    } catch (error) {
      setState(readOrders())
      throw error
    }
  }

  return { ...state, advance }
}

export function OrderStorageNotice() {
  return <Notice tone="error" role="status">O histórico local está indisponível. Exibindo os pedidos de demonstração.</Notice>
}

export function OrderTable({ orders, label, returnTo, returnState, showCustomer = true, showChannel = false }: {
  orders: readonly Order[]
  label: string
  returnTo: string
  returnState?: { returnTo: string }
  showCustomer?: boolean
  showChannel?: boolean
}) {
  return <div className="table-wrap">
    <table className="record-table order-table" aria-label={label}>
      <thead><tr>
        <th scope="col">Pedido</th>{showChannel && <th scope="col">Canal</th>}{showCustomer && <th scope="col">Cliente</th>}<th scope="col">Data</th><th scope="col" className="align-end">Total</th><th scope="col">Status</th>
      </tr></thead>
      <tbody>{orders.map((order) => {
        const status = orderStatuses[order.status]
        return <tr key={order.id}>
          <th scope="row" className="record-primary order-id">
            <Link to={`/pedidos/${order.id}`} state={{ returnTo, returnState }} aria-label={`Abrir pedido #${order.id}`}>#{order.id}</Link>
          </th>
          {showChannel && <td data-label="Canal">{order.channel}</td>}
          {showCustomer && <td data-label="Cliente">{order.customer}</td>}
          <td data-label="Data"><OrderDate date={order.date} /></td>
          <td data-label="Total" className="amount align-end">{money(orderTotals(order).total)}</td>
          <td data-label="Status"><Badge tone={status.tone}>{status.label}</Badge></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
