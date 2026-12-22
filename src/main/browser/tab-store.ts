import { restoreTabLabel } from '../../shared/tab-label.js'
import { normalizeDefaultFontSize } from '../../shared/default-font-size.js'
import { readFile, lstat } from 'node:fs/promises'
import { isBrowserTabGroupColor, type BrowserTabGroupColor } from '../../shared/tab-groups.js'
import {
  isBrowserSplitOrientation,
  normalizeSplitViewRatio,
  type BrowserSplitViewState
} from '../../shared/split-view.js'
import { isUuidV7 } from '../uuid-v7.js'
import { writeTextFileAtomically } from '../atomic-file.js'
import { LocalizedError } from '../localized-error.js'
import { MAX_TAB_TITLE_CHARS, normalizeTabTitle } from './tab-metadata.js'
import { isAgentWorkspaceNavigationUrl } from './url.js'
import { normalizeWorkspaceDescription } from '../../shared/workspace-description.js'
import { savedElementComments } from './element-comments/saved-element-comments.js'
import { UNTITLED_TAB_TITLE } from '../../shared/tab-title.js'
import { plainWorkspaceName } from '../../shared/plain-workspace-name.js'
import {
  evaluateWorkspaceNavigation,
  normalizeWorkspaceNavigationPolicy
} from './workspace-navigation-policy.js'
import type {
  BrowserWorkspaceContextClass,
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationPolicy
} from '../../shared/types.js'
import type { BrowserElementComment } from '../../shared/types/element-comments.js'

export const TAB_STATE_VERSION = 3 as const

export interface PersistedTab {
  label?: string
  id: string
  title: string
  url: string
  pinned?: boolean
  muted?: boolean
  tabAgentPaused?: boolean
  zoomIsolated?: true
  defaultFontSize?: number
  humanInteractionLocked?: boolean
  faviconDataUrl?: string
  mcpGroupId?: string
  elementComments?: BrowserElementComment[]
}

export interface PersistedTabGroup {
  hiddenFromSidebar?: boolean
  deletionProtected?: boolean
  agentAccess?: boolean
  contextClass: BrowserWorkspaceContextClass
  id: string
  name: string
  description?: string
  color: BrowserTabGroupColor
  createdAt: string
  lastUsedAt: string
  activeTabId?: string | null
  storageId: string
  origins?: string[]
  navigationPolicy: BrowserWorkspaceNavigationPolicy
  navigationAudit?: BrowserWorkspaceNavigationAuditEntry[]
  pinnedAt?: string
}

export interface PersistedSavedTabGroup {
  hiddenFromSidebar?: boolean
  deletionProtected?: boolean
  agentAccess?: boolean
  contextClass: BrowserWorkspaceContextClass
  id: string
  name: string
  description?: string
  color: BrowserTabGroupColor
  savedAt: string
  storageId: string
  origins?: string[]
  navigationPolicy: BrowserWorkspaceNavigationPolicy
  navigationAudit?: BrowserWorkspaceNavigationAuditEntry[]
  tabs: Array<Pick<PersistedTab, 'title' | 'url' | 'pinned' | 'label' | 'zoomIsolated' | 'defaultFontSize' | 'muted' | 'tabAgentPaused' | 'humanInteractionLocked'>>
  /** Which of its tabs was shown when it was archived. */
  shownTabIndex?: number
}

export interface PersistedBrowserState {
  version: typeof TAB_STATE_VERSION
  deletedWorkspaceStorageIds?: string[]
  workspaceStorageCleanupBlocked?: boolean
  activeTabId: string | null
  splitView?: BrowserSplitViewState
  /** Split views put aside, whose tabs stay paired; see resting-split-views.ts. */
  restingSplitViews?: BrowserSplitViewState[]
  allTabsMuted?: boolean
  allHumanInteractionLocked?: boolean
  tabs: PersistedTab[]
  mcpTabGroups?: PersistedTabGroup[]
  savedTabGroups?: PersistedSavedTabGroup[]
  continuityWorkspaceIds?: string[]
}

const WORKSPACE_STORAGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HRONAUT_HOME_URL = 'hronaut://home/'
/** The most tabs a saved session holds; the next start refuses a session with more. */
export const MAX_TABS = 50
const MAX_ACTIVE_WORKSPACES = 50
const MAX_SAVED_WORKSPACES = 50
const MAX_WORKSPACE_NAME_LENGTH = 80
const MAX_WORKSPACE_NAVIGATION_AUDIT_ENTRIES = 50
const MAX_PERSISTED_FAVICON_DATA_URL_LENGTH = 128 * 1024
const PERSISTED_FAVICON_DATA_URL_PATTERN = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function persistedWorkspaceOrigins(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const origins = new Set<string>()
  for (const candidate of value) {
    if (typeof candidate !== 'string') continue
    try {
      const url = new URL(candidate)
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname) origins.add(url.origin)
    } catch {
      // Ignore corrupt or obsolete profile entries while preserving the rest.
    }
  }
  return [...origins].sort()
}

function persistedWorkspaceStorageId(value: unknown): string | undefined {
  return typeof value === 'string' && WORKSPACE_STORAGE_ID_PATTERN.test(value) ? value : undefined
}

/**
 * A public observer is limited to one HTTP(S) origin. A subdomain wildcard such as `https://*.example.com` parses as an
 * origin too, but allows every subdomain.
 */
function isPublicObserverPolicy(policy: BrowserWorkspaceNavigationPolicy): boolean {
  if (policy.mode !== 'restricted' || policy.rules.length !== 1 || policy.rules[0]!.includes('*')) return false
  try {
    const parsed = new URL(policy.rules[0]!)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      && !parsed.username
      && !parsed.password
      && policy.rules[0] === parsed.origin
  } catch {
    return false
  }
}

function persistedWorkspaceDescription(value: unknown): string {
  if (typeof value !== 'string') return ''
  try { return normalizeWorkspaceDescription(value) } catch { return '' }
}

/** When a workspace was pinned, as an ISO time, or undefined when it is not pinned or the value is not a time. */
function persistedWorkspacePinnedAt(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined
}

/** Which of an archived workspace's tabs was shown, or undefined when the value is not one of its tabs. */
function persistedShownTabIndex(value: unknown, tabCount: number): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < tabCount ? value : undefined
}

/**
 * The split views put aside, each with two saved tabs that no other split view holds; one that is not is left out, its
 * tabs coming back unpaired.
 */
function savedRestingSplitViews(value: unknown, usedTabIds: ReadonlySet<string>, shown: BrowserSplitViewState | undefined): BrowserSplitViewState[] {
  if (!Array.isArray(value)) return []
  const pairedTabIds = new Set(shown ? [shown.firstTabId, shown.secondTabId] : [])
  const restingSplitViews: BrowserSplitViewState[] = []
  for (const split of value as unknown[]) {
    if (!isRecord(split) || typeof split.firstTabId !== 'string' || typeof split.secondTabId !== 'string'
      || split.firstTabId === split.secondTabId || !usedTabIds.has(split.firstTabId) || !usedTabIds.has(split.secondTabId)
      || pairedTabIds.has(split.firstTabId) || pairedTabIds.has(split.secondTabId)
      || !isBrowserSplitOrientation(split.orientation) || typeof split.ratio !== 'number') continue
    pairedTabIds.add(split.firstTabId)
    pairedTabIds.add(split.secondTabId)
    restingSplitViews.push({
      firstTabId: split.firstTabId,
      secondTabId: split.secondTabId,
      orientation: split.orientation,
      ratio: normalizeSplitViewRatio(split.ratio)
    })
  }
  return restingSplitViews
}

function repairedWorkspaceTimestamp(value: string, currentTime: number): string {
  const parsed = Date.parse(value)
  return new Date(Number.isFinite(parsed) ? Math.min(parsed, currentTime) : currentTime).toISOString()
}

function persistedWorkspaceNavigationAudit(value: unknown): BrowserWorkspaceNavigationAuditEntry[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_WORKSPACE_NAVIGATION_AUDIT_ENTRIES) {
    throw new TypeError('Workspace navigation audit is invalid.')
  }
  return value.map((candidate) => {
    if (!isRecord(candidate)
      || typeof candidate.id !== 'string'
      || !isUuidV7(candidate.id)
      || typeof candidate.timestamp !== 'string'
      || !Number.isFinite(Date.parse(candidate.timestamp))
      || typeof candidate.targetOrigin !== 'string'
      || candidate.targetOrigin.length > 500
      || (candidate.reason !== 'credentials'
        && candidate.reason !== 'malformed'
        && candidate.reason !== 'unsupported-scheme'
        && candidate.reason !== 'no-match')
      || (candidate.source !== 'direct'
        && candidate.source !== 'page'
        && candidate.source !== 'redirect'
        && candidate.source !== 'popup'
        && candidate.source !== 'history'
        && candidate.source !== 'policy-change'
        && candidate.source !== 'restore')) {
      throw new TypeError('Workspace navigation audit entry is invalid.')
    }
    const targetOrigin = candidate.targetOrigin
    if (targetOrigin !== 'invalid URL' && !/^[a-z][a-z\d+.-]*:$/.test(targetOrigin)) {
      let url: URL
      try {
        url = new URL(targetOrigin)
      } catch {
        throw new TypeError('Workspace navigation audit origin is invalid.')
      }
      if ((url.protocol !== 'http:' && url.protocol !== 'https:')
        || url.origin !== targetOrigin
        || url.username
        || url.password
        || url.pathname !== '/'
        || url.search
        || url.hash) {
        throw new TypeError('Workspace navigation audit origin is invalid.')
      }
    }
    return {
      id: candidate.id,
      timestamp: candidate.timestamp,
      targetOrigin,
      reason: candidate.reason,
      source: candidate.source
    }
  })
}

function normalizePersistedTabUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  const viewSourcePrefix = 'view-source:'
  const isViewSource = value.toLowerCase().startsWith(viewSourcePrefix)
  const source = isViewSource ? value.slice(viewSourcePrefix.length) : value
  if (!source || source.toLowerCase().startsWith(viewSourcePrefix)) return null
  try {
    const url = new URL(source)
    const hasEmbeddedHttpCredentials = (url.protocol === 'http:' || url.protocol === 'https:')
      && (url.username || url.password)
    const normalizedSource = hasEmbeddedHttpCredentials
      ? (() => {
          url.username = ''
          url.password = ''
          return url.href
        })()
      : source
    return isViewSource ? `${viewSourcePrefix}${normalizedSource}` : normalizedSource
  } catch {
    return null
  }
}

function sanitizedUrlFallbackTitle(title: string, sourceUrl: string, normalizedUrl: string): string {
  if (title === sourceUrl || (
    sourceUrl !== normalizedUrl
    && title.length >= MAX_TAB_TITLE_CHARS - 1
    && sourceUrl.startsWith(title)
  )) return normalizedUrl
  return title
}

function persistedFaviconDataUrl(value: unknown): string | undefined {
  if (typeof value !== 'string'
    || value.length > MAX_PERSISTED_FAVICON_DATA_URL_LENGTH
    || !PERSISTED_FAVICON_DATA_URL_PATTERN.test(value)) return undefined
  const encoded = value.slice('data:image/png;base64,'.length)
  const bytes = Buffer.from(encoded, 'base64')
  return bytes.length >= 8
    && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && bytes.toString('base64') === encoded
    ? value
    : undefined
}

function sanitizePersistedStateUrls(state: PersistedBrowserState): PersistedBrowserState {
  const activePolicies = new Map((state.mcpTabGroups ?? []).map((group) => [
    group.id,
    normalizeWorkspaceNavigationPolicy(group.navigationPolicy)
  ]))
  const savedPolicies = new Map((state.savedTabGroups ?? []).map((group) => [
    group.id,
    normalizeWorkspaceNavigationPolicy(group.navigationPolicy)
  ]))
  const sanitizeTab = <T extends { title: string; url: string }>(
    tab: T,
    agentOwned: boolean,
    policy?: BrowserWorkspaceNavigationPolicy
  ): T => {
    const originalUrl = tab.url
    const normalized = normalizePersistedTabUrl(originalUrl)
    if (!normalized) throw new TypeError('Persisted tab URL must be an absolute URL')
    const allowed = !agentOwned || (
      isAgentWorkspaceNavigationUrl(normalized)
      && (!policy || evaluateWorkspaceNavigation(policy, normalized).allowed)
    )
    const url = allowed ? normalized : 'about:blank'
    return {
      ...tab,
      title: url !== normalized ? UNTITLED_TAB_TITLE : sanitizedUrlFallbackTitle(tab.title, originalUrl, normalized),
      url
    }
  }
  return {
    ...state,
    mcpTabGroups: state.mcpTabGroups?.map((group) => ({
      ...group,
      navigationPolicy: activePolicies.get(group.id)!,
      navigationAudit: persistedWorkspaceNavigationAudit(group.navigationAudit)
    })),
    tabs: state.tabs.map((tab) => sanitizeTab(
      tab,
      tab.mcpGroupId !== undefined,
      tab.mcpGroupId ? activePolicies.get(tab.mcpGroupId) : undefined
    )),
    savedTabGroups: state.savedTabGroups?.map((group) => ({
      ...group,
      navigationPolicy: savedPolicies.get(group.id)!,
      navigationAudit: persistedWorkspaceNavigationAudit(group.navigationAudit),
      tabs: group.tabs.map((tab) => sanitizeTab(
        tab,
        true,
        savedPolicies.get(group.id)
      ))
    }))
  }
}

export class WorkspaceMetadataError extends LocalizedError {
  constructor(readonly reason: 'invalid-json' | 'unsupported-version' | 'invalid-schema' | 'unreadable' | 'missing-after-validation' | 'write-failed') {
    super('appErrors.startup.metadataUnavailable', { reason })
    this.name = 'WorkspaceMetadataError'
  }
}

export class TabStateStore {
  private saveQueue: Promise<void> = Promise.resolve()
  private failure: WorkspaceMetadataError | undefined

  constructor(private readonly path: string) {}

  async load(options: { blockStorageCleanup?: boolean; persistRepairs?: boolean; requireExisting?: boolean } = {}): Promise<PersistedBrowserState | null> {
    this.assertWritable()
    let contents: string
    let existed = false
    try {
      // lstat distinguishes a missing snapshot from a dangling link or a directory.
      const entry = await lstat(this.path)
      existed = true
      if (!entry.isFile() || entry.isSymbolicLink()) throw new WorkspaceMetadataError('unreadable')
      contents = await readFile(this.path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        if (!existed && !options.requireExisting) return null
        throw this.reject('missing-after-validation')
      }
      throw this.reject('unreadable')
    }
    try {
      const parsed = JSON.parse(contents) as unknown
      if (!isRecord(parsed)) throw this.reject('invalid-schema')
      const data = parsed
      if (data.version !== TAB_STATE_VERSION) throw this.reject('unsupported-version')
      if (
        !Array.isArray(data.tabs)
        || !Array.isArray(data.mcpTabGroups)
        || !Array.isArray(data.savedTabGroups)
        || data.tabs.length > MAX_TABS
        || data.mcpTabGroups.length > MAX_ACTIVE_WORKSPACES
        || data.savedTabGroups.length > MAX_SAVED_WORKSPACES
      ) throw this.reject('invalid-schema')

      const usedWorkspaceIds = new Set<string>()
      const activeWorkspaceIds = new Set<string>()
      const usedStorageIds = new Set<string>()
      let repairedPersistedState = false
      const currentTime = Date.now()
      const mcpTabGroups: PersistedTabGroup[] = []
      for (const candidate of data.mcpTabGroups) {
        if (!isRecord(candidate)) throw this.reject('invalid-schema')
        const storageId = persistedWorkspaceStorageId(candidate.storageId)
        let navigationPolicy: BrowserWorkspaceNavigationPolicy
        let navigationAudit: BrowserWorkspaceNavigationAuditEntry[]
        try {
          navigationPolicy = normalizeWorkspaceNavigationPolicy(candidate.navigationPolicy)
          navigationAudit = persistedWorkspaceNavigationAudit(candidate.navigationAudit)
        } catch {
          throw this.reject('invalid-schema')
        }
        if (
          typeof candidate.id !== 'string'
          || !isUuidV7(candidate.id)
          || usedWorkspaceIds.has(candidate.id)
          || typeof candidate.name !== 'string'
          || candidate.name !== plainWorkspaceName(candidate.name)
          || !candidate.name
          || candidate.name.length > MAX_WORKSPACE_NAME_LENGTH
          || (candidate.agentAccess !== undefined && typeof candidate.agentAccess !== 'boolean')
          || (candidate.contextClass !== 'standard' && candidate.contextClass !== 'public-observer')
          || candidate.navigationPolicy === undefined
          || !isBrowserTabGroupColor(candidate.color)
          || typeof candidate.createdAt !== 'string'
          || typeof candidate.lastUsedAt !== 'string'
          || (candidate.activeTabId !== null && candidate.activeTabId !== undefined && typeof candidate.activeTabId !== 'string')
          || storageId === undefined
          || usedStorageIds.has(storageId)
          || (candidate.contextClass === 'public-observer' && !isPublicObserverPolicy(navigationPolicy))
        ) throw this.reject('invalid-schema')
        usedWorkspaceIds.add(candidate.id)
        activeWorkspaceIds.add(candidate.id)
        usedStorageIds.add(storageId)
        const createdAt = repairedWorkspaceTimestamp(candidate.createdAt, currentTime)
        const candidateLastUsedAt = repairedWorkspaceTimestamp(candidate.lastUsedAt, currentTime)
        const lastUsedAt = candidateLastUsedAt < createdAt ? createdAt : candidateLastUsedAt
        if (createdAt !== candidate.createdAt || lastUsedAt !== candidate.lastUsedAt) {
          repairedPersistedState = true
        }
        const origins = persistedWorkspaceOrigins(candidate.origins)
        if (candidate.origins !== undefined && JSON.stringify(candidate.origins) !== JSON.stringify(origins)) {
          repairedPersistedState = true
        }
        const description = persistedWorkspaceDescription(candidate.description)
        if (candidate.description !== undefined && candidate.description !== description) {
          repairedPersistedState = true
        }
        // A pin that is not a time is dropped, not repaired to now, which would move the workspace.
        const pinnedAt = persistedWorkspacePinnedAt(candidate.pinnedAt)
        if (candidate.pinnedAt !== undefined && candidate.pinnedAt !== pinnedAt) repairedPersistedState = true
        mcpTabGroups.push({
          id: candidate.id,
          hiddenFromSidebar: candidate.hiddenFromSidebar === true,
          deletionProtected: candidate.deletionProtected === true,
          ...(typeof candidate.agentAccess === 'boolean' ? { agentAccess: candidate.agentAccess } : {}),
          contextClass: candidate.contextClass,
          name: candidate.name,
          description,
          color: candidate.color,
          createdAt,
          lastUsedAt,
          activeTabId: typeof candidate.activeTabId === 'string' ? candidate.activeTabId : null,
          storageId,
          origins,
          navigationPolicy,
          navigationAudit,
          ...(pinnedAt ? { pinnedAt } : {})
        })
        if (JSON.stringify(candidate.navigationPolicy) !== JSON.stringify(navigationPolicy)) {
          repairedPersistedState = true
        }
      }

      const savedTabGroups: PersistedSavedTabGroup[] = []
      for (const candidate of data.savedTabGroups) {
        if (!isRecord(candidate) || !Array.isArray(candidate.tabs)) throw this.reject('invalid-schema')
        const storageId = persistedWorkspaceStorageId(candidate.storageId)
        let navigationPolicy: BrowserWorkspaceNavigationPolicy
        let navigationAudit: BrowserWorkspaceNavigationAuditEntry[]
        try {
          navigationPolicy = normalizeWorkspaceNavigationPolicy(candidate.navigationPolicy)
          navigationAudit = persistedWorkspaceNavigationAudit(candidate.navigationAudit)
        } catch {
          throw this.reject('invalid-schema')
        }
        if (
          typeof candidate.id !== 'string'
          || !isUuidV7(candidate.id)
          || usedWorkspaceIds.has(candidate.id)
          || typeof candidate.name !== 'string'
          || candidate.name !== plainWorkspaceName(candidate.name)
          || !candidate.name
          || candidate.name.length > MAX_WORKSPACE_NAME_LENGTH
          || (candidate.agentAccess !== undefined && typeof candidate.agentAccess !== 'boolean')
          || (candidate.contextClass !== 'standard' && candidate.contextClass !== 'public-observer')
          || candidate.navigationPolicy === undefined
          || !isBrowserTabGroupColor(candidate.color)
          || typeof candidate.savedAt !== 'string'
          || !storageId
          || usedStorageIds.has(storageId)
          || candidate.tabs.length > MAX_TABS
          || (candidate.contextClass === 'public-observer' && !isPublicObserverPolicy(navigationPolicy))
          || candidate.tabs.some((tab) => (
            !isRecord(tab)
            || typeof tab.title !== 'string'
            || normalizePersistedTabUrl(tab.url) === null
          ))
        ) throw this.reject('invalid-schema')
        usedWorkspaceIds.add(candidate.id)
        usedStorageIds.add(storageId)
        const savedAt = repairedWorkspaceTimestamp(candidate.savedAt, currentTime)
        if (savedAt !== candidate.savedAt) repairedPersistedState = true
        const origins = persistedWorkspaceOrigins(candidate.origins)
        if (candidate.origins !== undefined && JSON.stringify(candidate.origins) !== JSON.stringify(origins)) {
          repairedPersistedState = true
        }
        const description = persistedWorkspaceDescription(candidate.description)
        if (candidate.description !== undefined && candidate.description !== description) {
          repairedPersistedState = true
        }
        const shownTabIndex = persistedShownTabIndex(candidate.shownTabIndex, candidate.tabs.length)
        if (candidate.shownTabIndex !== undefined && shownTabIndex === undefined) repairedPersistedState = true
        savedTabGroups.push({
          id: candidate.id,
          hiddenFromSidebar: candidate.hiddenFromSidebar === true,
          deletionProtected: candidate.deletionProtected === true,
          ...(typeof candidate.agentAccess === 'boolean' ? { agentAccess: candidate.agentAccess } : {}),
          contextClass: candidate.contextClass,
          name: candidate.name,
          description,
          color: candidate.color,
          savedAt,
          storageId,
          origins,
          navigationPolicy,
          navigationAudit,
          tabs: candidate.tabs.map((tab) => {
            const originalUrl = (tab as Record<string, unknown>).url as string
            const normalizedUrl = normalizePersistedTabUrl(originalUrl)!
            const url = (isAgentWorkspaceNavigationUrl(normalizedUrl)
              && evaluateWorkspaceNavigation(navigationPolicy, normalizedUrl).allowed)
              ? normalizedUrl
              : 'about:blank'
            const title = (tab as Record<string, unknown>).title as string
            const normalizedTitle = url !== normalizedUrl
              ? UNTITLED_TAB_TITLE
              : normalizeTabTitle(sanitizedUrlFallbackTitle(title, originalUrl, url), url)
            if (url !== originalUrl) repairedPersistedState = true
            if (normalizedTitle !== title) repairedPersistedState = true
            const savedFontSize = (tab as Record<string, unknown>).defaultFontSize
            const defaultFontSize = normalizeDefaultFontSize(savedFontSize)
            if (savedFontSize !== undefined && defaultFontSize === undefined) repairedPersistedState = true
            return {
              title: normalizedTitle,
              ...(restoreTabLabel((tab as Record<string, unknown>).label) ? { label: restoreTabLabel((tab as Record<string, unknown>).label) } : {}),
              url,
              pinned: (tab as Record<string, unknown>).pinned === true,
              ...((tab as Record<string, unknown>).zoomIsolated === true ? { zoomIsolated: true as const } : {}),
              ...(defaultFontSize ? { defaultFontSize } : {}),
              ...((tab as Record<string, unknown>).muted === true ? { muted: true } : {}),
              ...((tab as Record<string, unknown>).tabAgentPaused === true ? { tabAgentPaused: true } : {}),
              ...((tab as Record<string, unknown>).humanInteractionLocked === true ? { humanInteractionLocked: true } : {})
            }
          }),
          ...(shownTabIndex !== undefined ? { shownTabIndex } : {})
        })
        if (JSON.stringify(candidate.navigationPolicy) !== JSON.stringify(navigationPolicy)) {
          repairedPersistedState = true
        }
      }

      const usedTabIds = new Set<string>()
      const tabs: PersistedTab[] = []
      for (const candidate of data.tabs) {
        const url = isRecord(candidate) ? normalizePersistedTabUrl(candidate.url) : null
        if (
          !isRecord(candidate)
          || typeof candidate.id !== 'string'
          || !isUuidV7(candidate.id)
          || usedTabIds.has(candidate.id)
          || typeof candidate.title !== 'string'
          || url === null
          || (candidate.mcpGroupId !== undefined
            && (typeof candidate.mcpGroupId !== 'string' || !activeWorkspaceIds.has(candidate.mcpGroupId)))
          || (candidate.mcpGroupId === undefined && url !== HRONAUT_HOME_URL)
        ) throw this.reject('invalid-schema')
        const owningPolicy = typeof candidate.mcpGroupId === 'string'
          ? mcpTabGroups.find((group) => group.id === candidate.mcpGroupId)?.navigationPolicy
          : undefined
        const normalizedUrl = typeof candidate.mcpGroupId === 'string'
          && (!isAgentWorkspaceNavigationUrl(url) || !owningPolicy || !evaluateWorkspaceNavigation(owningPolicy, url).allowed)
            ? 'about:blank'
            : url
        if (normalizedUrl !== candidate.url) repairedPersistedState = true
        const faviconDataUrl = persistedFaviconDataUrl(candidate.faviconDataUrl)
        if (candidate.faviconDataUrl !== undefined && faviconDataUrl === undefined) repairedPersistedState = true
        const defaultFontSize = normalizeDefaultFontSize(candidate.defaultFontSize)
        if (candidate.defaultFontSize !== undefined && defaultFontSize === undefined) repairedPersistedState = true
        const normalizedTitle = normalizedUrl !== url
          ? UNTITLED_TAB_TITLE
          : normalizeTabTitle(sanitizedUrlFallbackTitle(candidate.title, candidate.url as string, normalizedUrl), normalizedUrl)
        if (normalizedTitle !== candidate.title) repairedPersistedState = true
        const elementComments = savedElementComments(candidate.elementComments)
        usedTabIds.add(candidate.id)
        tabs.push({
          id: candidate.id,
          title: normalizedTitle,
          ...(restoreTabLabel(candidate.label) ? { label: restoreTabLabel(candidate.label) } : {}),
          url: normalizedUrl,
          pinned: candidate.pinned === true,
          muted: candidate.muted === true,
          humanInteractionLocked: candidate.humanInteractionLocked === true,
          ...(candidate.tabAgentPaused === true ? { tabAgentPaused: true } : {}),
          ...(candidate.zoomIsolated === true ? { zoomIsolated: true as const } : {}),
          ...(defaultFontSize ? { defaultFontSize } : {}),
          ...(faviconDataUrl ? { faviconDataUrl } : {}),
          ...(typeof candidate.mcpGroupId === 'string' ? { mcpGroupId: candidate.mcpGroupId } : {}),
          ...(elementComments.length ? { elementComments } : {})
        })
      }
      const activeTabId = typeof data.activeTabId === 'string' ? data.activeTabId : null
      if (activeTabId !== null && !usedTabIds.has(activeTabId)) throw this.reject('invalid-schema')
      for (const group of mcpTabGroups) {
        if (group.activeTabId && !tabs.some((tab) => tab.id === group.activeTabId && tab.mcpGroupId === group.id)) throw this.reject('invalid-schema')
      }

      const splitView = isRecord(data.splitView)
        && typeof data.splitView.firstTabId === 'string'
        && typeof data.splitView.secondTabId === 'string'
        && data.splitView.firstTabId !== data.splitView.secondTabId
        && usedTabIds.has(data.splitView.firstTabId)
        && usedTabIds.has(data.splitView.secondTabId)
        && isBrowserSplitOrientation(data.splitView.orientation)
        && typeof data.splitView.ratio === 'number'
        ? {
            firstTabId: data.splitView.firstTabId,
            secondTabId: data.splitView.secondTabId,
            orientation: data.splitView.orientation,
            ratio: normalizeSplitViewRatio(data.splitView.ratio)
          }
        : undefined
      if (data.splitView !== undefined && !splitView) throw this.reject('invalid-schema')
      const restingSplitViews = savedRestingSplitViews(data.restingSplitViews, usedTabIds, splitView)
      // A split view put aside that is left out, or a list that is not one, leaves the file too.
      if (data.restingSplitViews !== undefined
        && (!Array.isArray(data.restingSplitViews) || restingSplitViews.length !== data.restingSplitViews.length)) repairedPersistedState = true

      const workspaceIds = new Set([...mcpTabGroups, ...savedTabGroups].map(group => group.id))
      const continuityWorkspaceIds = data.continuityWorkspaceIds === undefined ? undefined
        : Array.isArray(data.continuityWorkspaceIds)
          && data.continuityWorkspaceIds.length <= MAX_ACTIVE_WORKSPACES + MAX_SAVED_WORKSPACES
          && data.continuityWorkspaceIds.every(id => typeof id === 'string' && workspaceIds.has(id))
          ? [...new Set(data.continuityWorkspaceIds as string[])]
          // Preserve recoverable profiles while failing closed on malformed guard metadata.
          : [...workspaceIds]

      const restored: PersistedBrowserState = {
        version: TAB_STATE_VERSION,
        ...(Array.isArray(data.deletedWorkspaceStorageIds) ? { deletedWorkspaceStorageIds: data.deletedWorkspaceStorageIds.filter((id): id is string => typeof id === 'string' && WORKSPACE_STORAGE_ID_PATTERN.test(id)).map(id => id.toLowerCase()) } : {}),
        ...(data.workspaceStorageCleanupBlocked === true || options.blockStorageCleanup === true ? { workspaceStorageCleanupBlocked: true } : {}),
        activeTabId,
        ...(splitView ? { splitView } : {}),
        ...(restingSplitViews.length ? { restingSplitViews } : {}),
        allTabsMuted: data.allTabsMuted === true,
        allHumanInteractionLocked: data.allHumanInteractionLocked === true,
        mcpTabGroups,
        savedTabGroups,
        ...(continuityWorkspaceIds ? { continuityWorkspaceIds } : {}),
        tabs
      }
      if (repairedPersistedState && options.persistRepairs !== false) {
        try { await this.save(restored) } catch { throw this.reject('write-failed') }
      }
      return restored
    } catch (error) {
      if (error instanceof WorkspaceMetadataError) throw error
      throw this.reject(error instanceof SyntaxError ? 'invalid-json' : 'unreadable')
    }
  }

  private reject(reason: WorkspaceMetadataError['reason']): WorkspaceMetadataError {
    this.failure ??= new WorkspaceMetadataError(reason)
    return this.failure
  }

  private assertWritable(): void {
    if (this.failure) throw this.failure
  }

  async initializeState(state: () => PersistedBrowserState): Promise<void> {
    try { await this.save(state) } catch { throw this.reject('write-failed') }
  }

  withStableSnapshot<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.saveQueue.then(operation)
    this.saveQueue = result.then(() => undefined, () => undefined)
    return result
  }

  save(state: PersistedBrowserState | (() => PersistedBrowserState), hooks?: {
    beforeCommit?: () => void
    onCommitted?: () => void
  }): Promise<void> {
    // Runtime callers defer snapshots until their queue turn. In particular, a
    // save queued during a label transaction must see its committed result.
    if (this.failure) return Promise.reject(this.failure)
    const encode = (value: PersistedBrowserState): string => `${JSON.stringify(sanitizePersistedStateUrls(value), null, 2)}\n`
    const captured = typeof state === 'function' ? undefined : encode(state)
    const operation = this.saveQueue.then(async () => {
      this.assertWritable()
      const contents = captured ?? encode((state as () => PersistedBrowserState)())
      await writeTextFileAtomically(this.path, contents, 0o600, () => {
        this.assertWritable()
        hooks?.beforeCommit?.()
        this.assertWritable()
      }, hooks?.onCommitted)
    })
    this.saveQueue = operation.catch(() => undefined)
    return operation
  }
}
