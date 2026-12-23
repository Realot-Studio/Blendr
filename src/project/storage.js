// IndexedDB persistence shared by project snapshots, scene records, assets and
// editor connection settings. Keep the database API dependency-free.
const DB_NAME = 'blendr-babylon';
const DB_VERSION = 3;
const STORES = ['kv', 'assets', 'scenes', 'settings', 'exportJobs', 'exportFrames'];

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      for (const name of STORES) if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('Blendr storage is blocked by another tab. Close older Blendr tabs and retry.'));
    };
  });
  return dbPromise;
}

async function transaction(storeName, mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    try { result = operation(store); } catch (error) { reject(error); tx.abort(); return; }
    tx.oncomplete = () => resolve(result?.result);
    tx.onerror = () => reject(tx.error || result?.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export const getKv = key => transaction('kv', 'readonly', store => store.get(key));
export const putKv = (key, value) => transaction('kv', 'readwrite', store => store.put(value, key));
export const getSetting = key => transaction('settings', 'readonly', store => store.get(key));
export const putSetting = (key, value) => transaction('settings', 'readwrite', store => store.put(value, key));
export const deleteSetting = key => transaction('settings', 'readwrite', store => store.delete(key));

export const getAssetRecord = id => transaction('assets', 'readonly', store => store.get(id));
export const putAssetRecord = asset => transaction('assets', 'readwrite', store => store.put(asset, asset.id));
export const deleteAssetRecord = id => transaction('assets', 'readwrite', store => store.delete(id));

export const getSceneRecord = id => transaction('scenes', 'readonly', store => store.get(id));
export const putSceneRecord = scene => transaction('scenes', 'readwrite', store => store.put(scene, scene.id));
export const deleteSceneRecord = id => transaction('scenes', 'readwrite', store => store.delete(id));
export async function listSceneRecords() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('scenes', 'readonly');
    const request = tx.objectStore('scenes').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}



// Durable frame-exact export checkpoints. Each rendered frame is an independent
// Blob record so a browser restart never requires keeping the whole sequence in RAM.
export const putExportJob = job => transaction('exportJobs', 'readwrite', store => store.put(job, job.id));
export const getExportJob = id => transaction('exportJobs', 'readonly', store => store.get(id));
export const deleteExportJob = id => transaction('exportJobs', 'readwrite', store => store.delete(id));
export async function listExportJobs() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('exportJobs', 'readonly');
    const request = tx.objectStore('exportJobs').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
export const exportFrameKey = (jobId, index) => `${jobId}:${String(index).padStart(7, '0')}`;
export const putExportFrame = (jobId, index, blob) => transaction('exportFrames', 'readwrite', store => store.put({ jobId, index, blob, savedAt: Date.now() }, exportFrameKey(jobId, index)));
export const getExportFrame = (jobId, index) => transaction('exportFrames', 'readonly', store => store.get(exportFrameKey(jobId, index)));
export async function deleteExportFrames(jobId) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('exportFrames', 'readwrite');
    const store = tx.objectStore('exportFrames');
    const request = store.getAllKeys();
    request.onsuccess = () => {
      const prefix = `${jobId}:`;
      for (const key of request.result) if (String(key).startsWith(prefix)) store.delete(key);
    };
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || request.error);
    tx.onabort = () => reject(tx.error || new Error('Could not clear export frame checkpoints'));
  });
}
