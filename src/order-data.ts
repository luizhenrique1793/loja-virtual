export const orderStatuses = {
  aberto: { label: 'Em aberto', tone: 'amber' },
  separacao: { label: 'Em separação', tone: 'purple' },
  enviado: { label: 'Enviado', tone: 'blue' },
  entregue: { label: 'Entregue', tone: 'green' },
  cancelado: { label: 'Cancelado', tone: 'red' },
} as const

interface OrderItem {
  /** SKU vendido: o da variação, quando houver. */
  sku: string
  name: string
  /** Nome da variação no momento da compra, ex.: “Preto / M”. */
  variant?: string
  quantity: number
  unitPrice: number
}

export interface Order {
  id: string
  date: string
  status: keyof typeof orderStatuses
  customerId: string
  customer: string
  email: string
  channel: string
  /** Canal de venda configurado em Custos e taxas (ex.: mercado-livre-classico). Sem ele, o canal é buscado pelo nome. */
  channelId?: string
  payment: string
  paymentStatus: 'Aguardando pagamento' | 'Pago' | 'Cancelado'
  shippingMethod: string
  /** Opção de frete escolhida no checkout: economica, expressa ou retirada. */
  shippingOptionId?: string
  /** Endereço de entrega em uma linha, terminando na UF: `Rua, nº · Cidade – UF`. */
  address: string
  /** CEP de entrega, só dígitos. */
  postalCode?: string
  /** CPF ou CNPJ informado na compra, só dígitos. Usado na NF-e. */
  document?: string
  phone?: string
  installments?: number
  shipping: number
  discount: number
  items: OrderItem[]
}

const support = { sku: 'RSH-GM-001', name: 'Suporte Duo para controles', quantity: 1, unitPrice: 5990 }
const hub = { sku: 'RSH-EL-002', name: 'Hub USB-C Compacto', quantity: 1, unitPrice: 12990 }
const organizer = { sku: 'RSH-CS-003', name: 'Organizador modular de cabos', quantity: 1, unitPrice: 2990 }
const lamp = { sku: 'RSH-DC-004', name: 'Luminária de mesa Halo', quantity: 1, unitPrice: 8990 }
const charger = { sku: 'RSH-EL-006', name: 'Carregador portátil Mini', quantity: 1, unitPrice: 11990 }

// Dados de demonstração. Substituir leitura da lista e do detalhe pela API de pedidos.
export const orders: Order[] = [
  { id: '1048', date: '2026-12-02T10:41:00-03:00', status: 'aberto', customerId: 'c01', customer: 'Camila Almeida', email: 'camila@example.com', channel: 'Loja virtual', payment: 'Pix', paymentStatus: 'Aguardando pagamento', shippingMethod: 'Entrega padrão', shippingOptionId: 'economica', postalCode: '87000000', address: 'Rua Exemplo, 100 · Maringá – PR', shipping: 1290, discount: 0, items: [support, organizer] },
  { id: '1047', date: '2026-12-02T08:24:00-03:00', status: 'separacao', customerId: 'c02', customer: 'Rafael Martins', email: 'rafael@example.com', channel: 'Loja virtual', payment: 'Cartão de crédito', paymentStatus: 'Pago', shippingMethod: 'Entrega expressa', shippingOptionId: 'expressa', postalCode: '80000000', address: 'Av. Modelo, 250 · Curitiba – PR', shipping: 1890, discount: 1000, items: [hub, { ...organizer, quantity: 2 }] },
  { id: '1046', date: '2026-12-01T16:30:00-03:00', status: 'enviado', customerId: 'c03', customer: 'Beatriz Rocha', email: 'beatriz@example.com', channel: 'Loja virtual', payment: 'Pix', paymentStatus: 'Pago', shippingMethod: 'Entrega padrão', shippingOptionId: 'economica', postalCode: '86000000', address: 'Rua Demonstração, 45 · Londrina – PR', shipping: 1290, discount: 0, items: [lamp] },
  { id: '1045', date: '2026-12-01T14:38:00-03:00', status: 'entregue', customerId: 'c04', customer: 'Lucas Ferreira', email: 'lucas@example.com', channel: 'Loja virtual', payment: 'Cartão de crédito', paymentStatus: 'Pago', shippingMethod: 'Entrega padrão', shippingOptionId: 'economica', postalCode: '01000000', address: 'Rua Ilustrativa, 380 · São Paulo – SP', shipping: 1590, discount: 0, items: [charger] },
  { id: '1044', date: '2026-12-01T12:25:00-03:00', status: 'cancelado', customerId: 'c05', customer: 'Mariana Lopes', email: 'mariana@example.com', channel: 'Loja virtual', payment: 'Pix', paymentStatus: 'Cancelado', shippingMethod: 'Entrega padrão', shippingOptionId: 'economica', postalCode: '87000000', address: 'Rua de Teste, 70 · Maringá – PR', shipping: 1290, discount: 0, items: [organizer] },
  { id: '1043', date: '2026-11-30T17:10:00-03:00', status: 'enviado', customerId: 'c06', customer: 'Pedro Nunes', email: 'pedro@example.com', channel: 'Loja virtual', payment: 'Pix', paymentStatus: 'Pago', shippingMethod: 'Entrega expressa', shippingOptionId: 'expressa', postalCode: '13000000', address: 'Av. Exemplo, 910 · Campinas – SP', shipping: 1990, discount: 500, items: [{ ...support, quantity: 2 }] },
  { id: '1042', date: '2026-11-30T10:57:00-03:00', status: 'entregue', customerId: 'c07', customer: 'Helena Campos', email: 'helena@example.com', channel: 'Loja virtual', payment: 'Cartão de crédito', paymentStatus: 'Pago', shippingMethod: 'Entrega padrão', shippingOptionId: 'economica', postalCode: '86000000', address: 'Rua Modelo, 160 · Londrina – PR', shipping: 1290, discount: 0, items: [hub] },
  { id: '1041', date: '2026-11-29T09:12:00-03:00', status: 'aberto', customerId: 'c08', customer: 'Daniel Santos', email: 'daniel@example.com', channel: 'Loja virtual', payment: 'Pix', paymentStatus: 'Aguardando pagamento', shippingMethod: 'Entrega padrão', shippingOptionId: 'economica', postalCode: '80000000', address: 'Av. Ilustrativa, 66 · Curitiba – PR', shipping: 1290, discount: 0, items: [charger, support] },
  { id: '1040', date: '2026-11-22T11:15:00-03:00', status: 'entregue', customerId: 'c01', customer: 'Camila Almeida', email: 'camila@example.com', channel: 'Loja virtual', payment: 'Pix', paymentStatus: 'Pago', shippingMethod: 'Entrega padrão', shippingOptionId: 'economica', postalCode: '87000000', address: 'Rua Exemplo, 100 · Maringá – PR', shipping: 1290, discount: 0, items: [organizer] },
  // Vendas de marketplace, para demonstrar margem e repasse por canal. Na integração, chegam pela API de cada canal.
  { id: '1039', date: '2026-11-21T15:48:00-03:00', status: 'entregue', customerId: 'c02', customer: 'Rafael Martins', email: 'rafael@example.com', channel: 'Mercado Livre', channelId: 'mercado-livre-classico', payment: 'Mercado Pago', paymentStatus: 'Pago', shippingMethod: 'Mercado Envios', shippingOptionId: 'economica', postalCode: '80000000', address: 'Av. Modelo, 250 · Curitiba – PR', shipping: 0, discount: 0, items: [{ ...hub, unitPrice: 14990 }] },
  { id: '1038', date: '2026-11-20T19:05:00-03:00', status: 'entregue', customerId: 'c05', customer: 'Mariana Lopes', email: 'mariana@example.com', channel: 'Shopee', channelId: 'shopee', payment: 'Pix', paymentStatus: 'Pago', shippingMethod: 'Envio Shopee', shippingOptionId: 'economica', postalCode: '87000000', address: 'Rua de Teste, 70 · Maringá – PR', shipping: 0, discount: 0, items: [{ sku: 'RSH-VT-009-PRETO-M', name: 'Camiseta Linha Demo', variant: 'Preto / M', quantity: 1, unitPrice: 7990 }] },
]

export function orderTotals(order: Order) {
  const subtotal = order.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
  return { subtotal, total: subtotal + order.shipping - order.discount }
}

const orderDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
})

export const orderDay = (date: string | Date) => orderDayFormat.format(new Date(date))

export function paidOrdersTotal(orders: readonly Order[]) {
  return orders.reduce((total, order) => order.paymentStatus === 'Pago' && order.status !== 'cancelado'
    ? total + orderTotals(order).total : total, 0)
}
