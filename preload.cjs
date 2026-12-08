const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('munin', {
  showWindow: () => ipcRenderer.send('munin:show'),
  setPower: (options) => ipcRenderer.send('munin:power', options),
  getAutostart: () => ipcRenderer.invoke('munin:get-autostart'),
  setAutostart: (on) => ipcRenderer.invoke('munin:set-autostart', on),
  saveBackup: (json, kind) => ipcRenderer.invoke('munin:save-backup', json, kind),
  openBackups: () => ipcRenderer.send('munin:open-backups'),
  onUpdate: (cb) => {
    const handler = (_event, info) => cb(info);
    ipcRenderer.on('munin:update', handler);
    return () => ipcRenderer.removeListener('munin:update', handler);
  },
  installUpdate: () => ipcRenderer.send('munin:install-update'),
  getDataDir: () => ipcRenderer.invoke('munin:get-data-dir'),
  chooseDataDir: (reset) => ipcRenderer.invoke('munin:choose-data-dir', !!reset),
  readPlanFile: () => ipcRenderer.invoke('munin:read-plan-file'),
  writePlanFile: (json) => ipcRenderer.send('munin:write-plan-file', json),
  onPlanFile: (cb) => {
    const handler = (_event, json) => cb(json);
    ipcRenderer.on('munin:plan-file', handler);
    return () => ipcRenderer.removeListener('munin:plan-file', handler);
  },
});
