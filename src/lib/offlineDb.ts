import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { SyncQueueItem, TasbihPreset } from '../types';

interface RafeekDB extends DBSchema {
  kv: {
    key: string;
    value: unknown;
  };
  adhkarProgress: {
    key: string; // `${date}:${dhikrId}`
    value: {
      key: string;
      date: string;
      dhikrId: string;
      remaining: number;
      updatedAt: number;
    };
  };
  tasbih: {
    key: string;
    value: TasbihPreset;
  };
  syncQueue: {
    key: string;
    value: SyncQueueItem;
  };
}

let dbPromise: Promise<IDBPDatabase<RafeekDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<RafeekDB>('rafeek-offline-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
        if (!db.objectStoreNames.contains('adhkarProgress')) {
          db.createObjectStore('adhkarProgress', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('tasbih')) {
          db.createObjectStore('tasbih', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          db.createObjectStore('syncQueue', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export const offlineDb = {
  async getKV<T>(key: string): Promise<T | undefined> {
    try {
      const db = await getDb();
      return (await db.get('kv', key)) as T | undefined;
    } catch {
      return undefined;
    }
  },

  async setKV<T>(key: string, value: T): Promise<void> {
    try {
      const db = await getDb();
      await db.put('kv', value, key);
    } catch {
      // Fallback silently if IndexedDB is restricted
    }
  },

  async getAdhkarProgressForDate(date: string): Promise<Record<string, number>> {
    try {
      const db = await getDb();
      const all = await db.getAll('adhkarProgress');
      const result: Record<string, number> = {};
      for (const item of all) {
        if (item.date === date) {
          result[item.dhikrId] = item.remaining;
        }
      }
      return result;
    } catch {
      return {};
    }
  },

  async setDhikrRemaining(date: string, dhikrId: string, remaining: number): Promise<void> {
    try {
      const db = await getDb();
      await db.put('adhkarProgress', {
        key: `${date}:${dhikrId}`,
        date,
        dhikrId,
        remaining,
        updatedAt: Date.now(),
      });
    } catch {
      // ignore
    }
  },

  async getTasbihPresets(): Promise<TasbihPreset[]> {
    try {
      const db = await getDb();
      return await db.getAll('tasbih');
    } catch {
      return [];
    }
  },

  async saveTasbihPreset(preset: TasbihPreset): Promise<void> {
    try {
      const db = await getDb();
      await db.put('tasbih', preset);
    } catch {
      // ignore
    }
  },

  async enqueueSync(item: SyncQueueItem): Promise<void> {
    try {
      const db = await getDb();
      await db.put('syncQueue', item);
    } catch {
      // ignore
    }
  },

  async getSyncQueue(): Promise<SyncQueueItem[]> {
    try {
      const db = await getDb();
      const items = await db.getAll('syncQueue');
      return items.sort((a, b) => a.timestamp - b.timestamp);
    } catch {
      return [];
    }
  },

  async removeSyncItem(id: string): Promise<void> {
    try {
      const db = await getDb();
      await db.delete('syncQueue', id);
    } catch {
      // ignore
    }
  },
};
