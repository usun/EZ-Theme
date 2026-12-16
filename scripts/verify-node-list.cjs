const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

async function main() {
  const root = path.resolve(__dirname, '..');
  const apiSource = await fs.readFile(path.join(root, 'src/api/servers.js'), 'utf8');
  const helperSource = await fs.readFile(path.join(root, 'src/utils/nodeDisplay.js'), 'utf8');
  const viewSource = await fs.readFile(path.join(root, 'src/views/servers/NodeList.vue'), 'utf8');
  let checks = 0;
  for (const mode of ['usun-xboard', 'usun-xboard-disabled', 'Xboard', 'V2board', 'Xiao-V2board']) {
    let result = { data: [{ id: 'vox-hk', source: 'vox', is_online: null }] };
    let failure;
    const calls = [];
    const context = vm.createContext({});
    const request = new vm.SyntheticModule(['default'], function () {
      this.setExport('default', async (options) => {
        calls.push(options);
        if (failure) throw failure;
        return result;
      });
    }, { context });
    const config = new vm.SyntheticModule(['detectProviderBridge'], function () {
      this.setExport('detectProviderBridge', async () => mode === 'usun-xboard');
    }, { context });
    const api = new vm.SourceTextModule(apiSource, { context });
    await api.link((specifier) => {
      if (specifier === './request') return request;
      if (specifier === '@/utils/pluginCapabilities') return config;
      throw new Error(`意外依赖：${specifier}`);
    });
    await api.evaluate();
    assert.equal(await api.namespace.fetchServerNodes(), result);
    assert.equal(calls[0].url, mode === 'usun-xboard' ? '/provider-bridge/nodes' : '/user/server/fetch');
    assert.equal(calls[0].method, 'get');
    result = { data: [] };
    assert.equal((await api.namespace.fetchServerNodes()).data.length, 0);
    for (const invalid of [undefined, null, '<html>错误页</html>', {}, { data: null }, { data: {} }]) {
      result = invalid;
      await assert.rejects(api.namespace.fetchServerNodes(), /节点列表响应格式无效/);
    }
    for (const status of [401, 403, 404, 500]) {
      failure = Object.assign(new Error('模拟接口异常'), { response: { status } });
      const before = calls.length;
      await assert.rejects(api.namespace.fetchServerNodes(), (error) => error === failure);
      assert.equal(calls.length, before + 1, '接口失败不能悄悄回退并隐藏故障');
    }
    checks += 14;
  }

  const helper = new vm.SourceTextModule(helperSource);
  await helper.link(() => { throw new Error('展示工具不应依赖外部模块'); });
  await helper.evaluate();
  const { getNodeStatus, canViewNodeDetails } = helper.namespace;
  for (const value of [1, true, '1']) assert.equal(getNodeStatus({ is_online: value }), 'online');
  for (const value of [0, false, '0']) assert.equal(getNodeStatus({ is_online: value }), 'offline');
  for (const value of [null, undefined, '', 2]) assert.equal(getNodeStatus({ is_online: value }), 'unknown');
  assert.equal(canViewNodeDetails({ source: 'vox', host: '192.0.2.1', port: 443 }), false);
  assert.equal(canViewNodeDetails({ source: 'native' }), false);
  assert.equal(canViewNodeDetails({ source: 'native', host: '192.0.2.1', port: 443 }), true);
  checks += 13;

  // 执行真实页面的取数函数，验证异常、空态和重试时不会残留旧节点。
  const start = viewSource.indexOf('const fetchNodes = async () => {');
  const end = viewSource.indexOf('onMounted(', start);
  assert.ok(start >= 0 && end > start);
  const state = { loading: { value: false }, error: { value: '' }, nodes: { value: [{ id: '旧节点' }] } };
  let response = { data: [{ id: 'vox-hk' }] };
  let error;
  const notices = [];
  const page = vm.createContext({
    ...state,
    fetchServerNodes: async () => {
      assert.equal(state.nodes.value.length, 0, '重新取数时应清除旧数据');
      if (error) throw error;
      return response;
    },
    $toast: { showToast: (message, type) => {
      assert.equal(type, 'error');
      notices.push(message);
    } },
    t: (key) => key,
    console: { error: () => {} },
  });
  vm.runInContext(`${viewSource.slice(start, end)}globalThis.fetchNodes = fetchNodes;`, page);
  await page.fetchNodes();
  assert.equal(state.nodes.value[0].id, 'vox-hk');
  assert.equal(state.loading.value, false);
  error = { response: { message: '登录已过期' } };
  await page.fetchNodes();
  assert.equal(state.nodes.value.length, 0);
  assert.equal(state.error.value, '登录已过期');
  assert.equal(notices.at(-1), '登录已过期');
  error = undefined;
  response = { data: [] };
  await page.fetchNodes();
  assert.equal(state.error.value, '');
  assert.equal(state.nodes.value.length, 0);
  assert.equal(state.loading.value, false);
  checks += 8;
  console.log(`通过：节点列表前端 ${checks} 项检查，覆盖面板路由、异常、三态展示和重试`);
}

main().catch((error) => {
  console.error('节点列表前端检查失败：', error);
  process.exitCode = 1;
});
