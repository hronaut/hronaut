import { promptWorkspaceName } from './browser-session.js'
import { listMcpTabGroups } from './browser/mcp-tab-groups/mcp-tab-groups.js'
import type { BrowserOptions } from './browser/browser.js'
import type { createSettingsRuntime } from './settings/settings-runtime.js'
import type { TabRuntimeState } from './tab-runtime-startup.js'
import type { createTrustedDialogs } from './trusted-dialogs/trusted-dialogs.js'
import type { MainWindowRefs } from './windows/main-window.js'

/** What a page or its website asks the person through one of Hronaut's own dialogs over the shell. */
type BrowserQuestions = Required<Pick<BrowserOptions, 'confirmBeforeUnloadClose' | 'confirmBeforeUnloadLeave' | 'confirmOpenAppLink'
  | 'askToSignIn' | 'confirmCertificateException' | 'onCoveredPageKeyboard'>>

interface BrowserQuestionsHost {
  trustedDialogs: ReturnType<typeof createTrustedDialogs>
  tabRuntime: TabRuntimeState
  mainWindowRefs: MainWindowRefs
  text: ReturnType<typeof createSettingsRuntime>['text']
}

export function createBrowserQuestions({ trustedDialogs, tabRuntime, mainWindowRefs, text }: BrowserQuestionsHost): BrowserQuestions {
  return {
    confirmBeforeUnloadClose: async () => {
      const { response } = await trustedDialogs.show({
        type: 'warning',
        title: text('native.dialog.closeTabTitle'),
        message: text('native.dialog.closeTabMessage'),
        detail: text('native.dialog.closeTabDetail'),
        buttons: [text('native.dialog.keepEditing'), text('native.dialog.discardChanges')],
        defaultId: 0, cancelId: 0, primaryId: 1, noLink: true,
        variant: { kind: 'message', topic: 'unsaved-changes' }
      })
      return response === 1
    },
    confirmBeforeUnloadLeave: async (question) => {
      const { response } = await trustedDialogs.show({
        type: 'warning',
        title: text(`native.dialog.${question}PageTitle`),
        message: text(`native.dialog.${question}PageMessage`),
        detail: text(`native.dialog.${question}PageDetail`),
        buttons: [text('native.dialog.keepEditing'), text(`native.dialog.${question}Page`)],
        defaultId: 0, cancelId: 0, primaryId: 1, noLink: true,
        variant: { kind: 'message', topic: 'unsaved-changes' }
      })
      return response === 1
    },
    // Cancel takes the focus and Enter, so a key held from the address bar opens no app.
    confirmOpenAppLink: async (scheme) => (await trustedDialogs.show({
      type: 'question', title: text('native.dialog.openAppTitle'), message: text('native.dialog.openAppMessage', { scheme }),
      detail: text('native.dialog.openAppDetail'), buttons: [text('native.dialog.cancel'), text('native.dialog.openApp')],
      defaultId: 0, cancelId: 0, primaryId: 1, noLink: true, variant: { kind: 'message' }
    })).response === 1,
    askToSignIn: async ({ origin, secure, workspaceId, signal }) => {
      // The sign-in holds for the tab's workspace, which may not be the one shown, such as one an agent works in.
      const workspaceName = workspaceId && tabRuntime.tabs
        ? promptWorkspaceName(workspaceId, [...listMcpTabGroups(tabRuntime.tabs), ...tabRuntime.tabs.listSavedTabGroups()])
        : undefined
      const { response, credentials, unanswered } = await trustedDialogs.show({
        variant: { kind: 'http-auth', origin, secure, ...(workspaceName ? { workspaceName } : {}) },
        signal,
        type: 'question',
        title: text('trustedDialogs.httpAuth.eyebrow'),
        message: text('trustedDialogs.httpAuth.headline', { origin }),
        ...(secure ? {} : { detail: text('trustedDialogs.httpAuth.notPrivate') }),
        buttons: [text('native.dialog.cancel'), text('trustedDialogs.httpAuth.signIn')],
        // Escape cancels; the dialog puts the focus in Username, and Sign in is the main action.
        defaultId: 0,
        cancelId: 0,
        primaryId: 1
      })
      if (unanswered) return null
      return response === 1 && credentials ? credentials : 'cancelled'
    },
    confirmCertificateException: async ({ host, error, workspaceId, signal }) => {
      const workspaceName = workspaceId && tabRuntime.tabs
        ? promptWorkspaceName(workspaceId, [...listMcpTabGroups(tabRuntime.tabs), ...tabRuntime.tabs.listSavedTabGroups()])
        : undefined
      const { response } = await trustedDialogs.show({
        variant: { kind: 'certificate', host, error, ...(workspaceName ? { workspaceName } : {}) },
        signal,
        type: 'warning',
        title: text('trustedDialogs.certificate.eyebrow'),
        message: text('trustedDialogs.certificate.headline', { host }),
        detail: text('trustedDialogs.certificate.risk'),
        // Back to safety is the safe answer Escape and Enter give; Proceed is never drawn as the main action.
        buttons: [text('trustedDialogs.certificate.back'), text('trustedDialogs.certificate.proceed')],
        defaultId: 0,
        cancelId: 0
      })
      return response === 1
    },
    onCoveredPageKeyboard: (page) => {
      if (mainWindowRefs.window) trustedDialogs.noteKeyboardPage(mainWindowRefs.window, page)
    }
  }
}
