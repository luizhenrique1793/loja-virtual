// Certificado digital e-CNPJ usado para assinar a NF-e, a carta de correção, o cancelamento e a inutilização.
// Somente o A1 (arquivo .pfx/.p12) instalado no servidor permite emitir sem o computador do gestor ligado.
//
// Segurança: o navegador NUNCA guarda o arquivo nem a senha. Na integração, o formulário envia o arquivo e a senha
// direto à API (multipart, HTTPS), que valida a senha, lê titular, CNPJ e validade, confere o CNPJ com o emitente e
// guarda o certificado criptografado (cofre de segredos/KMS). O painel só recebe os dados abaixo, sem a chave privada.
// Nesta demonstração os dados são simulados a partir do emitente cadastrado em Informações da loja.

import { useEffect, useState } from 'react'
import { isCnpj } from './fiscal'
import { readEmitter } from './invoice-store'

export const certificateTypes = {
  a1_servidor: {
    label: 'A1 – Servidor', available: true,
    description: 'Arquivo .pfx ou .p12 enviado uma vez e guardado com segurança no servidor. As notas são emitidas automaticamente, inclusive de madrugada e pelo celular.',
  },
  a1_cliente: {
    label: 'A1 – Máquina do cliente', available: false,
    description: 'O certificado fica no computador do gestor e cada nota depende dele ligado e com um programa auxiliar instalado. Não atende emissão automática da loja virtual.',
  },
  a3: {
    label: 'A3 – Token ou cartão', available: false,
    description: 'Fica em token USB ou cartão e exige o dispositivo conectado a cada assinatura. Não funciona para emissão em nuvem.',
  },
} as const
export type CertificateType = keyof typeof certificateTypes

export interface DigitalCertificate {
  type: 'a1_servidor'
  fileName: string
  /** Titular (razão social) lido do certificado. */
  holder: string
  /** CNPJ do titular, só dígitos. Deve ser o mesmo do emitente. */
  cnpj: string
  /** Autoridade certificadora emissora. */
  issuer: string
  serialNumber: string
  validFrom: string
  validUntil: string
  uploadedAt: string
  lastTest?: { date: string; ok: boolean; message: string }
}

const key = 'rarissimo-shop:fiscal-certificate:v1'
const day = 24 * 60 * 60 * 1000
export const expiryWarningDays = 30

// Certificado de exemplo para a demonstração emitir notas sem configurar nada. Sem CNPJ real.
const sample: DigitalCertificate = {
  type: 'a1_servidor', fileName: 'certificado-exemplo.pfx', holder: 'Certificado de exemplo', cnpj: '', issuer: 'AC de demonstração',
  serialNumber: '5A3F00C19E', validFrom: '2026-06-30T00:00:00-03:00', validUntil: '2027-06-30T23:59:59-03:00', uploadedAt: '2026-06-30T10:00:00-03:00',
}

function isCertificate(value: unknown): value is DigitalCertificate {
  if (typeof value !== 'object' || value === null) return false
  const item = value as DigitalCertificate
  return item.type === 'a1_servidor' && typeof item.fileName === 'string' && typeof item.holder === 'string' && typeof item.cnpj === 'string'
    && !Number.isNaN(Date.parse(item.validFrom)) && !Number.isNaN(Date.parse(item.validUntil)) && typeof item.uploadedAt === 'string'
}

export type CertificateState = 'ausente' | 'vencido' | 'vencendo' | 'valido'

/** Situação do certificado em relação à data informada, com a mensagem para o gestor. */
export function certificateStatus(certificate: DigitalCertificate | null, now = Date.now()) {
  if (!certificate) return { state: 'ausente' as CertificateState, daysLeft: 0, message: 'Nenhum certificado digital enviado.' }
  const daysLeft = Math.ceil((Date.parse(certificate.validUntil) - now) / day)
  if (daysLeft <= 0) return { state: 'vencido' as CertificateState, daysLeft, message: 'O certificado digital venceu e as notas não podem ser emitidas.' }
  if (daysLeft <= expiryWarningDays) return { state: 'vencendo' as CertificateState, daysLeft, message: `O certificado digital vence em ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}. Renove antes para não parar a emissão.` }
  return { state: 'valido' as CertificateState, daysLeft, message: `Certificado válido por mais ${daysLeft} dias.` }
}

export const certificateTones = { ausente: 'red', vencido: 'red', vencendo: 'amber', valido: 'green' } as const
export const certificateLabels = { ausente: 'Não enviado', vencido: 'Vencido', vencendo: 'Vence em breve', valido: 'Válido' } as const

const listeners = new Set<() => void>()
function write(value: DigitalCertificate | null) {
  localStorage.setItem(key, JSON.stringify(value))
  listeners.forEach((listener) => listener())
}

export const maxCertificateBytes = 100 * 1024

export const certificateStore = {
  read(): DigitalCertificate | null {
    const raw = localStorage.getItem(key)
    if (raw === null) return sample
    const stored: unknown = JSON.parse(raw)
    if (stored === null) return null
    if (!isCertificate(stored)) throw new Error('Os dados do certificado estão indisponíveis.')
    return stored
  },
  /**
   * Envio simulado. Na API: POST multipart com o arquivo e a senha; a resposta traz os campos de DigitalCertificate
   * ou o erro (senha incorreta, arquivo que não é A1, CNPJ diferente do emitente, certificado vencido).
   */
  upload(file: { name: string; size: number }, password: string): DigitalCertificate {
    if (!/\.(pfx|p12)$/i.test(file.name)) throw new Error('Envie o arquivo do certificado A1 com extensão .pfx ou .p12.')
    if (file.size === 0 || file.size > maxCertificateBytes) throw new Error('O arquivo não parece um certificado A1 (tamanho inválido).')
    if (!password) throw new Error('Informe a senha do certificado.')
    const emitter = readEmitter()
    if (!isCnpj(emitter.cnpj) || !emitter.legalName) throw new Error('Cadastre a razão social e o CNPJ em Informações da loja. O certificado precisa ser do mesmo CNPJ.')
    const now = new Date()
    const until = new Date(now.getTime() + 365 * day)
    const certificate: DigitalCertificate = {
      type: 'a1_servidor', fileName: file.name, holder: emitter.legalName, cnpj: emitter.cnpj, issuer: 'AC de demonstração',
      serialNumber: now.getTime().toString(16).toUpperCase(), validFrom: now.toISOString(), validUntil: until.toISOString(), uploadedAt: now.toISOString(),
    }
    write(certificate)
    return certificate
  },
  /** Teste simulado. Na API: consulta de status do serviço da SEFAZ da UF do emitente usando o certificado. */
  test(): DigitalCertificate {
    const certificate = certificateStore.read()
    if (!certificate) throw new Error('Envie o certificado antes de testar.')
    const status = certificateStatus(certificate)
    const uf = readEmitter().uf || 'da UF do emitente'
    const ok = status.state !== 'vencido'
    const tested = { ...certificate, lastTest: { date: new Date().toISOString(), ok, message: ok ? `SEFAZ ${uf} em operação (simulação).` : 'Certificado vencido: a SEFAZ recusa a conexão.' } }
    write(tested)
    return tested
  },
  remove() {
    write(null)
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) listener() }
    addEventListener('storage', onStorage)
    return () => { listeners.delete(listener); removeEventListener('storage', onStorage) }
  },
}

function readState() {
  try { return { certificate: certificateStore.read(), unavailable: false } } catch { return { certificate: null, unavailable: true } }
}

export function useCertificate() {
  const [state, setState] = useState(readState)
  useEffect(() => certificateStore.subscribe(() => setState(readState())), [])
  return state
}
