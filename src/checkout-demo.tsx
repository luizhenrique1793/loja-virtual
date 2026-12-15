import { ArrowLeft, ArrowRight, Cable, Check, CircleCheck, CreditCard, Gamepad2, LockKeyhole, Minus, Package, Plus, ScanLine, ShoppingBag, Store, Truck } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { cardAvailable, paymentSettingsStore, paymentTotal, type PaymentMethodId } from './payment-settings-store'
import { normalizePostalCode, previewShipping, shippingSettingsStore, type ShippingOption } from './shipping-settings-store'
import { purchasePreferences, readPreferences } from './store-preferences'
import { resolveTheme } from './theme-store'
import { StorefrontProductImage, storefrontStyle } from './storefront'
import { useCatalog } from './products'
import { storefrontName, storefrontPath, useStorefrontCart } from './storefront-cart'
import type { Product } from './catalog'
import { useCategories } from './category-store'
import { couponCodeLimit, coupons, evaluateCoupon, normalizeCouponCode, useCoupons } from './coupon-store'
import { evaluateProgressive, readCampaigns, useCampaigns } from './progressive-store'
import { nextTierMessage } from './promotions'
import { money, Notice } from './ui'
import { trackEvent } from './marketing-store'
import { AddressFields, accountPath, emptyAddress, trackingPath } from './customer-account'
import { addressIssues, addressLine, customerStore, documentIssue, formatPersonName, formatPostalCode, normalizeEmail, onlyDigits, useCustomer, type CustomerAccount, type CustomerAddress } from './customer-store'
import { orderStore } from './order-store'
import { storeProfile } from './store-preferences'
import './checkout.css'

const products = [
  { productId: 'p01', sku: 'RSH-GM-001', name: 'Suporte Duo para controles', priceCents: 5990, icon: Gamepad2, category: 'Acessórios gamer', brand: 'Linha Demo' },
  { productId: 'p03', sku: 'RSH-CS-003', name: 'Organizador modular de cabos', priceCents: 2990, icon: Cable, category: 'Casa e organização', brand: '' },
]

interface CheckoutItem {
  /** SKU vendido: o da variação, quando houver. */
  sku: string
  productId: string
  variantId?: string
  variantName?: string
  /** Linha correspondente na sacola da vitrine. */
  cartKey?: string
  brand: string
  name: string
  priceCents: number
  category: string
  quantity: number
  limit: number
  icon?: typeof Gamepad2
  product?: Product
}

const sampleItems: CheckoutItem[] = products.map((product, index) => ({ ...product, quantity: index + 1, limit: 99 }))

const paymentMethods = {
  pix: { label: 'Pix', icon: ScanLine },
  credit_card: { label: 'Cartão de crédito', icon: CreditCard },
  boleto: { label: 'Boleto bancário', icon: Package },
}

const steps = ['Carrinho', 'Entrega e pagamento', 'Confirmação']
const demoAddress: CustomerAddress = { ...emptyAddress('Cliente Exemplo'), postalCode: '01000000', street: 'Rua de Exemplo', number: '100', district: 'Centro', city: 'São Paulo', state: 'SP' }

/** Identificador do cliente sem conta. No backend, o pedido de visitante fica ligado ao e-mail até a criação de conta confirmada. */
function guestId(email: string) {
  let hash = 0
  for (const char of email) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return `visitante-${hash.toString(36)}`
}

/** Endereço da loja para pedidos de retirada (a UF é usada na nota fiscal). */
function pickupAddress() {
  try {
    const profile = readPreferences(storeProfile)
    const city = String(profile.city ?? '').trim()
    const state = String(profile.state ?? '').trim()
    return city && state ? `Retirada na loja · ${city} – ${state}` : 'Retirada na loja'
  } catch {
    return 'Retirada na loja'
  }
}

function initialAddress(account: CustomerAccount | undefined, connected: boolean) {
  const saved = account?.addresses.find((item) => item.id === account.defaultAddressId) ?? account?.addresses[0]
  return saved ?? (connected ? emptyAddress(account?.name ?? '') : demoAddress)
}
type AppliedCoupon = Exclude<ReturnType<typeof evaluateCoupon>, { error: string }>

function readDemo() {
  try {
    return {
      shipping: shippingSettingsStore.read(),
      payments: paymentSettingsStore.read(),
      purchase: readPreferences(purchasePreferences),
    }
  } catch {
    return undefined
  }
}

export function CheckoutDemo() {
  const [search] = useSearchParams()
  const preview = search.get('tema')
  const connected = search.get('origem') === 'vitrine'
  const catalogPath = storefrontPath + (preview ? '?tema=' + encodeURIComponent(preview) : '')
  const [settings] = useState(readDemo)
  const { theme, draft } = resolveTheme(preview)
  useEffect(() => { document.title = 'Checkout de demonstração | Loja Teste'; window.scrollTo(0, 0) }, [])

  return <div className="checkout" data-type={theme.typography} data-layout={theme.layout} style={storefrontStyle(theme)}>
    <header className="checkout-header">
      <div className="checkout-header-inner">
        <div className="checkout-brand"><span><ShoppingBag size={21} aria-hidden="true" /></span>{storefrontName}</div>
        <Link to={connected ? catalogPath : '/configuracoes/temas'}><ArrowLeft size={16} aria-hidden="true" /> <span>{connected ? 'Voltar ao catálogo' : 'Voltar ao painel'}</span></Link>
      </div>
    </header>
    <main className="checkout-main">
      {preview && <p className="checkout-preview-note">{draft ? `Prévia do tema · ${draft.name}` : 'Rascunho indisponível. Exibindo o tema ativo.'}</p>}
      {settings ? <CheckoutFlow key={String(connected)} settings={settings} connected={connected} catalogPath={catalogPath}
        initialCode={(search.get('cupom') ?? '').slice(0, couponCodeLimit)} /> : <Notice tone="error">Não foi possível carregar as configurações locais de entrega e pagamento.</Notice>}
    </main>
  </div>
}

function CheckoutFlow({ settings, connected, catalogPath, initialCode }: {
  settings: NonNullable<ReturnType<typeof readDemo>>; connected: boolean; catalogPath: string; initialCode: string
}) {
  const [step, setStep] = useState(0)
  const [demoItems, setDemoItems] = useState(sampleItems)
  const [receipt, setReceipt] = useState<{ items: CheckoutItem[]; coupon?: AppliedCoupon; campaign?: ReturnType<typeof evaluateProgressive> }>()
  const cart = useStorefrontCart()
  const stock = useCatalog()
  const categories = useCategories()
  const ledger = useCoupons()
  const campaigns = useCampaigns()
  const [couponInput, setCouponInput] = useState(initialCode)
  const [couponCode, setCouponCode] = useState('')
  const [couponError, setCouponError] = useState('')
  const { account } = useCustomer()
  const customer = connected ? account : undefined
  const [address, setAddress] = useState(() => initialAddress(customer, connected))
  const [savedAddress, setSavedAddress] = useState(() => customer?.addresses.some((item) => item.id === address.id) ? address.id : '')
  const [saveAddress, setSaveAddress] = useState(true)
  const [postalCode, setPostalCode] = useState(() => formatPostalCode(address.postalCode) || '01000-000')
  const [quotedCep, setQuotedCep] = useState<string>()
  const [delivery, setDelivery] = useState('')
  const [payment, setPayment] = useState<PaymentMethodId>()
  const [installments, setInstallments] = useState(1)
  const [name, setName] = useState(customer?.name ?? (connected ? '' : 'Cliente Exemplo'))
  const [email, setEmail] = useState(customer?.email ?? (connected ? '' : 'cliente@example.com'))
  const [document, setDocument] = useState(customer?.document ?? '')
  const [phone, setPhone] = useState(customer?.phone ?? '')
  const [error, setError] = useState('')
  const [placedFor, setPlacedFor] = useState<string>()
  const [orderId, setOrderId] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  const items = receipt?.items ?? (connected ? cart.items.map(({ key, product, variant, price, stock, quantity }): CheckoutItem => ({
    productId: product.id, variantId: variant?.id, variantName: variant?.name, cartKey: key, brand: product.brand,
    sku: variant?.sku ?? product.sku, name: product.name, category: product.category, priceCents: price, quantity,
    limit: Math.min(99, stock), product,
  })) : demoItems)
  const units = items.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.priceCents, 0)
  const deliveryOptions = previewShipping(settings.shipping, quotedCep ?? '', subtotal, settings.purchase.freeAlternatives !== false)
  const chosenDelivery = deliveryOptions.find(({ id }) => id === delivery)
  const couponOrder = { lines: items, shippingCents: chosenDelivery?.priceCents, email }
  const couponResult = receipt ? receipt.coupon : couponCode ? evaluateCoupon(ledger, couponCode, couponOrder) : undefined
  const applied = couponResult && !('error' in couponResult) ? couponResult : undefined
  const invalidCoupon = couponResult && 'error' in couponResult ? couponResult.error : ''
  const automatic = receipt ? receipt.campaign : evaluateProgressive(campaigns ?? [], items)
  const progressive = applied ? undefined : automatic
  const base = subtotal + (chosenDelivery?.priceCents ?? 0) - (applied?.itemsCents ?? 0) - (applied?.shippingCents ?? 0) - (progressive?.cents ?? 0)
  const availablePayments = settings.payments.methods.filter(({ id, enabled }) => enabled && (id !== 'credit_card' || cardAvailable(settings.payments.card, base)))
  const chosenPayment = chosenDelivery && availablePayments.find(({ id }) => id === payment)?.id
  const total = chosenPayment === 'pix' ? paymentTotal(base, settings.payments.pix)
    : chosenPayment === 'credit_card' ? paymentTotal(base, settings.payments.card) : base
  const adjustment = total - base
  const hasInterest = chosenPayment === 'credit_card' && installments > settings.payments.card.maxInterestFreeInstallments

  function go(next: number) {
    setError('')
    setStep(next)
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0 })
    })
  }

  function updateQuantity(item: CheckoutItem, change: number) {
    if (item.cartKey) cart.setQuantity(item.cartKey, item.quantity + change)
    else setDemoItems((current) => current.map((entry) => entry.sku === item.sku
      ? { ...entry, quantity: Math.min(entry.limit, Math.max(0, entry.quantity + change)) } : entry))
    setDelivery('')
    setPayment(undefined)
    setInstallments(1)
  }

  function chooseDelivery(id: string) {
    setDelivery(id)
    setPayment(undefined)
    setInstallments(1)
    setError('')
  }

  function quote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    quoteCep(postalCode)
  }

  /** Endereço salvo escolhido: usa o CEP dele e refaz a cotação. */
  function chooseSaved(id: string) {
    setSavedAddress(id)
    const saved = customer?.addresses.find((item) => item.id === id)
    setAddress(saved ?? emptyAddress(name))
    if (saved) {
      setPostalCode(formatPostalCode(saved.postalCode))
      quoteCep(saved.postalCode)
    }
  }

  function quoteCep(value: string) {
    const cep = normalizePostalCode(value)
    if (!cep) {
      setError('Digite um CEP com oito dígitos.')
      return
    }
    setQuotedCep(cep)
    const options = previewShipping(settings.shipping, cep, subtotal, settings.purchase.freeAlternatives !== false)
    const preference = settings.purchase.shippingDefault
    const sorted = [...options].sort(preference === 'rapido' ? (a, b) => a.days - b.days : (a, b) => a.priceCents - b.priceCents)
    chooseDelivery(preference === 'rapido' || preference === 'menor' ? sorted[0]?.id ?? '' : '')
  }

  function applyCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = normalizeCouponCode(couponInput)
    if (!code) {
      setCouponError('Digite o código do cupom.')
      return
    }
    const result = evaluateCoupon(ledger, code, couponOrder)
    if ('error' in result) {
      setCouponError(result.error)
      return
    }
    setCouponCode(result.code)
    setCouponInput(result.code)
    setCouponError('')
    setPayment(undefined)
    setInstallments(1)
  }

  function removeCoupon() {
    setCouponCode('')
    setCouponInput('')
    setCouponError('')
    setPayment(undefined)
    setInstallments(1)
  }

  function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!chosenDelivery || !chosenPayment || !units || !name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Confira nome, e-mail, entrega e forma de pagamento.')
      return
    }
    const pickup = chosenDelivery.id === 'retirada'
    const destination = { ...address, postalCode: quotedCep ?? '' }
    const problem = pickup ? '' : addressIssues(destination)[0]
    const documentProblem = documentIssue(document)
    if (problem || documentProblem) {
      setError(problem || documentProblem)
      return
    }
    const id = connected ? orderStore.nextId() : `DEMO-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
    try {
      if (couponCode) {
        const latest = evaluateCoupon(coupons.read(), couponCode, couponOrder)
        if ('error' in latest) throw new Error(latest.error)
        if (!applied || latest.itemsCents !== applied.itemsCents || latest.shippingCents !== applied.shippingCents) {
          throw new Error('O desconto mudou. Confira o código e o novo total antes de continuar.')
        }
        coupons.redeem(couponCode, id, couponOrder)
      } else {
        const latest = evaluateProgressive(readCampaigns(), items)
        if ((latest?.cents ?? 0) !== (progressive?.cents ?? 0) || latest?.id !== progressive?.id) {
          throw new Error('A campanha mudou. Confira o desconto e o total antes de continuar.')
        }
      }
      if (connected) {
        // Saída de estoque da venda. A chave da NF-e será vinculada pelo backend quando a nota for emitida.
        try {
          stock.recordSale(id, items.map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })))
        } catch (failure) {
          if (couponCode) coupons.undo(id)
          throw failure
        }
        // Pedido gravado neste navegador. No backend, pedido, baixa de estoque e cupom são uma única transação.
        const lines = items.filter(({ quantity }) => quantity > 0)
        const shippingCents = chosenDelivery.priceCents
        const difference = subtotal + shippingCents - total
        try {
          orderStore.place(id, {
            customerId: customer?.id ?? guestId(normalizeEmail(email)), customer: formatPersonName(name), email: normalizeEmail(email),
            payment: paymentMethods[chosenPayment].label, paymentStatus: chosenPayment === 'credit_card' ? 'Pago' : 'Aguardando pagamento',
            shippingMethod: chosenDelivery.label, shippingOptionId: chosenDelivery.id,
            address: pickup ? pickupAddress() : addressLine(destination), ...(!pickup && { postalCode: destination.postalCode }),
            ...(onlyDigits(document) && { document: onlyDigits(document) }), ...(phone.trim() && { phone: phone.trim() }),
            ...(chosenPayment === 'credit_card' && { installments }),
            shipping: difference < 0 ? shippingCents - difference : shippingCents, discount: Math.max(0, difference),
            items: lines.map(({ sku, name: itemName, variantName, quantity, priceCents }) => ({ sku, name: itemName, ...(variantName && { variant: variantName }), quantity, unitPrice: priceCents })),
          })
        } catch (failure) {
          if (couponCode) coupons.undo(id)
          stock.undoSale(id)
          throw failure
        }
        if (!cart.clear()) {
          if (couponCode) coupons.undo(id)
          stock.undoSale(id)
          orderStore.discard(id)
          return
        }
        if (customer && !pickup && saveAddress && !savedAddress) {
          try {
            customerStore.saveAddress(customer.id, { ...destination, id: `end-${crypto.randomUUID().slice(0, 8)}`, label: destination.label || 'Endereço' }, false)
          } catch {
            // O pedido já foi feito. Salvar o endereço é opcional.
          }
        }
        setPlacedFor(customer?.id)
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível confirmar o cupom.')
      return
    }
    if (connected) trackEvent({
      type: 'purchase', orderId: id, total,
      lines: items.filter(({ quantity }) => quantity > 0).map(({ productId, variantId, name: itemName, quantity, priceCents }) => ({ productId, variantId, name: itemName, quantity, revenue: priceCents * quantity })),
      ...(applied && { coupon: { code: applied.code, discount: applied.itemsCents + applied.shippingCents } }),
      ...(progressive?.cents && { campaign: { id: progressive.id, name: progressive.name, discount: progressive.cents } }),
    })
    setReceipt({ items, coupon: applied, campaign: progressive })
    setOrderId(id)
    go(2)
  }

  function restart() {
    setDemoItems(sampleItems)
    setReceipt(undefined)
    setOrderId('')
    setQuotedCep(undefined)
    setPostalCode('01000-000')
    setName('Cliente Exemplo')
    setEmail('cliente@example.com')
    setAddress(demoAddress)
    removeCoupon()
    chooseDelivery('')
    go(0)
  }

  return <>
    {connected && cart.error && <Notice tone="error">{cart.error}</Notice>}
    <ol className="checkout-steps" aria-label="Etapas da compra">
      {steps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} data-complete={index < step}>
        <span aria-hidden="true">{index < step ? <Check size={15} /> : index + 1}</span>{label}
      </li>)}
    </ol>
    <div className="checkout-title">
      <h1 ref={heading} tabIndex={-1}>{['Sua sacola', 'Entrega e pagamento', connected ? 'Pedido recebido' : 'Pedido simulado'][step]}</h1>
      <p>{['Confira os itens e as quantidades antes de seguir.', connected ? 'Escolha como receber e pagar.' : 'Escolha como receber e pagar pelo pedido de exemplo.', 'Confira os dados da compra de demonstração.'][step]}</p>
    </div>
    <div className="checkout-grid">
      <div className="checkout-content">
        {step === 0 && <section className="checkout-panel" aria-labelledby="checkout-cart">
          <h2 id="checkout-cart">Itens da sacola <small>{units} {units === 1 ? 'unidade' : 'unidades'}</small></h2>
          {units ? items.map((item) => {
            const { sku, name: productName, variantName, priceCents, icon: Icon, category, quantity, product, limit } = item
            const itemLabel = variantName ? `${productName} (${variantName})` : productName
            if (!quantity) return null
            return <article key={sku} className="checkout-item">
              <div className="checkout-item-art">{product ? <StorefrontProductImage product={product} /> : Icon && <Icon size={32} strokeWidth={1.6} aria-hidden="true" />}</div>
              <div><small>{categories?.find((item) => item.id === category)?.name ?? category}</small><h3>{productName}</h3>{variantName && <p className="checkout-variant">{variantName}</p>}<p>{money(priceCents)} por unidade</p>
                <div className="checkout-quantity" aria-label={`Quantidade de ${itemLabel}`}>
                  <button type="button" aria-label={`Diminuir ${itemLabel}`} onClick={() => updateQuantity(item, -1)}><Minus size={15} /></button>
                  <output>{quantity}</output>
                  <button type="button" aria-label={`Aumentar ${itemLabel}`} disabled={quantity === limit} onClick={() => updateQuantity(item, 1)}><Plus size={15} /></button>
                </div>
              </div>
              <strong>{money(priceCents * quantity)}</strong>
            </article>
          }) : <p>A sacola está vazia.</p>}
          {connected ? <Link className="checkout-secondary" to={catalogPath}>Continuar comprando</Link>
            : demoItems.some(({ quantity }) => quantity === 0) && <button className="checkout-secondary" type="button"
              onClick={() => setDemoItems(demoItems.map((item, index) => item.quantity ? item : sampleItems[index]))}>Repor itens de exemplo</button>}
        </section>}
        {step === 1 && <>
          <section className="checkout-panel" aria-labelledby="checkout-delivery">
            <h2 id="checkout-delivery"><Truck size={21} aria-hidden="true" /> Entrega ou retirada</h2>
            {settings.shipping.delivery && <form className="checkout-quote" onSubmit={quote}>
              <label className="field">CEP de destino<input value={postalCode} inputMode="numeric" maxLength={9} onChange={(event) => {
                setPostalCode(event.target.value)
                setQuotedCep(undefined)
                chooseDelivery('')
              }} /></label>
              <button className="checkout-secondary" type="submit">Cotar frete</button>
            </form>}
            {deliveryOptions.length > 0 && <fieldset className="checkout-options">
              <legend className="checkout-sr-only">Opções de entrega</legend>
              {deliveryOptions.map((option) => <DeliveryOption key={option.id} option={option} checked={delivery === option.id} onChoose={chooseDelivery} />)}
            </fieldset>}
            {deliveryOptions.length === 0 && <p>{settings.shipping.delivery && !quotedCep ? 'Consulte pelo CEP para ver prazo e preço.' : 'Nenhuma opção de entrega disponível. Confira as regras de frete no painel.'}</p>}
          </section>
          <form className="checkout-content" id="checkout-demo-form" onSubmit={finish}>
            <section className="checkout-panel" aria-labelledby="checkout-contact">
              <h2 id="checkout-contact">{connected ? 'Seus dados' : 'Dados de exemplo'}</h2>
              {connected && !customer && <p className="checkout-account-hint">Já tem conta? <Link to={`${accountPath}/entrar?r=${encodeURIComponent('/checkout-demo?origem=vitrine')}`}>Entre</Link> para usar seus endereços e acompanhar o pedido.</p>}
              {customer && <p className="checkout-account-hint">Comprando como <strong>{customer.email}</strong>.</p>}
              <div className="checkout-fields">
                <label className="field">Nome completo<input required value={name} autoComplete="name" maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
                <label className="field">E-mail<input required type="email" value={email} autoComplete="email" maxLength={254} readOnly={Boolean(customer)} onChange={(event) => setEmail(event.target.value)} /></label>
                <label className="field">CPF ou CNPJ (para a nota fiscal)<input value={document} inputMode="numeric" maxLength={18} aria-invalid={Boolean(documentIssue(document)) || undefined} onChange={(event) => setDocument(event.target.value)} /></label>
                <label className="field">Celular<input type="tel" value={phone} autoComplete="tel" maxLength={20} onChange={(event) => setPhone(event.target.value)} /></label>
              </div>
            </section>
            {chosenDelivery && chosenDelivery.id !== 'retirada' && <section className="checkout-panel" aria-labelledby="checkout-address">
              <h2 id="checkout-address">Endereço de entrega</h2>
              {customer && customer.addresses.length > 0 && <fieldset className="checkout-options checkout-saved-addresses">
                <legend className="checkout-sr-only">Endereços salvos</legend>
                {customer.addresses.map((item) => <label className="checkout-option" key={item.id}>
                  <input type="radio" name="checkout-address" checked={savedAddress === item.id} onChange={() => chooseSaved(item.id)} />
                  <span><strong>{item.label}</strong><small>{addressLine(item)} · CEP {formatPostalCode(item.postalCode)}</small></span><span />
                </label>)}
                <label className="checkout-option">
                  <input type="radio" name="checkout-address" checked={!savedAddress} onChange={() => chooseSaved('')} />
                  <span><strong>Outro endereço</strong></span><span />
                </label>
              </fieldset>}
              {!savedAddress && <>
                <AddressFields value={{ ...address, postalCode: quotedCep ?? '' }} onChange={setAddress} lockedPostalCode />
                <p className="checkout-account-hint">O CEP vem da cotação de frete. Para mudar, cote outro CEP acima.</p>
                {customer && <label className="checkout-account-hint"><input type="checkbox" checked={saveAddress} onChange={(event) => setSaveAddress(event.target.checked)} /> Salvar este endereço na minha conta</label>}
              </>}
            </section>}
            <section className="checkout-panel" aria-labelledby="checkout-method">
              <h2 id="checkout-method"><CreditCard size={21} aria-hidden="true" /> Forma de pagamento</h2>
              {!chosenDelivery ? <p>Escolha uma opção de entrega para consultar as formas disponíveis.</p>
                : availablePayments.length ? <fieldset className="checkout-options">
                  <legend className="checkout-sr-only">Meios habilitados</legend>
                  {availablePayments.map(({ id }) => {
                    const { label, icon: Icon } = paymentMethods[id]
                    const price = id === 'pix' ? paymentTotal(base, settings.payments.pix) : id === 'credit_card' ? paymentTotal(base, settings.payments.card) : base
                    return <label className="checkout-option" key={id}>
                      <input type="radio" name="checkout-payment" checked={chosenPayment === id} onChange={() => { setPayment(id); setInstallments(1); setError('') }} />
                      <span><strong><Icon size={16} aria-hidden="true" /> {label}</strong>
                        {id === 'pix' && settings.payments.pix.expirationMinutes && <small>Validade prevista do QR Code: {settings.payments.pix.expirationMinutes} min</small>}
                        {id === 'boleto' && settings.payments.boleto.preferPix && <small>QR Code Pix sujeito à disponibilidade do provedor.</small>}
                        {id === 'credit_card' && settings.payments.card.maxInterestFreeInstallments > 1 && <small>Até {settings.payments.card.maxInterestFreeInstallments} parcelas sem juros</small>}
                      </span><strong>{money(price)}</strong>
                    </label>
                  })}
                </fieldset> : <p>Nenhuma forma de pagamento disponível para este total. Confira as regras de pagamento no painel.</p>}
              {chosenPayment === 'credit_card' && settings.payments.card.maxInstallments > 1 && <label className="field checkout-installments">Parcelas
                <select value={installments} onChange={(event) => setInstallments(Number(event.target.value))}>
                  {Array.from({ length: settings.payments.card.maxInstallments }, (_, index) => {
                    const count = index + 1
                    return <option value={count} key={count}>{count === 1 ? 'À vista' : `${count}x ${count <= settings.payments.card.maxInterestFreeInstallments ? 'sem juros' : 'com juros a calcular'}`}</option>
                  })}
                </select>
              </label>}
            </section>
          </form>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="button" className="checkout-return" onClick={() => go(0)}><ArrowLeft size={16} /> Voltar à sacola</button>
        </>}
        {step === 2 && chosenDelivery && chosenPayment && <section className="checkout-panel checkout-confirmation" aria-label="Confirmação da demonstração">
          <CircleCheck size={36} aria-hidden="true" />
          <h2>Pedido {connected ? '#' : ''}{orderId}</h2>
          <p>{formatPersonName(name)}, {connected ? 'seu pedido foi registrado neste navegador e já aparece no painel. Nenhuma cobrança real foi feita.' : 'o fluxo de compra foi concluído. Nenhuma cobrança ou entrega foi gerada.'}</p>
          {connected && chosenPayment !== 'credit_card' && <p>O pedido aguarda o pagamento por {paymentMethods[chosenPayment].label}. Nesta demonstração, confirme o pagamento no painel, em Pedidos.</p>}
          <dl>
            <div><dt>Contato</dt><dd>{email}</dd></div>
            <div><dt>Entrega</dt><dd>{chosenDelivery.label} · {deliveryTime(chosenDelivery.days)}{chosenDelivery.id !== 'retirada' && ` · CEP ${formatPostalCode(postalCode)}`}</dd></div>
            <div><dt>Pagamento</dt><dd>{paymentMethods[chosenPayment].label}{chosenPayment === 'credit_card' && installments > 1 ? ` · ${installments}x` : ''}</dd></div>
          </dl>
          {connected ? <div className="checkout-confirmation-actions">
            <Link className="checkout-primary" to={placedFor ? `${accountPath}/pedidos/${orderId}` : `${trackingPath}?pedido=${orderId}`}>Acompanhar pedido</Link>
            <Link className="checkout-secondary" to={catalogPath}>Voltar ao catálogo</Link>
          </div>
            : <button className="checkout-secondary" type="button" onClick={restart}>Iniciar nova demonstração</button>}
        </section>}
      </div>
      <aside className="checkout-panel checkout-summary" aria-labelledby="checkout-summary">
        <h2 id="checkout-summary">Resumo do pedido</h2>
        {step === 2 && <ul>{items.map(({ sku, name: productName, variantName, quantity }) => quantity > 0 && <li key={sku}>{quantity}× {productName}{variantName && ` (${variantName})`}</li>)}</ul>}
        {step < 2 && units > 0 && settings.purchase.coupon !== false && <div className="checkout-coupon">
          <form onSubmit={applyCoupon} className="checkout-coupon-form">
            <label className="field">Cupom de desconto
              <input value={couponInput} maxLength={couponCodeLimit} autoComplete="off" placeholder="Digite o código"
                onChange={(event) => { setCouponInput(event.target.value); setCouponError('') }} />
            </label>
            <button type="submit" className="checkout-secondary">Aplicar</button>
          </form>
          {couponCode && <div className="checkout-coupon-feedback">
            <p role="status">{applied ? <><strong>{applied.code}</strong> {applied.pendingShipping ? '· desconto no frete após escolher a entrega' : 'aplicado'}{automatic?.cents ? ' · substitui o desconto progressivo' : ''}</> : <strong>{couponCode}</strong>}</p>
            <button type="button" className="text-button" onClick={removeCoupon}>Remover cupom</button>
          </div>}
          {(couponError || invalidCoupon) && <Notice tone="error">{couponError || invalidCoupon}</Notice>}
        </div>}
        {step < 2 && progressive?.next && <p className="checkout-progressive" role="status">{nextTierMessage(progressive)}</p>}
        <dl aria-live="polite">
          <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
          {Boolean(progressive?.cents) && progressive && <div><dt>{progressive.name}</dt><dd>−{money(progressive.cents)}</dd></div>}
          <div><dt>Entrega</dt><dd>{chosenDelivery ? chosenDelivery.priceCents ? money(chosenDelivery.priceCents) : 'Grátis' : 'A calcular'}</dd></div>
          {applied && applied.itemsCents > 0 && <div><dt>Cupom {applied.code}</dt><dd>−{money(applied.itemsCents)}</dd></div>}
          {applied && applied.shippingCents > 0 && <div><dt>{applied.itemsCents ? 'Desconto no frete' : `Cupom ${applied.code} no frete`}</dt><dd>−{money(applied.shippingCents)}</dd></div>}
          {adjustment !== 0 && <div><dt>{adjustment < 0 ? 'Desconto no pagamento' : 'Acréscimo no pagamento'}</dt><dd>{adjustment < 0 ? '−' : '+'}{money(Math.abs(adjustment))}</dd></div>}
          <div className="checkout-grand-total"><dt>{hasInterest ? 'Total antes dos juros' : 'Total'}</dt><dd>{money(total)}</dd></div>
        </dl>
        {step === 0 && <button className="checkout-primary" type="button" disabled={!units} onClick={() => go(1)}>Continuar para entrega <ArrowRight size={18} /></button>}
        {step === 1 && <button form="checkout-demo-form" className="checkout-primary" type="submit" disabled={!chosenDelivery || !chosenPayment || Boolean(invalidCoupon)}>{connected ? 'Finalizar pedido' : 'Simular pedido'} <ArrowRight size={18} /></button>}
        <p className="checkout-demo-note"><LockKeyhole size={16} aria-hidden="true" /> Ambiente de demonstração. Use dados fictícios.</p>
      </aside>
    </div>
  </>
}

function deliveryTime(days: number) {
  return days === 0 ? 'No mesmo dia' : `${days} ${days === 1 ? 'dia útil' : 'dias úteis'}`
}

function DeliveryOption({ option, checked, onChoose }: { option: ShippingOption; checked: boolean; onChoose: (id: string) => void }) {
  const Icon = option.id === 'retirada' ? Store : Truck
  return <label className="checkout-option">
    <input type="radio" name="checkout-delivery" checked={checked} onChange={() => onChoose(option.id)} />
    <span><strong><Icon size={16} aria-hidden="true" /> {option.label}</strong><small>{deliveryTime(option.days)}</small></span>
    <strong>{option.priceCents ? money(option.priceCents) : 'Grátis'}</strong>
  </label>
}
