import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, History, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { maxStock, stockText, type Product } from './catalog'
import { useCatalog } from './products'
import { useAccess } from './access'
import { findVariant, hasVariants, lineKey } from './variants'
import {
  formatInvoiceKey, maxNoteLength, movementDelta, movementOrigins, movementTypes, onlyDigits, resultingStock,
  useStockMovements, validateMovement, type MovementType, type StockMovement,
} from './stock-store'
import { Badge, DateField, EmptyState, FilterField, FilterGroup, ListFooter, Notice, PageHeading, SearchField, Stat, listPage, money, pageSize, searchKey } from './ui'

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })
const nameOrder = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })
export const stockRoute = '/produtos/estoque'

const typeOptions: { type: MovementType; icon: typeof Plus; hint: string; quantityLabel: string }[] = [
  { type: 'entrada', icon: ArrowDownToLine, hint: 'Soma ao saldo', quantityLabel: 'Quantidade a adicionar' },
  { type: 'saida', icon: ArrowUpFromLine, hint: 'Retira do saldo', quantityLabel: 'Quantidade a retirar' },
  { type: 'balanco', icon: ClipboardCheck, hint: 'Define o saldo contado', quantityLabel: 'Saldo contado' },
]

const signed = (value: number) => value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0'

const centsText = (cents?: number) => cents === undefined ? '' : (cents / 100).toFixed(2)

function parseMoney(text: string) {
  if (!text.trim()) return null
  const value = Number(text.replace(',', '.'))
  return Number.isFinite(value) && value >= 0 && value <= 99_999_999.99 ? Math.round(value * 100) : NaN
}

/** Diálogo de lançamento. Sem `product`, permite escolher o produto. */
export function StockMovementDialog({ product: fixedProduct, variantId: initialVariant, onClose, onSaved }: {
  product?: Product; variantId?: string; onClose: () => void; onSaved: (message: string) => void
}) {
  const { products, recordMovement } = useCatalog()
  const dialog = useRef<HTMLDialogElement>(null)
  const firstField = useRef<HTMLSelectElement & HTMLInputElement>(null)
  const ids = useId()
  const [productId, setProductId] = useState(fixedProduct?.id ?? '')
  const [variantId, setVariantId] = useState(initialVariant ?? '')
  const product = products.find((item) => item.id === productId)
  const variant = product && findVariant(product, variantId)
  const needsVariant = Boolean(product && hasVariants(product))
  const target = (item?: Product, id = '') => {
    const chosen = item && findVariant(item, id)
    return item && (hasVariants(item) ? chosen && { key: lineKey(item.id, id), stock: chosen.stock, cost: chosen.cost } : { key: item.id, stock: item.stock, cost: item.cost })
  }
  // Saldo exibido quando o item foi escolhido; usado para detectar alteração feita em outra aba.
  const [expected, setExpected] = useState(() => target(fixedProduct, initialVariant))
  const [type, setType] = useState<MovementType>('entrada')
  const [quantity, setQuantity] = useState('')
  const [cost, setCost] = useState(() => centsText(target(fixedProduct, initialVariant)?.cost))
  const [invoice, setInvoice] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const option = typeOptions.find((item) => item.type === type)!
  const live = target(product, variantId)
  const currentStock = live && (expected?.key === live.key ? expected.stock : live.stock)
  const amount = quantity === '' ? NaN : Number(quantity)
  const preview = currentStock !== undefined && Number.isSafeInteger(amount) && amount >= 0 ? resultingStock(type, currentStock, amount) : undefined
  const invoiceDigits = onlyDigits(invoice)
  const sorted = [...products].sort((a, b) => nameOrder.compare(a.name, b.name))
  const label = product ? variant ? `${product.name} (${variant.name})` : product.name : ''

  useEffect(() => {
    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal()
      firstField.current?.focus({ preventScroll: true })
    }
  }, [])

  function choose(id: string, nextVariant = '') {
    const next = products.find((item) => item.id === id)
    const chosen = target(next, nextVariant)
    setProductId(id)
    setVariantId(nextVariant)
    setExpected(chosen)
    setCost(centsText(chosen?.cost))
    setError('')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!product || currentStock === undefined) {
      setError(needsVariant ? 'Selecione a variação.' : 'Selecione um produto.')
      return
    }
    const unitCost = parseMoney(cost)
    const input = { productId, variantId: variant?.id, type, quantity: amount, unitCost, invoiceKey: invoiceDigits, note: note.trim() }
    const problem = Number.isNaN(unitCost) ? 'Informe um custo unitário válido.' : validateMovement(input, maxStock)
      || (preview === null ? `A saída deixaria o estoque negativo. Saldo atual: ${currentStock}.` : '')
    if (problem) {
      setError(problem)
      return
    }
    try {
      recordMovement(input, currentStock)
      onSaved(`${movementTypes[type].label} lançada para ${label}. Saldo: ${preview}.`)
      dialog.current?.close()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof DOMException) ? cause.message : 'Não foi possível gravar o lançamento neste navegador.')
    }
  }

  return <dialog className="stock-dialog stock-movement-dialog" ref={dialog} onClose={onClose} aria-labelledby={`${ids}-title`}>
    <form onSubmit={submit} noValidate>
      <div className="dialog-heading">
        <div>
          <h2 id={`${ids}-title`}>Lançar estoque</h2>
          {fixedProduct && <p>{fixedProduct.name} · <span className="code">{fixedProduct.sku}</span></p>}
        </div>
        <button type="button" className="icon-button" aria-label="Fechar lançamento de estoque"
          onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true" /></button>
      </div>
      {!fixedProduct && <label className="field">Produto
        <select ref={firstField} value={productId} onChange={(event) => choose(event.target.value)} required>
          <option value="" disabled>Selecione</option>
          {sorted.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sku}</option>)}
        </select>
      </label>}
      {product && needsVariant && <label className="field">Variação
        <select ref={fixedProduct ? firstField : undefined} value={variantId} onChange={(event) => choose(productId, event.target.value)} required>
          <option value="" disabled>Selecione</option>
          {product.variants!.map((item) => <option key={item.id} value={item.id}>
            {item.name} · {item.sku} · saldo {item.stock}{item.active === false ? ' (inativa)' : ''}</option>)}
        </select>
      </label>}
      <fieldset className="stock-type">
        <legend>Tipo de lançamento</legend>
        {typeOptions.map(({ type: value, icon: Icon, hint }) => <label key={value} className="stock-type-option">
          <input type="radio" name="stock-type" value={value} checked={type === value}
            ref={fixedProduct && !needsVariant && value === 'entrada' ? firstField : undefined}
            onChange={() => { setType(value); setError('') }} />
          <span className={`stock-type-icon tone-${movementTypes[value].tone}`} aria-hidden="true"><Icon size={17} /></span>
          <span><strong>{movementTypes[value].label}</strong><small>{hint}</small></span>
        </label>)}
      </fieldset>
      <div className="stock-fields">
        <label className="field">{option.quantityLabel}
          <input inputMode="numeric" type="number" min={type === 'balanco' ? 0 : 1} max={maxStock} step="1" value={quantity}
            onChange={(event) => setQuantity(event.target.value)} required />
        </label>
        <label className="field">Custo unitário (R$)
          <input inputMode="decimal" type="number" min="0" max="99999999.99" step="0.01" placeholder="Opcional" value={cost}
            aria-describedby={`${ids}-cost`} onChange={(event) => setCost(event.target.value)} />
          <span id={`${ids}-cost`} className="settings-field-help">{type === 'saida' ? 'Registrado apenas neste lançamento.' : type === 'balanco' ? 'Substitui o custo médio do produto.' : 'Recalcula o custo médio do produto com o saldo atual.'}</span>
        </label>
        <label className="field span-two">Chave de acesso da NF-e
          <input className="code" inputMode="numeric" autoComplete="off" placeholder="Opcional · 44 dígitos" value={formatInvoiceKey(invoiceDigits)}
            aria-describedby={`${ids}-invoice`} onChange={(event) => setInvoice(onlyDigits(event.target.value).slice(0, 44))} />
          <span id={`${ids}-invoice`} className="settings-field-help">
            {invoiceDigits ? `${invoiceDigits.length} de 44 dígitos` : 'Informe quando o lançamento tiver nota fiscal de compra, devolução ou venda.'}
          </span>
        </label>
        <label className="field span-two">Observação
          <input value={note} maxLength={maxNoteLength} placeholder="Opcional" onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>
      <dl className="stock-preview" aria-live="polite">
        <div><dt>Saldo atual</dt><dd className="metric">{currentStock ?? '—'}</dd></div>
        <div><dt>Após o lançamento</dt><dd className={`metric${preview === null ? ' stock-preview-invalid' : ''}`}>
          {preview === undefined ? '—' : preview === null ? 'Saldo insuficiente' : preview}
          {preview != null && currentStock !== undefined && preview !== currentStock && <small> ({signed(preview - currentStock)})</small>}
        </dd></div>
      </dl>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
        <button className="button button-primary" type="submit">Lançar</button>
      </div>
    </form>
  </dialog>
}

function MovementQuantity({ movement }: { movement: StockMovement }) {
  const delta = movementDelta(movement)
  return <span className={`metric stock-delta${delta > 0 ? ' is-positive' : delta < 0 ? ' is-negative' : ''}`}>
    {movement.type === 'balanco' ? `= ${movement.quantity}` : signed(delta)}
  </span>
}

function InvoiceKey({ value }: { value: string }) {
  if (!value) return <span className="settings-field-help">Sem nota</span>
  return <span className="code stock-invoice" title={formatInvoiceKey(value)}>
    <span aria-hidden="true">…{value.slice(-8)}</span><span className="sr-only">{formatInvoiceKey(value)}</span>
  </span>
}

const originText = (movement: StockMovement) => movement.origin === 'venda' && movement.orderId
  ? `Venda ${movement.orderId}` : movementOrigins[movement.origin]

export function StockMovementList() {
  const { products, unavailable: catalogUnavailable } = useCatalog()
  const { movements, unavailable } = useStockMovements()
  const { can } = useAccess()
  const editable = can('estoque', 'editar')
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [dateReset, setDateReset] = useState(0)
  const query = params.get('busca') ?? ''
  const type = params.get('tipo') ?? ''
  const origin = params.get('origem') ?? ''
  const productId = params.get('produto') ?? ''
  const from = params.get('inicio') ?? ''
  const to = params.get('fim') ?? ''
  const invalidPeriod = Boolean(from && to && from > to)
  const filteredProduct = products.find((item) => item.id === productId)
  const key = searchKey(query)
  const digits = onlyDigits(query)
  const matchingBase = movements.filter((item) => {
    const day = dayFormat.format(new Date(item.date))
    return !invalidPeriod && (!from || day >= from) && (!to || day <= to)
      && (!productId || item.productId === productId)
      && (!origin || item.origin === origin)
      && (searchKey(`${item.productName} ${item.variantName ?? ''} ${item.productSku} ${item.orderId ?? ''} ${item.note}`).includes(key)
        || (digits.length >= 4 && item.invoiceKey.includes(digits)))
  })
  const matching = matchingBase.filter((item) => !type || item.type === type)
  const page = listPage(params.get('pagina'), matching.length)
  const pageItems = matching.slice((page - 1) * pageSize, page * pageSize)
  const hasFilters = Boolean(query || type || origin || productId || from || to)
  // Itens com saldo próprio: variações, ou o produto quando não há variações.
  const stockItems = products.flatMap((item) => hasVariants(item) ? item.variants! : [item])
  const stockValue = stockItems.reduce((sum, item) => sum + item.stock * (item.cost ?? 0), 0)
  const withoutCost = stockItems.filter((item) => item.stock > 0 && item.cost === undefined).length
  const units = products.reduce((sum, item) => sum + item.stock, 0)

  function filter(changes: Record<string, string>) {
    setNotice('')
    const next = new URLSearchParams(params)
    next.delete('pagina')
    for (const [field, value] of Object.entries(changes)) {
      if (value) next.set(field, value)
      else next.delete(field)
    }
    setParams(next, { replace: true })
  }

  function clearFilters() {
    setDateReset((version) => version + 1)
    setParams({}, { replace: true })
  }

  return <>
    <PageHeading title="Estoque" description="Registre entradas, saídas e balanços. Cada lançamento fica no histórico e atualiza o saldo do produto."
      action={!catalogUnavailable && !unavailable && editable && <button type="button" className="button button-primary" onClick={() => { setNotice(''); setDialogOpen(true) }}>
        <Plus size={19} aria-hidden="true" /> Novo lançamento</button>} />
    {notice && <Notice>{notice}</Notice>}
    {catalogUnavailable || unavailable ? <section className="panel"><EmptyState title="Estoque local indisponível"
      description="Verifique se o armazenamento do navegador está disponível e recarregue a página." /></section> : <>
      <section className="stats stats-compact" aria-label="Resumo do estoque">
        <Stat label="Unidades em estoque" value={units.toLocaleString('pt-BR')} />
        <Stat label="Valor em estoque (custo)" value={money(stockValue)} />
        <Stat label="Itens com saldo sem custo" value={withoutCost} />
      </section>
      <FilterGroup label="Filtrar lançamentos por tipo" selected={type} onSelect={(value) => filter({ tipo: value })}
        options={[{ value: '', label: 'Todos', count: matchingBase.length },
          ...Object.entries(movementTypes).map(([value, item]) => ({ value, label: item.label, count: matchingBase.filter((movement) => movement.type === value).length }))]} />
      <section className="panel" aria-label="Lançamentos de estoque">
        <div className="filters stock-filters">
          <SearchField caption="Buscar" label="Produto, SKU, pedido ou chave da NF-e" value={query} onChange={(value) => filter({ busca: value })} />
          <FilterField label="Origem" value={origin} onChange={(value) => filter({ origem: value })}>
            <option value="">Todas</option>{Object.entries(movementOrigins).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </FilterField>
          <DateField key={`from-${dateReset}`} label="Data inicial" value={from} onChange={(value) => filter({ inicio: value })} />
          <DateField key={`to-${dateReset}`} label="Data final" value={to} onChange={(value) => filter({ fim: value })} />
        </div>
        {(hasFilters || invalidPeriod) && <div className="filter-reset">
          {invalidPeriod && <span className="field-hint" role="alert">A data final deve ser igual ou posterior à inicial.</span>}
          {productId && <span className="stock-filter-chip">Produto: {filteredProduct?.name ?? movements.find((item) => item.productId === productId)?.productName ?? 'removido'}
            <button type="button" className="icon-button" aria-label="Remover filtro de produto" onClick={() => filter({ produto: '' })}><X size={14} aria-hidden="true" /></button></span>}
          <button className="text-button" type="button" onClick={clearFilters}>Limpar filtros</button>
        </div>}
        {pageItems.length ? <div className="table-wrap">
          <table className="record-table stock-table" aria-label="Lançamentos">
            <thead><tr>
              <th scope="col">Produto</th><th scope="col">Tipo</th><th scope="col" className="align-end">Quantidade</th>
              <th scope="col" className="align-end">Saldo</th><th scope="col" className="align-end">Custo unit.</th><th scope="col">NF-e</th><th scope="col">Origem</th>
            </tr></thead>
            <tbody>{pageItems.map((item) => <tr key={item.id}>
              <th scope="row" className="record-primary">
                {products.some((product) => product.id === item.productId)
                  ? <Link to={`/produtos/${item.productId}/editar`} state={{ returnTo: location.pathname + location.search }}>{item.productName}</Link>
                  : <span>{item.productName}</span>}
                <span className="record-meta"><span className="code">{item.productSku}</span> · <time dateTime={item.date}>{dateTime.format(new Date(item.date))}</time></span>
                {item.variantName && <span className="record-meta">Variação: {item.variantName}</span>}
                {item.note && <span className="record-meta">{item.note}</span>}
              </th>
              <td data-label="Tipo"><Badge tone={movementTypes[item.type].tone}>{movementTypes[item.type].label}</Badge></td>
              <td data-label="Quantidade" className="align-end"><MovementQuantity movement={item} /></td>
              <td data-label="Saldo" className="align-end metric stock-balance">{item.previousStock} → <strong>{item.resultingStock}</strong></td>
              <td data-label="Custo unit." className="align-end amount">{item.unitCost === null ? '—' : money(item.unitCost)}</td>
              <td data-label="NF-e"><InvoiceKey value={item.invoiceKey} /></td>
              <td data-label="Origem">{originText(item)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState title={movements.length ? 'Nenhum lançamento encontrado' : 'Nenhum lançamento registrado'}
          description={movements.length ? 'Ajuste a busca, o tipo, a origem ou o período.'
            : 'Os saldos atuais vieram do cadastro. A partir do primeiro lançamento, cada entrada, saída ou balanço aparece aqui.'}
          action={hasFilters ? <button className="button button-secondary" type="button" onClick={clearFilters}>Limpar filtros</button>
            : editable && <button className="button button-primary" type="button" onClick={() => setDialogOpen(true)}><Plus size={17} aria-hidden="true" /> Novo lançamento</button>} />}
        <ListFooter count={matching.length} page={page} label={matching.length === 1 ? 'lançamento' : 'lançamentos'} onPage={(value) => {
          const next = new URLSearchParams(params)
          if (value === 1) next.delete('pagina')
          else next.set('pagina', String(value))
          setParams(next, { replace: true })
        }} />
      </section>
      {dialogOpen && <StockMovementDialog product={filteredProduct} onClose={() => setDialogOpen(false)} onSaved={setNotice} />}
    </>}
  </>
}

const percent = (value?: number) => value === undefined ? '—' : value.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
const marginOf = (price: number, cost?: number) => cost !== undefined && price > 0 ? (price - cost) / price : undefined

/** Resumo de estoque no cadastro de um produto existente. O diálogo é renderizado fora do formulário do produto. */
export function ProductStockSummary({ product, onLaunch }: { product: Product; onLaunch: (variantId?: string) => void }) {
  const { movements } = useStockMovements()
  const access = useAccess()
  const editable = access.can('estoque', 'editar')
  const recent = movements.filter((item) => item.productId === product.id).slice(0, 3)
  const variants = product.variants ?? []
  return <>
    {variants.length ? <div className="span-two table-wrap">
      <table className="record-table variant-table" aria-label="Estoque por variação">
        <thead><tr><th scope="col">Variação</th><th scope="col" className="align-end">Saldo</th><th scope="col" className="align-end">Custo</th><th scope="col" className="align-end">Margem</th><th scope="col" className="align-end">Ação</th></tr></thead>
        <tbody>{variants.map((variant) => <tr key={variant.id} className={variant.active === false ? 'is-inactive' : undefined}>
          <th scope="row" className="record-primary">{variant.name}{variant.active === false && ' (inativa)'}<span className="record-meta code">{variant.sku}</span></th>
          <td data-label="Saldo" className="align-end"><Badge tone={variant.stock === 0 ? 'red' : variant.stock <= 5 ? 'amber' : 'neutral'} dot={false}>{variant.stock}</Badge></td>
          <td data-label="Custo" className="align-end amount">{variant.cost === undefined ? '—' : money(variant.cost)}</td>
          <td data-label="Margem" className="align-end metric">{percent(marginOf(variant.price, variant.cost))}</td>
          <td className="row-action">{editable && <button type="button" className="text-button" onClick={() => onLaunch(variant.id)}>Lançar<span className="sr-only"> estoque de {variant.name}</span></button>}</td>
        </tr>)}</tbody>
      </table>
    </div> : <dl className="stock-summary-grid span-two">
      <div><dt>Saldo atual</dt><dd className="metric">{stockText(product)}</dd></div>
      <div><dt>Custo médio</dt><dd className="metric">{product.cost === undefined ? 'Não informado' : money(product.cost)}</dd></div>
      <div><dt>Margem sobre o preço</dt><dd className="metric">{percent(marginOf(product.price, product.cost))}</dd></div>
    </dl>}
    <p className="settings-field-help span-two">{variants.length ? `Saldo total: ${stockText(product)}. ` : ''}O saldo e o custo mudam somente por lançamento de entrada, saída ou balanço.</p>
    {recent.length > 0 && <ul className="stock-recent span-two" aria-label="Últimos lançamentos">
      {recent.map((item) => <li key={item.id}>
        <Badge tone={movementTypes[item.type].tone} dot={false}>{movementTypes[item.type].label}</Badge>
        <MovementQuantity movement={item} />
        <span className="settings-field-help">{item.variantName && `${item.variantName} · `}{originText(item)} · <time dateTime={item.date}>{dateTime.format(new Date(item.date))}</time></span>
      </li>)}
    </ul>}
    <div className="span-two heading-actions">
      {editable && <button type="button" className="button button-secondary" onClick={() => onLaunch()}><Plus size={17} aria-hidden="true" /> Lançar estoque</button>}
      {access.can('estoque') && <Link className="text-button" to={`${stockRoute}?produto=${encodeURIComponent(product.id)}`}><History size={16} aria-hidden="true" />&nbsp;Ver histórico</Link>}
    </div>
  </>
}
