import { orders, type Order } from './order-data'

export const orderActions = {
  pagamento: { button: 'Confirmar pagamento', event: 'Pagamento confirmado', status: 'aberto' },
  separacao: { button: 'Iniciar separação', event: 'Separação iniciada', status: 'separacao' },
  envio: { button: 'Marcar como enviado', event: 'Pedido enviado', status: 'enviado' },
  entrega: { button: 'Marcar como entregue', event: 'Pedido entregue', status: 'entregue' },
} as const

export type OrderAction = keyof typeof orderActions

interface OrderUpdate {
  action: OrderAction
  date: string
}

export interface LocalOrder extends Order {
  updates: OrderUpdate[]
}

export function nextOrderAction(order: Order): OrderAction | undefined {
  switch (order.status) {
    case 'aberto': return order.paymentStatus === 'Pago' ? 'separacao' : 'pagamento'
    case 'separacao': return 'envio'
    case 'enviado': return 'entrega'
  }
}

function applyUpdate(order: LocalOrder, update: OrderUpdate): LocalOrder {
  return {
    ...order,
    status: orderActions[update.action].status,
    paymentStatus: update.action === 'pagamento' ? 'Pago' : order.paymentStatus,
    updates: [...order.updates, update],
  }
}

const orderKey = 'rarissimo-shop:orders:v1:'
const placedKey = 'rarissimo-shop:placed-orders:v1'
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

function isPlacedOrder(value: unknown): value is Order {
  if (typeof value !== 'object' || value === null) return false
  const order = value as Partial<Order>
  return [order.id, order.date, order.customerId, order.customer, order.email, order.payment, order.shippingMethod, order.address].every((field) => typeof field === 'string')
    && order.status === 'aberto' && (order.paymentStatus === 'Pago' || order.paymentStatus === 'Aguardando pagamento')
    && Number.isInteger(order.shipping) && Number.isInteger(order.discount)
    && Array.isArray(order.items) && order.items.length > 0
}

/** Pedidos criados pelo checkout da Loja Teste neste navegador, do mais recente ao mais antigo. */
function readPlaced(): Order[] {
  const raw = localStorage.getItem(placedKey)
  if (raw === null) return []
  const stored: unknown = JSON.parse(raw)
  if (!Array.isArray(stored) || !stored.every(isPlacedOrder)) throw new Error('Pedidos locais inválidos.')
  return stored
}

const baseOrders = () => [...readPlaced(), ...orders]

function readOrder(base: Order): LocalOrder {
  const raw = localStorage.getItem(orderKey + base.id)
  let result: LocalOrder = { ...base, updates: [] }
  if (raw === null) return result
  const stored: unknown = JSON.parse(raw)
  if (!Array.isArray(stored)) throw new Error('Histórico local inválido.')

  for (const update of stored as unknown[]) {
    const action = nextOrderAction(result)
    if (!action || !update || typeof update !== 'object'
      || !('action' in update) || update.action !== action
      || !('date' in update) || typeof update.date !== 'string' || !Number.isFinite(Date.parse(update.date))) {
      throw new Error('Histórico local inválido.')
    }
    result = applyUpdate(result, { action, date: update.date })
  }
  return result
}

export type NewOrder = Omit<Order, 'id' | 'date' | 'status' | 'channel'>

// Adaptador de demonstração para leitura e transições. A integração futura deverá validar as transições na API.
export const orderStore = {
  read: (): LocalOrder[] => baseOrders().map(readOrder),
  samples: (): LocalOrder[] => orders.map((order) => ({ ...order, updates: [] })),
  /** Próximo número de pedido. No backend, a numeração é gerada pelo servidor, sem repetição. */
  nextId(): string {
    return String(baseOrders().reduce((max, order) => Math.max(max, Number(order.id) || 0), 0) + 1)
  },
  /** Grava um pedido feito na vitrine. O número deve vir de `nextId()` e não pode existir. */
  place(id: string, order: NewOrder): LocalOrder {
    const placed = readPlaced()
    if (baseOrders().some((item) => item.id === id)) throw new Error('Este número de pedido já foi usado. Tente novamente.')
    if (!order.items.length) throw new Error('O pedido não tem itens.')
    const created: Order = { ...order, id, date: new Date().toISOString(), status: 'aberto', channel: 'Loja virtual' }
    localStorage.setItem(placedKey, JSON.stringify([created, ...placed]))
    notify()
    return { ...created, updates: [] }
  },
  /** Remove um pedido recém-criado quando a etapa seguinte da compra falha. */
  discard(id: string) {
    try {
      localStorage.setItem(placedKey, JSON.stringify(readPlaced().filter((order) => order.id !== id)))
      notify()
    } catch {
      // Sem armazenamento disponível, não há o que desfazer.
    }
  },
  advance(id: string, action: OrderAction): LocalOrder {
    const base = baseOrders().find((order) => order.id === id)
    if (!base) throw new Error('Pedido não encontrado.')
    const current = readOrder(base)
    if (nextOrderAction(current) !== action) throw new Error('A situação do pedido mudou. Confira a próxima ação.')

    const updated = applyUpdate(current, { action, date: new Date().toISOString() })
    localStorage.setItem(orderKey + id, JSON.stringify(updated.updates))
    notify()
    return updated
  },
  subscribe(refresh: () => void) {
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(orderKey) || event.key === placedKey) refresh()
    }
    listeners.add(refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(refresh)
      window.removeEventListener('storage', onStorage)
    }
  },
}
