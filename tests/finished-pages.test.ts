import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { listOnlyFinishedPages } from './integration/finished-pages.js'

type ElectronPages = Parameters<typeof listOnlyFinishedPages>[0]

describe('pages an e2e test may look at', () => {
  it('leaves out a page until Electron announces it, so an evaluate that interrupts its constructor cannot crash the app', async () => {
    const existing = { id: 1 }
    const unfinished = { id: 2 }
    const pages = [existing]
    const app = new EventEmitter()
    const webContents = { getAllWebContents: () => [...pages] }
    await listOnlyFinishedPages({ app, webContents } as unknown as ElectronPages)

    pages.unshift(unfinished)
    expect(webContents.getAllWebContents()).toEqual([existing])

    let listedWhenAnnounced: unknown
    app.on('web-contents-created', () => { listedWhenAnnounced = webContents.getAllWebContents() })
    app.emit('web-contents-created', {}, unfinished)
    expect(listedWhenAnnounced).toEqual([unfinished, existing])
  })
})
