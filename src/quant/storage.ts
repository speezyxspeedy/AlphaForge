import {
  ActivityLogItem,
  AppSettings,
  BacktestResult,
  Dataset,
  ResearchProject,
  StrategyConfig,
} from './types';

const DB_NAME = 'AlphaForgeResearchDB';
const DB_VERSION = 1;
const STORE_NAME = 'workspace_kv';

export interface PersistedWorkspaceSnapshot {
  datasets: Dataset[];
  strategies: StrategyConfig[];
  projects: ResearchProject[];
  activeProjectId: string;
  backtests: BacktestResult[];
  activities: ActivityLogItem[];
  settings: AppSettings;
  savedAt: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this runtime.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function saveWorkspaceSnapshot(snapshot: PersistedWorkspaceSnapshot): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot, 'primary');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful fallback: store lightweight settings if IndexedDB is blocked
    try {
      localStorage.setItem('alphaforge_settings_fallback', JSON.stringify(snapshot.settings));
    } catch {
      // ignore storage quota failures
    }
  }
}

export async function loadWorkspaceSnapshot(): Promise<PersistedWorkspaceSnapshot | null> {
  try {
    const db = await openDB();
    const data = await new Promise<PersistedWorkspaceSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get('primary');
      req.onsuccess = () => resolve((req.result as PersistedWorkspaceSnapshot) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return data;
  } catch {
    return null;
  }
}

export async function clearWorkspaceSnapshot(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete('primary');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
