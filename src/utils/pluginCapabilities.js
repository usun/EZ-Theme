import request from '@/api/request';
import { isUsunXboard } from '@/utils/baseConfig';

/**
 * ProviderBridge 能力发现。
 *
 * 面板类型只能说明构建目标，不能说明插件当前是否启用。这里在运行时请求
 * 插件能力接口：插件停用后路由不再注册，请求返回 404，用户端应回退原生接口。
 * 结果短时缓存，避免每个页面重复探测；网络错误不缓存，下次自动重试。
 */
const CACHE_KEY = 'ez_provider_bridge_capabilities_v1';
const CACHE_TTL = 5 * 60 * 1000;

let cached = null;
let pending = null;

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry.value !== 'boolean' || !Number.isFinite(entry.at)) return null;
    if (!isFresh(entry)) return null;
    return entry;
  } catch (e) {
    return null;
  }
}

function writeCache(entry) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch (e) {
    // 隐私模式或存储不可用时只使用内存缓存。
  }
}

function store(value) {
  const entry = { value: value === true, at: Date.now() };
  cached = entry;
  writeCache(entry);
  return entry.value;
}

function isFresh(entry) {
  const age = entry ? Date.now() - entry.at : -1;
  return age >= 0 && age < CACHE_TTL;
}

/**
 * @param {{force?: boolean}} options
 * @returns {Promise<boolean>}
 */
export async function detectProviderBridge(options = {}) {
  if (!isUsunXboard()) return false;

  if (!options.force) {
    if (isFresh(cached)) return cached.value;
    cached = null;
    const entry = readCache();
    if (entry) {
      cached = entry;
      return entry.value;
    }
  }

  if (pending) return pending;

  pending = (async () => {
    try {
      const response = await request({
        url: '/provider-bridge/capabilities',
        method: 'get',
        timeout: 5000
      });
      const data = response && response.data ? response.data : null;
      if (!data || typeof data.enabled !== 'boolean'
        || !data.features || typeof data.features.nodes !== 'boolean') {
        throw new Error('平台能力响应格式无效');
      }
      const enabled = !!(data && data.enabled === true);
      const features = data && data.features ? data.features : {};
      return store(enabled && features.nodes === true);
    } catch (error) {
      // 404/405 表示插件未启用或路由未注册；其他错误不缓存，等待下次重试。
      const status = error && error.response ? error.response.status : null;
      if (status === 404 || status === 405) return store(false);
      // 网络故障不能当作插件停用，否则会隐藏账本用量。
      throw error;
    } finally {
      pending = null;
    }
  })();

  return pending;
}

/** 同步读取最近一次探测结果，供渲染阶段使用。 */
export function providerBridgeAvailableSync() {
  return !!(isFresh(cached) && cached.value === true);
}

/** 清除缓存（切换站点或手动重试时使用）。 */
export function clearProviderBridgeCapability() {
  cached = null;
  pending = null;
  try {
    sessionStorage.removeItem(CACHE_KEY);
  } catch (e) {
    // 忽略存储异常。
  }
}
