import type { MarketRegion, MarketTimeframe } from '../types';

export type MarketSessionPhase = 'OPEN' | 'PRE_MARKET' | 'AFTER_HOURS' | 'CLOSED';

export interface MarketSessionInfo {
  region: MarketRegion;
  phase: MarketSessionPhase;
  isLiveActive: boolean;
  timezone: string;
  tzAbbrev: string;
  localClock: string;
  localDateLabel: string;
  hoursLabel: string;
  statusLabel: string;
  countdownLabel: string;
}

const REGION_TIMEZONE: Record<MarketRegion, string> = {
  India: 'Asia/Kolkata',
  US: 'America/New_York',
  Crypto: 'UTC',
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getZonedParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }

  const weekdayStr = map.weekday ?? 'Mon';
  const rawHour = Number(map.hour ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute ?? '0');
  const second = Number(map.second ?? '0');

  return {
    weekdayIdx: WEEKDAY_INDEX[weekdayStr] ?? 1,
    weekdayStr,
    monthStr: map.month ?? '',
    dayStr: map.day ?? '',
    hour,
    minute,
    second,
    clockStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`,
    dateLabel: `${weekdayStr}, ${map.month ?? ''} ${map.day ?? ''}`.trim(),
  };
}

function formatDuration(totalMinutes: number): string {
  const safeMin = Math.max(1, Math.ceil(totalMinutes));
  const days = Math.floor(safeMin / (24 * 60));
  const remAfterDays = safeMin % (24 * 60);
  const hours = Math.floor(remAfterDays / 60);
  const mins = remAfterDays % 60;

  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}m`;
}

export function getMarketSessionInfo(region: MarketRegion, now = new Date()): MarketSessionInfo {
  const timezone = REGION_TIMEZONE[region];
  const zoned = getZonedParts(now, timezone);

  if (region === 'Crypto') {
    return {
      region,
      phase: 'OPEN',
      isLiveActive: true,
      timezone,
      tzAbbrev: 'UTC',
      localClock: `${zoned.clockStr} UTC`,
      localDateLabel: zoned.dateLabel,
      hoursLabel: '24/7 Continuous Spot',
      statusLabel: '24/7 Live Market',
      countdownLabel: 'Never closes',
    };
  }

  const totalSec = zoned.hour * 3600 + zoned.minute * 60 + zoned.second;
  const isWeekend = zoned.weekdayIdx === 0 || zoned.weekdayIdx === 6;

  if (region === 'India') {
    const preOpenSec = 9 * 3600; // 09:00 IST
    const openSec = 9 * 3600 + 15 * 60; // 09:15 IST
    const closeSec = 15 * 3600 + 30 * 60; // 15:30 IST

    if (!isWeekend && totalSec >= openSec && totalSec < closeSec) {
      return {
        region,
        phase: 'OPEN',
        isLiveActive: true,
        timezone,
        tzAbbrev: 'IST',
        localClock: `${zoned.clockStr} IST`,
        localDateLabel: zoned.dateLabel,
        hoursLabel: '09:15 – 15:30 IST',
        statusLabel: 'NSE Live · Market Open',
        countdownLabel: `Closes in ${formatDuration((closeSec - totalSec) / 60)}`,
      };
    }

    if (!isWeekend && totalSec >= preOpenSec && totalSec < openSec) {
      return {
        region,
        phase: 'PRE_MARKET',
        isLiveActive: false,
        timezone,
        tzAbbrev: 'IST',
        localClock: `${zoned.clockStr} IST`,
        localDateLabel: zoned.dateLabel,
        hoursLabel: '09:15 – 15:30 IST',
        statusLabel: 'NSE Pre-Open Session',
        countdownLabel: `Opens in ${formatDuration((openSec - totalSec) / 60)}`,
      };
    }

    let minutesUntilOpen: number;
    if (!isWeekend && totalSec < openSec) {
      minutesUntilOpen = (openSec - totalSec) / 60;
    } else {
      const daysToMonday =
        zoned.weekdayIdx === 5
          ? 3
          : zoned.weekdayIdx === 6
            ? 2
            : zoned.weekdayIdx === 0
              ? 1
              : 1;
      minutesUntilOpen = (daysToMonday * 86400 - totalSec + openSec) / 60;
    }

    return {
      region,
      phase: 'CLOSED',
      isLiveActive: false,
      timezone,
      tzAbbrev: 'IST',
      localClock: `${zoned.clockStr} IST`,
      localDateLabel: zoned.dateLabel,
      hoursLabel: '09:15 – 15:30 IST',
      statusLabel: 'NSE Market Closed',
      countdownLabel: `Opens in ${formatDuration(minutesUntilOpen)}`,
    };
  }

  // US Market (NYSE / NASDAQ) — America/New_York automatically handles EST/EDT
  const preOpenSec = 4 * 3600; // 04:00 ET
  const openSec = 9 * 3600 + 30 * 60; // 09:30 ET
  const closeSec = 16 * 3600; // 16:00 ET
  const afterCloseSec = 20 * 3600; // 20:00 ET

  if (!isWeekend && totalSec >= openSec && totalSec < closeSec) {
    return {
      region,
      phase: 'OPEN',
      isLiveActive: true,
      timezone,
      tzAbbrev: 'ET',
      localClock: `${zoned.clockStr} ET`,
      localDateLabel: zoned.dateLabel,
      hoursLabel: '09:30 – 16:00 ET',
      statusLabel: 'US Market Live · Open',
      countdownLabel: `Closes in ${formatDuration((closeSec - totalSec) / 60)}`,
    };
  }

  if (!isWeekend && totalSec >= preOpenSec && totalSec < openSec) {
    return {
      region,
      phase: 'PRE_MARKET',
      isLiveActive: false,
      timezone,
      tzAbbrev: 'ET',
      localClock: `${zoned.clockStr} ET`,
      localDateLabel: zoned.dateLabel,
      hoursLabel: '09:30 – 16:00 ET',
      statusLabel: 'US Pre-Market',
      countdownLabel: `Regular open in ${formatDuration((openSec - totalSec) / 60)}`,
    };
  }

  if (!isWeekend && totalSec >= closeSec && totalSec < afterCloseSec) {
    return {
      region,
      phase: 'AFTER_HOURS',
      isLiveActive: false,
      timezone,
      tzAbbrev: 'ET',
      localClock: `${zoned.clockStr} ET`,
      localDateLabel: zoned.dateLabel,
      hoursLabel: '09:30 – 16:00 ET',
      statusLabel: 'US After-Hours',
      countdownLabel: `Next open in ${formatDuration((86400 - totalSec + openSec) / 60)}`,
    };
  }

  let minutesUntilUsOpen: number;
  if (!isWeekend && totalSec < openSec) {
    minutesUntilUsOpen = (openSec - totalSec) / 60;
  } else {
    const daysToNext =
      zoned.weekdayIdx === 5
        ? 3
        : zoned.weekdayIdx === 6
          ? 2
          : zoned.weekdayIdx === 0
            ? 1
            : 1;
    minutesUntilUsOpen = (daysToNext * 86400 - totalSec + openSec) / 60;
  }

  return {
    region,
    phase: 'CLOSED',
    isLiveActive: false,
    timezone,
    tzAbbrev: 'ET',
    localClock: `${zoned.clockStr} ET`,
    localDateLabel: zoned.dateLabel,
    hoursLabel: '09:30 – 16:00 ET',
    statusLabel: 'US Market Closed',
    countdownLabel: `Opens in ${formatDuration(minutesUntilUsOpen)}`,
  };
}

export function formatTimeframeBadge(tf: MarketTimeframe): string {
  switch (tf) {
    case '1m':
      return '1m';
    case '5m':
      return '5m';
    case '15m':
      return '15m';
    case '1h':
      return '1H';
    case '1w_range':
      return '1W';
    case '1mo_range':
      return '1M';
    case '3mo_range':
      return '3M';
    case '1y_range':
      return '1Y';
    case '5y_range':
      return '5Y';
  }
}

export function formatCandleFullDateTime(
  unixSec: number,
  region: MarketRegion,
  tf: MarketTimeframe
): string {
  const date = new Date(unixSec * 1000);
  const timeZone = REGION_TIMEZONE[region];
  const tzSuffix = region === 'India' ? 'IST' : region === 'US' ? 'ET' : 'UTC';

  if (tf === '5y_range') {
    return date.toLocaleDateString('en-US', {
      timeZone,
      month: 'short',
      year: 'numeric',
    });
  }

  if (tf === '1mo_range' || tf === '3mo_range' || tf === '1y_range') {
    return date.toLocaleDateString('en-US', {
      timeZone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  const formatted = date.toLocaleString('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${formatted} ${tzSuffix}`;
}
