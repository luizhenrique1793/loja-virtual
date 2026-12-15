import { useEffect, useState } from 'react'
import type { CouponLine } from './coupon-store'
import { orderDay } from './order-data'

export const promotionsPath = '/promocoes'
export const progressivePath = promotionsPath + '/progressivos'
export const tierLimit = 10
export const thresholdLimit = 999_999_999

export interface Campaign {
  id: string
  name: string
  enabled: boolean
  startsOn: string
  endsOn: string
  basis: 'quantity' | 'subtotal'
  scope: 'all' | 'category' | 'product'
  eligible: string[]
  tiers: { threshold: number; percentageBps: number }[]
}

export const defaultCampaign: Campaign = {
  id: '', name: '', enabled: true, startsOn: '', endsOn: '', basis: 'quantity',
  scope: 'all', eligible: [], tiers: [{ threshold: 2, percentageBps: 0 }],
}

const key = 'rarissimo-shop:progressives:v1'
const integerBetween = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max

function validDate(value: unknown) {
  if (value === '') return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isCampaign(value: unknown): value is Campaign {
  if (!value || typeof value !== 'object') return false
  const campaign = value as Partial<Campaign>
  const { id, name, enabled, basis, scope, tiers, eligible, startsOn, endsOn } = campaign
  return typeof id === 'string' && id.length > 0 && typeof name === 'string' && name.trim().length > 0 && name.length <= 80
    && typeof enabled === 'boolean' && validDate(startsOn) && validDate(endsOn)
    && (!startsOn || !endsOn || startsOn <= endsOn) && (basis === 'quantity' || basis === 'subtotal')
    && (scope === 'all' || scope === 'category' || scope === 'product')
    && Array.isArray(eligible) && (scope === 'all' ? eligible.length === 0 : eligible.length > 0)
    && eligible.every((item) => typeof item === 'string' && item.length > 0)
    && Array.isArray(tiers) && tiers.length > 0 && tiers.length <= tierLimit
    && tiers.every((tier, index) => tier && integerBetween(tier.threshold, 1, thresholdLimit)
      && integerBetween(tier.percentageBps, 1, 10_000)
      && (!index || (tier.threshold > tiers[index - 1].threshold && tier.percentageBps > tiers[index - 1].percentageBps)))
}

export function readCampaigns(): Campaign[] {
  const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
  if (!Array.isArray(data) || !data.every(isCampaign)) throw new Error('Não foi possível carregar as campanhas locais.')
  return data
}

export function saveCampaign(campaign: Campaign) {
  if (!isCampaign(campaign)) throw new Error('Confira o nome, as datas, os itens elegíveis e as faixas. Os mínimos e os percentuais devem aumentar a cada faixa.')
  const current = readCampaigns()
  const exists = current.some(({ id }) => id === campaign.id)
  localStorage.setItem(key, JSON.stringify(exists ? current.map((item) => item.id === campaign.id ? campaign : item) : [...current, campaign]))
  window.dispatchEvent(new Event(key))
}

export const campaignStatuses = {
  active: { label: 'Ativa', tone: 'green' },
  paused: { label: 'Pausada', tone: 'neutral' },
  scheduled: { label: 'Agendada', tone: 'blue' },
  expired: { label: 'Encerrada', tone: 'amber' },
} as const

export function campaignStatus(campaign: Campaign, day = orderDay(new Date())) {
  if (!campaign.enabled) return 'paused'
  if (campaign.startsOn && day < campaign.startsOn) return 'scheduled'
  if (campaign.endsOn && day > campaign.endsOn) return 'expired'
  return 'active'
}

export function useCampaigns() {
  const [campaigns, setCampaigns] = useState(readSafe)
  useEffect(() => {
    const refresh = () => setCampaigns(readSafe())
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) refresh() }
    window.addEventListener(key, refresh)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(key, refresh)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return campaigns
}

function readSafe() {
  try { return readCampaigns() } catch { return undefined }
}

export function evaluateProgressive(campaigns: Campaign[], lines: CouponLine[], day = orderDay(new Date())) {
  const outcomes = campaigns.flatMap((campaign) => {
    if (campaignStatus(campaign, day) !== 'active') return []
    const eligible = lines.filter((line) => line.quantity > 0 && (campaign.scope === 'all'
      || campaign.eligible.includes(campaign.scope === 'product' ? line.productId : line.category)))
    if (!eligible.length) return []
    const subtotal = eligible.reduce((sum, line) => sum + line.priceCents * line.quantity, 0)
    const measure = campaign.basis === 'subtotal' ? subtotal : eligible.reduce((sum, line) => sum + line.quantity, 0)
    const tier = campaign.tiers.filter(({ threshold }) => threshold <= measure).at(-1)
    const next = campaign.tiers.find(({ threshold }) => threshold > measure)
    return [{ id: campaign.id, name: campaign.name, basis: campaign.basis, cents: Math.round(subtotal * ((tier?.percentageBps ?? 0) / 10_000)),
      next: next ? { remaining: next.threshold - measure, percentageBps: next.percentageBps } : undefined }]
  })
  const ranked = outcomes.sort((a, b) => b.cents - a.cents || a.id.localeCompare(b.id))
  return ranked.find(({ cents, next }) => cents > 0 || next)
}
