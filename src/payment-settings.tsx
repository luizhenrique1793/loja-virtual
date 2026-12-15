import { ArrowDown, ArrowUp, Barcode, CreditCard, ScanLine, ShoppingBag, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { boletoOffersPix, cardAvailable, paymentSettingsStore, paymentTotal, pixExpirations, type PaymentMethodId, type PaymentSettings } from './payment-settings-store'
import { CardRules, PaymentRulesPanel, PixRules } from './payment-rules'
import { money, Notice, PageHeading, PanelHeading } from './ui'

const methods = {
  pix: { label: 'Pix', icon: ScanLine, description: 'Pagamento à vista.' },
  credit_card: { label: 'Cartão de crédito', icon: CreditCard, description: 'À vista ou em parcelas.' },
  boleto: { label: 'Boleto bancário', icon: Barcode, description: 'Pagamento à vista com boleto.' },
}

function readSettings() {
  try {
    return paymentSettingsStore.read()
  } catch {
    return undefined
  }
}

export function PaymentSettingsPage() {
  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title="Pagamentos" description="Organize as formas de pagamento que o cliente verá na finalização da compra." />
    <PaymentSettingsContent />
  </>
}

function PaymentSettingsContent() {
  const [saved, setSaved] = useState(readSettings)
  const [draft, setDraft] = useState(saved)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string }>()

  if (!draft || !saved) return <Notice tone="error">Não foi possível carregar as preferências de pagamento neste navegador.</Notice>

  const current = draft
  const dirty = JSON.stringify(current) !== JSON.stringify(saved)

  function change(next: PaymentSettings) {
    setDraft(next)
    setFeedback(undefined)
  }

  function move(index: number, direction: -1 | 1) {
    const ordered = [...current.methods]
    const destination = index + direction
    if (destination < 0 || destination >= ordered.length) return
    const [method] = ordered.splice(index, 1)
    ordered.splice(destination, 0, method)
    change({ ...current, methods: ordered })
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (current.card.maximumCents > 0 && current.card.maximumCents < current.card.minimumCents) {
      setFeedback({ tone: 'error', text: 'No cartão, o pedido máximo deve ser igual ou maior que o mínimo.' })
      return
    }
    const normalized = { ...current, card: { ...current.card, statementName: current.card.statementName.trim() } }
    try {
      paymentSettingsStore.save(normalized)
      setSaved(normalized)
      setDraft(normalized)
      setFeedback({ tone: 'success', text: 'Preferências salvas neste navegador.' })
    } catch {
      setFeedback({ tone: 'error', text: 'Não foi possível salvar as preferências neste navegador.' })
    }
  }

  return <div className="settings-split">
    <form className="editor-form" onSubmit={save}>
      <section className="panel" aria-labelledby="payment-methods">
        <PanelHeading title="Formas de pagamento" id="payment-methods" icon={<Wallet size={18} />} />
        <ol className="payment-method-list">
          {current.methods.map(({ id, enabled }, index) => {
            const { label, icon: Icon, description } = methods[id]
            return <li className="payment-method-row" key={id}>
              <span className="section-icon tone-purple" aria-hidden="true"><Icon size={17} /></span>
              <label className="payment-method-toggle">
                <span><strong>{label}</strong><small>{description}</small></span>
                <input type="checkbox" checked={enabled} aria-label={`Oferecer ${label}`}
                  onChange={(event) => change({ ...current, methods: current.methods.map((method) => method.id === id ? { ...method, enabled: event.target.checked } : method) })} />
              </label>
              <div className="payment-method-order">
                <button className="icon-button" type="button" aria-label={`Subir ${label}`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
                <button className="icon-button" type="button" aria-label={`Descer ${label}`} disabled={index === current.methods.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
              </div>
            </li>
          })}
        </ol>
      </section>
      <PaymentRulesPanel title="Configurar cartão de crédito" icon={CreditCard}>
        <CardRules rules={current.card} onChange={(card) => change({ ...current, card })} />
      </PaymentRulesPanel>
      <PaymentRulesPanel title="Configurar Pix" icon={ScanLine}>
        <PixRules rules={current.pix} onChange={(pix) => change({ ...current, pix })} />
      </PaymentRulesPanel>
      <PaymentRulesPanel title="Configurar boleto" icon={Barcode}>
        <div className="detail-body">
          <label className="settings-check">
            <input type="checkbox" checked={current.boleto.preferPix} aria-describedby="boleto-pix-help"
              onChange={(event) => change({ ...current, boleto: { preferPix: event.target.checked } })} />
            Oferecer boleto com Pix quando disponível
          </label>
          <p className="settings-field-help" id="boleto-pix-help">O boleto inclui QR Code quando a integração oferece essa opção. Nos demais casos, é exibido o boleto bancário.</p>
        </div>
      </PaymentRulesPanel>
      {feedback && <Notice tone={feedback.tone}>{feedback.text}</Notice>}
      <div className="form-actions">
        <button className="button button-secondary" type="button" disabled={!dirty} onClick={() => change(saved)}>Descartar alterações</button>
        <button className="button button-primary" type="submit" disabled={!dirty}>Salvar preferências</button>
      </div>
    </form>
    <PaymentPreview settings={current} />
  </div>
}

const exampleTotal = 14990

function PaymentPreview({ settings }: { settings: PaymentSettings }) {
  const [selected, setSelected] = useState<PaymentMethodId>()
  const [simulateBoletoPix, setSimulateBoletoPix] = useState(false)
  const available = settings.methods.filter(({ id, enabled }) => enabled && (id !== 'credit_card' || cardAvailable(settings.card, exampleTotal)))
  const current = available.find(({ id }) => id === selected)?.id ?? available[0]?.id
  const showSimulation = boletoOffersPix(settings, true)
  const boletoPix = boletoOffersPix(settings, simulateBoletoPix)
  const total = current === 'pix' ? paymentTotal(exampleTotal, settings.pix)
    : current === 'credit_card' ? paymentTotal(exampleTotal, settings.card) : exampleTotal
  const pixExpiration = pixExpirations.find(([minutes]) => minutes === settings.pix.expirationMinutes)?.[1]

  return <section className="panel" aria-labelledby="payment-preview">
    <PanelHeading title="Prévia do checkout" id="payment-preview" icon={<ShoppingBag size={18} />} />
    <div className="detail-body settings-stack">
      <div className="settings-preview-line"><span>Pedido de exemplo</span><strong>{money(exampleTotal)}</strong></div>
      {showSimulation && <label className="settings-check">
        <input type="checkbox" checked={simulateBoletoPix} onChange={(event) => setSimulateBoletoPix(event.target.checked)} />
        Simular provedor com boleto e Pix no mesmo documento
      </label>}
      {available.length ? <fieldset className="payment-preview-options">
        <legend>Forma de pagamento</legend>
        {available.map(({ id }) => {
          const { label, description } = methods[id]
          return <label className="payment-preview-option" key={id}>
            <input type="radio" name="preview-payment-method" checked={current === id} onChange={() => setSelected(id)} />
            <span>
              <strong>{id === 'boleto' && boletoPix ? 'Boleto com Pix' : label}</strong>
              <small>{id === 'credit_card' && settings.card.maxInstallments > 1 ? `Em até ${settings.card.maxInstallments} parcelas`
                : id === 'credit_card' ? 'Pagamento à vista.' : id === 'boleto' && boletoPix ? 'Pague pelo código de barras ou QR Code Pix.' : description}</small>
              {id === 'credit_card' && settings.card.maxInterestFreeInstallments > 1
                && <small>Até {settings.card.maxInterestFreeInstallments} parcelas sem juros</small>}
              {id === 'pix' && pixExpiration && <small>Validade solicitada do QR Code: {pixExpiration}</small>}
            </span>
          </label>
        })}
      </fieldset> : <p>Nenhuma forma está disponível para este pedido de exemplo.</p>}
      {current && <div className="settings-preview-line" aria-live="polite"><span>Total com a forma escolhida</span><strong>{money(total)}</strong></div>}
      <p className="settings-field-help">Simulação local com pedido fictício. O total considera os ajustes configurados. Juros e disponibilidade dependem da integração.</p>
    </div>
  </section>
}
