import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { isWindowsReservedFilename } from '../../../shared/portable-filename.js'
import { downloadExtension } from './download-extension.js'

/** The save paths handed to downloads that Chromium may not have created yet, so no two downloads get the same file. */
export class DownloadPathReservations {
  private readonly reserved = new Set<string>()

  constructor(private readonly platform: NodeJS.Platform) {}

  /** Reserves a path the person already chose. */
  reserve(path: string): void {
    this.reserved.add(this.key(path))
  }

  release(path: string): void {
    this.reserved.delete(this.key(path))
  }

  clear(): void {
    this.reserved.clear()
  }

  /** Reserves a free path in the folder for the file, numbered when its name is taken on disk or by another download. */
  reserveAvailable(filename: string, directory: string): string {
    const sourceFilename = basename(filename) || 'download'
    const safeFilename = isWindowsReservedFilename(sourceFilename)
      ? `download-${sourceFilename}`
      : sourceFilename
    const sourceExtension = downloadExtension(safeFilename)
    // An extension too long to keep with any of the name is cut along with it.
    const extension = Buffer.byteLength(sourceExtension) <= 200 ? sourceExtension : ''
    const stem = safeFilename.slice(0, safeFilename.length - extension.length)
    // Chromium's suggested name may be longer than file systems allow (255 bytes), which Chrome shortens only when it
    // picks the path itself, and a collision suffix needs room too. Shorten the name before its extension in one pass,
    // as a page can suggest a very long name, without splitting a Unicode character. A shortened name loses trailing
    // spaces and dots, which Windows would drop itself, and is named `download` when nothing else is left or prefixed
    // with it when it became a Windows device name.
    const fitted = (suffix: string): string => {
      if (Buffer.byteLength(stem) + Buffer.byteLength(suffix) <= 255) return stem + suffix
      let room = 255 - Buffer.byteLength(suffix)
      let kept = ''
      for (const character of stem) {
        room -= Buffer.byteLength(character)
        if (room < 0) break
        kept += character
      }
      const name = (kept.replace(/[ .]+$/, '') || 'download') + suffix
      return isWindowsReservedFilename(name) ? `download-${name}` : name
    }
    const direct = join(directory, fitted(extension))
    const directKey = this.key(direct)
    if (!existsSync(direct) && !this.reserved.has(directKey)) {
      this.reserved.add(directKey)
      return direct
    }
    for (let index = 1; index <= 9_999; index += 1) {
      const candidate = join(directory, fitted(` (${index})${extension}`))
      const candidateKey = this.key(candidate)
      if (existsSync(candidate) || this.reserved.has(candidateKey)) continue
      this.reserved.add(candidateKey)
      return candidate
    }
    throw new Error(`Could not allocate a unique download path for ${safeFilename}`)
  }

  /**
   * The default file systems of macOS and Windows treat names that differ only in letter case as the same file, and
   * macOS also names that differ only in Unicode normalization, so two downloads reserved as `Report.pdf` and
   * `report.pdf` would end up in one file there. Linux's usual file systems keep them apart.
   */
  private key(path: string): string {
    if (this.platform === 'darwin') return path.normalize('NFC').toLowerCase()
    return this.platform === 'win32' ? path.toLowerCase() : path
  }
}
