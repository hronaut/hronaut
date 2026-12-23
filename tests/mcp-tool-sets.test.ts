import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  assertMcpCapabilityClassificationContract,
  BROWSER_TOOL_CATALOG,
  mcpCapabilityAction,
  mcpCapabilityOperationClass,
  mcpCapabilityProfileInputFromPreset,
  McpHttpServer,
  mcpToolCatalogForSet
} from '../src/main/mcp/server.js'
import {
  DEFAULT_MCP_TOOL_SET,
  isMcpToolSet
} from '../src/shared/mcp-tool-sets.js'
import { mcpCapabilityArgumentValueDigest } from '../src/main/mcp/capability-profile-store.js'
import { normalizeProfileInput } from '../src/main/mcp/capability-profile-records.js'

/** Where a tool's schema has an object with named fields that also takes others. */
function objectsTakingUnknownFields(schema: unknown, path: string): string[] {
  if (typeof schema !== 'object' || schema === null) return []
  const nested = Object.entries(schema).flatMap(([key, value]) => objectsTakingUnknownFields(value, `${path}.${key}`))
  const open = 'type' in schema && schema.type === 'object' && 'properties' in schema
    && (!('additionalProperties' in schema) || schema.additionalProperties !== false)
  return open ? [path, ...nested] : nested
}

describe('MCP tool sets', () => {
  it('builds a read-only capability preset with exact read actions for mixed tools', () => {
    const profile = mcpCapabilityProfileInputFromPreset({
      name: 'Reader', preset: 'read-only', expiresInMinutes: 60, singleUse: true,
      argumentConstraints: { 'browser_snapshot.tabId': ['private-tab'] }
    }, new Date('2026-09-11T12:00:00.000Z'))

    expect(profile.operationClasses).toEqual(['read'])
    expect(profile.allowedTools).toEqual(expect.arrayContaining([
      'browser_snapshot', 'browser_storage', 'browser_downloads', 'browser_network'
    ]))
    for (const tool of ['browser_click', 'browser_audio', 'wallet_request_status']) expect(profile.allowedTools).not.toContain(tool)
    expect(profile.allowedActions).toMatchObject({
      browser_storage: ['list', 'get'], browser_downloads: ['list'], browser_network: ['list'],
      browser_task_runs: ['get', 'list', 'metrics', 'list-saved', 'preview'], browser_webmcp: ['status', 'list'], browser_zoom: ['get']
    })
    expect(profile).toMatchObject({ expiresAt: '2026-09-11T13:00:00.000Z', maxUses: 1 })
    expect(profile.argumentValueDigests).toEqual({
      'browser_snapshot.tabId': [mcpCapabilityArgumentValueDigest('private-tab')]
    })
    expect(JSON.stringify(profile)).not.toContain('private-tab')
  })

  it('requires explicit whole-tuple opt-in beyond ordinary presets', () => {
    for (const preset of ['complete', 'qa', 'essentials', 'read-only'] as const) {
      expect(mcpCapabilityProfileInputFromPreset({ name: 'Ordinary', preset }).allowedTools).not.toContain('browser_evaluate_file')
    }
    const source = { path: '/tmp/source.js', sha256: 'a'.repeat(64), workspaceId: '01912345-6789-7abc-8def-0123456789ab', tabId: 'tab', expectedOrigin: 'https://example.com' }
    const profile = mcpCapabilityProfileInputFromPreset({ name: 'File tuple', preset: 'complete', argumentConstraints: { 'browser_evaluate_file.source': [source] } })
    expect(profile.allowedTools).toContain('browser_evaluate_file')
    expect(profile.argumentValueDigests?.['browser_evaluate_file.source']).toEqual([mcpCapabilityArgumentValueDigest(source)])
    expect(mcpCapabilityProfileInputFromPreset({ name: 'Incomplete tuple', preset: 'complete', argumentConstraints: { 'browser_evaluate_file.source.path': [source.path] } }).allowedTools).not.toContain('browser_evaluate_file')
  })

  it('reaches download copies only through a profile that names the destination folders', () => {
    for (const preset of ['complete', 'qa', 'essentials', 'read-only'] as const) {
      expect(mcpCapabilityProfileInputFromPreset({ name: 'Ordinary', preset }).allowedTools).not.toContain('browser_download_copy')
    }
    const folders = { 'browser_download_copy.directory': ['/home/person/reports'] }
    for (const preset of ['complete', 'qa'] as const) {
      expect(mcpCapabilityProfileInputFromPreset({ name: 'Report folder', preset, argumentConstraints: folders }).allowedTools).toContain('browser_download_copy')
    }
    expect(mcpCapabilityProfileInputFromPreset({ name: 'Read only', preset: 'read-only', argumentConstraints: folders }).allowedTools).not.toContain('browser_download_copy')
    expect(mcpCapabilityProfileInputFromPreset({ name: 'Names only', preset: 'complete', argumentConstraints: { 'browser_download_copy.filename': ['copy.txt'] } }).allowedTools).not.toContain('browser_download_copy')
  })

  it('reaches virtual passkeys only through a profile that names the localhost origins', () => {
    for (const preset of ['complete', 'qa', 'essentials', 'read-only'] as const) {
      expect(mcpCapabilityProfileInputFromPreset({ name: 'Ordinary', preset }).allowedTools).not.toContain('browser_virtual_passkey')
    }
    const origins = { 'browser_virtual_passkey.origin': ['http://localhost:3000'] }
    for (const preset of ['complete', 'qa'] as const) {
      expect(mcpCapabilityProfileInputFromPreset({ name: 'Passkey QA', preset, argumentConstraints: origins }).allowedTools).toContain('browser_virtual_passkey')
    }
    expect(mcpCapabilityProfileInputFromPreset({ name: 'Read only', preset: 'read-only', argumentConstraints: origins }).allowedTools).not.toContain('browser_virtual_passkey')
  })

  it('builds presets the capability store accepts, naming actions only for allowed tools', () => {
    const constraints = {
      'browser_virtual_passkey.origin': ['http://localhost:3000'],
      'browser_download_copy.directory': ['/home/person/reports']
    }
    const inputs = [
      ...(['complete', 'qa', 'essentials', 'read-only'] as const).map(preset => ({ name: 'Stored', preset })),
      ...(['complete', 'qa'] as const).map(preset => ({ name: 'Constrained', preset, argumentConstraints: constraints }))
    ]
    for (const input of inputs) {
      const profile = mcpCapabilityProfileInputFromPreset(input)
      for (const tool of Object.keys(profile.allowedActions ?? {})) expect(profile.allowedTools).toContain(tool)
      expect(() => normalizeProfileInput(profile, new Date('2026-10-19T08:00:00.000Z')), input.preset).not.toThrow()
    }
  })

  let server: McpHttpServer | undefined
  const clients: Client[] = []

  afterEach(async () => {
    await Promise.allSettled(clients.splice(0).map((client) => client.close()))
    await server?.stop()
    server = undefined
  })

  it('keeps the compatibility endpoint full while curating browse and QA catalogs', () => {
    const browse = mcpToolCatalogForSet('essentials').map(({ name }) => name)
    const qa = mcpToolCatalogForSet('qa').map(({ name }) => name)
    const all = mcpToolCatalogForSet('complete').map(({ name }) => name)

    expect(browse).toHaveLength(38)
    expect(browse).toEqual([
      'browser_workspaces',
      'browser_saved_workspaces',
      'browser_status',
      'browser_show',
      'browser_request_user_attention',
      'browser_user_attention',
      'browser_element_comments',
      'browser_tabs',
      'browser_new_tab',
      'browser_select_tab',
      'browser_close_tab',
      'browser_navigate',
      'browser_history',
      'browser_snapshot',
      'browser_public_outcome',
      'browser_find',
      'browser_click',
      'browser_dialog',
      'browser_type',
      'browser_select',
      'browser_fill_form',
      'browser_steps',
      'browser_hover',
      'browser_drag',
      'browser_scroll',
      'browser_press',
      'browser_file_upload',
      'browser_wait',
      'browser_screenshot',
      'browser_video',
      'browser_downloads',
      'wallet_list',
      'wallet_balance',
      'wallet_prepare_transaction',
      'wallet_request',
      'wallet_request_status',
      'wallet_page_requests',
      'wallet_cancel_request'
    ])
    expect(qa).toEqual(expect.arrayContaining(browse))
    expect(qa).toContain('browser_accessibility_audit')
    expect(qa).toContain('browser_computed_accessibility')
    expect(browse).not.toContain('browser_computed_accessibility')
    expect(qa).toContain('browser_wheel')
    expect(qa).toContain('browser_screenshot_save')
    expect(browse).not.toContain('browser_screenshot_save')
    expect(qa).toContain('browser_hold_key')
    expect(qa).toContain('browser_key_sequence')
    expect(browse).not.toContain('browser_key_sequence')
    expect(qa).toContain('browser_frame_stream')
    expect(browse).not.toContain('browser_frame_stream')
    expect(qa).toContain('browser_touch')
    expect(qa).toContain('browser_file_drop')
    expect(browse).not.toContain('browser_file_drop')
    expect(qa).toContain('browser_insert_text')
    expect(browse).not.toContain('browser_insert_text')
    expect(qa).toContain('browser_fill_from_file')
    expect(browse).not.toContain('browser_fill_from_file')
    expect(qa).toContain('browser_fixed_date')
    expect(browse).not.toContain('browser_fixed_date')
    expect(qa).toContain('browser_download_copy')
    expect(browse).not.toContain('browser_download_copy')
    expect(qa).toContain('browser_virtual_passkey')
    expect(browse).not.toContain('browser_virtual_passkey')
    expect(browse).not.toContain('browser_hold_key')
    expect(browse).not.toContain('browser_touch')
    expect(browse).not.toContain('browser_wheel')
    expect(qa).toContain('browser_audit_receipts')
    expect(qa).toContain('browser_task_runs')
    expect(qa).toContain('browser_reconciliation')
    expect(qa).toContain('browser_preflight')
    expect(qa).toContain('browser_continuity')
    expect(qa).toContain('browser_network_request')
    expect(qa).toContain('browser_webmcp')
    expect(browse).not.toContain('browser_webmcp')
    expect(qa).toContain('browser_developer_tools')
    expect(browse).not.toContain('browser_developer_tools')
    expect(qa).not.toContain('browser_evaluate')
    expect(all).toEqual(BROWSER_TOOL_CATALOG.map(({ name }) => name))
    expect(new Set(all).size).toBe(all.length)
    expect(all.some((name) => /approve|decrypt|export|private|seed|mnemonic/i.test(name))).toBe(false)
  })

  it('publishes complete, conservative display and safety metadata for every tool', () => {
    expect(BROWSER_TOOL_CATALOG).toHaveLength(110)
    for (const tool of BROWSER_TOOL_CATALOG) {
      expect(tool.title, tool.name).toMatch(/\S/)
      expect(tool.annotations, tool.name).toEqual({
        readOnlyHint: expect.any(Boolean),
        destructiveHint: expect.any(Boolean),
        idempotentHint: expect.any(Boolean),
        openWorldHint: expect.any(Boolean)
      })
    }

    expect(BROWSER_TOOL_CATALOG
      .filter(({ annotations }) => annotations.readOnlyHint)
      .map(({ name }) => name))
      .toEqual([
        'browser_preflight',
        'browser_reconciliation',
        'browser_status',
        'browser_user_attention',
        'browser_tabs',
        'browser_storage_usage',
        'browser_indexeddb',
        'browser_pwa',
        'browser_snapshot',
        'browser_public_outcome',
        'browser_find',
        'browser_element_inspect',
        'browser_image_state',
        'browser_media_state',
        'browser_generate_locator',
        'browser_wait',
        'browser_accessibility_audit',
        'browser_computed_accessibility',
        'browser_quality_audit',
        'browser_design_overview',
        'browser_page_metadata',
        'browser_security',
        'browser_debug_report',
        'browser_network_wait',
        'browser_network_search',
        'browser_network_request',
        'wallet_request_status',
        'wallet_page_requests'
      ])

    expect(BROWSER_TOOL_CATALOG
      .filter(({ annotations }) => annotations.readOnlyHint && annotations.openWorldHint)
      .map(({ name }) => name))
      .toContain('browser_snapshot')
    expect(BROWSER_TOOL_CATALOG.find(({ name }) => name === 'browser_click')?.annotations)
      .toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true })
    expect(BROWSER_TOOL_CATALOG.find(({ name }) => name === 'browser_pdf_save')?.annotations)
      .toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true })
    expect(BROWSER_TOOL_CATALOG.find(({ name }) => name === 'wallet_request')?.annotations)
      .toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true })
    expect(BROWSER_TOOL_CATALOG.find(({ name }) => name === 'browser_webmcp')?.annotations)
      .toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true })
  })

  it('classifies every non-read tool explicitly and normalizes mixed-action aliases', () => {
    expect(() => assertMcpCapabilityClassificationContract()).not.toThrow()
    expect(() => assertMcpCapabilityClassificationContract([
      ...BROWSER_TOOL_CATALOG,
      {
        ...BROWSER_TOOL_CATALOG.find(tool => tool.name === 'browser_show')!,
        name: 'browser_future_mutation'
      }
    ])).toThrow('missing operation class: browser_future_mutation')

    expect(mcpCapabilityAction('browser_console', {})).toBe('list')
    expect(mcpCapabilityAction('browser_console', { clear: true })).toBe('clear')
    expect(mcpCapabilityAction('browser_downloads', {})).toBe('list')
    expect(mcpCapabilityAction('browser_downloads', { action: 'cancel' })).toBe('cancel')
    expect(mcpCapabilityOperationClass('browser_pwa_lifecycle', { action: 'get' })).toBe('read')
    for (const action of ['start', 'stop', 'clear']) expect(mcpCapabilityOperationClass('browser_pwa_lifecycle', { action })).toBe('browser-state')
    expect(mcpCapabilityOperationClass('browser_live_region', { action: 'get' })).toBe('read')
    for (const action of ['start', 'stop', 'clear']) expect(mcpCapabilityOperationClass('browser_live_region', { action, selector: '#status' })).toBe('browser-state')
    expect(mcpCapabilityOperationClass('browser_video', { action: 'get' })).toBe('read')
    expect(mcpCapabilityOperationClass('browser_video', { action: 'start' })).toBe('browser-state')
    expect(mcpCapabilityOperationClass('browser_video', { action: 'export' })).toBe('external-request')
    expect(mcpCapabilityOperationClass('browser_video', { action: 'import-audio' })).toBe('external-request')
    expect(mcpCapabilityOperationClass('browser_video', { action: 'remove-audio' })).toBe('browser-state')
    // It reads a local file the person did not hand over, like browser_file_upload.
    expect(mcpCapabilityOperationClass('browser_fill_from_file', { selector: '#notes', path: '/tmp/notes.txt', expectedOrigin: 'https://app.example' })).toBe('external-request')
    // Listing downloads is a read; writing a copy of one to disk is not.
    expect(mcpCapabilityOperationClass('browser_download_copy', { downloadId: 'download', directory: '/tmp', filename: 'copy.txt' })).toBe('external-request')
    // Reading a virtual passkey's status is a read; attaching, configuring or stopping one changes the tab.
    expect(mcpCapabilityOperationClass('browser_virtual_passkey', { action: 'status', origin: 'http://localhost:3000' })).toBe('read')
    expect(mcpCapabilityOperationClass('browser_virtual_passkey', { action: 'start', origin: 'http://localhost:3000' })).toBe('browser-state')
    expect(mcpCapabilityOperationClass('browser_network_routes', { action: 'set-enabled', routeId: 'retained', enabled: false })).toBe('network')
    expect(mcpCapabilityArgumentValueDigest(true)).not.toBe(mcpCapabilityArgumentValueDigest(false))
    expect(mcpCapabilityOperationClass('browser_console', {})).toBe('read')
    expect(mcpCapabilityOperationClass('browser_console', { clear: true })).toBe('browser-state')
    expect(mcpCapabilityOperationClass('browser_network', {})).toBe('read')
    expect(mcpCapabilityOperationClass('browser_network', { clear: true })).toBe('network')
    expect(mcpCapabilityOperationClass('browser_webmcp', { action: 'list' })).toBe('read')
    expect(mcpCapabilityOperationClass('browser_webmcp', { action: 'call' })).toBe('interact')
  })

  it('uses Browser Essentials for new profiles and accepts only named tool sets', () => {
    expect(DEFAULT_MCP_TOOL_SET).toBe('essentials')
    expect(['essentials', 'qa', 'complete'].every(isMcpToolSet)).toBe(true)
    expect(isMcpToolSet('browse')).toBe(false)
    expect(isMcpToolSet(['essentials'])).toBe(false)
    expect(isMcpToolSet(null)).toBe(false)
  })

  it('pins model-facing catalog metadata for each connection until reconnect', async () => {
    server = new McpHttpServer({} as never, {
      host: '127.0.0.1',
      port: 0,
      version: 'test',
      toolSet: 'essentials',
      showWindowInactive: () => undefined,
      getUserAttention: () => null,
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never,
      history: {} as never,
      siteData: {} as never
    })
    const endpoint = await server.start()
    const connect = async (name: string): Promise<Client> => {
      const client = new Client({ name, version: '1.0.0' })
      clients.push(client)
      await client.connect(new StreamableHTTPClientTransport(new URL(endpoint)))
      return client
    }
    const [firstClient, secondClient] = await Promise.all([connect('first'), connect('second')])
    const [firstEssentials, secondEssentials] = await Promise.all([firstClient.listTools(), secondClient.listTools()])

    const listedMetadata = (tools: typeof firstEssentials.tools) => tools
      .map(({ name, title, annotations }) => ({ name, title, annotations }))
      .sort((left, right) => left.name.localeCompare(right.name))
    const catalogMetadata = (toolSet: Parameters<typeof mcpToolCatalogForSet>[0]) => (
      mcpToolCatalogForSet(toolSet)
        .map(({ name, title, annotations }) => ({ name, title, annotations }))
        .sort((left, right) => left.name.localeCompare(right.name))
    )

    expect(new Set(firstEssentials.tools.map(({ name }) => name))).toEqual(
      new Set(mcpToolCatalogForSet('essentials').map(({ name }) => name))
    )
    expect(listedMetadata(firstEssentials.tools)).toEqual(catalogMetadata('essentials'))
    expect(secondEssentials.tools).toEqual(firstEssentials.tools)
    await expect(firstClient.callTool({ name: 'browser_accessibility_audit', arguments: {} }))
      .resolves.toMatchObject({
        isError: true,
        content: [{ type: 'text', text: expect.stringMatching(/not found|disabled/i) }]
      })

    server.setToolSet('qa')
    const [firstAfterChange, secondAfterChange, qaClient] = await Promise.all([
      firstClient.listTools(),
      secondClient.listTools(),
      connect('qa-after-settings-change')
    ])
    expect(firstAfterChange.tools).toEqual(firstEssentials.tools)
    expect(secondAfterChange.tools).toEqual(secondEssentials.tools)
    const qa = await qaClient.listTools()
    expect(new Set(qa.tools.map(({ name }) => name))).toEqual(
      new Set(mcpToolCatalogForSet('qa').map(({ name }) => name))
    )
    expect(listedMetadata(qa.tools)).toEqual(catalogMetadata('qa'))

    server.setToolSet('complete')
    expect((await qaClient.listTools()).tools).toEqual(qa.tools)
    const completeClient = await connect('complete-after-settings-change')
    const complete = await completeClient.listTools()
    expect(new Set(complete.tools.map(({ name }) => name))).toEqual(
      new Set(BROWSER_TOOL_CATALOG.map(({ name }) => name))
    )
    expect(listedMetadata(complete.tools)).toEqual(catalogMetadata('complete'))
    expect(JSON.stringify(firstEssentials.tools).length).toBeLessThan(JSON.stringify(complete.tools).length / 2)
    // Every agent reads these definitions before its first call. Shorten another text rather than raise the number.
    const definitions = firstEssentials.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))
    expect(JSON.stringify(definitions).length).toBeLessThan(56_000)

    // A misspelled field must be an error the agent can read, at any depth, never a call that runs without it.
    expect(complete.tools.flatMap(({ name, inputSchema }) => objectsTakingUnknownFields(inputSchema, name))).toEqual([])
    for (const name of ['browser_type', 'browser_workspaces', 'browser_human_waiting']) {
      const answer = await completeClient.callTool({ name, arguments: { misspelled: true } })
      expect(answer.isError, name).toBe(true)
      expect(JSON.stringify(answer.content), name).toContain('misspelled')
    }
  })

  it('keeps the transport-session cap under concurrent initialization', async () => {
    server = new McpHttpServer({} as never, {
      host: '127.0.0.1', port: 0, version: 'test', toolSet: 'essentials',
      showWindowInactive: () => undefined,
      getUserAttention: () => null,
      requestUserAttention: async (request) => ({ ...request, id: 'request', requestedAt: new Date().toISOString() }),
      bookmarks: {} as never, history: {} as never, siteData: {} as never
    })
    const endpoint = await server.start()
    const sessions = (server as unknown as { transportSessions: Map<string, unknown> }).transportSessions
    for (let index = 0; index < 100; index += 1) {
      sessions.set(`fixture-${index}`, {
        server: { close: vi.fn(async () => undefined) },
        transport: { close: vi.fn(async () => undefined) },
        client: { id: `fixture-${index}`, name: 'fixture', lastSeenAt: '', requestCount: 0, activeRequests: 0 },
        setToolSet: vi.fn()
      })
    }
    const newcomers = [0, 1].map((index) => {
      const client = new Client({ name: `concurrent-${index}`, version: '1.0.0' })
      clients.push(client)
      return client.connect(new StreamableHTTPClientTransport(new URL(endpoint)))
    })

    await Promise.all(newcomers)
    expect(sessions.size).toBe(100)
  })
})
