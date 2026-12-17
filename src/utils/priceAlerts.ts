import type { AlertNotification, MarketSymbol, PriceAlert } from '../types';
import { inferCurrencyFromSymbol } from '../data/markets';
import { formatMarketPrice } from './liveChartSnapshot';

const ALERTS_STORAGE_KEY = 'candle_coach_price_alerts_v1';
const NOTIFICATIONS_STORAGE_KEY = 'candle_coach_alert_notifications_v1';
const SOUND_STORAGE_KEY = 'candle_coach_alert_sound_v1';

export function createAlertId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `alt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadAlerts(): PriceAlert[] {
  try {
    const raw = localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PriceAlert[]) : [];
  } catch {
    return [];
  }
}

export function saveAlerts(alerts: PriceAlert[]): void {
  try {
    localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadNotifications(): AlertNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AlertNotification[]) : [];
  } catch {
    return [];
  }
}

export function saveNotifications(notifications: AlertNotification[]): void {
  try {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(notifications.slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota issues
  }
}

export function roundPriceForAsset(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  if (price >= 1000) return Math.round(price);
  if (price >= 1) return Number(price.toFixed(2));
  return Number(price.toFixed(4));
}

export function evaluateAlertsAgainstPrices(
  alerts: PriceAlert[],
  priceBySymbol: Partial<Record<MarketSymbol, number>>
): {
  updatedAlerts: PriceAlert[];
  triggeredNotifications: AlertNotification[];
} {
  const nowIso = new Date().toISOString();
  const triggeredNotifications: AlertNotification[] = [];

  const updatedAlerts = alerts.map((alert) => {
    if (!alert.enabled) return alert;

    const livePrice = priceBySymbol[alert.symbol];
    if (typeof livePrice !== 'number' || !Number.isFinite(livePrice) || livePrice <= 0) {
      return alert;
    }

    let triggeredSide: 'high' | 'low' | null = null;
    let targetPrice = 0;

    if (alert.highPrice !== null && livePrice >= alert.highPrice) {
      triggeredSide = 'high';
      targetPrice = alert.highPrice;
    } else if (alert.lowPrice !== null && livePrice <= alert.lowPrice) {
      triggeredSide = 'low';
      targetPrice = alert.lowPrice;
    }

    if (!triggeredSide) {
      return alert;
    }

    triggeredNotifications.push({
      id: createAlertId(),
      alertId: alert.id,
      symbol: alert.symbol,
      side: triggeredSide,
      targetPrice,
      triggeredPrice: livePrice,
      triggeredAt: nowIso,
      note: alert.note,
      read: false,
    });

    return {
      ...alert,
      enabled: false,
      lastTriggeredAt: nowIso,
      lastTriggeredSide: triggeredSide,
      lastTriggeredPrice: livePrice,
    };
  });

  return { updatedAlerts, triggeredNotifications };
}

export function playAlertChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(660, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.36);
  } catch {
    // Audio playback blocked before user gesture
  }
}

export function sendBrowserNotification(notification: AlertNotification): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return;
  }
  try {
    const currency = inferCurrencyFromSymbol(notification.symbol);
    const direction = notification.side === 'high' ? 'rose above' : 'dropped below';
    const title = `${notification.symbol} Price Alert Triggered`;
    const body = `${notification.symbol} ${direction} ${formatMarketPrice(
      notification.targetPrice,
      currency
    )} (now ${formatMarketPrice(notification.triggeredPrice, currency)}).`;
    new Notification(title, { body });
  } catch {
    // Ignore browser notification errors in restricted frames
  }
}
