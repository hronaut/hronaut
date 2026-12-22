import { access, lstat } from 'node:fs/promises'

/** A finished download's file, with its identity as Hronaut saw it when the download completed. */
export interface CompletedDownloadFile {
  savePath: string
  /**
   * Device, inode, and modification and change times in nanoseconds, as decimal strings so no precision is lost.
   * Any write or metadata change moves the change time, which programs cannot set back.
   */
  identity: { dev: string; ino: string; size: number; mtimeNs: string; ctimeNs: string }
}

/** Whether a finished download's file is still there. Only a missing file counts as gone; one Hronaut may not read stays. */
export async function fileStillThere(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code
    return code !== 'ENOENT' && code !== 'ENOTDIR'
  }
}

/** The completed file's identity, without following a symbolic link; anything but a regular file has none. */
export function completedFileIdentity(savePath: string): Promise<CompletedDownloadFile['identity'] | undefined> {
  return lstat(savePath, { bigint: true }).then(
    info => info.isFile()
      ? { dev: String(info.dev), ino: String(info.ino), size: Number(info.size), mtimeNs: String(info.mtimeNs), ctimeNs: String(info.ctimeNs) }
      : undefined,
    () => undefined
  )
}
