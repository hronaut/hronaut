import { computed, type Ref } from 'vue'
import type { BrowserTabState } from '../../../shared/types.js'
import { friendlyUiError, type AppToastOptions, type AppToastTone } from './useAppToastController.js'
import {
  useDiagnosticsController,
  type DiagnosticsControllerOptions
} from '../features/diagnostics/useDiagnosticsController.js'
import { commentSubjectName } from '../features/element-comments/comment-subject.js'
import { useElementComments, type ElementCommentsOptions } from '../features/element-comments/useElementComments.js'
import {
  usePageCaptureController,
  type PageCaptureControllerOptions
} from '../features/page-tools/usePageCaptureController.js'
import {
  usePageExportController,
  type PageExportControllerOptions
} from '../features/page-tools/usePageExportController.js'
import {
  usePageToolsPresentationController,
  type PageToolsPresentationControllerOptions
} from '../features/page-tools/usePageToolsPresentationController.js'

export interface AppPageToolsFeatureControllerOptions {
  activeTab: Readonly<Ref<BrowserTabState | undefined>>
  tabs: Readonly<Ref<readonly BrowserTabState[]>>
  browser: PageCaptureControllerOptions['browser']
    & PageExportControllerOptions['browser']
    & DiagnosticsControllerOptions['browser']
    & ElementCommentsOptions['browser']
  emulation: PageToolsPresentationControllerOptions['emulation']
  environmentState: PageToolsPresentationControllerOptions['environmentState']
  environmentOverrideCount: PageToolsPresentationControllerOptions['environmentOverrideCount']
  copyText: DiagnosticsControllerOptions['copyText']
  closeTransientPanels: DiagnosticsControllerOptions['closeTransientPanels']
  keepsSeparatePanelOpen: DiagnosticsControllerOptions['keepsSeparatePanelOpen']
  translate: PageToolsPresentationControllerOptions['translate']
  formatNumber: PageToolsPresentationControllerOptions['formatNumber']
  formatPercent: PageToolsPresentationControllerOptions['formatPercent']
  formatBytes: PageToolsPresentationControllerOptions['formatBytes']
  showToast: (tone: AppToastTone, title: string, message: string, options?: AppToastOptions) => void
}

export function useAppPageToolsFeatureController(options: AppPageToolsFeatureControllerOptions) {
  const pageCaptureController = usePageCaptureController({
    activeTab: options.activeTab,
    browser: options.browser,
    onElementCopied: (mode) => options.showToast(
      'success',
      options.translate(mode === 'screenshot' ? 'runtime.toast.elementScreenshotCopied' : 'runtime.toast.elementCopied'),
      options.translate(mode === 'screenshot' ? 'runtime.capture.pastePng' : 'runtime.capture.safeContext')
    ),
    onCommentTargetPicked: () => elementCommentsController.open(),
    onElementFailed: (mode, error) => options.showToast(
      'error',
      options.translate(mode === 'screenshot' ? 'runtime.toast.elementScreenshotFailed' : 'runtime.toast.elementFailed'),
      friendlyUiError(
        error,
        options.translate(mode === 'screenshot'
          ? 'runtime.toast.elementScreenshotDescription'
          : 'runtime.toast.elementDescription')
      )
    ),
    onCaptureCopied: (mode) => options.showToast(
      'success',
      options.translate(mode === 'area'
        ? 'runtime.toast.areaCopied'
        : mode === 'full-page'
          ? 'runtime.toast.fullCopied'
          : 'runtime.toast.viewportCopied'),
      options.translate('runtime.capture.pastePng')
    ),
    onCaptureFailed: (mode, error) => {
      const captureName = mode === 'area'
        ? ''
        : options.translate(mode === 'full-page'
          ? 'runtimeActions.capture.fullPage'
          : 'runtimeActions.capture.viewport')
      const message = friendlyUiError(
        error,
        mode === 'area'
          ? options.translate('runtimeActions.capture.areaFallback')
          : options.translate('runtimeActions.capture.pageFallback', { area: captureName })
      )
      options.showToast('error', options.translate('runtime.capture.screenshotFailed'), message)
      return mode === 'area'
        ? options.translate('runtimeActions.capture.areaCopyFailed', { error: message })
        : options.translate('runtimeActions.capture.pageCopyFailed', { area: captureName, error: message })
    }
  })
  const elementCommentsController = useElementComments({
    activeTab: options.activeTab,
    tabs: options.tabs,
    browser: options.browser,
    picking: computed(() => pageCaptureController.elementMode.value === 'comment' && pageCaptureController.elementState.value === 'picking'),
    togglePicker: () => pageCaptureController.toggleElementPicker('comment'),
    closeTransientPanels: options.closeTransientPanels,
    keepsSeparatePanelOpen: options.keepsSeparatePanelOpen,
    reportFailure: (error) => options.showToast(
      'error',
      options.translate('elementComments.failed'),
      friendlyUiError(error, options.translate('elementComments.failed'))
    ),
    onAgentAnswered: (tab, comment) => options.showToast(
      'info',
      options.translate(comment.resolved ? 'elementComments.agentResolved' : 'elementComments.answered'),
      [commentSubjectName(comment, options.translate), comment.messages.filter(message => message.from === 'agent').at(-1)?.text]
        .filter(Boolean).join(': '),
      {
        duration: 8_000,
        // Another tab's comments are opened from that tab, which the person has not asked to leave this one for.
        ...(tab.id === options.activeTab.value?.id
          ? { action: { label: options.translate('elementComments.showAnswer'), run: () => elementCommentsController.open() } } : {})
      }
    ),
    stylesDraft: () => options.translate('elementComments.stylesDraft'),
    onStylesChanged: () => options.showToast(
      'info',
      options.translate('elementComments.stylesFound'),
      options.translate('elementComments.stylesFoundDescription'),
      { duration: 12_000, action: { label: options.translate('elementComments.showAnswer'), run: () => elementCommentsController.open() } }
    )
  })
  const pageExportController = usePageExportController({
    activeTab: options.activeTab,
    browser: options.browser,
    snapshotCopied: (result) => options.showToast(
      'success',
      options.translate('runtimeActions.pageSnapshot.copied'),
      options.translate('runtimeActions.pageSnapshot.ready', {
        count: options.formatNumber(result.characters),
        limit: options.translate(result.truncated
          ? 'runtimeActions.pageSnapshot.bounded'
          : 'runtimeActions.pageSnapshot.period')
      })
    ),
    snapshotFailed: (error) => options.showToast(
      'error',
      options.translate('runtime.toast.pageSnapshotFailed'),
      friendlyUiError(error, options.translate('runtime.toast.pageSnapshotDescription'))
    ),
    pdfSaved: (result) => options.showToast(
      'success',
      options.translate('shell.pageTools.savePdf'),
      options.translate('runtime.pdf.saved', { path: result.path })
    ),
    pdfFailed: (error) => options.showToast(
      'error',
      options.translate('runtime.pdf.failed'),
      friendlyUiError(error, options.translate('runtime.pdf.failed'))
    )
  })
  const diagnosticsController = useDiagnosticsController({
    activeTab: options.activeTab,
    browser: options.browser,
    translate: (message, parameters) => options.translate(message, parameters ?? {}),
    copyText: options.copyText,
    closeTransientPanels: options.closeTransientPanels,
    keepsSeparatePanelOpen: options.keepsSeparatePanelOpen
  })
  const pageToolsPresentationController = usePageToolsPresentationController({
    activeTab: options.activeTab,
    emulation: options.emulation,
    environmentState: options.environmentState,
    environmentOverrideCount: options.environmentOverrideCount,
    diagnostics: diagnosticsController,
    capture: pageCaptureController,
    pageExport: pageExportController,
    translate: options.translate,
    formatNumber: options.formatNumber,
    formatPercent: options.formatPercent,
    formatBytes: options.formatBytes
  })
  let captureAndExportDisposed = false
  let diagnosticsDisposed = false

  function disposeCaptureAndExport(): void {
    if (captureAndExportDisposed) return
    captureAndExportDisposed = true
    elementCommentsController.dispose()
    pageCaptureController.dispose()
    pageExportController.dispose()
  }

  function disposeDiagnostics(): void {
    if (diagnosticsDisposed) return
    diagnosticsDisposed = true
    diagnosticsController.dispose()
  }

  function dispose(): void {
    disposeCaptureAndExport()
    disposeDiagnostics()
  }

  return {
    pageCaptureController,
    pageExportController,
    elementCommentsController,
    diagnosticsController,
    pageToolsPresentationController,
    elementPickerState: pageCaptureController.elementState,
    elementPickerMode: pageCaptureController.elementMode,
    areaCaptureState: pageCaptureController.captureState,
    toggleElementPicker: pageCaptureController.toggleElementPicker,
    cancelActiveElementPicker: pageCaptureController.cancelElementPicker,
    toggleAreaCapture: pageCaptureController.toggleAreaCapture,
    capturePageScreenshot: pageCaptureController.capturePage,
    pageSnapshotState: pageExportController.snapshotState,
    pdfExportState: pageExportController.pdfState,
    copyPageSnapshot: pageExportController.copySnapshot,
    saveActivePdf: pageExportController.savePdf,
    accessibilityPanelOpen: diagnosticsController.accessibilityPanelOpen,
    qualityAuditPanelOpen: diagnosticsController.qualityAuditPanelOpen,
    performancePanelOpen: diagnosticsController.performancePanelOpen,
    designOverviewPanelOpen: diagnosticsController.designOverviewPanelOpen,
    pageMetadataPanelOpen: diagnosticsController.pageMetadataPanelOpen,
    securityPanelOpen: diagnosticsController.securityPanelOpen,
    coveragePanelOpen: diagnosticsController.coveragePanelOpen,
    cpuProfilePanelOpen: diagnosticsController.cpuProfilePanelOpen,
    memoryPanelOpen: diagnosticsController.memoryPanelOpen,
    debugReportPanelOpen: diagnosticsController.debugReportPanelOpen,
    reproPanelOpen: diagnosticsController.reproPanelOpen,
    elementCommentsPanelOpen: elementCommentsController.panelOpen,
    domChangesPanelOpen: diagnosticsController.domChangesPanelOpen,
    visualComparePanelOpen: diagnosticsController.visualComparePanelOpen,
    inspectorIssuesOpen: diagnosticsController.inspectorIssuesOpen,
    togglePerformanceReport: diagnosticsController.togglePerformanceReport,
    toggleDesignOverview: diagnosticsController.toggleDesignOverview,
    togglePageMetadata: diagnosticsController.togglePageMetadata,
    toggleSecurityReport: diagnosticsController.toggleSecurityReport,
    toggleCodeCoverage: diagnosticsController.toggleCodeCoverage,
    toggleCpuProfile: diagnosticsController.toggleCpuProfile,
    toggleMemoryReport: diagnosticsController.toggleMemoryReport,
    toggleDebugReport: diagnosticsController.toggleDebugReport,
    toggleReproRecorder: diagnosticsController.toggleReproRecorder,
    toggleElementComments: elementCommentsController.toggle,
    toggleDomChanges: diagnosticsController.toggleDomChanges,
    toggleVisualCompare: diagnosticsController.toggleVisualCompare,
    toggleInspectorIssues: diagnosticsController.toggleInspectorIssues,
    toggleAccessibilityAudit: diagnosticsController.toggleAccessibilityAudit,
    toggleQualityAudit: diagnosticsController.toggleQualityAudit,
    pageToolsLabels: pageToolsPresentationController.labels,
    activeNetworkRouteCount: pageToolsPresentationController.activeNetworkRouteCount,
    networkConditionsUnconfirmed: pageToolsPresentationController.networkConditionsUnconfirmed,
    activeInspectorIssueCount: pageToolsPresentationController.activeInspectorIssueCount,
    debugReportSignalCount: pageToolsPresentationController.debugReportSignalCount,
    elementPickerLabel: pageToolsPresentationController.elementPickerLabel,
    elementPickerTitle: pageToolsPresentationController.elementPickerTitle,
    areaCaptureLabel: pageToolsPresentationController.areaCaptureLabel,
    disposeCaptureAndExport,
    disposeDiagnostics,
    dispose
  }
}

export type AppPageToolsFeatureController = ReturnType<typeof useAppPageToolsFeatureController>
