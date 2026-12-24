// corredorDeVersion.mjs — Corre un paquete con el código de UNA versión de la app
//
// Lo llama `comparar-versiones.mjs`, una vez por versión y en procesos separados:
//
//   node scripts/corredorDeVersion.mjs <raíz de la versión> <paquete> <salida.json>
//
// Toma de esa versión todo lo que define el resultado: los controles del registry,
// los lectores, los parámetros y el modo de legajo del seed. Por eso no usa
// `correr-paquete-local.mjs`: ése resume cada hallazgo en un texto y un importe, y
// un cambio en cualquier otro número quedaba afuera de la comparación.

import { writeFileSync } from 'node:fs';
import { abrirPaquete, Aviso } from './abrirPaquete.mjs';

// Un error que no es un `Aviso` puede traer un legajo en el texto:
// `comparar-versiones.mjs` lo manda al Excel y no a la consola.
process.on('uncaughtException', (err) => {
  process.stderr.write(`\n${JSON.stringify({ aviso: err instanceof Aviso, motivo: err.message })}\n`);
  process.exit(1);
});

const [raiz, ruta, salida] = process.argv.slice(2);
const { de, carga, sinUsar, cliente, client, period, pedidas, armar } = await abrirPaquete(raiz, ruta);
// Un archivo que no se abrió falta en las dos versiones, y la comparación daría "igual" sin haberlo mirado.
const noAbrio = sinUsar.find(x => x.includes('no se pudo abrir'));
if (noAbrio) throw new Aviso(noAbrio);
const { CONTROL_REGISTRY } = await de('controls/registry.js');
const { semaforoTierOf } = await de('controls/semaforo.js');

function correr(empresas) {
  const { paquete, mapping } = armar(empresas);
  const controles = {};
  for (const [id, def] of Object.entries(CONTROL_REGISTRY)) {
    if (!id.startsWith('m4p_')) continue;
    let res;
    try { res = def.run([], [], mapping); }
    catch (err) { res = { error: `El control falló al calcular: ${err.message}` }; }
    const s = def.summarize(res) || {};
    controles[id] = {
      nombre: def.label,
      resumen: {
        estado: s.status ?? null, color: semaforoTierOf(s), total: s.unitsTotal ?? null, conAlerta: s.unitsWithDiff ?? null,
        titular: s.headline ?? null,
        // Las notas del control también salen como avisos: ya se comparan en `res`.
        avisos: (s.insights || []).map(x => x.label ?? x).filter(x => !(res.notas || []).includes(x)),
      },
      res,
    };
  }
  return { paquete, controles };
}

let primera = correr(pedidas);
// Igual que la pantalla: una empresa del pedido que no está en la historia de
// empresas no se usa para filtrar; si no queda ninguna, se controlan todas.
const elegidas = pedidas.filter(e => (primera.paquete.empresasDeLaBase || []).includes(e));
if (elegidas.length < pedidas.length) primera = correr(elegidas);
const deLaBase = primera.paquete.empresasDeLaBase || [];
const cortes = [{ empresa: elegidas.join(', ') || 'todas', controles: primera.controles }];
// Con varias empresas, el analista puede elegir una: ese corte también es un resultado.
if (!elegidas.length && deLaBase.length > 1) for (const e of deLaBase) cortes.push({ empresa: e, controles: correr([e]).controles });

// JSON escribe NaN e Infinito como null, y una división por cero nueva se leería "vacío".
const aJson = (_, v) => (v instanceof Map ? Object.fromEntries(v) : v instanceof Set ? [...v]
  : typeof v === 'number' && !Number.isFinite(v) ? `${v} (cuenta imposible)` : v);
writeFileSync(salida, JSON.stringify({
  cliente: client ? client.code : `${cliente} (sin configuración: corre con la norma)`,
  period,
  lectura: {
    'errores de lectura': carga.errores,
    'errores de la bajada': carga.resumen.errores,
    'columnas que faltan': carga.faltantesPorTabla,
    'archivos que no reconoce': carga.ignorados,
    'avisos de parámetros': primera.paquete.parametros?.avisos,
    'modo de legajo': client?.legajoKeyMode,
    'empresas del pedido que no están en la historia': pedidas.filter(e => !elegidas.includes(e)),
    'filas ilegibles del acumulado': carga.tablas.acumulado_largo?.ilegibles || null,
  },
  tablas: Object.fromEntries(Object.entries(carga.tablas).map(([t, f]) => [t, f?.length ?? null])),
  cortes,
}, aJson));
