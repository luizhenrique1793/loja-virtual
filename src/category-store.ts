import { useEffect, useState } from 'react'
import { categories as initialCategories } from './catalog'

export interface Category { id: string; name: string; active: boolean }
const key = 'rarissimo-shop:categories:v1'
const defaults: Category[] = initialCategories.map((name) => ({ id: name, name, active: true }))

export function readCategories(): Category[] {
  const raw = localStorage.getItem(key)
  if (raw === null) return defaults
  const data: unknown = JSON.parse(raw)
  if (!Array.isArray(data) || !data.every((entry) => entry && typeof entry === 'object'
    && typeof entry.id === 'string' && entry.id.length > 0 && typeof entry.name === 'string' && entry.name.trim().length > 0
    && typeof entry.active === 'boolean') || new Set(data.map((entry) => entry.id)).size !== data.length) throw new Error('Não foi possível ler as categorias.')
  return data
}

export function saveCategories(categories: Category[]) {
  localStorage.setItem(key, JSON.stringify(categories))
  window.dispatchEvent(new Event(key))
}

function readSafe() {
  try { return readCategories() } catch { return null }
}

export function useCategories() {
  const [items, setItems] = useState(readSafe)
  useEffect(() => {
    const refresh = () => setItems(readSafe())
    const sync = (event: StorageEvent) => { if (event.key === key || event.key === null) refresh() }
    window.addEventListener(key, refresh)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(key, refresh); window.removeEventListener('storage', sync) }
  }, [])
  return items
}
