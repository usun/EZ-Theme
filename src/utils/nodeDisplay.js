// 三态展示兼容数字、布尔值和数字字符串；缺失状态不能解释为离线。
export function getNodeStatus(node) {
  if ([1, true, '1'].includes(node.is_online)) return 'online';
  if ([0, false, '0'].includes(node.is_online)) return 'offline';
  return 'unknown';
}

// Vox 只返回展示信息，不能用面板 UUID 拼接它的连接链接。
export function canViewNodeDetails(node) {
  return node.source !== 'vox' && Boolean(node.host && node.port);
}
