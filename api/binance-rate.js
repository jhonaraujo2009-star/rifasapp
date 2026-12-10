// ============================================================
//  api/binance-rate.js – Tasa en tiempo real USDC/VES en Binance P2P
//  Endpoint serverless para consultar Binance P2P sin errores CORS
// ============================================================

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const response = await fetch(
      'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
        body: JSON.stringify({
          asset: 'USDC',
          fiat: 'VES',
          tradeType: 'BUY',
          page: 1,
          rows: 5,
          payTypes: [],
          publisherType: null,
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`Binance respondió con estado ${response.status}`);
    }

    const data = await response.json();
    const ads = data?.data || [];

    if (ads.length === 0) {
      throw new Error('No se encontraron anuncios activos de USDC/VES en Binance P2P');
    }

    const prices = ads
      .map(item => Number(item?.adv?.price))
      .filter(p => !isNaN(p) && p > 0);

    if (prices.length === 0) {
      throw new Error('Precios inválidos recibidos de Binance P2P');
    }

    const average = prices.reduce((acc, p) => acc + p, 0) / prices.length;
    const rate = Number(average.toFixed(2));

    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
    return res.status(200).json({
      ok: true,
      asset: 'USDC',
      fiat: 'VES',
      rate,
      prices,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error consultando Binance P2P USDC/VES:', error);
    return res.status(502).json({
      ok: false,
      error: error.message || 'No se pudo obtener la tasa de Binance P2P',
    });
  }
}
