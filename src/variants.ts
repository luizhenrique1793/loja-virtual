import type { Product, ProductVariant, VariantAxis } from './catalog'

// Regras de variações compartilhadas por cadastro, vitrine, sacola, checkout e estoque.
// Uma variação é uma combinação de valores dos atributos de variação (ex.: Cor × Tamanho).

export const variantLimits = { axes: 3, values: 20, combinations: 100, name: 40, value: 40 } as const

/** Nome do atributo usado para variações antigas, cadastradas apenas com nome. */
export const legacyAxisName = 'Opção'

export const hasVariants = (product: Product) => (product.variants?.length ?? 0) > 0
export const isVariantActive = (variant: ProductVariant) => variant.active !== false

/** Atributos de variação do produto. Variações antigas sem atributos viram um único atributo “Opção”. */
export function variantAxes(product: Product): VariantAxis[] {
  if (!hasVariants(product)) return []
  if (product.variantAxes?.length) return product.variantAxes
  return [{ name: legacyAxisName, values: product.variants!.map((variant) => variant.name) }]
}

export function variantOptions(product: Product, variant: ProductVariant): Record<string, string> {
  return variant.options ?? (product.variantAxes?.length ? {} : { [legacyAxisName]: variant.name })
}

export const optionsKey = (axes: VariantAxis[], options: Record<string, string>) =>
  axes.map((axis) => options[axis.name] ?? '').join('\u0001')

export const variantName = (axes: VariantAxis[], options: Record<string, string>) =>
  axes.map((axis) => options[axis.name]).join(' / ')

/** Todas as combinações dos valores, na ordem de cadastro dos atributos e valores. */
export function combinations(axes: VariantAxis[]): Record<string, string>[] {
  return axes.reduce<Record<string, string>[]>((result, axis) =>
    result.flatMap((options) => axis.values.map((value) => ({ ...options, [axis.name]: value }))), [{}])
}

/** Variações ativas, as únicas oferecidas na vitrine. */
export const sellableVariants = (product: Product) => (product.variants ?? []).filter(isVariantActive)

export function findVariant(product: Product, variantId?: string) {
  return variantId ? product.variants?.find((variant) => variant.id === variantId) : undefined
}

/** Saldo vendável: da variação escolhida, ou do produto quando não há variações. */
export function availableStock(product: Product, variantId?: string) {
  if (!hasVariants(product)) return variantId ? 0 : product.stock
  const variant = findVariant(product, variantId)
  return variant && isVariantActive(variant) ? variant.stock : 0
}

/** Menor e maior preço entre as variações ativas; sem variações, o preço do produto. */
export function priceRange(product: Product) {
  const prices = hasVariants(product) ? sellableVariants(product).map((variant) => variant.price) : [product.price]
  if (!prices.length) return { min: product.price, max: product.price }
  return { min: Math.min(...prices), max: Math.max(...prices) }
}

/** Produto com o saldo (e opcionalmente o custo) de uma variação atualizado; o saldo do produto é a soma das variações. */
export function withStock(product: Product, variantId: string | undefined, stock: number, cost: number | undefined): Product {
  if (!variantId) return { ...product, stock, cost }
  const variants = product.variants!.map((variant) => variant.id === variantId ? { ...variant, stock, cost } : variant)
  return { ...product, variants, stock: variants.reduce((sum, variant) => sum + variant.stock, 0) }
}

/** Chave da linha da sacola: `produto` ou `produto::variação`. */
export const lineKey = (productId: string, variantId?: string) => variantId ? `${productId}::${variantId}` : productId
export function parseLineKey(key: string) {
  const [productId, variantId] = key.split('::')
  return { productId, variantId: variantId || undefined }
}

/** SKUs do produto e de suas variações, em minúsculas. */
export const productSkus = (product: Product) => [product.sku, ...(product.variants ?? []).map((variant) => variant.sku)].map((sku) => sku.trim().toLowerCase())

/** GTINs informados no produto (sem variações) ou nas variações. */
export const productGtins = (product: Product) => (hasVariants(product)
  ? product.variants!.map((variant) => variant.gtin ?? '') : [product.fiscal?.gtin ?? '']).filter(Boolean)

/** Mensagem de erro ou vazio. `others` são os demais produtos do catálogo, para garantir SKU único na loja. */
export function validateVariants(product: Product, others: Product[]) {
  const taken = new Set(others.flatMap(productSkus))
  const own = productSkus(product)
  if (new Set(own).size !== own.length) return 'O SKU do produto e os SKUs das variações devem ser diferentes entre si.'
  const repeated = own.find((sku) => taken.has(sku))
  if (repeated) return `O SKU ${repeated.toUpperCase()} já está em uso em outro produto ou variação.`
  const gtins = productGtins(product)
  if (new Set(gtins).size !== gtins.length) return 'O GTIN/EAN do produto e os das variações devem ser diferentes entre si.'
  const usedGtin = gtins.find((gtin) => others.some((other) => productGtins(other).includes(gtin)))
  if (usedGtin) return `O GTIN/EAN ${usedGtin} já está em uso em outro produto ou variação.`
  if (!hasVariants(product)) return ''
  const axes = product.variantAxes ?? []
  if (!axes.length || axes.length > variantLimits.axes) return `Cadastre de 1 a ${variantLimits.axes} atributos de variação.`
  const names = axes.map((axis) => axis.name.trim().toLowerCase())
  if (names.some((name) => !name) || new Set(names).size !== names.length) return 'Dê um nome diferente para cada atributo de variação.'
  for (const axis of axes) {
    const values = axis.values.map((value) => value.trim().toLowerCase())
    if (!values.length || values.length > variantLimits.values) return `${axis.name}: informe de 1 a ${variantLimits.values} valores.`
    if (values.some((value) => !value) || new Set(values).size !== values.length) return `${axis.name}: os valores não podem se repetir.`
  }
  const variants = product.variants!
  if (variants.length > variantLimits.combinations) return `O produto pode ter até ${variantLimits.combinations} variações.`
  const keys = new Set<string>()
  for (const variant of variants) {
    const options = variant.options ?? {}
    if (axes.some((axis) => !axis.values.includes(options[axis.name] ?? ''))) return `A variação ${variant.name} não corresponde aos atributos. Gere as variações novamente.`
    const key = optionsKey(axes, options)
    if (keys.has(key)) return `A combinação ${variant.name} está repetida.`
    keys.add(key)
    if (!variant.sku.trim()) return `Informe o SKU da variação ${variant.name}.`
    if (!Number.isSafeInteger(variant.price) || variant.price < 0) return `Informe um preço válido para ${variant.name}.`
  }
  if (!variants.some(isVariantActive)) return 'Mantenha ao menos uma variação ativa ou remova as variações.'
  return ''
}
