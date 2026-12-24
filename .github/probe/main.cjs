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
  const vs = []; for (let i = 0; i < 4; i++) { const v = await mk(); console.log('first', i, await draw(v)); vs.push(v) }
  for (const state of ['shown', 'hidden', 'minimized']) {
    if (state === 'hidden') w.hide(); if (state === 'minimized') { w.show(); w.minimize() } await sleep(500)
    console.log('R', state, JSON.stringify(await Promise.all(vs.map(rate))), await cap(vs[3]))
  }
  await vs[3].webContents.loadURL(`http://localhost:${port}/`); await sleep(300); console.log('R other site', await rate(vs[3]))
  const s = await mk('/still'); console.log('still first', await draw(s), await cap(s)); s.setBounds({ x: 10, y: 50, width: 700, height: 500 }); await sleep(300); console.log('R resized', await s.webContents.executeJavaScript('innerWidth+"x"+innerHeight'))
  app.exit()
})
