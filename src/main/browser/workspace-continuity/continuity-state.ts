import { perBrowser } from '../per-browser.js'
import { WorkspaceContinuityEvidenceFactory } from './workspace-continuity-evidence.js'
import { WorkspaceContinuityStore } from './workspace-continuity-store.js'

/** What a browser knows of its workspaces' continuity: their checkpoints, and what changes that they must notice. */
interface ContinuityState {
  readonly checkpoints: WorkspaceContinuityStore
  readonly markers: Map<string, string>
  readonly observationGenerations: Map<string, number>
  revision: number
  readonly evidence: WorkspaceContinuityEvidenceFactory
  readonly actions: Map<string, { reads: number; writes: number }>
}

export const continuityOf = perBrowser((): ContinuityState => ({
  checkpoints: new WorkspaceContinuityStore(),
  markers: new Map<string, string>(),
  observationGenerations: new Map<string, number>(),
  revision: 0,
  evidence: new WorkspaceContinuityEvidenceFactory(),
  actions: new Map<string, { reads: number; writes: number }>()
}))
