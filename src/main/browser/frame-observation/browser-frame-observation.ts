import { getTab } from '../browser-core.js'
import type { Browser } from '../browser.js'
import { ensureDialogMonitoring } from '../website-dialogs/website-dialogs.js'
import { waitForPage } from '../page-waits/page-waits.js'
import { FrameObservationController } from './frame-observation.js'

/** How long a capture waits for a page that is still loading, as a tab just opened is. */
const PAGE_READY_WAIT_MS = 5_000

/**
 * Observes an embedded frame in the browser's active tabs through Hronaut's own DevTools session, only while no
 * other debugger use or a recording owns the page's debugger.
 */
export function createFrameObservation(browser: Browser): FrameObservationController {
  return new FrameObservationController({
    ready: async tabId => {
      const tab = getTab(browser, tabId)
      if (tab.sleeping || tab.pageLifecycleState !== 'active') return
      // A page that is still loading after this wait is refused where the capture checks its context.
      await waitForPage(browser, tabId, PAGE_READY_WAIT_MS).catch(() => undefined)
      if (!tab.webContents.isDestroyed()) await ensureDialogMonitoring(browser, tab)
    },
    resolve: tabId => {
      const tab = getTab(browser, tabId)
      if (tab.sleeping || tab.pageLifecycleState !== 'active') throw new Error('Frame observation requires an already active tab')
      return { page: tab.webContents, identity: tab, workspace: tab.mcpGroupId ? browser.mcpTabGroups.get(tab.mcpGroupId) : undefined, generation: tab.navigationGeneration, observationGeneration: tab.observationGeneration, permissionGeneration: tab.mcpGroupId ? browser.inspectionPermissions.get(browser.mcpTabGroups.get(tab.mcpGroupId)!) ?? 0 : 0 }
    },
    run: (id, operation) => browser.debuggerQueue.run(id, operation),
    requireOwner: (tabId, page) => {
      const tab = getTab(browser, tabId)
      if (tab.webContents !== page || page.isDestroyed() || !page.debugger.isAttached() || !tab.networkDebuggerEnabled
        || browser.devToolsOpening.has(page.id) || page.isDevToolsOpened() || tab.codeCoverage?.recording
        || tab.cpuProfile?.recording || tab.memoryAllocation?.recording || tab.reproRecording?.active
        || browser.videoRecorder.status(tab.id) === 'recording') throw new Error('Frame observation debugger unavailable')
    }
  })
}
