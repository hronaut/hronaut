import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  McpCapabilityAuthorizationError,
  mcpCapabilityArgumentValueDigest,
  McpCapabilityProfileStore,
  type McpCapabilityProfileInput,
  type McpCapabilityRequest
} from '../src/main/mcp/capability-profile-store.js'

const workspaceId = '01912345-6789-7abc-8def-0123456789ab'
const otherWorkspaceId = '01912345-678a-7abc-8def-0123456789ab'
const readRequest: McpCapabilityRequest = {
  toolName: 'browser_snapshot',
  operationClass: 'read',
  workspaceId,
  origins: ['https://allowed.example']
}

describe('MCP capability profile store', () => {
  let directory: string | undefined

  afterEach(async () => {
    if (directory) await rm(directory, { recursive: true, force: true })
    directory = undefined
  })

  async function store(now = () => new Date('2026-09-11T12:00:00.000Z')) {
    directory = await mkdtemp(join(tmpdir(), 'hronaut-mcp-capability-'))
    const value = new McpCapabilityProfileStore(join(directory, 'mcp-capability-profiles.json'), now)
    await value.load()
    return value
  }

  it('shows a generated credential once and persists only its digest', async () => {
    const value = await store()
    const created = await value.create({
      name: 'Read-only QA',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read']
    })

    expect(created.credential).toMatch(/^hrc1_[A-Za-z0-9_-]{43}$/)
    expect(value.authenticate(created.credential)).toEqual({
      profileId: created.profile.id,
      revision: 1,
      credentialId: created.profile.credentialId
    })

    const persisted = await readFile(join(directory!, 'mcp-capability-profiles.json'), 'utf8')
    expect(persisted).not.toContain(created.credential)
    expect(persisted).not.toContain('Read-only QA credential')
    expect(persisted).toMatch(/"credentialDigest": "[0-9a-f]{64}"/)

    const reloaded = new McpCapabilityProfileStore(join(directory!, 'mcp-capability-profiles.json'), () => new Date('2026-09-11T12:00:00.000Z'))
    await reloaded.load()
    expect(reloaded.authenticate(created.credential)?.profileId).toBe(created.profile.id)
  })

  it('accepts the registered browser and wallet tool namespaces only', async () => {
    const value = await store()
    await expect(value.create({
      name: 'Wallet reader',
      allowedTools: ['browser_snapshot', 'wallet_balance'],
      operationClasses: ['read']
    })).resolves.toHaveProperty('credential')
    await expect(value.create({
      name: 'Unknown extension',
      allowedTools: ['shell_execute'],
      operationClasses: ['read']
    })).rejects.toThrow('Capability profile tools are invalid')
  })

  it('enforces tools, actions, operation classes, workspaces, and origins without exposing private input', async () => {
    const value = await store()
    const { credential } = await value.create({
      name: 'Scoped inspector',
      allowedTools: ['browser_snapshot', 'browser_storage'],
      allowedActions: { browser_storage: ['get'] },
      operationClasses: ['read'],
      workspaceIds: [workspaceId],
      origins: ['https://allowed.example/path-is-normalized']
    })
    const grant = value.authenticate(credential)!

    expect(() => value.authorize(grant, readRequest)).not.toThrow()
    const denied: McpCapabilityRequest[] = [
      { ...readRequest, toolName: 'browser_click', operationClass: 'interact' },
      { ...readRequest, toolName: 'browser_storage', action: 'set' },
      { ...readRequest, toolName: 'browser_storage', action: 'get', operationClass: 'site-data' },
      { ...readRequest, workspaceId: otherWorkspaceId },
      { ...readRequest, origins: ['https://private.example/account?token=secret'] }
    ]
    for (const request of denied) {
      expect(() => value.authorize(grant, request)).toThrow(McpCapabilityAuthorizationError)
      try {
        value.authorize(grant, request)
      } catch (error) {
        expect(String(error)).not.toContain('private.example')
        expect(String(error)).not.toContain('secret')
      }
    }
  })

  it('keeps set-enabled outside a list-only condition capability', async () => {
    const value = await store()
    const { credential } = await value.create({ name: 'Condition reader', allowedTools: ['browser_network_routes'], allowedActions: { browser_network_routes: ['list'] }, operationClasses: ['read', 'network'] })
    const grant = value.authenticate(credential)!
    expect(() => value.authorize(grant, { ...readRequest, toolName: 'browser_network_routes', action: 'list' })).not.toThrow()
    expect(() => value.authorize(grant, { ...readRequest, toolName: 'browser_network_routes', action: 'set-enabled', operationClass: 'network' })).toThrow(McpCapabilityAuthorizationError)
  })

  it('reports deterministic redacted precedence and the first denying rule', async () => {
    const value = await store()
    const { credential } = await value.create({
      name: 'Diagnosable storage reader',
      allowedTools: ['browser_storage'],
      allowedActions: { browser_storage: ['get'] },
      operationClasses: ['site-data'],
      workspaceIds: [workspaceId],
      origins: ['https://allowed.example']
    })
    const grant = value.authenticate(credential)!
    const request: McpCapabilityRequest = {
      toolName: 'browser_storage', action: 'get', operationClass: 'site-data',
      workspaceId, origins: ['https://allowed.example/account']
    }

    expect(value.evaluate(grant, request)).toMatchObject({
      decision: 'permitted', reasonCode: 'PERMITTED', firstDenyingRule: null,
      route: 'direct', lineageDepth: 1, phase: 'admission',
      sessionGeneration: { presented: 1, active: 1 },
      permission: 'permitted', dispatch: 'not-established', postcondition: 'not-established',
      request: {
        tool: 'browser_storage', action: 'get', operationClass: 'site-data',
        workspace: 'supplied', origins: 'supplied', arguments: 'none'
      },
      checks: [
        { rule: 'grant', result: 'passed' },
        { rule: 'lineage', result: 'passed' },
        { rule: 'session', result: 'passed' },
        { rule: 'tool', result: 'passed' },
        { rule: 'action', result: 'passed' },
        { rule: 'operation-class', result: 'passed' },
        { rule: 'workspace', result: 'passed' },
        { rule: 'origin', result: 'passed' },
        { rule: 'argument', result: 'not-applicable' }
      ]
    })

    const cases: Array<[Partial<McpCapabilityRequest>, string, string]> = [
      [{ action: undefined }, 'ACTION_REQUIRED', 'action'],
      [{ action: 'set', operationClass: 'network' }, 'ACTION_NOT_ALLOWED', 'action'],
      [{ operationClass: 'network' }, 'OPERATION_CLASS_NOT_ALLOWED', 'operation-class'],
      [{ operationClass: undefined }, 'OPERATION_CLASS_REQUIRED', 'operation-class'],
      [{ operationClass: 'future-class' as McpCapabilityRequest['operationClass'] }, 'OPERATION_CLASS_UNRECOGNIZED', 'operation-class'],
      [{ workspaceId: undefined }, 'WORKSPACE_REQUIRED', 'workspace'],
      [{ workspaceId: otherWorkspaceId }, 'WORKSPACE_NOT_ALLOWED', 'workspace'],
      [{ origins: ['not an origin'] }, 'ORIGIN_MALFORMED', 'origin'],
      [{ origins: ['https://private.example/account?token=secret'] }, 'ORIGIN_NOT_ALLOWED', 'origin']
    ]
    for (const [changes, reasonCode, rule] of cases) {
      const decision = value.evaluate(grant, { ...request, ...changes })
      expect(decision).toMatchObject({
        decision: 'denied', reasonCode, firstDenyingRule: rule, permission: 'denied'
      })
      const firstDenial = decision.checks.find(check => check.result === 'denied')
      expect(firstDenial?.rule).toBe(rule)
      expect(decision.checks.slice(decision.checks.indexOf(firstDenial!) + 1)
        .every(check => check.result === 'not-evaluated')).toBe(true)
      const serialized = JSON.stringify(decision)
      expect(serialized).not.toContain('private.example')
      expect(serialized).not.toContain('secret')
      expect(serialized).not.toContain(workspaceId)
      expect(serialized).not.toContain(otherWorkspaceId)
      expect(serialized).not.toContain(credential)
    }
  })

  it('permits non-HTTP pages when the profile has no origin restriction', async () => {
    const value = await store()
    const { credential } = await value.create({
      name: 'Unscoped reader',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read']
    })
    const decision = value.evaluate(value.authenticate(credential)!, {
      toolName: 'browser_snapshot',
      operationClass: 'read',
      origins: ['about:blank']
    })

    expect(decision).toMatchObject({
      decision: 'permitted',
      reasonCode: 'PERMITTED',
      checks: expect.arrayContaining([
        { rule: 'origin', result: 'not-applicable' }
      ])
    })
  })

  it('invalidates credentials after expiry, profile edits, rotation, and revocation', async () => {
    let current = new Date('2026-09-11T12:00:00.000Z')
    const value = await store(() => current)
    const expiring = await value.create({
      name: 'Short task',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read'],
      expiresAt: '2026-09-11T12:01:00.000Z'
    })
    const expiringGrant = value.authenticate(expiring.credential)!
    current = new Date('2026-09-11T12:01:00.000Z')
    expect(value.authenticate(expiring.credential)).toBeNull()
    expect(() => value.authorize(expiringGrant, readRequest)).toThrow(McpCapabilityAuthorizationError)
    expect(value.evaluate(expiringGrant, readRequest)).toMatchObject({
      decision: 'denied', reasonCode: 'PROFILE_EXPIRED', firstDenyingRule: 'session'
    })

    current = new Date('2026-09-11T12:02:00.000Z')
    const editable = await value.create({
      name: 'Editable task',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read']
    })
    const oldGrant = value.authenticate(editable.credential)!
    const edited = await value.update(editable.profile.id, {
      name: 'Edited task',
      allowedTools: ['browser_snapshot', 'browser_find'],
      operationClasses: ['read']
    })
    expect(value.authenticate(editable.credential)).toBeNull()
    expect(() => value.authorize(oldGrant, readRequest)).toThrow(McpCapabilityAuthorizationError)
    expect(value.evaluate(oldGrant, readRequest)).toMatchObject({
      decision: 'denied', reasonCode: 'GRANT_REVISION_CHANGED', firstDenyingRule: 'grant',
      sessionGeneration: { presented: 1, active: 2 }
    })
    expect(value.authenticate(edited.credential)?.revision).toBe(2)

    const rotated = await value.rotate(editable.profile.id)
    expect(value.authenticate(edited.credential)).toBeNull()
    expect(value.authenticate(rotated.credential)?.revision).toBe(3)
    await value.revoke(editable.profile.id)
    expect(value.authenticate(rotated.credential)).toBeNull()
  })

  it('atomically exhausts a single-use credential at dispatch', async () => {
    const value = await store()
    const created = await value.create({
      name: 'One read',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read'],
      maxUses: 1
    })
    const grant = value.authenticate(created.credential)!

    const attempts = await Promise.allSettled([
      value.authorizeAndConsume(grant, readRequest),
      value.authorizeAndConsume(grant, readRequest)
    ])
    expect(attempts.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.filter(result => result.status === 'rejected')).toHaveLength(1)
    expect(value.authenticate(created.credential)).toBeNull()
    expect(value.list()[0]).toMatchObject({ useCount: 1, maxUses: 1 })
    expect(value.evaluate(grant, readRequest, 'admission')).toMatchObject({
      decision: 'denied', reasonCode: 'USE_LIMIT_REACHED', firstDenyingRule: 'session'
    })
    expect(value.evaluate(grant, readRequest, 'active-dispatch')).toMatchObject({
      decision: 'permitted', reasonCode: 'PERMITTED'
    })
  })

  it('invalidates pending dispatches when authority changes but not when a credential is created or consumed', async () => {
    directory = await mkdtemp(join(tmpdir(), 'hronaut-mcp-capability-'))
    const authorityChanged = vi.fn()
    const value = new McpCapabilityProfileStore(
      join(directory, 'profiles.json'),
      () => new Date('2026-09-11T12:00:00.000Z')
    )
    value.followAuthority(authorityChanged)
    await value.load()
    const created = await value.create({
      name: 'Mutable', allowedTools: ['browser_snapshot'], operationClasses: ['read'], maxUses: 4
    })
    expect(authorityChanged).not.toHaveBeenCalled()
    await value.authorizeAndConsume(value.authenticate(created.credential)!, readRequest)
    expect(authorityChanged).not.toHaveBeenCalled()

    const updated = await value.update(created.profile.id, {
      name: 'Updated', allowedTools: ['browser_snapshot'], operationClasses: ['read']
    })
    await value.rotate(updated.profile.id)
    await value.revoke(updated.profile.id)
    expect(authorityChanged).toHaveBeenCalledTimes(3)
  })

  it('derives only strict subsets and records parent authorization lineage', async () => {
    const value = await store()
    const parent = await value.create({
      name: 'Delegating QA',
      allowedTools: ['browser_click', 'browser_snapshot', 'browser_storage'],
      allowedActions: { browser_storage: ['get', 'set'] },
      operationClasses: ['read', 'interact', 'site-data'],
      workspaceIds: [workspaceId, otherWorkspaceId],
      origins: ['https://allowed.example', 'https://other.example'],
      expiresAt: '2026-09-11T13:00:00.000Z',
      maxUses: 2
    })
    const grant = value.authenticate(parent.credential)!
    const childInput: McpCapabilityProfileInput = {
      name: 'One delegated read',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read'],
      workspaceIds: [workspaceId],
      origins: ['https://allowed.example/path'],
      expiresAt: '2026-09-11T12:30:00.000Z',
      maxUses: 1
    }
    const child = await value.derive(grant, childInput)

    expect(value.authorizationLineage(value.authenticate(child.credential)!)).toEqual([
      { profileId: parent.profile.id, revision: parent.profile.revision },
      { profileId: child.profile.id, revision: child.profile.revision }
    ])
    expect(value.evaluate(value.authenticate(child.credential)!, readRequest)).toMatchObject({
      decision: 'permitted', route: 'delegated', lineageDepth: 2
    })
    expect(child.profile.parentAuthorization).toEqual({
      profileId: parent.profile.id,
      revision: parent.profile.revision,
      credentialId: parent.profile.credentialId
    })
    expect(value.authenticate(child.credential)?.profileId).toBe(child.profile.id)
    expect(() => value.authorize(value.authenticate(child.credential)!, readRequest)).not.toThrow()
    const persisted = await readFile(join(directory!, 'mcp-capability-profiles.json'), 'utf8')
    expect(persisted).not.toContain(parent.credential)
    expect(persisted).not.toContain(child.credential)
    const reloaded = new McpCapabilityProfileStore(
      join(directory!, 'mcp-capability-profiles.json'),
      () => new Date('2026-09-11T12:00:00.000Z')
    )
    await reloaded.load()
    expect(reloaded.authenticate(child.credential)?.profileId).toBe(child.profile.id)

    const updatedChild = await value.update(child.profile.id, { ...childInput, name: 'Renamed delegated read' })
    expect(updatedChild.profile.parentAuthorization).toEqual(child.profile.parentAuthorization)
    expect(value.authenticate(updatedChild.credential)?.profileId).toBe(child.profile.id)
    await expect(value.update(child.profile.id, {
      ...childInput,
      name: 'Illegally widened child',
      allowedTools: ['browser_snapshot', 'browser_tabs']
    })).rejects.toThrow(McpCapabilityAuthorizationError)

    const widened: McpCapabilityProfileInput[] = [
      { ...childInput, name: 'Tool widened', allowedTools: ['browser_snapshot', 'browser_tabs'] },
      { ...childInput, name: 'Class widened', operationClasses: ['read', 'network'] },
      { ...childInput, name: 'Workspace widened', workspaceIds: [workspaceId, '01912345-678b-7abc-8def-0123456789ab'] },
      { ...childInput, name: 'Workspace unrestricted', workspaceIds: undefined },
      { ...childInput, name: 'Origin widened', origins: ['https://private.example'] },
      { ...childInput, name: 'Origin unrestricted', origins: undefined },
      { ...childInput, name: 'Expiry widened', expiresAt: '2026-09-11T13:01:00.000Z' },
      { ...childInput, name: 'Uses widened', maxUses: 3 }
    ]
    for (const candidate of widened) {
      await expect(value.derive(grant, candidate)).rejects.toThrow(McpCapabilityAuthorizationError)
    }

    await expect(value.derive(grant, {
      name: 'Action widened',
      allowedTools: ['browser_storage'],
      operationClasses: ['site-data'],
      workspaceIds: [workspaceId],
      origins: ['https://allowed.example'],
      expiresAt: '2026-09-11T12:30:00.000Z',
      maxUses: 1
    })).rejects.toThrow(McpCapabilityAuthorizationError)
  })

  it('hashes exact resource constraints and prevents delegated argument widening', async () => {
    const value = await store()
    const digest = mcpCapabilityArgumentValueDigest
    const privateRecipient = '0x1234567890abcdef1234567890abcdef12345678'
    const otherRecipient = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd'
    const parent = await value.create({
      name: 'Bound wallet sender',
      allowedTools: ['wallet_request'],
      allowedActions: { wallet_request: ['sign-and-send'] },
      operationClasses: ['wallet'],
      argumentValueDigests: {
        'wallet_request.walletId': [digest('wallet-1'), digest('wallet-2')],
        'wallet_request.transaction.to': [digest(privateRecipient), digest(otherRecipient)]
      }
    })
    const grant = value.authenticate(parent.credential)!
    const child = await value.derive(grant, {
      name: 'One recipient',
      allowedTools: ['wallet_request'],
      allowedActions: { wallet_request: ['sign-and-send'] },
      operationClasses: ['wallet'],
      argumentValueDigests: {
        'wallet_request.walletId': [digest('wallet-1')],
        'wallet_request.transaction.to': [digest(privateRecipient)]
      }
    })
    const childGrant = value.authenticate(child.credential)!
    const request: McpCapabilityRequest = {
      toolName: 'wallet_request', action: 'sign-and-send', operationClass: 'wallet',
      arguments: { walletId: 'wallet-1', transaction: { to: privateRecipient, value: '1' } }
    }

    expect(value.evaluate(childGrant, request)).toMatchObject({
      decision: 'permitted',
      request: { arguments: 'supplied' },
      checks: expect.arrayContaining([{ rule: 'argument', result: 'passed' }])
    })
    for (const arguments_ of [
      { transaction: { to: privateRecipient } },
      { walletId: 'wallet-1', transaction: {} },
      { walletId: 'wallet-2', transaction: { to: privateRecipient } },
      { walletId: 'wallet-1', transaction: { to: otherRecipient } }
    ]) {
      const decision = value.evaluate(childGrant, { ...request, arguments: arguments_ })
      expect(decision).toMatchObject({
        decision: 'denied', firstDenyingRule: 'argument', permission: 'denied'
      })
      expect(JSON.stringify(decision)).not.toContain(privateRecipient)
      expect(JSON.stringify(decision)).not.toContain(otherRecipient)
      expect(JSON.stringify(decision)).not.toContain(digest(privateRecipient))
    }

    await expect(value.derive(grant, {
      name: 'Widened recipient',
      allowedTools: ['wallet_request'],
      allowedActions: { wallet_request: ['sign-and-send'] },
      operationClasses: ['wallet'],
      argumentValueDigests: {
        'wallet_request.walletId': [digest('wallet-1')],
        'wallet_request.transaction.to': [digest(privateRecipient), digest('0xnot-authorized')]
      }
    })).rejects.toThrow(McpCapabilityAuthorizationError)

    const persisted = await readFile(join(directory!, 'mcp-capability-profiles.json'), 'utf8')
    expect(persisted).not.toContain(privateRecipient)
    expect(persisted).not.toContain(otherRecipient)
    expect(persisted).toContain(digest(privateRecipient))
  })

  it('rejects malformed argument constraints and constraints for tools outside the profile', async () => {
    const value = await store()
    const base = {
      name: 'Invalid constraint',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read'] as const
    }
    await expect(value.create({
      ...base,
      operationClasses: [...base.operationClasses],
      argumentValueDigests: { 'browser_snapshot': [mcpCapabilityArgumentValueDigest('tab-1')] }
    })).rejects.toThrow('Capability profile argument constraints are invalid')
    await expect(value.create({
      ...base,
      operationClasses: [...base.operationClasses],
      argumentValueDigests: { 'browser_click.ref': [mcpCapabilityArgumentValueDigest('e12')] }
    })).rejects.toThrow('Capability profile argument constraints are invalid')
  })

  it('shares bounded uses with ancestors and invalidates descendants when lineage changes', async () => {
    let current = new Date('2026-09-11T12:00:00.000Z')
    const value = await store(() => current)
    const parent = await value.create({
      name: 'Two reads',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read'],
      expiresAt: '2026-09-11T13:00:00.000Z',
      maxUses: 2
    })
    const parentGrant = value.authenticate(parent.credential)!
    const child = await value.derive(parentGrant, {
      name: 'Delegated reads',
      allowedTools: ['browser_snapshot'],
      operationClasses: ['read'],
      expiresAt: '2026-09-11T12:30:00.000Z',
      maxUses: 2
    })
    const childGrant = value.authenticate(child.credential)!

    await value.authorizeAndConsume(childGrant, readRequest)
    expect(value.list().find(profile => profile.id === parent.profile.id)?.useCount).toBe(1)
    expect(value.list().find(profile => profile.id === child.profile.id)?.useCount).toBe(1)
    await value.authorizeAndConsume(childGrant, readRequest)
    expect(value.authenticate(parent.credential)).toBeNull()
    expect(value.authenticate(child.credential)).toBeNull()
    expect(() => value.authorizeActiveDispatch(childGrant, readRequest)).not.toThrow()

    const rotatable = await value.create({
      name: 'Rotatable parent', allowedTools: ['browser_snapshot'], operationClasses: ['read']
    })
    const rotatableGrant = value.authenticate(rotatable.credential)!
    const descendant = await value.derive(rotatableGrant, {
      name: 'Invalidated child', allowedTools: ['browser_snapshot'], operationClasses: ['read'], maxUses: 1
    })
    const descendantGrant = value.authenticate(descendant.credential)!
    await value.rotate(rotatable.profile.id)
    expect(value.authenticate(descendant.credential)).toBeNull()
    expect(() => value.authorize(descendantGrant, readRequest)).toThrow(McpCapabilityAuthorizationError)
    expect(value.list().find(profile => profile.id === descendant.profile.id)?.lineageActive).toBe(false)

    current = new Date('2026-09-11T13:01:00.000Z')
    expect(value.authenticate(child.credential)).toBeNull()
  })
  it('requires a separate whole file-source tuple and forbids Cartesian-product substitutions', async () => {
    const value = await store()
    const source = { path: '/tmp/source.js', sha256: 'a'.repeat(64), workspaceId, tabId: 'tab-1', expectedOrigin: 'https://allowed.example' }
    const other = { ...source, path: '/tmp/other.js', sha256: 'b'.repeat(64), tabId: 'tab-2' }
    const input: McpCapabilityProfileInput = { name: 'Exact file tuples', allowedTools: ['browser_evaluate_file'], operationClasses: ['interact'] }
    await expect(value.create(input)).rejects.toThrow(/exact source tuple/)
    await expect(value.create({ ...input, argumentValueDigests: { 'browser_evaluate_file.source.path': [mcpCapabilityArgumentValueDigest(source.path)] } })).rejects.toThrow(/exact source tuple/)
    const parent = await value.create({ ...input, argumentValueDigests: { 'browser_evaluate_file.source': [source, other].map(mcpCapabilityArgumentValueDigest) } })
    const grant = value.authenticate(parent.credential)!
    const request: McpCapabilityRequest = { toolName: 'browser_evaluate_file', operationClass: 'interact', workspaceId, origins: [source.expectedOrigin], arguments: { source } }
    expect(() => value.authorize(grant, request)).not.toThrow()
    for (const tuple of [{ ...source, path: other.path }, { ...source, sha256: other.sha256 }, { ...source, tabId: other.tabId }, { ...source, extra: true }]) {
      expect(() => value.authorize(grant, { ...request, arguments: { source: tuple } })).toThrow(McpCapabilityAuthorizationError)
    }
    const child = await value.derive(grant, { ...input, name: 'One tuple', argumentValueDigests: { 'browser_evaluate_file.source': [mcpCapabilityArgumentValueDigest(source)] } })
    expect(() => value.authorize(value.authenticate(child.credential)!, request)).not.toThrow()
    await expect(value.derive(grant, { ...input, argumentValueDigests: { 'browser_evaluate_file.source': [mcpCapabilityArgumentValueDigest({ ...source, path: other.path })] } })).rejects.toThrow()
  })

  it('copies downloads only into the exact folders a profile lists', async () => {
    const value = await store()
    const input: McpCapabilityProfileInput = { name: 'Report folders', allowedTools: ['browser_download_copy'], operationClasses: ['external-request'] }
    await expect(value.create(input)).rejects.toThrow(/exact destination folder/)
    await expect(value.create({ ...input, argumentValueDigests: { 'browser_download_copy.filename': [mcpCapabilityArgumentValueDigest('copy.txt')] } })).rejects.toThrow(/exact destination folder/)
    const created = await value.create({ ...input, argumentValueDigests: { 'browser_download_copy.directory': [mcpCapabilityArgumentValueDigest('/home/person/reports')] } })
    const grant = value.authenticate(created.credential)!
    const request: McpCapabilityRequest = {
      toolName: 'browser_download_copy', operationClass: 'external-request', workspaceId,
      arguments: { downloadId: 'download', directory: '/home/person/reports', filename: 'copy.txt' }
    }
    expect(() => value.authorize(grant, request)).not.toThrow()
    for (const directory of ['/home/person/reports/', '/home/person/reports/nested', '/home/person', '/home/person/.ssh']) {
      expect(() => value.authorize(grant, { ...request, arguments: { ...request.arguments, directory } }), directory).toThrow(McpCapabilityAuthorizationError)
    }
  })

  it('attaches virtual passkeys only for the exact localhost origins a profile lists', async () => {
    const value = await store()
    const input: McpCapabilityProfileInput = { name: 'Passkey QA', allowedTools: ['browser_virtual_passkey'], operationClasses: ['browser-state'] }
    await expect(value.create(input)).rejects.toThrow(/exact localhost origin/)
    const created = await value.create({ ...input, argumentValueDigests: { 'browser_virtual_passkey.origin': [mcpCapabilityArgumentValueDigest('http://localhost:3000')] } })
    const grant = value.authenticate(created.credential)!
    const request: McpCapabilityRequest = {
      toolName: 'browser_virtual_passkey', operationClass: 'browser-state', workspaceId,
      arguments: { tabId: 'tab', action: 'start', origin: 'http://localhost:3000' }
    }
    expect(() => value.authorize(grant, request)).not.toThrow()
    for (const origin of ['http://localhost:3001', 'https://localhost:3000', 'http://app.localhost:3000', 'http://localhost:3000/']) {
      expect(() => value.authorize(grant, { ...request, arguments: { ...request.arguments, origin } }), origin).toThrow(McpCapabilityAuthorizationError)
    }
    // Every action names the origin, so a status or stop for another origin is refused too.
    expect(() => value.authorize(grant, { ...request, arguments: { tabId: 'tab', action: 'stop' } })).toThrow(McpCapabilityAuthorizationError)
  })

})
