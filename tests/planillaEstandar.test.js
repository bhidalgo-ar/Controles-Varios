// planillaEstandar.test.js — La planilla estándar de novedades: se compara contra Meta4 y se comprueba contra la del cliente.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/planillaEstandar.test.js
//
// Datos inventados: legajos 1 a 9, importes redondos, nombres de jugadores de Banfield.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;
globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

const { armarPaquete: _armarPaquete } = await import('./js/controls/meta4Paquete.js');
const { calcularPlanilla10: _p10, calcularPlanilla12: _p12 } = await import('./js/controls/meta4PaquetePlanillas.js');
const { legajosAlertaIncoherente } = await import('./tests/helpers/legajosAlerta.js');
const { vigilar, sinDeclarar } = await import('./tests/helpers/tablasLeidas.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}
const revisar = (correr) => {
  const { res, tablas } = sinDeclarar(correr);
  if (tablas.length) assert(`${res.controlId} declara todas las tablas que lee`, false, tablas);
  const problema = legajosAlertaIncoherente(res);
  if (problema) assert('legajosAlerta coincide con sus alertas', false, problema);
  return res;
};
const P = '2026-11';
const p10 = (p, archivos, clientCode = 'MARVAL') => revisar(() => _p10(p, P, { clientCode }, archivos));
const p12 = (p, archivos, clientCode = 'MARVAL') => revisar(() => _p12(p, P, { clientCode }, archivos));

function libro(nombre, hojas) {
  const wb = XLSX.utils.book_new();
  for (const [n, filas] of Object.entries(hojas)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), n);
  return { nombre, bytes: new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })) };
}

// ── La planilla del cliente, su estándar y lo cargado en Meta4 ───────────────

const CLIENTE = {
  'NOVEDADES ': [
    ['Employee Number', 'Name', 'Bono', 'Feriado (hs)', 'Vacaciones', 'Puesto nuevo', 'Comentario'],
    [5001, 'URZI AGUSTIN', 1200, 16, null, null, null],
    [5002, 'CARRANZA JULIAN', 600, null, 5, 'Senior', null],
    [5003, 'ERVITI WALTER', null, null, null, null, null],
    [null, 'Total', 1800, 16, 5, null, null],
  ],
  SALARIOS: [
    ['Employee Number', 'Name', 'Base anterior', 'Sueldo', 'Retro'],
    [5001, 'URZI AGUSTIN', 90000, 100000.4, 10000.3],
    [5002, 'CARRANZA JULIAN', 80000, 85000, null],
  ],
};
const CAB = ['Legajo', 'N° de empleado', 'Nombre', 'Novedad', 'Dato del cliente', 'Unidad', 'Desde', 'Hasta', 'Detalle', 'Pestaña de origen', 'Celda', 'Dónde va en Meta4', 'Concepto Meta4', 'Valor para Meta4', 'Concepto Axton', 'Valor para Axton'];
const U = ['0001', 5001, 'URZI AGUSTIN'], C = ['0002', 5002, 'CARRANZA JULIAN'];
const FILAS = [
  [...U, 'Bono', 1200, 'pesos', '01/11/2026', '30/11/2026', '', 'NOVEDADES', 'C2', 'Novedad', 3119, 1300, 2500, 1200],
  [...U, 'Feriado trabajado', 16, 'horas', '01/11/2026', '30/11/2026', '', 'NOVEDADES', 'D2', 'Novedad', 4450, 2, 1239, 2],
  [...C, 'Bono', 600, 'pesos', '01/11/2026', '30/11/2026', '', 'NOVEDADES', 'C3', 'Novedad', 3119, 650, 2500, 600],
  [...C, 'Vacaciones', 5, 'días', '09/11/2026', '13/11/2026', '', 'NOVEDADES', 'E3', 'Novedad', 3550, 5, 2252, 5],
  [...C, 'Cambio de puesto', null, 'texto', '01/11/2026', null, 'Senior (antes: Junior)', 'NOVEDADES', 'F3', 'Ficha', null, null, 'En el legajo', null],
  [...U, 'Sueldo nuevo', 100000.4, 'pesos por mes', '01/11/2026', null, '', 'SALARIOS', 'D2', 'Sueldo', 1002, 100000.4, 1000, 100000.4],
  [...C, 'Sueldo nuevo', 85000, 'pesos por mes', '01/11/2026', null, '', 'SALARIOS', 'D3', 'Sueldo', 1002, 85000, 1000, 85000],
  [...U, 'Retroactivo', 10000.3, 'pesos', '01/10/2026', '31/10/2026', '', 'SALARIOS', 'E2', 'Lo calcula Meta4', 1003, 10000.3, '[FALTA: cómo se carga]', null],
];
const CAB_ORIGEN = ['Pestaña', 'Columna', 'Título', 'Novedad', 'Concepto Meta4', 'Números', 'Usados', 'Qué es lo que no se usó', 'Celdas de personas sin usar'];
const ORIGEN = [
  ['NOVEDADES', 'A', 'Employee Number', '', null, 3, 0, 'Número de empleado', ''],
  ['NOVEDADES', 'C', 'Bono', 'Bono', 3119, 3, 2, 'Total de la columna', ''],
  ['NOVEDADES', 'D', 'Feriado (hs)', 'Feriado trabajado', 4450, 2, 1, 'Total de la columna', ''],
  ['NOVEDADES', 'E', 'Vacaciones', 'Vacaciones', 3550, 2, 1, 'Total de la columna', ''],
  ['SALARIOS', 'A', 'Employee Number', '', null, 2, 0, 'Número de empleado', ''],
  ['SALARIOS', 'C', 'Base anterior', '', null, 2, 0, 'Sueldo anterior', ''],
  ['SALARIOS', 'D', 'Sueldo', 'Sueldo nuevo', 1002, 2, 2, '', ''],
  ['SALARIOS', 'E', 'Retro', 'Retroactivo', 1003, 1, 1, '', ''],
];
const estandar = (filas = FILAS, origen = ORIGEN, cab = CAB) => libro('Marval planilla estandar 11-2026.xlsx', { Novedades: [cab, ...filas], 'Control de origen': [CAB_ORIGEN, ...origen] });
const cliente = (cambios = {}) => libro('Novedades Noviembre 2026.xlsx', { ...CLIENTE, ...cambios });

const conceptos = [['1002', 'SUELDO'], ['1003', 'SUELDO BASICO'], ['3119', 'PRECIO BONO'], ['3550', 'UNIDADES VACACIONES'], ['4450', 'DIAS FERIADOS']].map(([ID_CONCEPTO, NOMBRE_LARGO]) => ({ ID_CONCEPTO, NOMBRE_LARGO, N_ACUMULADO: '' }));
const inc = (leg, idc, valor) => ({ ID_EMPLEADO: leg, ID_CONCEPTO: String(idc), FEC_INICIO: '2026-11-25 00:00:00', FEC_FIN: '2026-11-25 00:00:00', VALOR: String(valor) });
const sueldo = (leg, valor, ini, fin = '') => ({ ID_EMPLEADO: leg, FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', ID_CONCEPTO: '1002', FEC_INICIO: `${ini} 00:00:00`, FEC_FIN: fin && `${fin} 00:00:00`, VALOR: String(valor) });
const pago = (leg, importe, imput) => ({ ID_EMPLEADO: leg, FEC_PAGO: '2026-11-25 00:00:00', FEC_IMPUTACION: `${imput} 00:00:00`, ID_CONCEPTO: '1003', IMPORTE: String(importe), TIPO: 'H' });
const TABLAS = {
  val_incidencia: [inc('0001', 3119, 1300), inc('0001', 4450, 2), inc('0002', 3119, 650), inc('0002', 3550, 5)],
  val_fase_alta: [sueldo('0001', 90000, '2026-01-01', '2026-10-31'), sueldo('0001', 100000, '2026-11-01'), sueldo('0002', 85000, '2026-11-01')],
  i_acumulado: [pago('0001', 100000, '2026-11-25'), pago('0001', 10000, '2026-10-25'), pago('0002', 85000, '2026-11-25')],
  fases_alta: ['0001', '0002', '0003'].map(l => ({ ID_EMPLEADO: l, FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_BAJA: '' })),
};
const puesto = (leg, id, ini, fin = '') => ({ ID_EMPLEADO: leg, FEC_ALTA_EMPLEADO: '2020-01-01 00:00:00', FEC_INICIO: `${ini} 00:00:00`, FEC_FIN: fin && `${fin} 00:00:00`, ID_PUESTO: id });
Object.assign(TABLAS, {
  puestos: [['1', 'JUNIOR'], ['2', 'SENIOR'], ['3', 'LIDER']].map(([ID_PUESTO, N_PUESTO]) => ({ ID_PUESTO, N_PUESTO })),
  hist_puestos: [puesto('0001', '3', '2020-01-01'), puesto('0002', '1', '2020-01-01', '2026-10-31'), puesto('0002', '2', '2026-11-01'), puesto('0003', '1', '2020-01-01')],
});
const paquete = (cambios = {}) => vigilar(_armarPaquete({ conceptos, ...TABLAS, ...cambios }, {}));
const de = (r, leg, idc) => r.filas.filter(f => String(f.legajo).replace(/^0+/, '') === leg.replace(/^0+/, '') && Number(f.idc) === idc);
const ficha = (r, leg) => r.filas.filter(f => f.ficha && String(f.legajo).replace(/^0+/, '') === leg);
const avisos = (r) => Object.entries(r.detalleFuera).map(([k, d]) => [k, d.tabla?.filas]);

// ── Todo bien ────────────────────────────────────────────────────────────────

const p = paquete();
{
  const r = p10(p, [estandar(), cliente()]);
  assert('un cliente sin formato corre con la planilla estándar', !r.error, r.error);
  assert('coincide todo: tres novedades, dos sueldos, un retroactivo y un cambio de puesto', r.conteos.iguales === 7 && r.conteos.alertas === 0 && r.conteos.novedades === 7, r.conteos);
  assert('la planilla del cliente no se suma: sirve para comprobar, y la nota lo dice', r.notas.some(n => /comprobada contra Novedades Noviembre 2026\.xlsx: 8 de 8 datos son los de la celda que citan/.test(n)) && r.comprobado === '8 de 8 datos comprobados contra la planilla del cliente', [r.notas, r.comprobado]);
  assert('el origen dice la planilla del cliente, la hoja, la celda y lo que dice ahí', /^16,00 \(horas, pasado a Meta4\) = 2,00 en Novedades Noviembre 2026\.xlsx, hoja "NOVEDADES", celda D2$/.test(de(r, '0001', 4450)[0]?.origen), de(r, '0001', 4450));
  assert('el sueldo se compara contra el vigente ese día, y los centavos que Meta4 no guarda no son diferencia', de(r, '0001', 1002)[0]?.cargado === 100000 && de(r, '0001', 1002)[0].caso === 'Igual' && /desde el 01\/11\/2026/.test(de(r, '0001', 1002)[0].concepto));
  assert('el retroactivo se compara contra lo liquidado con esa imputación, sin el sueldo del mes', de(r, '0001', 1003)[0]?.cargado === 10000 && /, retroactivo de octubre de 2026$/.test(de(r, '0001', 1003)[0].concepto) && !de(r, '0001', 1003)[0].alerta);
  assert('el cambio de puesto se compara por nombre contra la ficha, y dice desde cuándo rige', r.fueraDeLegajo.length === 0 && ficha(r, '2')[0]?.caso === 'Igual' && ficha(r, '2')[0].cargado === 'SENIOR' && /rige desde el 01\/11\/2026/.test(ficha(r, '2')[0].obs), [r.fueraDeLegajo, ficha(r, '2')]);
  assert('las vacaciones van en el control de ausencias, no en éste', de(r, '0002', 3550).length === 0 && r.conteos.ausenciasAparte === 1);
  const a = p12(p, [estandar(), cliente()]);
  assert('ausencias: compara las vacaciones y no los sueldos', a.conteos.ausencias === 1 && a.conteos.iguales === 1 && de(a, '0001', 1002).length === 0, a.conteos);
  assert('ausencias: no vuelve a preguntar por los cambios de puesto', a.fueraDeLegajo.length === 0, a.fueraDeLegajo);
}

// ── Lo que está mal en Meta4 ─────────────────────────────────────────────────

{
  const mal = (cambios) => p10(paquete(cambios), [estandar(), cliente()]);
  const viejo = mal({ val_fase_alta: [sueldo('0001', 90000, '2026-01-01'), sueldo('0002', 85000, '2026-11-01')] });
  assert('un aumento que no se cargó: sale con el sueldo viejo', de(viejo, '0001', 1002)[0]?.caso === 'Cargado con otro valor' && de(viejo, '0001', 1002)[0].diferencia === -10000.4, de(viejo, '0001', 1002));
  const sinRetro = mal({ i_acumulado: [pago('0001', 100000, '2026-11-25')] });
  assert('un retroactivo que no se liquidó', de(sinRetro, '0001', 1003)[0]?.caso === 'En la planilla y no liquidado' && de(sinRetro, '0001', 1003)[0].alerta);
  const deMas = mal({ val_incidencia: [...TABLAS.val_incidencia, inc('0003', 3119, 700)] });
  assert('un bono cargado que el cliente no pidió', de(deMas, '0003', 3119)[0]?.caso === 'Cargado sin estar en la planilla');
  const sinTabla = p10(vigilar(_armarPaquete({ conceptos, ...TABLAS, val_fase_alta: undefined, i_acumulado: undefined }, {})), [estandar(), cliente()]);
  assert('sin las tablas del paquete, los sueldos quedan sin comparar y se avisa', sinTabla.fueraDeLegajo.some(t => /^3 sueldos y retroactivos sin comparar/.test(t)) && de(sinTabla, '0001', 1002).length === 0, sinTabla.fueraDeLegajo);
}

// ── Los cambios de puesto (D-241) ────────────────────────────────────────────

{
  const con = (hist_puestos, filas = FILAS) => p10(paquete({ hist_puestos }), [estandar(filas), cliente()]);
  const quedo = [puesto('0001', '3', '2020-01-01'), puesto('0002', '1', '2020-01-01')];
  const sin = ficha(con(quedo), '2')[0];
  assert('pedido y sin cargar: se marca y dice qué puesto sigue', sin?.caso === 'En la planilla y no cargado' && sin.alerta && /En Meta4 sigue «JUNIOR»/.test(sin.obs) && /celda F3/.test(sin.obs), sin);
  const otro = ficha(con([puesto('0002', '1', '2020-01-01', '2026-10-31'), puesto('0002', '3', '2026-11-01')]), '2')[0];
  assert('cargado con otro puesto: se marca con los dos', otro?.caso === 'Cargado con otro valor' && otro.planilla === 'Senior' && otro.cargado === 'LIDER' && otro.diferencia === null, otro);
  const antes = ficha(con([puesto('0002', '1', '2020-01-01', '2026-09-30'), puesto('0002', '2', '2026-10-01')]), '2')[0];
  assert('cargado con fecha del mes anterior: está bien y dice la fecha', antes?.caso === 'Igual' && /01\/10\/2026/.test(antes.obs), antes);
  const vacio = ficha(con([puesto('0001', '3', '2020-01-01')]), '2')[0];
  assert('sin ningún puesto cargado: lo dice', vacio?.caso === 'En la planilla y no cargado' && vacio.cargado === null && /no tiene puesto cargado/.test(vacio.obs), vacio);
  const nadie = ficha(con([...TABLAS.hist_puestos.filter(x => x.ID_EMPLEADO !== '0003'), puesto('0003', '1', '2020-01-01', '2026-10-31'), puesto('0003', '2', '2026-11-01')]), '3')[0];
  assert('uno que nadie pidió: se marca con el puesto anterior', nadie?.caso === 'Cargado sin estar en la planilla' && nadie.alerta && /antes, «JUNIOR»/.test(nadie.obs), nadie);
  const alta = con([...TABLAS.hist_puestos, { ...puesto('0009', '2', '2026-11-01'), FEC_ALTA_EMPLEADO: '2026-11-01 00:00:00' }]);
  assert('el puesto de un ingreso del mes no es un cambio', ficha(alta, '9').length === 0 && alta.conteos.alertas === 0, ficha(alta, '9'));
  const detalle = (d, nov = 'Cambio de puesto') => FILAS.map(f => (f[9] === 'NOVEDADES' && f[3] === 'Cambio de puesto' ? [...f.slice(0, 3), nov, ...f.slice(4, 8), d, ...f.slice(9)] : f));
  const inexistente = ficha(con(quedo, detalle('Semi Senior (antes: Junior)')), '2')[0];
  assert('un nombre que no está entre los puestos de Meta4: lo dice', /Ningún código de puesto de Meta4 se llama «Semi Senior»/.test(inexistente?.obs), inexistente);
  const area = con(TABLAS.hist_puestos, detalle('Depósito (antes: Ventas)', 'Cambio de área'));
  assert('un dato que el paquete no trae no se da por bueno: queda sin comparar', ficha(area, '2').length === 0 && area.fueraDeLegajo.length === 1 && avisos(area)[0]?.[1][0][3] === 'el paquete no trae ese dato', [area.fueraDeLegajo, avisos(area)]);
  const deAntes = con(undefined);
  assert('un paquete anterior al 29/12, sin los puestos: queda sin comparar y pide uno nuevo', ficha(deAntes, '2').length === 0 && avisos(deAntes)[0]?.[1][0].join() === '2,Cambio de puesto,Senior,el paquete no trae los puestos' && /Pedí el paquete de nuevo/.test(Object.values(deAntes.detalleFuera)[0].hacer), avisos(deAntes));
  assert('sin cambios de puesto en la planilla no se mira la ficha de nadie', con([...quedo, puesto('0003', '1', '2020-01-01', '2026-10-31'), puesto('0003', '2', '2026-11-01')], FILAS.filter(f => f[3] !== 'Cambio de puesto')).filas.every(f => !f.ficha));
}

// ── Lo que está mal en la planilla estándar ──────────────────────────────────

{
  const con = (e, c = cliente()) => p10(p, [e, c]);
  const sola = p10(p, [estandar()]);
  assert('sin la planilla del cliente: se compara igual y avisa que no se comprobó', sola.conteos.iguales === 7 && sola.fueraDeLegajo.some(t => /no se comprobó/.test(t)) && !sola.comprobado);
  const falta = con(estandar(FILAS.filter((_, i) => i !== 2)));
  assert('un bono que nadie pasó se marca con su celda', avisos(falta).some(([k, f]) => /no están en la planilla estándar/.test(k) && f.length === 1 && f[0].join() === 'NOVEDADES,C3,600'), avisos(falta));
  const total = con(estandar(FILAS.filter((_, i) => i !== 2), ORIGEN.map(o => (o[1] === 'C' && o[0] === 'NOVEDADES' ? [...o.slice(0, 7), 'Total de la columna', 'C5'] : o))));
  assert('decir que es un total no alcanza: la celda es de una persona', avisos(total).some(([k]) => /no están en la planilla estándar/.test(k)));
  const dicha = con(estandar(FILAS.filter((_, i) => i !== 2), ORIGEN.map(o => (o[1] === 'C' && o[0] === 'NOVEDADES' ? [...o.slice(0, 7), 'El cliente la anuló por mail', 'C3'] : o))));
  assert('si Control de origen nombra la celda y dice por qué, no se marca y va a la nota', !avisos(dicha).some(([k]) => /no están en la planilla estándar/.test(k)) && dicha.notas.some(n => /no van a Meta4, según Control de origen: NOVEDADES!C3/.test(n)));
  const otro = con(estandar(FILAS.map((f, i) => (i === 0 ? [...f.slice(0, 4), 1250, ...f.slice(5)] : f))));
  assert('un dato que no es el de su celda se marca con los dos valores', avisos(otro).some(([k, f]) => /no dice lo mismo/.test(k) && f[0].join() === 'NOVEDADES,C2,2,1250,1200'), avisos(otro));
  const columna = con(estandar(FILAS, ORIGEN.filter(o => o[2] !== 'Base anterior')));
  assert('una columna con números que nadie explicó se marca', avisos(columna).some(([k, f]) => /no explica/.test(k) && f.length === 1 && f[0].join() === 'SALARIOS,C,2'), avisos(columna));
  const rara = con(estandar(FILAS.map((f, i) => (i === 1 ? [...f.slice(0, 12), '[FALTA: concepto]', ...f.slice(13)] : f))));
  assert('una fila sin concepto no se adivina: no se compara y se avisa', avisos(rara).some(([k, f]) => /sin leer/.test(k) && f[0].join() === 'Novedades,3,el concepto de Meta4') && de(rara, '0001', 4450)[0]?.caso === 'Cargado sin estar en la planilla', avisos(rara));
  const sinCol = con(estandar(FILAS, ORIGEN, CAB.map(c => (c === 'Valor para Meta4' ? 'Valor' : c))));
  assert('si falta una columna no se lee y dice cuál', /falta la columna "valor para meta4"/.test(sinCol.error), sinCol.error);
}

// ── Los datos escritos como texto (D-243) ────────────────────────────────────

{
  const NOV = CLIENTE['NOVEDADES '];
  // Cambia celdas de la hoja de novedades: { fila (la de Excel): { columna (desde 0): valor } }.
  const hoja = (cambios, mas = []) => cliente({ 'NOVEDADES ': [...NOV.map((f, i) => f.map((v, k) => cambios[i + 1]?.[k] ?? v)), ...mas] });
  const con = (c, filas = FILAS, origen = ORIGEN) => p10(p, [estandar(filas, origen), c]);
  const hay = (r, patron) => avisos(r).find(([k]) => patron.test(k))?.[1];
  const SIN_PASAR = /no están en la planilla estándar/, NO_EXPLICA = /no explica/, EN_TEXTO = /sacados de un texto/, DISTINTAS = /no dice lo mismo/;

  assert('«1$700» en la fila de una persona: se marca si nadie lo pasó', hay(con(hoja({ 4: { 2: '1$700' } })), SIN_PASAR)?.join() === 'NOVEDADES,C4,1$700', avisos(con(hoja({ 4: { 2: '1$700' } }))));
  assert('«SI» y «quitar» también; «NO» y un guion, no', ['SI', 'x', 'quitar'].every(t => hay(con(hoja({ 4: { 2: t } })), SIN_PASAR)?.length === 1) && ['NO', '-', 'N/A'].every(t => !hay(con(hoja({ 4: { 2: t } })), SIN_PASAR)));
  const marca = (t) => hay(con(hoja({ 4: { 2: t } })), SIN_PASAR)?.length === 1, explica = (t) => hay(con(hoja({ 4: { 6: t } })), NO_EXPLICA)?.length === 1;
  const perdidos = ['octubre 15000', '5000 noviembre', '10/11 08:00 agregar 4 hs', '1/2', 'agregar un día', 'SI, pagar', true, 'nov 500'].filter(t => !marca(t) || !explica(t));
  assert('un importe al lado de un mes, medio día, un número en letras o VERDADERO también son datos', !perdidos.length, perdidos);
  const demas = ['0 hs', '$ 0', '$ -', 'no aplica', 'ninguno', '—', 'NO.', '10-nov', '5 dic', '10/11/2026', false].filter(t => marca(t) || explica(t));
  assert('un cero con unidad, «no aplica», una raya y una fecha corta no lo son', !demas.length, demas);
  const vacias = con(hoja({ 1: { 6: 'Comentario 2026' } }, [['Employee Number', 'Name', 'Bono', 'Feriado (hs)', 'Vacaciones', 'Puesto nuevo', 'Comentario 2026'], [null, 'Total', '$ 1800']]));
  assert('el título de una columna vacía, los títulos repetidos más abajo y un total escrito como texto no se marcan', avisos(vacias).length === 0, avisos(vacias));
  assert('un pedido debajo de una persona sin legajo se marca', hay(con(hoja({ 4: { 0: null, 2: '1$700' } })), SIN_PASAR)?.length === 1);
  assert('un pedido escrito debajo del total de una columna de novedades se marca', hay(con(hoja({}, [[null, null, 'agregar 1 día a Erviti']])), SIN_PASAR)?.[0][1] === 'C6');
  assert('una columna con pedidos en frases que nadie explicó se marca', hay(con(hoja({ 4: { 6: 'agregar 1 día' } })), NO_EXPLICA)?.join() === 'NOVEDADES,G,1');
  assert('una fecha escrita como texto no es un dato para explicar', ['10/11/2026', 'Noviembre 2026', '2026-11-10'].every(t => !hay(con(hoja({ 4: { 6: t } })), NO_EXPLICA)));
  assert('un título con números no es una novedad', !hay(con(hoja({ 1: { 2: 'Bono 2026' } })), SIN_PASAR) && !hay(con(hoja({ 1: { 3: 'Feriado (100 %)' } })), SIN_PASAR));

  // Una hoja sin legajos: a la persona se la conoce por el nombre, y ahí la fila de títulos se reconoce por «Título».
  const nombres = (valor) => {
    const c = libro('Novedades Noviembre 2026.xlsx', { BONOS: [['Name', 'Bono 2026'], ['ERVITI WALTER', valor], ['URZI AGUSTIN', 1200]] });
    return con(c, [[...FILAS[0].slice(0, 9), 'BONOS', 'B3', ...FILAS[0].slice(11)]], [['BONOS', 'B', 'Bono 2026', 'Bono', 3119, 1, 1, '', '']]);
  };
  assert('sin legajos en la hoja, el título no se marca y la primera persona sí', !hay(nombres(null), SIN_PASAR) && hay(nombres('1$500'), SIN_PASAR)?.join() === 'BONOS,B2,1$500', avisos(nombres('1$500')));

  // Una hoja sin fila de títulos: la primera persona es una novedad como las demás.
  const sueltas = libro('Novedades Noviembre 2026.xlsx', { BONOS: [['ERVITI WALTER', 'SI'], ['CVITANICH DARIO', 'SI'], ['URZI AGUSTIN', 1200]] });
  const sinTitulos = con(sueltas, [[...FILAS[0].slice(0, 9), 'BONOS', 'B3', ...FILAS[0].slice(11)]], [['BONOS', 'B', '', 'Bono', 3119, 1, 1, '', '']]);
  assert('sin fila de títulos, la primera persona no se toma por títulos', hay(sinTitulos, SIN_PASAR)?.map(f => f[1]).join() === 'B1,B2', avisos(sinTitulos));
  assert('un pedido al lado de un total se marca', hay(con(hoja({}, [[null, 'Total', 1800, null, null, null, 'agregar 1 día a Erviti']])), NO_EXPLICA)?.length === 1);
  assert('«octubre 15» y «1500/2» no son fechas; «nov-26» sí', marca('octubre 15') && marca('1500/2') && marca('½ día') && !marca('nov-26'));
  assert('«dos días» no dice 1200', hay(con(hoja({ 2: { 2: 'dos días' } })), DISTINTAS)?.length === 1);

  const limpio = con(hoja({ 2: { 2: '1$1200,00', 3: '16 hs' } }));
  assert('«1$1200,00» y «16 hs» son el dato de la celda: se comprueban sin preguntar', limpio.comprobado === '8 de 8 datos comprobados contra la planilla del cliente' && avisos(limpio).length === 0, avisos(limpio));
  const frase = con(hoja({ 2: { 3: 'agregar 8 hs, total 16' } }));
  assert('un número adentro de una frase se comprueba y se pide que lo confirme una persona', hay(frase, EN_TEXTO)?.join('|').includes('agregar 8 hs, total 16') && /^8 de 8/.test(frase.comprobado) && !hay(frase, DISTINTAS), avisos(frase));
  assert('con otra cantidad («2$1200») también', hay(con(hoja({ 2: { 2: '2$1200' } })), EN_TEXTO)?.length === 1);
  const signos = [['-$1200', 1200], ['1200-', 1200], ['1200 usd', 1200]].filter(([t]) => hay(con(hoja({ 2: { 2: t } })), EN_TEXTO)?.length !== 1);
  assert('con el signo suelto o en otra moneda, lo confirma una persona', !signos.length, signos);
  assert('«.16 hs» no son 16 horas', hay(con(hoja({ 2: { 3: '.16 hs' } })), DISTINTAS)?.length === 1);
  assert('«1.200» puede ser 1200 o 1,2: lo confirma una persona', hay(con(hoja({ 2: { 2: '1.200' } })), EN_TEXTO)?.length === 1);
  assert('un número que no está en el texto se marca', hay(con(hoja({ 2: { 2: '1$1250' } })), DISTINTAS)?.[0].slice(3).join() === '1200,1$1250');
}

// ── Varias planillas del cliente: de qué archivo sale cada dato (D-243) ──────

{
  const v = (n, bono) => libro(`Novedades V${n}.xlsx`, { NOVEDADES: [CLIENTE['NOVEDADES '][0], [5001, 'URZI AGUSTIN', bono, null, null, null, null]] });
  const CON = [...CAB, 'Archivo de origen'], ORI = [...CAB_ORIGEN, 'Archivo de origen'];
  const est = (filas, origen) => libro('Marval planilla estandar 11-2026.xlsx', { Novedades: [CON, ...filas], 'Control de origen': [ORI, ...origen] });
  const bono = (dato, archivo) => [...U, 'Bono', dato, 'pesos', '01/11/2026', '30/11/2026', '', 'NOVEDADES', 'C2', 'Novedad', 3119, dato, null, null, archivo];
  const cols = (archivo) => [['NOVEDADES', 'A', '', '', null, 1, 0, 'Número de empleado', '', archivo], ['NOVEDADES', 'C', 'Bono', 'Bono', 3119, 1, 1, '', '', archivo]];
  const hay = (r, patron) => avisos(r).find(([k]) => patron.test(k))?.[1];
  const [V1, V2] = ['Novedades V1.xlsx', 'Novedades V2'];

  const suma = p10(p, [est([bono(1000, V1), bono(300, V2)], [...cols(V1), ...cols(V2)]), v(1, 1000), v(2, 300)]);
  assert('dos archivos que se suman, con la misma hoja y la misma celda: cada dato contra el suyo', /^2 de 2/.test(suma.comprobado) && avisos(suma).length === 0 && de(suma, '0001', 3119)[0]?.caso === 'Igual' && /V1\.xlsx.*V2\.xlsx/.test(de(suma, '0001', 3119)[0].origen), [suma.comprobado, avisos(suma), de(suma, '0001', 3119)]);
  const cruzada = p10(p, [est([bono(1000, V2), bono(300, V1)], [...cols(V1), ...cols(V2)]), v(1, 1000), v(2, 300)]);
  assert('si cita el archivo equivocado se marca, aunque el dato esté en el otro', hay(cruzada, /no dice lo mismo/)?.length === 2, avisos(cruzada));
  const olvidada = p10(p, [est([bono(300, V2)], cols(V2)), v(1, 1000), v(2, 300)]);
  assert('un archivo del que nadie habló se marca con su nombre', hay(olvidada, /no explica/)?.every(f => f[0] === 'Novedades V1.xlsx, NOVEDADES') && hay(olvidada, /no explica/).length === 2, avisos(olvidada));
  const reemplaza = p10(p, [est([bono(1300, V2)], [...cols(V2), ['', '', '', '', null, null, null, 'La reemplaza la V2', '', V1]]), v(1, 1000), v(2, 1300)]);
  assert('la versión reemplazada no da faltantes, y pide confirmarlo', /^1 de 1/.test(reemplaza.comprobado) && avisos(reemplaza).length === 1 && hay(reemplaza, /no se usaron/)?.join() === 'Novedades V1.xlsx,La reemplaza la V2' && reemplaza.notas.some(n => /comprobada contra Novedades V2\.xlsx:/.test(n)), [avisos(reemplaza), reemplaza.notas]);
  const sinMotivo = p10(p, [est([bono(1300, V2)], [...cols(V2), ['', '', '', '', null, null, null, '', '', V1]]), v(1, 1000), v(2, 1300)]);
  assert('sin el motivo, no alcanza', hay(sinMotivo, /no explica/)?.length === 2 && !hay(sinMotivo, /no se usaron/));
  const citaVieja = p10(p, [est([bono(1000, V1)], [...cols(V2), ['', '', '', '', null, null, null, 'La reemplaza la V2', '', V1]]), v(1, 1000), v(2, 1300)]);
  assert('un dato sacado de la versión que no se usa se marca', hay(citaVieja, /no dice lo mismo/)?.[0][4] === 'esa planilla no se usa', avisos(citaVieja));
  const falta = p10(p, [est([bono(1000, V1), bono(300, V2)], [...cols(V1), ...cols(V2)]), v(2, 300)]);
  assert('si no se subió uno de los archivos, dice cuál', hay(falta, /Falta una planilla/)?.join() === 'Novedades V1.xlsx,1' && /^1 de 2/.test(falta.comprobado), avisos(falta));
  const muda = p10(p, [estandar(), cliente(), libro('Novedades V2.xlsx', { ...CLIENTE, OTRA: [['Nada']] })]);
  assert('sin «Archivo de origen» y con la hoja repetida, lo pide', hay(muda, /no dice de qué archivo/)?.length === 2, avisos(muda));
  const bajada = v(1, 1000); bajada.nombre = 'Novedades V1 (1).xlsx';
  assert('«(1)» en el nombre es el mismo archivo', avisos(p10(p, [est([bono(1000, V1)], cols(V1)), bajada])).every(([k]) => !/Falta una planilla|no dice lo mismo|no explica/.test(k)));
  const con2 = (nombres, filas, origen) => p10(p, [est(filas, origen), ...nombres.map(([n, b], i) => ({ ...v(i + 1, b), nombre: n }))]);
  const punto = con2([['Nov V1.xlsx', 500], ['Nov V1.1.xlsx', 700]], [bono(500, 'Nov V1.1')], [...cols('Nov V1'), ...cols('Nov V1.1')]);
  assert('un punto en el nombre no es la extensión: V1.1 no es V1', hay(punto, /no dice lo mismo/)?.length === 1, avisos(punto));
  const gemelos = con2([['Nov.xlsm', 500], ['Nov.xlsx', 700]], [bono(700, 'Nov.xlsx')], [...cols('Nov.xlsx'), ['', '', '', '', null, null, null, 'La reemplaza el xlsx', '', 'Nov.xlsm']]);
  assert('dos archivos que sólo cambian en la extensión no se confunden', /^1 de 1/.test(gemelos.comprobado) && hay(gemelos, /no se usaron/)?.[0][0] === 'Nov.xlsm', avisos(gemelos));
  const copia = con2([['Nov (1).xlsx', 700]], [bono(700, 'Nov (1).xlsx')], [...cols('Nov (1).xlsx'), ['', '', '', '', null, null, null, 'La reemplaza la otra', '', 'Nov.xlsx']]);
  assert('si la estándar nombra «Nov» y «Nov (1)», son dos archivos', /^1 de 1/.test(copia.comprobado) && avisos(copia).length === 0, avisos(copia));
}

// ── Un cliente que sí tiene formato ──────────────────────────────────────────

{
  const r = p10(p, [estandar(), cliente()], 'PIANO');
  assert('con la estándar cargada, el formato del cliente no se usa: nada se suma dos veces', !r.error && r.conteos.novedades === 7 && r.conteos.iguales === 7, r.error || r.conteos);
}

// ── Lo que apareció al probarla con una muestra de cada cliente (D-247) ──────
{
  const { leerEstandar, contraElOriginal, avisosDeEstandar } = await import('./js/controls/planillaEstandar.js');
  const { grilla, diceNumero } = await import('./js/controls/planillaCeldas.js');
  const abrir = (l) => XLSX.read(l.bytes, { type: 'array', cellNF: true });
  const ver = (est, cli) => { const e = leerEstandar(abrir(est)), c = contraElOriginal(e, [{ nombre: cli.nombre, wb: abrir(cli) }]); return { e, c, claves: avisosDeEstandar(e, c, 'E').map(a => a.clave.replace('planilla-E-', '')) }; };
  const cambiar = (n, cambios) => FILAS.map((f, i) => (i === n ? f.map((v, k) => (k in cambios ? cambios[k] : v)) : f));

  const sinMeta4 = ORIGEN.map((f, i) => (i === 1 ? f.map((v, k) => (k === 4 ? null : v)) : f));
  const ax = ver(estandar(cambiar(0, { 12: null, 13: null }), sinMeta4), cliente());
  const olvido = ver(estandar(cambiar(0, { 12: null, 13: null })), cliente());
  assert('si Control de origen manda la columna a Meta4, lo vacío es una falta', olvido.claves.join() === 'filas' && !olvido.e.soloAxton.length, olvido.claves);
  assert('una novedad sólo de Axton se comprueba contra su celda y se avisa que no se comparó', ax.e.soloAxton.length === 1 && ax.c.comprobadas === 8 && !ax.e.raras.length && ax.claves.join() === 'solo-axton', [ax.e.raras, ax.claves]);
  const axMal = ver(estandar(cambiar(0, { 4: 1201, 12: null, 13: null }), sinMeta4), cliente());
  assert('si no dice lo mismo que la celda, se marca igual', axMal.c.distintas.length === 1, axMal.c);
  const falta = ver(estandar(cambiar(0, { 12: '[FALTA: concepto]', 13: null })), cliente());
  assert('sin concepto de Meta4 da un solo aviso, aunque esté el de Axton: la celda no sale además como sin pasar', falta.e.raras.length === 1 && falta.claves.join() === 'filas' && falta.c.comprobadas === 8, falta.claves);
  const sinLeg = ver(estandar(cambiar(0, { 0: '[FALTA: legajo]' })), cliente());
  assert('sin legajo, también', sinLeg.claves.join() === 'filas' && sinLeg.c.comprobadas === 8, sinLeg.claves);
  const sinFecha = ver(estandar(cambiar(0, { 6: '[FALTA: fecha]' })), cliente());
  assert('sin fecha, también', sinFecha.claves.join() === 'filas' && sinFecha.c.comprobadas === 8, sinFecha.claves);

  const N = CLIENTE['NOVEDADES '], con = (filas) => cliente({ 'NOVEDADES ': filas });
  assert('el código del concepto en la fila de los títulos no es un dato', !ver(estandar(), con([['Employee Number', 'Name', 'Bono', 'Feriado (hs)', 'Vacaciones', 'Puesto nuevo', 1050], ...N.slice(1)])).claves.length);
  const suelto = ver(estandar(), con([...N, [null, null, 700, null, null, null, null]]));
  assert('un número sin persona en una columna de novedades se marca', suelto.claves.join() === 'sin-persona' && suelto.c.sinPersona[0][1] === 'C6', suelto.c.sinPersona);
  assert('un pie que suma la columna, sin la palabra «Total», no', !ver(estandar(), con([...N.slice(0, 4), [null, null, 1800, 16, 5, null, null]])).claves.length);
  const pieYOtro = ver(estandar(), con([...N.slice(0, 4), [null, null, 1800, 16, 777, null, null]]));
  assert('el pie calla sólo la columna que suma', pieYOtro.c.sinPersona.map(x => x[1]).join() === 'E5', pieYOtro.c.sinPersona);
  const alta = ver(estandar(), con([...N.slice(0, 4), [null, 'ERVITI WALTER', 1800, null, null, null, null]]));
  assert('una persona sin legajo no es un pie, aunque su número sea justo la suma', alta.c.sinPersona.length + alta.c.sinPasar.length === 1, alta.claves);
  const sinTitulos = ver(estandar(FILAS, ORIGEN.map((f, i) => (i === 1 ? [f[0], f[1], '900', ...f.slice(3)] : ['NOVEDADES'].includes(f[0]) ? [f[0], f[1], 'x', ...f.slice(3)] : f))), con([...N.slice(0, 3), [5009, 'SILVA SANTIAGO', 900, null, null, null, null]]));
  assert('la fila de una persona no pasa por fila de títulos', sinTitulos.c.sinPasar.some(x => x[1] === 'C4'), sinTitulos.c);
  const ajena = ver(estandar(FILAS.map((f, i) => (i === 0 ? f.map((v, k) => (k === 4 ? 600 : k === 10 ? 'C3' : v)) : i === 2 ? f.map((v, k) => (k === 4 ? 1200 : k === 10 ? 'C2' : v)) : f))), cliente());
  assert('una celda de otro legajo se avisa', ajena.c.otraPersona.length === 2 && ajena.claves.join() === 'otra-persona', ajena.claves);
  const div = ver(estandar(), con([...N.slice(0, 4), [5009, 'SILVA SANTIAGO', '#DIV/0!', null, null, null, null]]));
  assert('un #DIV/0! en la fila de una persona se marca', div.c.sinPasar.length === 1, div.claves);
  const roto = ver(estandar(), con([['Employee Number', 'Name', 'Bono', 'Feriado (hs)', 'Vacaciones', 'Puesto nuevo', 'Premio'], ...N.slice(1, 2).map(f => [...f.slice(0, 6), '#REF!']), ...N.slice(2)]));
  assert('una columna con #REF! no se pierde en silencio', roto.claves.join() === 'sin-explicar', roto.claves);
  const doble = ver(estandar([...FILAS, FILAS[0]]), cliente());
  assert('la misma novedad dos veces se avisa', doble.claves.join() === 'repetidas', doble.claves);
  const otro = ver(estandar(cambiar(1, { 2: 'DATOLO JESUS' })), cliente());
  assert('un legajo con dos personas se avisa', otro.claves.join() === 'nombres', otro.claves);
  assert('un error de tipeo en el nombre, no', !ver(estandar(cambiar(1, { 2: 'URSI AGUSTINO' })), cliente()).claves.length);
  assert('22,5 % no es 22 %', diceNumero(0.225, 0.22) === null && diceNumero(0.225, 0.225) === 'igual');
  assert('«Examen 18/11» puede ser 1 día: lo confirma una persona', diceNumero('Examen 18/11', 1) === 'revisar' && diceNumero('18/11 al 20/11', 1) === null);
  const rango = ORIGEN.map((f, i) => (i === 1 ? [...f.slice(0, 7), 'No va', 'C6:C9'] : f));
  assert('«Celdas sin usar» acepta un rango', !ver(estandar(FILAS, rango), con([...N, [5004, 'SILVA SANTIAGO', 10], [5005, 'CVITANICH DARIO', 20]])).claves.length);
}

console.log(`\n${ok} ok, ${fail} fallaron`);
if (fail) process.exit(1);
