/** Мост к Electron (preload.cjs). На Android и в браузере window.munin нет. */
interface MuninUpdateInfo {
  version: string;
  /** downloaded: можно перезапустить; manual: скачать самому со страницы релизов */
  state: 'downloaded' | 'manual';
}

interface MuninBridge {
  showWindow: () => void;
  setPower: (o: { background: boolean; keepAwake: boolean }) => void;
  getAutostart: () => Promise<boolean>;
  setAutostart: (on: boolean) => Promise<boolean>;
  /** Сохраняет копию в папку Munin, хранит последние 7 каждого вида */
  saveBackup: (json: string, kind: string) => Promise<string | null>;
  openBackups: () => void;
  onUpdate: (cb: (u: MuninUpdateInfo) => void) => () => void;
  installUpdate: () => void;
  /** Папка копий и plan.json */
  getDataDir: () => Promise<string>;
  chooseDataDir: () => Promise<{ dir: string } | { error: string } | null>;
  /** Файл плана «Документы/Munin/plan.json» (см. utils/planFile.ts) */
  readPlanFile: () => Promise<string | null>;
  writePlanFile: (json: string, force?: boolean) => void;
  /** Откладывает файл с ошибкой рядом, чтобы правки не пропали */
  keepBrokenPlan: (json: string) => Promise<string | null>;
  /** Имя компьютера в сети */
  getDeviceName: () => Promise<string>;
  onPlanFile: (cb: (json: string) => void) => () => void;
}

interface Window {
  munin?: MuninBridge;
}
