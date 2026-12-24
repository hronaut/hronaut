const { app, BaseWindow, BrowserWindow, WebContentsView } = require('electron')
const page = (c) => 'data:text/html,' + encodeURIComponent(`<body style="background:${c};margin:0"><style>#a{width:50px;height:50px;background:red;animation:m 1s infinite}@keyframes m{to{transform:translateX(300px)}}</style><div id=a></div><div style="height:3000px"></div><script>window.raf=0;window.wheels=0;addEventListener('wheel',()=>wheels++);(function f(){raf++;requestAnimationFrame(f)})()</script>`)
const still = 'data:text/html,' + encodeURIComponent('<body style="background:#00f">still')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const B = { x: 0, y: 50, width: 1000, height: 600 }
app.on('window-all-closed', () => {})
process.on('unhandledRejection', e => console.log('REJ', e.message))
app.whenReady().then(async () => {
  const mk = async (url = page('#0a0')) => { const v = new WebContentsView(); v.setBounds(B); await v.webContents.loadURL(url); return v }
  const r1 = async v => { const g = () => v.webContents.executeJavaScript('raf'); const a = await g(); await sleep(1200); return Math.round((await g() - a) / 1.2) }
  const res = async (n, ...vs) => { await sleep(200); console.log('R', n, JSON.stringify(await Promise.all(vs.map(r1))), (await Promise.all(vs.map(v => v.webContents.executeJavaScript('document.visibilityState+" "+innerWidth+"x"+innerHeight')))).join()) }
  const draw = (v, host, i) => { v.first = new Promise(r => { host.contentView.addChildView(v, i); v.setVisible(true); v.webContents.setBackgroundThrottling(true); v.webContents.setBackgroundThrottling(false); v.n = 0; const t = Date.now(); v.webContents.beginFrameSubscription(false, () => { if (!v.n++) r(Date.now() - t) }); v.webContents.invalidate() }) }
  const rest = v => { v.webContents.endFrameSubscription(); v.webContents.setBackgroundThrottling(true) }
  const cap = async (n, v) => { const t = Date.now(); const im = await Promise.race([v.webContents.capturePage().catch(e => e.message), sleep(4000)]); console.log('CAP', n, Date.now() - t, im?.getSize ? JSON.stringify(im.getSize()) + [...im.toBitmap().subarray(-4)] : im) }
  console.log('platform', process.platform, process.versions.electron)
  const host = () => new BaseWindow({ show: false, width: 1, height: 1, frame: false, focusable: false, skipTaskbar: true })
  const ev = v => v.webContents.executeJavaScript("window.ev=[];document.addEventListener('visibilitychange',()=>ev.push(document.visibilityState))")
  const evs = async (n, v) => console.log('R events', n, JSON.stringify(await v.webContents.executeJavaScript('ev')))
  const first = v => Promise.race([v.first, sleep(3000)])
  const w = new BrowserWindow({ width: 1200, height: 800 }); await w.loadURL('data:text/html,shell')
  { const vs = []; for (let i = 0; i < 4; i++) { const v = await mk(); draw(v, host()); vs.push(v); console.log('first own', i, await first(v)) } await res('own host each, main visible', ...vs); for (const v of vs) v.webContents.close() }
  { const h = host(); const vs = []; for (let i = 0; i < 3; i++) { const v = await mk(); draw(v, h); vs.push(v) } await res('shared', ...vs)
    const x = vs[2]; const wc = x.webContents
    const tries = { visToggle: () => { x.setVisible(false); x.setVisible(true) }, bt: () => { wc.setBackgroundThrottling(true); wc.setBackgroundThrottling(false) }, bounds: () => { x.setBounds({ ...B, width: 999 }); x.setBounds(B) }, resub: () => { wc.endFrameSubscription(); wc.beginFrameSubscription(false, () => {}) }, capture: () => wc.capturePage(), embed: () => wc.setEmbedder?.(w.webContents), reattach: () => { h.contentView.removeChildView(x); h.contentView.addChildView(x) }, resize: () => { h.setSize(1500, 900) }, otherHost: () => { const o = host(); o.contentView.addChildView(x) }, otherHostRedraw: () => { rest(x); const o = host(); draw(x, o) } }
    for (const [n, f] of Object.entries(tries)) { await f(); await res('  kick ' + n, x) } for (const v of vs) v.webContents.close() }
  { const v = await mk(still); draw(v, host()); console.log('still own', await first(v)); await cap('still own', v); v.webContents.close() }
  { const v = await mk(); await ev(v); const h = host(); await cap('detached plain', v); await evs('detached capture', v); h.contentView.addChildView(v); v.setVisible(true); await cap('hidden host plain', v); await sleep(300); await evs('hidden host capture', v); await cap('hidden host plain 2', v); v.webContents.close() }
  { const v = await mk(); await ev(v); const h = host(); h.contentView.addChildView(v); v.setVisible(true); let n = 0; const t = Date.now(); v.webContents.beginFrameSubscription(false, () => { if (!n++) console.log('first plain sub', Date.now() - t) }); v.webContents.invalidate(); await sleep(1500); await evs('plain sub', v); await res('plain sub n=' + n, v) }
  app.exit()
})
