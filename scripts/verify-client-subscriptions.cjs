const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

async function main() {
  const root = path.resolve(__dirname, '..');
  const helperSource = await fs.readFile(path.join(root, 'src/utils/clientSubscription.js'), 'utf8');
  const dashboard = await fs.readFile(path.join(root, 'src/views/dashboard/Dashboard.vue'), 'utf8');
  const start = dashboard.indexOf('const importToClient = (clientType) => {');
  const end = dashboard.indexOf('const goToSupport =', start);
  assert.ok(start >= 0 && end > start, '未找到真实客户端导入入口');
  const subscribeUrl = 'https://sub.example.test/api/v1/client/subscribe?token=a%2Bb%2F%3D&types=vless&filter=%E9%A6%99%E6%B8%AF&flag=old#existing';
  const clients = {
    shadowrocket: 'shadowrocket', surge: 'surge-ios', 'surge-mac': 'surge-mac', stash: 'stash', 'stash-mac': 'stash',
    v2rayng: 'v2rayng', flclash: 'flclash', 'clash-meta-android': 'meta', 'clashx-meta': 'meta', clashverge: 'verge',
    'singbox-ios': 'sing-box', 'singbox-android': 'sing-box', 'singbox-windows': 'sing-box', 'singbox-macos': 'sing-box',
    'hiddify-ios': 'hiddify', 'hiddify-android': 'hiddify', 'hiddify-windows': 'hiddify', 'hiddify-macos': 'hiddify',
  };
  let count = 0;
  for (const projectMode of [true, false]) {
    const context = vm.createContext({
      URL,
      window: { location: { href: 'https://panel.example.test/' }, btoa: (value) => Buffer.from(value, 'binary').toString('base64') },
      userPlan: { value: { subscribeUrl } },
      SITE_CONFIG: { siteName: '兼容测试' },
      providerBridgeEnabled: { value: projectMode },
      showToast: () => { throw new Error('导入不应触发错误提示'); },
      t: (key) => key,
      console: { error: (...args) => { throw new Error(args.join(' ')); } },
    });
    const helper = new vm.SourceTextModule(helperSource, { context });
    await helper.link(() => { throw new Error('辅助模块不应包含外部依赖'); });
    await helper.evaluate();
    context.getClientSubscriptionUrl = helper.namespace.getClientSubscriptionUrl;
    vm.runInContext(`${dashboard.slice(start, end)}globalThis.importToClient = importToClient;`, context);

    for (const [client, flag] of Object.entries(clients)) {
      context.importToClient(client);
      const launched = context.window.location.href;
      let nested;
      if (client === 'shadowrocket') {
        nested = Buffer.from(launched.split('sub://')[1].split('?remark=')[0], 'base64url').toString('utf8');
      } else if (client.startsWith('hiddify-')) {
        nested = launched.slice('hiddify://import/'.length, launched.lastIndexOf('#'));
      } else {
        nested = new URL(launched).searchParams.get('url');
      }
      const parsed = new URL(nested);
      assert.equal(parsed.searchParams.get('flag'), projectMode ? flag : 'old', `${client} 的格式选择错误`);
      assert.equal(parsed.searchParams.getAll('flag').length, 1, '格式参数不应重复');
      assert.equal(parsed.searchParams.get('token'), 'a+b/=', '订阅凭证发生变化');
      assert.equal(parsed.searchParams.get('types'), 'vless', '协议筛选发生变化');
      assert.equal(parsed.searchParams.get('filter'), '香港', '中文筛选发生变化');
      assert.equal(parsed.hash, '#existing', '订阅片段发生变化');
      if (!projectMode) assert.equal(nested, subscribeUrl, '其他面板的原订阅地址发生变化');
      count++;
    }
    assert.equal(context.getClientSubscriptionUrl(subscribeUrl, 'unknown-client'), subscribeUrl, '未知客户端不应改变订阅');
  }
  console.log(`通过：${count} 项真实导入入口检查，覆盖格式参数、凭证、筛选和其他面板兼容性`);
}

main().catch((error) => {
  console.error('客户端订阅检查失败：', error);
  process.exitCode = 1;
});
