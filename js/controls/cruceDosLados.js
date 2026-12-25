// cruceDosLados.js — Qué se comparó y qué no en un cruce "reporte contra Tabulado" por legajo.
//
// Brutos, GS Pers y NR hacen el mismo cruce con distintos conceptos, así que el color, el titular, las
// tarjetas, los chips de la planilla y el puente salen de la misma cuenta. La regla (D-140):
//
//   - El empleado que está en UN SOLO archivo, con importe, es una diferencia.
//   - El que está en los dos pero con un importe de un solo lado, o el concepto sin columna asignada, quedó
//     sin comparar: no es diferencia, pero tampoco puede salir en verde.
//   - El concepto que el analista declaró ausente (⊘) no se controla: no cuenta en ningún lado.
//   - El porcentaje se mide sobre los empleados que tienen el concepto en alguno de los dos archivos.
//
// Cada control pasa sus conceptos como "pares": `(row) => [{ key, rep, tab, ctrl, ilegible? }]`. Todo sale de la fila,
// así una corrida ya guardada se cuenta con la misma regla.

import { isDiff } from './tolerance.js';
import { coverageFlags } from './semaforo.js';
import { resumenStats, RESUMEN_BLOCKS } from './resumenStats.js';
import { formatAmount } from '../utils/currency.js';
import { estadoDeFila } from '../ui/tableTools.js';

// La marca de "columna declarada ausente". Es la misma de `js/exports/contracts.js`, repetida porque ese
// archivo importa a `nr.js` y traerla de ahí arma un ciclo. `tests/nrControl.test.js` verifica que coincidan.
export const MARCA_OMITIDO = '__omitido__';

// "Tiene importe" es otra pregunta que "difiere": acá no entra el monto de diferencia del cliente (D-069).
// Con el monto en $ 100, un concepto de $ 50 dejaría de existir en vez de salir como diferencia.
const VALOR_REAL_EPS = 0.01;
export const tieneValorReal = v => v !== null && v !== undefined && Math.abs(v) > VALOR_REAL_EPS;

/** ¿Hay algo que controlar en este par? Un importe, o uno que no se pudo leer: no se sabe cuánto vale (D-184). */
const hayImporte = p => tieneValorReal(p.rep) || tieneValorReal(p.tab) || p.ilegible === true;

const SIN_FUERA = { omitidos: [], sinAsignar: [] };

/**
 * Qué conceptos quedan afuera del cruce por cómo se asignaron las columnas en el Paso 2.
 *
 * @param {{key:string, label:string, rep:string|null|undefined, tab:string|null|undefined}[]} conceptos
 *        la columna elegida de cada lado
 * @returns {{omitidos:string[], sinAsignar:{key:string, label:string, en:'reporte'|'tabulado'|'los dos'}[]}}
 */
export function conceptosFuera(conceptos) {
  const omitidos = [];
  const sinAsignar = [];
  for (const { key, label, rep, tab } of conceptos) {
    if (rep === MARCA_OMITIDO || tab === MARCA_OMITIDO) omitidos.push(key);
    else if (!rep || !tab) sinAsignar.push({ key, label, en: !rep && !tab ? 'los dos' : !rep ? 'reporte' : 'tabulado' });
  }
  return { omitidos, sinAsignar };
}

/** En cuál de los dos archivos está el empleado si está en uno solo. La corrida vieja de NR lo guardaba
 *  como `sinTabData`; las de Brutos y GS Pers no lo guardaban, y ahí no se afirma. */
export function ladoUnico(row) {
  return row.soloEn ?? (row.sinTabData === true ? 'reporte' : null);
}

/**
 * La cuenta entera del cruce.
 *
 * @param {object[]} rows
 * @param {(row:object) => {key:string, rep:number|null, tab:number|null, ctrl:number|null}[]} paresDe
 * @param {object} [fuera]  lo que devolvió `conceptosFuera()`; una corrida vieja no lo trae
 */
export function medirCruce(rows, paresDe, fuera) {
  const { omitidos } = fuera || SIN_FUERA;
  // Primero los que tienen importe en alguno de los dos archivos: el titular nombra dos y cuenta el resto.
  const traeImporte = c => rows.some(r => paresDe(r).some(p => p.key === c.key && hayImporte(p)));
  const [conValor, sinValor] = [[], []];
  for (const c of (fuera || SIN_FUERA).sinAsignar) (traeImporte(c) ? conValor : sinValor).push(c);
  const sinAsignar = [...conValor, ...sinValor];
  const omitido = new Set(omitidos);
  const sinColumna = new Set(sinAsignar.map(c => c.key));

  /** Los conceptos que este empleado tiene con importe, sin los declarados ausentes. */
  const conImporte = row => paresDe(row).filter(p =>
    !omitido.has(p.key) && hayImporte(p));

  const pares = new Map();
  for (const r of rows) {
    const ps = conImporte(r);
    if (ps.length > 0) pares.set(r, ps);
  }
  const relevantes = [...pares.keys()];
  // Las corridas viejas de Brutos y GS Pers no guardaban si el empleado faltaba en un archivo: ahí no se puede
  // afirmar que esté en los dos.
  const ladoConocido = Boolean(fuera) || rows.some(r => r.soloEn !== undefined || r.sinTabData !== undefined);
  const enLosDos   = rows.filter(r => !ladoUnico(r));
  const comunes    = relevantes.filter(r => !ladoUnico(r));
  const comparados = comunes.filter(r => pares.get(r).some(p => p.ctrl !== null));
  const huboPar    = comparados.length > 0 || enLosDos.some(r => paresDe(r).some(p => p.ctrl !== null));

  let soloReporte  = relevantes.filter(r => ladoUnico(r) === 'reporte');
  let soloTabulado = relevantes.filter(r => ladoUnico(r) === 'tabulado');

  // Por qué no se comparó nada, si no se comparó nada.
  let nada = null;
  if (rows.length === 0) nada = 'sinImportes';
  else if (enLosDos.length === 0) nada = 'sinCoincidencias';
  else if (relevantes.length === 0) nada = sinAsignar.length > 0 ? 'sinPares' : 'sinImportes';
  else if (!huboPar || (comparados.length === 0 && soloReporte.length + soloTabulado.length === 0)) nada = 'sinPares';

  // Sin nada comparado no hay faltantes que contar: con el archivo de otra empresa saldría toda la nómina.
  if (nada) { soloReporte = []; soloTabulado = []; }
  const solos = new Set([...soloReporte, ...soloTabulado]);

  /** El chip de la planilla y de la ficha. Es lo mismo que cuenta el semáforo. */
  const estadoDe = r => (solos.has(r) ? 'conDif' : estadoDeFila((pares.get(r) || conImporte(r)).map(p => p.ctrl)));

  const estados = new Map(relevantes.map(r => [r, estadoDe(r)]));
  const conDif = relevantes.filter(r => estados.get(r) === 'conDif');
  // En los dos archivos, con un importe que del otro lado está vacío. El concepto sin columna asignada no
  // entra: el motivo es otro y se dice una sola vez, no empleado por empleado.
  const sinPar = comunes.filter(r => pares.get(r).some(p => p.ctrl === null && !sinColumna.has(p.key)));

  return {
    total: rows.length,
    relevantes, comparados, conDif, soloReporte, soloTabulado, solos: [...solos], sinPar, sinAsignar, nada, ladoConocido,
    conImporteDistinto: conDif.filter(r => !solos.has(r)),
    sinComparar: relevantes.filter(r => estados.get(r) === 'sinComparar'),
    sinDiferencia: relevantes.filter(r => ['margen', 'centavo'].includes(estados.get(r))),
    incompleto: !nada && (sinPar.length > 0 || sinAsignar.length > 0),
    estadoDe,
    esSolo: r => solos.has(r),
    /** Lo que trae el empleado en el único archivo donde está. 0 si es un importe que no se pudo leer. */
    importeDeUnLado: r => (pares.get(r) || []).reduce((s, p) => s + Math.abs(p.tab ?? p.rep ?? 0), 0),
    /** Cuántos conceptos con importe tiene el empleado. */
    cuantosConceptos: r => (pares.get(r) || []).length,
    flags: coverageFlags({
      compared:   nada ? 0 : comparados.length + solos.size,
      uncompared: sinPar.length + sinAsignar.length,
    }),
  };
}

export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

/**
 * La cola del titular en los modos que generan el reporte desde el Tabulado: a cuántos empleados les falta un importe
 * que no se pudo leer. '' si a ninguno.
 */
export function avisoDeIlegibles(rows) {
  const n = rows.filter(r => r.ilegibles?.length).length;
  if (n === 0) return '';
  return ` ${n === 1 ? '1 legajo sale' : `${n} legajos salen`} con un importe vacío porque el del Tabulado no se puede leer.`;
}

/** ['a','b','c'] → 'a, b y c'; con más de tres nombra dos y cuenta el resto. */
function lista(nombres) {
  const v = nombres.length > 3 ? [...nombres.slice(0, 2), `${nombres.length - 2} más`] : nombres;
  return v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} y ${v.at(-1)}`;
}

/** "2 no están en el Reporte de Brutos · 1 no está en el Tabulado" */
export function textoFaltantes(m, nombreReporte) {
  return [
    m.soloTabulado.length ? `${plural(m.soloTabulado.length, 'no está', 'no están')} en el ${nombreReporte}` : '',
    m.soloReporte.length  ? `${plural(m.soloReporte.length, 'no está', 'no están')} en el Tabulado` : '',
  ].filter(Boolean).join(' · ');
}

/** "A_CTA_FUT_AUMEN sin comparar: falta asignar la columna del Tabulado" */
function motivoSinColumna(m, nombreReporte) {
  const n = m.sinAsignar.length;
  if (n === 0) return '';
  const donde = new Set(m.sinAsignar.map(c => c.en));
  const en = donde.size !== 1 ? ''
    : donde.has('reporte') ? ` del ${nombreReporte}` : donde.has('tabulado') ? ' del Tabulado' : ' de los dos archivos';
  return `${lista(m.sinAsignar.map(c => c.label))} sin comparar: falta asignar ${n === 1 ? 'la columna' : 'las columnas'}${en}`;
}

/** Lo que quedó sin comparar y por qué. */
export function textoSinComparar(m, nombreReporte) {
  return [
    m.sinPar.length ? `${m.sinPar.length} ${m.ladoConocido ? 'con un importe que en el otro archivo está vacío o no se puede leer' : 'con dato de un solo lado'}` : '',
    motivoSinColumna(m, nombreReporte),
  ].filter(Boolean).join(' · ');
}

/** Por qué no se pudo controlar nada y qué revisar. '' si algo se comparó. */
export function textoNada(m, { nombreReporte, conceptos }) {
  if (m.nada === 'sinCoincidencias') {
    return `Ningún empleado coincide entre el ${nombreReporte} y el Tabulado: revisá que sea el archivo correcto y la columna de legajo.`;
  }
  if (m.nada === 'sinPares') {
    return (m.ladoConocido
      ? 'Los empleados están en los dos archivos, pero no hay ningún importe para comparar: '
      : 'Ninguno se pudo comparar: ')
      + (m.sinAsignar.length ? `${motivoSinColumna(m, nombreReporte)}.` : `revisá el mapeo de columnas del ${nombreReporte} y del Tabulado.`);
  }
  if (m.nada === 'sinImportes') {
    return conceptos.length === 0
      ? 'Los conceptos de este control están declarados ausentes: no hubo nada para controlar.'
      : `Ningún empleado tiene importe en ${lista(conceptos)} en ninguno de los dos archivos: no hubo nada para controlar.`;
  }
  return '';
}

/**
 * La parte del `summary` que es igual en los tres controles: color, titular, conteos y nota.
 *
 * @param {object} m  lo que devolvió `medirCruce()`
 * @param {{nombreReporte:string, conceptos:string[], notaDif:string, notaOk:string}} textos
 *        `nombreReporte` sin artículo ('Reporte de Brutos'); `conceptos`, los que se controlan
 */
export function resumirCruce(m, { nombreReporte, conceptos, notaDif, notaOk }) {
  const faltantes   = textoFaltantes(m, nombreReporte);
  const sinComparar = m.nada ? '' : textoSinComparar(m, nombreReporte);
  const n = m.relevantes.length;

  let headline, contextNote;
  if (m.nada === 'sinPares') {
    headline = [`${plural(m.total, 'registro', 'registros')} · ninguno se pudo comparar`, motivoSinColumna(m, nombreReporte)]
      .filter(Boolean).join(' · ');
    contextNote = 'sin datos para comparar — revisá el mapeo de columnas de los dos archivos';
  } else if (m.nada) {
    headline = textoNada(m, { nombreReporte, conceptos });
    contextNote = m.nada === 'sinCoincidencias' ? 'sin empleados en común' : 'sin importes para comparar';
  } else {
    const distintos = m.conImporteDistinto.length;
    const limpio = m.conDif.length === 0 && !m.incompleto;
    headline = [
      plural(n, 'legajo', 'legajos'),
      limpio ? 'todos coinciden con el Tabulado' : '',
      m.conDif.length === 0 && m.incompleto ? 'ninguna diferencia en lo que se pudo comparar' : '',
      distintos ? `${distintos} con importe distinto` : '',
      faltantes, sinComparar,
    ].filter(Boolean).join(' · ') + (m.conDif.length === 0 && m.incompleto ? '.' : '');
    contextNote = [m.conDif.length > 0 ? notaDif : '', faltantes, sinComparar].filter(Boolean).join(' · ') || notaOk;
  }

  return {
    // `sinImportes` no es una falla del archivo: nadie cobró el concepto. Igual no es un aprobado.
    status: m.nada && m.nada !== 'sinImportes' ? 'error' : (m.nada || m.conDif.length > 0 || m.incompleto ? 'warning' : 'success'),
    ...m.flags,
    warnText: m.incompleto ? 'quedó algo sin comparar' : null,
    headline,
    contextNote,
    unit: 'legajo',
    unitsTotal:      n,
    unitsEvaluated:  m.comparados.length,
    unitsWithDiff:   m.conDif.length,
    unitsUncompared: m.sinComparar.length,
  };
}

/** Cómo quedó UN concepto en toda la corrida. */
export function estadoDeConcepto(rows, paresDe, fuera, key) {
  const { omitidos, sinAsignar } = fuera || SIN_FUERA;
  if (omitidos.includes(key)) return 'omitido';
  const pares = rows.map(r => paresDe(r).find(p => p.key === key));
  if (pares.some(p => p.ctrl !== null)) return 'comparado';
  const nadieLoTiene = !pares.some(hayImporte);
  return nadieLoTiene && !sinAsignar.some(c => c.key === key) ? 'sinImportes' : 'sinDatos';
}

export const TEXTO_CONCEPTO = {
  sinDatos:    'sin datos para comparar',
  sinImportes: 'sin importes en ninguno de los dos archivos',
  omitido:     'declarado ausente, no se controla',
};

export const SIN_LOS_SOLOS = 'sin los que están en un solo archivo';

/**
 * Cuánto difiere UN concepto entre los que se pudieron comparar: la misma cuenta que la "Diferencia comparada"
 * del puente. Los que lo traen de un lado solo se cuentan aparte: restar los totales de los dos archivos
 * compensa a uno que falta acá con otro que falta allá, y daba 0,00 con dos empleados mal.
 */
export function medirConcepto(m, paresDe, key) {
  const out = { dif: 0, conDif: 0, solos: 0, sinPar: 0 };
  for (const r of m.relevantes) {
    const p = paresDe(r).find(x => x.key === key);
    if (p.ctrl !== null) {
      out.dif += p.ctrl;
      if (isDiff(p.ctrl)) out.conDif++;
    } else if (hayImporte(p)) {
      out[m.esSolo(r) ? 'solos' : 'sinPar']++;
    }
  }
  return out;
}

/** La tarjeta de un concepto en el Detalle: su diferencia, o por qué no la hay. */
export function tileDeConcepto(label, estado, { dif, conDif, solos, sinPar }, m) {
  if (estado !== 'comparado') return { label, value: TEXTO_CONCEPTO[estado], ...(estado === 'sinDatos' ? { tone: 'error' } : {}) };
  // El verde es sólo para el concepto que se comparó entero y cerró: ni faltantes, ni dos diferencias que se compensan.
  const tone = conDif > 0 || isDiff(dif) ? 'error' : solos + sinPar > 0 ? 'warn' : m.nada ? undefined : 'ok';
  const sub = [
    conDif > 0 && !isDiff(dif) ? `${conDif} con diferencia, que se compensan` : '',
    solos > 0 ? SIN_LOS_SOLOS : '',
    sinPar > 0 ? 'sin los que tienen dato de un solo lado' : '',
  ].filter(Boolean).join(' · ');
  return { label: `Dif. ${label}`, value: formatAmount(dif), tone, sub: sub || undefined };
}

/**
 * La frase del veredicto con la diferencia de cada concepto que se cruzó. '' si no hay ningún importe distinto:
 * con faltantes solos, "diferencia de 0,00" se leería como que no pasa nada.
 *
 * @param {{label:string, estado:string, medida:{dif:number}}[]} conceptos
 */
export function textoDiferencia(m, conceptos, resta) {
  if (m.conImporteDistinto.length === 0) return '';
  const difs = conceptos.filter(c => c.estado === 'comparado')
    .map(c => `<strong>${formatAmount(c.medida.dif)}</strong> en ${c.label}`).join(' y ');
  return `Diferencia neta de ${difs} (${resta})${m.solos.length > 0 ? `, ${SIN_LOS_SOLOS}` : ''}.`;
}

/** Los renglones de la tarjeta para lo que no es un importe distinto. Sólo los que tienen casos. */
export function insightsDelCruce(m, nombreReporte) {
  return [
    { label: `empleados del Tabulado que no están en el ${nombreReporte}`, value: m.soloTabulado.length },
    { label: `empleados del ${nombreReporte} que no están en el Tabulado`, value: m.soloReporte.length },
    { label: m.ladoConocido ? 'empleados con un importe que en el otro archivo está vacío o no se puede leer' : 'empleados con dato de un solo lado', value: m.nada ? 0 : m.sinPar.length },
  ].filter(i => i.value > 0).map(i => ({ type: 'warning', ...i }));
}

/** "No está en el Reporte de Brutos": de qué lado falta el empleado. null si está en los dos. */
export function textoLado(row, nombreReporte) {
  const lado = ladoUnico(row);
  return lado === 'tabulado' ? `No está en el ${nombreReporte}` : lado === 'reporte' ? 'No está en el Tabulado' : null;
}

/** Los filtros de `Marcas ▾` para el que está en un solo archivo. Vacío si no hay ninguno. */
export function marcasDeFaltantes(rows, nombreReporte, filaDe = r => r) {
  return ['tabulado', 'reporte']
    .filter(lado => rows.some(r => ladoUnico(filaDe(r)) === lado))
    .map(lado => ({
      value: `solo_${lado}`,
      label: textoLado({ soloEn: lado }, nombreReporte),
      match: r => ladoUnico(filaDe(r)) === lado,
    }));
}

/** La columna de la planilla que dice de qué lado falta el empleado. Sale sólo si falta alguno. */
export function columnaDeFaltantes(rows, nombreReporte) {
  if (!rows.some(ladoUnico)) return [];
  return [{
    key: 'faltaEn', label: 'Falta en', sub: 'el archivo donde no está', band: 'Identificación',
    cell: r => { // texto fijo del control: no viene del archivo, no hay nada que escapar
      const lado = ladoUnico(r._row ?? r);
      return lado === 'tabulado' ? nombreReporte : lado === 'reporte' ? 'Tabulado' : '';
    },
  }];
}

/**
 * Suma a `resumen.unitKeys` los empleados que están en un solo archivo. Cuentan como diferencia y los cortes
 * que cruzan controles necesitan saber quiénes son, pero no tienen una diferencia en pesos: su importe se
 * informa aparte, en el puente (D-086).
 */
export function conClavesDeFaltantes(resumen, faltantes, { key, unitLabel = null }) {
  if (faltantes.length === 0) return resumen;
  const extra = resumenStats({
    unit: resumen.unit, rows: faltantes, key, unitLabel, notApplicable: RESUMEN_BLOCKS.filter(b => b !== 'keys'),
  }).unitKeys || [];
  return { ...resumen, unitKeys: [...(resumen.unitKeys || []), ...extra] };
}

/**
 * El puente del Resumen (D-086): los dos totales tal como están en cada archivo, la diferencia de lo que se
 * pudo comparar, y aparte lo que está de un solo lado. Cierra siempre así:
 *
 *   Total Tabulado − Total Reporte = Diferencia comparada + sólo en el Tabulado − sólo en el Reporte
 *
 * @param {{totalReporte:string, nombreReporte:string, contar?:[string,string]}} textos
 *        `contar`: cómo se llama lo que se cuenta, en singular y plural
 */
export function puenteDelCruce(rows, paresDe, fuera, { totalReporte, nombreReporte, contar = null }) {
  const omitido = new Set((fuera || SIN_FUERA).omitidos);
  let hay = false;
  let tab = 0, rep = 0, comparada = 0;
  const solo = { tab: { n: 0, amount: 0 }, rep: { n: 0, amount: 0 } };

  for (const r of rows) {
    for (const p of paresDe(r)) {
      if (omitido.has(p.key) || !(tieneValorReal(p.rep) || tieneValorReal(p.tab))) continue;
      hay = true;
      tab += p.tab ?? 0;
      rep += p.rep ?? 0;
      if (p.ctrl !== null) { comparada += p.ctrl; continue; }
      const lado = p.tab !== null ? solo.tab : solo.rep;
      lado.n++;
      lado.amount += p.tab ?? p.rep;
    }
  }
  if (!hay) return null;

  const losDos = solo.tab.n > 0 && solo.rep.n > 0;
  const bit = ({ n, amount }, donde) => (n === 0 ? null
    : `${n}${contar ? ` ${n === 1 ? contar[0] : contar[1]}` : ''} sólo en el ${donde}${losDos ? ` (${formatAmount(amount)})` : ''}`);
  const bits = [bit(solo.tab, 'Tabulado'), bit(solo.rep, nombreReporte)].filter(Boolean);

  return {
    steps: [
      { label: 'Total Tabulado', amount: tab, tone: 'ink' },
      { label: 'Diferencia comparada', amount: comparada, tone: 'error' },
      { label: totalReporte, amount: rep, tone: 'ink' },
    ],
    proportion: {
      parts: [
        { tone: 'neutral', amount: Math.abs(tab), label: 'Total Tabulado' },
        { tone: 'error',   amount: Math.abs(comparada), label: 'Diferencia comparada' },
      ],
    },
    uncompared: bits.length === 0 ? null : {
      label: `${bits.join(' y ')}, por`,
      amount: solo.tab.amount + solo.rep.amount,
    },
  };
}
