import { Ban, FilePen, FileText, Hash, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAccess } from './access'
import { fiscalSettingsPath } from './fiscal-settings'
import {
  formatInvoiceNumber, invalidationStore, numberingGaps, useFiscalSettings, useInvalidations, useInvoices,
} from './invoice-store'
import { EmptyState, Notice, PageHeading, PanelHeading, SearchField, searchKey } from './ui'

export const invoicesPath = '/notas-fiscais'
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const errorText = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof DOMException) ? cause.message : fallback
const range = (from: number, to: number) => from === to ? formatInvoiceNumber(from) : `${formatInvoiceNumber(from)} a ${formatInvoiceNumber(to)}`

/** Abas da área de notas: notas emitidas, cartas de correção e inutilizações. */
export function InvoiceTabs() {
  const tabs = [[invoicesPath, 'Notas', FileText], [`${invoicesPath}/correcoes`, 'Cartas de correção', FilePen], [`${invoicesPath}/inutilizacoes`, 'Inutilizações', Ban]] as const
  return <nav className="section-tabs" aria-label="Notas fiscais">
    {tabs.map(([to, label, Icon]) => <NavLink key={to} to={to} end><Icon size={17} aria-hidden="true" />{label}</NavLink>)}
  </nav>
}

export function CorrectionList() {
  const { invoices, unavailable } = useInvoices()
  const location = useLocation()
  const [query, setQuery] = useState('')
  const key = searchKey(query)
  const corrections = invoices.flatMap((invoice) => (invoice.corrections ?? []).map((correction) => ({ invoice, correction })))
    .filter(({ invoice, correction }) => searchKey(`${invoice.number} ${formatInvoiceNumber(invoice.number)} ${invoice.orderId} ${invoice.customer.name} ${correction.text}`).includes(key))
    .sort((a, b) => b.correction.date.localeCompare(a.correction.date))

  return <>
    <PageHeading title="Cartas de correção" description="Correções registradas nas notas autorizadas. Para registrar, abra a nota e use “Carta de correção”." />
    <InvoiceTabs />
    {unavailable ? <section className="panel"><EmptyState title="Notas fiscais locais indisponíveis" /></section>
      : <section className="panel" aria-label="Lista de cartas de correção">
        <div className="filters order-search"><SearchField caption="Buscar" label="Nº da nota, pedido, destinatário ou texto" value={query} onChange={setQuery} /></div>
        {corrections.length ? <div className="table-wrap">
          <table className="record-table" aria-label="Cartas de correção">
            <thead><tr><th scope="col">Nota</th><th scope="col">Sequência</th><th scope="col">Correção</th><th scope="col">Registro</th></tr></thead>
            <tbody>{corrections.map(({ invoice, correction }) => <tr key={`${invoice.id}-${correction.sequence}`}>
              <th scope="row" className="record-primary">
                <Link to={`${invoicesPath}/${invoice.id}`} state={{ returnTo: location.pathname }}>NF-e {formatInvoiceNumber(invoice.number)}</Link>
                <span className="record-meta">{invoice.customer.name} · pedido #{invoice.orderId}</span>
              </th>
              <td data-label="Sequência">{correction.sequence}ª</td>
              <td data-label="Correção" className="correction-text">{correction.text}</td>
              <td data-label="Registro"><time dateTime={correction.date}>{dateTime.format(new Date(correction.date))}</time><span className="record-meta code">{correction.protocol}</span></td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState title={query ? 'Nenhuma carta encontrada' : 'Nenhuma carta de correção'} description="A carta corrige dados como endereço, transportadora ou descrição, sem mudar valores." />}
      </section>}
  </>
}

export function InvalidationPage() {
  const { invoices, unavailable } = useInvoices()
  const { invalidations, unavailable: invalidationsUnavailable } = useInvalidations()
  const { settings } = useFiscalSettings()
  const { can } = useAccess()
  const [open, setOpen] = useState<{ from: number; to: number } | null>(null)
  const [notice, setNotice] = useState('')
  const editable = can('fiscal', 'editar')
  const gaps = numberingGaps(settings.series, invoices, invalidations)

  return <>
    <PageHeading title="Inutilização de numeração" description="Informe à SEFAZ os números da série que não serão usados, para a sequência não ficar com saltos sem justificativa."
      action={editable && <button type="button" className="button button-primary" onClick={() => { setNotice(''); setOpen({ from: 0, to: 0 }) }}>
        <Ban size={17} aria-hidden="true" /> Inutilizar números</button>} />
    <InvoiceTabs />
    {notice && <Notice>{notice}</Notice>}
    {unavailable || invalidationsUnavailable ? <section className="panel"><EmptyState title="Notas fiscais locais indisponíveis" /></section> : <div className="detail-stack">
      <section className="panel detail-panel" aria-labelledby="gaps-title">
        <PanelHeading id="gaps-title" title={`Números sem nota na série ${settings.series}`} icon={<Hash size={18} />} />
        <div className="detail-body">
          {gaps.length ? <>
            <p>Estes números ficaram para trás na sequência e ainda não foram inutilizados:</p>
            <ul className="invalidation-gaps">{gaps.map((gap) => <li key={gap.from}>
              <span className="code">{range(gap.from, gap.to)}</span>
              {editable && <button type="button" className="text-button" onClick={() => { setNotice(''); setOpen(gap) }}>Inutilizar</button>}
            </li>)}</ul>
          </> : <p>Nenhum salto na numeração. Próximo número: <span className="code">{formatInvoiceNumber(settings.nextNumber)}</span>.</p>}
          <p className="settings-field-help">Use quando um número foi pulado, a nota foi rejeitada em definitivo ou houve falha na emissão. Números de notas autorizadas ou canceladas não podem ser inutilizados. <Link className="detail-link" to={fiscalSettingsPath}>Série e numeração</Link></p>
        </div>
      </section>
      <section className="panel" aria-label="Inutilizações registradas">
        <PanelHeading title="Inutilizações registradas" icon={<Ban size={18} />} />
        {invalidations.length ? <div className="table-wrap">
          <table className="record-table" aria-label="Inutilizações">
            <thead><tr><th scope="col">Números</th><th scope="col">Série</th><th scope="col">Justificativa</th><th scope="col">Ambiente</th><th scope="col">Registro</th></tr></thead>
            <tbody>{invalidations.map((item) => <tr key={item.id}>
              <th scope="row" className="record-primary code">{range(item.from, item.to)}</th>
              <td data-label="Série">{item.series}</td>
              <td data-label="Justificativa" className="correction-text">{item.reason}</td>
              <td data-label="Ambiente">{item.environment === 'producao' ? 'Produção' : 'Homologação'}</td>
              <td data-label="Registro"><time dateTime={item.createdAt}>{dateTime.format(new Date(item.createdAt))}</time><span className="record-meta code">{item.protocol}</span></td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState title="Nenhuma inutilização" description="As faixas inutilizadas aparecem aqui com o protocolo da SEFAZ." />}
      </section>
    </div>}
    {open && <InvalidationDialog series={settings.series} initial={open} onClose={() => setOpen(null)}
      onDone={(from, to) => setNotice(`Números ${range(from, to)} inutilizados (simulação).`)} />}
  </>
}

function InvalidationDialog({ series, initial, onClose, onDone }: { series: number; initial: { from: number; to: number }; onClose: () => void; onDone: (from: number, to: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const from = Number(data.get('from'))
    const to = Number(data.get('to'))
    try {
      invalidationStore.create({ series: Number(data.get('series')), from, to, reason })
      onDone(from, to)
      dialog.current?.close()
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível inutilizar a numeração neste navegador.'))
    }
  }

  return <dialog className="stock-dialog" ref={dialog} onClose={onClose} aria-labelledby="invalidation-title">
    <form onSubmit={submit}>
      <div className="dialog-heading">
        <div><h2 id="invalidation-title">Inutilizar numeração</h2><p>A inutilização é definitiva: os números não poderão ser usados depois.</p></div>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true" /></button>
      </div>
      <div className="form-grid invalidation-grid">
        <label className="field">Série<input name="series" type="number" min="0" max="999" defaultValue={series} required /></label>
        <label className="field">Número inicial<input name="from" type="number" min="1" max="999999999" defaultValue={initial.from || ''} required /></label>
        <label className="field">Número final<input name="to" type="number" min="1" max="999999999" defaultValue={initial.to || ''} required /></label>
      </div>
      <label className="field">Justificativa<textarea rows={3} value={reason} minLength={15} maxLength={255} required onChange={(event) => setReason(event.target.value)}
        placeholder="Ex.: Falha no sistema emissor; números pulados na sequência." />
        <span className="settings-field-help">{reason.trim().length} de 15 a 255 caracteres.</span></label>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={() => dialog.current?.close()}>Voltar</button>
        <button className="button button-primary" type="submit">Inutilizar</button>
      </div>
    </form>
  </dialog>
}
