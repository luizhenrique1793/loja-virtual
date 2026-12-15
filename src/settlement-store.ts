// Repasse (recebimento) de cada venda: quanto o canal ou o intermediador de pagamento liberou, já descontados
// comissão, tarifas e frete, e onde o dinheiro está (carteira do Mercado Pago, da Shopee, saldo do gateway).
// Demonstração local: o gestor informa à mão. Na integração, cada canal envia o repasse pela própria API
// (ex.: pagamentos do Mercado Pago, extrato de pedidos da Shopee) com `source: 'integracao'`, e a liberação e a
// transferência para a conta bancária são atualizadas automaticamente.

import { useEffect, useState } from 'react'

export const settlementStatuses = {
  a_liberar: { label: 'A liberar', tone: 'amber' },
  disponivel: { label: 'Disponível na plataforma', tone: 'blue' },
  transferido: { label: 'Transferido', tone: 'green' },
} as const
export type SettlementStatus = keyof typeof settlementStatuses

export interface SettlementFee {
  label: string
  cents: number
}

export interface Settlement {
  orderId: string
  /** Valor da venda considerado pelo canal, em centavos. */
  grossCents: number
  /** Comissão, tarifa por unidade, taxa de pagamento e parcelamento, como o canal discrimina. */
  fees: SettlementFee[]
  /** Frete descontado pelo canal (ex.: Mercado Envios, frete grátis subsidiado pela loja). */
  shippingCents: number
  /** Valor líquido liberado para a loja: bruto − tarifas − frete. */
  netCents: number
  /** Onde o dinheiro fica até a transferência (ex.: Mercado Pago, Carteira Shopee). */
  account: string
  status: SettlementStatus
  /** Data prevista ou efetiva da liberação (AAAA-MM-DD). */
  releaseDate?: string
  transferredAt?: string
  /** manual: informado no painel. integracao: recebido da API do canal (somente leitura). */
  source: 'manual' | 'integracao'
  updatedAt: string
}

export type SettlementInput = Omit<Settlement, 'netCents' | 'updatedAt' | 'source' | 'transferredAt'>

const key = 'rarissimo-shop:settlements:v1'
const maxCents = 999_999_99

export const settlementNet = (input: Pick<Settlement, 'grossCents' | 'fees' | 'shippingCents'>) =>
  input.grossCents - input.fees.reduce((sum, fee) => sum + fee.cents, 0) - input.shippingCents

const samples: Settlement[] = [
  { orderId: '1039', grossCents: 14990, fees: [{ label: 'Tarifa de venda (Clássico 12%)', cents: 1799 }], shippingCents: 1701, netCents: 11490,
    account: 'Mercado Pago', status: 'disponivel', releaseDate: '2026-11-28', source: 'manual', updatedAt: '2026-11-28T09:00:00-03:00' },
  { orderId: '1038', grossCents: 7990, fees: [{ label: 'Comissão (14%)', cents: 1119 }, { label: 'Tarifa por item', cents: 400 }, { label: 'Taxa de transação (2%)', cents: 160 }],
    shippingCents: 421, netCents: 5890, account: 'Carteira Shopee', status: 'a_liberar', releaseDate: '2026-12-10', source: 'manual', updatedAt: '2026-12-03T10:00:00-03:00' },
]

const isCents = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= maxCents
function isSettlement(value: unknown): value is Settlement {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Settlement
  return typeof item.orderId === 'string' && isCents(item.grossCents) && isCents(item.shippingCents) && typeof item.netCents === 'number'
    && Array.isArray(item.fees) && item.fees.every((fee) => typeof fee?.label === 'string' && isCents(fee.cents))
    && typeof item.account === 'string' && Object.hasOwn(settlementStatuses, item.status) && (item.source === 'manual' || item.source === 'integracao')
}

/** Problemas que impedem salvar o repasse; vazio quando está certo. */
export function settlementIssues(input: SettlementInput) {
  const issues: string[] = []
  if (!isCents(input.grossCents) || input.grossCents === 0) issues.push('Informe o valor da venda.')
  if (!input.fees.every((fee) => isCents(fee.cents)) || !isCents(input.shippingCents)) issues.push('Use valores positivos nas tarifas e no frete.')
  if (settlementNet(input) < 0) issues.push('Tarifas e frete passam do valor da venda.')
  if (!input.account.trim()) issues.push('Informe onde o dinheiro está (ex.: Mercado Pago).')
  if (input.releaseDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.releaseDate)) issues.push('Data de liberação inválida.')
  return issues
}

const listeners = new Set<() => void>()
function write(list: Settlement[]) {
  localStorage.setItem(key, JSON.stringify(list))
  listeners.forEach((listener) => listener())
  return list
}

export const settlementStore = {
  read(): Settlement[] {
    const raw = localStorage.getItem(key)
    if (raw === null) return samples
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isSettlement)) throw new Error('Os recebimentos locais estão indisponíveis.')
    return stored
  },
  find: (orderId: string) => settlementStore.read().find((item) => item.orderId === orderId),
  save(input: SettlementInput) {
    const issues = settlementIssues(input)
    if (issues.length) throw new Error(issues[0])
    const list = settlementStore.read()
    const current = list.find((item) => item.orderId === input.orderId)
    if (current?.source === 'integracao') throw new Error('Este repasse veio da integração do canal e não pode ser alterado aqui.')
    const fees = input.fees.filter((fee) => fee.cents > 0).map((fee) => ({ label: fee.label.trim() || 'Tarifa', cents: fee.cents }))
    const saved: Settlement = {
      ...input, fees, account: input.account.trim(), netCents: settlementNet({ ...input, fees }), source: 'manual', updatedAt: new Date().toISOString(),
      ...(input.status === 'transferido' && { transferredAt: current?.transferredAt ?? new Date().toISOString() }),
    }
    write(current ? list.map((item) => item.orderId === input.orderId ? saved : item) : [saved, ...list])
    return saved
  },
  setStatus(orderId: string, status: SettlementStatus) {
    const list = settlementStore.read()
    const current = list.find((item) => item.orderId === orderId)
    if (!current) throw new Error('Informe o repasse antes de mudar a situação.')
    if (current.source === 'integracao') throw new Error('A situação deste repasse é atualizada pela integração.')
    const today = new Date().toISOString()
    const next: Settlement = { ...current, status, updatedAt: today, transferredAt: status === 'transferido' ? today : undefined,
      ...(status !== 'a_liberar' && !current.releaseDate && { releaseDate: today.slice(0, 10) }) }
    write(list.map((item) => item.orderId === orderId ? next : item))
    return next
  },
  remove(orderId: string) {
    const list = settlementStore.read()
    if (list.find((item) => item.orderId === orderId)?.source === 'integracao') throw new Error('Repasses da integração não podem ser removidos.')
    write(list.filter((item) => item.orderId !== orderId))
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) listener() }
    addEventListener('storage', onStorage)
    return () => { listeners.delete(listener); removeEventListener('storage', onStorage) }
  },
}

function readState() {
  try { return { settlements: settlementStore.read(), unavailable: false } } catch { return { settlements: samples, unavailable: true } }
}

export function useSettlements() {
  const [state, setState] = useState(readState)
  useEffect(() => settlementStore.subscribe(() => setState(readState())), [])
  return state
}
