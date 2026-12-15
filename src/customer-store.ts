import { useEffect, useState } from 'react'
import { isCnpj, isCpf } from './fiscal'
import { states } from './store-preferences'

// Contas de clientes da loja virtual (área "Minha conta").
// Demonstração local: a senha não é verificada nem guardada. No backend, a conta de cliente é separada dos
// usuários do painel, com senha em hash, confirmação de e-mail, sessão própria e limite de tentativas.

export interface CustomerAddress {
  id: string
  /** Nome curto, ex.: Casa, Trabalho. */
  label: string
  recipient: string
  /** Só dígitos. */
  postalCode: string
  street: string
  number: string
  complement: string
  district: string
  city: string
  state: string
}

export interface CustomerAccount {
  id: string
  name: string
  email: string
  /** CPF ou CNPJ, só dígitos. */
  document: string
  phone: string
  marketing: boolean
  addresses: CustomerAddress[]
  defaultAddressId?: string
  createdAt: string
  /** Pedido de exclusão (LGPD). O backend anonimiza os dados respeitando a guarda fiscal dos pedidos. */
  deletionRequestedAt?: string
}

const accountsKey = 'rarissimo-shop:customers:v1'
const sessionKey = 'loja-teste:customer-session:v1'
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

export const onlyDigits = (value: string) => value.replace(/\D/g, '')

const nameParticles = new Set(['da', 'das', 'de', 'do', 'dos', 'e'])
/** Ajusta nomes digitados todo em minúsculas ou maiúsculas ("luiz henrique" → "Luiz Henrique"); preserva grafias mistas. */
export function formatPersonName(value: string) {
  const name = value.trim().replace(/\s+/g, ' ')
  if (name !== name.toLowerCase() && name !== name.toUpperCase()) return name
  return name.toLowerCase().split(' ').map((word, index) => index > 0 && nameParticles.has(word) ? word
    : word.split(/([-'])/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('')).join(' ')
}
export const formatPostalCode = (value: string) => onlyDigits(value).replace(/^(\d{5})(\d{3})$/, '$1-$2')
export const normalizeEmail = (value: string) => value.trim().toLowerCase()

/** Endereço em uma linha, no formato usado pelos pedidos (termina na UF). */
export const addressLine = (address: Pick<CustomerAddress, 'street' | 'number' | 'complement' | 'city' | 'state'>) =>
  `${address.street.trim()}, ${address.number.trim()}${address.complement.trim() ? ` – ${address.complement.trim()}` : ''} · ${address.city.trim()} – ${address.state}`

const sampleAccounts: CustomerAccount[] = [
  {
    id: 'c01', name: 'Camila Almeida', email: 'camila@example.com', document: '', phone: '(44) 90000-0000', marketing: true,
    addresses: [{ id: 'a01', label: 'Casa', recipient: 'Camila Almeida', postalCode: '87000000', street: 'Rua Exemplo', number: '100', complement: '', district: 'Centro', city: 'Maringá', state: 'PR' }],
    defaultAddressId: 'a01', createdAt: '2026-11-20T10:00:00-03:00',
  },
  {
    id: 'c03', name: 'Beatriz Rocha', email: 'beatriz@example.com', document: '', phone: '', marketing: false,
    addresses: [{ id: 'a02', label: 'Casa', recipient: 'Beatriz Rocha', postalCode: '86000000', street: 'Rua Demonstração', number: '45', complement: '', district: 'Centro', city: 'Londrina', state: 'PR' }],
    defaultAddressId: 'a02', createdAt: '2026-11-28T15:00:00-03:00',
  },
]

function isAddress(value: unknown): value is CustomerAddress {
  if (typeof value !== 'object' || value === null) return false
  const address = value as Partial<CustomerAddress>
  return [address.id, address.label, address.recipient, address.postalCode, address.street, address.number, address.complement, address.district, address.city, address.state]
    .every((field) => typeof field === 'string')
}

function isAccount(value: unknown): value is CustomerAccount {
  if (typeof value !== 'object' || value === null) return false
  const account = value as Partial<CustomerAccount>
  return [account.id, account.name, account.email, account.document, account.phone, account.createdAt].every((field) => typeof field === 'string')
    && typeof account.marketing === 'boolean' && Array.isArray(account.addresses) && account.addresses.every(isAddress)
}

/** Problemas de um endereço, na ordem do formulário. */
export function addressIssues(address: CustomerAddress) {
  const issues: string[] = []
  if (!address.recipient.trim()) issues.push('Informe quem vai receber.')
  if (onlyDigits(address.postalCode).length !== 8) issues.push('Informe um CEP com oito dígitos.')
  if (!address.street.trim()) issues.push('Informe a rua.')
  if (!address.number.trim()) issues.push('Informe o número ou “S/N”.')
  if (!address.district.trim()) issues.push('Informe o bairro.')
  if (!address.city.trim()) issues.push('Informe a cidade.')
  if (!states.includes(address.state)) issues.push('Selecione o estado.')
  return issues
}

export function passwordIssue(password: string) {
  if (password.length < 8) return 'A senha deve ter ao menos 8 caracteres.'
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return 'Use letras e números na senha.'
  return ''
}

export function documentIssue(document: string) {
  const digits = onlyDigits(document)
  if (!digits) return ''
  return (digits.length === 11 && isCpf(digits)) || (digits.length === 14 && isCnpj(digits)) ? '' : 'CPF ou CNPJ inválido.'
}

function write(accounts: CustomerAccount[]) {
  localStorage.setItem(accountsKey, JSON.stringify(accounts))
  notify()
}

export const customerStore = {
  read(): CustomerAccount[] {
    const raw = localStorage.getItem(accountsKey)
    if (raw === null) return sampleAccounts
    const stored: unknown = JSON.parse(raw)
    if (!Array.isArray(stored) || !stored.every(isAccount)) throw new Error('As contas de clientes locais estão indisponíveis.')
    return stored
  },
  readSession(): string | undefined {
    const raw = localStorage.getItem(sessionKey)
    if (raw === null) return undefined
    const session: unknown = JSON.parse(raw)
    return typeof session === 'object' && session !== null && typeof (session as { id?: unknown }).id === 'string' ? (session as { id: string }).id : undefined
  },
  current(): CustomerAccount | undefined {
    const id = customerStore.readSession()
    return id ? customerStore.read().find((account) => account.id === id) : undefined
  },
  /** Login de demonstração: aceita qualquer senha não vazia de uma conta existente. */
  login(email: string, password: string): CustomerAccount {
    if (!emailPattern.test(email.trim()) || !password) throw new Error('Informe e-mail e senha.')
    const account = customerStore.read().find((item) => item.email === normalizeEmail(email))
    if (!account) throw new Error('E-mail ou senha incorretos.')
    localStorage.setItem(sessionKey, JSON.stringify({ id: account.id, startedAt: new Date().toISOString() }))
    notify()
    return account
  },
  logout() {
    localStorage.removeItem(sessionKey)
    notify()
  },
  register(input: { name: string; email: string; password: string; document: string; phone: string; marketing: boolean; terms: boolean }): CustomerAccount {
    const name = formatPersonName(input.name)
    const email = normalizeEmail(input.email)
    if (name.split(/\s+/).length < 2) throw new Error('Informe nome e sobrenome.')
    if (!emailPattern.test(email)) throw new Error('Informe um e-mail válido.')
    const passwordProblem = passwordIssue(input.password)
    if (passwordProblem) throw new Error(passwordProblem)
    const documentProblem = documentIssue(input.document)
    if (documentProblem) throw new Error(documentProblem)
    if (!input.terms) throw new Error('Aceite os termos de uso e a política de privacidade para criar a conta.')
    const accounts = customerStore.read()
    // No backend, a resposta não deve revelar se o e-mail existe: envie um e-mail de acesso em vez de um erro.
    if (accounts.some((item) => item.email === email)) throw new Error('Já existe uma conta com esse e-mail. Entre ou recupere a senha.')
    const account: CustomerAccount = {
      id: `cli-${crypto.randomUUID().slice(0, 8)}`, name, email, document: onlyDigits(input.document), phone: input.phone.trim(),
      marketing: input.marketing, addresses: [], createdAt: new Date().toISOString(),
    }
    write([...accounts, account])
    localStorage.setItem(sessionKey, JSON.stringify({ id: account.id, startedAt: account.createdAt }))
    notify()
    return account
  },
  update(id: string, change: (account: CustomerAccount) => CustomerAccount) {
    const accounts = customerStore.read()
    const account = accounts.find((item) => item.id === id)
    if (!account) throw new Error('Sua sessão terminou. Entre novamente.')
    const next = change(account)
    write(accounts.map((item) => item.id === id ? next : item))
    return next
  },
  saveProfile(id: string, profile: { name: string; phone: string; document: string; marketing: boolean }) {
    if (profile.name.trim().split(/\s+/).length < 2) throw new Error('Informe nome e sobrenome.')
    const documentProblem = documentIssue(profile.document)
    if (documentProblem) throw new Error(documentProblem)
    return customerStore.update(id, (account) => ({ ...account, name: formatPersonName(profile.name), phone: profile.phone.trim(), document: onlyDigits(profile.document), marketing: profile.marketing }))
  },
  /** Cria ou altera um endereço. O primeiro endereço vira o principal. */
  saveAddress(id: string, address: CustomerAddress, makeDefault: boolean) {
    const clean = { ...address, postalCode: onlyDigits(address.postalCode), label: address.label.trim() || 'Endereço' }
    const problem = addressIssues(clean)[0]
    if (problem) throw new Error(problem)
    return customerStore.update(id, (account) => {
      if (!account.addresses.some((item) => item.id === clean.id) && account.addresses.length >= 10) throw new Error('Você pode guardar até 10 endereços.')
      const addresses = account.addresses.some((item) => item.id === clean.id)
        ? account.addresses.map((item) => item.id === clean.id ? clean : item) : [...account.addresses, clean]
      return { ...account, addresses, defaultAddressId: makeDefault || !account.defaultAddressId ? clean.id : account.defaultAddressId }
    })
  },
  removeAddress(id: string, addressId: string) {
    return customerStore.update(id, (account) => {
      const addresses = account.addresses.filter((item) => item.id !== addressId)
      return { ...account, addresses, defaultAddressId: account.defaultAddressId === addressId ? addresses[0]?.id : account.defaultAddressId }
    })
  },
  /** Troca de senha simulada: valida a nova senha, mas nada é guardado. */
  changePassword(current: string, next: string, confirmation: string) {
    if (!current) throw new Error('Informe a senha atual.')
    const problem = passwordIssue(next)
    if (problem) throw new Error(problem)
    if (next !== confirmation) throw new Error('A confirmação não confere com a nova senha.')
    if (next === current) throw new Error('A nova senha deve ser diferente da atual.')
  },
  requestDeletion(id: string) {
    return customerStore.update(id, (account) => ({ ...account, deletionRequestedAt: account.deletionRequestedAt ?? new Date().toISOString() }))
  },
  subscribe(refresh: () => void) {
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === accountsKey || event.key === sessionKey) refresh()
    }
    listeners.add(refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(refresh)
      window.removeEventListener('storage', onStorage)
    }
  },
}

function readState() {
  try {
    return { account: customerStore.current(), accounts: customerStore.read(), unavailable: false }
  } catch {
    return { account: undefined, accounts: [] as CustomerAccount[], unavailable: true }
  }
}

/** Conta do cliente conectado na Loja Teste, atualizada entre abas. */
export function useCustomer() {
  const [state, setState] = useState(readState)
  useEffect(() => customerStore.subscribe(() => setState(readState())), [])
  return state
}
