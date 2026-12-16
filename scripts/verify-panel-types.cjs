const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

// 在独立上下文加载真实源码，以隔离各面板的配置常量和请求拦截器。
async function loadPanel(config) {
  const requestHandlers = [];
  const requests = [];
  const request = (options) => {
    let result = { headers: {}, ...options };
    for (const handler of requestHandlers) result = handler(result);
    requests.push(result);
    return result;
  };
  request.interceptors = {
    request: { use: (handler) => requestHandlers.push(handler) },
    response: { use: () => {} },
  };
  const context = vm.createContext({
    window: { EZ_CONFIG: config, location: { href: 'https://panel.example.test/' } },
    localStorage: { getItem: () => '测试认证令牌' },
    URL,
    URLSearchParams,
    console,
    process: { env: { NODE_ENV: 'test' } },
  });
  const cache = new Map();
  const sources = {
    baseConfig: 'src/utils/baseConfig.js',
    request: 'src/api/request.js',
    user: 'src/api/user.js',
  };
  const aliases = {
    '@/utils/baseConfig': 'baseConfig',
    './request': 'request',
  };
  const stubs = {
    '@/utils/apiAvailabilityChecker': { getAvailableApiUrl: () => 'https://available.example.test/api/v1' },
    axios: { default: { create: () => request } },
    './utils/pathMapper': { mapApiPath: (url) => url },
    '@/api/utils/encryption': { getEncrypUrl: (url) => url, randomIv: () => '测试初始向量' },
  };

  async function getModule(id) {
    if (cache.has(id)) return cache.get(id);
    let module;
    if (Object.prototype.hasOwnProperty.call(stubs, id)) {
      const exports = stubs[id];
      module = new vm.SyntheticModule(Object.keys(exports), function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
      }, { context, identifier: id });
    } else {
      assert.ok(sources[id], `未定义的测试模块：${id}`);
      const source = await fs.readFile(path.join(root, sources[id]), 'utf8');
      module = new vm.SourceTextModule(source, { context, identifier: id });
    }
    cache.set(id, module);
    await module.link((specifier) => getModule(aliases[specifier] || specifier));
    return module;
  }

  const user = await getModule('user');
  await user.evaluate();
  return { base: cache.get('baseConfig').namespace, user: user.namespace, request, requests };
}

async function main() {
  const cases = [
    { type: 'V2board', xboard: false, xiao: false, usun: false },
    { type: 'Xiao-V2board', xboard: false, xiao: true, usun: false },
    { type: 'Xboard', xboard: true, xiao: false, usun: false },
    { type: 'usun-xboard', xboard: true, xiao: false, usun: true },
    { type: undefined, xboard: false, xiao: false, usun: false },
  ];

  for (const expected of cases) {
    const config = {
      API_CONFIG: { urlMode: 'static', staticBaseUrl: '/api/v1' },
      ...(expected.type === undefined ? {} : { PANEL_TYPE: expected.type }),
    };
    const { base, user, request } = await loadPanel(config);
    assert.equal(base.PANEL_TYPE, expected.type ?? 'V2board', '面板类型或缺省值错误');
    assert.equal(base.isXboard(), expected.xboard, 'Xboard兼容判断错误');
    assert.equal(base.isXiaoV2board(), expected.xiao, 'Xiao面板判断错误');
    assert.equal(base.isUsunXboard(), expected.usun, '项目专属判断错误');

    const post = request({ url: '/user/update', method: 'post', data: { email: 'user+test@example.test' } });
    const formEncoded = expected.xboard || expected.xiao;
    assert.equal(post.data instanceof URLSearchParams, formEncoded, 'POST编码与面板不匹配');
    if (formEncoded) {
      assert.equal(post.headers['Content-Type'], 'application/x-www-form-urlencoded', '表单请求头错误');
      assert.equal(post.data.get('email'), 'user+test@example.test', 'POST参数值发生变化');
    } else {
      assert.equal(post.data.email, 'user+test@example.test', '默认请求参数发生变化');
    }
    assert.equal(post.headers.Authorization, '测试认证令牌', '认证头发生变化');

    const gift = user.redeemGiftCard('测试兑换码');
    assert.equal(gift.url, expected.xboard ? '/user/gift-card/redeem' : '/user/redeemgiftcard', '礼品卡路径错误');
    const giftKey = expected.xboard ? 'code' : 'giftcard';
    assert.equal(formEncoded ? gift.data.get(giftKey) : gift.data[giftKey], '测试兑换码', '礼品卡参数错误');

    const get = request({ url: '/user/info', method: 'get' });
    assert.equal(get.method, 'get', 'GET方法发生变化');
    assert.equal(get.data, undefined, 'GET请求被添加了请求体');
    assert.equal(get.baseURL, '/api/v1', '同源API地址发生变化');

    // 面板类型与连接方式独立，逐个验证原有地址模式。
    config.API_CONFIG = { urlMode: 'static', staticBaseUrl: 'https://api.example.test/api/v1' };
    assert.equal(base.getApiBaseUrl(), config.API_CONFIG.staticBaseUrl, '静态API地址错误');
    config.API_CONFIG.staticBaseUrl = ['https://first.example.test/api/v1'];
    assert.equal(base.getApiBaseUrl(), config.API_CONFIG.staticBaseUrl[0], '单地址数组错误');
    config.API_CONFIG.staticBaseUrl.push('https://second.example.test/api/v1');
    assert.equal(base.getApiBaseUrl(), 'https://available.example.test/api/v1', '多地址选择错误');
    config.API_CONFIG = {
      urlMode: 'auto',
      autoConfig: { useSameProtocol: true, appendApiPath: true, apiPath: '/api/v1' },
    };
    assert.equal(base.getApiBaseUrl(), 'https://panel.example.test/api/v1', '自动API地址错误');
    config.API_MIDDLEWARE_ENABLED = true;
    config.API_MIDDLEWARE_URL = 'https://middleware.example.test/';
    config.API_MIDDLEWARE_PATH = '/proxy';
    assert.equal(base.getApiBaseUrl(), 'https://middleware.example.test/proxy', '中间件地址错误');
    config.API_MIDDLEWARE_KEY = '测试密钥';
    assert.equal(base.getApiBaseUrl(), 'https://middleware.example.test', '加密中间件地址错误');

    console.log(`通过：${expected.type ?? '缺省配置'} 的类型判断、POST编码、礼品卡请求与API地址模式`);
  }
}

main().catch((error) => {
  console.error('面板兼容性检查失败：', error);
  process.exitCode = 1;
});
