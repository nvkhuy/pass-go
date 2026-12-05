import type { Action, BotDifficulty, GameConfig, PlayerInit } from '../generated';

export interface SavedLocalGame {
  id: string;
  savedAt: number;
  seed: number;
  config: GameConfig;
  players: PlayerInit[];
  botDifficulties: Array<BotDifficulty | null>;
  hotSeat: boolean;
  actions: Array<{ player: number; action: Action }>;
  turnNumber: number;
}

const DB_NAME = 'pass-go-saves';
const STORE_NAME = 'games';
const LATEST_KEY = 'latest-solo';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalGame(save: SavedLocalGame): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(save, LATEST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to localStorage if IndexedDB is blocked in private mode
    try {
      localStorage.setItem(LATEST_KEY, JSON.stringify(save));
    } catch {
      // ignore quota errors
    }
  }
}

export async function loadLocalGame(): Promise<SavedLocalGame | null> {
  try {
    const db = await openDb();
    const res = await new Promise<SavedLocalGame | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(LATEST_KEY);
      req.onsuccess = () => resolve((req.result as SavedLocalGame | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res) return res;
  } catch {
    // fallback below
  }
  try {
    const raw = localStorage.getItem(LATEST_KEY);
    return raw ? (JSON.parse(raw) as SavedLocalGame) : null;
  } catch {
    return null;
  }
}

export async function clearLocalGame(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(LATEST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(LATEST_KEY);
  } catch {
    // ignore
  }
}
