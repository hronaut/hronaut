import type { WebContents } from 'electron'
import { normalizeSitePermissionOrigin } from './site-permission-store.js'

/**
 * The website a document's permissions belong to: the HTTP or HTTPS origin the document runs as, which `documentOrigin`
 * (the frame's real origin) gives. An about:blank or about:srcdoc document runs as the origin of the page that made it,
 * and a blob: address names the origin that made it. A document whose address names another origin than the one it runs
 * as, such as a sandboxed frame running as the opaque origin "null", gets none.
 */
export function documentPermissionOrigin(documentUrl: string, documentOrigin: string): string | null {
  const origin = normalizeSitePermissionOrigin(documentOrigin)
  if (!origin) return null
  let url: URL
  try {
    url = new URL(documentUrl)
  } catch {
    return null
  }
  if (url.protocol === 'about:') return url.pathname === 'blank' || url.pathname === 'srcdoc' ? origin : null
  return normalizeSitePermissionOrigin(url.protocol === 'blob:' ? url.origin : url.href) === origin ? origin : null
}

/**
 * The website a requester at `origin` is embedded in: the website of the page's main frame, resolved as its documents'
 * are, when it is another website. The page's own website, in its main frame or in any of its frames, is embedded in
 * none. A page whose website cannot be known, or that is gone, gives null: its frames get no permission, since neither
 * another page's decision nor the website's own may stand in for it.
 */
export function embeddingSiteOf(webContents: WebContents, origin: string, isMainFrame: boolean): string | undefined | null {
  if (isMainFrame) return undefined
  if (webContents.isDestroyed()) return null
  const mainFrame = webContents.mainFrame
  const pageOrigin = documentPermissionOrigin(mainFrame.url, mainFrame.origin)
  if (!pageOrigin) return null
  return pageOrigin === origin ? undefined : pageOrigin
}

/**
 * The website a check without a page names as the page around its requester, such as a storage-access check Chromium
 * makes for an embedded website: none when it names none or the requester's own website, and null when it names
 * something that is not an HTTP or HTTPS website, which gets no permission.
 */
export function namedEmbeddingSite(embeddingOrigin: string | undefined, origin: string): string | undefined | null {
  if (embeddingOrigin === undefined) return undefined
  const site = normalizeSitePermissionOrigin(embeddingOrigin)
  if (!site) return null
  return site === origin ? undefined : site
}
