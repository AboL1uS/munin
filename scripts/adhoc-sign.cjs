// Mac без сертификата Apple: подписываем «ad-hoc», иначе на M1/M2 macOS
// пишет, что приложение повреждено. Запускается electron-builder после упаковки.
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function adhocSign(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
