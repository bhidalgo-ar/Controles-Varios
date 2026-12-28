// axtonCargado.test.js — Lo cargado y lo contabilizado en Axton contra lo liquidado (D-225)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/axtonCargado.test.js
//
// Los datos son inventados; lo que se reproduce es la forma de los tres reportes (encabezados, el preámbulo del asiento, el
// importe con signo, la liquidación escrita con el mes junto). Contrato: specs/importador-paquete-axton.md.

import * as XLSXmod from 'xlsx';
globalThis.XLSX = XLSXmod;
globalThis.document = { addEventListener: () => {} };

const { leerCarpetaAxton, leerArchivoAxton } = await import('./js/parsers/axtonPaqueteParser.js');
const { armarTablasAxton, evaluarAxton, parametrosParaAxton, resultadoEnAxton, TODAVIA_NO_AXTON } = await import('./js/controls/axtonPaquete.js');
const { armarPaquete, columnasDe, runM4pNovedades, runM4pForzados, runM4pDesglosada, summarizeM4pNovedades, summarizeM4pDesglosada } = await import('./js/controls/meta4Paquete.js');
const { cuentasDelNeto } = await import('./js/controls/axtonCargado.js');
const { enCriollo, motivoDe } = await import('./js/controls/enCriollo.js');
const { legajosAlertaIncoherente } = await import('./tests/helpers/legajosAlerta.js');
const { motivosNoCoinciden } = await import('./tests/helpers/motivosCoinciden.js');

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

// ── Fixtures ────────────────────────────────────────────────────────────────

const GRUPO = { 1000: ['Sueldo Basico', 'Remunerativo'], 1050: ['Horas extras al 50%', 'Remunerativo'], 1100: ['Horas extras al 100%', 'Remunerativo'], 1032: ['Adicional', 'Remunerativo'],
  2535: ['Desc. Puntualidad', 'Remunerativo'], 3999: ['Grossing Up', 'Remunerativo'], 605110: ['JUBILACION', 'Retencion'], 605700: ['Descuento Prestamo', 'Retencion'], 880011: ['Contribucion Jubilacion', 'Patronal'] };
const LIQ = 'Mensual', DESC = 'Mensuales 11-2026';
/** gente: { legajo, nombre, items: { código: [cantidad, importe] } } */
const NOMBRES = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'FALCIONI JULIO CESAR', 'SILVA SANTIAGO', 'LUCCHETTI CRISTIAN', 'ERVITI WALTER', 'RODRIGUEZ JAMES'];
const uno = (legajo, items) => ({ legajo, nombre: NOMBRES[legajo - 1], items: { 1000: [30, 1000000], 605110: [11, 110000], 880011: [10.77, 107700], ...items } });
const de = (r, g) => Object.entries(r.items).filter(([c]) => GRUPO[c][1] === g).reduce((t, [, [, i]]) => t + i, 0);
const netoDe = (r) => de(r, 'Remunerativo') - de(r, 'Retencion');
const totales = (gente) => xlsx('ConceptosTabular', [['Legajo', 'Apellido y Nombre', 'Grupo', 'Nro', 'Concepto', 'Cant 11/2026', 'Importe 11/2026', 'Liquidacion'],
  ...gente.flatMap(r => Object.entries(r.items).map(([c, [q, i]]) => [r.legajo, r.nombre, GRUPO[c][1], Number(c), GRUPO[c][0], q, i, `Liquidación: ${LIQ} - ${DESC} - (c)`]))]);
function tabulado(gente, { sin = [], soloImportes = false } = {}) {
  const cods = [...new Set(gente.flatMap(r => Object.keys(r.items)))].filter(c => GRUPO[c][1] !== 'Patronal' && !sin.includes(Number(c)));
  const par = (h) => (soloImportes ? [h] : [h, null]), v2 = ([q, i]) => (soloImportes ? [i] : [q, i]);
  const h1 = ['Legajo', 'Apellido y Nombre', 'F.R.P.', ...['Bruto', 'Retenciones', 'Exento', 'Neto', ...cods.map(c => `${c} - ${GRUPO[c][0]}`)].flatMap(par), 'liquidacion'];
  const h2 = h1.map((h, i) => (soloImportes || i < 3 || i === h1.length - 1 ? null : h ? 'Cant' : 'Imp'));
  return xlsx('Liquidaciones', [h1, ...(soloImportes ? [] : [h2]), ...gente.map(r => [r.legajo, r.nombre, '30/11/2026',
    ...[[1, de(r, 'Remunerativo')], [1, de(r, 'Retencion')], [1, 0], [1, netoDe(r)], ...cods.map(c => r.items[c] || [null, null])].flatMap(v2), `${LIQ} Noviembre 2026 (${DESC}) - (c)`])]);
}
const ENC_NOV = ['Legajo', 'Apellido y Nombres', 'EAC', 'Cliente', 'Fecha', 'Periodo', 'Tipo', 'Cod', 'Concepto', 'Cantidad', 'Importe', 'Motivo', 'Forz', 'Fecha Dev.', 'Proc.', 'Tipo Liquidación', 'Estado'];
/** filas: [legajo, código, cantidad, importe, procesada, mes] */
const novedades = (filas, enc = ENC_NOV) => xlsx('Novedades.20261201', [enc, ...filas.map(([l, c, q, i, proc = 'Si', mes = '202611', dev = '01/11/2026']) =>
  [l, NOMBRES[l - 1] || 'URZI AGUSTIN', null, null, '25/11/2026', null, 'N', c, GRUPO[c]?.[0] || 'BASE Valor dolar', q, i, null, 'No', dev, proc, mes ? `Mensual c/sobregiro ${mes} (${DESC} 7291)` : null, null])]);
const fijos = (filas) => xlsx('repConceptos', [['Numero', 'Entidad', 'ConNro', 'Concepto', 'Cantidad', 'Importe', 'Inicio', 'Fin', 'Tabla', 'Empresa'],
  ...filas.map(([l, c, q, i, ini = null, fin = null, tabla = 'Legajo']) => [l, NOMBRES[l - 1] || '', c, GRUPO[c]?.[0] || 'BASE Valor dolar', q, i, ini, fin, tabla, 'BANFIELD SA'])]);
/** El asiento: cada concepto en su cuenta y en la contrapartida. `cambios`: retoca los renglones. */
function asiento(gente, { cambios = (x) => x, periodo = '11/2026', sinDebeHaber = false, grupos = true } = {}) {
  const filas = gente.flatMap(r => Object.entries(r.items).flatMap(([c, [q, i]]) => {
    const g = GRUPO[c][1], [d, h] = g === 'Remunerativo' ? ['521100', '213100'] : g === 'Retencion' ? ['213100', '213200'] : ['521101', '213200'];
    return [[r.legajo, d, c, g, i, q], [r.legajo, h, c, g, -i, q]];
  }));
  const NOMBRE = { 521100: 'Remuneraciones', 213100: 'Remuneraciones a Pagar', 213200: 'Cargas Sociales a Pagar', 521101: 'Cargas Sociales' };
  const enc = ['Legajo', 'Nombre', 'Cuenta', 'Descripcion', ...(grupos ? ['Nro', 'Cantidad', 'Grupo', 'Concepto', 'Importe'] : []), ...(sinDebeHaber ? [] : ['Debe', 'Haber'])];
  return xlsx('Asiento de Sueldos', [['Asiento de Sueldos'], [], ['Empresa Administrada', 'BANFIELD SA'], ['Periodo', periodo], ['Referencia'], [], enc,
    ...cambios(filas).map(([l, cta, c, g, i, q]) => [l, NOMBRES[l - 1] || '', cta, NOMBRE[cta], ...(grupos ? [Number(c), q, g.toUpperCase(), GRUPO[c][0], i] : []), ...(sinDebeHaber ? [] : [Math.max(i, 0), Math.max(-i, 0)])])]);
}
const PERIODO = '2026-11';
/** Lo que cumple todo control del paquete, y acá también los avisos y lo que no se pudo comparar tienen su texto. */
const problemaDe = (res) => legajosAlertaIncoherente(res) ?? motivosNoCoinciden(res.controlId, res, summarizeM4pNovedades(res))
  ?? res.filas.find(f => (f.aviso || f.sinComparar) && !enCriollo(res.controlId, f, 'axton').conRegla)?.obs ?? null;
function correr(run, id, archivos) {
  const carpeta = leerCarpetaAxton(archivos.map((bytes, i) => ({ name: `${i}.xlsx`, bytes })));
  const armado = armarTablasAxton(carpeta, { period: PERIODO });
  const paquete = armarPaquete(armado.tablas, { parametros: parametrosParaAxton(null, armado) });
  const carga = { sistema: 'axton', tablas: armado.tablas, faltantesPorTabla: {}, cortadas: {}, errores: [], leidos: carpeta.leidos };
  const estado = evaluarAxton(id, { armado, carga, paquete, period: PERIODO });
  const res = estado.motivos.length ? null : resultadoEnAxton(id, run([], [], { paquete, period: PERIODO, carga, archivos: {} }), armado, PERIODO);
  return { carpeta, armado, estado, res, de: (l) => res.filas.filter(f => String(f.legajo) === String(l)), problema: res && !res.sinDato ? problemaDe(res) : null };
}

// ── Leer los tres reportes ──────────────────────────────────────────────────
const BASE = [uno(1, { 1050: [8, 40000] }), uno(2, {}), uno(3, { 1050: [6, 30000], 1032: [5, 45000] })];
{
  const a = leerArchivoAxton({ name: 'n.xlsx', bytes: novedades([[1, 1050, 8, null], [2, 1100, '1.000,25', null], [3, 1050, 'S/D', null], [3, 1050, 1, null, 'No', '202610']]) });
  assert('la Consulta de novedades se reconoce y toma el mes de su liquidación', a.reporte === 'novedades' && a.period === '2026-11', a);
  assert('…lee «1.000,25» como mil con veinticinco y lo ilegible no es cero', a.dato.filas[1].cantidad === 1000.25 && a.dato.filas[2].ilegible && a.dato.filas[2].cantidad === null, a.dato.filas);
  assert('…y la de otro mes queda afuera, dicha', a.dato.filas.length === 3 && /1 novedad de otro mes/.test(a.dato.avisos.join()), a.dato.avisos);
  const retro = leerArchivoAxton({ name: 'n.xlsx', bytes: novedades([[1, 1050, 8, null, 'Si', '202611', '01/09/2026']]) });
  assert('un retroactivo es del mes en que se paga, no del que se devengó', retro.period === '2026-11');
  assert('sin la liquidación vale el devengado', leerArchivoAxton({ name: 'n.xlsx', bytes: novedades([[1, 1050, 8, null, 'Si', null]]) }).period === '2026-11');

  const c = leerArchivoAxton({ name: 'c.xlsx', bytes: fijos([[1, 1032, 5, 0, 20260801], [9, 1032, 5, 0, null, null, 'Categoria']]) });
  assert('el Reporte de Conceptos se reconoce sin una columna «Legajo», y lo de una categoría no se mira', c.reporte === 'conceptosFijos' && c.dato.filas.length === 1 && c.dato.filas[0].inicio === '2026-08-01' && /categoría/.test(c.dato.avisos.join()), c);

  const s = leerArchivoAxton({ name: 's.xlsx', bytes: asiento(BASE) });
  assert('el Asiento de Sueldos con el detalle por concepto no se confunde con el Totales de Concepto', s.reporte === 'asiento' && s.period === '2026-11' && s.dato.empresa === 'BANFIELD SA', s);
  assert('…también el que no trae Debe y Haber, sólo el importe con signo', leerArchivoAxton({ name: 's.xlsx', bytes: asiento(BASE, { sinDebeHaber: true }) }).reporte === 'asiento');
  assert('…el que viene sólo por cuenta dice cómo bajarlo', /sin el detalle por concepto/.test(leerArchivoAxton({ name: 's.xlsx', bytes: asiento(BASE, { grupos: false }) }).error));
  assert('…y sin el período no se adivina el mes', /no dice de qué mes es/.test(leerArchivoAxton({ name: 's.xlsx', bytes: asiento(BASE, { periodo: null }) }).error));
}
{
  const n = novedades([[1, 1050, 8, null]]), junta = (...bs) => leerCarpetaAxton(bs.map((bytes, i) => ({ name: `${i}.xlsx`, bytes })));
  const dos = junta(n, n);
  assert('la misma bajada dos veces no se suma ni se usa ninguna', !dos.cargado.novedades.length && /hay dos Consulta de novedades de 11\/2026/.test(dos.errores.join()), dos.errores);
  const partes = junta(asiento(BASE.slice(0, 1)), asiento(BASE.slice(1)));
  assert('dos asientos del mes sin renglones repetidos se suman', partes.cargado.asiento.length === 1 && partes.cargado.asiento[0].filas.length === leerArchivoAxton({ name: 's', bytes: asiento(BASE) }).dato.filas.length && !partes.errores.length, partes.errores);
}

// ── Novedades cargadas contra liquidadas ────────────────────────────────────
{
  const gente = [...BASE, uno(4, { 1100: [2, 20000] }), uno(5, { 1100: [3, 30000] })];
  const N = [[1, 1050, 5, null], [1, 1050, 3, null],            // dos renglones de la misma novedad: 8
    [2, 1050, 4, null], [3, 1050, 6, null], [3, 1100, 1, null, 'No'], [4, 1100, 5, null], [5, 1100, 3, null], [7, 1050, 2, null], [1, 800141, 1, null], [2, 1100, 0, 0]];
  const { res, de: del, estado, problema } = correr(runM4pNovedades, 'm4p_novedades', [tabulado(gente), totales(gente), novedades(N)]);
  assert('con el Tabulado, el Totales y las novedades corre completo', estado.estado === 'listo', estado);
  assert('la novedad que está en el recibo con la misma cantidad da bien, aunque venga en dos renglones', del(1).length === 1 && !del(1)[0].alerta && del(1)[0].valor === 8, del(1));
  assert('la cargada que no salió en ningún recibo se marca', del(2).length === 1 && del(2)[0].alerta && /no liquidada/.test(del(2)[0].obs), del(2));
  assert('…y si Axton no la procesó, lo dice', /no la procesó/.test(enCriollo('m4p_novedades', del(3).find(f => /1100/.test(f.novedad)), 'axton').que), del(3));
  const m = motivoDe('m4p_novedades', del(4)[0], 'axton');
  assert('la liquidada con otra cantidad se marca aparte, si a otro legajo le coincide', del(4)[0].alerta && m.grupo === 'El valor no coincide' && !del(5)[0].alerta, [del(4), m]);
  assert('la cargada a quien no cobró se marca', del(7)[0].alerta && /sin ninguna paga/.test(del(7)[0].obs));
  assert('un concepto virtual y una novedad en cero no se miran', !res.filas.some(f => /800141/.test(f.novedad)) && res.conteos.novedades === 6 && /800141/.test(res.notas.join()), res.conteos);
  assert('los textos tienen su regla y el tablero cuenta lo mismo que el control', problema === null, problema);
  assert('el resumen cuenta legajos', summarizeM4pNovedades(res).unitsTotal === 6 && summarizeM4pNovedades(res).unitsWithDiff === 4, summarizeM4pNovedades(res));
  assert('las columnas no hablan de fórmulas', !columnasDe(res).some(c => /fórmula/.test(`${c.label} ${c.sub}`)) && columnasDe(res).some(c => c.key === 'liquidado'));
}
{
  const gente = [1, 2, 3].map(l => uno(l, { 2535: [l * 10, -5000 * l] }));
  const { res, problema } = correr(runM4pNovedades, 'm4p_novedades', [tabulado(gente), totales(gente), novedades([1, 2, 3].map(l => [l, 2535, 1, null]))]);
  assert('un concepto que no coincide en ninguno de tres legajos es un aviso del concepto, no tres alertas', !res.filas.some(f => f.alerta) && res.filas.filter(f => f.aviso).length === 1 && res.fueraDeLegajo.length === 1, res.filas);
  assert('…y el tablero lo muestra', problema === null, problema);
  const dos = correr(runM4pNovedades, 'm4p_novedades', [tabulado(gente.slice(0, 2)), totales(gente.slice(0, 2)), novedades([1, 2].map(l => [l, 2535, 1, null]))]);
  assert('con dos legajos no alcanza para decirlo: se marca cada uno', dos.res.conteos.alertas === 2);
}
{
  const gente = [uno(1, { 1050: [8, 40000] }), uno(2, { 1100: [2, 20000] })];
  const N = novedades([[1, 1050, 8, null], [2, 1100, 2, null], [2, 1050, 3, null]]);
  const { res, estado, de: del, problema } = correr(runM4pNovedades, 'm4p_novedades', [tabulado(gente, { sin: [1100] }), N]);
  assert('un concepto que el Tabulado deja afuera no se marca como no liquidado', del(2).find(f => /1100/.test(f.novedad)).sinComparar && del(2).find(f => /1050/.test(f.novedad)).alerta, del(2));
  assert('…y lo dice antes de correr', estado.estado === 'listo_con_menos' && /Totales de Concepto/.test(estado.sinMirar.join()), estado);
  assert('…y en la pantalla', problema === null && res.conteos.alertas === 1, problema);
  const importes = correr(runM4pNovedades, 'm4p_novedades', [tabulado(gente, { soloImportes: true }), N]);
  assert('con un Tabulado de importes solos comprueba que se liquidó, y dice que no mira la cantidad', importes.res.conteos.alertas === 1 && /no la cantidad/.test(importes.estado.sinMirar.join()), importes.estado);
}

// ── Valores forzados y permanentes ──────────────────────────────────────────
{
  const gente = [uno(1, { 1032: [5, 45000], 3999: [1, 700000] }), uno(2, { 3999: [1, 800000] }), uno(3, { 1032: [5, 45000], 3999: [1, 900000] }), uno(4, { 1032: [4, 36000] }), uno(5, {}), uno(6, {})];
  const F = [[1, 1032, 5, 0], [3, 1032, 5, 0], [4, 1032, 5, 0], [5, 1032, 5, 0], ...[1, 2, 3].map(l => [l, 3999, 0, 500000]), [6, 1100, 3, 0], [2, 800141, 1, 0], [7, 1032, 5, 0], [2, 1032, 5, 0, 20261201], [5, 1100, 9, 0, 20200101, 20261031]];
  const { res, de: del, estado, problema } = correr(runM4pForzados, 'm4p_forzados', [tabulado(gente), totales(gente), fijos(F)]);
  assert('corre con el Reporte de Conceptos', estado.estado === 'listo', estado);
  assert('lo fijo que salió con ese valor da bien y el que salió con otro se marca', !del(1).find(f => /1032/.test(f.concepto)).alerta && /distinto/.test(del(4)[0].obs) && del(4)[0].alerta, [del(1), del(4)]);
  assert('el que lo tiene fijo y no le salió se marca, porque a otros sí', del(5).length === 1 && /no se liquidó/.test(del(5)[0].obs), del(5));
  assert('el que se calcula con otros datos (grossing up) es un aviso', !del(2)[0].alerta && res.filas.some(f => f.aviso && /3999/.test(f.concepto)), del(2));
  assert('lo que no le salió a nadie es un aviso', res.filas.some(f => f.aviso && /no se usa/.test(f.obs)) && !del(6).length && res.miradas.some(m => m.legajo === '6'), res.miradas);
  assert('lo vencido, lo que todavía no empezó y quien no cobró no se comparan', res.conteos.comparados === 8 && !del(7).length && /2 no están vigentes/.test(res.notas.join()), [res.conteos, res.notas]);
  assert('los textos tienen su regla y el tablero cuenta lo mismo que el control', problema === null, problema);
}

// ── Contabilidad desglosada ─────────────────────────────────────────────────
{
  const gente = [uno(1, {}), uno(2, { 605700: [1, 50000] }), uno(3, { 1050: [6, 30000] })];
  const bien = correr(runM4pDesglosada, 'm4p_desglosada', [tabulado(gente), totales(gente), asiento(gente)]);
  assert('el asiento que cierra: nadie para revisar, y a cada uno se le ve la cuenta', bien.estado.estado === 'listo' && bien.res.conteos.evaluados === 3 && bien.res.conteos.alertas === 0
    && bien.de(2)[0].netoDesglosada === 840000 && bien.de(2)[0].netoLiquidado === 840000, bien.res);
  assert('la cuenta de sueldos a pagar se reconoce sola, y se dice cuál', cuentasDelNeto(bien.armado.tablas.axton_asiento).map(c => c.cuenta).join() === '213100' && /213100 Remuneraciones a Pagar/.test(bien.res.notas.join()), bien.res.notas);
  assert('…y el resumen no pide el concepto del neto de Meta4', !bien.res.notas.join().includes('9000') && bien.problema === null, bien.problema);

  // Un préstamo que no pasó al asiento: balancea igual y el neto no.
  const sinPrestamo = correr(runM4pDesglosada, 'm4p_desglosada', [tabulado(gente), totales(gente), asiento(gente, { cambios: fs => fs.filter(f => f[2] !== '605700') })]);
  const x = sinPrestamo.de(2)[0];
  assert('un concepto que no pasó al asiento: el neto no coincide y dice cuál es', x.alerta && x.diferencia === 50000 && /605700 Descuento Prestamo/.test(enCriollo('m4p_desglosada', x, 'axton').que) && sinPrestamo.res.conteos.alertas === 1, x);
  assert('…el tablero lo muestra', sinPrestamo.problema === null, sinPrestamo.problema);

  const cojo = correr(runM4pDesglosada, 'm4p_desglosada', [tabulado(gente), totales(gente), asiento(gente, { cambios: fs => fs.filter(f => !(f[2] === '880011' && f[1] === '213200' && f[0] === 3)) })]);
  const g = cojo.res.filas.find(f => !f.legajo);
  assert('el que no balancea pinta rojo y dice en qué legajo está', g.alerta && cojo.res.pisoRojo && /Está en el legajo 3/.test(enCriollo('m4p_desglosada', g, 'axton').hacer) && summarizeM4pDesglosada(cojo.res).semaforoFloor === 'error', [g, summarizeM4pDesglosada(cojo.res)]);

  const falta = correr(runM4pDesglosada, 'm4p_desglosada', [tabulado(gente), totales(gente), asiento([...gente.slice(1), uno(6, {})])]);
  assert('quien cobró y no está en el asiento, y quien está en el asiento y no cobró, se marcan', /sin línea de neto/.test(falta.de(1)[0].obs) && /sin ninguna paga/.test(falta.de(6)[0].obs) && falta.res.conteos.alertas === 2, falta.res.filas);
  const provision = correr(runM4pDesglosada, 'm4p_desglosada', [tabulado(gente), totales(gente), asiento(gente, { cambios: fs => fs.filter(f => f[3] === 'Patronal') })]);
  assert('un asiento con sólo lo patronal no se compara: dice que hace falta el de la liquidación', /provisiones/.test(provision.res.sinDato || ''), provision.res);
}

// ── Qué falta, dicho con el nombre del reporte ──────────────────────────────
{
  const sin = (run, id) => correr(run, id, [tabulado(BASE), totales(BASE)]).estado;
  assert('sin su reporte, cada uno dice cuál bajar y no «todavía no corre»', /Consulta de novedades/.test(sin(runM4pNovedades, 'm4p_novedades').motivos.join()) && /Reporte de Conceptos/.test(sin(runM4pForzados, 'm4p_forzados').motivos.join())
    && /Asiento de Sueldos/.test(sin(runM4pDesglosada, 'm4p_desglosada').motivos.join()) && !sin(runM4pNovedades, 'm4p_novedades').todavia);
  assert('ya no están en la lista de los que no corren con Axton', !['m4p_novedades', 'm4p_forzados', 'm4p_desglosada'].some(id => TODAVIA_NO_AXTON[id]));
  const otroMes = correr(runM4pNovedades, 'm4p_novedades', [tabulado(BASE), totales(BASE), novedades([[1, 1050, 8, null, 'Si', '202610']])]).estado;
  assert('las novedades de otro mes no se usan', otroMes.estado === 'no_puede', otroMes);
}

console.log(`\n${ok} OK, ${fail} con error`);
if (fail) process.exit(1);
