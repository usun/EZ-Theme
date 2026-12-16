const fs = require('node:fs');
const path = require('node:path');

// 从实际执行脚本的 npm 安装读取版本，避免继承的 user-agent 填入错误版本。
let version;
if (process.env.npm_execpath) {
  const manifestPath = path.resolve(path.dirname(process.env.npm_execpath), '..', 'package.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.name === 'npm') version = manifest.version;
  }
}

module.exports = version;
