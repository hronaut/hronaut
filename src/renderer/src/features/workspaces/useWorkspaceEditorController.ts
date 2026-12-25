import { computed, ref, watch, type Ref } from 'vue'
import type {
  BrowserState,
  BrowserTabGroupColor,
  BrowserTabGroupState,
  BrowserTabGroupUpdate,
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationPolicy,
  BrowserWorkspaceSite,
  HronautApi
} from '../../../../shared/types.js'
import { MAX_ARCHIVED_WORKSPACES } from '../../../../shared/undo.js'
import { splitConfirmation, type Confirmation } from '../../../../shared/confirmation.js'
import { suggestWorkspaceName } from '../../workspace-names.js'
import { copyNavigationPolicy } from '../../../../shared/workspace-navigation-policy.js'
import { websiteRules } from './website-rules.js'
import { createWorkspaceSiteLoader } from './useWorkspaceSiteLoader.js'
import { friendlyUiError } from '../../composables/useAppToastController.js'

type WorkspaceEditorBrowserApi = Pick<
  HronautApi,
  | 'getState'
  | 'createWorkspace'
  | 'updateTabGroup'
  | 'updateWorkspaceNavigationPolicy'
  | 'listWorkspaceNavigationAudit'
  | 'listWorkspaceSites'
  | 'transferWorkspaceStorage'
  | 'onWorkspaceTransferProgress'
  | 'reload'
  | 'closeWorkspace'
>

type Translate = (key: string, parameters?: Record<string, string | number>) => string

export interface WorkspaceEditorControllerOptions {
  state: Readonly<Ref<BrowserState>>
  open: Ref<boolean>
  browser: WorkspaceEditorBrowserApi
  syncState: (next: Promise<BrowserState> | BrowserState) => Promise<void>
  translate: Translate
  formatNumber: (value: number) => string
  confirm: (question: Confirmation) => Promise<boolean>
  canPresent: () => boolean
}

type WorkspaceDetails = Required<BrowserTabGroupUpdate>

/**
 * The workspace editor. Editing saves each change as it is made, in order; creating keeps a draft until Create.
 */
export function useWorkspaceEditorController(options: WorkspaceEditorControllerOptions) {
  const mode = ref<'create' | 'edit' | 'transfer'>('edit')
  const workspaceId = ref<string | null>(null)
  const name = ref('')
  const description = ref('')
  const color = ref<BrowserTabGroupColor>('purple')
  const error = ref('')
  const storageMode = ref<'scratch' | 'fork-workspace'>('scratch')
  const sourceWorkspaceId = ref('')
  const targetWorkspaceId = ref('')
  const transferMode = ref<'copy' | 'move'>('copy')
  const hiddenFromSidebar = ref(false)
  const deletionProtected = ref(false)
  const agentAccess = ref(true)
  const siteOptions = ref<BrowserWorkspaceSite[]>([])
  const selectedSites = ref<string[]>([])
  const storageState = ref<'idle' | 'loading' | 'saving' | 'saved' | 'warning' | 'error'>('idle')
  const storageMessage = ref('')
  /** How much of the copy under way is done, from 0 to 1. */
  const transferProgress = ref(0)
  const stopTransferProgress = options.browser.onWorkspaceTransferProgress((done) => { transferProgress.value = done })
  /** The last copy made here, whose websites open tabs of the destination show as they were until they load again. */
  const lastCopy = ref<{ workspaceId: string; sites: string[] } | null>(null)
  const actionState = ref<'idle' | 'saving' | 'closing'>('idle')
  const navigationMode = ref<BrowserWorkspaceNavigationPolicy['mode']>('unrestricted')
  const websites = ref<string[]>([])
  const requestsBlocked = ref(false)
  const requestWebsites = ref<string[]>([])
  const navigationAudit = ref<BrowserWorkspaceNavigationAuditEntry[]>([])
  const navigationAuditState = ref<'idle' | 'loading' | 'error'>('idle')
  const siteLoader = createWorkspaceSiteLoader((id) => options.browser.listWorkspaceSites(id))
  let suppressSiteReload = false
  let presentationGeneration = 0
  let lastSuggestedName = ''
  /** What main keeps, by detail, so only what changed is sent and a refused change goes back to it. */
  let saved: WorkspaceDetails | null = null
  let savedPolicy: BrowserWorkspaceNavigationPolicy = { mode: 'unrestricted', rules: [] }
  /** Text main refused. It stays in its field to correct, and is not sent again until it changes. */
  const refused = new Map<'name' | 'description', string>()
  let committing: Promise<void> = Promise.resolve()
  const changesSaved = ref(false)

  const workspace = computed(() => options.state.value.mcpTabGroups.find((candidate) => candidate.id === workspaceId.value))
  const availableWorkspaces = computed(() => [
    ...options.state.value.mcpTabGroups.map(group => ({ ...group, archived: false })),
    ...options.state.value.savedTabGroups.map(group => ({ ...group, archived: true }))
  ])
  const targetWorkspaces = availableWorkspaces
  const targetArchived = computed(() => availableWorkspaces.value.find(group => group.id === targetWorkspaceId.value)?.archived === true)
  const sourceArchived = computed(() => availableWorkspaces.value.find(group => group.id === sourceWorkspaceId.value)?.archived === true)
  const validSource = computed(() => availableWorkspaces.value.some(group => group.id === sourceWorkspaceId.value))
  const validTarget = computed(() => targetWorkspaces.value.some(group => group.id === targetWorkspaceId.value))
  const actionPending = computed(() => actionState.value !== 'idle')
  const dismissBlocked = computed(() => actionPending.value || storageState.value === 'saving')
  /** Whether the list of allowed websites waits for its first one. Until then the workspace keeps its old rule. */
  const websitesMissing = computed(() => navigationMode.value === 'restricted' && websites.value.length === 0)
  /** What the person can change before creating, as one text to compare with what the editor opened with. */
  const draft = computed(() => JSON.stringify([details(), navigationPolicy(), storageMode.value]))
  const openedWith = ref<string | null>(null)
  const dirty = computed(() => openedWith.value !== null && draft.value !== openedWith.value)
  /** Whether there are websites to choose and none is chosen, so a copy would bring nothing. */
  const nothingChosen = computed(() => siteOptions.value.length > 0 && selectedSites.value.length === 0)
  const saveDisabled = computed(() => (
    dismissBlocked.value
    || !name.value.trim()
    || websitesMissing.value
    || (storageMode.value !== 'scratch'
      && (!validSource.value || nothingChosen.value || storageState.value === 'loading' || storageState.value === 'error'))
  ))

  const reloadableTabs = computed(() => {
    const copy = lastCopy.value
    if (!copy) return []
    return options.state.value.tabs.filter((tab) => {
      const url = tab.mcpGroupId === copy.workspaceId && !tab.sleeping ? URL.parse(tab.url) : null
      return url !== null && copy.sites.some((site) => url.origin === site || url.hostname === site || url.hostname.endsWith(`.${site}`))
    })
  })
  const transferDisabled = computed(() => dismissBlocked.value || nothingChosen.value || storageState.value === 'loading' || storageState.value === 'error'
    || !validSource.value || !validTarget.value || sourceWorkspaceId.value === targetWorkspaceId.value
    || (transferMode.value === 'move' && (!sourceArchived.value || !targetArchived.value)))

  function beginPresentation(): number {
    presentationGeneration += 1
    lastCopy.value = null
    openedWith.value = null
    saved = null
    refused.clear()
    changesSaved.value = false
    siteLoader.invalidate()
    actionState.value = 'idle'
    return presentationGeneration
  }

  function isPresentationCurrent(generation: number): boolean {
    return generation === presentationGeneration
  }

  function finishAndClose(): void {
    beginPresentation()
    options.open.value = false
    workspaceId.value = null
    error.value = ''
    storageState.value = 'idle'
    storageMessage.value = ''
    navigationAudit.value = []
    navigationAuditState.value = 'idle'
  }

  /**
   * Closes the editor and answers whether it closed. Text still being typed is saved first; when main refuses it, the
   * editor stays to show why, and closes the next time. A new workspace's draft is dropped only after asking.
   */
  async function close(): Promise<boolean> {
    if (dismissBlocked.value) return false
    if (saved) {
      const presentation = presentationGeneration
      if (!(await commit()) || !isPresentationCurrent(presentation) || dismissBlocked.value) return false
    }
    if (dirty.value) {
      const presentation = presentationGeneration
      const confirmed = await options.confirm(splitConfirmation(() => options.translate('workspaceEditor.discardConfirm')))
      if (!confirmed || !isPresentationCurrent(presentation) || dismissBlocked.value) return false
    }
    finishAndClose()
    return true
  }

  async function loadSites(browserState = options.state.value): Promise<void> {
    const sourceId = [...browserState.mcpTabGroups, ...browserState.savedTabGroups].find(candidate => candidate.id === sourceWorkspaceId.value)?.id
    if (!sourceId) {
      siteLoader.invalidate()
      siteOptions.value = []
      selectedSites.value = []
      storageState.value = 'idle'
      return
    }
    storageState.value = 'loading'
    storageMessage.value = ''
    const result = await siteLoader.load(sourceId)
    if (result.status === 'stale') return
    if (result.status === 'ready') {
      siteOptions.value = result.sites
      selectedSites.value = result.sites.map(({ site }) => site)
      storageState.value = 'idle'
      return
    }
    siteOptions.value = []
    selectedSites.value = []
    storageState.value = 'error'
    storageMessage.value = friendlyUiError(result.error, options.translate('runtime.toast.actionFailed'))
  }

  async function openExisting(id: string): Promise<void> {
    const presentation = beginPresentation()
    options.open.value = false
    workspaceId.value = null
    error.value = ''
    storageState.value = 'idle'
    storageMessage.value = ''
    let next: BrowserState
    try {
      next = await options.browser.getState()
      if (!isPresentationCurrent(presentation)) return
      await options.syncState(next)
    } catch (cause) {
      if (!isPresentationCurrent(presentation) || !options.canPresent()) return
      throw cause
    }
    if (!isPresentationCurrent(presentation)) return
    const group = next.mcpTabGroups.find((candidate) => candidate.id === id)
    if (!group || !options.canPresent()) return
    mode.value = 'edit'
    options.open.value = true
    workspaceId.value = id
    showSaved(group)
    navigationAudit.value = []
    navigationAuditState.value = 'loading'
    error.value = ''
    suppressSiteReload = true
    transferMode.value = 'copy'
    sourceWorkspaceId.value = (next.mcpTabGroups.find(candidate => candidate.id !== id) ?? next.savedTabGroups[0])?.id ?? ''
    targetWorkspaceId.value = id
    suppressSiteReload = false
    storageMessage.value = ''
    const auditPromise = options.browser.listWorkspaceNavigationAudit(id)
          .then((entries) => {
            if (!isPresentationCurrent(presentation)) return
            navigationAudit.value = entries
            navigationAuditState.value = 'idle'
          })
          .catch(() => {
            if (isPresentationCurrent(presentation)) navigationAuditState.value = 'error'
          })
    await Promise.all([loadSites(next), auditPromise])
  }

  async function openNew(): Promise<void> {
    if (!options.canPresent()) return
    beginPresentation()
    mode.value = 'create'
    options.open.value = true
    workspaceId.value = null
    name.value = suggestWorkspaceName([
      ...options.state.value.mcpTabGroups.map(group => group.name),
      ...options.state.value.savedTabGroups.map(group => group.name),
      lastSuggestedName
    ])
    lastSuggestedName = name.value
    color.value = 'purple'
    description.value = ''
    hiddenFromSidebar.value = false
    deletionProtected.value = false
    agentAccess.value = true
    navigationMode.value = 'unrestricted'
    websites.value = []
    requestsBlocked.value = false
    requestWebsites.value = []
    navigationAudit.value = []
    navigationAuditState.value = 'idle'
    error.value = ''
    storageMode.value = 'scratch'
    openedWith.value = draft.value
    suppressSiteReload = true
    transferMode.value = 'copy'
    sourceWorkspaceId.value = availableWorkspaces.value[0]?.id ?? ''
    targetWorkspaceId.value = ''
    suppressSiteReload = false
    storageMessage.value = ''
    await loadSites()
  }

  async function openTransfer(preferredSourceWorkspaceId?: string): Promise<void> {
    const presentation = beginPresentation()
    options.open.value = false
    let next: BrowserState
    try {
      next = await options.browser.getState()
    } catch (cause) {
      if (!isPresentationCurrent(presentation) || !options.canPresent()) return
      mode.value = 'transfer'
      workspaceId.value = null
      sourceWorkspaceId.value = ''
      targetWorkspaceId.value = ''
      storageState.value = 'error'
      storageMessage.value = ''
      error.value = friendlyUiError(cause, options.translate('runtime.toast.actionFailed'))
      options.open.value = true
      return
    }
    if (!isPresentationCurrent(presentation)) return
    await options.syncState(next)
    if (!isPresentationCurrent(presentation) || !options.canPresent()) return
    mode.value = 'transfer'
    workspaceId.value = null
    name.value = ''
    error.value = ''
    storageState.value = 'idle'
    storageMessage.value = ''
    transferMode.value = 'copy'
    suppressSiteReload = true
    const preferredSourceExists = availableWorkspaces.value.some(group => group.id === preferredSourceWorkspaceId)
    sourceWorkspaceId.value = preferredSourceExists ? (preferredSourceWorkspaceId ?? '') : next.savedTabGroups[0]?.id ?? availableWorkspaces.value[0]?.id ?? ''
    targetWorkspaceId.value = next.savedTabGroups.find(group => group.id !== sourceWorkspaceId.value)?.id
      ?? availableWorkspaces.value.find(group => group.id !== sourceWorkspaceId.value)?.id ?? ''
    suppressSiteReload = false
    options.open.value = true
    await loadSites(next)
  }

  /** The websites to copy, or none named when all are chosen, which brings every cookie of the source too. */
  function chosenSites(): { sites?: string[] } {
    const chosen = siteOptions.value.map(({ site }) => site).filter((site) => selectedSites.value.includes(site))
    return chosen.length === siteOptions.value.length ? {} : { sites: chosen }
  }

  function navigationPolicy(): BrowserWorkspaceNavigationPolicy {
    return navigationMode.value === 'restricted'
      ? { mode: 'restricted', rules: [...websites.value], ...(requestsBlocked.value ? { requests: [...requestWebsites.value] } : {}) }
      : { mode: 'unrestricted', rules: [] }
  }

  function details(): WorkspaceDetails {
    return {
      name: name.value,
      description: description.value,
      color: color.value,
      hiddenFromSidebar: hiddenFromSidebar.value,
      deletionProtected: deletionProtected.value,
      agentAccess: agentAccess.value
    }
  }

  function showDetails(next: WorkspaceDetails): void {
    name.value = next.name
    description.value = next.description
    color.value = next.color
    hiddenFromSidebar.value = next.hiddenFromSidebar
    deletionProtected.value = next.deletionProtected
    agentAccess.value = next.agentAccess
  }

  /** Shows a saved policy. A list of allowed requests turned off just now can stay, so turning it on again brings it back. */
  function showPolicy(policy: BrowserWorkspaceNavigationPolicy, keepRequestWebsites = false): void {
    navigationMode.value = policy.mode
    websites.value = [...policy.rules]
    requestsBlocked.value = policy.requests !== undefined
    if (policy.requests || !keepRequestWebsites) requestWebsites.value = [...policy.requests ?? []]
  }

  function showSaved(group: BrowserTabGroupState): void {
    saved = {
      name: group.name,
      description: group.description,
      color: group.color,
      hiddenFromSidebar: group.hiddenFromSidebar === true,
      deletionProtected: group.deletionProtected === true,
      agentAccess: group.agentAccess !== false
    }
    savedPolicy = copyNavigationPolicy(group.navigationPolicy)
    showDetails(saved)
    showPolicy(savedPolicy)
  }

  /** Saves what changed in the open workspace, after the changes before it. Answers whether main took all of it. */
  async function commit(): Promise<boolean> {
    const presentation = presentationGeneration
    let accepted = true
    committing = committing.then(async () => {
      if (isPresentationCurrent(presentation)) accepted = await commitChanges(presentation)
    })
    await committing
    return accepted
  }

  async function commitChanges(presentation: number): Promise<boolean> {
    const id = workspaceId.value
    const kept = saved
    if (!id || !kept) return true
    if (!name.value.trim()) name.value = kept.name
    const wanted = details()
    let accepted = true
    // Each detail goes on its own, so a refused name does not take a switch back with it.
    for (const key of Object.keys(wanted) as (keyof WorkspaceDetails)[]) {
      if (wanted[key] === kept[key]) {
        if (key === 'name' || key === 'description') refused.delete(key)
        continue
      }
      if ((key === 'name' || key === 'description') && refused.get(key) === wanted[key]) continue
      const taken = await send(presentation, () => options.browser.updateTabGroup(id, { [key]: wanted[key] }))
      if (!isPresentationCurrent(presentation)) return false
      if (taken) {
        const now = taken.mcpTabGroups.find(group => group.id === id)
        // Main trims a name; the field shows what it kept, unless it changed again meanwhile.
        if (key === 'name' && now && name.value === wanted.name) name.value = now.name
        Object.assign(kept, { [key]: key === 'name' && now ? now.name : wanted[key] })
        if (key === 'name' || key === 'description') refused.delete(key)
        continue
      }
      accepted = false
      if (key === 'name' || key === 'description') refused.set(key, wanted[key])
      else if (details()[key] === wanted[key]) showDetails({ ...details(), [key]: kept[key] })
    }
    if (websitesMissing.value) return accepted
    const policy = navigationPolicy()
    if (JSON.stringify(policy) === JSON.stringify(savedPolicy)) return accepted
    const taken = await send(presentation, () => options.browser.updateWorkspaceNavigationPolicy(id, policy))
    if (!isPresentationCurrent(presentation)) return false
    const changedMeanwhile = JSON.stringify(navigationPolicy()) !== JSON.stringify(policy)
    if (taken) {
      const now = taken.mcpTabGroups.find(group => group.id === id)?.navigationPolicy ?? policy
      savedPolicy = copyNavigationPolicy(now)
      // The list stays in the editor while any website can open, so choosing it again brings it back.
      if (!changedMeanwhile && now.mode === 'restricted') showPolicy(savedPolicy, true)
      return accepted
    }
    if (!changedMeanwhile) showPolicy(savedPolicy)
    return false
  }

  async function send(presentation: number, change: () => Promise<BrowserState>): Promise<BrowserState | null> {
    changesSaved.value = false
    error.value = ''
    try {
      const state = await change()
      await options.syncState(state)
      if (isPresentationCurrent(presentation)) changesSaved.value = true
      return state
    } catch (cause) {
      if (isPresentationCurrent(presentation)) error.value = friendlyUiError(cause, options.translate('runtime.toast.actionFailed'))
      return null
    }
  }

  /** Limits the workspace to a list. It starts with the websites its tabs show, so choosing it closes none of them. */
  function limitWebsites(): void {
    const shown = options.state.value.tabs
      .filter(tab => tab.mcpGroupId === workspaceId.value && /^https?:/i.test(tab.url))
      .map(tab => URL.parse(tab.url)?.origin ?? '')
      .filter(Boolean)
    websites.value = [...new Set([...websites.value, ...(workspaceId.value ? shown : [])])]
    navigationMode.value = 'restricted'
  }

  function addWebsites(text: string): void {
    websites.value = [...new Set([...websites.value, ...websiteRules(text)])]
  }

  function removeWebsite(website: string): void {
    websites.value = websites.value.filter(candidate => candidate !== website)
  }

  function blockRequests(blocked: boolean): void {
    requestsBlocked.value = blocked
  }

  function addRequestWebsites(text: string): void {
    requestWebsites.value = [...new Set([...requestWebsites.value, ...websiteRules(text)])]
  }

  function removeRequestWebsite(website: string): void {
    requestWebsites.value = requestWebsites.value.filter(candidate => candidate !== website)
  }

  async function create(): Promise<void> {
    if (mode.value !== 'create' || saveDisabled.value) return
    const presentation = presentationGeneration
    actionState.value = 'saving'
    transferProgress.value = 0
    error.value = ''
    try {
      await options.syncState(options.browser.createWorkspace({
        ...details(),
        storage: storageMode.value,
        ...(storageMode.value === 'fork-workspace' ? { ...chosenSites(), sourceWorkspaceId: sourceWorkspaceId.value } : {}),
        navigationPolicy: navigationPolicy()
      }))
      if (!isPresentationCurrent(presentation)) return
      finishAndClose()
    } catch (cause) {
      if (!isPresentationCurrent(presentation)) return
      error.value = friendlyUiError(cause, options.translate('runtime.toast.actionFailed'))
      actionState.value = 'idle'
    }
  }

  async function transferStorage(): Promise<void> {
    if ((mode.value !== 'transfer' && !workspaceId.value) || transferDisabled.value) return
    const presentation = presentationGeneration
    const currentSource = sourceWorkspaceId.value
    const currentTarget = targetWorkspaceId.value
    const currentMode = transferMode.value
    const currentSites = chosenSites()
    if (currentMode === 'move') {
      const confirmed = await options.confirm(splitConfirmation((parameters) => options.translate('workspaceEditor.moveConfirm', parameters), {
        source: availableWorkspaces.value.find(group => group.id === currentSource)!.name,
        target: availableWorkspaces.value.find(group => group.id === currentTarget)!.name
      }))
      // The editor can close, or another transfer start, while the question waits.
      if (!confirmed || !isPresentationCurrent(presentation) || storageState.value === 'saving') return
    }
    storageState.value = 'saving'
    storageMessage.value = ''
    transferProgress.value = 0
    lastCopy.value = null
    let result: Awaited<ReturnType<WorkspaceEditorBrowserApi['transferWorkspaceStorage']>>
    try {
      result = await options.browser.transferWorkspaceStorage({
        sourceWorkspaceId: currentSource,
        targetWorkspaceId: currentTarget,
        mode: currentMode,
        ...currentSites
      })
    } catch (cause) {
      if (!isPresentationCurrent(presentation)) return
      storageState.value = 'error'
      storageMessage.value = friendlyUiError(cause, options.translate('runtime.toast.actionFailed'))
      return
    }
    if (!isPresentationCurrent(presentation)) return
    const omittedPartitionedCookieCount = result.omittedPartitionedCookieCount ?? 0
    const transferWarnings = [
      ...(omittedPartitionedCookieCount > 0
        ? [options.translate('workspaceEditor.partitionedCookiesOmitted', {
            count: options.formatNumber(omittedPartitionedCookieCount)
          })]
        : []),
      ...(result.cleanupStatus === 'incomplete'
        ? [options.translate('workspaceEditor.moveIncomplete')]
        : []),
      ...(result.incompleteSites.length > 0
        ? [options.translate('workspaceEditor.dataSkipped', { sites: result.incompleteSites.join(', ') })]
        : [])
    ]
    const nothing = result.sites.length === 0
    const done = nothing
      ? options.translate('workspaceEditor.copiedNothing')
      : options.translate(currentMode === 'move' ? 'workspaceEditor.movedWebsites' : 'workspaceEditor.copiedWebsites', {
          count: options.formatNumber(result.sites.length)
        })
    try {
      await options.syncState(options.browser.getState())
    } catch {
      // The storage copy is authoritative. A failed follow-up refresh must not
      // report the already-completed operation as failed.
    }
    if (!isPresentationCurrent(presentation)) return
    if (currentMode === 'move') {
      const refreshed = await siteLoader.load(currentSource)
      if (!isPresentationCurrent(presentation)) return
      if (refreshed.status === 'ready') {
        siteOptions.value = refreshed.sites
        selectedSites.value = refreshed.sites.map(({ site }) => site)
      }
    }
    storageState.value = transferWarnings.length > 0 ? 'warning' : nothing ? 'idle' : 'saved'
    storageMessage.value = transferWarnings.length > 0 ? transferWarnings.join(' ') : done
    if (currentMode === 'copy') lastCopy.value = { workspaceId: currentTarget, sites: result.sites }
  }

  /** Loads the destination's open tabs of the copied websites again, so they show the sign-ins they now have. */
  async function reloadTabs(): Promise<void> {
    const presentation = presentationGeneration
    const tabs = reloadableTabs.value.map(tab => tab.id)
    lastCopy.value = null
    try {
      for (const id of tabs) await options.syncState(options.browser.reload(id))
    } catch (cause) {
      if (isPresentationCurrent(presentation)) error.value = friendlyUiError(cause, options.translate('runtime.toast.actionFailed'))
    }
  }

  async function closeWorkspace(): Promise<void> {
    const current = workspace.value
    // The global lock blocks human page input, not trusted Hronaut controls, as
    // with Home's Clear, which never required unlocking. Closing asks nothing:
    // Undo brings the workspace back until its toast closes. Undo keeps it in the
    // archive meanwhile, so with the archive full it asks first and closes for good.
    if (!current || current.deletionProtected || actionPending.value || storageState.value === 'saving') return
    const undoable = options.state.value.savedTabGroups.length < MAX_ARCHIVED_WORKSPACES
    const presentation = presentationGeneration
    if (!undoable) {
      const confirmed = await options.confirm(splitConfirmation((parameters) => options.translate('runtimeActions.workspace.closeConfirm', parameters), { name: current.name }))
      // It closes only the workspace the person was asked about, still open in this editor and still unprotected.
      if (!confirmed || !isPresentationCurrent(presentation) || dismissBlocked.value) return
      if (workspace.value?.id !== current.id || workspace.value.deletionProtected) return
    }
    actionState.value = 'closing'
    error.value = ''
    try {
      await options.syncState(undoable ? options.browser.closeWorkspace(current.id, { undoable: true }) : options.browser.closeWorkspace(current.id))
      if (!isPresentationCurrent(presentation)) return
      finishAndClose()
    } catch (cause) {
      if (!isPresentationCurrent(presentation)) return
      error.value = friendlyUiError(cause, options.translate('runtime.toast.actionFailed'))
      actionState.value = 'idle'
    }
  }

  watch(sourceWorkspaceId, () => {
    if (!suppressSiteReload && options.open.value) void loadSites()
  }, { flush: 'sync' })

  function dispose(): void {
    stopTransferProgress()
    beginPresentation()
  }

  return {
    mode,
    workspaceId,
    name,
    description,
    color,
    error,
    storageMode,
    sourceWorkspaceId,
    targetWorkspaceId,
    transferMode,
    agentAccess,
    hiddenFromSidebar,
    deletionProtected,
    availableWorkspaces,
    targetWorkspaces,
    sourceArchived,
    targetArchived,
    transferDisabled,
    siteOptions,
    selectedSites,
    storageState,
    storageMessage,
    transferProgress,
    reloadableTabs,
    actionState,
    navigationMode,
    websites,
    requestsBlocked,
    requestWebsites,
    websitesMissing,
    changesSaved,
    navigationAudit,
    navigationAuditState,
    actionPending,
    dismissBlocked,
    saveDisabled,
    workspace,
    openExisting,
    openNew,
    openTransfer,
    close,
    create,
    commit,
    limitWebsites,
    addWebsites,
    removeWebsite,
    blockRequests,
    addRequestWebsites,
    removeRequestWebsite,
    transferStorage,
    reloadTabs,
    closeWorkspace,
    loadSites,
    dispose
  }
}
