const { contextBridge, ipcRenderer } = require('electron');

/** Подписка на события главного процесса. Возвращает функцию отписки. */
const listen = (channel) => (callback) => {
  const handler = (_event, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

// Описание этих функций: src/munin.d.ts
contextBridge.exposeInMainWorld('munin', {
  showWindow: () => ipcRenderer.send('munin:show'),
  setPower: (options) => ipcRenderer.send('munin:power', options),
  getAutostart: () => ipcRenderer.invoke('munin:get-autostart'),
  setAutostart: (on) => ipcRenderer.invoke('munin:set-autostart', on),
  saveBackup: (json, kind) => ipcRenderer.invoke('munin:save-backup', json, kind),
  openBackups: () => ipcRenderer.send('munin:open-backups'),
  onUpdate: listen('munin:update'),
  installUpdate: () => ipcRenderer.send('munin:install-update'),
  getDataDir: () => ipcRenderer.invoke('munin:get-data-dir'),
  chooseDataDir: () => ipcRenderer.invoke('munin:choose-data-dir'),
  readPlanFile: () => ipcRenderer.invoke('munin:read-plan-file'),
  writePlanFile: (json, force) => ipcRenderer.send('munin:write-plan-file', json, force),
  keepBrokenPlan: (json) => ipcRenderer.invoke('munin:keep-broken-plan', json),
  getDeviceName: () => ipcRenderer.invoke('munin:get-device-name'),
  onPlanFile: listen('munin:plan-file'),
});
