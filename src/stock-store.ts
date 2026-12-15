import { useEffect, useState } from 'react'

// Lançamentos de estoque no estilo de um ERP: cada alteração de saldo gera um registro imutável.
// O saldo do produto é consequência dos lançamentos; correções são feitas com um novo lançamento.

export const movementTypes = {
  entrada: { label: 'Entrada', tone: 'green' },
  saida: { label: 'Saída', tone: 'red' },
  balanco: { label: 'Balanço', tone: 'blue' },
} as const

export const movementOrigins = {
  manual: 'Lançamento manual',
  cadastro: 'Estoque inicial',
  venda: 'Venda',
} as const

export type MovementType = keyof typeof movementTypes
export type MovementOrigin = keyof typeof movementOrigins

export interface StockMovement {
  id: string
  productId: string
  /** Nome e SKU no momento do lançamento, para manter o histórico legível se o produto mudar. */
  productName: string
  /** SKU movimentado: o da variação, quando houver. */
  productSku: string
  /** Variação movimentada, quando o produto tem variações. */
  variantId?: string
  variantName?: string
  type: MovementType
  /** Entrada e saída: quantidade movimentada. Balanço: saldo contado. Sempre inteiro positivo ou zero. */
  quantity: number
  previousStock: number
  resultingStock: number
  /** Custo unitário em centavos. `null` quando não informado. */
  unitCost: number | null
  /** Chave de acesso da NF-e com 44 dígitos, sem formatação. Vazia quando não houver nota. */
  invoiceKey: string
  note: string
  origin: MovementOrigin
  /** Pedido que originou a saída, quando `origin` é `venda`. */
  orderId?: string
  date: string
}

export interface MovementInput {
  productId: string
  /** Obrigatório quando o produto tem variações. */
  variantId?: string
  type: MovementType
  quantity: number
  unitCost: number | null
  invoiceKey: string
  note: string
}

export const maxNoteLength = 200

/** Saldo resultante de um lançamento ou `null` se a saída deixaria o saldo negativo. */
export function resultingStock(type: MovementType, current: number, quantity: number) {
  if (type === 'balanco') return quantity
  const next = type === 'entrada' ? current + quantity : current - quantity
  return next < 0 ? null : next
}

/** Variação aplicada ao saldo: positiva, negativa ou zero. */
/**
 * Custo médio ponderado depois de um lançamento. Entrada com custo: média entre o saldo atual e a compra.
 * Balanço com custo: o custo informado corrige o médio. Saída ou lançamento sem custo: mantém o atual.
 */
export function averageCost(type: MovementType, stock: number, cost: number | undefined, quantity: number, unitCost: number | null) {
  if (unitCost === null || type === 'saida') return cost
  if (type === 'balanco' || cost === undefined || stock <= 0) return unitCost
  return Math.round((stock * cost + quantity * unitCost) / (stock + quantity))
}

export const movementDelta = (movement: StockMovement) => movement.resultingStock - movement.previousStock

export const onlyDigits = (value: string) => value.replace(/\D/g, '')

/** Valida a chave de acesso da NF-e (44 dígitos e dígito verificador módulo 11). */
export function isInvoiceKey(value: string) {
  if (!/^\d{44}$/.test(value)) return false
  let weight = 2
  let sum = 0
  for (let index = 42; index >= 0; index--) {
    sum += Number(value[index]) * weight
    weight = weight === 9 ? 2 : weight + 1
  }
  const rest = sum % 11
  return Number(value[43]) === (rest < 2 ? 0 : 11 - rest)
}

export const formatInvoiceKey = (value: string) => value.replace(/(\d{4})(?=\d)/g, '$1 ')

/** Mensagem de erro ou vazio quando a entrada é válida. */
export function validateMovement(input: MovementInput, maxStock: number) {
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 0 || input.quantity > maxStock) return 'Informe uma quantidade inteira válida.'
  if (input.type !== 'balanco' && input.quantity === 0) return 'Informe uma quantidade maior que zero.'
  if (input.unitCost !== null && (!Number.isSafeInteger(input.unitCost) || input.unitCost < 0)) return 'Informe um custo unitário válido.'
  if (input.invoiceKey && !isInvoiceKey(input.invoiceKey)) return 'A chave da NF-e deve ter 44 dígitos válidos.'
  if (input.note.length > maxNoteLength) return `A observação deve ter até ${maxNoteLength} caracteres.`
  return ''
}

const movementKey = 'rarissimo-shop:stock-movements:v1'

function isMovement(value: unknown): value is StockMovement {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Partial<StockMovement>
  const count = (field: unknown) => typeof field === 'number' && Number.isSafeInteger(field) && field >= 0
  return [item.id, item.productId, item.productName, item.productSku, item.invoiceKey, item.note, item.date].every((field) => typeof field === 'string')
    && typeof item.type === 'string' && Object.hasOwn(movementTypes, item.type)
    && typeof item.origin === 'string' && Object.hasOwn(movementOrigins, item.origin)
    && count(item.quantity) && count(item.previousStock) && count(item.resultingStock)
    && (item.unitCost === null || count(item.unitCost))
    && [item.orderId, item.variantId, item.variantName].every((field) => field === undefined || typeof field === 'string')
}

// Adaptador local. No backend, o lançamento e a atualização do saldo devem ocorrer na mesma transação.
export const stockMovements = {
  key: movementKey,
  raw: () => localStorage.getItem(movementKey),
  read(): StockMovement[] {
    const raw = localStorage.getItem(movementKey)
    if (raw === null) return []
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isMovement)) throw new Error('O histórico de estoque local está indisponível.')
    return stored
  },
  write(movements: StockMovement[]) {
    localStorage.setItem(movementKey, JSON.stringify(movements))
  },
  restore(raw: string | null) {
    if (raw === null) localStorage.removeItem(movementKey)
    else localStorage.setItem(movementKey, raw)
  },
}

const listeners = new Set<() => void>()
export const notifyStockMovements = () => listeners.forEach((listener) => listener())

function readMovements() {
  try {
    return { movements: stockMovements.read(), unavailable: false }
  } catch {
    return { movements: [] as StockMovement[], unavailable: true }
  }
}

/** Lançamentos do mais recente para o mais antigo. */
export function useStockMovements() {
  const [state, setState] = useState(readMovements)
  useEffect(() => {
    const refresh = () => setState(readMovements())
    function onStorage(event: StorageEvent) {
      if (event.key === movementKey || event.key === null) refresh()
    }
    listeners.add(refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return state
}
