const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function load(projectMode, overrides = {}) {
  const root = path.resolve(__dirname, '..');
  const source = await fs.readFile(path.join(root, 'src/views/profile/UserProfile.vue'), 'utf8');
  const script = source.slice(source.indexOf('<script setup name="UserProfile">') + '<script setup name="UserProfile">'.length, source.indexOf('</script>'));
  let mounted;
  const calls = [];
  const context = vm.createContext({
    defineOptions: () => {},
    console: { error: () => {} },
    setTimeout: () => 0,
  });
  const synthetic = (values) => new vm.SyntheticModule(Object.keys(values), function () {
    for (const [key, value] of Object.entries(values)) this.setExport(key, value);
  }, { context });
  const apiNames = ['getUserInfo', 'changePassword', 'resetSecurity', 'updateRemindSettings', 'redeemGiftCard', 'getActiveSession', 'removeActiveSession', 'getCommConfig', 'getTelegramBotInfo', 'getUserSubscribe'];
  const defaults = {
    getUserInfo: { data: { email: 'fixture@example.invalid', remind_expire: 1, remind_traffic: 0 } },
    getActiveSession: { data: [] },
    getCommConfig: { data: { is_telegram: 0, telegram_discuss_link: 'https://example.invalid/group' } },
    getTelegramBotInfo: { data: { username: 'fixture_bot' } },
    getUserSubscribe: { data: { subscribe_url: 'https://example.invalid/subscription' } },
  };
  const user = synthetic(Object.fromEntries(apiNames.map((name) => [name, async (...args) => {
    calls.push({ name, args });
    return overrides[name] ? overrides[name](...args) : defaults[name] || { data: true };
  }])));
  const modules = {
    vue: synthetic({ ref: (value) => ({ value }), computed: (get) => ({ get value() { return get(); } }), onMounted: (callback) => { mounted = callback; }, watch: () => {} }),
    'vue-i18n': synthetic({ useI18n: () => ({ t: (key) => key }) }),
    'vue-router': synthetic({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: () => {} }) }),
    '@/api/user': user,
    '@/utils/formatters': synthetic({ formatDate: String }),
    '@/hooks/useToast': synthetic({ default: () => ({ success: () => {}, error: () => {} }) }),
    '@/i18n': synthetic({ reloadMessages: async () => {} }),
    '@/utils/baseConfig': synthetic({ DASHBOARD_CONFIG: { showImportSubscription: true }, PROFILE_CONFIG: { showRecentDevices: true }, isUsunXboard: () => projectMode }),
    '@tabler/icons-vue': synthetic(Object.fromEntries(['IconAlertTriangle', 'IconLock', 'IconRefresh', 'IconCopy', 'IconX', 'IconGift', 'IconDevices', 'IconDeviceMobile', 'IconDeviceDesktop', 'IconBrowser', 'IconTrash', 'IconBrandTelegram'].map((name) => [name, {}]))),
  };
  const module = new vm.SourceTextModule(`${script}\nexport { loading, error, userInfo, loadingSubscription, subscriptionError, subscriptionUrl, loadingSessions, telegramError, telegramBotInfo, showTelegramCard, fetchUserInfo, fetchSubscribeInfo, fetchTelegramInfo };`, { context });
  await module.link((name) => {
    assert.ok(modules[name], `意外依赖：${name}`);
    return modules[name];
  });
  await module.evaluate();
  return { ...module.namespace, mount: () => mounted(), calls };
}

const settle = () => new Promise(setImmediate);

async function main() {
  const info = deferred();
  const subscription = deferred();
  const sessions = deferred();
  const page = await load(true, {
    getUserInfo: () => info.promise,
    getUserSubscribe: () => subscription.promise,
    getActiveSession: () => sessions.promise,
  });
  page.mount();
  await settle();
  assert.equal(page.loading.value, true);
  assert.ok(page.calls.some((call) => call.name === 'getUserSubscribe'), '订阅应与资料并行启动');
  assert.ok(!page.calls.some((call) => call.name === 'getTelegramBotInfo'), '关闭 Telegram 时不得查询机器人');
  info.resolve({ data: { email: 'fixture@example.invalid' } });
  await settle();
  assert.equal(page.loading.value, false, '辅助请求未结束时主体也应显示');
  assert.equal(page.loadingSubscription.value, true);
  assert.equal(page.loadingSessions.value, true);
  assert.equal(page.showTelegramCard.value, true, '机器人关闭时仍保留交流群');
  subscription.reject(new Error('模拟订阅故障'));
  sessions.resolve({ data: [] });
  await settle();
  assert.equal(page.loading.value, false);
  assert.ok(page.subscriptionError.value);

  let subscribeFailed = true;
  const retry = await load(true, { getUserSubscribe: async () => {
    if (subscribeFailed) throw new Error('模拟订阅故障');
    return { data: { subscribe_url: 'https://example.invalid/recovered' } };
  } });
  retry.mount();
  await settle();
  assert.ok(retry.subscriptionError.value);
  subscribeFailed = false;
  await retry.fetchSubscribeInfo();
  assert.equal(retry.subscriptionError.value, '');
  assert.equal(retry.subscriptionUrl.value, 'https://example.invalid/recovered');

  let botFailed = true;
  const bot = await load(true, {
    getCommConfig: async () => ({ data: { is_telegram: '1' } }),
    getTelegramBotInfo: async () => {
      if (botFailed) throw new Error('模拟机器人超时');
      return { data: { username: 'fixture_bot' } };
    },
  });
  bot.mount();
  await settle();
  assert.equal(bot.loading.value, false);
  assert.ok(bot.telegramError.value);
  assert.equal(bot.calls.find((call) => call.name === 'getTelegramBotInfo').args[0].timeout, 5000);
  botFailed = false;
  await bot.fetchTelegramInfo();
  assert.equal(bot.telegramError.value, '');
  assert.equal(bot.telegramBotInfo.value.username, 'fixture_bot');

  const broken = await load(true, { getUserInfo: async () => { throw new Error('模拟资料故障'); } });
  broken.mount();
  await settle();
  assert.equal(broken.loading.value, false);
  assert.ok(broken.error.value, '资料故障仍需显示整页错误');

  const legacySessions = deferred();
  const legacy = await load(false, { getActiveSession: () => legacySessions.promise });
  legacy.mount();
  await settle();
  assert.equal(legacy.loading.value, true, '其他面板保留原等待逻辑');
  assert.ok(legacy.calls.some((call) => call.name === 'getTelegramBotInfo'), '其他面板不改变原 Telegram 行为');
  assert.equal(legacy.calls.find((call) => call.name === 'getTelegramBotInfo').args[0], undefined);
  legacySessions.resolve({ data: [] });
  await settle();
  assert.equal(legacy.loading.value, false);

  // 验证真实请求封装只在调用方指定时覆盖超时，不改变其他页面的默认行为。
  const requestCalls = [];
  const apiContext = vm.createContext({});
  const requestModule = new vm.SyntheticModule(['default'], function () {
    this.setExport('default', (options) => { requestCalls.push(options); return options; });
  }, { context: apiContext });
  const configModule = new vm.SyntheticModule(['isXboard'], function () {
    this.setExport('isXboard', () => true);
  }, { context: apiContext });
  const apiSource = await fs.readFile(path.resolve(__dirname, '../src/api/user.js'), 'utf8');
  const apiModule = new vm.SourceTextModule(apiSource, { context: apiContext });
  await apiModule.link((name) => name === './request' ? requestModule : configModule);
  await apiModule.evaluate();
  apiModule.namespace.getTelegramBotInfo();
  apiModule.namespace.getTelegramBotInfo({ timeout: 5000 });
  assert.equal(requestCalls[0].timeout, undefined);
  assert.equal(requestCalls[1].timeout, 5000);
  assert.equal(requestCalls[1].url, '/user/telegram/getBotInfo');
  console.log('通过：个人中心并行取数、主体独立加载、Telegram 开关及短超时、分区错误重试、资料故障与其他面板兼容');
}

main().catch((error) => { console.error('个人中心加载回归失败：', error); process.exitCode = 1; });
