// Custos, taxas e margem de contribuição dos pedidos.
// Demonstração local: as taxas são configuradas à mão e a conta é feita no navegador. No backend, cada valor
// estimado deve ser substituído pelo real assim que existir: custo da etiqueta (transportadora), tarifa do
// gateway, comissão e tarifas do marketplace (API do canal) e imposto apurado. A margem deve ser calculada e
// guardada no servidor no fechamento do pedido, para relatórios não mudarem quando as taxas forem editadas.

import { useSyncExternalStore } from 'react'
import type { Product } from './catalog'
import { orderTotals, type Order } from './order-data'
import type { PaymentMethodId } from './payment-settings-store'
import type { Settlement, SettlementStatus } from './settlement-store'
import type { Shipment } from './shipment-store'
import type { StockMovement } from './stock-store'

export interface SalesChannel {
  id: string
  name: string
  /** Comissão sobre o valor dos produtos, em centésimos de ponto percentual (1400 = 14%). */
  commissionBps: number
  /** Tarifa fixa por unidade vendida, em centavos. */
  fixedFeeCents: number
  /** Cobra a tarifa fixa só em unidades abaixo deste preço (centavos). 0 = em todas. */
  fixedFeeBelowCents: number
  /** Loja própria: o pagamento passa pelo gateway da loja. Marketplaces já incluem o pagamento na comissão. */
  ownCheckout: boolean
  /** Onde o dinheiro da venda fica até a transferência (ex.: Mercado Pago, Carteira Shopee, gateway da loja). */
  account: string
  /** Prazo estimado para o valor ficar disponível, em dias após a venda. Na integração, vem do canal. */
  releaseDays: number
  /** Situação da integração. Nesta demonstração, todos os canais são manuais. */
  integration: 'manual' | 'conectada'
}

export interface FeeRule {
  percentBps: number
  fixedCents: number
}

export interface CostSettings {
  /** Alíquota efetiva sobre o faturamento (ex.: DAS do Simples), em centésimos de ponto percentual. */
  taxRateBps: number
  paymentFees: Record<PaymentMethodId, FeeRule>
  /** Embalagem, etiqueta adesiva, brinde: custo fixo por pedido enviado. */
  packagingCents: number
  /** Usado quando o pedido não tem etiqueta com custo e o cliente não pagou frete (frete grátis). */
  averageShippingCents: number
  /** Margem mínima desejada, sobre o valor recebido. Abaixo dela o pedido recebe alerta. */
  targetMarginBps: number
  channels: SalesChannel[]
}

export const ownStoreChannelId = 'loja-virtual'

// Valores de exemplo. Comissões e tarifas de marketplaces mudam por categoria, tipo de anúncio, peso e reputação:
// confira a tabela vigente de cada canal. Com a integração, os valores reais virão da API de cada pedido.
export const defaultCostSettings: CostSettings = {
  taxRateBps: 600,
  paymentFees: { pix: { percentBps: 99, fixedCents: 0 }, credit_card: { percentBps: 399, fixedCents: 0 }, boleto: { percentBps: 0, fixedCents: 349 } },
  packagingCents: 150,
  averageShippingCents: 2000,
  targetMarginBps: 2000,
  channels: [
    { id: ownStoreChannelId, name: 'Loja virtual', commissionBps: 0, fixedFeeCents: 0, fixedFeeBelowCents: 0, ownCheckout: true, account: 'Gateway de pagamento', releaseDays: 30, integration: 'manual' },
    { id: 'mercado-livre-classico', name: 'Mercado Livre · Clássico', commissionBps: 1200, fixedFeeCents: 675, fixedFeeBelowCents: 7900, ownCheckout: false, account: 'Mercado Pago', releaseDays: 14, integration: 'manual' },
    { id: 'mercado-livre-premium', name: 'Mercado Livre · Premium', commissionBps: 1700, fixedFeeCents: 675, fixedFeeBelowCents: 7900, ownCheckout: false, account: 'Mercado Pago', releaseDays: 14, integration: 'manual' },
    { id: 'shopee', name: 'Shopee', commissionBps: 1400, fixedFeeCents: 400, fixedFeeBelowCents: 0, ownCheckout: false, account: 'Carteira Shopee', releaseDays: 14, integration: 'manual' },
    { id: 'tiktok-shop', name: 'TikTok Shop', commissionBps: 1200, fixedFeeCents: 400, fixedFeeBelowCents: 0, ownCheckout: false, account: 'Carteira TikTok Shop', releaseDays: 14, integration: 'manual' },
  ],
}

export const percentLimit = 10_000
export const channelLimit = 12
const key = 'rarissimo-shop:settings:costs:v1'

const isInt = (value: unknown, max: number) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max
const isFee = (value: unknown): value is FeeRule => typeof value === 'object' && value !== null
  && isInt((value as FeeRule).percentBps, percentLimit) && isInt((value as FeeRule).fixedCents, 99_999_99)
const isChannel = (value: unknown): value is SalesChannel => {
  if (typeof value !== 'object' || value === null) return false
  const channel = value as SalesChannel
  return typeof channel.id === 'string' && typeof channel.name === 'string' && isInt(channel.commissionBps, percentLimit)
    && isInt(channel.fixedFeeCents, 99_999_99) && isInt(channel.fixedFeeBelowCents, 99_999_99) && typeof channel.ownCheckout === 'boolean'
    && typeof channel.account === 'string' && isInt(channel.releaseDays, 365) && (channel.integration === 'manual' || channel.integration === 'conectada')
}

/** Completa canais salvos antes dos campos de repasse (conta e prazo de liberação). */
function withChannelDefaults(stored: unknown) {
  if (typeof stored !== 'object' || stored === null || !Array.isArray((stored as CostSettings).channels)) return stored
  return { ...stored, channels: (stored as CostSettings).channels.map((channel) => {
    const known = defaultCostSettings.channels.find((item) => item.id === channel?.id)
    return { account: known?.account ?? '', releaseDays: known?.releaseDays ?? 14, integration: 'manual', ...(channel as Partial<SalesChannel>) }
  }) }
}

function isCostSettings(value: unknown): value is CostSettings {
  if (typeof value !== 'object' || value === null) return false
  const settings = value as CostSettings
  return isInt(settings.taxRateBps, percentLimit) && isInt(settings.packagingCents, 99_999_99) && isInt(settings.averageShippingCents, 99_999_99)
    && isInt(settings.targetMarginBps, percentLimit) && typeof settings.paymentFees === 'object' && settings.paymentFees !== null
    && (['pix', 'credit_card', 'boleto'] as const).every((id) => isFee(settings.paymentFees[id]))
    && Array.isArray(settings.channels) && settings.channels.every(isChannel)
}

/** Problemas que impedem salvar; vazio quando está tudo certo. */
export function costSettingsIssues(settings: CostSettings) {
  const issues: string[] = []
  if (!isCostSettings(settings)) issues.push('Revise os valores: use números positivos e percentuais até 100%.')
  const names = settings.channels.map((channel) => channel.name.trim().toLowerCase())
  if (names.some((name) => !name)) issues.push('Dê um nome a cada canal de venda.')
  if (new Set(names).size !== names.length) issues.push('Há canais de venda com o mesmo nome.')
  if (settings.channels.some((channel) => !channel.account.trim())) issues.push('Informe onde o dinheiro de cada canal fica (ex.: Mercado Pago).')
  if (!settings.channels.some((channel) => channel.id === ownStoreChannelId)) issues.push('O canal Loja virtual não pode ser removido.')
  if (settings.channels.length > channelLimit) issues.push(`Cadastre no máximo ${channelLimit} canais.`)
  return issues
}

const listeners = new Set<() => void>()
let cache: { raw: string | null; value: CostSettings } | undefined

export const costSettingsStore = {
  read(): CostSettings {
    const raw = localStorage.getItem(key)
    if (cache?.raw === raw) return cache.value
    let value = defaultCostSettings
    if (raw !== null) {
      const stored: unknown = withChannelDefaults(JSON.parse(raw))
      if (!isCostSettings(stored)) throw new Error('As configurações de custos locais estão inválidas.')
      value = stored
    }
    cache = { raw, value }
    return value
  },
  save(settings: CostSettings) {
    const next = { ...settings, channels: settings.channels.map((channel) => ({ ...channel, name: channel.name.trim(), account: channel.account.trim() })) }
    const issues = costSettingsIssues(next)
    if (issues.length) throw new Error(issues[0])
    localStorage.setItem(key, JSON.stringify(next))
    listeners.forEach((listener) => listener())
    return next
  },
  reset() {
    localStorage.removeItem(key)
    listeners.forEach((listener) => listener())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    const onStorage = (event: StorageEvent) => { if (event.key === key) listener() }
    addEventListener('storage', onStorage)
    return () => { listeners.delete(listener); removeEventListener('storage', onStorage) }
  },
}

function readSafe() {
  try { return { settings: costSettingsStore.read(), unavailable: false } } catch { return { settings: defaultCostSettings, unavailable: true } }
}
let snapshot = readSafe()
function getSnapshot() {
  const next = readSafe()
  if (next.settings !== snapshot.settings || next.unavailable !== snapshot.unavailable) snapshot = next
  return snapshot
}

export function useCostSettings() {
  return useSyncExternalStore(costSettingsStore.subscribe, getSnapshot, getSnapshot)
}

// ---------------------------------------------------------------------------------------------------------------
// Cálculo

/** confirmado: valor registrado na operação. estimado: calculado pelas taxas configuradas. faltando: sem dado. */
export type CostSource = 'confirmado' | 'estimado' | 'faltando'

export interface CostLine {
  id: 'produtos' | 'frete' | 'pagamento' | 'comissao' | 'imposto' | 'embalagem'
  label: string
  cents: number
  source: CostSource
  detail: string
}

export interface Payout {
  /** Valor líquido liberado (ou a liberar) para a loja. */
  cents: number
  source: 'confirmado' | 'estimado'
  account: string
  status: SettlementStatus
  releaseDate?: string
  origin?: Settlement['source']
}

export interface OrderProfit {
  /** Valor pago pelo cliente: produtos + frete − descontos. */
  revenue: number
  lines: CostLine[]
  costs: number
  margin: number
  /** Margem sobre o valor recebido, em centésimos de ponto percentual. 0 quando não houve receita. */
  marginBps: number
  channel: SalesChannel
  /** Algum custo de produto sem dado: a margem real é menor do que a exibida. */
  incomplete: boolean
  belowTarget: boolean
  payout: Payout
  /** Rateio por item (ver orderProfit). productCost indefinido = sem custo cadastrado. */
  items: { sku: string; name: string; variant?: string; quantity: number; revenue: number; productCost?: number; margin: number }[]
}

const paymentIds: Record<string, PaymentMethodId> = { pix: 'pix', 'cartão de crédito': 'credit_card', cartão: 'credit_card', boleto: 'boleto' }
export const paymentMethodOf = (label: string): PaymentMethodId | undefined => paymentIds[label.trim().toLowerCase()]

export function channelOf(order: Pick<Order, 'channel' | 'channelId'>, settings: CostSettings) {
  const byId = order.channelId && settings.channels.find((channel) => channel.id === order.channelId)
  const byName = settings.channels.find((channel) => channel.name.toLowerCase() === order.channel.trim().toLowerCase())
  return byId || byName || settings.channels.find((channel) => channel.id === ownStoreChannelId) || defaultCostSettings.channels[0]
}

/** Custo atual do SKU no catálogo: da variação, quando o SKU é de uma variação. */
export function catalogCost(products: readonly Product[], sku: string) {
  for (const product of products) {
    const variant = product.variants?.find((item) => item.sku === sku)
    if (variant) return variant.cost ?? product.cost
    if (product.sku === sku && !product.variants?.length) return product.cost
  }
  return undefined
}

export const fee = (base: number, rule: FeeRule) => Math.round(base * rule.percentBps / 10_000) + rule.fixedCents
const percentText = (bps: number) => `${(bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
const moneyText = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function orderProfit(order: Order, context: {
  settings: CostSettings
  products: readonly Product[]
  movements: readonly StockMovement[]
  shipment?: Shipment
  /** Repasse informado pelo canal: quando existe, substitui as estimativas de comissão, taxa e frete. */
  settlement?: Settlement
}): OrderProfit {
  const { settings, products, movements, shipment, settlement } = context
  const { subtotal } = orderTotals(order)
  const total = settlement?.grossCents ?? orderTotals(order).total
  const channel = channelOf(order, settings)

  // Produtos: custo gravado na saída de estoque da venda; sem ela, o custo atual do catálogo.
  let registered = 0
  let missing = 0
  const itemCosts = order.items.map((item) => {
    const sale = movements.filter((movement) => movement.orderId === order.id && movement.productSku === item.sku && movement.type === 'saida')
    const saleQuantity = sale.reduce((sum, movement) => sum + movement.quantity, 0)
    if (sale.length && saleQuantity >= item.quantity && sale.every((movement) => movement.unitCost !== null)) {
      registered += item.quantity
      return Math.round(sale.reduce((sum, movement) => sum + (movement.unitCost ?? 0) * movement.quantity, 0) * item.quantity / saleQuantity)
    }
    const cost = catalogCost(products, item.sku)
    if (cost === undefined) missing += item.quantity
    return cost === undefined ? undefined : cost * item.quantity
  })
  const productCost = itemCosts.reduce<number>((sum, cost) => sum + (cost ?? 0), 0)
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const productSource: CostSource = missing ? 'faltando' : registered === units ? 'confirmado' : 'estimado'
  const productDetail = missing ? `${missing} de ${units} ${units === 1 ? 'unidade' : 'unidades'} sem custo cadastrado`
    : registered === units ? 'Custo registrado na saída de estoque' : 'Custo atual do cadastro'

  // Frete pago à transportadora.
  const pickup = shipment ? shipment.carrier === 'retirada' : order.shippingOptionId === 'retirada'
  const labelCost = shipment?.label?.costCents
  const estimatedShipping: CostLine = pickup ? { id: 'frete', label: 'Frete', cents: 0, source: 'confirmado', detail: 'Retirada na loja' }
    : labelCost !== undefined ? { id: 'frete', label: 'Frete', cents: labelCost, source: 'confirmado', detail: 'Valor da etiqueta' }
    : order.shipping > 0 ? { id: 'frete', label: 'Frete', cents: order.shipping, source: 'estimado', detail: 'Igual ao frete cobrado do cliente' }
    : { id: 'frete', label: 'Frete', cents: settings.averageShippingCents, source: 'estimado', detail: 'Frete grátis: custo médio de envio' }

  const method = paymentMethodOf(order.payment)
  const paymentRule = method && settings.paymentFees[method]
  const paymentCents = channel.ownCheckout && paymentRule ? fee(total, paymentRule) : 0
  const estimatedPayment: CostLine = { id: 'pagamento', label: 'Taxa de pagamento', cents: paymentCents, source: channel.ownCheckout && !paymentRule ? 'faltando' : 'estimado',
    detail: !channel.ownCheckout ? `Incluída na comissão do ${channel.name}` : paymentRule ? `${order.payment}: ${percentText(paymentRule.percentBps)}${paymentRule.fixedCents ? ` + ${moneyText(paymentRule.fixedCents)}` : ''}` : `Sem taxa configurada para ${order.payment}` }

  const itemsValue = Math.max(0, subtotal - order.discount)
  const feeUnits = order.items.reduce((sum, item) => sum + (!channel.fixedFeeBelowCents || item.unitPrice < channel.fixedFeeBelowCents ? item.quantity : 0), 0)
  const commission = Math.round(itemsValue * channel.commissionBps / 10_000) + feeUnits * channel.fixedFeeCents
  const estimatedCommission: CostLine = { id: 'comissao', label: 'Comissão do canal', cents: commission, source: 'estimado',
    detail: channel.commissionBps || channel.fixedFeeCents
      ? `${channel.name}: ${percentText(channel.commissionBps)}${feeUnits ? ` + ${feeUnits} × ${moneyText(channel.fixedFeeCents)}` : ''}`
      : `${channel.name}: sem comissão` }

  // Repasse do canal: tarifas e frete descontados passam a ser os valores reais informados.
  const channelShipping = settlement && (settlement.shippingCents > 0 || !channel.ownCheckout)
  const shippingLine: CostLine = channelShipping
    ? { id: 'frete', label: 'Frete', cents: settlement.shippingCents, source: 'confirmado', detail: `Descontado no repasse (${settlement.account})` }
    : estimatedShipping
  const paymentLine: CostLine = settlement
    ? { id: 'pagamento', label: 'Taxa de pagamento', cents: 0, source: 'confirmado', detail: 'Incluída nas tarifas do repasse' }
    : estimatedPayment
  const commissionLine: CostLine = settlement
    ? { id: 'comissao', label: 'Comissão e tarifas', cents: settlement.fees.reduce((sum, item) => sum + item.cents, 0), source: 'confirmado',
      detail: settlement.fees.map((item) => `${item.label} ${moneyText(item.cents)}`).join(' · ') || 'Sem tarifas no repasse' }
    : estimatedCommission

  const lines: CostLine[] = [
    { id: 'produtos', label: 'Custo dos produtos', cents: Math.round(productCost), source: productSource, detail: productDetail },
    shippingLine,
    paymentLine,
    commissionLine,
    { id: 'imposto', label: 'Imposto', cents: Math.round(total * settings.taxRateBps / 10_000), source: 'estimado', detail: `Alíquota efetiva de ${percentText(settings.taxRateBps)}` },
    { id: 'embalagem', label: 'Embalagem', cents: settings.packagingCents, source: 'estimado', detail: 'Custo fixo por pedido' },
  ]
  const costs = lines.reduce((sum, line) => sum + line.cents, 0)
  const margin = total - costs
  const marginBps = total > 0 ? Math.round(margin * 10_000 / total) : 0
  // Rateio por item, para o relatório por produto: receita e custos do pedido (exceto o custo do próprio produto)
  // divididos na proporção do valor de cada item.
  const sharedCosts = costs - productCost
  const items = order.items.map((item, index) => {
    const share = subtotal > 0 ? item.unitPrice * item.quantity / subtotal : 1 / order.items.length
    const revenue = Math.round(total * share)
    const cost = itemCosts[index]
    return { sku: item.sku, name: item.name, variant: item.variant, quantity: item.quantity, revenue, productCost: cost,
      margin: revenue - Math.round(sharedCosts * share) - (cost ?? 0) }
  })
  // Valor líquido que o canal ou o gateway libera para a loja: o real, quando há repasse, ou a estimativa.
  const deducted = paymentLine.cents + commissionLine.cents + (channel.ownCheckout && !channelShipping ? 0 : shippingLine.cents)
  const release = new Date(order.date)
  release.setDate(release.getDate() + channel.releaseDays)
  const payout: Payout = settlement
    ? { cents: settlement.netCents, source: 'confirmado', account: settlement.account, status: settlement.status, releaseDate: settlement.releaseDate, origin: settlement.source }
    : { cents: total - deducted, source: 'estimado', account: channel.account, status: 'a_liberar', releaseDate: release.toISOString().slice(0, 10) }
  return { revenue: total, lines, costs, margin, marginBps, channel, incomplete: missing > 0, belowTarget: marginBps < settings.targetMarginBps, items, payout }
}

/** Só pedidos pagos e não cancelados entram em relatórios de margem. */
export const countsForProfit = (order: Pick<Order, 'status' | 'paymentStatus'>) => order.status !== 'cancelado' && order.paymentStatus === 'Pago'

export const percentLabel = percentText


// ---------------------------------------------------------------------------------------------------------------
// Simulador de preço

export interface SimulationInput {
  price: number
  cost: number
  /** Frete pago pela loja nesta venda (frete grátis ou subsidiado), em centavos. */
  shippingCents: number
  paymentMethod: PaymentMethodId
}

const channelFee = (channel: SalesChannel, price: number) =>
  Math.round(price * channel.commissionBps / 10_000) + (!channel.fixedFeeBelowCents || price < channel.fixedFeeBelowCents ? channel.fixedFeeCents : 0)

/** Quanto sobra vendendo uma unidade por `price` no canal. */
export function simulatePrice(channel: SalesChannel, settings: CostSettings, input: SimulationInput) {
  const commission = channelFee(channel, input.price)
  const payment = channel.ownCheckout ? fee(input.price, settings.paymentFees[input.paymentMethod]) : 0
  const tax = Math.round(input.price * settings.taxRateBps / 10_000)
  const costs = input.cost + commission + payment + tax + settings.packagingCents + input.shippingCents
  const margin = input.price - costs
  return { commission, payment, tax, packaging: settings.packagingCents, shipping: input.shippingCents, costs, margin,
    marginBps: input.price > 0 ? Math.round(margin * 10_000 / input.price) : 0, net: input.price - commission - payment - (channel.ownCheckout ? 0 : input.shippingCents) }
}

/** Menor preço que atinge a margem `targetBps` no canal; indefinido quando os percentuais somam 100% ou mais. */
export function minimumPrice(channel: SalesChannel, settings: CostSettings, input: Omit<SimulationInput, 'price'>, targetBps = settings.targetMarginBps) {
  const rule = settings.paymentFees[input.paymentMethod]
  const rate = (channel.commissionBps + settings.taxRateBps + targetBps + (channel.ownCheckout ? rule.percentBps : 0)) / 10_000
  if (rate >= 1) return undefined
  const base = input.cost + settings.packagingCents + input.shippingCents + (channel.ownCheckout ? rule.fixedCents : 0)
  const withFee = Math.ceil((base + channel.fixedFeeCents) / (1 - rate))
  if (!channel.fixedFeeBelowCents) return withFee
  if (withFee < channel.fixedFeeBelowCents) return withFee
  return Math.max(Math.ceil(base / (1 - rate)), channel.fixedFeeBelowCents)
}
