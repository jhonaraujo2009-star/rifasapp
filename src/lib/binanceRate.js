// ============================================================
//  binanceRate.js – Helper de tasa USDC/VES + datos Pago Móvil
// ============================================================

export const DEFAULT_PAGO_MOVIL = {
  banco: 'Banco de Venezuela',
  telefono: '04120496690',
  cedula: '23493744',
};

// Por defecto se suman +15 Bs por cada $1 a la tasa USDC de Binance
export const DEFAULT_EXTRA_BS_POR_DOLAR = 15;

// Caché en memoria (60 segundos) para evitar múltiples llamadas seguidas
let cachedRate = null;
let cachedAt = 0;
const CACHE_TTL_MS = 60_000;

/**
 * Obtiene el precio actual de 1 USDC en Bolívares (VES) desde Binance P2P (comerciantes normales)
 * vía /api/binance-rate.
 * @param {boolean} [forceRefresh=false]
 * @returns {Promise<{ rate: number, prices: number[], updatedAt: string }>}
 */
export async function fetchBinanceUsdcVes(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedRate && now - cachedAt < CACHE_TTL_MS) {
    return cachedRate;
  }

  const resp = await fetch('/api/binance-rate');
  if (!resp.ok) {
    throw new Error(`No se pudo consultar la tasa de Binance (${resp.status})`);
  }

  const data = await resp.json();
  if (!data?.ok || !data?.rate) {
    throw new Error(data?.error || 'Respuesta inválida de Binance P2P');
  }

  cachedRate = {
    rate: Number(data.rate),
    prices: data.prices || [],
    updatedAt: data.updatedAt || new Date().toISOString(),
  };
  cachedAt = now;
  return cachedRate;
}

/**
 * Formatea un monto en Bolívares con 2 decimales al estilo venezolano (ej: 3.376,80).
 */
export function formatBs(amount) {
  const num = Number(amount);
  if (isNaN(num)) return '0,00';
  return num.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Calcula el total en Bolívares según el modo de tasa configurado.
 * - Modo 'manual':  totalUsd * tasaManual
 * - Modo 'binance': totalUsd * (tasaBinance + extraBsPorDolar)  [por defecto +15 Bs por cada $1]
 */
export function calcularTotalBs({
  totalUsd,
  tasaModo = 'manual',
  tasaManual = 0,
  tasaBinance = null,
  extraBsPorDolar = DEFAULT_EXTRA_BS_POR_DOLAR,
}) {
  const usd = Number(totalUsd) || 0;
  if (usd <= 0) {
    return { totalBs: 0, tasaBase: 0, tasaUsada: 0, extraPorDolar: 0, origen: tasaModo };
  }

  if (tasaModo === 'binance' && Number(tasaBinance) > 0) {
    const tasaBase = Number(tasaBinance);
    const extra = Number(extraBsPorDolar ?? DEFAULT_EXTRA_BS_POR_DOLAR) || 0;
    const tasaUsada = Number((tasaBase + extra).toFixed(2));
    const totalBs = Number((usd * tasaUsada).toFixed(2));
    return { totalBs, tasaBase, tasaUsada, extraPorDolar: extra, origen: 'binance' };
  }

  const manual = Number(tasaManual) || 0;
  if (manual > 0) {
    const totalBs = Number((usd * manual).toFixed(2));
    return { totalBs, tasaBase: manual, tasaUsada: manual, extraPorDolar: 0, origen: 'manual' };
  }

  return { totalBs: 0, tasaBase: 0, tasaUsada: 0, extraPorDolar: 0, origen: 'none' };
}
