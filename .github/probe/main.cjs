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
  for (const size of [1, 1200]) for (const T of [BaseWindow, BrowserWindow]) {
    const h = new T({ show: false, width: size, height: size, frame: false, focusable: false, skipTaskbar: true }); const v = await mk(); await res('detached', v); draw(v, h)
    console.log('first frame ms', await Promise.race([v.first, sleep(3000)])); await res(`${T.name} ${size}`, v); await cap('drawn', v)
    const q = await mk(still); draw(q, h); console.log('still first frame', await Promise.race([q.first, sleep(3000)])); await cap('still', q)
    const vs = [v]; for (let i = 0; i < 2; i++) { const x = await mk(); draw(x, h); vs.push(x) } await res('three stacked', ...vs)
    v.webContents.debugger.attach('1.3'); const t = Date.now(); await Promise.race([v.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 50, y: 50, deltaX: 0, deltaY: 100 }), sleep(4000)]); await sleep(300); console.log('wheel', Date.now() - t, await v.webContents.executeJavaScript('wheels+" y"+scrollY')); v.webContents.debugger.detach()
    rest(v); h.contentView.removeChildView(v); await res('rested', v)
    const w = new BrowserWindow({ width: 1200, height: 800 }); await w.loadURL('data:text/html,shell'); w.contentView.addChildView(v); v.setVisible(true); await res('shown in main', v)
    w.hide(); await res('main hidden', v); draw(v, h); await res('drawn from hidden main', v); await cap('drawn', v); rest(v); w.contentView.addChildView(v); w.show(); await res('main shown again', v); await cap('main', v)
    const bg = await mk(); draw(bg, h); await res('drawn while main visible', bg); console.log('host visible', h.isVisible(), 'main focused', w.isFocused())
    w.destroy(); h.destroy()
  }
  app.exit()
})
