import { createElement, Fragment, type ReactNode } from 'react'
import { homeLimits, httpsUrl } from './theme-home'
import { templateClasses, templateDefinitions, templateLimit, templateSource, type TemplatePage, type ThemeTemplates } from './theme-templates'

const elements = new Set([
  'section', 'div', 'h2', 'h3', 'h4', 'p', 'span', 'strong', 'em', 'small',
  'ul', 'ol', 'li', 'blockquote', 'br', 'hr', 'a', 'img',
])

const containers = new Set(['article', 'aside', 'footer', 'header', 'section', 'div'])
const templateElements = new Set([...elements, ...containers, 'h1'])
const variablePattern = /\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g

interface TemplateContext {
  definition: (typeof templateDefinitions)[TemplatePage]
  values: Record<string, ReactNode>
  seen: Set<string>
}

function renderText(text: string, context: TemplateContext, allowsBlocks: boolean) {
  const parts = text.split(variablePattern)
  return parts.map((part, index) => {
    if (index % 2 === 0) {
      if (/\{\{|\}\}/.test(part)) throw new Error('Escreva as variáveis no formato {{nome}}.')
      return part
    }
    const isBlock = Object.hasOwn(context.definition.blocks, part)
    if (!isBlock && !Object.hasOwn(context.definition.text, part)) throw new Error(`A variável {{${part}}} não existe neste template.`)
    if (isBlock && (!allowsBlocks || context.seen.has(part))) {
      throw new Error(`Use {{${part}}} uma única vez, fora de links, títulos, parágrafos e listas.`)
    }
    context.seen.add(part)
    return <Fragment key={index}>{context.values[part]}</Fragment>
  })
}

function renderNode(node: Node, key: number, depth: number, context?: TemplateContext, allowsBlocks = true): ReactNode {
  if (depth > 24) throw new Error('O HTML tem elementos aninhados demais. Simplifique a estrutura.')
  if (node.nodeType === Node.TEXT_NODE) {
    return context ? <Fragment key={key}>{renderText(node.textContent ?? '', context, allowsBlocks)}</Fragment> : node.textContent
  }
  if (!(node instanceof HTMLElement)) throw new Error('Use apenas os elementos HTML indicados no editor.')
  const tag = node.localName
  if (!(context ? templateElements : elements).has(tag)) throw new Error(`O elemento <${tag}> não é aceito neste HTML.`)

  const allowed = tag === 'a' ? ['href'] : tag === 'img' ? ['src', 'alt'] : []
  if (context) allowed.push('class')
  for (const attribute of node.getAttributeNames()) {
    if (!allowed.includes(attribute)) throw new Error(`O atributo «${attribute}» não é aceito neste HTML.`)
  }
  const className = (node.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean).map((name) => {
    if (!Object.hasOwn(templateClasses, name)) throw new Error(`A classe «${name}» não está disponível neste tema.`)
    return templateClasses[name]
  }).join(' ') || undefined

  if (tag === 'a') {
    const href = node.getAttribute('href') ?? ''
    const children = renderChildren(node, depth, context, false)
    if (href === '#loja-produtos') return <a key={key} className={className} href={href}>{children}</a>
    const url = httpsUrl(href)
    if (!url) throw new Error('Use um link HTTPS ou #loja-produtos no atributo href.')
    return <a key={key} className={className} href={url} target="_blank" rel="noopener noreferrer">{children}</a>
  }

  if (tag === 'img') {
    const src = httpsUrl(node.getAttribute('src') ?? '')
    const alt = node.getAttribute('alt')
    if (!src || alt === null) throw new Error('Informe um endereço HTTPS e o atributo alt para cada imagem.')
    return <img key={key} className={className} src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" />
  }

  if (tag === 'br' || tag === 'hr') return createElement(tag, { key, className })
  return createElement(tag, { key, className }, renderChildren(node, depth, context, allowsBlocks && containers.has(tag)))
}

function renderChildren(parent: ParentNode, depth: number, context?: TemplateContext, allowsBlocks = true) {
  return Array.from(parent.childNodes)
    .filter((node) => node.nodeType !== Node.COMMENT_NODE)
    .map((node, index) => renderNode(node, index, depth + 1, context, allowsBlocks))
}

function readHtml(source: string, limit: number) {
  if (source.length > limit) throw new Error('O HTML excede o limite de caracteres.')
  const template = document.createElement('template')
  template.innerHTML = source
  return template.content
}

export function parseThemeHtml(source: string) {
  return renderChildren(readHtml(source, homeLimits.html), 0)
}

export function renderTemplate(page: TemplatePage, source: string, values: Record<string, ReactNode> = {}) {
  const definition = templateDefinitions[page]
  const seen = new Set<string>()
  const content = renderChildren(readHtml(source, templateLimit), 0, { definition, values, seen })
  for (const required of definition.required) {
    if (!seen.has(required)) throw new Error(`Inclua a variável {{${required}}} no template.`)
  }
  return content
}

export function ThemeTemplate({ page, templates, values }: { page: TemplatePage; templates?: ThemeTemplates; values: Record<string, ReactNode> }) {
  try {
    return <div className="storefront-template">{renderTemplate(page, templateSource(page, templates), values)}</div>
  } catch {
    return <div className="storefront-template">{renderTemplate(page, templateSource(page), values)}</div>
  }
}

export function ThemeHtmlBlock({ source }: { source: string }) {
  if (!source.trim()) return null
  try {
    return <section className="storefront-html" aria-label="Conteúdo personalizado">{parseThemeHtml(source)}</section>
  } catch {
    // A theme loaded from storage still has to pass the renderer's allowlist.
    return null
  }
}
