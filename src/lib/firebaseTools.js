// =============================================================
//  firebaseTools.js
//  Funciones reales que el agente Gemini invoca via Function Calling.
//  Se conectan directamente a tu Firestore.
//  Los IDs de tickets siguen el formato: {storeId}_{001-1000}
//
//  ✅ Optimizado: consultas en PARALELO con Promise.all
//  ✅ Seguro: NUNCA sobrescribe números vendidos/apartados salvo forzar=true
// =============================================================
import { db } from '../firebase';
import {
  doc, getDoc, writeBatch
} from 'firebase/firestore';

/**
 * Normaliza un número de rifa (001 al 1000; también acepta 000 si existe en Firestore).
 * @param {string|number} raw
 * @returns {{ n: number, padded: string } | null}
 */
function parseNumero(raw) {
  const cleaned = String(raw ?? '').trim().replace(/^#/, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const n = parseInt(cleaned, 10);
  if (isNaN(n) || n < 0 || n > 1000) return null;
  const padded = n === 1000 ? '1000' : String(n).padStart(3, '0');
  return { n, padded };
}

/**
 * Elimina duplicados preservando el orden original.
 */
function deduplicarNumeros(numeros = []) {
  const vistos = new Set();
  const resultado = [];
  for (const raw of numeros) {
    const parsed = parseNumero(raw);
    const key = parsed ? parsed.padded : `INVALID:${String(raw)}`;
    if (!vistos.has(key)) {
      vistos.add(key);
      resultado.push({ raw, parsed });
    }
  }
  return resultado;
}

/**
 * Verifica la disponibilidad exacta de uno o varios números de rifa.
 * Devuelve un resumen estructurado que separa claramente disponibles vs no disponibles.
 * @param {string} storeId - ID de la tienda activa
 * @param {string[]} numeros - Array de números como strings (ej: ["004","888"])
 * @returns {Promise<Object>} Objeto estructurado con disponibilidad exacta por número
 */
export async function verificarDisponibilidad(storeId, numeros) {
  const items = deduplicarNumeros(numeros);

  const detalle = await Promise.all(
    items.map(async ({ raw, parsed }) => {
      if (!parsed) {
        return {
          numero: String(raw),
          disponible: false,
          estado: 'inválido',
          cliente: null,
          mensaje: 'Número fuera de rango (debe estar entre 001 y 1000)',
        };
      }

      const { n, padded } = parsed;
      const ticketId = `${storeId}_${padded}`;

      try {
        const snap = await getDoc(doc(db, 'tickets', ticketId));
        if (snap.exists()) {
          const data = snap.data();
          const estado = data.estado || 'disponible';
          return {
            numero: padded,
            disponible: estado === 'disponible',
            estado,
            cliente: data.cliente_nombre || null,
          };
        }

        // En rifas 001-1000 el 000 no existe como documento
        if (n === 0) {
          return {
            numero: padded,
            disponible: false,
            estado: 'no encontrado',
            cliente: null,
            mensaje: 'El número 000 no existe en esta rifa (rango 001 al 1000)',
          };
        }

        return {
          numero: padded,
          disponible: true,
          estado: 'disponible',
          cliente: null,
        };
      } catch (e) {
        return {
          numero: padded,
          disponible: false,
          estado: 'error',
          cliente: null,
          mensaje: e.message,
        };
      }
    })
  );

  const disponibles = detalle
    .filter(d => d.disponible)
    .map(d => d.numero);

  const noDisponibles = detalle
    .filter(d => !d.disponible && d.estado !== 'inválido' && d.estado !== 'no encontrado' && d.estado !== 'error')
    .map(d => ({
      numero: d.numero,
      estado: d.estado,
      cliente: d.cliente,
    }));

  const invalidos = detalle
    .filter(d => d.estado === 'inválido' || d.estado === 'no encontrado' || d.estado === 'error')
    .map(d => ({
      numero: d.numero,
      estado: d.estado,
      motivo: d.mensaje || d.estado,
    }));

  const todosDisponibles =
    disponibles.length > 0 &&
    noDisponibles.length === 0 &&
    invalidos.length === 0;

  let resumen;
  if (todosDisponibles) {
    resumen = `TODOS los números consultados están DISPONIBLES: ${disponibles.join(', ')}.`;
  } else if (disponibles.length === 0 && noDisponibles.length > 0 && invalidos.length === 0) {
    const listaNo = noDisponibles
      .map(x => `${x.numero} (${x.estado}${x.cliente ? ` a ${x.cliente}` : ''})`)
      .join(', ');
    resumen = `NINGUNO de los números consultados está disponible. No disponibles: ${listaNo}.`;
  } else {
    const partes = ['ATENCIÓN — NO TODOS ESTÁN DISPONIBLES (disponibilidad parcial):'];
    if (disponibles.length > 0) {
      partes.push(`SÍ disponibles: ${disponibles.join(', ')}.`);
    } else {
      partes.push('SÍ disponibles: ninguno.');
    }
    if (noDisponibles.length > 0) {
      const listaNo = noDisponibles
        .map(x => `${x.numero} (${x.estado}${x.cliente ? ` a ${x.cliente}` : ''})`)
        .join(', ');
      partes.push(`NO disponibles: ${listaNo}.`);
    }
    if (invalidos.length > 0) {
      const listaInv = invalidos.map(x => `${x.numero} (${x.motivo})`).join(', ');
      partes.push(`Inválidos/No encontrados: ${listaInv}.`);
    }
    partes.push('DEBES indicar claramente cuáles SÍ están disponibles y cuáles NO.');
    resumen = partes.join(' ');
  }

  return {
    todos_disponibles: todosDisponibles,
    alguno_disponible: disponibles.length > 0,
    total_consultados: detalle.length,
    disponibles,
    no_disponibles: noDisponibles,
    invalidos,
    detalle,
    resumen,
  };
}

/**
 * Actualiza el estado de uno o varios números en Firestore.
 * PROTECCIÓN CONTRA SOBRESCRITURA:
 * Si `estado` es 'vendido' o 'apartado' y `forzar` es false (valor por defecto),
 * verifica primero cada número en Firestore y BLOQUEA los que ya estén vendidos o apartados.
 *
 * @param {string} storeId
 * @param {string[]} numeros
 * @param {'vendido'|'apartado'|'disponible'} estado
 * @param {string|null} [nombreComprador] — nombre del comprador (para vendido/apartado)
 * @param {boolean} [forzar=false] — true SOLO si el admin pidió explícitamente sobrescribir
 * @returns {Promise<Object>}
 */
export async function actualizarEstadoNumeros(
  storeId,
  numeros,
  estado,
  nombreComprador = null,
  forzar = false
) {
  const items = deduplicarNumeros(numeros);
  const batch = writeBatch(db);

  const actualizados = [];
  const omitidos = [];
  const sobrescritos = [];
  const invalidos = [];

  // 1. Consultar el estado actual en Firestore de todos los números en paralelo
  const verificados = await Promise.all(
    items.map(async ({ raw, parsed }) => {
      if (!parsed) {
        return { raw, parsed: null, error: 'Número fuera de rango (001 al 1000)' };
      }
      const { n, padded } = parsed;
      const ticketId = `${storeId}_${padded}`;
      const ref = doc(db, 'tickets', ticketId);
      const snap = await getDoc(ref);

      if (!snap.exists() && n === 0) {
        return { raw, parsed: null, error: 'El número 000 no existe en esta rifa (rango 001 al 1000)' };
      }

      const data = snap.exists() ? snap.data() : null;
      return {
        raw,
        parsed,
        ref,
        exists: snap.exists(),
        estadoActual: data?.estado || 'disponible',
        clienteActual: data?.cliente_nombre || null,
      };
    })
  );

  // 2. Evaluar cada número aplicando protección contra sobrescritura
  const esOcupar = estado === 'vendido' || estado === 'apartado';
  const ahora = new Date();

  for (const item of verificados) {
    if (!item.parsed) {
      invalidos.push({ numero: String(item.raw), motivo: item.error });
      continue;
    }

    const { n, padded } = item.parsed;
    const { ref, estadoActual, clienteActual } = item;
    const yaOcupado = estadoActual === 'vendido' || estadoActual === 'apartado';

    if (esOcupar && yaOcupado) {
      if (!forzar) {
        // 🛡️ BLOQUEADO: no sobrescribir números ya vendidos/apartados
        omitidos.push({
          numero: padded,
          estado_actual: estadoActual,
          cliente_actual: clienteActual || 'Sin nombre registrado',
          motivo: `Ya está ${estadoActual}${clienteActual ? ` a nombre de ${clienteActual}` : ''}. NO se sobrescribió.`,
        });
        continue;
      }

      // Sobrescritura explícitamente autorizada por el administrador
      sobrescritos.push({
        numero: padded,
        estado_anterior: estadoActual,
        cliente_anterior: clienteActual || 'Sin nombre registrado',
      });
    }

    let updateData;
    if (estado === 'disponible') {
      updateData = {
        storeId,
        numero: n,
        estado: 'disponible',
        cliente_nombre: null,
        cliente_id: null,
        fecha_apartado: null,
        fecha_compra: null,
      };
    } else if (estado === 'apartado') {
      updateData = {
        storeId,
        numero: n,
        estado: 'apartado',
        fecha_apartado: ahora,
        cliente_nombre: nombreComprador || null,
      };
    } else {
      updateData = {
        storeId,
        numero: n,
        estado: 'vendido',
        fecha_apartado: ahora,
        cliente_nombre: nombreComprador || null,
        fecha_compra: ahora,
      };
    }

    batch.set(ref, updateData, { merge: true });
    actualizados.push(padded);
  }

  // 3. Ejecutar commit solo si hay números válidos y autorizados para actualizar
  if (actualizados.length > 0) {
    await batch.commit();
  }

  // 4. Construir resumen inequívoco para la IA
  const partesResumen = [];
  if (actualizados.length > 0) {
    partesResumen.push(
      `Actualizados a "${estado}": ${actualizados.join(', ')}${nombreComprador && esOcupar ? ` (comprador: ${nombreComprador})` : ''}.`
    );
  } else {
    partesResumen.push('NINGÚN número fue modificado.');
  }

  if (sobrescritos.length > 0) {
    partesResumen.push(
      `Sobrescritos por solicitud explícita: ${sobrescritos.map(s => `${s.numero} (antes ${s.estado_anterior} a ${s.cliente_anterior})`).join(', ')}.`
    );
  }

  if (omitidos.length > 0) {
    const listaOmitidos = omitidos
      .map(o => `${o.numero} (${o.estado_actual} a ${o.cliente_actual})`)
      .join(', ');
    partesResumen.push(
      `BLOQUEADOS / NO SOBRESCRITOS porque ya estaban ocupados: ${listaOmitidos}. Informa al usuario y pregunta si desea sobrescribirlos explícitamente.`
    );
  }

  if (invalidos.length > 0) {
    partesResumen.push(
      `Inválidos: ${invalidos.map(i => `${i.numero} (${i.motivo})`).join(', ')}.`
    );
  }

  return {
    actualizados,
    omitidos,
    sobrescritos,
    invalidos,
    nuevoEstado: estado,
    total: actualizados.length,
    total_omitidos: omitidos.length,
    hubo_conflictos: omitidos.length > 0,
    comprador: nombreComprador || null,
    forzado: Boolean(forzar),
    resumen: partesResumen.join(' '),
  };
}
