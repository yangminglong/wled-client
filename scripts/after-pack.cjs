// 清理 electronDist 方式复制进来的开发期残留文件。
// 使用 electronDist: node_modules/electron/dist 时，electron-builder 走 copyDir 而非解压 + 整目录改名，
// 因此不会执行它默认的 cleanupAfterUnpack，version、default_app.asar 以及本地 electron 运行产生的
// debug.log 都会一并进产物。这里在打包后统一删掉。
const { rmSync } = require('node:fs');
const path = require('node:path');

exports.afterPack = async function afterPack(context) {
  const out = context.appOutDir;
  const resources = path.join(out, 'resources');
  const junk = [
    path.join(out, 'version'),
    path.join(resources, 'default_app.asar'),
    path.join(out, 'debug.log'),
    path.join(resources, 'debug.log'),
  ];
  for (const file of junk) {
    rmSync(file, { force: true, recursive: false });
  }
};
