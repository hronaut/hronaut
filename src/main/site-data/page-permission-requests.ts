import { statSync } from 'node:fs'
import { isAbsolute } from 'node:path'

/**
 * What one page asked for. The page's document and each frame's have a number: the page's is renewed when the main
 * frame loads another document, and a frame's when that frame does, so a request belongs to the document that made it.
 * A prompt waiting or showing gives its answer to every identical request from the same frame's document. A Deny for a
 * permission Hronaut never remembers holds for the page's document: the same request from any of its frames that runs
 * as the same website, including a frame that loads again or a new one, is refused without asking until the main frame
 * loads another document. An Allow for one also holds for that document, but only for what Chromium checks: writing a
 * file or folder the website holds. Every request still asks.
 */
export interface PagePermissionRequests {
  /** The number of the main frame's document; every Deny holds until it is renewed. */
  pageDocument: number
  /** The number of each frame's document, for a frame that loaded one since the page's; any other frame's is the page's. */
  frameDocuments: Map<number, number>
  /** The answer each prompt waiting or showing will give, by frame document and request. */
  prompts: Map<string, Promise<boolean>>
  /** The requests the person denied for the page's document, by page document, website, permission and scope. */
  denied: Set<string>
  /** What the person allowed for the page's document, by page document, website, permission and scope. */
  allowed: Set<string>
  /**
   * The prompts the person closed without an answer for the page's document, by the same key, with when: the requests
   * that waited meanwhile are refused too, as several frames asking at once are, but a later one asks again.
   */
  dismissed: Map<string, number>
  /**
   * Whether the page asked to open a link in another app since the person last clicked, pressed a key or touched it,
   * in any of its frames. As in Chrome, a page then asks no more until they do, so it cannot ask over and over, a new
   * scheme each time.
   */
  appLinkAsked: boolean
}

/** How long after a website's Save dialog empties the file the person picked Hronaut still takes it for that file. */
const SAVE_DIALOG_FILE_MS = 60_000

/** How many single files Hronaut remembers a session's websites using; a file beyond them is taken for one you opened. */
export const MAX_FILE_USES = 10_000

/**
 * When a website's Save dialog emptied a file, if it may have just done so. Chromium creates the file the person picked,
 * or empties it after they agreed to replace it, before Hronaut is asked anything, and then asks only the permission
 * check whether the website may write it: it is a regular file with nothing in it, changed moments ago. A file with
 * anything in it never is, so this never lets a website change what a file holds.
 */
export function emptiedBySaveDialogAt(path: string, now: number): number | undefined {
  if (!isAbsolute(path)) return undefined
  try {
    const file = statSync(path, { throwIfNoEntry: false })
    return file?.isFile() && file.size === 0 && Math.abs(now - file.mtimeMs) <= SAVE_DIALOG_FILE_MS ? file.mtimeMs : undefined
  } catch {
    return undefined
  }
}

/** The key a Deny, an Allow or a closed prompt holds under for the page's document. */
export function permissionHold(page: PagePermissionRequests, origin: string, permission: string, scope: string): string {
  return [page.pageDocument, origin, permission, scope].join('\u0000')
}
