// gananciasVariaciones.js — Ganancias: contra los meses anteriores (`m4p_ganancias_variaciones`)
//
// La parte «Variaciones» del Control IG de Guille, igual para los dos sistemas. Mira si lo que Ganancias tomó este mes es
// razonable para esa misma persona: contra el último mes con dato y contra el promedio de los anteriores. No dice que algo
// esté mal: marca lo que hay que mirar y propone por qué puede ser.
//
// Lee `ganancias_tig` (ver `gananciasImpuesto.js`) y, si está, `ganancias_tnm` para nombrar los conceptos que cambiaron.
//
// Reglas que no se pueden perder:
//   · Un mes sin fila es un mes que falta: ni cero ni «bajó 100 %».
//   · De un acumulado se compara lo que creció en el mes. En el primer mes del archivo no se sabe cuánto creció, salvo en enero o en el mes de ingreso.
//   · Lo que no se pudo comparar se dice y no deja el control en verde: un legajo sin referencia no cuenta como revisado.
//   · Los aportes del mes en que se pagó el aguinaldo no se comparan contra un mes común.
//   · Las deducciones personales y las cargas crecen con la tabla de ARCA, que cambia en enero y en julio: se marca lo que cambió además de la tabla.
//     Por lo mismo, la ganancia sujeta y el impuesto se promedian sólo con los meses del mismo semestre.
//   · A mes vencido, el primer pago del año trae dos meses de deducciones: no es referencia para el impuesto.
//   · También a mes vencido, el pago de diciembre es de enero para Ganancias y arranca la cuenta del año que viene: de ese mes se compara
//     sólo lo del recibo (bruto y aportes). El impuesto de lo que todavía es de este año lo mira `m4p_ganancias_impuesto`.
//   · Una causa posible no cierra la alerta: va escrita en condicional.
//   · Avisa sin frenar: nunca pasa de amarillo (D-209, `TECHO_AVISO` de `meta4Paquete.js`).
//
// El tope del 35 % lo mira `m4p_ganancias_impuesto`. Este archivo NO importa `meta4Paquete.js`.

import { onlyDigits } from '../parsers/siradigXmlParser.js';
import { legajosDeFilas } from './consolidate.js';
import { JULIO_SIN_TABLA_NUEVA, TABLAS, deduccionesDeTabla, enOrdenDeCuenta, esAnual } from './gananciasTablas.js';
import { formatAmount as fmtNum } from '../utils/currency.js';

const UMBRAL = 0.30;
const CERO = 1;                          // por debajo de un peso es redondeo
const PARTE_MES_COMPLETO = 0.8;
const SAC_CHICO = 0.1;                   // un aguinaldo de menos de un décimo del bruto (un ajuste) no mueve los aportes
const CAMBIO_BRUTO = 0.02;               // un bruto que se mueve menos que esto no explica nada

/**
 * Lo que se compara. `modo` dice cómo viene la columna:
 *   mes: el importe del mes; dos corridas se suman · acum: acumulado del año, se usa lo que creció
 *   sinPromedio: la cuota de un bono es fija desde que se paga: contra un promedio con los meses de antes da siempre diferencia
 *   delRecibo: sale de lo liquidado en el pago, no de la cuenta del año
 *   semestre: igual, y arranca de nuevo cuando se paga el aguinaldo o empieza un semestre; ese mes y el siguiente no se comparan
 */
const CATEGORIAS = [
  { id: 'bruto', nombre: 'Bruto gravado', cols: ['TOT_CON_IMP'], modo: 'mes', delRecibo: true },
  { id: 'prorrateo', nombre: 'Prorrateo no habitual', cols: ['IG_CUOT_PRORRA'], modo: 'mes', sinPromedio: true },
  { id: 'sac_presunto', nombre: 'SAC presunto', cols: ['IG_SAC_PRES'], modo: 'semestre' },
  { id: 'aportes_presuntos', nombre: 'Aportes sobre el SAC presunto', cols: ['IG_RET_PRES'], modo: 'semestre' },
  { id: 'jubilacion', nombre: 'Jubilación', cols: ['TOT_JUBILACION'], modo: 'mes', aporte: true, delRecibo: true },
  { id: 'ley', nombre: 'Ley 19.032', cols: ['TOT_LEY_19032'], modo: 'mes', aporte: true, delRecibo: true },
  { id: 'obra_social', nombre: 'Obra social', cols: ['TOT_OBRA_SOC'], modo: 'mes', aporte: true, delRecibo: true },
  { id: 'sindical', nombre: 'Cuota sindical', cols: ['TOT_OTRAS_DED'], modo: 'mes', aporte: true, delRecibo: true },
  { id: 'base', nombre: 'Ganancia sujeta a impuesto', cols: ['BASE_IMPUESTO'], modo: 'acum', derivada: true, piso: 0 },
  { id: 'deducciones', nombre: 'Mínimo no imponible y deducción especial', cols: ['IG_G_NO_IMP', 'IG_DED_ESP'], modo: 'acum' },
  { id: 'cargas', nombre: 'Cargas de familia', cols: ['IG_CONYUGE_REM', 'IG_HIJOS_REM', 'IG_OCARGAS_REM'], modo: 'acum' },
  { id: 'determinado', nombre: 'Impuesto determinado', cols: ['IMPUESTO_TOTAL'], modo: 'acum', derivada: true },
  { id: 'retencion', nombre: 'Impuesto retenido', cols: ['IMPUESTO'], modo: 'mes', derivada: true },
];
/** Las deducciones que declara el empleado: no se comparan solas, explican una diferencia en el impuesto. */
const DECLARADAS = ['IG_CMASIS_REMUN', 'IG_SEGURO_REMUN', 'IG_DONAC_REMUN', 'INT_CRED_HIPOT', 'IG_SEPELIO_REM', 'IMP_DED_HON_MED_ST', 'IG_SERV_DOMES',
  'IG_INDUMENTARIA', 'IG_ALQUILER', 'IG_SEGURO_MIXTO', 'IG_RETIRO_REMUN', 'GASTOS_EDUC'];

const centavos = (v) => Math.round(v * 100) / 100 || 0;
const pesos = (v) => fmtNum(centavos(v));
const esCero = (v) => Math.abs(v) < CERO;
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const lista = (xs, max = 10) => `${xs.slice(0, max).join(', ')}${xs.length > max ? ` y ${xs.length - max} más` : ''}`;
const porNumero = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
const mesTxt = (m) => m.split('-').reverse().join('/');
const mes = (fecha) => String(fecha ?? '').slice(0, 7);
const pct = (v) => (v === null ? '' : `${v > 0 ? '+' : ''}${Math.round(v * 100)} %`);
const mesesEntre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

const semestre = (m) => (Number(m.slice(5, 7)) <= 6 ? 1 : 2);

/** Los meses de Ganancias que hay antes del controlado, dentro del mismo año fiscal. */
const mesesPrevios = (p, period) => [...new Set((p.tablas.ganancias_tig || []).map(r => mes(r.FEC_PAGO)))].filter(m => m < period && m.slice(0, 4) === period.slice(0, 4)).sort();

export const NECESIDADES_VARIACIONES = {
  m4p_ganancias_variaciones: {
    tablas: ['ganancias_tig'], meses: 0, anclas: [], tambienLee: ['ganancias_tnm', 'fases_alta'],
    chequeos: [(p, period) => (mesesPrevios(p, period).length ? null : period.endsWith('-01') ? 'enero es el primer mes del año de Ganancias: no hay contra qué comparar' : 'hace falta lo que tomó Ganancias en al menos un mes anterior del mismo año')],
    opcionales: [], pide: [], archivos: [],
  },
};
/** Cada renglón se compara con su último mes con dato, que no es el mismo para todos (D-226). */
const VARIACION = 'Variación contra el último mes con dato';

export const TITULOS_VARIACIONES = { m4p_ganancias_variaciones: 'Ganancias: contra los meses anteriores' };

/** Un valor contra su referencia. Con la referencia en cero no hay porcentaje: que aparezca o desaparezca un importe siempre se marca. */
function comparar(v, ref) {
  if (esCero(v) && esCero(ref)) return { pct: 0, alerta: false };
  if (esCero(ref)) return { pct: null, alerta: true };
  const x = esCero(v) ? -1 : (v - ref) / Math.abs(ref);
  return { pct: x, alerta: Math.abs(x) > UMBRAL };
}

/**
 * Las corridas de una persona, mes por mes, con el valor de cada categoría; null si no se puede comparar.
 * `sinDato`: los renglones que el sistema no trajo. `dosLegajos`: cobró por dos legajos, y no se sabe qué acumulado vale.
 */
function serieDe(filas, alta, anio, keyFn) {
  const porMes = new Map();
  for (const r of filas) { const m = mes(r.FEC_PAGO); if (!porMes.has(m)) porMes.set(m, []); porMes.get(m).push(r); }
  const serie = new Map(), previo = {};
  let ultimo = null, sacAntes = null, pagoAntes = false, minimoAntes = 0;
  for (const m of [...porMes.keys()].sort()) {
    const suyas = porMes.get(m), fin = suyas.at(-1);
    if (suyas.some(r => r.DUDA)) {        // no se sabe cuál de sus formularios vale: ese mes no se compara ni sirve de referencia
      serie.set(m, { corridas: suyas, valores: Object.fromEntries(CATEGORIAS.map(c => [c.id, null])), sinDato: [], declaradas: 0, duda: true });
      for (const c of CATEGORIAS) delete previo[c.id];
      ultimo = m; pagoAntes = true;
      continue;
    }
    const esDelAnio = (r) => !(String(r.FECHA_PAGO_IG_ST || '').slice(0, 4) > anio);
    if (!suyas.every(esDelAnio)) {
      // El aguinaldo cobrado: lo que creció en el pago de este año, más lo del que arranca el otro.
      const deEste = suyas.filter(esDelAnio).at(-1)?.TOT_SAC_PRORRA ?? null, bruto = suyas.reduce((a, r) => a + (r.TOT_CON_IMP || 0), 0);
      const sacCobrado = Math.max(0, (deEste ?? 0) - (sacAntes ?? 0)) + (suyas.at(-1).TOT_SAC_PRORRA || 0);
      const pagoSac = !esCero(sacCobrado) && Math.abs(sacCobrado) > Math.abs(bruto) * SAC_CHICO, soloSac = pagoSac && esCero(bruto);
      const valores = {}, sinDato = [];
      for (const c of CATEGORIAS) {
        valores[c.id] = null;
        if (!c.delRecibo) continue;
        const vs = suyas.map(r => r[c.cols[0]] ?? null);
        if (vs.includes(null)) sinDato.push(c.nombre);
        else if (!soloSac && !(c.aporte && pagoSac)) valores[c.id] = vs.reduce((a, v) => a + v, 0);
      }
      serie.set(m, { corridas: suyas, otroAnio: true, valores, pagoSac, soloSac, sinDato, declaradas: 0, fiscal: Number(m.slice(5, 7)) });
      for (const c of CATEGORIAS) delete previo[c.id];
      ultimo = m; pagoAntes = true;
      continue;
    }
    const sac = fin.TOT_SAC_PRORRA ?? null;
    const desdeElInicio = ultimo === null && (m === `${anio}-01` || mes(alta) === m);
    // Si el archivo arranca en junio o en diciembre con aguinaldo, se toma como pagado ese mes.
    const sacDelMes = sac === null || (ultimo === null && !desdeElInicio && !/-(06|12)$/.test(m)) ? 0 : sac - (ultimo === null ? 0 : sacAntes ?? 0);
    const bruto = suyas.reduce((a, r) => a + (r.TOT_CON_IMP || 0), 0);
    const pagoSac = !esCero(sacDelMes) && Math.abs(sacDelMes) > Math.abs(bruto) * SAC_CHICO;
    // En la liquidación anual o en una final las deducciones son las del año entero: no son lo que creció en el mes.
    const tabla = (k) => (k ? deduccionesDeTabla(Number(anio), k)?.minimo ?? null : 0);
    const anual = !esCero(fin.IG_G_NO_IMP || 0) && TABLAS.filter(esAnual).some(k => tabla(k) !== null && Math.abs(fin.IG_G_NO_IMP - tabla(k)) <= CERO);
    const fiscal = String(fin.FECHA_PAGO_IG_ST || '').startsWith(anio) ? Number(fin.FECHA_PAGO_IG_ST.slice(5, 7)) : Number(m.slice(5, 7));
    const especial = (k) => deduccionesDeTabla(Number(anio), k).dedEspecial;
    // Las que son justo las de la tabla no se marcan: que creció más un mes que otro es de todos. Sin impuesto, la especial puede venir recortada.
    const enTabla = [...new Set([fiscal, ...(fiscal === 7 ? [JULIO_SIN_TABLA_NUEVA] : [])])].some(k => tabla(k) !== null && Math.abs((fin.IG_G_NO_IMP || 0) - tabla(k)) <= CERO
      && (Math.abs((fin.IG_DED_ESP || 0) - especial(k)) <= CERO || (fin.IG_DED_ESP < especial(k) && !(fin.BASE_IMPUESTO > 0))));
    // Cuántas veces el mínimo no imponible del mes son las cargas: así no se ve el cambio de tabla, que mueve a los dos igual.
    const minimo = ultimo === null && !desdeElInicio ? 0 : (fin.IG_G_NO_IMP || 0) - minimoAntes;
    const dosMeses = desdeElInicio && fiscal > Number(m.slice(5, 7));
    const dosLegajos = new Set(suyas.map(r => keyFn(r.legajo))).size > 1;
    /** El SAC presunto baja solo si se pagó aguinaldo o cambió el semestre (o si no se sabe). Si no, la baja es real y se compara. */
    const reinicia = sac === null || !esCero(sacDelMes) || pagoAntes || (ultimo !== null && semestre(m) !== semestre(ultimo));
    // Una corrida que paga sólo el aguinaldo no es un mes de sueldo.
    const soloSac = pagoSac && esCero(bruto);
    const valores = {}, sinDato = [], saltos = ultimo === null ? 1 : mesesEntre(ultimo, m);
    for (const c of CATEGORIAS) {
      const de = (r) => (c.cols.every(k => (r[k] ?? null) === null) ? null : Math.max(c.piso ?? -Infinity, c.cols.reduce((a, k) => a + (r[k] || 0), 0)));
      if (c.modo === 'mes') {
        const vs = suyas.map(de);
        if (vs.some(v => v === null)) sinDato.push(c.nombre);
        valores[c.id] = vs.some(v => v === null) || (c.aporte && pagoSac) || soloSac || (dosMeses && c.derivada) ? null : vs.reduce((a, v) => a + v, 0);
        continue;
      }
      const acum = de(fin), antes = previo[c.id];
      if (acum === null || dosLegajos || (anual && c.modo === 'acum')) { if (acum === null) sinDato.push(c.nombre); valores[c.id] = null; delete previo[c.id]; continue; }
      if (antes === undefined) valores[c.id] = desdeElInicio && !(dosMeses && (c.derivada || c.modo === 'semestre')) ? acum : null;
      else if (c.modo === 'semestre' && reinicia && acum < antes - CERO) valores[c.id] = null;
      else valores[c.id] = soloSac ? null : (acum - antes) / saltos;   // si faltó un mes en el medio, lo que creció se reparte
      // Después de arrancar de nuevo no se sabe qué parte de lo acumulado es del semestre nuevo: se vuelve a comparar desde el mes subsiguiente.
      if (c.modo === 'semestre' && antes !== undefined && reinicia && acum < antes - CERO) delete previo[c.id];
      else previo[c.id] = acum;
    }
    serie.set(m, { corridas: suyas, valores, enTabla, fiscal, dosMeses, vecesMinimo: valores.cargas !== null && minimo > CERO ? valores.cargas * saltos / minimo : null, pagoSac, soloSac, anual, sinDato, dosLegajos, declaradas: DECLARADAS.reduce((a, k) => a + (fin[k] || 0), 0) });
    ultimo = m; minimoAntes = fin.IG_G_NO_IMP || 0; sacAntes = sac ?? sacAntes; pagoAntes = !esCero(sacDelMes);
  }
  return serie;
}

export function calcularVariaciones(p, period, notasBase = []) {
  const anio = period.slice(0, 4);
  const tig = p.tablas.ganancias_tig.filter(r => mes(r.FEC_PAGO).startsWith(anio) && mes(r.FEC_PAGO) <= period);
  const personas = new Map(), cuilDe = new Map();
  for (const r of tig) {
    const legajo = p.keyFn(r.legajo), cuil = onlyDigits(r.CUIL), k = cuil || `legajo ${legajo}`;
    cuilDe.set(legajo, k);
    if (!personas.has(k)) personas.set(k, []);
    personas.get(k).push(r);
  }
  // Lo liquidado, para nombrar el concepto que cambió: persona|mes|renglón → concepto → importe.
  const conceptos = new Map(), nombres = new Map(), mesesConConceptos = new Set();
  for (const f of p.tablas.ganancias_tnm || []) {
    if (!f.renglon || mes(f.fec_pago) > period) continue;
    const l = p.keyFn(f.legajo), k = `${cuilDe.get(l) || `legajo ${l}`}|${mes(f.fec_pago)}|${f.renglon}`;
    mesesConConceptos.add(mes(f.fec_pago));
    if (!conceptos.has(k)) conceptos.set(k, new Map());
    conceptos.get(k).set(f.codigo, (conceptos.get(k).get(f.codigo) || 0) + (f.importe || 0));
    nombres.set(f.codigo, f.nombre || '');
  }

  const filas = [], miradas = [], detalle = {}, ausentes = [], bajas = [], cobraron = new Map();
  const sinReferencia = [], nuevos = [], sinAcumulado = [], soloSac = [], dosLegajos = [], sinDato = new Map(), sinAntes = new Map();
  const hayFechas = p.fases?.size > 0 || tig.some(r => r.FEC_ALTA_EMPLEADO || r.FECHA_BAJA);
  const conSac = [], deOtroAnio = [], anuales = [], dosMeses = [], reiniciado = [], dudosos = [], dudaAntes = [];
  let evaluados = 0;
  for (const [quien, suyas] of personas) {
    suyas.sort(enOrdenDeCuenta);
    const r = suyas.at(-1), legajo = p.keyFn(r.legajo), alta = r.FEC_ALTA_EMPLEADO || null;
    // La baja, de la ficha: la que guardó la liquidación no está si se cargó después de liquidar (D-246). Con un reingreso vale el último ingreso.
    const fase = (p.fases?.get(legajo) || []).filter(f => f.alta && f.alta <= `${period}-31`).sort((a, b) => a.alta.localeCompare(b.alta)).at(-1), desde = fase?.alta || alta;
    const baja = fase?.baja || (r.FECHA_BAJA && !(desde && r.FECHA_BAJA < desde) ? r.FECHA_BAJA : null);
    const serie = serieDe(suyas, alta, anio, p.keyFn);
    for (const [m, s] of serie) if (!esCero(s.corridas.reduce((a, x) => a + (x.TOT_CON_IMP || 0), 0))) cobraron.set(m, (cobraron.get(m) || 0) + 1);
    const hoy = serie.get(period);
    if (!hoy) {
      if (!baja || mes(baja) > period) ausentes.push(legajo);
      else if (mes(baja) === period) bajas.push(legajo);
      continue;
    }
    const antes = [...serie.keys()].filter(m => m < period);
    if (!antes.length) { (alta && mes(alta) === period ? nuevos : sinReferencia).push(legajo); continue; }
    if (hoy.duda) { dudosos.push(legajo); continue; }
    if (antes.some(m => serie.get(m).duda)) dudaAntes.push(legajo);
    if (hoy.dosLegajos) dosLegajos.push(...new Set(hoy.corridas.map(x => p.keyFn(x.legajo))));
    if (hoy.soloSac) { soloSac.push(legajo); continue; }
    evaluados++;
    if (hoy.pagoSac) conSac.push(legajo);
    if (hoy.anual) anuales.push(legajo);
    if (hoy.otroAnio) deOtroAnio.push(legajo);
    if (!hoy.otroAnio && antes.some(m => serie.get(m).dosMeses)) dosMeses.push(legajo);
    for (const n of hoy.sinDato) { if (!sinDato.has(n)) sinDato.set(n, []); sinDato.get(n).push(legajo); }
    // Un acumulado se compara desde el segundo mes: con uno solo no se sabe cuánto había crecido.
    if (hoy.otroAnio || antes.every(m => serie.get(m).dosMeses)) { /* ya está dicho: es a mes vencido, y el primer pago o el último del año */ }
    else if (!hoy.dosLegajos && !hoy.anual && !antes.some(m => serie.get(m).valores.determinado !== null)) sinAcumulado.push(legajo);
    else if (!hoy.dosLegajos && !hoy.sinDato.includes('SAC presunto') && (hoy.valores.sac_presunto === null || !antes.some(m => serie.get(m).valores.sac_presunto !== null))) reiniciado.push(legajo);

    const resultado = new Map();
    for (const c of CATEGORIAS) {
      const v = hoy.valores[c.id];
      if (v === null) continue;
      const previos = antes.map(m => [m, serie.get(m).valores[c.id]]).filter(([, x]) => x !== null);
      if (!previos.length) { if (c.modo === 'mes') { if (!sinAntes.has(c.nombre)) sinAntes.set(c.nombre, []); sinAntes.get(c.nombre).push(legajo); } continue; }
      const [mesRef, ref] = previos.at(-1);
      // El impuesto se promedia con los meses del mismo semestre: con el mismo sueldo, en julio baja porque cambia la tabla de ARCA.
      const aPromediar = c.derivada ? previos.filter(([m]) => mismaTabla(hoy, serie.get(m))) : previos;
      const promedio = aPromediar.length >= 2 && !c.sinPromedio ? aPromediar.reduce((a, [, x]) => a + x, 0) / aPromediar.length : null;
      const uno = comparar(v, ref), dos = promedio === null ? null : comparar(v, promedio);
      if (c.id === 'deducciones' && hoy.enTabla) continue;
      const veces = previos.map(([m]) => serie.get(m).vecesMinimo), w = hoy.vecesMinimo;
      if (c.id === 'cargas' && w !== null && veces.every(x => x !== null)) {
        // En veces del mínimo no imponible, un peso de redondeo no existe: alcanza con el porcentaje.
        const cambia = (x) => (x ? Math.abs((w - x) / x) > UMBRAL : w !== 0);
        if (!cambia(veces.at(-1))) uno.alerta = false;
        if (dos && !cambia(veces.reduce((a, x) => a + x, 0) / veces.length)) dos.alerta = false;
      }
      resultado.set(c.id, { v, mesRef, ref, promedio, uno, dos, alerta: uno.alerta || !!dos?.alerta });
    }
    if (![...resultado.values()].some(x => x.alerta)) {
      const cambios = CATEGORIAS.map(c => ({ c, x: resultado.get(c.id) })).filter(({ x }) => Math.round((x?.uno.pct || 0) * 100)).sort((a, b) => Math.abs(b.x.uno.pct) - Math.abs(a.x.uno.pct)), mayor = cambios[0];
      miradas.push({ legajo, anterior: mayor ? centavos(mayor.x.ref) : null, actual: mayor ? centavos(mayor.x.v) : null, variacion: mayor ? mayor.x.uno.pct : null,
        dice: !resultado.size ? 'Sin renglones para comparar con los meses anteriores' : mayor ? `El renglón que más cambió es ${mayor.c.nombre}, y ${Math.abs(mayor.x.uno.pct) > UMBRAL ? 'cambió lo mismo que la tabla de ARCA' : `no pasa el ${UMBRAL * 100} %`}` : `Ninguno de sus ${resultado.size} renglones cambió`,
        cuenta: CATEGORIAS.filter(c => resultado.has(c.id)).map(c => { const x = resultado.get(c.id); return [c.nombre, centavos(x.ref), x.promedio === null ? null : centavos(x.promedio), centavos(x.v), x.uno.pct === null ? '' : pct(x.uno.pct)]; }) });
    }
    if ([...resultado.values()].some(x => x.alerta)) detalle[legajo] = detalleDe({ resultado, serie, period, conceptos, nombres, mesesConConceptos, quien });
    for (const c of CATEGORIAS) {
      const x = resultado.get(c.id);
      if (!x?.alerta) continue;
      const causas = causasDe({ c, x, hoy, ref: serie.get(x.mesRef), resultado, alta, baja, antes, period, conceptos, nombres, mesesConConceptos, quien });
      const que = x.uno.alerta
        ? (x.uno.pct === null ? `Aparece y en ${mesTxt(x.mesRef)} no estaba` : esCero(x.v) ? `Estaba en ${mesTxt(x.mesRef)} y este mes no` : `${pct(x.uno.pct)} contra ${mesTxt(x.mesRef)}`)
        : `Parecido a ${mesTxt(x.mesRef)} y ${x.dos.pct === null ? 'sin importes en el promedio del año' : `${pct(x.dos.pct)} contra el promedio de los meses anteriores`}`;
      filas.push({ legajo, renglon: c.nombre, anterior: centavos(x.ref), promedio: x.promedio === null ? null : centavos(x.promedio), actual: centavos(x.v),
        dif: centavos(x.v - x.ref), variacion: x.uno.pct, alerta: true, sugerencia: causas.length ? 'explicado' : null, caso: c.nombre,
        obs: `${que}.${causas.length ? ` Puede ser porque ${causas.join('; o porque ')}.` : ' No se encontró una causa en estos datos.'}` });
    }
  }

  const orden = new Map(CATEGORIAS.map((c, i) => [c.nombre, i]));
  filas.sort((a, b) => porNumero(a.legajo, b.legajo) || orden.get(a.renglon) - orden.get(b.renglon));
  const previos = mesesPrevios(p, period);
  const antes = Math.max(0, ...previos.slice(-3).map(m => cobraron.get(m) || 0)), ahora = cobraron.get(period) || 0;
  const incompleto = ahora < PARTE_MES_COMPLETO * antes;
  const notas = [...notasBase, `Compara ${mesTxt(period)} con ${previos.length === 1 ? mesTxt(previos[0]) : `los meses que hay desde ${mesTxt(previos[0])}`}. Se marca lo que cambia más de ${UMBRAL * 100} % contra el último mes con dato o contra el promedio de los anteriores.`,
    'Que algo se marque no quiere decir que esté mal, y las causas son posibles, no seguras. De lo que Ganancias acumula en el año se compara lo que creció en el mes. El mínimo no imponible y la deducción especial que son los de la tabla de ARCA no se marcan, y en las cargas de familia se descuenta lo que cambió la tabla. La ganancia sujeta y el impuesto se promedian sólo con los meses del mismo semestre, que usan la misma tabla.'];
  const saltados = previos.slice(1).concat(period).flatMap((m, i) => Array.from({ length: mesesEntre(previos[i], m) - 1 }, (_, k) => `${anio}-${String(Number(previos[i].slice(5)) + k + 1).padStart(2, '0')}`));
  if (nuevos.length) notas.push(`${plural(nuevos.length, 'legajo ingresó', 'legajos ingresaron')} este mes: no hay contra qué comparar (${lista(nuevos.sort(porNumero))}).`);
  return {
    controlId: 'm4p_ganancias_variaciones', period, filas, miradas, detalle, columnasMiradas: ['Renglón', 'Último mes con dato', 'Promedio del año', 'Este mes', VARIACION], notas, parametrosCliente: [], legajosAlerta: legajosDeFilas(filas),
    fueraDeLegajo: [
      ...(incompleto ? [`el mes parece incompleto: cobraron ${ahora} personas y antes ${antes}`] : []),
      ...(sinReferencia.length ? [`${plural(sinReferencia.length, 'legajo sin ningún mes anterior en los archivos, sin comparar', 'legajos sin ningún mes anterior en los archivos, sin comparar')} (${lista(sinReferencia.sort(porNumero))})`] : []),
      ...(sinAcumulado.length ? [`${plural(sinAcumulado.length, 'legajo con un solo mes anterior: no se compararon', 'legajos con un solo mes anterior: no se compararon')} SAC presunto, ganancia sujeta, deducciones personales, cargas de familia ni impuesto determinado (${lista(sinAcumulado.sort(porNumero))})`] : []),
      ...(saltados.length ? [`en los archivos falta ${saltados.map(mesTxt).join(', ')}: lo acumulado se repartió entre esos meses`] : []),
      ...(conSac.length ? [`${plural(conSac.length, 'legajo cobró', 'legajos cobraron')} aguinaldo este mes: sus aportes no se comparan contra un mes común (${lista(conSac.sort(porNumero))})`] : []),
      ...(reiniciado.length ? [`${plural(reiniciado.length, 'legajo', 'legajos')} con el SAC presunto recalculado por el aguinaldo, un ajuste del aguinaldo o el cambio de semestre, sin comparar ese renglón (${lista(reiniciado.sort(porNumero))})`] : []),
      ...(anuales.length ? [`${plural(anuales.length, 'legajo', 'legajos')} con las deducciones del año entero (liquidación anual o final): no se compararon ganancia sujeta, deducciones personales, cargas de familia ni impuesto determinado (${lista(anuales.sort(porNumero))})`] : []),
      ...(deOtroAnio.length ? [`${plural(deOtroAnio.length, 'legajo cobró', 'legajos cobraron')} este mes un pago que para Ganancias es del año que viene: se compararon el bruto y los aportes, y no lo que Ganancias acumula ni el impuesto (${lista(deOtroAnio.sort(porNumero))})`] : []),
      ...(dosMeses.length ? [`${plural(dosMeses.length, 'legajo cobra', 'legajos cobran')} a mes vencido: el primer pago trae dos meses de deducciones y no se usó para comparar SAC presunto, ganancia sujeta, impuesto determinado ni impuesto retenido (${lista(dosMeses.sort(porNumero))})`] : []),
      ...(dudosos.length ? [`${plural(dudosos.length, 'legajo', 'legajos')} con más de un Control de Ganancias en el mes, y no se sabe si el último incluye a los otros: sin comparar (${lista(dudosos.sort(porNumero))})`] : []),
      ...(dudaAntes.length ? [`${plural(dudaAntes.length, 'legajo', 'legajos')} con más de un Control de Ganancias en un mes anterior: ese mes no se usó para comparar (${lista(dudaAntes.sort(porNumero))})`] : []),
      ...(soloSac.length ? [`${plural(soloSac.length, 'legajo cobró', 'legajos cobraron')} sólo aguinaldo este mes, sin comparar (${lista(soloSac.sort(porNumero))})`] : []),
      ...(dosLegajos.length ? [`una misma persona cobró por dos legajos, y no se le compararon los acumulados (${lista(dosLegajos.sort(porNumero))})`] : []),
      ...[...sinDato].map(([n, ls]) => `${n}: sin dato este mes, sin comparar (${lista(ls.sort(porNumero))})`),
      ...[...sinAntes].map(([n, ls]) => `${n}: los meses anteriores no sirven para comparar, por el aguinaldo o por falta de dato (${lista(ls.sort(porNumero))})`),
      ...(bajas.length ? [`${plural(bajas.length, 'legajo con baja este mes y sin nada de Ganancias', 'legajos con baja este mes y sin nada de Ganancias')} (${lista(bajas.sort(porNumero))})`] : []),
      ...(ausentes.length ? [`${plural(ausentes.length, 'legajo con Ganancias en un mes anterior y nada en éste', 'legajos con Ganancias en un mes anterior y nada en éste')}, ${hayFechas ? 'sin baja' : 'sin saber si tienen baja'} (${lista(ausentes.sort(porNumero))})`] : []),
    ],
    fichas: [{ label: 'Meses anteriores', value: previos.length, sub: `${plural(evaluados, 'legajo comparado', 'legajos comparados')}` }],
    conteos: { evaluados, alertas: new Set(filas.map(f => f.legajo)).size },
  };
}

/** ARCA publica una tabla por semestre: ¿estos dos meses usan la misma? */
const mismaTabla = (a, b) => (a.fiscal <= 6) === (b.fiscal <= 6);

/** Las corridas que Meta4 no nombra: ahí se dice la fecha de pago. En Axton la liquidación tiene nombre. */
const SIN_NOMBRE = new Set(['individual', 'principal', 'sin impuesto']);
const diaTxt = (f) => String(f).split('-').reverse().join('/');
const mueve = (r) => !esCero(r.TOT_CON_IMP || 0) || !esCero(r.IMPUESTO || 0);

/**
 * Lo que hace falta para decidir un legajo marcado sin salir a buscar el recibo (D-244): todos sus renglones, también los que no se
 * marcaron; cada liquidación de los dos meses; y los conceptos del bruto que cambiaron (`null` si no vinieron para los dos meses).
 */
function detalleDe({ resultado, serie, period, conceptos, nombres, mesesConConceptos, quien }) {
  const mesRef = (resultado.get('retencion') || resultado.get('bruto') || [...resultado.values()][0]).mesRef;
  const de = (m) => conceptos.get(`${quien}|${m}|TOT_CON_IMP`) || new Map(), A = de(mesRef), B = de(period);
  return {
    mesRef,
    renglones: CATEGORIAS.filter(c => resultado.has(c.id)).map(c => { const x = resultado.get(c.id);
      return { renglon: c.nombre, mesRef: x.mesRef, anterior: centavos(x.ref), promedio: x.promedio === null ? null : centavos(x.promedio), actual: centavos(x.v), dif: centavos(x.v - x.ref), variacion: x.uno.pct }; }),
    liquidaciones: [mesRef, period].flatMap(m => serie.get(m).corridas.filter(mueve).map(r => ({ mes: m, bruto: r.TOT_CON_IMP === null || r.TOT_CON_IMP === undefined ? null : centavos(r.TOT_CON_IMP), retenido: r.IMPUESTO === null || r.IMPUESTO === undefined ? null : centavos(r.IMPUESTO),
      que: [r.TIPO_CORRIDA && !SIN_NOMBRE.has(r.TIPO_CORRIDA) ? r.TIPO_CORRIDA : `Pago del ${diaTxt(r.FEC_PAGO)}`, mes(r.FEC_IMPUTACION || r.FEC_PAGO) !== m && `imputado a ${mesTxt(mes(r.FEC_IMPUTACION))}`].filter(Boolean).join(', ') }))),
    conceptos: ![mesRef, period].every(m => mesesConConceptos.has(m)) ? null
      : [...new Set([...A.keys(), ...B.keys()])].map(codigo => ({ codigo, nombre: nombres.get(codigo), antes: centavos(A.get(codigo) || 0), ahora: centavos(B.get(codigo) || 0) }))
        .filter(x => !esCero(x.ahora - x.antes)).sort((a, b) => Math.abs(b.ahora - b.antes) - Math.abs(a.ahora - a.antes)),
  };
}

/** Por qué puede haber cambiado, con lo que hay en los datos. Vacío si nada lo sugiere. */
function causasDe({ c, x, hoy, ref, resultado, alta, baja, antes, period, conceptos, nombres, mesesConConceptos, quien }) {
  const out = [];
  if (alta && mes(alta) === antes[0] && !alta.endsWith('-01') && (x.mesRef === antes[0] || !x.uno.alerta)) out.push(`ingresó el ${alta.split('-').reverse().join('/')} y ese mes vino incompleto`);
  if (baja && mes(baja) === period) out.push('es el mes de la baja');
  const mueven = (s) => s.corridas.filter(mueve).length;
  if (mueven(hoy) !== mueven(ref)) out.push(`este mes suma ${plural(mueven(hoy), 'liquidación', 'liquidaciones')} y ${mesTxt(x.mesRef)} suma ${mueven(ref)}`);
  if (hoy.corridas.some(r => mes(r.FEC_IMPUTACION || r.FEC_PAGO) !== period)) out.push('hay algo imputado a otro mes');
  // El concepto que más cambió en ese renglón, si explica buena parte de la diferencia. Hace falta lo liquidado en los dos meses.
  const de = (m) => conceptos.get(`${quien}|${m}|${c.cols[0]}`) || new Map();
  const A = de(period), B = de(x.mesRef);
  const cambios = [...new Set([...A.keys(), ...B.keys()])].map(cod => [cod, (A.get(cod) || 0) - (B.get(cod) || 0)]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  if (c.modo === 'mes' && c.id !== 'retencion' && [period, x.mesRef].every(m => mesesConConceptos.has(m)) && cambios.length && Math.abs(cambios[0][1]) >= Math.abs(x.v - x.ref) / 2) out.push(`cambió ${cambios.filter(([, v]) => Math.abs(v) >= Math.abs(x.v - x.ref) / 4).slice(0, 2).map(([cod, v]) => `el concepto ${cod} ${nombres.get(cod)} (${v > 0 ? '+' : ''}${pesos(v)})`).join(' y ')}`);
  if (c.derivada) {
    const b = resultado.get('bruto');
    if (b && b.uno.pct !== null && Math.abs(b.uno.pct) >= CAMBIO_BRUTO && (b.v - b.ref > 0) === (x.v - x.ref > 0)) out.push(`el bruto cambió ${pct(b.uno.pct)}, y como la escala es progresiva el impuesto se mueve más que el sueldo`);
    if (!mismaTabla(hoy, ref)) out.push('en el medio cambió la tabla de ARCA');
    const sac = resultado.get('sac_presunto');
    if (hoy.pagoSac || ref.pagoSac) out.push('uno de los dos meses tiene aguinaldo');
    else if (sac?.alerta) out.push('cambió el SAC presunto');
    if (resultado.get('cargas')?.alerta) out.push('cambiaron las cargas de familia');
    if (!esCero(hoy.declaradas - ref.declaradas) && Math.abs(hoy.declaradas - ref.declaradas) >= Math.abs(x.v - x.ref) / 4) out.push(`las deducciones del F.572 pasaron de ${pesos(ref.declaradas)} a ${pesos(hoy.declaradas)}`);
  } else if (c.aporte) {
    const b = resultado.get('bruto');
    if (b && b.uno.pct !== null && Math.abs(b.uno.pct) >= CAMBIO_BRUTO && (b.v - b.ref > 0) === (x.v - x.ref > 0)) out.push(`el bruto cambió ${pct(b.uno.pct)}`);
  }
  return out;
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const importe = (key, label, band, extra = {}) => ({ key, label, band, num: true, total: false, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

export const COLUMNAS_VARIACIONES = {
  m4p_ganancias_variaciones: ({ legajo, obs }) => [legajo,
    { key: 'renglon', label: 'Renglón de Ganancias', band: 'Mes controlado', cell: f => escHtml(f.renglon), csv: f => f.renglon },
    importe('actual', 'Este mes', 'Mes controlado'),
    importe('anterior', 'Último mes con dato', 'Antes'),
    importe('promedio', 'Promedio', 'Antes', { sub: 'de los meses anteriores' }),
    importe('dif', 'Diferencia', 'Mes controlado', { sub: 'contra el último mes', close: true }),
    { key: 'variacion', label: VARIACION, dosRenglones: true, band: 'Mes controlado', num: true, total: false, cell: f => escHtml(pct(f.variacion) || '—'), csv: f => pct(f.variacion) },
    obs],
};
