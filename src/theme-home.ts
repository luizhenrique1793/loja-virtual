import { categories, type Product } from './catalog'

export const homeBlockNames = {
  banner: 'Banner principal',
  categories: 'Categorias',
  featured: 'Produtos em destaque',
  html: 'HTML personalizado',
}

export type HomeBlock = keyof typeof homeBlockNames

export interface ThemeHome {
  blocks: { type: HomeBlock; visible: boolean }[]
  banner: { title: string; description: string; action: string; image: string }
  additionalBanners?: { title: string; description: string; action: string; image: string }[]
  categories: Product['category'][]
  featured: { title: string; productIds: string[] }
  html: string
}

export const homeLimits = { title: 90, description: 180, action: 42, image: 2048, featured: 8, html: 12000 }

export const defaultHome: ThemeHome = {
  blocks: [
    { type: 'banner', visible: true },
    { type: 'categories', visible: true },
    { type: 'featured', visible: false },
    { type: 'html', visible: false },
  ],
  banner: {
    title: 'Seu espaço,\ndo seu jeito.',
    description: 'Acessórios para jogar, trabalhar e organizar o dia a dia.',
    action: 'Explorar catálogo',
    image: '',
  },
  categories: [...categories],
  featured: { title: 'Produtos em destaque', productIds: [] },
  html: '',
}

export function httpsUrl(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { /* The field accepts absolute HTTPS URLs. */ }
  return undefined
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function boundedString(value: unknown, limit: number) {
  return typeof value === 'string' && value.length <= limit
}

export function isThemeHome(value: unknown): value is ThemeHome {
  if (!record(value)) return false
  const { blocks, banner, categories: selected, featured, html } = value
  return Array.isArray(blocks) && blocks.length === Object.keys(homeBlockNames).length
    && blocks.every((block: unknown) => record(block) && typeof block.type === 'string'
      && Object.hasOwn(homeBlockNames, block.type) && typeof block.visible === 'boolean')
    && new Set(blocks.map((block) => block.type)).size === blocks.length
    && record(banner) && boundedString(banner.title, homeLimits.title)
    && boundedString(banner.description, homeLimits.description) && boundedString(banner.action, homeLimits.action)
    && typeof banner.image === 'string' && boundedString(banner.image, homeLimits.image)
    && (!banner.image || Boolean(httpsUrl(banner.image)))
    && (value.additionalBanners === undefined || (Array.isArray(value.additionalBanners) && value.additionalBanners.length <= 5 && value.additionalBanners.every((item: unknown) => record(item) && boundedString(item.title, homeLimits.title) && boundedString(item.description, homeLimits.description) && boundedString(item.action, homeLimits.action) && boundedString(item.image, homeLimits.image) && (!item.image || Boolean(httpsUrl(item.image as string))))))
    && Array.isArray(selected) && new Set(selected).size === selected.length
    && selected.every((category) => typeof category === 'string' && category.length > 0)
    && record(featured) && boundedString(featured.title, homeLimits.title)
    && Array.isArray(featured.productIds) && featured.productIds.length <= homeLimits.featured
    && new Set(featured.productIds).size === featured.productIds.length
    && featured.productIds.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 200)
    && boundedString(html, homeLimits.html)
}
