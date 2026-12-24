import type { MessageBoxOptions, Session } from 'electron'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { translate } from '../src/shared/i18n.js'
import { SUPPORTED_LOCALES, type SupportedLocale } from '../src/shared/locale.js'
import { checkedIpc } from './helpers/checked-ipc.js'

vi.mock('electron', () => ({ app: { getPath: () => '' }, session: { fromPartition: vi.fn() } }))
// The browsing data summary counts the open tabs, of which there are none here.
vi.mock('../src/main/browser/browser-state/browser-state.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/browser-state/browser-state.js')>(),
  browserState: () => ({ tabs: [] })
}))

const { createBrowserSession } = await import('../src/main/browser-session.js')
const { SitePermissionStore } = await import('../src/main/site-data/site-permission-store.js')
const { registerPermissionsIpc } = await import('../src/main/site-data/permissions-ipc.js')
const { registerBrowsingDataIpc } = await import('../src/main/site-data/browsing-data-ipc.js')

type RequestHandler = Parameters<Session['setPermissionRequestHandler']>[0] & {}
type CheckHandler = Parameters<Session['setPermissionCheckHandler']>[0] & {}
/**
 * The person's answer to a prompt, `dismissed` when they closed it with Escape or its close button, or `unanswered`
 * when it closed with nobody to answer it, as when Hronaut quits.
 */
type Answer = 'allow' | 'deny' | 'dismissed' | 'unanswered'

interface FakeFrame {
  frameTreeNodeId: number
  processId: number
  routingId: number
  url: string
  origin: string
  detached: boolean
}

const temporaryDirectories: string[] = []

/** The workspace the harness's pages belong to, and another one with its own browser session. */
const WORK = '01912345-6789-7abc-8def-0123456789ab'
const CLIENT = '01912345-678a-7abc-8def-0123456789ab'

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

/**
 * One profile's permission handlers with a real site permission store, answering each prompt with `decide`. Its pages
 * run in the session of the workspace WORK; `workspaceSession` gives another workspace's session, or one no workspace
 * claimed, such as Home's.
 */
async function createHarness(locale: SupportedLocale = 'en-US') {
  const directory = await mkdtemp(join(tmpdir(), 'hronaut-permission-requests-test-'))
  temporaryDirectories.push(directory)
  const path = join(directory, 'site-permissions.json')
  // The store reads what the person blocked for every website from `defaults.blocked`, as it reads the settings.
  const defaults = { blocked: [] as string[] }
  const store = new SitePermissionStore(path, () => defaults.blocked)
  await store.load()
  const shown: MessageBoxOptions[] = []
  const sent: unknown[][] = []
  const harness = {
    store,
    defaults,
    path,
    shown,
    sent,
    decide: (_options: MessageBoxOptions): Answer | Promise<Answer> => 'deny',
    request: undefined as RequestHandler | undefined,
    check: undefined as CheckHandler | undefined,
    publishSitePermissions: (): void => undefined,
    workspaces: [] as Array<{ id: string, name: string }>
  }
  const browserSession = createBrowserSession({
    text: (key, parameters) => translate(locale, key, parameters),
    effectiveDownloadDirectory: () => '',
    showDialog: async (options) => {
      shown.push(options)
      // Electron closes the box as if it were cancelled once its signal aborts.
      const closed = new Promise<Answer>((resolve) => { options.signal?.addEventListener('abort', () => resolve('deny')) })
      const answer = await Promise.race([harness.decide(options), closed])
      if (answer === 'unanswered') return { response: 0, checkboxChecked: false, unanswered: true as const }
      if (answer === 'dismissed') return { response: 0, checkboxChecked: false, dismissed: true as const }
      return { response: answer === 'allow' ? 1 : 0, checkboxChecked: false }
    },
    workspaces: () => harness.workspaces,
    state: { persistentSession: {} as never, sitePermissionStore: store },
    sendToShellWindows: (...args) => { sent.push(args) },
    settings: () => ({ allowWebsiteFileSaving: false, sitePermissionsBlockedByDefault: [] }),
    trackSpellCheck: () => undefined
  })
  const workspaceSession = (workspaceId?: string) => {
    const handlers = { request: undefined as RequestHandler | undefined, check: undefined as CheckHandler | undefined }
    const fakeSession = {
      setDownloadPath: () => undefined,
      setPermissionCheckHandler: (next: CheckHandler) => { handlers.check = next },
      setPermissionRequestHandler: (next: RequestHandler) => { handlers.request = next },
      on: () => undefined
    } as unknown as Session
    browserSession.configureBrowserSession(fakeSession, workspaceId)
    return Object.assign(handlers, { session: fakeSession })
  }
  const work = workspaceSession(WORK)
  harness.request = work.request
  harness.check = work.check
  harness.publishSitePermissions = browserSession.publishSitePermissions
  return Object.assign(harness, {
    workspaceSession,
    configureBrowserSession: browserSession.configureBrowserSession,
    forgetWorkspaceSitePermissions: browserSession.forgetWorkspaceSitePermissions,
    forgetRemovedWorkspacesSitePermissions: browserSession.forgetRemovedWorkspacesSitePermissions
  })
}

/** A page whose main frame and child frames show the given addresses, each running as the given origin. */
function createPage(main: { url: string, origin: string }, children: Array<{ url: string, origin: string }> = []) {
  const frame = (index: number, document: { url: string, origin: string }): FakeFrame => ({
    frameTreeNodeId: index + 1, processId: 7, routingId: index + 100, ...document, detached: false
  })
  const mainFrame = frame(0, main)
  const frames = [mainFrame, ...children.map((child, index) => frame(index + 1, child))]
  const contents = Object.assign(new EventEmitter(), {
    destroyed: false,
    isDestroyed: () => contents.destroyed,
    getURL: () => mainFrame.url,
    mainFrame: Object.assign(mainFrame, { framesInSubtree: frames })
  })
  return {
    contents,
    frames,
    /** Loads another document into a frame, as Electron reports it once the navigation commits. */
    navigate(target: FakeFrame, url: string, origin = target.origin): void {
      target.url = url
      target.origin = origin
      contents.emit('did-frame-navigate', {}, url, 200, 'OK', target === mainFrame, target.processId, target.routingId)
    },
    /** Shows an error page in a frame, which Electron reports only as a failed load, with an opaque origin. */
    failLoad(target: FakeFrame): void {
      target.origin = 'null'
      contents.emit('did-fail-load', {}, -102, 'ERR_CONNECTION_REFUSED', target.url, target === mainFrame, target.processId, target.routingId)
    },
    /** Removes a child frame from the page, which Electron does not report. */
    removeFrame(target: FakeFrame): void {
      target.detached = true
      frames.splice(frames.indexOf(target), 1)
    },
    /** Adds a child frame that already shows a document. */
    addFrame(document: { url: string, origin: string }): FakeFrame {
      const added = frame(frames.length + 10, document)
      frames.push(added)
      return added
    },
    /** Closes the page, as Electron does when its tab closes. */
    destroy(): void {
      contents.destroyed = true
      contents.emit('destroyed')
    }
  }
}

function ask(
  harness: { request?: RequestHandler },
  page: { contents: unknown },
  permission: string,
  details: Record<string, unknown>
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    harness.request!(page.contents as never, permission as never, resolve, details as never)
  })
}

/** Answers each prompt only when the test says so, in the order the prompts showed. */
function answerLater(harness: { decide: (options: MessageBoxOptions) => Answer | Promise<Answer> }): Array<(answer: Answer) => void> {
  const answers: Array<(answer: Answer) => void> = []
  harness.decide = () => new Promise<Answer>((resolve) => { answers.push(resolve) })
  return answers
}

const meet = { url: 'https://meet.example/join', origin: 'https://meet.example' }
const fromMeet = { requestingUrl: meet.url, isMainFrame: true }

/** The person clicks in the page, in any of its frames, which Electron reports before the page gets it. */
function click(page: { contents: EventEmitter }): void {
  page.contents.emit('before-mouse-event', {}, { type: 'mouseDown' })
}

describe('links that open another app', () => {
  it('names the link scheme, never the whole link, and asks again for every link', async () => {
    // The prompt used to read "https://meet.example requests “openExternal” permission." without naming the app, and
    // one Allow was saved for the site, so every later scheme, such as ms-msdt:, opened with no prompt.
    const harness = await createHarness()
    harness.decide = () => 'allow'
    const page = createPage(meet)
    expect(await ask(harness, page, 'openExternal', { ...fromMeet, externalURL: 'zoommtg://zoom.us/join?confno=1&pwd=secret' })).toBe(true)
    expect(harness.shown[0]).toMatchObject({
      message: 'https://meet.example requests “External apps” permission.',
      detail: 'Allow opens this zoommtg: link outside Hronaut, in the app your system uses for it. '
        + "Hronaut doesn't remember this choice. If you choose Deny, this page can't ask for this again until it reloads."
    })
    expect(`${harness.shown[0]!.message} ${harness.shown[0]!.detail}`).not.toMatch(/zoom\.us|confno|secret/)

    click(page)
    expect(await ask(harness, page, 'openExternal', { ...fromMeet, externalURL: 'ms-msdt:/id PCWDiagnostic /skip force' })).toBe(true)
    expect(harness.shown).toHaveLength(2)
    expect(harness.shown[1]!.detail).toContain('ms-msdt:')
    expect(harness.store.list()).toEqual([])
  })

  it('asks for each different link on its own, and a Deny refuses that scheme’s waiting links without asking', async () => {
    // Different links with one scheme that arrived while a prompt waited or showed shared it, and one Allow opened
    // every one of them, because Electron opens the link each answer belongs to.
    const harness = await createHarness()
    const answers = answerLater(harness)
    const page = createPage(meet)
    const open = (url: string): Promise<boolean> => ask(harness, page, 'openExternal', { ...fromMeet, externalURL: url })
    const clone = open('vscode://vscode.git/clone?url=https://good.example/repo')
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    const sameClone = open('vscode://vscode.git/clone?url=https://good.example/repo')
    click(page)
    const otherClone = open('vscode://vscode.git/clone?url=https://evil.example/repo')
    click(page)
    const file = open('vscode://file/etc/passwd')
    answers[0]!('allow')
    expect(await clone).toBe(true)
    // The same link asked again while its prompt showed is refused, so one Allow opens it once.
    expect(await sameClone).toBe(false)

    await vi.waitFor(() => expect(harness.shown).toHaveLength(2))
    answers[1]!('deny')
    expect(await otherClone).toBe(false)
    expect(await file).toBe(false)
    expect(await open('vscode://file/home')).toBe(false)
    expect(harness.shown).toHaveLength(2)

    // Another app's links still ask.
    click(page)
    const zoom = open('zoommtg://zoom.us/join')
    await vi.waitFor(() => expect(harness.shown).toHaveLength(3))
    answers[2]!('allow')
    expect(await zoom).toBe(true)
  })

  it('asks once, then refuses every link until the person clicks or presses a key in the page, as Chrome does', async () => {
    // A page could ask over and over, a new scheme each time, keeping the person busy with prompts.
    const harness = await createHarness()
    const page = createPage(meet)
    const open = (url: string): Promise<boolean> => ask(harness, page, 'openExternal', { ...fromMeet, externalURL: url })
    expect(await open('x1:go')).toBe(false)
    for (const url of ['x2:go', 'x3:go', 'zoommtg://zoom.us/join']) expect(await open(url), url).toBe(false)
    expect(harness.shown).toHaveLength(1)
    // A link of a scheme the person denied is refused without using up the page's next ask.
    click(page)
    expect(await open('x1:again')).toBe(false)
    harness.decide = () => 'allow'
    expect(await open('zoommtg://zoom.us/join')).toBe(true)
    expect(harness.shown).toHaveLength(2)
    // Neither moving the pointer, releasing a key nor a new document lets it ask again.
    page.contents.emit('before-mouse-event', {}, { type: 'mouseMove' })
    page.contents.emit('before-input-event', {}, { type: 'keyUp' })
    page.navigate(page.frames[0]!, 'https://meet.example/again')
    expect(await open('zoommtg://zoom.us/join?second')).toBe(false)
    expect(harness.shown).toHaveLength(2)
    page.contents.emit('before-input-event', {}, { type: 'keyDown' })
    expect(await open('zoommtg://zoom.us/join?second')).toBe(true)
    page.contents.emit('input-event', {}, { type: 'touchStart' })
    expect(await open('zoommtg://zoom.us/join?third')).toBe(true)
    expect(harness.shown).toHaveLength(4)
    // Other permissions still ask.
    expect(await ask(harness, page, 'notifications', { requestingUrl: 'https://meet.example/again', isMainFrame: true })).toBe(true)
    expect(harness.shown).toHaveLength(5)
  })

  it('cuts a very long scheme short in the prompt', async () => {
    const harness = await createHarness()
    await ask(harness, createPage(meet), 'openExternal', { ...fromMeet, externalURL: `${'x'.repeat(300)}:payload` })
    const detail = String(harness.shown[0]!.detail)
    expect(detail).toContain(`this ${'x'.repeat(63)}… link`)
    expect(detail).not.toContain('x'.repeat(64))
  })

  it('does not use an external app decision the file holds for the site', async () => {
    const harness = await createHarness()
    await writeFile(harness.path, JSON.stringify({
      version: 2,
      permissions: [{ origin: meet.origin, permission: 'openExternal', decision: 'allow', workspaceId: WORK }]
    }), 'utf8')
    await harness.store.load()
    expect(await ask(harness, createPage(meet), 'openExternal', { ...fromMeet, externalURL: 'vscode://file/home' })).toBe(false)
    expect(harness.shown).toHaveLength(1)
    expect(harness.check!(createPage(meet).contents as never, 'openExternal' as never, meet.origin, fromMeet as never)).toBe(false)
  })

  it('refuses without asking when the link is missing or cannot be read', async () => {
    const harness = await createHarness()
    harness.decide = () => 'allow'
    const page = createPage(meet)
    expect(await ask(harness, page, 'openExternal', fromMeet)).toBe(false)
    expect(await ask(harness, page, 'openExternal', { ...fromMeet, externalURL: '' })).toBe(false)
    expect(await ask(harness, page, 'openExternal', { ...fromMeet, externalURL: 'not a link' })).toBe(false)
    expect(harness.shown).toEqual([])
  })

  it('names the permission and the scheme in every interface language', async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const harness = await createHarness(locale)
      await ask(harness, createPage(meet), 'openExternal', { ...fromMeet, externalURL: 'zoommtg://zoom.us/join' })
      const [prompt] = harness.shown
      expect(prompt!.message, locale).toContain(translate(locale, 'runtime.permissions.externalApps'))
      expect(prompt!.message, locale).not.toContain('openExternal')
      expect(prompt!.detail, locale).toContain('zoommtg:')
    }
  })
})

describe('saved decisions Hronaut never uses', () => {
  it('keeps them out of Settings, Site controls and the browsing data counts', async () => {
    // A file, external app, full screen or combined camera and microphone decision in the file has no effect, so the
    // store drops it when it loads and Settings → Site permissions never lists it as, say, "External apps · Allow".
    const harness = await createHarness()
    const geolocation = { origin: meet.origin, permission: 'geolocation', decision: 'allow', workspaceId: WORK }
    await writeFile(harness.path, JSON.stringify({
      version: 2,
      permissions: [
        { origin: meet.origin, permission: 'fileSystem', decision: 'allow', workspaceId: WORK },
        geolocation,
        { origin: meet.origin, permission: 'media', decision: 'deny', workspaceId: WORK },
        { origin: meet.origin, permission: 'openExternal', decision: 'allow', workspaceId: WORK },
        { origin: meet.origin, permission: 'fullscreen', decision: 'deny', workspaceId: WORK }
      ]
    }), 'utf8')
    await harness.store.load()
    const shownDecisions = [geolocation]

    harness.publishSitePermissions()
    expect(harness.sent).toEqual([['permissions:changed', shownDecisions]])

    const handlers = new Map<string, (...args: unknown[]) => unknown>()
    const ipc = checkedIpc((channel, listener) => { handlers.set(channel, listener) })
    registerPermissionsIpc(ipc, {
      assertTrustedSender: () => undefined,
      sitePermissionStore: () => harness.store,
      publishSitePermissions: harness.publishSitePermissions
    })
    expect(await handlers.get('permissions:list')!({})).toEqual(shownDecisions)

    registerBrowsingDataIpc({
      assertTrustedSender: () => undefined,
      handleBrowserIpc: ipc.handle,
      tabs: () => ({}) as never,
      historyStore: () => ({ list: () => [] }) as never,
      bookmarkStore: () => ({ list: () => [] }),
      credentialStore: () => null,
      sitePermissionStore: () => harness.store,
      mcpServer: () => null,
      publishVisitHistory: () => undefined,
      currentBrowsingDataSiteSummary: async () => { throw new Error('Not used') },
      clearWebsiteData: async () => { throw new Error('Not used') },
      clearAllWebsiteData: async () => undefined
    })
    expect(await handlers.get('browsing-data:summary')!({})).toMatchObject({ permissionDecisionCount: 1 })
    expect(await handlers.get('browsing-data:websites')!({})).toEqual([
      expect.objectContaining({ origin: meet.origin, permissionDecisionCount: 1 })
    ])
    expect(harness.store.list()).toEqual(shownDecisions)
  })
})

describe('what Chrome gives every website without asking', () => {
  const player = { url: 'https://video.example/watch', origin: 'https://video.example' }
  const fromPlayer = { requestingUrl: player.url, isMainFrame: true }
  const silent = ['clipboard-sanitized-write', 'mediaKeySystem', 'screen-wake-lock', 'persistent-storage', 'storage-access', 'sensors']
  const check = (harness: { check?: CheckHandler }, page: { contents: unknown }, permission: string) =>
    harness.check!(page.contents as never, permission as never, player.origin, fromPlayer as never)

  it('is allowed, in a request and a check, without a prompt and without saving anything', async () => {
    // A video player's full screen button, a copy button and a protected stream each asked first, unlike Chrome.
    const harness = await createHarness()
    harness.decide = () => 'deny'
    const ads = { url: 'https://ads.example/slot', origin: 'https://ads.example' }
    const page = createPage(player, [ads])
    for (const permission of ['fullscreen', ...silent]) {
      expect(await ask(harness, page, permission, fromPlayer), permission).toBe(true)
      expect(check(harness, page, permission), permission).toBe(true)
    }
    // An embedded website reads its own cookies, as with third-party cookies on in Chrome.
    expect(await ask(harness, page, 'storage-access', { requestingUrl: ads.url, isMainFrame: false })).toBe(true)
    expect(harness.shown).toEqual([])
    expect(harness.store.list()).toEqual([])
  })

  it('keeps a Block saved for one, but not for full screen, which every page gets', async () => {
    const harness = await createHarness()
    const page = createPage(player)
    for (const permission of silent) await harness.store.set(player.origin, permission, 'deny', { workspaceId: WORK })
    for (const permission of silent) {
      expect(await ask(harness, page, permission, fromPlayer), permission).toBe(false)
      expect(check(harness, page, permission), permission).toBe(false)
    }
    // Chromium tells the page it is in full screen before it asks, so a refusal left every later request of the page
    // waiting; no decision is kept for it.
    await expect(harness.store.set(player.origin, 'fullscreen', 'deny', { workspaceId: WORK })).rejects.toThrow('permission name')
    expect(await ask(harness, page, 'fullscreen', fromPlayer)).toBe(true)
    expect(harness.shown).toEqual([])
  })

  it('refuses storage access for a whole page without asking, as Chrome does outside related websites', async () => {
    const harness = await createHarness()
    harness.decide = () => 'allow'
    const page = createPage(player)
    expect(await ask(harness, page, 'top-level-storage-access', fromPlayer)).toBe(false)
    expect(check(harness, page, 'top-level-storage-access')).toBe(false)
    expect(harness.shown).toEqual([])
  })

  it('is refused, in a request and a check, once the person blocks it for every website, unless the website is allowed', async () => {
    const harness = await createHarness()
    // Full screen is not among the defaults the person can change, so not even a Block in the list reaches it.
    harness.defaults.blocked = [...silent, 'fullscreen']
    const page = createPage(player)
    for (const permission of silent) {
      expect(await ask(harness, page, permission, fromPlayer), permission).toBe(false)
      expect(check(harness, page, permission), permission).toBe(false)
    }
    await harness.store.set(player.origin, 'mediaKeySystem', 'allow', { workspaceId: WORK })
    expect(await ask(harness, page, 'mediaKeySystem', fromPlayer)).toBe(true)
    expect(check(harness, page, 'mediaKeySystem')).toBe(true)
    expect(await ask(harness, page, 'fullscreen', fromPlayer)).toBe(true)
    expect(check(harness, page, 'fullscreen')).toBe(true)
    harness.defaults.blocked = []
    expect(await ask(harness, page, 'screen-wake-lock', fromPlayer)).toBe(true)
    expect(harness.shown).toEqual([])
  })

  it('gives nothing to Home or to a session no single workspace claims', async () => {
    const harness = await createHarness()
    const unclaimed = harness.workspaceSession()
    const page = createPage(player)
    for (const permission of ['fullscreen', ...silent]) {
      expect(await ask(unclaimed, page, permission, fromPlayer), permission).toBe(false)
      expect(check(unclaimed, page, permission), permission).toBe(false)
    }
    const home = createPage({ url: 'hronaut://home/', origin: 'hronaut://home' })
    expect(await ask(harness, home, 'persistent-storage', { requestingUrl: 'hronaut://home/', isMainFrame: true })).toBe(false)
  })
})

describe('camera and microphone prompts', () => {
  const site = { url: 'https://call.example/room', origin: 'https://call.example' }
  const camera = { requestingUrl: site.url, isMainFrame: true, mediaTypes: ['video'] }

  it('shows one prompt for identical requests and remembers a Deny for the website, as Chrome does', async () => {
    // A page that called getUserMedia 25 times at once got 25 window-modal prompts in a row, and a call website asked
    // again on every reload and every call.
    const harness = await createHarness()
    const page = createPage(site)
    const answers = await Promise.all(Array.from({ length: 25 }, () => ask(harness, page, 'media', camera)))
    expect(answers.every((allowed) => !allowed)).toBe(true)
    expect(harness.shown).toHaveLength(1)

    expect(await ask(harness, page, 'media', camera)).toBe(false)
    expect(harness.shown).toHaveLength(1)
    // The microphone is a different question.
    await ask(harness, page, 'media', { ...camera, mediaTypes: ['audio'] })
    expect(harness.shown).toHaveLength(2)

    page.navigate(page.frames[0]!, site.url)
    harness.decide = () => 'allow'
    expect(await ask(harness, page, 'media', camera)).toBe(false)
    expect(await ask(harness, createPage(site), 'media', camera)).toBe(false)
    expect(harness.shown).toHaveLength(2)
    expect(harness.store.list()).toEqual([
      expect.objectContaining({ origin: site.origin, permission: 'camera', decision: 'deny' }),
      expect.objectContaining({ origin: site.origin, permission: 'microphone', decision: 'deny' })
    ])
    expect([page.contents.listenerCount('did-frame-navigate'), page.contents.listenerCount('destroyed')]).toEqual([1, 1])
  })

  it('asks only for the device the website has no decision for, and names just that device', async () => {
    // A call website that had the microphone asked about both devices again when it turned the camera on.
    const harness = await createHarness()
    harness.decide = () => 'allow'
    const page = createPage(site)
    expect(await ask(harness, page, 'media', { ...camera, mediaTypes: ['audio'] })).toBe(true)
    expect(await ask(harness, page, 'media', { ...camera, mediaTypes: ['audio', 'video'] })).toBe(true)
    expect(harness.shown).toHaveLength(2)
    expect(harness.shown[1]!.message).toBe('https://call.example requests “Camera” permission.')
    expect((harness.shown[1] as { variant?: unknown }).variant).toMatchObject({ permission: 'media', mediaTypes: ['video'], freshConsent: false })
    expect(await ask(harness, createPage(site), 'media', { ...camera, mediaTypes: ['video', 'audio'] })).toBe(true)
    expect(harness.shown).toHaveLength(2)
    // Settings lists each device on its own.
    expect(harness.store.list().map((entry) => [entry.permission, entry.decision])).toEqual([['camera', 'allow'], ['microphone', 'allow']])
    // A request for both, from a website with no decision, asks once and saves both.
    const other = { url: 'https://meet.example/room', origin: 'https://meet.example' }
    expect(await ask(harness, createPage(other), 'media', { ...camera, requestingUrl: other.url, mediaTypes: ['audio', 'video'] })).toBe(true)
    expect(harness.shown).toHaveLength(3)
    expect(harness.shown[2]!.message).toBe('https://meet.example requests “Camera and microphone” permission.')
    expect(harness.store.list()).toHaveLength(4)
  })

  it('refuses the site’s frames that ask at once after one Deny without asking each', async () => {
    // Every frame's document was its own question, so 25 same-origin frames asking at once showed 25 prompts.
    const harness = await createHarness()
    const frames = Array.from({ length: 25 }, (_, index) => ({ url: `about:blank#${index}`, origin: site.origin }))
    const page = createPage(site, frames)
    const fromFrame = (url: string) => ({ requestingUrl: url, isMainFrame: false, mediaTypes: ['video'] })
    const answers = await Promise.all(frames.map((frame) => ask(harness, page, 'media', fromFrame(frame.url))))
    expect(answers.every((allowed) => !allowed)).toBe(true)
    expect(harness.shown).toHaveLength(1)
    expect(await Promise.all(frames.map((frame) => ask(harness, page, 'media', fromFrame(frame.url))))).not.toContain(true)
    expect(harness.shown).toHaveLength(1)
  })

  it('remembers an Allow for the website and its frames, and asks a website embedded in the page on its own', async () => {
    const harness = await createHarness()
    const widget = { url: 'https://call.example/widget', origin: site.origin }
    const ads = { url: 'https://ads.example/slot', origin: 'https://ads.example' }
    const page = createPage(site, [widget, ads])
    const fromWidget = { requestingUrl: widget.url, isMainFrame: false, mediaTypes: ['video'] }
    harness.decide = () => 'allow'
    expect(await Promise.all([ask(harness, page, 'media', camera), ask(harness, page, 'media', camera)])).toEqual([true, true])
    expect(harness.shown).toHaveLength(1)
    expect(await ask(harness, page, 'media', camera)).toBe(true)
    expect(await ask(harness, page, 'media', fromWidget)).toBe(true)
    page.navigate(page.frames[0]!, site.url)
    expect(await ask(harness, page, 'media', camera)).toBe(true)
    expect(harness.shown).toHaveLength(1)

    // Another website's decision is not this site's.
    harness.decide = () => 'deny'
    expect(await ask(harness, page, 'media', { ...fromWidget, requestingUrl: ads.url })).toBe(false)
    expect(harness.shown).toHaveLength(2)
    expect(harness.shown[1]!.message).toBe('https://ads.example on https://call.example requests “Camera” permission.')
    expect(await ask(harness, page, 'media', camera)).toBe(true)
    expect(harness.shown).toHaveLength(2)
  })

  it('does not share a prompt with the next document its frame loads', async () => {
    const harness = await createHarness()
    const page = createPage(site)
    let answerFirst: (answer: Answer) => void = () => undefined
    harness.decide = () => new Promise<Answer>((resolve) => { answerFirst = resolve })
    const first = ask(harness, page, 'media', camera)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))

    page.navigate(page.frames[0]!, site.url)
    const second = ask(harness, page, 'media', camera)
    answerFirst('deny')
    expect(await first).toBe(false)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(2))
    answerFirst('allow')
    expect(await second).toBe(true)
  })

  it('refuses a request whose page closed while its prompt showed', async () => {
    const harness = await createHarness()
    const answers = answerLater(harness)
    const page = createPage(site)
    const pending = ask(harness, page, 'media', camera)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    page.destroy()
    answers[0]!('allow')
    expect(await pending).toBe(false)
  })

  it('closes a prompt once its frame loads another document, so the prompts after it show', async () => {
    // The prompt stayed open after the page that asked had moved on, and every prompt after it, from any tab and from
    // the same page asking again, waited for someone to answer a question whose answer no longer counted.
    const harness = await createHarness()
    const answers = answerLater(harness)
    const page = createPage(site)
    const other = createPage(meet)
    const stale = ask(harness, page, 'media', camera)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    const fromOtherTab = ask(harness, other, 'geolocation', fromMeet)

    page.navigate(page.frames[0]!, 'https://call.example/lobby')
    expect(await stale).toBe(false)
    expect(harness.shown[0]!.signal?.aborted).toBe(true)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(2))
    expect(harness.shown[1]!.message).toContain(meet.origin)
    expect(harness.shown[1]!.signal?.aborted).toBe(false)
    expect(harness.store.list()).toEqual([])
    expect([page.contents.listenerCount('did-frame-navigate'), page.contents.listenerCount('destroyed')]).toEqual([1, 1])

    // The closed prompt was no Deny: the page's next document is asked, once the other tab's prompt is answered.
    answers[1]!('deny')
    expect(await fromOtherTab).toBe(false)
    harness.decide = () => 'allow'
    expect(await ask(harness, page, 'media', { ...camera, requestingUrl: 'https://call.example/lobby' })).toBe(true)
    expect(harness.shown).toHaveLength(3)
  })

  it('closes a prompt once its tab closes, so the prompts after it show', async () => {
    const harness = await createHarness()
    const answers = answerLater(harness)
    const page = createPage(site)
    const other = createPage(meet)
    const closed = ask(harness, page, 'media', camera)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    const fromOtherTab = ask(harness, other, 'geolocation', fromMeet)

    page.destroy()
    expect(await closed).toBe(false)
    expect(harness.shown[0]!.signal?.aborted).toBe(true)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(2))
    answers[1]!('allow')
    expect(await fromOtherTab).toBe(true)
    expect(harness.store.list()).toEqual([
      expect.objectContaining({ origin: meet.origin, permission: 'geolocation', decision: 'allow' })
    ])
  })

  it('closes a prompt once its page shows an error page, or the frame that asked is removed', async () => {
    // Electron reports an error page only as a failed load and a removed frame not at all, so a reload that failed or a
    // widget the page took away left its prompt open in front of every other prompt.
    const harness = await createHarness()
    answerLater(harness)
    const page = createPage(site)
    const reloaded = ask(harness, page, 'media', camera)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    page.failLoad(page.frames[0]!)
    expect(await reloaded).toBe(false)
    expect(harness.shown[0]!.signal?.aborted).toBe(true)

    const widget = { url: 'https://widget.example/call', origin: 'https://widget.example' }
    const host = createPage(meet, [widget])
    const removed = ask(harness, host, 'media', { requestingUrl: widget.url, isMainFrame: false, mediaTypes: ['video'] })
    await vi.waitFor(() => expect(harness.shown).toHaveLength(2))
    host.removeFrame(host.frames[1]!)
    expect(await removed).toBe(false)
    expect(harness.shown[1]!.signal?.aborted).toBe(true)
    expect(harness.store.list()).toEqual([])
    expect([host.contents.listenerCount('did-frame-navigate'), host.contents.listenerCount('did-fail-load')]).toEqual([1, 0])
  })

  it('holds no Deny for a prompt that closed, and refuses the identical requests that waited for it', async () => {
    // Only a person's Deny holds for the page; a prompt that closed because its frame moved on answered nothing.
    const harness = await createHarness()
    answerLater(harness)
    const widget = { url: 'https://widget.example/call', origin: 'https://widget.example' }
    const page = createPage(meet, [widget])
    const fromWidget = { requestingUrl: widget.url, isMainFrame: false, mediaTypes: ['video'] }
    const [first, second] = [ask(harness, page, 'media', fromWidget), ask(harness, page, 'media', fromWidget)]
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    page.navigate(page.frames[1]!, widget.url)
    expect(await Promise.all([first, second])).toEqual([false, false])
    harness.decide = () => 'allow'
    expect(await ask(harness, page, 'media', fromWidget)).toBe(true)
    expect(harness.shown).toHaveLength(2)
  })

  it('keeps a prompt open while another frame of its page loads another document', async () => {
    const harness = await createHarness()
    const answers = answerLater(harness)
    const page = createPage(site, [{ url: 'https://ads.example/slot', origin: 'https://ads.example' }])
    const pending = ask(harness, page, 'media', camera)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))

    page.navigate(page.frames[1]!, 'https://ads.example/next')
    expect(harness.shown[0]!.signal?.aborted).toBe(false)
    answers[0]!('allow')
    expect(await pending).toBe(true)
    expect([page.contents.listenerCount('did-frame-navigate'), page.contents.listenerCount('destroyed')]).toEqual([1, 1])
  })
})

describe('prompts closed with Escape or their close button', () => {
  const maps = { url: 'https://maps.example/route', origin: 'https://maps.example' }
  const fromMaps = { requestingUrl: maps.url, isMainFrame: true }

  it('refuse the request and keep no Deny, so the website may ask again, until it was closed three times', async () => {
    // Closing a Location prompt with Escape saved a Deny for the website, as clicking Deny does, so it never asked
    // again and Settings listed a choice the person did not make.
    const harness = await createHarness()
    harness.decide = () => 'dismissed'
    const page = createPage(maps)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(1)
    expect(harness.store.list()).toEqual([])
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(2)

    // As in Chrome, a website whose prompt was closed three times is refused without asking, on any of its pages.
    page.navigate(page.frames[0]!, maps.url)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(3)
    expect(await ask(harness, createPage(maps), 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(3)
    expect(harness.store.list()).toEqual([])
    // Its other permissions, and other websites, still ask.
    expect(await ask(harness, page, 'notifications', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(4)
    // A decision saved in Site controls or Settings comes first.
    await harness.store.set(maps.origin, 'geolocation', 'allow', { workspaceId: WORK })
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(true)
    expect(harness.shown).toHaveLength(4)
  })

  it('count closed prompts from none again once the person answers one', async () => {
    const harness = await createHarness()
    const page = createPage(maps)
    harness.decide = () => 'dismissed'
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    harness.decide = () => 'allow'
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(true)
    await harness.store.remove(maps.origin, 'geolocation', { workspaceId: WORK })
    harness.decide = () => 'dismissed'
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(6)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(6)
  })

  it('refuse the requests that waited meanwhile, as several frames asking at once, but not a later one', async () => {
    const harness = await createHarness()
    const frames = Array.from({ length: 5 }, (_, index) => ({ url: `about:blank#${index}`, origin: maps.origin }))
    const page = createPage(maps, frames)
    const answers = answerLater(harness)
    const asking = Promise.all(frames.map((frame) => ask(harness, page, 'geolocation', { requestingUrl: frame.url, isMainFrame: false })))
    await vi.waitFor(() => expect(answers).toHaveLength(1))
    answers[0]!('dismissed')
    expect(await asking).not.toContain(true)
    expect(harness.shown).toHaveLength(1)

    const later = ask(harness, page, 'geolocation', fromMaps)
    await vi.waitFor(() => expect(answers).toHaveLength(2))
    answers[1]!('allow')
    expect(await later).toBe(true)
  })

  it('refuse a request that waited while its website’s third prompt was closed, on another of its pages', async () => {
    const harness = await createHarness()
    harness.decide = () => 'dismissed'
    const page = createPage(maps)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    const answers = answerLater(harness)
    const third = ask(harness, page, 'geolocation', fromMaps)
    await vi.waitFor(() => expect(answers).toHaveLength(1))
    const waiting = ask(harness, createPage(maps), 'geolocation', fromMaps)
    answers[0]!('dismissed')
    expect([await third, await waiting]).toEqual([false, false])
    expect(harness.shown).toHaveLength(3)
  })

  it('ask again once the person decides in Settings and forgets that decision, or the workspace is removed', async () => {
    const harness = await createHarness()
    harness.decide = () => 'dismissed'
    const page = createPage(maps)
    const closeThrice = async () => {
      for (let index = 0; index < 3; index += 1) expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    }
    await closeThrice()
    expect(harness.shown).toHaveLength(3)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(3)
    // Settings saves the decision and tells the shell windows, then forgets it.
    await harness.store.set(maps.origin, 'geolocation', 'allow', { workspaceId: WORK })
    harness.publishSitePermissions()
    await harness.store.remove(maps.origin, 'geolocation', { workspaceId: WORK })
    harness.publishSitePermissions()
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(4)

    await closeThrice()
    expect(harness.shown).toHaveLength(6)
    await harness.forgetWorkspaceSitePermissions(WORK)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(7)
  })

  it('count a closed camera or microphone prompt for that device alone', async () => {
    // As in Chrome, the camera and the microphone each have their own count, as their decisions do.
    const harness = await createHarness()
    harness.decide = () => 'dismissed'
    const call = { url: 'https://call.example/room', origin: 'https://call.example' }
    const camera = { requestingUrl: call.url, isMainFrame: true, mediaTypes: ['video'] }
    const page = createPage(call)
    for (let closed = 1; closed <= 3; closed += 1) {
      expect(await ask(harness, page, 'media', camera)).toBe(false)
      expect(harness.shown).toHaveLength(closed)
    }
    expect(await ask(harness, page, 'media', camera)).toBe(false)
    expect(harness.shown).toHaveLength(3)
    expect(await ask(harness, page, 'media', { ...camera, mediaTypes: ['audio'] })).toBe(false)
    expect(harness.shown).toHaveLength(4)
    // A request that includes the camera is refused without asking while it is.
    expect(await ask(harness, page, 'media', { ...camera, mediaTypes: ['audio', 'video'] })).toBe(false)
    expect(harness.shown).toHaveLength(4)
    expect(harness.store.list()).toEqual([])
  })
})

describe('frames that run as their page’s origin', () => {
  const inbox = { url: 'https://app.example/inbox', origin: 'https://app.example' }

  it('gives about:blank, about:srcdoc and blob: documents the decision their site has', async () => {
    // The check said "granted" for these documents, which run as https://app.example, while their request was
    // refused without a prompt because their address is not an HTTP or HTTPS one.
    const harness = await createHarness()
    harness.decide = () => 'allow'
    await harness.store.set(inbox.origin, 'notifications', 'allow', { workspaceId: WORK })
    for (const url of ['about:blank', 'about:srcdoc', 'blob:https://app.example/6a1f']) {
      const page = createPage(inbox, [{ url, origin: inbox.origin }])
      const details = { requestingUrl: url, isMainFrame: false }
      expect(harness.check!(page.contents as never, 'notifications', 'https://app.example/', details as never), url).toBe(true)
      expect(await ask(harness, page, 'notifications', details), url).toBe(true)
    }
    expect(harness.shown).toEqual([])

    const page = createPage(inbox, [{ url: 'about:srcdoc', origin: inbox.origin }])
    expect(await ask(harness, page, 'geolocation', { requestingUrl: 'about:srcdoc', isMainFrame: false })).toBe(true)
    expect(harness.shown[0]!.message).toBe('https://app.example requests “Location” permission.')
    expect(harness.store.list()).toContainEqual({ origin: inbox.origin, permission: 'geolocation', decision: 'allow', workspaceId: WORK })
  })

  it('uses a remembered decision when several frames show the same address as one origin', async () => {
    const harness = await createHarness()
    await harness.store.set(inbox.origin, 'notifications', 'allow', { workspaceId: WORK })
    const page = createPage(inbox, [{ url: 'about:blank', origin: inbox.origin }, { url: 'about:blank', origin: inbox.origin }])
    expect(await ask(harness, page, 'notifications', { requestingUrl: 'about:blank', isMainFrame: false })).toBe(true)
    const mixed = createPage(inbox, [{ url: 'about:blank', origin: inbox.origin }, { url: 'about:blank', origin: 'https://ads.example' }])
    expect(await ask(harness, mixed, 'notifications', { requestingUrl: 'about:blank', isMainFrame: false })).toBe(false)
  })

  it('never grants a sandboxed document that runs as the opaque origin', async () => {
    const harness = await createHarness()
    harness.decide = () => 'allow'
    await harness.store.set(inbox.origin, 'notifications', 'allow', { workspaceId: WORK })
    for (const url of ['about:srcdoc', 'https://app.example/sandboxed', 'blob:null/6a1f']) {
      const page = createPage(inbox, [{ url, origin: 'null' }])
      const details = { requestingUrl: url, isMainFrame: false }
      expect(harness.check!(page.contents as never, 'notifications', '', details as never), url).toBe(false)
      expect(await ask(harness, page, 'notifications', details), url).toBe(false)
    }
    expect(harness.shown).toEqual([])
  })

  it('refuses a request that names no requesting address instead of asking as the main frame', async () => {
    // Electron gives an empty address for a requester that runs as an opaque origin, such as a sandboxed frame that
    // opens a link in another app. Hronaut used the main frame's address instead and asked as https://app.example.
    const harness = await createHarness()
    harness.decide = () => 'allow'
    await harness.store.set(inbox.origin, 'notifications', 'allow', { workspaceId: WORK })
    const page = createPage(inbox, [{ url: 'https://app.example/sandboxed', origin: 'null' }])
    for (const isMainFrame of [true, false]) {
      expect(await ask(harness, page, 'openExternal', { requestingUrl: '', isMainFrame, externalURL: 'zoommtg://zoom.us/join' })).toBe(false)
      expect(await ask(harness, page, 'notifications', { requestingUrl: '', isMainFrame })).toBe(false)
      expect(await ask(harness, page, 'media', { isMainFrame, mediaTypes: ['video'] })).toBe(false)
    }
    expect(harness.shown).toEqual([])
  })

  it('refuses a blob: document made by another origin than the one its frame runs as', async () => {
    const harness = await createHarness()
    harness.decide = () => 'allow'
    await harness.store.set(inbox.origin, 'notifications', 'allow', { workspaceId: WORK })
    const url = 'blob:https://evil.example/6a1f'
    const page = createPage(inbox, [{ url, origin: inbox.origin }])
    const details = { requestingUrl: url, isMainFrame: false }
    expect(harness.check!(page.contents as never, 'notifications', 'https://app.example/', details as never)).toBe(false)
    expect(await ask(harness, page, 'notifications', details)).toBe(false)
    expect(harness.shown).toEqual([])
  })

  it('refuses an about:blank frame inside Home', async () => {
    const harness = await createHarness()
    harness.decide = () => 'allow'
    const page = createPage({ url: 'hronaut://home/', origin: 'hronaut://home' }, [{ url: 'about:blank', origin: 'hronaut://home' }])
    const details = { requestingUrl: 'about:blank', isMainFrame: false }
    expect(harness.check!(page.contents as never, 'notifications', 'hronaut://home', details as never)).toBe(false)
    expect(await ask(harness, page, 'geolocation', details)).toBe(false)
    expect(await ask(harness, page, 'media', { ...details, mediaTypes: ['video'] })).toBe(false)
    expect(harness.shown).toEqual([])
  })

  it('admits a check from a cross-origin frame or a worker for what its own origin was allowed', async () => {
    const harness = await createHarness()
    await harness.store.set('https://maps.example', 'geolocation', 'allow', { workspaceId: WORK })
    await harness.store.set('https://maps.example', 'geolocation', 'allow', { workspaceId: WORK, embeddedIn: inbox.origin })
    const page = createPage(inbox, [{ url: 'https://maps.example/embed', origin: 'https://maps.example' }])
    const check = (origin: string, details: Record<string, unknown>): boolean => (
      harness.check!(page.contents as never, 'geolocation', origin, details as never)
    )
    expect(check('https://maps.example/', { requestingUrl: 'https://maps.example/embed', isMainFrame: false })).toBe(true)
    expect(check('https://app.example/', { requestingUrl: inbox.url, isMainFrame: true })).toBe(false)
    // A worker has no frame, so Electron gives only its origin.
    expect(check('https://maps.example/', { isMainFrame: false })).toBe(true)
    expect(check('https://app.example/', { isMainFrame: false })).toBe(false)
  })

  it('does not keep an Allow after the frame went to about:blank, which still runs as its origin', async () => {
    const harness = await createHarness()
    const child = { url: 'https://app.example/child', origin: inbox.origin }
    const page = createPage(inbox, [child])
    let answer: (value: Answer) => void = () => undefined
    harness.decide = () => new Promise<Answer>((resolve) => { answer = resolve })
    const pending = ask(harness, page, 'geolocation', { requestingUrl: child.url, isMainFrame: false })
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    page.navigate(page.frames[1]!, 'about:blank')
    answer('allow')
    expect(await pending).toBe(false)
    expect(harness.store.list()).toEqual([])
  })
})

describe('decisions that belong to a workspace and a page', () => {
  const widget = { url: 'https://widget.example/call', origin: 'https://widget.example' }
  const firstSite = { url: 'https://first.example/room', origin: 'https://first.example' }
  const secondSite = { url: 'https://second.example/room', origin: 'https://second.example' }
  const fromWidget = { requestingUrl: widget.url, isMainFrame: false }
  const check = (handler: CheckHandler | undefined, page: { contents: unknown } | null, details: Record<string, unknown>) => (
    handler!(page ? page.contents as never : null, 'geolocation', `${widget.origin}/`, details as never)
  )

  it('names the workspace and the page a website embedded in it asks in', async () => {
    const harness = await createHarness()
    harness.workspaces = [{ id: WORK, name: 'Client A' }, { id: CLIENT, name: 'Personal' }]
    expect(await ask(harness, createPage(firstSite, [widget]), 'geolocation', fromWidget)).toBe(false)
    expect(harness.shown[0]).toMatchObject({
      message: 'https://widget.example on https://first.example requests “Location” permission.',
      detail: 'Hronaut remembers this choice for this website on https://first.example in the “Client A” workspace. '
        + 'You can change it later in Settings → Site permissions.'
    })
  })

  it('asks again for a website embedded in another page, and keeps each page’s decision', async () => {
    // An Allow given to a video-call widget on one page was saved for the widget alone, so every other page that
    // embedded it got the camera or location without asking.
    const harness = await createHarness()
    harness.decide = () => 'allow'
    const onFirst = createPage(firstSite, [widget])
    expect(await ask(harness, onFirst, 'geolocation', fromWidget)).toBe(true)
    expect(harness.shown[0]).toMatchObject({
      message: 'https://widget.example on https://first.example requests “Location” permission.',
      detail: 'Hronaut remembers this choice for this website on https://first.example in this workspace. '
        + 'You can change it later in Settings → Site permissions.'
    })
    expect(harness.store.list()).toEqual([
      { origin: widget.origin, permission: 'geolocation', decision: 'allow', workspaceId: WORK, embeddedIn: firstSite.origin }
    ])

    harness.decide = () => 'deny'
    const onSecond = createPage(secondSite, [widget])
    expect(await ask(harness, onSecond, 'geolocation', fromWidget)).toBe(false)
    expect(harness.shown).toHaveLength(2)
    expect(harness.shown[1]!.message).toBe('https://widget.example on https://second.example requests “Location” permission.')

    // Each page keeps its own answer, for requests and for checks.
    expect(await ask(harness, createPage(firstSite, [widget]), 'geolocation', fromWidget)).toBe(true)
    expect(await ask(harness, createPage(secondSite, [widget]), 'geolocation', fromWidget)).toBe(false)
    expect(harness.shown).toHaveLength(2)
    expect(check(harness.check, onFirst, fromWidget)).toBe(true)
    expect(check(harness.check, onSecond, fromWidget)).toBe(false)

    // Neither is the widget's own decision, on its own page or for its service worker.
    const own = createPage(widget)
    expect(check(harness.check, own, { requestingUrl: widget.url, isMainFrame: true })).toBe(false)
    expect(check(harness.check, null, { isMainFrame: false })).toBe(false)
    expect(await ask(harness, own, 'geolocation', { requestingUrl: widget.url, isMainFrame: true })).toBe(false)
    expect(harness.shown).toHaveLength(3)
    expect(harness.shown[2]!.message).toBe('https://widget.example requests “Location” permission.')
  })

  it('refuses notifications to a website embedded in another’s page without asking, as Chrome does', async () => {
    // Any embedded website, such as an ad, could ask to show notifications on every page that embeds it.
    const harness = await createHarness()
    harness.decide = () => 'allow'
    const ownFrame = { url: 'about:blank', origin: firstSite.origin }
    const page = createPage(firstSite, [widget, ownFrame])
    expect(await ask(harness, page, 'notifications', fromWidget)).toBe(false)
    expect(harness.shown).toEqual([])
    expect(harness.store.list()).toEqual([])
    await expect(harness.store.set(widget.origin, 'notifications', 'allow', { workspaceId: WORK, embeddedIn: firstSite.origin }))
      .rejects.toThrow('Invalid site permission scope')

    // Nor is one of the page's website's subdomains, which is another origin, and no check finds one allowed.
    const chat = { url: 'https://chat.first.example/widget', origin: 'https://chat.first.example' }
    const withChat = createPage(firstSite, [chat])
    expect(await ask(harness, withChat, 'notifications', { requestingUrl: chat.url, isMainFrame: false })).toBe(false)
    expect(harness.shown).toEqual([])
    expect(harness.check!(page.contents as never, 'notifications', `${widget.origin}/`, fromWidget as never)).toBe(false)

    // The page's own website still asks, in a frame that runs as it or in its main frame.
    expect(await ask(harness, page, 'notifications', { requestingUrl: ownFrame.url, isMainFrame: false })).toBe(true)
    expect(harness.shown).toHaveLength(1)
    expect(harness.store.list()).toEqual([{ origin: firstSite.origin, permission: 'notifications', decision: 'allow', workspaceId: WORK }])
    expect(await ask(harness, createPage(secondSite), 'notifications', { requestingUrl: secondSite.url, isMainFrame: true })).toBe(true)
    expect(harness.shown).toHaveLength(2)
    // An embedded website's other permissions still ask.
    expect(await ask(harness, page, 'geolocation', fromWidget)).toBe(true)
    expect(harness.shown).toHaveLength(3)
  })

  it('does not use a website’s own decision for it embedded in a page, and a same-site frame uses the page’s', async () => {
    const harness = await createHarness()
    await harness.store.set(widget.origin, 'geolocation', 'allow', { workspaceId: WORK })
    expect(check(harness.check, createPage(widget), { requestingUrl: widget.url, isMainFrame: true })).toBe(true)
    expect(check(harness.check, null, { isMainFrame: false })).toBe(true)
    expect(check(harness.check, createPage(widget, [{ url: 'https://widget.example/frame', origin: widget.origin }]),
      { requestingUrl: 'https://widget.example/frame', isMainFrame: false })).toBe(true)
    expect(check(harness.check, createPage(firstSite, [widget]), fromWidget)).toBe(false)
    expect(await ask(harness, createPage(firstSite, [widget]), 'geolocation', fromWidget)).toBe(false)
    expect(harness.shown).toHaveLength(1)
  })

  it('does not use a decision made in another workspace', async () => {
    // A decision made in one workspace applied in every workspace, though each keeps its own sign-ins and data.
    const harness = await createHarness()
    const client = harness.workspaceSession(CLIENT)
    harness.decide = () => 'allow'
    const site = { url: firstSite.url, isMainFrame: true }
    expect(await ask(harness, createPage(firstSite), 'geolocation', { requestingUrl: site.url, isMainFrame: true })).toBe(true)

    harness.decide = () => 'deny'
    expect(await ask(client, createPage(firstSite), 'geolocation', { requestingUrl: site.url, isMainFrame: true })).toBe(false)
    expect(harness.shown).toHaveLength(2)
    const checkIn = (handler: CheckHandler | undefined) => handler!(
      createPage(firstSite).contents as never, 'geolocation', `${firstSite.origin}/`, { requestingUrl: site.url, isMainFrame: true } as never
    )
    expect([checkIn(harness.check), checkIn(client.check)]).toEqual([true, false])
    expect(harness.store.list()).toEqual([
      { origin: firstSite.origin, permission: 'geolocation', decision: 'allow', workspaceId: WORK },
      { origin: firstSite.origin, permission: 'geolocation', decision: 'deny', workspaceId: CLIENT }
    ].sort((left, right) => left.workspaceId.localeCompare(right.workspaceId)))
  })

  it('gives no permission in a session no single workspace claims, or in a page whose website is unknown', async () => {
    const harness = await createHarness()
    harness.decide = () => 'allow'
    await harness.store.set(firstSite.origin, 'geolocation', 'allow', { workspaceId: WORK })
    await harness.store.set(widget.origin, 'geolocation', 'allow', { workspaceId: WORK })
    await harness.store.set(widget.origin, 'geolocation', 'allow', { workspaceId: WORK, embeddedIn: 'https://first.example' })
    const fromSite = { requestingUrl: firstSite.url, isMainFrame: true }
    const home = harness.workspaceSession()
    expect(await ask(home, createPage(firstSite), 'geolocation', fromSite)).toBe(false)
    expect(await ask(home, createPage(firstSite), 'media', { ...fromSite, mediaTypes: ['video'] })).toBe(false)
    expect(home.check!(createPage(firstSite).contents as never, 'geolocation', firstSite.origin, fromSite as never)).toBe(false)

    const claimedTwice = harness.workspaceSession(CLIENT)
    harness.configureBrowserSession(claimedTwice.session, WORK)
    expect(await ask(claimedTwice, createPage(firstSite), 'geolocation', fromSite)).toBe(false)
    expect(claimedTwice.check!(null, 'geolocation', firstSite.origin, { isMainFrame: false } as never)).toBe(false)

    const unknownPage = createPage({ url: 'file:///home/person/page.html', origin: 'file://' }, [widget])
    expect(await ask(harness, unknownPage, 'geolocation', fromWidget)).toBe(false)
    expect(check(harness.check, unknownPage, fromWidget)).toBe(false)
    expect(harness.shown).toEqual([])
  })

  it('does not keep an answer after the page around the frame became another website', async () => {
    const harness = await createHarness()
    const answers = answerLater(harness)
    const page = createPage(firstSite, [widget])
    const pending = ask(harness, page, 'geolocation', fromWidget)
    await vi.waitFor(() => expect(harness.shown).toHaveLength(1))
    // The main frame shows another website, which Electron has not reported yet.
    Object.assign(page.frames[0]!, { url: secondSite.url, origin: secondSite.origin })
    answers[0]!('allow')
    expect(await pending).toBe(false)
    expect(harness.store.list()).toEqual([])
  })

  it('uses the embedding site a check without a page names, and refuses one that is not a website', async () => {
    // Such a check, as Chromium makes for an embedded website's storage access, used the website's own decision.
    const harness = await createHarness()
    await harness.store.set(widget.origin, 'geolocation', 'allow', { workspaceId: WORK })
    await harness.store.set(widget.origin, 'geolocation', 'deny', { workspaceId: WORK, embeddedIn: firstSite.origin })
    await harness.store.set(widget.origin, 'geolocation', 'allow', { workspaceId: WORK, embeddedIn: secondSite.origin })
    const pageless = (embeddingOrigin?: string) => check(harness.check, null, {
      isMainFrame: false, ...(embeddingOrigin === undefined ? {} : { embeddingOrigin })
    })
    expect(pageless()).toBe(true)
    expect(pageless(`${firstSite.origin}/`)).toBe(false)
    expect(pageless(secondSite.url)).toBe(true)
    // The website itself, or the same website on another address, is its own page.
    expect(pageless(`${widget.origin}/`)).toBe(true)
    // An embedding site with no decision of its own does not fall back to the website's own decision.
    expect(pageless('https://third.example/')).toBe(false)
    for (const embeddingOrigin of ['null', '', 'file:///home/person/page.html', 'chrome-extension://abcdef/']) {
      expect(pageless(embeddingOrigin), embeddingOrigin).toBe(false)
    }
  })

  it('forgets the decisions of workspaces that are neither open nor archived, and tells the shell', async () => {
    // A workspace whose forget failed, or that went while Hronaut stopped, kept its decisions for good.
    const harness = await createHarness()
    await harness.store.set(widget.origin, 'geolocation', 'allow', { workspaceId: WORK })
    await harness.store.set(widget.origin, 'geolocation', 'deny', { workspaceId: CLIENT })
    await harness.forgetRemovedWorkspacesSitePermissions(() => null)
    expect(harness.store.list()).toHaveLength(2)
    expect(harness.sent).toEqual([])
    await harness.forgetRemovedWorkspacesSitePermissions(() => [WORK])
    const kept = [
      { origin: widget.origin, permission: 'geolocation', decision: 'allow', workspaceId: WORK }
    ]
    expect(harness.store.list()).toEqual(kept)
    expect(harness.sent).toEqual([['permissions:changed', kept]])
  })

  it('forgets a removed workspace’s decisions, keeps the rest and tells the shell', async () => {
    const harness = await createHarness()
    await harness.store.set(widget.origin, 'geolocation', 'allow', { workspaceId: WORK })
    await harness.store.set(widget.origin, 'geolocation', 'deny', { workspaceId: CLIENT })
    await harness.store.set(widget.origin, 'clipboard-read', 'allow', { workspaceId: CLIENT, embeddedIn: firstSite.origin })
    await harness.forgetWorkspaceSitePermissions(CLIENT)
    const kept = [
      { origin: widget.origin, permission: 'geolocation', decision: 'allow', workspaceId: WORK }
    ]
    expect(harness.store.list()).toEqual(kept)
    expect(harness.sent).toEqual([['permissions:changed', kept]])
    // Nothing to forget tells the shell nothing.
    await harness.forgetWorkspaceSitePermissions(CLIENT)
    expect(harness.sent).toHaveLength(1)
  })
})

describe('a prompt nobody answered', () => {
  it('keeps no decision, as when Hronaut quits while it shows, and the website may ask again', async () => {
    // Quitting while a prompt showed saved a Deny the person never chose, which blocked the website for good.
    const harness = await createHarness()
    harness.decide = () => 'unanswered'
    const page = createPage(meet)
    const camera = { ...fromMeet, mediaTypes: ['video'] }
    expect(await ask(harness, page, 'geolocation', fromMeet)).toBe(false)
    expect(await ask(harness, page, 'media', camera)).toBe(false)
    expect(harness.store.list()).toEqual([])
    harness.decide = () => 'allow'
    expect(await ask(harness, page, 'geolocation', fromMeet)).toBe(true)
    expect(await ask(harness, page, 'media', camera)).toBe(true)
    expect(harness.shown).toHaveLength(4)
  })
})

describe('what the person blocked for every website', () => {
  const maps = { url: 'https://maps.example/route', origin: 'https://maps.example' }
  const fromMaps = { requestingUrl: maps.url, isMainFrame: true }

  it('is refused without a prompt or a saved decision, while a decision for the website still wins', async () => {
    const harness = await createHarness()
    harness.decide = () => 'allow'
    harness.defaults.blocked = ['geolocation', 'camera', 'notifications']
    const page = createPage(maps)
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'notifications', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'media', { ...fromMaps, mediaTypes: ['video'] })).toBe(false)
    // A call that needs the blocked camera is refused as a whole, as one the person blocked for the website is.
    expect(await ask(harness, page, 'media', { ...fromMaps, mediaTypes: ['audio', 'video'] })).toBe(false)
    expect(harness.shown).toEqual([])
    expect(harness.store.list()).toEqual([])
    expect(harness.check!(page.contents as never, 'geolocation' as never, maps.origin, fromMaps as never)).toBe(false)

    await harness.store.set(maps.origin, 'geolocation', 'allow', { workspaceId: WORK })
    expect(await ask(harness, page, 'geolocation', fromMaps)).toBe(true)
    expect(harness.check!(page.contents as never, 'geolocation' as never, maps.origin, fromMaps as never)).toBe(true)
    // What is not blocked still asks: the microphone alone.
    expect(await ask(harness, page, 'media', { ...fromMaps, mediaTypes: ['audio'] })).toBe(true)
    expect(harness.shown).toHaveLength(1)
  })

  it('follows a change at once, and blocks the requests Chromium names apart with the permission they belong to', async () => {
    const harness = await createHarness()
    harness.decide = () => 'deny'
    const page = createPage(maps)
    harness.defaults.blocked = ['local-network']
    expect(await ask(harness, page, 'local-network-access', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'local-network', fromMaps)).toBe(false)
    // The older local network request also reached apps on this device; the paste command reads the clipboard.
    harness.defaults.blocked = ['loopback-network', 'clipboard-read', 'geolocation']
    expect(await ask(harness, page, 'local-network-access', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'deprecated-sync-clipboard-read', fromMaps)).toBe(false)
    expect(await ask(harness, page, 'geolocation-approximate', fromMaps)).toBe(false)
    expect(harness.shown).toEqual([])
    harness.defaults.blocked = []
    expect(await ask(harness, page, 'local-network', fromMaps)).toBe(false)
    expect(harness.shown).toHaveLength(1)
  })
})
