import { Check, ChevronRight, FileText, LogOut, MapPin, Package, Search, ShieldCheck, Truck, UserRound } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  customerStore, documentIssue, formatPostalCode, normalizeEmail, onlyDigits, passwordIssue, useCustomer,
  type CustomerAccount, type CustomerAddress,
} from './customer-store'
import { formatDocument } from './fiscal'
import { formatInvoiceNumber, useInvoices } from './invoice-store'
import { orderTotals } from './order-data'
import type { LocalOrder } from './order-store'
import { useOrders } from './order-view'
import { customerStatus, customerTimeline, isPickup, trackingStatuses, useShipments, type Shipment } from './shipment-store'
import { states } from './store-preferences'
import { formatInvoiceKey } from './stock-store'
import { withTheme } from './storefront'
import { storefrontPath } from './storefront-cart'
import { money, Notice } from './ui'

export const accountPath = `${storefrontPath}/conta`
export const trackingPath = `${storefrontPath}/rastreio`
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const dateLong = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'America/Sao_Paulo' })
const failure = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof DOMException) ? cause.message : fallback

/** Destino seguro após o login: só endereços da vitrine ou do checkout. */
export function safeCustomerReturn(value: string | null) {
  return value && (value.startsWith(storefrontPath + '/') || value === storefrontPath || value.startsWith('/checkout-demo')) && !value.startsWith('//') ? value : ''
}

function useTitle(title: string) {
  useEffect(() => { document.title = `${title} | Loja Teste` }, [title])
}

/* Entrar, criar conta e recuperar senha */

export function CustomerLogin() {
  const { account, accounts, unavailable } = useCustomer()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const register = params.get('aba') === 'cadastro'
  const target = safeCustomerReturn(params.get('r')) || withTheme(accountPath, params)
  useTitle(register ? 'Criar conta' : 'Entrar')
  if (account) return <Navigate to={target} replace />

  function tab(next: string) {
    const search = new URLSearchParams(params)
    if (next) search.set('aba', next)
    else search.delete('aba')
    setParams(search, { replace: true })
  }

  return <div className="account-auth">
    <div className="account-tabs" role="tablist" aria-label="Acesso à conta">
      <button type="button" role="tab" aria-selected={!register} onClick={() => tab('')}>Entrar</button>
      <button type="button" role="tab" aria-selected={register} onClick={() => tab('cadastro')}>Criar conta</button>
    </div>
    {unavailable && <Notice tone="error">Não foi possível ler as contas neste navegador.</Notice>}
    {register ? <RegisterForm onDone={() => navigate(target, { replace: true })} />
      : <LoginForm accounts={accounts} onDone={() => navigate(target, { replace: true })} recovery={withTheme(`${accountPath}/recuperar-senha`, params)} />}
    <p className="account-demo-note"><ShieldCheck size={16} aria-hidden="true" /> Demonstração: qualquer senha é aceita e nenhuma senha é guardada. Não use dados reais.</p>
  </div>
}

function LoginForm({ accounts, onDone, recovery }: { accounts: CustomerAccount[]; onDone: () => void; recovery: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      customerStore.login(email, password)
      onDone()
    } catch (cause) {
      setError(failure(cause, 'Não foi possível entrar neste navegador.'))
    }
  }
  return <section className="checkout-panel account-form" aria-labelledby="login-title">
    <h1 id="login-title">Entrar na sua conta</h1>
    <p>Acompanhe pedidos, salve endereços e compre mais rápido.</p>
    <form onSubmit={submit} noValidate>
      <label className="field">E-mail<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
      <label className="field">Senha<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      <Link className="account-link" to={recovery}>Esqueci minha senha</Link>
      {error && <Notice tone="error">{error}</Notice>}
      <button className="checkout-primary" type="submit">Entrar</button>
    </form>
    {accounts.length > 0 && <div className="account-demo">
      <h2>Contas de exemplo</h2>
      <ul>{accounts.slice(0, 4).map((item) => <li key={item.id}><button type="button" onClick={() => { setEmail(item.email); setPassword('demo123'); setError('') }}>{item.email}</button></li>)}</ul>
    </div>}
  </section>
}

function RegisterForm({ onDone }: { onDone: () => void }) {
  const [form, setForm] = useState({ name: '', email: '', document: '', phone: '', password: '', confirmation: '', marketing: false, terms: false })
  const [error, setError] = useState('')
  const set = (field: keyof typeof form) => (value: string | boolean) => setForm((current) => ({ ...current, [field]: value }))
  const passwordProblem = form.password ? passwordIssue(form.password) : ''
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (form.password !== form.confirmation) {
      setError('A confirmação não confere com a senha.')
      return
    }
    try {
      customerStore.register(form)
      onDone()
    } catch (cause) {
      setError(failure(cause, 'Não foi possível criar a conta neste navegador.'))
    }
  }
  return <section className="checkout-panel account-form" aria-labelledby="register-title">
    <h1 id="register-title">Criar conta</h1>
    <p>Leva menos de um minuto. O CPF é opcional agora e pode ser pedido para emitir a nota fiscal.</p>
    <form onSubmit={submit} noValidate>
      <label className="field">Nome completo<input autoComplete="name" maxLength={120} value={form.name} onChange={(event) => set('name')(event.target.value)} required /></label>
      <label className="field">E-mail<input type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(event) => set('email')(event.target.value)} required /></label>
      <div className="checkout-fields">
        <label className="field">CPF (opcional)<input inputMode="numeric" maxLength={18} value={form.document} onChange={(event) => set('document')(event.target.value)} /></label>
        <label className="field">Celular (opcional)<input type="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={(event) => set('phone')(event.target.value)} /></label>
        <label className="field">Senha<input type="password" autoComplete="new-password" value={form.password} onChange={(event) => set('password')(event.target.value)} required aria-invalid={Boolean(passwordProblem) || undefined} /></label>
        <label className="field">Confirme a senha<input type="password" autoComplete="new-password" value={form.confirmation} onChange={(event) => set('confirmation')(event.target.value)} required /></label>
      </div>
      <small className={passwordProblem ? 'field-hint' : undefined}>{passwordProblem || 'Mínimo de 8 caracteres, com letras e números.'}</small>
      <label className="account-check"><input type="checkbox" checked={form.marketing} onChange={(event) => set('marketing')(event.target.checked)} /> Quero receber ofertas e novidades por e-mail.</label>
      <label className="account-check"><input type="checkbox" checked={form.terms} onChange={(event) => set('terms')(event.target.checked)} /> Li e aceito os termos de uso e a política de privacidade.</label>
      {error && <Notice tone="error">{error}</Notice>}
      <button className="checkout-primary" type="submit">Criar conta</button>
    </form>
  </section>
}

export function CustomerPasswordRecovery() {
  const [params] = useSearchParams()
  const [sent, setSent] = useState(false)
  useTitle('Recuperar senha')
  return <div className="account-auth">
    <section className="checkout-panel account-form" aria-labelledby="recovery-title">
      <h1 id="recovery-title">Recuperar senha</h1>
      {sent ? <Notice>Se houver uma conta com esse e-mail, enviaremos um link para criar uma nova senha. Nesta demonstração, nenhum e-mail é enviado.</Notice>
        : <form onSubmit={(event) => { event.preventDefault(); setSent(true) }}>
          <p>Informe o e-mail da sua conta.</p>
          <label className="field">E-mail<input type="email" autoComplete="email" required /></label>
          <button className="checkout-primary" type="submit">Enviar link</button>
        </form>}
      <Link className="account-link" to={withTheme(`${accountPath}/entrar`, params)}>Voltar para entrar</Link>
    </section>
  </div>
}

/* Área logada */

export function CustomerArea() {
  const { account } = useCustomer()
  const location = useLocation()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  if (!account) return <Navigate to={withTheme(`${accountPath}/entrar?r=${encodeURIComponent(location.pathname + location.search)}`, params)} replace />
  const link = (path: string) => withTheme(path, params)
  return <div className="account-layout">
    <aside className="account-sidebar">
      <p className="account-hello">Olá, <strong>{account.name.split(' ')[0]}</strong></p>
      <nav aria-label="Minha conta">
        <NavLink end to={link(accountPath)}><UserRound size={17} aria-hidden="true" /> Resumo</NavLink>
        <NavLink to={link(`${accountPath}/pedidos`)}><Package size={17} aria-hidden="true" /> Meus pedidos</NavLink>
        <NavLink to={link(`${accountPath}/enderecos`)}><MapPin size={17} aria-hidden="true" /> Endereços</NavLink>
        <NavLink to={link(`${accountPath}/dados`)}><ShieldCheck size={17} aria-hidden="true" /> Meus dados</NavLink>
        <button type="button" onClick={() => { customerStore.logout(); navigate(link(storefrontPath), { replace: true }) }}><LogOut size={17} aria-hidden="true" /> Sair</button>
      </nav>
    </aside>
    <div className="account-content"><Outlet /></div>
  </div>
}

function useAccountOrders(account: CustomerAccount) {
  const { orders, unavailable } = useOrders()
  const { shipments } = useShipments()
  const mine = orders.filter((order) => order.customerId === account.id).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  return { orders: mine, shipments, unavailable }
}

function useAccount() {
  const { account } = useCustomer()
  return account!
}

export function CustomerOverview() {
  const account = useAccount()
  const [params] = useSearchParams()
  const { orders, shipments } = useAccountOrders(account)
  const active = orders.filter((order) => order.status !== 'entregue' && order.status !== 'cancelado')
  const latest = orders[0]
  const address = account.addresses.find((item) => item.id === account.defaultAddressId)
  useTitle('Minha conta')
  return <div className="account-stack">
    <h1>Minha conta</h1>
    {account.deletionRequestedAt && <Notice tone="error">Você pediu a exclusão da conta em {dateLong.format(new Date(account.deletionRequestedAt))}. A loja responderá pelo e-mail cadastrado.</Notice>}
    <div className="account-summary">
      <SummaryCard title="Pedidos em andamento" value={String(active.length)} to={withTheme(`${accountPath}/pedidos`, params)} />
      <SummaryCard title="Endereço principal" value={address ? `${address.city} – ${address.state}` : 'Nenhum'} to={withTheme(`${accountPath}/enderecos`, params)} />
      <SummaryCard title="E-mail" value={<>{account.email.split('@')[0]}<wbr />@{account.email.split('@')[1]}</>} to={withTheme(`${accountPath}/dados`, params)} />
    </div>
    <section className="checkout-panel" aria-labelledby="latest-title">
      <h2 id="latest-title">Último pedido</h2>
      {latest ? <OrderCard order={latest} shipment={shipments.find((item) => item.orderId === latest.id)} /> : <EmptyOrders />}
    </section>
  </div>
}

function SummaryCard({ title, value, to }: { title: string; value: ReactNode; to: string }) {
  return <Link className="checkout-panel account-summary-card" to={to}><small>{title}</small><strong>{value}</strong><ChevronRight size={18} aria-hidden="true" /></Link>
}

function EmptyOrders() {
  const [params] = useSearchParams()
  return <div className="account-empty"><p>Você ainda não fez pedidos com esta conta.</p><Link className="checkout-secondary" to={withTheme(storefrontPath, params)}>Ver produtos</Link></div>
}

function OrderCard({ order, shipment }: { order: LocalOrder; shipment?: Shipment }) {
  const [params] = useSearchParams()
  const status = customerStatus(order, shipment)
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0)
  return <Link className="account-order" to={withTheme(`${accountPath}/pedidos/${order.id}`, params)}>
    <span><strong>Pedido #{order.id}</strong><small>{dateLong.format(new Date(order.date))} · {count} {count === 1 ? 'item' : 'itens'}</small></span>
    <span className={`account-status tone-${status.tone}`}>{status.label}</span>
    <strong className="account-order-total">{money(orderTotals(order).total)}</strong>
    <ChevronRight size={18} aria-hidden="true" />
  </Link>
}

export function CustomerOrders() {
  const account = useAccount()
  const { orders, shipments, unavailable } = useAccountOrders(account)
  useTitle('Meus pedidos')
  return <div className="account-stack">
    <h1>Meus pedidos</h1>
    {unavailable && <Notice tone="error">O histórico local está indisponível.</Notice>}
    <section className="checkout-panel account-orders" aria-label="Pedidos">
      {orders.length ? orders.map((order) => <OrderCard key={order.id} order={order} shipment={shipments.find((item) => item.orderId === order.id)} />) : <EmptyOrders />}
    </section>
  </div>
}

export function CustomerOrderDetail() {
  const account = useAccount()
  const { id } = useParams()
  const [params] = useSearchParams()
  const { orders, shipments } = useAccountOrders(account)
  const order = orders.find((item) => item.id === id)
  useTitle(`Pedido #${id}`)
  if (!order) return <div className="account-stack"><h1>Pedido não encontrado</h1><p>Confira o número ou veja a lista de pedidos.</p>
    <Link className="checkout-secondary" to={withTheme(`${accountPath}/pedidos`, params)}>Meus pedidos</Link></div>
  return <div className="account-stack">
    <Link className="account-link" to={withTheme(`${accountPath}/pedidos`, params)}>← Meus pedidos</Link>
    <OrderTracking order={order} shipment={shipments.find((item) => item.orderId === order.id)} full />
  </div>
}

/** Acompanhamento do pedido. `full` mostra endereço completo, pagamento e nota (só para o dono da conta). */
function OrderTracking({ order, shipment, full }: { order: LocalOrder; shipment?: Shipment; full: boolean }) {
  const { invoices } = useInvoices()
  const status = customerStatus(order, shipment)
  const steps = customerTimeline(order, shipment)
  const { subtotal, total } = orderTotals(order)
  const invoice = invoices.find((item) => item.orderId === order.id && item.status === 'autorizada')
  const events = [...(shipment?.events ?? [])].reverse()
  const current = steps.findIndex((step) => !step.date)

  return <>
    <header className="account-order-heading">
      <div><h1>Pedido #{order.id}</h1><p>Feito em {dateTime.format(new Date(order.date))}</p></div>
      <span className={`account-status tone-${status.tone}`}>{status.label}</span>
    </header>
    {order.status === 'cancelado' ? <Notice tone="error">Este pedido foi cancelado. Se houve pagamento, o estorno segue o prazo do meio de pagamento.</Notice>
      : <ol className="account-timeline" aria-label="Andamento do pedido">
        {steps.map((step, index) => <li key={step.key} data-done={Boolean(step.date)} aria-current={index === current ? 'step' : undefined}>
          <span aria-hidden="true">{step.date ? <Check size={14} /> : index + 1}</span>
          <strong>{step.label}</strong>
          {step.date && <time dateTime={step.date}>{dateTime.format(new Date(step.date))}</time>}
        </li>)}
      </ol>}
    {full && order.paymentStatus === 'Aguardando pagamento' && order.status !== 'cancelado' && <Notice tone="info">
      Aguardando pagamento por {order.payment}. O pedido é preparado depois da confirmação. Nesta demonstração, o QR Code e o boleto não são gerados.</Notice>}
    {shipment?.label && <section className="checkout-panel" aria-labelledby="tracking-title">
      <h2 id="tracking-title"><Truck size={20} aria-hidden="true" /> Rastreamento</h2>
      <p>{shipment.carrier === 'correios-pac' || shipment.carrier === 'correios-sedex' ? 'Correios' : 'Transportadora'} · código <strong className="code">{shipment.label.trackingCode}</strong></p>
      {events.length ? <ol className="account-events">{events.map((event) => <li key={event.date + event.status}>
        <strong>{trackingStatuses[event.status].customer}</strong>
        <span>{event.location}</span>
        <time dateTime={event.date}>{dateTime.format(new Date(event.date))}</time>
      </li>)}</ol> : <p>O rastreio começa a ser atualizado depois da postagem.</p>}
    </section>}
    {shipment?.carrier === 'retirada' && shipment.packedAt && order.status === 'separacao' && <Notice>Seu pedido está pronto para retirada na loja. Leve um documento com foto.</Notice>}
    <div className="account-columns">
      <section className="checkout-panel" aria-labelledby="items-title">
        <h2 id="items-title">Itens</h2>
        <ul className="account-items">{order.items.map((item) => <li key={item.sku}>
          <span>{item.quantity}× {item.name}{item.variant && <small>{item.variant}</small>}</span>
          {full && <strong>{money(item.unitPrice * item.quantity)}</strong>}
        </li>)}</ul>
        {full && <dl className="account-totals">
          <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
          <div><dt>Frete</dt><dd>{order.shipping ? money(order.shipping) : 'Grátis'}</dd></div>
          {order.discount > 0 && <div><dt>Desconto</dt><dd>−{money(order.discount)}</dd></div>}
          <div className="account-total"><dt>Total</dt><dd>{money(total)}</dd></div>
        </dl>}
      </section>
      <div className="account-stack">
        <section className="checkout-panel" aria-labelledby="delivery-title">
          <h2 id="delivery-title">Entrega</h2>
          <p><strong>{order.shippingMethod}</strong></p>
          {isPickup(order) ? <p>Retirada na loja</p> : <p>{full ? order.address : order.address.split('·').at(-1)?.trim()}{full && order.postalCode && ` · CEP ${formatPostalCode(order.postalCode)}`}</p>}
        </section>
        {full && <section className="checkout-panel" aria-labelledby="payment-title">
          <h2 id="payment-title">Pagamento</h2>
          <p>{order.payment}{order.installments && order.installments > 1 ? ` em ${order.installments}x` : ''} · {order.paymentStatus}</p>
        </section>}
        {full && <section className="checkout-panel" aria-labelledby="invoice-title">
          <h2 id="invoice-title"><FileText size={20} aria-hidden="true" /> Nota fiscal</h2>
          {invoice ? <>
            <p>NF-e nº {formatInvoiceNumber(invoice.number)}, série {invoice.series}</p>
            {invoice.accessKey && <p className="code account-key">{formatInvoiceKey(invoice.accessKey)}</p>}
            <button type="button" className="checkout-secondary" disabled title="Disponível quando o backend gerar o DANFE">Baixar DANFE (PDF)</button>
          </> : <p>A nota fiscal fica disponível aqui depois de emitida.</p>}
        </section>}
      </div>
    </div>
  </>
}

/* Endereços */

export const emptyAddress = (name: string): CustomerAddress => ({
  id: '', label: '', recipient: name, postalCode: '', street: '', number: '', complement: '', district: '', city: '', state: '',
})

export function CustomerAddresses() {
  const account = useAccount()
  const [editing, setEditing] = useState<CustomerAddress>()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  useTitle('Endereços')

  function act(action: () => unknown, message: string) {
    setNotice('')
    setError('')
    try {
      action()
      setNotice(message)
      return true
    } catch (cause) {
      setError(failure(cause, 'Não foi possível salvar neste navegador.'))
      return false
    }
  }

  return <div className="account-stack">
    <div className="account-heading-row"><h1>Endereços</h1>
      {!editing && <button type="button" className="checkout-secondary" onClick={() => { setEditing(emptyAddress(account.name)); setNotice('') }}>Novo endereço</button>}</div>
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    {editing ? <AddressEditor key={editing.id || 'novo'} address={editing} isDefault={editing.id === account.defaultAddressId}
      onCancel={() => setEditing(undefined)}
      onSave={(address, makeDefault) => {
        if (act(() => customerStore.saveAddress(account.id, { ...address, id: address.id || `end-${crypto.randomUUID().slice(0, 8)}` }, makeDefault), 'Endereço salvo.')) setEditing(undefined)
      }} />
      : account.addresses.length ? <div className="account-addresses">{account.addresses.map((address) => <article key={address.id} className="checkout-panel account-address">
        <h2>{address.label}{address.id === account.defaultAddressId && <small className="account-status tone-purple">Principal</small>}</h2>
        <p>{address.recipient}</p>
        <p>{address.street}, {address.number}{address.complement && ` – ${address.complement}`}</p>
        <p>{address.district} · {address.city} – {address.state} · CEP {formatPostalCode(address.postalCode)}</p>
        <div className="account-actions">
          <button type="button" className="account-link" onClick={() => { setEditing(address); setNotice('') }}>Editar</button>
          {address.id !== account.defaultAddressId && <button type="button" className="account-link" onClick={() => act(() => customerStore.saveAddress(account.id, address, true), 'Endereço principal alterado.')}>Tornar principal</button>}
          <button type="button" className="account-link" onClick={() => { if (window.confirm('Remover este endereço?')) act(() => customerStore.removeAddress(account.id, address.id), 'Endereço removido.') }}>Remover</button>
        </div>
      </article>)}</div>
        : <section className="checkout-panel account-empty"><p>Nenhum endereço salvo. Ele também pode ser salvo ao finalizar uma compra.</p></section>}
  </div>
}

function AddressEditor({ address, isDefault, onSave, onCancel }: {
  address: CustomerAddress; isDefault: boolean; onSave: (address: CustomerAddress, makeDefault: boolean) => void; onCancel: () => void
}) {
  const [draft, setDraft] = useState(address)
  const [makeDefault, setMakeDefault] = useState(isDefault)
  return <form className="checkout-panel account-form" onSubmit={(event) => { event.preventDefault(); onSave(draft, makeDefault) }}>
    <h2>{address.id ? 'Editar endereço' : 'Novo endereço'}</h2>
    <AddressFields value={draft} onChange={setDraft} withLabel />
    <label className="account-check"><input type="checkbox" checked={makeDefault} disabled={isDefault} onChange={(event) => setMakeDefault(event.target.checked)} /> Usar como endereço principal</label>
    <div className="account-actions"><button type="submit" className="checkout-primary">Salvar endereço</button><button type="button" className="checkout-secondary" onClick={onCancel}>Cancelar</button></div>
  </form>
}

/** Campos de endereço, usados na conta e no checkout. A busca automática pelo CEP depende do backend (ex.: ViaCEP). */
export function AddressFields({ value, onChange, withLabel = false, lockedPostalCode = false }: {
  value: CustomerAddress; onChange: (address: CustomerAddress) => void; withLabel?: boolean; lockedPostalCode?: boolean
}) {
  const set = (field: keyof CustomerAddress) => (event: { target: { value: string } }) => onChange({ ...value, [field]: event.target.value })
  return <div className="checkout-fields account-address-fields">
    {withLabel && <label className="field">Identificação<input value={value.label} maxLength={30} placeholder="Casa, Trabalho…" onChange={set('label')} /></label>}
    <label className="field">Quem vai receber<input value={value.recipient} autoComplete="name" maxLength={120} required onChange={set('recipient')} /></label>
    <label className="field">CEP<input value={lockedPostalCode ? formatPostalCode(value.postalCode) : value.postalCode} inputMode="numeric" autoComplete="postal-code" maxLength={9} required readOnly={lockedPostalCode} onChange={set('postalCode')} /></label>
    <label className="field account-wide">Rua<input value={value.street} autoComplete="address-line1" maxLength={120} required onChange={set('street')} /></label>
    <label className="field">Número<input value={value.number} maxLength={20} required onChange={set('number')} /></label>
    <label className="field">Complemento<input value={value.complement} autoComplete="address-line2" maxLength={60} onChange={set('complement')} /></label>
    <label className="field">Bairro<input value={value.district} maxLength={60} required onChange={set('district')} /></label>
    <label className="field">Cidade<input value={value.city} autoComplete="address-level2" maxLength={60} required onChange={set('city')} /></label>
    <label className="field">Estado
      <select value={value.state} required onChange={set('state')}><option value="">Selecione</option>{states.map((state) => <option key={state}>{state}</option>)}</select>
    </label>
  </div>
}


/* Meus dados */

export function CustomerProfile() {
  const account = useAccount()
  const [profile, setProfile] = useState({ name: account.name, phone: account.phone, document: account.document ? formatDocument(account.document) : '', marketing: account.marketing })
  const [passwords, setPasswords] = useState({ current: '', next: '', confirmation: '' })
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  useTitle('Meus dados')

  function act(action: () => unknown, message: string) {
    setNotice('')
    setError('')
    try {
      action()
      setNotice(message)
      return true
    } catch (cause) {
      setError(failure(cause, 'Não foi possível salvar neste navegador.'))
      return false
    }
  }

  return <div className="account-stack">
    <h1>Meus dados</h1>
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <form className="checkout-panel account-form" onSubmit={(event) => { event.preventDefault(); act(() => customerStore.saveProfile(account.id, profile), 'Dados atualizados.') }}>
      <h2>Dados pessoais</h2>
      <div className="checkout-fields">
        <label className="field account-wide">Nome completo<input value={profile.name} maxLength={120} required onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label>
        <label className="field">E-mail<input value={account.email} readOnly aria-describedby="email-note" /></label>
        <label className="field">Celular<input type="tel" value={profile.phone} maxLength={20} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></label>
        <label className="field">CPF ou CNPJ<input inputMode="numeric" value={profile.document} maxLength={18} aria-invalid={Boolean(documentIssue(profile.document)) || undefined} onChange={(event) => setProfile({ ...profile, document: event.target.value })} /></label>
      </div>
      <small id="email-note">Para trocar o e-mail, a loja precisa confirmar o novo endereço. Isso depende do backend.</small>
      <label className="account-check"><input type="checkbox" checked={profile.marketing} onChange={(event) => setProfile({ ...profile, marketing: event.target.checked })} /> Receber ofertas e novidades por e-mail</label>
      <button type="submit" className="checkout-primary">Salvar dados</button>
    </form>
    <form className="checkout-panel account-form" onSubmit={(event) => {
      event.preventDefault()
      if (act(() => customerStore.changePassword(passwords.current, passwords.next, passwords.confirmation), 'Senha validada. Nesta demonstração, nada é alterado.')) setPasswords({ current: '', next: '', confirmation: '' })
    }}>
      <h2>Alterar senha</h2>
      <div className="checkout-fields">
        <label className="field account-wide">Senha atual<input type="password" autoComplete="current-password" value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} /></label>
        <label className="field">Nova senha<input type="password" autoComplete="new-password" value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} /></label>
        <label className="field">Confirme a nova senha<input type="password" autoComplete="new-password" value={passwords.confirmation} onChange={(event) => setPasswords({ ...passwords, confirmation: event.target.value })} /></label>
      </div>
      <button type="submit" className="checkout-secondary">Alterar senha</button>
    </form>
    <section className="checkout-panel account-form" aria-labelledby="privacy-title">
      <h2 id="privacy-title">Privacidade</h2>
      <p>Você pode pedir uma cópia dos seus dados ou a exclusão da conta. Pedidos e notas fiscais são mantidos pelo prazo exigido em lei.</p>
      {account.deletionRequestedAt ? <Notice>Exclusão solicitada em {dateLong.format(new Date(account.deletionRequestedAt))}.</Notice>
        : <button type="button" className="checkout-secondary" onClick={() => {
          if (window.confirm('Pedir a exclusão da sua conta? A loja confirmará pelo e-mail cadastrado.')) act(() => customerStore.requestDeletion(account.id), 'Pedido de exclusão registrado.')
        }}>Pedir exclusão da conta</button>}
    </section>
  </div>
}

/* Rastreio público, sem login */

export function PublicTracking() {
  const [params, setParams] = useSearchParams()
  const { orders } = useOrders()
  const { shipments } = useShipments()
  const [number, setNumber] = useState(params.get('pedido') ?? '')
  const [email, setEmail] = useState('')
  const [found, setFound] = useState<string>()
  const [error, setError] = useState('')
  const order = found ? orders.find((item) => item.id === found) : undefined
  useTitle('Acompanhar pedido')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const match = orders.find((item) => item.id === onlyDigits(number) && item.email === normalizeEmail(email))
    // Mensagem única para não revelar se o pedido existe. No backend, limite as tentativas por IP.
    setError(match ? '' : 'Não encontramos um pedido com esse número e e-mail.')
    setFound(match?.id)
    if (match) setParams((current) => { const next = new URLSearchParams(current); next.set('pedido', match.id); return next }, { replace: true })
  }

  return <div className="account-public">
    <section className="checkout-panel account-form" aria-labelledby="track-title">
      <h1 id="track-title"><Search size={22} aria-hidden="true" /> Acompanhar pedido</h1>
      <p>Informe o número do pedido e o e-mail usado na compra.</p>
      <form onSubmit={submit} className="account-track-form">
        <label className="field">Número do pedido<input value={number} inputMode="numeric" maxLength={12} required onChange={(event) => setNumber(event.target.value)} /></label>
        <label className="field">E-mail<input type="email" value={email} autoComplete="email" maxLength={254} required onChange={(event) => setEmail(event.target.value)} /></label>
        <button type="submit" className="checkout-primary">Consultar</button>
      </form>
      {error && <Notice tone="error">{error}</Notice>}
      <p className="account-demo-note">Exemplo: pedido 1046 com beatriz@example.com.</p>
    </section>
    {order && <div className="account-stack"><OrderTracking order={order} shipment={shipments.find((item) => item.orderId === order.id)} full={false} /></div>}
  </div>
}

export function AccountShortcut({ children }: { children?: ReactNode }) {
  const { account } = useCustomer()
  const [params] = useSearchParams()
  return <Link className="storefront-account" to={withTheme(account ? accountPath : `${accountPath}/entrar`, params)}>
    <UserRound size={18} aria-hidden="true" /> {account ? account.name.split(' ')[0] : 'Entrar'}{children}
  </Link>
}
