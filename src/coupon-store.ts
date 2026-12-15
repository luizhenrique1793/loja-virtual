import { useEffect, useState } from 'react'
import { orderDay } from './order-data'

export const couponPath = '/cupons'
export const publicCouponPath = '/loja-teste/cupons'
export const couponCodeLimit = 32
export const couponMoneyLimit = 999_999_999
export const couponUseLimit = 999_999
export const couponScopes = ['product', 'category', 'brand'] as const

export interface CouponScope {
  kind: (typeof couponScopes)[number]
  values: string[]
}

export interface CouponDiscount {
  kind: 'percentage' | 'fixed'
  value: number
}

export interface Coupon {
  id: string
  code: string
  description: string
  enabled: boolean
  startsOn: string
  endsOn: string
  maxUses: number | null
  maxPerCustomer: number | null
  budgetCents: number | null
  minimumCents: number | null
  maximumCents: number | null
  items: CouponDiscount | null
  shipping: CouponDiscount | null
  include: CouponScope | null
  exclude: CouponScope | null
  publicTitle: string
}

interface CouponUse {
  couponId: string
  orderId: string
  customer: string
  cents: number
}

interface CouponLedger {
  coupons: Coupon[]
  uses: CouponUse[]
}

export interface CouponLine {
  productId: string
  category: string
  brand: string
  priceCents: number
  quantity: number
}

interface CouponOrder {
  lines: CouponLine[]
  shippingCents?: number
  email: string
}

const key = 'rarissimo-shop:coupons:v1'
export const normalizeCouponCode = (code: string) => code.trim().toUpperCase()
const normalizeEmail = (email: string) => email.trim().toLowerCase()
export const defaultCoupon: Coupon = {
  id: '', code: '', description: '', enabled: true, startsOn: '', endsOn: '',
  maxUses: null, maxPerCustomer: null, budgetCents: null, minimumCents: null, maximumCents: null,
  items: { kind: 'percentage', value: 0 }, shipping: null, include: null, exclude: null, publicTitle: '',
}

const sample: Coupon = {
  ...defaultCoupon, id: 'boas-vindas', code: 'BEMVINDO10',
  description: 'Cupom de demonstração', publicTitle: '10% de desconto nos produtos',
  items: { kind: 'percentage', value: 1000 },
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function within(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function validDate(value: unknown) {
  if (value === '') return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function isScope(value: unknown) {
  return value === null || (record(value) && couponScopes.some((kind) => kind === value.kind)
    && Array.isArray(value.values) && value.values.length > 0
    && value.values.every((item) => typeof item === 'string' && item.trim().length > 0))
}

function isDiscount(value: unknown) {
  return value === null || (record(value) && (value.kind === 'percentage' || value.kind === 'fixed')
    && within(value.value, 1, value.kind === 'percentage' ? 10_000 : couponMoneyLimit))
}

function isCoupon(value: unknown): value is Coupon {
  if (!record(value)) return false
  return typeof value.id === 'string' && value.id.length > 0
    && typeof value.code === 'string' && value.code.length <= couponCodeLimit && /^[A-Z0-9_-]{3,}$/.test(value.code)
    && typeof value.description === 'string' && value.description.length <= 140
    && typeof value.publicTitle === 'string' && value.publicTitle.length <= 70
    && typeof value.enabled === 'boolean' && validDate(value.startsOn) && validDate(value.endsOn)
    && (value.maxUses === null || within(value.maxUses, 1, couponUseLimit))
    && (value.maxPerCustomer === null || within(value.maxPerCustomer, 1, couponUseLimit))
    && [value.budgetCents, value.minimumCents, value.maximumCents].every((amount) => amount === null || within(amount, 1, couponMoneyLimit))
    && (value.items !== null || value.shipping !== null) && isDiscount(value.items) && isDiscount(value.shipping)
    && isScope(value.include) && isScope(value.exclude)
}

function isUse(value: unknown): value is CouponUse {
  return record(value) && typeof value.couponId === 'string' && typeof value.orderId === 'string'
    && typeof value.customer === 'string' && within(value.cents, 1, Number.MAX_SAFE_INTEGER)
}

function read(): CouponLedger {
  const raw = localStorage.getItem(key)
  if (raw === null) return { coupons: [sample], uses: [] }
  const value: unknown = JSON.parse(raw)
  if (!record(value) || !Array.isArray(value.coupons) || !value.coupons.every(isCoupon)
    || !Array.isArray(value.uses) || !value.uses.every(isUse)) throw new Error('Não foi possível ler os cupons deste navegador.')
  return { coupons: value.coupons, uses: value.uses }
}

function write(ledger: CouponLedger) {
  localStorage.setItem(key, JSON.stringify(ledger))
  window.dispatchEvent(new Event(key))
}

export function couponUsage(ledger: CouponLedger, coupon: Coupon, email = '') {
  const uses = ledger.uses.filter((use) => use.couponId === coupon.id)
  const customer = normalizeEmail(email)
  return { uses: uses.length, customer: uses.filter((use) => use.customer === customer).length,
    spent: uses.reduce((sum, use) => sum + use.cents, 0) }
}

export const couponStatuses = {
  active: { label: 'Ativo', tone: 'green' },
  paused: { label: 'Pausado', tone: 'neutral' },
  scheduled: { label: 'Agendado', tone: 'blue' },
  expired: { label: 'Vencido', tone: 'amber' },
  exhausted: { label: 'Esgotado', tone: 'amber' },
} as const

export function couponStatus(coupon: Coupon, ledger: CouponLedger) {
  const day = orderDay(new Date())
  if (!coupon.enabled) return 'paused'
  if (coupon.startsOn && day < coupon.startsOn) return 'scheduled'
  if (coupon.endsOn && day > coupon.endsOn) return 'expired'
  const { uses, spent } = couponUsage(ledger, coupon)
  if ((coupon.maxUses !== null && uses >= coupon.maxUses) || (coupon.budgetCents !== null && spent >= coupon.budgetCents)) return 'exhausted'
  return 'active'
}

function matchesScope(scope: CouponScope, line: CouponLine) {
  const value = scope.kind === 'product' ? line.productId : scope.kind === 'category' ? line.category : line.brand
  return scope.values.includes(value)
}

function discountAmount(discount: CouponDiscount | null, base: number) {
  if (!discount) return 0
  return discount.kind === 'fixed' ? Math.min(base, discount.value) : Math.round(base * (discount.value / 10_000))
}

const stateMessages = {
  paused: 'Este cupom está pausado.',
  scheduled: 'Este cupom ainda não começou.',
  expired: 'Este cupom está vencido.',
  exhausted: 'Este cupom atingiu o limite de utilização ou de desconto.',
}

type CouponResult = { error: string } | { code: string; couponId: string; itemsCents: number; shippingCents: number; pendingShipping: boolean }

export function evaluateCoupon(ledger: CouponLedger | undefined, code: string, order: CouponOrder): CouponResult {
  if (!ledger) return { error: 'Não foi possível carregar os cupons.' }
  const coupon = ledger.coupons.find((entry) => entry.code === normalizeCouponCode(code))
  if (!coupon) return { error: 'Cupom não encontrado.' }
  const status = couponStatus(coupon, ledger)
  if (status !== 'active') return { error: stateMessages[status] }
  const usage = couponUsage(ledger, coupon, order.email)
  if (coupon.maxPerCustomer !== null && usage.customer >= coupon.maxPerCustomer) return { error: 'Você atingiu o limite de uso deste cupom.' }
  const lines = order.lines.filter(({ quantity }) => quantity > 0)
  const subtotal = lines.reduce((sum, { priceCents, quantity }) => sum + priceCents * quantity, 0)
  if (!lines.length) return { error: 'Adicione itens à sacola para usar um cupom.' }
  if (coupon.minimumCents !== null && subtotal < coupon.minimumCents) return { error: 'O subtotal está abaixo da compra mínima deste cupom.' }
  if (coupon.maximumCents !== null && subtotal > coupon.maximumCents) return { error: 'O subtotal supera o máximo permitido neste cupom.' }
  const eligible = lines.filter((line) => (!coupon.include || matchesScope(coupon.include, line))
    && (!coupon.exclude || !matchesScope(coupon.exclude, line)))
  if (!eligible.length) return { error: 'Os produtos da sacola não são elegíveis para este cupom.' }
  const eligibleSubtotal = eligible.reduce((sum, { priceCents, quantity }) => sum + priceCents * quantity, 0)
  const itemsCents = discountAmount(coupon.items, eligibleSubtotal)
  const shippingCents = discountAmount(coupon.shipping, order.shippingCents ?? 0)
  const pendingShipping = Boolean(coupon.shipping && order.shippingCents === undefined)
  if (!itemsCents && !shippingCents && !pendingShipping) return { error: 'O cupom não gera desconto para esta sacola ou opção de entrega.' }
  if (coupon.budgetCents !== null && usage.spent + itemsCents + shippingCents > coupon.budgetCents) {
    return { error: 'O saldo desta campanha é insuficiente para o desconto.' }
  }
  return { code: coupon.code, couponId: coupon.id, itemsCents, shippingCents, pendingShipping }
}

export const coupons = {
  read,
  save(coupon: Coupon) {
    const ledger = read()
    if (!isCoupon(coupon)) throw new Error('Confira o código, os valores de desconto e as regras de aplicação.')
    if (coupon.startsOn && coupon.endsOn && coupon.startsOn > coupon.endsOn) throw new Error('A data final precisa ser igual ou posterior à inicial.')
    if (coupon.minimumCents !== null && coupon.maximumCents !== null && coupon.minimumCents > coupon.maximumCents) {
      throw new Error('O valor máximo precisa ser igual ou superior ao mínimo.')
    }
    if (ledger.coupons.some((entry) => entry.code === coupon.code && entry.id !== coupon.id)) throw new Error('Já existe um cupom com esse código.')
    const exists = ledger.coupons.some(({ id }) => id === coupon.id)
    write({ ...ledger, coupons: exists ? ledger.coupons.map((entry) => entry.id === coupon.id ? coupon : entry) : [coupon, ...ledger.coupons] })
  },
  redeem(code: string, orderId: string, order: CouponOrder) {
    const ledger = read()
    const result = evaluateCoupon(ledger, code, order)
    if ('error' in result) throw new Error(result.error)
    const cents = result.itemsCents + result.shippingCents
    if (result.pendingShipping || !cents) throw new Error('Confira a opção de entrega para aplicar o cupom.')
    if (!ledger.uses.some((use) => use.orderId === orderId)) {
      write({ ...ledger, uses: [...ledger.uses, { couponId: result.couponId, orderId, cents, customer: normalizeEmail(order.email) }] })
    }
    return result
  },
  undo(orderId: string) {
    const ledger = read()
    write({ ...ledger, uses: ledger.uses.filter((use) => use.orderId !== orderId) })
  },
}

function readSafe() {
  try { return read() } catch { return undefined }
}

export function useCoupons() {
  const [ledger, setLedger] = useState(readSafe)
  useEffect(() => {
    const refresh = () => setLedger(readSafe())
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) refresh()
    }
    window.addEventListener(key, refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(key, refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return ledger
}
