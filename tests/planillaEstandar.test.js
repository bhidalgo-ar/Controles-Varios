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

// ── Un cliente que sí tiene formato ──────────────────────────────────────────

{
  const r = p10(p, [estandar(), cliente()], 'PIANO');
  assert('con la estándar cargada, el formato del cliente no se usa: nada se suma dos veces', !r.error && r.conteos.novedades === 7 && r.conteos.iguales === 7, r.error || r.conteos);
}

console.log(`\n${ok} ok, ${fail} fallaron`);
if (fail) process.exit(1);
