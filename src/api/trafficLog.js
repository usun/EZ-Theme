import request from './request';
import { detectProviderBridge } from '@/utils/pluginCapabilities';
import { validateTrafficSummary } from '@/utils/trafficDisplay';

export async function getTrafficLog(days = 30) {
  const useProviderBridge = await detectProviderBridge();
  if (!useProviderBridge) return request({ url: '/user/stat/getTrafficLog', method: 'get' });
  const response = await request({
    url: '/provider-bridge/traffic', method: 'get', params: { days }
  });
  const data = response?.data;
  if (!data || !Array.isArray(data.records) || !Array.isArray(data.trend) || !data.range || !data.period_total
    || data.billing_applied !== true) throw new Error('流量记录响应格式无效');
  validateTrafficSummary(data.summary);
  return response;
}

export async function getTrafficSummary() {
  const useProviderBridge = await detectProviderBridge();
  if (!useProviderBridge) return { data: null };
  const response = await request({ url: '/provider-bridge/traffic/summary', method: 'get' });
  validateTrafficSummary(response?.data);
  return response;
}
