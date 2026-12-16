const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

async function load(mode = true, initialCache = null) {
  let now = 1000000;
  let response = { data: { enabled: true, features: { nodes: true } } };
  let failure;
  const calls = [];
  const storage = new Map(initialCache ? [['ez_provider_bridge_capabilities_v1', JSON.stringify(initialCache)]] : []);
  const context = vm.createContext({
    Date: { now: () => now },
    sessionStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  });
  const request = new vm.SyntheticModule(['default'], function () {
    this.setExport('default', async (options) => {
      calls.push(options);
      if (failure) throw failure;
      return response;
    });
  }, { context });
  const config = new vm.SyntheticModule(['isUsunXboard'], function () {
    this.setExport('isUsunXboard', () => mode);
  }, { context });
  const root = path.resolve(__dirname, '..');
  const capability = new vm.SourceTextModule(await fs.readFile(path.join(root, 'src/utils/pluginCapabilities.js'), 'utf8'), { context });
  await capability.link((specifier) => {
    if (specifier === '@/api/request') return request;
    if (specifier === '@/utils/baseConfig') return config;
    throw new Error(`意外依赖：${specifier}`);
  });
  await capability.evaluate();
  const nodes = new vm.SourceTextModule(await fs.readFile(path.join(root, 'src/api/servers.js'), 'utf8'), { context });
  await nodes.link((specifier) => specifier === './request' ? request : capability);
  await nodes.evaluate();
  return {
    ...capability.namespace, nodes: nodes.namespace, calls,
    advance: (milliseconds) => { now += milliseconds; },
    respond: (value) => { response = value; failure = undefined; },
    fail: (status) => { failure = Object.assign(new Error('模拟能力探测失败'), { response: { status } }); },
  };
}

async function main() {
  const api = await load();
  assert.deepEqual(await Promise.all([api.detectProviderBridge(), api.detectProviderBridge()]), [true, true]);
  assert.equal(api.calls.length, 1, '并发探测应合并');
  assert.equal(await api.detectProviderBridge(), true);
  assert.equal(api.calls.length, 1);
  api.advance(5 * 60 * 1000);
  assert.equal(api.providerBridgeAvailableSync(), false, '同步读取也必须遵守缓存有效期');
  api.respond({ data: { enabled: false, features: { nodes: false } } });
  assert.equal(await api.detectProviderBridge(), false);
  assert.equal(api.calls.length, 2, '内存缓存过期应重新探测');
  api.respond({ data: [{ id: 'native-1' }] });
  await api.nodes.fetchServerNodes();
  assert.equal(api.calls.at(-1).url, '/user/server/fetch');

  for (const status of [404, 405]) {
    const disabled = await load();
    disabled.fail(status);
    assert.equal(await disabled.detectProviderBridge(), false);
    assert.equal(await disabled.detectProviderBridge(), false);
    assert.equal(disabled.calls.length, 1, '明确未启用的结果应短时缓存');
  }
  for (const status of [undefined, 401, 403, 500]) {
    const unavailable = await load();
    unavailable.fail(status);
    await assert.rejects(unavailable.nodes.fetchServerNodes(), /模拟能力探测失败/);
    assert.equal(unavailable.calls.length, 1, '探测失败不应调用原生节点接口');
    unavailable.respond({ data: { enabled: true, features: { nodes: true } } });
    assert.equal(await unavailable.detectProviderBridge(), true, '网络错误不缓存，重试应恢复');
  }
  for (const invalid of [undefined, '<html>错误页</html>', {}, { data: {} }, { data: { enabled: true } }]) {
    const malformed = await load();
    malformed.respond(invalid);
    await assert.rejects(malformed.detectProviderBridge(), /平台能力响应格式无效/);
    malformed.respond({ data: { enabled: true, features: { nodes: true } } });
    assert.equal(await malformed.detectProviderBridge(), true, '无效响应不得缓存为未启用');
  }
  const stored = await load(true, { value: true, at: 1000000 });
  assert.equal(await stored.detectProviderBridge(), true);
  assert.equal(stored.calls.length, 0);
  stored.advance(300001);
  stored.fail(404);
  assert.equal(await stored.detectProviderBridge(), false, '会话缓存过期后应发现停用状态');
  stored.clearProviderBridgeCapability();
  assert.equal(stored.providerBridgeAvailableSync(), false);
  const other = await load(false, { value: true, at: 1000000 });
  assert.equal(await other.detectProviderBridge(), false);
  assert.equal(other.calls.length, 0, '其他面板不探测插件');
  console.log('通过：能力发现、并发合并、双层缓存过期、停用回退、网络异常保留与恢复、其他面板隔离');
}

main().catch((error) => { console.error('能力发现回归失败：', error); process.exitCode = 1; });
