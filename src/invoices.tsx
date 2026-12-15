import { Ban, Download, FilePen, FileText, Receipt, Send, Settings2, UserRound, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAccess } from './access'
import { formatDocument, formatNcm } from './fiscal'
import { InvoiceTabs, invoicesPath } from './fiscal-records'
import { CertificateSummary, fiscalSettingsPath } from './fiscal-settings'
import {
  emitterIssues, fiscalSettingsStore, formatInvoiceNumber, invoiceDraft, invoiceStatuses, invoiceStore, useInvoices, type Invoice,
} from './invoice-store'
import type { Order } from './order-data'
import { orderDay } from './order-data'
import { useCatalog } from './products'
import { formatInvoiceKey, onlyDigits } from './stock-store'
import { Badge, DateField, EmptyState, FilterGroup, ListFooter, MissingPage, Notice, PageHeading, PanelHeading, SearchField, listLocation, listPage, money, pageSize, searchKey } from './ui'

export { invoicesPath }
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' })
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const errorText = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof DOMException) ? cause.message : fallback

export function InvoiceList() {
  const { invoices, unavailable } = useInvoices()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [dateReset, setDateReset] = useState(0)
  const query = params.get('busca') ?? ''
  const status = params.get('situacao') ?? ''
  const from = params.get('inicio') ?? ''
  const to = params.get('fim') ?? ''
  const invalidPeriod = Boolean(from && to && from > to)
  const key = searchKey(query)
  const digits = onlyDigits(query)
  const matchingBase = invoices.filter((invoice) => {
    const day = orderDay(invoice.createdAt)
    return !invalidPeriod && (!from || day >= from) && (!to || day <= to)
      && (searchKey(`${invoice.customer.name} ${invoice.orderId}`).includes(key)
        || (digits.length > 0 && (String(invoice.number).includes(String(Number(digits))) || invoice.customer.document.includes(digits))))
  })
  const matching = matchingBase.filter((invoice) => !status || invoice.status === status)
  const page = listPage(params.get('pagina'), matching.length)
  const pageItems = matching.slice((page - 1) * pageSize, page * pageSize)

  function filter(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    next.delete('pagina')
    for (const [field, value] of Object.entries(changes)) {
      if (value) next.set(field, value)
      else next.delete(field)
    }
    setParams(next, { replace: true })
  }

  return <>
    <PageHeading title="Notas fiscais de saída" description="Notas geradas a partir dos pedidos pagos. Emissão e cancelamento são simulados nesta demonstração."
      action={<Link className="button button-secondary" to={fiscalSettingsPath}><Settings2 size={18} aria-hidden="true" /> Configurações fiscais</Link>} />
    <InvoiceTabs />
    <Notice tone="error" role="status">Ambiente de demonstração: nenhuma nota é transmitida à SEFAZ e nenhum documento tem validade fiscal.</Notice>
    <CertificateSummary hideWhenValid />
    {unavailable ? <section className="panel"><EmptyState title="Notas fiscais locais indisponíveis" /></section> : <>
      <FilterGroup label="Filtrar notas por situação" selected={status} onSelect={(value) => filter({ situacao: value })}
        options={[{ value: '', label: 'Todas', count: matchingBase.length },
          ...Object.entries(invoiceStatuses).map(([value, item]) => ({ value, label: item.label, count: matchingBase.filter((invoice) => invoice.status === value).length }))]} />
      <section className="panel" aria-label="Lista de notas fiscais">
        <div className="filters order-search">
          <SearchField caption="Buscar" label="Nome, CPF/CNPJ, nº da nota ou pedido" value={query} onChange={(value) => filter({ busca: value })} />
          <DateField key={`from-${dateReset}`} label="Data inicial" value={from} onChange={(value) => filter({ inicio: value })} />
          <DateField key={`to-${dateReset}`} label="Data final" value={to} onChange={(value) => filter({ fim: value })} />
        </div>
        {(from || to) && <div className="filter-reset">
          {invalidPeriod && <span className="field-hint" role="alert">A data final deve ser igual ou posterior à inicial.</span>}
          <button className="text-button" type="button" onClick={() => { setDateReset((value) => value + 1); filter({ inicio: '', fim: '' }) }}>Limpar período</button>
        </div>}
        {pageItems.length ? <div className="table-wrap">
          <table className="record-table" aria-label="Notas fiscais">
            <thead><tr><th scope="col">Número</th><th scope="col">Emissão</th><th scope="col">Destinatário</th><th scope="col">Pedido</th><th scope="col">Situação</th><th scope="col" className="align-end">Valor</th></tr></thead>
            <tbody>{pageItems.map((invoice) => <tr key={invoice.id}>
              <th scope="row" className="record-primary">
                <Link to={`${invoicesPath}/${invoice.id}`} state={{ returnTo: location.pathname + location.search }}>{formatInvoiceNumber(invoice.number)}</Link>
                <span className="record-meta">Série {invoice.series}</span>
              </th>
              <td data-label="Emissão"><time dateTime={invoice.createdAt}>{dateFormat.format(new Date(invoice.createdAt))}</time></td>
              <td data-label="Destinatário">{invoice.customer.name}{invoice.customer.document && <span className="record-meta code">{formatDocument(invoice.customer.document)}</span>}</td>
              <td data-label="Pedido"><Link className="detail-link" to={`/pedidos/${invoice.orderId}`}>#{invoice.orderId}</Link></td>
              <td data-label="Situação"><Badge tone={invoiceStatuses[invoice.status].tone}>{invoiceStatuses[invoice.status].label}</Badge></td>
              <td data-label="Valor" className="amount align-end">{money(invoice.total)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState title="Nenhuma nota encontrada" description="Gere notas pelo detalhe de um pedido pago ou ajuste os filtros." />}
        <ListFooter count={matching.length} page={page} label={matching.length === 1 ? 'nota' : 'notas'} onPage={(value) => {
          const next = new URLSearchParams(params)
          if (value === 1) next.delete('pagina')
          else next.set('pagina', String(value))
          setParams(next, { replace: true })
        }} />
      </section>
    </>}
  </>
}

export function InvoiceDetail() {
  const { id } = useParams()
  const { invoices, unavailable } = useInvoices()
  const { can } = useAccess()
  const location = useLocation()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [canceling, setCanceling] = useState(false)
  const [correcting, setCorrecting] = useState(false)
  const invoice = invoices.find((item) => item.id === id)
  if (unavailable) return <section className="panel"><EmptyState title="Notas fiscais locais indisponíveis" /></section>
  if (!invoice) return <MissingPage />
  const editable = can('fiscal', 'editar')
  const subtotal = invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)

  function authorize() {
    setNotice('')
    setError('')
    try {
      invoiceStore.authorize(invoice!.id)
      setNotice('Nota autorizada (simulação). A chave foi vinculada às saídas de estoque do pedido, quando existirem.')
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível emitir a nota neste navegador.'))
    }
  }

  return <>
    <Link className="back-link" to={listLocation(location.state, invoicesPath)}>Voltar às notas fiscais</Link>
    <PageHeading title={`NF-e ${formatInvoiceNumber(invoice.number)}`} description={`Série ${invoice.series} · ${invoice.operation} · ${invoice.environment === 'producao' ? 'Produção' : 'Homologação'}`}
      action={<div className="heading-actions">
        <Badge tone={invoiceStatuses[invoice.status].tone}>{invoiceStatuses[invoice.status].label}</Badge>
        {editable && (invoice.status === 'pendente' || invoice.status === 'rejeitada') && <button type="button" className="button button-primary" onClick={authorize}>
          <Send size={17} aria-hidden="true" /> Emitir nota</button>}
        {editable && invoice.status === 'autorizada' && <button type="button" className="button button-secondary" onClick={() => { setNotice(''); setError(''); setCorrecting(true) }}>
          <FilePen size={17} aria-hidden="true" /> Carta de correção</button>}
        {editable && invoice.status === 'autorizada' && <button type="button" className="button button-secondary" onClick={() => { setNotice(''); setError(''); setCanceling(true) }}>
          <Ban size={17} aria-hidden="true" /> Cancelar nota</button>}
      </div>} />
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <div className="detail-grid">
      <div className="detail-stack">
        <section className="panel" aria-labelledby="invoice-items">
          <PanelHeading id="invoice-items" title="Produtos" icon={<FileText size={18} />} />
          <div className="table-wrap">
            <table className="record-table" aria-label="Produtos da nota">
              <thead><tr><th scope="col">Produto</th><th scope="col">NCM</th><th scope="col">CFOP</th><th scope="col">Qtd.</th><th scope="col" className="align-end">Valor unit.</th><th scope="col" className="align-end">Total</th></tr></thead>
              <tbody>{invoice.items.map((item) => <tr key={item.sku}>
                <th scope="row" className="record-primary">{item.name}{item.variant && <span className="record-meta">{item.variant}</span>}
                  <span className="record-meta code">{item.sku}{item.gtin ? ` · GTIN ${item.gtin}` : ' · SEM GTIN'}</span></th>
                <td data-label="NCM" className="code">{formatNcm(item.ncm)}</td>
                <td data-label="CFOP" className="code">{item.cfop}</td>
                <td data-label="Qtd.">{item.quantity} {item.unit}</td>
                <td data-label="Valor unit." className="align-end">{money(item.unitPrice)}</td>
                <td data-label="Total" className="amount align-end">{money(item.unitPrice * item.quantity)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <dl className="totals">
            <div><dt>Produtos</dt><dd>{money(subtotal)}</dd></div>
            <div><dt>Frete</dt><dd>{money(invoice.shipping)}</dd></div>
            {invoice.discount > 0 && <div><dt>Desconto</dt><dd>−{money(invoice.discount)}</dd></div>}
            <div className="grand-total"><dt>Total da nota</dt><dd>{money(invoice.total)}</dd></div>
          </dl>
        </section>
        {(invoice.corrections ?? []).length > 0 && <section className="panel" aria-labelledby="invoice-corrections">
          <PanelHeading id="invoice-corrections" title="Cartas de correção" icon={<FilePen size={18} />} />
          <ol className="order-history">{[...invoice.corrections!].reverse().map((correction, index) => <li key={correction.sequence}>
            <strong>{correction.sequence}ª carta{index === 0 && invoice.corrections!.length > 1 ? " (vigente)" : ""}</strong>
            <span className="correction-text">{correction.text}</span>
            <time dateTime={correction.date}>{dateTime.format(new Date(correction.date))} · protocolo {correction.protocol}</time>
          </li>)}</ol>
        </section>}
        <section className="panel" aria-labelledby="invoice-events">
          <PanelHeading id="invoice-events" title="Eventos" icon={<Receipt size={18} />} />
          <ol className="order-history">{invoice.events.map((event) => <li key={event.date + event.type}>
            <strong>{event.message}</strong><time dateTime={event.date}>{dateTime.format(new Date(event.date))}</time>
          </li>)}</ol>
        </section>
      </div>
      <div className="detail-stack">
        <section className="panel detail-panel">
          <PanelHeading title="Destinatário" icon={<UserRound size={19} />} />
          <div className="detail-body"><strong>{invoice.customer.name}</strong>
            <p>{invoice.customer.document ? formatDocument(invoice.customer.document) : 'CPF/CNPJ não informado (nota de exemplo)'}</p>
            <p>{invoice.customer.address}</p>
            <p><Link className="detail-link" to={`/pedidos/${invoice.orderId}`}>Pedido #{invoice.orderId}</Link></p>
          </div>
        </section>
        <section className="panel detail-panel">
          <PanelHeading title="Autorização" icon={<Receipt size={19} />} />
          <div className="detail-body">
            <p>Chave de acesso</p><strong className="code invoice-key">{invoice.accessKey ? formatInvoiceKey(invoice.accessKey) : '—'}</strong>
            {invoice.protocol && <p>Protocolo <span className="code">{invoice.protocol}</span></p>}
            {invoice.cancelReason && <p>Motivo do cancelamento: {invoice.cancelReason}</p>}
            <div className="heading-actions invoice-files">
              <button type="button" className="button button-secondary" disabled title="Depende do emissor integrado ao backend"><Download size={16} aria-hidden="true" /> DANFE</button>
              <button type="button" className="button button-secondary" disabled title="Depende do emissor integrado ao backend"><Download size={16} aria-hidden="true" /> XML</button>
            </div>
            <p className="settings-field-help">DANFE e XML serão gerados pelo emissor integrado ao backend.</p>
          </div>
        </section>
      </div>
    </div>
    {correcting && <CorrectionDialog invoice={invoice} onClose={() => setCorrecting(false)} onDone={() => setNotice('Carta de correção registrada (simulação). O destinatário recebe a carta junto com o XML da nota.')} />}
    {canceling && <CancelDialog invoice={invoice} onClose={() => setCanceling(false)} onDone={() => setNotice('Nota cancelada (simulação). Se houver devolução de mercadoria, registre a entrada no estoque.')} />}
  </>
}

function CancelDialog({ invoice, onClose, onDone }: { invoice: Invoice; onClose: () => void; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      invoiceStore.cancel(invoice.id, reason)
      onDone()
      dialog.current?.close()
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível cancelar a nota neste navegador.'))
    }
  }

  return <dialog className="stock-dialog" ref={dialog} onClose={onClose} aria-labelledby="cancel-title">
    <form onSubmit={submit}>
      <div className="dialog-heading">
        <div><h2 id="cancel-title">Cancelar NF-e {formatInvoiceNumber(invoice.number)}</h2><p>Permitido até 24 horas após a autorização.</p></div>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true" /></button>
      </div>
      <label className="field">Justificativa<textarea rows={3} value={reason} minLength={15} maxLength={255} required onChange={(event) => setReason(event.target.value)} />
        <span className="settings-field-help">{reason.trim().length} de 15 a 255 caracteres.</span></label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={() => dialog.current?.close()}>Voltar</button>
        <button className="button button-primary" type="submit">Cancelar nota</button>
      </div>
    </form>
  </dialog>
}

function CorrectionDialog({ invoice, onClose, onDone }: { invoice: Invoice; onClose: () => void; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const previous = invoice.corrections?.at(-1)
  const [text, setText] = useState(previous?.text ?? "")
  const [error, setError] = useState("")
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      invoiceStore.correct(invoice.id, text)
      onDone()
      dialog.current?.close()
    } catch (cause) {
      setError(errorText(cause, "Não foi possível registrar a carta de correção neste navegador."))
    }
  }

  return <dialog className="stock-dialog stock-movement-dialog" ref={dialog} onClose={onClose} aria-labelledby="correction-title">
    <form onSubmit={submit}>
      <div className="dialog-heading">
        <div><h2 id="correction-title">Carta de correção · NF-e {formatInvoiceNumber(invoice.number)}</h2>
          <p>{previous ? `Esta será a ${previous.sequence + 1}ª carta e substitui a anterior: mantenha no texto todas as correções.` : "Corrige erros da nota autorizada sem cancelá-la."}</p></div>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true" /></button>
      </div>
      <div className="fiscal-checklist"><strong>A carta de correção não pode alterar</strong>
        <ul><li>valores, quantidades, preços, impostos e base de cálculo;</li><li>dados cadastrais que mudem o emitente ou o destinatário (CNPJ/CPF, razão social);</li><li>a data de emissão ou de saída.</li></ul>
        <span>Nesses casos, cancele a nota (até 24 h) ou emita nota complementar ou de devolução.</span></div>
      <label className="field">Correção<textarea rows={5} value={text} minLength={15} maxLength={1000} required onChange={(event) => setText(event.target.value)}
        placeholder="Ex.: Onde se lê Rua Ilustrativa, 380, leia-se Rua Ilustrativa, 830. Complemento: apto 12." />
        <span className="settings-field-help">{text.trim().length} de 15 a 1.000 caracteres · até 20 cartas por nota.</span></label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={() => dialog.current?.close()}>Voltar</button>
        <button className="button button-primary" type="submit">Registrar correção</button>
      </div>
    </form>
  </dialog>
}

/** Painel no detalhe do pedido: nota existente ou geração da nota com as pendências fiscais. */
export function OrderInvoicePanel({ order }: { order: Order }) {
  const { invoices } = useInvoices()
  const { products } = useCatalog()
  const { can } = useAccess()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const current = invoices.find((invoice) => invoice.orderId === order.id && invoice.status !== 'cancelada')
  const eligible = order.paymentStatus === 'Pago' && order.status !== 'cancelado'
  return <section className="panel detail-panel">
    <PanelHeading title="Nota fiscal" icon={<Receipt size={19} />} />
    <div className="detail-body">
      {current ? <>
        <strong><Link className="detail-link" to={`${invoicesPath}/${current.id}`}>NF-e {formatInvoiceNumber(current.number)}</Link></strong>
        <p><Badge tone={invoiceStatuses[current.status].tone}>{invoiceStatuses[current.status].label}</Badge></p>
      </> : <>
        <p>{eligible ? 'Nenhuma nota gerada para este pedido.' : 'A nota pode ser gerada depois que o pagamento for confirmado.'}</p>
        {eligible && can('fiscal', 'editar') && <button type="button" className="button button-secondary invoice-generate" onClick={() => setOpen(true)}>
          <FileText size={17} aria-hidden="true" /> Gerar nota fiscal</button>}
      </>}
    </div>
    {open && <GenerateDialog order={order} products={products} onClose={() => setOpen(false)} onCreated={(id) => navigate(`${invoicesPath}/${id}`)} />}
  </section>
}

function GenerateDialog({ order, products, onClose, onCreated }: {
  order: Order; products: ReturnType<typeof useCatalog>['products']; onClose: () => void; onCreated: (id: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [document, setDocument] = useState(order.document ? formatDocument(order.document) : '')
  const [error, setError] = useState('')
  const settings = fiscalSettingsStore.read()
  const outgoing = settings.operations.filter((item) => item.active && item.direction === 'saida')
  const [operationId, setOperationId] = useState(settings.defaultOperationId)
  const emitter = emitterIssues(settings)
  const { items, issues, uf, operation } = invoiceDraft(order, products, settings, operationId)
  const blocked = emitter.length > 0 || issues.length > 0
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const invoice = invoiceStore.create(order, products, document, operationId)
      dialog.current?.close()
      onCreated(invoice.id)
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível gerar a nota neste navegador.'))
    }
  }

  return <dialog className="stock-dialog stock-movement-dialog" ref={dialog} onClose={onClose} aria-labelledby="generate-title">
    <form onSubmit={submit}>
      <div className="dialog-heading">
        <div><h2 id="generate-title">Gerar nota fiscal</h2><p>Pedido #{order.id} · {order.customer} · destino {uf || 'não identificado'}</p></div>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true" /></button>
      </div>
      {emitter.length > 0 && <div className="fiscal-checklist"><strong>Dados do emitente pendentes</strong>
        <ul>{emitter.map((item) => <li key={item}>{item}</li>)}</ul>
        <Link className="text-button" to={fiscalSettingsPath}>Abrir configurações fiscais</Link></div>}
      {issues.length > 0 && <div className="fiscal-checklist"><strong>Produtos com dados fiscais pendentes</strong>
        <ul>{issues.map((item) => <li key={item.item}>
          {item.productId ? <Link className="detail-link" to={`/produtos/${item.productId}/editar`}>{item.item}</Link> : item.item}: {item.problems.join(', ')}
        </li>)}</ul></div>}
      {!blocked && <Notice>Emitente e produtos prontos. A nota será criada como pendente, com o próximo número da série {settings.series}.</Notice>}
      <label className="field">Natureza da operação
        <select value={operationId} disabled={blocked} onChange={(event) => setOperationId(event.target.value)}>
          {outgoing.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <span className="settings-field-help">CFOP {items[0]?.cfop ?? operation.cfopInterstate} para destino {uf || 'não identificado'}.</span>
      </label>
      <label className="field">CPF ou CNPJ do destinatário
        <input inputMode="numeric" value={document} maxLength={18} required disabled={blocked} onChange={(event) => setDocument(event.target.value)} />
      </label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
        <button className="button button-primary" type="submit" disabled={blocked}>Gerar nota</button>
      </div>
    </form>
  </dialog>
}
