import { useEffect, useState } from 'react'
import type { Product } from './catalog'
import { accessKey, fiscalIssues, isCnpj, isCpf, ufCodes, type ProductOrigin } from './fiscal'
import { orderTotals, type Order } from './order-data'
import { readPreferences, storeProfile } from './store-preferences'
import { onlyDigits, stockMovements, notifyStockMovements } from './stock-store'
import { certificateStatus, certificateStore } from './certificate-store'

// NF-e de saída (modelo 55) gerada a partir do pedido. Demonstração: a autorização é simulada no navegador.
// Na operação, o backend monta o XML, assina com o certificado A1, transmite à SEFAZ (ou a um emissor contratado)
// e guarda XML autorizado, protocolo e eventos. Nada aqui tem validade fiscal.

export const taxRegimes = {
  simples: { label: 'Simples Nacional', code: '1' },
  simples_excesso: { label: 'Simples Nacional – excesso de sublimite', code: '2' },
  normal: { label: 'Regime normal', code: '3' },
} as const
export type TaxRegime = keyof typeof taxRegimes

export const operationPurposes = {
  venda: 'Venda',
  devolucao: 'Devolução',
  bonificacao: 'Bonificação, doação ou brinde',
  remessa: 'Remessa',
  outra: 'Outra',
} as const
export type OperationPurpose = keyof typeof operationPurposes

/**
 * Natureza de operação: o “tipo” da nota, com CFOP e tributação próprios. A venda dos pedidos usa a padrão;
 * as demais (devolução, brinde, remessa) ficam cadastradas para notas avulsas emitidas pelo backend.
 */
export interface FiscalOperation {
  id: string
  /** Texto impresso no campo “Natureza da operação” da NF-e (até 60 caracteres). */
  name: string
  purpose: OperationPurpose
  /** saida: CFOP 5xxx/6xxx. entrada: CFOP 1xxx/2xxx (ex.: devolução recebida do cliente). */
  direction: 'saida' | 'entrada'
  cfopInternal: string
  cfopInterstate: string
  /** CSOSN (Simples) ou CST do ICMS (regime normal) dos itens. */
  icmsCode: string
  /** Texto somado às informações complementares gerais. */
  additionalInfo: string
  active: boolean
}

export interface FiscalSettings {
  environment: 'homologacao' | 'producao'
  regime: TaxRegime
  /** Inscrição estadual do emitente, ou “ISENTO”. */
  stateRegistration: string
  series: number
  /** Próximo número a usar na série. */
  nextNumber: number
  operations: FiscalOperation[]
  /** Natureza usada ao gerar a nota de um pedido, salvo escolha diferente. */
  defaultOperationId: string
  additionalInfo: string
}

export const defaultOperations: FiscalOperation[] = [
  { id: 'venda', name: 'Venda de mercadoria', purpose: 'venda', direction: 'saida', cfopInternal: '5102', cfopInterstate: '6102', icmsCode: '102', additionalInfo: '', active: true },
  { id: 'devolucao', name: 'Devolução de venda', purpose: 'devolucao', direction: 'entrada', cfopInternal: '1202', cfopInterstate: '2202', icmsCode: '900',
    additionalInfo: 'Devolução referente à NF-e informada nos documentos referenciados.', active: true },
  { id: 'bonificacao', name: 'Remessa em bonificação, doação ou brinde', purpose: 'bonificacao', direction: 'saida', cfopInternal: '5910', cfopInterstate: '6910', icmsCode: '900', additionalInfo: '', active: true },
  { id: 'troca', name: 'Remessa para troca em garantia', purpose: 'remessa', direction: 'saida', cfopInternal: '5949', cfopInterstate: '6949', icmsCode: '400', additionalInfo: '', active: false },
]

export const defaultFiscalSettings: FiscalSettings = {
  environment: 'homologacao', regime: 'simples', stateRegistration: '', series: 1, nextNumber: 1,
  operations: defaultOperations, defaultOperationId: 'venda',
  additionalInfo: 'Documento emitido por ME ou EPP optante pelo Simples Nacional.',
}

/** Natureza escolhida, ou a padrão. */
export const operationOf = (settings: FiscalSettings, id?: string) =>
  settings.operations.find((item) => item.id === (id ?? settings.defaultOperationId)) ?? settings.operations[0]

/** Problemas que impedem salvar a natureza de operação; vazio quando está certa. */
export function operationIssues(operation: FiscalOperation, operations: FiscalOperation[]) {
  const issues: string[] = []
  const name = operation.name.trim()
  if (!name) issues.push('Informe o nome da natureza.')
  if (name.length > 60) issues.push('Use até 60 caracteres no nome.')
  if (operations.some((item) => item.id !== operation.id && searchName(item.name) === searchName(name))) issues.push('Já existe uma natureza com este nome.')
  const [inside, outside] = operation.direction === 'saida' ? ['5', '6'] : ['1', '2']
  if (!new RegExp(`^${inside}\\d{3}$`).test(operation.cfopInternal)) issues.push(`CFOP dentro do estado deve ter 4 dígitos e começar com ${inside}.`)
  if (!new RegExp(`^${outside}\\d{3}$`).test(operation.cfopInterstate)) issues.push(`CFOP para outros estados deve ter 4 dígitos e começar com ${outside}.`)
  if (!/^\d{2,3}$/.test(operation.icmsCode)) issues.push('Informe o CSOSN (3 dígitos) ou o CST do ICMS (2 dígitos).')
  if (operation.additionalInfo.length > 1000) issues.push('Use até 1.000 caracteres nas informações complementares.')
  return issues
}
const searchName = (value: string) => value.trim().toLocaleLowerCase('pt-BR')

export const invoiceStatuses = {
  pendente: { label: 'Pendente', tone: 'amber' },
  autorizada: { label: 'Autorizada', tone: 'green' },
  rejeitada: { label: 'Rejeitada', tone: 'red' },
  cancelada: { label: 'Cancelada', tone: 'neutral' },
} as const
export type InvoiceStatus = keyof typeof invoiceStatuses

export interface InvoiceItem {
  sku: string
  name: string
  variant?: string
  ncm: string
  cest: string
  gtin: string
  origin: ProductOrigin
  cfop: string
  unit: string
  quantity: number
  unitPrice: number
}

export interface InvoiceEvent { type: 'gerada' | 'autorizada' | 'rejeitada' | 'cancelada' | 'correcao'; date: string; message: string }

/**
 * Carta de correção eletrônica (CC-e). Cada nova carta substitui a anterior, por isso o texto deve trazer todas as
 * correções. Não pode alterar valores, impostos, quantidades, destinatário/emitente nem a data de emissão.
 */
export interface InvoiceCorrection {
  /** Sequência do evento na nota (1 a 20). */
  sequence: number
  text: string
  date: string
  protocol: string
}

export interface Invoice {
  id: string
  number: number
  series: number
  orderId: string
  environment: FiscalSettings['environment']
  createdAt: string
  status: InvoiceStatus
  operation: string
  operationId?: string
  customer: { name: string; document: string; email: string; address: string; uf: string }
  items: InvoiceItem[]
  shipping: number
  discount: number
  total: number
  accessKey?: string
  protocol?: string
  authorizedAt?: string
  cancelReason?: string
  corrections?: InvoiceCorrection[]
  events: InvoiceEvent[]
}

/**
 * Inutilização de numeração: comunica à SEFAZ que números da série não serão usados (falha, salto ou rejeição
 * definitiva), evitando lacunas sem justificativa. Não vale para números já usados por notas.
 */
export interface Invalidation {
  id: string
  series: number
  from: number
  to: number
  reason: string
  environment: FiscalSettings['environment']
  createdAt: string
  protocol: string
}

export const formatInvoiceNumber = (number: number) => String(number).padStart(6, '0')

/** UF de destino a partir do fim do endereço (“… · Cidade – UF”). */
export const addressUf = (address: string) => /([A-Z]{2})\s*$/.exec(address)?.[1] ?? ''

/** Emitente montado das Informações da loja. */
export function readEmitter() {
  try {
    const profile = readPreferences(storeProfile)
    return {
      legalName: String(profile.legalName || profile.name || ''), cnpj: onlyDigits(String(profile.companyDocument ?? '')),
      uf: String(profile.state ?? ''), city: String(profile.city ?? ''), registration: String(profile.registration ?? ''),
    }
  } catch {
    return { legalName: '', cnpj: '', uf: '', city: '', registration: '' }
  }
}

export function emitterIssues(settings: FiscalSettings) {
  const emitter = readEmitter()
  const issues: string[] = []
  if (emitter.registration !== 'pj' || !emitter.legalName) issues.push('Cadastro como pessoa jurídica com razão social (Informações da loja)')
  if (!isCnpj(emitter.cnpj)) issues.push('CNPJ válido do emitente (Informações da loja)')
  if (!ufCodes[emitter.uf]) issues.push('Estado de origem (Informações da loja)')
  if (!settings.stateRegistration.trim()) issues.push('Inscrição estadual (Configurações › Notas fiscais)')
  return issues
}

/** Itens da nota a partir do pedido e do catálogo atual, com as pendências que impedem gerar a nota. */
export function invoiceDraft(order: Order, products: Product[], settings: FiscalSettings, operationId?: string) {
  const operation = operationOf(settings, operationId)
  const emitterUf = readEmitter().uf
  const uf = addressUf(order.address)
  const issues: { item: string; productId?: string; problems: string[] }[] = []
  const items: InvoiceItem[] = order.items.map((line) => {
    const sku = line.sku.toLowerCase()
    const product = products.find((item) => item.sku.toLowerCase() === sku || item.variants?.some((variant) => variant.sku.toLowerCase() === sku))
    const variant = product?.variants?.find((item) => item.sku.toLowerCase() === sku)
    const problems = product ? fiscalIssues(product, variant) : ['Produto não encontrado no catálogo pelo SKU']
    if (problems.length) issues.push({ item: line.variant ? `${line.name} (${line.variant})` : line.name, productId: product?.id, problems })
    return {
      sku: line.sku, name: line.name, ...(line.variant && { variant: line.variant }),
      ncm: product?.fiscal?.ncm ?? '', cest: product?.fiscal?.cest ?? '', gtin: (variant ? variant.gtin : product?.fiscal?.gtin) ?? '',
      origin: product?.fiscal?.origin ?? '0', cfop: uf && uf === emitterUf ? operation.cfopInternal : operation.cfopInterstate,
      unit: product?.fiscal?.taxUnit || product?.unit || 'UN', quantity: line.quantity, unitPrice: line.unitPrice,
    }
  })
  return { items, issues, uf, operation }
}

const settingsKey = 'rarissimo-shop:fiscal-settings:v1'
const invoicesKey = 'rarissimo-shop:invoices:v1'
const invalidationsKey = 'rarissimo-shop:invoice-invalidations:v1'

// Notas de exemplo sem CPF/CNPJ para não usar documentos que possam pertencer a pessoas reais.
const sampleItem = (sku: string, name: string, ncm: string, unitPrice: number, quantity = 1, cfop = '6102'): InvoiceItem =>
  ({ sku, name, ncm, cest: '', gtin: '', origin: '0', cfop, unit: 'UN', quantity, unitPrice })
const sampleInvoices: Invoice[] = [
  { id: 'nf-1045', number: 3, series: 1, orderId: '1045', environment: 'homologacao', createdAt: '2026-12-01T15:02:00-03:00', status: 'autorizada', operation: 'Venda de mercadoria',
    customer: { name: 'Lucas Ferreira', document: '', email: 'lucas@example.com', address: 'Rua Ilustrativa, 380 · São Paulo – SP', uf: 'SP' },
    items: [sampleItem('RSH-EL-006', 'Carregador portátil Mini', '85076000', 11990)], shipping: 1590, discount: 0, total: 13580,
    accessKey: '', protocol: '', authorizedAt: '2026-12-01T15:03:00-03:00', events: [{ type: 'autorizada', date: '2026-12-01T15:03:00-03:00', message: 'Autorizado o uso da NF-e (exemplo).' }] },
  { id: 'nf-1046', number: 4, series: 1, orderId: '1046', environment: 'homologacao', createdAt: '2026-12-01T17:10:00-03:00', status: 'autorizada', operation: 'Venda de mercadoria',
    customer: { name: 'Beatriz Rocha', document: '', email: 'beatriz@example.com', address: 'Rua Demonstração, 45 · Londrina – PR', uf: 'PR' },
    items: [sampleItem('RSH-DC-004', 'Luminária de mesa Halo', '94052100', 8990)], shipping: 1290, discount: 0, total: 10280,
    accessKey: '', protocol: '', authorizedAt: '2026-12-01T17:11:00-03:00', events: [{ type: 'autorizada', date: '2026-12-01T17:11:00-03:00', message: 'Autorizado o uso da NF-e (exemplo).' }] },
  { id: 'nf-1047', number: 5, series: 1, orderId: '1047', environment: 'homologacao', createdAt: '2026-12-02T09:00:00-03:00', status: 'pendente', operation: 'Venda de mercadoria',
    customer: { name: 'Rafael Martins', document: '', email: 'rafael@example.com', address: 'Av. Modelo, 250 · Curitiba – PR', uf: 'PR' },
    items: [sampleItem('RSH-EL-002', 'Hub USB-C Compacto', '84718000', 12990), sampleItem('RSH-CS-003', 'Organizador modular de cabos', '39269090', 2990, 2)],
    shipping: 1890, discount: 1000, total: 19860, events: [{ type: 'gerada', date: '2026-12-02T09:00:00-03:00', message: 'Nota gerada a partir do pedido (exemplo).' }] },
]

function isInvoice(value: unknown): value is Invoice {
  if (typeof value !== 'object' || value === null) return false
  const invoice = value as Partial<Invoice>
  return typeof invoice.id === 'string' && typeof invoice.orderId === 'string' && Number.isSafeInteger(invoice.number)
    && typeof invoice.status === 'string' && Object.hasOwn(invoiceStatuses, invoice.status)
    && Array.isArray(invoice.items) && Array.isArray(invoice.events) && typeof invoice.customer === 'object' && invoice.customer !== null
}

function writeInvoices(invoices: Invoice[]) {
  localStorage.setItem(invoicesKey, JSON.stringify(invoices))
  notify()
  return invoices
}

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

function isOperation(value: unknown): value is FiscalOperation {
  if (typeof value !== 'object' || value === null) return false
  const item = value as FiscalOperation
  return typeof item.id === 'string' && typeof item.name === 'string' && Object.hasOwn(operationPurposes, item.purpose)
    && (item.direction === 'saida' || item.direction === 'entrada') && typeof item.cfopInternal === 'string' && typeof item.cfopInterstate === 'string'
    && typeof item.icmsCode === 'string' && typeof item.active === 'boolean'
}

/** Maior número da série já ocupado por nota ou inutilização. */
export function lastUsedNumber(series: number, invoices = invoiceStore.read(), invalidations = invalidationStore.read()) {
  return Math.max(0, ...invoices.filter((item) => item.series === series).map((item) => item.number),
    ...invalidations.filter((item) => item.series === series).map((item) => item.to))
}

export const fiscalSettingsStore = {
  read(): FiscalSettings {
    const raw = localStorage.getItem(settingsKey)
    if (raw === null) return defaultFiscalSettings
    const stored: unknown = JSON.parse(raw)
    if (typeof stored !== 'object' || stored === null) throw new Error('Configurações fiscais inválidas.')
    const { operation, cfopInternal, cfopInterstate, icmsCode, ...rest } = stored as Partial<FiscalSettings> & Record<string, unknown>
    let operations = Array.isArray(rest.operations) && rest.operations.length && rest.operations.every(isOperation) ? rest.operations : defaultOperations
    // Versão anterior: uma natureza única com CFOP e CSOSN nas configurações gerais.
    if (!Array.isArray(rest.operations) && typeof operation === 'string') {
      operations = defaultOperations.map((item) => item.id === 'venda' ? {
        ...item, name: operation || item.name, cfopInternal: String(cfopInternal ?? item.cfopInternal),
        cfopInterstate: String(cfopInterstate ?? item.cfopInterstate), icmsCode: String(icmsCode ?? item.icmsCode),
      } : item)
    }
    const defaultOperationId = operations.some((item) => item.id === rest.defaultOperationId && item.active && item.direction === 'saida')
      ? String(rest.defaultOperationId) : operations.find((item) => item.active && item.direction === 'saida')?.id ?? operations[0].id
    return { ...defaultFiscalSettings, ...rest, operations, defaultOperationId }
  },
  save(settings: FiscalSettings) {
    if (!Number.isSafeInteger(settings.series) || settings.series < 0 || settings.series > 999) throw new Error('A série deve ser um número de 0 a 999.')
    if (!Number.isSafeInteger(settings.nextNumber) || settings.nextNumber < 1 || settings.nextNumber > 999_999_999) throw new Error('O próximo número deve estar entre 1 e 999.999.999.')
    for (const operation of settings.operations) {
      const issues = operationIssues(operation, settings.operations)
      if (issues.length) throw new Error(`${operation.name || 'Natureza sem nome'}: ${issues[0]}`)
    }
    const fallback = settings.operations.find((item) => item.id === settings.defaultOperationId)
    if (!fallback?.active || fallback.direction !== 'saida') throw new Error('A natureza padrão deve ser de saída e estar ativa.')
    const used = lastUsedNumber(settings.series)
    if (settings.nextNumber <= used) throw new Error(`A série ${settings.series} já usou até o número ${used}. Informe um número maior.`)
    localStorage.setItem(settingsKey, JSON.stringify(settings))
    notify()
  },
  /** Cria ou atualiza uma natureza de operação. */
  saveOperation(operation: FiscalOperation) {
    const settings = fiscalSettingsStore.read()
    const clean = { ...operation, name: operation.name.trim(), additionalInfo: operation.additionalInfo.trim() }
    const issues = operationIssues(clean, settings.operations)
    if (issues.length) throw new Error(issues[0])
    if (clean.id === settings.defaultOperationId && (!clean.active || clean.direction !== 'saida')) {
      throw new Error('Esta é a natureza padrão dos pedidos. Escolha outra como padrão antes de desativá-la ou mudar para entrada.')
    }
    const exists = settings.operations.some((item) => item.id === clean.id)
    const operations = exists ? settings.operations.map((item) => item.id === clean.id ? clean : item) : [...settings.operations, clean]
    fiscalSettingsStore.save({ ...settings, operations })
    return clean
  },
  setDefaultOperation(id: string) {
    const settings = fiscalSettingsStore.read()
    fiscalSettingsStore.save({ ...settings, defaultOperationId: id })
  },
  /** Remove a natureza que nunca foi usada; as já usadas em notas só podem ser desativadas. */
  removeOperation(id: string) {
    const settings = fiscalSettingsStore.read()
    if (id === settings.defaultOperationId) throw new Error('Escolha outra natureza padrão antes de excluir esta.')
    if (invoiceStore.read().some((invoice) => invoice.operationId === id)) throw new Error('Esta natureza já foi usada em notas. Desative-a em vez de excluir.')
    fiscalSettingsStore.save({ ...settings, operations: settings.operations.filter((item) => item.id !== id) })
  },
}

export function useFiscalSettings() {
  const read = () => { try { return { settings: fiscalSettingsStore.read(), unavailable: false } } catch { return { settings: defaultFiscalSettings, unavailable: true } } }
  const [state, setState] = useState(read)
  useEffect(() => {
    const refresh = () => setState(read())
    const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === settingsKey) refresh() }
    listeners.add(refresh)
    window.addEventListener('storage', onStorage)
    return () => { listeners.delete(refresh); window.removeEventListener('storage', onStorage) }
  }, [])
  return state
}

function isInvalidation(value: unknown): value is Invalidation {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Invalidation
  return typeof item.id === 'string' && Number.isSafeInteger(item.series) && Number.isSafeInteger(item.from) && Number.isSafeInteger(item.to)
    && typeof item.reason === 'string' && typeof item.createdAt === 'string'
}

/** Números da série abaixo do último usado que não têm nota nem inutilização, agrupados em faixas. */
export function numberingGaps(series: number, invoices: Invoice[], invalidations: Invalidation[]) {
  const taken = new Set(invoices.filter((item) => item.series === series).map((item) => item.number))
  const ranges = invalidations.filter((item) => item.series === series)
  const last = Math.max(0, ...taken)
  const gaps: { from: number; to: number }[] = []
  for (let number = 1; number < last; number++) {
    if (taken.has(number) || ranges.some((item) => number >= item.from && number <= item.to)) continue
    const previous = gaps.at(-1)
    if (previous && previous.to === number - 1) previous.to = number
    else gaps.push({ from: number, to: number })
  }
  return gaps
}

// Adaptador local. A API envia o pedido de inutilização à SEFAZ (assinado com o certificado) e guarda o protocolo.
export const invalidationStore = {
  read(): Invalidation[] {
    const raw = localStorage.getItem(invalidationsKey)
    if (raw === null) return []
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isInvalidation)) throw new Error('As inutilizações locais estão indisponíveis.')
    return stored
  },
  create(input: { series: number; from: number; to: number; reason: string }): Invalidation {
    const { series, from, to } = input
    const reason = input.reason.trim()
    if (!Number.isSafeInteger(series) || series < 0 || series > 999) throw new Error('A série deve ser um número de 0 a 999.')
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 1 || to > 999_999_999) throw new Error('Informe números entre 1 e 999.999.999.')
    if (to < from) throw new Error('O número final deve ser igual ou maior que o inicial.')
    if (to - from >= 10_000) throw new Error('Inutilize no máximo 10.000 números por vez.')
    if (reason.length < 15 || reason.length > 255) throw new Error('A justificativa deve ter de 15 a 255 caracteres.')
    const invoices = invoiceStore.read()
    const used = invoices.find((item) => item.series === series && item.number >= from && item.number <= to)
    if (used) throw new Error(`O número ${used.number} já pertence a uma nota (pedido #${used.orderId}). Inutilize apenas números sem nota.`)
    const list = invalidationStore.read()
    const overlap = list.find((item) => item.series === series && from <= item.to && to >= item.from)
    if (overlap) throw new Error(`A faixa ${overlap.from}–${overlap.to} da série ${series} já foi inutilizada.`)
    const settings = fiscalSettingsStore.read()
    const now = new Date()
    const saved: Invalidation = { id: crypto.randomUUID(), series, from, to, reason, environment: settings.environment, createdAt: now.toISOString(), protocol: `DEMO${now.getTime()}` }
    localStorage.setItem(invalidationsKey, JSON.stringify([saved, ...list]))
    // Faixa que alcança o próximo número: a numeração segue depois dela.
    if (series === settings.series && to >= settings.nextNumber) localStorage.setItem(settingsKey, JSON.stringify({ ...settings, nextNumber: to + 1 }))
    notify()
    return saved
  },
}

export function useInvalidations() {
  const read = () => { try { return { invalidations: invalidationStore.read(), unavailable: false } } catch { return { invalidations: [] as Invalidation[], unavailable: true } } }
  const [state, setState] = useState(read)
  useEffect(() => {
    const refresh = () => setState(read())
    const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === invalidationsKey) refresh() }
    listeners.add(refresh)
    window.addEventListener('storage', onStorage)
    return () => { listeners.delete(refresh); window.removeEventListener('storage', onStorage) }
  }, [])
  return state
}

// Adaptador local. A API deverá numerar de forma atômica, transmitir, consultar recibo e registrar eventos.
export const invoiceStore = {
  read(): Invoice[] {
    const raw = localStorage.getItem(invoicesKey)
    if (raw === null) return sampleInvoices
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isInvoice)) throw new Error('As notas fiscais locais estão indisponíveis.')
    return stored
  },
  /** Gera a nota pendente do pedido, reservando o próximo número da série. Uma nota não cancelada por pedido. */
  create(order: Order, products: Product[], document: string, operationId?: string): Invoice {
    const settings = fiscalSettingsStore.read()
    const invoices = invoiceStore.read()
    if (invoices.some((invoice) => invoice.orderId === order.id && invoice.status !== 'cancelada')) throw new Error('Este pedido já tem nota fiscal.')
    if (order.paymentStatus !== 'Pago' || order.status === 'cancelado') throw new Error('Gere a nota apenas para pedidos pagos e não cancelados.')
    const digits = onlyDigits(document)
    if (!isCpf(digits) && !isCnpj(digits)) throw new Error('Informe um CPF ou CNPJ válido do destinatário.')
    const emitter = emitterIssues(settings)
    if (emitter.length) throw new Error(`Complete os dados do emitente: ${emitter.join('; ')}.`)
    const { items, issues, uf, operation } = invoiceDraft(order, products, settings, operationId)
    if (!operation.active || operation.direction !== 'saida') throw new Error('Escolha uma natureza de saída ativa.')
    if (issues.length) throw new Error('Há produtos sem dados fiscais completos. Corrija o cadastro antes de gerar a nota.')
    if (!ufCodes[uf]) throw new Error('Não foi possível identificar a UF do endereço de entrega.')
    const number = Math.max(settings.nextNumber, lastUsedNumber(settings.series, invoices) + 1)
    const now = new Date().toISOString()
    const invoice: Invoice = {
      id: crypto.randomUUID(), number, series: settings.series, orderId: order.id, environment: settings.environment, createdAt: now, status: 'pendente',
      operation: operation.name, operationId: operation.id, customer: { name: order.customer, document: digits, email: order.email, address: order.address, uf },
      items, shipping: order.shipping, discount: order.discount, total: orderTotals(order).total,
      events: [{ type: 'gerada', date: now, message: `Nota gerada a partir do pedido #${order.id}.` }],
    }
    writeInvoices([invoice, ...invoices])
    localStorage.setItem(settingsKey, JSON.stringify({ ...settings, nextNumber: number + 1 }))
    return invoice
  },
  /** Emissão simulada: monta a chave de acesso, marca como autorizada e vincula a chave às saídas de estoque do pedido. */
  authorize(id: string): Invoice {
    const invoices = invoiceStore.read()
    const invoice = invoices.find((item) => item.id === id)
    if (!invoice) throw new Error('A nota não está mais disponível.')
    if (invoice.status !== 'pendente' && invoice.status !== 'rejeitada') throw new Error('Somente notas pendentes ou rejeitadas podem ser emitidas.')
    const certificate = certificateStatus(certificateStore.read())
    if (certificate.state === 'ausente' || certificate.state === 'vencido') throw new Error(`${certificate.message} Envie um certificado A1 válido em Configurações › Notas fiscais › Certificado digital.`)
    const emitter = readEmitter()
    const date = new Date()
    const key = accessKey({ uf: emitter.uf, date, cnpj: emitter.cnpj, series: invoice.series, number: invoice.number, code: Math.floor(Math.random() * 99_999_999) })
    const updated: Invoice = {
      ...invoice, status: 'autorizada', accessKey: key, protocol: `DEMO${date.getTime()}`, authorizedAt: date.toISOString(),
      events: [...invoice.events, { type: 'autorizada', date: date.toISOString(), message: 'Autorização simulada no navegador. Sem validade fiscal.' }],
    }
    writeInvoices(invoices.map((item) => item.id === id ? updated : item))
    // As saídas de estoque do pedido recebem a chave da nota, sem alterar quantidades.
    try {
      const movements = stockMovements.read()
      if (movements.some((item) => item.orderId === invoice.orderId)) {
        stockMovements.write(movements.map((item) => item.orderId === invoice.orderId && item.origin === 'venda' ? { ...item, invoiceKey: key } : item))
        notifyStockMovements()
      }
    } catch {
      // O histórico de estoque indisponível não impede a autorização; a chave continua na nota.
    }
    return updated
  },
  /** Cancelamento: nota autorizada, até 24 horas após a autorização, com justificativa de 15 a 255 caracteres. */
  cancel(id: string, reason: string): Invoice {
    const invoices = invoiceStore.read()
    const invoice = invoices.find((item) => item.id === id)
    if (!invoice) throw new Error('A nota não está mais disponível.')
    if (invoice.status !== 'autorizada') throw new Error('Somente notas autorizadas podem ser canceladas.')
    if (invoice.authorizedAt && Date.now() - Date.parse(invoice.authorizedAt) > 24 * 60 * 60 * 1000) {
      throw new Error('O prazo de cancelamento de 24 horas terminou. Avalie a emissão de nota de devolução com a contabilidade.')
    }
    const text = reason.trim()
    if (text.length < 15 || text.length > 255) throw new Error('A justificativa deve ter de 15 a 255 caracteres.')
    const now = new Date().toISOString()
    const updated: Invoice = { ...invoice, status: 'cancelada', cancelReason: text, events: [...invoice.events, { type: 'cancelada', date: now, message: `Cancelamento simulado: ${text}` }] }
    writeInvoices(invoices.map((item) => item.id === id ? updated : item))
    return updated
  },
  /** Carta de correção (simulada): nota autorizada, texto de 15 a 1.000 caracteres, até 20 cartas por nota. */
  correct(id: string, text: string): Invoice {
    const invoices = invoiceStore.read()
    const invoice = invoices.find((item) => item.id === id)
    if (!invoice) throw new Error('A nota não está mais disponível.')
    if (invoice.status !== 'autorizada') throw new Error('Somente notas autorizadas recebem carta de correção.')
    const clean = text.trim().replace(/\s+/g, ' ')
    if (clean.length < 15 || clean.length > 1000) throw new Error('A correção deve ter de 15 a 1.000 caracteres.')
    const corrections = invoice.corrections ?? []
    if (corrections.length >= 20) throw new Error('A nota já tem 20 cartas de correção, o limite da SEFAZ.')
    const now = new Date()
    const correction: InvoiceCorrection = { sequence: corrections.length + 1, text: clean, date: now.toISOString(), protocol: `DEMO${now.getTime()}` }
    const updated: Invoice = {
      ...invoice, corrections: [...corrections, correction],
      events: [...invoice.events, { type: 'correcao', date: correction.date, message: `Carta de correção nº ${correction.sequence} registrada (simulação).` }],
    }
    writeInvoices(invoices.map((item) => item.id === id ? updated : item))
    return updated
  },
}

function readState() {
  try {
    return { invoices: invoiceStore.read(), unavailable: false }
  } catch {
    return { invoices: [] as Invoice[], unavailable: true }
  }
}

export function useInvoices() {
  const [state, setState] = useState(readState)
  useEffect(() => {
    const refresh = () => setState(readState())
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === invoicesKey) refresh()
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
