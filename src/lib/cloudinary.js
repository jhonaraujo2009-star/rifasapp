// ============================================================
//  cloudinary.js – Utilidad para subida directa a Cloudinary
// ============================================================

const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || 'dp3abweme';
const API_KEY = import.meta.env.VITE_CLOUDINARY_API_KEY || '794856843335742';
const API_SECRET = import.meta.env.VITE_CLOUDINARY_API_SECRET || 'z5FnBQR6yKUyYokaXKcy2ScCpoo';

/**
 * Calcula el hash SHA-1 de una cadena usando la Web Crypto API nativa del navegador.
 */
async function generateSha1(message) {
  const enc = new TextEncoder();
  const data = enc.encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-1', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Sube una imagen (File o Blob) directamente a Cloudinary firmado con API Key y Secret.
 * @param {File|Blob} file - Archivo de imagen seleccionado
 * @param {string} folder - Carpeta destino en Cloudinary (por defecto: 'rifas')
 * @returns {Promise<{ url: string, secure_url: string, public_id: string }>}
 */
export async function uploadToCloudinary(file, folder = 'rifas') {
  if (!file) throw new Error('No se ha proporcionado ningún archivo');

  // Validar que sea imagen
  if (!file.type.startsWith('image/')) {
    throw new Error('El archivo seleccionado debe ser una imagen (JPG, PNG, WEBP, etc.)');
  }

  // Validar tamaño máximo (10MB)
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('La imagen es demasiado pesada. El límite es 10MB.');
  }

  const timestamp = Math.floor(Date.now() / 1000);

  // Parámetros ordenados alfabéticamente para la firma Cloudinary
  const stringToSign = `folder=${folder}&timestamp=${timestamp}${API_SECRET}`;
  const signature = await generateSha1(stringToSign);

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', API_KEY);
  formData.append('timestamp', timestamp);
  formData.append('folder', folder);
  formData.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;
  const response = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });

  const data = await response.json();

  if (!response.ok || data.error) {
    throw new Error(data.error?.message || 'Error al subir la imagen a Cloudinary');
  }

  return {
    url: data.secure_url || data.url,
    secure_url: data.secure_url || data.url,
    public_id: data.public_id,
    width: data.width,
    height: data.height,
  };
}

/**
 * Genera una URL optimizada para WhatsApp y redes sociales (Open Graph: 1200x630 o cuadrada)
 */
export function getOptimizedOgImageUrl(originalUrl) {
  if (!originalUrl || !originalUrl.includes('cloudinary.com')) return originalUrl;
  return originalUrl.replace('/upload/', '/upload/w_1200,h_630,c_fill,g_auto,f_jpg,q_auto/');
}
