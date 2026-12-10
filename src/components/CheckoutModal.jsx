import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { X, MessageCircle, Ticket, Send, Landmark, Copy, Check } from 'lucide-react';
import {
  DEFAULT_PAGO_MOVIL,
  DEFAULT_EXTRA_BS_POR_DOLAR,
  fetchBinanceUsdcVes,
  calcularTotalBs,
  formatBs,
} from '../lib/binanceRate';

/*
  CheckoutModal (público) — Tema CLARO
  ──────────────────────────────────────────────────────────
  El cliente selecciona sus números, ve el cálculo automático en $ y Bs,
  ve los datos de Pago Móvil y presiona "Solicitar por WhatsApp".
  ⚠️ NO escribe nada en Firestore. Solo el admin puede cambiar
     el estado de los tickets desde el Panel de Administración.
*/
export default function CheckoutModal({ store, seleccionados, onClose, onSuccess }) {
  const precioBase = store?.precio_numero || 0;
  const precioDesc = store?.precio_descuento || 0;
  const cantidadDesc = store?.cantidad_descuento || 0;
  const tieneDescuento = precioDesc > 0 && cantidadDesc > 0 && seleccionados.length >= cantidadDesc;
  const precioUnitario = tieneDescuento ? precioDesc : precioBase;
  const total = seleccionados.length * precioUnitario;
  const totalSinDescuento = seleccionados.length * precioBase;
  const ahorro = totalSinDescuento - total;
  const whatsapp = store?.whatsapp?.replace(/\D/g, '') || '';
  const color = store?.color_principal || '#7c3aed';

  // Datos de Pago Móvil (con valores por defecto del organizador)
  const pmBanco = store?.pago_movil_banco || DEFAULT_PAGO_MOVIL.banco;
  const pmTelefono = store?.pago_movil_telefono || DEFAULT_PAGO_MOVIL.telefono;
  const pmCedula = store?.pago_movil_cedula || DEFAULT_PAGO_MOVIL.cedula;

  // Tasa en Bolívares (manual o Binance P2P USDC + extra Bs por dólar)
  const tasaModo = store?.tasa_modo || 'manual';
  const tasaManual = Number(store?.tasa_bs) || 0;
  const extraBsPorDolar = store?.tasa_binance_extra_bs ?? DEFAULT_EXTRA_BS_POR_DOLAR;

  const [binanceRate, setBinanceRate] = useState(null);
  const [loadingRate, setLoadingRate] = useState(tasaModo === 'binance');
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (tasaModo !== 'binance') {
      setLoadingRate(false);
      return;
    }
    let cancelled = false;
    setLoadingRate(true);
    fetchBinanceUsdcVes(false)
      .then(res => {
        if (!cancelled) setBinanceRate(res.rate);
      })
      .catch(err => {
        console.warn('Fallback a tasa manual (Binance no disponible):', err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingRate(false);
      });
    return () => { cancelled = true; };
  }, [tasaModo]);

  const { totalBs, tasaUsada, origen } = calcularTotalBs({
    totalUsd: total,
    tasaModo,
    tasaManual,
    tasaBinance: binanceRate,
    extraBsPorDolar,
  });

  const numerosOrdenados = [...seleccionados].sort((a, b) => a - b);

  const copiarPagoMovil = async () => {
    const lineas = [
      `Banco: ${pmBanco}`,
      `Teléfono: ${pmTelefono}`,
      `Cédula: ${pmCedula}`,
      ...(totalBs > 0 ? [`Monto: Bs. ${formatBs(totalBs)}`] : []),
    ];
    try {
      await navigator.clipboard.writeText(lineas.join('\n'));
      setCopiado(true);
      toast.success('¡Datos de Pago Móvil copiados!');
      setTimeout(() => setCopiado(false), 2200);
    } catch {
      toast.error('No se pudo copiar automáticamente');
    }
  };

  const generarMensaje = () => {
    const nums = numerosOrdenados
      .map(n => String(n).padStart(3, '0')).join(', ');
    let msg =
      `¡Hola! 👋 Quiero apartar estos números de la rifa *${store.nombre}*:\n\n` +
      `🎟️ *Números:* ${nums}\n` +
      `📦 *Cantidad:* ${seleccionados.length} número${seleccionados.length > 1 ? 's' : ''}\n` +
      `💲 *Precio c/u:* $${precioUnitario.toLocaleString()}`;
    if (tieneDescuento) {
      msg += ` _(descuento aplicado)_`;
    }
    msg += `\n💰 *Total USD:* $${total.toLocaleString()}`;
    if (totalBs > 0) {
      msg += `\n🇻🇪 *Total a pagar en Bs:* Bs. ${formatBs(totalBs)}`;
    }
    msg +=
      `\n\n🏦 *Datos Pago Móvil:*\n` +
      `• Banco: ${pmBanco}\n` +
      `• Teléfono: ${pmTelefono}\n` +
      `• Cédula: ${pmCedula}\n\n` +
      `Realizaré el pago y envío el comprobante 🙏`;
    return encodeURIComponent(msg);
  };

  const enviar = () => {
    if (!whatsapp) { toast.error('Esta tienda no tiene WhatsApp configurado'); return; }
    window.open(`https://wa.me/${whatsapp}?text=${generarMensaje()}`, '_blank');
    toast.success('¡Abriendo WhatsApp! El admin confirmará tu pedido.');
    onSuccess?.();
  };

  return (
    <AnimatePresence>
      <motion.div key="overlay"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(8px)', zIndex: 200 }}
      />

      <motion.div key="modal"
        initial={{ opacity: 0, y: 70, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 50, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 201,
          maxWidth: 520, margin: '0 auto',
          background: '#ffffff',
          borderRadius: '24px 24px 0 0',
          border: '1px solid #e5e7eb',
          maxHeight: '92vh',
          display: 'flex', flexDirection: 'column',
          fontFamily: 'Inter, sans-serif',
          overflow: 'hidden',
          boxShadow: '0 -8px 50px rgba(0,0,0,0.15)',
        }}
      >
        {/* Barra de color */}
        <div style={{ height: 5, background: `linear-gradient(90deg, ${color}, #25d366)`, flexShrink: 0 }} />

        {/* Header */}
        <div style={{ padding: '18px 22px 14px', borderBottom: '1px solid #f0f0f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div>
            <div style={{ fontWeight: 800, color: '#1a1a2e', fontSize: 18 }}>
              🎟️ Solicitar números
            </div>
            <div style={{ fontSize: 13, color: '#6b7280', marginTop: 3 }}>
              {seleccionados.length} número{seleccionados.length > 1 ? 's' : ''} ·{' '}
              <strong style={{ color: '#111' }}>${total.toLocaleString()}</strong>
              {totalBs > 0 && (
                <> · <strong style={{ color: '#059669' }}>Bs. {formatBs(totalBs)}</strong></>
              )}
            </div>
          </div>
          <button onClick={onClose}
            style={{ width: 34, height: 34, borderRadius: 12, background: '#f3f4f6', border: '1px solid #e5e7eb', color: '#6b7280', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.15s' }}
            onMouseEnter={e => { e.currentTarget.style.background = '#e5e7eb'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#f3f4f6'; }}>
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ overflowY: 'auto', flex: 1 }}>
          <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>

            {/* Chip de números + Totales */}
            <div style={{ padding: '16px 18px', borderRadius: 16, background: '#f8f7ff', border: `1.5px solid ${color}30` }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.14em', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Ticket size={12} color={color} /> Números seleccionados
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 130, overflowY: 'auto' }}>
                {numerosOrdenados.map(n => (
                  <span key={n} style={{
                    padding: '6px 14px', borderRadius: 10,
                    background: `linear-gradient(135deg, ${color}18, ${color}0a)`,
                    border: `1.5px solid ${color}40`,
                    fontSize: 14, fontWeight: 800, color: color,
                    letterSpacing: '0.02em',
                  }}>
                    {String(n).padStart(3, '0')}
                  </span>
                ))}
              </div>
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid #e5e7eb' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: tieneDescuento || totalBs > 0 ? 8 : 0 }}>
                  <span style={{ fontSize: 14, color: '#6b7280', fontWeight: 600 }}>💰 Total USD</span>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: 24, fontWeight: 900, color: '#1a1a2e' }}>${total.toLocaleString()}</span>
                    {tieneDescuento && (
                      <div style={{ fontSize: 12, color: '#9ca3af' }}>
                        <span style={{ textDecoration: 'line-through' }}>${totalSinDescuento.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Total automático en Bolívares */}
                {loadingRate ? (
                  <div style={{ padding: '10px 12px', borderRadius: 10, background: '#fefce8', border: '1px solid #fde047', fontSize: 12, color: '#854d0e', fontWeight: 600 }}>
                    ⏳ Calculando monto exacto en Bolívares (Binance USDC)...
                  </div>
                ) : totalBs > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: 12, background: '#ecfdf5', border: '1.5px solid #a7f3d0', marginBottom: tieneDescuento ? 8 : 0 }}>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#065f46' }}>🇻🇪 Total en Bolívares</div>
                      <div style={{ fontSize: 11, color: '#047857', marginTop: 1 }}>
                        {origen === 'binance'
                          ? `Tasa actual: Bs. ${formatBs(tasaUsada)} por $1`
                          : `Tasa: Bs. ${formatBs(tasaUsada)} por $1`}
                      </div>
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#047857' }}>
                      Bs. {formatBs(totalBs)}
                    </div>
                  </div>
                )}

                {tieneDescuento && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 10, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                    <span style={{ fontSize: 12 }}>🏷️</span>
                    <span style={{ fontSize: 12, color: '#166534', fontWeight: 700 }}>
                      Descuento aplicado: ${precioUnitario.toLocaleString()} c/u · Ahorras ${ahorro.toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Tarjeta de Datos Pago Móvil */}
            <div style={{ padding: '15px 16px', borderRadius: 16, background: '#f8fafc', border: '1.5px solid #cbd5e1' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  <Landmark size={14} color={color} /> Datos para Pago Móvil
                </div>
                <button
                  type="button"
                  onClick={copiarPagoMovil}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    padding: '5px 10px', borderRadius: 8, border: '1px solid #cbd5e1',
                    background: copiado ? '#dcfce7' : '#ffffff',
                    color: copiado ? '#166534' : '#334155',
                    fontSize: 11, fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  {copiado ? <><Check size={12} /> Copiado</> : <><Copy size={12} /> Copiar datos</>}
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
                <div style={{ gridColumn: '1 / -1', padding: '8px 10px', borderRadius: 10, background: '#ffffff', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Banco</div>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginTop: 2 }}>{pmBanco}</div>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: 10, background: '#ffffff', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Teléfono</div>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginTop: 2, fontFamily: 'monospace', fontSize: 14 }}>{pmTelefono}</div>
                </div>
                <div style={{ padding: '8px 10px', borderRadius: 10, background: '#ffffff', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Cédula</div>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginTop: 2, fontFamily: 'monospace', fontSize: 14 }}>{pmCedula}</div>
                </div>
              </div>
            </div>

            {/* Info box - WhatsApp */}
            <div style={{ padding: '12px 14px', borderRadius: 14, background: '#f0fdf4', border: '1.5px solid #bbf7d0', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ width: 32, height: 32, borderRadius: 10, background: '#dcfce7', border: '1px solid #bbf7d0', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <MessageCircle size={15} color="#25d366" />
              </div>
              <div style={{ fontSize: 12.5, color: '#374151', lineHeight: 1.55 }}>
                Al tocar el botón se abrirá <strong style={{ color: '#166534' }}>WhatsApp</strong> con tus números, el monto exacto y los datos de Pago Móvil listos para enviar tu comprobante.
              </div>
            </div>

            {/* Aviso */}
            <div style={{ padding: '10px 14px', borderRadius: 12, background: '#eff6ff', border: '1.5px solid #bfdbfe', fontSize: 12, color: '#1e40af', lineHeight: 1.5, textAlign: 'center', fontWeight: 500 }}>
              💡 Los números quedarán disponibles hasta que el admin confirme tu pago
            </div>
          </div>
        </div>

        {/* Footer — botón único */}
        <div style={{ padding: '14px 22px 24px', borderTop: '1px solid #f0f0f0', flexShrink: 0, background: '#fafafa' }}>
          <button onClick={enviar} disabled={loadingRate}
            style={{
              width: '100%',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
              padding: '16px',
              borderRadius: 16,
              border: 'none',
              background: 'linear-gradient(135deg, #25d366, #20bd5a)',
              color: 'white',
              fontWeight: 800,
              fontSize: 16,
              cursor: loadingRate ? 'wait' : 'pointer',
              opacity: loadingRate ? 0.75 : 1,
              boxShadow: '0 6px 28px rgba(37,211,102,0.35), 0 2px 8px rgba(37,211,102,0.2)',
              transition: 'transform 0.15s, box-shadow 0.15s',
              letterSpacing: '0.01em',
            }}
            onMouseEnter={e => { if (!loadingRate) { e.currentTarget.style.transform = 'scale(1.02)'; e.currentTarget.style.boxShadow = '0 8px 36px rgba(37,211,102,0.45), 0 2px 10px rgba(37,211,102,0.25)'; } }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 6px 28px rgba(37,211,102,0.35), 0 2px 8px rgba(37,211,102,0.2)'; }}
            onMouseDown={e => { if (!loadingRate) e.currentTarget.style.transform = 'scale(0.98)'; }}
            onMouseUp={e => { if (!loadingRate) e.currentTarget.style.transform = 'scale(1.02)'; }}
          >
            <Send size={18} /> Solicitar por WhatsApp
          </button>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
