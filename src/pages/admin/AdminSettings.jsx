import { useEffect, useState, useRef } from 'react';
import {
  collection, query, where, getDocs, doc,
  addDoc, updateDoc, writeBatch, serverTimestamp, deleteDoc
} from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../firebase';
import {
  Store, Phone, DollarSign, Calendar, Palette, Image,
  Save, ExternalLink, ToggleLeft, ToggleRight, Link,
  Trash2, RefreshCw, AlertTriangle, Timer, Lock, Tag, Hash,
  Upload, XCircle, Share2, CheckCircle2, Landmark, CreditCard, TrendingUp
} from 'lucide-react';
import toast from 'react-hot-toast';
import { uploadToCloudinary } from '../../lib/cloudinary';
import {
  DEFAULT_PAGO_MOVIL,
  DEFAULT_EXTRA_BS_POR_DOLAR,
  fetchBinanceUsdcVes,
  calcularTotalBs,
  formatBs,
} from '../../lib/binanceRate';

const S = {
  card: { borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', padding: '22px 24px', marginBottom: 16 },
  label: { display: 'block', fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.55)', marginBottom: 8 },
  input: { width: '100%', boxSizing: 'border-box', padding: '11px 14px 11px 38px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'white', fontSize: 14, outline: 'none', fontFamily: 'Inter, sans-serif' },
  inputNoIcon: { width: '100%', boxSizing: 'border-box', padding: '11px 14px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.05)', color: 'white', fontSize: 14, outline: 'none', fontFamily: 'Inter, sans-serif' },
  iconWrap: { position: 'relative' },
  icon: { position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'rgba(255,255,255,0.3)' },
  sectionTitle: { fontSize: 14, fontWeight: 800, color: 'white', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 8 },
  hint: { fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 5 },
};

export default function AdminSettings() {
  const { currentUser } = useAuth();
  const [store, setStore] = useState(null);
  const [form, setForm] = useState({
    nombre: '', whatsapp: '', precio_numero: '', fecha_sorteo: '',
    color_principal: '#7c3aed', activa: true, logo_url: '', mostrar_stats: false,
    mostrar_countdown: false,
    bloquear_seleccion: false, fecha_habilitacion: '',
    precio_descuento: '', cantidad_descuento: '',
    pago_movil_banco: DEFAULT_PAGO_MOVIL.banco,
    pago_movil_telefono: DEFAULT_PAGO_MOVIL.telefono,
    pago_movil_cedula: DEFAULT_PAGO_MOVIL.cedula,
    tasa_modo: 'manual',
    tasa_bs: '',
    tasa_binance_extra_bs: DEFAULT_EXTRA_BS_POR_DOLAR,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetNombre, setResetNombre] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [binanceRate, setBinanceRate] = useState(null);
  const [loadingBinance, setLoadingBinance] = useState(false);
  const fileInputRef = useRef(null);

  const fetchStore = async () => {
    if (!currentUser) return;
    const q = query(collection(db, 'stores'), where('ownerId', '==', currentUser.uid));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const s = { id: snap.docs[0].id, ...snap.docs[0].data() };
      setStore(s);
      setForm({
        nombre: s.nombre || '',
        whatsapp: s.whatsapp || '',
        precio_numero: s.precio_numero || '',
        fecha_sorteo: s.fecha_sorteo?.seconds
          ? new Date(s.fecha_sorteo.seconds * 1000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
          : '',
        color_principal: s.color_principal || '#7c3aed',
        activa: s.activa ?? true,
        logo_url: s.logo_url || '',
        mostrar_stats: s.mostrar_stats ?? false,
        mostrar_countdown: s.mostrar_countdown ?? false,
        bloquear_seleccion: s.bloquear_seleccion ?? false,
        fecha_habilitacion: s.fecha_habilitacion?.seconds
          ? new Date(s.fecha_habilitacion.seconds * 1000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
          : '',
        precio_descuento: s.precio_descuento || '',
        cantidad_descuento: s.cantidad_descuento || '',
        pago_movil_banco: s.pago_movil_banco || DEFAULT_PAGO_MOVIL.banco,
        pago_movil_telefono: s.pago_movil_telefono || DEFAULT_PAGO_MOVIL.telefono,
        pago_movil_cedula: s.pago_movil_cedula || DEFAULT_PAGO_MOVIL.cedula,
        tasa_modo: s.tasa_modo || 'manual',
        tasa_bs: s.tasa_bs ?? '',
        tasa_binance_extra_bs: s.tasa_binance_extra_bs ?? DEFAULT_EXTRA_BS_POR_DOLAR,
      });
    }
    setLoading(false);
  };

  useEffect(() => { fetchStore(); }, [currentUser]);

  const consultarBinance = async (force = false) => {
    setLoadingBinance(true);
    try {
      const res = await fetchBinanceUsdcVes(force);
      setBinanceRate(res.rate);
      if (force) toast.success(`Tasa Binance USDC: Bs. ${formatBs(res.rate)}`);
    } catch (err) {
      console.error(err);
      if (force) toast.error(err.message || 'No se pudo consultar Binance');
    } finally {
      setLoadingBinance(false);
    }
  };

  useEffect(() => {
    if (form.tasa_modo === 'binance' && !binanceRate) {
      consultarBinance(false);
    }
  }, [form.tasa_modo]);

  const handle = (e) => {
    const { name, value, type, checked } = e.target;
    setForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const focus = (e) => { e.target.style.borderColor = form.color_principal || '#7c3aed'; };
  const blur = (e) => { e.target.style.borderColor = 'rgba(255,255,255,0.1)'; };

  /* ── Subir foto a Cloudinary ──────────────────── */
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    const toastId = toast.loading('Subiendo imagen a Cloudinary...');
    try {
      const res = await uploadToCloudinary(file, 'rifas');
      setForm(prev => ({ ...prev, logo_url: res.secure_url }));
      toast.success('¡Imagen subida exitosamente!', { id: toastId });
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'Error al subir imagen', { id: toastId });
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  /* ── Compartir enlace en WhatsApp ─────────────── */
  const compartirWhatsApp = () => {
    if (!store) return;
    const url = `${window.location.origin}/tienda/${store.id}`;
    const texto = encodeURIComponent(`🎉 ¡Participa en la rifa "${store.nombre}"! 🎟️\nConsulta los números disponibles y aparta el tuyo aquí:\n${url}`);
    window.open(`https://wa.me/?text=${texto}`, '_blank');
  };

  /* ── Inicializar 1000 tickets en batches de 400 ─── */
  async function initTickets1000(storeId) {
    const BATCH_SIZE = 400;
    for (let start = 1; start <= 1000; start += BATCH_SIZE) {
      const batch = writeBatch(db);
      const end = Math.min(start + BATCH_SIZE - 1, 1000);
      for (let i = start; i <= end; i++) {
        const ticketId = `${storeId}_${String(i).padStart(3, '0')}`;
        batch.set(doc(db, 'tickets', ticketId), {
          storeId, numero: i, estado: 'disponible',
          cliente_id: null, fecha_apartado: null, cliente_nombre: null,
        });
      }
      await batch.commit();
    }
  }

  /* ── Guardar / crear tienda ───────────────────── */
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = {
        nombre: form.nombre,
        whatsapp: form.whatsapp,
        precio_numero: Number(form.precio_numero) || 0,
        precio_descuento: Number(form.precio_descuento) || 0,
        cantidad_descuento: Number(form.cantidad_descuento) || 0,
        fecha_sorteo: form.fecha_sorteo ? new Date(form.fecha_sorteo) : null,
        color_principal: form.color_principal,
        activa: form.activa,
        mostrar_stats: form.mostrar_stats ?? false,
        mostrar_countdown: form.mostrar_countdown ?? false,
        bloquear_seleccion: form.bloquear_seleccion ?? false,
        fecha_habilitacion: form.fecha_habilitacion ? new Date(form.fecha_habilitacion) : null,
        ownerId: currentUser.uid,
        logo_url: form.logo_url || '',
        pago_movil_banco: (form.pago_movil_banco || '').trim() || DEFAULT_PAGO_MOVIL.banco,
        pago_movil_telefono: (form.pago_movil_telefono || '').trim() || DEFAULT_PAGO_MOVIL.telefono,
        pago_movil_cedula: (form.pago_movil_cedula || '').trim() || DEFAULT_PAGO_MOVIL.cedula,
        tasa_modo: form.tasa_modo || 'manual',
        tasa_bs: Number(form.tasa_bs) || 0,
        tasa_binance_extra_bs: form.tasa_binance_extra_bs === '' ? DEFAULT_EXTRA_BS_POR_DOLAR : (Number(form.tasa_binance_extra_bs) || 0),
        updatedAt: serverTimestamp(),
      };
      if (store) {
        await updateDoc(doc(db, 'stores', store.id), data);
        toast.success('¡Ajustes guardados!');
      } else {
        data.createdAt = serverTimestamp();
        const newStore = await addDoc(collection(db, 'stores'), data);
        setStore({ id: newStore.id, ...data });
        toast.loading('Generando 1.000 números...', { id: 'init' });
        await initTickets1000(newStore.id);
        toast.dismiss('init');
        toast.success('🎉 ¡Tienda creada con 1.000 números!');
      }
    } catch (err) {
      console.error(err);
      toast.error('Error al guardar. Revisa tu conexión.');
    } finally { setSaving(false); }
  };

  /* ── Reiniciar rifa (todos los tickets → disponible) */
  const resetRifa = async () => {
    if (!store) return;
    setResetting(true);
    try {
      toast.loading('Reiniciando todos los números...', { id: 'reset' });
      await initTickets1000(store.id);

      // Actualizar nombre y fecha si se indicaron
      const updates = { updatedAt: serverTimestamp(), fecha_sorteo: null };
      if (resetNombre.trim()) updates.nombre = resetNombre.trim();
      await updateDoc(doc(db, 'stores', store.id), updates);

      toast.dismiss('reset');
      toast.success('✅ ¡Rifa reiniciada! Todos los números están disponibles.');
      setShowResetConfirm(false);
      setResetNombre('');
      await fetchStore();
    } catch (err) {
      console.error(err);
      toast.dismiss('reset');
      toast.error('Error al reiniciar. Intenta de nuevo.');
    } finally { setResetting(false); }
  };

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
      <div style={{ width: 32, height: 32, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.1)', borderTopColor: '#7c3aed', animation: 'spin 0.8s linear infinite' }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  return (
    <div style={{ maxWidth: 700, fontFamily: 'Inter, sans-serif' }}>

      {/* ── Header ─────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#a78bfa', textTransform: 'uppercase', letterSpacing: '0.18em', marginBottom: 4 }}>Configuración</div>
          <h1 style={{ fontSize: 24, fontWeight: 900, color: 'white', margin: 0 }}>Ajustes de tienda</h1>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.35)', marginTop: 4 }}>{store ? 'Edita la configuración de tu rifa' : 'Crea tu primera tienda'}</p>
        </div>
        {store && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={compartirWhatsApp}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 12, background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', fontSize: 13, fontWeight: 700, cursor: 'pointer', transition: 'all 0.15s' }}>
              <Share2 size={14} /> Compartir en WhatsApp
            </button>
            <a href={`/tienda/${store.id}`} target="_blank" rel="noopener noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 12, background: 'rgba(124,58,237,0.15)', border: '1px solid rgba(124,58,237,0.3)', color: '#c4b5fd', textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>
              <ExternalLink size={14} /> Ver tienda pública
            </a>
          </div>
        )}
      </div>

      <form onSubmit={submit}>

        {/* Logo / Foto portada */}
        <div style={S.card}>
          <div style={S.sectionTitle}><Image size={16} color="#a78bfa" /> Foto o Logo de la rifa</div>
          
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            style={{ display: 'none' }}
          />

          <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            {/* Preview */}
            <div style={{ width: 88, height: 88, borderRadius: 18, border: '2px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, position: 'relative' }}>
              {form.logo_url
                ? <img src={form.logo_url} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={e => e.target.style.display = 'none'} />
                : <span style={{ fontSize: 34 }}>🎰</span>}
              {uploadingLogo && (
                <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ width: 24, height: 24, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#a78bfa', animation: 'spin 0.8s linear infinite' }} />
                </div>
              )}
            </div>

            {/* Controles de subida */}
            <div style={{ flex: 1, minWidth: 240 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px',
                    borderRadius: 12, border: '1px solid rgba(124,58,237,0.4)',
                    background: 'linear-gradient(135deg, rgba(124,58,237,0.25), rgba(79,70,229,0.15))',
                    color: '#c4b5fd', fontWeight: 700, fontSize: 13, cursor: uploadingLogo ? 'not-allowed' : 'pointer'
                  }}
                >
                  <Upload size={15} />
                  {uploadingLogo ? 'Subiendo a Cloudinary...' : (form.logo_url ? 'Cambiar foto desde tu dispositivo' : 'Subir foto desde tu dispositivo')}
                </button>

                {form.logo_url && (
                  <button
                    type="button"
                    onClick={() => setForm(p => ({ ...p, logo_url: '' }))}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 14px',
                      borderRadius: 12, border: '1px solid rgba(239,68,68,0.25)',
                      background: 'rgba(239,68,68,0.08)', color: '#f87171', fontSize: 13, fontWeight: 600, cursor: 'pointer'
                    }}
                  >
                    <Trash2 size={14} /> Quitar
                  </button>
                )}
              </div>

              {/* Mensaje de WhatsApp Open Graph */}
              <div style={{ padding: '9px 12px', borderRadius: 10, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)', fontSize: 12, color: '#6ee7b7', lineHeight: 1.4, display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 12 }}>
                <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1, color: '#34d399' }} />
                <span>
                  <strong>Vista previa en WhatsApp:</strong> Esta foto o logo será la portada oficial del hipervínculo que verán tus clientes cuando compartas el link de tu rifa.
                </span>
              </div>

              {/* URL manual secundaria */}
              <details style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>
                <summary style={{ cursor: 'pointer', marginBottom: 8 }}>Ver o editar enlace directo (URL)</summary>
                <div style={S.iconWrap}>
                  <Link size={14} style={S.icon} />
                  <input name="logo_url" type="url" value={form.logo_url} onChange={handle}
                    placeholder="https://res.cloudinary.com/..."
                    style={S.input} onFocus={focus} onBlur={blur} />
                </div>
              </details>
            </div>
          </div>
        </div>

        {/* Datos principales */}
        <div style={S.card}>
          <div style={S.sectionTitle}><Store size={16} color="#a78bfa" /> Información de la rifa</div>

          <label style={S.label}>Nombre de la rifa *</label>
          <div style={{ ...S.iconWrap, marginBottom: 14 }}>
            <Store size={14} style={S.icon} />
            <input name="nombre" type="text" required value={form.nombre} onChange={handle}
              placeholder="Ej: Rifas Jhon" style={S.input} onFocus={focus} onBlur={blur} />
          </div>

          <label style={S.label}>WhatsApp del organizador *</label>
          <div style={{ ...S.iconWrap, marginBottom: 5 }}>
            <Phone size={14} style={S.icon} />
            <input name="whatsapp" type="tel" required value={form.whatsapp} onChange={handle}
              placeholder="+57 300 000 0000" style={S.input} onFocus={focus} onBlur={blur} />
          </div>
          <p style={{ ...S.hint, marginBottom: 14 }}>Código de país + número (ej: 573001234567)</p>

          <label style={S.label}>Precio por número *</label>
          <div style={{ ...S.iconWrap, marginBottom: 14 }}>
            <DollarSign size={14} style={S.icon} />
            <input name="precio_numero" type="number" required min="0" value={form.precio_numero} onChange={handle}
              placeholder="5000" style={S.input} onFocus={focus} onBlur={blur} />
          </div>

          {/* Descuento por cantidad */}
          <div style={{ padding: '16px', borderRadius: 14, background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.15)', marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#10b981', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Tag size={14} /> Descuento por cantidad <span style={{ fontSize: 11, fontWeight: 500, color: 'rgba(255,255,255,0.35)' }}>(opcional)</span>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label style={{ ...S.label, fontSize: 11 }}>A partir de (cantidad)</label>
                <div style={S.iconWrap}>
                  <Hash size={14} style={S.icon} />
                  <input name="cantidad_descuento" type="number" min="2" value={form.cantidad_descuento} onChange={handle}
                    placeholder="Ej: 2" style={S.input} onFocus={focus} onBlur={blur} />
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ ...S.label, fontSize: 11 }}>Precio c/u con descuento</label>
                <div style={S.iconWrap}>
                  <DollarSign size={14} style={S.icon} />
                  <input name="precio_descuento" type="number" min="0" step="0.01" value={form.precio_descuento} onChange={handle}
                    placeholder="Ej: 2.50" style={S.input} onFocus={focus} onBlur={blur} />
                </div>
              </div>
            </div>
            {form.precio_numero && form.precio_descuento && form.cantidad_descuento ? (
              <div style={{ marginTop: 10, padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.2)', fontSize: 12, color: '#6ee7b7', lineHeight: 1.6 }}>
                📋 <strong>Ejemplo:</strong> 1 ticket = <strong>${Number(form.precio_numero).toLocaleString()}</strong> · {form.cantidad_descuento}+ tickets = <strong>${Number(form.precio_descuento).toLocaleString()}</strong> c/u
              </div>
            ) : (
              <p style={{ ...S.hint, color: 'rgba(255,255,255,0.25)' }}>Si configuras descuento, al comprar {form.cantidad_descuento || '2+'} o más tickets cada uno costará menos.</p>
            )}
          </div>

          {/* Fecha sorteo — OPCIONAL */}
          <label style={S.label}>
            Fecha y hora del sorteo <span style={{ color: 'rgba(255,255,255,0.25)', fontWeight: 400 }}>(opcional — déjala vacía si no tienes fecha definida)</span>
          </label>
          <div style={{ ...S.iconWrap, marginBottom: 14 }}>
            <Calendar size={14} style={S.icon} />
            <input name="fecha_sorteo" type="datetime-local" value={form.fecha_sorteo} onChange={handle}
              style={S.input} onFocus={focus} onBlur={blur} />
          </div>

          {/* Color */}
          <label style={S.label}>Color de la tienda</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <div style={{ ...S.iconWrap, flex: 1 }}>
              <Palette size={14} style={S.icon} />
              <input name="color_principal" type="text" value={form.color_principal} onChange={handle}
                placeholder="#7c3aed" style={{ ...S.input, paddingRight: 14 }} onFocus={focus} onBlur={blur} />
            </div>
            <input type="color" value={form.color_principal}
              onChange={e => setForm(p => ({ ...p, color_principal: e.target.value }))}
              style={{ width: 44, height: 44, borderRadius: 10, border: '2px solid rgba(255,255,255,0.1)', cursor: 'pointer', background: 'transparent', padding: 2 }} />
            <div style={{ width: 44, height: 44, borderRadius: 10, background: form.color_principal }} />
          </div>

          {/* Toggle activa */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 700, color: 'white', fontSize: 14 }}>Tienda activa</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>Visible en la página pública de catálogo</div>
            </div>
            <button type="button" onClick={() => setForm(p => ({ ...p, activa: !p.activa }))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
              {form.activa
                ? <ToggleRight size={38} color="#a78bfa" />
                : <ToggleLeft size={38} color="rgba(255,255,255,0.2)" />}
            </button>
          </div>

          {/* Toggle mostrar_stats */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 700, color: 'white', fontSize: 14 }}>Mostrar estadísticas al cliente</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>Si está activo, el cliente verá cuántos números están disponibles, apartados y vendidos</div>
            </div>
            <button type="button" onClick={() => setForm(p => ({ ...p, mostrar_stats: !p.mostrar_stats }))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
              {form.mostrar_stats
                ? <ToggleRight size={38} color="#a78bfa" />
                : <ToggleLeft size={38} color="rgba(255,255,255,0.2)" />}
            </button>
          </div>

          {/* Toggle mostrar_countdown */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 700, color: 'white', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Timer size={15} color="#a78bfa" /> Mostrar conteo regresivo
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>Si está activo, los clientes verán la cuenta regresiva con los días, horas, minutos y segundos para el sorteo</div>
            </div>
            <button type="button" onClick={() => setForm(p => ({ ...p, mostrar_countdown: !p.mostrar_countdown }))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
              {form.mostrar_countdown
                ? <ToggleRight size={38} color="#a78bfa" />
                : <ToggleLeft size={38} color="rgba(255,255,255,0.2)" />}
            </button>
          </div>

          {/* Toggle bloquear_seleccion */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: 12, background: form.bloquear_seleccion ? 'rgba(251,191,36,0.08)' : 'rgba(255,255,255,0.04)', border: `1px solid ${form.bloquear_seleccion ? 'rgba(251,191,36,0.25)' : 'rgba(255,255,255,0.08)'}`, marginBottom: form.bloquear_seleccion ? 0 : 0 }}>
            <div>
              <div style={{ fontWeight: 700, color: 'white', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={15} color="#fbbf24" /> Bloquear selección de números
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>Los clientes podrán ver la página pero no podrán seleccionar números hasta la fecha indicada</div>
            </div>
            <button type="button" onClick={() => setForm(p => ({ ...p, bloquear_seleccion: !p.bloquear_seleccion }))} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
              {form.bloquear_seleccion
                ? <ToggleRight size={38} color="#fbbf24" />
                : <ToggleLeft size={38} color="rgba(255,255,255,0.2)" />}
            </button>
          </div>

          {/* Fecha de habilitación — solo visible si bloquear_seleccion está activo */}
          {form.bloquear_seleccion && (
            <div style={{ padding: '14px 16px', borderRadius: '0 0 12px 12px', background: 'rgba(251,191,36,0.05)', border: '1px solid rgba(251,191,36,0.15)', borderTop: 'none' }}>
              <label style={{ ...S.label, color: 'rgba(255,255,255,0.6)' }}>
                ¿Cuándo se habilita la selección? *
              </label>
              <div style={S.iconWrap}>
                <Calendar size={14} style={S.icon} />
                <input name="fecha_habilitacion" type="datetime-local" value={form.fecha_habilitacion} onChange={handle}
                  required
                  style={S.input} onFocus={focus} onBlur={blur} />
              </div>
              <p style={S.hint}>Los clientes verán un conteo regresivo hasta esta fecha. Cuando se cumpla, podrán seleccionar números automáticamente.</p>
            </div>
          )}
        </div>

        {/* ── Pago Móvil y Tasa en Bolívares (Bs) ── */}
        <div style={S.card}>
          <div style={S.sectionTitle}><Landmark size={16} color="#34d399" /> Pago Móvil y Tasa en Bolívares (Bs)</div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 16 }}>
            <div>
              <label style={S.label}>Banco</label>
              <div style={S.iconWrap}>
                <Landmark size={14} style={S.icon} />
                <input name="pago_movil_banco" type="text" value={form.pago_movil_banco} onChange={handle}
                  placeholder="Banco de Venezuela" style={S.input} onFocus={focus} onBlur={blur} />
              </div>
            </div>
            <div>
              <label style={S.label}>Teléfono Pago Móvil</label>
              <div style={S.iconWrap}>
                <Phone size={14} style={S.icon} />
                <input name="pago_movil_telefono" type="tel" value={form.pago_movil_telefono} onChange={handle}
                  placeholder="04120496690" style={S.input} onFocus={focus} onBlur={blur} />
              </div>
            </div>
            <div>
              <label style={S.label}>Cédula / RIF</label>
              <div style={S.iconWrap}>
                <CreditCard size={14} style={S.icon} />
                <input name="pago_movil_cedula" type="text" value={form.pago_movil_cedula} onChange={handle}
                  placeholder="23493744" style={S.input} onFocus={focus} onBlur={blur} />
              </div>
            </div>
          </div>

          {/* Selector de modo de tasa: Manual vs Binance USDC */}
          <label style={S.label}>¿Cómo calcular el precio en Bolívares (Bs)?</label>
          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setForm(p => ({ ...p, tasa_modo: 'manual' }))}
              style={{
                flex: 1, minWidth: 160, padding: '12px 14px', borderRadius: 12, cursor: 'pointer', textAlign: 'left',
                border: form.tasa_modo === 'manual' ? '1.5px solid #a78bfa' : '1px solid rgba(255,255,255,0.1)',
                background: form.tasa_modo === 'manual' ? 'rgba(124,58,237,0.18)' : 'rgba(255,255,255,0.04)',
                color: 'white',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 2 }}>✏️ Tasa manual</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>Tú escribes cuántos Bs vale 1$</div>
            </button>

            <button
              type="button"
              onClick={() => setForm(p => ({ ...p, tasa_modo: 'binance' }))}
              style={{
                flex: 1, minWidth: 160, padding: '12px 14px', borderRadius: 12, cursor: 'pointer', textAlign: 'left',
                border: form.tasa_modo === 'binance' ? '1.5px solid #fbbf24' : '1px solid rgba(255,255,255,0.1)',
                background: form.tasa_modo === 'binance' ? 'rgba(251,191,36,0.12)' : 'rgba(255,255,255,0.04)',
                color: 'white',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 13, color: form.tasa_modo === 'binance' ? '#fde68a' : 'white', marginBottom: 2 }}>
                ⚡ Automático Binance (USDC)
              </div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>Comerciantes normales + Bs extra por $1</div>
            </button>
          </div>

          {/* Inputs según modo */}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label style={S.label}>
                {form.tasa_modo === 'binance' ? 'Tasa manual de respaldo (Bs por 1$)' : 'Valor de 1$ en Bolívares (Bs)'}
              </label>
              <div style={S.iconWrap}>
                <TrendingUp size={14} style={S.icon} />
                <input name="tasa_bs" type="number" min="0" step="0.01" value={form.tasa_bs} onChange={handle}
                  placeholder="Ej: 1000" style={S.input} onFocus={focus} onBlur={blur} />
              </div>
              <p style={S.hint}>
                {form.tasa_modo === 'binance'
                  ? 'Se usa solo si Binance no responde temporalmente.'
                  : 'Ejemplo: si 1$ vale 1000 Bs, escribe 1000.'}
              </p>
            </div>

            {form.tasa_modo === 'binance' && (
              <div style={{ flex: 1, minWidth: 180 }}>
                <label style={S.label}>Extra por cada $1 (+Bs / $)</label>
                <div style={S.iconWrap}>
                  <DollarSign size={14} style={S.icon} />
                  <input name="tasa_binance_extra_bs" type="number" min="0" step="0.01" value={form.tasa_binance_extra_bs} onChange={handle}
                    placeholder="15" style={S.input} onFocus={focus} onBlur={blur} />
                </div>
                <p style={S.hint}>Se suma por cada dólar al precio USDC de Binance (por defecto +15 Bs por $1).</p>
              </div>
            )}
          </div>

          {/* Botón consultar tasa Binance en vivo */}
          {form.tasa_modo === 'binance' && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.22)', marginBottom: 12 }}>
              <div style={{ fontSize: 13, color: '#fde68a' }}>
                <strong>Binance P2P USDC/VES (normales):</strong>{' '}
                {loadingBinance ? 'Consultando...' : binanceRate ? `Bs. ${formatBs(binanceRate)}` : 'Sin consultar aún'}
              </div>
              <button
                type="button"
                disabled={loadingBinance}
                onClick={() => consultarBinance(true)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 10,
                  border: '1px solid rgba(251,191,36,0.35)', background: 'rgba(251,191,36,0.15)',
                  color: '#fde68a', fontSize: 12, fontWeight: 700, cursor: loadingBinance ? 'not-allowed' : 'pointer'
                }}
              >
                <RefreshCw size={13} /> Actualizar tasa
              </button>
            </div>
          )}

          {/* Vista previa matemática en vivo */}
          {(() => {
            const precioEj = Number(form.precio_numero) || 0;
            if (!precioEj) return null;
            const calc = calcularTotalBs({
              totalUsd: precioEj,
              tasaModo: form.tasa_modo,
              tasaManual: form.tasa_bs,
              tasaBinance: binanceRate,
              extraBsPorDolar: form.tasa_binance_extra_bs,
            });
            if (!calc.totalBs) return null;
            return (
              <div style={{ padding: '11px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.09)', border: '1px solid rgba(16,185,129,0.22)', fontSize: 12, color: '#6ee7b7', lineHeight: 1.6 }}>
                🧮 <strong>Ejemplo en vivo:</strong> 1 ticket (<strong>${precioEj.toLocaleString()}</strong>) ={' '}
                <strong style={{ color: '#fff' }}>Bs. {formatBs(calc.totalBs)}</strong>{' '}
                <span style={{ color: 'rgba(255,255,255,0.55)' }}>
                  ({calc.origen === 'binance'
                    ? `tasa efectiva Bs. ${formatBs(calc.tasaUsada)}/$ = Binance ${formatBs(calc.tasaBase)} + ${calc.extraPorDolar} Bs`
                    : `tasa manual Bs. ${formatBs(calc.tasaUsada)}/$`})
                </span>
              </div>
            );
          })()}
        </div>

        <button type="submit" disabled={saving}
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '14px', borderRadius: 14, border: 'none', background: 'linear-gradient(135deg, #7c3aed, #4f46e5)', color: 'white', fontWeight: 800, fontSize: 15, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1, marginBottom: 28 }}>
          {saving
            ? <div style={{ width: 20, height: 20, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: 'white', animation: 'spin 0.8s linear infinite' }} />
            : <><Save size={18} /> {store ? 'Guardar cambios' : 'Crear tienda con 1.000 números'}</>}
        </button>
      </form>

      {/* ── ZONA DE PELIGRO: REINICIAR RIFA ──────── */}
      {store && (
        <div style={{ borderRadius: 18, border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.05)', padding: '22px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
            <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(239,68,68,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <RefreshCw size={18} color="#f87171" />
            </div>
            <div>
              <div style={{ fontWeight: 800, color: 'white', fontSize: 15 }}>Reiniciar rifa</div>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', marginTop: 3, lineHeight: 1.5 }}>
                Pone todos los 1.000 números en estado <strong style={{ color: 'white' }}>disponible</strong> y borra los datos de clientes. Ideal para iniciar una nueva rifa con la misma tienda.
              </div>
            </div>
          </div>

          {!showResetConfirm ? (
            <button onClick={() => setShowResetConfirm(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '11px 18px', borderRadius: 12, border: '1px solid rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.1)', color: '#f87171', fontWeight: 700, fontSize: 14, cursor: 'pointer', transition: 'all 0.2s' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.2)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.1)'; }}>
              <RefreshCw size={15} /> Reiniciar todos los números
            </button>
          ) : (
            <div style={{ borderRadius: 14, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', padding: '18px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <AlertTriangle size={16} color="#f87171" />
                <span style={{ fontWeight: 800, color: '#f87171', fontSize: 14 }}>¿Estás seguro? Esta acción no se puede deshacer.</span>
              </div>

              <label style={{ ...S.label, color: 'rgba(255,255,255,0.6)' }}>
                Nuevo nombre de la rifa <span style={{ color: 'rgba(255,255,255,0.3)', fontWeight: 400 }}>(opcional — déjalo vacío para mantener el actual)</span>
              </label>
              <input value={resetNombre} onChange={e => setResetNombre(e.target.value)}
                placeholder={`Ej: ${form.nombre} — Edición 2`}
                style={{ ...S.inputNoIcon, marginBottom: 14, border: '1px solid rgba(239,68,68,0.3)' }} />

              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setShowResetConfirm(false)}
                  style={{ flex: 1, padding: '11px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: 'rgba(255,255,255,0.5)', fontWeight: 600, cursor: 'pointer' }}>
                  Cancelar
                </button>
                <button onClick={resetRifa} disabled={resetting}
                  style={{ flex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '11px', borderRadius: 12, border: 'none', background: 'linear-gradient(135deg, #dc2626, #b91c1c)', color: 'white', fontWeight: 800, fontSize: 14, cursor: resetting ? 'not-allowed' : 'pointer', opacity: resetting ? 0.7 : 1 }}>
                  {resetting
                    ? <div style={{ width: 18, height: 18, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: 'white', animation: 'spin 0.8s linear infinite' }} />
                    : <><Trash2 size={15} /> Sí, reiniciar la rifa</>}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
