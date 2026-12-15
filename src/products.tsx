import { Archive, Box, Receipt, Gamepad2, Image as ImageIcon, Layers3, Pencil, Plus, SlidersHorizontal, Tag, Zap } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { catalog, isLowStock, maxStock, productStatuses, stockText, type Product } from './catalog'
import { useCategories } from './category-store'
import { ReadOnlyNotice, useAccess } from './access'
import { ProductStockSummary, StockMovementDialog } from './stock'
import { hasPendingAxes, initialVariantState, toVariants, VariantEditor } from './variant-editor'
import { hasVariants } from './variants'
import { hasFiscalData, fiscalIssues, formatCest, formatNcm, isGtin, productOrigins, type ProductOrigin } from './fiscal'
import { onlyDigits } from './stock-store'
import type { MovementInput } from './stock-store'
import { PriceSimulator } from './profit'
import { useAttributes, useBrands } from './product-attributes'
import { Badge, EmptyState, FilterField, ListFooter, MissingPage, Notice, PageHeading, PanelHeading, SearchField, Stat, listLocation, listPage, money, pageSize, searchKey } from './ui'

function readCatalog() {
  try {
    return { products: catalog.read(), unavailable: false }
  } catch {
    return { products: [] as Product[], unavailable: true }
  }
}

const CatalogContext = createContext<ReturnType<typeof readCatalog> & {
  save: (product: Product, isNew: boolean) => void
  recordMovement: (input: MovementInput, expectedStock: number) => void
  recordSale: (orderId: string, lines: { productId: string; quantity: number }[]) => void
  undoSale: (orderId: string) => void
} | null>(null)

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(readCatalog)
  useEffect(() => catalog.subscribe(() => setState(readCatalog())), [])
  const update = (products: Product[]) => setState({ products, unavailable: false })

  return <CatalogContext.Provider value={{
    ...state,
    save: (product, isNew) => update(catalog.save(product, isNew)),
    recordMovement: (input, expectedStock) => update(catalog.recordMovement(input, expectedStock)),
    recordSale: (orderId, lines) => update(catalog.recordSale(orderId, lines)),
    undoSale: (orderId) => update(catalog.undoSale(orderId)),
  }}>{children}</CatalogContext.Provider>
}

export function useCatalog() {
  const context = useContext(CatalogContext)
  if (!context) throw new Error('Catálogo indisponível.')
  return context
}

const categoryIcons: Record<string, { icon: typeof Box; tone: string }> = {
  'Acessórios gamer': { icon: Gamepad2, tone: 'purple' },
  Eletrônicos: { icon: Zap, tone: 'blue' },
  'Casa e organização': { icon: Layers3, tone: 'green' },
  Decoração: { icon: Tag, tone: 'amber' },
}

export function imageSource(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

function ProductThumb({ product }: { product: Product }) {
  const [failedSource, setFailedSource] = useState('')
  const { icon: Icon, tone } = categoryIcons[product.category] ?? { icon: Box, tone: 'purple' }
  const source = imageSource(product.image)
  return <span className={`product-thumb tone-${tone}`} aria-hidden="true">
    {source && source !== failedSource
      ? <img src={source} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedSource(source)} />
      : <Icon size={21} />}
  </span>
}

const statusTone = { ativo: 'green', inativo: 'neutral', rascunho: 'amber' } as const
export const lowStockRoute = '/produtos?estoque=critico&ordenar=menor-estoque'
const productNameOrder = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })
const sortProducts: Record<string, (a: Product, b: Product) => number> = {
  nome: (a, b) => productNameOrder.compare(a.name, b.name),
  'menor-preco': (a, b) => a.price - b.price,
  'maior-preco': (a, b) => b.price - a.price,
  'menor-estoque': (a, b) => a.stock - b.stock,
}

export function ProductList() {
  const { products, unavailable } = useCatalog()
  const { can } = useAccess()
  const categoryItems = useCategories()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [stockProduct, setStockProduct] = useState<Product | null>(null)
  const [stockNotice, setStockNotice] = useState('')
  const query = params.get('busca') ?? ''
  const category = params.get('categoria') ?? ''
  const status = params.get('status') ?? ''
  const stock = params.get('estoque') ?? ''
  const order = params.get('ordenar') ?? ''
  const fiscalFilter = params.get('fiscal') ?? ''
  const returnState = { returnTo: location.pathname + location.search }
  const notice = stockNotice || location.state?.notice
  const active = products.filter((item) => item.status === 'ativo').length
  const lowStock = products.filter(isLowStock).length
  const key = searchKey(query)
  const matching = products.filter((item) =>
    searchKey(`${item.name} ${item.sku} ${(item.variants ?? []).map((variant) => variant.sku).join(' ')}`).includes(key)
    && (!category || category === item.category)
    && (!status || status === item.status)
    && (!stock || (
      (stock === 'disponivel' && item.stock > 0)
      || (stock === 'baixo' && item.stock > 0 && isLowStock(item))
      || (stock === 'zerado' && item.stock === 0)
      || (stock === 'critico' && isLowStock(item))
    ))
    && (!fiscalFilter || (fiscalFilter === 'completo') === hasFiscalData(item)),
  )
  if (Object.hasOwn(sortProducts, order)) matching.sort(sortProducts[order])
  const page = listPage(params.get('pagina'), matching.length)
  const pageItems = matching.slice((page - 1) * pageSize, page * pageSize)
  const hasFilters = Boolean(query || category || status || stock || fiscalFilter)

  function filter(field: string, value: string) {
    setStockNotice('')
    const next = new URLSearchParams(params)
    if (value) next.set(field, value)
    else next.delete(field)
    next.delete('pagina')
    setParams(next, { replace: true, state: null })
  }

  function clear() {
    setStockNotice('')
    setParams(order ? { ordenar: order } : {}, { replace: true, state: null })
  }

  return <>
    <PageHeading title="Produtos" description="Gerencie os produtos, preços e estoque da sua loja."
      action={!unavailable && can('produtos', 'editar') && <Link className="button button-primary" to="/produtos/novo" state={returnState}><Plus size={19} /> Novo produto</Link>} />
    {typeof notice === 'string' && <Notice>{notice}</Notice>}
    {unavailable ? <section className="panel"><EmptyState title="Catálogo local indisponível" description="Verifique se o armazenamento do navegador está disponível e recarregue a página." /></section> : <>
      <section className="stats stats-compact" aria-label="Resumo do catálogo">
        <Stat label="Total de produtos" value={products.length} />
        <Stat label="Produtos ativos" value={active} />
        <Stat label="Estoque baixo ou zerado" value={lowStock} to={lowStockRoute} />
      </section>
      <section className="panel" aria-label="Catálogo de produtos">
        <div className="filters catalog-filters">
          <SearchField caption="Buscar" label="Buscar por nome ou SKU" value={query} onChange={(value) => filter('busca', value)} />
          <FilterField label="Categoria" value={category} onChange={(value) => filter('categoria', value)}>
            <option value="">Todas</option>{categoryItems?.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </FilterField>
          <FilterField label="Status" value={status} onChange={(value) => filter('status', value)}>
            <option value="">Todos</option>{Object.entries(productStatuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </FilterField>
          <FilterField label="Estoque" value={stock} onChange={(value) => filter('estoque', value)}>
            <option value="">Todos</option><option value="disponivel">Disponível</option><option value="baixo">Baixo (1 a 5)</option><option value="zerado">Zerado</option><option value="critico">Baixo ou zerado</option>
          </FilterField>
          <FilterField label="Dados fiscais" value={fiscalFilter} onChange={(value) => filter('fiscal', value)}>
            <option value="">Todos</option><option value="completo">Prontos para NF-e</option><option value="incompleto">Incompletos</option>
          </FilterField>
          <FilterField label="Ordenar por" value={order} onChange={(value) => filter('ordenar', value)}>
            <option value="">Padrão</option>
            <option value="nome">Nome (A–Z)</option>
            <option value="menor-estoque">Menor estoque</option>
            <option value="menor-preco">Menor preço</option>
            <option value="maior-preco">Maior preço</option>
          </FilterField>
        </div>
        {hasFilters && pageItems.length > 0 && <div className="filter-reset"><button className="text-button" type="button" onClick={clear}>Limpar filtros</button></div>}
        {pageItems.length ? <div className="table-wrap">
          <table className="record-table product-table" aria-label="Produtos">
            <thead><tr><th scope="col">Produto</th><th scope="col">Categoria</th><th scope="col" className="align-end">Preço</th><th scope="col">Estoque</th><th scope="col">Status</th><th scope="col" className="align-end">Ação</th></tr></thead>
            <tbody>{pageItems.map((product) => (
              <tr key={product.id}>
                <th scope="row" className="record-primary">
                  <div className="product-cell">
                    <ProductThumb product={product} />
                    <div><Link to={`/produtos/${product.id}/editar`} state={returnState}>{product.name}</Link><span className="record-meta"><span className="code">{product.sku}</span>{hasVariants(product) && ` · ${product.variants!.length} ${product.variants!.length === 1 ? 'variação' : 'variações'}`}</span></div>
                  </div>
                </th>
                <td data-label="Categoria">{categoryItems?.find((item) => item.id === product.category)?.name ?? product.category}</td>
                <td data-label="Preço" className="amount align-end">{money(product.price)}</td>
                <td data-label="Estoque">
                  {can('estoque', 'editar') ? <button type="button" className="stock-adjust"
                    aria-label={`Lançar estoque de ${product.name} (${stockText(product)})`} title="Lançar estoque"
                    onClick={() => { setStockNotice(''); setStockProduct(product) }}>
                    <Badge tone={product.stock === 0 ? 'red' : isLowStock(product) ? 'amber' : 'neutral'} dot={false}>{stockText(product)}</Badge>
                    <Pencil size={13} aria-hidden="true" />
                  </button> : <Badge tone={product.stock === 0 ? 'red' : isLowStock(product) ? 'amber' : 'neutral'} dot={false}>{stockText(product)}</Badge>}
                </td>
                <td data-label="Status"><Badge tone={statusTone[product.status]}>{productStatuses[product.status]}</Badge></td>
                <td className="row-action"><Link className="icon-button" aria-label={`Editar ${product.name}`} title="Editar produto" to={`/produtos/${product.id}/editar`} state={returnState}><Pencil size={17} /></Link></td>
              </tr>
            ))}</tbody>
          </table>
        </div> : <EmptyState title="Nenhum produto encontrado" description="Tente outro nome ou SKU, ou ajuste os filtros."
          action={hasFilters && <button className="button button-secondary" type="button" onClick={clear}>Limpar filtros</button>} />}
        <ListFooter count={matching.length} page={page} label={matching.length === 1 ? 'produto' : 'produtos'} onPage={(value) => {
          const next = new URLSearchParams(params)
          if (value === 1) next.delete('pagina')
          else next.set('pagina', String(value))
          setParams(next, { replace: true, state: null })
        }} />
      </section>
      {stockProduct && <StockMovementDialog product={stockProduct} onClose={() => setStockProduct(null)} onSaved={setStockNotice} />}
    </>}
  </>
}

export function ProductEditor() {
  const { id } = useParams()
  const { products, unavailable } = useCatalog()
  const location = useLocation()
  const product = products.find((item) => item.id === id)
  if (unavailable) return <section className="panel"><EmptyState title="Catálogo local indisponível" action={<Link to="/produtos" className="button button-secondary">Voltar aos produtos</Link>} /></section>
  if (id && !product) return <MissingPage type="product" />
  return <ProductForm key={id ?? 'novo'} product={product} backTo={listLocation(location.state, '/produtos')} />
}

function ProductForm({ product: initialProduct, backTo }: { product?: Product; backTo: string }) {
  const { save, products } = useCatalog()
  const { can } = useAccess()
  const editable = can('produtos', 'editar')
  const [stockDialog, setStockDialog] = useState<{ variantId?: string }>()
  const [stockNotice, setStockNotice] = useState('')
  const categoryItems = useCategories()
  const brands = useBrands()
  const attributes = useAttributes()
  const [selectedCategory, setSelectedCategory] = useState(initialProduct?.category ?? '')
  const navigate = useNavigate()
  const [product] = useState(initialProduct)
  const [error, setError] = useState('')
  const [variantState, setVariantState] = useState(() => initialVariantState(initialProduct))
  const form = useRef<HTMLFormElement>(null)
  const withVariants = variantState.variants.length > 0
  const formValue = (name: string) => {
    const element = form.current?.elements.namedItem(name)
    return element instanceof HTMLInputElement ? element.value : ''
  }
  const liveProduct = product && products.find((item) => item.id === product.id)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const data = new FormData(event.currentTarget)
    const field = (name: string) => String(data.get(name) ?? '').trim()
    const name = field('name')
    const sku = field('sku')
    const image = field('image')
    if (!name || !sku) {
      setError('Preencha o nome do produto e o SKU.')
      return
    }
    if (image && !imageSource(image)) {
      setError('Informe uma URL de imagem válida, começando com https:// ou http://.')
      return
    }
    if (hasPendingAxes(variantState)) {
      setError('Os atributos de variação foram alterados. Clique em Atualizar variações antes de salvar.')
      return
    }
    const variants = toVariants(variantState, liveProduct?.variants)
    if (variants.some((variant) => !Number.isSafeInteger(variant.price) || variant.price < 0 || !Number.isSafeInteger(variant.stock) || variant.stock < 0)) {
      setError('Confira o preço e o estoque inicial de cada variação.')
      return
    }
    const ncm = onlyDigits(field('ncm'))
    const cest = onlyDigits(field('cest'))
    const gtin = onlyDigits(field('gtin'))
    const fiscalError = ncm && ncm.length !== 8 ? 'O NCM deve ter 8 dígitos.'
      : cest && cest.length !== 7 ? 'O CEST deve ter 7 dígitos.'
        : gtin && !isGtin(gtin) ? 'Confira o GTIN/EAN do produto: use 8, 12, 13 ou 14 dígitos com dígito verificador válido.'
          : variants.some((variant) => variant.gtin && !isGtin(variant.gtin)) ? `Confira o GTIN/EAN da variação ${variants.find((variant) => variant.gtin && !isGtin(variant.gtin))!.name}.` : ''
    if (fiscalError) {
      setError(fiscalError)
      return
    }
    const fiscal = ncm || cest || gtin || field('taxUnit') || field('origin') !== '0'
      ? { origin: field('origin') as ProductOrigin, ncm, cest, gtin: variants.length ? '' : gtin, taxUnit: field('taxUnit').toUpperCase() } : undefined
    const initialCost = field('cost')
    const cost = initialCost ? Math.round(Number(initialCost) * 100) : undefined
    if (!product && cost !== undefined && (!Number.isSafeInteger(cost) || cost < 0)) {
      setError('Informe um preço de custo válido.')
      return
    }
    try {
      save({
        ...(!product && !variants.length && cost !== undefined && { cost }),
        shipping: { weight: Number(field('weight')), length: Number(field('length')), width: Number(field('width')), height: Number(field('height')) },
        variants: variants.length ? variants : undefined,
        variantAxes: variants.length ? variantState.applied : undefined,
        fiscal,
        id: product?.id ?? crypto.randomUUID(),
        name, sku, image,
        category: field('category') as Product['category'],
        status: field('status') as Product['status'],
        unit: field('unit'),
        price: Math.round(Number(field('price')) * 100),
        stock: product || variants.length ? 0 : Number(field('stock') || 0),
        brand: field('brand'),
        description: field('description'),
        attributes: { ...product?.attributes, ...Object.fromEntries((attributes ?? []).filter((item) => item.categories.includes(selectedCategory))
          .map((item) => [item.id, field(`attribute-${item.id}`)])) },
      }, !product)
      navigate(product ? backTo : '/produtos', { replace: true, state: { notice: product ? 'Produto atualizado neste navegador.' : 'Produto cadastrado neste navegador.' } })
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof DOMException) ? cause.message : 'Não foi possível salvar o produto neste navegador.')
    }
  }

  return <>
    <Link to={backTo} className="back-link">Voltar aos produtos</Link>
    <PageHeading title={product ? 'Editar produto' : 'Novo produto'}
      description={product ? `Atualize os dados de ${product.name}.` : 'Preencha os dados para adicionar um item ao catálogo local.'} />
    <ReadOnlyNotice module="produtos" />
    <form ref={form} onSubmit={submit} className="editor-form">
      <fieldset className="form-scope" disabled={!editable}>
      <FormSection title="Dados básicos" icon={<Box size={20} />}>
        <label className="field span-two">Nome do produto<input name="name" defaultValue={product?.name} required maxLength={120} /></label>
        <label className="field">Código (SKU)<input name="sku" defaultValue={product?.sku} required maxLength={60} /></label>
        <label className="field">Preço de venda (R$)<input name="price" type="number" min="0" max="99999999.99" step="0.01" defaultValue={product ? (product.price / 100).toFixed(2) : ''} required /></label>
        <label className="field">Categoria<select name="category" value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} required>
          <option value="" disabled>Selecione</option>{categoryItems?.filter((item) => item.active || item.id === initialProduct?.category).map((item) => <option value={item.id} key={item.id}>{item.name}{!item.active ? ' (inativa)' : ''}</option>)}
        </select></label>
        <label className="field">Status<select name="status" defaultValue={product?.status ?? 'rascunho'}>
          {Object.entries(productStatuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </FormSection>
      <FormSection title="Características" icon={<SlidersHorizontal size={20} />}>
        <label className="field">Marca<input name="brand" list="product-brands" defaultValue={product?.brand} maxLength={80} />
          <datalist id="product-brands">{brands?.filter((item) => item.active).map((item) => <option key={item.id} value={item.name} />)}</datalist></label>
        <label className="field">Unidade<select name="unit" defaultValue={product?.unit ?? 'UN'}>
          <option value="UN">Unidade (UN)</option><option value="KIT">Kit (KIT)</option><option value="PC">Peça (PC)</option>
        </select></label>
        <label className="field span-two">Descrição<textarea name="description" rows={3} defaultValue={product?.description} maxLength={2500} /></label>
        {attributes?.filter((item) => item.categories.includes(selectedCategory)).map((item) => <label className="field" key={item.id}>{item.name}
          {item.options.length ? <select name={`attribute-${item.id}`} defaultValue={product?.attributes?.[item.id] ?? ''}>
            <option value="">Não informado</option>
            {product?.attributes?.[item.id] && !item.options.includes(product.attributes[item.id]) && <option value={product.attributes[item.id]}>{product.attributes[item.id]}</option>}
            {item.options.map((value) => <option key={value}>{value}</option>)}
          </select> : <input name={`attribute-${item.id}`} defaultValue={product?.attributes?.[item.id] ?? ''} maxLength={200} />}
        </label>)}
      </FormSection>
      <FormSection title="Imagem" icon={<ImageIcon size={20} />}>
        <label className="field span-two">URL da imagem<input name="image" type="url" placeholder="https://…" defaultValue={product?.image} maxLength={2048} /></label>
      </FormSection>
      <FormSection title="Dados fiscais" icon={<Receipt size={20} />}>
        <p className="settings-field-help span-two">Necessários para emitir a NF-e de saída. Confirme NCM, CEST e origem com a contabilidade.</p>
        <label className="field span-two">Origem da mercadoria<select name="origin" defaultValue={product?.fiscal?.origin ?? '0'}>
          {Object.entries(productOrigins).map(([code, label]) => <option key={code} value={code}>{code} – {label}</option>)}
        </select></label>
        <label className="field">NCM<input name="ncm" inputMode="numeric" placeholder="0000.00.00" maxLength={10} defaultValue={product?.fiscal?.ncm ? formatNcm(product.fiscal.ncm) : ''} /></label>
        <label className="field">CEST<input name="cest" inputMode="numeric" placeholder="Opcional · 00.000.00" maxLength={9} defaultValue={product?.fiscal?.cest ? formatCest(product.fiscal.cest) : ''} /></label>
        {withVariants ? <p className="settings-field-help span-two">Com variações, o GTIN/EAN é informado em cada variação.</p>
          : <label className="field">GTIN/EAN<input name="gtin" inputMode="numeric" placeholder="Vazio = SEM GTIN" maxLength={14} defaultValue={product?.fiscal?.gtin} /></label>}
        <label className="field">Unidade tributável<input name="taxUnit" placeholder="Igual à unidade do produto" maxLength={6} defaultValue={product?.fiscal?.taxUnit} /></label>
        {liveProduct && <FiscalStatus product={liveProduct} />}
      </FormSection>
      <FormSection title="Variações" icon={<Layers3 size={20} />}>
        <VariantEditor state={variantState} onChange={setVariantState} saved={liveProduct?.variants ?? []} defaults={() => ({ sku: formValue('sku'), price: formValue('price') })} />
      </FormSection>
      <FormSection title="Estoque" icon={<Archive size={20} />}>
        {stockNotice && <div className="span-two"><Notice>{stockNotice}</Notice></div>}
        {product && liveProduct && hasVariants(liveProduct) !== withVariants && !hasPendingAxes(variantState) && <p className="settings-field-help span-two">{withVariants
          ? 'Ao salvar, o estoque passa a ser controlado por variação.' : 'Ao salvar, o estoque volta a ser controlado no produto.'}</p>}
        {product ? <ProductStockSummary product={liveProduct ?? product} onLaunch={(variantId) => { setStockNotice(''); setStockDialog({ variantId }) }} />
          : withVariants ? <p className="settings-field-help span-two">Informe o estoque inicial de cada variação na tabela de variações. Ele gera lançamentos de entrada ao salvar.</p> : <>
          <label className="field">Estoque inicial<input name="stock" type="number" min="0" max={maxStock} step="1" defaultValue={0} required /></label>
          <label className="field">Preço de custo (R$)<input name="cost" type="number" min="0" max="99999999.99" step="0.01" placeholder="Opcional" /></label>
          <p className="settings-field-help span-two">Um estoque inicial maior que zero gera um lançamento de entrada. Depois do cadastro, o saldo muda somente por lançamentos.</p>
        </>}
      </FormSection>
      <FormSection title="Dados para envio" icon={<Box size={20} />}>
        <p className="settings-field-help span-two">Informe o peso e as dimensões da embalagem. A cotação depende da futura integração de frete.</p>
        {([['weight', 'Peso (kg)'], ['length', 'Comprimento (cm)'], ['width', 'Largura (cm)'], ['height', 'Altura (cm)']] as const).map(([key, label]) => <label className="field" key={key}>{label}<input name={key} type="number" min="0" max="999999" step="0.01" defaultValue={product?.shipping?.[key] ?? ''} /></label>)}
      </FormSection>
      </fieldset>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions"><Link className="button button-secondary" to={backTo}>{editable ? 'Cancelar' : 'Voltar'}</Link>{editable && <button className="button button-primary" type="submit">Salvar produto</button>}</div>
    </form>
    {liveProduct && can('financeiro') && <PriceSimulator product={liveProduct} />}
    {stockDialog && liveProduct && <StockMovementDialog product={liveProduct} variantId={stockDialog.variantId} onClose={() => setStockDialog(undefined)} onSaved={setStockNotice} />}
  </>
}

function FiscalStatus({ product }: { product: Product }) {
  const issues = [...new Set([...fiscalIssues(product), ...(product.variants ?? []).flatMap((variant) => fiscalIssues(product, variant))])]
  return <div className="span-two fiscal-status">
    {issues.length ? <><Badge tone="amber">Incompleto para NF-e</Badge><span className="settings-field-help">Pendente: {issues.join(', ')}.</span></>
      : <Badge tone="green">Pronto para NF-e</Badge>}
  </div>
}

function FormSection({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="panel form-panel">
    <PanelHeading title={title} icon={icon} />
    <div className="form-grid">{children}</div>
  </section>
}
