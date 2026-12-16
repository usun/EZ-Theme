import request from './request';
import { detectProviderBridge } from '@/utils/pluginCapabilities';

export async function fetchServerNodes() {
  // 运行时探测插件能力：插件停用或供应商未启用时回退 Xboard 原生节点接口。
  const useProviderBridge = await detectProviderBridge();
  const response = await request({
    url: useProviderBridge ? '/provider-bridge/nodes' : '/user/server/fetch',
    method: 'get'
  });

  if (!response || !Array.isArray(response.data)) {
    throw new Error('节点列表响应格式无效');
  }

  return response;
}
