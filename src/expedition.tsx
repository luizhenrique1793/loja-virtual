import { Boxes, CircleAlert, ClipboardCheck, MapPin, PackageCheck, Printer, Send, Store, Tag, Truck, UserRound } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useAccess } from './access'
import { DecimalField } from './payment-rules'
import { formatPostalCode } from './customer-store'
import { formatInvoiceNumber, useInvoices, type Invoice } from './invoice-store'
import type { LocalOrder } from './order-store'
import { OrderDate, OrderStorageNotice, useOrders } from './order-view'
import { useCatalog } from './products'
import {
  carriers, isPickup, packageIssues, shipmentStage, shipmentStore, stages, suggestedCarrier, suggestedPackage, trackingStatuses, useShipments,
  type CarrierId, type PackageSize, type Shipment, type Stage, type TrackingStatus,
} from './shipment-store'
import { readPreferences, storeProfile } from './store-preferences'
import { Badge, EmptyState, FilterGroup, ListFooter, MissingPage, Notice, PageHeading, PanelHeading, SearchField, Stat, listLocation, listPage, money, pageSize, searchKey } from './ui'

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const destination = (address: string) => address.split('·').at(-1)?.trim() ?? address
const units = (order: LocalOrder) => order.items.reduce((sum, item) => sum + item.quantity, 0)
const authorizedInvoice = (invoices: Invoice[], orderId: string) => invoices.find((invoice) => invoice.orderId === orderId && invoice.status === 'autorizada')
const failure = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof DOMException) ? cause.message : fallback

export function ShippingQueue() {
  const { orders, unavailable } = useOrders()
  const { shipments, unavailable: shipmentsUnavailable } = useShipments()
  const { invoices } = useInvoices()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const query = params.get('busca') ?? ''
  const selected = (params.get('etapa') ?? 'separar') as Stage | ''
  const rows = orders.flatMap((order) => {
    const shipment = shipments.find((item) => item.orderId === order.id)
    const stage = shipmentStage(order, shipment)
    return stage ? [{ order, shipment, stage }] : []
  })
  const key = searchKey(query).replace(/^#/, '')
  const searched = rows.filter(({ order, shipment }) => searchKey(`${order.id} ${order.customer} ${shipment?.label?.trackingCode ?? ''}`).includes(key))
  const matching = searched.filter(({ stage }) => !selected || stage === selected)
  const page = listPage(params.get('pagina'), matching.length)
  const awaitingPayment = orders.filter((order) => order.status === 'aberto' && order.paymentStatus !== 'Pago').length

  function filter(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    next.delete('pagina')
    for (const [field, value] of Object.entries(changes)) {
      if (value || field === 'etapa') next.set(field, value)
      else next.delete(field)
    }
    setParams(next, { replace: true })
  }

  return <>
    <PageHeading title="Expedição" description="Separe, embale, gere etiquetas e acompanhe a entrega dos pedidos pagos." />
    {unavailable && <OrderStorageNotice />}
    {shipmentsUnavailable && <Notice tone="error">Os dados locais de expedição estão indisponíveis. Exibindo exemplos.</Notice>}
    <div className="stats" aria-label="Resumo da expedição">
      <Stat icon={<ClipboardCheck size={20} />} tone="amber" label="Para separar" value={rows.filter(({ stage }) => stage === 'separar').length} />
      <Stat icon={<Tag size={20} />} tone="blue" label="Aguardando postagem ou retirada" value={rows.filter(({ stage }) => stage === 'postagem' || stage === 'retirada').length} />
      <Stat icon={<Truck size={20} />} tone="purple" label="Em trânsito" value={rows.filter(({ stage }) => stage === 'transito').length} />
    </div>
    {awaitingPayment > 0 && <p className="field-note">{awaitingPayment} {awaitingPayment === 1 ? 'pedido aguarda' : 'pedidos aguardam'} pagamento e {awaitingPayment === 1 ? 'entrará' : 'entrarão'} na fila após a confirmação.</p>}
    <FilterGroup label="Filtrar por etapa" selected={selected} onSelect={(etapa) => filter({ etapa })}
      options={[...Object.entries(stages).map(([value, stage]) => ({ value, label: stage.label, count: searched.filter((row) => row.stage === value).length })),
        { value: '', label: 'Todas', count: searched.length }]} />
    <section className="panel" aria-label="Fila de expedição">
      <div className="filters order-search">
        <SearchField caption="Buscar" label="Número, cliente ou rastreio" value={query} onChange={(value) => filter({ busca: value })} />
      </div>
      {matching.length ? <div className="table-wrap">
        <table className="record-table" aria-label="Pedidos na expedição">
          <thead><tr><th scope="col">Pedido</th><th scope="col">Destino</th><th scope="col">Envio</th><th scope="col" className="align-end">Itens</th><th scope="col">NF-e</th><th scope="col">Etapa</th></tr></thead>
          <tbody>{matching.slice((page - 1) * pageSize, page * pageSize).map(({ order, shipment, stage }) => {
            const invoice = authorizedInvoice(invoices, order.id)
            return <tr key={order.id}>
              <th scope="row" className="record-primary">
                <Link to={`/expedicao/${order.id}`} state={{ returnTo: location.pathname + location.search }}>#{order.id}</Link>
                <span className="record-meta">{order.customer} · <OrderDate date={order.date} /></span>
              </th>
              <td data-label="Destino">{isPickup(order) ? 'Retirada na loja' : destination(order.address)}</td>
              <td data-label="Envio">{carriers[shipment?.carrier ?? suggestedCarrier(order)].label}{shipment?.label && <span className="record-meta code">{shipment.label.trackingCode}</span>}</td>
              <td data-label="Itens" className="metric align-end">{units(order)}</td>
              <td data-label="NF-e">{invoice ? <Badge tone="green">Nº {formatInvoiceNumber(invoice.number)}</Badge> : <Badge tone="neutral">Sem nota</Badge>}</td>
              <td data-label="Etapa"><Badge tone={stages[stage].tone}>{stages[stage].label}</Badge></td>
            </tr>
          })}</tbody>
        </table>
      </div> : <EmptyState title="Nenhum pedido nesta etapa" description="Pedidos pagos entram na fila para separar automaticamente." />}
      <ListFooter count={matching.length} page={page} label={matching.length === 1 ? 'pedido' : 'pedidos'} onPage={(value) => {
        const next = new URLSearchParams(params)
        if (value === 1) next.delete('pagina')
        else next.set('pagina', String(value))
        setParams(next, { replace: true })
      }} />
    </section>
  </>
}

export function ShipmentDetail() {
  const { id } = useParams()
  return <ShipmentRecord key={id} id={id} />
}

function ShipmentRecord({ id }: { id?: string }) {
  const { orders } = useOrders()
  const { shipments } = useShipments()
  const { invoices } = useInvoices()
  const { products } = useCatalog()
  const { can } = useAccess()
  const location = useLocation()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const order = orders.find((item) => item.id === id)
  if (!order) return <MissingPage type="order" />
  const shipment = shipments.find((item) => item.orderId === order.id)
  const stage = shipmentStage(order, shipment)
  const editable = can('expedicao', 'editar')
  const invoice = authorizedInvoice(invoices, order.id)
  const pickup = isPickup(order)

  function run(action: () => unknown, message: string) {
    setNotice('')
    setError('')
    try {
      action()
      setNotice(message)
    } catch (cause) {
      setError(failure(cause, 'Não foi possível atualizar a expedição neste navegador.'))
    }
  }

  return <>
    <Link className="back-link" to={listLocation(location.state, '/expedicao')}>Voltar à expedição</Link>
    <PageHeading title={`Expedição do pedido #${order.id}`} description={`${order.customer} · ${order.shippingMethod}`}
      action={<div className="heading-actions">
        {stage ? <Badge tone={stages[stage].tone}>{stages[stage].label}</Badge> : <Badge tone="neutral">Fora da fila</Badge>}
        <Link className="button button-secondary" to={`/pedidos/${order.id}`}>Ver pedido</Link>
      </div>} />
    {!stage && <Notice tone="error">{order.status === 'cancelado' ? 'Pedido cancelado: não deve ser enviado.' : 'Pedido aguardando pagamento. A separação começa depois da confirmação.'}</Notice>}
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="detail-grid">
      <div className="detail-stack">
        <PickingStep order={order} shipment={shipment} editable={editable && Boolean(stage)} products={products} run={run} />
        {!pickup && <LabelStep order={order} shipment={shipment} invoice={invoice} editable={editable} run={run} />}
        <PostingStep order={order} shipment={shipment} pickup={pickup} editable={editable} run={run} />
        <TrackingStep order={order} shipment={shipment} editable={editable} run={run} />
      </div>
      <div className="detail-stack">
        <InfoPanel icon={<UserRound size={19} />} title="Destinatário">
          <strong>{order.customer}</strong>
          {pickup ? <p>Retirada na loja</p> : <><p>{order.address}</p><p>CEP {order.postalCode ? formatPostalCode(order.postalCode) : 'não informado'}</p></>}
          {order.phone && <p>{order.phone}</p>}
        </InfoPanel>
        <InfoPanel icon={<Boxes size={19} />} title="Pedido">
          <ul className="plain-list">{order.items.map((item) => <li key={item.sku}>{item.quantity}× {item.name}{item.variant && ` (${item.variant})`}</li>)}</ul>
          <p>{invoice ? `NF-e nº ${formatInvoiceNumber(invoice.number)} autorizada` : 'Sem NF-e autorizada'}</p>
        </InfoPanel>
        <SenderPanel />
      </div>
    </div>
  </>
}

type Run = (action: () => unknown, message: string) => void

function StepPanel({ number, title, icon, done, children }: { number: number; title: string; icon: ReactNode; done: boolean; children: ReactNode }) {
  return <section className="panel shipment-step" data-done={done} aria-labelledby={`step-${number}`}>
    <PanelHeading id={`step-${number}`} title={`${number}. ${title}`} icon={icon} action={done ? <Badge tone="green">Concluído</Badge> : undefined} />
    <div className="shipment-step-body">{children}</div>
  </section>
}

function PickingStep({ order, shipment, editable, products, run }: { order: LocalOrder; shipment?: Shipment; editable: boolean; products: Parameters<typeof suggestedPackage>[1]; run: Run }) {
  const [checked, setChecked] = useState<string[]>(shipment?.checked ?? [])
  const [carrier, setCarrier] = useState<CarrierId>(shipment?.carrier ?? suggestedCarrier(order))
  const [size, setSize] = useState<PackageSize>(shipment?.package ?? suggestedPackage(order, products))
  const packed = Boolean(shipment?.packedAt)
  const picking = order.status === 'separacao'
  const pickup = isPickup(order)
  const issues = packageIssues(size, carrier)

  if (order.status === 'aberto') return <StepPanel number={1} title="Separação e embalagem" icon={<ClipboardCheck size={18} />} done={false}>
    <p>Inicie a separação para conferir os itens e preparar a embalagem.</p>
    {editable && order.paymentStatus === 'Pago' && <button type="button" className="button button-primary" onClick={() => run(() => shipmentStore.startPicking(order.id), 'Separação iniciada.')}>Iniciar separação</button>}
  </StepPanel>

  const locked = !editable || !picking || packed
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    run(() => shipmentStore.pack(order.id, { carrier, checked, package: size }), pickup ? 'Pedido conferido e pronto para retirada.' : 'Conferência e embalagem registradas.')
  }

  return <StepPanel number={1} title="Separação e embalagem" icon={<ClipboardCheck size={18} />} done={packed || !picking}>
    <form onSubmit={submit} className="shipment-form">
      <fieldset className="shipment-checklist" disabled={locked}>
        <legend>Confira cada item na prateleira</legend>
        {order.items.map((item) => <label key={item.sku} className="shipment-check">
          <input type="checkbox" checked={checked.includes(item.sku) || (!picking && order.status !== 'aberto')}
            onChange={(event) => setChecked((current) => event.target.checked ? [...current, item.sku] : current.filter((sku) => sku !== item.sku))} />
          <span><strong>{item.quantity}× {item.name}{item.variant && ` (${item.variant})`}</strong><small className="code">{item.sku}</small></span>
        </label>)}
      </fieldset>
      <fieldset className="form-grid shipment-package" disabled={locked}>
        <label className="field">Forma de envio
          <select value={carrier} onChange={(event) => setCarrier(event.target.value as CarrierId)}>
            {(Object.keys(carriers) as CarrierId[]).filter((id) => (id === 'retirada') === pickup).map((id) => <option key={id} value={id}>{carriers[id].label}</option>)}
          </select>
          <span className="field-note">Cliente escolheu: {order.shippingMethod}</span>
        </label>
        {!pickup && ([['weight', 'Peso (kg)', 0.001], ['length', 'Comprimento (cm)', 0.1], ['width', 'Largura (cm)', 0.1], ['height', 'Altura (cm)', 0.1]] as const).map(([field, label, step]) =>
          <label className="field" key={field}>{label}
            <input type="number" min="0" step={step} value={size[field] || ''} onChange={(event) => setSize({ ...size, [field]: Number(event.target.value) })} />
          </label>)}
      </fieldset>
      {!pickup && !packed && picking && <p className="field-note">Medidas sugeridas pelos dados de envio dos produtos. Ajuste conforme a caixa usada.</p>}
      {!locked && issues.length > 0 && <ul className="field-issues">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
      {editable && picking && <div className="form-actions-inline">
        {!packed && <button type="submit" className="button button-primary" disabled={checked.length < order.items.length || issues.length > 0}>
          <PackageCheck size={18} aria-hidden="true" /> {pickup ? 'Concluir conferência' : 'Concluir conferência e embalagem'}</button>}
        {packed && !shipment?.label && <button type="button" className="button button-secondary" onClick={() => run(() => shipmentStore.unpack(order.id), 'Conferência reaberta.')}>Reabrir conferência</button>}
      </div>}
    </form>
  </StepPanel>
}

function LabelStep({ order, shipment, invoice, editable, run }: { order: LocalOrder; shipment?: Shipment; invoice?: Invoice; editable: boolean; run: Run }) {
  const label = shipment?.label
  const ready = order.status === 'separacao' && Boolean(shipment?.packedAt)
  const [costCents, setCostCents] = useState(0)
  return <StepPanel number={2} title="Etiqueta" icon={<Tag size={18} />} done={Boolean(label)}>
    {!label && !invoice && ready && <div className="shipment-warning"><CircleAlert size={18} aria-hidden="true" />
      <p>Sem NF-e autorizada. Emita a nota no pedido ou envie com declaração de conteúdo. <Link to={`/pedidos/${order.id}`}>Abrir pedido</Link></p></div>}
    {label ? <>
      <dl className="shipment-facts">
        <div><dt>Rastreio</dt><dd className="code">{label.trackingCode}</dd></div>
        <div><dt>Gerada em</dt><dd>{dateTime.format(new Date(label.createdAt))}</dd></div>
        <div><dt>Documento fiscal</dt><dd>{label.invoiceNumber ? `NF-e nº ${formatInvoiceNumber(label.invoiceNumber)}` : 'Declaração de conteúdo'}</dd></div>
        <div><dt>Valor da etiqueta</dt><dd>{label.costCents !== undefined ? money(label.costCents) : 'Não informado'}</dd></div>
      </dl>
      <ShippingLabel order={order} shipment={shipment!} />
      {/* Cópia exclusiva da impressão, fora do layout do painel: imprime em página 10×15 cm, sem cabeçalho do navegador. */}
      {createPortal(<div className="print-label"><ShippingLabel order={order} shipment={shipment!} /></div>, document.body)}
      <div className="form-actions-inline">
        <button type="button" className="button button-primary" onClick={() => window.print()}><Printer size={18} aria-hidden="true" /> Imprimir etiqueta</button>
        {editable && !shipment?.postedAt && <button type="button" className="button button-secondary" onClick={() => run(() => shipmentStore.cancelLabel(order.id), 'Etiqueta cancelada. Na operação, o valor é estornado pela transportadora.')}>Cancelar etiqueta</button>}
      </div>
    </> : <>
      <p>{ready ? 'Gere a etiqueta com o código de rastreio. Nesta demonstração, nada é contratado.' : 'Disponível depois da conferência e embalagem.'}</p>
      {editable && ready && <div className="shipment-label-form">
        <DecimalField label="Valor pago pela etiqueta (R$, opcional)" value={costCents} limit={99_999_99} onChange={setCostCents} />
        <p className="field-note">Entra na margem do pedido. Na integração, vem da transportadora ao contratar a etiqueta.</p>
        <button type="button" className="button button-primary" onClick={() => run(() => shipmentStore.createLabel(order.id, invoice?.number, costCents || undefined), 'Etiqueta gerada.')}>
          <Tag size={18} aria-hidden="true" /> Gerar etiqueta</button>
      </div>}
    </>}
  </StepPanel>
}

function PostingStep({ order, shipment, pickup, editable, run }: { order: LocalOrder; shipment?: Shipment; pickup: boolean; editable: boolean; run: Run }) {
  const posted = Boolean(shipment?.postedAt) || order.status === 'enviado' || order.status === 'entregue'
  const ready = order.status === 'separacao' && Boolean(shipment?.packedAt) && (pickup || Boolean(shipment?.label))
  return <StepPanel number={pickup ? 2 : 3} title={pickup ? 'Retirada pelo cliente' : 'Postagem'} icon={pickup ? <Store size={18} /> : <Send size={18} />} done={posted}>
    {posted ? <p>{pickup ? 'Retirado' : 'Postado'}{shipment?.postedAt && ` em ${dateTime.format(new Date(shipment.postedAt))}`}.</p>
      : <p>{ready ? (pickup ? 'Confirme quando o cliente retirar o pedido, conferindo o documento.' : 'Marque como postado ao entregar o pacote na transportadora. O cliente passa a ver o rastreio.')
        : pickup ? 'Disponível depois da conferência.' : 'Disponível depois de gerar a etiqueta.'}</p>}
    {editable && ready && !posted && <button type="button" className="button button-primary"
      onClick={() => run(() => shipmentStore.post(order.id), pickup ? 'Retirada confirmada. Pedido concluído.' : 'Pedido marcado como enviado.')}>
      {pickup ? 'Confirmar retirada' : 'Marcar como postado'}</button>}
  </StepPanel>
}

function TrackingStep({ order, shipment, editable, run }: { order: LocalOrder; shipment?: Shipment; editable: boolean; run: Run }) {
  const [status, setStatus] = useState<TrackingStatus>('transito')
  const [place, setPlace] = useState('')
  const [note, setNote] = useState('')
  const events = [...(shipment?.events ?? [])].reverse()
  if (shipment?.carrier === 'retirada') return null
  return <StepPanel number={4} title="Rastreamento" icon={<MapPin size={18} />} done={order.status === 'entregue'}>
    {events.length ? <ol className="tracking-list">{events.map((event) => <li key={event.date + event.status}>
      <strong>{trackingStatuses[event.status].label}</strong>
      <span>{event.location}{event.note && ` · ${event.note}`}</span>
      <time dateTime={event.date}>{dateTime.format(new Date(event.date))}</time>
    </li>)}</ol> : <p>Os eventos aparecem depois da postagem.</p>}
    {editable && order.status === 'enviado' && <form className="form-grid shipment-event" onSubmit={(event) => {
      event.preventDefault()
      run(() => { shipmentStore.addEvent(order.id, status, place, note); setPlace(''); setNote('') }, status === 'entregue' ? 'Entrega registrada. Pedido concluído.' : 'Atualização registrada.')
    }}>
      <label className="field">Situação
        <select value={status} onChange={(event) => setStatus(event.target.value as TrackingStatus)}>
          {(Object.keys(trackingStatuses) as TrackingStatus[]).filter((item) => item !== 'postado').map((item) => <option key={item} value={item}>{trackingStatuses[item].label}</option>)}
        </select>
      </label>
      <label className="field">Local<input value={place} maxLength={120} required placeholder="Cidade – UF ou unidade" onChange={(event) => setPlace(event.target.value)} /></label>
      <label className="field shipment-event-note">Observação (opcional)<input value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} /></label>
      <div className="shipment-event-note"><button type="submit" className="button button-secondary">Registrar atualização</button>
        <p className="field-note">Na operação, os eventos chegam da transportadora automaticamente. Use este registro para ajustes manuais.</p></div>
    </form>}
  </StepPanel>
}

function InfoPanel({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <section className="panel detail-panel">
    <PanelHeading title={title} icon={icon} />
    <div className="detail-body">{children}</div>
  </section>
}

function readSender() {
  try {
    const profile = readPreferences(storeProfile)
    const value = (name: string) => String(profile[name] ?? '').trim()
    return {
      name: value('legalName') || value('name'), street: value('street'), number: value('number'), complement: value('complement'),
      district: value('district'), city: value('city'), state: value('state'), postalCode: value('postalCode'),
    }
  } catch {
    return undefined
  }
}

function SenderPanel() {
  const sender = readSender()
  const complete = sender && sender.street && sender.number && sender.city && sender.state && sender.postalCode
  return <InfoPanel icon={<Store size={19} />} title="Remetente">
    {complete ? <><strong>{sender.name}</strong><p>{sender.street}, {sender.number}{sender.complement && ` – ${sender.complement}`}</p><p>{sender.district && `${sender.district} · `}{sender.city} – {sender.state} · CEP {sender.postalCode}</p></>
      : <p>Endereço de origem incompleto. <Link to="/configuracoes/informacoes">Preencher em Informações da loja</Link></p>}
  </InfoPanel>
}

/** Etiqueta de demonstração (10 × 15 cm). O código de barras é ilustrativo e não pode ser lido. */
function ShippingLabel({ order, shipment }: { order: LocalOrder; shipment: Shipment }) {
  const sender = readSender()
  const code = shipment.label!.trackingCode
  const bars = [...code].flatMap((char, index) => {
    const value = char.charCodeAt(0) + index
    return [1 + (value % 3), 1 + ((value >> 2) % 2), 1 + ((value >> 3) % 3), 1]
  })
  let x = 0
  return <article className="shipping-label" aria-label="Prévia da etiqueta">
    <header><strong>{carriers[shipment.carrier].label}</strong><span>Pedido #{order.id}</span></header>
    <svg viewBox={`0 0 ${bars.reduce((sum, bar) => sum + bar, 0)} 40`} preserveAspectRatio="none" role="img" aria-label={`Código de barras ilustrativo de ${code}`}>
      {bars.map((width, index) => { const bar = index % 2 === 0 ? <rect key={index} x={x} width={width} height="40" /> : null; x += width; return bar })}
    </svg>
    <p className="shipping-label-code">{code}</p>
    <dl>
      {shipment.package && <div><dt>Peso</dt><dd>{shipment.package.weight.toLocaleString('pt-BR')} kg</dd></div>}
      {shipment.package && <div><dt>Volume</dt><dd>{shipment.package.length} × {shipment.package.width} × {shipment.package.height} cm</dd></div>}
      <div><dt>Doc. fiscal</dt><dd>{shipment.label!.invoiceNumber ? `NF-e ${formatInvoiceNumber(shipment.label!.invoiceNumber)}` : 'Declaração de conteúdo'}</dd></div>
    </dl>
    <section><h3>Destinatário</h3><p><strong>{order.customer}</strong></p><p>{order.address}</p><p>CEP {order.postalCode ? formatPostalCode(order.postalCode) : '—'}</p></section>
    <section><h3>Remetente</h3>{sender?.street ? <><p>{sender.name}</p><p>{sender.street}, {sender.number} · {sender.city} – {sender.state}</p><p>CEP {sender.postalCode}</p></> : <p>Endereço de origem não configurado</p>}</section>
    <footer>Etiqueta de demonstração, sem valor para postagem.</footer>
  </article>
}
