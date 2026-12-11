const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, powerSaveBlocker, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let win = null;
let tray = null;
let quitting = false;
let background = false;
let blockerId = null;

const RELEASES_URL = 'https://github.com/AboL1uS/munin/releases/latest';

// Простой журнал ошибок рядом с данными: его можно прислать автору
function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.map(String).join(' ')}\n`;
  console.error(line.trim());
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'munin.log'), line);
  } catch {
    // ignore
  }
}
process.on('uncaughtException', (err) => log('uncaught', err && err.stack));

// --- Копии данных: по умолчанию «Документы/Munin», папку можно сменить. По 7 последних каждого вида ---
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {};
  } catch {
    return {};
  }
}
const defaultDir = () => path.join(app.getPath('documents'), 'Munin');
const backupDir = () => {
  const dir = readSettings().dataDir;
  return typeof dir === 'string' && dir ? dir : defaultDir();
};
const KEEP = 7;
ipcMain.handle('munin:save-backup', (_event, json, kind) => {
  if (typeof json !== 'string' || !['daily', 'before-import', 'before-reset', 'before-file'].includes(kind)) return null;
  try {
    JSON.parse(json);
    const dir = backupDir();
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
    const prefix = kind === 'daily' ? 'munin-' : `munin-${kind}-`;
    const name = kind === 'daily' ? `munin-${stamp.slice(0, 10)}.json` : `${prefix}${stamp}.json`;
    const file = path.join(dir, name);
    fs.writeFileSync(file + '.tmp', json);
    fs.renameSync(file + '.tmp', file);
    // Старые копии этого вида удаляем
    const daily = /^munin-\d{4}-\d{2}-\d{2}\.json$/;
    const same = fs
      .readdirSync(dir)
      .filter((f) => (kind === 'daily' ? daily.test(f) : f.startsWith(prefix) && f.endsWith('.json')))
      .sort()
      .reverse();
    same.slice(KEEP).forEach((f) => fs.unlinkSync(path.join(dir, f)));
    return file;
  } catch (err) {
    log('backup failed', err && err.stack);
    return null;
  }
});
ipcMain.on('munin:open-backups', () => {
  fs.mkdirSync(backupDir(), { recursive: true });
  shell.openPath(backupDir());
});

// --- Файл плана для Claude: «Документы/Munin/plan.json» ---
// Munin пишет туда ветки и дела графика при каждом изменении. Если файл поменял кто-то другой,
// окно получает новое содержимое и подхватывает его.
const planFile = () => path.join(backupDir(), 'plan.json');
let lastPlanJson = null;
let planTimer = null;
ipcMain.handle('munin:read-plan-file', () => {
  try {
    return fs.readFileSync(planFile(), 'utf8');
  } catch {
    return null;
  }
});
ipcMain.on('munin:write-plan-file', (_event, json) => {
  if (typeof json !== 'string' || json === lastPlanJson) return;
  try {
    JSON.parse(json);
    fs.mkdirSync(backupDir(), { recursive: true });
    fs.writeFileSync(planFile() + '.tmp', json);
    fs.renameSync(planFile() + '.tmp', planFile());
    lastPlanJson = json;
    lastSentPlan = null;
  } catch (err) {
    log('plan file write failed', err && err.stack);
  }
});
let watchedPlan = null;
let lastSentPlan = null;
function watchPlanFile() {
  if (watchedPlan) fs.unwatchFile(watchedPlan);
  watchedPlan = planFile();
  // Опрос раз в 2 секунды надёжнее fs.watch, когда файл заменяют целиком
  fs.watchFile(watchedPlan, { interval: 2000 }, () => {
    clearTimeout(planTimer);
    planTimer = setTimeout(() => {
      let json;
      try {
        json = fs.readFileSync(planFile(), 'utf8');
      } catch {
        return;
      }
      if (json === lastPlanJson || json === lastSentPlan || !win || win.isDestroyed()) return;
      lastSentPlan = json;
      win.webContents.send('munin:plan-file', json);
    }, 500);
  });
}

// Смена папки для копий и plan.json
ipcMain.handle('munin:get-data-dir', () => backupDir());
ipcMain.handle('munin:choose-data-dir', async (_event, reset) => {
  let dir = defaultDir();
  if (!reset) {
    const res = await dialog.showOpenDialog(win, {
      title: 'Папка для копий и плана Munin',
      defaultPath: backupDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    dir = res.filePaths[0];
  }
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.munin-test');
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);
  } catch (err) {
    log('data dir not writable', dir, err && err.stack);
    return { error: 'В эту папку нельзя записывать. Выбери другую.' };
  }
  const oldPlan = planFile();
  const settings = readSettings();
  if (reset) delete settings.dataDir;
  else settings.dataDir = dir;
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  // В новой папке уже есть план (например, с другого компьютера): Munin его подхватит.
  // Нет плана: переносим текущий.
  let existing = null;
  try {
    existing = fs.readFileSync(planFile(), 'utf8');
  } catch {
    // нет файла
  }
  if (existing === null && lastPlanJson !== null) {
    try {
      fs.writeFileSync(planFile(), lastPlanJson);
    } catch (err) {
      log('plan copy failed', err && err.stack);
    }
  }
  if (oldPlan !== planFile()) watchPlanFile();
  if (existing !== null && existing !== lastPlanJson && win && !win.isDestroyed()) {
    win.webContents.send('munin:plan-file', existing);
  }
  return { dir: backupDir() };
});

// --- Обновления из GitHub Releases ---
// Windows (установщик): скачивается само, потом «Перезапустить и обновить».
// Mac без подписи и portable-версия: только подсказка со ссылкой на скачивание.
let updateReady = false;
function setupUpdates() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (err) {
    return log('updater missing', err);
  }
  const canInstall = process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_DIR;
  autoUpdater.autoDownload = canInstall;
  autoUpdater.autoInstallOnAppQuit = canInstall;
  const send = (info) => win && win.webContents.send('munin:update', info);
  autoUpdater.on('update-available', (info) => {
    if (!canInstall) send({ version: info.version, state: 'manual' });
  });
  autoUpdater.on('update-downloaded', (info) => {
    updateReady = true;
    send({ version: info.version, state: 'downloaded' });
  });
  autoUpdater.on('error', (err) => log('update error', err && err.message));
  const check = () => autoUpdater.checkForUpdates().catch((err) => log('update check', err && err.message));
  setTimeout(check, 10000);
  setInterval(check, 6 * 3600000);
  ipcMain.on('munin:install-update', () => {
    if (updateReady) {
      quitting = true;
      autoUpdater.quitAndInstall();
    } else {
      shell.openExternal(RELEASES_URL);
    }
  });
}

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function ensureTray() {
  if (tray) return;
  tray = new Tray(path.join(__dirname, 'dist', process.platform === 'win32' ? 'icon.ico' : 'favicon.ico'));
  tray.setToolTip('Munin');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Открыть Munin', click: showWindow },
      { label: 'Выйти (будильник не сработает)', click: () => app.quit() },
    ])
  );
  tray.on('click', showWindow);
}

ipcMain.on('munin:show', () => {
  showWindow();
  // Поднять окно поверх остальных, но не держать его там
  win.setAlwaysOnTop(true);
  setTimeout(() => win && win.setAlwaysOnTop(false), 3000);
});
ipcMain.on('munin:power', (_event, options) => {
  background = Boolean(options.background);
  if (background) {
    try {
      ensureTray();
    } catch (err) {
      console.error('Tray failed:', err);
      background = false; // без значка в трее окно нельзя прятать
    }
  }
  if (options.keepAwake && blockerId === null) {
    blockerId = powerSaveBlocker.start('prevent-app-suspension');
  } else if (!options.keepAwake && blockerId !== null) {
    powerSaveBlocker.stop(blockerId);
    blockerId = null;
  }
});
ipcMain.handle('munin:get-autostart', () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle('munin:set-autostart', (_event, on) => {
  app.setLoginItemSettings({ openAtLogin: Boolean(on) });
  return app.getLoginItemSettings().openAtLogin;
});

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 860,
    minHeight: 600,
    backgroundColor: '#09090b',
    title: 'Munin',
    icon: path.join(__dirname, 'public', 'pwa-512x512.png'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      autoplayPolicy: 'no-user-gesture-required', // будильник звучит без клика
      backgroundThrottling: false, // напоминания работают и в свёрнутом окне
    },
  });

  win.on('close', (event) => {
    if (background && !quitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    win = null;
  });

  // Only consider dev if explicitly not packaged and development mode is enabled
  const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';

  if (isDev) {
    win.loadURL('http://localhost:3000');
  } else {
    // Find index.html whether in packaged ASAR, release folder, or root dist folder
    let indexPath = path.join(__dirname, 'dist', 'index.html');
    if (!fs.existsSync(indexPath)) {
      indexPath = path.join(process.resourcesPath, 'app', 'dist', 'index.html');
    }
    if (!fs.existsSync(indexPath)) {
      indexPath = path.join(app.getAppPath(), 'dist', 'index.html');
    }

    win.loadFile(indexPath).catch((err) => log('load failed', err));
  }

  const failed = (what) => {
    log(what);
    dialog.showErrorBox(
      'Munin не запустился',
      `Попробуй перезапустить Munin или переустановить его. Данные при этом не пропадут.\n\nЖурнал: ${path.join(app.getPath('userData'), 'munin.log')}\n${what}`
    );
  };
  win.webContents.on('did-fail-load', (_event, code, description) => failed(`page failed ${code} ${description}`));
  win.webContents.on('render-process-gone', (_event, details) => {
    log('renderer gone', details.reason);
    if (details.reason !== 'clean-exit' && win) win.reload();
  });

  // Внешние ссылки открываются в браузере, а не внутри Munin
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:') && !url.startsWith('http://localhost')) event.preventDefault();
  });

  // Press F12 or Ctrl+Shift+I to toggle DevTools
  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      win.webContents.toggleDevTools();
    }
  });
}

// Без этого Windows не показывает уведомления
app.setAppUserModelId('com.munin.app');

app.on('before-quit', () => {
  quitting = true;
});

// Повторный запуск открывает уже работающий Munin
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', showWindow);

app.whenReady().then(() => {
  createWindow();
  setupUpdates();
  watchPlanFile();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
