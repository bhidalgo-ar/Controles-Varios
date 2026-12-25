// planillaPerfumistasControl.test.js — Planilla del Sindicato de Perfumistas (COTY, Generar Reporte)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/planillaPerfumistasControl.test.js
//
// Datos 100% inventados: legajos chicos y nombres de la lista de jugadores de Banfield de CLAUDE.md.
// El Tabulado se arma con SheetJS en la forma del de COTY (encabezado en la fila 1, Cant/Imp en la 2)
// y se lee con el lector real (`readTabuladoAxtonGtn`), así el test cubre también la lectura.
//
// Lo que fija, en orden de qué cuesta más caro si se rompe:
//   1. El filtro de convenio va ANTES de sumar: el 600000 de Viajantes no entra a la cuota sindical.
//   2. Un legajo con dos liquidaciones SUMA (y '007' y '7' son el mismo empleado).
//   3. Entran las bajas y los legajos con bruto 0; un concepto que no vino vale 0.
//   4. Los tres avisos (sin 600004 con S.A.C. y cuota, concepto 28xx fuera de la lista, ficha
//      incompleta) salen y no frenan.
//   5. Una columna obligatoria que falta corta con su nombre.
//   6. El .xls: dos hojas, los 16 encabezados literales, tipos de celda, encabezado en negrita con
//      fondo amarillo y la hoja Ayuda sin datos de personas.

globalThis.document = { addEventListener: () => {} };

// El default trae también XLSX.CFB (como el build completo que carga la app desde el CDN);
// el namespace de la importación por nombre no lo expone.
import XLSXdefault from 'xlsx';
globalThis.XLSX = XLSXdefault;

const { readTabuladoAxtonGtn } = await import('./js/parsers/gtnGsmaParser.js');
const {
  runPlanillaPerfumistas, summarizePlanillaPerfumistas, armarXlsPerfumistas, HOJA_AYUDA,
} = await import('./js/controls/planillaPerfumistas.js');
const { aSerialExcel, ESTILOS_XLS } = await import('./js/exports/xlsBiff8.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { filterControlsForClient } = await import('./js/controls/scope.js');
const { semaforoTierOf } = await import('./js/controls/semaforo.js');

let pass = 0;
let fail = 0;
function assert(label, cond, extra) {
  if (cond) { pass++; console.log(`✓ ${label}`); } else { fail++; console.log(`✗ ${label}`, extra ?? ''); }
}
const casi = (a, b) => Math.abs(a - b) < 0.005;

// ── El Tabulado inventado ────────────────────────────────────────────────────

const PERF = '157/91 Perfumistas';
const VIAJ = '308/75 Viajantes';
const CONCEPTOS = ['1000', '3513', '2250', '2804', '2805', '2806', '600000', '600015', '600004', '880104'];
const NOMBRES = {
  1000: 'Sueldo Basico', 3513: 'Adicional Basico', 2250: 'Vacaciones', 2804: 'SAC 1er Sem',
  2805: 'SAC Proporcional', 2806: 'SAC Otro', 600000: 'Cuota Sindical', 600015: 'Cuota Solidaria',
  600004: 'Sind. Optativo s/SAC', 880104: 'Contribucion Empresa',
};

function tabulado(filas, { sinColumna = null, conceptos = CONCEPTOS } = {}) {
  const ficha = ['Legajo', 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Convenio', 'Categoría', 'liquidacion']
    .filter(c => c !== sinColumna);
  const enc = [...ficha];
  const sub = ficha.map(() => null);
  // `600000__2`: el mismo código en una segunda columna. Al archivo va con el mismo encabezado.
  const grupos = [...(sinColumna === 'Bruto' ? [] : ['Bruto']), ...(filas.some(f => f.imp?.retenciones) ? ['Retenciones'] : []), ...conceptos.map(c => `${c} - ${NOMBRES[c.split('__')[0]]}`)];
  for (const g of grupos) { enc.push(g.replace('__2', ''), null); sub.push('Cant', 'Imp'); }
  const aoa = [enc, sub];
  const total = ficha.map((_, i) => (i === 0 ? 'TOTAL GENERAL' : null));
  const sumas = grupos.map(() => 0);
  for (const f of filas) {
    const fila = ficha.map(c => ({
      Legajo: f.legajo, 'Apellido y Nombre': f.nombre, CUIL: f.cuil, Ingreso: f.ingreso,
      Convenio: f.convenio, 'Categoría': f.categoria, liquidacion: f.liq || 'Mensual 11-2026',
    })[c] ?? null);
    grupos.forEach((g, i) => {
      const cod = { Bruto: 'bruto', Retenciones: 'retenciones' }[g] || g.split(' - ')[0];
      const v = f.imp?.[cod] ?? null;
      fila.push(null, v);
      sumas[i] += Number(v) || 0;
    });
    aoa.push(fila);
  }
  sumas.forEach(s => total.push(null, s));
  aoa.push(total);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Liquidaciones.20261130.120000.1');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

const filasBase = [
  // Afiliado, dos liquidaciones (mensual + SAC proporcional de la baja), legajo con ceros.
  { legajo: '007', nombre: 'SANGUINETTI JAVIER', cuil: '99 11111111 2', ingreso: '2010-03-01', convenio: PERF, categoria: 'Vendedor A',
    imp: { bruto: 1000, 1000: 800, 3513: 100, 600000: 20, 600015: 10, 880104: 15, 2250: 50 } },
  { legajo: '7', nombre: 'SANGUINETTI JAVIER', cuil: '99 11111111 2', ingreso: '2010-03-01', convenio: PERF, categoria: 'Vendedor A',
    liq: 'Bajas 11-2026', imp: { bruto: 500, 2805: 400, 600000: 5 } },
  // Con S.A.C. y cuota pero sin 600004 → aviso.
  { legajo: '2', nombre: 'ALBELLA GUSTAVO', cuil: '99222222223', ingreso: '2015-06-15', convenio: PERF, categoria: 'Vendedor B',
    imp: { bruto: 2000, 1000: 2000, 600000: 40, 600015: 20, 880104: 30, 2804: 1000 } },
  // Bruto 0 y sin categoría → entra, con aviso de ficha.
  { legajo: '3', nombre: 'FALCIONI JULIO CESAR', cuil: '99333333334', ingreso: '2020-01-10', convenio: PERF, categoria: '',
    imp: { bruto: 0 } },
  // Con 600004 → sin aviso; trae un 2806 (aguinaldo fuera de la lista) → aviso general.
  { legajo: '4', nombre: 'SILVA SANTIAGO', cuil: '99444444445', ingreso: '2018-09-01', convenio: PERF, categoria: 'Vendedor A',
    imp: { bruto: 3000, 1000: 3000, 600000: 60, 600004: 12, 2804: 1500, 2806: 7 } },
  // Viajantes: tiene 600000 y no tiene que entrar.
  { legajo: '9', nombre: 'LUCCHETTI CRISTIAN', cuil: '99999999990', ingreso: '2012-02-02', convenio: VIAJ, categoria: 'Viajante',
    imp: { bruto: 5000, 1000: 5000, 600000: 999 } },
];

function correr(filas = filasBase, opts = {}, mapping = {}) {
  const leido = readTabuladoAxtonGtn(tabulado(filas, opts));
  return runPlanillaPerfumistas(leido.parsedRows, [], {
    tabAxtonMeta: leido.parseMetadata, tabAxtonFileName: 'COTY - Tabulado Gral 11-2026.xlsx',
    period: '2026-11', ...mapping,
  });
}

const r = correr();
assert('corre sin error', !r.error, r.error);
const fila = (leg) => r.filas.find(f => String(f.legajo) === String(leg));

// 1. Filtro antes de sumar
assert('Viajantes no entra a la planilla', !fila(9));
assert('…y su 600000 no entra a la cuota sindical (20+5+40+60 = 125)', casi(r.totales.cuotaSindical, 125), r.totales.cuotaSindical);
assert('cuenta las filas de otros convenios con cuota', r.conteos.filasOtrosConvenios === 1 && r.conteos.otrosConCuota === 1);

// 2. Suma por legajo, con la clave del cliente
const s7 = fila(7);
assert("'007' y '7' son un solo legajo, que sale como número 7", r.filas.filter(f => f.legajo === 7).length === 1);
assert('…el bruto suma las dos liquidaciones (1000 + 500)', casi(s7.bruto, 1500));
assert('…la cuota sindical suma y sale en positivo (20 + 5)', casi(s7.cuotaSindical, 25));
assert('…el básico es 1000 + 3513 (800 + 100)', casi(s7.basico, 900));
assert('…el S.A.C. de la baja entra (2805)', casi(s7.sac, 400));
assert('…solidaria y contribución en positivo', casi(s7.cuotaSolidaria, 10) && casi(s7.contribucion, 15));
assert('…vacaciones (2250)', casi(s7.vacaciones, 50));
assert('…CUIL sin separadores, como número', s7.cuil === 99111111112);
assert('…ingreso como fecha ISO', s7.ingreso === '2010-03-01');
assert('…razón social y lugar fijos (con el espacio final)', s7.razonSocial === 'Coty Argentina S.A.' && s7.lugarTrabajo === 'Av.del Libertador 8620 Piso 6 ');

// 3. Bajas, bruto 0, conceptos ausentes
assert('entran 4 legajos, ordenados', r.filas.map(f => f.legajo).join(',') === '2,3,4,7', r.filas.map(f => f.legajo));
assert('el de bruto 0 entra', fila(3) && fila(3).bruto === 0 && r.conteos.brutoCero === 1);
const sinVacaciones = correr(filasBase, { conceptos: CONCEPTOS.filter(c => c !== '2250') });
assert('un concepto que no vino vale 0 y se dice', !sinVacaciones.error && sinVacaciones.totales.vacaciones === 0
  && sinVacaciones.avisos.generales.some(g => g.includes('2250')));
assert('el S.A.C. no suma el 2806 (fuera de la lista)', casi(fila(4).sac, 1500));

// 4. Avisos
assert('aviso: S.A.C. y cuota sin 600004 (legajos 2 y 7, no el 4 que lo tiene)',
  r.avisos.sinOptativo.map(f => f.legajo).join() === '2,7' && fila(2).optativoSac === 0 && casi(fila(4).optativoSac, 12));
assert('aviso: concepto de aguinaldo 2806 fuera de la lista, con su importe',
  r.avisos.sacDesconocidos.length === 1 && r.avisos.sacDesconocidos[0].codigo === '2806' && casi(r.avisos.sacDesconocidos[0].importe, 7));
assert('aviso: legajo sin categoría', r.avisos.faltaFicha.some(f => f.legajo === 3 && f.falta.includes('categoría')));
assert('…y la celda queda vacía, no inventada', fila(3).categoria === null);
const s = summarizePlanillaPerfumistas(r);
assert('summarize: informa, no falla, con los avisos como insights', s.status === 'info' && s.insights.length === 3);

// Totales de control
{
  // Un código en dos columnas: suman las dos, en la planilla y en el total de control.
  const dos = correr([
    { ...filasBase[0], imp: { bruto: 1000, 600000: 20 } },
    { ...filasBase[3], categoria: 'Vendedor A', imp: { bruto: 1000, '600000__2': 25 } },
  ], { conceptos: [...CONCEPTOS, '600000__2'] });
  assert('600000 en dos columnas: entran las dos (20 + 25 = 45)', casi(dos.totales.cuotaSindical, 45)
    && casi(dos.totalesTabulado.cuotaSindical, 45) && casi(dos.filas.find(f => f.legajo === 3).cuotaSindical, 25), dos.totales);
  assert('600000 en dos columnas: se avisa', dos.avisos.generales.some(g => g.includes('más de una columna') && g.includes('600000')), dos.avisos.generales);
  const sacDoble = correr([{ ...filasBase[4], imp: { bruto: 1, 600004: 1, 2804: 10, '2804__2': 5 } }], { conceptos: [...CONCEPTOS, '2804__2'] });
  assert('2804 en dos columnas: el S.A.C. las suma y no lo da por desconocido', casi(sacDoble.totales.sac, 15) && sacDoble.avisos.sacDesconocidos.length === 0);

  // Una devolución: no es una cuota cobrada.
  const dev = correr([
    { ...filasBase[0], imp: { bruto: 1000, 600000: 20, 880104: 15 } },
    { ...filasBase[3], categoria: 'Vendedor A', imp: { bruto: 1000, 600000: -30, 880104: 5 } },
  ]);
  assert('cuota devuelta: sale en negativo, no como cobrada', dev.filas.find(f => f.legajo === 3).cuotaSindical === -30, dev.filas);
  assert('cuota devuelta: el total cierra con el Tabulado (20 − 30 = −10)', casi(dev.totales.cuotaSindical, -10) && casi(dev.totalesTabulado.cuotaSindical, -10));
  assert('cuota devuelta: nombra al empleado, en el aviso y en la tarjeta', dev.avisos.devoluciones.length === 1
    && dev.avisos.devoluciones[0].legajo === 3 && summarizePlanillaPerfumistas(dev).insights.some(i => /devuelta/.test(i.label)), dev.avisos);
  // El signo lo dice el archivo: el de COTY los trae en positivo; el mismo mes en negativo da la misma planilla.
  const conRetenciones = (signo) => correr([
    { ...filasBase[0], imp: { bruto: 1000, retenciones: 200 * signo, 600000: 20 * signo, 600015: 10 * signo } },
    { ...filasBase[3], categoria: 'Vendedor A', imp: { bruto: 1000, retenciones: 90 * signo, 600000: -30 * signo } },
    { ...filasBase[4], imp: { bruto: 1000, retenciones: 80 * signo, 600000: -5 * signo } },
  ]);
  for (const signo of [1, -1]) {
    const x = conRetenciones(signo);
    assert(`descuentos en ${signo > 0 ? 'positivo' : 'negativo'}: la cuota cobrada en positivo y las dos devueltas en negativo`,
      x.filas.find(f => f.legajo === 7).cuotaSindical === 20 && x.filas.find(f => f.legajo === 7).cuotaSolidaria === 10
      && x.filas.find(f => f.legajo === 3).cuotaSindical === -30 && x.avisos.devoluciones.length === 2, x.filas);
  }
  assert('sin la columna Retenciones y con los descuentos en negativo también los da vuelta', casi(correr([
    { ...filasBase[0], imp: { bruto: 1000, 600000: -20, 600015: -10 } }]).totales.cuotaSindical, 20));
  const conSD = correr([{ ...filasBase[0], imp: { bruto: 1000, 600000: 'S/D' } }, { ...filasBase[4], imp: { bruto: 10, 600000: 3 } }]);
  const sSD = summarizePlanillaPerfumistas(conSD);
  assert('un importe ilegible: no dice «lista para descargar», frena el verde y nombra la celda', /No la subas todavía/.test(sSD.headline)
    && sSD.semaforoFloor === 'warn' && conSD.avisos.generales.some(g => g.includes('«S/D»')), [sSD.headline, conSD.avisos.generales]);
  assert('…y se ve en amarillo, no en el gris de los que sólo generan un reporte (F-9)', semaforoTierOf(sSD) === 'warn'
    && semaforoTierOf(summarizePlanillaPerfumistas(r)) === 'info' && semaforoTierOf({ status: 'info', unitsTotal: null, semaforoFloor: null }) === 'info');
  const contribNeg = correr([{ ...filasBase[0], imp: { bruto: 1, 880104: -15 } }]);
  assert('la contribución sale en positivo aunque la columna venga en negativo', casi(contribNeg.totales.contribucion, 15) && contribNeg.avisos.devoluciones.length === 0);
  assert('sin devoluciones no hay aviso', r.avisos.devoluciones.length === 0);
  const noCierra = { ...r, totales: { ...r.totales, cuotaSindical: 1 } };
  assert('un total de control que no cierra se ve en la tarjeta', summarizePlanillaPerfumistas(noCierra).insights.some(i => i.type === 'danger' && i.value === 1));
  const { devoluciones, ...avisosViejos } = r.avisos;
  assert('una corrida guardada antes se resume igual', summarizePlanillaPerfumistas({ ...r, avisos: avisosViejos }).insights.length === 3);
}

assert('totales de la planilla iguales al Tabulado filtrado', Object.keys(r.totales).every(k => casi(r.totales[k], r.totalesTabulado[k])), [r.totales, r.totalesTabulado]);
assert('nombre del archivo con el período', r.fileName === 'Sindicato Perfumistas 11-2026.xls');

// 5. Columnas obligatorias
for (const col of ['CUIL', 'Convenio', 'Categoría', 'Ingreso', 'Bruto']) {
  const e = correr(filasBase, { sinColumna: col });
  assert(`sin la columna "${col}" no arma nada y lo dice`, !!e.error && e.error.includes(`"${col}"`), e.error);
}
const sinPerf = correr(filasBase.filter(f => f.convenio !== PERF));
assert('sin filas de Perfumistas corta y lista los convenios que hay', !!sinPerf.error && sinPerf.error.includes(VIAJ));

// 6. El .xls
const bytes = armarXlsPerfumistas(XLSX, r);
const wb = XLSX.read(bytes, { type: 'array', cellDates: true });
assert('el .xls tiene las hojas Datos y Ayuda', wb.SheetNames.join() === 'Datos,Ayuda', wb.SheetNames);
const aoa = XLSX.utils.sheet_to_json(wb.Sheets.Datos, { header: 1, raw: true });
assert('16 encabezados literales', aoa[0].length === 16 && aoa[0][8] === 'ANTIGÜEDAD' && aoa[0][12] === 'Sind. Optativo Perfumistas s/SAC'
  && aoa[0][3] === 'RAZON SOCIAL - EMPLEADOR' && aoa[0][15] === 'Observaciones', aoa[0]);
assert('una fila por legajo, sin fila de totales', aoa.length === 1 + r.filas.length);
const ws = wb.Sheets.Datos;
assert('legajo y CUIL son números', ws.A2.t === 'n' && ws.A2.v === 2 && ws.C2.t === 'n' && ws.C2.v === 99222222223);
assert('el importe es número', ws.G2.t === 'n' && ws.G2.v === 2000);
assert('ANTIGÜEDAD es fecha', ws.I2.t === 'd' || (ws.I2.t === 'n' && ws.I2.v === aSerialExcel('2015-06-15')), ws.I2);
assert('la categoría vacía queda vacía', !ws.F3);
const ayuda = XLSX.utils.sheet_to_json(wb.Sheets.Ayuda, { header: 1 });
assert('la hoja Ayuda es la de la planilla aceptada', ayuda.length === HOJA_AYUDA.length && ayuda[7][1] === 'En cantidad de meses');

// Estilos: se leen los registros del stream Workbook (SheetJS no los devuelve en un .xls).
{
  const cfb = XLSX.CFB.read(bytes, { type: 'array' });
  const stream = XLSX.CFB.find(cfb, 'Workbook').content;
  const dv = new DataView(Uint8Array.from(stream).buffer);
  const fuentes = [];
  const xfs = [];
  let xfEncabezado = null;
  for (let o = 0; o + 4 <= dv.byteLength;) {
    const tipo = dv.getUint16(o, true);
    const largo = dv.getUint16(o + 2, true);
    const d = o + 4;
    if (tipo === 0x0031) fuentes.push({ peso: dv.getUint16(d + 6, true) });
    if (tipo === 0x00E0) xfs.push({ fuente: dv.getUint16(d, true), patron: dv.getUint32(d + 14, true) >>> 26, color: dv.getUint16(d + 18, true) & 0x7F });
    if (tipo === 0x00FD && xfEncabezado === null && dv.getUint16(d, true) === 0 && dv.getUint16(d + 2, true) === 0) xfEncabezado = dv.getUint16(d + 4, true);
    if (tipo === 0 && largo === 0) break;
    o = d + largo;
  }
  const xfE = xfs[xfEncabezado];
  const fuenteDe = (i) => fuentes[i > 4 ? i - 1 : i];   // el índice 4 no existe en BIFF
  assert('el encabezado usa el estilo de encabezado', xfEncabezado === ESTILOS_XLS.encabezado);
  assert('…con fondo amarillo sólido', xfE && xfE.patron === 1 && xfE.color === 13, xfE);
  assert('…y en negrita', xfE && fuenteDe(xfE.fuente)?.peso === 700, [xfE, fuentes]);
}

// Registro y alcance
const reg = CONTROL_REGISTRY.planilla_perfumistas;
assert('está en el registry como Generar Reporte', reg && reg.group.mode === 'Generar Reporte' && reg.tabRequired === false);
const coty = { code: 'COTY', sourceSystem: 'axton' };
const otro = { code: 'GSMA', sourceSystem: 'axton' };
assert('se le ofrece a COTY', filterControlsForClient(Object.values(CONTROL_REGISTRY), coty).some(c => c.id === 'planilla_perfumistas'));
assert('…y no a otro cliente', !filterControlsForClient(Object.values(CONTROL_REGISTRY), otro).some(c => c.id === 'planilla_perfumistas'));

console.log(`\n${pass} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
