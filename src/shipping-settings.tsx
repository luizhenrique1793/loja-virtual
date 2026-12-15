import { Calculator, MapPin, Store, Truck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { maximumOrderCents, normalizePostalCode, previewShipping, shippingSettingsStore, type ShippingSettings } from './shipping-settings-store'
import { purchasePreferences, readPreferences, storeProfile } from './store-preferences'
import { money, Notice, PageHeading, PanelHeading } from './ui'

function readSettings() {
  try {
    return shippingSettingsStore.read()
  } catch {
    return undefined
  }
}

function readPreference(preferences: typeof storeProfile, field: string) {
  try {
    return readPreferences(preferences)[field]
  } catch {
    return undefined
  }
}

function parseAmount(value: string) {
  const input = value.trim()
  if (!/^\d{1,6}(?:[,.]\d{1,2})?$/.test(input)) return null
  const cents = Math.round(Number(input.replace(',', '.')) * 100)
  return cents <= maximumOrderCents ? cents : null
}

export function ShippingSettingsPage() {
  const [initial] = useState(readSettings)

  return <>
    <Link className="back-link" to="/configuracoes">Voltar às configurações</Link>
    <PageHeading title="Frete e envio" description="Defina as opções de entrega e retirada e confira as regras em uma cotação de teste." />
    {initial ? <ShippingEditor initial={initial} /> : <Notice tone="error">Não foi possível carregar as preferências de frete neste navegador.</Notice>}
  </>
}

function ShippingEditor({ initial }: { initial: ShippingSettings }) {
  const [draft, setDraft] = useState(initial)
  const [minimum, setMinimum] = useState((initial.freeMinimumCents / 100).toFixed(2).replace('.', ','))
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string }>()
  const [origin] = useState(() => readPreference(storeProfile, 'postalCode'))
  const [showPaidAlternatives] = useState(() => readPreference(purchasePreferences, 'freeAlternatives') !== false)
  const minimumCents = parseAmount(minimum)
  const preview = { ...draft, freeShipping: draft.freeShipping && minimumCents !== null, freeMinimumCents: minimumCents ?? draft.freeMinimumCents }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft.freeShipping && minimumCents === null) {
      setFeedback({ tone: 'error', text: 'Informe um valor mínimo válido para o frete grátis.' })
      return
    }
    try {
      const next = { ...draft, freeMinimumCents: preview.freeMinimumCents }
      shippingSettingsStore.save(next)
      setDraft(next)
      setFeedback({ tone: 'success', text: 'Preferências de frete salvas neste navegador.' })
    } catch {
      setFeedback({ tone: 'error', text: 'Não foi possível salvar o frete neste navegador.' })
    }
  }

  return <div className="settings-split">
    <form className="editor-form" onSubmit={save} onChange={() => setFeedback(undefined)}>
      <section className="panel" aria-labelledby="shipping-delivery">
        <PanelHeading id="shipping-delivery" title="Entrega no endereço" icon={<Truck size={18} />} />
        <div className="detail-body settings-stack">
          <label className="settings-check"><input type="checkbox" checked={draft.delivery}
            onChange={(event) => setDraft({ ...draft, delivery: event.target.checked })} /> Oferecer entrega por CEP</label>
          <div><p>CEP de origem: {typeof origin === 'string' && origin ? origin : 'a configurar'}</p>
            <Link className="text-button" to="/configuracoes/informacoes">Editar endereço de origem</Link></div>
        </div>
      </section>
      <section className="panel" aria-labelledby="shipping-pickup">
        <PanelHeading id="shipping-pickup" title="Retirada na loja" icon={<Store size={18} />} />
        <div className="detail-body settings-stack">
          <label className="settings-check"><input type="checkbox" checked={draft.pickup}
            onChange={(event) => setDraft({ ...draft, pickup: event.target.checked })} /> Oferecer retirada gratuita</label>
          {draft.pickup && <label className="field">Dias úteis para preparar a retirada
            <select value={draft.pickupDays} onChange={(event) => setDraft({ ...draft, pickupDays: Number(event.target.value) })}>
              <option value={0}>No mesmo dia</option>
              {Array.from({ length: 30 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
            </select>
          </label>}
        </div>
      </section>
      <section className="panel" aria-labelledby="shipping-free">
        <PanelHeading id="shipping-free" title="Frete grátis" icon={<MapPin size={18} />} />
        <div className="detail-body settings-stack">
          <label className="settings-check"><input type="checkbox" checked={draft.freeShipping}
            onChange={(event) => setDraft({ ...draft, freeShipping: event.target.checked })} /> Oferecer entrega econômica grátis a partir de um valor</label>
          {draft.freeShipping && <label className="field">Subtotal mínimo (R$)
            <input inputMode="decimal" value={minimum} onChange={(event) => setMinimum(event.target.value)} />
          </label>}
          {draft.freeShipping && !draft.delivery && <p className="settings-field-help">A regra entra na prévia quando a entrega por CEP estiver habilitada.</p>}
        </div>
      </section>
      {feedback && <Notice tone={feedback.tone}>{feedback.text}</Notice>}
      <div className="form-actions"><button className="button button-primary" type="submit">Salvar preferências</button></div>
    </form>
    <ShippingSimulator settings={preview} showPaidAlternatives={showPaidAlternatives} />
  </div>
}

function ShippingSimulator({ settings, showPaidAlternatives }: { settings: ShippingSettings; showPaidAlternatives: boolean }) {
  const [destination, setDestination] = useState('01000-000')
  const [subtotal, setSubtotal] = useState('149,90')
  const [request, setRequest] = useState<{ postalCode: string; subtotalCents: number }>()
  const [error, setError] = useState('')
  const options = request ? previewShipping(settings, request.postalCode, request.subtotalCents, showPaidAlternatives) : []

  function quote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const postalCode = normalizePostalCode(destination)
    const subtotalCents = parseAmount(subtotal)
    if (!postalCode || subtotalCents === null) {
      setRequest(undefined)
      setError(!postalCode ? 'Informe um CEP de destino com oito dígitos.' : 'Informe um subtotal válido.')
      return
    }
    setError('')
    setRequest({ postalCode, subtotalCents })
  }

  return <section className="panel" aria-labelledby="shipping-simulation">
    <PanelHeading id="shipping-simulation" title="Simular entrega" icon={<Calculator size={18} />} />
    <div className="detail-body settings-stack">
      <p className="settings-field-help">Valores e prazos fictícios. A prévia usa as regras em edição. A cotação real depende da integração escolhida.</p>
      <form className="settings-stack" onSubmit={quote} onChange={() => { setRequest(undefined); setError('') }}>
        <label className="field">CEP de destino<input value={destination} inputMode="numeric" maxLength={9}
          onChange={(event) => setDestination(event.target.value)} /></label>
        <label className="field">Subtotal do pedido (R$)<input value={subtotal} inputMode="decimal"
          onChange={(event) => setSubtotal(event.target.value)} /></label>
        <div className="form-actions"><button className="button button-secondary" type="submit">Simular frete</button></div>
      </form>
      {error && <Notice tone="error">{error}</Notice>}
      {request && <div aria-live="polite">
        {options.length === 0 ? <p>Nenhuma opção habilitada para esta simulação.</p> : <ul className="shipping-results">
          {options.map((option) => <li key={option.id} className="settings-preview-line">
            <span><strong>{option.label}</strong><small>{option.days === 0 ? 'No mesmo dia' : `${option.days} ${option.days === 1 ? 'dia útil' : 'dias úteis'}`}</small></span>
            <strong>{option.priceCents === 0 ? 'Grátis' : money(option.priceCents)}</strong>
          </li>)}
        </ul>}
      </div>}
    </div>
  </section>
}
