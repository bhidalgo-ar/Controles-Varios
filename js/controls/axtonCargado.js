// axtonCargado.js — Lo cargado y lo contabilizado en Axton contra lo liquidado (D-225)
//
// Tres controles del paquete que con Meta4 leen tablas que Axton no tiene. Con Axton salen de sus reportes:
//   · Novedades cargadas contra liquidadas: la Consulta de novedades.
//   · Valores forzados y permanentes: el Reporte de Conceptos (lo que queda fijo en el legajo).
//   · Contabilidad desglosada: el Asiento de Sueldos con el detalle por concepto.
//
// En Axton la novedad se liquida con su mismo número de concepto, así que no hace falta la fórmula para saber dónde buscarla.
// Lo que sí pasa es que algunos conceptos calculan la cantidad en vez de tomar la cargada (el descuento por puntualidad, un
// grossing up): si no coincide en ningún legajo no es un error de cada uno, es un aviso por concepto. El mismo criterio que
// «Valores forzados y permanentes» con Meta4 (Guille, 24/12/2026).
//
// Verificado con archivos reales de cuatro clientes: ver specs/importador-paquete-axton.md.

import { legajosDeFilas } from './consolidate.js';
import { formatAmount as fmtNum } from '../utils/currency.js';

/** Dos importes o dos cantidades que tienen que ser iguales. */
const TOL_IGUAL = 0.01;
/** Debe contra haber de todo el asiento: lo mismo que se tolera con Meta4 (TOL_BALANCE). */
const TOL_BALANCE = 1;
/** Con cuántos legajos se puede decir que Axton calcula el concepto y no toma lo cargado: con uno o dos no dice nada. */
const MIN_LEGAJOS_CALCULADO = 3;
/** Los conceptos virtuales de Axton guardan un valor para otra cuenta (el dólar, un acuerdo): nunca salen en un recibo. */
const VIRTUAL = /^800\d{3}$/;
const MAX_LEGAJOS_AVISO = 40;

const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const exacto = (v) => Math.round(v * 1e6) / 1e6 || 0;
const igual = (a, b) => Math.abs(exacto(Math.abs(a) - Math.abs(b))) <= TOL_IGUAL;
const porLegajo = (a, b) => String(a.leg).localeCompare(String(b.leg), 'es', { numeric: true }) || Number(a.codigo) - Number(b.codigo);
const cant = (v) => v.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** Lo liquidado en el mes: por legajo y concepto, cada recibo por separado. `columnas`: qué conceptos se ven, si el reporte deja alguno afuera. */
function liquidadoDelMes(p) {
  const recibos = new Map();       // 'legajo|código' → [{ cantidad, importe }]
  const nombres = new Map();
  for (const r of p.tablas.axton_liquidado || []) {
    const k = `${p.keyFn(r.legajo)}|${r.codigo}`;
    if (!nombres.has(r.codigo)) nombres.set(r.codigo, r.nombre);
    if (!r.cantidad && !r.importe) continue;
    if (!recibos.has(k)) recibos.set(k, []);
    recibos.get(k).push(r);
  }
  const conPaga = new Set((p.tablas.recibos || []).map(r => p.keyFn(r.legajo)));
  const columnas = p.tablas.axton_columnas ? new Set(p.tablas.axton_columnas.map(c => c.codigo)) : null;
  return { recibos, nombres, conPaga, seVe: (codigo) => !columnas || columnas.has(codigo) };
}

/** Lo cargado es una cantidad (horas, días) o un importe. Con los dos manda el importe, que es lo que se paga. */
const medida = (x) => (x.importe ? { valor: x.importe, en: 'importe' } : { valor: x.cantidad ?? 0, en: 'cantidad' });

/** Alcanza con que lo tenga un recibo o la suma del mes. Hay conceptos en pesos que se cargan en la cantidad. `null` = el reporte no trae la cantidad. */
function coincide(x, recs) {
  const { valor, en } = medida(x);
  const suma = (k) => recs.reduce((t, r) => t + (r[k] || 0), 0);
  if (en === 'importe') return recs.some(r => igual(valor, r.importe || 0)) || igual(valor, suma('importe')) || igual(valor * (x.cantidad || 1), suma('importe'));
  if (recs.every(r => r.cantidad === null)) return recs.some(r => igual(valor, r.importe || 0)) || null;
  return recs.some(r => igual(valor, r.cantidad || 0)) || igual(valor, suma('cantidad')) || igual(valor, suma('importe'));
}
function comoSeLiquido(recs) {
  const conCantidad = recs.some(r => r.cantidad !== null);
  const c = recs.reduce((t, r) => t + (r.cantidad || 0), 0), i = recs.reduce((t, r) => t + (r.importe || 0), 0);
  return [conCantidad ? `cantidad ${cant(exacto(c))}` : '', `importe ${fmtNum(exacto(i))}`].filter(Boolean).join(', ');
}
const comoSeCargo = (x) => { const { valor, en } = medida(x); return en === 'importe' ? `un importe de ${fmtNum(valor)}` : `una cantidad de ${cant(valor)}`; };

/** Los que no coinciden de un concepto que no coincide en ninguno pasan a un aviso del concepto. Devuelve cuántos conceptos. */
function avisarLosCalculados(filas, clave, distintos, coinciden, avisoDe) {
  const calculados = [...distintos].filter(([cod, fs]) => !coinciden.has(cod) && new Set(fs.map(f => f.legajo)).size >= MIN_LEGAJOS_CALCULADO);
  for (const [, fs] of calculados) {
    for (const f of fs) Object.assign(f, { alerta: false, sugerencia: null, caso: undefined, obs: 'Distinto de lo cargado, como en todos los legajos: ver el aviso de este concepto.' });
    filas.push({ legajo: '', quien: `Concepto ${fs[0][clave]}`, [clave]: fs[0][clave], liquidado: 'distinto de lo cargado en todos', alerta: false, aviso: true, sugerencia: null,
      ...avisoDe(new Set(fs.map(f => f.legajo)).size) });
  }
  return calculados.length;
}
const YA_VISTO = 'Axton lo calcula con otros datos, así que lo cargado puede no ser lo que se paga: confirmalo con un legajo. Cada uno está en la lista, con lo cargado y lo liquidado.';

/**
 * Cada novedad cargada para el mes tiene que estar en un recibo del legajo, con su mismo concepto y la misma cantidad o el
 * mismo importe.
 */
export function calcularNovedadesAxton(p, period, notasBase = []) {
  const { recibos, nombres, conPaga, seVe } = liquidadoDelMes(p);
  const nov = new Map(), sinPaga = new Map(), virtuales = new Set();
  for (const r of p.tablas.axton_novedades || []) {
    const leg = p.keyFn(r.legajo);
    if (VIRTUAL.test(r.codigo)) { virtuales.add(`${r.codigo} ${r.concepto}`); continue; }
    if (!r.cantidad && !r.importe && !r.ilegible) continue;       // cargada en cero: no hay nada que liquidar
    if (!conPaga.has(leg)) { if (!sinPaga.has(leg)) sinPaga.set(leg, new Set()); sinPaga.get(leg).add(`${r.codigo} ${r.concepto}`.trim()); continue; }
    const k = `${leg}|${r.codigo}`;
    if (!nov.has(k)) nov.set(k, { leg, codigo: r.codigo, nombre: `${r.codigo} ${r.concepto || nombres.get(r.codigo) || ''}`.trim(), cantidad: null, importe: null, ilegible: false, sinProcesar: 0, n: 0 });
    const x = nov.get(k);
    if (r.cantidad !== null) x.cantidad = (x.cantidad || 0) + r.cantidad;
    if (r.importe !== null) x.importe = (x.importe || 0) + r.importe;
    x.ilegible ||= r.ilegible; x.n++; x.sinProcesar += r.procesada === false ? 1 : 0;
  }
  const filas = [], distintos = new Map(), coinciden = new Set();
  let sinLiquidar = 0, sinCantidad = 0;
  for (const x of [...nov.values()].sort(porLegajo)) {
    const recs = recibos.get(`${x.leg}|${x.codigo}`) || [], sinProcesar = x.sinProcesar === x.n;
    const fila = { legajo: x.leg, novedad: x.nombre, valor: medida(x).valor, liquidado: recs.length ? comoSeLiquido(recs) : '', alerta: false, sugerencia: null, obs: '' };
    filas.push(fila);
    if (x.ilegible) { Object.assign(fila, { valor: null, alerta: true, caso: 'novedad con un valor ilegible', obs: `Novedad ${x.nombre} con la cantidad o el importe ilegible: no se pudo comparar.` }); continue; }
    if (!recs.length && !seVe(x.codigo)) {
      Object.assign(fila, { sinComparar: true, obs: `El Tabulado no trae la columna de ${x.nombre}, así que no se sabe si se liquidó. Se resuelve con el Totales de Concepto del mes.` });
      continue;
    }
    if (!recs.length) {
      sinLiquidar++;
      Object.assign(fila, { alerta: true, sugerencia: 'real', obs: `Novedad ${x.nombre} cargada y no liquidada: el concepto no está en ningún recibo del legajo en el mes.${sinProcesar ? ' Axton la tiene como no procesada.' : ''}` });
      continue;
    }
    const da = coincide(x, recs);
    if (da) coinciden.add(x.codigo);
    else if (da === null) sinCantidad++;
    else {
      Object.assign(fila, { alerta: true, caso: 'novedad liquidada con otro valor', obs: `Novedad ${x.nombre} cargada con ${comoSeCargo(x)} y liquidada con otro valor: ${fila.liquidado}.` });
      distintos.set(x.codigo, [...(distintos.get(x.codigo) || []), fila]);
    }
  }
  const calculados = avisarLosCalculados(filas, 'novedad', distintos, coinciden,
    (n) => ({ valor: null, obs: `La novedad está cargada en ${n} legajos y en ninguno se liquidó con el valor cargado. ${YA_VISTO}` }));
  for (const [leg, ids] of [...sinPaga].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'es', { numeric: true }))) {
    filas.push({ legajo: leg, novedad: [...ids].join(', '), cuales: [...ids], valor: null, liquidado: '', alerta: true, sugerencia: null, obs: 'Novedad cargada para el mes a un legajo sin ninguna paga en el mes.' });
  }
  const marcadas = filas.filter(f => f.alerta), otroValor = marcadas.filter(f => f.caso === 'novedad liquidada con otro valor').length;
  const evaluados = new Set(filas.filter(f => f.legajo).map(f => f.legajo));
  const notas = [...notasBase,
    `${plural(nov.size, 'novedad cargada', 'novedades cargadas')} (legajo y concepto): ${sinLiquidar} sin liquidar y ${otroValor} con otro valor. ${plural(sinPaga.size, 'legajo', 'legajos')} con novedad y sin paga.`,
    'Cada novedad se busca en los recibos del mes con su mismo número de concepto. Alcanza con que lo cargado esté en un recibo o en la suma del mes.'];
  if (sinCantidad) notas.push(`${plural(sinCantidad, 'novedad', 'novedades')} en cantidad: el Tabulado del mes trae sólo importes, así que se comprueba que se liquidó y no por cuánto.`);
  if (virtuales.size) notas.push(`Conceptos virtuales, que no salen en el recibo y no se miran: ${[...virtuales].join(', ')}.`);
  return {
    controlId: 'm4p_novedades', period, filas, notas, parametrosCliente: [],
    fueraDeLegajo: calculados ? [`${plural(calculados, 'concepto', 'conceptos')} con novedades que no se liquidaron en ningún legajo con el valor cargado`] : [],
    fichas: [
      { label: 'Novedades evaluadas', value: nov.size, sub: 'legajo y concepto' },
      { label: 'Sin liquidar', value: sinLiquidar, tone: sinLiquidar ? 'warn' : undefined },
      { label: 'Con otro valor', value: otroValor, tone: otroValor ? 'warn' : undefined },
      { label: 'Legajos sin paga', value: sinPaga.size, sub: 'con novedad cargada', tone: sinPaga.size ? 'warn' : undefined },
    ],
    legajosAlerta: legajosDeFilas(filas),
    conteos: { evaluados: evaluados.size, alertas: new Set(marcadas.map(f => f.legajo)).size, novedades: nov.size, sinLiquidar, otroValor, sinPaga: sinPaga.size },
  };
}

/** Lo que está fijo en el legajo tiene que salir todos los meses, con ese valor. */
export function calcularFijosAxton(p, period, notasBase = []) {
  const { recibos, nombres, conPaga, seVe } = liquidadoDelMes(p);
  const ini = `${period}-01`, fin = ultimoDia(period);
  const filas = [], distintos = new Map(), coinciden = new Set(), sinUso = new Map(), usados = new Set(), virtuales = new Set();
  let sinPaga = 0, vencidos = 0, sinCantidad = 0, comparados = 0;
  const fijos = [];
  for (const r of p.tablas.axton_conceptos_fijos || []) {
    const leg = p.keyFn(r.legajo), codigo = r.codigo, nombre = `${codigo} ${r.concepto || nombres.get(codigo) || ''}`.trim();
    if (VIRTUAL.test(codigo)) { virtuales.add(nombre); continue; }
    if ((r.inicio && r.inicio > fin) || (r.fin && r.fin < ini)) { vencidos++; continue; }
    if (!r.cantidad && !r.importe && !r.ilegible) continue;
    if (!conPaga.has(leg)) { sinPaga++; continue; }
    const recs = recibos.get(`${leg}|${codigo}`) || [];
    if (recs.length) usados.add(codigo);
    fijos.push({ ...r, leg, codigo, nombre, recs });
  }
  for (const x of fijos.sort(porLegajo)) {
    const fila = { legajo: x.leg, concepto: x.nombre, cargado: medida(x).valor, desde: x.inicio || '', liquidado: x.recs.length ? comoSeLiquido(x.recs) : '', alerta: false, sugerencia: null, obs: '' };
    if (x.ilegible) { filas.push(Object.assign(fila, { cargado: null, alerta: true, obs: `Valor cargado vacío o ilegible en ${x.nombre}: no se pudo comparar contra lo liquidado.` })); continue; }
    if (!x.recs.length && !seVe(x.codigo)) {
      filas.push(Object.assign(fila, { sinComparar: true, obs: `El Tabulado no trae la columna de ${x.nombre}, así que no se sabe si se liquidó. Se resuelve con el Totales de Concepto del mes.` }));
      continue;
    }
    comparados++;
    if (!x.recs.length) {
      // Si no le salió a nadie, el concepto quedó cargado y no se usa: un aviso, no una alerta por legajo.
      if (!usados.has(x.codigo)) { sinUso.set(x.codigo, [...(sinUso.get(x.codigo) || []), x]); continue; }
      filas.push(Object.assign(fila, { alerta: true, sugerencia: 'real', caso: 'concepto fijo que no se liquidó', obs: `Tiene fijo ${x.nombre} y no se liquidó: el concepto no está en ningún recibo del legajo en el mes.` }));
      continue;
    }
    filas.push(fila);
    const da = coincide(x, x.recs);
    if (da) coinciden.add(x.codigo);
    else if (da === null) sinCantidad++;
    else {
      Object.assign(fila, { alerta: true, obs: `Valor cargado en ${x.nombre} distinto de lo liquidado en el mes: ${fila.liquidado}.` });
      distintos.set(x.codigo, [...(distintos.get(x.codigo) || []), fila]);
    }
  }
  const calculados = avisarLosCalculados(filas, 'concepto', distintos, coinciden,
    (n) => ({ cargado: null, desde: '', obs: `Está fijo en ${n} legajos y en ninguno se liquidó con el valor cargado. ${YA_VISTO}` }));
  for (const [, xs] of sinUso) {
    filas.push({ legajo: '', quien: `Concepto ${xs[0].nombre}`, concepto: xs[0].nombre, cargado: null, desde: '', liquidado: 'sin importe en ningún recibo del mes', alerta: false, aviso: true, sugerencia: null,
      obs: `Está fijo en ${plural(xs.length, 'legajo', 'legajos')} y este mes no se le liquidó a ninguno (valor que no se usa): ${xs.slice(0, MAX_LEGAJOS_AVISO).map(x => `${x.leg} (${fmtNum(medida(x).valor)})`).join(', ')}${xs.length > MAX_LEGAJOS_AVISO ? ' y otros' : ''}.` });
  }
  const marcadas = filas.filter(f => f.alerta), evaluados = new Set([...filas.filter(f => f.legajo).map(f => f.legajo), ...[...sinUso.values()].flat().map(x => x.leg)]);
  // El que sólo tiene un concepto que no se usa queda en el aviso del concepto: se muestra igual, para que se vea que se miró.
  const conFila = new Set(filas.map(f => f.legajo));
  const miradas = [...evaluados].filter(l => !conFila.has(l)).map(legajo => ({ legajo, cuenta: [...sinUso.values()].flat().filter(x => x.leg === legajo).map(x => [x.nombre, medida(x).valor]),
    dice: 'Lo que tiene fijo no se le liquida a nadie: ver el aviso del concepto' }));
  const notas = [...notasBase,
    `${plural(comparados, 'concepto fijo comparado', 'conceptos fijos comparados')} en ${plural(evaluados.size, 'legajo', 'legajos')}, ${marcadas.length} para revisar.`
    + `${sinPaga ? ` ${plural(sinPaga, 'es', 'son')} de legajos sin paga en el mes y no se ${sinPaga === 1 ? 'compara' : 'comparan'}.` : ''}${vencidos ? ` ${plural(vencidos, 'no está vigente', 'no están vigentes')} en el mes.` : ''}`,
    'El Reporte de Conceptos trae lo que está fijo el día que se baja: si se cambió después de liquidar, sale distinto.'];
  if (sinCantidad) notas.push(`${plural(sinCantidad, 'concepto está cargado', 'conceptos están cargados')} en cantidad y el Tabulado del mes trae sólo importes: se comprueba que se liquidó y no por cuánto.`);
  if (virtuales.size) notas.push(`Conceptos virtuales, que no salen en el recibo y no se miran: ${[...virtuales].join(', ')}.`);
  const fueraDeLegajo = [];
  if (sinUso.size) fueraDeLegajo.push(`${plural(sinUso.size, 'concepto', 'conceptos')} con un valor cargado que no se usa en el mes`);
  if (calculados) fueraDeLegajo.push(`${plural(calculados, 'concepto', 'conceptos')} con un valor cargado que no coincide con lo liquidado en ningún legajo`);
  return {
    controlId: 'm4p_forzados', period, filas, miradas, columnasMiradas: ['Concepto fijo', 'Valor cargado'], notas, parametrosCliente: [], fueraDeLegajo,
    fichas: [
      { label: 'Conceptos fijos comparados', value: comparados },
      { label: 'Para revisar', value: marcadas.length, tone: marcadas.length ? 'warn' : undefined },
      { label: 'Conceptos que no se usan', value: sinUso.size, sub: 'aviso: no cuenta como legajo para revisar' },
    ],
    legajosAlerta: legajosDeFilas(filas),
    conteos: { evaluados: evaluados.size, alertas: new Set(marcadas.map(f => f.legajo)).size, comparados, sinUso: sinUso.size, conceptosNuncaCoinciden: calculados },
  };
}

const PATRONAL = /^patronal/, RETENCION = /^retenci/;

/**
 * Las cuentas donde queda lo que se le debe al empleado: los haberes entran por el haber y las retenciones por el debe. En las
 * de gasto y en las de aportes a pagar es al revés. No se pregunta: cada cliente tiene su plan de cuentas.
 */
export function cuentasDelNeto(lineas) {
  const cuentas = new Map();
  for (const l of lineas) {
    if (PATRONAL.test(l.grupo)) continue;
    const c = cuentas.get(l.cuenta) || { cuenta: l.cuenta, nombre: l.nombreCuenta, haberes: 0, retenciones: 0 };
    c[RETENCION.test(l.grupo) ? 'retenciones' : 'haberes'] += l.importe;
    cuentas.set(l.cuenta, c);
  }
  return [...cuentas.values()].filter(c => c.haberes < 0 && c.retenciones >= 0);
}

/**
 * El asiento tiene que balancear, y lo que deja a pagar a cada legajo tiene que ser su neto. El asiento de Axton es del mes: no
 * trae fecha de pago, así que se compara contra todos los recibos del mes.
 */
export function calcularAsientoAxton(p, period, notasBase = []) {
  const { nombres } = liquidadoDelMes(p);
  const crudas = p.tablas.axton_asiento || [], lineas = crudas.filter(l => l.importe !== null), ilegibles = crudas.length - lineas.length;
  const notas = [...notasBase], filas = [], fueraDeLegajo = [];
  const debe = exacto(lineas.reduce((t, l) => t + Math.max(l.importe, 0), 0)), haber = exacto(-lineas.reduce((t, l) => t + Math.min(l.importe, 0), 0));
  const noBalancea = Math.abs(exacto(debe - haber)) > TOL_BALANCE;
  if (noBalancea) {
    const porLeg = new Map();
    for (const l of lineas) porLeg.set(p.keyFn(l.legajo), (porLeg.get(p.keyFn(l.legajo)) || 0) + l.importe);
    const malos = [...porLeg].filter(([, v]) => Math.abs(exacto(v)) > TOL_IGUAL).map(([l]) => l);
    filas.push({ legajo: '', quien: 'Asiento del mes', netoDesglosada: null, netoLiquidado: null, diferencia: exacto(debe - haber), alerta: true, sugerencia: null,
      obs: `El asiento no balancea: debe ${fmtNum(debe)}, haber ${fmtNum(haber)}.${malos.length ? ` La diferencia está en ${malos.length === 1 ? 'el legajo' : 'los legajos'} ${malos.slice(0, MAX_LEGAJOS_AVISO).join(', ')}${malos.length > MAX_LEGAJOS_AVISO ? ' y otros' : ''}.` : ''}` });
    fueraDeLegajo.push('el asiento no balancea (debe distinto de haber)');
  }
  const cuentas = cuentasDelNeto(lineas), sonDelNeto = new Set(cuentas.map(c => c.cuenta));
  const base = { controlId: 'm4p_desglosada', period, notas, parametrosCliente: [], fueraDeLegajo, pisoRojo: noBalancea };
  if (!cuentas.length) {
    return { ...base, filas, sinDato: 'en el asiento no se reconoce la cuenta de sueldos a pagar: ninguna recibe los haberes por el haber. Puede ser el asiento de provisiones: hace falta el de la liquidación.', conteos: { evaluados: 0, alertas: 0 } };
  }

  const conta = new Map(), detalle = new Map();                   // legajo → neto contable; 'legajo|código' → lo contabilizado a pagar
  for (const l of lineas) {
    if (!sonDelNeto.has(l.cuenta) || PATRONAL.test(l.grupo)) continue;
    const leg = p.keyFn(l.legajo), k = `${leg}|${l.codigo}`;
    conta.set(leg, (conta.get(leg) || 0) - l.importe);
    detalle.set(k, (detalle.get(k) || 0) - l.importe);
  }
  const neto = new Map(), liquidado = new Map();
  for (const r of p.tablas.recibos || []) neto.set(p.keyFn(r.legajo), (neto.get(p.keyFn(r.legajo)) || 0) + r.neto);
  for (const r of p.tablas.axton_liquidado || []) {
    if (r.grupo === 'pat' || !r.importe) continue;
    const k = `${p.keyFn(r.legajo)}|${r.codigo}`;
    liquidado.set(k, (liquidado.get(k) || 0) + (r.grupo === 'ret' ? -r.importe : r.importe));
  }
  /** En qué conceptos está la diferencia de un legajo. */
  const enQue = (leg) => [...new Set([...detalle.keys(), ...liquidado.keys()])].filter(k => k.startsWith(`${leg}|`))
    .map(k => ({ codigo: k.slice(leg.length + 1), c: detalle.get(k) || 0, l: liquidado.get(k) || 0 }))
    .filter(x => Math.abs(exacto(x.c - x.l)) > TOL_IGUAL).sort((a, b) => Math.abs(b.c - b.l) - Math.abs(a.c - a.l)).slice(0, 3)
    .map(x => `${`${x.codigo} ${nombres.get(x.codigo) || ''}`.trim()} (contable ${fmtNum(exacto(x.c))}, liquidado ${fmtNum(exacto(x.l))})`);
  const evaluados = [...new Set([...neto.keys(), ...conta.keys()])].sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true }));
  let sinNada = 0;
  for (const leg of evaluados) {
    const n = neto.has(leg) ? exacto(neto.get(leg)) : null, c = conta.has(leg) ? exacto(conta.get(leg)) : null;
    const fila = { legajo: leg, netoDesglosada: c, netoLiquidado: n, diferencia: n === null || c === null ? null : exacto(c - n), alerta: false, sugerencia: null, obs: '' };
    filas.push(fila);
    if (n === null) Object.assign(fila, { alerta: true, obs: 'Contabilizado en la desglosada y sin ninguna paga en el paquete: puede ser una paga que se anuló después de contabilizar.' });
    else if (c === null && !n) { sinNada++; fila.dice = 'Su recibo da cero y no está en el asiento'; }
    else if (c === null) Object.assign(fila, { alerta: true, obs: 'Neto liquidado en la paga sin línea de neto en la desglosada.' });
    else if (Math.abs(fila.diferencia) > TOL_IGUAL) {
      const donde = enQue(leg);
      Object.assign(fila, { alerta: true, obs: `El neto de la desglosada no coincide con el neto liquidado en la paga.${donde.length ? ` La diferencia está en ${donde.join('; ')}.` : ''}` });
    }
  }
  const marcados = filas.filter(f => f.alerta && f.legajo !== '').length;
  notas.push(`${plural(lineas.length, 'renglón', 'renglones')} del asiento: debe ${fmtNum(debe)}, haber ${fmtNum(haber)}. Neto de ${plural(evaluados.length, 'legajo', 'legajos')} contra sus recibos del mes, ${marcados} para revisar.`
    + `${sinNada ? ` ${plural(sinNada, 'tiene', 'tienen')} el recibo en cero y no ${sinNada === 1 ? 'está' : 'están'} en el asiento.` : ''}`);
  notas.push(`Lo que se le debe a cada legajo sale de ${cuentas.length === 1 ? 'la cuenta' : 'las cuentas'} ${cuentas.map(c => `${c.cuenta}${c.nombre && c.nombre !== c.cuenta ? ` ${c.nombre}` : ''}`).join(', ')}: haberes por el haber y retenciones por el debe. Si no ${cuentas.length === 1 ? 'es ésa' : 'son ésas'}, avisá.`);
  notas.push('El asiento de Axton no trae la fecha de pago: se compara el mes entero, no paga por paga. No mira si cada concepto fue a la cuenta o al centro de costo que corresponde.');
  if (ilegibles) { notas.push(`${plural(ilegibles, 'renglón', 'renglones')} con el importe ilegible ${ilegibles === 1 ? 'quedó' : 'quedaron'} afuera: el balance puede no cerrar por eso.`); fueraDeLegajo.push(`${plural(ilegibles, 'renglón', 'renglones')} del asiento con importe ilegible`); }
  return {
    ...base, filas,
    fichas: [
      { label: 'Debe y haber', value: noBalancea ? 'no dan igual' : 'dan igual', tone: noBalancea ? 'warn' : undefined },
      { label: 'Netos contra el recibo', value: evaluados.length, sub: `${marcados} para revisar`, tone: marcados ? 'warn' : undefined },
    ],
    legajosAlerta: legajosDeFilas(filas, f => f.alerta && f.legajo !== ''),
    conteos: { evaluados: evaluados.length, alertas: marcados, lineas: lineas.length, noBalancea: noBalancea ? 1 : 0 },
  };
}

// ── Qué necesita cada uno, y cómo se ve ──────────────────────────────────────

const con = (tabla) => ({ tablas: ['axton_liquidado', 'recibos', tabla], meses: 1, anclas: [], opcionales: [], pide: [], archivos: [] });
export const NECESIDADES_CARGADO = {
  m4p_novedades: con('axton_novedades'),
  m4p_forzados: con('axton_conceptos_fijos'),
  m4p_desglosada: con('axton_asiento'),
};

const escHtml = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => escHtml(f[key] || '—'), csv: f => f[key] || '', ...extra });
const importe = (key, label, band, extra = {}) => ({ key, label, band, num: true, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });
/** Las columnas con Axton: sin las que hablan de fórmulas ni de fases de alta. */
export const COLUMNAS_CARGADO = {
  m4p_novedades: ({ legajo, obs, sug }) => [legajo, texto('novedad', 'Novedad', 'Cargado'),
    importe('valor', 'Valor cargado', 'Cargado', { sub: 'cantidad o importe', total: false, close: true }), texto('liquidado', 'Liquidado', 'Liquidado', { sub: 'todos los recibos del mes', close: true }), obs, sug],
  m4p_forzados: ({ legajo, obs, sug }) => [legajo, texto('concepto', 'Concepto', 'Cargado'),
    importe('cargado', 'Valor cargado', 'Cargado', { sub: 'cantidad o importe', total: false }), texto('desde', 'Desde', 'Cargado', { close: true }), texto('liquidado', 'Liquidado', 'Liquidado', { sub: 'todos los recibos del mes', close: true }), obs, sug],
  m4p_desglosada: ({ legajo, obs, sug }) => [legajo, importe('netoDesglosada', 'Neto en el asiento', 'Neto', { sub: 'haber − debe' }), importe('netoLiquidado', 'Neto liquidado', 'Neto'),
    importe('diferencia', 'Diferencia', 'Neto', { close: true }), obs, sug],
};
