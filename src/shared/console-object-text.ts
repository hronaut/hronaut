import type { CdpRuntimeRemoteObject } from './console-exceptions.js'
import { isSensitiveName } from './network-details.js'

/** A property, or an array's item, in Chromium's preview of a logged object. */
export interface CdpPropertyPreview {
  name?: string
  type?: string
  subtype?: string
  value?: string
  valuePreview?: CdpObjectPreview
}

/** Chromium's preview of a logged object: its first properties, or a Map's or Set's first entries. */
export interface CdpObjectPreview {
  type?: string
  subtype?: string
  description?: string
  overflow?: boolean
  properties?: CdpPropertyPreview[]
  entries?: { key?: CdpObjectPreview; value?: CdpObjectPreview }[]
}

const EXPANDED_SUBTYPES = [undefined, 'array', 'typedarray', 'map', 'set', 'weakmap', 'weakset', 'proxy']
const MAX_PREVIEW_DEPTH = 4

/** Whether the argument is an object whose content is worth showing, unlike an error, element or date. */
export function isExpandableConsoleObject(argument: CdpRuntimeRemoteObject): boolean {
  return argument.type === 'object' && argument.preview !== undefined && EXPANDED_SUBTYPES.includes(argument.subtype)
}

/** The object as the Chromium console shows it collapsed, such as `{id: 7, tags: Array(2), …}` or `[1, 2]`. */
export function consoleObjectText(argument: CdpRuntimeRemoteObject): string {
  return previewText(argument.preview!, 0)
}

function previewText(preview: CdpObjectPreview, depth: number): string {
  const description = preview.description?.split(/\r?\n/, 1)[0] ?? ''
  if (preview.type === 'string') return JSON.stringify(description)
  if (preview.type !== 'object' || !EXPANDED_SUBTYPES.includes(preview.subtype) || depth > MAX_PREVIEW_DEPTH) return description
  const list = preview.subtype === 'array' || preview.subtype === 'typedarray'
  const parts = preview.entries
    ? preview.entries.map(({ key, value }) => {
      const text = value ? previewText(value, depth + 1) : ''
      if (!key) return text
      return `${previewText(key, depth + 1)} => ${isSensitiveName(key.description ?? '') ? '[REDACTED]' : text}`
    })
    : (preview.properties ?? []).map((property) => {
      const name = property.name ?? ''
      const text = isSensitiveName(name) ? '[REDACTED]' : propertyText(property, depth)
      return list && /^\d+$/.test(name) ? text : `${name}: ${text}`
    })
  if (preview.overflow) parts.push('…')
  if (list) return `${/^Array\(\d+\)$/.test(description) ? '' : `${description} `}[${parts.join(', ')}]`
  return `${description === 'Object' || !description ? '' : `${description} `}{${parts.join(', ')}}`
}

function propertyText(property: CdpPropertyPreview, depth: number): string {
  if (property.valuePreview) return previewText(property.valuePreview, depth + 1)
  if (property.type === 'string') return JSON.stringify(property.value ?? '')
  // A getter is not run to learn its value.
  if (property.type === 'accessor') return '(...)'
  if (property.type === 'function') return 'function'
  return property.value ?? property.type ?? ''
}
