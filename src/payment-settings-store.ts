export const paymentMethodIds = ['pix', 'credit_card', 'boleto'] as const
export type PaymentMethodId = (typeof paymentMethodIds)[number]

interface PaymentMethodPreference {
  id: PaymentMethodId
  enabled: boolean
}

export interface PaymentAdjustment {
  fixedFeeCents: number
  adjustment: 'none' | 'discount' | 'surcharge'
  percentageBps: number
}

export interface CardSettings extends PaymentAdjustment {
  statementName: string
  minimumCents: number
  maximumCents: number
  maxInstallments: number
  maxInterestFreeInstallments: number
}

export interface PixSettings extends PaymentAdjustment {
  expirationMinutes: number | null
}

export interface PaymentSettings {
  methods: PaymentMethodPreference[]
  card: CardSettings
  pix: PixSettings
  boleto: { preferPix: boolean }
}

const key = 'rarissimo-shop:settings:payments:v1'
export const installmentLimit = 12
export const moneyLimit = 999999999
export const statementNameLimit = 40
export const pixExpirations = [[15, '15 minutos'], [30, '30 minutos'], [60, '1 hora'], [120, '2 horas'], [1440, '24 horas']] as const

function defaults(): PaymentSettings {
  const adjustment = { fixedFeeCents: 0, adjustment: 'none', percentageBps: 0 } as const
  return {
    methods: paymentMethodIds.map((id) => ({ id, enabled: id !== 'boleto' })),
    card: { ...adjustment, statementName: '', minimumCents: 0, maximumCents: 0, maxInstallments: 1, maxInterestFreeInstallments: 1 },
    pix: { ...adjustment, expirationMinutes: null },
    boleto: { preferPix: false },
  }
}

function isMethod(value: unknown): value is PaymentMethodPreference {
  return Boolean(value && typeof value === 'object' && 'id' in value
    && paymentMethodIds.some((id) => id === value.id)
    && 'enabled' in value && typeof value.enabled === 'boolean')
}

function isMethodList(methods: unknown): methods is PaymentMethodPreference[] {
  return Array.isArray(methods) && methods.length === paymentMethodIds.length && methods.every(isMethod)
    && new Set(methods.map((method) => method.id)).size === paymentMethodIds.length
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function isAdjustment(value: unknown): value is PaymentAdjustment {
  return Boolean(value && typeof value === 'object'
    && 'fixedFeeCents' in value && isInteger(value.fixedFeeCents, 0, moneyLimit)
    && 'adjustment' in value && ['none', 'discount', 'surcharge'].some((kind) => kind === value.adjustment)
    && 'percentageBps' in value && isInteger(value.percentageBps, 0, 10000))
}

function isPaymentSettings(value: unknown): value is PaymentSettings {
  if (!value || typeof value !== 'object' || !('methods' in value) || !('card' in value) || !('pix' in value) || !('boleto' in value)) return false
  const { methods, card, pix, boleto } = value
  return isMethodList(methods)
    && isAdjustment(card)
    && 'statementName' in card && typeof card.statementName === 'string' && card.statementName.length <= statementNameLimit
    && 'minimumCents' in card && isInteger(card.minimumCents, 0, moneyLimit)
    && 'maximumCents' in card && isInteger(card.maximumCents, 0, moneyLimit)
    && (card.maximumCents === 0 || card.maximumCents >= card.minimumCents)
    && 'maxInstallments' in card && isInteger(card.maxInstallments, 1, installmentLimit)
    && 'maxInterestFreeInstallments' in card && isInteger(card.maxInterestFreeInstallments, 1, card.maxInstallments)
    && isAdjustment(pix) && 'expirationMinutes' in pix
    && (pix.expirationMinutes === null || pixExpirations.some(([minutes]) => minutes === pix.expirationMinutes))
    && !!boleto && typeof boleto === 'object' && 'preferPix' in boleto && typeof boleto.preferPix === 'boolean'
}

export function cardAvailable(card: CardSettings, totalCents: number) {
  return totalCents >= card.minimumCents && (card.maximumCents === 0 || totalCents <= card.maximumCents)
}

export function paymentTotal(totalCents: number, rules: PaymentAdjustment) {
  const amount = Math.round(totalCents * rules.percentageBps / 10000)
  const variation = rules.adjustment === 'discount' ? -amount : rules.adjustment === 'surcharge' ? amount : 0
  return totalCents + rules.fixedFeeCents + variation
}

export function boletoOffersPix(settings: PaymentSettings, providerSupportsBoletoPix: boolean) {
  return providerSupportsBoletoPix && settings.boleto.preferPix
    && settings.methods.some(({ id, enabled }) => id === 'boleto' && enabled)
}

export const paymentSettingsStore = {
  read(): PaymentSettings {
    const raw = localStorage.getItem(key)
    if (raw === null) return defaults()
    const stored: unknown = JSON.parse(raw)
    if (isPaymentSettings(stored)) return stored
    if (stored && typeof stored === 'object' && !('card' in stored)
      && 'methods' in stored && isMethodList(stored.methods)
      && 'maxInstallments' in stored && isInteger(stored.maxInstallments, 1, installmentLimit)) {
      const settings = defaults()
      return { ...settings, methods: stored.methods, card: { ...settings.card, maxInstallments: stored.maxInstallments } }
    }
    throw new Error('Preferências de pagamento inválidas.')
  },
  save(settings: PaymentSettings) {
    if (!isPaymentSettings(settings)) throw new Error('Preferências de pagamento inválidas.')
    localStorage.setItem(key, JSON.stringify(settings))
  },
}
