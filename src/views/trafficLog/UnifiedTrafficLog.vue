<template>
  <div class="trafficlog-container">
    <div class="trafficlog-inner">
      <section class="dashboard-card">
        <div class="card-header">
          <h2 class="card-title">{{ $t('trafficLog.title') }}</h2>
          <button type="button" :disabled="loading" @click="fetchTrafficData">刷新</button>
        </div>
        <p class="description">查看套餐流量用量与账单记录，计费倍率已计入用量。</p>
        <div class="filters">
          <label>查询范围
            <select v-model.number="days" @change="fetchTrafficData">
              <option :value="7">最近 7 天</option>
              <option :value="30">最近 30 天</option>
              <option :value="90">最近 90 天</option>
            </select>
          </label>
        </div>
        <div v-if="data && !loading && !error" class="summary-grid">
          <div><span>当前账期已用</span><strong>{{ data.summary.available ? formatTraffic(data.summary.total_used_bytes) : '待同步' }}</strong></div>
          <div><span>剩余流量</span><strong>{{ remainingTrafficText(data.summary, formatTraffic) }}</strong></div>
          <div>
            <span>查询期间已记录</span>
            <strong>{{ data.period_total.record_count ? formatTraffic(data.period_total.total_bytes) : '暂无记录' }}</strong>
          </div>
        </div>
        <template v-if="data && !loading && !error">
          <p v-if="summaryNote" class="status-note" role="status">{{ summaryNote }}</p>
          <p v-if="data.summary.updated_at" class="description sync-state">
            统计更新时间：{{ formatSyncTime(data.summary.updated_at) }}
          </p>
          <p class="description accounting-note">
            记录按账单日期汇总，统计更新可能存在延迟；无记录的日期显示为缺失。
            查询期间已记录流量与当前套餐账期用量的统计范围不同。
          </p>
        </template>
      </section>

      <div v-if="loading" class="dashboard-card state" role="status">{{ $t('trafficLog.loadingTraffic') }}</div>
      <div v-else-if="error" class="dashboard-card state" role="alert">
        <IconAlertCircle :size="40" />
        <p>流量数据加载失败，请重试。</p>
        <button type="button" @click="fetchTrafficData">{{ $t('trafficLog.retry') }}</button>
      </div>
      <template v-else-if="data">
        <section class="dashboard-card">
          <div class="card-header"><h2 class="card-title">{{ $t('trafficLog.trafficChart') }}</h2><span class="description">已记录计费流量</span></div>
          <div v-if="!data.records.length" class="state">
            <IconFileOff :size="40" /><p>所选期间暂无已记录流量。</p>
          </div>
          <div v-else ref="chartRef" class="traffic-chart" role="img" aria-label="按账单日期展示平台流量用量，下方表格提供详细数值"></div>
        </section>
        <section v-if="TRAFFICLOG_CONFIG.showTrafficTable" class="dashboard-card">
          <div class="card-header"><h2 class="card-title">每日流量记录</h2></div>
          <div v-if="!data.records.length" class="state"><p>所选期间暂无已记录流量。</p></div>
          <div v-else class="traffic-table-container">
            <table class="traffic-table">
              <thead><tr><th scope="col">账单日期</th><th scope="col">计费上传</th><th scope="col">计费下载</th><th scope="col">计费合计</th></tr></thead>
              <tbody>
                <tr v-for="item in data.records" :key="item.date">
                  <td>{{ item.date }}</td>
                  <td>{{ formatTraffic(item.u) }}</td><td>{{ formatTraffic(item.d) }}</td>
                  <td>{{ formatTraffic(item.total_bytes) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { IconAlertCircle, IconFileOff } from '@tabler/icons-vue';
import * as echarts from 'echarts';
import { getTrafficLog } from '@/api/trafficLog';
import { TRAFFICLOG_CONFIG } from '@/utils/baseConfig';
import { formatTraffic } from '@/utils/formatters';
import { buildTrafficSeries, remainingTrafficText, trafficSummaryNote } from '@/utils/trafficDisplay';

const configuredDays = Number(TRAFFICLOG_CONFIG.daysToShow);
const days = ref([7, 30, 90].includes(configuredDays) ? configuredDays : 30);
const loading = ref(true);
const error = ref(false);
const data = ref(null);
const chartRef = ref(null);
const summaryNote = computed(() => trafficSummaryNote(data.value?.summary));
let chartInstance = null;
let requestId = 0;
let unmounted = false;
let themeObserver;
const formatSyncTime = (value) => new Date(value).toLocaleString('zh-CN', { hour12: false });

const disposeChart = () => {
  chartInstance?.dispose();
  chartInstance = null;
};

const initChart = () => {
  disposeChart();
  if (unmounted || loading.value || error.value || !chartRef.value || !data.value?.records.length) return;
  const { dates, series } = buildTrafficSeries(data.value.trend);
  const style = getComputedStyle(document.documentElement);
  const textColor = style.getPropertyValue('--text-color').trim() || '#333333';
  chartInstance = echarts.init(chartRef.value);
  chartInstance.setOption({
    textStyle: { color: textColor },
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        const lines = params.filter((item) => typeof item.value === 'number');
        return [params[0]?.axisValueLabel || '', ...lines.map((item) =>
          `${item.marker} ${item.seriesName}: ${formatTraffic(item.value)}`)].join('<br/>');
      },
    },
    grid: { left: 8, right: 16, top: 24, bottom: 32, containLabel: true },
    xAxis: {
      type: 'category', data: dates, boundaryGap: false,
      axisLabel: { color: textColor, alignMinLabel: 'left', alignMaxLabel: 'right', hideOverlap: true },
    },
    yAxis: {
      type: 'value', min: 0, axisLabel: { color: textColor, formatter: (value) => formatTraffic(value) },
      splitLine: { lineStyle: { color: style.getPropertyValue('--border-color').trim() || '#e8e8e8' } },
    },
    series,
  });
};

const fetchTrafficData = async () => {
  const id = ++requestId;
  disposeChart();
  loading.value = true;
  error.value = false;
  data.value = null;
  try {
    const response = await getTrafficLog(days.value);
    if (unmounted || id !== requestId) return;
    data.value = response.data;
  } catch (err) {
    if (unmounted || id !== requestId) return;
    console.error('获取统一流量记录失败：', err);
    error.value = true;
  } finally {
    if (!unmounted && id === requestId) {
      loading.value = false;
      // 先让 v-if 挂载图表容器，避免首次加载时在空 DOM 上初始化。
      await nextTick();
      if (id === requestId) initChart();
    }
  }
};
const handleResize = () => chartInstance?.resize();
watch(chartRef, (element) => { if (element) initChart(); }, { flush: 'post' });
onMounted(() => {
  fetchTrafficData();
  window.addEventListener('resize', handleResize);
  themeObserver = new MutationObserver(initChart);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
});
onUnmounted(() => {
  unmounted = true;
  requestId++;
  window.removeEventListener('resize', handleResize);
  themeObserver?.disconnect();
  disposeChart();
});
</script>

<style lang="scss" scoped>
.trafficlog-container { padding: 20px 20px 80px; display: flex; justify-content: center; }
.trafficlog-inner { width: 100%; max-width: 1200px; min-width: 0; }
.dashboard-card { background: var(--card-bg-color); border: 1px solid var(--border-color); border-radius: 12px; padding: 20px; margin-bottom: 24px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.05); }
.card-header { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 15px; }
.card-title { font-size: 18px; font-weight: 600; margin: 0; }
.description { color: var(--secondary-text-color); font-size: 13px; line-height: 1.7; }
.filters { display: flex; flex-wrap: wrap; gap: 16px; margin: 20px 0; }
.filters label { display: flex; align-items: center; gap: 10px; font-size: 14px; }
button, select { font: inherit; font-size: 14px; color: var(--text-color); background: var(--card-bg-color); border: 1px solid var(--border-color); border-radius: 8px; padding: 8px 12px; cursor: pointer; }
button:disabled { opacity: .55; cursor: wait; }
button:focus-visible, select:focus-visible { outline: 2px solid var(--theme-color); outline-offset: 2px; }
.summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 18px; padding: 20px 0; border-top: 1px solid var(--border-color); }
.summary-grid span { display: block; font-size: 13px; color: var(--secondary-text-color); margin-bottom: 8px; }
.summary-grid strong { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; }
.status-note { color: var(--text-color); background: rgba(var(--theme-color-rgb), .08); padding: 10px 12px; border-radius: 8px; font-size: 13px; line-height: 1.7; }
.accounting-note { margin-bottom: 0; }
.traffic-chart { height: 380px; width: 100%; }
.state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 40px 20px; color: var(--secondary-text-color); }
.traffic-table-container { overflow-x: auto; -webkit-overflow-scrolling: touch; }
.traffic-table { width: 100%; border-collapse: collapse; }
.traffic-table th, .traffic-table td { padding: 12px 16px; text-align: left; border-bottom: 1px solid var(--border-color); white-space: nowrap; font-variant-numeric: tabular-nums; }
.traffic-table th { font-size: 13px; font-weight: 600; color: var(--secondary-text-color); background: rgba(0, 0, 0, .02); }
.traffic-table tr:last-child td { border-bottom: 0; }
@media (max-width: 768px) {
  .trafficlog-container { padding: 12px 12px 80px; }
  .dashboard-card { padding: 16px; }
  .traffic-chart { height: 300px; }
  .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 10px; }
  .summary-grid strong { font-size: 20px; }
  .traffic-table th, .traffic-table td { padding: 10px 4px; font-size: 12px; }
}
</style>
