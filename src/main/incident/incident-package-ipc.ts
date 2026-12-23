import type { IpcMainInvokeEvent } from 'electron'
import type { SenderCheck, TypedIpcMain } from '../typed-ipc.js'
import { z } from 'zod'
import { IncidentPackages } from './incident-package.js'
import { writeTextFileAtomically } from '../atomic-file.js'
import type { Browser } from '../browser/browser.js'
import { INCIDENTS_IPC } from '../../shared/ipc/incidents.js'

export function registerIncidentPackageIpc(ipc: Pick<TypedIpcMain, 'handle'>, host: {
  assertTrustedSender: SenderCheck
  tabs(): Browser
  version: string
  pickDestination(): Promise<string | undefined>
  write?: typeof writeTextFileAtomically
}): void {
  const packages = new IncidentPackages(host.tabs, host.version)
  const owners = new WeakSet<object>()
  function owner(event: IpcMainInvokeEvent): number {
    const id = event.sender.id
    if (!owners.has(event.sender)) {
      owners.add(event.sender)
      event.sender.once('destroyed', () => packages.forget(id))
    }
    return id
  }
  ipc.handle(INCIDENTS_IPC.capture, host.assertTrustedSender, async (event, input: unknown) => {
    const id = owner(event)
    const draft = await packages.capture(id, input)
    try { host.assertTrustedSender(event) } catch (error) { packages.discard(id); throw error }
    return draft
  })
  ipc.handle(INCIDENTS_IPC.review, host.assertTrustedSender, (event, input: unknown) => packages.review(owner(event), input))
  ipc.handle(INCIDENTS_IPC.invalidatePreview, host.assertTrustedSender, (event, input: unknown) => {
    const id = owner(event)
    const parsed = z.string().uuid().safeParse(input)
    if (!parsed.success) throw new Error('Invalid incident draft')
    packages.invalidatePreview(id, parsed.data)
  })
  ipc.handle(INCIDENTS_IPC.discard, host.assertTrustedSender, event => { packages.discard(owner(event)) })
  ipc.handle(INCIDENTS_IPC.save, host.assertTrustedSender, async (event, input: unknown) => {
    const id = owner(event)
    const request = z.object({ draftId: z.string().uuid(), previewId: z.string().uuid(), reviewed: z.literal(true) }).strict().parse(input)
    packages.export(id, request.draftId, request.previewId)
    const path = await host.pickDestination()
    host.assertTrustedSender(event)
    if (!path) return { saved: false }
    const preview = packages.export(id, request.draftId, request.previewId)
    await (host.write ?? writeTextFileAtomically)(path, preview.html, 0o600, () => {
      host.assertTrustedSender(event)
      packages.export(id, request.draftId, request.previewId)
    })
    return { saved: true, sha256: preview.sha256, bytes: preview.bytes }
  })
}
