// Temporary: how many frames unseen pages draw on this system. Removed before the pull request is merged.
const { app, BaseWindow, BrowserWindow, WebContentsView } = require('electron')
const http = require('node:http')
const sleep = ms => new Promise(r => setTimeout(r, ms))
app.on('window-all-closed', () => {})
process.on('unhandledRejection', e => console.log('REJ', e.message))
app.whenReady().then(async () => {
  console.log('platform', process.platform, process.versions.electron)
  const port = await new Promise(r => { const s = http.createServer((q, x) => { x.setHeader('content-type', 'text/html'); x.end(q.url === '/still' ? 'still' : '<body style="background:#0a0"><p id=p>x<script>window.raf=0;(function f(){raf++;p.style.marginLeft=raf%100+"px";requestAnimationFrame(f)})()</script>') }).listen(0, () => r(s.address().port)) })
  const w = new BrowserWindow({ width: 1200, height: 800 }); await w.loadURL('data:text/html,shell')
  const draw = async (v) => {
    const c = v.webContents, t = Date.now(); v.host = new BaseWindow({ show: false, width: 1200, height: 800, frame: false, focusable: false, skipTaskbar: true })
    c.on('did-navigate', () => { c.setBackgroundThrottling(true); c.setBackgroundThrottling(false) })
    v.host.contentView.addChildView(v); v.setVisible(true); c.setBackgroundThrottling(true); c.setBackgroundThrottling(false)
    c.debugger.attach('1.3'); await c.debugger.sendCommand('Page.enable')
    const first = new Promise(r => c.debugger.on('message', (e, m, p) => { if (m !== 'Page.screencastFrame') return; r(Date.now() - t); setTimeout(() => c.debugger.sendCommand('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {}), 25) }))
    await c.debugger.sendCommand('Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 1 })
    return Promise.race([first, sleep(3000)])
  }
  const mk = async (path = '/') => { const v = new WebContentsView(); v.setBounds({ x: 10, y: 50, width: 1000, height: 600 }); await v.webContents.loadURL(`http://127.0.0.1:${port}${path}`); return v }
  const rate = async v => { const g = () => v.webContents.executeJavaScript('raf'); const a = await g(); await sleep(1500); return Math.round((await g() - a) / 1.5) }
  const cap = async v => { const t = Date.now(); const i = await Promise.race([v.webContents.capturePage().catch(e => e.message), sleep(4000)]); return `${Date.now() - t}ms ${i?.getSize ? JSON.stringify(i.getSize()) : i}` }
  const tog = c => { c.setBackgroundThrottling(true); c.setBackgroundThrottling(false) }
  const cast = async c => { await c.debugger.sendCommand('Page.stopScreencast').catch(() => {}); await c.debugger.sendCommand('Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 1 }) }
  const readd = v => { v.host.contentView.removeChildView(v); v.host.contentView.addChildView(v); v.setVisible(true); tog(v.webContents) }
  const end = async v => { v.webContents.removeAllListeners('dom-ready'); await v.webContents.debugger.sendCommand('Page.stopScreencast'); v.webContents.setBackgroundThrottling(true); v.host.contentView.removeChildView(v); v.host.destroy() }
  let n = 0
  const go = v => v.webContents.loadURL(`http://${++n % 2 ? 'localhost' : '127.0.0.1'}:${port}/`)
  const keep = await mk(); await draw(keep)
  w.hide(); await sleep(300)
  // What a page of the newest window needs after it went to another site.
  const once = { nothing() {}, toggle: v => tog(v.webContents), recast: v => cast(v.webContents), invalidate: v => v.webContents.invalidate(), visible: v => { v.setVisible(false); v.setVisible(true) }, readd, resize: v => { const b = v.getBounds(); v.setBounds({ ...b, width: b.width - 1 }); v.setBounds(b) }, capture: v => v.webContents.capturePage() }
  for (const [name, fix] of Object.entries(once)) {
    const v = await mk(); await draw(v); await sleep(300); const c = await cap(v); const before = await rate(v); await go(v); await sleep(300); const after = await rate(v); await fix(v); await sleep(200)
    console.log('R once', name, c.split(' ')[0], before, after, await rate(v), await rate(v), 'other', await rate(keep), await v.webContents.executeJavaScript('document.visibilityState')); await end(v)
  }
  for (const [name, options] of Object.entries({ noCapture: null, stayHidden: { stayHidden: true }, cdp: 'cdp' })) {
    const v = await mk(); await draw(v); await sleep(300)
    if (options === 'cdp') await v.webContents.debugger.sendCommand('Page.captureScreenshot'); else if (options) await v.webContents.capturePage(undefined, options)
    await go(v); await sleep(300); console.log('R control', name, await rate(v)); await end(v)
  }
  // The same, done as each navigation is reported; three changes of site.
  const events = { toggleDomReady: ['dom-ready', v => tog(v.webContents)], toggleLoad: ['did-finish-load', v => tog(v.webContents)], recastNavigate: ['did-navigate', v => cast(v.webContents)], recastDomReady: ['dom-ready', v => cast(v.webContents)], readdNavigate: ['did-navigate', readd], readdDomReady: ['dom-ready', readd], toggleNext: ['did-navigate', v => setTimeout(() => tog(v.webContents), 50)] }
  for (const [name, [event, fix]] of Object.entries(events)) {
    const v = await mk(); await draw(v); v.webContents.on(event, () => { void fix(v) }); await sleep(300)
    const r = []; for (let k = 0; k < 3; k++) { await cap(v); await go(v); await sleep(300); r.push(await rate(v)) }
    console.log('R event', name, JSON.stringify(r)); await end(v)
  }
  app.exit()
})
