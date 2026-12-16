// 仅由 usun-xboard 入口调用，显式选择客户端格式，避免下载器 UA 导致格式误判。
export function getClientSubscriptionUrl(subscribeUrl, clientType) {
  const flags = {
    shadowrocket: 'shadowrocket',
    surge: 'surge-ios',
    'surge-mac': 'surge-mac',
    stash: 'stash',
    'stash-mac': 'stash',
    v2rayng: 'v2rayng',
    flclash: 'flclash',
    'clash-meta-android': 'meta',
    'clashx-meta': 'meta',
    clashverge: 'verge',
    'singbox-ios': 'sing-box',
    'singbox-android': 'sing-box',
    'singbox-windows': 'sing-box',
    'singbox-macos': 'sing-box',
    'hiddify-ios': 'hiddify',
    'hiddify-android': 'hiddify',
    'hiddify-windows': 'hiddify',
    'hiddify-macos': 'hiddify',
  };
  if (!Object.prototype.hasOwnProperty.call(flags, clientType)) return subscribeUrl;

  const url = new URL(subscribeUrl, window.location.href);
  url.searchParams.set('flag', flags[clientType]);
  return url.href;
}
