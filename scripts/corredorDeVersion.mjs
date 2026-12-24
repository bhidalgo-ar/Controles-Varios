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

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, openAsBlob } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Lo que se puede mostrar por consola: no lleva datos del paquete. Cualquier otro
// error puede traer un legajo en el texto, y `comparar-versiones.mjs` lo manda al Excel.
class Aviso extends Error {}
process.on('uncaughtException', (err) => {
  process.stderr.write(`\n${JSON.stringify({ aviso: err instanceof Aviso, motivo: err.message })}\n`);
  process.exit(1);
});

const [raiz, ruta, salida] = process.argv.slice(2);
const de = (modulo) => import(pathToFileURL(join(raiz, 'js', ...modulo.split('/'))).href);

globalThis.XLSX ??= await import('xlsx');
// El registry importa pantallas, que tocan `document` al cargar.
globalThis.document ??= { addEventListener: () => {} };
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { leerCarga } = await de('parsers/meta4PaqueteParser.js');
const { armarPaquete } = await de('controls/meta4Paquete.js');
const { CONTROL_REGISTRY } = await de('controls/registry.js');
const { semaforoTierOf } = await de('controls/semaforo.js');
const { PARAMETROS_CONFIG_ID } = await de('controls/meta4Parametros.js');
const seed = JSON.parse(readFileSync(join(raiz, 'hya-controles-config.seed.json'), 'utf8'));

const archivosDe = (dir) => (existsSync(dir) && statSync(dir).isDirectory()
  ? readdirSync(dir).map(n => join(dir, n)).filter(x => statSync(x).isFile()).sort()
  : []);

const carga = await leerCarga(await Promise.all(archivosDe(ruta).map(async (x) => {
  const blob = await openAsBlob(x);
  return { name: basename(x), webkitRelativePath: `${basename(ruta)}/${basename(x)}`, size: blob.size, text: () => blob.text(), stream: () => blob.stream() };
})));
const { cliente, period } = carga.resumen || {};
if (!cliente) throw new Aviso('resumen.json no se pudo leer o no dice de qué cliente es');
if (!/^\d{4}-\d{2}$/.test(period || '')) throw new Aviso('resumen.json no dice de qué mes es');

// Exacto o nada: la app acepta un nombre adentro de otro porque hay una persona
// eligiendo el cliente; acá correría con los parámetros de otro sin que se note.
const norm = (x) => String(x ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '');
const candidatos = seed.clients.filter(c => [c.code, c.name, c.meta4Clave].some(x => x && norm(x) === norm(cliente)));
if (candidatos.length > 1) throw new Aviso(`"${cliente}" puede ser ${candidatos.map(c => c.code).join(' o ')}`);
const parecidos = seed.clients.filter(c => [c.code, c.name].some(x => x && (norm(x).includes(norm(cliente)) || norm(cliente).includes(norm(x)))));
if (!candidatos.length && parecidos.length) throw new Aviso(`el paquete dice "${cliente}" y se parece a ${parecidos.map(c => c.code).join(' o ')} sin ser igual: cargá esa clave del paquete en el cliente (modo admin) y publicá la configuración`);
const client = candidatos[0] || null;
const parametros = seed.controlConfigs.find(c => c.clientCode === client?.code && c.controlId === PARAMETROS_CONFIG_ID)?.params || null;

const bytes = (dir) => archivosDe(join(ruta, dir)).map(x => ({ nombre: basename(x), bytes: new Uint8Array(readFileSync(x)) }));
const archivos = { planilla: bytes('planilla'), acreditacion: bytes('acreditacion'), siradig: bytes('siradig') };

function correr(empresas) {
  const paquete = armarPaquete(carga.tablas, { legajoKeyMode: client?.legajoKeyMode, empresas, parametros, empresaExtraccion: carga.resumen.empresa || null });
  const mapping = { paquete, period, carga, archivos, clientCode: client?.code || String(cliente) };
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

const pedidas = carga.resumen.empresa ? String(carga.resumen.empresa).split(',').map(s => s.trim()).filter(Boolean) : [];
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
