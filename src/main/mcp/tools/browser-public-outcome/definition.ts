import { defineTool } from '../tool-definition.js'

export const browserPublicOutcome = defineTool({
  name: 'browser_public_outcome',
  title: 'Verify a public browser outcome',
  category: 'Inspection',
  toolSet: 'essentials',
  access: 'read',
  description: 'Compare one exact target in a standard writer workspace and a distinct clean public-observer workspace. Returns writer_context_verified, '
    + 'publicly_observed, not_publicly_observed, unknown or reconciliation_required. The target is named only by an opaque fingerprint; URLs, '
    + 'expected markers, page content and account identifiers are never returned. Read-only; it never retries.'
})
