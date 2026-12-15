import { Plus, Trash2, Wand2 } from 'lucide-react'
import { useId, useState } from 'react'
import type { Product, ProductVariant, VariantAxis } from './catalog'
import { combinations, optionsKey, variantAxes, variantLimits, variantName, variantOptions } from './variants'
import { Notice } from './ui'

export interface AxisDraft { key: string; name: string; values: string }
export interface VariantDraft {
  id: string
  name: string
  sku: string
  price: string
  /** Estoque inicial; só é usado em variações ainda não salvas. */
  stock: string
  active: boolean
  options: Record<string, string>
  gtin: string
}
export interface VariantState {
  axes: AxisDraft[]
  /** Atributos usados na última geração; diferem de `axes` enquanto houver alteração não aplicada. */
  applied: VariantAxis[]
  variants: VariantDraft[]
}

const splitValues = (text: string) => [...new Map(text.split(',').map((value) => value.trim()).filter(Boolean)
  .map((value) => [value.toLowerCase(), value.slice(0, variantLimits.value)])).values()]

export const parseAxes = (axes: AxisDraft[]): VariantAxis[] => axes.map((axis) => ({ name: axis.name.trim(), values: splitValues(axis.values) }))
const sameAxes = (a: VariantAxis[], b: VariantAxis[]) => JSON.stringify(a) === JSON.stringify(b)
export const hasPendingAxes = (state: VariantState) => state.axes.length > 0 && !sameAxes(parseAxes(state.axes), state.applied)

export function initialVariantState(product?: Product): VariantState {
  if (!product?.variants?.length) return { axes: [], applied: [], variants: [] }
  const axes = variantAxes(product)
  return {
    axes: axes.map((axis) => ({ key: crypto.randomUUID(), name: axis.name, values: axis.values.join(', ') })),
    applied: axes,
    variants: product.variants.map((variant) => ({
      id: variant.id, name: variant.name, sku: variant.sku, price: (variant.price / 100).toFixed(2), stock: String(variant.stock),
      active: variant.active !== false, options: variantOptions(product, variant), gtin: variant.gtin ?? '',
    })),
  }
}

/** Converte o rascunho em variações do produto. `saved` são as variações já gravadas, cujo saldo não muda pelo cadastro. */
export function toVariants(state: VariantState, saved: ProductVariant[] = []): ProductVariant[] {
  return state.variants.map((draft) => {
    const existing = saved.find((variant) => variant.id === draft.id)
    return {
      id: draft.id, name: draft.name, sku: draft.sku.trim(), price: Math.round(Number(draft.price.replace(',', '.')) * 100),
      stock: existing ? existing.stock : Number(draft.stock || 0), active: draft.active, options: draft.options, gtin: draft.gtin.replace(/D/g, ''),
      ...(existing?.cost !== undefined && { cost: existing.cost }),
    }
  })
}

const skuPart = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 6)

export function VariantEditor({ state, onChange, saved, defaults }: {
  state: VariantState
  onChange: (state: VariantState) => void
  saved: ProductVariant[]
  /** Lê SKU e preço atuais do formulário do produto para sugerir valores. */
  defaults: () => { sku: string; price: string }
}) {
  const ids = useId()
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string }>()
  const pending = hasPendingAxes(state)
  const savedById = new Map(saved.map((variant) => [variant.id, variant]))

  function updateAxis(index: number, change: Partial<AxisDraft>) {
    setMessage(undefined)
    onChange({ ...state, axes: state.axes.map((axis, position) => position === index ? { ...axis, ...change } : axis) })
  }

  function updateVariant(id: string, change: Partial<VariantDraft>) {
    onChange({ ...state, variants: state.variants.map((variant) => variant.id === id ? { ...variant, ...change } : variant) })
  }

  function generate() {
    const axes = parseAxes(state.axes)
    const names = axes.map((axis) => axis.name.toLowerCase())
    const error = axes.some((axis) => !axis.name) ? 'Dê um nome a cada atributo.'
      : new Set(names).size !== names.length ? 'Os atributos devem ter nomes diferentes.'
        : axes.some((axis) => !axis.values.length) ? 'Informe ao menos um valor em cada atributo, separados por vírgula.'
          : axes.some((axis) => axis.values.length > variantLimits.values) ? `Cada atributo aceita até ${variantLimits.values} valores.`
            : axes.reduce((total, axis) => total * axis.values.length, 1) > variantLimits.combinations ? `As combinações passam do limite de ${variantLimits.combinations} variações.` : ''
    if (error) {
      setMessage({ tone: 'error', text: error })
      return
    }
    // Atributos renomeados mantêm a posição: os valores das variações existentes são reaproveitados por posição.
    const remapped = state.variants.map((variant) => ({
      ...variant,
      options: Object.fromEntries(axes.map((axis, index) => [axis.name, variant.options[state.applied[index]?.name ?? axis.name] ?? variant.options[axis.name] ?? ''])),
    }))
    const byKey = new Map(remapped.map((variant) => [optionsKey(axes, variant.options), variant]))
    const { sku, price } = defaults()
    const variants = combinations(axes).map((options) => {
      const existing = byKey.get(optionsKey(axes, options))
      const name = variantName(axes, options)
      return existing ? { ...existing, name, options } : {
        id: crypto.randomUUID(), name, options, active: true, stock: '0', price: price || '0.00', gtin: '',
        sku: [sku.trim() || 'SKU', ...axes.map((axis) => skuPart(options[axis.name]))].join('-'),
      }
    })
    const kept = new Set(variants.map((variant) => variant.id))
    const removed = state.variants.filter((variant) => !kept.has(variant.id))
    const added = variants.filter((variant) => !state.variants.some((item) => item.id === variant.id)).length
    onChange({ axes: state.axes, applied: axes, variants })
    setMessage({
      tone: removed.some((variant) => savedById.has(variant.id)) ? 'error' : 'success',
      text: [`${variants.length} ${variants.length === 1 ? 'variação' : 'variações'}`, added && `${added} nova${added > 1 ? 's' : ''}`,
        removed.length && `${removed.length} removida${removed.length > 1 ? 's' : ''}${removed.some((variant) => savedById.has(variant.id)) ? '. Variações salvas com saldo ou lançamentos não podem ser removidas: desative-as' : ''}`]
        .filter(Boolean).join(' · ') + '.',
    })
  }

  return <>
    <p className="settings-field-help span-two">Use atributos como cor ou tamanho e separe os valores por vírgula. Cada combinação vira uma variação com SKU, preço e estoque próprios.</p>
    {state.axes.map((axis, index) => <div className="variant-axis span-two" key={axis.key}>
      <label className="field">Atributo
        <input value={axis.name} maxLength={variantLimits.name} placeholder={index === 0 ? 'Ex.: Cor' : 'Ex.: Tamanho'} list={`${ids}-axes`}
          onChange={(event) => updateAxis(index, { name: event.target.value })} />
      </label>
      <label className="field">Valores
        <input value={axis.values} placeholder={index === 0 ? 'Preto, Branco, Azul' : 'P, M, G'}
          onChange={(event) => updateAxis(index, { values: event.target.value })} />
      </label>
      <button type="button" className="icon-button" aria-label={`Remover atributo ${axis.name || index + 1}`} title="Remover atributo"
        onClick={() => { setMessage(undefined); onChange({ ...state, axes: state.axes.filter((_, position) => position !== index) }) }}><Trash2 size={16} aria-hidden="true" /></button>
    </div>)}
    <datalist id={`${ids}-axes`}><option value="Cor" /><option value="Tamanho" /><option value="Voltagem" /><option value="Material" /></datalist>
    <div className="span-two heading-actions">
      {state.axes.length < variantLimits.axes && <button className="button button-secondary" type="button"
        onClick={() => onChange({ ...state, axes: [...state.axes, { key: crypto.randomUUID(), name: '', values: '' }] })}>
        <Plus size={17} aria-hidden="true" /> Adicionar atributo</button>}
      {state.axes.length > 0 && <button className={`button ${pending ? 'button-primary' : 'button-secondary'}`} type="button" onClick={generate}>
        <Wand2 size={17} aria-hidden="true" /> {state.variants.length ? 'Atualizar variações' : 'Gerar variações'}</button>}
      {state.axes.length === 0 && state.variants.length > 0 && <button className="button button-secondary" type="button"
        onClick={() => onChange({ axes: [], applied: [], variants: [] })}>Remover todas as variações</button>}
    </div>
    {pending && <p className="field-hint span-two" role="status">Os atributos foram alterados. Clique em “{state.variants.length ? 'Atualizar' : 'Gerar'} variações” para aplicar.</p>}
    {message && <div className="span-two"><Notice tone={message.tone}>{message.text}</Notice></div>}
    {state.variants.length > 0 && <div className="span-two table-wrap variant-table-wrap">
      <table className="record-table variant-table" aria-label="Variações">
        <thead><tr><th scope="col">Variação</th><th scope="col">SKU</th><th scope="col">Preço (R$)</th><th scope="col">GTIN/EAN</th><th scope="col">Estoque</th><th scope="col">Ativa</th></tr></thead>
        <tbody>{state.variants.map((variant) => {
          const savedVariant = savedById.get(variant.id)
          return <tr key={variant.id} className={variant.active ? undefined : 'is-inactive'}>
            <th scope="row" className="record-primary">{variant.name}</th>
            <td data-label="SKU"><input className="code" aria-label={`SKU de ${variant.name}`} value={variant.sku} maxLength={60}
              onChange={(event) => updateVariant(variant.id, { sku: event.target.value })} /></td>
            <td data-label="Preço (R$)"><input aria-label={`Preço de ${variant.name}`} type="number" min="0" max="99999999.99" step="0.01" value={variant.price}
              onChange={(event) => updateVariant(variant.id, { price: event.target.value })} /></td>
            <td data-label="GTIN/EAN"><input className="code" inputMode="numeric" aria-label={`GTIN/EAN de ${variant.name}`} placeholder="SEM GTIN" value={variant.gtin} maxLength={14}
              onChange={(event) => updateVariant(variant.id, { gtin: event.target.value })} /></td>
            <td data-label="Estoque">{savedVariant
              ? <span className="metric" title="O saldo muda por lançamento de estoque">{savedVariant.stock}</span>
              : <input aria-label={`Estoque inicial de ${variant.name}`} type="number" min="0" step="1" value={variant.stock}
                onChange={(event) => updateVariant(variant.id, { stock: event.target.value })} />}</td>
            <td data-label="Ativa"><input type="checkbox" aria-label={`${variant.name} ativa na loja`} checked={variant.active}
              onChange={(event) => updateVariant(variant.id, { active: event.target.checked })} /></td>
          </tr>
        })}</tbody>
      </table>
    </div>}
    {state.variants.length > 1 && <div className="span-two heading-actions">
      <button className="text-button" type="button" onClick={() => {
        const { price } = defaults()
        if (price) onChange({ ...state, variants: state.variants.map((variant) => ({ ...variant, price })) })
      }}>Usar o preço de venda do produto em todas</button>
    </div>}
  </>
}
