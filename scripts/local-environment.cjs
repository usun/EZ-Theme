const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

// 已有进程变量优先，其次为本地覆盖文件，最后为团队默认配置。
for (const name of ['.env.development.local', '.env.development']) {
  const filePath = path.join(root, name);
  if (fs.existsSync(filePath)) process.loadEnvFile(filePath);
}

const backend = new URL(process.env.DEV_PROXY_TARGET || 'http://127.0.0.1:7001');
if (!['http:', 'https:'].includes(backend.protocol) || backend.pathname !== '/' || backend.search || backend.hash) {
  throw new Error('DEV_PROXY_TARGET 必须是 HTTP 或 HTTPS 服务地址，不能包含额外路径');
}

module.exports = {
  root,
  backend,
  devPort: Number(process.env.DEV_PORT || 8080),
};
