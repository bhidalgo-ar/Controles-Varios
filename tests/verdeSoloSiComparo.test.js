// verdeSoloSiComparo.test.js — Ningún control sale en verde sin haber comparado (D-140).
//
// Es la regla escrita una sola vez para todos los controles que cruzan dos archivos. Antes cada uno decidía por su
// cuenta qué hacer con lo que no podía comparar, y varios salían en verde con el archivo de otra empresa o con
// empleados que estaban de un lado solo. Para cada control se arman tres corridas chicas:
//   sano            todo igual en los dos lados                          → verde
//   sinComun        ninguna unidad en común (archivo equivocado)         → «Sin controlar», nunca verde
//   unoDeCadaLado   lo mismo que el sano, más una unidad sólo de un lado
//                   y otra sólo del otro                                 → nunca verde, y el titular no dice que
//                                                                          todo coincide
//   soloEnA, soloEnB  cada mitad del caso anterior por separado: si no, alcanzaría con que el control viera una de las dos
//
// Un control nuevo del registry tiene que estar en CASOS o en NO_CRUZAN con el motivo: si no, este test falla.
//
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/verdeSoloSiComparo.test.js
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;

const { motivosNoCoinciden } = await import('./tests/helpers/motivosCoinciden.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { semaforoTierOf, coverageFlags } = await import('./js/controls/semaforo.js');
const { categoriaKey } = await import('./js/parsers/escalaComercioParser.js');
const { NR_CONCEPTS } = await import('./js/controls/nr.js');
const { OMITIDO } = await import('./js/exports/contracts.js');
const { DEFAULT_GTN_GSMA_CONFIG } = await import('./js/controls/gtnGsmaConfig.js');
const { DEFAULT_NOV_LIQ_CONFIG } = await import('./js/controls/novedadesLiquidacion.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

// ── 1. La regla suelta ───────────────────────────────────────────────────────

assert('coverageFlags: no se comparó nada → sin controlar', coverageFlags({ compared: 0, uncompared: 3 }).sinControlar === true);
assert('coverageFlags: ni siquiera había qué comparar → sin controlar', coverageFlags({ compared: 0 }).sinControlar === true);
assert('coverageFlags: una cuenta que no llegó no se toma como comparada', coverageFlags({ compared: undefined }).sinControlar === true);
assert('coverageFlags: se comparó una parte → piso amarillo', JSON.stringify(coverageFlags({ compared: 5, uncompared: 1 })) === '{"semaforoFloor":"warn"}');
assert('coverageFlags: se comparó todo → sin marcas', JSON.stringify(coverageFlags({ compared: 5, uncompared: 0 })) === '{}'
  && JSON.stringify(coverageFlags({ compared: 5 })) === '{}');

const tier = (s) => semaforoTierOf({ status: 'success', ...s }, 2);
assert('semáforo: cero unidades y cero diferencias → sin controlar, no verde', tier({ unitsTotal: 0, unitsWithDiff: 0 }) === 'unchecked');
assert('semáforo: cero unidades sin contar diferencias → sin controlar', tier({ unitsTotal: 0, unitsWithDiff: null }) === 'unchecked');
assert('semáforo: cero unidades con piso amarillo declarado → manda el control', tier({ unitsTotal: 0, unitsWithDiff: 0, semaforoFloor: 'warn' }) === 'warn');
assert('semáforo: sin unidad declarada sigue neutro', tier({ unitsTotal: null, unitsWithDiff: null }) === 'info');
assert('semáforo: comparó y cierra → verde', tier({ unitsTotal: 10, unitsWithDiff: 0, ...coverageFlags({ compared: 10 }) }) === 'ok');
assert('semáforo: comparó una parte y cierra → amarillo', tier({ unitsTotal: 10, unitsWithDiff: 0, ...coverageFlags({ compared: 9, uncompared: 1 }) }) === 'warn');
assert('semáforo: comparó una parte y hay muchas diferencias → el piso no tapa el rojo',
  tier({ unitsTotal: 10, unitsWithDiff: 5, ...coverageFlags({ compared: 9, uncompared: 1 }) }) === 'error');
assert('semáforo: no comparó nada → sin controlar aunque el status sea error',
  semaforoTierOf({ status: 'error', unitsTotal: 5, unitsWithDiff: 5, ...coverageFlags({ compared: 0, uncompared: 5 }) }, 2) === 'unchecked');

// ── 2. Las corridas de cada control ──────────────────────────────────────────
// Cada caso sale de dos listas de unidades: las del primer archivo (`a`) y las del segundo (`b`). El importe de una
// unidad depende sólo de su número, así que la que está en los dos lados coincide siempre.

const LISTAS = {
  sano:          { a: [1, 2, 3], b: [1, 2, 3] },
  sinComun:      { a: [1, 2, 3], b: [11, 12, 13] },
  unoDeCadaLado: { a: [1, 2, 3, 4], b: [1, 2, 3, 5] },
  soloEnA:       { a: [1, 2, 3, 4], b: [1, 2, 3] },
  soloEnB:       { a: [1, 2, 3], b: [1, 2, 3, 5] },
};
const importe = (n) => n * 1000;
const NOMBRES = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'ERVITI WALTER'];
const nombre = (n) => NOMBRES[n % 3];

const correr = (id, primary, tab, mapping) => CONTROL_REGISTRY[id].run(primary, tab, { period: '2026-11', ...mapping });

const CASOS = {
  brutos: ({ a, b }) => correr('brutos',
    a.map(n => ({ L: `${n}`, X: importe(n), Y: 0 })), b.map(n => ({ L: `${n}`, X: importe(n), Y: 0 })),
    { brutos: { legajoColumn: 'L', salBaseColumn: 'X', aCuFutAumenColumn: 'Y' },
      tab: { empleadoColumn: 'L', tabSalBaseColumn: 'X', tabACuFutAumenColumn: 'Y' } }),

  gs_pers: ({ a, b }) => correr('gs_pers',
    a.map(n => ({ L: `${n}`, X: importe(n), Y: 0 })), b.map(n => ({ L: `${n}`, X: importe(n), Y: 0 })),
    { gs_pers: { legajoColumn: 'L', gtosPersonalesColumn: 'X', dtoCocheraColumn: 'Y' },
      tab: { empleadoColumn: 'L', tabGtosPersonalesColumn: 'X', tabDtoCocheraColumn: 'Y' } }),

  nr: ({ a, b }) => correr('nr',
    a.map(n => ({ L: `${n}`, X: importe(n) })), b.map(n => ({ L: `${n}`, X: importe(n) })),
    // Los demás conceptos van declarados ausentes, como los exige el Paso 2: sin asignar serían "sin comparar".
    { nr: { ...omitidosNr('nrKey'), legajoColumn: 'L', asigPasColumn: 'X' },
      tab: { ...omitidosNr('tabKey'), empleadoColumn: 'L', tabAsigPasColumn: 'X' } }),

  cat_x_empleados: ({ a, b }) => correr('cat_x_empleados',
    a.map(n => ({ L: `${n}`, A: nombre(n).split(' ')[0], N: nombre(n).split(' ')[1], P: 'CAJERO', C: '100', D: 'VENTAS' })),
    b.map(n => ({ L: `${n}`, NOM: nombre(n), P: 'CAJERO', C: '100', D: 'VENTAS' })),
    { cat: { idEmpColumn: 'L', apellidoColumn: 'A', nombreColumn: 'N', puestoColumn: 'P', centroCostoColumn: 'C', departamentoColumn: 'D' },
      tab: { empleadoColumn: 'L', apellidoNombreColumn: 'NOM', puestoColumn: 'P', ccColumn: 'C', deptoColumn: 'D' } }),

  rend_vs_tabu: ({ a, b }) => correr('rend_vs_tabu', rendimiento(a),
    b.map(n => ({ Legajo: `${n}`, IDCC: codigoCc(n), CCN: `CENTRO ${n}`, '1003-SUELDO': importe(n) })),
    { rend: REND, tab: { empleadoColumn: 'Legajo', idCCColumn: 'IDCC', ccColumn: 'CCN' } }),

  rend_vs_asiento: ({ a, b }) => correr('rend_vs_asiento', rendimiento(a), [],
    { rend: REND, contaRows: b.map(n => ({ id_empleado: `${n}`, id_centro_costo: codigoCc(n), cc_nombre: `CENTRO ${n}`,
      cuenta_contab: '5208001', id_concepto: '1003', debe: importe(n), haber: 0 })) }),

  rend_x_ee: ({ a, b }) => correr('rend_x_ee',
    a.map(n => ({ L: `${n}`, CT: importe(n) })),
    b.map(n => ({ Legajo: `${n}`, Nom: nombre(n), '1003-SUELDO': importe(n) })),
    { costoTotal: { legajoColumn: 'L', costoTotalColumn: 'CT' }, tab: { empleadoColumn: 'Legajo', apellidoNombreColumn: 'Nom' } }),

  // El neto teórico se compara contra el liquidado del mismo Tabulado: la unidad que falta es el legajo sin neto. La
  // escala, que es el otro archivo, sólo verifica el básico: tiene su propio caso más abajo.
  control_netos: ({ a, b }) => correr('control_netos', escala(a), a.map(n => reciboNeto(n, b.includes(n) ? netoTeorico() : null)), CONFIG_NETOS),

  pop_variaciones: ({ a, b }) => correr('pop_variaciones', a.map(n => quincena(n, 1)), [], {
    legajoKeyMode: 'sin_ceros', tab_actRows: a.map(n => quincena(n, 2)), variacMeta: {},
    variacRows: b.map(n => ({ legajo: `${n}`, apellido_nombre: nombre(n), vh_anterior: 1000, vh_actual: 1000, mod: 'N',
      variacion: 0, pct_variacion: 0, mod_cbu: 'N', alta: 'N', baja: 'N', neto: importe(n) })) }),

  novedades_liquidacion: ({ a, b }) => {
    const novedades = a.map(n => ({ legajo: `${n}`, codigo: '1100', cantidad: 5, importe: importe(n) / 5, unidadDeclarada: 'cantidad_e_importe' }));
    const liquidado = b.map(n => ({ esTotalGeneral: false, legajo: `${n}`, apellido_nombre: nombre(n), liquidacion: 'Mensual', cant_1100: 5, imp_1100: importe(n) }));
    return correr('novedades_liquidacion', novedades, [], {
      novLiqConfig: DEFAULT_NOV_LIQ_CONFIG(), importador: {}, importadorRows: novedades, importadorMeta: {},
      tabAxton: {}, tabAxtonRows: liquidado, tabAxtonMeta: { cantidadesDisponibles: true,
        conceptos: [{ codigo: '1100', codigoBase: '1100', nombre: 'Horas', keyCant: 'cant_1100', keyImp: 'imp_1100' }] },
    });
  },

  // El neto se compara contra el que informa el mismo Tabulado: la unidad que falta es el empleado sin ese dato.
  gtn_gsma: ({ a, b }) => {
    const filas = a.map(n => ({ legajo: `${n}`, apellido_nombre: EMPLEADOS_GTN[n - 1], imp_1000: 1000 * n, imp_605110: 110 * n,
      ...(b.includes(n) ? { imp_605203: 890 * n } : {}) }));
    const conceptos = ['1000', '605110', '605203'].map((codigo, i) => ({ codigo, codigoBase: codigo, duplicado: false,
      nombre: `Concepto ${codigo}`, label: `${codigo} - Concepto`, letra: `X${i}`, keyCant: `cant_${codigo}`, keyImp: `imp_${codigo}` }));
    const totalGeneral = Object.fromEntries(conceptos.map(c => [c.keyImp, filas.reduce((s, f) => s + (f[c.keyImp] ?? 0), 0)]));
    return correr('gtn_gsma', filas, [], {
      tabAxtonMeta: { conceptos, totalGeneral, periodo: '2026-11', columnasSinClasificar: [] },
      gtnPrevRows: EMPLEADOS_GTN.map((nom, i) => ({ fila: 9 + i, employeeNumber: 4011 + i, nombre: nom, costCentre: 'CC-1',
        locationCode: 'AR-BA', usdAnual: 1000, usdValor: null, usdOrigen: 'formula' })),
      gtnPrevMeta: { periodo: '2026-10', origen: 'meta4', avisos: [] }, gtnConfig: DEFAULT_GTN_GSMA_CONFIG(), gtnTipoCambio: 1000 });
  },
};

// El GTN se genera igual aunque no se haya podido comprobar ningún neto: queda en amarillo (D-107), no «Sin controlar».
const SIN_COMUN_AMARILLO = new Set(['gtn_gsma']);

// En estos el dato que se compara viene en el mismo archivo: no existe la unidad que está sólo en el segundo lado.
const SIN_SEGUNDO_LADO = new Set(['control_netos', 'gtn_gsma']);

/** Controles que no cruzan dos archivos unidad por unidad, y por qué quedan afuera. */
const NO_CRUZAN = {
  brutos_reporte:         'arma el reporte desde el Tabulado solo',
  gs_pers_reporte:        'arma el reporte desde el Tabulado solo',
  nr_reporte:             'arma el reporte desde el Tabulado solo',
  neteo_asiento_marval:   'arma el asiento desde un archivo solo',
  agrupadores:            'necesita agrupadores guardados en la base; su cruce está en agrupadoresControl.test.js',
  acreditaciones_reporte: 'arma el reporte desde un archivo solo',
  acumuladores_ganancias: 'arma el archivo desde los acumuladores',
  novedades_importador:   'arma el importador desde la planilla del cliente',
  variaciones_sueldos:    'compara dos meses: el que está en uno solo es un alta o una baja, no un faltante',
  variaciones_conceptos:  'compara dos meses: el que está en uno solo es un alta o una baja, no un faltante',
  finadiet_asiento:       'controla que cuadre el asiento de un archivo solo',
  conta_desglosada:       'controla que cuadre el asiento de un archivo solo',
  piano_asiento:          'controla que cuadre el asiento de un archivo solo',
  saldo_vacaciones:       'arma el reporte',
  planilla_perfumistas:   'arma la planilla desde el Tabulado solo',
  reporte_oxbow:          'compara contra tres totales de la preli, no unidad por unidad',
};

// ── Lo que necesitan los casos ───────────────────────────────────────────────

const REND = { ccCodeColumn: 'CC', ccNameColumn: 'N', precioColumn: 'P', estimuloColumn: 'E', retirosColumn: 'R',
  cargasColumn: 'C', provMesColumn: 'PM', provCcssColumn: 'PC', falColumn: 'F' };
/** Lejos de los códigos chicos: el 1, el 3… de la Contabilidad de Meta4 ya tienen un área asignada en el control. */
const codigoCc = (n) => `${900 + n}`;
function rendimiento(ccs) {
  return ccs.map(n => ({ CC: codigoCc(n), N: `CENTRO ${n}`, P: importe(n), E: 0, R: 0, C: 0, PM: 0, PC: 0, F: 0 }));
}

const omitidosNr = (lado) => Object.fromEntries(NR_CONCEPTS.map(c => [c[lado], OMITIDO]));

const CONFIG_NETOS = { tab: { empleadoColumn: 'ID_EMPLEADO', apellidoNombreColumn: 'NOM' },
  netosConfig: { noRemuAcuerdo: 120000, topeBaseImponible: null, tolerancia: 1 } };
function reciboNeto(n, neto) {
  return { ID_EMPLEADO: `${n}`, NOM: nombre(n), CATEGORIA: `Categoria ${n}`, OBRA_SOCIAL: '3009', '1003-SUELDO': 1000000,
    '1017-A_CTA_FUT_AUMEN': 200000, '1050-ANIOS_ANTI': 10, '3513-COMP_ANTIGUEDAD': 120000, '1011-PRESENTISMO': 109956,
    '4567-INCRE_ADO_ABR26_NO': 100000, '4569-RECOM_ADO_ABR26_NO': 20000, '4615-ANT_ADO_NOS_ADIC': 12000,
    '4613-PRES_ADO_NOS_ADIC': 10995.6, NETO: neto };
}
function escala(ns) {
  return ns.map(n => ({ codCategoria: n, categoria: `Categoria ${n}`, categoriaKey: categoriaKey(`Categoria ${n}`), basicos: { 'Basico mayo': 1000000 } }));
}
/** El neto que el propio control espera para ese recibo: acá se prueba el color, no la cuenta (eso es controlNetosControl.test.js). */
function netoTeorico() {
  return correr('control_netos', escala([1]), [reciboNeto(1, 0)], CONFIG_NETOS).rows[0].netoEsperado;
}

function quincena(n, q) {
  return { esTotalGeneral: false, legajo: `${n}`, apellido_nombre: nombre(n), cuil: null, ingreso: '2015-09-01', egreso: null, cbu: 'X',
    banco: 'B', centro_costo: 'C', liquidacion: q === 1 ? '1er Quincena Julio 2026 (1era Quincena 07-2026) - (v)' : '2da Quincena Julio 2026 (2da Quincena 07-2026) - (v)',
    cant_1010: 100, imp_1010: 100000, neto_cant: null, neto_imp: importe(n) };
}

const EMPLEADOS_GTN = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'ERVITI WALTER', 'CVITANICH DARIO'];

// ── 3. Las tres corridas de cada control ─────────────────────────────────────

const enElRegistry = Object.values(CONTROL_REGISTRY).filter(c => !c.paquete).map(c => c.id);
assert('cada control del registry está probado acá o dice por qué no',
  enElRegistry.every(id => CASOS[id] || NO_CRUZAN[id]), enElRegistry.filter(id => !CASOS[id] && !NO_CRUZAN[id]));
assert('y no queda ninguno que ya no exista', [...Object.keys(CASOS), ...Object.keys(NO_CRUZAN)].every(id => enElRegistry.includes(id)),
  [...Object.keys(CASOS), ...Object.keys(NO_CRUZAN)].filter(id => !enElRegistry.includes(id)));

/**
 * Un titular que afirma que no quedó nada por mirar: «todos coinciden», «los 3 legajos cierran», «sin diferencias». Hablar
 * sólo de «los comparados» no lo afirma, y «no todos coinciden» tampoco.
 */
const diceQueTodoCierra = (t) => String(t).split(/[.·;]/).some(frase => !/\bno tod[oa]s\b|\bcomparad[oa]s\b/i.test(frase)
  && (/\b(tod[oa]s|l[oa]s \d+)\b.*\b(coincid|cierra|sin diferencia)/i.test(frase) || /^\s*sin diferencias\b/i.test(frase)));
assert('el chequeo del titular distingue el que afirma de más', ['Todos los legajos coinciden', 'Los 3 legajos cierran', 'Sin diferencias'].every(diceQueTodoCierra)
  && !['No todos coinciden', 'Los 3 netos comparados cierran', 'Ningún legajo coincide'].some(diceQueTodoCierra));

for (const [id, armar] of Object.entries(CASOS)) {
  const ver = (caso) => {
    const r = armar(LISTAS[caso]);
    const s = CONTROL_REGISTRY[id].summarize(r);
    return { tier: semaforoTierOf(s, 2), titular: s.headline, unidades: `${s.unitsWithDiff}/${s.unitsTotal}`, error: r.error };
  };
  const sano = ver('sano');
  assert(`${id}: todo igual en los dos lados → verde`, sano.tier === 'ok', sano);

  const sinComun = ver('sinComun');
  const esperado = SIN_COMUN_AMARILLO.has(id) ? 'warn' : 'unchecked';
  assert(`${id}: sin ninguna unidad en común → ${esperado === 'warn' ? 'amarillo' : '«Sin controlar»'}, nunca verde`, sinComun.tier === esperado, sinComun);
  assert(`${id}: … y el titular no dice que todo coincide`, !diceQueTodoCierra(sinComun.titular), sinComun);

  const DE_UN_LADO = { unoDeCadaLado: 'una unidad sólo de cada lado', soloEnA: 'una unidad sólo en el primer archivo',
    ...(SIN_SEGUNDO_LADO.has(id) ? {} : { soloEnB: 'una unidad sólo en el segundo archivo' }) };
  for (const [caso, texto] of Object.entries(DE_UN_LADO)) {
    const uno = ver(caso);
    assert(`${id}: ${texto} → no sale verde`, !['ok', 'info', 'unchecked'].includes(uno.tier), uno);
    assert(`${id}: … y el titular no dice que todo coincide`, !diceQueTodoCierra(uno.titular), uno);
    const r = armar(LISTAS[caso]);
    const problema = motivosNoCoinciden(id, r, CONTROL_REGISTRY[id].summarize(r));
    assert(`${id}: … y «Por qué hay diferencias» cuenta a la que falta`, problema === null, problema);
  }
}

// Control de Netos: los netos cierran, pero ninguna categoría está en la escala y el básico quedó sin verificar.
{
  const s = CONTROL_REGISTRY.control_netos.summarize(correr('control_netos', escala([11]), [1, 2, 3].map(n => reciboNeto(n, netoTeorico())), CONFIG_NETOS));
  assert('control_netos: ninguna categoría está en la escala → no sale verde', !['ok', 'info'].includes(semaforoTierOf(s, 2)), s.headline);
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
