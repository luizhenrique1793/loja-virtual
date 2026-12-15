import type { ProductFiscal } from './fiscal'
import { findVariant, hasVariants, validateVariants, withStock } from './variants'
import { averageCost, notifyStockMovements, resultingStock, stockMovements, validateMovement, type MovementInput, type MovementOrigin, type StockMovement } from './stock-store'

export const categories = ['Acessórios gamer', 'Eletrônicos', 'Casa e organização', 'Decoração'] as const
export const productStatuses = { ativo: 'Ativo', inativo: 'Inativo', rascunho: 'Rascunho' } as const

export type ProductStatus = keyof typeof productStatuses

export interface Product {
  id: string
  name: string
  sku: string
  category: string
  price: number
  stock: number
  /** Custo médio ponderado das entradas (ou corrigido em balanço), em centavos. */
  cost?: number
  status: ProductStatus
  unit: string
  brand: string
  description: string
  image: string
  shipping?: { weight: number; length: number; width: number; height: number }
  /** Atributos de variação e seus valores, na ordem exibida (ex.: Cor: Preto, Branco). */
  variantAxes?: VariantAxis[]
  /** Com variações, `stock` do produto é a soma dos saldos das variações e a venda exige escolher uma variação. */
  variants?: ProductVariant[]
  attributes?: Record<string, string>
  /** Dados para emissão de NF-e. Sem eles, o produto não pode ser faturado. */
  fiscal?: ProductFiscal
}

export interface VariantAxis {
  name: string
  values: string[]
}

export interface ProductVariant {
  id: string
  /** Valores unidos por “ / ”, na ordem dos atributos. */
  name: string
  /** SKU único em toda a loja, inclusive entre produtos. */
  sku: string
  price: number
  /** Saldo próprio da variação. Só muda por lançamento de estoque. */
  stock: number
  /** Custo médio ponderado desta variação, em centavos. */
  cost?: number
  /** `false` oculta da vitrine sem perder histórico. Ausente em dados antigos equivale a ativa. */
  active?: boolean
  /** Valor de cada atributo de variação. Ausente em dados antigos. */
  options?: Record<string, string>
  /** GTIN/EAN próprio da variação. Vazio equivale a “SEM GTIN”. */
  gtin?: string
}

export interface SaleLine {
  productId: string
  variantId?: string
  quantity: number
}

export const isLowStock = (product: Product) => product.stock <= 5

export function stockText(product: Product) {
  const unit = product.unit === 'KIT' ? (product.stock === 1 ? 'kit' : 'kits') : product.unit === 'PC' ? 'pç.' : 'un.'
  return `${product.stock} ${unit}`
}

const samples: Product[] = [
  { id: 'p01', name: 'Suporte Duo para controles', sku: 'RSH-GM-001', category: 'Acessórios gamer', price: 5990, cost: 1990, stock: 24, status: 'ativo', unit: 'UN', brand: 'Linha Demo', description: 'Suporte de mesa com espaço para dois controles.', image: '', fiscal: { origin: '0', ncm: '39269090', cest: '', gtin: '7890000001014', taxUnit: '' }, },
  { id: 'p02', name: 'Hub USB-C Compacto', sku: 'RSH-EL-002', category: 'Eletrônicos', price: 12990, cost: 5890, stock: 12, status: 'ativo', unit: 'UN', brand: 'Linha Demo', description: 'Hub compacto para conectar acessórios ao computador.', image: '', fiscal: { origin: '2', ncm: '84718000', cest: '', gtin: '7890000001021', taxUnit: '' }, },
  { id: 'p03', name: 'Organizador modular de cabos', sku: 'RSH-CS-003', category: 'Casa e organização', price: 2990, cost: 1150, stock: 4, status: 'ativo', unit: 'KIT', brand: '', description: 'Kit de organizadores para cabos de mesa.', image: '', fiscal: { origin: '0', ncm: '39269090', cest: '', gtin: '7890000001038', taxUnit: '' }, },
  { id: 'p04', name: 'Luminária de mesa Halo', sku: 'RSH-DC-004', category: 'Decoração', price: 8990, cost: 3790, stock: 8, status: 'ativo', unit: 'UN', brand: '', description: 'Luminária decorativa de mesa.', image: '', fiscal: { origin: '0', ncm: '94052100', cest: '', gtin: '7890000001045', taxUnit: '' }, },
  { id: 'p05', name: 'Base vertical para console', sku: 'RSH-GM-005', category: 'Acessórios gamer', price: 7490, cost: 2890, stock: 0, status: 'inativo', unit: 'UN', brand: 'Linha Demo', description: 'Base vertical com apoio antiderrapante.', image: '' },
  { id: 'p06', name: 'Carregador portátil Mini', sku: 'RSH-EL-006', category: 'Eletrônicos', price: 11990, cost: 6290, stock: 3, status: 'ativo', unit: 'UN', brand: '', description: 'Carregador portátil compacto para o dia a dia.', image: '', fiscal: { origin: '0', ncm: '85076000', cest: '', gtin: '', taxUnit: '' }, },
  { id: 'p07', name: 'Bandeja organizadora Grid', sku: 'RSH-CS-007', category: 'Casa e organização', price: 4590, cost: 1690, stock: 16, status: 'rascunho', unit: 'UN', brand: '', description: 'Bandeja com divisórias para objetos pequenos.', image: '' },
  {
    id: 'p09', name: 'Camiseta Linha Demo', sku: 'RSH-VT-009', category: 'Acessórios gamer', price: 7990, stock: 21, status: 'ativo', unit: 'UN', brand: 'Linha Demo',
    description: 'Camiseta de algodão com estampa da loja de demonstração.', image: '', fiscal: { origin: '0', ncm: '61091000', cest: '', gtin: '', taxUnit: '' }, 
    variantAxes: [{ name: 'Cor', values: ['Preto', 'Branco'] }, { name: 'Tamanho', values: ['P', 'M', 'G'] }],
    variants: [
      { id: 'p09-pp', name: 'Preto / P', sku: 'RSH-VT-009-PRETO-P', price: 7990, cost: 2690, stock: 4, active: true, options: { Cor: 'Preto', Tamanho: 'P' }, gtin: '7890000001915' },
      { id: 'p09-pm', name: 'Preto / M', sku: 'RSH-VT-009-PRETO-M', price: 7990, cost: 2690, stock: 8, active: true, options: { Cor: 'Preto', Tamanho: 'M' }, gtin: '7890000001922' },
      { id: 'p09-pg', name: 'Preto / G', sku: 'RSH-VT-009-PRETO-G', price: 8490, cost: 2690, stock: 0, active: true, options: { Cor: 'Preto', Tamanho: 'G' }, gtin: '7890000001939' },
      { id: 'p09-bp', name: 'Branco / P', sku: 'RSH-VT-009-BRANCO-P', price: 7990, cost: 2690, stock: 2, active: true, options: { Cor: 'Branco', Tamanho: 'P' }, gtin: '7890000001946' },
      { id: 'p09-bm', name: 'Branco / M', sku: 'RSH-VT-009-BRANCO-M', price: 7990, cost: 2690, stock: 7, active: true, options: { Cor: 'Branco', Tamanho: 'M' }, gtin: '7890000001953' },
      { id: 'p09-bg', name: 'Branco / G', sku: 'RSH-VT-009-BRANCO-G', price: 8490, cost: 2690, stock: 0, active: false, options: { Cor: 'Branco', Tamanho: 'G' }, gtin: '7890000001960' },
    ],
  },
  { id: 'p08', name: 'Vaso geométrico Aurora', sku: 'RSH-DC-008', category: 'Decoração', price: 3990, cost: 1390, stock: 0, status: 'inativo', unit: 'UN', brand: '', description: 'Vaso decorativo com acabamento fosco.', image: '' },
]

const catalogKey = 'rarissimo-shop:catalog:v1'
export const maxStock = 99_999_999

function writeCatalog(products: Product[]) {
  localStorage.setItem(catalogKey, JSON.stringify(products))
  return products
}

function isProduct(value: unknown): value is Product {
  if (typeof value !== 'object' || value === null) return false
  const product = value as Partial<Product>
  return [product.id, product.name, product.sku, product.unit, product.brand, product.description, product.image]
    .every((field) => typeof field === 'string')
    && typeof product.category === 'string' && product.category.length > 0
    && typeof product.status === 'string' && Object.hasOwn(productStatuses, product.status)
    && typeof product.price === 'number' && Number.isSafeInteger(product.price) && product.price >= 0
    && typeof product.stock === 'number' && Number.isSafeInteger(product.stock) && product.stock >= 0
    && (product.cost === undefined || (typeof product.cost === 'number' && Number.isSafeInteger(product.cost) && product.cost >= 0))
    && (product.variants === undefined || (Array.isArray(product.variants) && product.variants.every(isVariant)))
    && (product.variantAxes === undefined || (Array.isArray(product.variantAxes) && product.variantAxes.every(isAxis)))
    && (product.fiscal === undefined || isFiscal(product.fiscal))
    && (product.attributes === undefined || (typeof product.attributes === 'object' && product.attributes !== null
      && !Array.isArray(product.attributes) && Object.values(product.attributes).every((value) => typeof value === 'string')))
}

function movement(product: Product, input: MovementInput, previousStock: number, origin: MovementOrigin, orderId?: string): StockMovement {
  const variant = findVariant(product, input.variantId)
  const label = variant ? `${product.name} (${variant.name})` : product.name
  const stock = resultingStock(input.type, previousStock, input.quantity)
  if (stock === null) throw new Error(`A saída deixaria o estoque de ${label} negativo. Saldo atual: ${previousStock}.`)
  if (stock > maxStock) throw new Error('O saldo resultante ultrapassa o limite de estoque.')
  return {
    id: crypto.randomUUID(), productId: product.id, productName: product.name, productSku: variant?.sku ?? product.sku,
    ...(variant && { variantId: variant.id, variantName: variant.name }),
    type: input.type, quantity: input.quantity, previousStock, resultingStock: stock,
    unitCost: input.unitCost, invoiceKey: input.invoiceKey, note: input.note.trim(), origin,
    ...(orderId && { orderId }), date: new Date().toISOString(),
  }
}

/** Saldo e custo do item movimentado: a variação, quando o produto tem variações, ou o próprio produto. */
function stockTarget(product: Product, variantId?: string) {
  if (hasVariants(product)) {
    if (!variantId) throw new Error(`Selecione a variação de ${product.name}.`)
    const variant = findVariant(product, variantId)
    if (!variant) throw new Error(`A variação escolhida de ${product.name} não está mais disponível.`)
    return { stock: variant.stock, cost: variant.cost, label: `${product.name} (${variant.name})` }
  }
  if (variantId) throw new Error(`A variação escolhida de ${product.name} não está mais disponível.`)
  return { stock: product.stock, cost: product.cost, label: product.name }
}

const isCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isTextRecord = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value)
  && Object.values(value).every((item) => typeof item === 'string')

function isVariant(value: unknown): value is ProductVariant {
  if (typeof value !== 'object' || value === null) return false
  const variant = value as Partial<ProductVariant>
  return [variant.id, variant.name, variant.sku].every((field) => typeof field === 'string')
    && isCount(variant.price) && isCount(variant.stock)
    && (variant.cost === undefined || isCount(variant.cost))
    && (variant.active === undefined || typeof variant.active === 'boolean')
    && (variant.options === undefined || isTextRecord(variant.options))
    && (variant.gtin === undefined || typeof variant.gtin === 'string')
}

const isFiscal = (value: unknown) => typeof value === 'object' && value !== null
  && ['origin', 'ncm', 'cest', 'gtin', 'taxUnit'].every((key) => typeof (value as Record<string, unknown>)[key] === 'string')

const isAxis = (value: unknown): value is VariantAxis => typeof value === 'object' && value !== null
  && typeof (value as VariantAxis).name === 'string' && Array.isArray((value as VariantAxis).values)
  && (value as VariantAxis).values.every((item) => typeof item === 'string')

/** Grava lançamentos (mais recente primeiro) e catálogo; se o catálogo falhar, o histórico volta ao estado anterior. */
function commit(products: Product[], entries: StockMovement[]) {
  const movementsRaw = stockMovements.raw()
  const history = stockMovements.read()
  stockMovements.write([...[...entries].reverse(), ...history])
  try {
    writeCatalog(products)
  } catch (cause) {
    stockMovements.restore(movementsRaw)
    throw cause
  }
  notifyStockMovements()
  return products
}

// Adaptador local. A API de catálogo deverá implementar leitura, criação e atualização.
export const catalog = {
  read(): Product[] {
    const raw = localStorage.getItem(catalogKey)
    if (raw === null) return samples
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isProduct)) throw new Error('O catálogo local está indisponível.')
    return stored
  },
  /**
   * Cadastra ou edita dados do produto. Em edições, saldos e custos são preservados: só mudam por lançamento.
   * Estoque inicial de produto novo ou de variação nova gera lançamento de entrada com origem `cadastro`.
   * Com variações, o saldo do produto é a soma dos saldos das variações.
   */
  save(product: Product, isNew: boolean): Product[] {
    const current = catalog.read()
    const existing = current.find(({ id }) => id === product.id)
    if (!isNew && !existing) throw new Error('O produto não está mais disponível.')
    if (isNew && existing) throw new Error('Já existe um produto com esse identificador.')
    const problem = validateVariants(product, current.filter(({ id }) => id !== product.id))
    if (problem) throw new Error(problem)
    const initial = (stock: number) => {
      if (!Number.isSafeInteger(stock) || stock < 0 || stock > maxStock) throw new Error('Informe um estoque inicial inteiro válido.')
    }
    const history = existing ? stockMovements.read() : []
    const removed = (existing?.variants ?? []).filter((saved) => !product.variants?.some((variant) => variant.id === saved.id))
    const locked = removed.find((saved) => saved.stock > 0 || history.some((entry) => entry.variantId === saved.id))
    if (locked) throw new Error(`A variação ${locked.name} tem saldo ou lançamentos de estoque. Desative-a em vez de removê-la.`)

    const pending: { variantId?: string; stock: number; cost?: number }[] = []
    let next: Product
    if (hasVariants(product)) {
      if (existing && !hasVariants(existing) && existing.stock > 0) {
        throw new Error('Zere o saldo do produto com uma saída ou balanço antes de cadastrar variações. Depois, lance o estoque em cada variação.')
      }
      const variants = product.variants!.map((variant) => {
        const saved = existing?.variants?.find(({ id }) => id === variant.id)
        if (saved) return { ...variant, stock: saved.stock, cost: saved.cost }
        initial(variant.stock)
        if (variant.stock > 0) pending.push({ variantId: variant.id, stock: variant.stock, cost: variant.cost })
        return { ...variant, stock: 0 }
      })
      next = { ...product, variants, stock: variants.reduce((sum, variant) => sum + variant.stock, 0), cost: existing?.cost }
    } else if (existing) {
      next = { ...product, variants: undefined, variantAxes: undefined, stock: hasVariants(existing) ? 0 : existing.stock, cost: existing.cost }
    } else {
      initial(product.stock)
      if (product.cost !== undefined && !isCount(product.cost)) throw new Error('Informe um preço de custo válido.')
      if (product.stock > 0) pending.push({ stock: product.stock, cost: product.cost })
      next = { ...product, stock: 0 }
    }

    const entries: StockMovement[] = []
    for (const item of pending) {
      const entry = movement(next, {
        productId: next.id, variantId: item.variantId, type: 'entrada', quantity: item.stock, unitCost: item.cost ?? null, invoiceKey: '', note: '',
      }, 0, 'cadastro')
      entries.push(entry)
      next = withStock(next, item.variantId, entry.resultingStock, item.cost)
    }
    const list = existing ? current.map((item) => item.id === next.id ? next : item) : [next, ...current]
    return entries.length ? commit(list, entries) : writeCatalog(list)
  },
  /** Registra um lançamento manual de entrada, saída ou balanço. `expectedStock` evita sobrescrever alterações de outra aba. */
  recordMovement(input: MovementInput, expectedStock: number): Product[] {
    const error = validateMovement(input, maxStock)
    if (error) throw new Error(error)
    const current = catalog.read()
    const product = current.find((item) => item.id === input.productId)
    if (!product) throw new Error('O produto não está mais disponível.')
    const target = stockTarget(product, input.variantId)
    if (target.stock !== expectedStock) throw new Error('O estoque mudou em outra aba. Feche e reabra o lançamento para ver o saldo atual.')
    const entry = movement(product, input, target.stock, 'manual')
    const cost = averageCost(input.type, target.stock, target.cost, input.quantity, input.unitCost)
    const updated = withStock(product, input.variantId, entry.resultingStock, cost)
    return commit(current.map((item) => item.id === product.id ? updated : item), [entry])
  },
  /** Saída de estoque de uma venda. Valida todos os itens antes de gravar. A chave da NF-e virá da emissão no backend. */
  recordSale(orderId: string, lines: SaleLine[], invoiceKey = ''): Product[] {
    let next = catalog.read()
    const entries: StockMovement[] = []
    for (const line of lines) {
      const product = next.find((item) => item.id === line.productId)
      if (!product) throw new Error('Um produto da sacola não está mais disponível.')
      const target = stockTarget(product, line.variantId)
      if (resultingStock('saida', target.stock, line.quantity) === null) throw new Error(`Estoque insuficiente para ${target.label}. Disponível: ${target.stock}.`)
      const entry = movement(product, {
        productId: product.id, variantId: line.variantId, type: 'saida', quantity: line.quantity, unitCost: target.cost ?? null, invoiceKey, note: '',
      }, target.stock, 'venda', orderId)
      entries.push(entry)
      next = next.map((item) => item.id === product.id ? withStock(product, line.variantId, entry.resultingStock, target.cost) : item)
    }
    return commit(next, entries)
  },
  /** Desfaz as saídas de um pedido que não chegou a ser concluído. Na API, use a mesma transação do pedido. */
  undoSale(orderId: string): Product[] {
    const entries = stockMovements.read()
    const sale = entries.filter((item) => item.origin === 'venda' && item.orderId === orderId)
    if (!sale.length) return catalog.read()
    const restored = catalog.read().map((product) => sale.filter((item) => item.productId === product.id).reduce((result, item) => {
      const variant = findVariant(result, item.variantId)
      return withStock(result, variant?.id, (variant?.stock ?? result.stock) + item.quantity, variant ? variant.cost : result.cost)
    }, product))
    const movementsRaw = stockMovements.raw()
    stockMovements.write(entries.filter((item) => !sale.includes(item)))
    try {
      writeCatalog(restored)
    } catch (cause) {
      stockMovements.restore(movementsRaw)
      throw cause
    }
    notifyStockMovements()
    return restored
  },
  subscribe(refresh: () => void) {
    function onStorage(event: StorageEvent) {
      if (event.key === catalogKey || event.key === null) refresh()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  },
}
