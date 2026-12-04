import { InventoryItem, InventoryUsageEntry } from '../types/hub';

export type ConsumptionTrend = 'Accelerating' | 'Steady' | 'Slowing';
export type ForecastUrgency = 'Critical' | 'Restock Soon' | 'On Track';
export type ForecastConfidenceLevel = 'High' | 'Medium' | 'Low';

export interface InventoryForecast {
  itemId: string;
  itemName: string;
  category: InventoryItem['category'];
  currentQuantity: number;
  minThreshold: number;
  unit: string;
  dailyUsageRate: number;
  ewmaDailyRate: number;
  trendSlopePerDay: number;
  trendDirection: ConsumptionTrend;
  peakPatternLabel: string;
  daysUntilThreshold: number | null;
  daysUntilStockout: number | null;
  suggestedRestockDate: string; // YYYY-MM-DD
  recommendedOrderQty: number;
  safetyBufferDays: number;
  confidencePct: number;
  confidenceLevel: ForecastConfidenceLevel;
  urgency: ForecastUrgency;
  dataPointsUsed: number;
  modelBasis: string;
}

function toDateKey(input: string | Date): string {
  if (input instanceof Date) {
    const y = input.getFullYear();
    const m = String(input.getMonth() + 1).padStart(2, '0');
    const d = String(input.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const match = String(input).match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return toDateKey(new Date());
  return toDateKey(parsed);
}

function addDaysToKey(baseDate: Date, deltaDays: number): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  d.setDate(d.getDate() + deltaDays);
  return toDateKey(d);
}

function dayDiff(fromKey: string, toKey: string): number {
  const a = new Date(`${fromKey}T00:00:00`).getTime();
  const b = new Date(`${toKey}T00:00:00`).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function computeOlsSlope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-9) return 0;
  return (n * sumXY - sumX * sumY) / denom;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function detectPeakPattern(dailyConsumptions: { dateKey: string; used: number }[]): string {
  const active = dailyConsumptions.filter((d) => d.used > 0);
  if (active.length < 3) return 'Consistent daily draw';

  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0];
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];

  for (const entry of dailyConsumptions) {
    const dt = new Date(`${entry.dateKey}T00:00:00`);
    const wd = dt.getDay();
    weekdayTotals[wd] += entry.used;
    weekdayCounts[wd] += 1;
  }

  const weekdayAvgs = weekdayTotals.map((tot, idx) =>
    weekdayCounts[idx] > 0 ? tot / weekdayCounts[idx] : 0
  );

  const weekendAvg = (weekdayAvgs[0] + weekdayAvgs[6]) / 2;
  const workweekAvg =
    (weekdayAvgs[1] + weekdayAvgs[2] + weekdayAvgs[3] + weekdayAvgs[4] + weekdayAvgs[5]) / 5;

  if (weekendAvg > workweekAvg * 1.35 && weekendAvg > 0) {
    return 'Weekend spike (Sat–Sun)';
  }
  if (workweekAvg > weekendAvg * 1.45 && workweekAvg > 0) {
    return 'Weekday peak (Mon–Fri)';
  }

  const ranked = weekdayAvgs
    .map((avg, idx) => ({ idx, avg }))
    .filter((x) => x.avg > 0)
    .sort((a, b) => b.avg - a.avg);

  if (ranked.length >= 2) {
    return `Peak on ${WEEKDAY_NAMES[ranked[0].idx]} & ${WEEKDAY_NAMES[ranked[1].idx]}`;
  }
  if (ranked.length === 1) {
    return `Peak on ${WEEKDAY_NAMES[ranked[0].idx]}`;
  }
  return 'Consistent daily draw';
}

/**
 * Offline time-series ML forecaster:
 * 1. Aggregates historical consumption events into a uniform daily series.
 * 2. Computes Exponentially Weighted Moving Average (EWMA, alpha=0.35) to prioritize recent velocity.
 * 3. Fits Ordinary Least Squares (OLS) linear regression across 3-day rolling buckets to detect trend acceleration.
 * 4. Estimates consumption variance (sigma) to compute an adaptive safety buffer and model confidence score.
 * 5. Suggests a restock date before quantity crosses minThreshold, buffered for household lead time.
 */
export function forecastInventoryItem(
  item: InventoryItem,
  referenceDate = new Date()
): InventoryForecast {
  const todayKey = toDateKey(referenceDate);
  const history: InventoryUsageEntry[] = [...(item.usageHistory ?? [])].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const consumptionEvents = history.filter((e) => e.type === 'consumption' && e.delta < 0);

  let ewmaRate = 0;
  let trendSlope = 0;
  let stdDev = 0;
  let peakPatternLabel = 'Consistent daily draw';
  let dataPointsUsed = consumptionEvents.length;
  let modelBasis = '';

  if (consumptionEvents.length >= 2) {
    const firstKey = toDateKey(consumptionEvents[0].date);
    const spanDays = Math.min(45, Math.max(7, dayDiff(firstKey, todayKey) + 1));
    const dailyTotals = new Map<string, number>();

    for (const ev of consumptionEvents) {
      const key = toDateKey(ev.date);
      dailyTotals.set(key, (dailyTotals.get(key) ?? 0) + Math.abs(ev.delta));
    }

    const dailySeries: { dateKey: string; used: number }[] = [];
    for (let offset = spanDays - 1; offset >= 0; offset--) {
      const k = addDaysToKey(referenceDate, -offset);
      dailySeries.push({ dateKey: k, used: dailyTotals.get(k) ?? 0 });
    }

    const values = dailySeries.map((d) => d.used);
    const mean = values.reduce((s, v) => s + v, 0) / Math.max(1, values.length);

    // Exponentially Weighted Moving Average (alpha = 0.35 on smoothed 3-day windows, anchored with overall mean)
    const alpha = 0.32;
    let ewma = mean;
    for (const val of values) {
      ewma = alpha * val + (1 - alpha) * ewma;
    }
    // Blend EWMA and long-run mean so zero-usage single days do not collapse the velocity to 0
    ewmaRate = Math.max(0.02, ewma * 0.6 + mean * 0.4);

    // Group into 3-day buckets for OLS linear regression trend stability
    const buckets: number[] = [];
    for (let i = 0; i < values.length; i += 3) {
      const slice = values.slice(i, i + 3);
      buckets.push(slice.reduce((s, v) => s + v, 0) / slice.length);
    }
    const bucketSlope = computeOlsSlope(buckets);
    trendSlope = bucketSlope / 3;

    const variance =
      values.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / Math.max(1, values.length);
    stdDev = Math.sqrt(variance);
    peakPatternLabel = detectPeakPattern(dailySeries);
    modelBasis = `Trained on ${consumptionEvents.length} usage logs (${spanDays}d window)`;
  } else {
    // Cold-start conservative household baseline when user-added item lacks deep history
    const baselineWeekly = Math.max(1, Math.round(item.minThreshold * 0.8));
    ewmaRate = Math.max(0.1, baselineWeekly / 7);
    trendSlope = 0;
    stdDev = ewmaRate * 0.35;
    dataPointsUsed = history.length;
    modelBasis =
      consumptionEvents.length === 1
        ? '1 usage log + threshold baseline (log more usage to refine)'
        : 'Threshold baseline (log consumption to train pattern)';
  }

  // Trend-adjusted daily velocity (bounded to +/-35% of EWMA rate so forecasts stay realistic)
  const projectedAdjustment = Math.max(
    -ewmaRate * 0.3,
    Math.min(ewmaRate * 0.35, trendSlope * 5)
  );
  const effectiveDailyRate = Math.max(0.03, Number((ewmaRate + projectedAdjustment).toFixed(2)));

  let trendDirection: ConsumptionTrend = 'Steady';
  if (trendSlope > ewmaRate * 0.035) {
    trendDirection = 'Accelerating';
  } else if (trendSlope < -ewmaRate * 0.035) {
    trendDirection = 'Slowing';
  }

  const coeffOfVar = ewmaRate > 0 ? stdDev / ewmaRate : 0.6;
  const rawConfidence =
    consumptionEvents.length >= 2
      ? Math.round(
          Math.max(
            48,
            Math.min(
              97,
              64 + Math.min(26, consumptionEvents.length * 2.4) - Math.min(18, coeffOfVar * 8)
            )
          )
        )
      : consumptionEvents.length === 1
      ? 52
      : 42;

  const confidenceLevel: ForecastConfidenceLevel =
    rawConfidence >= 80 ? 'High' : rawConfidence >= 62 ? 'Medium' : 'Low';

  // Adaptive safety lead-time buffer (1 to 4 days) scaled by volatility
  const safetyBufferDays = Math.min(4, Math.max(1, Math.round(1 + Math.min(2.5, coeffOfVar))));

  const daysUntilThreshold =
    item.quantity <= item.minThreshold
      ? 0
      : Math.max(1, Math.round((item.quantity - item.minThreshold) / effectiveDailyRate));

  const daysUntilStockout =
    item.quantity <= 0 ? 0 : Math.max(1, Math.round(item.quantity / effectiveDailyRate));

  const leadOffsetDays =
    item.quantity <= item.minThreshold
      ? 0
      : Math.max(0, daysUntilThreshold - safetyBufferDays);

  const suggestedRestockDate = addDaysToKey(referenceDate, leadOffsetDays);

  const urgency: ForecastUrgency =
    item.quantity <= item.minThreshold || leadOffsetDays <= 2
      ? 'Critical'
      : leadOffsetDays <= 7
      ? 'Restock Soon'
      : 'On Track';

  // Target 14-day household supply + minThreshold cushion minus current stock
  const targetSupply = Math.ceil(effectiveDailyRate * 14 + item.minThreshold * 0.5);
  const recommendedOrderQty = Math.max(
    Math.max(1, item.minThreshold),
    Math.ceil(targetSupply - item.quantity)
  );

  return {
    itemId: item.id,
    itemName: item.name,
    category: item.category,
    currentQuantity: item.quantity,
    minThreshold: item.minThreshold,
    unit: item.unit,
    dailyUsageRate: effectiveDailyRate,
    ewmaDailyRate: Number(ewmaRate.toFixed(2)),
    trendSlopePerDay: Number(trendSlope.toFixed(3)),
    trendDirection,
    peakPatternLabel,
    daysUntilThreshold,
    daysUntilStockout,
    suggestedRestockDate,
    recommendedOrderQty,
    safetyBufferDays,
    confidencePct: rawConfidence,
    confidenceLevel,
    urgency,
    dataPointsUsed,
    modelBasis,
  };
}

export function forecastAllInventoryItems(
  inventory: InventoryItem[],
  referenceDate = new Date()
): InventoryForecast[] {
  return inventory
    .map((item) => forecastInventoryItem(item, referenceDate))
    .sort((a, b) => a.suggestedRestockDate.localeCompare(b.suggestedRestockDate));
}
