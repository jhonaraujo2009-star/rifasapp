// ============================================================
//  api/og.js – Open Graph Dynamic Handler para WhatsApp y Redes
//  Genera metadatos dinámicos para WhatsApp crawler y bots
// ============================================================

const FIRESTORE_PROJECT_ID = 'rifasaraujo-39da4';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default async function handler(req, res) {
  try {
    const rawPath = req.query.path || '';
    const cleanPath = Array.isArray(rawPath) ? rawPath.join('/') : String(rawPath);

    let storeId = null;
    const match = cleanPath.match(/^tienda\/([^/?#]+)/i);
    if (match) {
      storeId = match[1];
    }

    let store = null;

    if (storeId) {
      // Buscar la tienda por su ID específico
      const r = await fetch(
        `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/stores/${storeId}`
      );
      if (r.ok) {
        store = await r.json();
      }
    }

    // Si no hay ID o no se encontró, buscar la tienda activa por defecto
    if (!store || !store.fields) {
      const r = await fetch(
        `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/stores`
      );
      if (r.ok) {
        const list = await r.json();
        const active = list.documents?.find(
          d => d.fields?.activa?.booleanValue !== false
        );
        store = active || list.documents?.[0];
      }
    }

    const fields = store?.fields || {};
    const nombre = fields.nombre?.stringValue || 'RifasApp – Sorteos Online';
    let logoUrl = fields.logo_url?.stringValue || '';
    const precio = fields.precio_numero?.integerValue || fields.precio_numero?.doubleValue || '';
    const color = fields.color_principal?.stringValue || '#7c3aed';

    // Optimización automática para WhatsApp si la imagen viene de Cloudinary
    let ogImageUrl = logoUrl;
    if (ogImageUrl && ogImageUrl.includes('cloudinary.com')) {
      ogImageUrl = ogImageUrl.replace(
        '/upload/',
        '/upload/w_1200,h_630,c_fill,g_auto,f_jpg,q_auto/'
      );
    }

    const safeTitle = escapeHtml(`${nombre} – Sorteos Online`);
    const safeDesc = precio
      ? escapeHtml(`🎟️ Participa por solo $${precio}. Consulta los números disponibles y aparta el tuyo ahora en línea.`)
      : escapeHtml(`🎟️ Participa en la rifa ${nombre}. Consulta los números disponibles y aparta el tuyo en línea.`);

    const redirectUrl = cleanPath ? `/${cleanPath}` : '/';

    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <meta name="theme-color" content="${color}" />

  <!-- Open Graph / WhatsApp / Facebook -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="RifasApp" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  ${ogImageUrl ? `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />` : ''}
  ${ogImageUrl ? `<meta property="og:image:secure_url" content="${escapeHtml(ogImageUrl)}" />` : ''}
  ${ogImageUrl ? `<meta property="og:image:type" content="image/jpeg" />` : ''}
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  ${ogImageUrl ? `<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />` : ''}

  <!-- Redirección para navegadores humanos si visitan directamente esta URL -->
  <meta http-equiv="refresh" content="0;url=${escapeHtml(redirectUrl)}" />
</head>
<body style="font-family:sans-serif;background:#0f172a;color:#f8fafc;padding:30px;text-align:center;">
  <h2>${escapeHtml(nombre)}</h2>
  <p>${safeDesc}</p>
  ${ogImageUrl ? `<img src="${escapeHtml(ogImageUrl)}" alt="${escapeHtml(nombre)}" style="max-width:320px;border-radius:14px;margin:20px 0;" />` : ''}
  <p><a href="${escapeHtml(redirectUrl)}" style="color:#a78bfa;font-weight:bold;">Ingresar a la rifa &rarr;</a></p>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    return res.status(200).send(html);
  } catch (error) {
    console.error('Error generating OG metadata:', error);
    return res.status(500).send('Error generating metadata');
  }
}
