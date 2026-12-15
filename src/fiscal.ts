import type { Product, ProductVariant } from './catalog'
import { onlyDigits } from './stock-store'

// Regras fiscais usadas pelo cadastro de produtos e pela emissão simulada de NF-e (modelo 55).
// A validação definitiva (tabela NCM vigente, CEST × NCM, GTIN no Cadastro Centralizado) é do backend/emissor.

/** Origem da mercadoria (tabela A do CST / campo `orig`). */
export const productOrigins = {
  '0': 'Nacional, exceto as indicadas nos códigos 3, 4, 5 e 8',
  '1': 'Estrangeira – importação direta',
  '2': 'Estrangeira – adquirida no mercado interno',
  '3': 'Nacional, com conteúdo de importação superior a 40% e inferior ou igual a 70%',
  '4': 'Nacional, produzida conforme processos produtivos básicos',
  '5': 'Nacional, com conteúdo de importação inferior ou igual a 40%',
  '6': 'Estrangeira – importação direta, sem similar nacional (lista CAMEX)',
  '7': 'Estrangeira – mercado interno, sem similar nacional (lista CAMEX)',
  '8': 'Nacional, com conteúdo de importação superior a 70%',
} as const
export type ProductOrigin = keyof typeof productOrigins

export interface ProductFiscal {
  /** Origem da mercadoria. */
  origin: ProductOrigin
  /** Nomenclatura Comum do Mercosul, 8 dígitos sem pontos. */
  ncm: string
  /** Código Especificador da Substituição Tributária, 7 dígitos. Opcional. */
  cest: string
  /** GTIN/EAN da unidade comercial. Vazio equivale a “SEM GTIN”. Com variações, cada variação tem o próprio. */
  gtin: string
  /** Unidade tributável (ex.: UN). Vazio usa a unidade do produto. */
  taxUnit: string
}

export const formatNcm = (ncm: string) => ncm.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3')
export const formatCest = (cest: string) => cest.replace(/^(\d{2})(\d{3})(\d{2})$/, '$1.$2.$3')

/** GTIN-8, 12, 13 ou 14 com dígito verificador módulo 10. */
export function isGtin(value: string) {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return false
  const digits = value.split('').map(Number)
  const check = digits.pop()!
  const sum = digits.reverse().reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === check
}

export function isCpf(value: string) {
  const digits = onlyDigits(value)
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false
  const dv = (length: number) => {
    const sum = digits.slice(0, length).split('').reduce((total, digit, index) => total + Number(digit) * (length + 1 - index), 0)
    const rest = (sum * 10) % 11
    return rest === 10 ? 0 : rest
  }
  return dv(9) === Number(digits[9]) && dv(10) === Number(digits[10])
}

export function isCnpj(value: string) {
  const digits = onlyDigits(value)
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false
  const dv = (length: number) => {
    const weights = length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const rest = digits.slice(0, length).split('').reduce((total, digit, index) => total + Number(digit) * weights[index], 0) % 11
    return rest < 2 ? 0 : 11 - rest
  }
  return dv(12) === Number(digits[12]) && dv(13) === Number(digits[13])
}

export const formatDocument = (value: string) => {
  const digits = onlyDigits(value)
  return digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
    : digits.length === 14 ? digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : value
}

/** Problemas que impedem emitir NF-e com o produto (ou a variação vendida). Vazio quando está completo. */
export function fiscalIssues(product: Product, variant?: ProductVariant) {
  const fiscal = product.fiscal
  const issues: string[] = []
  if (!fiscal) return ['Dados fiscais não preenchidos']
  if (!/^\d{8}$/.test(fiscal.ncm)) issues.push('NCM com 8 dígitos')
  if (fiscal.cest && !/^\d{7}$/.test(fiscal.cest)) issues.push('CEST com 7 dígitos')
  if (!Object.hasOwn(productOrigins, fiscal.origin)) issues.push('Origem da mercadoria')
  const gtin = variant ? variant.gtin ?? '' : fiscal.gtin
  if (gtin && !isGtin(gtin)) issues.push(variant ? `GTIN/EAN da variação ${variant.name}` : 'GTIN/EAN válido')
  return issues
}

export const hasFiscalData = (product: Product) => fiscalIssues(product).length === 0
  && (product.variants ?? []).every((variant) => fiscalIssues(product, variant).length === 0)

/** Código IBGE da UF, usado na chave de acesso. */
export const ufCodes: Record<string, string> = {
  RO: '11', AC: '12', AM: '13', RR: '14', PA: '15', AP: '16', TO: '17', MA: '21', PI: '22', CE: '23', RN: '24', PB: '25', PE: '26', AL: '27',
  SE: '28', BA: '29', MG: '31', ES: '32', RJ: '33', SP: '35', PR: '41', SC: '42', RS: '43', MS: '50', MT: '51', GO: '52', DF: '53',
}

/**
 * Chave de acesso da NF-e (44 dígitos): cUF, AAMM, CNPJ, modelo 55, série, número, tipo de emissão 1, código numérico e DV.
 * Na operação, a chave é montada pelo emissor e só vale após a autorização da SEFAZ.
 */
export function accessKey({ uf, date, cnpj, series, number, code }: { uf: string; date: Date; cnpj: string; series: number; number: number; code: number }) {
  const yearMonth = date.toISOString().slice(2, 4) + date.toISOString().slice(5, 7)
  const base = [ufCodes[uf] ?? '00', yearMonth, onlyDigits(cnpj).padStart(14, '0'), '55', String(series).padStart(3, '0'),
    String(number).padStart(9, '0'), '1', String(code).padStart(8, '0')].join('')
  let weight = 2
  let sum = 0
  for (let index = base.length - 1; index >= 0; index--) {
    sum += Number(base[index]) * weight
    weight = weight === 9 ? 2 : weight + 1
  }
  const rest = sum % 11
  return base + String(rest < 2 ? 0 : 11 - rest)
}
