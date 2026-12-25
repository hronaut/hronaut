import type { BrowserWorkspaceNavigationPolicy } from './types.js'

/** A copy of a workspace's Site access that shares no list with it. */
export function copyNavigationPolicy(policy: BrowserWorkspaceNavigationPolicy): BrowserWorkspaceNavigationPolicy {
  return { mode: policy.mode, rules: [...policy.rules], ...(policy.requests ? { requests: [...policy.requests] } : {}) }
}
