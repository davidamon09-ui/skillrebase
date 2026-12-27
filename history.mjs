import { catalog, plan, resolved } from './core.mjs';
// No background persistence. Each record is a structured clone of one explicit selection.
function transaction(mode, action) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('skillrebase.history.v1', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('versions', { keyPath: 'id', autoIncrement: true });
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('Close other SkillRebase tabs and try again.'));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction('versions', mode);
        const result = action(tx.objectStore('versions'));
        tx.oncomplete = () => {
          db.close();
          resolve(result.result);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error || Error('Snapshot could not be saved.'));
        };
      } catch (e) {
        db.close();
        reject(e);
      }
    };
  });
}
export async function listVersions() {
  const rows = [];
  await transaction('readonly', (store) => {
    const req = store.openCursor(null, 'prev');
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const { id, time, name, count } = cursor.value;
      rows.push({ id, time, name, count });
      cursor.continue();
    };
    return req;
  });
  return rows;
}
export const saveVersion = (files, name) => {
  const data = [...files];
  catalog(data);
  return transaction('readwrite', (s) =>
    s.add({ name, time: Date.now(), count: data.length, entries: data }),
  );
};
export const removeVersion = (id) => transaction('readwrite', (s) => s.delete(id));
export async function restoreVersion(id) {
  const record = await transaction('readonly', (s) => s.get(id));
  if (!record) throw Error('Version no longer available.');
  const cat = catalog(record.entries);
  if (cat.ignored.length) throw Error('Some archived paths are now unsupported.');
  const files = resolved(plan(cat, cat));
  return {
    files,
    source: { ...cat, folder: record.name + ' · ' + new Date(record.time).toLocaleString() },
  };
}
