const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');

async function main() {
  const root = path.resolve(__dirname, '..');
  const helperSource = await fs.readFile(path.join(root, 'src/utils/trafficDisplay.js'), 'utf8');
  const apiSource = await fs.readFile(path.join(root, 'src/api/trafficLog.js'), 'utf8');
  const helper = new vm.SourceTextModule(helperSource);
  await helper.link(() => { throw new Error('展示工具不应有外部依赖'); });
  await helper.evaluate();
  const { remainingTrafficText, trafficSummaryNote, buildTrafficSeries } = helper.namespace;
  const summary = {
    available: true, unlimited: false, quota_bytes: 10000,
    total_used_bytes: 1000, remaining_bytes: 9000, accuracy: 'standard', status: 'success', updated_at: null,
  };
  assert.equal(remainingTrafficText(summary, (value) => `${value} 字节`), '9000 字节');
  assert.equal(remainingTrafficText({ ...summary, available: false, remaining_bytes: null }, String), '待同步');
  assert.equal(remainingTrafficText({ ...summary, unlimited: true, remaining_bytes: null }, String), '不限流量');
  assert.equal(remainingTrafficText({ ...summary, remaining_bytes: 0 }, String), '0');
  assert.match(trafficSummaryNote({ ...summary, accuracy: 'estimated' }), /估算/);
  assert.match(trafficSummaryNote({ ...summary, status: 'delayed' }), /更新延迟/);
  for (const note of [trafficSummaryNote(summary), trafficSummaryNote({ ...summary, accuracy: 'estimated', status: 'delayed' })]) {
    assert.doesNotMatch(note, /vox|native|自建|供应商|UTC|上游/i);
  }
  const chart = buildTrafficSeries([
    { date: '2026-12-02', total_bytes: 1300 },
    { date: '2026-11-30', total_bytes: null },
    { date: '2026-12-01', total_bytes: 0 },
  ]);
  assert.deepEqual(Array.from(chart.dates), ['2026-11-30', '2026-12-01', '2026-12-02']);
  assert.equal(chart.series.length, 1);
  assert.deepEqual(Array.from(chart.series[0].data), [null, 0, 1300]);
  assert.equal(chart.series[0].connectNulls, false);
  assert.equal(chart.series[0].name, '已记录流量');

  for (const mode of ['usun-xboard', 'usun-xboard-disabled', 'Xboard', 'V2board', 'Xiao-V2board']) {
    let result = { data: {
      records: [], trend: [], range: {}, period_total: {}, billing_applied: true, summary,
    } };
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
    const display = new vm.SourceTextModule(helperSource, { context });
    await display.link(() => {});
    const api = new vm.SourceTextModule(apiSource, { context });
    await api.link((specifier) => {
      if (specifier === './request') return request;
      if (specifier === '@/utils/pluginCapabilities') return config;
      if (specifier === '@/utils/trafficDisplay') return display;
      throw new Error(`意外依赖：${specifier}`);
    });
    await api.evaluate();
    assert.equal(await api.namespace.getTrafficLog(90), result);
    assert.equal(calls[0].url, mode === 'usun-xboard' ? '/provider-bridge/traffic' : '/user/stat/getTrafficLog');
    if (mode !== 'usun-xboard') {
      assert.equal(calls[0].params, undefined);
      continue;
    }
    assert.equal(calls[0].params.days, 90);
    assert.deepEqual(Object.keys(calls[0].params), ['days']);
    for (const invalid of [undefined, '<html>错误页</html>', {}, { data: [] }, { data: { records: [] } }]) {
      result = invalid;
      await assert.rejects(api.namespace.getTrafficLog(), /响应格式无效/);
    }
    result = { data: summary };
    assert.equal(await api.namespace.getTrafficSummary(), result);
    assert.equal(calls.at(-1).url, '/provider-bridge/traffic/summary');
    result = { data: { available: true } };
    await assert.rejects(api.namespace.getTrafficSummary(), /摘要响应格式无效/);
    for (const status of [401, 403, 404, 500]) {
      failure = Object.assign(new Error('模拟接口异常'), { response: { status } });
      const before = calls.length;
      await assert.rejects(api.namespace.getTrafficLog(), (error) => error === failure);
      assert.equal(calls.length, before + 1, '失败时不应回退到统计不完整的接口');
    }
  }
  const page = await fs.readFile(path.join(root, 'src/views/trafficLog/UnifiedTrafficLog.vue'), 'utf8');
  const nodePage = await fs.readFile(path.join(root, 'src/views/servers/NodeList.vue'), 'utf8');
  assert.doesNotMatch(page, /Vox|自建|按来源|流量来源|server_rate|timezone|period_totals/i);
  assert.doesNotMatch(nodePage, /nativeSource|\? 'Vox'/);
  console.log('通过：统一流量摘要、单一趋势、来源信息隔离、缺失值、账单日期、四种面板路由及异常传播');
}
main().catch((error) => { console.error('流量前端回归失败：', error); process.exitCode = 1; });
