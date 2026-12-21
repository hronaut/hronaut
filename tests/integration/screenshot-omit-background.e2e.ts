import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { expect, test, text } from './capability-fixtures.js'

test('a screenshot without the page background is transparent where the page paints nothing', async ({ capabilities, electronApp }) => {
  const { client, tabId } = capabilities
  const call = async (name: string, args: Record<string, unknown>) => await client.callTool({ name, arguments: { tabId, ...args } }) as CallToolResult
  const prepared = await call('browser_evaluate', { script: `(() => {
    document.documentElement.style.background = document.body.style.background = 'none';
    document.body.innerHTML = '<div id="badge" style="position:absolute;left:20px;top:20px;width:80px;height:80px"><div style="width:40px;height:80px;background:rgb(0,128,255)"></div></div>';
    return true;
  })()` })
  expect(prepared.isError, text(prepared)).not.toBe(true)
  // The colours of the painted left half and the empty right half, as RGBA.
  const halves = async (result: CallToolResult) => {
    expect(result.isError, text(result)).not.toBe(true)
    const image = result.content.find(item => item.type === 'image') as { data: string; mimeType: string }
    expect(image.mimeType).toBe('image/png')
    return electronApp.evaluate(({ nativeImage }, data) => {
      const decoded = nativeImage.createFromBuffer(Buffer.from(data, 'base64'))
      const { width, height } = decoded.getSize()
      const bitmap = decoded.toBitmap()
      const pixel = (x: number) => {
        const at = (Math.floor(height / 2) * width + x) * 4
        return [bitmap[at + 2], bitmap[at + 1], bitmap[at], bitmap[at + 3]]
      }
      return [pixel(Math.floor(width / 4)), pixel(Math.floor(width * 3 / 4))]
    }, image.data)
  }
  expect(await halves(await call('browser_screenshot', { selector: '#badge', omitBackground: true }))).toEqual([[0, 128, 255, 255], [0, 0, 0, 0]])
  // The next capture has the white background again.
  expect(await halves(await call('browser_screenshot', { selector: '#badge', format: 'png' }))).toEqual([[0, 128, 255, 255], [255, 255, 255, 255]])

  const viewport = await call('browser_screenshot', { omitBackground: true })
  expect(viewport.isError).toBe(true)
  expect(text(viewport)).toContain('omitBackground supports an element, a clip or a full page')
  const jpeg = await call('browser_screenshot', { selector: '#badge', omitBackground: true, format: 'jpeg' })
  expect(jpeg.isError).toBe(true)
  expect(text(jpeg)).toContain('omitBackground needs a PNG')
})
