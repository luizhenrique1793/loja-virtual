import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useCatalog } from './products'
import type { Product, ProductVariant } from './catalog'
import { availableStock, findVariant, hasVariants, lineKey, parseLineKey } from './variants'

export const storefrontName = 'Loja Teste'
export const storefrontPath = '/loja-teste'
export const storefrontCheckout = '/checkout-demo?origem=vitrine'

export interface CartItem {
  /** Identifica a linha: `produto` ou `produto::variação`. */
  key: string
  product: Product
  variant?: ProductVariant
  /** Preço unitário atual: da variação, quando houver. */
  price: number
  /** Saldo disponível para esta linha. */
  stock: number
  quantity: number
}

interface StorefrontCart {
  items: CartItem[]
  count: number
  error: string
  /** `key` vem de `lineKey(produto, variação)`. */
  setQuantity: (key: string, quantity: number) => boolean
  clear: () => boolean
}

type Quantities = [string, number][]
const key = 'loja-teste:cart:v1'
const Context = createContext<StorefrontCart | null>(null)

function read(): Quantities {
  const raw = localStorage.getItem(key)
  if (raw === null) return []
  const data: unknown = JSON.parse(raw)
  if (!Array.isArray(data) || !data.every((item) => Array.isArray(item) && typeof item[0] === 'string'
    && Number.isInteger(item[1]) && item[1] > 0 && item[1] <= 99)) throw new Error('Sacola inválida.')
  return [...new Map<string, number>(data)]
}

export function StorefrontCartProvider({ children }: { children: ReactNode }) {
  const { products } = useCatalog()
  const [state, setState] = useState(() => {
    try { return { quantities: read(), error: '' } }
    catch { return { quantities: [] as Quantities, error: 'Não foi possível ler a sacola neste navegador.' } }
  })

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== key && event.key !== null) return
      try { setState({ quantities: read(), error: '' }) }
      catch { setState((current) => ({ ...current, error: 'Não foi possível atualizar a sacola neste navegador.' })) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function available(quantities: Quantities): CartItem[] {
    // Linhas sem variação de produtos que passaram a ter variações (e vice-versa) são descartadas.
    return quantities.flatMap(([key, quantity]) => {
      const { productId, variantId } = parseLineKey(key)
      const product = products.find((item) => item.id === productId && item.status === 'ativo')
      if (!product || hasVariants(product) !== Boolean(variantId)) return []
      const stock = availableStock(product, variantId)
      const variant = findVariant(product, variantId)
      return stock > 0 ? [{ key: lineKey(productId, variantId), product, variant, price: variant?.price ?? product.price, stock, quantity: Math.min(quantity, stock) }] : []
    })
  }

  function save(quantities: Quantities) {
    try {
      localStorage.setItem(key, JSON.stringify(quantities))
      setState({ quantities, error: '' })
      return true
    } catch {
      setState((current) => ({ ...current, error: 'Não foi possível salvar a sacola neste navegador.' }))
      return false
    }
  }

  function setQuantity(key: string, quantity: number) {
    const { productId, variantId } = parseLineKey(key)
    const product = products.find((item) => item.id === productId && item.status === 'ativo')
    const nextQuantity = Math.max(0, Math.min(quantity, product ? availableStock(product, variantId) : 0, 99))
    let latest: Quantities
    try {
      latest = read()
    } catch {
      setState((current) => ({ ...current, error: 'Não foi possível atualizar a sacola neste navegador.' }))
      return false
    }
    const next = new Map(available(latest).map((item) => [item.key, item.quantity]))
    if (nextQuantity) next.set(key, nextQuantity)
    else next.delete(key)
    return save([...next])
  }

  const items = available(state.quantities)
  return <Context.Provider value={{ items, count: items.reduce((total, item) => total + item.quantity, 0),
    error: state.error, setQuantity, clear: () => save([]) }}>{children}</Context.Provider>
}

export function useStorefrontCart() {
  const cart = useContext(Context)
  if (!cart) throw new Error('Sacola indisponível.')
  return cart
}
