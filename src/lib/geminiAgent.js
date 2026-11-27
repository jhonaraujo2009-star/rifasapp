// =============================================================
//  geminiAgent.js — REST API directa (sin SDK)
//  ✅ Optimizado para alta cuota gratuita (500–1,500+ req/día) y baja latencia:
//    - SOLO modelos Flash-Lite de alta cuota diaria (sin modelos de 20 req/día):
//      gemini-3.1-flash-lite → gemini-3.5-flash-lite → gemini-2.5-flash-lite
//    - Si un modelo se queda cargando (>8s) o da 429/503, entra en cooldown (60s)
//      y salta automáticamente al siguiente modelo Flash-Lite
//    - Callbacks de progreso en tiempo real
// =============================================================

const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;

// SOLO modelos gratuitos de alta cuota diaria (500+ consultas/día cada uno; sin modelos de 20/día)
const MODELS = [
  { name: 'gemini-3.1-flash-lite', disableThinking: false }, // ⚡ ~500 req/día gratis, Function Calling fiable
  { name: 'gemini-3.5-flash-lite', disableThinking: false }, // ⚡ ~500 req/día gratis, misma familia 3.x
  { name: 'gemini-2.5-flash-lite', disableThinking: false }, // ⚡ ~500–1000 req/día gratis, ultrarrápido (~0.4s)
];
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT  = 8000;  // 8s máximo por modelo: si queda cargando, salta de inmediato al siguiente
const COOLDOWN_MS = 60000; // 60s de pausa para modelos que se atasquen (timeout) o den 429/503

// Registro en memoria de modelos temporalmente en cooldown
const modelCooldowns = new Map();

if (!API_KEY) {
  console.error('⚠️ VITE_GEMINI_API_KEY no definida. Reinicia npm run dev.');
}

/* ── Declaraciones de funciones para la IA ───────────────────── */
const FUNCTION_DECLARATIONS = [
  {
    name: 'verificarDisponibilidad',
    description:
      'Verifica el estado exacto en Firestore de TODOS los números de rifa consultados (disponible, vendido o apartado) y el nombre del cliente si están ocupados. Devuelve listas separadas de disponibles y no_disponibles.',
    parameters: {
      type: 'OBJECT',
      properties: {
        numeros: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Lista completa de números a consultar, ej: ["004","888"]. Rango 001 al 1000.',
        },
      },
      required: ['numeros'],
    },
  },
  {
    name: 'actualizarEstadoNumeros',
    description:
      'Cambia el estado de uno o varios números de rifa a "vendido", "apartado" o "disponible". ' +
      'PROTECCIÓN AUTOMÁTICA: con forzar=false (valor por defecto), NUNCA sobrescribe números que ya estén vendidos o apartados; solo actualiza los disponibles y devuelve en "omitidos" los que ya estaban ocupados. ' +
      'Usa forzar=true ÚNICAMENTE si el administrador pidió o confirmó EXPLÍCITAMENTE sobrescribir/reemplazar un número que ya tenía dueño.',
    parameters: {
      type: 'OBJECT',
      properties: {
        numeros: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Números a actualizar (rango 001 al 1000)',
        },
        estado: {
          type: 'STRING',
          enum: ['vendido', 'apartado', 'disponible'],
          description: 'Nuevo estado deseado',
        },
        nombre_comprador: {
          type: 'STRING',
          description: 'Nombre de la persona que compra o aparta los números. Solo cuando el estado es "vendido" o "apartado" y el usuario lo menciona.',
        },
        forzar: {
          type: 'BOOLEAN',
          description: 'SOLO poner true si el administrador pidió EXPLÍCITAMENTE sobrescribir, reemplazar o cambiar el dueño de un número que ya estaba vendido o apartado. Por defecto SIEMPRE false.',
        },
      },
      required: ['numeros', 'estado'],
    },
  },
  {
    name: 'generarTicket',
    description:
      'Genera un ticket visual de compra para un cliente. IMPORTANTE: Pasa ÚNICAMENTE los números que efectivamente fueron marcados en "actualizados" (NUNCA incluyas números omitidos o que pertenecen a otra persona).',
    parameters: {
      type: 'OBJECT',
      properties: {
        nombre_comprador: {
          type: 'STRING',
          description: 'Nombre del comprador',
        },
        numeros: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'Números comprados confirmados',
        },
      },
      required: ['nombre_comprador', 'numeros'],
    },
  },
];

/* ── Llamada a la API REST con timeout, cooldown y fallback automático ── */
async function callGemini(contents, systemText) {
  let lastError = null;
  const now = Date.now();

  // Ordenar: primero los modelos activos (fuera de cooldown), luego los que están en cooldown como último recurso
  const orderedModels = [
    ...MODELS.filter(m => (modelCooldowns.get(m.name) || 0) <= now),
    ...MODELS.filter(m => (modelCooldowns.get(m.name) || 0) > now),
  ];

  for (const { name: model, disableThinking } of orderedModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);

    const generationConfig = {
      temperature: 0.1,
      ...(disableThinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    };

    const isGemini3 = model.startsWith('gemini-3');
    const normalizedContents = isGemini3
      ? contents.map(c => (c.role === 'function' ? { ...c, role: 'user' } : c))
      : contents;

    const body = {
      systemInstruction: {
        parts: [{ text: systemText }],
      },
      contents: normalizedContents,
      tools: [{ functionDeclarations: FUNCTION_DECLARATIONS }],
      generationConfig,
    };

    try {
      const url = `${API_BASE}/${model}:generateContent?key=${API_KEY}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (resp.ok) {
        const json = await resp.json();
        const parts = json?.candidates?.[0]?.content?.parts;
        if (!parts || parts.length === 0) {
          console.warn(`⚠️ ${model} devolvió respuesta vacía, saltando al siguiente modelo...`);
          lastError = new Error(`${model}: respuesta vacía`);
          continue;
        }
        modelCooldowns.delete(model);
        console.log(`✅ Respuesta exitosa con modelo: ${model}`);
        return json;
      }

      const err = await resp.json();
      const code = err?.error?.code || resp.status;

      // 503 (sobrecarga), 429 (límite de cuota) o 400 por incompatibilidad entre familias: saltar al siguiente
      if (code === 503 || code === 429) {
        modelCooldowns.set(model, Date.now() + COOLDOWN_MS);
        console.warn(`⚠️ ${model} no disponible (${code}), cooldown 60s y saltando al siguiente...`);
        lastError = new Error(`${model}: ${err?.error?.message || `Error ${code}`}`);
        continue;
      }

      if (code === 400 && String(err?.error?.message || '').includes('thought_signature')) {
        console.warn(`⚠️ ${model} requiere thought_signature, saltando al siguiente modelo...`);
        lastError = new Error(`${model}: ${err?.error?.message}`);
        continue;
      }

      // Otro error: fallar inmediatamente
      throw new Error(JSON.stringify(err));
    } catch (err) {
      if (err.name === 'AbortError') {
        modelCooldowns.set(model, Date.now() + COOLDOWN_MS);
        console.warn(`⏱️ ${model} tardó más de ${TIMEOUT / 1000}s (cooldown 60s), saltando al siguiente modelo...`);
        lastError = new Error(`${model}: timeout`);
        continue;
      }
      // Si no es timeout ni 503/429, propagar el error
      if (!lastError || (!err.message.includes('503') && !err.message.includes('429'))) {
        throw err;
      }
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }

  // Si todos los modelos fallaron
  throw new Error(
    '❌ Todos los modelos están sobrecargados. Intenta de nuevo en unos segundos.\n' +
    `Último error: ${lastError?.message || 'desconocido'}`
  );
}

/**
 * Ejecuta el agente con texto.
 * @param {Object} params
 * @param {string}   params.textInput
 * @param {string}   params.rifaName
 * @param {Function} params.onFunctionCall — async (name, args) => result
 * @param {Function} [params.onProgress]   — (stepText) => void  — progreso en tiempo real
 * @param {Array}    [params.history]      — historial previo de conversación
 * @returns {Promise<{text: string, history: Array}>}  — respuesta + historial actualizado
 */
export async function runAgent({
  textInput,
  rifaName,
  onFunctionCall,
  onProgress,
  history = [],
}) {
  if (!API_KEY) {
    throw new Error('API key no configurada. Reinicia el servidor (npm run dev).');
  }

  const progress = onProgress || (() => {});

  const systemText =
    `Eres el asistente de administración de la rifa "${rifaName}".\n` +
    'Ayudas al administrador a verificar números, marcarlos como vendidos/apartados/disponibles y generar tickets.\n' +
    'Siempre responde en español, de forma clara, precisa y directa.\n' +
    'Los números de la rifa van del 001 al 1000. Si el usuario dice "el 5", interpreta "005"; si dice "el 4", interpreta "004".\n' +
    'Si el usuario se refiere a algo mencionado antes en la conversación (como "esos números", "márcalos" o "sobrescríbelo"), recuerda el contexto.\n\n' +
    'REGLAS ESTRICTAS DE DISPONIBILIDAD (OBLIGATORIAS):\n' +
    '1. Cuando el usuario pregunte si uno o varios números están disponibles (ej: "¿están disponibles el 004 y el 888?"), SIEMPRE llama a verificarDisponibilidad con TODOS los números mencionados.\n' +
    '2. NUNCA respondas simplemente "Sí" ni "Sí están disponibles" si alguno de los números consultados NO está disponible. Revisa siempre "todos_disponibles", "disponibles" y "no_disponibles" en la respuesta de la herramienta.\n' +
    '3. SIEMPRE detalla explícitamente cuáles SÍ están disponibles y cuáles NO están disponibles, indicando su estado (vendido/apartado) y a nombre de quién están.\n' +
    '   Ejemplo: si consultan 004 y 888, y solo el 004 está disponible mientras el 888 está vendido a Anita, responde: "Solo el 004 está disponible ✅. El 888 NO está disponible ❌ (ya está vendido a Anita)."\n\n' +
    'REGLAS ESTRICTAS CONTRA SOBRESCRITURA (OBLIGATORIAS):\n' +
    '4. NUNCA sobrescribas un número que ya está vendido o apartado a otra persona, A MENOS que el administrador lo pida o confirme EXPLÍCITAMENTE (ej: "sobrescríbelo", "cámbiaselo a María de todas formas", "sí, reemplázalo").\n' +
    '5. Al llamar a actualizarEstadoNumeros para marcar como "vendido" o "apartado", usa SIEMPRE forzar=false por defecto. Usa forzar=true ÚNICAMENTE cuando el administrador haya solicitado explícitamente sobrescribir un número que ya estaba ocupado.\n' +
    '6. Revisa SIEMPRE el resultado de actualizarEstadoNumeros:\n' +
    '   - Confirma ÚNICAMENTE los números que estén en "actualizados".\n' +
    '   - Si hay números en "omitidos", advierte claramente que NO fueron modificados porque ya estaban ocupados (indicando su estado y dueño actual) y pregunta si desea sobrescribirlos.\n' +
    '   - Si "actualizados" está vacío, indica claramente que NO se modificó ningún número.\n' +
    '7. Cuando el usuario diga "véndeme el X a nombre de [persona]" o "el X para [persona]", SIEMPRE incluye el nombre en nombre_comprador. Si no menciona un nombre, no incluyas nombre_comprador.\n' +
    '8. Si el usuario también pidió generar un ticket, llama a generarTicket ÚNICAMENTE con los números que sí fueron guardados en "actualizados". Si no se actualizó ningún número, NO llames a generarTicket.';

  // Construir el mensaje actual del usuario
  progress('💬 Procesando mensaje...');
  const firstParts = [{ text: textInput || '' }];

  // Historial de conversación: mensajes anteriores + mensaje actual
  // Limitar historial a los últimos 20 mensajes para no exceder el contexto
  const trimmedHistory = history.slice(-20);
  const contents = [
    ...trimmedHistory,
    { role: 'user', parts: firstParts },
  ];

  // Loop de Function Calling
  let maxIter = 10;
  while (maxIter-- > 0) {
    progress('🧠 Pensando...');
    const data = await callGemini(contents, systemText);
    const candidate = data.candidates?.[0];

    if (!candidate) throw new Error('Respuesta vacía de Gemini');

    const parts = candidate.content?.parts ?? [];

    // Añadir la respuesta del modelo al historial
    contents.push({ role: 'model', parts });

    // ¿Hay llamadas a funciones?
    const fnCalls = parts.filter(p => p.functionCall);

    if (fnCalls.length === 0) {
      // Respuesta de texto final
      progress('✅ Listo');
      const textPart = parts.find(p => p.text);
      const replyText = textPart?.text ?? '(sin respuesta)';
      return { text: replyText, history: contents };
    }

    // Ejecutar cada función y construir las respuestas
    const fnResponseParts = [];
    for (const part of fnCalls) {
      const { name, args, id } = part.functionCall;
      const friendlyNames = {
        verificarDisponibilidad: '🔍 Consultando números...',
        actualizarEstadoNumeros: '✏️ Actualizando estado...',
        generarTicket: '🎫 Generando ticket...',
      };
      progress(friendlyNames[name] || `⚙️ Ejecutando ${name}...`);

      let result;
      try {
        result = await onFunctionCall(name, args);
      } catch (err) {
        console.error(`Error en ${name}:`, err);
        result = { error: err.message };
      }
      fnResponseParts.push({
        functionResponse: {
          name,
          ...(id ? { id } : {}),
          response: { result },
        },
      });
    }

    // Añadir resultados al historial y continuar
    contents.push({ role: 'function', parts: fnResponseParts });
    progress('🧠 Generando respuesta...');
  }

  throw new Error('Se alcanzó el límite de iteraciones en Function Calling.');
}