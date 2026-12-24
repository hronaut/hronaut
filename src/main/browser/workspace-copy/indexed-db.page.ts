/** A stored value as JSON, with a tag for each type JSON has none for. */
export type StoredValue = null | boolean | number | string | { t: string; [field: string]: unknown }

export interface StoredIndex { name: string; keyPath: string | string[]; unique: boolean; multiEntry: boolean }
export interface StoredObjectStore {
  name: string
  keyPath: string | string[] | null
  autoIncrement: boolean
  indexes: StoredIndex[]
  records: Array<[key: StoredValue, value: StoredValue]>
}
export interface StoredDatabase { name: string; version: number; stores: StoredObjectStore[] }
export interface ReadDatabases {
  databases: StoredDatabase[]
  /** How many databases hold something that cannot be copied, such as a key the browser never gives out. */
  uncopied: number
}

/** Runs in the origin's storage page: whether the origin keeps any database. */
export async function hasDatabasesInPage(): Promise<boolean> {
  return (await indexedDB.databases()).length > 0
}

/** Runs in the origin's storage page: every database the origin keeps, except those that cannot be copied whole. */
export async function readDatabasesInPage(): Promise<ReadDatabases> {
  const settled = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const base64 = (bytes: Uint8Array): string => {
    let text = ''
    for (let start = 0; start < bytes.length; start += 0x8000) text += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
    return btoa(text)
  }
  /** Blobs give their bytes later; the value that stands for one gets them then. */
  const reading: Array<Promise<void>> = []
  const store = (value: unknown, seen: Map<object, number>): StoredValue => {
    if (value === undefined) return { t: 'undefined' }
    if (value === null || typeof value === 'boolean' || typeof value === 'string') return value
    if (typeof value === 'number') {
      if (Object.is(value, -0)) return { t: 'number', v: '-0' }
      return Number.isFinite(value) ? value : { t: 'number', v: String(value) }
    }
    if (typeof value === 'bigint') return { t: 'bigint', v: String(value) }
    if (typeof value !== 'object') throw new Error('Unsupported value')
    const known = seen.get(value)
    if (known !== undefined) return { t: 'ref', id: known }
    const id = seen.size
    seen.set(value, id)
    if (Array.isArray(value)) return { t: 'array', id, v: Array.from(value, (item) => store(item, seen)) }
    if (value instanceof Date) return { t: 'date', id, v: Number.isNaN(value.getTime()) ? null : value.getTime() }
    if (value instanceof RegExp) return { t: 'regexp', id, v: value.source, flags: value.flags }
    if (value instanceof Boolean || value instanceof Number || value instanceof String) {
      return { t: 'boxed', id, v: store(value.valueOf(), seen) }
    }
    if (value instanceof ArrayBuffer) return { t: 'buffer', id, v: base64(new Uint8Array(value)) }
    if (ArrayBuffer.isView(value)) {
      return { t: 'view', id, type: value.constructor.name, v: base64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) }
    }
    if (value instanceof Blob) {
      const file = value instanceof File ? { name: value.name, lastModified: value.lastModified } : {}
      const blob: StoredValue = { t: 'blob', id, type: value.type, v: '', ...file }
      reading.push(value.arrayBuffer().then((buffer) => { blob.v = base64(new Uint8Array(buffer)) }))
      return blob
    }
    if (value instanceof Map) return { t: 'map', id, v: [...value].flat().map((item) => store(item, seen)) }
    if (value instanceof Set) return { t: 'set', id, v: [...value].map((item) => store(item, seen)) }
    if (value instanceof Error) return { t: 'error', id, name: value.name, v: value.message }
    // A structured clone gives a plain object this prototype; anything else is a browser object, such as a CryptoKey.
    if (Object.getPrototypeOf(value) !== Object.prototype) throw new Error('Unsupported object')
    return { t: 'object', id, v: Object.entries(value).map(([field, content]) => [field, store(content, seen)]) }
  }
  const databases: StoredDatabase[] = []
  let uncopied = 0
  for (const { name } of await indexedDB.databases()) {
    if (name === undefined) continue
    let database: IDBDatabase | undefined
    reading.length = 0
    try {
      const opened = await settled(indexedDB.open(name))
      database = opened
      // A page of the website can upgrade or delete its database meanwhile; this copy must not hold it up.
      opened.onversionchange = () => opened.close()
      const names = [...opened.objectStoreNames]
      const stores: StoredObjectStore[] = []
      if (names.length) {
        const transaction = opened.transaction(names, 'readonly')
        stores.push(...await Promise.all(names.map(async (storeName) => {
          const objectStore = transaction.objectStore(storeName)
          const { keyPath, autoIncrement } = objectStore
          const indexes = [...objectStore.indexNames].map((indexName) => {
            const index = objectStore.index(indexName)
            return { name: indexName, keyPath: index.keyPath, unique: index.unique, multiEntry: index.multiEntry }
          })
          const [keys, values] = await Promise.all([settled(objectStore.getAllKeys()), settled(objectStore.getAll() as IDBRequest<unknown[]>)])
          const records = keys.map((key, index): [StoredValue, StoredValue] => [store(key, new Map()), store(values[index], new Map())])
          return { name: storeName, keyPath, autoIncrement, indexes, records }
        })))
      }
      await Promise.all(reading)
      databases.push({ name, version: opened.version, stores })
    } catch {
      uncopied += 1
    } finally {
      database?.close()
    }
  }
  return { databases, uncopied }
}

/**
 * Runs in the origin's storage page: makes a database hold what the copied one does, all of it or, when anything
 * fails, nothing. It never deletes a database, so one the destination keeps in a newer or another form stays as it is.
 */
export async function writeDatabaseInPage(stored: StoredDatabase): Promise<boolean> {
  const bytes = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (character) => character.charCodeAt(0))
  const restore = (value: StoredValue, seen: Map<number, unknown>): unknown => {
    if (value === null || typeof value !== 'object') return value
    const { t, id, v } = value as { t: string; id: number; v: unknown }
    const made = <T>(result: T): T => { seen.set(id, result); return result }
    if (t === 'undefined') return undefined
    if (t === 'number') return Number(v)
    if (t === 'bigint') return BigInt(v as string)
    if (t === 'ref') return seen.get(id)
    if (t === 'date') return made(new Date(v === null ? Number.NaN : v as number))
    if (t === 'regexp') return made(new RegExp(v as string, value.flags as string))
    if (t === 'boxed') return made(Object(restore(v as StoredValue, seen)))
    if (t === 'buffer') return made(bytes(v as string).buffer)
    if (t === 'view') {
      const View = (globalThis as unknown as Record<string, new (buffer: ArrayBuffer) => ArrayBufferView>)[value.type as string]!
      return made(new View(bytes(v as string).buffer))
    }
    if (t === 'blob') {
      const type = value.type as string
      return made(value.name === undefined ? new Blob([bytes(v as string)], { type })
        : new File([bytes(v as string)], value.name as string, { type, lastModified: value.lastModified as number }))
    }
    if (t === 'error') return made(Object.assign(new Error(v as string), { name: value.name }))
    if (t === 'array') {
      const array = made<unknown[]>([])
      for (const item of v as StoredValue[]) array.push(restore(item, seen))
      return array
    }
    if (t === 'set') {
      const set = made(new Set<unknown>())
      for (const item of v as StoredValue[]) set.add(restore(item, seen))
      return set
    }
    if (t === 'map') {
      const map = made(new Map<unknown, unknown>())
      const entries = v as StoredValue[]
      for (let index = 0; index < entries.length; index += 2) map.set(restore(entries[index]!, seen), restore(entries[index + 1]!, seen))
      return map
    }
    const object = made<Record<string, unknown>>({})
    for (const [field, content] of v as Array<[string, StoredValue]>) {
      Object.defineProperty(object, field, { value: restore(content, seen), enumerable: true, configurable: true, writable: true })
    }
    return object
  }
  const fill = (transaction: IDBTransaction): void => {
    for (const { name, keyPath, records } of stored.stores) {
      const objectStore = transaction.objectStore(name)
      objectStore.clear()
      for (const [key, value] of records) {
        if (keyPath === null) objectStore.put(restore(value, new Map()), restore(key, new Map()) as IDBValidKey)
        else objectStore.put(restore(value, new Map()))
      }
    }
  }
  const form = (stores: Array<Omit<StoredObjectStore, 'records'>>): string => JSON.stringify(stores
    .map(({ name, keyPath, autoIncrement, indexes }) => [name, keyPath, autoIncrement, indexes
      .map((index) => [index.name, index.keyPath, index.unique, index.multiEntry]).sort()]).sort())
  const existing = (await indexedDB.databases()).find(({ name }) => name === stored.name)
  if ((existing?.version ?? 0) > stored.version) return false
  return new Promise<boolean>((resolve) => {
    const request = indexedDB.open(stored.name, stored.version)
    let abandoned = false
    let upgraded = false
    request.onupgradeneeded = () => {
      upgraded = true
      const transaction = request.transaction!
      if (abandoned) return transaction.abort()
      try {
        for (const name of [...request.result.objectStoreNames]) request.result.deleteObjectStore(name)
        for (const { name, keyPath, autoIncrement, indexes } of stored.stores) {
          const objectStore = request.result.createObjectStore(name, { keyPath, autoIncrement })
          for (const index of indexes) objectStore.createIndex(index.name, index.keyPath, { unique: index.unique, multiEntry: index.multiEntry })
        }
        fill(transaction)
      } catch { transaction.abort() }
    }
    // A page of the website still holds the older form open and does not let it go.
    request.onblocked = () => { abandoned = true; resolve(false) }
    request.onerror = () => resolve(false)
    request.onsuccess = () => {
      const database = request.result
      const finish = (done: boolean): void => { database.close(); resolve(done) }
      database.onversionchange = () => database.close()
      const names = [...database.objectStoreNames]
      if (upgraded || (!names.length && !stored.stores.length)) return finish(true)
      try {
        const transaction = database.transaction(names, 'readwrite')
        const kept = names.map((name) => {
          const { keyPath, autoIncrement, indexNames } = transaction.objectStore(name)
          const indexes = [...indexNames].map((indexName) => transaction.objectStore(name).index(indexName))
          return { name, keyPath, autoIncrement, indexes }
        })
        transaction.oncomplete = () => finish(true)
        transaction.onabort = () => finish(false)
        if (form(kept) !== form(stored.stores)) transaction.abort()
        else try { fill(transaction) } catch { transaction.abort() }
      } catch { finish(false) }
    }
  })
}

/** Runs in the origin's storage page: deletes a database that was moved. */
export async function deleteDatabaseInPage(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve(true)
    request.onerror = () => resolve(false)
    request.onblocked = () => resolve(false)
  })
}
