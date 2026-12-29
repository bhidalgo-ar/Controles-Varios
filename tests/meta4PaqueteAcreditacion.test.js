// meta4PaqueteAcreditacion.test.js — Control 20 del paquete Meta4: acreditación
// bancaria (`js/controls/meta4PaqueteAcreditacion.js`). Un caso por formato de
// banco y uno por regla del script (`correr_entregables_v3.py`, c20).
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/meta4PaqueteAcreditacion.test.js
//
// Datos inventados: legajos 1 a 9, empresas A y B, importes redondos. Los CBU y
// los CUIL se arman con funciones (no hay ninguno escrito entero en el archivo).

globalThis.document = { addEventListener: () => {} };
globalThis.window   = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
globalThis.XLSX = await import('xlsx');

const { armarPaquete: _armarPaquete } = await import('./js/controls/meta4Paquete.js');
const {
  calcularAcreditacion: _calcularAcreditacion, leerAcreditaciones, FORMATOS_ACREDITACION, TOL_PESOS_ENTEROS,
  NECESIDADES_ACREDITACION, TITULOS_ACREDITACION, PARAMETROS_ACREDITACION, ARCHIVOS_ACREDITACION, COLUMNAS_ACREDITACION,
} = await import('./js/controls/meta4PaqueteAcreditacion.js');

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
const calcularAcreditacion = (...a) => revisarLegajos(() => _calcularAcreditacion(...a));

// ── Datos inventados ────────────────────────────────────────────────────────

/** CBU de mentira del legajo n: 22 dígitos, los 3 primeros hacen de banco. */
const cbu = (n, banco = '017') => `${banco}${String(n).repeat(19).slice(0, 19)}`;
const cbuDolar = (n) => cbu(n, '072').split('').reverse().join('');
/** CUIL de mentira del legajo n (11 dígitos). */
const cuil = (n) => `20${String(n).padStart(8, '0')}${n % 10}`;
const cuilGuiones = (n) => [cuil(n).slice(0, 2), cuil(n).slice(2, 10), cuil(n).slice(10)].join('-');

const fila = (legajo, pago, columna, valor, imput = pago) => ({
  legajo, fec_pago: `${pago} 00:00:00`, fec_imputacion: `${imput} 00:00:00`, columna, valor: String(valor),
});
const CONCEPTOS = [
  { ID_CONCEPTO: '9000', NOMBRE_LARGO: 'LIQUIDO', N_ACUMULADO: 'IMP_NETO' },
  { ID_CONCEPTO: '8450', NOMBRE_LARGO: 'NETO A PAGAR', N_ACUMULADO: 'IMP_NETO2' },
];
const RL = ['IMP_NETO', 'IMP_NETO2'].map(columna => ({ tabla: 'RL', columna }));
const empleados = (legs) => legs.map(l => ({ ID_EMPLEADO: String(l), CUIL: cuilGuiones(l) }));
const datoPago = (l, extra = {}) => ({ ID_EMPLEADO: String(l), ID_DATO_PAGO: '1', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_FORMA_PAGO: 'TR', CBU: cbu(l), ...extra });
const paquete = (acumulado, { legs = [1, 2, 3], datos = legs.map(l => datoPago(l)), emp = empleados(legs), ...opts } = {}) => armarPaquete({
  acumulado_largo: acumulado, conceptos: CONCEPTOS, rl_columnas: RL,
  ...(datos ? { datos_pago: datos } : {}), ...(emp ? { empleados: emp } : {}),
}, opts);

// ── Armado de los TXT, con las posiciones del script (1-based, inclusive) ────

const enc = (txt) => Uint8Array.from([...txt].map(c => c.charCodeAt(0)));
const archivo = (nombre, lineas, fin = '\r\n') => ({ nombre, bytes: enc(lineas.join(fin) + fin) });
/** Un renglón de `largo` caracteres con cada campo puesto en su posición (1-based). */
function renglon(largo, campos, relleno = ' ') {
  const a = Array(largo).fill(relleno);
  for (const [desde, txt] of campos) [...String(txt)].forEach((c, i) => { a[desde - 1 + i] = c; });
  return a.join('');
}
const num = (v, ancho) => String(v).padStart(ancho, '0');
const cts = (pesos) => Math.round(pesos * 100);

// PAY 1023 (Piano): CUIL 49-59, importe 92-106 (centavos), CBU bloque 1 en 452-458 (7) y bloque 2 en 463-476 (14).
const pay = (n, pesos, c = cbu(n)) => renglon(1023, [[1, 'PAY'], [49, cuil(n)], [92, num(cts(pesos), 15)], [452, c.slice(0, 7)], [463, c.slice(8, 22)]]);
const trl = (cant, pesos) => renglon(1023, [[1, 'TRL'], [4, num(cant, 15)], [19, num(cts(pesos), 15)]]);
// Santander 650: D con legajo 3-18, CUIL 224-234, CBU 403-410 + 414-427, fecha 436-443, importe 444-458. T: total 2-31, cantidad 32-38.
const sanD = (n, pesos, { c = cbu(n), fecha = '20261128', conCuil = true } = {}) => renglon(650, [[1, 'D'], [3, num(n, 16)], ...(conCuil ? [[224, cuil(n)]] : []),
  [403, c.slice(0, 8)], [414, c.slice(8, 22)], [436, fecha], [444, num(cts(pesos), 15)]]);
const sanH = () => renglon(650, [[1, 'H']]);
const sanT = (cant, pesos) => renglon(650, [[1, 'T'], [2, num(cts(pesos), 30)], [32, num(cant, 7)]]);
// BBVA 250: 221 con legajo 12-29, CBU 35-56, importe 57-81, fecha 88-95, CUIL 100-110 (o con guiones desde la 98). 291: total 10-24, cantidad 25-32.
const bbva221 = (n, pesos, { guiones = false, c = cbu(n) } = {}) => renglon(250, [[1, '221'], [12, num(n, 18)], [35, c], [57, num(cts(pesos), 25)], [88, '20261128'],
  guiones ? [98, cuilGuiones(n)] : [100, cuil(n)]]);
const bbva211 = () => renglon(250, [[1, '211']]);
const bbva222 = () => renglon(250, [[1, '222'], [12, 'TEXTO DEL RECIBO']]);
const bbva291 = (cant, pesos) => renglon(250, [[1, '291'], [10, num(cts(pesos), 15)], [25, num(cant, 8)]]);
// Provincia 100: 2 con CBU 2-23, importe 24-33, CUIL 49-59. 3: renglones del archivo 2-7, total 8-18.
const prov1 = () => renglon(100, [[1, '1']]);
const prov2 = (n, pesos, c = cbu(n)) => renglon(100, [[1, '2'], [2, c], [24, num(cts(pesos), 10)], [49, cuil(n)]]);
const prov3 = (renglones, pesos) => renglon(100, [[1, '3'], [2, num(renglones, 6)], [8, num(cts(pesos), 11)]]);
// Credicoop 173: importe 16-30, CUIL 71-81, CBU 152-173.
const cred = (n, pesos, c = cbu(n)) => renglon(173, [[1, '2'], [16, num(cts(pesos), 15)], [71, cuil(n)], [152, c]]);
// 130 (Bonafide): banco 1-4, C, CBU 26-47, nombre 48, '1' en la 80, importe 81-97, '6' y CUIL 99-109.
const r130 = (n, pesos, c = cbu(n)) => renglon(130, [[1, `0${c.slice(0, 3)}C`], [26, c], [48, 'SANGUINETTI JAVIER'], [80, '1'], [81, num(cts(pesos), 17)], [98, '6'], [99, cuil(n)]]);
// CUIL + TAB: cabecera con el CUIT de la empresa y la cantidad.
const tabCab = (cant) => `${cuilGuiones(99)}\t${cant}`;
const tabRen = (n, importeTxt) => `${cuilGuiones(n)}\t${importeTxt}`;

const PERIODO = '2026-11';
const P28 = '2026-11-28';
const delLegajo = (r, l) => r.filas.filter(x => x.legajo === String(l));
const sinLegajo = (r) => r.filas.filter(x => x.legajo === '');

// ── Exports y declaración ───────────────────────────────────────────────────

{
  const nec = NECESIDADES_ACREDITACION.m4p_acreditacion;
  assert('declara lo que necesita: acumulado y conceptos, el neto, y el archivo de acreditación',
    nec.tablas.join() === 'acumulado_largo,conceptos' && nec.anclas.join() === 'neto' && nec.pide.join() === 'neto' && nec.archivos.join() === 'acreditacion' && nec.meses === 1);
  assert('datos_pago y empleados son opcionales, con el texto de lo que no mira sin cada una',
    nec.opcionales.map(o => o.tabla).join() === 'datos_pago,empleados' && nec.opcionales.every(o => o.sinElla.length > 20 && typeof o.falta === 'function'));
  assert('el archivo que pide tiene el texto que ve el analista', /acreditación del banco/.test(ARCHIVOS_ACREDITACION.acreditacion.label) && ARCHIVOS_ACREDITACION.acreditacion.multiple === true);
  assert('título, columnas y parámetros (ninguno propio)', TITULOS_ACREDITACION.m4p_acreditacion === 'Acreditación bancaria'
    && typeof COLUMNAS_ACREDITACION.m4p_acreditacion === 'function' && Object.keys(PARAMETROS_ACREDITACION).length === 0);
  assert('siete formatos de banco; sólo el de Piano tolera 1 peso', FORMATOS_ACREDITACION.length === 7
    && FORMATOS_ACREDITACION.filter(f => f.tol === TOL_PESOS_ENTEROS).map(f => f.nombre).join() === 'PAY 1023 (Piano)' && FORMATOS_ACREDITACION.filter(f => f.tol === 0.01).length === 6);
  const cols = COLUMNAS_ACREDITACION.m4p_acreditacion({ legajo: { key: 'legajo' }, obs: { key: 'obs' }, sug: { key: 'sugerencia' } });
  const colCbu = cols.find(c => c.key === 'cbu');
  assert('la planilla muestra el CBU sólo con los últimos 4 dígitos', colCbu.cell({ cbu: '1234' }) === '…1234' && colCbu.csv({ cbu: '' }) === '');
}

// ── Lectores: un TXT sintético por formato ──────────────────────────────────

{
  const r = leerAcreditaciones([archivo('piano.txt', [pay(1, 1000), pay(2, 2500), trl(2, 3500)])]);
  const [a] = r.archivos;
  assert('PAY 1023: se reconoce por la forma y lee CUIL, importe en centavos y el registro TRL',
    a.formato === 'PAY 1023 (Piano)' && a.renglones.length === 2 && a.renglones[0].cuil === cuil(1) && a.renglones[1].centavos === 250000
    && a.renglones[1].importe === 2500 && a.control.cantidad === 2 && a.control.centavos === 350000 && !a.sinCola && r.errores.length === 0, a);
  assert('PAY 1023: el CBU viene partido (7 dígitos del bloque 1 y los 14 del bloque 2) y no trae legajo; tolerancia 1 peso',
    JSON.stringify(a.renglones[0].cbu) === JSON.stringify([[0, 7, cbu(1).slice(0, 7)], [8, 22, cbu(1).slice(8)]]) && a.renglones[0].legajo === null && a.renglones[0].tol === 1);
}
{
  const r = leerAcreditaciones([archivo('santander.txt', [sanH(), sanD(1, 1000.5), sanD(2, 2000), sanT(2, 3000.5)])]);
  const [a] = r.archivos;
  assert('Santander 650: legajo, CUIL, fecha, importe y la cola T (total y cantidad)',
    a.formato === 'Santander 650' && a.renglones.length === 2 && a.renglones[0].legajo === num(1, 16) && a.renglones[0].cuil === cuil(1)
    && a.renglones[0].centavos === 100050 && a.renglones[0].fecha === '2026-11-28' && a.renglones[0].renglon === 2
    && a.control.cantidad === 2 && a.control.centavos === 300050 && a.renglones[0].tol === 0.01, a);
  assert('Santander 650: CBU partido en 403-410 (8 dígitos) y 414-427 (14 dígitos)',
    JSON.stringify(a.renglones[1].cbu) === JSON.stringify([[0, 8, cbu(2).slice(0, 8)], [8, 22, cbu(2).slice(8)]]));
}
{
  const r = leerAcreditaciones([archivo('bbva.txt', [bbva211(), bbva221(1, 1000), bbva222(), bbva221(2, 2000, { guiones: true }), bbva291(2, 3000)])]);
  const [a] = r.archivos;
  assert('BBVA 250: sólo los 221 son acreditaciones (los 222 son textos); CUIL con o sin guiones; CBU entero; cola 291',
    a.formato === 'BBVA 250' && a.renglones.length === 2 && a.renglones[0].cuil === cuil(1) && a.renglones[1].cuil === cuil(2)
    && a.renglones[0].legajo === num(1, 18) && a.renglones[0].cbu[0][2] === cbu(1) && a.renglones[1].renglon === 4
    && a.control.cantidad === 2 && a.control.centavos === 300000 && a.renglones[0].fecha === '2026-11-28', a);
  const corto = leerAcreditaciones([archivo('bbva249.txt', [bbva211(), bbva221(1, 1000), bbva291(1, 1000)].map(l => l.slice(0, 249)))]);
  assert('BBVA 250: también se reconoce con renglones de 249 caracteres', corto.archivos[0]?.formato === 'BBVA 250');
}
{
  const r = leerAcreditaciones([archivo('provincia.txt', [prov1(), prov2(1, 1000), prov2(2, 2000), prov3(4, 3000)])]);
  const [a] = r.archivos;
  assert('Provincia 100: CBU, importe y CUIL; la cantidad del control es la de renglones del archivo menos cabecera y cola',
    a.formato === 'Provincia 100' && a.renglones.length === 2 && a.renglones[0].cbu[0][2] === cbu(1) && a.renglones[1].cuil === cuil(2)
    && a.renglones[1].centavos === 200000 && a.control.cantidad === 2 && a.control.centavos === 300000 && a.renglones[0].legajo === null, a);
}
{
  const r = leerAcreditaciones([archivo('credicoop.txt', [cred(1, 1000), cred(2, 2000)])]);
  const [a] = r.archivos;
  assert('Credicoop 173: un renglón por acreditación y sin registro de control (no es un archivo cortado)',
    a.formato === 'Credicoop 173' && a.renglones.length === 2 && a.renglones[1].cuil === cuil(2) && a.renglones[1].cbu[0][2] === cbu(2)
    && a.renglones[0].centavos === 100000 && a.control === null && a.sinCola === false, a);
}
{
  const r = leerAcreditaciones([archivo('sueldos.txt', [r130(1, 1000.25), r130(2, 2000)])]);
  const [a] = r.archivos;
  assert('130 caracteres (Bonafide): CBU, importe en centavos y CUIL; no trae registro de control ni legajo',
    a?.formato === '130 caracteres (Bonafide)' && a.renglones.length === 2 && a.renglones[0].centavos === 100025 && a.renglones[1].cuil === cuil(2)
    && a.renglones[1].cbu[0][2] === cbu(2) && a.renglones[0].legajo === null && a.control === null && a.sinCola === false, r);
  const corrido = r130(1, 1000);
  for (const [cual, mal] of [['un carácter de más', `${corrido.slice(0, 60)} ${corrido.slice(60)}`], ['un carácter corrido y el mismo largo', `${corrido.slice(0, 60)} ${corrido.slice(60, 129)}`],
    ['un CBU que no es del banco del renglón', r130(1, 1000).replace(/^0017/, '0072')]]) {
    const x = leerAcreditaciones([archivo('mal.txt', [mal, r130(2, 2000)])]);
    assert(`130 caracteres con ${cual}: no se lee`, x.renglones.length === 0 && x.errores.length === 1, x);
  }
  const c = calcularAcreditacion(paquete([fila('1', P28, 'IMP_NETO', 1000), fila('2', P28, 'IMP_NETO', 2000)], { legs: [1, 2] }), PERIODO, [], [archivo('sueldos.txt', [r130(1, 1000), r130(2, 2000)])]);
  assert('…los dos cierran y se dice que no se puede saber si el archivo está completo', c.conteos.alertas === 0 && c.conteos.cbuComparados === 2
    && c.notas.some(n => /130 caracteres \(Bonafide\) no trae registro de control/.test(n)), c.notas);
}
{
  const r = leerAcreditaciones([archivo('campari.txt', [tabCab(2), tabRen(1, '1.000,50'), tabRen(2, '2000,00')], '\n')]);
  const [a] = r.archivos;
  assert('CUIL e importe: importe con coma decimal y punto de miles, sin CBU; la cantidad del primer renglón hace de control',
    a.formato === 'CUIL e importe (Campari)' && a.renglones.length === 2 && a.renglones[0].cuil === cuil(1) && a.renglones[0].centavos === 100050
    && a.renglones[1].centavos === 200000 && a.renglones[0].cbu.length === 0 && a.renglones[0].renglon === 2 && a.control.cantidad === 2, a);
}
{
  const X = globalThis.XLSX;
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([
    ['Acreditación noviembre'], [],
    ['Legajo', 'Apellido y nombre', 'CBU', 'Importe'],
    [1, 'SANGUINETTI JAVIER', cbu(1), 1000.5],
    ['2', 'ALBELLA GUSTAVO', cbu(2), '2.000,00'],
    [null, 'TOTAL', null, 3000.5],
  ]), 'Hoja1');
  const bytes = new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx' }));
  const r = leerAcreditaciones([{ nombre: 'acreditacion.xlsx', bytes }]);
  const [a] = r.archivos;
  assert('Excel: se lee por encabezados (legajo, importe, CBU); la fila de totales no es una acreditación y se avisa',
    a?.formato === 'Excel con encabezados' && a.renglones.length === 2 && a.renglones[0].legajo === '1' && a.renglones[0].centavos === 100050
    && a.renglones[1].centavos === 200000 && a.renglones[0].cbu[0][2] === cbu(1) && a.sinCola === false && r.avisos.some(x => /sin legajo ni CUIL/.test(x)), r);
  const wb2 = X.utils.book_new();
  X.utils.book_append_sheet(wb2, X.utils.aoa_to_sheet([['Nombre', 'Sucursal'], ['FALCIONI JULIO CESAR', 'Centro']]), 'Hoja1');
  const r2 = leerAcreditaciones([{ nombre: 'otro.xlsx', bytes: new Uint8Array(X.write(wb2, { type: 'array', bookType: 'xlsx' })) }]);
  assert('Excel sin columnas de importe y de legajo o CUIL: no se lee, y el error dice qué se buscó y qué trae',
    r2.archivos.length === 0 && r2.errores.length === 1 && /Importe/.test(r2.errores[0]) && /Legajo/.test(r2.errores[0]) && /nombre, sucursal/.test(r2.errores[0]), r2.errores);
}
{
  const raro = leerAcreditaciones([archivo('raro.txt', [renglon(80, [[1, 'XYZ']]), renglon(80, [[1, 'XYZ']])])]);
  assert('formato no reconocido: no se ignora; el error dice el largo, cómo empieza y qué formatos se esperaban',
    raro.archivos.length === 0 && raro.errores.length === 1 && /raro\.txt/.test(raro.errores[0]) && /80 caracteres/.test(raro.errores[0])
    && /"XYZ"/.test(raro.errores[0]) && /Santander 650/.test(raro.errores[0]) && /1023/.test(raro.errores[0]) && /\[FALTA:/.test(raro.errores[0]), raro.errores);
  const roto = leerAcreditaciones([archivo('roto.txt', [sanH(), renglon(650, [[1, 'D'], [3, num(1, 16)], [444, 'IMPORTE']]), sanT(1, 0)])]);
  assert('formato reconocido con un importe que no es número: no vale cero, el archivo no se controla y se dice el renglón',
    roto.archivos.length === 0 && roto.errores.length === 1 && /Santander 650/.test(roto.errores[0]) && /renglón 2/.test(roto.errores[0]), roto.errores);
  const dos = leerAcreditaciones([archivo('a.txt', [cred(1, 1000)]), archivo('copia de a.txt', [cred(1, 1000)]), archivo('vacio.txt', [''])]);
  assert('el mismo archivo con otro nombre se lee una sola vez, y un archivo vacío se avisa',
    dos.archivos.length === 1 && dos.renglones.length === 1 && dos.avisos.some(x => /copia de otro archivo/.test(x)) && dos.avisos.some(x => /vacío/.test(x)), dos.avisos);
  const ene = leerAcreditaciones([{ nombre: 'ñ.txt', bytes: Uint8Array.from([...enc(renglon(173, [[1, '2'], [16, num(100000, 15)], [71, cuil(1)], [152, cbu(1)]])), 13, 10].map((b, i) => (i === 40 ? 0xd1 : b))) }]);
  assert('un byte fuera de ASCII (Ñ en latin-1) ocupa una posición: no corre los campos', ene.archivos[0]?.formato === 'Credicoop 173' && ene.renglones[0].cuil === cuil(1) && ene.renglones[0].cbu[0][2] === cbu(1));
}

// ── El control ──────────────────────────────────────────────────────────────

const ACUM = [fila('1', P28, 'IMP_NETO', 1000), fila('2', P28, 'IMP_NETO', 2000), fila('3', P28, 'IMP_NETO', 3000)];
const santander = (ds, { cola = true, cant = ds.length, total = null, nombre = 'santander.txt' } = {}) =>
  archivo(nombre, [sanH(), ...ds.map(d => sanD(...d)), ...(cola ? [sanT(cant, total ?? ds.reduce((s, d) => s + d[1], 0))] : [])]);

{
  const r = calcularAcreditacion(paquete(ACUM), PERIODO, ['nota de contexto'], [santander([[1, 1000], [2, 2000], [3, 3000]])]);
  assert('todo coincide: 3 legajos evaluados, ninguna alerta, nada fuera de legajo, y se pudo comparar',
    r.controlId === 'm4p_acreditacion' && r.conteos.evaluados === 3 && r.conteos.alertas === 0 && r.fueraDeLegajo.length === 0 && r.sinComparables === false
    && r.filas.length === 3 && r.filas.every(f => !f.alerta && f.diferencia === 0) && r.conteos.cbuComparados === 3, r);
  assert('la fila muestra el neto, lo acreditado, el archivo y sólo los últimos 4 dígitos del CBU',
    delLegajo(r, 1)[0].neto === 1000 && delLegajo(r, 1)[0].acreditado === 1000 && delLegajo(r, 1)[0].archivo === 'santander.txt' && delLegajo(r, 1)[0].cbu === cbu(1).slice(-4)
    && !JSON.stringify(r).includes(cbu(1)), delLegajo(r, 1));
  assert('las notas dicen archivos, totales, la tolerancia y la nota de contexto',
    /santander\.txt \(Santander 650, 3\)/.test(r.notas[0]) && /6\.000,00/.test(r.notas[0]) && r.notas.includes('nota de contexto') && r.notas.some(n => /Tolerancia por acreditación: 0,01 en Santander 650/.test(n)), r.notas);
}
{
  const r = calcularAcreditacion(paquete(ACUM), PERIODO, [], [santander([[1, 1000], [2, 2000.02], [3, 3000.01]])]);
  assert('tolerancia de un centavo: 0,01 de diferencia pasa; 0,02 es un importe distinto (hallazgo real con la diferencia)',
    !delLegajo(r, 3)[0].alerta && delLegajo(r, 3)[0].diferencia === 0.01 && delLegajo(r, 2)[0].alerta && delLegajo(r, 2)[0].sugerencia === 'real'
    && delLegajo(r, 2)[0].diferencia === 0.02 && /Acreditado 2\.000,02/.test(delLegajo(r, 2)[0].obs) && r.conteos.alertas === 1, r.filas);
}
{
  const acum = [fila('1', P28, 'IMP_NETO', 1000.5), fila('2', P28, 'IMP_NETO', 2000.4), fila('3', P28, 'IMP_NETO', 3001.5)];
  const r = calcularAcreditacion(paquete(acum), PERIODO, [], [archivo('piano.txt', [pay(1, 1000), pay(2, 2001), pay(3, 3000), trl(3, 6001)])]);
  assert('Piano manda pesos enteros: hasta 1 peso por acreditación pasa (truncado o redondeado); más de 1 peso es hallazgo',
    !delLegajo(r, 1)[0].alerta && delLegajo(r, 1)[0].diferencia === -0.5 && !delLegajo(r, 2)[0].alerta && delLegajo(r, 3)[0].alerta && delLegajo(r, 3)[0].diferencia === -1.5, r.filas);
  assert('Piano: el archivo no trae legajo, sale del CUIL de la tabla de empleados; el CBU partido coincide con el del legajo',
    r.conteos.evaluados === 3 && r.conteos.cbuComparados === 3 && r.notas.some(n => /1,00 en PAY 1023 \(Piano\)/.test(n)), r.notas);
  const mismo = calcularAcreditacion(paquete(acum), PERIODO, [], [santander([[1, 1000], [2, 2000.4], [3, 3001.5]])]);
  assert('la misma diferencia de 50 centavos en un formato con centavos SÍ es hallazgo', delLegajo(mismo, 1)[0].alerta && delLegajo(mismo, 1)[0].diferencia === -0.5);
}
{
  // Cuenta partida: el neto de 3000 del legajo 3 se acredita en dos CBU (dos renglones).
  const datos = [datoPago(1), datoPago(2), datoPago(3), datoPago(3, { ID_DATO_PAGO: '2', CBU: cbu(7) })];
  const r = calcularAcreditacion(paquete(ACUM, { datos }), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 1800], [3, 1200, { c: cbu(7) }]])]);
  const f3 = delLegajo(r, 3);
  assert('cuenta partida: dos renglones del mismo legajo se suman antes de comparar contra el neto de la paga',
    f3.length === 1 && !f3[0].alerta && f3[0].acreditado === 3000 && f3[0].diferencia === 0 && /Cuenta partida/.test(f3[0].obs) && f3[0].renglones === '4, 5' && r.conteos.alertas === 0, f3);
}
{
  // PGI: el legajo 3 tiene dos pagas en el mes y cobra cada una en dos mitades iguales, a dos CBU.
  const datos = [datoPago(1), datoPago(2), datoPago(3), datoPago(3, { ID_DATO_PAGO: '2', CBU: cbu(7) })];
  const acum = [...ACUM, fila('3', '2026-11-13', 'IMP_NETO', 1300)];
  const mitad = { c: cbu(7) };
  const q1 = santander([[3, 650], [3, 650, mitad]], { nombre: 'q1.txt' });
  const r = calcularAcreditacion(paquete(acum, { datos }), PERIODO, [], [q1, santander([[1, 1000], [2, 2000], [3, 1500], [3, 1500, mitad]], { nombre: 'mes.txt' })]);
  const f3 = delLegajo(r, 3);
  assert('dos pagas en el mes, las dos partidas en mitades iguales: cada una cierra con sus dos renglones',
    f3.length === 2 && f3.every(f => !f.alerta && f.diferencia === 0 && /Cuenta partida/.test(f.obs)) && f3.map(f => `${f.acreditado}:${f.archivo}`).sort().join() === '1300:q1.txt,3000:mes.txt' && r.conteos.alertas === 0, f3);
  const una = delLegajo(calcularAcreditacion(paquete(acum, { datos }), PERIODO, [], [q1, santander([[1, 1000], [2, 2000], [3, 1500], [3, 1400, mitad]], { nombre: 'mes.txt' })]), 3);
  assert('…y si una mitad viene por otro importe, esa paga se marca y la otra cierra',
    una.filter(f => f.pago === '2026-11-13' && !f.alerta && f.acreditado === 1300).length === 1 && una.some(f => f.alerta && f.pago === P28), una);
  // Dos acreditaciones mal que se compensan no son una cuenta partida, traiga fecha el archivo o no.
  const dosPagas = [fila('1', '2026-11-13', 'IMP_NETO', 1000), fila('1', P28, 'IMP_NETO', 1100)];
  for (const [cual, archivos] of [
    ['con fecha', [santander([[1, 600, { fecha: '20261113' }], [1, 700, { fecha: '20261113' }]], { nombre: 'q1.txt' }), santander([[1, 400], [1, 400]], { nombre: 'mes.txt' })]],
    ['sin fecha', [archivo('q1.txt', [cred(1, 600), cred(1, 700)]), archivo('mes.txt', [cred(1, 400), cred(1, 400)])]],
  ]) {
    const x = calcularAcreditacion(paquete(dosPagas, { legs: [1] }), PERIODO, [], archivos);
    assert(`dos acreditaciones mal que se compensan entre sí se marcan (${cual})`, x.conteos.alertas === 1 && !delLegajo(x, 1).some(f => /Cuenta partida/.test(f.obs)), delLegajo(x, 1));
  }
  const sobraYfalta = calcularAcreditacion(paquete([fila('1', '2026-11-13', 'IMP_NETO', 1000), fila('1', P28, 'IMP_NETO', 1500)], { legs: [1] }), PERIODO, [],
    [archivo('q1.txt', [cred(1, 600), cred(1, 400), cred(1, 300)]), archivo('mes.txt', [cred(1, 1200)])]);
  assert('lo que sobró en una quincena no completa la otra paga: se marca', sobraYfalta.conteos.alertas === 1, delLegajo(sobraYfalta, 1));
  const unoYuno = calcularAcreditacion(paquete([fila('1', '2026-11-13', 'IMP_NETO', 500), fila('1', P28, 'IMP_NETO', 1000)], { legs: [1] }), PERIODO, [], [santander([[1, 450, { fecha: '20261127' }], [1, 550, { fecha: '20261127' }]])]);
  assert('dos pagas y dos renglones que suman una de ellas, sin la fecha de ninguna: son dos importes distintos, no una cuenta partida',
    delLegajo(unoYuno, 1).length === 2 && delLegajo(unoYuno, 1).every(f => f.alerta && f.diferencia !== null), delLegajo(unoYuno, 1));
  // La del 28 vino en dos partes con su fecha y la del 13 todavía no se pagó: falta una, no hay dos importes mal (D-205).
  const deDosLegs = (r1, r2) => calcularAcreditacion(paquete([fila('1', '2026-11-13', 'IMP_NETO', 500), fila('1', P28, 'IMP_NETO', 1000), fila('2', '2026-11-13', 'IMP_NETO', 700)], { legs: [1, 2] }), PERIODO, [],
    [santander([[1, r1], [1, r2]], { nombre: 'mes.txt' }), santander([[2, 700, { fecha: '20261113' }]], { nombre: 'q1.txt' })]);
  const enPartes = delLegajo(deDosLegs(450, 550), 1);
  assert('dos renglones con la fecha de una paga que la suman justo son esa paga; la otra queda sin acreditar',
    enPartes.length === 2 && enPartes.some(f => f.pago === P28 && !f.alerta && f.acreditado === 1000 && /Cuenta partida/.test(f.obs)) && enPartes.some(f => f.pago === '2026-11-13' && f.alerta && /sin acreditación/.test(f.obs)), enPartes);
  const enDosDias = (otra) => delLegajo(calcularAcreditacion(paquete([fila('1', '2026-11-13', 'IMP_NETO', 1000), fila('1', P28, 'IMP_NETO', 700), fila('2', P28, 'IMP_NETO', 800)], { legs: [1, 2] }), PERIODO, [],
    [santander([[1, 450, { fecha: '20261113' }]], { nombre: 'anticipo.txt' }), santander([[1, 550, { fecha: otra }]], { nombre: 'sac.txt' }), santander([[2, 800]], { nombre: 'mes.txt' })]), 1);
  assert('…también si una parte se depositó otro día, en el que no hay ninguna paga (el aguinaldo del 13, acreditado el 18)',
    enDosDias('20261118').some(f => f.pago === '2026-11-13' && !f.alerta && f.acreditado === 1000) && enDosDias('20261118').some(f => f.pago === P28 && f.alerta && f.acreditado === null), enDosDias('20261118'));
  assert('…pero si la otra lleva la fecha de la otra paga, son dos importes distintos', enDosDias('20261128').length === 2 && enDosDias('20261128').every(f => f.alerta && f.diferencia !== null), enDosDias('20261128'));
  // Las partes no son de otra paga: ni por la fecha ni por el importe de una de octubre. Y sin fecha no se juntan.
  const conOctubre = (netoOct, archivo2) => delLegajo(calcularAcreditacion(paquete([fila('1', '2026-10-28', 'IMP_NETO', netoOct), fila('1', '2026-11-13', 'IMP_NETO', 1000), fila('1', P28, 'IMP_NETO', 700), fila('2', P28, 'IMP_NETO', 800)], { legs: [1, 2] }), PERIODO, [],
    [santander([[1, 450, { fecha: '20261113' }]], { nombre: 'anticipo.txt' }), archivo2, santander([[2, 800]], { nombre: 'mes.txt' })]), 1);
  const sinJuntar = (fs) => !fs.some(f => /Cuenta partida/.test(f.obs)) && fs.some(f => f.alerta);
  const el = (fecha) => santander([[1, 550, { fecha }]], { nombre: 'sac.txt' });
  assert('…con una paga de octubre que no tiene nada que ver, se juntan', conOctubre(600, el('20261118')).some(f => /Cuenta partida/.test(f.obs)), conOctubre(600, el('20261118')));
  assert('…si la otra lleva la fecha de la paga de octubre, no', sinJuntar(conOctubre(600, el('20261028'))), conOctubre(600, el('20261028')));
  assert('…si coincide con el neto de octubre, tampoco: puede ser un pago repetido', sinJuntar(conOctubre(550, el('20261118'))), conOctubre(550, el('20261118')));
  assert('…y si el archivo no trae fecha, tampoco', sinJuntar(conOctubre(600, archivo('sac.txt', [cred(1, 550)]))), conOctubre(600, archivo('sac.txt', [cred(1, 550)])));
  const noSuman = delLegajo(deDosLegs(450, 549), 1);
  assert('…y si no la suman, siguen siendo dos importes distintos', noSuman.length === 2 && noSuman.every(f => f.alerta && f.diferencia !== null), noSuman);
  const demas = delLegajo(calcularAcreditacion(paquete(ACUM, { datos }), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 1500], [3, 1500, mitad], [3, 1500]])]), 3);
  assert('una mitad repetida: la paga cierra con dos y el renglón de más se marca', demas.filter(f => !f.alerta && f.acreditado === 3000).length === 1 && demas.filter(f => f.alerta && f.acreditado === 1500).length === 1, demas);
}
{
  // Falta el archivo del 14 y sólo se cargó el del 28: el renglón es de la paga de su fecha, aunque el neto coincida con la otra (D-184).
  const seis = [1, 2, 3, 4, 5, 6];
  const mes = (netoDel14) => seis.flatMap(n => [fila(String(n), '2026-11-14', 'IMP_NETO', netoDel14(n)), fila(String(n), P28, 'IMP_NETO', 2000)]);
  const correr = (acum, archivos) => calcularAcreditacion(paquete(acum, { legs: seis }), PERIODO, [], archivos);
  const unaSola = (r) => r.conteos.alertas === 0 && r.filas.filter(f => f.alerta).length === 1 && /no está en ninguno de los archivos/.test(r.filas.find(f => f.alerta).obs) && r.filas.find(f => f.alerta).pago === '2026-11-14';
  const igualNeto = correr(mes(n => (n === 1 ? 2000 : 500 + n)), [santander(seis.map(n => [n, 2000]))]);
  assert('dos pagas con el mismo neto: el renglón va a la de su fecha, y falta un solo archivo, dicho una vez', unaSola(igualNeto) && delLegajo(igualNeto, 1).map(f => f.pago).join() === P28, igualNeto.filas.filter(f => f.alerta));
  const partida = correr(mes(n => 500 + n), [santander([[1, 501], [1, 1499], ...seis.slice(1).map(n => [n, 2000])])]);
  assert('una parte de la cuenta partida coincide con el neto de la otra paga: sigue siendo de la paga de su fecha', unaSola(partida) && /Cuenta partida/.test(delLegajo(partida, 1)[0].obs), partida.filas.filter(f => f.alerta));

  // Los errores de verdad más parecidos se siguen marcando.
  const q1 = (xs) => santander(xs.map(([n, p]) => [n, p, { fecha: '20261114' }]), { nombre: 'q1.txt' });
  const alertasDe = (r, l) => delLegajo(r, l).filter(f => f.alerta).map(f => f.pago).join();
  const falto = correr(mes(n => (n === 1 ? 2000 : 500 + n)), [q1(seis.slice(1).map(n => [n, 500 + n])), santander(seis.map(n => [n, 2000]))]);
  assert('…si al legajo le falta de verdad la del 14, se marca esa y no la del 28', falto.conteos.alertas === 1 && alertasDe(falto, 1) === '2026-11-14', falto.filas.filter(f => f.alerta));
  const mal = correr(mes(n => (n === 1 ? 2000 : 500 + n)), [q1(seis.map(n => [n, n === 1 ? 1900 : 500 + n])), santander(seis.map(n => [n, 2000]))]);
  assert('…si la del 14 se pagó por otro importe, se marca esa', mal.conteos.alertas === 1 && alertasDe(mal, 1) === '2026-11-14', mal.filas.filter(f => f.alerta));
  const corta = correr(mes(n => 500 + n), [q1(seis.slice(1).map(n => [n, 500 + n])), santander([[1, 501], [1, 1499], ...seis.slice(1).map(n => [n, 2000])])]);
  assert('…si en el del 28 vinieron las dos y una por menos, el legajo se marca', corta.conteos.alertas === 1 && delLegajo(corta, 1).some(f => f.alerta), corta.filas.filter(f => f.alerta));
  // Sin fecha, o con una que no es de ninguna paga, nada cambia.
  const otraFecha = correr(mes(n => (n === 1 ? 2000 : 500 + n)), [santander(seis.map(n => [n, 2000, { fecha: '20261127' }]))]);
  assert('…con una fecha que no es de ninguna paga, el renglón va a la primera con ese neto, como antes', alertasDe(otraFecha, 1) === P28 && otraFecha.conteos.alertas === 6, otraFecha.filas.filter(f => f.alerta));
}
{
  // El mismo CUIL en dos legajos, uno con la paga del 14 y otro con la del 28, por el mismo neto: manda la fecha.
  const r = calcularAcreditacion(paquete([fila('1', '2026-11-14', 'IMP_NETO', 2000), fila('2', P28, 'IMP_NETO', 2000), fila('3', P28, 'IMP_NETO', 3000)],
    { datos: [datoPago(1), datoPago(2, { CBU: cbu(1) }), datoPago(3)], emp: [...empleados([1, 3]), { ID_EMPLEADO: '2', CUIL: cuilGuiones(1) }] }), PERIODO, [],
  [archivo('santander.txt', [sanH(), renglon(650, [[1, 'D'], [3, num(99, 16)], [224, cuil(1)], [403, cbu(1).slice(0, 8)], [414, cbu(1).slice(8, 22)], [436, '20261128'], [444, num(cts(2000), 15)]]), sanD(3, 3000), sanT(2, 5000)])]);
  assert('un CUIL con dos legajos y el mismo neto: el renglón va al legajo que cobra en esa fecha', delLegajo(r, 2).length === 1 && !delLegajo(r, 2)[0].alerta && delLegajo(r, 1).length === 0, r.filas);
  // Los dos cobran el 28. El renglón que trae el legajo 1 dice 27; el que trae sólo el CUIL dice 28, y no le saca la paga.
  const soloCuil = archivo('dos.txt', [sanH(), renglon(650, [[1, 'D'], [3, num(99, 16)], [224, cuil(1)], [403, cbu(1).slice(0, 8)], [414, cbu(1).slice(8, 22)], [436, '20261128'], [444, num(cts(2000), 15)]]), sanT(1, 2000)]);
  const dos = calcularAcreditacion(paquete([fila('1', P28, 'IMP_NETO', 2000), fila('2', P28, 'IMP_NETO', 2000)],
    { datos: [datoPago(1), datoPago(2, { CBU: cbu(1) })], emp: [...empleados([1]), { ID_EMPLEADO: '2', CUIL: cuilGuiones(1) }] }), PERIODO, [], [santander([[1, 2000, { fecha: '20261127' }]], { nombre: 'uno.txt' }), soloCuil]);
  assert('…y el renglón que ya trae el legajo se lleva su paga antes que el dudoso, aunque la fecha del dudoso sea exacta', dos.conteos.alertas === 0 && dos.conteos.pagasAcreditadas === 2, dos.filas);
}
{
  // Dos quincenas: dos pagas del mes del mismo legajo, cada una con su acreditación (no se suman en el mes).
  const acum = [fila('1', '2026-11-13', 'IMP_NETO', 400), fila('1', P28, 'IMP_NETO', 600), fila('2', P28, 'IMP_NETO', 2000)];
  const r = calcularAcreditacion(paquete(acum), PERIODO, [], [santander([[1, 400, { fecha: '20261113' }]], { nombre: 'q1.txt' }), santander([[1, 600], [2, 2000]], { nombre: 'q2.txt' })]);
  assert('dos quincenas: cada paga se empareja con su acreditación, por paga y no por la suma del mes',
    delLegajo(r, 1).length === 2 && delLegajo(r, 1).every(f => !f.alerta) && delLegajo(r, 1).map(f => `${f.pago}:${f.archivo}`).join() === '2026-11-13:q1.txt,2026-11-28:q2.txt' && r.conteos.evaluados === 2, delLegajo(r, 1));
}
{
  // Duplicado de otro mes: el legajo 1 trae, además de la del mes, una acreditación igual al neto de octubre.
  const acum = [...ACUM, fila('1', '2026-10-29', 'IMP_NETO', 950), fila('4', '2026-10-29', 'IMP_NETO', 700)];
  const r = calcularAcreditacion(paquete(acum, { legs: [1, 2, 3, 4] }), PERIODO, [],
    [santander([[1, 1000], [2, 2000], [3, 3000], [1, 950], [1, 950], [4, 700]])]);
  const f1 = delLegajo(r, 1);
  assert('una acreditación que coincide con el neto de una paga de otro mes: a revisar (¿pago repetido?), y la paga del mes queda bien',
    f1.length === 3 && !f1.find(f => f.pago === P28).alerta && f1.filter(f => /pago repetido o de otro mes/.test(f.obs)).length === 1
    && f1.find(f => /pago repetido/.test(f.obs)).pago === '2026-10-29' && f1.find(f => /pago repetido/.test(f.obs)).sugerencia === null, f1);
  assert('cada paga de otro mes explica UN solo renglón: el segundo igual queda sin paga que lo explique',
    f1.filter(f => /sin una paga del legajo con ese neto/.test(f.obs)).length === 1);
  assert('legajo sin pagas en el mes cuya acreditación es el neto de otro mes: probablemente explicado',
    delLegajo(r, 4).length === 1 && delLegajo(r, 4)[0].sugerencia === 'explicado' && delLegajo(r, 4)[0].alerta && r.conteos.evaluados === 4 && r.conteos.otroMes === 2
    && r.notas.some(n => /coinciden con el neto de una paga de otro mes \(2026-10-29\)/.test(n)), delLegajo(r, 4));
}
{
  // Cuenta en dólares: el legajo 2 tiene dos cuentas vigentes; el archivo acredita en la de dólares.
  const datos = [datoPago(1), datoPago(2), datoPago(2, { ID_DATO_PAGO: '2', ID_FORMA_PAGO: 'TU$', CBU: cbuDolar(2) }), datoPago(3)];
  const r = calcularAcreditacion(paquete(ACUM, { datos }), PERIODO, [], [santander([[1, 1000], [2, 2000, { c: cbuDolar(2) }], [3, 3000]])]);
  assert('acreditado en la cuenta en dólares del legajo: hallazgo real, con los últimos 4 dígitos y sin el CBU entero',
    delLegajo(r, 2)[0].alerta && delLegajo(r, 2)[0].sugerencia === 'real' && /cuenta en dólares/.test(delLegajo(r, 2)[0].obs)
    && delLegajo(r, 2)[0].obs.includes(cbuDolar(2).slice(-4)) && !JSON.stringify(r).includes(cbuDolar(2)) && r.conteos.alertas === 1, delLegajo(r, 2));
}
{
  // CBU distinto del maestro: un dígito cambiado en el bloque 2.
  const mal = cbu(2).slice(0, 12) + (cbu(2)[12] === '9' ? '8' : '9') + cbu(2).slice(13);
  const r = calcularAcreditacion(paquete(ACUM), PERIODO, [], [santander([[1, 1000], [2, 2000, { c: mal }], [3, 3000]])]);
  assert('CBU del archivo distinto del vigente en Meta4: hallazgo real que dice en qué dígito difiere',
    delLegajo(r, 2)[0].alerta && delLegajo(r, 2)[0].sugerencia === 'real' && /no es ninguno de los 1 vigentes/.test(delLegajo(r, 2)[0].obs)
    && /difiere en el dígito 13 del CBU/.test(delLegajo(r, 2)[0].obs) && delLegajo(r, 2)[0].diferencia === 0 && !delLegajo(r, 1)[0].alerta, delLegajo(r, 2));
  // El CBU del legajo 3 venció antes del pago: no hay vigente con qué comparar.
  const datos = [datoPago(1), datoPago(2), datoPago(3, { FEC_FIN: '2026-10-31 00:00:00' })];
  const venc = calcularAcreditacion(paquete(ACUM, { datos }), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000]])]);
  assert('la vigencia del CBU se mira a la fecha de pago: sin CBU vigente no hay alerta, se dice en una nota',
    !delLegajo(venc, 3)[0].alerta && venc.conteos.cbuComparados === 2 && venc.notas.some(n => /1 legajo sin CBU en los datos de pago/.test(n)), venc.notas);
  const sinDp = calcularAcreditacion(paquete(ACUM, { datos: null }), PERIODO, [], [santander([[1, 1000], [2, 2000, { c: mal }], [3, 3000]])]);
  assert('sin la tabla de datos de pago: se controla sólo el importe y la nota lo dice con [FALTA: …]',
    sinDp.conteos.alertas === 0 && sinDp.conteos.cbuComparados === 0 && sinDp.notas.some(n => /\[FALTA: tabla datos_pago/.test(n)), sinDp.notas);
}
{
  // Archivo sin cola (cortado) y cola que no coincide con el detalle.
  const sinCola = calcularAcreditacion(paquete(ACUM), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000]], { cola: false })]);
  assert('archivo sin registro de control: puede estar cortado; es un hallazgo fuera de legajo y el control no queda limpio',
    sinCola.conteos.alertas === 0 && sinCola.fueraDeLegajo.length === 1 && /sin registro de control/.test(sinCola.fueraDeLegajo[0])
    && sinLegajo(sinCola).length === 1 && sinLegajo(sinCola)[0].alerta && /puede estar cortado/.test(sinLegajo(sinCola)[0].obs) && /3 acreditaciones/.test(sinLegajo(sinCola)[0].obs), sinCola.fueraDeLegajo);
  const mala = calcularAcreditacion(paquete(ACUM), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000]], { cant: 4, total: 6500 })]);
  assert('el registro de control no coincide con el detalle (cantidad y total): hallazgo real del archivo',
    sinLegajo(mala).length === 1 && sinLegajo(mala)[0].sugerencia === 'real' && /dice 4 acreditaciones por 6\.500,00 y el detalle suma 3 por 6\.000,00/.test(sinLegajo(mala)[0].obs)
    && sinLegajo(mala)[0].diferencia === -500 && mala.fueraDeLegajo.some(x => /no coincide con su registro de control/.test(x)), sinLegajo(mala));
  const prov = calcularAcreditacion(paquete(ACUM), PERIODO, [], [archivo('provincia.txt', [prov1(), prov2(1, 1000), prov2(2, 2000), prov2(3, 3000)])]);
  assert('Provincia sin el renglón 3 del final: se lee igual y avisa que le falta el control',
    prov.conteos.alertas === 0 && prov.fueraDeLegajo.some(x => /sin registro de control/.test(x)) && prov.conteos.evaluados === 3);
}
{
  // Legajo sin neto (acreditación sin paga) y neto sin archivo.
  const r = calcularAcreditacion(paquete([...ACUM, fila('4', '2026-09-29', 'IMP_NETO', 100)], { legs: [1, 2, 3, 4] }), PERIODO, [], [santander([[1, 1000], [2, 2000], [4, 555]])]);
  assert('acreditación de un legajo sin ninguna paga con ese neto: a revisar, y el legajo cuenta como evaluado',
    delLegajo(r, 4).length === 1 && delLegajo(r, 4)[0].alerta && delLegajo(r, 4)[0].sugerencia === null && delLegajo(r, 4)[0].neto === null
    && delLegajo(r, 4)[0].acreditado === 555 && /sin una paga del legajo con ese neto/.test(delLegajo(r, 4)[0].obs), delLegajo(r, 4));
  assert('neto de la paga sin acreditación en los archivos de esa paga: a revisar, con la forma de pago del legajo; el acreditado es "sin dato", no cero',
    delLegajo(r, 3).length === 1 && delLegajo(r, 3)[0].alerta && delLegajo(r, 3)[0].acreditado === null && delLegajo(r, 3)[0].diferencia === null
    && /sin acreditación/.test(delLegajo(r, 3)[0].obs) && /forma de pago en Meta4: TR/.test(delLegajo(r, 3)[0].obs) && r.conteos.evaluados === 4 && r.conteos.alertas === 2, delLegajo(r, 3));
}
{
  // Una paga entera que no está en ningún archivo (anticipo del 13) y un CUIL que no está en la base.
  const acum = [...ACUM, fila('1', '2026-11-13', 'IMP_NETO', 300), fila('2', '2026-11-13', 'IMP_NETO', 200)];
  const r = calcularAcreditacion(paquete(acum), PERIODO, [], [archivo('credicoop.txt', [cred(1, 1000), cred(2, 2000), cred(3, 3000), cred(8, 444)])]);
  assert('una paga entera sin archivo: una sola fila (no una por legajo) con cuántos legajos y cuánto, fuera de la cuenta de legajos',
    sinLegajo(r).filter(f => f.pago === '2026-11-13').length === 1 && /2 legajos, neto 500,00/.test(sinLegajo(r).find(f => f.pago === '2026-11-13').obs)
    && r.filas.filter(f => f.legajo !== '' && f.pago === '2026-11-13').length === 0 && r.fueraDeLegajo.some(x => /1 paga del mes que no está en ningún archivo/.test(x)) && r.conteos.alertas === 0, sinLegajo(r));
  assert('acreditación de un CUIL que no está en la base: fila sin legajo con el archivo y el renglón, y no deja el control limpio',
    sinLegajo(r).some(f => /Renglón 4: acreditación de un documento o legajo que no está en la base/.test(f.obs) && f.acreditado === 444 && f.archivo === 'credicoop.txt')
    && r.fueraDeLegajo.some(x => /1 acreditación de un documento/.test(x)) && r.conteos.sinLegajo === 1, sinLegajo(r));
}
{
  // CUIL sin tabla de empleados; y legajo del archivo con ceros adelante.
  const sinEmp = calcularAcreditacion(paquete(ACUM, { emp: null }), PERIODO, [], [archivo('credicoop.txt', [cred(1, 1000)])]);
  assert('el archivo identifica por CUIL y el paquete no trae empleados: no corre y dice qué falta',
    /^Sin controlar: los archivos identifican al empleado por CUIL/.test(sinEmp.error) && /\[FALTA: tabla empleados/.test(sinEmp.error) && sinEmp.filas === undefined, sinEmp);
  const porLeg = calcularAcreditacion(paquete(ACUM, { emp: null }), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000]])]);
  assert('sin empleados pero con el legajo en el archivo (con ceros adelante): se empareja por legajo y se dice',
    porLeg.conteos.alertas === 0 && porLeg.conteos.pagasAcreditadas === 3 && porLeg.notas.some(n => /no trae la tabla de empleados/.test(n)), porLeg.notas);
  const exacto = calcularAcreditacion(paquete(ACUM, { emp: null, legajoKeyMode: 'exacto' }), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000]])]);
  assert('el legajo del archivo se busca sin los ceros de relleno aunque el cliente compare legajos tal cual', exacto.error === undefined && exacto.conteos.pagasAcreditadas === 3, exacto);
  const cruzado = calcularAcreditacion(paquete(ACUM, { emp: [{ ID_EMPLEADO: '2', CUIL: cuilGuiones(1) }, { ID_EMPLEADO: '1', CUIL: cuilGuiones(2) }, ...empleados([3])] }), PERIODO, [],
    [santander([[1, 2000, { c: cbu(2) }], [2, 1000, { c: cbu(1) }], [3, 3000]])]);
  assert('cuando el renglón trae CUIL y legajo, manda el CUIL de la tabla de empleados (como el script)', cruzado.conteos.alertas === 0 && delLegajo(cruzado, 2)[0].acreditado === 2000, cruzado.filas);
}
{
  // Sin archivos, sin ninguno legible, y uno legible con otro que no.
  const p = paquete(ACUM);
  assert('sin archivos de acreditación: no corre y lo dice', /^Sin controlar: no se cargó ningún archivo de acreditación/.test(calcularAcreditacion(p, PERIODO, [], []).error)
    && /^Sin controlar/.test(calcularAcreditacion(p, PERIODO, []).error));
  const nada = calcularAcreditacion(p, PERIODO, [], [archivo('raro.txt', [renglon(80, [[1, 'XYZ']])])]);
  assert('ningún archivo con formato conocido: no corre, con el detalle de lo que se encontró', /^Sin controlar: ningún archivo de acreditación se pudo leer/.test(nada.error) && /80 caracteres/.test(nada.error));
  const mixto = calcularAcreditacion(p, PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000]]), archivo('raro.txt', [renglon(80, [[1, 'XYZ']])])]);
  assert('un archivo legible y otro no reconocido: corre, pero el no reconocido sale como fila de alerta y fuera de legajo (no queda limpio)',
    mixto.conteos.alertas === 0 && mixto.conteos.archivosSinControlar === 1 && mixto.fueraDeLegajo.some(x => /1 archivo que no se pudo leer/.test(x))
    && sinLegajo(mixto).some(f => f.alerta && /raro\.txt: formato de banco no reconocido/.test(f.obs)), mixto.fueraDeLegajo);
  const total = (r) => r.fichas[1].label;
  const otro = archivo('raro2.txt', [renglon(81, [[1, 'XYZ']])]), bueno = santander([[1, 1000], [2, 2000], [3, 3000]]);
  assert('el rótulo del total dice qué archivo le falta; con más de uno, cuántos', total(mixto) === 'Total sin el archivo raro.txt'
    && total(calcularAcreditacion(p, PERIODO, [], [bueno, archivo('raro.txt', [renglon(80, [[1, 'XYZ']])]), otro])) === 'Total sin 2 archivos del banco', mixto.fichas);
  assert('si se leyeron todos, el rótulo queda como estaba', total(calcularAcreditacion(p, PERIODO, [], [bueno])) === 'Total acreditado');
}
{
  // Ningún legajo comparable: el archivo es de otra gente.
  const r = calcularAcreditacion(paquete(ACUM), PERIODO, [], [archivo('credicoop.txt', [cred(8, 100), cred(9, 200)])]);
  assert('ningún legajo se pudo comparar: sinComparables = true (el orquestador lo lleva a rojo)',
    r.sinComparables === true && r.conteos.comparados === 0 && r.conteos.evaluados === 3 && r.conteos.pagasAcreditadas === 0 && r.fueraDeLegajo.length === 2, r.fueraDeLegajo);
}
{
  // Neto negativo o cero no se acredita; retroactivo en la misma fecha de pago se suma a la paga.
  const acum = [fila('1', P28, 'IMP_NETO', 900), fila('1', P28, 'IMP_NETO', 100, '2026-10-31'), fila('2', P28, 'IMP_NETO', -50), fila('3', P28, 'IMP_NETO', 0)];
  const r = calcularAcreditacion(paquete(acum), PERIODO, [], [santander([[1, 1000]])]);
  assert('el neto de la paga suma todas las imputaciones de esa fecha de pago; un neto en cero o negativo no espera acreditación',
    r.conteos.evaluados === 1 && r.conteos.pagasDelMes === 1 && delLegajo(r, 1)[0].neto === 1000 && r.conteos.alertas === 0 && r.filas.length === 1, r.filas);
}
{
  // Parámetro neto_por_concepto: el neto del cliente es el 8450.
  const acum = [fila('1', P28, 'IMP_NETO', 1), fila('1', P28, 'IMP_NETO2', 1000), fila('2', P28, 'IMP_NETO2', 2000)];
  const r = calcularAcreditacion(paquete(acum, { parametros: { cliente: { neto_por_concepto: 8450 }, motivos: { neto_por_concepto: 'paga por el 8450' } } }), PERIODO, [], [santander([[1, 1000], [2, 2000]])]);
  assert('neto_por_concepto: compara contra el concepto del cliente, lo marca específico y lo informa',
    r.conteos.alertas === 0 && delLegajo(r, 1)[0].neto === 1000 && delLegajo(r, 1)[0].especifico === true && r.parametrosCliente.some(x => x.nombre === 'neto_por_concepto')
    && /concepto 8450 \(específico del cliente\)/.test(r.notas[0]), r.notas[0]);
}
{
  // Base con varias empresas: el legajo 5 es de la empresa B y esta corrida es de la A.
  const acum = [...ACUM, fila('5', P28, 'IMP_NETO', 5000)];
  const hist = [...[1, 2, 3].map(l => ({ ID_EMPLEADO: String(l), FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'A' })),
    { ID_EMPLEADO: '5', FEC_INICIO: '2020-01-01 00:00:00', FEC_FIN: '', ID_EMPRESA: 'B' }];
  const tablas = { acumulado_largo: acum, conceptos: CONCEPTOS, rl_columnas: RL, hist_empresas: hist, empleados: empleados([1, 2, 3, 5]), datos_pago: [1, 2, 3, 5].map(l => datoPago(l)) };
  const r = calcularAcreditacion(armarPaquete(tablas, { empresas: ['A'] }), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000], [5, 5000]])]);
  assert('con corte por empresa: la acreditación de un legajo de otra empresa de la base no es un hallazgo, va en una nota con su importe',
    r.conteos.alertas === 0 && r.conteos.evaluados === 3 && r.conteos.deOtraEmpresa === 1 && delLegajo(r, 5).length === 0
    && r.notas.some(n => /Base con varias empresas: 1 acreditación \(5\.000,00\)/.test(n)), r.notas);
  // Sin corte: un legajo que está en empleados pero no tiene ninguna paga en el acumulado.
  const sinPagas = calcularAcreditacion(paquete(ACUM, { emp: empleados([1, 2, 3, 6]) }), PERIODO, [], [archivo('credicoop.txt', [cred(1, 1000), cred(2, 2000), cred(3, 3000), cred(6, 600)])]);
  assert('legajo conocido por su CUIL pero sin ninguna paga en el paquete: a revisar, por legajo',
    delLegajo(sinPagas, 6).length === 1 && delLegajo(sinPagas, 6)[0].alerta && /no tiene pagas desde dos meses antes del período/.test(delLegajo(sinPagas, 6)[0].obs) && sinPagas.conteos.alertas === 1, delLegajo(sinPagas, 6));
}
{
  // Mismo número de renglones y de pagas sin pareja: importes distintos emparejados de mayor a menor.
  const acum = [fila('1', '2026-11-13', 'IMP_NETO', 400), fila('1', P28, 'IMP_NETO', 600)];
  const r = calcularAcreditacion(paquete(acum, { legs: [1] }), PERIODO, [], [santander([[1, 610], [1, 390]])]);
  const f = delLegajo(r, 1);
  assert('dos pagas y dos renglones que no coinciden: son dos importes distintos (mayor con mayor), no "falta y sobra"',
    f.length === 2 && f.every(x => x.alerta && x.sugerencia === 'real') && f.find(x => x.pago === P28).diferencia === 10 && f.find(x => x.pago === '2026-11-13').diferencia === -10, f);
}

// Ventana de pagas: como el script, sólo desde dos meses antes del período.
{
  const viejo = [fila('1', P28, 'IMP_NETO', 1000), fila('2', P28, 'IMP_NETO', 2000), fila('3', '2026-05-28', 'IMP_NETO', 3000)];
  const r = calcularAcreditacion(paquete(viejo), PERIODO, [], [santander([[1, 1000], [2, 2000], [3, 3000]])]);
  assert('un legajo cuya última paga es de hace más de dos meses no está en la base: el renglón sale como alerta sin neto, no explicado por una paga vieja',
    delLegajo(r, 3).length === 1 && delLegajo(r, 3)[0].alerta && /desde dos meses antes del período/.test(delLegajo(r, 3)[0].obs) && delLegajo(r, 3)[0].neto === null && r.conteos.evaluados === 2, { filas: r.filas, c: r.conteos });
}

// ── Lo que hacía marcar a gente que estaba bien (o dejaba pasar lo que no) ───

const libroXls = (hojas) => {
  const X = globalThis.XLSX, wb = X.utils.book_new();
  for (const [n, filas] of hojas) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(filas), n);
  return new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx' }));
};
const TRES = [fila('1', P28, 'IMP_NETO', 1000), fila('2', P28, 'IMP_NETO', 2000), fila('3', P28, 'IMP_NETO', 3000)];
const conExcel = (hojas) => calcularAcreditacion(paquete(TRES), PERIODO, [], [{ nombre: 'banco.xlsx', bytes: libroXls(hojas) }]);

{
  // El .xls que es HTML (como los de Axton): con <html> SheetJS leía 1.000,00 como 1.
  const tabla = '<table><tr><th>Legajo</th><th>Importe</th></tr><tr><td>1</td><td>1.000,00</td></tr><tr><td>2</td><td>2.000,00</td></tr><tr><td>3</td><td>3.000,00</td></tr></table>';
  for (const [t, txt] of [['con <html>', `<html><body>${tabla}</body></html>`], ['sin <html>', tabla]]) {
    const r = calcularAcreditacion(paquete(TRES), PERIODO, [], [{ nombre: 'banco.xls', bytes: enc(txt) }]);
    assert(`Excel que en realidad es HTML (${t}): 1.000,00 son mil pesos y los tres cierran`, !r.error && r.conteos.alertas === 0 && r.conteos.evaluados === 3, r.error || r.filas);
  }
}
{
  const r = conExcel([['Santander', [['Legajo', 'Importe'], [1, 1000], [2, 2000]]], ['Galicia', [['Legajo', 'Importe'], [3, 3000], [9, 99999]]]]);
  assert('Excel con una hoja por banco: se leen todas; el que está en la segunda no sale como "sin acreditar" y el que sobra se ve',
    !delLegajo(r, 3).some(x => x.alerta) && r.filas.some(x => x.alerta && x.acreditado === 99999), r.filas);
  assert('…y la nota dice qué hojas se sumaron', r.notas.some(n => /se leyeron y se sumaron las hojas "Santander", "Galicia"/.test(n)), r.notas);

  const sin = conExcel([['Banco', [['Legajo', 'Importe'], [1, 1000], [2, 2000], [3, 3000]]], ['Otros', [['Empleado', 'Detalle'], ['SILVA SANTIAGO', 500]]]]);
  assert('Excel con una hoja que no se entendió: se dice cuál y el control no queda limpio',
    sin.conteos.alertas === 0 && sin.fueraDeLegajo?.some(t => /1 hoja de un Excel con datos que no se leyó.*hoja "Otros"/.test(t)) && sin.notas.some(n => /la hoja "Otros" tiene datos y no se leyó/.test(n)), [sin.fueraDeLegajo, sin.notas]);

  const datos = [['Legajo', 'Importe'], [1, 1000], [2, 2000], [3, 3000]];
  const copia = conExcel([['Hoja1', datos], ['Copia', datos]]);
  assert('Excel con la misma hoja repetida: no se suma dos veces, y se dice', copia.conteos.alertas === 0 && copia.notas.some(n => /la hoja "Copia" trae las mismas acreditaciones/.test(n)), copia.filas);
}
{
  const r = conExcel([['H', [['Legajo', 'Importe bruto', 'Importe neto'], [1, 1300, 1000], [2, 2600, 2000], [3, 3900, 3000]]]]);
  assert('Excel con bruto y neto: se compara el neto', !r.error && r.conteos.alertas === 0, r.error || r.filas);
  const r2 = conExcel([['H', [['Legajo', 'Importe', 'Monto'], [1, 1300, 1000]]]]);
  assert('Excel con dos columnas de importe y sin forma de saber cuál: no se elige una, no corre y dice cuáles son',
    /más de una columna de importe \("importe", "monto"\)/.test(r2.error || ''), r2.error);
  const r3 = conExcel([['H', [['Legajo', 'Importe'], [1, 1000], [2, 2000], [3, 3000], ['TOTAL', 6000]]]]);
  assert('Excel con "TOTAL" en la columna del legajo: es la fila de total, no un legajo', r3.conteos.alertas === 0 && sinLegajo(r3).every(x => !x.alerta), r3.filas);
}
{
  // Un CUIL con dos legajos (reingreso, dos empresas): manda el legajo del renglón, no el orden de la tabla.
  const emp = (...ls) => ls.map(l => ({ ID_EMPLEADO: String(l), CUIL: cuilGuiones(7) }));
  const santanderDe = (...xs) => archivo('s.txt', [sanH(), ...xs.map(([l, pesos]) => renglon(650, [[1, 'D'], [3, num(l, 16)], [224, cuil(7)], [403, cbu(7).slice(0, 8)], [414, cbu(7).slice(8, 22)], [436, '20261128'], [444, num(cts(pesos), 15)]])),
    sanT(xs.length, xs.reduce((t, x) => t + x[1], 0))]);
  const datos = [1, 2].map(l => datoPago(l, { CBU: cbu(7) }));
  for (const orden of [[1, 2], [2, 1]]) {
    const r = calcularAcreditacion(paquete([fila('2', P28, 'IMP_NETO', 1000)], { emp: emp(...orden), datos }), PERIODO, [], [santanderDe([2, 1000])]);
    assert(`un reingreso (el mismo CUIL en dos legajos, tabla en orden ${orden.join()}) va a su legajo vigente`, r.conteos.alertas === 0 && delLegajo(r, 2).length === 1, r.filas);
    const dos = calcularAcreditacion(paquete([fila('1', P28, 'IMP_NETO', 1000), fila('2', P28, 'IMP_NETO', 500)], { emp: emp(...orden), datos }), PERIODO, [], [santanderDe([1, 1000], [2, 500])]);
    assert(`dos legajos activos de la misma persona, cada uno con su acreditación (orden ${orden.join()}): los dos cierran`, dos.conteos.alertas === 0 && dos.conteos.evaluados === 2, dos.filas);
    // El PAY no trae legajo: decide la paga que tenga ese neto.
    const pay7 = (pesos) => renglon(1023, [[1, 'PAY'], [49, cuil(7)], [92, num(cts(pesos), 15)], [452, cbu(7).slice(0, 7)], [463, cbu(7).slice(8, 22)]]);
    const sinLeg = calcularAcreditacion(paquete([fila('1', P28, 'IMP_NETO', 1000), fila('2', P28, 'IMP_NETO', 500)], { emp: emp(...orden), datos }), PERIODO, [], [archivo('p.txt', [pay7(500), pay7(1000), trl(2, 1500)])]);
    assert(`sin legajo en el renglón (orden ${orden.join()}): cada acreditación va al legajo que tiene ese neto`, sinLeg.conteos.alertas === 0, sinLeg.filas);
  }
}
{
  // El archivo de octubre con los mismos netos cerraba perfecto contra noviembre.
  const conFecha = (fecha) => calcularAcreditacion(paquete([fila('1', P28, 'IMP_NETO', 1000)], { legs: [1] }), PERIODO, [], [archivo('s.txt', [sanH(), sanD(1, 1000, { fecha }), sanT(1, 1000)])]);
  const oct = conFecha('20261028');
  assert('el archivo del banco con fecha de otro mes se compara igual, pero lo dice y no queda verde',
    oct.conteos.evaluados === 1 && oct.fueraDeLegajo?.some(t => /1 archivo del banco con fecha de otro mes/.test(t)) && oct.filas.some(x => /tienen fecha 2026-10-28.*puede ser el archivo de otro mes/.test(x.obs || '')), [oct.fueraDeLegajo, oct.filas]);
  const dic = conFecha('20261201');
  assert('acreditar la paga del 28/11 el 1/12 es normal: sin aviso', !dic.fueraDeLegajo?.length && dic.conteos.alertas === 0, dic.fueraDeLegajo);
}
{
  // El de Piano no trae fecha: cada renglón dice de qué mes es el sueldo ("SUELDO 11-2026").
  const conSueldo = (...meses) => calcularAcreditacion(paquete(ACUM), PERIODO, [], [archivo('piano.txt',
    [...meses.map((m, i) => { const l = pay(i + 1, (i + 1) * 1000); return `${l.slice(0, 25)}SUELDO ${m}${l.slice(39)}`; }), trl(3, 6000)])]);
  const oct = conSueldo('10-2026', '10-2026', '10-2026');
  assert('el archivo de Piano con los sueldos de otro mes: se compara igual, pero lo dice y no queda verde',
    oct.conteos.evaluados === 3 && oct.fueraDeLegajo.some(t => /1 archivo del banco con fecha de otro mes/.test(t))
    && oct.filas.some(x => /Todas las acreditaciones .*sueldo de 2026-10 y se está controlando 2026-11: puede ser el archivo de otro mes/.test(x.obs || '')), [oct.fueraDeLegajo, oct.filas]);
  assert('…un sueldo atrasado mezclado con los del mes no avisa', !conSueldo('11-2026', '10-2026', '11-2026').fueraDeLegajo.length);
  assert('…y el del mes tampoco', !conSueldo('11-2026', '11-2026', '11-2026').fueraDeLegajo.length);
}
{
  // Guardado de nuevo en UTF-8, la Ñ ocupa dos lugares y el importe se lee corrido.
  const conEnie = renglon(650, [[1, 'D'], [3, num(1, 16)], [30, 'ESPAÑA'], [224, cuil(1)], [403, cbu(1).slice(0, 8)], [414, cbu(1).slice(8, 22)], [436, '20261128'], [444, num(cts(1000), 15)]]);
  const texto = [sanH(), conEnie, sanT(1, 1000)].join('\r\n');
  const mal = leerAcreditaciones([{ nombre: 'u.txt', bytes: new TextEncoder().encode(texto) }]);
  assert('TXT vuelto a guardar en otra codificación: no se lee corrido, y pide el original', mal.renglones.length === 0 && /renglón 2 tiene una Ñ o una tilde guardada en otra codificación.*Usá el archivo original/.test(mal.errores[0] || ''), mal);
  assert('…y el original, con la misma Ñ, se lee', leerAcreditaciones([{ nombre: 'o.txt', bytes: enc(texto) }]).renglones[0]?.importe === 1000);
  const corrido = leerAcreditaciones([archivo('c.txt', [sanH(), `${sanD(1, 1000).slice(0, 100)} ${sanD(1, 1000).slice(100)}`, sanT(1, 1000)])]);
  assert('TXT con un renglón de otro largo: no se lee, y dice cuál y cuánto mide', /renglón 2 tiene 651 caracteres y en este formato son 650/.test(corrido.errores[0] || ''), corrido.errores);
  const colaCorta = leerAcreditaciones([archivo('t.txt', [sanH(), sanD(1, 1000), sanT(1, 1000).trimEnd()])]);
  // Santander guardado con un editor que saca los espacios del final: los datos están todos.
  const recortado = [sanH(), sanD(1, 1000), sanD(2, 2000.5), sanT(2, 3000.5)].map(l => l.trimEnd());
  for (const [cual, L] of [['todos los renglones, también la cabecera', recortado], ['todos menos la cabecera', [sanH(), ...recortado.slice(1)]]]) {
    const x = leerAcreditaciones([archivo('r.txt', L)]);
    assert(`Santander sin los espacios del final (${cual}): se lee normal`, x.errores.length === 0 && x.archivos[0]?.formato === 'Santander 650'
      && x.renglones.map(d => d.importe).join() === '1000,2000.5' && x.renglones[1].cuil === cuil(2) && x.archivos[0].control?.cantidad === 2, x);
  }
  const cortado = leerAcreditaciones([archivo('x.txt', [sanH(), sanD(1, 1000).slice(0, 450), sanT(1, 1000)])]);
  assert('Santander con un renglón cortado antes del importe: no se lee, y dice que faltan datos (no que está corrido)',
    cortado.renglones.length === 0 && /renglón 2 tiene 450 caracteres y el importe termina en la posición 458: le faltan datos del final/.test(cortado.errores[0] || ''), cortado.errores);
  const sinUno = (l, i) => l.slice(0, i) + l.slice(i + 1);
  for (const [cual, l] of [['con sus espacios', sinUno(`${sanD(1, 1000).slice(0, 470)}X${sanD(1, 1000).slice(471)}`, 100)], ['y sin espacios al final', sinUno(`${sanD(1, 1000).slice(0, 470)}X`, 100)]]) {
    const y = leerAcreditaciones([archivo('y.txt', [sanH(), l, sanT(1, 1000)])]);
    assert(`Santander con un carácter de menos en el medio, ${cual}: no se lee`, y.renglones.length === 0 && /posiciones pueden estar corridas/.test(y.errores[0] || ''), y);
  }
  assert('un registro de control sin los espacios del final se lee igual', colaCorta.errores.length === 0 && colaCorta.archivos[0]?.control?.centavos === 100000, colaCorta);
}

assert(`legajosAlerta: ${corridasRevisadas()} corridas revisadas, ninguna con conteo incoherente`, corridasRevisadas() > 0, corridasRevisadas());

console.log(`\n${ok} ok, ${fail} con falla`);
if (fail) process.exit(1);
