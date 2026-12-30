// axtonPaquete.test.js — Los reportes de Axton, con la forma del paquete de Meta4
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/axtonPaquete.test.js
//
// Contrato: specs/importador-paquete-axton.md. Los datos son inventados; lo que se
// reproduce es la forma de los reportes (encabezados, pares Cant/Imp, el texto de la
// liquidación escrito distinto en cada uno).

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;
globalThis.document = { addEventListener: () => {} };

const { leerLiquidacion, reconocerReporte, leerCarpetaAxton, leerArchivoAxton } = await import('./js/parsers/axtonPaqueteParser.js');
const { armarTablasAxton, evaluarAxton, parametrosParaAxton, resultadoEnAxton } = await import('./js/controls/axtonPaquete.js');
const { armarPaquete, runM4pAportes, runM4pDotacion, runM4pVacaciones, runM4pNegativos, summarizeM4pAportes, NECESIDADES } = await import('./js/controls/meta4Paquete.js');
const { leerAcreditaciones } = await import('./js/controls/meta4PaqueteAcreditacion.js');

let ok = 0, fail = 0;
function assert(desc, val, extra) {
  if (val) { console.log('✓', desc); ok++; }
  else     { console.error('✗', desc, extra === undefined ? '' : JSON.stringify(extra)); fail++; }
}

function xlsx(hoja, aoa) {
  const wb = XLSXmod.utils.book_new();
  XLSXmod.utils.book_append_sheet(wb, XLSXmod.utils.aoa_to_sheet(aoa), hoja);
  return new Uint8Array(XLSXmod.write(wb, { type: 'array', bookType: 'xlsx' }));
}
const cbu = (n) => String(n).repeat(22);

// ── Fixtures ────────────────────────────────────────────────────────────────

const CONCEPTOS = {
  1000: ['Sueldo Basico', 'Remunerativo'], 2804: ['SAC 1er semestre', 'Remunerativo'], 1694: ['Suspensión', 'Remunerativo'], 2250: ['Vacaciones', 'Remunerativo'],
  2251: ['Descuento Vacaciones', 'Remunerativo'], 503818: ['Suspension al 75% NR', 'Exento'],
  605110: ['JUBILACION', 'Retenciones'], 605120: ['INSSJ Y P', 'Retenciones'], 605130: ['OBRA SOCIAL', 'Retenciones'],
  600011: ['Desc Sobregiro anterior', 'Retenciones'], 880011: ['Contribucion Jubilacion', 'Patronal'],
};

/** recibos: { legajo, nombre, tipo, desc, pago, cbu, egreso, items: { codigo: importe | [cant, importe] } } */
function totales(mes, recibos, extra = []) {
  const col = mes.split('-').reverse().join('/');
  const filas = [['Legajo', 'Apellido y Nombre', 'Ingreso', 'Egreso', 'Grupo', 'Nro', 'Concepto', `Cant ${col}`, `Importe ${col}`, 'Liquidacion']];
  for (const r of [...recibos, ...extra]) for (const [cod, v] of Object.entries(r.items)) {
    const [cant, imp] = Array.isArray(v) ? v : [1, v];
    filas.push([r.legajo, r.nombre, r.ingreso ?? '01/03/2020', r.egreso ?? null, CONCEPTOS[cod][1], Number(cod), CONCEPTOS[cod][0], cant, imp, `Liquidación: ${r.tipo} - ${r.desc} - (c)`]);
  }
  return xlsx('ConceptosTabular', filas);
}
const suma = (r, grupo) => Object.entries(r.items).filter(([c]) => CONCEPTOS[c][1] === grupo).reduce((t, [, v]) => t + (Array.isArray(v) ? v[1] : v), 0);
function tabulado(mesTexto, recibos, { sinConceptos = [], sinFecha = false } = {}) {
  const cods = [...new Set(recibos.flatMap(r => Object.keys(r.items)))].filter(c => !sinConceptos.includes(Number(c)));
  const h1 = ['Legajo', 'Apellido y Nombre', ...(sinFecha ? [] : ['F.R.P.']), 'Ingreso', 'Egreso', 'Banco', 'CBU', 'Bruto', null, 'Retenciones', null, 'Exento', null, 'Neto', null];
  const h2 = h1.map((x, i) => (i < h1.indexOf('Bruto') ? null : (i - h1.indexOf('Bruto')) % 2 ? 'Imp' : 'Cant'));
  for (const c of cods) { h1.push(`${c} - ${CONCEPTOS[c][0]}`, null); h2.push('Cant', 'Imp'); }
  h1.push('liquidacion'); h2.push(null);
  const filas = [h1, h2];
  for (const r of recibos) {
    const rem = suma(r, 'Remunerativo'), exe = suma(r, 'Exento'), ret = suma(r, 'Retenciones');
    const f = [r.legajo, r.nombre, ...(sinFecha ? [] : [r.pago]), r.ingreso ?? '01/03/2020', r.egreso ?? null, 'BANCO UNO', r.cbu ?? cbu(1), 1, rem, 1, ret, 1, exe, 1, rem + exe - ret];
    for (const c of cods) { const v = r.items[c]; f.push(...(v === undefined ? [null, null] : Array.isArray(v) ? v : [1, v])); }
    f.push(`${r.tipo} ${mesTexto} (${r.desc}) - (c)`);
    filas.push(f);
  }
  return xlsx('Liquidaciones', filas);
}
/** El mismo Tabulado bajado con otro diseño: sin algunas columnas y, si se pide, sólo con importes (sin «Cant»), como el de Geopagos. */
function otroDisenio(bytes, { sinColumnas = [], soloImportes = false }) {
  const wb = XLSXmod.read(bytes, { type: 'array' });
  const [h1, h2, ...filas] = XLSXmod.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
  const titulo = h1.map((h, i) => (h2[i] === 'Imp' ? h1[i - 1] : h));
  const quedan = h1.map((_, i) => i).filter(i => !sinColumnas.includes(titulo[i]) && !(soloImportes && h2[i] === 'Cant'));
  const elegir = (f) => quedan.map(i => f[i] ?? null);
  return xlsx('Liquidaciones', soloImportes ? [elegir(titulo), ...filas.map(elegir)] : [elegir(h1), elegir(h2), ...filas.map(elegir)]);
}

const aportes = (rem, exe = 0) => ({ 605110: [11, rem * 0.11], 605120: [3, rem * 0.03], 605130: [3, (rem + exe) * 0.03] });
const NOV = [
  // Dos recibos del mismo mes: el neto y los haberes se suman, no se pisan.
  { legajo: 1, nombre: 'SANGUINETTI JAVIER', tipo: 'Mensual', desc: 'Mensuales 11-2026', pago: '30/11/2026', items: { 1000: [30, 1000000], 880011: [10.77, 107700], ...aportes(1000000) } },
  { legajo: 1, nombre: 'SANGUINETTI JAVIER', tipo: 'Vacaciones', desc: 'Vac 11-2026', pago: '10/11/2026', items: { 2250: [14, 500000], 2251: [14, -400000], ...aportes(100000) } },
  // Suspensión: no lleva jubilación y sí obra social.
  { legajo: 2, nombre: 'ALBELLA GUSTAVO', tipo: 'Mensual', desc: 'Mensuales 11-2026', pago: '30/11/2026', items: { 1000: [30, 800000], 1694: [5, -100000], 503818: [5, 75000], ...aportes(700000, 75000) } },
  // Pagado al mes siguiente.
  { legajo: 3, nombre: 'FALCIONI JULIO CESAR', tipo: 'Mensual', desc: 'Mensuales 11-2026', pago: '02/12/2026', items: { 1000: [30, 600000], ...aportes(600000) } },
  // Recibo que da cero.
  { legajo: 4, nombre: 'SILVA SANTIAGO', tipo: 'Mensual', desc: 'Mensuales 11-2026', pago: '30/11/2026', items: { 503818: [30, 100000], 600011: 100000 } },
];
const OCT = NOV.filter(r => r.tipo === 'Mensual').map(r => ({ ...r, desc: 'Mensuales 10-2026', pago: '30/10/2026', cbu: r.legajo === 2 ? cbu(2) : undefined }));
const PROVISION = { legajo: 1, nombre: 'SANGUINETTI JAVIER', tipo: 'Provisiones', desc: 'Provisiones 11-2026', items: { 880011: [10.77, 999] } };

const archivos = [
  { name: 'a.xlsx', bytes: totales('2026-11', NOV, [PROVISION]) },
  { name: 'b.xlsx', bytes: tabulado('Noviembre 2026', NOV) },
  // De octubre vino sólo el Tabulado, con un diseño que no trae la suspensión.
  { name: 'c.xlsx', bytes: tabulado('Octubre 2026', OCT, { sinConceptos: [1694] }) },
];

// ── Lectura ─────────────────────────────────────────────────────────────────

const deTotales = leerLiquidacion('Liquidación: Mensual c/sobregiro - Mensuales 11-2026 - (c)');
const deTabulado = leerLiquidacion('Mensual c/sobregiro Noviembre 2026 (Mensuales 11-2026) - (c)');
assert('la misma liquidación da la misma clave en los dos reportes', deTotales.clave === deTabulado.clave, [deTotales, deTabulado]);
assert('el tipo y el mes los dice el Tabulado', deTabulado.tipo === 'Mensual c/sobregiro' && deTabulado.period === '2026-11');
assert('un reporte con Legajo y sin nada conocido no se reconoce', reconocerReporte([['Legajo', 'Sector']]).reporte === null);

const carpeta = leerCarpetaAxton(archivos);
assert('los tres archivos se reconocen por el contenido', carpeta.errores.length === 0 && carpeta.leidos.map(x => `${x.reporte} ${x.period}`).join() === 'totales 2026-11,tabulado 2026-11,tabulado 2026-10', [carpeta.errores, carpeta.leidos]);
const dobles = leerCarpetaAxton([archivos[1], { ...archivos[1], name: 'otro.xlsx' }]);
assert('dos Tabulados del mismo mes no se suman: es un error con los dos nombres', dobles.errores.length === 1 && /b\.xlsx/.test(dobles.errores[0]) && /otro\.xlsx/.test(dobles.errores[0]), dobles.errores);
{
  // El mes bajado en dos partes: con una sola, los controles corren con media nómina.
  const partes = [NOV.filter(r => r.legajo <= 2), NOV.filter(r => r.legajo > 2)].map((rs, i) => ({ name: `parte${i + 1}.xlsx`, bytes: tabulado('Noviembre 2026', rs) }));
  const c = leerCarpetaAxton([partes[0], archivos[0], archivos[2], partes[1], { ...partes[0], name: 'parte3.xlsx' }]);
  assert('dos Tabulados del mismo mes: no se usa ninguno, y un tercero tampoco entra', c.errores.length === 2
    && c.meses.map(m => `${m.period} ${m.tabulado ? 'con' : 'sin'} Tabulado`).join() === '2026-10 con Tabulado,2026-11 sin Tabulado', [c.errores, c.meses.map(m => Object.keys(m))]);
  assert('dos Tabulados del mismo mes: lo leído no nombra al que no se usa', !c.leidos.some(l => l.reporte === 'tabulado' && l.period === '2026-11'), c.leidos);
  const t = armarTablasAxton(c, { period: '2026-11' });
  assert('dos Tabulados del mismo mes: el mes no entra y ningún recibo queda en las tablas', !t.meses.some(m => m.period === '2026-11')
    && t.tablas.acumulado_largo.length > 0 && !t.tablas.acumulado_largo.some(f => String(f.fec_imputacion).startsWith('2026-11')), t.meses);
  const uno = leerCarpetaAxton([partes[0], archivos[2]]);
  assert('un solo Tabulado por mes se lee como siempre', uno.errores.length === 0 && uno.meses.every(m => m.tabulado), uno.errores);
}
const ajeno = leerCarpetaAxton([{ name: 'x.xlsx', bytes: xlsx('h', [['Legajo', 'Sector'], [1, 'A']]) }]);
assert('un archivo que no es de los que se leen va a errores con sus encabezados', /sector/.test(ajeno.errores[0] || ''), ajeno.errores);

const dosMeses = leerCarpetaAxton([{ name: 'x.xlsx', bytes: xlsx('ConceptosTabular', [['Legajo', 'Grupo', 'Nro', 'Concepto', 'Importe', 'Importe', 'Liquidacion'], [1, 'Remunerativo', 1000, 'Sueldo', 111, 222, 'Liquidación: Mensual - x - (c)']]) }]);
assert('un Totales con dos meses corta en vez de elegir uno', /2 columnas "Importe"/.test(dosMeses.errores[0] || ''), dosMeses);

const legajos = (filas) => xlsx('replegajos', [['Legajo', 'Apellido', 'F. Ingreso', 'F. Egreso', 'Mod de contr. legajo'], ...filas]);
const conDos = leerCarpetaAxton([{ name: 'l1.xlsx', bytes: legajos([[1, 'SANGUINETTI', '01/03/2020', null, 'Pasantia']]) }, { name: 'l2.xlsx', bytes: legajos([[9, 'ERVITI', '01/03/2020', '31/10/2026', null]]) }]);
assert('dos Reportes de Legajos (dotación y altas y bajas) se juntan', conDos.errores.length === 0 && conDos.legajos.filas.length === 2 && conDos.legajos.filas[1].egreso === '2026-10-31', conDos);

// ── Tablas ──────────────────────────────────────────────────────────────────

const armado = armarTablasAxton(carpeta, { period: '2026-11', cliente: 'POP', topes: [{ desde: '2026-11-01', valor: 5000000 }] });
const de = (legajo, columna, mes = '2026-11') => armado.tablas.acumulado_largo.filter(r => r.legajo === String(legajo) && r.columna === columna && r.fec_pago.startsWith(mes)).reduce((t, r) => t + Number(r.valor), 0);
const nov = armado.meses.find(m => m.period === '2026-11'), oct = armado.meses.find(m => m.period === '2026-10');
const netoNov = NOV.reduce((t, r) => t + suma(r, 'Remunerativo') + suma(r, 'Exento') - suma(r, 'Retenciones'), 0);
assert('el neto del mes es el de los recibos y todos cierran por concepto', Math.abs(nov.neto - netoNov) < 0.01 && nov.noCierran === 0 && nov.recibos === 5 && nov.legajos === 4, nov);
assert('un legajo con dos recibos suma los dos', de(1, 'T_HAB') === 1100000, de(1, 'T_HAB'));
assert('la provisión no se toma como paga, y se avisa', de(1, 'C880011') === 107700 && armado.avisos.some(a => /Provisiones/.test(a) && /no se toma como paga/.test(a)), armado.avisos);
assert('la cantidad de los patronales es la alícuota', de(1, 'P880011') === 10.77);
assert('los días de vacaciones salen de la cantidad, no del importe', de(1, 'E3550') === 14 && de(1, 'E450') === 14);
assert('lo pagado fuera del mes queda en el período, y se avisa', de(3, 'T_HAB') === 600000 && nov.corridos === 1 && armado.avisos.some(a => /11\/2026: 1 recibo se pagó en otro mes/.test(a)), armado.avisos);
assert('el mes que vino sólo con el Tabulado dice qué grupo quedó incompleto', oct.fuente === 'tabulado' && oct.sinDetalle.rem.recibos === 1 && oct.sinDetalle.rem.importe === -100000 && armado.avisos.some(a => /10\/2026: vino sólo el Tabulado/.test(a)), oct);
assert('y su neto está bien igual', Math.abs(de(2, 'T_NETO', '2026-10') - (700000 + 75000 - 700000 * 0.17 - 75000 * 0.03)) < 0.01, de(2, 'T_NETO', '2026-10'));
assert('el cambio de CBU contra el recibo anterior queda con la fecha del pago', armado.tablas.datos_pago.filter(r => r.FEC_ULT_ACTUALIZAC).map(r => `${r.ID_EMPLEADO} ${r.FEC_ULT_ACTUALIZAC}`).join() === '2 2026-11-30', armado.tablas.datos_pago);
assert('sin tope no hay tabla de topes; sin Reporte de Legajos no hay modalidad', !armarTablasAxton(carpeta, { period: '2026-11' }).tablas.val_sociedad && !armado.tablas.hist_tp_empl && !armado.tablas.hist_contratos);
assert('lo que Axton no liquidó no se declara', !armado.tablas.conceptos.some(c => ['8508', '5845', '5010'].includes(c.ID_CONCEPTO)));

const sinFrp = armarTablasAxton(leerCarpetaAxton([{ name: 't.xlsx', bytes: tabulado('Noviembre 2026', NOV, { sinFecha: true }) }]), { period: '2026-11' });
assert('un Tabulado sin F.R.P. entra con el último día del mes, y lo dice', sinFrp.tablas.acumulado_largo?.every(r => r.fec_pago.startsWith('2026-11-30')) && sinFrp.avisos.some(a => /F\.R\.P\./.test(a) && /30\/11\/2026/.test(a)), sinFrp.avisos);
const roto = NOV.map((r, i) => (i === 0 ? { ...r, items: { ...r.items, 1000: [30, 1000001] } } : r));
const noCierra = armarTablasAxton(leerCarpetaAxton([{ name: 'a', bytes: totales('2026-11', roto) }, archivos[1]].map((f, i) => ({ ...f, name: `${i}.xlsx` }))), { period: '2026-11' });
assert('un recibo que no cierra contra el Neto se dice con su legajo', noCierra.meses[0].noCierran === 1 && noCierra.avisos.some(a => /REVISAR/.test(a) && /legajos 1\./.test(a)), noCierra.avisos);

const dosDias = [{ ...NOV[0] }, { ...NOV[0], tipo: 'Quincena', desc: 'Quincena 11-2026' }];
const dosRec = armarTablasAxton(leerCarpetaAxton([{ name: 'a.xlsx', bytes: totales('2026-11', dosDias) }, { name: 'b.xlsx', bytes: tabulado('Noviembre 2026', dosDias) }]), { period: '2026-11' });
const suman = (col) => dosRec.tablas.acumulado_largo.filter(r => r.columna === col).reduce((t, r) => t + Number(r.valor), 0);
assert('con dos recibos el mismo día el importe se suma y la alícuota no', suman('C880011') === 215400 && suman('P880011') === 10.77, [suman('C880011'), suman('P880011')]);

assert('un concepto sin historia porque el Tabulado no lo trae se avisa por su código', armado.avisos.some(a => /REVISAR Variación de netos: .*1694/.test(a) && /10\/2026/.test(a)), armado.avisos);
// El control compara el mes con el anterior: también cuenta lo que se dejó de cobrar.
const nov0 = NOV.filter(r => r.legajo !== 2).concat({ ...NOV[2], items: { 1000: [30, 800000], ...aportes(800000) } });
const SEP = OCT.map(r => ({ ...r, desc: 'Mensuales 09-2026', pago: '30/09/2026' }));
const dejo = armarTablasAxton(leerCarpetaAxton([{ name: 'a', bytes: totales('2026-11', nov0) }, { name: 'b', bytes: tabulado('Noviembre 2026', nov0) }, { name: 'c', bytes: totales('2026-10', OCT) },
  { name: 'd', bytes: tabulado('Octubre 2026', OCT) }, { name: 'e', bytes: tabulado('Septiembre 2026', SEP, { sinConceptos: [1694] }) }]), { period: '2026-11' });
assert('un concepto que se cobró el mes anterior y no éste también se avisa', dejo.avisos.some(a => /REVISAR Variación de netos: .*1694/.test(a) && /09\/2026/.test(a)), dejo.avisos);
const conSobregiro = OCT.map(r => (r.legajo === 4 ? r : { ...r, items: { ...r.items, 600011: 10 } }));
const soloTab = armarTablasAxton(leerCarpetaAxton([archivos[0], archivos[1], { name: 'c.xlsx', bytes: tabulado('Octubre 2026', conSobregiro) }]), { period: '2026-11' });
assert('Sobregiros no se arma si un mes vino sólo con el Tabulado, y se dice', !soloTab.tablas.conceptos.some(c => ['8508', '8505'].includes(c.ID_CONCEPTO)) && soloTab.avisos.some(a => /^Sobregiros no se controla/.test(a)) && /10\/2026/.test(soloTab.noCorren.m4p_sobregiros), soloTab.avisos);

/** El Tabulado de noviembre con una columna o un valor cambiado. */
function tabuladoCon(cambiar) {
  const wb = XLSXmod.read(archivos[1].bytes, { type: 'array' });
  const aoa = XLSXmod.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
  cambiar(aoa);
  return armarTablasAxton(leerCarpetaAxton([{ name: 'b.xlsx', bytes: xlsx('Liquidaciones', aoa) }]), { period: '2026-11' });
}
const sinExento = tabuladoCon(aoa => { const c = aoa[0].indexOf('Exento'); aoa.forEach(f => f.splice(c, 2)); });
assert('un Tabulado sin uno de los cuatro totales no entra, y dice cuál', !sinExento.tablas.acumulado_largo && sinExento.avisos.some(a => /no trae Exento/.test(a)), sinExento.avisos);
const netoMal = tabuladoCon(aoa => { aoa[2][aoa[0].indexOf('Neto') + 1] = 'S/D'; });
assert('sin Totales, un Neto ilegible también se marca para revisar', netoMal.avisos.some(a => /REVISAR/.test(a) && /legajos 1\./.test(a)), netoMal.avisos);
const brutoMal = armarTablasAxton(leerCarpetaAxton([archivos[0], { name: 'b.xlsx', bytes: (() => {
  const wb = XLSXmod.read(archivos[1].bytes, { type: 'array' }); const aoa = XLSXmod.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
  aoa[2][aoa[0].indexOf('Bruto') + 1] = 'S/D'; return xlsx('Liquidaciones', aoa); })() }]), { period: '2026-11' });
assert('con Totales, un Bruto ilegible en el Tabulado se marca para revisar', brutoMal.avisos.some(a => /REVISAR/.test(a) && /legajos 1\./.test(a)), brutoMal.avisos);
const ficha = (...cols) => reconocerReporte([['Legajo', 'Apellido', 'F. Ingreso', ...cols]]).reporte;
assert('un Reporte de Legajos con columnas de más se reconoce', ficha('F. Egreso', 'Dias vacaciones', 'Horario desde') === 'legajos');
assert('familiares, licencias y conceptos no se toman como Reporte de Legajos', [['F. Egreso', 'Familiar', 'Vinculo'], ['Tipo', 'F. Comienzo', 'F. Final'], ['F. Egreso', 'Ausencia'], ['F. Egreso', 'Cod. Concepto']].every(c => ficha(...c) === null));
const listadoLicencias = leerCarpetaAxton([{ name: 'x.xlsx', bytes: xlsx('h', [['Legajo', 'F. Ingreso', 'Licencia', 'Desde', 'Hasta'], [1, '01/03/2020', 'X', '01/11/2026', '02/11/2026']]) }]);
assert('un listado de licencias no se toma como Reporte de Legajos', listadoLicencias.legajos === null && listadoLicencias.errores.length === 1, listadoLicencias);

// ── Los controles, sin tocarlos ─────────────────────────────────────────────

const paquete = armarPaquete(armado.tablas, { parametros: armado.parametros });
const mapping = { paquete, period: '2026-11', carga: { tablas: armado.tablas, faltantesPorTabla: {}, cortadas: {}, errores: [] }, archivos: {} };
const apo = runM4pAportes(null, null, mapping);
assert('Aportes con tope: la suspensión lleva obra social y no jubilación, nadie da diferencia', !apo.sinDato && !apo.error && apo.filas.length > 0 && !apo.filas.some(f => f.alerta && f.legajo !== '4'), apo.filas?.filter(f => f.alerta));
// En otro cliente el mismo número no se da por suspensión: los aportes de más se ven como diferencia de obra social (D-181).
const enOtro = armarTablasAxton(carpeta, { period: '2026-11', cliente: 'MERZ', topes: [{ desde: '2026-11-01', valor: 5000000 }] });
const apoOtro = runM4pAportes(null, null, { ...mapping, paquete: armarPaquete(enOtro.tablas, { parametros: enOtro.parametros }), carga: { ...mapping.carga, tablas: enOtro.tablas } });
assert('Aportes con tope: el 503818 lleva obra social sólo en POP', !enOtro.tablas.acumulado_largo.some(r => r.columna === 'T_EXE_OS') && apoOtro.filas.some(f => f.alerta && f.legajo === '2'), apoOtro.filas);
{
  // Junio, con SAC: Axton no trae los días del semestre (D-185). Tope 3.000.000: el del SAC es 1.500.000 con el semestre entero.
  const T = 3000000;
  const conSac = (legajo, nombre, sac, baseSac, extra = {}, rem = 4000000) => ({ legajo, nombre, tipo: 'Mensual', desc: `Mensuales ${extra.mes ?? '06'}-2026`, pago: `30/${extra.mes ?? '06'}/2026`, ...extra,
    items: { 1000: [30, rem], 2804: [1, sac], ...(baseSac === null ? {} : aportes(Math.min(rem, T) + baseSac)) } });
  const correrMes = (recibos, mes = 'Junio 2026', period = '2026-06') => {
    const arm = armarTablasAxton(leerCarpetaAxton([{ name: 'a.xlsx', bytes: totales(period, recibos) }, { name: 'b.xlsx', bytes: tabulado(mes, recibos) }]), { period, topes: [{ desde: '2026-01-01', valor: T }] });
    const res = runM4pAportes(null, null, { paquete: armarPaquete(arm.tablas, { parametros: arm.parametros }), period, carga: { tablas: arm.tablas, faltantesPorTabla: {}, cortadas: {}, errores: [] }, archivos: {} });
    return { res, f: Object.fromEntries(res.filas.map(x => [x.legajo, x])), s: summarizeM4pAportes(res), enAxton: resultadoEnAxton('m4p_aportes', res, arm, period) };
  };
  const tope = (dias) => (T * dias) / 360;
  const { res, f, s, enAxton } = correrMes([
    conSac(1, 'SANGUINETTI JAVIER', 2000000, 1500000),                                    // semestre entero
    conSac(2, 'ALBELLA GUSTAVO', 500000, tope(43), { ingreso: '18/05/2026' }),            // 43 días con meses de 30
    conSac(3, 'FALCIONI JULIO CESAR', 500000, 500000, { ingreso: '18/05/2026' }),         // ingresó y aportó por el SAC entero
    conSac(4, 'SILVA SANTIAGO', 2000000, tope(100)),                                      // semestre entero, topeado con 100 días
    conSac(5, 'ERVITI WALTER', 500000, tope(44), { ingreso: '18/05/2026' }),              // el mismo ingreso contado con días corridos
    conSac(6, 'CVITANICH DARIO', 1000000, tope(80), { egreso: '20/03/2026' }),            // egreso: 80 días
    conSac(8, 'URZI AGUSTIN', 200000, 200000, {}, 1000000),                               // no llega a ningún tope
  ]);
  assert('Axton, SAC: con el semestre entero el SAC se topea en medio tope', !f['1'].alerta && f['1'].baseSac === 1500000, f['1']);
  assert('Axton, SAC: a quien ingresó en el semestre se le cuentan los días desde el ingreso', !f['2'].alerta && Math.abs(f['2'].baseSac - tope(43)) < 0.01, f['2']);
  assert('Axton, SAC: quien ingresó y aportó por el SAC entero sale marcado, con el tope que le toca', f['3'].alerta && /tope de 43 días del semestre/.test(f['3'].obs), f['3']);
  assert('Axton, SAC: si lo retenido cierra con otros días, los dice', f['4'].alerta && f['4'].sugerencia === null && /es de 100 días del semestre/.test(f['4'].obs), f['4']);
  assert('Axton, SAC: un día de diferencia no se marca y se dice', !f['5'].alerta && res.notas.some(n => /1 legajo cierra con un día más o un día menos/.test(n)), [f['5'], res.notas]);
  assert('Axton, SAC: a quien salió en el semestre se le cuentan los días hasta la baja', !f['6'].alerta && f['6'].topeEf === T, f['6']);
  assert('Axton, SAC: el que no llega al tope se compara como siempre', !f['8'].alerta && f['8'].baseSac === 200000, f['8']);
  assert('Axton, SAC: la nota dice lo que se hizo y no nombra a Meta4', enAxton.notas.some(n => /no traen los días del semestre: el tope del SAC es la mitad/.test(n) && /Ley 24\.241, art\. 9/.test(n) && /profesional/.test(n) && !/Meta4|E5820/.test(n))
    && !res.notas.some(n => /topeada por tope × días/.test(n)), enAxton.notas);
  assert('Axton, SAC: sin dudas, el control no agrega avisos', !res.fueraDeLegajo && s.unitsTotal === 7 && s.unitsWithDiff === 2, s);

  // Dos ingresos en el semestre: no se sabe qué días tomó Axton. Ni bien ni mal.
  const reingreso = (legajo, nombre, sac, base) => [
    { ...conSac(legajo, nombre, sac, base, { ingreso: '01/05/2026' }) },
    { legajo, nombre, tipo: 'Ajuste', desc: 'Ajuste 06-2026', pago: '30/06/2026', ingreso: '01/03/2020', egreso: '15/02/2026', items: { 1000: [1, 0] } }];
  const dudas = correrMes([conSac(1, 'SANGUINETTI JAVIER', 2000000, 1500000), ...reingreso(2, 'ALBELLA GUSTAVO', 900000, tope(100)), ...reingreso(3, 'FALCIONI JULIO CESAR', 300000, 300000), ...reingreso(4, 'SILVA SANTIAGO', 900000, null)]);
  assert('Axton, SAC: con dos ingresos en el semestre no se marca ni se da por bueno', !dudas.f['2'].alerta && dudas.f['2'].aviso && dudas.f['2'].esp.jub === null && /^Sin comparar/.test(dudas.f['2'].obs) && /más de un ingreso/.test(dudas.f['2'].obs), dudas.f['2']);
  assert('Axton, SAC: el que queda sin comparar no cuenta como evaluado y el control no sale verde', dudas.s.unitsTotal === 3 && dudas.res.sinControlar === 1 && dudas.s.semaforoFloor === 'warn' && /1 legajo con SAC sin comparar/.test(dudas.s.headline), dudas.s);
  assert('Axton, SAC: si el SAC no llega al tope con ningún ingreso, se compara', !dudas.f['3'].alerta && !dudas.f['3'].aviso && dudas.f['3'].esp.jub !== null, dudas.f['3']);
  assert('Axton, SAC: sin ningún aporte se marca igual, con cualquier tope', dudas.f['4'].alerta && /ningún aporte liquidado/.test(dudas.f['4'].obs), dudas.f['4']);
  const dosFechas = correrMes([conSac(1, 'SANGUINETTI JAVIER', 2000000, 1500000, { ingreso: '01/05/2021' }),
    { legajo: 1, nombre: 'SANGUINETTI JAVIER', tipo: 'Ajuste', desc: 'Ajuste 06-2026', pago: '30/06/2026', items: { 1000: [1, 0] } }]);
  assert('Axton, SAC: con dos fechas de ingreso anteriores al semestre el tope es uno solo, y se compara', !dosFechas.f['1'].alerta && !dosFechas.f['1'].aviso && dosFechas.f['1'].esp.jub !== null, dosFechas.f['1']);
  const solo = correrMes(reingreso(2, 'ALBELLA GUSTAVO', 900000, tope(100)));
  assert('Axton, SAC: si nadie se pudo comparar, el control queda sin controlar', solo.s.sinControlar === true, solo.s);
  const marzo = correrMes([conSac(1, 'SANGUINETTI JAVIER', 1400000, 1400000, { mes: '03' }), conSac(2, 'ALBELLA GUSTAVO', 700000, 700000, { mes: '03' })], 'Marzo 2026', '2026-03');
  assert('Axton, SAC: fuera de junio y diciembre, el que puede pasar el tope queda sin comparar y el que no, se compara', marzo.f['1'].aviso && !marzo.f['1'].alerta && !marzo.f['2'].alerta && !marzo.f['2'].aviso, marzo.f);
}
const vac = runM4pVacaciones(null, null, mapping);
assert('Vacaciones corre con las cantidades de Axton', !vac.error && !vac.filas.some(f => f.alerta), vac);
const negativo = NOV.map(r => (r.legajo === 2 ? { ...r, items: { 1000: [30, 800000], 503818: [-2, -30000], ...aportes(800000, -30000) } } : r));
const armNeg = armarTablasAxton(leerCarpetaAxton([{ name: 'a.xlsx', bytes: totales('2026-11', negativo) }, { name: 'b.xlsx', bytes: tabulado('Noviembre 2026', negativo) }]), { period: '2026-11', cliente: 'POP' });
const neg = runM4pNegativos(null, null, { ...mapping, paquete: armarPaquete(armNeg.tablas, { parametros: armNeg.parametros }), carga: { ...mapping.carga, tablas: armNeg.tablas } });
assert('Acumuladores negativos no marca una suspensión que se corrige', !neg.error && neg.filas.filter(f => f.alerta).length === 0, neg.filas);

// ── El listado de acreditación: un recibo en cero viene con el neto en blanco ─

const contacred = (enc) => xlsx('contacred', [enc, [1, 'SANGUINETTI', 'Mensual', 830000, 0, 46356, cbu(1)], [4, 'SILVA', 'Mensual', null, 0, '30/11/2026', cbu(1)]]);
const acr = leerAcreditaciones([{ nombre: 'c.xlsx', bytes: contacred(['Legajo', 'Nombre', 'Liquidacion', 'Neto', 'Procesado en Movimiento', 'Fecha Acreditacion', 'CBU']) }]);
assert('Axton: el neto en blanco se saltea con aviso', acr.errores.length === 0 && acr.renglones.length === 1 && acr.avisos.some(a => /1 renglón con el neto en blanco/.test(a)), acr);
assert('y dice que es el listado de Axton, no del banco, con la fecha de cada renglón', acr.avisos.some(a => /no un archivo del banco/.test(a) && /1 renglón dice que no está procesado/.test(a)) && acr.renglones[0].fecha === '2026-11-30', acr);
const sinFechas = leerAcreditaciones([{ nombre: 'c.xlsx', bytes: xlsx('contacred', [['Legajo', 'Neto', 'Procesado en Movimiento', 'Fecha Acreditacion', 'CBU'], [1, 100, 0, null, cbu(1)]]) }]);
assert('un renglón sin fecha se avisa', sinFechas.avisos.some(a => /1 renglón sin una fecha/.test(a)), sinFechas);
const otroBanco = leerAcreditaciones([{ nombre: 'c.xlsx', bytes: contacred(['Legajo', 'Nombre', 'Liquidacion', 'Neto', 'Estado', 'Fecha', 'CBU']) }]);
assert('en un Excel que no es de Axton el importe en blanco sigue siendo un error', otroBanco.errores.length === 1 && otroBanco.renglones.length === 0, otroBanco);

// ── Archivos bajados con otro diseño ────────────────────────────────────────

const clave = (t) => leerLiquidacion(t)?.clave;
assert('la letra de estado no separa un recibo: (c) en un reporte y (v) en el otro son el mismo', clave('Mensual - Mensuales 11-2026 - (c)') !== undefined && clave('Mensual - Mensuales 11-2026 - (c)') === clave('Mensual - Mensuales 11-2026 - (v)'));
const sinMes = (recibos) => {
  const wb = XLSXmod.read(totales('2026-11', recibos), { type: 'array' });
  const aoa = XLSXmod.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
  aoa[0] = aoa[0].map(h => String(h).replace(/ \d\d\/\d{4}$/, ''));
  aoa.slice(1).forEach(f => { f[9] = 'Liquidación: Mensual - (c)'; });
  return xlsx('ConceptosTabular', aoa);
};
const unSoloRecibo = NOV.slice(2, 3);
const porNeto = leerCarpetaAxton([{ name: 'tot.xlsx', bytes: sinMes(unSoloRecibo) }, { name: 'tab.xlsx', bytes: tabulado('Noviembre 2026', unSoloRecibo) }]);
assert('un Totales que no dice el mes toma el del Tabulado con el mismo neto, y lo avisa', porNeto.errores.length === 0 && porNeto.leidos.find(l => l.reporte === 'totales')?.period === '2026-11' && porNeto.leidos.some(l => l.avisos.some(a => /neto/.test(a))), porNeto);
const sinPar = leerCarpetaAxton([{ name: 'tot.xlsx', bytes: sinMes(unSoloRecibo) }, { name: 'tab.xlsx', bytes: tabulado('Octubre 2026', OCT) }]);
assert('y si ninguno tiene ese neto es un error: el mes no se adivina', sinPar.errores.some(e => /tot\.xlsx/.test(e)) && !sinPar.leidos.some(l => l.reporte === 'totales'), sinPar);
const listado = leerArchivoAxton({ name: 'acr.xlsx', bytes: xlsx('h', [['Legajo', 'Nombre', 'Neto a acreditar', 'Fecha Acreditacion', 'CBU'], [1, 'SANGUINETTI', 100, '30/11/2026', cbu(1)], [2, 'ERVITI', 100, '30/11/2026', cbu(2)], [4, 'SILVA', 50, '02/12/2026', cbu(1)]]) });
assert('un Listado de Acreditación con «Neto a acreditar» se reconoce y es del mes de la mayoría de sus fechas', listado.reporte === 'acreditacion' && listado.period === '2026-11', listado);

const conPeriodo = leerArchivoAxton({ name: 'acr2.xlsx', bytes: xlsx('h', [['Legajo', 'Persona', 'Neto a Acreditar', 'Periodo', 'CBU'], ['0001', 'SANGUINETTI', 100, 'Septiembre 2026', cbu(1)]]) });
assert('y si trae el período escrito, manda ése', conPeriodo.reporte === 'acreditacion' && conPeriodo.period === '2026-09', conPeriodo);

// ── La pantalla: qué puede correr y con qué palabras ────────────────────────

const cargaDe = (a) => ({ tablas: a.tablas, faltantesPorTabla: a.faltantesPorTabla, cortadas: {}, errores: [] });
const evaluar = (a, id, archivos = {}) => evaluarAxton(id, { armado: a, carga: cargaDe(a), paquete: armarPaquete(a.tablas, { parametros: a.parametros }), period: '2026-11', archivos });
assert('todo control del paquete tiene respuesta, y la que no puede dice por qué', Object.keys(NECESIDADES).every(id => { const e = evaluar(armado, id); return e.estado !== 'no_puede' || (e.motivos.length && e.motivos.every(Boolean)); }), Object.keys(NECESIDADES).map(id => [id, evaluar(armado, id)]));
assert('lo que falta se pide con el nombre del reporte y el mes', /falta el Tabulado de .*08\/2026/.test(evaluar(armado, 'm4p_netos').motivos[0]), evaluar(armado, 'm4p_netos'));
assert('con el tope Aportes corre y dice que no reconoce jubilados', evaluar(armado, 'm4p_aportes').estado === 'listo_con_menos' && /jubilados/.test(evaluar(armado, 'm4p_aportes').sinMirar.join()), evaluar(armado, 'm4p_aportes'));
const sinTope = armarTablasAxton(carpeta, { period: '2026-11' });
assert('sin el tope Aportes lo pide en vez de decir que no puede', evaluar(sinTope, 'm4p_aportes').estado === 'necesita_dato' && evaluar(sinTope, 'm4p_aportes').pide.join() === 'tope', evaluar(sinTope, 'm4p_aportes'));
assert('un listado de acreditación de otro mes no se cruza', /es de 09\/2026/.test(evaluar(armado, 'm4p_acreditacion', { acreditacion: [{ nombre: 'x', bytes: listado.bytes, mes: '2026-09' }] }).motivos.join()), evaluar(armado, 'm4p_acreditacion', { acreditacion: [{ nombre: 'x', bytes: listado.bytes, mes: '2026-09' }] }));
assert('un listado que no dice de qué mes es se cruza y se avisa', evaluar(armado, 'm4p_acreditacion', { acreditacion: [{ nombre: 'x.xlsx', bytes: listado.bytes, mes: null }] }).sinMirar?.some(t => /x\.xlsx no dice de qué mes es/.test(t)));
const frpVacia = tabuladoCon(aoa => { const c = aoa[0].indexOf('F.R.P.'); aoa.slice(2).forEach(f => { f[c] = null; }); });
assert('con la columna F.R.P. vacía no se supone la fecha: el mes no entra y queda para revisar', !frpVacia.tablas.acumulado_largo && frpVacia.avisos.some(a => /REVISAR/.test(a) && /quedaron afuera/.test(a)), frpVacia.avisos);
const subidoSinEntrar = evaluarAxton('m4p_negativos', { armado: frpVacia, carga: { ...cargaDe(frpVacia), leidos: [{ reporte: 'tabulado', period: '2026-11' }] }, paquete: armarPaquete(frpVacia.tablas, { parametros: frpVacia.parametros }), period: '2026-11' });
assert('un Tabulado que se subió y no entró no se pide de nuevo', /se cargó y no se incluyó/.test(subidoSinEntrar.motivos.join()) && !/falta/.test(subidoSinEntrar.motivos.join()), subidoSinEntrar);
assert('sin el Reporte de Legajos, Aportes dice que no reconoce las pasantías', /pasantías/.test(evaluar(armado, 'm4p_aportes').sinMirar.join()), evaluar(armado, 'm4p_aportes'));
const param = parametrosParaAxton({ cliente: { umbral_neto_pct: 40, neto_por_concepto: '9999' }, empresas: { '01': { umbral_neto_pct: 5 } } }, armado);
assert('del cliente valen los parámetros que no nombran nada de Meta4', param.cliente.umbral_neto_pct === 40 && param.cliente.neto_por_concepto !== '9999' && Object.keys(param.empresas).length === 0, param);
const textos = resultadoEnAxton('m4p_aportes', { filas: [{ codigo: 'E3550', nota: 'El paquete no trae los días (hist_contratos). Pedir un paquete nuevo a Meta4 con E3550' }], valor: 5 }, armado, '2026-11');
assert('los textos nombran a Axton y sus conceptos; un código suelto y un número no se tocan', textos.filas[0].codigo === 'E3550' && textos.valor === 5 && !/Meta4|hist_contratos|E3550|paquete nuevo/.test(textos.filas[0].nota) && /2250/.test(textos.filas[0].nota), textos);
const declaradas = resultadoEnAxton('m4p_aportes', { sinMirar: ['no reconoce a los jubilados (condición de SICOSS)', 'no suma el SAC sobre acuerdos (falta datos_pago): pedir un paquete nuevo'] }, armado, '2026-11').sinMirar;
assert('lo que el control ya declaraba que no mira no se pierde ni se repite', declaradas.filter(t => /jubilados/.test(t)).length === 1 && declaradas.includes('no suma el SAC sobre acuerdos'), declaradas);

// ── Un Tabulado sin el CBU, sin la fecha de ingreso o sin las cantidades (D-224) ─
{
  const { runM4pBancarios, runM4pAcreditacion } = await import('./js/controls/meta4Paquete.js');
  const { enCriollo } = await import('./js/controls/enCriollo.js');
  const dv = (b, w) => (10 - (w.reduce((a, x, i) => a + Number(b[i]) * x, 0) % 10)) % 10;
  const valido = (n) => { const a = '0070003', b = String(n).padStart(13, '0'); return a + dv(a, [7, 1, 3, 9, 7, 1, 3]) + b + dv(b, [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]); };
  const gente = NOV.filter(r => r.legajo <= 3).map(r => ({ ...r, pago: '30/11/2026' }));
  const neto = (l) => gente.filter(r => r.legajo === l).reduce((t, r) => t + suma(r, 'Remunerativo') + suma(r, 'Exento') - suma(r, 'Retenciones'), 0);
  const nombre = (l) => gente.find(r => r.legajo === l).nombre;
  const lista = (mes, filas) => ({ nombre: `listado ${mes}.xlsx`, bytes: xlsx('h', [['Legajo', 'Persona', 'Neto a Acreditar', 'Banco', 'CBU', 'FormaDeCobro', 'Periodo'],
    ...filas.map(([l, cuenta, forma = 'BANCO', importe = neto(l)]) => [l, nombre(l), importe, 'BANCO UNO', cuenta, forma, mes])]) });
  const conMes = (a) => ({ ...a, mes: leerArchivoAxton({ name: a.nombre, bytes: a.bytes }).period });
  const armar = (disenio, listados = []) => {
    const acreditacion = listados.map(conMes);
    const a = armarTablasAxton({ ...leerCarpetaAxton([{ name: 't.xlsx', bytes: otroDisenio(tabulado('Noviembre 2026', gente), disenio) }]), acreditacion }, { period: '2026-11', cliente: 'POP', topes: [{ desde: '2026-11-01', valor: 5000000 }] });
    return { a, map: { paquete: armarPaquete(a.tablas, { parametros: a.parametros }), period: '2026-11', carga: { sistema: 'axton', tablas: a.tablas }, archivos: { acreditacion } } };
  };
  const sinCbu = { sinColumnas: ['Banco', 'CBU'] };
  const nov = lista('Noviembre 2026', [[1, valido(1)], [2, valido(2)], [3, '', 'EFECTIVO']]), oct = lista('Octubre 2026', [[1, valido(1), 'BANCO', 5], [2, valido(9), 'BANCO', 5]]);

  assert('sin el CBU en el Tabulado y sin listado, Datos bancarios dice de dónde sale', /Listado de Acreditación del mes/.test(evaluar(armar(sinCbu).a, 'm4p_bancarios').motivos.join()));
  const solo = armar(sinCbu, [nov]), e = evaluar(solo.a, 'm4p_bancarios', solo.map.archivos);
  assert('con el Listado de Acreditación corre, y pide el del mes anterior para ver los cambios de cuenta', e.estado === 'listo_con_menos' && e.sinMirar.some(t => /cambios de CBU.*Listado de Acreditación de 10\/2026/.test(t))
    && !e.sinMirar.some(t => /transferencia/.test(t)), e);
  const banco = runM4pBancarios([], [], solo.map);
  assert('la cuenta y la forma de cobro son las del listado: a quien cobra en efectivo no se le pide el CBU', banco.conteos.alertas === 0 && banco.filas.find(f => f.legajo === '3').nombreForma === 'EFECTIVO', banco.filas);
  const conAnterior = armar(sinCbu, [nov, oct]), cambio = runM4pBancarios([], [], conAnterior.map).filas.filter(f => f.alerta);
  assert('con el del mes anterior se ve quién cobra en una cuenta nueva', cambio.length === 1 && cambio[0].legajo === '2' && /^Cuenta nueva/.test(cambio[0].obs)
    && /^Cobra en una cuenta nueva/.test(enCriollo('m4p_bancarios', cambio[0], 'axton').que), cambio);
  const acr = runM4pAcreditacion([], [], conAnterior.map);
  assert('Acreditación bancaria no compara el listado contra sí mismo, y el del mes anterior no entra', acr.conteos.cbuComparados === 0 && acr.conteos.acreditaciones === 3 && acr.conteos.alertas === 0
    && evaluar(conAnterior.a, 'm4p_acreditacion', conAnterior.map.archivos).sinMirar.some(t => /sólo el importe/.test(t)), acr);
  const falta = runM4pBancarios([], [], armar(sinCbu, [lista('Noviembre 2026', [[1, valido(1)], [2, valido(2)]])]).map).filas.filter(f => f.alerta);
  assert('quien tiene neto y no está en el listado se marca', falta.map(f => f.legajo).join() === '3' && enCriollo('m4p_bancarios', falta[0], 'axton').conRegla, falta);
  const conColumna = armar({}, [nov]);
  assert('si el Tabulado trae el CBU, vale el del Tabulado', !conColumna.a.cbuDelListado && conColumna.a.tablas.datos_pago.every(r => !r.DEL_LISTADO && r.CBU === cbu(1)), conColumna.a.tablas.datos_pago);

  const sinIngreso = armar({ sinColumnas: ['Ingreso'] }), ap = evaluar(sinIngreso.a, 'm4p_aportes');
  assert('sin la fecha de ingreso Aportes corre igual y lo dice', ap.estado === 'listo_con_menos' && ap.sinMirar.some(t => /semestre entero/.test(t)), ap);
  assert('…y da lo mismo que con ella si nadie llega al tope', runM4pAportes([], [], sinIngreso.map).conteos.alertas === 0 && runM4pAportes([], [], armar({}).map).conteos.alertas === 0);
  assert('…pero Dotación no: sin fechas no hay altas ni bajas', /fecha de ingreso/.test(evaluar(armarTablasAxton(leerCarpetaAxton(['Octubre', 'Noviembre'].map((m, i) => ({ name: `${i}.xlsx`,
    bytes: otroDisenio(tabulado(`${m} 2026`, gente.map(r => ({ ...r, pago: i ? r.pago : '30/10/2026' }))), { sinColumnas: ['Ingreso'] }) }))), { period: '2026-11' }), 'm4p_dotacion').motivos.join()));

  // El Tabulado que trae el cargo deja ver quién cambió de un mes al otro (D-241).
  const conCargo = (bytes, cargos) => {
    const wb = XLSXmod.read(bytes, { type: 'array' }), [h1, h2, ...filas] = XLSXmod.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
    return xlsx('Liquidaciones', [[...h1.slice(0, 2), 'Cargo', ...h1.slice(2)], [...h2.slice(0, 2), null, ...h2.slice(2)], ...filas.map(f => [...f.slice(0, 2), cargos[f[0]] ?? null, ...f.slice(2)])]);
  };
  const deOctubre = gente.map(r => ({ ...r, pago: '30/10/2026' }));
  const cargos = armarTablasAxton(leerCarpetaAxton([{ name: 'o.xlsx', bytes: conCargo(tabulado('Octubre 2026', deOctubre), { 1: 'Cadete', 2: 'Jefe', 3: 'Cadete' }) },
    { name: 'n.xlsx', bytes: conCargo(tabulado('Noviembre 2026', gente), { 1: 'Analista', 2: 'JEFE' }) }]), { period: '2026-11' });
  const dota = runM4pDotacion([], [], { paquete: armarPaquete(cargos.tablas, {}), period: '2026-11', carga: { sistema: 'axton', tablas: cargos.tablas } });
  assert('Dotación muestra quién cambió de cargo contra el Tabulado del mes anterior, sin marcarlo', dota.filas.filter(f => /^Cambió/.test(f.caso)).map(f => `${f.legajo} ${f.alerta} ${f.obs}`).join() === '1 false De «Cadete» a «Analista».' && dota.notas.some(n => /del Tabulado del mes anterior al de este mes/.test(n)), [dota.error, dota.filas, dota.notas]);

  const dosMesesCon = (disenio, plus) => {
    if (plus) CONCEPTOS[2250] = ['Plus vacacional 2026', 'Remunerativo'];
    const c = leerCarpetaAxton(['Octubre', 'Noviembre'].map((m, i) => ({ name: `${i}.xlsx`, bytes: otroDisenio(tabulado(`${m} 2026`, gente.map(r => ({ ...r, pago: i ? r.pago : '30/10/2026' }))), disenio) })));
    CONCEPTOS[2250] = ['Vacaciones', 'Remunerativo'];
    return evaluar(armarTablasAxton(c, { period: '2026-11' }), 'm4p_vacaciones');
  };
  const importes = dosMesesCon({ soloImportes: true });
  assert('con un Tabulado de importes solos, Vacaciones pide las cantidades y no el concepto', /cuenta días.*10\/2026 y 11\/2026.*cantidades/.test(importes.motivos.join()) && !importes.todavia, importes);
  assert('…con las cantidades corre', ['listo', 'listo_con_menos'].includes(dosMesesCon({}).estado), dosMesesCon({}));
  assert('…y si el 2250 del cliente es otra cosa, no cuenta esos días', /«Plus vacacional 2026»/.test(dosMesesCon({}, true).motivos.join()), dosMesesCon({}, true));
  assert('lo que no corre con ningún reporte se distingue de lo que espera uno', evaluar(armado, 'm4p_ausentismo').todavia === true && !evaluar(armado, 'm4p_netos').todavia);
}

// ── Los controles de D-180 con los reportes de Axton ────────────────────────
{
  const { runM4pConceptoFalta, runM4pBancarios } = await import('./js/controls/meta4Paquete.js');
  CONCEPTOS[1100] = ['Antiguedad', 'Remunerativo'];
  const MESES = [['2026-08', 'Agosto 2026', '31/08/2026'], ['2026-09', 'Septiembre 2026', '30/09/2026'], ['2026-10', 'Octubre 2026', '30/10/2026'], ['2026-11', 'Noviembre 2026', '30/11/2026']];
  // Un CBU con sus verificadores (no se escribe entero: lo frena el chequeo de datos sensibles).
  const dv = (b, w) => (10 - (w.reduce((a, x, i) => a + Number(b[i]) * x, 0) % 10)) % 10;
  const valido = (n) => { const a = '0070003', b = String(n).padStart(13, '0'); return a + dv(a, [7, 1, 3, 9, 7, 1, 3]) + b + dv(b, [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]); };
  const recibos = (mes, pago) => ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'ERVITI WALTER'].map((nombre, i) => ({ legajo: i + 1, nombre, tipo: 'Mensual', desc: `Mensuales ${mes}`, pago,
    cbu: valido(i === 2 ? 1 : i + 1),
    items: { 1000: [30, 1000000], ...(mes === '2026-11' && i === 0 ? {} : { 1100: [5, 50000] }) } }));
  const carpetaDe = (soloTabulado) => leerCarpetaAxton(MESES.flatMap(([mes, texto, pago]) => [
    { name: `t${mes}.xlsx`, bytes: tabulado(texto, recibos(mes, pago), { sinConceptos: soloTabulado === mes ? [1100] : [] }) },
    ...(soloTabulado === mes ? [] : [{ name: `c${mes}.xlsx`, bytes: totales(mes, recibos(mes, pago)) }]) ]));
  const armar = (carpeta) => { const a = armarTablasAxton(carpeta, { period: '2026-11' }); return { a, map: { paquete: armarPaquete(a.tablas, { parametros: a.parametros }), period: '2026-11', carga: { tablas: a.tablas } } }; };
  const { a, map } = armar(carpetaDe());
  const falta = runM4pConceptoFalta([], [], map);
  assert('Concepto que falta corre con los reportes de Axton', !falta.error && falta.conteos.evaluados === 3 && falta.conteos.alertas === 1 && falta.filas[0].legajo === '1' && /^1100 /.test(falta.filas[0].concepto), falta);
  const banco = runM4pBancarios([], [], map);
  assert('Datos bancarios ve la misma cuenta en dos legajos', banco.filas.filter(f => f.repetido === 'cbu').map(f => f.legajo).sort().join() === '1,3', banco.filas);
  const enAxton = (datosPago) => runM4pBancarios([], [], { ...map, paquete: armarPaquete({ ...a.tablas, datos_pago: datosPago }, { parametros: a.parametros }), carga: { sistema: 'axton', tablas: a.tablas } });
  const vacias = enAxton([]), falta1 = enAxton(a.tablas.datos_pago.filter(r => String(r.ID_EMPLEADO) !== '2'));
  assert('si el Tabulado trae el banco y el CBU vacíos para todos, es un aviso solo y no una alerta por legajo (D-201)', vacias.filas.length === 1 && vacias.filas[0].aviso && !vacias.filas[0].alerta
    && /^3 de 3 legajos sin banco ni CBU/.test(vacias.filas[0].obs) && vacias.fueraDeLegajo.length === 1 && vacias.conteos.alertas === 0, vacias);
  assert('…y si le falta a uno, se marca ese legajo', falta1.filas.some(f => f.legajo === '2' && f.alerta && f.obs === 'Sin dato de pago vigente') && falta1.fueraDeLegajo.length === 0, falta1.filas);
  assert('el SAC recalculado y el aumento sin retroactivo dicen por qué no corren', /base del SAC/.test(evaluar(a, 'm4p_sac').motivos.join()) && /valor anterior/.test(evaluar(a, 'm4p_aumento_sin_retro').motivos.join()) && !a.noCorren.m4p_concepto_falta, a.noCorren);
  assert('Concepto que falta no corre si del mes vino sólo un Tabulado al que le faltan haberes', /sólo el Tabulado/.test(armar(carpetaDe('2026-11')).a.noCorren.m4p_concepto_falta || ''));
}

// ── El listado de acreditación con el diseño corto, el SAC de diciembre y los anticipos ─
{
  const { runM4pNetos, runM4pAcreditacion, summarizeM4pAcreditacion, filasParaEmpezar } = await import('./js/controls/meta4Paquete.js');
  const corto = (filas, enc = ['Legajo', 'Apellido y Nombre', 'CUIL', 'Banco', 'CBU', 'Fecha de pago', 'Neto']) => xlsx('Hoja1', [enc, ...filas]);
  const bytes = corto([[1, 'SANGUINETTI JAVIER', '', 'BANCO UNO', cbu(1), 20261129, 830000], [4, 'SILVA SANTIAGO', '', 'BANCO UNO', cbu(1), 20261129, null]]);
  const leido = leerArchivoAxton({ name: 'acr.xlsx', bytes });
  assert('el listado de acreditación corto se reconoce, con su mes', leido.reporte === 'acreditacion' && leido.period === '2026-11', leido);
  const renglones = leerAcreditaciones([{ nombre: 'acr.xlsx', bytes }], { axton: true });
  assert('y se lee: el neto en blanco se saltea y la fecha 20261129 es el 29/11', renglones.errores.length === 0 && renglones.renglones.length === 1 && renglones.renglones[0].fecha === '2026-11-29'
    && renglones.avisos.some(a => /neto en blanco/.test(a)), renglones);
  const enGrilla = corto([['   1', 'SANGUINETTI JAVIER', '', 830000, 5, 'BANCO UNO', cbu(1), 'Noviembre 2026'], [4, 'SILVA SANTIAGO', '', null, 5, 'BANCO UNO', cbu(1), 'Noviembre 2026'], ['Total general', '', '', 830000]],
    ['Legajo', 'ApellidoYNombre', 'CUIL', 'NetoAcreditar', 'SaldoAcreditar', 'BcoNombre', 'CBanCBU', 'PrdNombre']);
  const grilla = leerArchivoAxton({ name: 'grilla.xlsx', bytes: enGrilla }), deGrilla = leerAcreditaciones([{ nombre: 'grilla.xlsx', bytes: enGrilla }], { axton: true });
  assert('el listado bajado en grilla (encabezados pegados) se reconoce, con su mes', grilla.reporte === 'acreditacion' && grilla.period === '2026-11', grilla);
  assert('y se lee: el NetoAcreditar y no el saldo, con su CBU y sin la fila del total', deGrilla.errores.length === 0 && deGrilla.renglones.length === 1 && deGrilla.renglones[0].importe === 830000
    && deGrilla.renglones[0].legajo === '1' && deGrilla.renglones[0].cbu[0][2] === cbu(1) && deGrilla.avisos.some(a => /neto en blanco/.test(a)), deGrilla);
  const dosListados = xlsx('Hoja1', [['2° SAC USD 12-2026'], ['Legajo', 'Apellido y Nombre', 'CUIL', 'Banco', 'CBU', 'Fecha de pago', 'Neto'], [1, 'SANGUINETTI JAVIER', '', 'BANCO UNO', cbu(1), 20261129, 830000], ['', '', '', '', '', '', 830000], [],
    ['EMPRESA UNO'], ['2° SAC $ARG 12-2026', '', '', '', '', '', 'Listado Nro.: 123'], ['Legajo', 'Apellido y Nombre', 'CUIL', 'Banco', 'CBU', 'Fecha de pago', 'Neto'], [4, 'SILVA SANTIAGO', '', 'BANCO UNO', cbu(1), 20261129, 540000]]);
  const deDos = leerAcreditaciones([{ nombre: 'dos.xlsx', bytes: dosListados }], { axton: true });
  assert('con dos listados en la misma hoja (dólares y pesos) se saltean el título y el encabezado del segundo, y se leen los dos', deDos.errores.length === 0 && deDos.renglones.map(r => `${r.legajo}:${r.importe}`).join() === '1:830000,4:540000', deDos);
  assert('un renglón con sólo el legajo no se confunde con un título', leerAcreditaciones([{ nombre: 'b.xlsx', bytes: corto([[1, 'SANGUINETTI JAVIER', '', 'BANCO UNO', cbu(1), 20261129, 830000], ['A-4', '', '', '', '', '', 'S/D'], ['Legajo', 'Apellido y Nombre', 'CUIL', 'Banco', 'CBU', 'Fecha de pago', 'Neto']]) }], { axton: true }).errores.length === 1);
  const ilegible = corto([[1, 'SANGUINETTI JAVIER', '', 'BANCO UNO', cbu(1), 20261129, 830000], [4, 'SILVA SANTIAGO', '', 'BANCO UNO', cbu(1), 20261129, 'S/D'], ['Legajo', 'Apellido y Nombre', 'CUIL', 'Banco', 'CBU', 'Fecha de pago', 'Neto'], [7, 'ERVITI WALTER', '', 'BANCO UNO', cbu(1), 20261129, 1]]);
  assert('un importe que no se puede leer sigue siendo un error, aunque abajo haya otro encabezado', leerAcreditaciones([{ nombre: 'sd.xlsx', bytes: ilegible }], { axton: true }).errores.length === 1);
  assert('en un paquete de Meta4 la grilla no se lee', leerAcreditaciones([{ nombre: 'grilla.xlsx', bytes: enGrilla }]).errores.length === 1);
  assert('la misma planilla en un paquete de Meta4 no es el listado de Axton: el importe en blanco sigue siendo un error', leerAcreditaciones([{ nombre: 'acr.xlsx', bytes }]).errores.length === 1);

  // Una paga partida en dos cuentas: el Tabulado trae una sola. La otra se dice; una cuenta ajena se marca.
  const enAxton = { ...mapping, carga: { ...mapping.carga, sistema: 'axton' } };
  const acreditar = (filas, con = enAxton) => runM4pAcreditacion([], [], { ...con, archivos: { acreditacion: [{ nombre: 'acr.xlsx', bytes: corto(filas), mes: '2026-11' }] } });
  const dos = de(2, 'T_NETO'), enDosCuentas = [[2, 'ALBELLA GUSTAVO', '', 'BANCO UNO', cbu(1), 20261130, dos - 100000], [2, 'ALBELLA GUSTAVO', '', 'BANCO DOS', cbu(7), 20261130, 100000]];
  const partida = acreditar(enDosCuentas), f2 = partida.filas.find(f => f.legajo === '2');
  assert('una paga en dos cuentas, con una en la del Tabulado, queda como aviso y dice qué confirmar y de quién', !f2.alerta && f2.aviso && /Cuenta partida/.test(f2.obs) && /ficha de Axton/.test(f2.obs)
    && partida.notas.some(n => /más de una cuenta.*legajos 2\)/.test(n)), [f2, partida.notas]);
  assert('en «Por dónde empezar» los avisos no tapan lo que hay que revisar', filasParaEmpezar([{ aviso: 1 }, {}, { aviso: 1 }, { alerta: true }], 2).map(f => !!f.alerta).join() === 'true,false');
  const ningunaPropia = acreditar([[2, 'ALBELLA GUSTAVO', '', 'BANCO DOS', cbu(7), 20261130, dos - 100000], [2, 'ALBELLA GUSTAVO', '', 'BANCO DOS', cbu(8), 20261130, 100000]]).filas.find(f => f.legajo === '2');
  assert('si ninguna de las dos cuentas es la del Tabulado, se marca', ningunaPropia.alerta && ningunaPropia.sugerencia === 'real', ningunaPropia);
  const otroDiseno = leerAcreditaciones([{ nombre: 'a.xlsx', bytes: corto([[1, 'SANGUINETTI JAVIER', cbu(1), 20261129, 5], [4, 'SILVA SANTIAGO', cbu(1), 20261129, null]], ['Legajo', 'Persona', 'CBU', 'F.R. Pago', 'Neto a acreditar']) }], { axton: true });
  assert('el diseño con «Persona» y «Neto a acreditar» también es el listado de Axton', otroDiseno.renglones.length === 1 && otroDiseno.errores.length === 0, otroDiseno);
  const enMeta4 = acreditar(enDosCuentas, mapping).filas.find(f => f.legajo === '2');
  assert('en Meta4 no: ahí están todas las cuentas, y la que no figura se marca', enMeta4.alerta && enMeta4.sugerencia === 'real', enMeta4);
  const ajena = acreditar([[2, 'ALBELLA GUSTAVO', '', 'BANCO DOS', cbu(7), 20261130, dos]]).filas.find(f => f.legajo === '2');
  assert('y una paga entera a una cuenta que no es la suya se marca', ajena.alerta, ajena);

  // Dos recibos el mismo día (sueldo y aguinaldo) y el aguinaldo entero en otra cuenta: no es un reparto.
  {
    const repartoEntero = (recibos) => {
      const rs = recibos.map(([tipo, desc, x]) => ({ legajo: 2, nombre: 'ALBELLA GUSTAVO', tipo, desc, pago: '30/11/2026', items: { 1000: x } }));
      const a = armarTablasAxton(leerCarpetaAxton([{ name: 't.xlsx', bytes: tabulado('Noviembre 2026', rs) }, { name: 'c.xlsx', bytes: totales('2026-11', rs) }]), { period: '2026-11', topes: [] });
      const con = { paquete: armarPaquete(a.tablas, { parametros: a.parametros }), period: '2026-11', carga: { ...enAxton.carga, tablas: a.tablas } };
      return (propia, ...ajenas) => acreditar([[2, 'ALBELLA GUSTAVO', '', 'BANCO UNO', cbu(1), 20261130, propia],
        ...ajenas.map((x, i) => [2, 'ALBELLA GUSTAVO', '', 'BANCO DOS', cbu(7 + i), 20261130, x])], con);
    };
    const repartir = (recibos) => (...xs) => repartoEntero(recibos)(...xs).filas.find(f => f.legajo === '2');
    const reparto = repartir([['Mensual', 'Mensual 11', 600000], ['SAC', 'SAC 11', 300000]]);
    const entero = reparto(600000, 300000), parte = reparto(700000, 200000);
    const mismoTipo = repartir([['Mensual', 'Quincena A', 600000], ['Mensual', 'Quincena B', 300000]])(600000, 300000);
    assert('…también si los dos recibos son del mismo tipo', mismoTipo.alerta && /neto entero/.test(mismoTipo.obs), mismoTipo);
    const tres = repartir([['Mensual', 'Mensual 11', 600000], ['SAC', 'SAC 11', 300000], ['Bono', 'Bono 11', 150000]]);
    assert('…si un renglón junta dos recibos enteros', tres(600000, 450000).alerta);
    const soloUna = { controlId: 'm4p_acreditacion', ...repartoEntero([['Mensual', 'Mensual 11', 900000]])(800000, 100000) }, resumen = summarizeM4pAcreditacion(soloUna);
    assert('…y con una cuenta sin comprobar el control no sale verde', resumen.semaforoFloor === 'warn' && resumen.unitsWithDiff === 0 && soloUna.filas[0].sinComprobar && soloUna.fueraDeLegajo.length === 1, resumen);
    const enDos = reparto(600000, 200000, 100000);
    assert('…y si el recibo entero va en dos renglones a cuentas ajenas', enDos.alerta && /7777, 8888/.test(enDos.obs), enDos);
    assert('el neto entero de un recibo en una cuenta ajena se marca, aunque la otra paga del día haya ido a la del Tabulado', entero.alerta && entero.sugerencia === 'real' && /neto entero/.test(entero.obs), entero);
    assert('…y una parte que no es un recibo entero sigue como aviso', !parte.alerta && parte.aviso, parte);
  }

  // El SAC de diciembre es el 2808, y el nombre dice «anticipo»: va con el tope del SAC y no es un anticipo de sueldo.
  Object.assign(CONCEPTOS, { 2808: ['Anticipo Sac Segundo Sem.', 'Remunerativo'], 507709: ['Anticipo SAC DC', 'Exento'], 605709: ['Descuento Ant SAC DC', 'Retenciones'], 880026: ['Provision Anticipo', 'Patronal'] });
  const MESES = [['2026-09', 'Septiembre 2026', '30/09/2026'], ['2026-10', 'Octubre 2026', '30/10/2026'], ['2026-11', 'Noviembre 2026', '30/11/2026'], ['2026-12', 'Diciembre 2026', '30/12/2026']];
  const mensual = (legajo, nombre, mes, pago, items) => ({ legajo, nombre, tipo: 'Mensual', desc: `Mensuales ${mes}`, pago, items });
  const T = 3000000, delMes = ([mes, texto, pago]) => {
    const dic = mes === '2026-12';
    const rs = [mensual(1, 'SANGUINETTI JAVIER', mes, pago, { 1000: [30, 4000000], 880026: 5, ...aportes(T) }),
      mensual(2, 'ALBELLA GUSTAVO', mes, pago, { 1000: [30, 1000000], ...(dic ? { 2808: [180, 500000], 605709: 400000, ...aportes(1500000) } : aportes(1000000)) }),
      ...(dic ? [{ ...mensual(1, 'SANGUINETTI JAVIER', mes, '18/12/2026', { 2808: [180, 2000000], ...aportes(1500000) }), tipo: 'Anticipo SAC', desc: 'SAC 12-2026' },
        { ...mensual(2, 'ALBELLA GUSTAVO', mes, '18/12/2026', { 507709: 400000 }), tipo: 'Anticipo SAC', desc: 'SAC 12-2026' }] : [])];
    return [{ name: `t${mes}.xlsx`, bytes: tabulado(texto, rs) }, { name: `c${mes}.xlsx`, bytes: totales(mes, rs) }];
  };
  const arm = armarTablasAxton(leerCarpetaAxton(MESES.flatMap(delMes)), { period: '2026-12', topes: [{ desde: '2026-01-01', valor: T }] });
  const mapa = { paquete: armarPaquete(arm.tablas, { parametros: arm.parametros }), period: '2026-12', carga: { tablas: arm.tablas, faltantesPorTabla: {}, cortadas: {}, errores: [] }, archivos: {} };
  const apoDic = runM4pAportes([], [], mapa);
  assert('Axton: el SAC del segundo semestre (2808) va con el tope del SAC', apoDic.filas.length === 2 && apoDic.filas.every(f => !f.alerta) && apoDic.filas.find(f => f.legajo === '1').baseSac === 1500000, apoDic.filas);
  const netos = runM4pNetos([], [], mapa);
  assert('Axton: en Variación de netos el «Anticipo Sac» 2808 es aguinaldo, y el 605709 descuenta el 507709', !netos.error && netos.filas.every(f => !f.alerta)
    && netos.notas.some(n => /^Anticipos pagados: C507709; descontados: C605709\./.test(n)), [netos.error, netos.filas, netos.notas]);
}

// ── Un mes que trae sólo el aguinaldo, y los códigos que el nombre no explica ─
{
  Object.assign(CONCEPTOS, { 2807: ['Ajuste 1er sem.', 'Remunerativo'], 2809: ['Pago a cuenta 2do sem.', 'Remunerativo'], 2810: ['Ajuste 2do sem.', 'Remunerativo'], 507705: ['Adelanto vac.', 'Exento'], 605705: ['Desc. Adel. Vac.', 'Retenciones'],
    507704: ['Adelanto', 'Exento'], 605704: ['Desc. Adel.', 'Retenciones'], 507708: ['Adelanto 2', 'Exento'], 605708: ['Desc. Adel. 2', 'Retenciones'], 507700: ['Adelanto 3', 'Exento'], 507701: ['Adelanto 4', 'Exento'],
    880026: ['Provision Anticipo', 'Patronal'] });
  const armado = (meses, period, topes = [{ desde: '2026-01-01', valor: 3000000 }]) => {
    const files = meses.flatMap(([mes, texto, rs]) => [{ name: `t${mes}.xlsx`, bytes: tabulado(texto, rs) }, { name: `c${mes}.xlsx`, bytes: totales(mes, rs) }]);
    const a = armarTablasAxton(leerCarpetaAxton(files), { period, topes });
    return { a, mapa: { paquete: armarPaquete(a.tablas, { parametros: a.parametros }), period, carga: { sistema: 'axton', tablas: a.tablas, faltantesPorTabla: {}, cortadas: {}, errores: [] }, archivos: {} } };
  };
  const deSac = (cod) => [['2026-12', 'Diciembre 2026', [{ legajo: 1, nombre: 'SANGUINETTI JAVIER', tipo: 'SAC', desc: 'SAC 12-2026', pago: '18/12/2026', items: { [cod]: [180, 2000000], ...aportes(1500000) } }]]];
  for (const cod of [2807, 2808, 2809, 2810]) {
    const r = runM4pAportes([], [], armado(deSac(cod), '2026-12').mapa);
    assert(`Axton: Aportes corre en un mes que trae sólo el aguinaldo (${cod}), con el tope del SAC`, !r.error && !r.sinDato && r.filas.length === 1 && !r.filas[0].alerta && r.filas[0].baseSac === 1500000, r);
  }
  const sinNada = runM4pAportes([], [], armado([['2026-12', 'Diciembre 2026', [{ legajo: 1, nombre: 'SANGUINETTI JAVIER', tipo: 'Mensual', desc: 'Mensuales 12', pago: '30/12/2026', items: { 503818: 500000, 605110: 1, 605120: 1, 605130: 1 } }]]], '2026-12').mapa);
  assert('…y sin remuneración ni aguinaldo sigue diciendo que no hay base', /no hay base para controlar/.test(sinNada.error || ''), sinNada);
  const deMas = deSac(2808); Object.assign(deMas[0][2][0].items, aportes(2000000));
  assert('…y si retuvo sobre todo el aguinaldo, se marca', runM4pAportes([], [], armado(deMas, '2026-12').mapa).filas[0].alerta);

  const { a } = armado([['2026-12', 'Diciembre 2026', [{ legajo: 1, nombre: 'SANGUINETTI JAVIER', tipo: 'Mensual', desc: 'Mensuales 12', pago: '30/12/2026',
    items: { 1000: [30, 1000000], 2808: 1, 880026: 5, ...Object.fromEntries([507700, 507701, 507704, 507705, 507708, 605704, 605705, 605708].map(c => [c, 1])) } }]]], '2026-12');
  const comoAnticipo = Object.fromEntries(a.tablas.conceptos.map(c => [String(c.ID_CONCEPTO), c.ANTICIPO]));
  assert('Axton: cada anticipo va por su código, y ni el SAC ni lo patronal lo son', [507700, 507701, 507704, 507705, 507708].every(c => comoAnticipo[c] === 'pagado')
    && [605704, 605705, 605708].every(c => comoAnticipo[c] === 'descontado') && comoAnticipo[2808] === 'no' && comoAnticipo[880026] === 'no', comoAnticipo);
}

console.log(`\n${ok} OK, ${fail} con error`);
if (fail) process.exit(1);
