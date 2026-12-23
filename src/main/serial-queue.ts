/** Runs operations one after another, in the order they were asked for. One that fails does not stop the next. */
export class SerialQueue {
  private tail: Promise<void> = Promise.resolve()

  run<T>(operation: () => T | Promise<T>): Promise<T> {
    const result = this.tail.then(operation)
    this.tail = result.then(() => undefined, () => undefined)
    return result
  }

  /** Resolves once nothing is left to run, also of what was asked for meanwhile; never fails. */
  async settled(): Promise<void> {
    let tail: Promise<void>
    do {
      tail = this.tail
      await tail
    } while (tail !== this.tail)
  }
}
