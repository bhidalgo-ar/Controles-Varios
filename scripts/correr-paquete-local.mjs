// correr-paquete-local.mjs — Corre los controles del paquete Meta4 sobre una
// carpeta del portero, fuera del navegador, para comparar contra el script de
// Python (`correr_controles_v3.py`). No entra a la cadena de tests.
//
//   node scripts/correr-paquete-local.mjs <carpeta> <CLIENTE> <AAAA-MM> --salida <archivo.json>
//        [--parametros <parametros_cliente.json>] [--empresa <ID_EMPRESA>[,<ID_EMPRESA>]]
//        [--clave-legajo <modo>] [--planilla <archivo o carpeta>] [--acreditacion <archivo o carpeta>]
//        [--solo m4p_contribuciones,m4p_acreditacion]
//        [--sistema axton [--topes <archivo.json>]]
//
// - <carpeta>: la carpeta que deja el portero (los CSV y resumen.json).
// - <CLIENTE>: el código del cliente en la app. Sin --parametros, se usan los
//   parámetros del cliente que trae el seed del repo (si tiene).
// - --parametros: un json con el formato de `parametros_cliente.json` del script
//   (`cliente`, `empresas`, `_motivos`).
// - --empresa: la empresa de la base a controlar (como el filtro de la pantalla).
// - --planilla / --acreditacion: los archivos del período que piden el 10 y el 12
//   (planilla del cliente) y el 20 (archivo del banco). Un archivo o una carpeta
//   (se leen todos los archivos de adentro). Sin ellos esos controles salen "no corrió".
// - --solo: sólo esos controles (ids separados por coma).
// - --sistema axton: la carpeta trae los reportes de Axton tal como se bajan, no los CSV del
//   portero (specs/importador-paquete-axton.md). --topes: [{ "desde": "AAAA-MM-DD", "hasta": "AAAA-MM-DD", "valor": 0 }].
// - --salida: dónde escribir el resultado. Tiene que quedar FUERA del repo: el
//   resultado lleva legajos e importes de un cliente y el repo es público.
//
// Arma el paquete con el mismo lector (`leerCarga`) y el mismo `armarPaquete` de
// la app, corre los controles del paquete y escribe, por control: estado, unidades
// evaluadas, unidades con alerta, notas, parámetros del cliente usados y los
// hallazgos (legajo, sugerencia, texto, importe). Por consola salen sólo conteos.

import { readdirSync, readFileSync, writeFileSync, statSync, openAsBlob } from 'node:fs';
import { resolve, join, relative, isAbsolute, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

// Los lectores de Excel usan el global `XLSX` (en el navegador viene del CDN).
globalThis.XLSX ??= await import('xlsx');

// Los módulos de pantalla que importa el de controles tocan `document` al cargar.
globalThis.document ??= { addEventListener: () => {} };
globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const RAIZ_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { leerCarga } = await import('../js/parsers/meta4PaqueteParser.js');
const M = await import('../js/controls/meta4Paquete.js');
const F = await import('../js/controls/meta4PaqueteFiscal.js');
const { PARAMETROS_CONFIG_ID } = await import('../js/controls/meta4Parametros.js');
const { semaforoTierOf } = await import('../js/controls/semaforo.js');

const CONTROLES = [
  ['m4p_netos', M.runM4pNetos, M.summarizeM4pNetos, f => f.dif ?? f.netoAct ?? null],
  ['m4p_aportes', M.runM4pAportes, M.summarizeM4pAportes, f => f.difTotal ?? null],
  ['m4p_sobregiros', M.runM4pSobregiros, M.summarizeM4pSobregiros, f => f.saldo ?? null],
  ['m4p_vacaciones', M.runM4pVacaciones, M.summarizeM4pVacaciones, f => f.saldo ?? null],   // días, no pesos
  ['m4p_bancarios', M.runM4pBancarios, M.summarizeM4pBancarios, f => f.neto ?? null],
  ['m4p_dotacion', M.runM4pDotacion, M.summarizeM4pDotacion, () => null],
  ['m4p_vencimientos', M.runM4pVencimientos, M.summarizeM4pVencimientos, () => null],
  ['m4p_netos_imposibles', M.runM4pNetosImposibles, M.summarizeM4pNetosImposibles, f => f.neto ?? null],
  ['m4p_negativos', M.runM4pNegativos, M.summarizeM4pNegativos, f => f.valor ?? null],
  ['m4p_aportes_sac', F.runM4pAportesSac, F.summarizeM4pAportesSac, f => f.dif ?? null],
  ['m4p_siradig', F.runM4pSiradig, F.summarizeM4pSiradig, f => f.dif ?? null],
  ['m4p_cargas_familia', F.runM4pCargasFamilia, F.summarizeM4pCargasFamilia, f => (f.difC || f.difH ? (f.difC || 0) + (f.difH || 0) : null)],
  ['m4p_parametros_vigencia', F.runM4pParametrosVigencia, F.summarizeM4pParametrosVigencia, () => null],   // la unidad es el parámetro
  ['m4p_novedades', M.runM4pNovedades, M.summarizeM4pNovedades, f => f.valor ?? null],
  ['m4p_forzados', M.runM4pForzados, M.summarizeM4pForzados, f => f.cargado ?? null],
  ['m4p_desglosada', M.runM4pDesglosada, M.summarizeM4pDesglosada, f => f.diferencia ?? null],
  ['m4p_contribuciones', M.runM4pContribuciones, M.summarizeM4pContribuciones, f => f.diferencia ?? f.dif ?? f.importe ?? null],
  ['m4p_ausentismo', M.runM4pAusentismo, M.summarizeM4pAusentismo, () => null],   // días o importes según la novedad
  ['m4p_planilla_novedades', M.runM4pPlanillaNovedades, M.summarizeM4pPlanillaNovedades, f => f.diferencia ?? f.dif ?? null],
  ['m4p_planilla_ausencias', M.runM4pPlanillaAusencias, M.summarizeM4pPlanillaAusencias, () => null],
  ['m4p_acreditacion', M.runM4pAcreditacion, M.summarizeM4pAcreditacion, f => f.diferencia ?? null],
  ['m4p_sac', M.runM4pSac, M.summarizeM4pSac, f => f.dif ?? null],
  ['m4p_concepto_falta', M.runM4pConceptoFalta, M.summarizeM4pConceptoFalta, f => f.ultimo ?? null],
  ['m4p_aumento_sin_retro', M.runM4pAumentoSinRetro, M.summarizeM4pAumentoSinRetro, f => f.estimada ?? null],
  ['m4p_ganancias', M.runM4pGanancias, M.summarizeM4pGanancias, f => f.dif ?? null],
];
/** Los que por ahora sólo corren con los reportes de Axton. */
if (process.argv.includes('axton')) {
  CONTROLES.push(['m4p_ganancias_impuesto', M.runM4pGananciasImpuesto, M.summarizeM4pGananciasImpuesto, f => f.efecto ?? null],
    ['m4p_ganancias_variaciones', M.runM4pGananciasVariaciones, M.summarizeM4pGananciasVariaciones, f => f.dif ?? null]);
}

function salir(msg) {
  console.error(msg);
  process.exit(1);
}

function leerArgs(argv) {
  const pos = [];
  const op = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) salir(`Falta el valor de ${a}.`);
      op[a.slice(2)] = v;
      i++;
    } else pos.push(a);
  }
  if (pos.length !== 3 || !op.salida) {
    salir('Uso: node scripts/correr-paquete-local.mjs <carpeta> <CLIENTE> <AAAA-MM> --salida <archivo.json> '
      + '[--parametros <parametros_cliente.json>] [--empresa <ID_EMPRESA>] [--clave-legajo <modo>] '
      + '[--planilla <archivo o carpeta>] [--acreditacion <archivo o carpeta>] [--siradig <zip o carpeta>] [--solo <id,id>]');
  }
  const [carpeta, cliente, period] = pos;
  if (!/^\d{4}-\d{2}$/.test(period)) salir(`El período tiene que ser AAAA-MM; vino "${period}".`);
  return { carpeta: resolve(carpeta), cliente, period, ...op };
}

const dentroDelRepo = (ruta) => {
  const rel = relative(RAIZ_REPO, ruta);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
};

const args = leerArgs(process.argv.slice(2));
const salida = resolve(args.salida);
if (dentroDelRepo(salida)) salir(`La salida no puede quedar dentro del repo (${salida}): lleva datos de un cliente y el repo es público.`);

let st;
try { st = statSync(args.carpeta); } catch { salir(`No existe la carpeta ${args.carpeta}.`); }
if (!st.isDirectory()) salir(`${args.carpeta} no es una carpeta.`);

// Parámetros: el json que se pase, o los del cliente en el seed del repo.
let parametros = null;
let parametrosDe = 'ninguno (todos como la norma)';
if (args.parametros) {
  try { parametros = JSON.parse(readFileSync(resolve(args.parametros), 'utf8').replace(/^﻿/, '')); }
  catch (err) { salir(`No se pudo leer el json de parámetros: ${err.message}`); }
  parametrosDe = `archivo ${basename(args.parametros)}`;
} else {
  try {
    const seed = JSON.parse(readFileSync(join(RAIZ_REPO, 'hya-controles-config.seed.json'), 'utf8'));
    const cc = (seed.controlConfigs || []).find(c => c.clientCode === args.cliente && c.controlId === PARAMETROS_CONFIG_ID);
    if (cc) { parametros = cc.params; parametrosDe = 'seed del repo'; }
  } catch { /* sin seed: se corre con la norma, y la salida lo dice */ }
}

// Los archivos de la carpeta, con la forma que espera `leerCarga` (la del navegador).
const nombres = readdirSync(args.carpeta).filter(n => statSync(join(args.carpeta, n)).isFile()).sort();
const files = await Promise.all(nombres.map(async (name) => {
  const ruta = join(args.carpeta, name);
  const blob = await openAsBlob(ruta);
  return {
    name,
    webkitRelativePath: `${basename(args.carpeta)}/${name}`,
    size: blob.size,
    text: () => blob.text(),
    stream: () => blob.stream(),
  };
}));

let carga;
let axton = null;
if (args.sistema === 'axton') {
  const { leerCarpetaAxton } = await import('../js/parsers/axtonPaqueteParser.js');
  const { armarTablasAxton, parametrosParaAxton } = await import('../js/controls/axtonPaquete.js');
  const carpetaAxton = leerCarpetaAxton(nombres.map(n => ({ name: n, bytes: new Uint8Array(readFileSync(join(args.carpeta, n))) })));
  const topes = args.topes ? JSON.parse(readFileSync(resolve(args.topes), 'utf8')) : [];
  const armado = armarTablasAxton(carpetaAxton, { period: args.period, legajoKeyMode: args['clave-legajo'], cliente: args.cliente, topes });
  carga = { sistema: 'axton', tablas: armado.tablas, faltantesPorTabla: armado.faltantesPorTabla, cortadas: {}, errores: carpetaAxton.errores, resumen: null };
  parametros = parametrosParaAxton(parametros, armado);
  parametrosDe += ', sólo los que valen en Axton';
  // Los avisos nombran legajos: por consola va sólo la cantidad.
  console.log(`Avisos del lector de Axton: ${armado.avisos.length} (el texto queda en la salida, en axton.avisos).`);
  axton = { leidos: carpetaAxton.leidos, avisos: armado.avisos, meses: armado.meses, noCorren: armado.noCorren, acreditacion: carpetaAxton.acreditacion };
} else if (args.sistema && args.sistema !== 'meta4') salir(`--sistema puede ser meta4 o axton; vino "${args.sistema}".`);
else carga = await leerCarga(files);
const empresas = args.empresa ? String(args.empresa).split(',').map(s => s.trim()).filter(Boolean) : [];
const paquete = M.armarPaquete(carga.tablas, {
  legajoKeyMode: args['clave-legajo'],
  empresas,
  parametros,
  empresaExtraccion: carga.resumen?.empresa || null,
});
// Archivos del período: uno o una carpeta (los archivos de adentro), con los bytes tal como los leería el navegador.
function leerArchivosDelPeriodo(ruta) {
  if (!ruta) return [];
  const r = resolve(ruta);
  let info;
  try { info = statSync(r); } catch { salir(`No existe ${r}.`); }
  const rutas = info.isDirectory()
    ? readdirSync(r).map(n => join(r, n)).filter(x => statSync(x).isFile()).sort()
    : [r];
  return rutas.map(x => ({ nombre: basename(x), bytes: new Uint8Array(readFileSync(x)) }));
}
const archivos = { planilla: leerArchivosDelPeriodo(args.planilla), acreditacion: args.acreditacion ? leerArchivosDelPeriodo(args.acreditacion) : axton?.acreditacion || [], siradig: leerArchivosDelPeriodo(args.siradig) };
const mapping = { paquete, period: args.period, carga, archivos, clientCode: args.cliente };

const out = {
  generado: new Date().toISOString(),
  carpeta: basename(args.carpeta),
  cliente: args.cliente,
  periodo: args.period,
  empresas,
  resumen: carga.resumen,
  tablas: Object.fromEntries(Object.entries(carga.tablas).map(([t, f]) => [t, f.length])),
  faltantesPorTabla: carga.faltantesPorTabla,
  erroresDeLectura: carga.errores,
  ...(axton ? { axton: { leidos: axton.leidos, avisos: axton.avisos, meses: axton.meses } } : {}),
  // Por capa: los de todo el cliente y los que cambia cada empresa (se aplican a los legajos de esa empresa).
  parametros: { de: parametrosDe, avisos: paquete.parametros.avisos, porNivel: paquete.parametrosPorNivel() },
  controles: {},
};

const conteos = [];
const soloIds = args.solo ? new Set(String(args.solo).split(',').map(x => x.trim()).filter(Boolean)) : null;
for (const [id, run, summarize, importe] of CONTROLES) {
  if (soloIds && !soloIds.has(id)) continue;
  let res;
  if (axton?.noCorren[id]) res = { error: `Sin controlar: ${axton.noCorren[id]}.`, filas: [] };
  else try { res = run([], [], mapping); }
  catch (err) { res = { error: `El control falló al calcular: ${err.message}` }; }
  const s = summarize(res);
  const filas = res.filas || [];
  out.controles[id] = {
    estado: res.error ? 'no corrió' : res.sinDato ? 'sin dato' : s.status,
    semaforo: semaforoTierOf(s),
    error: res.error || null,
    sinDato: res.sinDato || null,
    unidadesTotal: s.unitsTotal,
    unidadesConAlerta: s.unitsWithDiff,
    notas: res.notas || [],
    // Lo que no miró porque al paquete le faltó una tabla o columna opcional ("listo con menos").
    sinMirar: res.sinMirar || [],
    parametrosCliente: res.parametrosCliente || [],
    // Lo que no es de un legajo (un concepto, una paga) y los conteos propios de cada control.
    fueraDeLegajo: res.fueraDeLegajo || [],
    conteos: res.conteos || null,
    hallazgos: filas.filter(f => f.alerta).map(f => ({
      legajo: f.legajo || f.quien || null,
      ...(f.sinComparar ? { sinComparar: true } : {}),
      // El 19 no marca legajos: marca parámetros (sociedad y concepto).
      ...(f.concepto !== undefined ? { sociedad: f.sociedad, concepto: f.concepto } : {}),
      sugerencia: f.sugerencia ?? null,
      texto: [f.caso, f.columna, f.novedad, f.concepto, f.rubro, f.pago, f.obs].filter(Boolean).join(' · '),
      importe: importe(f),
      ...(f.especifico ? { especificoDelCliente: true } : {}),
    })),
    avisos: filas.filter(f => f.aviso && !f.alerta).map(f => ({
      legajo: f.legajo || f.quien || null,
      ...(f.concepto !== undefined ? { sociedad: f.sociedad, concepto: f.concepto } : {}),
      texto: [f.caso, f.obs].filter(Boolean).join(' · '),
    })),
  };
  const c = out.controles[id];
  conteos.push(`${id}: ${c.estado} · ${c.unidadesConAlerta ?? '—'} de ${c.unidadesTotal ?? '—'} con alerta · ${c.hallazgos.length} hallazgos`);
}

writeFileSync(salida, JSON.stringify(out, null, 2));
console.log(`Tablas leídas: ${Object.keys(carga.tablas).length}; errores de lectura: ${carga.errores.length}; parámetros: ${parametrosDe} (${paquete.parametros.avisos.length} avisos).`);
for (const e of carga.errores) console.log(`  Error de lectura: ${e}`);
for (const l of conteos) console.log(l);
console.log(`Resultado escrito fuera del repo (${conteos.length} controles).`);
