export function validateTrafficSummary(summary) {
  if (!summary || typeof summary.available !== 'boolean' || typeof summary.unlimited !== 'boolean'
    || !Number.isFinite(summary.quota_bytes) || !['success', 'pending', 'delayed'].includes(summary.status)
    || (summary.available && !summary.unlimited && !Number.isFinite(summary.remaining_bytes))) {
    throw new Error('共享流量摘要响应格式无效');
  }
  return summary;
}

export function remainingTrafficText(summary, formatTraffic) {
  validateTrafficSummary(summary);
  if (summary.unlimited) return '不限流量';
  if (!summary.available) return '待同步';
  return formatTraffic(summary.remaining_bytes);
}

export function trafficSummaryNote(summary) {
  if (!summary) return '';
  const notes = [];
  if (!summary.available) notes.push('当前账期待同步');
  if (summary.accuracy === 'estimated') notes.push('部分用量暂按估算值统计，后续可能调整');
  if (summary.status === 'delayed') notes.push('流量统计更新延迟，当前显示最近有效数据');
  return notes.join('；');
}

/** 后端按账单日期合并，用户侧仅展示一条平台用量曲线；缺失记录保持断点。 */
export function buildTrafficSeries(trend) {
  const points = [...trend].sort((a, b) => a.date.localeCompare(b.date));
  return {
    dates: points.map((point) => point.date),
    series: [{
      name: '已记录流量',
      type: 'line', connectNulls: false, showSymbol: true, symbolSize: 6,
      data: points.map((point) => point.total_bytes ?? null),
      color: '#4080FF',
    }],
  };
}
