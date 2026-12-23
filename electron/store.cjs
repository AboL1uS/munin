// Журнал ошибок и настройки приложения (не данные человека) в папке userData
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { writeSafely } = require('./files.cjs');

const logFile = () => path.join(app.getPath('userData'), 'munin.log');
const MAX_LOG = 512 * 1024;

function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.map(String).join(' ')}\n`;
  console.error(line.trim());
  try {
    if (fs.existsSync(logFile()) && fs.statSync(logFile()).size > MAX_LOG) fs.renameSync(logFile(), `${logFile()}.old`);
    fs.appendFileSync(logFile(), line);
  } catch {
    // журнал необязателен
  }
}

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let cache = null;

function settings() {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    cache = raw && typeof raw === 'object' ? raw : {};
  } catch {
    cache = {};
  }
  return cache;
}

/** Значение undefined убирает настройку */
function saveSettings(patch) {
  cache = JSON.parse(JSON.stringify({ ...settings(), ...patch }));
  writeSafely(settingsFile(), JSON.stringify(cache, null, 2));
}

module.exports = { log, logFile, settings, saveSettings };
