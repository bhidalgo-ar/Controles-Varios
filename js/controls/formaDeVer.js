// formaDeVer.js — Cómo se ven los resultados de un control del paquete: la vista y cuándo va en rojo (D-221).
//
// Dos niveles. Lo del cliente se edita en Administración, viaja en la configuración publicada y es con lo que arranca todo
// el equipo. Lo de cada analista vive en su navegador, por cliente, y sólo le cambia la pantalla a esa persona. El límite del
// rojo es siempre el del cliente: el mismo resultado no puede verse de distinto color según quién lo mire.

export const VISTAS = { categoria: 'Por categoría', legajo: 'Por legajo', cuadro: 'Cuadro resumen', todo: 'Todo junto' };
const ROJO_PCT = 5;
const DE_SIEMPRE = { vista: 'categoria', rojoPct: ROJO_PCT };

/** Completa y valida: lo que falta o no se reconoce vale lo de siempre. */
export function normalizarForma(f) {
  const pct = Number(f?.rojoPct);
  return {
    // Antes «legajo por legajo» era un segundo selector, que sólo cambiaba cómo se respondía: ahora es una vista (D-244).
    vista: f?.respondo === 'legajo' && (f.vista ?? 'categoria') === 'categoria' ? 'legajo' : VISTAS[f?.vista] ? f.vista : DE_SIEMPRE.vista,
    rojoPct: f?.rojoPct != null && f.rojoPct !== '' && pct >= 0 && pct <= 100 ? pct : DE_SIEMPRE.rojoPct,
  };
}

const clave = (code) => `formaDeVer:${code}`;
function leer(code) {
  try { return JSON.parse(localStorage.getItem(clave(code)) || '{}') || {}; } catch { return {}; }
}

/**
 * La forma de ver de un cliente en este navegador. `alCambiar` avisa a todas las listas abiertas: la preferencia es una sola.
 * @param {{ code: string, name?: string, vistaResultados?: object }|null} client
 */
export function formaDeVer(client) {
  const base = normalizarForma(client?.vistaResultados);
  let propia = client?.code ? leer(client.code) : {};
  if ('respondo' in propia) {
    const { respondo, ...resto } = propia;
    propia = respondo === 'legajo' && (resto.vista ?? base.vista) === 'categoria' ? { ...resto, vista: 'legajo' } : resto;
  }
  const oyentes = new Set();
  const guardar = (nueva) => {
    propia = nueva;
    if (client?.code) {
      try {
        if (Object.keys(propia).length) localStorage.setItem(clave(client.code), JSON.stringify(propia));
        else localStorage.removeItem(clave(client.code));
      } catch { /* sin localStorage vale hasta cerrar la pantalla */ }
    }
    oyentes.forEach(fn => fn());
  };
  return {
    cliente: client?.name || '',
    actual: () => ({ ...normalizarForma({ ...base, ...propia }), rojoPct: base.rojoPct }),
    esPropia: () => Object.entries(propia).some(([k, v]) => k in base && base[k] !== v),
    cambiar: (cambio) => guardar({ ...propia, ...cambio }),
    volver: () => guardar({}),
    alCambiar: (fn) => { oyentes.add(fn); },
  };
}

/** El color de una categoría según a cuántos toca: nadie, algunos, o más que el límite del cliente. */
export function colorPorCantidad(cuantos, evaluados, rojoPct) {
  if (!cuantos) return 'ok';
  return cuantos > topeDeAmarillo(evaluados, rojoPct) ? 'error' : 'warn';
}
export const topeDeAmarillo = (evaluados, rojoPct) => Math.floor((evaluados || 0) * rojoPct / 100 + 1e-9);
