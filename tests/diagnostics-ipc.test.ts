import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import { expect, it, vi } from 'vitest'
import { registerDiagnosticsIpc } from '../src/main/diagnostics-ipc.js'
import { checkedIpc } from './helpers/checked-ipc.js'

// The handlers call the visual diff and video preview with the browser; they run on the fake browser's stubs.
vi.mock('../src/main/browser/visual-compare/visual-compare.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/visual-compare/visual-compare.js')>(),
  visualDiff: (browser: { visualDiff: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.visualDiff(...args),
  visualCompare: (browser: { visualCompare: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.visualCompare(...args)
}))
vi.mock('../src/main/browser/video-recording/video-recording.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/video-recording/video-recording.js')>(),
  videoPreview: (browser: { videoPreview: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.videoPreview(...args),
  videoRecording: (browser: { videoRecording: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.videoRecording(...args)
}))
// The fake browser below stubs the functions the code under test calls; these reach its stubs.
vi.mock('../src/main/browser/page-audits/accessibility-audit.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-audits/accessibility-audit.js')>(),
  accessibilityAudit: (browser: { accessibilityAudit: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.accessibilityAudit(...args)
}))
vi.mock('../src/main/browser/debug-report/debug-report.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/debug-report/debug-report.js')>(),
  debugReport: (browser: { debugReport: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.debugReport(...args),
  setDiagnosticLogPreservation: (browser: { setDiagnosticLogPreservation: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.setDiagnosticLogPreservation(...args)
}))
vi.mock('../src/main/browser/page-audits/design-overview.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-audits/design-overview.js')>(),
  designOverview: (browser: { designOverview: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.designOverview(...args)
}))
vi.mock('../src/main/browser/inspector-issues/inspector-issues.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/inspector-issues/inspector-issues.js')>(),
  inspectorIssues: (browser: { inspectorIssues: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.inspectorIssues(...args)
}))
vi.mock('../src/main/browser/page-audits/performance-report.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-audits/performance-report.js')>(),
  performanceReport: (browser: { performanceReport: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.performanceReport(...args)
}))
vi.mock('../src/main/browser/page-audits/quality-audit.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-audits/quality-audit.js')>(),
  qualityAudit: (browser: { qualityAudit: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.qualityAudit(...args)
}))
vi.mock('../src/main/browser/page-audits/security-report.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/page-audits/security-report.js')>(),
  securityReport: (browser: { securityReport: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.securityReport(...args)
}))
vi.mock('../src/main/browser/browser-state/browser-state.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/browser-state/browser-state.js')>(),
  browserState: (browser: { getState: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.getState(...args)
}))
vi.mock('../src/main/browser/repro-recorder/browser-repro-recorder.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/repro-recorder/browser-repro-recorder.js')>(),
  reproRecording: (browser: { reproRecording: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.reproRecording(...args)
}))
vi.mock('../src/main/browser/dom-recorder/browser-dom-recorder.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/dom-recorder/browser-dom-recorder.js')>(),
  domChanges: (browser: { domChanges: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.domChanges(...args)
}))
// The fake browser stubs these, which are functions now; the mock reaches its stubs.
vi.mock('../src/main/browser/profiling/browser-profiling.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/main/browser/profiling/browser-profiling.js')>(),
  codeCoverage: (browser: { codeCoverage: (...args: unknown[]) => unknown }, ...args: unknown[]) => browser.codeCoverage(...args)
}))

type Listener = Parameters<IpcMain['handle']>[1]
const channels = [
  'accessibility-audit', 'quality-audit', 'performance', 'design-overview',
  'page-metadata', 'security', 'code-coverage', 'cpu-profile', 'memory',
  'debug-report', 'set-diagnostic-log-preservation', 'video', 'video-preview', 'video-import-audio', 'repro-recording',
  'dom-changes', 'visual-compare', 'copy-visual-diff', 'inspector-issues'
]

function fixture() {
  const listeners = new Map<string, Listener>()
  const tabs = {
    videoRecording: vi.fn(), videoPreview: vi.fn(),
    accessibilityAudit: vi.fn(), qualityAudit: vi.fn(), performanceReport: vi.fn(),
    designOverview: vi.fn(), pageMetadata: vi.fn(), securityReport: vi.fn(),
    codeCoverage: vi.fn(), cpuProfile: vi.fn(), memoryReport: vi.fn(),
    debugReport: vi.fn(), setDiagnosticLogPreservation: vi.fn(), getState: vi.fn(),
    reproRecording: vi.fn(), domChanges: vi.fn(), visualCompare: vi.fn(),
    visualDiff: vi.fn(), inspectorIssues: vi.fn()
  }
  // Page metadata and profiling are the browser's own services; they answer with the stubs above.
  Object.assign(tabs, { metadata: { inspect: tabs.pageMetadata }, profiling: { cpuProfile: tabs.cpuProfile, memoryReport: tabs.memoryReport } })
  const host = {
    assertTrustedSender: vi.fn(), tabs: vi.fn(() => tabs as never),
    pngDataUrl: vi.fn(() => 'data:image/png;base64,diff'),
    copyPng: vi.fn(async () => ({ width: 20, height: 30 })), pickVideoAudio: vi.fn<() => Promise<string | undefined>>()
  }
  registerDiagnosticsIpc(checkedIpc((channel, listener) => { listeners.set(channel, listener) }), host)
  const event = {} as IpcMainInvokeEvent
  const invoke = (channel: string, ...args: unknown[]) => Promise.resolve().then(() => listeners.get(`browser:${channel}`)!(event, ...args))
  return { listeners, host, tabs, event, invoke }
}

it('registers the complete diagnostic surface without resolving browser services', () => {
  const { listeners, host } = fixture()
  expect([...listeners.keys()]).toEqual(channels.map(channel => `browser:${channel}`))
  expect(host.tabs).not.toHaveBeenCalled()
})

it.each(channels)('rejects untrusted %s requests before accessing services or image helpers', async channel => {
  const { host, invoke, event } = fixture()
  host.assertTrustedSender.mockImplementation(() => { throw new Error('Untrusted sender') })
  await expect(invoke(channel, false)).rejects.toThrow('Untrusted sender')
  expect(host.assertTrustedSender).toHaveBeenCalledWith(event)
  expect(host.tabs).not.toHaveBeenCalled()
  expect(host.copyPng).not.toHaveBeenCalled()
  expect(host.pngDataUrl).not.toHaveBeenCalled()
})

it.each(channels)('rejects malformed %s arguments before accessing services', async channel => {
  const { host, invoke } = fixture()
  if (channel === 'video') await expect(invoke(channel, false)).rejects.toThrow()
  else await expect(invoke(channel, false)).rejects.toThrow(TypeError)
  expect(host.tabs).not.toHaveBeenCalled()
})

it.each([
  ['accessibility-audit', 'accessibilityAudit', { tabId: 'tab', action: 'set-baseline', standard: 'wcag-aa' }],
  ['quality-audit', 'qualityAudit', 'tab'],
  ['performance', 'performanceReport', { tabId: 'tab', settleMs: 20 }],
  ['design-overview', 'designOverview', 'tab'],
  ['page-metadata', 'pageMetadata', 'tab'],
  ['security', 'securityReport', 'tab'],
  ['code-coverage', 'codeCoverage', { tabId: 'tab', action: 'start', mode: 'block', reload: true }],
  ['cpu-profile', 'cpuProfile', { tabId: 'tab', action: 'stop' }],
  ['memory', 'memoryReport', { tabId: 'tab', action: 'measure', collectGarbage: false }],
  ['debug-report', 'debugReport', { tabId: 'tab', maxConsoleMessages: 5 }]
] as const)('forwards %s options and service results unchanged', async (channel, method, input) => {
  const { tabs, invoke } = fixture()
  const result = { marker: 'service result' }
  tabs[method].mockResolvedValueOnce(result)
  await expect(invoke(channel, input)).resolves.toBe(result)
  expect(tabs[method]).toHaveBeenCalledWith(input)
  tabs[method].mockRejectedValueOnce(new Error('Diagnostic failed'))
  await expect(invoke(channel, input)).rejects.toThrow('Diagnostic failed')
})

it('routes recorder actions, issue clearing, and preservation state', async () => {
  const { tabs, invoke } = fixture()
  for (const action of ['start', 'get', 'stop', 'clear']) {
    await invoke('repro-recording', { tabId: 'tab', action })
    expect(tabs.reproRecording).toHaveBeenLastCalledWith(action, 'tab')
    await invoke('dom-changes', { action })
    expect(tabs.domChanges).toHaveBeenLastCalledWith(action, undefined)
  }
  await invoke('inspector-issues', { tabId: 'tab', clear: true })
  expect(tabs.inspectorIssues).toHaveBeenCalledWith('tab', true)
  tabs.getState.mockReturnValue({ marker: 'state' })
  await expect(invoke('set-diagnostic-log-preservation', 'tab', true)).resolves.toEqual({ marker: 'state' })
  expect(tabs.setDiagnosticLogPreservation).toHaveBeenCalledWith('tab', true)
  tabs.setDiagnosticLogPreservation.mockImplementationOnce(() => { throw new Error('Closed tab') })
  await expect(invoke('set-diagnostic-log-preservation', 'tab', false)).rejects.toThrow('Closed tab')
  expect(tabs.getState).toHaveBeenCalledOnce()
})

it('converts only existing visual diffs and awaits clipboard completion', async () => {
  const { tabs, host, invoke } = fixture()
  const report = { marker: 'report' }
  const png = Buffer.from('image bytes')
  tabs.visualCompare.mockResolvedValueOnce({ report }).mockResolvedValueOnce({ report, diffPng: png })
  await expect(invoke('visual-compare', { action: 'get' })).resolves.toEqual(report)
  expect(host.pngDataUrl).not.toHaveBeenCalled()
  await expect(invoke('visual-compare', { action: 'compare', tabId: 'tab' })).resolves.toEqual({ ...report, diffPngDataUrl: 'data:image/png;base64,diff' })
  expect(host.pngDataUrl).toHaveBeenCalledWith(png)
  tabs.visualDiff.mockReturnValue(png)
  await expect(invoke('copy-visual-diff', 'tab')).resolves.toEqual({ copied: true, width: 20, height: 30 })
  expect(tabs.visualDiff).toHaveBeenCalledWith('tab')
  expect(host.copyPng).toHaveBeenCalledWith(png)
  host.copyPng.mockRejectedValueOnce(new Error('Clipboard unavailable'))
  await expect(invoke('copy-visual-diff', 'tab')).rejects.toThrow('Clipboard unavailable')
})

it.each([
  ['accessibility-audit', { action: ['measure'] }],
  ['accessibility-audit', { standard: ['wcag-aa'] }],
  ['code-coverage', { action: ['start'] }],
  ['code-coverage', { mode: ['block'] }],
  ['cpu-profile', { action: ['stop'] }],
  ['memory', { action: ['measure'] }],
  ['repro-recording', { action: ['get'] }],
  ['dom-changes', { action: ['clear'] }],
  ['visual-compare', { action: ['compare'] }]
])('rejects array-valued enums in %s before touching browser state', async (channel, options) => {
  const { host, invoke } = fixture()
  await expect(invoke(channel as string, options)).rejects.toThrow(TypeError)
  expect(host.tabs).not.toHaveBeenCalled()
})


it('validates video options and keeps preview pixels behind the trusted shell boundary', async () => {
  const { tabs, invoke } = fixture()
  await invoke('video', { tabId: 'tab', action: 'start' })
  // With the writer that asks where to save an export when the download folder cannot be written to.
  expect(tabs.videoRecording).toHaveBeenCalledWith({ tabId: 'tab', action: 'start' }, undefined, undefined, expect.any(Function))
  await invoke('video-preview', 'tab')
  expect(tabs.videoPreview).toHaveBeenCalledWith('tab')
  tabs.videoRecording.mockClear()
  await expect(invoke('video', { action: 'edit', annotations: [{ kind: 'text', text: 'caption', startMs: 100, endMs: 0, x: 0, y: 0 }] })).rejects.toThrow()
  expect(tabs.videoRecording).not.toHaveBeenCalled()
})

it('refuses an audio import the shell names a file for, since only the person picks the file', async () => {
  const { tabs, invoke } = fixture()
  tabs.videoRecording.mockResolvedValue({ recordingId: 'recording', status: 'stopped' })
  await expect(invoke('video', { tabId: 'tab', action: 'import-audio', audioPath: '/home/person/secret.wav', audioProvenance: 'Original composition' }))
    .rejects.toThrow('Audio is imported only from a file the person picks')
  await expect(invoke('video', { tabId: 'tab', action: 'import-audio', audioProvenance: 'Original composition' }))
    .rejects.toThrow(TypeError)
  await expect(invoke('video', { tabId: 'tab', action: 'get', audioPath: '/home/person/secret.wav' }))
    .rejects.toThrow('Audio is imported only from a file the person picks')
  expect(tabs.videoRecording).not.toHaveBeenCalled()
  await invoke('video', { tabId: 'tab', action: 'remove-audio' })
  expect(tabs.videoRecording).toHaveBeenCalledWith({ tabId: 'tab', action: 'remove-audio' }, expect.any(Function), undefined, expect.any(Function))
})

it("checks the shell again for a video action that waited, and leaves start and resume to the recording's own check", async () => {
  const { tabs, host, event, invoke } = fixture()
  tabs.videoRecording.mockResolvedValue({ recordingId: 'recording', status: 'stopped' })
  await invoke('video', { tabId: 'tab', action: 'stop' })
  const stillShell = tabs.videoRecording.mock.calls[0]![1] as () => void
  host.assertTrustedSender.mockClear()
  stillShell()
  expect(host.assertTrustedSender).toHaveBeenCalledExactlyOnceWith(event)
  for (const action of ['start', 'resume']) {
    await invoke('video', { tabId: 'tab', action })
    expect(tabs.videoRecording).toHaveBeenLastCalledWith({ tabId: 'tab', action }, undefined, undefined, expect.any(Function))
  }
})

it('keeps native audio selection bound to its stopped recording and trusted sender', async () => {
  const { tabs, host, invoke } = fixture()
  const before = { recordingId: 'old', status: 'stopped' }
  tabs.videoRecording.mockResolvedValue(before)
  host.pickVideoAudio.mockResolvedValue(undefined)
  await expect(invoke('video-import-audio', 'tab', 'Original composition')).resolves.toEqual(before)
  expect(tabs.videoRecording).toHaveBeenCalledTimes(2)
  host.pickVideoAudio.mockResolvedValue('/chosen.wav')
  tabs.videoRecording.mockResolvedValueOnce(before).mockResolvedValueOnce({ ...before, recordingId: 'new' })
  await expect(invoke('video-import-audio', 'tab', 'Original composition')).rejects.toThrow('recording changed')
  expect(tabs.videoRecording.mock.calls.some(([value]) => value.action === 'import-audio')).toBe(false)
  tabs.videoRecording.mockResolvedValue(before)
  await invoke('video-import-audio', 'tab', 'Original composition')
  expect(tabs.videoRecording).toHaveBeenLastCalledWith({ tabId: 'tab', action: 'import-audio', audioPath: '/chosen.wav', audioProvenance: 'Original composition' }, expect.any(Function))
})

it('says in the interface language why the panel cannot import audio, while the English stays for logs', async () => {
  const { tabs, host, invoke } = fixture()
  tabs.videoRecording.mockResolvedValue({ recordingId: 'recording', status: 'recording' })
  const refusal = await invoke('video-import-audio', 'tab', 'Original composition').catch((error: unknown) => error)
  expect(refusal).toMatchObject({ name: 'Error', message: 'Stop recording before importing audio', key: 'video.errors.stopBeforeImport' })
  expect(host.pickVideoAudio).not.toHaveBeenCalled()
  tabs.videoRecording.mockReset().mockResolvedValueOnce({ recordingId: 'recording', status: 'stopped' }).mockResolvedValueOnce({ recordingId: 'recording', status: 'recording' })
  host.pickVideoAudio.mockResolvedValue('/chosen.wav')
  await expect(invoke('video-import-audio', 'tab', 'Original composition')).rejects.toMatchObject({ message: 'The recording changed while choosing audio', key: 'video.errors.recordingChanged' })
})
