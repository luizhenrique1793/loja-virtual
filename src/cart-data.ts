export const cartStatuses = {
  abandonado: { label: 'Abandonado', tone: 'amber' },
  recuperado: { label: 'Recuperado', tone: 'green' },
} as const

interface CartItem {
  sku: string
  name: string
  price: number
  quantity: number
}

interface Cart {
  id: string
  abandonedAt: string
  status: keyof typeof cartStatuses
  customer?: { name: string; email: string }
  items: CartItem[]
}

const support = { sku: 'RSH-GM-001', name: 'Suporte Duo para controles', price: 5990, quantity: 1 }
const hub = { sku: 'RSH-EL-002', name: 'Hub USB-C Compacto', price: 12990, quantity: 1 }
const organizer = { sku: 'RSH-CS-003', name: 'Organizador modular de cabos', price: 2990, quantity: 1 }
const lamp = { sku: 'RSH-DC-004', name: 'Luminária de mesa Halo', price: 8990, quantity: 1 }

// As linhas guardam os preços exibidos no momento do abandono.
export const carts: Cart[] = [
  { id: '3012', abandonedAt: '2026-12-02T10:20:00-03:00', status: 'abandonado', customer: { name: 'Camila Almeida', email: 'camila@example.com' }, items: [support, { ...organizer, quantity: 2 }] },
  { id: '3011', abandonedAt: '2026-12-02T09:15:00-03:00', status: 'abandonado', items: [hub] },
  { id: '3010', abandonedAt: '2026-12-01T18:35:00-03:00', status: 'abandonado', customer: { name: 'Daniel Santos', email: 'daniel@example.com' }, items: [lamp, support] },
  { id: '3009', abandonedAt: '2026-12-01T14:05:00-03:00', status: 'recuperado', customer: { name: 'Beatriz Rocha', email: 'beatriz@example.com' }, items: [lamp] },
  { id: '3008', abandonedAt: '2026-11-30T16:40:00-03:00', status: 'recuperado', customer: { name: 'Pedro Nunes', email: 'pedro@example.com' }, items: [{ ...support, quantity: 2 }] },
  { id: '3007', abandonedAt: '2026-11-29T11:10:00-03:00', status: 'abandonado', items: [{ ...organizer, quantity: 3 }] },
  { id: '3006', abandonedAt: '2026-11-28T17:30:00-03:00', status: 'abandonado', customer: { name: 'Mariana Lopes', email: 'mariana@example.com' }, items: [organizer, hub] },
]

export function cartTotals(cart: Cart) {
  return {
    quantity: cart.items.reduce((total, item) => total + item.quantity, 0),
    value: cart.items.reduce((total, item) => total + item.price * item.quantity, 0),
  }
}
