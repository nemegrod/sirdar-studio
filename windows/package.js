// Makes the folder for Windows users in dist/sirdar-studio-windows: the
// production build, the start script, the server script, the readme and the
// license. Run `npm run build` first.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const build = path.join(root, 'dist', 'apps', 'arrows-ts');
const target = path.join(root, 'dist', 'sirdar-studio-windows');

if (!fs.existsSync(path.join(build, 'index.html'))) {
  console.error('No production build found. Run `npm run build` first.');
  process.exit(1);
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
fs.cpSync(build, path.join(target, 'app'), { recursive: true });
for (const name of ['start.cmd', 'server.ps1', 'README.txt']) {
  fs.copyFileSync(path.join(__dirname, name), path.join(target, name));
}
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(target, 'LICENSE'));

console.log(`Made ${path.relative(root, target)}`);
