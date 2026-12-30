// tablero.js — Lo que muestra la solapa «Controles»: una línea por control y, adentro, una fila por caso (D-222).
//
// Es la forma de ver una corrida que viene de entrada. No decide quién tiene diferencia, ni recalcula nada: junta lo que cada
// control guardó, lo que estaba mal y también lo que estaba bien, para que quien liquida pueda comprobar qué se comparó. La
// respuesta de cada fila es la misma del modo revisión y de la planilla (js/controls/decisiones.js). Sin DOM.

import { prepararCasos } from '../ui/casosDelPaquete.js';
import { toNum, formatAmount } from '../utils/currency.js';
import { periodToLabel } from '../utils/dates.js';
import { columnasDe, contraMesAnterior } from './meta4Paquete.js';
import { columnasFiscal, esFiscal } from './meta4PaqueteFiscal.js';
import { claveDeCaso, nombreDeClave } from './decisiones.js';
import { difDeCaso, enCero } from './motivos.js';
import { fechasLlanas } from './enCriollo.js';
import { nominaDelControl } from './nomina.js';
import { leerRecibo, resumenDeRecibo, fraseDeRecibo } from './reciboNetos.js';

const pct = (v) => (v === null || v === undefined ? '' : `${v > 0 ? '+' : ''}${formatAmount(v)} %`);
/** El neto de cada mes, con el nombre del mes. Quien no cobró no tiene un neto de 0,00: no tiene. */
const NETO = (key, mes) => (results) => ({ key, label: results[mes] ? `Neto de ${periodToLabel(results[mes])}` : 'Neto del mes anterior', num: true, csv: f => (f[key] ? formatAmount(f[key]) : '') });
/** Cuánto varió el neto entero, que es lo que se lee en las dos columnas de al lado. El porcentaje que decide si se marca va en el resumen. */
const VARIACION = (results) => ({ key: 'variacion', label: contraMesAnterior('Variación', results), num: true,
  csv: f => (f.baja ? 'egreso' : pct(f.varPct)) });

/**
 * Qué columnas de cada control van en la fila: lo que debería ser, lo que está y la diferencia. `bandas`: la misma terna para
 * varios conceptos (jubilación, ley, obra social); en la fila va la suma y la cuenta se abre al tocar el legajo.
 * `junto`: las de la tabla con todos los renglones de un mismo legajo, si no son las de la fila (`juntarFilas`).
 * `porLegajo`: un legajo es una sola fila, con todos sus renglones adentro (`partes`), y se responde una vez (D-244).
 * `incompleto`: a cuál de los dos totales le falta lo que no se pudo leer (`results.totalSin`); si no se dice, al segundo.
 */
export const VER = {
  m4p_netos: { cols: [NETO('netoAnt', 'mesAnterior'), NETO('netoAct', 'period'), VARIACION], total: true },
  m4p_aportes: { bandas: ['jub', 'ley', 'os'].map(k => [`esp_${k}`, `real_${k}`, `dif_${k}`]), total: true },
  m4p_cargas_familia: { bandas: ['C', 'H'].map(k => [`esp${k}`, `comp${k}`, `dif${k}`]), total: true, incompleto: 0 },
  m4p_acreditacion: { cols: ['neto', 'acreditado', 'diferencia'], total: true },
  m4p_desglosada: { cols: ['netoLiquidado', 'netoDesglosada', 'diferencia'], total: true },
  m4p_aportes_sac: { cols: ['baseEsp', 'baseM4', 'dif'], total: true },
  m4p_sac: { cols: ['esperado', 'pagado', 'dif'], total: true },
  m4p_netos_imposibles: { cols: ['haberes', 'neto'], total: true },
  m4p_vacaciones: { cols: ['pag', 'des', 'saldo'] },
  m4p_contribuciones: { cols: ['esperado', 'liquidado', 'diferencia'] },
  m4p_ausentismo: { cols: ['cargado', 'liquidado', 'diferencia'] },
  m4p_planilla_novedades: { cols: ['planilla', 'cargado', 'diferencia'] },
  m4p_planilla_ausencias: { cols: ['planilla', 'cargado', 'diferencia'] },
  m4p_novedades: { cols: ['valor', 'liquidado'] },
  m4p_forzados: { cols: ['cargado', 'liquidado'] },
  m4p_siradig: { cols: ['arca', 'meta4', 'dif'] },
  m4p_ganancias: { cols: ['liquidado', 'tomado', 'dif'] },
  m4p_ganancias_impuesto: { cols: ['corresponde', 'sistema', 'dif'] },
  m4p_ganancias_variaciones: { cols: ['anterior', 'actual', 'variacion'], junto: ['anterior', 'actual', 'dif', 'variacion', 'promedio'], porLegajo: true },
  m4p_aumento_sin_retro: { cols: ['valorAnterior', 'valorNuevo', 'estimada'], junto: ['vigencia', 'valorAnterior', 'valorNuevo', 'estimada'] },
  m4p_concepto_falta: { cols: ['ultimo', 'faltaA'] },
  m4p_sobregiros: { cols: ['sobregiros', 'recuperos', 'saldo'] },
  m4p_bancarios: { cols: ['forma', 'banco', 'cbu'] },
  m4p_vencimientos: { cols: ['fecha'] },
  m4p_negativos: { cols: ['valor'] },
  // Con una sola sociedad, la columna diría lo mismo en todas las filas.
  m4p_parametros_vigencia: { cols: [(results) => ({ key: 'sociedad', label: 'Sociedad', csv: f => (results.sociedades?.length > 1 ? f.sociedad : '') }), 'afecta'] },
  // Lo que mira no es un importe: alcanza con decir qué pasó.
  m4p_dotacion: { cols: [] },
};

/** Las columnas de la planilla de un control del paquete. */
export const columnasDelPaquete = (results) => (esFiscal(results.controlId) ? columnasFiscal(results) : columnasDe(results));

/** Dónde va cada fila: lo que hay que responder, lo que dio bien y lo que no se pudo comprobar o es sólo un aviso. */
export const GRUPOS = { caso: 'Para resolver', bien: 'Dieron bien', aviso: 'Avisos' };

/**
 * Las filas de un control.
 *
 * @param {object} o
 * @param {string} o.controlId
 * @param {string} o.label
 * @param {object} o.results
 * @param {object} o.summary
 * @param {object[]} o.items  lo que el modo revisión tiene para este control (`colaDeRevision`): manda qué hay que responder
 * @returns {{ columnas: {label:string, num:boolean}[], filas: object[], P: object|null, dudosos: number, faltan: number }}
 *   cada fila: `{ n, grupo, quien, persona, datos, que, detalle, hacer, tipo, conceptos, celdas, claves, peso, fila, casos, cuenta, resumen }`.
 *   `partes`: sus renglones, en los controles que van por legajo (`VER.porLegajo`): la fila los junta y `claves` son las de todos.
 *   `datos`: convenio, categoría, cargo y antigüedad, lo que haya. `resumen`: en la Variación de netos, lo que devuelve `resumenDeRecibo`.
 *   `cuenta`: la de uno que dio bien, `{ columnas, filas }`, si el control la guarda aparte (`miradas`).
 *   `faltan`: cuántas dieron bien y el control no guardó una por una. `dudosos`: cuántas miró y sólo tienen un aviso, o no se pudieron comparar.
 */
export function filasDelControl({ controlId, label, results, summary, items }) {
  const respondibles = new Set(items.flatMap(i => i.claves));
  const { columnas, filas, P } = (Array.isArray(results?.filas) && VER[controlId] && delPaquete(controlId, results, respondibles))
    || deLosMotivos(results, summary, items);

  // Lo que el control marcó y no es una fila suya: un hallazgo general, o las diferencias que no dice de quién son.
  const cubiertas = new Set(filas.flatMap(x => x.claves));
  for (const i of items) {
    if (i.claves.every(k => cubiertas.has(k))) continue;
    const corto = i.aviso ? i.aviso.titulo : i.titulo;
    filas.push({ grupo: 'caso', quien: i.tipo === 'aparte' ? 'General' : i.quien || 'Todos', persona: '', que: corto, tipo: i.tipo === 'aparte' ? 'No es de un legajo' : corto,
      detalle: '', hacer: corto.length < i.titulo.length - 1 ? i.titulo : '', conceptos: [], celdas: columnas.map(() => ''), claves: i.claves, peso: 0, casos: [], ...(i.aviso ? { aviso: i.aviso } : {}) });
  }
  filas.forEach((x, n) => { x.n = n; });
  const de = (grupo) => new Set(filas.filter(x => x.grupo === grupo && (grupo !== 'aviso' || x.fila?.f.legajo || P?.esParametros)).map(x => `${x.quien}|${x.fila?.f.sociedad ?? ''}`));
  const marcados = de('caso'), bien = new Set([...de('bien')].filter(q => !marcados.has(q))), conAviso = [...de('aviso')].filter(q => !bien.has(q) && !marcados.has(q)).length;
  const sinDif = summary.unitsTotal == null || !filas.every(x => x.grupo !== 'caso' || x.quien) ? 0 : summary.unitsTotal - (summary.unitsWithDiff || 0);
  // El que sólo tiene un aviso, o no se pudo comparar, no se cuenta como que dio bien: ya está en la lista, en su pestaña.
  const resto = Math.max(0, sinDif - bien.size), dudosos = Math.min(resto, conAviso);
  return { columnas, filas, P, dudosos, faltan: resto - dudosos };
}

/** La cuenta que guardó un control, lista para dibujar. La columna que no trae nada para este legajo no va. */
export function cuentaMirada(renglones, columnas) {
  const cuenta = renglones.map(xs => xs.map(v => (typeof v === 'number' ? formatAmount(v) : fechasLlanas(v))));
  const van = columnas.map((_, i) => i).filter(i => cuenta.some(xs => xs[i]));
  return { columnas: van.map(i => columnas[i]), filas: cuenta.map(xs => van.map(i => xs[i])) };
}

/**
 * Varios renglones de un mismo legajo en una sola tabla: uno por concepto, y lo que dicen todos, dicho una vez (D-238).
 * @param {string} controlId
 * @param {{ columnas: {label:string, num:boolean}[], P: object|null }} datos  lo que devolvió `filasDelControl`
 * @param {object[]} xs  las filas del legajo
 * @param {object} [o]
 * @param {string[]} [o.causas]  las del legajo entero: van arriba, y no una por renglón
 * @param {string} [o.period]  el mes controlado
 * @param {object} [o.detalle]  `results.detalle` de ese legajo: suma los renglones que no se marcaron y pone el mes en los títulos
 * @returns {{ comun: string[], columnas: {label:string, num:boolean}[], filas: { bien:boolean, celdas:string[] }[] }}
 */
export function juntarFilas(controlId, { columnas, P }, xs, { causas, detalle, period } = {}) {
  const suyos = new Set(xs.flatMap(x => x.conceptos)), otros = (detalle?.renglones || []).filter(r => !suyos.has(r.renglon) && (r.anterior || r.actual)).map(f => ({ grupo: 'bien', conceptos: [f.renglon], fila: { f } }));
  const mes = detalle?.renglones.every(r => r.mesRef === detalle.mesRef) ? { anterior: periodToLabel(detalle.mesRef), actual: periodToLabel(period), variacion: 'Variación' } : {};
  const dice = (x) => [x.que, x.detalle].filter(Boolean).join('. '), igual = (f) => xs.every(x => f(x) === f(xs[0]));
  const propias = P && VER[controlId]?.junto?.map(k => P.cols.find(c => c.key === k)).filter(Boolean);
  const cols = [
    { label: controlId === 'm4p_ganancias_variaciones' ? 'Renglón de Ganancias' : 'Concepto', num: false, de: x => x.conceptos.join(', ') },
    ...(igual(dice) || causas ? [] : [{ label: 'Qué pasó', num: false, de: dice }]),
    ...(propias?.length ? propias.map(c => ({ label: mes[c.key] || (c.key === 'promedio' ? 'Promedio de los meses anteriores' : c.label), num: !!c.num, de: x => { const t = P.texto(c, x.fila.f); return t === '—' ? '' : t; } }))
      : columnas.map((c, i) => ({ ...c, de: x => x.celdas[i] }))),
  ].filter(c => xs.some(c.de));
  return { comun: [...(causas || (igual(dice) ? [dice(xs[0])] : [])), !causas && igual(x => x.hacer) && xs[0].hacer].filter(Boolean), columnas: cols.map(({ label, num }) => ({ label, num })),
    filas: [...xs, ...otros].map(x => ({ bien: x.grupo === 'bien', celdas: cols.map(c => c.de(x)) })) };
}

/** `null` si es una corrida vieja que no guardó lo que hace falta: entonces sale lo que diga el modo revisión. */
function delPaquete(...args) {
  try { return leerPaquete(...args); } catch { return null; }
}

function leerPaquete(controlId, results, respondibles) {
  const cols = columnasDelPaquete(results), por = new Map(cols.map(c => [c.key, c]));
  // Las que el control miró y dieron bien van aparte en el resultado: no son parte de su planilla.
  const P = prepararCasos({ ...results, filas: [...results.filas.filter(f => !f.general), ...(results.miradas || [])] }, cols, respondibles);
  const { cols: claves = [], bandas } = VER[controlId];
  const propias = claves.map(k => (typeof k === 'string' ? por.get(k) : k(results))).filter(Boolean);
  const texto = (c, f) => { const t = P.texto(c, f); return t === '—' ? '' : t; };
  const enBandas = bandas?.map(ks => ks.map(k => por.get(k)));
  const sumar = (f, i) => {
    const conDif = enBandas.filter(b => Math.abs(toNum(texto(b[2], f)) || 0) > 0);
    const vs = (f.alerta && conDif.length ? conDif : enBandas).map(b => toNum(texto(b[i], f))).filter(v => v !== null);
    return vs.length ? formatAmount(vs.reduce((s, v) => s + v, 0)) : '';
  };
  const columnas = enBandas ? enBandas[0].map(c => ({ label: c.label, num: true })) : propias.map(c => ({ label: c.label, num: !!c.num }));
  const deNetos = controlId === 'm4p_netos';

  const filas = P.filas.map(x => {
    const { f } = x, recibo = deNetos && !f.dice ? leerRecibo(f, results) : null;
    const bien = !x.marcada && !f.aviso && !f.sinComparar && !f.sinComprobar;
    // Lo que es de todos y no de un legajo se responde una vez, con el hallazgo general que va abajo: acá queda como aviso.
    const deTodos = x.marcada && !x.claves.length && !f.legajo && results.fueraDeLegajo?.length;
    const fila = { grupo: x.marcada && !deTodos ? 'caso' : bien ? 'bien' : 'aviso', quien: x.quien, persona: x.persona, datos: x.datos,
      conceptos: x.conceptos, claves: x.claves, peso: x.peso, fila: x,
      celdas: enBandas ? [0, 1, 2].map(i => sumar(f, i)) : propias.map(c => texto(c, f)),
      que: x.que, tipo: x.categoria, detalle: x.propio.join('. '), hacer: x.hacer };
    // Sin una diferencia que ordene, manda el importe de la última columna.
    const ultima = columnas[columnas.length - 1];
    if (!fila.peso && ultima?.num && ultima.label !== 'Diferencia' && !deNetos) fila.peso = Math.abs(toNum(fila.celdas[columnas.length - 1]) || 0);
    // El porcentaje ya tiene su columna: en la fila van sólo las causas que propone el control, que están enteras en su texto.
    const causa = controlId === 'm4p_ganancias_variaciones' && fila.grupo === 'caso' && /Puede ser porque (.+?)\.?(?: Confirmalo en el recibo\.)?$/.exec(f.obs || '')?.[1];
    if (causa) Object.assign(fila, { que: '', detalle: `Causa posible: ${causa}`, hacer: results.detalle ? '' : 'Confirmala en el recibo.', causa });
    if (recibo) {
      const resumen = resumenDeRecibo(f, recibo), dif = recibo.neto.dif;
      Object.assign(fila, { que: '', tipo: f.baja ? 'Egreso' : !f.netoAnt ? 'Sin neto el mes anterior' : dif > 0 ? 'Cobró más' : dif < 0 ? 'Cobró menos' : 'Cobró lo mismo', hacer: '',
        detalle: f.baja ? 'Egreso con liquidación final' : fraseDeRecibo(f, recibo), conceptos: [...new Set(resumen.causas.flatMap(c => c.conceptos.map(x => x.nombre || c.nombre)))],
        ...(f.baja ? {} : { resumen, dif }), peso: f.varPct === null || f.varPct === undefined ? (f.baja ? 0 : Infinity) : Math.abs(f.varPct) });
    } else if (bien) {
      const dif = ultima?.label === 'Diferencia' ? toNum(fila.celdas[columnas.length - 1]) : null;
      const dio = f.aceptado ? 'Aceptado' : dif === null ? 'Dio bien' : enCero(dif) ? 'Sin diferencia' : 'Dentro de la tolerancia';
      Object.assign(fila, { que: '', tipo: dio, detalle: f.dice ? fechasLlanas(f.dice) : fila.detalle || dio });
      if (f.cuenta?.length) {
        fila.cuenta = cuentaMirada(f.cuenta, results.columnasMiradas);
      }
    }
    return fila;
  });
  return VER[controlId].porLegajo ? unaPorLegajo(filas, P, results) : { columnas, filas, P };
}

/**
 * Las causas que propone «Ganancias: contra los meses anteriores», de la que más explica a la que menos: la primera de un legajo es
 * la categoría de su problema. Que haya dos liquidaciones, o que se movió el bruto, no dice por qué: va después de lo concreto.
 */
const CAUSAS = [[/baja$/, 'Mes de la baja'], [/^ingresó/, 'Ingresó hace poco'], [/^cambió el concepto/, 'Cambió un concepto'], [/cargas de familia/, 'Cambiaron las cargas de familia'], [/F\.572/, 'Cambió el F.572'],
  [/aguinaldo/, 'Aguinaldo'], [/SAC presunto/, 'Cambió el SAC presunto'], [/tabla de ARCA/, 'Cambió la tabla de ARCA'], [/^este mes suma/, 'Distinta cantidad de liquidaciones'], [/imputado/, 'Algo imputado a otro mes'], [/^el bruto cambió/, 'Cambió el bruto']];
const lugarDe = (causa) => { const n = CAUSAS.findIndex(([re]) => re.test(causa)); return n < 0 ? CAUSAS.length : n; };
export const SIN_CAUSA = 'Sin causa a la vista';
const RETENIDO = 'Impuesto retenido';

/** Una fila por legajo, con lo que se le retuvo en los dos meses: es lo que llega al recibo. Un renglón sin causa no se tapa con la de otro. */
function unaPorLegajo(filas, P, results) {
  const columnas = ['Retenido el último mes con dato', 'Retenido este mes', 'Diferencia'].map(label => ({ label, num: true }));
  const conRetenido = (x, partes) => {
    const { f } = x.fila, dos = f.cuenta?.find(c => c[0] === RETENIDO);
    const r = dos ? { anterior: dos[1], actual: dos[3] } : results.detalle?.[f.legajo]?.renglones.find(y => y.renglon === RETENIDO) || partes.map(y => y.fila.f).find(y => y.renglon === RETENIDO);
    const dif = r ? Math.round((r.actual - r.anterior) * 100) / 100 : null;
    return { ...x, celdas: r ? [formatAmount(r.anterior), formatAmount(r.actual), `${dif > 0 ? '+' : ''}${formatAmount(dif)}`] : ['', '', ''], dif, peso: Math.abs(dif ?? 0) };
  };
  const por = new Map();
  for (const x of filas) if (x.grupo === 'caso') por.set(x.quien, [...(por.get(x.quien) || []), x]);
  const casos = [...por.values()].map(xs => {
    const partes = xs.sort((a, b) => a.fila.i - b.fila.i), sueltas = partes.filter(x => !x.causa).flatMap(x => x.conceptos), sin = sueltas.length;
    // El concepto de un aporte no es una causa: el aporte subió porque subió el bruto. Queda sólo si no hay otra.
    const todas = partes.flatMap(x => (x.causa?.split('; o porque ') || []).map(t => ({ t, menor: /^cambió el concepto/.test(t) && x.fila.f.renglon !== 'Bruto gravado' })));
    const propias = todas.some(y => !y.menor) ? todas.filter(y => !y.menor) : todas;
    const causas = [...new Set(propias.map(y => y.t))].sort((a, b) => lugarDe(a) - lugarDe(b)), [causa] = causas;
    return conRetenido({ ...partes[0], partes, conceptos: partes.flatMap(x => x.conceptos), claves: [...new Set(partes.flatMap(x => x.claves))], hacer: '', causa: undefined,
      causas: [...causas.map((t, i) => `${i ? 'También puede ser porque' : 'Causa posible:'} ${t}`), ...(sin ? [`${SIN_CAUSA}: ${sueltas.join(', ')}`] : [])],
      que: causa ? '' : SIN_CAUSA, detalle: causa ? [`Causa posible: ${causa}`, sin && `${sin} ${sin === 1 ? 'renglón' : 'renglones'} sin causa a la vista`].filter(Boolean).join(' · ') : '',
      tipo: sin ? SIN_CAUSA : CAUSAS[lugarDe(causa)]?.[1] || 'Otra causa' }, partes);
  });
  return { columnas, filas: [...casos, ...filas.filter(x => x.grupo !== 'caso').map(x => conRetenido(x, []))].sort((a, b) => b.peso - a.peso), P };
}

/** Los controles que no son del paquete: cada caso de los motivos es una fila; los que dieron bien, los que quedan de la nómina. */
function deLosMotivos(results, summary, items) {
  const lados = items.find(i => i.lados)?.lados || {}, A = lados.a || 'un archivo', B = lados.b || 'el otro';
  const conImportes = items.some(i => i.casos.some(c => typeof c.a === 'number' || typeof c.b === 'number'));
  const May = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const columnas = conImportes ? [{ label: May(B), num: true }, { label: May(A), num: true }, { label: 'Diferencia', num: true }] : [];
  const monto = (v) => (typeof v === 'number' ? formatAmount(v) : '');
  const queDice = (c) => (c.caso ? May(c.caso) : enCero(c.a) && !enCero(c.b) ? `No está en ${A}` : enCero(c.b) && !enCero(c.a) ? `No está en ${B}` : 'Los importes no coinciden');
  const filas = items.flatMap(i => {
    if (i.tipo === 'legajo') {
      return [{ grupo: 'caso', quien: i.quien, persona: '', que: 'Tiene diferencias', tipo: 'Tiene diferencias', detalle: 'La cuenta está en la planilla completa.', hacer: '', conceptos: [],
        celdas: columnas.map(() => ''), claves: i.claves, peso: 0, casos: [] }];
    }
    return i.casos.map(c => {
      const dif = difDeCaso(c), que = queDice(c);
      return { grupo: 'caso', quien: c.id || nombreDeClave(c.key), persona: c.nombre && c.nombre !== c.id ? c.nombre : '', que, tipo: que, detalle: c.detalle && c.detalle !== que ? c.detalle : '',
        hacer: i.pista || '', conceptos: c.concepto ? [c.concepto] : [], celdas: conImportes ? [monto(c.b), monto(c.a), monto(dif)] : [], claves: [claveDeCaso(c)], peso: Math.abs(dif ?? 0), casos: [c] };
    });
  }).sort((a, b) => b.peso - a.peso);
  const marcados = new Set(items.flatMap(i => i.casos.map(c => c.key).concat(i.tipo === 'legajo' ? i.claves : [])));
  const nomina = summary.unitsTotal > 0 && !items.some(i => i.tipo === 'control') ? nominaDelControl(results, summary, [...marcados]) || [] : [];
  const nombres = new Map([results?.rows, results?.filas, results?.empleados].find(Array.isArray)?.map(r => [String(r.legajo ?? ''), r.nombre || '']) || []);
  const bien = nomina.filter(k => !marcados.has(k)).map(k => ({ grupo: 'bien', quien: nombreDeClave(k), persona: nombres.get(k) || '', que: '', tipo: 'Dio bien', detalle: 'Dio bien', hacer: '', conceptos: [],
    celdas: columnas.map(() => ''), claves: [], peso: 0, casos: [] }));
  return { columnas, filas: [...filas, ...bien], P: null };
}

/** Las filas de un legajo en un control, con la clave del cliente (D-038). Con empresa en los dos lados, tiene que ser la misma. */
export function filasDelLegajo(filas, { quien, sociedad }, claveDe) {
  const partir = (s) => { const [n, ...resto] = String(s).split(' · '); return [claveDe(n), resto.join(' · ')]; };
  const [n, empresa] = partir(quien);
  return filas.filter(x => {
    if (x.aviso) return false;
    const [m, otra] = partir(x.quien), suSociedad = x.fila?.f.sociedad;
    return m === n && (!empresa || !otra || empresa === otra) && (!sociedad || !suSociedad || sociedad === suSociedad);
  });
}

const minuscula = (s) => (/^.[a-záéíóúñ ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * Un control en una línea: a cuántos marcó o cuántos dieron bien y, si encontró algo que no es de un legajo, qué es (D-233).
 * Nunca «1 aviso» a secas: quien liquida necesita saber cuál. Con más de dos, van los dos primeros y cuántos quedan.
 * @param {object} summary
 * @param {{one:string, many:string}} unidad
 * @param {string[]} avisos  los títulos de lo que no es de un legajo
 * @param {number} [dudosos]  cuántos quedaron con un aviso o sin poder comparar
 */
export function lineaDelControl(summary, unidad, avisos = [], dudosos = 0) {
  const total = summary.unitsTotal || 0, n = summary.unitsWithDiff || 0, bien = Math.max(0, total - n - dudosos);
  const ent = (x) => x.toLocaleString('es-AR'), de = (x) => `${ent(x)} ${x === 1 ? unidad.one : unidad.many}`;
  const partes = [n ? `${ent(n)} de ${de(total)}` : bien ? `${de(bien)} bien` : '',
    dudosos && `${n || bien ? ent(dudosos) : de(dudosos)} sin comparar o con aviso`, ...avisos.slice(0, 2).map(minuscula),
    avisos.length > 2 && `${ent(avisos.length - 2)} más`].filter(Boolean);
  return partes.length ? partes[0].charAt(0).toUpperCase() + partes.join(' · ').slice(1) : '';
}

/**
 * Los dos totales que comparó un control en pesos, para comprobarlo contra la liquidación, y su diferencia si el control mira
 * eso. `null` si no guardó a todos los que miró: un total de una parte se lee igual que uno entero.
 */
export function totalesDelControl(controlId, results, summary, columnas, filas) {
  if (!VER[controlId]?.total || !(summary.unitsTotal > 0)) return null;
  const suyas = filas.filter(x => x.fila && x.quien);
  if (new Set(suyas.map(x => x.quien)).size < summary.unitsTotal) return null;
  // En bandas, la fila marcada muestra sólo lo que difiere: el total sale de la cuenta entera.
  const cols = new Map(columnasDelPaquete(results).map(c => [c.key, c])), { bandas, cols: claves, incompleto = 1 } = VER[controlId];
  const totales = [0, 1].map(i => ({ label: `${columnas[i].label}, total${i === incompleto && results.totalSin ? ` ${results.totalSin}` : ''}`,
    valor: suyas.reduce((s, x) => s + (bandas ? bandas.map(b => b[i]) : [claves[i]].map(k => (typeof k === 'string' ? k : k(results).key))).reduce((t, k) => t + (toNum(cols.get(k).csv(x.fila.f)) ?? 0), 0), 0) }));
  const valor = totales[1].valor - totales[0].valor;
  return columnas[2] ? [...totales, { label: columnas[2].label, valor, ...(controlId === 'm4p_netos' && totales[0].valor ? { pct: pct(valor / totales[0].valor * 100) } : {}) }] : totales;
}

const llano = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const numeroDe = (s) => { const m = /\d+/.exec(String(s ?? '')); return m ? Number(m[0]) : null; };

export const ORDENES = { dif: 'Mayor diferencia', legajo: 'Legajo', que: 'Qué pasó', concepto: 'Concepto' };

/**
 * Las filas que coinciden con lo elegido, en su orden. `desde` y `hasta` son números de legajo, los dos incluidos.
 * Buscar un legajo exacto trae ése y no los que lo contienen.
 */
export function elegirFilas(filas, { busca = '', tipo = '', concepto = '', desde = '', hasta = '', orden = 'dif', alReves = false } = {}) {
  const q = llano(busca), exacto = q && filas.some(x => llano(x.quien) === q);
  const min = numeroDe(desde), max = numeroDe(hasta);
  const xs = filas.filter(x => {
    if (tipo && x.tipo !== tipo) return false;
    if (concepto && !x.conceptos.includes(concepto)) return false;
    if (q && !(exacto ? llano(x.quien) === q : llano(x.quien).includes(q) || q.split(/\s+/).every(p => llano(x.persona).includes(p)))) return false;
    if (min === null && max === null) return true;
    const n = numeroDe(x.quien);
    return n !== null && (min === null || n >= min) && (max === null || n <= max);
  });
  const por = (f) => (a, b) => f(a).localeCompare(f(b), 'es', { numeric: true, sensitivity: 'base' });
  const cmp = { dif: (a, b) => b.peso - a.peso, legajo: por(x => x.quien), que: por(x => x.tipo), concepto: por(x => x.conceptos[0] || '\uffff') }[orden];
  xs.sort((a, b) => (alReves ? -1 : 1) * cmp(a, b) || a.n - b.n);
  return xs;
}

/** Lo que se respondió en cada fila: la opción, `'varias'` si sus diferencias tienen respuestas distintas, o `''` si falta alguna. */
export function respuestasDeFilas(decisiones, controlId, filas) {
  const por = new Map((decisiones || []).filter(d => d.controlId === controlId).flatMap(d => d.claves.map(k => [k, d.opcion])));
  return new Map(filas.filter(x => x.claves.length).map(x => {
    const ops = new Set(x.claves.map(k => por.get(k) ?? ''));
    return [x.n, ops.has('') ? '' : ops.size === 1 ? [...ops][0] : 'varias'];
  }));
}
/** Lo que se dejó para después sigue faltando. */
export const estaResuelta = (respuesta) => !!respuesta && respuesta !== 'despues';
