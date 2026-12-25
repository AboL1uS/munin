const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, powerSaveBlocker, screen, session, shell } = require('electron');
const os = require('os');
const path = require('path');
const { isWritable, PlanFile, saveBackup } = require('./files.cjs');
const { log, logFile, saveSettings, settings } = require('./store.cjs');
const { setupUpdates } = require('./updates.cjs');

const DIST = path.join(__dirname, '..', 'dist');
const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';
const HIDDEN_ARG = '--hidden';

let win = null;
let tray = null;
let quitting = false;
/** Закрытое окно прячется в трей, чтобы будильник сработал */
let background = false;
let blockerId = null;
let updates = null;

process.on('uncaughtException', (err) => log('uncaught', err && err.stack));
process.on('unhandledRejection', (err) => log('unhandled', err && err.stack));

// Время в полях ввода показываем по-русски: 24 часа, а не AM/PM
app.commandLine.appendSwitch('lang', 'ru');
// Без этого Windows не показывает уведомления
app.setAppUserModelId('com.munin.app');

const send = (channel, ...args) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
};

// --- Папка с копиями и планом: по умолчанию «Документы/Munin», её можно сменить ---
const defaultDir = () => path.join(app.getPath('documents'), 'Munin');
const dataDir = () => (typeof settings().dataDir === 'string' && settings().dataDir) || defaultDir();
const plan = new PlanFile({ getDir: dataDir, onExternal: (json) => send('munin:plan-file', json), log });

/** Ошибка диска не должна ломать окно: пишем её в журнал и возвращаем null */
const guarded = (name, run) => (_event, ...args) => {
  try {
    return run(...args);
  } catch (err) {
    log(`${name} failed`, err && err.stack);
    return null;
  }
};

ipcMain.handle('munin:save-backup', guarded('backup', (json, kind) => saveBackup(dataDir(), json, kind)));
ipcMain.on('munin:open-backups', guarded('open folder', () => {
  if (isWritable(dataDir())) void shell.openPath(dataDir());
}));
ipcMain.handle('munin:read-plan-file', guarded('plan read', () => plan.read()));
ipcMain.on('munin:write-plan-file', guarded('plan write', (json, force) => plan.write(json, Boolean(force))));
ipcMain.handle('munin:keep-broken-plan', guarded('broken plan', (json) => plan.keepBroken(json)));
ipcMain.handle('munin:get-data-dir', () => dataDir());
ipcMain.handle('munin:get-device-name', () => os.hostname());
ipcMain.handle('munin:choose-data-dir', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Папка для копий и плана Munin',
    defaultPath: dataDir(),
    properties: ['openDirectory', 'createDirectory'],
  });
  const dir = res.filePaths[0];
  if (res.canceled || !dir || dir === dataDir()) return null;
  if (!isWritable(dir)) return { error: 'В эту папку нельзя записывать. Выбери другую.' };
  try {
    const previous = plan.known;
    saveSettings({ dataDir: dir });
    plan.moved(previous);
  } catch (err) {
    log('data dir failed', err && err.stack);
    return { error: 'Не получилось сменить папку. Попробуй другую.' };
  }
  return { dir: dataDir() };
});

// --- Трей, сон и автозапуск ---
function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function ensureTray() {
  if (tray) return;
  tray = new Tray(path.join(DIST, process.platform === 'win32' ? 'icon.ico' : 'favicon.ico'));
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
  setTimeout(() => win && !win.isDestroyed() && win.setAlwaysOnTop(false), 3000);
});
ipcMain.on('munin:power', (_event, options) => {
  background = Boolean(options && options.background);
  if (background) {
    try {
      ensureTray();
    } catch (err) {
      log('tray failed', err && err.stack);
      background = false; // без значка в трее окно нельзя прятать
    }
  } else if (tray) {
    tray.destroy();
    tray = null;
    // Окно могло быть спрятано, а без трея его уже не открыть
    if (win && !win.isVisible()) showWindow();
  }
  const keepAwake = Boolean(options && options.keepAwake);
  if (keepAwake && blockerId === null) {
    blockerId = powerSaveBlocker.start('prevent-app-suspension');
  } else if (!keepAwake && blockerId !== null) {
    powerSaveBlocker.stop(blockerId);
    blockerId = null;
  }
});

// Вместе с компьютером Munin запускается свёрнутым в трей
const loginItem = { args: [HIDDEN_ARG] };
const autostartOn = () => app.getLoginItemSettings(loginItem).openAtLogin || app.getLoginItemSettings().openAtLogin;
ipcMain.handle('munin:get-autostart', autostartOn);
ipcMain.handle('munin:set-autostart', (_event, on) => {
  app.setLoginItemSettings({ openAtLogin: Boolean(on), ...loginItem });
  if (!on) app.setLoginItemSettings({ openAtLogin: false });
  return autostartOn();
});

// --- Окно ---
/** Прошлый размер и место, если этот экран ещё подключён */
function savedBounds() {
  const b = settings().window;
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return {};
  const { x, y, width, height } = screen.getDisplayMatching(b).workArea;
  const visible = b.x < x + width - 80 && b.x + b.width > x + 80 && b.y >= y - 20 && b.y < y + height - 60;
  return visible ? { x: b.x, y: b.y, width: b.width, height: b.height } : {};
}

function rememberBounds() {
  if (!win || win.isDestroyed() || win.isMinimized()) return;
  try {
    saveSettings({ window: { ...win.getNormalBounds(), maximized: win.isMaximized() } });
  } catch (err) {
    log('window state failed', err && err.stack);
  }
}

/** Когда страница падала в последнее время: после трёх раз подряд не перезагружаем её вечно */
let crashes = [];

function failed(what) {
  log(what);
  dialog.showErrorBox(
    'Munin не запустился',
    `Попробуй перезапустить Munin или переустановить его. Данные при этом не пропадут.\n\nЖурнал: ${logFile()}\n${what}`
  );
}

function createWindow({ hidden = false } = {}) {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    ...savedBounds(),
    minWidth: 420,
    minHeight: 560,
    show: !hidden,
    backgroundColor: '#070708',
    title: 'Munin',
    icon: path.join(DIST, 'pwa-512x512.png'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.cjs'),
      autoplayPolicy: 'no-user-gesture-required', // будильник звучит без клика
      backgroundThrottling: false, // напоминания работают и в свёрнутом окне
    },
  });
  if (settings().window?.maximized && !hidden) win.maximize();

  win.on('close', (event) => {
    rememberBounds();
    if (background && !quitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    win = null;
  });

  const { webContents } = win;
  webContents.on('did-finish-load', () => updates && updates.repeat());
  webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    // -3: загрузку прервали намеренно, например перезагрузкой
    if (isMainFrame && code !== -3) failed(`page failed ${code} ${description}`);
  });
  webContents.on('render-process-gone', (_event, { reason }) => {
    log('renderer gone', reason);
    if (reason === 'clean-exit' || !win) return;
    crashes = [...crashes.filter((t) => Date.now() - t < 5 * 60_000), Date.now()];
    if (crashes.length > 3) failed(`renderer gone: ${reason}`);
    else win.reload();
  });

  // Ссылки открываются в браузере, а не внутри Munin
  webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (url !== webContents.getURL()) event.preventDefault();
  });
  // F12 или Ctrl+Shift+I: инструменты разработчика
  webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.code === 'F12' || (input.control && input.shift && input.code === 'KeyI')) webContents.toggleDevTools();
  });

  if (isDev) void win.loadURL('http://localhost:3000');
  // Об ошибке загрузки скажет did-fail-load
  else win.loadFile(path.join(DIST, 'index.html')).catch((err) => log('load failed', err));
}

app.on('before-quit', () => {
  quitting = true;
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Повторный запуск открывает уже работающий Munin
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', showWindow);
  void app.whenReady().then(() => {
    // Из разрешений странице нужны только уведомления
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'notifications'));
    updates = setupUpdates({
      send,
      beforeQuit: () => {
        quitting = true;
      },
    });
    const hidden = process.argv.includes(HIDDEN_ARG);
    if (hidden) {
      try {
        ensureTray();
      } catch (err) {
        log('tray failed', err && err.stack);
      }
    }
    createWindow({ hidden: hidden && Boolean(tray) });
    plan.watch();
    app.on('activate', showWindow);
  });
}
