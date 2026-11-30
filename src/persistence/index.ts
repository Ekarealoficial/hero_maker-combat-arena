import { defaultSettings } from '../model'
import type { Fighter, Settings } from '../model'

export { decodeFighter, encodeFighter, MAX_FIGHTER_FILE_SIZE } from './fighterFile'

const databaseName = 'hero-maker-combat-arena'
const fightersStore = 'fighters'
const settingsStore = 'settings'
const settingsKey = 'preferences'

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore(fightersStore, { keyPath: 'id' })
      db.createObjectStore(settingsStore)
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function transact<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openLibrary()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode)
      const request = operation(transaction.objectStore(storeName))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error ?? request.error)
    })
  } finally {
    database.close()
  }
}

export async function listFighters(): Promise<Fighter[]> {
  try {
    const fighters = await transact(fightersStore, 'readonly', store => store.getAll() as IDBRequest<Fighter[]>)
    return fighters.sort((first, second) => second.updatedAt - first.updatedAt)
  } catch (cause) {
    throw new Error('No se pudo abrir la biblioteca de personajes.', { cause })
  }
}

export async function saveFighter(fighter: Fighter): Promise<void> {
  try {
    await transact(fightersStore, 'readwrite', store => store.put(fighter))
  } catch (cause) {
    throw new Error('No se pudo guardar el personaje en este navegador.', { cause })
  }
}

export async function removeFighter(id: string): Promise<void> {
  try {
    await transact(fightersStore, 'readwrite', store => store.delete(id))
  } catch (cause) {
    throw new Error('No se pudo eliminar el personaje.', { cause })
  }
}

export async function loadSettings(): Promise<Settings> {
  try {
    const settings = await transact(
      settingsStore, 'readonly', store => store.get(settingsKey) as IDBRequest<Settings | undefined>,
    )
    return { ...defaultSettings, ...settings }
  } catch (cause) {
    throw new Error('No se pudo leer la configuración.', { cause })
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  try {
    await transact(settingsStore, 'readwrite', store => store.put(settings, settingsKey))
  } catch (cause) {
    throw new Error('No se pudo guardar la configuración.', { cause })
  }
}
