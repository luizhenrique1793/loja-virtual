import { isThemeHome, type ThemeHome } from './theme-home'
import { isThemeTemplates, type ThemeTemplates } from './theme-templates'

export interface StoreTheme {
  id: string
  name: string
  accent: string
  background: string
  typography: 'sans' | 'serif'
  layout: 'split' | 'stacked'
  corners: 'soft' | 'sharp'
  home?: ThemeHome
  templates?: ThemeTemplates
}

export const versionLabels = {
  anterior: 'Versão anterior',
  criado: 'Cópia criada',
  salvo: 'Rascunho salvo',
  publicado: 'Versão publicada',
  restaurado: 'Versão restaurada',
}

export interface ThemeVersion {
  id: string
  date: string
  event: keyof typeof versionLabels
  theme: StoreTheme
}

interface ThemeLibrary {
  drafts: StoreTheme[]
  active: StoreTheme
  versions: ThemeVersion[]
}

export const defaultTheme: StoreTheme = {
  id: 'padrao', name: 'Raríssimo Padrão', accent: '#5424ad', background: '#f7f5f2',
  typography: 'sans', layout: 'split', corners: 'soft',
}

const key = 'rarissimo-shop:themes:v1'
export const themeHistoryLimit = 10

function isTheme(value: unknown): value is StoreTheme {
  const hex = /^#[0-9a-f]{6}$/i
  return Boolean(value && typeof value === 'object'
    && 'id' in value && typeof value.id === 'string' && value.id.length > 0
    && 'name' in value && typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 80
    && 'accent' in value && typeof value.accent === 'string' && hex.test(value.accent)
    && 'background' in value && typeof value.background === 'string' && hex.test(value.background)
    && 'typography' in value && (value.typography === 'sans' || value.typography === 'serif')
    && 'layout' in value && (value.layout === 'split' || value.layout === 'stacked')
    && 'corners' in value && (value.corners === 'soft' || value.corners === 'sharp')
    && (!('home' in value) || isThemeHome(value.home))
    && (!('templates' in value) || isThemeTemplates(value.templates)))
}

function isVersion(value: unknown): value is ThemeVersion {
  return Boolean(value && typeof value === 'object'
    && 'id' in value && typeof value.id === 'string'
    && 'date' in value && typeof value.date === 'string' && Number.isFinite(Date.parse(value.date))
    && 'event' in value && typeof value.event === 'string' && Object.hasOwn(versionLabels, value.event)
    && 'theme' in value && isTheme(value.theme))
}

function read(): ThemeLibrary {
  const raw = localStorage.getItem(key)
  if (raw === null) return { drafts: [], active: defaultTheme, versions: [] }
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object' || !('drafts' in value) || !Array.isArray(value.drafts)
    || !value.drafts.every(isTheme) || value.drafts.some(({ id }) => id === defaultTheme.id)
    || new Set(value.drafts.map(({ id }) => id)).size !== value.drafts.length
    || !('active' in value) || !isTheme(value.active)) throw new Error('Não foi possível ler os temas locais.')
  const versions: unknown = 'versions' in value ? value.versions : []
  if (!Array.isArray(versions) || !versions.every(isVersion)) throw new Error('Não foi possível ler o histórico local.')
  return { drafts: value.drafts, active: value.active, versions }
}

function write(library: ThemeLibrary) {
  localStorage.setItem(key, JSON.stringify(library))
}

function addVersion(library: ThemeLibrary, theme: StoreTheme, event: ThemeVersion['event']) {
  const entry = { id: crypto.randomUUID(), date: new Date().toISOString(), event, theme }
  let remaining = themeHistoryLimit - 1
  return [entry, ...library.versions.filter((version) => version.theme.id !== theme.id || remaining-- > 0)]
}

export function sameTheme(left: StoreTheme, right: StoreTheme) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function remember(library: ThemeLibrary, theme: StoreTheme) {
  if (theme.id !== defaultTheme.id && !library.versions.some((version) => sameTheme(version.theme, theme))) {
    return { ...library, versions: addVersion(library, theme, 'anterior') }
  }
  return library
}

function updateDraft(library: ThemeLibrary, draft: StoreTheme, event: 'salvo' | 'restaurado') {
  write({
    ...library,
    drafts: library.drafts.map((theme) => theme.id === draft.id ? draft : theme),
    versions: addVersion(library, draft, event),
  })
}

export const themes = {
  read,
  duplicate(id: string) {
    const library = read()
    const original = id === defaultTheme.id ? defaultTheme : library.drafts.find((theme) => theme.id === id)
    if (!original) throw new Error('Tema não encontrado.')
    const suffix = ' (cópia)'
    const copy = { ...original, id: crypto.randomUUID(), name: original.name.slice(0, 80 - suffix.length) + suffix }
    write({ ...library, drafts: [...library.drafts, copy], versions: addVersion(library, copy, 'criado') })
    return copy
  },
  save(draft: StoreTheme) {
    const library = read()
    const previous = library.drafts.find(({ id }) => id === draft.id)
    if (!isTheme(draft) || !previous) throw new Error('Confira as configurações do tema.')
    if (!sameTheme(previous, draft)) updateDraft(remember(library, previous), draft, 'salvo')
  },
  publish(id: string) {
    const library = read()
    const active = id === defaultTheme.id ? defaultTheme : library.drafts.find((theme) => theme.id === id)
    if (!active) throw new Error('Tema não encontrado.')
    if (sameTheme(library.active, active)) return
    const withPrevious = remember(library, library.active)
    write({ ...withPrevious, active, versions: id === defaultTheme.id ? withPrevious.versions : addVersion(withPrevious, active, 'publicado') })
  },
  restore(id: string, versionId: string) {
    const library = read()
    const draft = library.drafts.find((theme) => theme.id === id)
    const version = library.versions.find((item) => item.id === versionId && item.theme.id === id)
    if (!draft || !version) throw new Error('Versão não encontrada.')
    if (!sameTheme(draft, version.theme)) updateDraft(remember(library, draft), version.theme, 'restaurado')
    return version.theme
  },
}

export function resolveTheme(preview: string | null) {
  let library: ThemeLibrary | undefined
  try { library = themes.read() } catch { /* Use the default if storage is unavailable. */ }
  const draft = preview === defaultTheme.id ? defaultTheme : library?.drafts.find(({ id }) => id === preview)
  return { theme: draft ?? library?.active ?? defaultTheme, draft }
}

export function contrastText(hex: string) {
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  const luminance = channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
  return luminance > .179 ? '#000000' : '#ffffff'
}
