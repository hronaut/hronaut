import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { BrowserPerformanceReport } from '../../src/shared/types.js'
import { expect, test, text } from './capability-fixtures.js'

test('a performance report sums up the custom DevTools tracks a page puts its measures on', async ({ capabilities }) => {
  const { client, tabId } = capabilities
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
    expect(result.isError, text(result)).not.toBe(true)
    return JSON.parse(text(result)) as unknown
  }
  await call('browser_evaluate', { script: `(() => {
    const measure = (name, start, end, devtools) => performance.measure(name, { start, end, detail: { devtools, secret: 'private-detail-canary' } });
    measure('render cart', 10, 40, { dataType: 'track-entry', track: 'Components', trackGroup: 'Shop' });
    measure('render list', 50, 60, { dataType: 'track-entry', track: 'Components', trackGroup: 'Shop' });
    measure('load', 0, 5, { dataType: 'track-entry', track: 'Network queue' });
    performance.measure('untracked', { start: 0, end: 100 });
    performance.mark('ready', { detail: 'plain text' });
    return true;
  })()` })
  const report = await call('browser_performance', { settleMs: 0 }) as BrowserPerformanceReport
  expect(report.userTimings.tracks).toEqual([
    { track: 'Components', trackGroup: 'Shop', count: 2, totalDurationMs: 40, longest: { name: 'render cart', startTimeMs: 10, durationMs: 30 } },
    { track: 'Network queue', count: 1, totalDurationMs: 5, longest: { name: 'load', startTimeMs: 0, durationMs: 5 } }
  ])
  expect(report.userTimings.entries.find(entry => entry.name === 'render cart')).toMatchObject({ type: 'measure', track: 'Components', trackGroup: 'Shop' })
  expect(report.userTimings.entries.find(entry => entry.name === 'untracked')).not.toHaveProperty('track')
  expect(JSON.stringify(report)).not.toContain('private-detail-canary')
})
