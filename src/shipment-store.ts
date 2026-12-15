import { useEffect, useState } from 'react'
import type { Product } from './catalog'
import type { Order } from './order-data'
import { orderStore, type LocalOrder } from './order-store'

// Expedição: separação, embalagem, etiqueta, postagem e rastreamento.
// Demonstração local: a etiqueta e o código de rastreio são simulados. Na operação, o backend contrata a
// etiqueta na transportadora (Correios, Melhor Envio, etc.), guarda o PDF e recebe os eventos de rastreio por webhook.

export const carriers = {
  'correios-pac': { label: 'Correios · PAC', kind: 'correios', maxWeight: 30 },
  'correios-sedex': { label: 'Correios · SEDEX', kind: 'correios', maxWeight: 30 },
  transportadora: { label: 'Transportadora', kind: 'transportadora', maxWeight: 300 },
  retirada: { label: 'Retirada na loja', kind: 'retirada', maxWeight: Infinity },
} as const
export type CarrierId = keyof typeof carriers

export const trackingStatuses = {
  postado: { label: 'Objeto postado', customer: 'Pedido entregue à transportadora' },
  transito: { label: 'Em trânsito', customer: 'Em trânsito' },
  saiu: { label: 'Saiu para entrega', customer: 'Saiu para entrega' },
  tentativa: { label: 'Tentativa de entrega sem sucesso', customer: 'Não foi possível entregar. Nova tentativa será feita.' },
  aguardando: { label: 'Aguardando retirada na unidade', customer: 'Disponível para retirada na unidade da transportadora' },
  entregue: { label: 'Entregue', customer: 'Entregue ao destinatário' },
} as const
export type TrackingStatus = keyof typeof trackingStatuses

export interface TrackingEvent { date: string; status: TrackingStatus; location: string; note?: string }
export interface PackageSize { weight: number; length: number; width: number; height: number }

export interface Shipment {
  orderId: string
  carrier: CarrierId
  /** SKUs conferidos na separação. */
  checked: string[]
  package?: PackageSize
  packedAt?: string
  /** costCents: valor cobrado pela transportadora, em centavos. Informado à mão nesta demonstração. */
  label?: { trackingCode: string; createdAt: string; invoiceNumber?: number; costCents?: number }
  postedAt?: string
  events: TrackingEvent[]
}

export const stages = {
  separar: { label: 'Para separar', tone: 'amber' },
  separacao: { label: 'Em separação', tone: 'purple' },
  postagem: { label: 'Aguardando postagem', tone: 'blue' },
  retirada: { label: 'Aguardando retirada', tone: 'blue' },
  transito: { label: 'Em trânsito', tone: 'blue' },
  entregue: { label: 'Entregue', tone: 'green' },
} as const
export type Stage = keyof typeof stages

/** Transportadora sugerida pela forma de envio do pedido. */
export function suggestedCarrier(order: Order): CarrierId {
  const method = `${order.shippingOptionId ?? ''} ${order.shippingMethod}`.toLowerCase()
  return method.includes('retirada') ? 'retirada' : method.includes('expressa') ? 'correios-sedex' : 'correios-pac'
}

export const isPickup = (order: Order) => suggestedCarrier(order) === 'retirada'

/** Etapa da expedição. Pedidos não pagos ou cancelados ficam fora da fila. */
export function shipmentStage(order: LocalOrder, shipment?: Shipment): Stage | undefined {
  if (order.status === 'cancelado' || order.paymentStatus !== 'Pago') return undefined
  if (order.status === 'aberto') return 'separar'
  if (order.status === 'separacao') {
    if (!shipment?.packedAt) return 'separacao'
    return shipment.carrier === 'retirada' ? 'retirada' : shipment.label ? 'postagem' : 'separacao'
  }
  return order.status === 'enviado' ? 'transito' : 'entregue'
}

/** Embalagem sugerida: soma dos pesos e maiores medidas dos produtos (dados para envio do cadastro). */
export function suggestedPackage(order: Order, products: Product[]): PackageSize {
  let weight = 0, length = 0, width = 0, height = 0
  for (const item of order.items) {
    const sku = item.sku.toLowerCase()
    const product = products.find((entry) => entry.sku.toLowerCase() === sku || entry.variants?.some((variant) => variant.sku.toLowerCase() === sku))
    const size = product?.shipping
    weight += (size?.weight || 0.3) * item.quantity
    length = Math.max(length, size?.length || 16)
    width = Math.max(width, size?.width || 11)
    height += (size?.height || 2) * item.quantity
  }
  return { weight: Math.round(weight * 1000) / 1000, length: Math.max(length, 16), width: Math.max(width, 11), height: Math.max(Math.round(height * 10) / 10, 2) }
}

export function packageIssues(size: PackageSize | undefined, carrier: CarrierId) {
  if (carrier === 'retirada') return []
  if (!size) return ['Informe peso e medidas da embalagem.']
  const issues: string[] = []
  if (!(size.weight > 0)) issues.push('Informe o peso da embalagem.')
  else if (size.weight > carriers[carrier].maxWeight) issues.push(`O peso máximo para ${carriers[carrier].label} é ${carriers[carrier].maxWeight} kg.`)
  if (!(size.length > 0 && size.width > 0 && size.height > 0)) issues.push('Informe comprimento, largura e altura.')
  if (carriers[carrier].kind === 'correios') {
    if (size.length < 15 || size.width < 10 || size.height < 1) issues.push('Medidas mínimas dos Correios: 15 × 10 × 1 cm.')
    if (Math.max(size.length, size.width, size.height) > 100 || size.length + size.width + size.height > 200) issues.push('Medidas acima do limite dos Correios (lado até 100 cm, soma até 200 cm).')
  }
  return issues
}

/** Código de rastreio de demonstração no padrão S10 (2 letras, 8 dígitos, dígito verificador, país). */
export function demoTrackingCode(carrier: CarrierId, seed = Math.floor(Math.random() * 1e8)) {
  if (carrier === 'transportadora') return `TRK${String(seed).padStart(10, '0')}`
  const digits = String(seed).padStart(8, '0').slice(-8)
  const sum = [8, 6, 4, 2, 3, 5, 9, 7].reduce((total, weight, index) => total + weight * Number(digits[index]), 0)
  const rest = 11 - (sum % 11)
  const check = rest === 10 ? 0 : rest === 11 ? 5 : rest
  return `${carrier === 'correios-sedex' ? 'DS' : 'DP'}${digits}${check}BR`
}

export function isS10(code: string) {
  const match = /^[A-Z]{2}(\d{8})(\d)[A-Z]{2}$/.exec(code)
  if (!match) return false
  const sum = [8, 6, 4, 2, 3, 5, 9, 7].reduce((total, weight, index) => total + weight * Number(match[1][index]), 0)
  const rest = 11 - (sum % 11)
  return (rest === 10 ? 0 : rest === 11 ? 5 : rest) === Number(match[2])
}

const sampleShipments: Shipment[] = [
  {
    orderId: '1046', carrier: 'correios-pac', checked: ['RSH-DC-004'], package: { weight: 0.9, length: 30, width: 20, height: 15 },
    packedAt: '2026-12-01T18:10:00-03:00', label: { trackingCode: demoTrackingCode('correios-pac', 10461046), createdAt: '2026-12-01T18:15:00-03:00', invoiceNumber: 4, costCents: 1187 },
    postedAt: '2026-12-02T09:30:00-03:00',
    events: [
      { date: '2026-12-02T09:30:00-03:00', status: 'postado', location: 'Maringá – PR' },
      { date: '2026-12-02T21:40:00-03:00', status: 'transito', location: 'Unidade de tratamento · Londrina – PR' },
    ],
  },
  {
    orderId: '1043', carrier: 'correios-sedex', checked: ['RSH-GM-001'], package: { weight: 0.8, length: 25, width: 18, height: 12 },
    packedAt: '2026-11-30T18:00:00-03:00', label: { trackingCode: demoTrackingCode('correios-sedex', 10431043), createdAt: '2026-11-30T18:05:00-03:00', costCents: 2245 },
    postedAt: '2026-12-01T10:00:00-03:00',
    events: [{ date: '2026-12-01T10:00:00-03:00', status: 'postado', location: 'Maringá – PR' }],
  },
  {
    orderId: '1045', carrier: 'correios-pac', checked: ['RSH-EL-006'], package: { weight: 0.4, length: 20, width: 15, height: 6 },
    packedAt: '2026-12-01T15:30:00-03:00', label: { trackingCode: demoTrackingCode('correios-pac', 10451045), createdAt: '2026-12-01T15:35:00-03:00', invoiceNumber: 3, costCents: 1462 },
    postedAt: '2026-12-01T16:30:00-03:00',
    events: [
      { date: '2026-12-01T16:30:00-03:00', status: 'postado', location: 'Maringá – PR' },
      { date: '2026-12-02T08:00:00-03:00', status: 'saiu', location: 'São Paulo – SP' },
      { date: '2026-12-02T14:12:00-03:00', status: 'entregue', location: 'São Paulo – SP' },
    ],
  },
]

const key = 'rarissimo-shop:shipments:v1'
const listeners = new Set<() => void>()

function isShipment(value: unknown): value is Shipment {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Partial<Shipment>
  return typeof item.orderId === 'string' && typeof item.carrier === 'string' && Object.hasOwn(carriers, item.carrier)
    && Array.isArray(item.checked) && Array.isArray(item.events)
    && item.events.every((event) => typeof event?.date === 'string' && typeof event.status === 'string' && Object.hasOwn(trackingStatuses, event.status))
}

function write(list: Shipment[]) {
  localStorage.setItem(key, JSON.stringify(list))
  listeners.forEach((listener) => listener())
}

function requireOrder(orderId: string) {
  const order = orderStore.read().find((item) => item.id === orderId)
  if (!order) throw new Error('Pedido não encontrado.')
  return order
}

export const shipmentStore = {
  read(): Shipment[] {
    const raw = localStorage.getItem(key)
    if (raw === null) return sampleShipments
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isShipment)) throw new Error('Os dados de expedição locais estão indisponíveis.')
    return stored
  },
  find(orderId: string) {
    return shipmentStore.read().find((item) => item.orderId === orderId)
  },
  save(shipment: Shipment) {
    const list = shipmentStore.read()
    write(list.some((item) => item.orderId === shipment.orderId) ? list.map((item) => item.orderId === shipment.orderId ? shipment : item) : [...list, shipment])
    return shipment
  },
  /** Inicia a separação de um pedido pago. */
  startPicking(orderId: string) {
    const order = requireOrder(orderId)
    if (order.status !== 'aberto' || order.paymentStatus !== 'Pago') throw new Error('Só pedidos pagos e em aberto entram em separação.')
    orderStore.advance(orderId, 'separacao')
    return shipmentStore.find(orderId) ?? shipmentStore.save({ orderId, carrier: suggestedCarrier(order), checked: [], events: [] })
  },
  /** Confere os itens e registra a embalagem. */
  pack(orderId: string, input: { carrier: CarrierId; checked: string[]; package?: PackageSize }) {
    const order = requireOrder(orderId)
    if (order.status !== 'separacao') throw new Error('O pedido não está em separação.')
    const current = shipmentStore.find(orderId)
    if (current?.label) throw new Error('Cancele a etiqueta antes de alterar a embalagem.')
    const missing = order.items.filter((item) => !input.checked.includes(item.sku))
    if (missing.length) throw new Error(`Confira todos os itens antes de embalar: ${missing.map((item) => item.name).join(', ')}.`)
    if ((input.carrier === 'retirada') !== isPickup(order)) {
      throw new Error(isPickup(order) ? 'O cliente escolheu retirada na loja.' : 'Retirada na loja só vale para pedidos com essa opção.')
    }
    const problem = packageIssues(input.package, input.carrier)[0]
    if (problem) throw new Error(problem)
    return shipmentStore.save({
      orderId, carrier: input.carrier, checked: input.checked, events: current?.events ?? [],
      ...(input.carrier !== 'retirada' && { package: input.package }), packedAt: new Date().toISOString(),
    })
  },
  /** Reabre a conferência (antes da etiqueta). */
  unpack(orderId: string) {
    const current = shipmentStore.find(orderId)
    if (!current) return
    if (current.label) throw new Error('Cancele a etiqueta antes de reabrir a conferência.')
    shipmentStore.save({ ...current, packedAt: undefined })
  },
  /**
   * Gera a etiqueta (simulada). Exige endereço com CEP.
   * costCents: valor cobrado pela transportadora; na integração, vem da contratação da etiqueta.
   */
  createLabel(orderId: string, invoiceNumber?: number, costCents?: number) {
    const order = requireOrder(orderId)
    const current = shipmentStore.find(orderId)
    if (order.status !== 'separacao' || !current?.packedAt) throw new Error('Confira e embale o pedido antes de gerar a etiqueta.')
    if (current.carrier === 'retirada') throw new Error('Pedidos para retirada não precisam de etiqueta.')
    if (current.label) throw new Error('A etiqueta já foi gerada.')
    if (!order.postalCode || order.postalCode.length !== 8) throw new Error('O pedido está sem CEP de entrega.')
    if (costCents !== undefined && (!Number.isSafeInteger(costCents) || costCents < 0 || costCents > 99_999_99)) throw new Error('Informe um valor de etiqueta válido.')
    return shipmentStore.save({ ...current, label: {
      trackingCode: demoTrackingCode(current.carrier), createdAt: new Date().toISOString(),
      ...(invoiceNumber && { invoiceNumber }), ...(costCents !== undefined && { costCents }),
    } })
  },
  cancelLabel(orderId: string) {
    const current = shipmentStore.find(orderId)
    if (!current?.label) throw new Error('Não há etiqueta para cancelar.')
    if (current.postedAt) throw new Error('O pedido já foi postado. Solicite o cancelamento à transportadora.')
    return shipmentStore.save({ ...current, label: undefined })
  },
  /** Marca como postado (ou entregue ao cliente, na retirada). Avança o pedido para Enviado. */
  post(orderId: string) {
    const current = shipmentStore.find(orderId)
    const order = requireOrder(orderId)
    if (order.status !== 'separacao' || !current?.packedAt) throw new Error('Confira e embale o pedido antes.')
    const date = new Date().toISOString()
    if (current.carrier === 'retirada') {
      orderStore.advance(orderId, 'envio')
      orderStore.advance(orderId, 'entrega')
      return shipmentStore.save({ ...current, postedAt: date, events: [...current.events, { date, status: 'entregue', location: 'Retirado na loja' }] })
    }
    if (!current.label) throw new Error('Gere a etiqueta antes de postar.')
    orderStore.advance(orderId, 'envio')
    return shipmentStore.save({ ...current, postedAt: date, events: [...current.events, { date, status: 'postado', location: 'Unidade de postagem' }] })
  },
  /** Registra um evento de rastreio. “Entregue” conclui o pedido. */
  addEvent(orderId: string, status: TrackingStatus, location: string, note = '') {
    const current = shipmentStore.find(orderId)
    const order = requireOrder(orderId)
    if (order.status !== 'enviado' || !current?.postedAt) throw new Error('Só pedidos enviados recebem atualizações de rastreio.')
    if (status === 'postado') throw new Error('A postagem já foi registrada.')
    if (!location.trim()) throw new Error('Informe o local do evento.')
    const event: TrackingEvent = { date: new Date().toISOString(), status, location: location.trim(), ...(note.trim() && { note: note.trim() }) }
    if (status === 'entregue') orderStore.advance(orderId, 'entrega')
    return shipmentStore.save({ ...current, events: [...current.events, event] })
  },
  subscribe(refresh: () => void) {
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === key) refresh()
    }
    listeners.add(refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(refresh)
      window.removeEventListener('storage', onStorage)
    }
  },
}

function readState() {
  try {
    return { shipments: shipmentStore.read(), unavailable: false }
  } catch {
    return { shipments: sampleShipments, unavailable: true }
  }
}

export function useShipments() {
  const [state, setState] = useState(readState)
  useEffect(() => shipmentStore.subscribe(() => setState(readState())), [])
  return state
}

/** Linha do tempo exibida ao cliente: etapas do pedido com data, quando concluídas. */
export function customerTimeline(order: LocalOrder, shipment?: Shipment) {
  const when = (action: string) => order.updates.find((update) => update.action === action)?.date
  const pickup = (shipment?.carrier ?? suggestedCarrier(order)) === 'retirada'
  const paidAt = order.paymentStatus === 'Pago' ? when('pagamento') ?? order.date : undefined
  const delivered = shipment?.events.find((event) => event.status === 'entregue')?.date ?? when('entrega')
  return [
    { key: 'recebido', label: 'Pedido recebido', date: order.date },
    { key: 'pagamento', label: order.paymentStatus === 'Pago' ? 'Pagamento aprovado' : 'Aguardando pagamento', date: paidAt },
    { key: 'preparo', label: 'Em preparação', date: when('separacao') },
    ...(pickup ? [] : [{ key: 'envio', label: 'Enviado', date: shipment?.postedAt ?? when('envio') }]),
    { key: 'entregue', label: pickup ? 'Retirado na loja' : 'Entregue', date: delivered },
  ]
}

/** Situação resumida para o cliente. */
export function customerStatus(order: LocalOrder, shipment?: Shipment) {
  if (order.status === 'cancelado') return { label: 'Cancelado', tone: 'red' } as const
  if (order.paymentStatus !== 'Pago') return { label: 'Aguardando pagamento', tone: 'amber' } as const
  if (order.status === 'entregue') return { label: shipment?.carrier === 'retirada' ? 'Retirado' : 'Entregue', tone: 'green' } as const
  if (order.status === 'enviado') {
    const last = shipment?.events.at(-1)
    return { label: last && last.status !== 'postado' ? trackingStatuses[last.status].label : 'Enviado', tone: 'blue' } as const
  }
  if (shipment?.carrier === 'retirada' && shipment.packedAt) return { label: 'Pronto para retirada', tone: 'blue' } as const
  return { label: order.status === 'separacao' ? 'Em preparação' : 'Pagamento aprovado', tone: 'purple' } as const
}
