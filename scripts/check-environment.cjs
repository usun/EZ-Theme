const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const npmVersion = require('./npm-version.cjs');
const lockPath = path.join(root, 'package-lock.json');
const problems = [];

if (process.versions.node !== pkg.engines.node) {
  problems.push(`Node 版本不匹配：需要 ${pkg.engines.node}，当前为 ${process.versions.node}`);
}
if (npmVersion !== pkg.engines.npm) {
  problems.push(`npm 版本无法确认或不匹配，请使用 npm ${pkg.engines.npm} 执行 npm run check:env`);
}
if (!fs.existsSync(lockPath)) {
  problems.push('缺少依赖锁文件，请先完成首次依赖安装');
}
if (!fs.existsSync(path.join(root, 'node_modules/@vue/cli-service/package.json'))) {
  problems.push('缺少构建工具，请执行 npm ci --include=dev');
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({
    node: process.versions.node,
    npm: npmVersion,
    platform: `${process.platform}/${process.arch}`,
    lockSha256: createHash('sha256').update(fs.readFileSync(lockPath)).digest('hex'),
    backend: '开发默认代理到 http://127.0.0.1:7001',
  }, null, 2));
}
