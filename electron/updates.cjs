// Обновления из GitHub Releases.
// Windows (установщик): скачивается само, потом «Обновить» перезапускает программу.
// Mac без подписи и portable-версия: только подсказка со ссылкой на скачивание.
const { app, ipcMain, shell } = require('electron');
const { log } = require('./store.cjs');

const RELEASES_URL = 'https://github.com/AboL1uS/munin/releases/latest';

function setupUpdates({ send, beforeQuit }) {
  let ready = false;
  /** Последняя новость: окно могли перезагрузить, тогда отдаём её ещё раз */
  let latest = null;
  let autoUpdater = null;

  ipcMain.on('munin:install-update', () => {
    if (!ready) return void shell.openExternal(RELEASES_URL);
    beforeQuit();
    autoUpdater.quitAndInstall();
  });

  if (app.isPackaged) {
    try {
      ({ autoUpdater } = require('electron-updater'));
    } catch (err) {
      log('updater missing', err);
    }
  }
  if (autoUpdater) {
    const canInstall = process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_DIR;
    autoUpdater.autoDownload = canInstall;
    autoUpdater.autoInstallOnAppQuit = canInstall;
    const tell = (version, state) => {
      if (latest && latest.version === version && latest.state === state) return;
      latest = { version, state };
      send('munin:update', latest);
    };
    autoUpdater.on('update-available', (info) => !canInstall && tell(info.version, 'manual'));
    autoUpdater.on('update-downloaded', (info) => {
      ready = true;
      tell(info.version, 'downloaded');
    });
    autoUpdater.on('error', (err) => log('update error', err && err.message));
    const check = () => autoUpdater.checkForUpdates().catch((err) => log('update check', err && err.message));
    setTimeout(check, 10_000);
    setInterval(check, 6 * 3600_000);
  }
  return { repeat: () => latest && send('munin:update', latest) };
}

module.exports = { setupUpdates };
