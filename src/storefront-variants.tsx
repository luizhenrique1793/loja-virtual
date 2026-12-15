import { useId } from 'react'
import type { Product, ProductVariant } from './catalog'
import { productPreferences, readPreferences } from './store-preferences'
import { money } from './ui'
import { optionsKey, sellableVariants, variantAxes, variantOptions } from './variants'

export interface VariantDisplay {
  /** `lista` usa campos de seleção; `botoes`, botões por valor. */
  layout: 'lista' | 'botoes'
  order: 'cadastro' | 'nome'
  selectSingle: boolean
  showPrice: boolean
}

/** Preferências de Configurações › Produtos › Variações, com valores padrão se o armazenamento falhar. */
export function variantDisplay(): VariantDisplay {
  try {
    const values = readPreferences(productPreferences)
    return {
      layout: values.variantLayout === 'botoes' ? 'botoes' : 'lista',
      order: values.variantOrder === 'nome' ? 'nome' : 'cadastro',
      selectSingle: values.selectSingleVariant !== false,
      showPrice: values.variantPrice === true,
    }
  } catch {
    return { layout: 'lista', order: 'cadastro', selectSingle: true, showPrice: false }
  }
}

const nameOrder = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })

/** Seleção inicial: variação indicada na URL ou, se houver uma única ativa e a preferência permitir, ela mesma. */
export function initialSelection(product: Product, display: VariantDisplay, variantId: string | null): Record<string, string> {
  const active = sellableVariants(product)
  const chosen = active.find((variant) => variant.id === variantId) ?? (display.selectSingle && active.length === 1 ? active[0] : undefined)
  return chosen ? variantOptions(product, chosen) : {}
}

export function selectedVariant(product: Product, selection: Record<string, string>): ProductVariant | undefined {
  const axes = variantAxes(product)
  if (axes.some((axis) => !selection[axis.name])) return undefined
  const key = optionsKey(axes, selection)
  return sellableVariants(product).find((variant) => optionsKey(axes, variantOptions(product, variant)) === key)
}

export function VariantPicker({ product, selection, display, onSelect }: {
  product: Product
  selection: Record<string, string>
  display: VariantDisplay
  onSelect: (selection: Record<string, string>) => void
}) {
  const ids = useId()
  const axes = variantAxes(product)
  const active = sellableVariants(product)
  // Variação que resultaria ao escolher `value` em `axis`, mantendo as demais escolhas.
  const resultFor = (axisName: string, value: string) => {
    const options = { ...selection, [axisName]: value }
    return axes.every((axis) => options[axis.name]) ? selectedVariant(product, options) : undefined
  }
  const stateFor = (axisName: string, value: string) => {
    const others = axes.filter((axis) => axis.name !== axisName && selection[axis.name])
    const matching = active.filter((variant) => {
      const options = variantOptions(product, variant)
      return options[axisName] === value && others.every((axis) => options[axis.name] === selection[axis.name])
    })
    return { exists: matching.length > 0, inStock: matching.some((variant) => variant.stock > 0) }
  }

  return <div className="storefront-variants">
    {axes.map((axis, index) => {
      const values = axis.values.filter((value) => active.some((variant) => variantOptions(product, variant)[axis.name] === value))
      if (display.order === 'nome') values.sort(nameOrder.compare)
      const label = (value: string) => {
        const state = stateFor(axis.name, value)
        const variant = resultFor(axis.name, value)
        return [value, display.showPrice && variant && money(variant.price), state.exists && !state.inStock && 'esgotado'].filter(Boolean).join(' · ')
      }
      return display.layout === 'botoes'
        ? <fieldset key={axis.name} className="storefront-variant-group">
          <legend>{axis.name}{selection[axis.name] && <span>: {selection[axis.name]}</span>}</legend>
          <div>{values.map((value) => {
            const state = stateFor(axis.name, value)
            return <button key={value} type="button" aria-pressed={selection[axis.name] === value}
              className={state.exists && state.inStock ? undefined : 'is-unavailable'}
              aria-label={label(value)} onClick={() => onSelect({ ...selection, [axis.name]: value })}>{value}</button>
          })}</div>
        </fieldset>
        : <label key={axis.name} className="field storefront-variant-select" htmlFor={`${ids}-${index}`}>{axis.name}
          <select id={`${ids}-${index}`} value={selection[axis.name] ?? ''} onChange={(event) => onSelect({ ...selection, [axis.name]: event.target.value })}>
            <option value="" disabled>Selecione</option>
            {values.map((value) => <option key={value} value={value}>{label(value)}</option>)}
          </select>
        </label>
    })}
  </div>
}
