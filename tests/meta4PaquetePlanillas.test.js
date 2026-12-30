// meta4PaquetePlanillas.test.js — Controles 10 (planilla de novedades del
// cliente contra lo cargado en Meta4) y 12 cliente (ausencias de la planilla).
// Un caso por formato de planilla (largo, ancho, varias hojas con SI/NO/X, sin
// códigos con cuentas) y uno por regla del script (`correr_entregables_v3.py`).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaquetePlanillas.test.js
//
// Datos inventados: legajos 1 a 99, empresas A y B, importes redondos, nombres
// de jugadores de Banfield. Lo que se reproduce es la FORMA de cada planilla.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;
globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { armarPaquete: _armarPaquete } = await import('./js/controls/meta4Paquete.js');
const {
  calcularPlanilla10: _calcularPlanilla10, calcularPlanilla12: _calcularPlanilla12, leerPlanillas, mesDeTexto, resolverCriterios, criterioValido, clientesConFormato,
  NECESIDADES_PLANILLAS, TITULOS_PLANILLAS, PARAMETROS_PLANILLAS, COLUMNAS_PLANILLAS, ARCHIVOS_PLANILLAS,
} = await import('./js/controls/meta4PaquetePlanillas.js');
const { FORMATOS_PLANILLAS } = await import('./js/controls/meta4PlanillasFormatos.js');
const { PARAM_DEFS } = await import('./js/controls/meta4Parametros.js');
const { PAQUETE_TABLAS } = await import('./js/parsers/meta4PaqueteParser.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

// Cada corrida que arma este test pasa por la regla de `legajosAlerta` (tests/helpers/legajosAlerta.js).
const { legajosAlertaIncoherente, corridasRevisadas } = await import('./tests/helpers/legajosAlerta.js');
const { vigilar, sinDeclarar } = await import('./tests/helpers/tablasLeidas.js');
const armarPaquete = (...a) => vigilar(_armarPaquete(...a));
const revisarLegajos = (corrida) => {
  const { res: r, tablas } = sinDeclarar(corrida);
  if (tablas.length) assert(`${r.controlId} declara todas las tablas que lee`, false, tablas);
  const problema = legajosAlertaIncoherente(r);
  if (problema) assert(`legajosAlerta de ${r?.controlId || 'un control'} coincide con sus alertas`, false, problema);
  return r;
};
const calcularPlanilla10 = (...a) => revisarLegajos(() => _calcularPlanilla10(...a));
const calcularPlanilla12 = (...a) => revisarLegajos(() => _calcularPlanilla12(...a));

// ── Armado de libros y de paquetes ───────────────────────────────────────────

/** Coloca valores en celdas sueltas ('C76': 'Legajo') y devuelve la hoja. */
function hoja(celdas) {
  const ws = {};
  let maxR = 0, maxC = 0;
  for (const [dir, v] of Object.entries(celdas)) {
    const { r, c } = XLSX.utils.decode_cell(dir);
    // una fecha se escribe como la guarda Excel: número de serie con formato de fecha
    ws[dir] = v instanceof Date ? { t: 'n', v: v.getTime() / 86400000 + 25569, z: 'dd/mm/yyyy' } : typeof v === 'number' ? { t: 'n', v } : { t: 's', v: String(v) };
    maxR = Math.max(maxR, r); maxC = Math.max(maxC, c);
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
  return ws;
}
/** Filas enteras desde una fila dada: tabla('B', 2, [['Legajo', 'Nombre'], [1, 'X']]) → { B2: 'Legajo', C2: 'Nombre', B3: 1, C3: 'X' }. */
function tabla(colInicial, filaInicial, filas) {
  const c0 = XLSX.utils.decode_col(colInicial), out = {};
  filas.forEach((fila, i) => fila.forEach((v, k) => {
    if (v !== null && v !== undefined && v !== '') out[`${XLSX.utils.encode_col(c0 + k)}${filaInicial + i}`] = v;
  }));
  return out;
}
function libro(nombre, hojas, extra = {}) {
  const wb = XLSX.utils.book_new();
  for (const [n, celdas] of Object.entries(hojas)) XLSX.utils.book_append_sheet(wb, hoja(celdas), n);
  return { nombre, bytes: new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), ...extra };
}
const dia = (a, m, d, hora = 0) => new Date(Date.UTC(a, m - 1, d, hora));

const CONCEPTOS = [
  { ID_CONCEPTO: '311', NOMBRE_LARGO: 'ASISTENCIA PERFECTA', N_ACUMULADO: '' },
  { ID_CONCEPTO: '430', NOMBRE_LARGO: 'DIAS DE EXAMEN', N_ACUMULADO: '' },
  { ID_CONCEPTO: '1010', NOMBRE_LARGO: 'HORAS NORMALES', N_ACUMULADO: '' },
  { ID_CONCEPTO: '1091', NOMBRE_LARGO: 'FRANCO COMPENSATORIO', N_ACUMULADO: '' },
  { ID_CONCEPTO: '1500', NOMBRE_LARGO: 'IMPORTE BONO', N_ACUMULADO: '' },
  { ID_CONCEPTO: '3119', NOMBRE_LARGO: 'PRECIO BONO ESPECIAL', N_ACUMULADO: '' },
  { ID_CONCEPTO: '3550', NOMBRE_LARGO: 'UNIDADES VACACIONES PARA PAGO', N_ACUMULADO: '' },
  { ID_CONCEPTO: '4400', NOMBRE_LARGO: 'DIAS DE ENFERMEDAD', N_ACUMULADO: '' },
  { ID_CONCEPTO: '4450', NOMBRE_LARGO: 'NUMERO DE DIAS FERIADOS', N_ACUMULADO: '' },
  { ID_CONCEPTO: '9999', NOMBRE_LARGO: 'OTRA FUENTE', N_ACUMULADO: '' },
];
const inc = (leg, idc, valor, ini = '2026-11-01', fin = '2026-11-30') =>
  ({ ID_EMPLEADO: String(leg), ID_CONCEPTO: String(idc), FEC_INICIO: `${ini} 00:00:00`, FEC_FIN: fin ? `${fin} 00:00:00` : '', VALOR: String(valor) });
const fase = (leg, baja = '') => ({ ID_EMPLEADO: String(leg), FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: baja ? `${baja} 00:00:00` : '' });
const histEmp = (leg, empresa) => ({ ID_EMPLEADO: String(leg), FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: empresa });
const paquete = (tablas, opts = {}) => armarPaquete({ conceptos: CONCEPTOS, ...tablas }, opts);
const de = (r, leg, idc) => r.filas.filter(f => f.legajo === String(leg) && (idc === undefined || f.idc === idc));
const P = '2026-11';

// ── Declaraciones: lo que el orquestador engancha ────────────────────────────

{
  const ids = ['m4p_planilla_novedades', 'm4p_planilla_ausencias'];
  assert('necesidades: dos controles, con la forma de NECESIDADES y la planilla como archivo del período',
    ids.every(id => { const n = NECESIDADES_PLANILLAS[id]; return n && n.tablas.includes('val_incidencia') && n.meses === 0 && Array.isArray(n.anclas) && Array.isArray(n.opcionales) && Array.isArray(n.pide) && n.archivos.join() === 'planilla'; }));
  assert('necesidades: cada opcional dice qué no mira sin ella', ids.every(id => NECESIDADES_PLANILLAS[id].opcionales.every(o => o.tabla && o.sinElla && typeof o.falta === 'function')));
  assert('títulos, columnas y el texto del archivo para el analista', ids.every(id => TITULOS_PLANILLAS[id] && typeof COLUMNAS_PLANILLAS[id] === 'function') && ARCHIVOS_PLANILLAS.planilla.label && ARCHIVOS_PLANILLAS.planilla.ayuda);
  const cols = COLUMNAS_PLANILLAS.m4p_planilla_novedades({ legajo: { key: 'legajo' }, obs: { key: 'obs' }, sug: { key: 'sugerencia' } });
  assert('columnas: legajo primero, observación y sugerencia al final, y lo que viene de un Excel ajeno se escapa',
    cols[0].key === 'legajo' && cols.at(-1).key === 'sugerencia' && cols.find(c => c.key === 'origen').cell({ origen: '<b>' }) === '&lt;b&gt;');
  const nombres = Object.keys(PARAMETROS_PLANILLAS);
  assert('parámetros: los seis criterios, con la forma de PARAM_DEFS',
    nombres.length === 6 && nombres.every(k => { const d = PARAMETROS_PLANILLAS[k]; return 'default' in d && d.tipo && d.label && d.ayuda && d.controles.length && typeof d.aRevisar === 'boolean'; }));
  // Respuestas de Guille del 05/12/2026 (leer debajo del total) y del 07/12/2026 (vacaciones, fechas, ausencias
  // sólo en el 12, lo que no es ausencia): quedaron confirmados. Sólo el valor general de las versiones sigue a revisar.
  assert('parámetros: los confirmados por Guille ya no están "a revisar"; el valor general de las versiones sí',
    nombres.filter(k => k !== 'planilla_versiones').every(k => PARAMETROS_PLANILLAS[k].aRevisar === false)
    && PARAMETROS_PLANILLAS.planilla_versiones.aRevisar === true);
  assert('parámetros: lo que lee el analista no lleva notas internas (quién lo decidió, cuándo)',
    Object.values(PARAM_DEFS).every(d => !/guille|a revisar|\d{2}\/\d{2}\/\d{4}/i.test(`${d.label} ${d.ayuda}`)));
  assert('parámetros: los valores por defecto del 07/12/2026 (las vacaciones cuentan como ausencia, las fechas no se comparan, las ausencias sólo en el 12)',
    PARAMETROS_PLANILLAS.planilla_ausencias_incluyen_vacaciones.default === true && PARAMETROS_PLANILLAS.planilla_comparar_fechas_ausencia.default === false
    && PARAMETROS_PLANILLAS.planilla_ausencias_en_planilla_novedades.default === false && PARAMETROS_PLANILLAS.planilla_ausencias_en_planilla_novedades.tipo === 'bool'
    && criterioValido('ausencias_en_planilla_novedades', true) && !criterioValido('ausencias_en_planilla_novedades', 'si'));
  assert('parámetros: ninguno pisa un parámetro que ya existe', nombres.every(k => !PARAM_DEFS[k] || PARAM_DEFS[k].criterio === PARAMETROS_PLANILLAS[k].criterio));
  assert('parámetros: el valor por defecto es el general del archivo de formatos',
    nombres.every(k => JSON.stringify(PARAMETROS_PLANILLAS[k].default) === JSON.stringify(FORMATOS_PLANILLAS.criterios_generales[PARAMETROS_PLANILLAS[k].criterio])));
  assert('parámetros: un valor con otra forma no vale', !criterioValido('versiones', 'la_primera') && !criterioValido('no_son_ausencia', ['1091']) && !criterioValido('leer_debajo_del_total', 'si')
    && criterioValido('versiones', 'la_ultima_reemplaza') && criterioValido('no_son_ausencia', [1091]));
  assert('formatos: los cinco clientes del script', clientesConFormato().join() === 'CAMPARI,COPETRO,FINADIET,GSMA,PIANO');
  const crudo = JSON.stringify(FORMATOS_PLANILLAS);
  assert('formatos: no traen nada con forma de CUIL, CBU ni casilla de correo', !/\b\d{2}-?\d{8}-?\d\b/.test(crudo) && !/\d{22}/.test(crudo) && !/@[a-z]/i.test(crudo));
  assert('formatos: cada mapeo hecho a mano dice cómo se dedujo',
    clientesConFormato().every(c => FORMATOS_PLANILLAS[c].formatos.every(f => f.hojas.every(h => Object.values(h.columnas || {}).every(m => m.como_se_dedujo)))));
}

// ── El mes que la planilla dice de sí misma ──────────────────────────────────

{
  assert('mes: con nombre y año', JSON.stringify(mesDeTexto('HORAS DEL MES Noviembre 2026 (16/10/2026 AL 15/11/2026)')) === '[[2026,11]]');
  assert('mes: una abreviatura sólo vale con el año pegado', JSON.stringify(mesDeTexto('Nov26')) === '[[2026,11]]' && mesDeTexto('set de datos').length === 0);
  assert('mes: en números con su año', JSON.stringify(mesDeTexto('Proceso: 2026_11_M')) === '[[2026,11]]' && JSON.stringify(mesDeTexto('11-2026')) === '[[2026,11]]');
  assert('mes: el nombre solo no dice el año', JSON.stringify(mesDeTexto('NOVIEMBRE')) === '[[null,11]]');
  assert('mes: de una fecha de Excel', JSON.stringify(mesDeTexto(dia(2026, 11, 1))) === '[[2026,11]]');
}

// ── Formato LARGO (una fila por novedad, con código): FINADIET ───────────────

const LARGO_FIJO = {
  A2: 'Mes de liquidación:', B2: dia(2026, 11, 1),
  A4: 'ID Conceptos', A5: 430, A6: 1500, A7: 3550,
  C76: 'Legajo', H76: 'Código de concepto', K76: 'Valor', M76: 'Fecha de imputación',
};
const largo = (nombre, novedades, fijo = LARGO_FIJO, extra) => libro(nombre, { Novedades: {
  ...fijo, ...Object.fromEntries(novedades.flatMap(([leg, idc, valor, fecha], i) => {
    const f = 77 + i;
    return [[`C${f}`, leg], [`H${f}`, idc], [`K${f}`, valor], ...(fecha ? [[`M${f}`, fecha]] : [])];
  })) } }, extra);

{
  const tablas = {
    val_incidencia: [
      inc(1, 1500, '100.0000'),
      inc(1, 430, '5.0000'),
      inc(3, 1500, '70.0000'),                       // cargado y no está en la planilla (concepto cubierto)
      inc(3, 9999, '15.0000'),                       // concepto que la planilla no cubre: es de otra fuente
      inc(4, 1500, '90.0000'),
      inc(5, 1500, '40.0000', '2026-10-01', '2026-10-31'),
      inc(6, 1500, '60.0000'),
      inc(7, 1500, '0.0000'),                        // cargado en cero sin planilla: no se marca
      inc(8, 1500, 'x'),                             // valor ilegible: no es cero
      inc(9, 1500, '10.0000', '2026-12-01', '2026-12-31'),   // vigencia fuera del mes
    ],
    fases_alta: [1, 3, 4, 5, 6, 7, 8, 9].map(l => fase(l)).concat([fase(2, '2026-10-20')]),
  };
  const v1 = largo('Plantilla Novedades Incidencia V1.xlsx', [
    [1, 1500, 100],
    [1, 430, 2], [1, 430, 3],                        // dos filas del mismo legajo y concepto: se SUMAN
    [2, 1500, 50],
    [4, 1500, 80],
    [5, 1500, 40, dia(2026, 10, 15, 22)],            // fecha de imputación de otro mes (con hora: el día no se corre)
    ['0006', 1500, 60],                              // el legajo con ceros a la izquierda es el mismo
    [99, 1500, 10],                                  // no está en Meta4
  ]);
  const p = paquete(tablas);
  const r = calcularPlanilla10(p, P, { clientCode: 'FINADIET', notas: ['nota de contexto'] }, [v1]);
  assert('largo: corre y devuelve la forma de los controles del paquete', !r.error && r.controlId === 'm4p_planilla_novedades' && r.period === P && Array.isArray(r.filas) && Array.isArray(r.notas) && Array.isArray(r.parametrosCliente) && Array.isArray(r.fichas), r.error);
  {
    const { calcularNovedades } = await import('./js/controls/meta4PaqueteEntregables.js');
    const { recorridoDeNovedades } = await import('./js/controls/vistasPropias.js');
    const c = r.conteos, rec = recorridoDeNovedades(r.controlId, new Map([[r.controlId, r], ['m4p_novedades', calcularNovedades(p, P)]]));
    assert('el recorrido cuenta lo mismo que el control: pedidas = iguales, con otro valor y sin cargar; las que faltan cargar son las del control',
      rec.pasos[0].n === c.iguales + c.otroValor + c.noCargados - c.noCargadosBaja && rec.pasos[0].n - rec.pasos[1].n === c.noCargados - c.noCargadosBaja && rec.pasos[2].n <= rec.pasos[1].n
      && rec.grupos.find(g => g.que === 'Cargadas que nadie pidió')?.casos.length === c.sinPlanilla, { pasos: rec.pasos, c });
  }
  assert('largo: las notas de contexto que llegan se conservan', r.notas.includes('nota de contexto'));
  assert('largo: igual a lo cargado no es alerta', de(r, 1, 1500).length === 1 && !de(r, 1, 1500)[0].alerta && de(r, 1, 1500)[0].diferencia === 0);
  // Guille, 07/12/2026: las ausencias de la planilla se comparan sólo en el 12. El 10 no las cruza ni las cuenta como "cargado sin planilla".
  assert('largo: el 10 no cruza las ausencias de la planilla (430): las cuenta aparte y lo dice en la nota y en el resumen',
    de(r, 1, 430).length === 0 && r.conteos.ausenciasAparte === 2 && r.conteos.cargadosAparte === 1 && r.conteos.novedades === 6
    && r.notas.some(n => /^2 ausencias de la planilla se controlan en el control de ausencias de la planilla, no acá: .*vacaciones incluidas.*confirmado por Guille el 07\/12\/2026.*1 novedad cargada de esos conceptos sin fila acá.*430 DIAS DE EXAMEN/.test(n))
    && /; 2 ausencias de la planilla se controlan en el control de ausencias de la planilla\.$/.test(r.notas.find(n => /novedades de la planilla \(1 archivo\)/.test(n))), r.notas);
  const rDos = calcularPlanilla10(p, P, { clientCode: 'FINADIET', params: { planilla_ausencias_en_planilla_novedades: true } }, [v1]);
  assert('largo: con el parámetro en sí (lo cargó el analista) el 10 vuelve a cruzar las ausencias, y dos filas del mismo legajo y concepto se suman (2 + 3 contra 5)',
    de(rDos, 1, 430)[0]?.planilla === 5 && !de(rDos, 1, 430)[0].alerta && rDos.conteos.ausenciasAparte === 0 && rDos.conteos.pares === 6
    && rDos.notas.some(n => /una misma diferencia de ausencias sale en los dos/.test(n)) && rDos.parametrosCliente.some(x => x.nombre === 'planilla_ausencias_en_planilla_novedades' && x.valor === true), de(rDos, 1, 430));
  assert('largo: en la planilla y no cargado, de un legajo que ya era baja antes del mes: se controla igual y sale explicado como "no aplica"',
    de(r, 2, 1500)[0]?.alerta && /^En la planilla y no cargado: no aplica/.test(de(r, 2, 1500)[0].caso) && de(r, 2, 1500)[0].cargado === null && de(r, 2, 1500)[0].planilla === 50
    && de(r, 2, 1500)[0].sugerencia === 'explicado' && /No aplica a esta liquidación: el legajo es baja del 20\/10\/2026\./.test(de(r, 2, 1500)[0].obs), de(r, 2));
  assert('largo: cargado sin estar en la planilla (sólo en conceptos que la planilla cubre)', de(r, 3, 1500)[0]?.caso === 'Cargado sin estar en la planilla' && de(r, 3, 1500)[0].planilla === null && de(r, 3, 9999).length === 0, de(r, 3));
  assert('largo: lo cargado en un concepto que la planilla no cubre va a la nota, no a los hallazgos', r.notas.some(n => /9999 OTRA FUENTE \(1\)/.test(n)));
  assert('largo: cargado con otro valor, con la diferencia', de(r, 4, 1500)[0]?.alerta && de(r, 4, 1500)[0].planilla === 80 && de(r, 4, 1500)[0].cargado === 90 && de(r, 4, 1500)[0].diferencia === 10);
  assert('largo: la novedad con fecha de otro mes se busca en ese mes y no entra en la suma de éste', de(r, 5).length === 0 && r.conteos.otroMes === 1 && r.notas.some(n => /otro mes.*\(1 encontradas\)/.test(n)), de(r, 5));
  assert('largo: "0006" y "6" son el mismo legajo', de(r, 6, 1500).length === 1 && !de(r, 6, 1500)[0].alerta);
  assert('largo: un legajo de la planilla que no está en Meta4 sale como hallazgo, no se saltea', de(r, 99)[0]?.caso === 'Legajo que no está en Meta4' && de(r, 99)[0].alerta);
  assert('largo: cargado en cero sin planilla no se marca; el valor ilegible no se toma como cero y se dice', de(r, 7).length === 0 && de(r, 8).length === 0 && r.notas.some(n => /1 fila de val_incidencia con el concepto o el valor ilegible/.test(n)));
  assert('largo: lo cargado con vigencia fuera del mes no cuenta', de(r, 9).length === 0);
  assert('largo: la unidad es el legajo (evaluados y alertas son legajos distintos)', r.conteos.evaluados === 7 && r.conteos.alertas === 4 && r.sinComparables === false, r.conteos);
  assert('largo: el resumen cuenta pares, iguales, no cargados, otro valor y cargados sin planilla',
    r.conteos.pares === 5 && r.conteos.iguales === 2 && r.conteos.noCargados === 1 && r.conteos.otroValor === 1 && r.conteos.sinPlanilla === 1 && r.conteos.desconocidos === 1, r.conteos);
  assert('largo: el mes de la planilla coincide con la corrida y lo dice la nota', r.notas.some(n => /mes de la planilla: noviembre de 2026/.test(n)) && r.conteos.avisosLectura === 0);
  assert('largo: la planilla de bajas que no se lee queda dicha', r.notas.some(n => /\[FALTA: la planilla de bajas/.test(n)));
  assert('largo: el criterio de versiones sale como específico del cliente y, confirmado por Guille, ya no está a revisar',
    r.parametrosCliente.some(x => x.nombre === 'planilla_versiones' && x.valor === 'la_ultima_reemplaza' && x.aRevisar === false && /confirmado por Guille/.test(x.origen) && !/a revisar/.test(x.origen) && /Confirmado por Guille/.test(x.motivo)), r.parametrosCliente);

  // Otro mes sin carga a esa fecha: hallazgo.
  const rOtro = calcularPlanilla10(paquete({ ...tablas, val_incidencia: [inc(1, 1500, '100.0000')] }), P, { clientCode: 'FINADIET' },
    [largo('Plantilla Novedades Incidencia.xlsx', [[1, 1500, 100], [5, 1500, 40, dia(2026, 10, 15)]])]);
  assert('largo: la novedad de otro mes sin carga vigente a esa fecha sale como hallazgo', de(rOtro, 5)[0]?.caso === 'Novedad de otro mes' && /2026-10-15/.test(de(rOtro, 5)[0].obs));

  // El mes de la planilla no es el de la corrida.
  const rMes = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [largo('Plantilla Novedades Incidencia.xlsx', [[1, 1500, 100]], { ...LARGO_FIJO, B2: dia(2026, 10, 1) })]);
  assert('mes: una planilla de otro mes se compara igual pero sale un aviso y el control no queda limpio',
    rMes.fueraDeLegajo.length === 1 && rMes.filas.some(f => f.aviso && /dice que es de octubre de 2026.*la corrida es de noviembre de 2026/.test(f.obs)), rMes.fueraDeLegajo);

  // ── V1 + V2 ──
  const v2 = largo('Plantilla Novedades Incidencia V2.xlsx', [[2, 1500, 0], [4, 1500, 90], [1, 3550, 4]]);
  const pV = paquete({ ...tablas, val_incidencia: [...tablas.val_incidencia, inc(1, 3550, '4.0000')] });
  const rUlt = calcularPlanilla10(pV, P, { clientCode: 'FINADIET' }, [v1, v2]);
  assert('versiones, la última reemplaza (semilla de FINADIET): la V2 en 0 pisa a la V1 y deja de ser "no cargado"', de(rUlt, 2).length === 0 && rUlt.conteos.noCargados === 0, de(rUlt, 2));
  assert('versiones, la última reemplaza: la V2 corrige el valor y ya coincide', de(rUlt, 4, 1500)[0]?.planilla === 90 && !de(rUlt, 4, 1500)[0].alerta && /versión más nueva/.test(de(rUlt, 4, 1500)[0].origen));
  assert('versiones, la última reemplaza: lo que sólo está en una de las dos se cuenta igual', !de(rUlt, 1, 1500)[0].alerta && de(rUlt, 1, 3550).length === 0 && !de(calcularPlanilla12(pV, P, { clientCode: 'FINADIET' }, [v1, v2]), 1, 3550)[0].alerta);
  assert('versiones, la última reemplaza: la nota dice qué quedó reemplazado', rUlt.notas.some(n => /V2\.xlsx es más nueva que .*V1\.xlsx \(versión 2 en el nombre del archivo contra versión 1\).*2 novedades/.test(n)));
  const rSum = calcularPlanilla10(pV, P, { clientCode: 'FINADIET', params: { planilla_versiones: 'se_suman' } }, [v1, v2]);
  assert('versiones, se suman (lo cargó el analista y le gana a la semilla): 80 + 90 contra 90 es otro valor', de(rSum, 4, 1500)[0]?.planilla === 170 && de(rSum, 4, 1500)[0].alerta, de(rSum, 4));
  assert('versiones, se suman: 50 + 0 sigue sin cargar', /^En la planilla y no cargado/.test(de(rSum, 2, 1500)[0]?.caso) && de(rSum, 2, 1500)[0].planilla === 50);
  assert('versiones, se suman: como es el valor general, no sale como específico del cliente', !rSum.parametrosCliente.some(x => x.nombre === 'planilla_versiones'));
  // el parámetro por la capa del cliente del paquete (lo que queda cuando el orquestador lo suma a PARAM_DEFS)
  const pCapa = paquete({ ...tablas, val_incidencia: [...tablas.val_incidencia, inc(1, 3550, '4.0000')] });
  pCapa.parametros = { ...pCapa.parametros, valores: { ...pCapa.parametros.valores, planilla_versiones: 'se_suman' }, origen: { planilla_versiones: 'cliente' }, motivos: { planilla_versiones: 'se complementan' } };
  assert('versiones: el valor cargado en la capa del cliente del paquete también le gana a la semilla', de(calcularPlanilla10(pCapa, P, { clientCode: 'FINADIET' }, [v1, v2]), 4, 1500)[0]?.planilla === 170);
  const rMal = calcularPlanilla10(pV, P, { clientCode: 'FINADIET', params: { planilla_versiones: 'cualquiera' } }, [v1, v2]);
  assert('versiones: un valor inválido del parámetro se avisa y vale el del formato', rMal.notas.some(n => /"planilla_versiones" no es válido/.test(n)) && de(rMal, 2).length === 0);
  // empate: dos archivos con el mismo número de versión
  const v1b = largo('Plantilla Novedades Incidencia V1 corregida.xlsx', [[4, 1500, 10]]);
  const rEmp = calcularPlanilla10(pV, P, { clientCode: 'FINADIET' }, [v1, v1b]);
  assert('versiones: si no se sabe cuál es la más nueva no se elige: se suman y sale un aviso', de(rEmp, 4, 1500)[0]?.planilla === 90 && rEmp.filas.some(f => f.aviso && /no se pudo saber cuál es la versión más nueva/.test(f.obs)), de(rEmp, 4));
  // a igual número, la de la carpeta MODIF
  const rMod = calcularPlanilla10(pV, P, { clientCode: 'FINADIET' }, [v1, { ...v1b, ruta: 'Noviembre/MODIF/Plantilla Novedades Incidencia V1 corregida.xlsx' }]);
  assert('versiones: a igual número vale la que está en una carpeta MODIF', de(rMod, 4, 1500)[0]?.planilla === 10 && !rMod.filas.some(f => f.aviso));
  // el mismo archivo soltado dos veces
  const rDup = calcularPlanilla10(pV, P, { clientCode: 'FINADIET', params: { planilla_versiones: 'se_suman' } }, [v1, { ...v1, nombre: 'Copia de Plantilla Novedades Incidencia V1.xlsx' }]);
  assert('la copia exacta de una planilla ya leída no se suma dos veces', de(rDup, 1, 1500)[0]?.planilla === 100 && rDup.notas.some(n => /es copia de otra planilla ya leída/.test(n)));

  // ── 12 cliente sobre el largo ──
  const r12 = calcularPlanilla12(p, P, { clientCode: 'FINADIET' }, [v1]);
  assert('12 largo: mira sólo los conceptos que el formato marca como ausencia, y suma las dos filas del mismo legajo y concepto (2 + 3 contra 5)', r12.controlId === 'm4p_planilla_ausencias' && r12.filas.every(f => f.aviso || f.idc === 430) && de(r12, 1, 430).length === 1 && !de(r12, 1, 430)[0].alerta && de(r12, 1, 430)[0].planilla === 5, r12.filas.map(f => f.idc));
  assert('12 largo: la nota dice que las ausencias se comparan sólo acá', r12.notas.some(n => /se comparan sólo acá: el control de la planilla de novedades ya no las cruza; confirmado por Guille el 07\/12\/2026/.test(n)), r12.notas);
  assert('12 largo: lo que no es ausencia (el bono) queda para el 10', de(r12, 2).length === 0 && de(r12, 4).length === 0 && r12.conteos.evaluados === 1 && r12.conteos.alertas === 0);
  // D-226: la cantidad dice si le falta una planilla
  const rota = { nombre: 'rota.xlsx', bytes: new Uint8Array(0) };
  const rotulo = (calcular, ...archivos) => calcular(p, P, { clientCode: 'FINADIET' }, archivos).fichas[0].label;
  assert('la cantidad de novedades y la de ausencias dicen qué planilla no se pudo leer', rotulo(calcularPlanilla10, v1) === 'Novedades de la planilla'
    && rotulo(calcularPlanilla10, v1, rota) === 'Novedades de la planilla sin el archivo rota.xlsx'
    && rotulo(calcularPlanilla12, v1, rota, { ...rota, nombre: 'otra.xlsx' }) === 'Ausencias de la planilla sin 2 archivos del cliente');
  // un plan ya leído sirve para los dos controles
  const plan = leerPlanillas([v1], 'FINADIET', P);
  assert('un plan ya leído se puede pasar a los dos controles', calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, plan).conteos.pares === 5 && calcularPlanilla12(p, P, { clientCode: 'FINADIET', plan }, null).conteos.pares === 1);
}

// ── Lo que frena: sin formato, sin planilla, encabezados corridos ────────────

{
  const p = paquete({ val_incidencia: [inc(1, 1500, '100.0000')] });
  const v1 = largo('Plantilla Novedades Incidencia V1.xlsx', [[1, 1500, 100]]);
  const rSin = calcularPlanilla10(p, P, { clientCode: 'MARVAL' }, [v1]);
  assert('cliente sin formato: el control NO corre y lo dice (no adivina)', /^Sin controlar: este cliente no tiene formato de planilla cargado \(MARVAL\)/.test(rSin.error) && /CAMPARI, COPETRO, FINADIET, GSMA, PIANO/.test(rSin.error) && rSin.sinComparables === true, rSin.error);
  assert('sin código de cliente tampoco corre', /no tiene formato de planilla cargado/.test(calcularPlanilla12(p, P, [], [v1]).error));
  assert('el código del cliente se reconoce sin importar mayúsculas', !calcularPlanilla10(p, P, { clientCode: 'finadiet' }, [v1]).error);
  assert('sin planilla cargada no corre', /no se cargó la planilla de novedades del cliente/.test(calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, []).error));
  assert('sin val_incidencia en el paquete no corre', /val_incidencia/.test(calcularPlanilla10(paquete({}), P, { clientCode: 'FINADIET' }, [v1]).error));

  const corrida = largo('Plantilla Novedades Incidencia V1.xlsx', [[1, 1500, 100]], { ...LARGO_FIJO, C76: 'Apellido y nombre' });
  const rEnc = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [corrida]);
  assert('encabezados corridos: no corre y dice qué esperaba y qué encontró', /celda C76 de la hoja "Novedades" se esperaba un texto como "\^legajo\$" y se encontró "Apellido y nombre"/.test(rEnc.error) && /no se adivina el formato/.test(rEnc.error), rEnc.error);
  const sinCatalogo = largo('Plantilla Novedades Incidencia V1.xlsx', [[1, 1500, 100]], { ...LARGO_FIJO, A4: 'Otra cosa' });
  assert('encabezados corridos: el título de la lista de conceptos también se valida', /se esperaba el título de la lista de conceptos/.test(calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [sinCatalogo]).error));

  const otra = libro('Plantilla Novedades Incidencia bajas.xlsx', { Bajas: { A1: 'Legajo', A2: 1 } });
  const rNo = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [v1, otra]);
  assert('un archivo que no coincide con ningún formato no se lee y sale como aviso; el resto se compara',
    !rNo.error && rNo.conteos.pares === 1 && rNo.filas.some(f => f.aviso && /No se reconoce esta planilla: Plantilla Novedades Incidencia bajas\.xlsx \(hojas: "Bajas"\)/.test(f.obs)) && rNo.fueraDeLegajo.length === 1);
  const roto = { nombre: 'Plantilla Novedades Incidencia rota.xlsx', bytes: new Uint8Array([80, 75, 3, 4, 1, 2, 3]) };
  const rRoto = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [v1, roto]);
  assert('un Excel que no se puede abrir (o que no es una planilla) no frena a los demás y sale como aviso', !rRoto.error && rRoto.conteos.avisosLectura === 1 && rRoto.conteos.pares === 1, rRoto.error);

  // celdas que el formato no dice cómo leer
  const raro = largo('Plantilla Novedades Incidencia V1.xlsx', [[1, 1500, 100], [1, 430, 'tres'], ['12 (baja)', 1500, 5], [1, 'bono', 5]]);
  const rRaro = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [raro]);
  assert('un valor en texto, un código que no es número y un legajo ilegible salen como avisos: no se completan con nada',
    rRaro.conteos.avisosLectura === 3 && rRaro.filas.some(f => f.aviso && /columna K: 1 celda que no se pudo leer/.test(f.obs)) && rRaro.filas.some(f => f.aviso && /no se pudo leer el legajo: "12 \(baja\)"/.test(f.obs))
    && rRaro.filas.some(f => f.aviso && /columna H/.test(f.obs)), rRaro.filas.filter(f => f.aviso).map(f => f.obs));

  // planilla sin novedades para la corrida: no aplica (Guille, 08/12/2026)
  const rVacia = calcularPlanilla10(paquete({ val_incidencia: [] }), P, { clientCode: 'FINADIET' }, [largo('Plantilla Novedades Incidencia V1.xlsx', [])]);
  assert('10 con la planilla sin ninguna novedad y nada cargado: no aplica, no sale rojo', rVacia.sinComparables === false && /no aplica/.test(rVacia.sinDato) && rVacia.conteos.novedades === 0, [rVacia.sinComparables, rVacia.sinDato, rVacia.error, rVacia.filas.length]);
  const rVaciaCarga = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [largo('Plantilla Novedades Incidencia V1.xlsx', [])]);
  assert('10 con la planilla sin novedades pero con carga en Meta4 sin planilla: sigue en rojo (hay algo para mirar)', rVaciaCarga.sinComparables === true && !rVaciaCarga.sinDato && rVaciaCarga.conteos.sinPlanilla > 0);
  // ningún legajo comparable
  const rNada = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [largo('Plantilla Novedades Incidencia V1.xlsx', [[98, 1500, 5], [99, 1500, 5]])]);
  assert('si ningún legajo de la planilla se pudo comparar, lo marca (sinComparables) y lo dice primero', rNada.sinComparables === true && /Ningún legajo de la planilla se pudo comparar/.test(rNada.notas[0]) && rNada.conteos.comparados === 0 && de(rNada, 98)[0].alerta && de(rNada, 99)[0].alerta);
}

// ── Formato ANCHO (una fila por empleado, códigos en una fila): COPETRO ──────

const ANCHO = (filas) => ({ 'Novedades Quincena': {
  ...tabla('B', 1, [[null, null, 1010, 1500]]), N1: 1091, O1: 4400,
  ...tabla('B', 2, [['Legajo', 'Apellido y nombre', 'Hs normales', 'Bono']]), N2: 'Franco comp.', O2: 'Enfermedad', Z2: 'Comentarios',
  ...Object.fromEntries(filas.flatMap(([f, leg, nombre, hs, bono, franco, enf, extra = {}]) => Object.entries({
    [`B${f}`]: leg, [`C${f}`]: nombre, [`D${f}`]: hs, [`E${f}`]: bono, [`N${f}`]: franco, [`O${f}`]: enf, ...extra }).filter(([, v]) => v !== null && v !== undefined)),
  ) } });

{
  const tablas = {
    val_incidencia: [inc(1, 1010, '80.0000'), inc(1, 1091, '8.0000'), inc(1, 4400, '16.0000'), inc(2, 1010, '90.0000'), inc(2, 4400, '4.0000'), inc(3, 1010, '10.0000')],
    fases_alta: [fase(1), fase(2), fase(3)],
  };
  const q1 = libro('NOVEDADES JORNALIZ 1 Q Noviembre 2026.xlsx', ANCHO([
    [3, 1, 'SANGUINETTI JAVIER', 40, null, 8, 16],
    [4, 2, 'ALBELLA GUSTAVO', 45, null, null, 8],
    [5, null, 'TOTAL', 85, null, 8, 24],              // subtotal con rótulo: no es un empleado
    [6, 3, 'FALCIONI JULIO CESAR', 0, null, null, null],   // un 0 no es una novedad
  ]));
  const q2 = libro('NOVEDADES JORNALIZ 2 Q Noviembre 2026.xlsx', ANCHO([
    [3, 1, 'SANGUINETTI JAVIER', 40, null, null, null],
    [4, 2, 'ALBELLA GUSTAVO', 45, null, null, null],
  ]));
  const p = paquete(tablas);
  const r = calcularPlanilla10(p, P, { clientCode: 'COPETRO' }, [q1, q2]);
  assert('ancho: el código de cada columna sale de la fila de códigos de la planilla; la columna de ausencia (enfermedad) no se cruza en el 10', !r.error && de(r, 1, 1010).length === 1 && de(r, 1, 1091).length === 1 && de(r, 1, 4400).length === 0 && de(r, 2, 4400).length === 0 && r.conteos.ausenciasAparte === 2 && r.conteos.cargadosAparte === 2, r.error || r.conteos);
  assert('no_son_ausencia: lo que sale del 12 sigue en el 10 (el franco compensatorio se compara acá) y la nota lo dice',
    !de(r, 1, 1091)[0].alerta && de(r, 1, 1091)[0].planilla === 8
    && r.notas.some(n => /Siguen acá, aunque la planilla los traiga entre las ausencias.*1091 FRANCO COMPENSATORIO \(1 novedad venía marcada como ausencia en las planillas leídas\).*4530 .*en las planillas leídas no venía marcado como ausencia/.test(n)), r.notas);
  assert('ancho: dos quincenas se suman (40 + 40 contra 80), que es el criterio general', de(r, 1, 1010)[0].planilla === 80 && !de(r, 1, 1010)[0].alerta && !r.parametrosCliente.some(x => x.nombre === 'planilla_versiones'));
  assert('ancho: el subtotal no se lee como empleado y la nota lo cuenta', r.notas.some(n => /1 subtotal o total salteado/.test(n)) && r.conteos.avisosLectura === 0);
  assert('ancho: lo cargado sin planilla en un concepto que la planilla cubre se marca; la celda en 0 no es una novedad', de(r, 3, 1010)[0]?.caso === 'Cargado sin estar en la planilla');
  assert('ancho: el origen dice archivo, hoja y celda, con su unidad', /40,00 horas en NOVEDADES JORNALIZ 1 Q Noviembre 2026\.xlsx, hoja "Novedades Quincena", celda D3/.test(de(r, 1, 1010)[0].origen), de(r, 1, 1010)[0].origen);

  // no_son_ausencia (semilla del formato de COPETRO): 1091 sale del 12 y sigue en el 10
  const r12 = calcularPlanilla12(p, P, { clientCode: 'COPETRO' }, [q1, q2]);
  assert('no_son_ausencia: el franco compensatorio no se mira en el 12 aunque esté en una columna de ausencia', de(r12, 1, 1091).length === 0 && de(r12, 1, 4400).length === 1 && de(r12, 2, 4400)[0].alerta, r12.filas.map(f => f.idc));
  assert('12 ancho: cargado con otro valor (8 de la planilla contra 4)', de(r12, 2, 4400)[0].diferencia === -4);
  assert('no_son_ausencia: la nota dice cuáles son y cuántas novedades traían, y sale como específico del cliente, confirmado por Guille el 07/12/2026 (ya no a revisar)',
    r12.notas.some(n => /No se cuentan como ausencia.*1091 FRANCO COMPENSATORIO \(1 novedad/.test(n))
    && r12.parametrosCliente.some(x => x.nombre === 'planilla_no_son_ausencia' && x.valor.join() === '1091,4530' && x.aRevisar === false && /confirmado por Guille el 07\/12\/2026/.test(x.origen)), r12.parametrosCliente);
  assert('12 ancho: lo que no es ausencia (horas normales) no entra', r12.filas.every(f => f.aviso || f.idc === 4400));
  const r12b = calcularPlanilla12(p, P, { clientCode: 'COPETRO', params: { planilla_no_son_ausencia: [] } }, [q1, q2]);
  assert('no_son_ausencia vacío (lo cargó el analista): el franco vuelve a contarse como ausencia', de(r12b, 1, 1091).length === 1 && !r12b.parametrosCliente.some(x => x.nombre === 'planilla_no_son_ausencia'));

  // columna con título, sin código y con datos; y el mes del nombre del archivo
  const conExtra = libro('NOVEDADES JORNALIZ 1 Q Octubre 2026.xlsx', ANCHO([[3, 1, 'SANGUINETTI JAVIER', 80, null, 8, 16, { X2: 'Premio especial', X3: 500, Z3: 'ver mail' }]]));
  const rX = calcularPlanilla10(p, P, { clientCode: 'COPETRO' }, [conExtra]);
  assert('ancho: una columna con título, sin concepto y con datos sale como aviso (no se le inventa un concepto); la informativa no',
    rX.filas.some(f => f.aviso && /la columna X \("Premio especial"\) tiene 1 celda con dato y no tiene concepto de Meta4/.test(f.obs)) && !rX.filas.some(f => f.aviso && /columna Z/.test(f.obs)));
  assert('mes: el mes del nombre del archivo que no es el de la corrida sale como aviso', rX.filas.some(f => f.aviso && /dice que es de octubre de 2026 \(el nombre del archivo/.test(f.obs)) && rX.conteos.avisosLectura === 2);

  // encabezado de la columna del legajo corrido
  const mal = libro('NOVEDADES JORNALIZ 1 Q Noviembre 2026.xlsx', { 'Novedades Quincena': { ...ANCHO([[3, 1, 'SANGUINETTI JAVIER', 80]])['Novedades Quincena'], B2: 'Sector' } });
  assert('ancho: con el encabezado corrido no se lee con columnas por defecto', /se esperaba un texto como "\^legajo\$" y se encontró "Sector"/.test(calcularPlanilla10(p, P, { clientCode: 'COPETRO' }, [mal]).error));
}

// ── Varias hojas, SI/NO/X, filas debajo del total, texto libre: CAMPARI ──────

{
  const mes = (extra = {}) => ({
    ...tabla('A', 1, [[null, null, null, 1500, null, null, null, 4400, 311]]),
    ...tabla('A', 2, [['CID', 'Leg.', 'CC', 'Bono', 'ID', 'Nombre', 'Vendor', 'Enfermedad', 'Asistencia perfecta']]),
    ...tabla('A', 3, [
      [901, 1, 'V01', 100, 'x1', 'SILVA SANTIAGO', 'p1', 2, 'SI'],
      [902, 2, 'V01', null, 'x2', 'LUCCHETTI CRISTIAN', 'p2', null, 'SI'],
      [903, 3, 'V02', 50, 'x3', 'ERVITI WALTER', 'p3', null, 'NO'],
      [904, 4, 'V02', null, 'x4', 'RODRIGUEZ JAMES', 'p4', null, 'X'],
      [null, null, null, 150, null, null, null, 2, null],            // total sin rótulo
      [905, 5, 'V03', 70, 'x5', 'PALACIO RODRIGO', 'p5', null, 'NO'], // debajo del total
    ]),
    ...extra,
  });
  const tablas = {
    val_incidencia: [inc(1, 1500, '100.0000'), inc(1, 4400, '2.0000'), inc(1, 311, '1.0000'), inc(3, 1500, '50.0000'), inc(4, 311, '0.0000'), inc(8, 1500, '2500.0000'), inc(7, 3550, '5.0000')],
    fases_alta: [fase(1), fase(2), fase(3), fase(4), fase(5, '2026-09-30'), fase(7), fase(8)],
  };
  const efectivos = libro('Novedades Efectivos.xlsx', {
    NOVIEMBRE: mes(),
    Vacaciones: { ...tabla('B', 3, [['Leg.', 'Nombre', 'Días a gozar'], [7, 'CVITANICH DARIO', 5]]), ...tabla('G', 3, [['Legajo', 'Nombre', 'Días solicitados', 'Descuento']]) },
    Notas: { A1: 'Pedidos por mail', A2: 'Leg.8: cargar el concepto 1500 por $2.500,00 (DATOLO JESUS)' },
  });
  const p = paquete(tablas);
  const r = calcularPlanilla10(p, P, { clientCode: 'CAMPARI' }, [efectivos]);
  assert('SI/NO/X: el SI con el concepto cargado coincide ("hay carga"), sin comparar valor', !r.error && de(r, 1, 311)[0] && !de(r, 1, 311)[0].alerta && de(r, 1, 311)[0].planilla === null, r.error);
  assert('SI/NO/X: el SI sin nada cargado es "no cargado"', de(r, 2, 311)[0]?.caso === 'En la planilla y no cargado' && /SI en Novedades Efectivos\.xlsx, hoja "NOVIEMBRE", celda I4/.test(de(r, 2, 311)[0].origen));
  assert('SI/NO/X: NO y X no son novedad (y lo cargado en 0 sin planilla no se marca)', de(r, 3, 311).length === 0 && de(r, 4).length === 0);
  assert('debajo del total (se leen, criterio general): la fila se controla, el hallazgo dice que está debajo del total y, como el legajo ya era baja, que no aplica',
    /^En la planilla y no cargado: no aplica/.test(de(r, 5, 1500)[0]?.caso) && de(r, 5, 1500)[0].alerta && de(r, 5, 1500)[0].sugerencia === 'explicado'
    && /fila debajo del total de la planilla/.test(de(r, 5, 1500)[0].obs) && /No aplica a esta liquidación: el legajo es baja del 30\/09\/2026/.test(de(r, 5, 1500)[0].obs), de(r, 5));
  assert('debajo del total: un legajo activo arriba del total, sin cargar, sigue para revisar (la regla es por la baja, no por la fila)',
    de(r, 2, 311)[0].sugerencia === null && !/No aplica/.test(de(r, 2, 311)[0].obs));
  assert('debajo del total: la nota de la hoja dice cuántas filas y cuáles', r.notas.some(n => /1 fila con novedades debajo del total de la planilla, que se leen igual \(filas 8\)/.test(n)));
  assert('el total sin rótulo no se lee como empleado (5 novedades acá y 2 ausencias aparte: la enfermedad y las vacaciones)', r.conteos.novedades === 5 && r.conteos.ausenciasAparte === 2 && r.conteos.avisosLectura === 0, r.conteos);
  assert('texto libre: lo cargado que no está en las columnas pero el libro nombra (legajo y código en una fila) sale explicado, con hoja y fila',
    de(r, 8, 1500)[0]?.sugerencia === 'explicado' && de(r, 8, 1500)[0].alerta && /Notas!2/.test(de(r, 8, 1500)[0].obs) && /con el mismo importe que lo cargado/.test(de(r, 8, 1500)[0].obs), de(r, 8));
  assert('texto libre: se cuenta aparte de los "cargados sin planilla"', r.conteos.textoLibre === 1 && r.conteos.sinPlanilla === 0);

  const rNo = calcularPlanilla10(p, P, { clientCode: 'CAMPARI', params: { planilla_leer_debajo_del_total: false } }, [efectivos]);
  assert('debajo del total (no se leen, lo cargó el analista): la fila no se controla, la nota dice cuál es y el control no queda limpio',
    de(rNo, 5).length === 0 && rNo.notas.some(n => /1 fila con novedades debajo del total de la planilla que NO se leyeron.*\(filas 8\)/.test(n)) && rNo.fueraDeLegajo.some(t => /debajo del total/.test(t))
    && rNo.parametrosCliente.some(x => x.nombre === 'planilla_leer_debajo_del_total' && x.valor === false && x.origen === 'cliente'), rNo.fueraDeLegajo);

  // Todas las novedades de la planilla quedaron debajo del total y el cliente tiene cargado que no se leen: el control
  // no leyó nada, pero la planilla sí trae novedades. No puede decir "no aplica": sale rojo y dice qué quedó sin leer.
  const soloDebajo = libro('Novedades Efectivos.xlsx', { NOVIEMBRE: {
    ...tabla('A', 1, [[null, null, null, 1500, null, null, null, 4400, 311]]),
    ...tabla('A', 2, [['CID', 'Leg.', 'CC', 'Bono', 'ID', 'Nombre', 'Vendor', 'Enfermedad', 'Asistencia perfecta']]),
    ...tabla('A', 3, [
      [901, 1, 'V01', null, 'x1', 'SILVA SANTIAGO', 'p1', null, 'NO'],
      [null, null, null, 160, null, null, null, 3, null],              // total sin rótulo
      [902, 2, 'V03', 70, 'x2', 'LUCCHETTI CRISTIAN', 'p2', 3, 'NO'],  // debajo del total
      [903, 3, 'V03', 90, 'x3', 'ERVITI WALTER', 'p3', null, 'NO'],    // debajo del total
    ]),
  } });
  const pSolo = paquete({ val_incidencia: [], fases_alta: [fase(1), fase(2), fase(3)] });
  const noLeer = { clientCode: 'CAMPARI', params: { planilla_leer_debajo_del_total: false } };
  const r10Debajo = calcularPlanilla10(pSolo, P, noLeer, [soloDebajo]);
  assert('10 con todas las novedades debajo del total y sin leerlas: no dice "no aplica", sale rojo y avisa lo que no leyó',
    !r10Debajo.sinDato && r10Debajo.sinComparables === true && r10Debajo.conteos.novedades === 0 && r10Debajo.fueraDeLegajo.some(t => /2 filas con novedades debajo del total/.test(t)),
    [r10Debajo.sinDato, r10Debajo.sinComparables, r10Debajo.fueraDeLegajo]);
  const r12Debajo = calcularPlanilla12(pSolo, P, noLeer, [soloDebajo]);
  assert('12 de planilla con todo debajo del total y sin leerlo: tampoco dice "no aplica"',
    !r12Debajo.sinDato && r12Debajo.sinComparables === true && r12Debajo.fueraDeLegajo.some(t => /debajo del total/.test(t)), [r12Debajo.sinDato, r12Debajo.sinComparables, r12Debajo.fueraDeLegajo]);
  const r10Lee = calcularPlanilla10(pSolo, P, { clientCode: 'CAMPARI' }, [soloDebajo]);
  assert('…y leyéndolas (criterio general) las compara: 2 novedades no cargadas', !r10Lee.sinDato && r10Lee.conteos.novedades === 2 && de(r10Lee, 2, 1500).length === 1 && de(r10Lee, 3, 1500).length === 1, r10Lee.conteos);

  const conTexto = libro('Novedades Efectivos.xlsx', { NOVIEMBRE: mes({ I5: 'QUIZAS' }) });
  const rT = calcularPlanilla10(p, P, { clientCode: 'CAMPARI' }, [conTexto]);
  assert('SI/NO/X: un texto que el formato no contempla sale como aviso', rT.filas.some(f => f.aviso && /hoja "NOVIEMBRE", columna I: 1 celda que no se pudo leer.*filas 5/.test(f.obs)));

  const sinMes = libro('Novedades Efectivos.xlsx', { 'Hoja 1': mes() });
  assert('varias hojas: si la hoja principal no se llama como un mes, la planilla no se reconoce', /ninguna planilla de novedades reconocida.*no tiene \(o tiene repetida\) la hoja/.test(calcularPlanilla10(p, P, { clientCode: 'CAMPARI' }, [sinMes]).error));

  const vacRota = libro('Novedades Efectivos.xlsx', { NOVIEMBRE: mes(), Vacaciones: tabla('B', 3, [['Leg.', 'Nombre', 'Días pedidos'], [7, 'CVITANICH DARIO', 5]]) });
  const rV = calcularPlanilla10(p, P, { clientCode: 'CAMPARI' }, [vacRota]);
  assert('varias hojas: una hoja opcional con la columna cambiada no se lee y se avisa; el resto de la planilla sí',
    !rV.error && rV.filas.some(f => f.aviso && /hoja "Vacaciones": no se reconoce \(la columna D de la hoja "Vacaciones" tenía que ser "\^dias a gozar\$" \(concepto 3550\) y dice "Días pedidos"\)/.test(f.obs)) && de(rV, 1, 1500).length === 1,
    rV.filas.filter(f => f.aviso).map(f => f.obs));

  // ── 12: vacaciones ──
  const r12 = calcularPlanilla12(p, P, { clientCode: 'CAMPARI' }, [efectivos]);
  // Guille, 07/12/2026: las vacaciones de la planilla quedan en el control de ausencias.
  assert('vacaciones (cuentan, criterio general): el 12 las mira como una ausencia más y lo dice; el 10 no las cruza',
    de(r12, 7, 3550).length === 1 && !de(r12, 7, 3550)[0].alerta && de(r12, 7, 3550)[0].planilla === 5 && r12.conteos.vacaciones === 0 && de(r, 7).length === 0
    && r12.notas.some(n => /Las vacaciones que informa la planilla se cuentan acá como una ausencia más \(confirmado por Guille el 07\/12\/2026.*3550 UNIDADES VACACIONES PARA PAGO \(1 novedad en las planillas leídas\)/.test(n))
    && !r12.parametrosCliente.some(x => x.nombre === 'planilla_ausencias_incluyen_vacaciones'), r12.notas);
  assert('varias hojas: la hoja opcional de vacaciones, que no trae código, usa el mapeo del formato', /hoja "Vacaciones", celda D4/.test(de(r12, 7, 3550)[0].origen), de(r12, 7, 3550)[0].origen);
  assert('12 varias hojas: mira sólo las columnas de ausencia (enfermedad y vacaciones), no el bono ni la asistencia', de(r12, 1, 4400).length === 1 && r12.filas.every(f => f.aviso || f.idc === 4400 || f.idc === 3550));
  const sinVac = { clientCode: 'CAMPARI', params: { planilla_ausencias_incluyen_vacaciones: false } };
  const r12v = calcularPlanilla12(p, P, sinVac, [efectivos]);
  assert('vacaciones (no cuentan, lo cargó el analista): el 12 no las mira, lo dice y sale como específico del cliente',
    de(r12v, 7).length === 0 && r12v.conteos.vacaciones === 1 && r12v.notas.some(n => /Las vacaciones no se miran acá \(.*\): 3550 UNIDADES VACACIONES PARA PAGO \(1 novedad/.test(n))
    && r12v.parametrosCliente.some(x => x.nombre === 'planilla_ausencias_incluyen_vacaciones' && x.valor === false), r12v.notas);
  const r10v = calcularPlanilla10(p, P, sinVac, [efectivos]);
  assert('vacaciones (no cuentan, lo cargó el analista): entonces las compara el 10, y su nota dice por qué siguen ahí',
    de(r10v, 7, 3550).length === 1 && !de(r10v, 7, 3550)[0].alerta && r10v.conteos.ausenciasAparte === 1
    && r10v.notas.some(n => /Las vacaciones siguen acá.*3550 UNIDADES VACACIONES PARA PAGO/.test(n)) && r10v.notas.some(n => /lo que el formato marca como ausencia se compara sólo ahí/.test(n)), r10v.notas);
}

// ── Sin códigos, con equivalencia de legajo y cuentas: PIANO ─────────────────

{
  const novedades = (extra = {}) => ({
    ...tabla('A', 1, [['Employee Number', 'Name', 'Department']]),
    H1: 'Bono', I1: 'On call', L1: 'Feriado trabajado (hs)', M1: 'Bono transporte', N1: 'Vacaciones', S1: 'Extra Salary',
    A2: 5001, B2: 'URZI AGUSTIN', H2: 1200, L2: 16, N2: 5,
    A3: 5002, B3: 'CARRANZA JULIAN', H3: 600, M3: 300,
    ...extra,
  });
  const salarios = { A1: 'Employee Number', B1: 'Name', A2: 5001, R2: 1, A3: 5002, R3: 2 };
  const vacaciones = (desde = dia(2026, 11, 9), hasta = dia(2026, 11, 13)) => ({ ...tabla('A', 1, [['Employee Number', 'Name', 'Días', null, 'Fecha Inicio', 'Fecha Final']]), A2: 5001, C2: 5, E2: desde, F2: hasta });
  const tablas = {
    val_incidencia: [inc(1, 3119, '1300.0000'), inc(1, 4450, '2.0000'), inc(1, 3550, '5.0000', '2026-11-09', '2026-11-09'), inc(2, 3119, '600.0000'), inc(2, 2149, '300.0000')],
    fases_alta: [fase(1), fase(2)],
  };
  const archivo = (hojas) => libro('Novedades Piano November 2026.xlsx', hojas);
  const base = archivo({ NOVEDADES: novedades(), SALARIOS: salarios, VACACIONES: vacaciones() });
  const p = paquete(tablas);
  const r = calcularPlanilla10(p, P, { clientCode: 'PIANO' }, [base]);
  assert('sin códigos: el número de empleado del cliente se pasa a legajo con la tabla de la misma planilla', !r.error && de(r, 1).length === 2 && de(r, 1, 3550).length === 0 && r.conteos.ausenciasAparte === 1 && r.notas.some(n => /legajo de Meta4 tomado de la hoja "SALARIOS" \(2 equivalencias\)/.test(n)), r.error || r.filas);
  assert('cuentas: el bono se compara por 13/12 (1200 → 1300) y coincide', de(r, 1, 3119)[0].planilla === 1300 && !de(r, 1, 3119)[0].alerta && /1\.200,00 por 13\/12 = 1\.300,00/.test(de(r, 1, 3119)[0].origen), de(r, 1, 3119)[0]);
  assert('cuentas: las horas de feriado se comparan divididas por 8 (16 → 2)', de(r, 1, 4450)[0].planilla === 2 && !de(r, 1, 4450)[0].alerta);
  assert('cuentas: un bono cargado sin el SAC arriba sale como diferencia (600 × 13/12 = 650 contra 600)', de(r, 2, 3119)[0].alerta && de(r, 2, 3119)[0].planilla === 650 && de(r, 2, 3119)[0].diferencia === -50);
  assert('cuentas: la nota las marca como específicas del cliente, deducidas de los datos y confirmadas por Guille',
    r.notas.some(n => /Cuentas específicas del cliente.*confirmadas por Guille.*columna H "Bono": lo de la planilla por 13\/12 se compara contra el concepto 3119.*columna L.*por 1\/8/.test(n)));
  assert('sin códigos: la columna mapeada sin cuenta se compara valor por valor', de(r, 2, 2149)[0] && !de(r, 2, 2149)[0].alerta);
  assert('mes: sale del nombre del archivo en inglés', r.notas.some(n => /mes de la planilla: noviembre de 2026 \(el nombre del archivo\)/.test(n)));

  const corrida = archivo({ NOVEDADES: novedades({ H1: 'Bonus neto' }), SALARIOS: salarios });
  assert('sin códigos: si la columna mapeada cambió de título, la planilla no se lee (no se usa el mapeo a ciegas)',
    /la columna H de la hoja "NOVEDADES" tenía que ser "\^bono\$" \(concepto 3119\) y dice "Bonus neto"/.test(calcularPlanilla10(p, P, { clientCode: 'PIANO' }, [corrida]).error));
  const sinEq = archivo({ NOVEDADES: novedades({ A4: 5003, B4: 'ERVITI WALTER', H4: 100, S2: 900 }), SALARIOS: salarios });
  const rEq = calcularPlanilla10(p, P, { clientCode: 'PIANO' }, [sinEq]);
  assert('sin códigos: un empleado con novedades y sin legajo en la equivalencia sale como aviso con [FALTA]', rEq.filas.some(f => f.aviso && /1 número de empleado del cliente con novedades y sin legajo de Meta4.*5003 en la fila 4.*\[FALTA/.test(f.obs)));
  // Guille, 06/12/2026: Extra Salary es informativa. No sale como aviso ni como "columna sin concepto"; la nota del 10 la cuenta.
  assert('informativa con nota (Extra Salary): no sale como aviso ni como columna sin concepto, y la nota dice cuántos legajos traen dato y por qué no se compara',
    !rEq.filas.some(f => f.aviso && /Extra Salary/.test(f.obs)) && !rEq.notas.some(n => /Columnas de la planilla sin concepto.*Extra Salary/.test(n)) && rEq.conteos.avisosLectura === 1
    && rEq.notas.some(n => /Columnas informativas con dato.*Novedades Piano November 2026\.xlsx, hoja "NOVEDADES", columna S: Extra Salary: 1 legajo, retroactivo de octubre del aumento de sueldo, no se compara/.test(n)), rEq.notas);
  assert('informativa con nota: sin ningún dato en la columna, la nota no la nombra', !r.notas.some(n => /Columnas informativas con dato/.test(n)));
  const dosExtra = calcularPlanilla10(p, P, { clientCode: 'PIANO' }, [archivo({ NOVEDADES: novedades({ S2: 900, S3: 400 }), SALARIOS: salarios })]);
  assert('informativa con nota: cuenta legajos, no celdas', dosExtra.notas.some(n => /columna S: Extra Salary: 2 legajos, /.test(n)) && dosExtra.conteos.avisosLectura === 0);
  assert('informativa con nota: si el título de la columna cambió, la planilla no se lee (no se da por informativa a ciegas)',
    /la columna S de la hoja "NOVEDADES" tenía que ser "\^extra salary\$" \(columna informativa\) y dice "Premio"/.test(calcularPlanilla10(p, P, { clientCode: 'PIANO' }, [archivo({ NOVEDADES: novedades({ S1: 'Premio' }), SALARIOS: salarios })]).error));
  const sinHoja = archivo({ NOVEDADES: novedades() });
  assert('sin códigos: sin la hoja de la equivalencia la planilla no se lee', /no se encuentra la hoja de la equivalencia de legajos/.test(calcularPlanilla10(p, P, { clientCode: 'PIANO' }, [sinHoja]).error));

  // ── 12: fechas de la ausencia ──
  const con = (params) => calcularPlanilla12(p, P, { clientCode: 'PIANO', params: { planilla_ausencias_incluyen_vacaciones: true, ...params } }, [base]);
  const rDato = con({});
  assert('fechas (no se comparan, semilla de PIANO): se compara la cantidad y las fechas van a la nota como dato',
    de(rDato, 1, 3550).length === 1 && !de(rDato, 1, 3550)[0].alerta && rDato.conteos.conFechas === 1 && rDato.conteos.fechasMal === 0
    && rDato.notas.some(n => /Las fechas no se comparan contra Meta4.*del 2026-11-09 al 2026-11-13 \(5,00 días\)/.test(n))
    && !rDato.parametrosCliente.some(x => x.nombre === 'planilla_comparar_fechas_ausencia'), rDato.notas);
  assert('fechas: no compararlas es el valor general desde el 07/12/2026, confirmado por Guille, y la nota lo dice',
    rDato.notas.some(n => /Las fechas no se comparan contra Meta4 \(confirmado por Guille el 07\/12\/2026: lo importante es la cantidad\)/.test(n)));
  const rCmp = con({ planilla_comparar_fechas_ausencia: true });
  assert('fechas (se comparan): contra una carga de un solo día no se pueden confirmar, y el hallazgo lo explica',
    rCmp.filas.some(f => f.legajo === '1' && f.caso === 'Fechas de la ausencia sin confirmar' && /un solo día: es la fecha de la novedad, no el período/.test(f.obs) && /no tiene filas del legajo en el mes/.test(f.obs)) && rCmp.conteos.fechasMal === 1);
  const pAus = paquete({ ...tablas, ausentismos: [{ ID_EMPLEADO: '1', FEC_INICIO: '2026-11-09 00:00:00', FEC_FIN: '2026-11-13 00:00:00', ID_TIPO_AUSENTISMO: 'V' }] });
  const rTab = calcularPlanilla12(pAus, P, { clientCode: 'PIANO', params: { planilla_ausencias_incluyen_vacaciones: true, planilla_comparar_fechas_ausencia: true } }, [base]);
  assert('fechas (se comparan): si la tabla de ausentismos tiene ese desde y hasta, coinciden', rTab.conteos.fechasOk === 1 && rTab.conteos.fechasMal === 0 && rTab.conteos.alertas === 0);
  const otraCant = archivo({ NOVEDADES: novedades(), SALARIOS: salarios, VACACIONES: { ...vacaciones(), C2: 4 } });
  const rCant = calcularPlanilla12(p, P, { clientCode: 'PIANO', params: { planilla_ausencias_incluyen_vacaciones: true } }, [otraCant]);
  assert('fechas: si la hoja de fechas dice otra cantidad que la hoja principal, sale como hallazgo', rCant.filas.some(f => f.legajo === '1' && f.caso === 'Cantidad distinta entre dos hojas de la planilla' && f.diferencia === 1));
  const rDefecto = calcularPlanilla12(p, P, { clientCode: 'PIANO' }, [base]);
  assert('12 sin parámetros cargados: las vacaciones entran por defecto y las fechas no se comparan', !rDefecto.sinComparables && de(rDefecto, 1, 3550).length === 1 && !de(rDefecto, 1, 3550)[0].alerta && rDefecto.conteos.conFechas === 1 && rDefecto.conteos.fechasMal === 0 && rDefecto.parametrosCliente.length === 0, rDefecto.parametrosCliente);
  const rSinVac = calcularPlanilla12(p, P, { clientCode: 'PIANO', params: { planilla_ausencias_incluyen_vacaciones: false } }, [base]);
  assert('12 con la planilla sin ausencias (las vacaciones quedaron afuera): no aplica, no sale rojo (Guille, 07/12/2026)', rSinVac.sinComparables === false && /no aplica/.test(rSinVac.sinDato) && rSinVac.conteos.evaluados === 0 && rSinVac.conteos.ausencias === 0, rSinVac.sinDato);
  const rAusNada = calcularPlanilla12(p, P, { clientCode: 'FINADIET' }, [largo('Plantilla Novedades Incidencia V1.xlsx', [[98, 430, 2], [99, 430, 1]])]);
  assert('12 con ausencias en la planilla que no se pueden comparar con nadie: sigue en rojo (sinComparables) y explica por qué', rAusNada.sinComparables === true && !rAusNada.sinDato && rAusNada.conteos.ausencias === 2 && /Ninguna ausencia de la planilla se pudo comparar/.test(rAusNada.notas[0]), rAusNada.conteos);
}

// ── Corte por empresa ────────────────────────────────────────────────────────

{
  const tablas = {
    val_incidencia: [inc(1, 1500, '100.0000'), inc(2, 1500, '50.0000'), inc(3, 1500, '30.0000')],
    fases_alta: [fase(1), fase(2), fase(3), fase(4)],
    hist_empresas: [histEmp(1, 'A'), histEmp(2, 'B'), histEmp(3, 'B')],
  };
  const v1 = largo('Plantilla Novedades Incidencia V1.xlsx', [[1, 1500, 100], [2, 1500, 55], [4, 1500, 20]]);
  const r = calcularPlanilla10(paquete(tablas, { empresas: ['A'] }), P, { clientCode: 'FINADIET' }, [v1]);
  assert('empresa: lo de un legajo de otra empresa (de la planilla o cargado) no es de esta corrida', de(r, 2).length === 0 && de(r, 3).length === 0 && de(r, 1, 1500).length === 1 && r.conteos.evaluados === 1
    && r.notas.some(n => /1 fila de la planilla \(1 legajo\) y 2 novedades cargadas son de legajos de otra empresa/.test(n)), r.notas);
  assert('empresa: un legajo de la planilla sin empresa en Meta4 no se cruza y sale como aviso fuera de la cuenta de legajos',
    de(r, 4).length === 0 && r.fueraDeLegajo.some(t => /1 legajo de la planilla sin empresa en Meta4/.test(t)) && r.filas.some(f => f.aviso && /\[FALTA: la fila del legajo en la historia de empresas/.test(f.obs)));
  const rTodo = calcularPlanilla10(paquete(tablas), P, { clientCode: 'FINADIET' }, [v1]);
  assert('sin corte por empresa se cruzan todos', de(rTodo, 2, 1500)[0]?.alerta && de(rTodo, 4, 1500)[0]?.caso === 'En la planilla y no cargado' && rTodo.fueraDeLegajo.length === 0);
}

// ── entregables-9: legajo con baja antes del período ─────────────────────────
// Criterio de Guille (05/12/2026): la novedad de la planilla de un legajo que ya
// era baja antes del inicio del período se controla igual y sale "explicada"
// ("no aplica a esta liquidación"). Vale para cualquier cliente y cualquier fila.

{
  const fasesBase = [
    fase(1),                                         // activo
    fase(2, '2026-10-31'),                           // baja el último día del mes anterior: antes del período
    fase(3, '2026-11-01'),                           // baja el primer día del mes: es del mes, no "antes"
    fase(4, '2026-11-15'),                           // baja dentro del mes
    fase(5, '2026-08-10'),                           // baja anterior, con algo cargado con otro valor
    fase(6, '2025-03-31'), fase(6),                  // reingreso: una fase cerrada y otra abierta = activo
    fase(7, '2025-03-31'), fase(7, '2026-06-30'),    // dos fases, las dos cerradas: vale la última baja
    fase(8, '2026-09-30'),                           // baja anterior con todo igual a lo cargado
  ];
  const tablas = {
    val_incidencia: [inc(5, 1500, '90.0000'), inc(8, 1500, '10.0000'), inc(8, 311, '0.0000')],
    fases_alta: fasesBase,
  };
  const v1 = largo('Plantilla Novedades Incidencia V1.xlsx', [
    [1, 1500, 10], [2, 1500, 20], [2, 311, 1], [3, 1500, 30], [4, 1500, 40], [5, 1500, 50], [6, 1500, 60], [7, 1500, 70], [8, 1500, 10],
  ]);
  const r = calcularPlanilla10(paquete(tablas), P, { clientCode: 'FINADIET' }, [v1]);
  const noAplica = (leg, idc = 1500) => { const f = de(r, leg, idc)[0]; return !!f && f.sugerencia === 'explicado' && /No aplica a esta liquidación/.test(f.obs); };
  assert('baja: legajo activo, sin cargar → sigue para revisar', !r.error && de(r, 1, 1500)[0].caso === 'En la planilla y no cargado' && de(r, 1, 1500)[0].sugerencia === null && !noAplica(1), r.error);
  assert('baja: baja el día anterior al inicio del período → no aplica, explicado, con la fecha en día/mes/año',
    noAplica(2) && noAplica(2, 311) && /el legajo es baja del 31\/10\/2026\./.test(de(r, 2, 1500)[0].obs) && de(r, 2, 1500)[0].alerta === true);
  assert('baja: la baja del primer día del mes es del mes → sigue para revisar', de(r, 3, 1500)[0].sugerencia === null && !noAplica(3) && de(r, 3, 1500)[0].caso === 'En la planilla y no cargado');
  assert('baja: la baja dentro del mes → sigue para revisar', de(r, 4, 1500)[0].sugerencia === null && !noAplica(4));
  assert('baja: baja anterior con algo cargado con otro valor → sigue para revisar y el texto dice la baja',
    de(r, 5, 1500)[0].caso === 'Cargado con otro valor' && de(r, 5, 1500)[0].sugerencia === null && de(r, 5, 1500)[0].diferencia === 40
    && /El legajo figura con baja el 10\/08\/2026 en Meta4 \(antes del período\)\./.test(de(r, 5, 1500)[0].obs) && !/No aplica/.test(de(r, 5, 1500)[0].obs), de(r, 5));
  assert('baja: un reingreso (una fase cerrada y otra abierta) es un legajo activo', de(r, 6, 1500)[0].sugerencia === null && !noAplica(6));
  assert('baja: con dos fases cerradas vale la última baja', noAplica(7) && /baja del 30\/06\/2026/.test(de(r, 7, 1500)[0].obs));
  assert('baja: baja anterior con lo cargado igual a la planilla no es hallazgo', de(r, 8, 1500).length === 1 && !de(r, 8, 1500)[0].alerta);
  assert('baja: los que no aplican siguen contando como no cargados y como legajo a mirar; se cuentan aparte',
    r.conteos.noCargados === 7 && r.conteos.noCargadosBaja === 3 && r.conteos.alertas === 7 && r.conteos.evaluados === 8, r.conteos);
  assert('baja: el resumen y la ficha dicen cuántos no aplican',
    r.notas.some(n => /7 no cargados \(3 de legajos que ya eran baja antes del mes: no aplican\)/.test(n)) && r.fichas.some(f => f.label === 'No cargados' && /3 de legajos que ya eran baja/.test(f.sub)), r.notas);
  assert('baja: la nota dice el criterio, cuántas novedades, cuántos legajos y la fecha de cada baja',
    r.notas.some(n => /confirmado por Guille el 05\/12\/2026.*3 novedades de la planilla que no están cargadas son de 2 legajos que ya eran baja \(2 baja del 31\/10\/2026, 7 baja del 30\/06\/2026\)/.test(n)), r.notas);

  // Sin fases de alta no se sabe quién es baja: nada sale como "no aplica".
  const sinFases = { val_incidencia: tablas.val_incidencia, empleados: [1, 2, 3, 4, 5, 6, 7, 8].map(l => ({ ID_EMPLEADO: String(l) })) };
  const rSin = calcularPlanilla10(paquete(sinFases), P, { clientCode: 'FINADIET' }, [v1]);
  assert('baja: sin la tabla de fases de alta nada sale como "no aplica" (no se supone la baja) y la tabla está declarada opcional',
    !rSin.error && de(rSin, 2, 1500)[0].sugerencia === null && de(rSin, 2, 1500)[0].caso === 'En la planilla y no cargado' && rSin.conteos.noCargadosBaja === 0
    && !rSin.notas.some(n => /ya eran? baja/.test(n))
    && NECESIDADES_PLANILLAS.m4p_planilla_novedades.opcionales.some(o => o.tabla === 'fases_alta' && /no aplica/.test(o.sinElla) && o.falta({ tablas: {} })), rSin.error);
  // Una fase con la fecha de baja ilegible no alcanza para decir que es baja.
  const rIleg = calcularPlanilla10(paquete({ ...tablas, fases_alta: [...fasesBase.filter(f => f.ID_EMPLEADO !== '2'), { ...fase(2), FEC_BAJA: 'ayer' }] }), P, { clientCode: 'FINADIET' }, [v1]);
  assert('baja: una fecha de baja que no se puede leer no se toma como baja', de(rIleg, 2, 1500)[0].sugerencia === null);

  // La misma regla en el control de ausencias (430 es ausencia en el formato).
  const r12 = calcularPlanilla12(paquete(tablas), P, { clientCode: 'FINADIET' }, [largo('Plantilla Novedades Incidencia V1.xlsx', [[2, 430, 1]])]);
  assert('baja, ausencias: la ausencia sin cargar de un legajo que ya era baja también sale como "no aplica"',
    !r12.error && de(r12, 2, 430)[0]?.sugerencia === 'explicado' && /No aplica a esta liquidación: el legajo es baja del 31\/10\/2026/.test(de(r12, 2, 430)[0].obs)
    && r12.conteos.noCargadosBaja === 1 && r12.notas.some(n => /1 no cargadas \(1 de legajos que ya eran baja/.test(n)) && r12.notas.some(n => /Legajos con baja en Meta4 antes del inicio del período/.test(n)), r12.notas);
}

// ── entregables-9: FINADIET, novedades de una baja (una sola persona) ────────
// El legajo está escrito una vez en D1; cada fila es un concepto con su importe.
// Después de una fila en blanco la misma tabla viene repetida en otro orden.

{
  const aoa = (filas) => XLSX.utils.aoa_to_sheet(filas, { cellDates: false });
  const serie = (a, m, d) => Date.UTC(a, m - 1, d) / 86400000 + 25569;
  const libroAoa = (nombre, hojas) => {
    const wb = XLSX.utils.book_new();
    for (const [n, { filas, fechas = [] }] of Object.entries(hojas)) {
      const ws = aoa(filas);
      for (const dir of fechas) ws[dir].z = 'dd/mm/yyyy';      // la celda de fecha, como la guarda Excel
      XLSX.utils.book_append_sheet(wb, ws, n);
    }
    return { nombre, bytes: new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })) };
  };
  const deBaja = ({ legajo = 4, fecha = serie(2026, 11, 15), filas = [[1500, 100], [430, 2], [311, 30]], repetida = true } = {}) => libroAoa('Novedades baja ERVITI.xlsx', { Hoja1: {
    filas: [
      ['CONCEPTO', 'IMPORTE', null, legajo, 'Renuncia', fecha],
      ...filas,
      [],
      ...(repetida ? [[4, 'ERVITI WALTER', null, null, null, 311, null, null, 30], [4, 'ERVITI WALTER', null, null, null, 1500, null, null, 100]] : []),
    ],
    fechas: fecha === null ? [] : ['F1'],
  } });
  const tablas = {
    val_incidencia: [
      inc(4, 1500, '100.0000'), inc(4, 430, '3.0000'),         // 1500 igual; 430 con otro valor; 311 sin cargar
      inc(4, 9999, '15.0000'),                                 // cargado al mismo legajo en un concepto que la hoja no trae
      inc(1, 1500, '70.0000'), inc(1, 311, '1.0000'),          // otros legajos con los mismos conceptos cargados
    ],
    fases_alta: [fase(1), fase(4, '2026-11-15')],
  };
  const p = paquete(tablas);
  const plan = leerPlanillas([deBaja()], 'FINADIET', P);
  assert('una persona: el archivo se reconoce por el nombre y la hoja, y toma el legajo de la celda fija en todas las filas',
    !plan.error && plan.archivos.length === 1 && /una baja/.test(plan.archivos[0].formato) && plan.filas.length === 3 && plan.filas.every(f => f.legajo === '4'), plan.avisos);
  assert('una persona: cada fila es un concepto con su importe, y la celda de origen es la del importe',
    plan.filas.map(f => `${f.concepto}=${f.valor}@${f.celda}`).join() === '1500=100@B2,430=2@B3,311=30@B4', plan.filas);
  assert('una persona: la tabla termina en la primera fila en blanco; la tabla repetida de abajo no se lee (no se cuenta dos veces) y la nota dice cuántas filas son',
    plan.notas.some(n => /planilla de una sola persona: legajo 4, leído de una celda fija; cubre sólo las novedades de ese legajo; 2 filas con algo escrito debajo de la tabla que no se leen \(filas 6, 7\)/.test(n)), plan.notas);
  assert('una persona: la hoja no dice qué conceptos cubre la planilla', plan.cubiertos.size === 0);
  assert('una persona: el mes sale de la fecha de la baja (F1)', plan.notas.some(n => /mes de la planilla: noviembre de 2026/.test(n)) && plan.avisos.length === 0, plan.notas);

  const r = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [deBaja()]);
  assert('una persona: igual, otro valor y no cargado, como cualquier novedad', !r.error && !de(r, 4, 1500)[0].alerta && de(r, 4, 1500)[0].planilla === 100
    && de(r, 4, 430)[0].caso === 'Cargado con otro valor' && de(r, 4, 430)[0].diferencia === 1 && de(r, 4, 311)[0].caso === 'En la planilla y no cargado', r.error);
  assert('una persona: la baja es del mes, así que lo no cargado sigue para revisar', de(r, 4, 311)[0].sugerencia === null);
  assert('una persona: no hace que se marque "cargado sin planilla" en los demás legajos ni en otros conceptos del mismo legajo',
    de(r, 1).length === 0 && de(r, 4, 9999).length === 0 && r.conteos.sinPlanilla === 0 && r.conteos.evaluados === 1, r.conteos);

  // Junto con la plantilla general: la plantilla sí cubre sus conceptos; la hoja de la baja suma sus filas al legajo.
  const v1 = largo('Plantilla Novedades Incidencia V1.xlsx', [[1, 1500, 70]]);
  const rDos = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [v1, deBaja()]);
  assert('una persona + plantilla general: se leen las dos, cada una con su formato', !rDos.error && rDos.conteos.archivos === 2 && !de(rDos, 1, 1500)[0].alerta && !de(rDos, 4, 1500)[0].alerta && de(rDos, 4, 1500)[0].planilla === 100, rDos.error);

  // Lo que no se adivina.
  const rVacia = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [v1, deBaja({ legajo: null })]);
  assert('una persona: sin legajo en la celda fija la hoja no se lee y sale un aviso que dice qué se esperaba',
    de(rVacia, 4, 311).length === 0 && rVacia.filas.some(f => f.aviso && /en la celda D1 de la hoja "Hoja1" se esperaba el legajo y se encontró la celda vacía/.test(f.obs)) && rVacia.fueraDeLegajo.length > 0, rVacia.filas.filter(f => f.aviso));
  const rTexto = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [v1, deBaja({ legajo: 'ver mail' })]);
  assert('una persona: un texto en la celda del legajo tampoco se lee', rTexto.filas.some(f => f.aviso && /se esperaba el legajo y se encontró "ver mail"/.test(f.obs)) && de(rTexto, 4, 311).length === 0);
  const rMes = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [deBaja({ fecha: serie(2026, 10, 15) })]);
  assert('una persona: una baja de otro mes se compara igual pero sale el aviso del mes', rMes.conteos.avisosLectura === 1 && rMes.filas.some(f => f.aviso && /octubre de 2026/.test(f.obs)), rMes.filas.filter(f => f.aviso));
  const rRaro = calcularPlanilla10(p, P, { clientCode: 'FINADIET' }, [deBaja({ filas: [[1500, 100], ['Total', 100], [311, 'a confirmar']], repetida: false })]);
  assert('una persona: un código o un importe que no se puede leer sale como aviso, no como cero',
    rRaro.filas.filter(f => f.aviso && /no se pud(o|ieron) leer/.test(f.obs)).length === 2 && de(rRaro, 4, 311).length === 0 && !de(rRaro, 4, 1500)[0].alerta, rRaro.filas.filter(f => f.aviso));

  // El formato, tal como está escrito.
  const fBaja = FORMATOS_PLANILLAS.FINADIET.formatos.find(f => /una baja/.test(f.nombre));
  assert('una persona: el formato lleva la celda del legajo y no una columna de legajo', fBaja.hojas[0].celda_legajo === 'D1' && !('col_legajo' in fBaja.hojas[0]) && fBaja.hojas[0].col_codigo === 'A' && fBaja.hojas[0].col_valor === 'B');

  // ── entregables-9: FINADIET, anticipo de comisiones (ancho, una columna, sin código) ──
  const CON_2999 = [...CONCEPTOS, { ID_CONCEPTO: '2999', NOMBRE_LARGO: 'ANTICIPO COMISIONES', N_ACUMULADO: '' }];
  const comisiones = (titulos = ['Legajo', 'Apellido y nombre', 'Adelanto Comisiones']) => libroAoa('Ant. Comisiones 11-26.xlsx', { Hoja1: { filas: [
    titulos,
    [1, 'SILVA SANTIAGO', 5000],
    [2, 'LUCCHETTI CRISTIAN', 3000],
    ['0003', 'CVITANICH DARIO', 2000],
    [5, 'DATOLO JESUS', null],
  ] } });
  const tCom = {
    conceptos: CON_2999,
    val_incidencia: [
      inc(1, 2999, '5000.0000', '2026-11-10', '2026-11-10'),   // igual, con vigencia de un día (la fecha de pago)
      inc(2, 2999, '3500.0000', '2026-11-10', '2026-11-10'),   // otro valor
      inc(6, 2999, '1000.0000', '2026-11-10', '2026-11-10'),   // cargado y no está en la planilla
      inc(6, 1500, '10.0000'),                                 // otro concepto: la planilla no lo cubre
    ],
    fases_alta: [1, 2, 3, 5, 6].map(l => fase(l)),
  };
  const rc = calcularPlanilla10(paquete(tCom), P, { clientCode: 'FINADIET' }, [comisiones()]);
  assert('anticipo de comisiones: la columna sin código se compara contra el concepto que dice el formato (2999)',
    !rc.error && de(rc, 1, 2999)[0] && !de(rc, 1, 2999)[0].alerta && de(rc, 1, 2999)[0].planilla === 5000 && /2999 ANTICIPO COMISIONES/.test(de(rc, 1, 2999)[0].concepto), rc.error);
  assert('anticipo de comisiones: otro valor, no cargado y cargado sin planilla', de(rc, 2, 2999)[0].diferencia === 500 && de(rc, 3, 2999)[0].caso === 'En la planilla y no cargado'
    && de(rc, 6, 2999)[0].caso === 'Cargado sin estar en la planilla' && de(rc, 6, 1500).length === 0 && de(rc, 5).length === 0, rc.filas);
  assert('anticipo de comisiones: el origen dice la celda y la unidad', /5\.000,00 pesos en Ant\. Comisiones 11-26\.xlsx, hoja "Hoja1", celda C2/.test(de(rc, 1, 2999)[0].origen), de(rc, 1, 2999)[0].origen);
  assert('anticipo de comisiones: el formato no dice el mes, y la nota avisa que no se comparó con el período (no se adivina del nombre)',
    rc.notas.some(n => /Ant\. Comisiones 11-26\.xlsx.*el formato no dice dónde está el mes de la planilla: no se comparó con el período/.test(n)) && rc.conteos.avisosLectura === 0, rc.notas);
  assert('anticipo de comisiones: la columna del nombre es informativa (no sale como columna sin concepto)', !rc.notas.some(n => /Columnas de la planilla sin concepto/.test(n)));
  const rCorrida = calcularPlanilla10(paquete(tCom), P, { clientCode: 'FINADIET' }, [comisiones(['Legajo', 'Apellido y nombre', 'Premio'])]);
  assert('anticipo de comisiones: si el título de la columna cambió, la planilla no se lee y el control no corre en verde',
    /^Sin controlar: ninguna planilla de novedades reconocida.*en la celda C1 de la hoja "Hoja1" se esperaba un texto como "\^adelanto com" y se encontró "Premio"/.test(rCorrida.error) && rCorrida.sinComparables === true, rCorrida.error);
  const r12c = calcularPlanilla12(paquete(tCom), P, { clientCode: 'FINADIET' }, [comisiones()]);
  assert('anticipo de comisiones: no es una ausencia; el control de ausencias no la mira y dice que no aplica (Guille, 07/12/2026)', !r12c.error && r12c.conteos.ausencias === 0 && r12c.sinComparables === false && /no aplica/.test(r12c.sinDato), r12c.conteos);
  assert('formatos: FINADIET tiene los tres (plantilla general, novedades de una baja, anticipo de comisiones) y GSMA ya tiene el suyo',
    FORMATOS_PLANILLAS.FINADIET.formatos.length === 3 && clientesConFormato().includes('GSMA') && !('_GSMA_pendiente' in FORMATOS_PLANILLAS));
}

// ── Legajo de Meta4 tomado de una tabla del paquete y columnas en dólares: GSMA ──
// Respuestas de Guille del 06 y 07/12/2026. La planilla trae el número de
// empleado del cliente; el legajo de Meta4 sale de una tabla del paquete (la que
// dice el formato). Dos columnas vienen en dólares y se comparan en pesos con el
// tipo de cambio escrito en la misma hoja.

{
  const eq = FORMATOS_PLANILLAS.GSMA.formatos[0].hojas[0].equivalencia_legajo;
  const TABLA = eq.tabla;
  // una celda en null en `extra` es una celda vacía
  const inputs = (extra = {}) => libro('GSMA AR inputs Nov 2026.xlsx', { 'Input Sheet': Object.fromEntries(Object.entries({
    A1: 'Argentina', A2: dia(2026, 11, 1),
    ...tabla('A', 3, [['Employee ID', 'Name', 'Cost center', 'Comments', 'Teletrabajo']]), K3: 'Director Allowance (USD)', L3: 'Commission (in USD)',
    ...tabla('A', 4, [[700001, 'DATOLO JESUS', 'CC1', null, 1000], [700002, 'URZI AGUSTIN', 'CC1', null, 2000]]),
    K4: 100, L5: 10.5,
    I16: 'USS', J16: 1500,
    ...extra,
  }).filter(([, v]) => v !== null)) });
  const sap = (clave, leg) => ({ ID_EMPLEADO: String(leg), [eq.col_clave]: String(clave) });
  const tablas = {
    val_incidencia: [inc(1, 4013, '1000.0000'), inc(2, 4013, '2000.0000'), inc(1, 1062, '150000.0000'), inc(2, 3000, '15000.0000')],
    fases_alta: [fase(1), fase(2)],
  };
  const conTabla = paquete({ ...tablas, [TABLA]: [sap(700001, 1), sap(700002, 2), sap('', 3)] });
  const ctx = { clientCode: 'GSMA' };

  // ── equivalencia por tabla ──
  assert('equivalencia por tabla: la tabla y las columnas que nombra el formato son de las que la app lee del paquete (si no, vendría el csv y saldría igual el [FALTA])',
    PAQUETE_TABLAS[TABLA]?.extra === true && [eq.col_clave, eq.col_legajo].every(c => PAQUETE_TABLAS[TABLA].columnas.includes(c)), TABLA);
  const r = calcularPlanilla10(conTabla, P, ctx, [inputs()]);
  assert('equivalencia por tabla: el número de empleado del cliente se pasa a legajo con la tabla del paquete, y la nota dice de dónde salió',
    !r.error && de(r, 1, 4013).length === 1 && !de(r, 1, 4013)[0].alerta && de(r, 2, 4013)[0].planilla === 2000 && r.conteos.avisosLectura === 0
    && r.notas.some(n => new RegExp(`legajo de Meta4 tomado de la tabla ${TABLA}\\.csv del paquete de Meta4 \\(columna ${eq.col_clave} → ${eq.col_legajo}\\) \\(2 equivalencias\\)`).test(n)), r.error || r.notas);
  const rSinTabla = calcularPlanilla10(paquete(tablas), P, ctx, [inputs()]);
  assert('equivalencia por tabla: si la tabla no vino en el paquete, la planilla no se lee y el control dice qué falta (un [FALTA], no un error del programa)',
    new RegExp(`^Sin controlar: ninguna planilla de novedades reconocida.*\\[FALTA: la tabla ${TABLA}\\.csv en el paquete, con la columna ${eq.col_clave} \\(en Meta4: .+\\): de ahí sale el legajo de Meta4 de cada número de empleado del cliente\\]`).test(rSinTabla.error)
    && rSinTabla.sinComparables === true, rSinTabla.error);
  const rSinCol = calcularPlanilla10(paquete({ ...tablas, [TABLA]: [{ ID_EMPLEADO: '1' }, { ID_EMPLEADO: '2' }] }), P, ctx, [inputs()]);
  assert('equivalencia por tabla: si la tabla vino sin la columna, tampoco se lee, y dice qué columna falta y cuántas filas trae la tabla',
    new RegExp(`\\[FALTA: la columna ${eq.col_clave} en ${TABLA}\\.csv del paquete.*la tabla que vino en el paquete tiene 2 filas y no trae esa columna\\]`).test(rSinCol.error), rSinCol.error);
  const rVacia = calcularPlanilla10(paquete({ ...tablas, [TABLA]: [sap('', 1), sap('', 2)] }), P, ctx, [inputs()]);
  assert('equivalencia por tabla: la columna vino pero vacía en todas las filas → no se lee y lo dice', /trae la columna .* pero vacía en sus 2 filas/.test(rVacia.error), rVacia.error);
  const rFalta1 = calcularPlanilla10(paquete({ ...tablas, [TABLA]: [sap(700001, 1)] }), P, ctx, [inputs()]);
  assert('equivalencia por tabla: un empleado de la planilla que no está en la tabla sale como aviso con [FALTA]; el resto se compara',
    !rFalta1.error && de(rFalta1, 1, 4013).length === 1 && rFalta1.filas.some(f => f.aviso && /1 número de empleado del cliente con novedades y sin legajo de Meta4.*700002 en la fila 5.*\[FALTA/.test(f.obs)), rFalta1.error);
  const rChoque = calcularPlanilla10(paquete({ ...tablas, [TABLA]: [sap(700001, 9), sap(700001, 1), sap(700002, 2)] }), P, ctx, [inputs()]);
  assert('equivalencia por tabla: un número de empleado con dos legajos distintos sale como aviso y se toma el último',
    rChoque.filas.some(f => f.aviso && new RegExp(`tabla ${TABLA}\\.csv del paquete.*1 número de empleado tiene dos legajos de Meta4 distintos anotados \\(700001\\); se tomó el último`).test(f.obs)) && de(rChoque, 1, 4013).length === 1);
  const planSin = leerPlanillas([inputs()], 'GSMA', P);
  assert('equivalencia por tabla: leerPlanillas sin las tablas del paquete no adivina: deja el aviso con el [FALTA]', planSin.archivos.length === 0 && planSin.avisos.some(a => /\[FALTA: la tabla /.test(a.texto)));
  assert('equivalencia por tabla: leerPlanillas recibe las tablas del paquete', leerPlanillas([inputs()], 'GSMA', P, { tablas: conTabla.tablas }).archivos.length === 1);

  // ── columnas en dólares ──
  assert('dólares: el valor esperado en pesos es dólares × el tipo de cambio de la planilla (100 × 1.500 = 150.000 y 10,5 × 1.500 = 15.750)',
    de(r, 1, 1062)[0]?.planilla === 150000 && !de(r, 1, 1062)[0].alerta && de(r, 2, 3000)[0]?.planilla === 15750 && de(r, 2, 3000)[0].alerta && de(r, 2, 3000)[0].diferencia === -750, de(r, 2, 3000));
  assert('dólares: el origen dice los dólares, el tipo de cambio usado y de qué celda salió',
    /100,00 por el tipo de cambio 1\.500 \(Input Sheet!J16\) = 150\.000,00 pesos en GSMA AR inputs Nov 2026\.xlsx, hoja "Input Sheet", celda K4/.test(de(r, 1, 1062)[0].origen), de(r, 1, 1062)[0].origen);
  assert('dólares: la nota y el resumen del 10 dicen el tipo de cambio usado, y las columnas en dólares no van con las "cuentas del cliente"',
    r.notas.some(n => /Columnas en dólares de GSMA AR inputs Nov 2026\.xlsx: se comparan convirtiendo a pesos.*TC 1\.500 de Input Sheet!J16 \(se lee de esa celda en cada corrida, no es un número fijo\).*K "Director Allowance \(USD\)" contra el concepto 1062.*L "Commission \(in USD\)" contra el concepto 3000/.test(n))
    && /; columnas en dólares convertidas con TC 1\.500 de Input Sheet!J16\.$/.test(r.notas.find(n => /novedades de la planilla \(1 archivo\)/.test(n))) && !r.notas.some(n => /Cuentas específicas del cliente/.test(n)), r.notas);
  const rDec = calcularPlanilla10(conTabla, P, ctx, [inputs({ J16: 1570.25 })]);
  assert('dólares: un tipo de cambio con decimales se usa entero y se escribe sin ceros de más (1.570,25)', de(rDec, 1, 1062)[0].planilla === 157025 && rDec.notas.some(n => /TC 1\.570,25 de/.test(n)));
  for (const [caso, extra, motivo] of [
    ['el rótulo que acompaña al tipo de cambio dice otra cosa', { I16: 'Total' }, /la celda I16, que acompaña al tipo de cambio y tenía que decir algo como "\^uss\$", dice "Total"/],
    ['la celda del rótulo está vacía', { I16: null }, /la celda I16, que acompaña al tipo de cambio .* está vacía/],
    ['la celda del tipo de cambio está vacía', { J16: null }, /la celda J16 está vacía/],
    ['la celda del tipo de cambio trae un texto', { J16: 'a confirmar' }, /la celda J16 dice "a confirmar" y no es un número mayor que cero/],
    ['el tipo de cambio es cero', { J16: 0 }, /la celda J16 dice "0" y no es un número mayor que cero/],
  ]) {
    const rr = calcularPlanilla10(conTabla, P, ctx, [inputs(extra)]);
    const aviso = rr.filas.filter(f => f.aviso).map(f => f.obs);
    assert(`dólares, ${caso}: esas columnas no se comparan y sale UN aviso con [FALTA] (no además "columna sin concepto"); el resto se compara`,
      !rr.error && de(rr, 1, 4013).length === 1 && de(rr, 1, 1062).length === 0 && de(rr, 2, 3000).length === 0 && rr.conteos.avisosLectura === 1 && aviso.length === 1 && motivo.test(aviso[0])
      && /no se pudo leer el tipo de cambio de Input Sheet!J16 .*Las columnas en dólares no se compararon: K "Director Allowance \(USD\)" \(concepto 1062\); L "Commission \(in USD\)" \(concepto 3000\); tienen 2 celdas con dato\. \[FALTA: el tipo de cambio en esa celda de la planilla\]/.test(aviso[0])
      && !rr.notas.some(n => /Columnas de la planilla sin concepto/.test(n)) && rr.fueraDeLegajo.length === 1
      && rr.notas.some(n => /Columnas en dólares de .*NO se compararon porque no se pudo leer el tipo de cambio/.test(n))
      && /columnas en dólares sin comparar: no se pudo leer el TC de Input Sheet!J16\.$/.test(rr.notas.find(n => /novedades de la planilla \(1 archivo\)/.test(n))), aviso);
  }
  const rTit = calcularPlanilla10(conTabla, P, ctx, [inputs({ K3: 'Director Allowance (ARS)' })]);
  assert('dólares: si el título de la columna en dólares cambió, la planilla no se lee', /la columna K de la hoja "Input Sheet" tenía que ser/.test(rTit.error), rTit.error);
}

// ── Un concepto marcado como ausencia en una hoja y sin marcar en otra ───────
// No hay un cliente con esa forma: se arma un formato de prueba, que se saca al terminar.

{
  FORMATOS_PLANILLAS.PRUEBA = { formatos: [{ nombre: 'De prueba (dos hojas)', hojas: [
    { hoja: '^ausencias$', tipo: 'ancho', fila_encabezados: 2, fila_codigos: 1, encabezados: { A: '^legajo$' }, col_legajo: 'A', columnas_ausencia: ['B'] },
    { hoja: '^otros$', tipo: 'ancho', fila_encabezados: 2, fila_codigos: 1, encabezados: { A: '^legajo$' }, col_legajo: 'A' },
  ] }] };
  const dos = libro('Novedades de prueba.xlsx', {
    Ausencias: { B1: 4400, A2: 'Legajo', B2: 'Enfermedad', A3: 1, B3: 2 },
    Otros: { B1: 4400, C1: 1500, A2: 'Legajo', B2: 'Enfermedad (ajuste)', C2: 'Bono', A3: 1, B3: 3, C3: 100 },
  });
  const p = paquete({ val_incidencia: [inc(1, 4400, '5.0000'), inc(1, 1500, '100.0000')], fases_alta: [fase(1)] });
  const r = calcularPlanilla10(p, P, { clientCode: 'PRUEBA' }, [dos]);
  assert('mixto: el concepto marcado como ausencia en una hoja y sin marcar en otra sale como aviso a revisar, y el control no queda limpio',
    !r.error && r.conteos.conceptosMixtos === 1 && r.filas.some(f => f.aviso && /El concepto 4400 DIAS DE ENFERMEDAD viene en la planilla marcado como ausencia en una hoja y sin marcar en otra.*una diferencia de este concepto puede no ser real/.test(f.obs))
    && r.fueraDeLegajo.some(t => /1 concepto marcado como ausencia en una hoja de la planilla y sin marcar en otra/.test(t)), r.filas.filter(f => f.aviso));
  assert('mixto: la fila marcada se cuenta aparte y la que no está marcada se cruza acá contra todo lo cargado del concepto (3 contra 5)',
    r.conteos.ausenciasAparte === 1 && de(r, 1, 4400)[0]?.planilla === 3 && de(r, 1, 4400)[0].cargado === 5 && de(r, 1, 4400)[0].alerta && !de(r, 1, 1500)[0].alerta, de(r, 1));
  const r12 = calcularPlanilla12(p, P, { clientCode: 'PRUEBA' }, [dos]);
  assert('mixto: el 12 compara sólo la fila marcada como ausencia (2 contra 5)', de(r12, 1, 4400)[0]?.planilla === 2 && r12.filas.every(f => f.aviso || f.idc === 4400));
  assert('criterio con nombre desconocido en el formato: frena la lectura y dice cuáles hay, incluido el nuevo', (() => {
    FORMATOS_PLANILLAS.PRUEBA.criterios = { ausencias_en_el_10: true };
    const e = calcularPlanilla10(p, P, { clientCode: 'PRUEBA' }, [dos]).error;
    FORMATOS_PLANILLAS.PRUEBA.criterios = { ausencias_en_planilla_novedades: 'si' };
    const e2 = calcularPlanilla10(p, P, { clientCode: 'PRUEBA' }, [dos]).error;
    return /trae un criterio que no se conoce \("ausencias_en_el_10", en PRUEBA\).*ausencias_en_planilla_novedades/.test(e) && /el criterio "ausencias_en_planilla_novedades" de PRUEBA con un valor que no vale/.test(e2);
  })());
  FORMATOS_PLANILLAS.PRUEBA.criterios = { ausencias_en_planilla_novedades: true, _ausencias_en_planilla_novedades: 'De prueba.' };
  const rSemilla = calcularPlanilla10(p, P, { clientCode: 'PRUEBA' }, [dos]);
  assert('ausencias también en el 10 (valor que trae el formato del cliente): se cruzan todas juntas (2 + 3 contra 5), sin aviso de mixto, y sale como específico del cliente',
    de(rSemilla, 1, 4400)[0]?.planilla === 5 && !de(rSemilla, 1, 4400)[0].alerta && rSemilla.conteos.conceptosMixtos === 0 && rSemilla.conteos.ausenciasAparte === 0
    && rSemilla.parametrosCliente.some(x => x.nombre === 'planilla_ausencias_en_planilla_novedades' && x.valor === true && x.aRevisar), rSemilla.parametrosCliente);
  delete FORMATOS_PLANILLAS.PRUEBA;
  assert('el formato de prueba no queda cargado', !clientesConFormato().includes('PRUEBA'));
}

// ── Lo que la planilla trae y no se leía: hojas con otro nombre y filas sin legajo ──

{
  const avisos = (r) => r.filas.filter(f => f.aviso).map(f => f.obs).join(' | ');
  const mes = (extra = {}) => ({ ...tabla('A', 1, [[null, null, null, 1500, null, null, null, 4400, 311]]),
    ...tabla('A', 2, [['CID', 'Leg.', 'CC', 'Bono', 'ID', 'Nombre', 'Vendor', 'Enfermedad', 'Asistencia perfecta'],
      [901, 1, 'V01', 100, 'x1', 'SILVA SANTIAGO', 'p1', 2, 'SI'], [902, 2, 'V01', null, 'x2', 'ERVITI WALTER', 'p1', null, 'NO']]), ...extra });
  const vac = tabla('B', 3, [['Leg.', 'Nombre', 'Días a gozar'], [1, 'SILVA SANTIAGO', 14], [2, 'ERVITI WALTER', 7]]);
  const p = paquete({ val_incidencia: [inc(1, 1500, 100), inc(1, 4400, 2), inc(1, 311, 1), inc(1, 3550, 14), inc(2, 3550, 21)], fases_alta: [fase(1), fase(2)] });
  const campari = (hojas, calc = calcularPlanilla10) => calc(p, P, { clientCode: 'CAMPARI' }, [libro('Novedades Efectivos.xlsx', hojas)]);

  // El legajo 2 pidió 7 días y le cargaron 21: con la hoja renombrada no se veía en ningún lado.
  assert('hoja opcional con su nombre: la diferencia de vacaciones se ve', de(campari({ NOVIEMBRE: mes(), Vacaciones: vac }, calcularPlanilla12), 2, 3550)[0]?.alerta);
  const r = campari({ NOVIEMBRE: mes(), 'Vacaciones Nov': vac });
  assert('hoja opcional con otro nombre: sale como aviso con el nombre, dice qué hoja falta y el control no queda limpio',
    /la hoja "Vacaciones Nov" \(3 filas con datos\) no se leyó/.test(avisos(r)) && /ni "vacaciones"/.test(avisos(r)) && r.conteos.avisosLectura === 1 && !!r.fueraDeLegajo?.length, avisos(r));
  assert('…y el control de ausencias, que es el que la necesitaba, tampoco', campari({ NOVIEMBRE: mes(), 'Vacaciones Nov': vac }, calcularPlanilla12).fueraDeLegajo?.length === 1);
  const dos = campari({ NOVIEMBRE: mes(), Vacaciones: vac, 'VACACIONES ': vac });
  assert('dos hojas que pueden ser la misma opcional: no se elige ninguna y se dice', /"Vacaciones" y "VACACIONES " pueden ser la hoja de vacaciones\. No se leyó ninguna/.test(avisos(dos)), avisos(dos));
  const texto = campari({ NOVIEMBRE: mes(), Aclaraciones: { A1: 'Cualquier duda, avisar', A2: 'Gracias' } });
  assert('una hoja de texto suelto no es un aviso: sólo la nombra la nota', texto.conteos.avisosLectura === 0 && texto.notas.some(n => /la hoja "Aclaraciones" no se lee como novedades/.test(n)), avisos(texto));

  // Las que no se leen a propósito están declaradas en el formato, cada una con su porqué.
  assert('formatos: cada hoja ignorada a propósito dice por qué', clientesConFormato().every(c => FORMATOS_PLANILLAS[c].formatos.every(f => (f.hojas_ignoradas || []).every(h => h.hoja && h.porque))));
  const piano = { NOVEDADES: { ...tabla('A', 1, [['Employee Number', 'Name', 'Department']]), H1: 'Bono', I1: 'On call', L1: 'Feriado trabajado (hs)', M1: 'Bono transporte', N1: 'Vacaciones', S1: 'Extra Salary', A2: 5001, B2: 'URZI AGUSTIN', L2: 16 },
    SALARIOS: { A1: 'Employee Number', B1: 'Name', A2: 5001, R2: 1 } };
  const pP = paquete({ val_incidencia: [inc(1, 4450, 2)], fases_alta: [fase(1)] });
  const correrPiano = (hojas) => calcularPlanilla10(pP, P, { clientCode: 'PIANO' }, [libro('Novedades Piano November 2026.xlsx', hojas)]);
  const conDetalle = tabla('A', 1, [['Employee Number', 'Horas'], [5001, 16]]);
  assert('hojas ignoradas a propósito (Feriados y Bono de PIANO) y la de la equivalencia: sin aviso', correrPiano({ ...piano, Feriados: conDetalle, Bono: conDetalle }).conteos.avisosLectura === 0, avisos(correrPiano({ ...piano, Feriados: conDetalle })));
  assert('…y otra hoja con una tabla sí avisa', /la hoja "Premios" .* no se leyó/.test(avisos(correrPiano({ ...piano, Premios: conDetalle }))));

  // Una novedad de alguien a quien el cliente no le puso el legajo no es un total.
  const pU = paquete({ val_incidencia: [inc(1, 1500, 100)], fases_alta: [fase(1), fase(2)] });
  const sinLeg = calcularPlanilla10(pU, P, { clientCode: 'FINADIET' }, [libro('Plantilla Novedades Incidencia V1.xlsx', { Novedades: { ...LARGO_FIJO, C77: 1, H77: 1500, K77: 100, D78: 'ERVITI WALTER', H78: 1500, K78: 250000 } })]);
  assert('largo: una fila con código y valor y el legajo vacío es un aviso con la fila, y no nombra a la persona',
    /hoja "Novedades": 1 fila trae una novedad y tiene el legajo vacío \(fila 78\)\. Esa novedad no se comparó/.test(avisos(sinLeg)) && !/ERVITI/.test(JSON.stringify(sinLeg)) && sinLeg.conteos.avisosLectura === 1, avisos(sinLeg));
  const totalLargo = calcularPlanilla10(pU, P, { clientCode: 'FINADIET' }, [libro('Plantilla Novedades Incidencia V1.xlsx', { Novedades: { ...LARGO_FIJO, C77: 1, H77: 1500, K77: 100, K78: 100 } })]);
  assert('largo: un total (valor sin código) sigue siendo una nota, no un aviso', totalLargo.conteos.avisosLectura === 0, avisos(totalLargo));

  const ancho = (filas) => calcularPlanilla10(pU, P, { clientCode: 'COPETRO' }, [libro('NOVEDADES JORNALIZ 1 Q Noviembre 2026.xlsx', ANCHO(filas))]);
  const anchoSin = ancho([[3, 1, 'SILVA SANTIAGO', null, 100], [4, null, 'ERVITI WALTER', 88], [5, null, 'TOTAL', 88, 100], [6, null, null, 88, 100]]);
  assert('ancho: con nombre y horas y sin legajo es un aviso; el TOTAL y el total sin rótulo, no',
    /1 fila trae una novedad y tiene el legajo vacío \(fila 4\)/.test(avisos(anchoSin)) && anchoSin.conteos.avisosLectura === 1, avisos(anchoSin));
  // La fila sin legajo no puede hacer de "total": correría el corte y lo de abajo pasaría por estar debajo del total.
  const sinCorte = campari({ NOVIEMBRE: mes({ B4: '', D4: 50, A5: 903, B5: 3, D5: 70, F5: 'CVITANICH DARIO' }) });
  assert('la fila sin legajo no hace de total: lo que sigue no queda "debajo del total"', /legajo vacío/.test(avisos(sinCorte)) && !sinCorte.notas.some(n => /debajo del total/.test(n)), sinCorte.notas);
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ok, ${fail} fallaron`);
if (fail) process.exit(1);
