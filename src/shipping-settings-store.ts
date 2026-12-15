export interface ShippingSettings {
  delivery: boolean
  pickup: boolean
  pickupDays: number
  freeShipping: boolean
  freeMinimumCents: number
}

export interface ShippingOption {
  id: string
  label: string
  priceCents: number
  days: number
}

const key = 'rarissimo-shop:settings:shipping:v1'
const defaults: ShippingSettings = { delivery: true, pickup: false, pickupDays: 1, freeShipping: false, freeMinimumCents: 19900 }
export const maximumOrderCents = 99999999

function isShippingSettings(value: unknown): value is ShippingSettings {
  return Boolean(value && typeof value === 'object'
    && 'delivery' in value && typeof value.delivery === 'boolean'
    && 'pickup' in value && typeof value.pickup === 'boolean'
    && 'pickupDays' in value && typeof value.pickupDays === 'number' && Number.isInteger(value.pickupDays) && value.pickupDays >= 0 && value.pickupDays <= 30
    && 'freeShipping' in value && typeof value.freeShipping === 'boolean'
    && 'freeMinimumCents' in value && typeof value.freeMinimumCents === 'number' && Number.isInteger(value.freeMinimumCents)
    && value.freeMinimumCents >= 0 && value.freeMinimumCents <= maximumOrderCents)
}

export const shippingSettingsStore = {
  read(): ShippingSettings {
    const raw = localStorage.getItem(key)
    if (raw === null) return { ...defaults }
    const value: unknown = JSON.parse(raw)
    if (!isShippingSettings(value)) throw new Error('Preferências locais de frete inválidas.')
    return value
  },
  save(settings: ShippingSettings) {
    if (!isShippingSettings(settings)) throw new Error('Preferências locais de frete inválidas.')
    localStorage.setItem(key, JSON.stringify(settings))
  },
}

export function normalizePostalCode(value: string) {
  const trimmed = value.trim()
  return /^\d{5}-?\d{3}$/.test(trimmed) ? trimmed.replace('-', '') : null
}

// Tarifas de demonstração por faixa. Na integração, o servidor fornece as opções reais.
export function previewShipping(settings: ShippingSettings, postalCode: string, subtotalCents: number, showPaidAlternatives: boolean): ShippingOption[] {
  const options: ShippingOption[] = []
  if (settings.delivery && normalizePostalCode(postalCode)) {
    const distant = Number(postalCode.trim()[0]) >= 4
    const free = settings.freeShipping && subtotalCents >= settings.freeMinimumCents
    options.push({
      id: 'economica', label: free ? 'Entrega econômica grátis' : 'Entrega econômica',
      priceCents: free ? 0 : distant ? 2590 : 1590, days: distant ? 8 : 5,
    })
    if (!free || showPaidAlternatives) {
      options.push({ id: 'expressa', label: 'Entrega expressa', priceCents: distant ? 3890 : 2490, days: distant ? 4 : 2 })
    }
  }
  if (settings.pickup) options.push({ id: 'retirada', label: 'Retirada na loja', priceCents: 0, days: settings.pickupDays })
  return options
}
