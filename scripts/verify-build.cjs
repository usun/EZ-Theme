const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const cli = path.join(root, 'node_modules/@vue/cli-service/bin/vue-cli-service.js');
const local = path.join(root, '.local');
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

function snapshot(directory, prefix = '') {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const absolute = path.join(directory, entry.name);
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...snapshot(absolute, relative));
    else if (entry.isFile()) files.push({ path: relative, sha256: sha256(fs.readFileSync(absolute)) });
    else throw new Error(`构建产物中存在不支持的文件类型：${relative}`);
  }
  return files;
}

try {
  fs.mkdirSync(local, { recursive: true });
  const manifests = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    console.log(`开始第 ${attempt} 次干净产物构建`);
    fs.rmSync(path.join(root, 'node_modules/.cache'), { recursive: true, force: true });
    const result = spawnSync(process.execPath, [cli, 'build'], {
      cwd: root,
      env: process.env,
      encoding: 'utf8',
      maxBuffer: 24 * 1024 * 1024,
    });
    fs.writeFileSync(path.join(local, `build-${attempt}.log`), `${result.stdout || ''}\n${result.stderr || ''}`);
    if (result.error || result.status !== 0) throw new Error(`第 ${attempt} 次构建失败，请查看 .local/build-${attempt}.log`);
    manifests.push(snapshot(dist));
  }

  const first = new Map(manifests[0].map((file) => [file.path, file.sha256]));
  const second = new Map(manifests[1].map((file) => [file.path, file.sha256]));
  const differences = [...new Set([...first.keys(), ...second.keys()])]
    .filter((file) => first.get(file) !== second.get(file)).sort();
  const report = {
    node: process.versions.node,
    npm: require('./npm-version.cjs'),
    platform: `${process.platform}/${process.arch}`,
    lockSha256: sha256(fs.readFileSync(path.join(root, 'package-lock.json'))),
    fileCount: manifests[1].length,
    identical: differences.length === 0,
    differences,
    files: manifests[1],
    scope: '相同源码、依赖安装及本机平台；每次清理编译缓存和构建输出，不代表跨平台或离线构建验证',
  };
  fs.writeFileSync(path.join(local, 'build-verification.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (differences.length) throw new Error(`两次构建存在 ${differences.length} 个差异，见 .local/build-verification.json`);
  console.log(`校验通过：${report.fileCount} 个文件的路径与 SHA-256 完全一致`);
  console.log('报告：.local/build-verification.json');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
