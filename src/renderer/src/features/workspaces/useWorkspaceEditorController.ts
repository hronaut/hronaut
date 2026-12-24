import { computed, ref, watch, type Ref } from 'vue'
import type {
  BrowserState,
  BrowserTabGroupColor,
  BrowserWorkspaceNavigationAuditEntry,
  BrowserWorkspaceNavigationPolicy,
  HronautApi
} from '../../../../shared/types.js'
import { MAX_ARCHIVED_WORKSPACES } from '../../../../shared/undo.js'
import { splitConfirmation, type Confirmation } from '../../../../shared/confirmation.js'
import { suggestWorkspaceName } from '../../workspace-names.js'
import { createWorkspaceOriginLoader } from './useWorkspaceOriginLoader.js'
import { friendlyUiError } from '../../composables/useAppToastController.js'

type WorkspaceEditorBrowserApi = Pick<
  HronautApi,
  | 'getState'
  | 'createWorkspace'
  | 'updateTabGroup'
  | 'updateWorkspaceNavigationPolicy'
  | 'listWorkspaceNavigationAudit'
  | 'listWorkspaceStorageOrigins'
  | 'transferWorkspaceStorage'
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
  const originOptions = ref<string[]>([])
  const selectedOrigins = ref<string[]>([])
  const storageState = ref<'idle' | 'loading' | 'saving' | 'saved' | 'warning' | 'error'>('idle')
  const storageMessage = ref('')
  const actionState = ref<'idle' | 'saving' | 'closing'>('idle')
  const navigationMode = ref<BrowserWorkspaceNavigationPolicy['mode']>('unrestricted')
  const navigationRulesText = ref('')
  const navigationAudit = ref<BrowserWorkspaceNavigationAuditEntry[]>([])
  const navigationAuditState = ref<'idle' | 'loading' | 'error'>('idle')
  const originLoader = createWorkspaceOriginLoader((id) => options.browser.listWorkspaceStorageOrigins(id))
  let suppressOriginReload = false
  let presentationGeneration = 0
  let lastSuggestedName = ''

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
  /** What the form still needs before it can be saved. */
  const missing = computed<'name' | 'websites' | null>(() => {
    if (!name.value.trim()) return 'name'
    return navigationMode.value === 'restricted' && navigationRules().length === 0 ? 'websites' : null
  })
  /** What the person can change and save here, as one text to compare with what the editor opened with. */
  const draft = computed(() => JSON.stringify([
    name.value, description.value, color.value, hiddenFromSidebar.value, deletionProtected.value, agentAccess.value,
    navigationPolicy(), mode.value === 'create' ? storageMode.value : ''
  ]))
  const openedWith = ref<string | null>(null)
  const dirty = computed(() => openedWith.value !== null && draft.value !== openedWith.value)
  const saveDisabled = computed(() => (
    dismissBlocked.value
    || missing.value !== null
    || (mode.value === 'edit' && !dirty.value)
    || (mode.value === 'create'
      && storageMode.value !== 'scratch'
      && (!validSource.value || storageState.value === 'loading' || storageState.value === 'error'))
  ))

  const transferDisabled = computed(() => dismissBlocked.value || storageState.value === 'loading' || storageState.value === 'error'
    || !validSource.value || !validTarget.value || sourceWorkspaceId.value === targetWorkspaceId.value
    || (transferMode.value === 'move' && (!sourceArchived.value || !targetArchived.value)))

  function beginPresentation(): number {
    presentationGeneration += 1
    openedWith.value = null
    originLoader.invalidate()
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

  /** Closes the editor, after asking when that loses unsaved changes. Answers whether it closed. */
  async function close(): Promise<boolean> {
    if (dismissBlocked.value) return false
    if (dirty.value) {
      const presentation = presentationGeneration
      const confirmed = await options.confirm(splitConfirmation(() => options.translate('workspaceEditor.discardConfirm')))
      if (!confirmed || !isPresentationCurrent(presentation) || dismissBlocked.value) return false
    }
    finishAndClose()
    return true
  }

  async function loadOrigins(browserState = options.state.value): Promise<void> {
    const sourceId = [...browserState.mcpTabGroups, ...browserState.savedTabGroups].find(candidate => candidate.id === sourceWorkspaceId.value)?.id
    if (!sourceId) {
      originLoader.invalidate()
      originOptions.value = []
      selectedOrigins.value = []
      storageState.value = 'idle'
      return
    }
    storageState.value = 'loading'
    storageMessage.value = ''
    const result = await originLoader.load(sourceId)
    if (result.status === 'stale') return
    if (result.status === 'ready') {
      originOptions.value = result.origins
      selectedOrigins.value = [...result.origins]
      storageState.value = 'idle'
      return
    }
    originOptions.value = []
    selectedOrigins.value = []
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
    name.value = group.name
    description.value = group.description
    color.value = group.color
    hiddenFromSidebar.value = group.hiddenFromSidebar === true
    deletionProtected.value = group.deletionProtected === true
    agentAccess.value = group.agentAccess !== false
    navigationMode.value = group.navigationPolicy.mode
    navigationRulesText.value = group.navigationPolicy.rules.join('\n')
    openedWith.value = draft.value
    navigationAudit.value = []
    navigationAuditState.value = 'loading'
    error.value = ''
    suppressOriginReload = true
    transferMode.value = 'copy'
    sourceWorkspaceId.value = next.mcpTabGroups.find(candidate => candidate.id !== id)?.id ?? ''
    targetWorkspaceId.value = id
    suppressOriginReload = false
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
    await Promise.all([loadOrigins(next), auditPromise])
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
    navigationRulesText.value = ''
    navigationAudit.value = []
    navigationAuditState.value = 'idle'
    error.value = ''
    storageMode.value = 'scratch'
    openedWith.value = draft.value
    suppressOriginReload = true
    transferMode.value = 'copy'
    sourceWorkspaceId.value = availableWorkspaces.value[0]?.id ?? ''
    targetWorkspaceId.value = ''
    suppressOriginReload = false
    storageMessage.value = ''
    await loadOrigins()
  }

  async function openTransfer(preferredSourceWorkspaceId?: string, onPresent?: () => void): Promise<void> {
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
      onPresent?.()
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
    suppressOriginReload = true
    const preferredSourceExists = availableWorkspaces.value.some(group => group.id === preferredSourceWorkspaceId)
    sourceWorkspaceId.value = preferredSourceExists ? (preferredSourceWorkspaceId ?? '') : next.savedTabGroups[0]?.id ?? availableWorkspaces.value[0]?.id ?? ''
    targetWorkspaceId.value = next.savedTabGroups.find(group => group.id !== sourceWorkspaceId.value)?.id
      ?? availableWorkspaces.value.find(group => group.id !== sourceWorkspaceId.value)?.id ?? ''
    suppressOriginReload = false
    onPresent?.()
    options.open.value = true
    await loadOrigins(next)
  }

  function transferOrigins(): string[] | undefined {
    const available = new Set(originOptions.value)
    const selected = [...new Set(selectedOrigins.value.filter((origin) => available.has(origin)))]
    return selected.length === available.size && selected.every((origin) => available.has(origin))
      ? undefined
      : selected
  }

  function navigationRules(): string[] {
    return [...new Set(navigationRulesText.value
      .split(/\r?\n/)
      .map((rule) => rule.trim())
      .filter(Boolean))]
  }

  function navigationPolicy(): BrowserWorkspaceNavigationPolicy {
    return navigationMode.value === 'restricted'
      ? { mode: 'restricted', rules: navigationRules() }
      : { mode: 'unrestricted', rules: [] }
  }

  function toggleAllOrigins(): void {
    selectedOrigins.value = selectedOrigins.value.length === originOptions.value.length
      ? []
      : [...originOptions.value]
  }

  async function save(): Promise<void> {
    if (saveDisabled.value) return
    const presentation = presentationGeneration
    const currentMode = mode.value
    const currentWorkspaceId = workspaceId.value
    actionState.value = 'saving'
    error.value = ''
    try {
      if (currentMode === 'create') {
        await options.syncState(options.browser.createWorkspace({
          name: name.value,
          description: description.value,
          color: color.value,
          storage: storageMode.value,
          ...(storageMode.value !== 'scratch' ? { origins: transferOrigins() } : {}),
          ...(storageMode.value === 'fork-workspace' ? { sourceWorkspaceId: sourceWorkspaceId.value } : {}),
          hiddenFromSidebar: hiddenFromSidebar.value,
          deletionProtected: deletionProtected.value,
          agentAccess: agentAccess.value,
          navigationPolicy: navigationPolicy()
        }))
      } else if (currentWorkspaceId) {
        const current = workspace.value
        const nextPolicy = navigationPolicy()
        const policyChanged = !current || JSON.stringify(current.navigationPolicy) !== JSON.stringify(nextPolicy)
        // Agents get access only once the rules chosen with it are saved, so rules the main process refuses, such as
        // one with a path, leave access off; the other details are saved first, so a refused name changes nothing.
        // Otherwise the details go first, so agents lose access before looser rules apply.
        const enablesAgentsWithNewRules = policyChanged && agentAccess.value && current?.agentAccess === false
        let state = await options.browser.updateTabGroup(currentWorkspaceId, {
          name: name.value,
          description: description.value,
          color: color.value,
          hiddenFromSidebar: hiddenFromSidebar.value,
          deletionProtected: deletionProtected.value,
          agentAccess: enablesAgentsWithNewRules ? false : agentAccess.value
        })
        if (!isPresentationCurrent(presentation)) return
        if (policyChanged) state = await options.browser.updateWorkspaceNavigationPolicy(currentWorkspaceId, nextPolicy)
        if (enablesAgentsWithNewRules) {
          if (!isPresentationCurrent(presentation)) return
          state = await options.browser.updateTabGroup(currentWorkspaceId, { agentAccess: true })
        }
        await options.syncState(state)
      }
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
    const currentOrigins = transferOrigins()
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
    let result: Awaited<ReturnType<WorkspaceEditorBrowserApi['transferWorkspaceStorage']>>
    try {
      result = await options.browser.transferWorkspaceStorage({
        sourceWorkspaceId: currentSource,
        targetWorkspaceId: currentTarget,
        mode: currentMode,
        origins: currentOrigins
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
        : [])
    ]
    const successMessage = transferWarnings.length > 0
      ? transferWarnings.join(' ')
      : options.translate(currentMode === 'move' ? 'workspaceEditor.moved' : 'runtimeActions.workspace.copied', {
      cookies: options.formatNumber(result.cookieCount),
      items: options.formatNumber(result.localStorageItemCount)
      })
    try {
      await options.syncState(options.browser.getState())
    } catch {
      // The storage copy is authoritative. A failed follow-up refresh must not
      // report the already-completed operation as failed.
    }
    if (!isPresentationCurrent(presentation)) return
    if (currentMode === 'move') {
      const refreshed = await originLoader.load(currentSource)
      if (!isPresentationCurrent(presentation)) return
      if (refreshed.status === 'ready') {
        originOptions.value = refreshed.origins
        selectedOrigins.value = [...refreshed.origins]
      }
    }
    storageState.value = transferWarnings.length > 0 ? 'warning' : 'saved'
    storageMessage.value = successMessage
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
    if (!suppressOriginReload && options.open.value) void loadOrigins()
  }, { flush: 'sync' })

  function dispose(): void {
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
    originOptions,
    selectedOrigins,
    storageState,
    storageMessage,
    actionState,
    navigationMode,
    navigationRulesText,
    navigationAudit,
    navigationAuditState,
    actionPending,
    dismissBlocked,
    saveDisabled,
    dirty,
    missing,
    workspace,
    openExisting,
    openNew,
    openTransfer,
    close,
    save,
    transferStorage,
    closeWorkspace,
    toggleAllOrigins,
    loadOrigins,
    dispose
  }
}
