// Большие файлы (свой звук будильника, свои обои) лежат в IndexedDB: в localStorage они не помещаются
export const withStore = <T,>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('munin', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode);
      const request = run(tx.objectStore('files'));
      tx.oncomplete = () => {
        open.result.close();
        resolve(request.result);
      };
      tx.onerror = () => reject(tx.error);
      // Нет места на диске: браузер обрывает запись без onerror
      tx.onabort = () => {
        open.result.close();
        reject(tx.error ?? new Error('Запись прервана'));
      };
    };
  });

export const saveFile = (key: string, file: Blob) => withStore('readwrite', (s) => s.put(file, key));
export const loadFile = (key: string) => withStore<Blob | undefined>('readonly', (s) => s.get(key));
export const deleteFile = (key: string) => withStore('readwrite', (s) => s.delete(key));
export const clearFiles = () => withStore('readwrite', (s) => s.clear());
