import { spawn } from 'node:child_process'
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { encode } from 'gpt-tokenizer/encoding/o200k_base'
import { startSite } from './site.ts'

/**
 * What a browser MCP server puts in front of a model, and how long its calls take, for the same tasks on the same
 * pages. There is no model in the loop: each task is a fixed sequence of the server's own tools, the shortest one its
 * documentation leads to, and it counts only when the last answer proves the task done.
 */
const { values: options } = parseArgs({ options: {
  hronaut: { type: 'string' }, chrome: { type: 'string' }, runs: { type: 'string', default: '10' }, output: { type: 'string', default: 'results.json' }
} })
if (!options.hronaut) throw new Error('Pass --hronaut <the Hronaut executable, or a built checkout>')

const tokens = (text: string): number => encode(text).length
const environment = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined))

type Call = (name: string, input: Record<string, unknown>) => Promise<string>
interface Task { open: string; proof: string; run: (call: Call, url: string) => Promise<string> }
interface Browser {
  name: string
  setup: string
  /** The npm package whose version is measured; Hronaut reports its own. */
  package?: string
  connect: () => Promise<{ client: Client; stop: () => Promise<void> }>
  /** What the server needs once per session before any page tool. */
  begin?: (call: Call) => Promise<Record<string, unknown>>
  tasks: Record<string, Task['run']>
}

const pages: Record<string, { path: string; proof: string; title: string }> = {
  read: { path: '/article', proof: 'Wholesale question 3', title: 'Read a help page with eight sections' },
  form: { path: '/checkout', proof: 'Order placed for Ada Lovelace, Poland', title: 'Fill in a checkout form, send it and read the confirmation' },
  table: { path: '/orders', proof: 'Opened order 1150', title: 'Find one of 200 orders, open it and read the confirmation' },
  debug: { path: '/cart', proof: 'coupon_expired', title: 'Find why a button fails: the exception and the failed response body' }
}

const match = (text: string, pattern: RegExp): string => {
  const found = pattern.exec(text)?.[1]
  if (!found) throw new Error(`Nothing matches ${pattern} in:\n${text.slice(0, 2_000)}`)
  return found
}

const stdio = async (args: string[]): Promise<{ client: Client; stop: () => Promise<void> }> => {
  const client = new Client({ name: 'browser-mcp-benchmark', version: '1.0.0' })
  await client.connect(new StdioClientTransport({ command: process.execPath, args, env: environment, stderr: 'ignore' }))
  return { client, stop: () => client.close() }
}

const playwright: Browser = {
  name: 'Playwright MCP',
  setup: 'defaults, --isolated',
  package: '@playwright/mcp',
  connect: () => stdio(['node_modules/@playwright/mcp/cli.js', '--isolated', '--no-sandbox', ...(options.chrome ? ['--executable-path', options.chrome] : [])]),
  tasks: {
    read: async (call, url) => { await call('browser_navigate', { url }); return call('browser_snapshot', {}) },
    form: async (call, url) => {
      await call('browser_navigate', { url })
      const page = await call('browser_snapshot', {})
      const field = (role: string, name: string): string => match(page, new RegExp(`${role} "${name}".*?\\[ref=(\\w+)\\]`))
      await call('browser_fill_form', { fields: [
        { name: 'Full name', type: 'textbox', target: field('textbox', 'Full name'), value: 'Ada Lovelace' },
        { name: 'Email', type: 'textbox', target: field('textbox', 'Email'), value: 'ada@example.com' },
        { name: 'Address', type: 'textbox', target: field('textbox', 'Address'), value: '1 Main Street' },
        { name: 'Country', type: 'combobox', target: field('combobox', 'Country'), value: 'Poland' },
        { name: 'Terms', type: 'checkbox', target: field('checkbox', 'I accept the terms'), value: 'true' }
      ] })
      // The click's answer already carries what changed on the page.
      return call('browser_click', { element: 'Place order', target: field('button', 'Place order') })
    },
    table: async (call, url) => {
      await call('browser_navigate', { url })
      const found = await call('browser_find', { text: 'Open order 1150' })
      return call('browser_click', { element: 'Open order 1150', target: match(found, /button "Open order 1150".*?\[ref=(\w+)\]/) })
    },
    debug: async (call, url) => {
      await call('browser_navigate', { url })
      const page = await call('browser_snapshot', {})
      await call('browser_click', { element: 'Apply coupon', target: match(page, /button "Apply coupon".*?\[ref=(\w+)\]/) })
      const problems = await call('browser_console_messages', { level: 'error' })
      const requests = await call('browser_network_requests', {})
      const body = await call('browser_network_request', { index: Number(match(requests, /(\d+)\. \[GET\] \S+coupon/)), part: 'response-body' })
      return /percent/.test(problems) ? body : ''
    }
  }
}

const devtools: Browser = {
  name: 'Chrome DevTools MCP',
  setup: 'defaults, --isolated, usage statistics off',
  package: 'chrome-devtools-mcp',
  connect: () => stdio(['node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js',
    '--isolated', '--no-usage-statistics', '--chromeArg=--no-sandbox', ...(options.chrome ? ['--executablePath', options.chrome] : [])]),
  begin: async call => ({ pageId: Number(match(await call('list_pages', {}), /^(\d+):/m)) }),
  tasks: {
    read: async (call, url) => { await call('navigate_page', { url }); return call('take_snapshot', {}) },
    form: async (call, url) => {
      await call('navigate_page', { url })
      const page = await call('take_snapshot', {})
      const uid = (role: string, name: string): string => match(page, new RegExp(`uid=(\\S+) ${role} "${name}"`))
      await call('fill_form', { elements: [
        { uid: uid('textbox', 'Full name'), value: 'Ada Lovelace' }, { uid: uid('textbox', 'Email'), value: 'ada@example.com' },
        { uid: uid('textbox', 'Address'), value: '1 Main Street' }, { uid: uid('combobox', 'Country'), value: 'Poland' },
        { uid: uid('checkbox', 'I accept the terms'), value: 'true' }
      ] })
      return call('click', { uid: uid('button', 'Place order'), includeSnapshot: true })
    },
    table: async (call, url) => {
      await call('navigate_page', { url })
      const page = await call('take_snapshot', {})
      await call('click', { uid: match(page, /uid=(\S+) button "Open order 1150"/) })
      return call('wait_for', { text: ['Opened order 1150'] })
    },
    debug: async (call, url) => {
      await call('navigate_page', { url })
      const page = await call('take_snapshot', {})
      await call('click', { uid: match(page, /uid=(\S+) button "Apply coupon"/) })
      const problems = await call('list_console_messages', { types: ['error'] })
      const requests = await call('list_network_requests', { resourceTypes: ['fetch', 'xhr'] })
      const body = await call('get_network_request', { reqid: Number(match(requests, /reqid=(\d+) GET \S+coupon/)) })
      return /percent/.test(problems) ? body : ''
    }
  }
}

const hronaut = (toolSet: 'essentials' | 'qa'): Browser => ({
  name: `Hronaut (${toolSet} tools)`,
  setup: toolSet === 'essentials' ? 'defaults' : 'the QA tool set, chosen in Settings, which has the console and network tools',
  connect: async () => {
    const profile = await mkdtemp(join(tmpdir(), 'hronaut-benchmark-'))
    await writeFile(join(profile, 'settings.json'), JSON.stringify({ mcpToolSet: toolSet }))
    const token = 'browser-mcp-benchmark-local-token-only'
    const port = 7_990
    const target = resolve(options.hronaut!)
    const checkout = (await stat(target)).isDirectory()
    const app = spawn(checkout ? join(target, 'node_modules/.bin/electron') : target, ['--no-sandbox', ...(checkout ? [target] : [])], { stdio: 'ignore', env: {
      ...environment, HRONAUT_USER_DATA_DIR: profile, HRONAUT_MCP_PORT: String(port), HRONAUT_MCP_TOKEN: token
    } })
    const headers = { authorization: `Bearer ${token}` }
    for (let attempt = 0; attempt < 150; attempt += 1) {
      if (await fetch(`http://127.0.0.1:${port}/healthz`, { headers }).then(response => response.ok, () => false)) break
      await new Promise(done => setTimeout(done, 200))
    }
    const client = new Client({ name: 'browser-mcp-benchmark', version: '1.0.0' })
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), { requestInit: { headers } }))
    return { client, stop: async () => {
      await client.close()
      const ended = new Promise(done => app.once('exit', done))
      app.kill()
      await ended
    } }
  },
  begin: async call => {
    const workspaceId = JSON.parse(await call('browser_workspaces', { action: 'create', name: 'Benchmark' })).id as string
    await call('browser_new_tab', { workspaceId, active: true })
    return { workspaceId }
  },
  tasks: {
    read: (call, url) => call('browser_navigate', { url }),
    form: async (call, url) => {
      const page = await call('browser_navigate', { url })
      const field = (name: string): string => match(page, new RegExp(`\\[(e\\d+)\\] (?:input|select|button) "${name}`))
      await call('browser_fill_form', { fields: [
        { ref: field('Full name'), value: 'Ada Lovelace' }, { ref: field('Email'), value: 'ada@example.com' },
        { ref: field('Address'), value: '1 Main Street' }, { ref: field('Country'), value: 'Poland' }, { ref: field('I accept the terms'), value: true }
      ] })
      await call('browser_click', { ref: field('Place order') })
      return call('browser_snapshot', {})
    },
    table: async (call, url) => {
      await call('browser_navigate', { url, read: 'none' })
      const found = await call('browser_find', { query: 'Open order 1150' })
      await call('browser_click', { ref: match(found, /\[(e\d+)\] button \\"Open order 1150/) })
      return call('browser_find', { query: 'Opened order' })
    },
    ...(toolSet === 'qa' ? { debug: async (call: Call, url: string) => {
      const page = await call('browser_navigate', { url })
      await call('browser_click', { ref: match(page, /\[(e\d+)\] button "Apply coupon"/) })
      const problems = await call('browser_console', { level: 'error' })
      const requests = JSON.parse(await call('browser_network', { query: 'coupon' })) as { id: string }[]
      const body = await call('browser_network_request', { requestId: requests.at(-1)!.id })
      return /percent/.test(problems) ? body : ''
    } } : {})
  }
})

const median = (values: number[]): number => {
  const sorted = values.toSorted((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2
}

const packageVersion = async (name: string): Promise<string> => (
  JSON.parse(await readFile(join('node_modules', name, 'package.json'), 'utf8')) as { version: string }
).version

type Used = { calls: number; sent: number; received: number; milliseconds: number }
const unused = (): Used => ({ calls: 0, sent: 0, received: 0, milliseconds: 0 })

const { origin, server } = await startSite()
const runs = Number(options.runs)
const results = []
for (const browser of [playwright, devtools, hronaut('essentials'), hronaut('qa')]) {
  const measured = Object.fromEntries(Object.keys(browser.tasks).map(id => [id, [] as Used[]]))
  const sessions: Used[] = []
  let about = {}
  // Every run starts the server and its browser again, so no run reads console or network entries an earlier one left.
  for (let run = 0; run < runs; run += 1) {
    const { client, stop } = await browser.connect()
    try {
      let used = unused()
      let scope: Record<string, unknown> = {}
      const call: Call = async (name, input) => {
        const sent = { ...scope, ...input }
        const started = performance.now()
        const result = await client.callTool({ name, arguments: sent }) as CallToolResult
        used.milliseconds += performance.now() - started
        const text = result.content.map(item => item.type === 'text' ? item.text : '').join('\n')
        if (result.isError) throw new Error(`${browser.name} ${name}: ${text}`)
        used.calls += 1; used.sent += tokens(JSON.stringify({ name, input: sent })); used.received += tokens(text)
        return text
      }
      if (browser.begin) scope = await browser.begin(call)
      sessions.push(used)
      used = unused()
      // One page load warms the browser up and does not count.
      await browser.tasks.read!(call, origin + pages.read!.path)
      for (const [id, task] of Object.entries(browser.tasks)) {
        used = unused()
        const answer = await task(call, origin + pages[id]!.path)
        if (!answer.includes(pages[id]!.proof)) throw new Error(`${browser.name} did not finish ${id}:\n${answer.slice(0, 1_500)}`)
        measured[id]!.push(used)
      }
      const { tools } = await client.listTools()
      const definitions = JSON.stringify(tools.map(tool => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema })))
      about = {
        tools: tools.length,
        version: browser.package ? await packageVersion(browser.package) : client.getServerVersion()?.version,
        definitionTokens: tokens(definitions) + tokens(client.getInstructions() ?? '')
      }
    } finally {
      await stop()
    }
  }
  const middle = (all: Used[], key: keyof Used): number => Math.round(median(all.map(one => one[key])))
  results.push({
    browser: browser.name, setup: browser.setup, ...about as { tools: number; version: string; definitionTokens: number },
    session: {
      calls: middle(sessions, 'calls'), sent: middle(sessions, 'sent'),
      received: middle(sessions, 'received'), milliseconds: middle(sessions, 'milliseconds')
    },
    tasks: Object.fromEntries(Object.entries(measured).map(([id, all]) => [id, {
      calls: middle(all, 'calls'), sentTokens: middle(all, 'sent'), receivedTokens: middle(all, 'received'),
      milliseconds: middle(all, 'milliseconds'), allMilliseconds: all.map(one => Math.round(one.milliseconds))
    }]))
  })
}
server.close()
await writeFile(options.output, `${JSON.stringify({ measuredAt: new Date().toISOString().slice(0, 10), tokenizer: 'o200k_base', runs, results }, null, 2)}\n`)
for (const result of results) {
  console.log(`${result.browser} ${result.version}: ${result.tools} tools, ${result.definitionTokens} tokens of definitions,`,
    `session ${JSON.stringify(result.session)}`)
  for (const [id, task] of Object.entries(result.tasks)) console.log(' ', id, JSON.stringify(task))
}
process.exit(0)
