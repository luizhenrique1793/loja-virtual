import { ChevronDown, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { installmentLimit, moneyLimit, pixExpirations, statementNameLimit, type CardSettings, type PaymentAdjustment, type PixSettings } from './payment-settings-store'

const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false })

export function PaymentRulesPanel({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return <details className="panel payment-rules">
    <summary className="panel-heading">
      <span className="section-icon tone-purple" aria-hidden="true"><Icon size={18} /></span>
      <strong>{title}</strong>
      <ChevronDown size={18} aria-hidden="true" />
    </summary>
    {children}
  </details>
}

export function DecimalField({ label, value, limit, onChange }: { label: string; value: number; limit: number; onChange: (value: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <label className="field">{label}
    <input inputMode="decimal" value={text ?? decimal.format(value / 100)}
      onBlur={() => setText(null)}
      onChange={(event) => {
        const input = event.target.value
        if (!/^\d{0,7}([,.]\d{0,2})?$/.test(input)) return
        const next = Math.round((Number(input.replace(',', '.')) || 0) * 100)
        if (next > limit) return
        setText(input)
        onChange(next)
      }} />
  </label>
}

function AdjustmentFields<T extends PaymentAdjustment>({ rules, onChange }: { rules: T; onChange: (rules: T) => void }) {
  return <>
    <DecimalField label="Acréscimo fixo (R$)" value={rules.fixedFeeCents} limit={moneyLimit}
      onChange={(fixedFeeCents) => onChange({ ...rules, fixedFeeCents })} />
    <label className="field">Ajuste percentual
      <select value={rules.adjustment} onChange={(event) => onChange({ ...rules, adjustment: event.target.value as PaymentAdjustment['adjustment'] })}>
        <option value="none">Sem ajuste</option>
        <option value="discount">Desconto</option>
        <option value="surcharge">Acréscimo</option>
      </select>
    </label>
    {rules.adjustment !== 'none' && <DecimalField label={rules.adjustment === 'discount' ? 'Desconto (%)' : 'Acréscimo (%)'}
      value={rules.percentageBps} limit={10000} onChange={(percentageBps) => onChange({ ...rules, percentageBps })} />}
    <p className="settings-field-help span-two">O percentual incide sobre o total original do pedido. O acréscimo fixo é somado separadamente.</p>
  </>
}

function InstallmentOptions({ max }: { max: number }) {
  return <>{Array.from({ length: max }, (_, index) => <option key={index + 1} value={index + 1}>{index === 0 ? '1 parcela (à vista)' : `${index + 1} parcelas`}</option>)}</>
}

export function CardRules({ rules, onChange }: { rules: CardSettings; onChange: (rules: CardSettings) => void }) {
  return <div className="form-grid settings-page-grid">
    <label className="field">Máximo de parcelas
      <select value={rules.maxInstallments} onChange={(event) => {
        const maxInstallments = Number(event.target.value)
        onChange({ ...rules, maxInstallments, maxInterestFreeInstallments: Math.min(rules.maxInterestFreeInstallments, maxInstallments) })
      }}><InstallmentOptions max={installmentLimit} /></select>
    </label>
    <label className="field">Máximo de parcelas sem juros
      <select value={rules.maxInterestFreeInstallments} onChange={(event) => onChange({ ...rules, maxInterestFreeInstallments: Number(event.target.value) })}>
        <InstallmentOptions max={rules.maxInstallments} />
      </select>
    </label>
    <label className="field span-two">Nome na fatura do comprador (opcional)
      <input value={rules.statementName} maxLength={statementNameLimit} onChange={(event) => onChange({ ...rules, statementName: event.target.value })} />
      <span className="settings-field-help">A exibição do nome e o parcelamento dependem das regras do provedor.</span>
    </label>
    <DecimalField label="Pedido mínimo para oferecer cartão (R$)" value={rules.minimumCents} limit={moneyLimit}
      onChange={(minimumCents) => onChange({ ...rules, minimumCents })} />
    <DecimalField label="Pedido máximo para oferecer cartão (R$)" value={rules.maximumCents} limit={moneyLimit}
      onChange={(maximumCents) => onChange({ ...rules, maximumCents })} />
    <p className="settings-field-help span-two">Use zero para deixar o respectivo limite em aberto.</p>
    <AdjustmentFields rules={rules} onChange={onChange} />
  </div>
}

export function PixRules({ rules, onChange }: { rules: PixSettings; onChange: (rules: PixSettings) => void }) {
  return <div className="form-grid settings-page-grid">
    <label className="field span-two">Expiração do QR Code
      <select value={rules.expirationMinutes ?? ''} onChange={(event) => onChange({ ...rules, expirationMinutes: event.target.value ? Number(event.target.value) : null })}>
        <option value="">Usar prazo do provedor</option>
        {pixExpirations.map(([minutes, label]) => <option value={minutes} key={minutes}>{label}</option>)}
      </select>
      <span className="settings-field-help">O prazo solicitado será validado pelo provedor na emissão do QR Code.</span>
    </label>
    <AdjustmentFields rules={rules} onChange={onChange} />
  </div>
}
