import { FileKey2, KeyRound, ListChecks, Plus, Receipt, Settings2, ShieldCheck, Trash2, UserRound, Wifi, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useAccess } from './access'
import {
  certificateLabels, certificateStatus, certificateStore, certificateTones, certificateTypes, expiryWarningDays, maxCertificateBytes, useCertificate,
  type CertificateType,
} from './certificate-store'
import { formatDocument } from './fiscal'
import {
  emitterIssues, fiscalSettingsStore, operationPurposes, readEmitter, taxRegimes, useFiscalSettings, useInvoices,
  type FiscalOperation, type FiscalSettings, type OperationPurpose, type TaxRegime,
} from './invoice-store'
import { onlyDigits } from './stock-store'
import { Badge, EmptyState, Notice, PageHeading, PanelHeading } from './ui'

export const fiscalSettingsPath = '/configuracoes/notas-fiscais'
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' })
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
const errorText = (cause: unknown, fallback: string) => cause instanceof Error && !(cause instanceof DOMException) ? cause.message : fallback

function FiscalSettingsHeading({ description }: { description: string }) {
  const tabs = [[fiscalSettingsPath, 'Geral', Settings2], [`${fiscalSettingsPath}/naturezas`, 'Naturezas de operação', ListChecks],
    [`${fiscalSettingsPath}/certificado`, 'Certificado digital', FileKey2]] as const
  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title="Notas fiscais" description={description} />
    <nav className="section-tabs" aria-label="Configurações de notas fiscais">
      {tabs.map(([to, label, Icon]) => <NavLink key={to} to={to} end><Icon size={17} aria-hidden="true" />{label}</NavLink>)}
    </nav>
  </>
}

export function FiscalSettingsPage() {
  const { settings, unavailable } = useFiscalSettings()
  const [regime, setRegime] = useState<TaxRegime>(settings.regime)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const emitter = readEmitter()
  if (unavailable) return <section className="panel"><EmptyState title="Configurações fiscais indisponíveis" /></section>
  const pending = emitterIssues(settings).filter((item) => item.includes('Informações da loja'))
  const outgoing = settings.operations.filter((item) => item.active && item.direction === 'saida')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    setError('')
    const data = new FormData(event.currentTarget)
    const field = (name: string) => String(data.get(name) ?? '').trim()
    const next: FiscalSettings = {
      ...settings, environment: field('environment') === 'producao' ? 'producao' : 'homologacao', regime, stateRegistration: field('stateRegistration').toUpperCase(),
      series: Number(field('series')), nextNumber: Number(field('nextNumber')), defaultOperationId: field('defaultOperationId'), additionalInfo: field('additionalInfo'),
    }
    try {
      fiscalSettingsStore.save(next)
      setNotice('Configurações fiscais salvas neste navegador.')
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível salvar as configurações fiscais.'))
    }
  }

  return <>
    <FiscalSettingsHeading description="Dados do emitente, numeração e padrões usados ao gerar a NF-e de saída dos pedidos." />
    {notice && <Notice>{notice}</Notice>}
    <CertificateSummary />
    <form className="editor-form" onSubmit={submit}>
      <section className="panel form-panel">
        <PanelHeading title="Emitente" icon={<UserRound size={20} />} />
        <div className="form-grid">
          <dl className="span-two fiscal-emitter">
            <div><dt>Razão social</dt><dd>{emitter.legalName || '—'}</dd></div>
            <div><dt>CNPJ</dt><dd className="code">{emitter.cnpj ? formatDocument(emitter.cnpj) : '—'}</dd></div>
            <div><dt>UF</dt><dd>{emitter.uf || '—'}</dd></div>
          </dl>
          {pending.length > 0 && <p className="field-hint span-two">Pendente em <Link className="detail-link" to="/configuracoes/informacoes">Informações da loja</Link>: {pending.map((item) => item.replace(' (Informações da loja)', '')).join('; ')}.</p>}
          <label className="field">Inscrição estadual<input name="stateRegistration" defaultValue={settings.stateRegistration} placeholder="Número ou ISENTO" maxLength={20} /></label>
          <label className="field">Regime tributário<select value={regime} onChange={(event) => setRegime(event.target.value as TaxRegime)}>
            {Object.entries(taxRegimes).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
          </select></label>
          <label className="field">Ambiente<select name="environment" defaultValue={settings.environment}>
            <option value="homologacao">Homologação (testes)</option><option value="producao">Produção</option>
          </select></label>
        </div>
      </section>
      <section className="panel form-panel">
        <PanelHeading title="Numeração e padrões" icon={<Receipt size={20} />} />
        <div className="form-grid">
          <label className="field">Série<input name="series" type="number" min="0" max="999" defaultValue={settings.series} required /></label>
          <label className="field">Próximo número<input name="nextNumber" type="number" min="1" max="999999999" defaultValue={settings.nextNumber} required /></label>
          <label className="field span-two">Natureza padrão dos pedidos
            <select name="defaultOperationId" defaultValue={settings.defaultOperationId}>
              {outgoing.map((item) => <option key={item.id} value={item.id}>{item.name} · CFOP {item.cfopInternal}/{item.cfopInterstate}</option>)}
            </select>
            <span className="settings-field-help">CFOP e {regime === 'normal' ? 'CST' : 'CSOSN'} vêm da natureza. <Link className="detail-link" to={`${fiscalSettingsPath}/naturezas`}>Gerenciar naturezas</Link></span>
          </label>
          <label className="field span-two">Informações complementares gerais<textarea name="additionalInfo" rows={3} defaultValue={settings.additionalInfo} maxLength={2000} /></label>
          <p className="settings-field-help span-two">Confirme CFOP, CSOSN/CST e tributação com a contabilidade. A transmissão e o cálculo de impostos (ICMS, DIFAL, PIS/COFINS) ficam no backend ou no emissor contratado.</p>
        </div>
      </section>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions"><Link className="button button-secondary" to="/configuracoes">Cancelar</Link><button className="button button-primary" type="submit">Salvar</button></div>
    </form>
  </>
}

/** Faixa curta com a situação do certificado, para as telas de notas fiscais. */
export function CertificateSummary({ hideWhenValid = false }: { hideWhenValid?: boolean }) {
  const { certificate, unavailable } = useCertificate()
  const status = certificateStatus(certificate)
  if (unavailable || (hideWhenValid && status.state === 'valido')) return null
  return <Notice tone={status.state === 'valido' ? 'info' : status.state === 'vencendo' ? 'info' : 'error'} role="status">
    <span className="certificate-summary">
      <Badge tone={certificateTones[status.state]}>{certificateLabels[status.state]}</Badge>
      <span>{status.message}{certificate && status.state !== 'vencido' && ` Vence em ${dateFormat.format(new Date(certificate.validUntil))}.`}</span>
      <Link className="detail-link" to={`${fiscalSettingsPath}/certificado`}>{status.state === 'valido' ? 'Ver certificado' : 'Enviar certificado'}</Link>
    </span>
  </Notice>
}

const emptyOperation = (): FiscalOperation => ({
  id: '', name: '', purpose: 'venda', direction: 'saida', cfopInternal: '', cfopInterstate: '', icmsCode: '', additionalInfo: '', active: true,
})

export function FiscalOperationsPage() {
  const { settings, unavailable } = useFiscalSettings()
  const { invoices } = useInvoices()
  const { can } = useAccess()
  const [editing, setEditing] = useState<FiscalOperation>()
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  if (unavailable) return <section className="panel"><EmptyState title="Configurações fiscais indisponíveis" /></section>
  const editable = can('configuracoes', 'editar')
  const icmsLabel = settings.regime === 'normal' ? 'CST' : 'CSOSN'

  function run(action: () => void, message: string) {
    setNotice('')
    setError('')
    try {
      action()
      setNotice(message)
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível salvar a natureza de operação.'))
    }
  }

  return <>
    <FiscalSettingsHeading description="Cada natureza define o tipo da nota, o CFOP dentro e fora do estado e a tributação do ICMS." />
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    <section className="panel" aria-labelledby="operations-title">
      <PanelHeading id="operations-title" title="Naturezas de operação" icon={<ListChecks size={18} />}
        action={editable && <button type="button" className="button button-primary" onClick={() => { setNotice(''); setError(''); setEditing(emptyOperation()) }}>
          <Plus size={17} aria-hidden="true" /> Nova natureza</button>} />
      <div className="table-wrap">
        <table className="record-table" aria-label="Naturezas de operação">
          <thead><tr><th scope="col">Natureza</th><th scope="col">Tipo</th><th scope="col">CFOP no estado</th><th scope="col">CFOP fora</th><th scope="col">{icmsLabel}</th><th scope="col">Situação</th>{editable && <th scope="col"><span className="sr-only">Ações</span></th>}</tr></thead>
          <tbody>{settings.operations.map((operation) => {
            const isDefault = operation.id === settings.defaultOperationId
            const used = invoices.filter((invoice) => invoice.operationId === operation.id).length
            return <tr key={operation.id}>
              <th scope="row" className="record-primary">{operation.name}
                <span className="record-meta">{operationPurposes[operation.purpose]}{used > 0 && ` · ${used} ${used === 1 ? 'nota' : 'notas'}`}</span></th>
              <td data-label="Tipo">{operation.direction === 'saida' ? 'Saída' : 'Entrada'}</td>
              <td data-label="CFOP no estado" className="code">{operation.cfopInternal}</td>
              <td data-label="CFOP fora" className="code">{operation.cfopInterstate}</td>
              <td data-label={icmsLabel} className="code">{operation.icmsCode}</td>
              <td data-label="Situação">{isDefault ? <Badge tone="purple">Padrão dos pedidos</Badge> : <Badge tone={operation.active ? 'green' : 'neutral'}>{operation.active ? 'Ativa' : 'Inativa'}</Badge>}</td>
              {editable && <td data-label="Ações" className="operation-actions">
                <button type="button" className="text-button" onClick={() => { setNotice(''); setError(''); setEditing(operation) }}>Editar</button>
                {!isDefault && operation.active && operation.direction === 'saida' && <button type="button" className="text-button"
                  onClick={() => run(() => fiscalSettingsStore.setDefaultOperation(operation.id), `“${operation.name}” agora é a natureza padrão dos pedidos.`)}>Tornar padrão</button>}
                {!isDefault && used === 0 && <button type="button" className="text-button text-danger" aria-label={`Excluir ${operation.name}`}
                  onClick={() => run(() => fiscalSettingsStore.removeOperation(operation.id), 'Natureza excluída.')}><Trash2 size={15} aria-hidden="true" /> Excluir</button>}
              </td>}
            </tr>
          })}</tbody>
        </table>
      </div>
      <p className="settings-field-help operation-note">A nota de cada pedido usa a natureza padrão, e dá para escolher outra natureza de saída ao gerar. Naturezas de entrada (como a devolução) ficam prontas para as notas de devolução emitidas pelo backend. Confirme os códigos com a contabilidade.</p>
    </section>
    {editing && <OperationDialog operation={editing} icmsLabel={icmsLabel} onClose={() => setEditing(undefined)}
      onSaved={(saved) => setNotice(`Natureza “${saved.name}” salva.`)} />}
  </>
}

function OperationDialog({ operation, icmsLabel, onClose, onSaved }: { operation: FiscalOperation; icmsLabel: string; onClose: () => void; onSaved: (saved: FiscalOperation) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(operation)
  const [error, setError] = useState('')
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal() }, [])
  const set = (changes: Partial<FiscalOperation>) => setDraft((current) => ({ ...current, ...changes }))
  const [inside, outside] = draft.direction === 'saida' ? ['5', '6'] : ['1', '2']

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const saved = fiscalSettingsStore.saveOperation({ ...draft, id: draft.id || crypto.randomUUID() })
      onSaved(saved)
      dialog.current?.close()
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível salvar a natureza de operação.'))
    }
  }

  return <dialog className="stock-dialog stock-movement-dialog" ref={dialog} onClose={onClose} aria-labelledby="operation-title">
    <form onSubmit={submit}>
      <div className="dialog-heading">
        <div><h2 id="operation-title">{operation.id ? 'Editar natureza' : 'Nova natureza de operação'}</h2><p>O nome sai impresso no campo “Natureza da operação” da NF-e.</p></div>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={() => dialog.current?.close()}><X size={17} aria-hidden="true" /></button>
      </div>
      <div className="form-grid">
        <label className="field span-two">Nome<input value={draft.name} maxLength={60} required onChange={(event) => set({ name: event.target.value })} /></label>
        <label className="field">Finalidade<select value={draft.purpose} onChange={(event) => set({ purpose: event.target.value as OperationPurpose })}>
          {Object.entries(operationPurposes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="field">Tipo da nota<select value={draft.direction} onChange={(event) => set({ direction: event.target.value === 'entrada' ? 'entrada' : 'saida' })}>
          <option value="saida">Saída</option><option value="entrada">Entrada</option>
        </select></label>
        <label className="field">CFOP dentro do estado<input inputMode="numeric" value={draft.cfopInternal} maxLength={4} required placeholder={`${inside}xxx`}
          onChange={(event) => set({ cfopInternal: onlyDigits(event.target.value) })} /></label>
        <label className="field">CFOP para outros estados<input inputMode="numeric" value={draft.cfopInterstate} maxLength={4} required placeholder={`${outside}xxx`}
          onChange={(event) => set({ cfopInterstate: onlyDigits(event.target.value) })} /></label>
        <label className="field">{icmsLabel} do ICMS<input inputMode="numeric" value={draft.icmsCode} maxLength={3} required onChange={(event) => set({ icmsCode: onlyDigits(event.target.value) })} /></label>
        <label className="theme-check operation-active"><input type="checkbox" checked={draft.active} onChange={(event) => set({ active: event.target.checked })} /> Natureza ativa</label>
        <label className="field span-two">Informações complementares desta natureza<textarea rows={2} value={draft.additionalInfo} maxLength={1000}
          onChange={(event) => set({ additionalInfo: event.target.value })} /></label>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
        <button className="button button-primary" type="submit">Salvar natureza</button>
      </div>
    </form>
  </dialog>
}

export function CertificatePage() {
  const { certificate, unavailable } = useCertificate()
  const { can } = useAccess()
  const [type, setType] = useState<CertificateType>('a1_servidor')
  const [file, setFile] = useState<File>()
  const [password, setPassword] = useState('')
  const [inputKey, setInputKey] = useState(0)
  const [replacing, setReplacing] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const editable = can('configuracoes', 'editar')
  if (unavailable) return <section className="panel"><EmptyState title="Dados do certificado indisponíveis" /></section>
  const status = certificateStatus(certificate)
  const showForm = editable && (!certificate || replacing)

  function run(action: () => void, message: string) {
    setNotice('')
    setError('')
    try {
      action()
      setNotice(message)
    } catch (cause) {
      setError(errorText(cause, 'Não foi possível concluir a ação.'))
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) { setError('Selecione o arquivo do certificado.'); return }
    run(() => {
      certificateStore.upload(file, password)
      // O arquivo e a senha não ficam no navegador depois do envio.
      setFile(undefined)
      setPassword('')
      setInputKey((value) => value + 1)
      setReplacing(false)
    }, 'Certificado enviado (simulação). Na integração, o arquivo e a senha seguem direto para o servidor e não ficam no navegador.')
  }

  return <>
    <FiscalSettingsHeading description="Certificado e-CNPJ usado para assinar notas, cartas de correção, cancelamentos e inutilizações." />
    {notice && <Notice>{notice}</Notice>}
    {error && <Notice tone="error">{error}</Notice>}
    {certificate && <section className="panel detail-panel" aria-labelledby="certificate-current">
      <PanelHeading id="certificate-current" title="Certificado instalado" icon={<ShieldCheck size={19} />}
        action={<Badge tone={certificateTones[status.state]}>{certificateLabels[status.state]}</Badge>} />
      <div className="detail-body">
        {status.state !== 'valido' && <Notice tone="error" role="alert">{status.message}</Notice>}
        <dl className="certificate-facts">
          <div><dt>Tipo</dt><dd>{certificateTypes[certificate.type].label}</dd></div>
          <div><dt>Titular</dt><dd>{certificate.holder}</dd></div>
          <div><dt>CNPJ</dt><dd className="code">{certificate.cnpj ? formatDocument(certificate.cnpj) : '—'}</dd></div>
          <div><dt>Válido de</dt><dd>{dateFormat.format(new Date(certificate.validFrom))} a {dateFormat.format(new Date(certificate.validUntil))}</dd></div>
          <div><dt>Emitido por</dt><dd>{certificate.issuer}</dd></div>
          <div><dt>Arquivo</dt><dd>{certificate.fileName} · enviado em {dateFormat.format(new Date(certificate.uploadedAt))}</dd></div>
        </dl>
        {certificate.lastTest && <p className={certificate.lastTest.ok ? 'certificate-test' : 'certificate-test field-hint'}>
          Último teste em {dateTime.format(new Date(certificate.lastTest.date))}: {certificate.lastTest.message}</p>}
        {editable && <div className="heading-actions">
          <button type="button" className="button button-secondary" onClick={() => run(() => certificateStore.test(), 'Teste de comunicação concluído.')}>
            <Wifi size={16} aria-hidden="true" /> Testar comunicação com a SEFAZ</button>
          {!replacing && <button type="button" className="button button-secondary" onClick={() => { setNotice(''); setError(''); setReplacing(true) }}>
            <KeyRound size={16} aria-hidden="true" /> Substituir certificado</button>}
          <button type="button" className="text-button text-danger" onClick={() => run(() => certificateStore.remove(), 'Certificado removido. A emissão de notas fica bloqueada até um novo envio.')}>
            <Trash2 size={15} aria-hidden="true" /> Remover</button>
        </div>}
      </div>
    </section>}
    {!certificate && !editable && <section className="panel"><EmptyState title="Nenhum certificado enviado" description="Peça a um usuário com acesso às configurações para enviar o certificado A1." /></section>}
    {showForm && <form className="editor-form" onSubmit={submit}>
      <section className="panel form-panel">
        <PanelHeading title={certificate ? 'Substituir certificado' : 'Enviar certificado'} icon={<FileKey2 size={20} />} />
        <fieldset className="certificate-types">
          <legend>Tipo de certificado</legend>
          {Object.entries(certificateTypes).map(([value, item]) => <label key={value} className={`certificate-type${item.available ? '' : ' is-disabled'}`}>
            <input type="radio" name="certificateType" value={value} checked={type === value} disabled={!item.available} onChange={() => setType(value as CertificateType)} />
            <span><strong>{item.label}</strong>{item.available ? <Badge tone="green">Recomendado</Badge> : <Badge tone="neutral">Não disponível</Badge>}
              <span className="settings-field-help">{item.description}</span></span>
          </label>)}
        </fieldset>
        <div className="form-grid">
          <label className="field">Arquivo do certificado (.pfx ou .p12)
            <input key={inputKey} type="file" accept=".pfx,.p12,application/x-pkcs12" required onChange={(event) => setFile(event.target.files?.[0])} />
            <span className="settings-field-help">Até {maxCertificateBytes / 1024} KB. O CNPJ do certificado precisa ser o mesmo do emitente.</span>
          </label>
          <label className="field">Senha do certificado
            <input type="password" autoComplete="off" value={password} required onChange={(event) => setPassword(event.target.value)} />
            <span className="settings-field-help">Usada só para validar e instalar o certificado no servidor.</span>
          </label>
          <p className="settings-field-help span-two">Segurança: o arquivo e a senha vão direto para o servidor, que guarda o certificado criptografado. Eles não ficam salvos neste navegador nem são mostrados de novo. Avisaremos {expiryWarningDays} dias antes do vencimento.</p>
        </div>
      </section>
      <div className="form-actions">
        {certificate && <button className="button button-secondary" type="button" onClick={() => setReplacing(false)}>Cancelar</button>}
        <button className="button button-primary" type="submit">Enviar certificado</button>
      </div>
    </form>}
  </>
}
