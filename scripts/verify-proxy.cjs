const { backend, devPort } = require('./local-environment.cjs');

async function read(base, endpoint) {
  const response = await fetch(new URL(endpoint, base), {
    headers: { accept: 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  });
  return { status: response.status, text: await response.text() };
}

(async () => {
  const endpoint = '/api/v1/guest/comm/config';
  const reference = await read(backend, endpoint);
  if (reference.status !== 200) throw new Error(`后端公共配置返回异常状态：${reference.status}`);
  JSON.parse(reference.text);
  // 使用无效令牌验证订阅路由转发，不请求真实订阅或触发供应商配置获取。
  const subscriptionEndpoint = '/s/__usun_proxy_check_invalid__?flag=clash';
  const subscriptionReference = await read(backend, subscriptionEndpoint);
  if (![401, 403].includes(subscriptionReference.status)) {
    throw new Error(`后端订阅无效令牌返回异常状态：${subscriptionReference.status}`);
  }
  const base = `http://127.0.0.1:${devPort}`;
  const index = await read(base, '/');
  if (index.status !== 200 || !index.text.includes('<html')) throw new Error(`页面检查失败：${base}`);
  const config = await read(base, endpoint);
  if (config.status !== reference.status || config.text !== reference.text) {
    throw new Error(`公共配置代理与直连后端不一致：${base}`);
  }
  const plugin = await read(base, '/api/v1/provider-bridge/ping');
  if (![401, 403].includes(plugin.status)) throw new Error(`插件未登录访问返回异常状态：${base}，${plugin.status}`);
  const subscription = await read(base, subscriptionEndpoint);
  if (subscription.status !== subscriptionReference.status || subscription.text !== subscriptionReference.text) {
    throw new Error(`订阅短链接代理与直连后端不一致：${base}，${subscription.status}`);
  }
  console.log(`检查通过：${base} 页面、公共 API 代理、插件未登录拦截、订阅短链接代理`);
  console.log('本次检查没有登录、下单或调用 VOX，不代表用户业务流程已经验收');
})().catch((error) => {
  console.error(`连通性检查失败：${error.message}`);
  process.exitCode = 1;
});
