import { ArrowRight, Cable, Gamepad2, Layers3, Search, ShoppingBag, Tag, Zap } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link, Outlet, useLocation, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { type Product, type ProductVariant } from './catalog'
import { initialSelection, selectedVariant, variantDisplay, VariantPicker } from './storefront-variants'
import { availableStock, hasVariants, lineKey, priceRange, sellableVariants } from './variants'
import { useCategories } from './category-store'
import { useAttributes } from './product-attributes'
import { couponStatus, publicCouponPath, useCoupons } from './coupon-store'
import { couponDiscountLabel } from './coupons'
import { imageSource, useCatalog } from './products'
import { storefrontCheckout, storefrontName, storefrontPath, useStorefrontCart } from './storefront-cart'
import { defaultHome, httpsUrl, type ThemeHome } from './theme-home'
import { ThemeHtmlBlock, ThemeTemplate } from './theme-html'
import { contrastText, resolveTheme, type StoreTheme } from './theme-store'
import { money, Notice, searchKey } from './ui'
import { trackEvent } from './marketing-store'
import { AccountShortcut, trackingPath } from './customer-account'
import './storefront.css'

const categoryIcons: Record<string, typeof Cable> = { 'Acessórios gamer': Gamepad2, 'Eletrônicos': Zap, 'Casa e organização': Layers3, 'Decoração': Tag }
const productIcons: Record<string, typeof Cable> = { 'RSH-CS-003': Cable }

export const storefrontCategoryPath = (category: Product['category']) => `${storefrontPath}/categoria/${encodeURIComponent(category)}`
export const storefrontProductPath = (id: string) => `${storefrontPath}/produto/${encodeURIComponent(id)}`

export function storefrontStyle(theme: StoreTheme): CSSProperties {
  return {
    '--checkout-accent': theme.accent, '--checkout-on-accent': contrastText(theme.accent),
    '--checkout-bg': theme.background, '--checkout-on-bg': contrastText(theme.background),
    '--checkout-corner': theme.corners === 'soft' ? '16px' : '4px',
  } as CSSProperties
}

export function withTheme(path: string, search: URLSearchParams) {
  const [pathname, query] = path.split('?')
  const params = new URLSearchParams(query)
  for (const key of ['tema', 'visualizacao']) {
    const value = search.get(key)
    if (value) params.set(key, value)
  }
  return params.size ? `${pathname}?${params}` : pathname
}

interface StorefrontContext { theme: StoreTheme; inEditor: boolean }

export function StorefrontLayout() {
  const [search] = useSearchParams()
  const { pathname } = useLocation()
  const { count, error } = useStorefrontCart()
  const ledger = useCoupons()
  const hasCoupons = ledger?.coupons.some((coupon) => coupon.publicTitle && couponStatus(coupon, ledger) === 'active')
  const preview = search.get('tema')
  const { theme, draft } = resolveTheme(preview)
  const inEditor = search.get('visualizacao') === 'editor'
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => { if (!inEditor) trackEvent({ type: 'visit' }) }, [inEditor])

  return <div className="checkout storefront" data-type={theme.typography} data-layout={theme.layout} style={storefrontStyle(theme)}>
    <a className="skip-link" href="#vitrine-conteudo">Ir para o conteúdo</a>
    <header className="storefront-header">
      <div className="storefront-header-inner">
        <Link className="storefront-brand" to={withTheme(storefrontPath, search)}>{storefrontName}<span aria-hidden="true">.</span></Link>
        <nav aria-label="Vitrine">
          <Link to={withTheme(storefrontPath, search)}>Catálogo</Link>
          {!inEditor && <AccountShortcut />}
          {!inEditor && <Link className="storefront-bag" to={withTheme(storefrontCheckout, search)}><ShoppingBag size={18} aria-hidden="true" /> Sacola <strong>{count}</strong></Link>}
        </nav>
      </div>
    </header>
    <main id="vitrine-conteudo" className="storefront-main">
      {preview && <p className="checkout-preview-note">{draft ? `Prévia do tema · ${draft.name}` : 'Rascunho indisponível. Exibindo o tema ativo.'}</p>}
      {error && !inEditor && <Notice tone="error">{error}</Notice>}
      <Outlet context={{ theme, inEditor } satisfies StorefrontContext} />
    </main>
    <footer className="storefront-footer"><strong>{storefrontName}.</strong><span>Vitrine de demonstração</span>
      {!inEditor && <Link to={withTheme(trackingPath, search)}>Acompanhar pedido</Link>}
      {hasCoupons && !inEditor && <Link to={withTheme(publicCouponPath, search)}>Cupons da loja</Link>}
      {!inEditor && <Link to="/configuracoes/temas">Temas no painel</Link>}
    </footer>
  </div>
}

export function StorefrontCoupons() {
  const ledger = useCoupons()
  const [search] = useSearchParams()
  const { inEditor } = useOutletContext<StorefrontContext>()
  const offers = ledger?.coupons.filter((coupon) => coupon.publicTitle && couponStatus(coupon, ledger) === 'active') ?? []
  useEffect(() => { document.title = 'Cupons | Loja Teste' }, [])

  return <div className="storefront-detail storefront-template-stack">
    <Link className="storefront-back" to={withTheme(storefrontPath, search)}>← Voltar ao catálogo</Link>
    <header className="storefront-template-hero"><h1>Cupons da loja</h1></header>
    {!ledger ? <Notice tone="error">Não foi possível carregar os cupons.</Notice>
      : offers.length ? <div className="storefront-grid">{offers.map((coupon) => <article key={coupon.id} className="checkout-panel storefront-template-stack">
        <h2>{coupon.publicTitle}</h2>
        <strong>{coupon.code}</strong>
        <p>{[coupon.items && `${couponDiscountLabel(coupon.items)} em produtos`, coupon.shipping && `${couponDiscountLabel(coupon.shipping)} no frete`].filter(Boolean).join(' · ')}</p>
        {coupon.minimumCents !== null && <small>Compra mínima de {money(coupon.minimumCents)}</small>}
        {(coupon.include || coupon.exclude) && <small>Válido para itens elegíveis.</small>}
        {!inEditor && <Link className="checkout-secondary" to={withTheme(`${storefrontCheckout}&cupom=${encodeURIComponent(coupon.code)}`, search)}>Usar na sacola</Link>}
      </article>)}</div> : <p>Nenhum cupom público disponível no momento.</p>}
  </div>
}

export function StorefrontCatalog() {
  const { products, unavailable } = useCatalog()
  const categoryItems = useCategories()
  const { theme } = useOutletContext<StorefrontContext>()
  const home = theme.home ?? defaultHome
  const displayedBlocks = home.blocks.filter(({ visible }) => visible)
  const visibleCategories = (categoryItems ?? []).filter((item) => item.active && (theme.home ? home.categories.includes(item.id) : true)).map((item) => item.id)
  const [search, setSearch] = useSearchParams()
  const requestedCategory = search.get('categoria')
  const category = displayedBlocks.some(({ type }) => type === 'categories')
    ? visibleCategories.find((value) => value === requestedCategory) ?? '' : ''
  const query = search.get('busca') ?? ''
  const activeProducts = products.filter((product) => product.status === 'ativo')
  const filtered = filterProducts(activeProducts, query, category)
  const featured = home.featured.productIds.flatMap((id) => {
    const product = activeProducts.find((item) => item.id === id)
    return product ? [product] : []
  })
  const CatalogHeading = displayedBlocks.some(({ type }) => type === 'banner') ? 'h2' : 'h1'
  useEffect(() => { document.title = 'Catálogo | Loja Teste' }, [])

  function filter(name: string, value: string) {
    const next = new URLSearchParams(search)
    if (value) next.set(name, value)
    else next.delete(name)
    setSearch(next, { replace: true, preventScrollReset: true })
  }

  return <ThemeTemplate page="home" templates={theme.templates} values={{
    loja: storefrontName,
    blocos: <div className="storefront-home">
      {displayedBlocks.map(({ type }) => {
        switch (type) {
          case 'banner': return <div key={type}><HomeBanner banner={home.banner} />{home.additionalBanners?.map((banner, index) => <HomeBanner key={index} banner={banner} additional />)}</div>
          case 'categories': return visibleCategories.length > 0 && <section key={type} className="storefront-home-categories" aria-label="Categorias">
            <h2>Explore por categoria</h2>
            <CategoryLinks available={visibleCategories} current={category || undefined} search={search} />
          </section>
          case 'featured': return featured.length > 0 && <section key={type} className="storefront-featured" aria-labelledby="home-featured">
            <h2 id="home-featured">{home.featured.title || defaultHome.featured.title}</h2>
            <ProductGrid products={featured} search={search} />
          </section>
          case 'html': return <ThemeHtmlBlock key={type} source={home.html} />
        }
      })}
    </div>,
    catalogo: <CatalogResults products={filtered} unavailable={unavailable} search={search} query={query} category={category}
      onSearch={(value) => filter('busca', value)} heading={CatalogHeading}
      onClearCategory={category ? () => filter('categoria', '') : undefined} />,
  }} />
}

function filterProducts(products: Product[], query: string, category: string) {
  const term = searchKey(query)
  return products.filter((product) => product.status === 'ativo' && (!category || product.category === category)
    && searchKey(`${product.name} ${product.sku} ${product.brand}`).includes(term))
}

function CategoryLinks({ available, search, current }: { available: readonly Product['category'][]; search: URLSearchParams; current?: Product['category'] }) {
  const categories = useCategories()
  return <nav className="storefront-categories" aria-label="Categorias da loja">
    <Link aria-current={!current ? 'page' : undefined} to={withTheme(storefrontPath, search)}>Todos</Link>
    {available.map((value) => <Link key={value} aria-current={current === value ? 'page' : undefined}
      to={withTheme(storefrontCategoryPath(value), search)}>{categories?.find((item) => item.id === value)?.name ?? value}</Link>)}
  </nav>
}

export function StorefrontCategory() {
  const { category: segment } = useParams()
  const { theme } = useOutletContext<StorefrontContext>()
  const { products, unavailable } = useCatalog()
  const [search, setSearch] = useSearchParams()
  const categoryItems = useCategories()
  const categories = (categoryItems ?? []).filter((item) => item.active).map((item) => item.id)
  const category = categories.find((value) => value === segment)
  const categoryName = categoryItems?.find((item) => item.id === category)?.name ?? category
  const query = search.get('busca') ?? ''
  const filtered = category ? filterProducts(products, query, category) : []
  const { inEditor } = useOutletContext<StorefrontContext>()
  useEffect(() => { document.title = `${category ?? 'Categoria indisponível'} | Loja Teste` }, [category])
  useEffect(() => { if (category && !inEditor) trackEvent({ type: 'category_view', categoryId: category, name: categoryName ?? category }) }, [category, categoryName, inEditor])

  return <div className="storefront-detail">
    <Link className="storefront-back" to={withTheme(storefrontPath, search)}>← Voltar ao catálogo</Link>
    {category ? <ThemeTemplate page="category" templates={theme.templates} values={{
      loja: storefrontName,
      categoria: categoryName,
      total: filtered.length,
      categorias: <CategoryLinks available={categories} current={category} search={search} />,
      produtos: <CatalogResults products={filtered} unavailable={unavailable} search={search} query={query} category={category}
        onSearch={(value) => setSearch((current) => {
          const next = new URLSearchParams(current)
          if (value) next.set('busca', value)
          else next.delete('busca')
          return next
        }, { replace: true, preventScrollReset: true })} />,
    }} /> : <Notice tone="error">Esta categoria está indisponível na vitrine.</Notice>}
  </div>
}

function CatalogResults({ products, unavailable, search, query, category, heading: Heading = 'h2', onSearch, onClearCategory }: {
  products: Product[]; unavailable: boolean; search: URLSearchParams; query: string; category: string
  heading?: 'h1' | 'h2'; onSearch: (value: string) => void; onClearCategory?: () => void
}) {
  const categories = useCategories()
  const { inEditor } = useOutletContext<StorefrontContext>()
  // Registra a busca depois que o termo para de mudar, para não contar cada letra digitada.
  useEffect(() => {
    const term = query.trim()
    if (inEditor || term.length < 2) return
    const timer = window.setTimeout(() => trackEvent({ type: 'search', term, results: products.length }), 1200)
    return () => window.clearTimeout(timer)
  }, [query, products.length, inEditor])
  return <section id="loja-produtos" className="storefront-catalog" aria-labelledby="catalog-title">
    <div className="storefront-catalog-heading">
      <div><Heading id="catalog-title">{category && !onClearCategory ? 'Produtos' : 'Catálogo'}</Heading><p>{products.length} {products.length === 1 ? 'produto' : 'produtos'}{onClearCategory && ` · ${categories?.find((item) => item.id === category)?.name ?? category}`}</p></div>
      <label className="storefront-search"><Search size={18} aria-hidden="true" /><input type="search" aria-label="Buscar produtos" placeholder="Buscar por nome ou SKU" value={query} onChange={(event) => onSearch(event.target.value)} /></label>
    </div>
    {onClearCategory && <button className="storefront-clear-category" type="button" onClick={onClearCategory}>Limpar categoria</button>}
    {unavailable ? <Notice tone="error">Não foi possível carregar o catálogo local.</Notice>
      : products.length ? <ProductGrid products={products} search={search} category={category} />
        : <div className="checkout-panel"><p>Nenhum produto encontrado.</p></div>}
  </section>
}

function HomeBanner({ banner, additional = false }: { banner: ThemeHome['banner']; additional?: boolean }) {
  const source = httpsUrl(banner.image)
  const [failed, setFailed] = useState('')
  return <section className="storefront-hero" aria-label={additional ? 'Banner adicional' : undefined} aria-labelledby={additional ? undefined : 'storefront-title'}>
    <div className="storefront-hero-copy">
      {additional ? <h2>{banner.title}</h2> : <h1 id="storefront-title">{banner.title || defaultHome.banner.title}</h1>}
      {banner.description && <p>{banner.description}</p>}
      {banner.action && <a href="#loja-produtos">{banner.action} <ArrowRight size={18} aria-hidden="true" /></a>}
    </div>
    <div className="storefront-hero-media">
      {source && failed !== source && <img src={source} alt="" referrerPolicy="no-referrer" onError={() => setFailed(source)} />}
    </div>
  </section>
}

function ProductGrid({ products, search, category }: { products: Product[]; search: URLSearchParams; category?: string }) {
  const categories = useCategories()
  return <div className="storefront-grid">{products.map((product) => {
    const path = withTheme(storefrontProductPath(product.id) + (category ? `?categoria=${encodeURIComponent(category)}` : ''), search)
    return <article className="storefront-card" key={product.id}>
      <Link to={path} aria-label={`Ver ${product.name}`}><StorefrontProductImage product={product} /></Link>
      <div className="storefront-card-body">
        <p>{categories?.find((item) => item.id === product.category)?.name ?? product.category}</p>
        <h3><Link to={path}>{product.name}</Link></h3>
        <div><strong>{priceLabel(product)}</strong>{hasVariants(product)
          ? <ChooseOptions product={product} path={path} /> : <AddToCart product={product} compact />}</div>
      </div>
    </article>
  })}</div>
}

export function StorefrontProduct() {
  const { id } = useParams()
  const { products } = useCatalog()
  const product = products.find((item) => item.id === id && item.status === 'ativo')
  // A chave reinicia a escolha da variação ao trocar de produto.
  return <StorefrontProductPage key={product?.id ?? 'indisponivel'} />
}

function StorefrontProductPage() {
  const { id } = useParams()
  const [search, setSearch] = useSearchParams()
  const { products, unavailable } = useCatalog()
  const attributes = useAttributes()
  const product = products.find((item) => item.id === id && item.status === 'ativo')
  const { count } = useStorefrontCart()
  const { theme, inEditor } = useOutletContext<StorefrontContext>()
  const categories = useCategories()
  const backCategory = categories?.find((category) => category.active && category.id === search.get('categoria'))
  useEffect(() => { document.title = `${product?.name ?? 'Produto indisponível'} | Loja Teste` }, [product?.name])
  useEffect(() => { if (product && !inEditor) trackEvent({ type: 'product_view', productId: product.id, name: product.name }) }, [product?.id, product?.name, inEditor])
  const [display] = useState(variantDisplay)
  const [selection, setSelection] = useState(() => product ? initialSelection(product, display, search.get('variacao')) : {})
  const variant = product && hasVariants(product) ? selectedVariant(product, selection) : undefined
  const choosing = Boolean(product && hasVariants(product) && !variant)

  function select(next: Record<string, string>) {
    setSelection(next)
    const chosen = product && selectedVariant(product, next)
    setSearch((current) => {
      const params = new URLSearchParams(current)
      if (chosen) params.set('variacao', chosen.id)
      else params.delete('variacao')
      return params
    }, { replace: true, preventScrollReset: true })
  }

  return <div className="storefront-detail">
    <Link className="storefront-back" to={withTheme(backCategory ? storefrontCategoryPath(backCategory.id) : storefrontPath, search)}>
      {backCategory ? `← Voltar para ${backCategory.name}` : '← Voltar ao catálogo'}
    </Link>
    {product ? <ThemeTemplate page="product" templates={theme.templates} values={{
      loja: storefrontName, categoria: categories?.find((item) => item.id === product.category)?.name ?? product.category, nome: product.name, sku: variant?.sku ?? product.sku,
      marca: product.brand, identificacao: [variant?.sku ?? product.sku, product.brand].filter(Boolean).join(' · '),
      preco: variant ? money(variant.price) : priceLabel(product),
      imagem: <StorefrontProductImage product={product} />,
      descricao: product.description && <p>{product.description}</p>,
      comprar: <>
        {hasVariants(product) && <VariantPicker product={product} selection={selection} display={display} onSelect={select} />}
        <AddToCart key={variant?.id ?? ''} product={product} variant={variant} choosing={choosing} />
        {!inEditor && count > 0 && <Link className="checkout-secondary" to={withTheme(storefrontCheckout, search)}>Ir para a sacola <ArrowRight size={17} aria-hidden="true" /></Link>}
      </>,
    }} /> : <Notice tone="error">{unavailable ? 'Não foi possível carregar o catálogo local.' : 'Este produto está indisponível na vitrine.'}</Notice>}
    {product && attributes?.some((attribute) => attribute.visible && attribute.categories.includes(product.category) && product.attributes?.[attribute.id]) && <section className="checkout-panel storefront-attributes">
      <h2>Características</h2>
      <dl>{attributes.filter((attribute) => attribute.visible && attribute.categories.includes(product.category) && product.attributes?.[attribute.id])
        .map((attribute) => <div key={attribute.id}><dt>{attribute.name}</dt><dd>{product.attributes?.[attribute.id]}</dd></div>)}</dl>
    </section>}
  </div>
}

export function StorefrontProductImage({ product }: { product: Product }) {
  const [failed, setFailed] = useState('')
  const source = imageSource(product.image)
  const Icon = productIcons[product.sku] ?? categoryIcons[product.category] ?? Tag
  return <div className="storefront-product-image" data-category={product.category}>
    {source && failed !== source ? <img src={source} alt={product.name} loading="lazy" onError={() => setFailed(source)} /> : <Icon aria-hidden="true" strokeWidth={1.25} />}
  </div>
}

/** Preço único, ou “A partir de” quando as variações ativas têm preços diferentes. */
export function priceLabel(product: Product) {
  const { min, max } = priceRange(product)
  return min === max ? money(min) : `A partir de ${money(min)}`
}

function ChooseOptions({ product, path }: { product: Product; path: string }) {
  const soldOut = !sellableVariants(product).some((variant) => variant.stock > 0)
  return <div className="storefront-add">
    {soldOut ? <button className="checkout-secondary" type="button" disabled>Esgotado</button>
      : <Link className="checkout-secondary" to={path} aria-label={`Escolher opções de ${product.name}`}>Escolher opções</Link>}
  </div>
}

function AddToCart({ product, variant, choosing = false, compact = false }: { product: Product; variant?: ProductVariant; choosing?: boolean; compact?: boolean }) {
  const { items, setQuantity } = useStorefrontCart()
  const { inEditor } = useOutletContext<StorefrontContext>()
  const [message, setMessage] = useState('')
  const key = lineKey(product.id, variant?.id)
  const quantity = inEditor ? 0 : items.find((item) => item.key === key)?.quantity ?? 0
  const stock = availableStock(product, variant?.id)
  const unavailable = !choosing && stock <= 0
  const limit = !choosing && quantity >= Math.min(stock, 99)
  const name = variant ? `${product.name} (${variant.name})` : product.name
  return <div className="storefront-add">
    <button className={compact ? 'checkout-secondary' : 'checkout-primary'} type="button" disabled={choosing || unavailable || limit || inEditor}
      aria-label={choosing ? 'Escolha as opções para adicionar à sacola' : `Adicionar ${name} à sacola`} onClick={() => {
        if (setQuantity(key, quantity + 1)) setMessage(`${quantity + 1} na sacola${variant ? ` · ${variant.name}` : ''}`)
      }}>
      {!compact && <ShoppingBag size={18} aria-hidden="true" />}
      {choosing ? 'Escolha as opções' : unavailable ? 'Esgotado' : limit ? 'Limite na sacola' : compact ? 'Adicionar' : 'Adicionar à sacola'}
    </button>
    {message && <small role="status">{message}</small>}
  </div>
}
