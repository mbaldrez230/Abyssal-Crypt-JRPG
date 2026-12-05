import { validateSaveData } from './engine';
import type { GameState } from './types';

/**
 * 100% Offline, Device-Local Persistence Layer (Zero Cloud Sync).
 * Primary store: IndexedDB (durable on Android Chrome / WebView standalone PWAs).
 * Synchronous fallback & cross-version mirror: localStorage ('abyssal_crypt_save_v2').
 */
const STORAGE_KEY = 'abyssal_crypt_save_v2';
const IDB_NAME = 'AbyssalCryptLocalDB';
const IDB_STORE = 'saves';
const IDB_KEY = 'primary_slot';

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function loadLocalSync(): GameState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return validateSaveData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function loadLocalAsync(): Promise<GameState | null> {
  const db = await openDB();
  if (db) {
    const fromIdb = await new Promise<GameState | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
        req.onsuccess = () => resolve(validateSaveData(req.result));
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    const fromLs = loadLocalSync();
    if (fromIdb && fromLs) {
      return (fromIdb.lastSavedAt || 0) >= (fromLs.lastSavedAt || 0) ? fromIdb : fromLs;
    }
    if (fromIdb) return fromIdb;
    if (fromLs) return fromLs;
  }
  return loadLocalSync();
}

export async function saveLocalState(state: GameState): Promise<void> {
  const payload: GameState = { ...state, lastSavedAt: Date.now() };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors on localStorage; IndexedDB handles larger payloads
  }
  const db = await openDB();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }
}

export async function clearLocalState(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  const db = await openDB();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }
}

export function estimateSaveBytes(state: GameState): number {
  try {
    return new Blob([JSON.stringify(state)]).size;
  } catch {
    return 0;
  }
}

export function exportSaveToFile(state: GameState): void {
  const json = JSON.stringify(state, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'abyssal_crypt_save.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
