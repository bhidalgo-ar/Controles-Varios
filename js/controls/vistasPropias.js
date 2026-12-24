// vistasPropias.js — Lo que se mira distinto según qué cruza el control (D-160): de dónde sale la diferencia, los
// centros de costo que se compensan entre sí y por qué un asiento no cierra. Lee del resultado guardado y no recalcula
// ninguna diferencia; el dibujo está en js/ui/vistasPropias.js.

import { difDeCaso, CATEGORIAS_POR_CENTRO, unidadCentro } from './motivos.js';

const enCentavos = (n) => Math.round((n || 0) * 100);
const casosDe = (grupo) => (grupo ? [...grupo.motivos.flatMap(m => m.casos), ...grupo.sueltos] : []);

// ── De dónde sale la diferencia ──────────────────────────────────────────────

/** Con más renglones que esto, el resto se junta en uno. */
const MAX_PARTES = 6;
/** Sumar miles de importes con decimales deja a lo sumo esto de error: por debajo, los renglones cierran. */
const REDONDEO = 0.05;

const juntar = (pares) => {
  const m = new Map();
  for (const [label, amount] of pares) m.set(label, (m.get(label) || 0) + amount);
  return [...m].map(([label, amount]) => ({ label, amount }));
};

/**
 * La diferencia abierta en renglones que suman exacto, para dibujarla a su propia escala y no contra el total de la
 * nómina, donde queda en una franja que no se ve. Devuelve `null` si no se puede abrir o si no cierra.
 *
 * @returns {null | { total:number, partes:{label:string, amount:number, tono?:string}[] }}
 */
export function partesDeLaDiferencia(controlId, results, bridge, grupo) {
  if (!bridge?.steps?.length || bridge.kind === 'counts') return null;
  if (controlId === 'control_netos') return partesDeNetos(results.rows || []);

  // Los cruces de dos lados: total de un lado, diferencia y total del otro. Se abre por concepto o categoría.
  if (bridge.steps.length !== 3 || !grupo) return null;
  const total = bridge.steps[1].amount;
  const casos = casosDe(grupo), dosLados = (c) => c.concepto && (c.a ?? null) !== null && (c.b ?? null) !== null;
  const deUnLado = casos.filter(c => !dosLados(c));
  const partes = juntar(casos.filter(dosLados).map(c => [c.concepto, difDeCaso(c)]));
  // Lo que falta para cerrar es margen sólo si no hay nada más que lo explique. Si hay casos con un solo importe, cada
  // control decide si entran al total: cierra sin ellos o con ellos, salvo centavos; si no, no se dibuja.
  const MARGEN = 'Diferencias dentro del margen';
  if (!deUnLado.length) return cerrar(partes, total, MARGEN, 0.01 * partes.reduce((s, p) => s + Math.abs(p.amount), 0));
  const solos = { label: 'Con importe de un solo lado', amount: deUnLado.reduce((s, c) => s + (difDeCaso(c) ?? 0), 0), aparte: true };
  return cerrar(partes, total, MARGEN, 1) || cerrar([...partes, solos], total, MARGEN, 1);
}

function partesDeNetos(rows) {
  const comparables = rows.filter(r => r.residuo !== null);
  if (!comparables.some(r => r.cascada?.length)) return null;
  const sinExplicar = comparables.reduce((s, r) => s + r.residuo, 0);
  const explicado = comparables.reduce((s, r) => s + (r.explicado || 0), 0);
  const p = cerrar(juntar(comparables.flatMap(r => (r.cascada || []).map(x => [x.label, x.efecto]))), explicado);
  return p && { total: explicado + sinExplicar, partes: [...p.partes, { label: 'Sin explicar', amount: sinExplicar, tono: 'error' }] };
}

/** Ordena, junta la cola y comprueba que sume `total`. Lo que falte se nombra con `resto` si no pasa de `margen` pesos. */
function cerrar(partes, total, resto = null, margen = 0) {
  const orden = partes.filter(p => !p.aparte && enCentavos(p.amount) !== 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const fijos = partes.filter(p => p.aparte && enCentavos(p.amount) !== 0).map(({ label, amount }) => ({ label, amount }));
  const falta = total - [...orden, ...fijos].reduce((s, p) => s + p.amount, 0);
  if (Math.abs(falta) >= REDONDEO) {
    if (!resto || Math.abs(falta) > margen) return null;
    fijos.push({ label: resto, amount: falta });
  }
  if (orden.length + fijos.length < 2) return null;
  const cola = orden.length > MAX_PARTES ? orden.splice(MAX_PARTES - 1) : [];
  if (cola.length) orden.push({ label: `Otros ${cola.length} conceptos`, amount: cola.reduce((s, p) => s + p.amount, 0) });
  return { total, partes: [...orden, ...fijos] };
}

// ── Centros de costo ─────────────────────────────────────────────────────────

/** Por menos de esto, que dos centavos se anulen es casualidad del redondeo. */
const MIN_PAR = 1;

/**
 * La grilla de centro por categoría, sólo con las filas y columnas que tienen diferencia, y los pares que se anulan
 * entre sí: si a un centro le sobra lo que le falta a otro, lo más probable es que sea una sola cosa mal imputada.
 *
 * @returns {null | { centros:{key:string,nombre:string,id:string}[], columnas:string[],
 *   valor:(key:string, col:string)=>object, pares:{tipo:'centro'|'categoria', a:object, b:object}[], deUnArchivo:number }}
 *   `valor` devuelve la diferencia, o `{ estado }`: 'cierra', 'sin comparar' (falta un lado) o 'sin dato' (faltan los dos)
 */
export function grillaDeCentros(controlId, results, grupo) {
  const casos = casosDe(grupo).filter(c => c.concepto);
  const nombres = new Map();   // dos centros pueden llamarse igual: ahí el código los distingue
  for (const c of casos) nombres.set(c.nombre || c.id, (nombres.get(c.nombre || c.id) || new Set()).add(c.key));
  const nombreDe = (c) => (nombres.get(c.nombre || c.id).size > 1 ? `${c.nombre || ''} (${c.id})` : c.nombre || c.id);
  const centros = [...new Map(casos.map(c => [c.key, { key: c.key, nombre: nombreDe(c), id: c.id }])).values()]
    .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es', { numeric: true }));
  if (centros.length < 2) return null;
  const columnas = [...new Set(casos.map(c => c.concepto))];
  const celdas = casos.map(c => ({ key: c.key, nombre: nombreDe(c), id: c.id, col: c.concepto, dif: difDeCaso(c),
    falta: (c.a ?? null) === null || (c.b ?? null) === null }));
  const de = new Map(celdas.map(c => [`${c.key}\u0000${c.col}`, c]));

  const usadas = new Set(), pares = [];
  const buscar = (tipo, coincide) => {
    for (const a of celdas) {
      if (a.dif === null || a.dif < MIN_PAR || usadas.has(a)) continue;
      // Con dos candidatos por el mismo importe no hay forma de saber cuál es: no se dice nada.
      const opuestas = celdas.filter(x => x.dif !== null && coincide(a, x) && enCentavos(a.dif) === -enCentavos(x.dif));
      const [b] = opuestas, iguales = celdas.filter(x => x !== a && x.dif !== null && b && coincide(b, x) && enCentavos(x.dif) === enCentavos(a.dif));
      if (opuestas.length === 1 && !iguales.length && !usadas.has(b)) { usadas.add(a); usadas.add(b); pares.push({ tipo, a, b }); }
    }
  };
  buscar('centro', (a, b) => a.col === b.col && a.key !== b.key);
  buscar('categoria', (a, b) => a.key === b.key && a.col !== b.col);

  const filas = new Map((results.rows || []).map(r => [unidadCentro(r).key, r]));
  const valor = (key, col) => {
    const conDif = de.get(`${key}\u0000${col}`);
    if (conDif) return conDif;
    const r = filas.get(key), cat = CATEGORIAS_POR_CENTRO[controlId].find(c => c.label === col);
    if ((r?.[cat.dif] ?? null) !== null) return { estado: 'cierra' };
    return { estado: (r?.[cat.a] ?? null) === null && (r?.[cat.b] ?? null) === null ? 'sin dato' : 'sin comparar' };
  };
  const deUnArchivo = new Set(casosDe(grupo).filter(c => !c.concepto).map(c => c.key)).size;
  return { centros, columnas, valor, pares, deUnArchivo, enPar: (c) => usadas.has(c) };
}

// ── Asientos ─────────────────────────────────────────────────────────────────

const LINEAS_DEL_ASIENTO = {
  finadiet_asiento: r => (r.asiento?.bloques || []).flatMap(b => b.lineas.map(l => ({ ...l, nombre: `${l.cuenta} ${l.nombre || ''}`.trim(), donde: b.label }))),
  conta_desglosada: r => (r.asiento?.filas || []).map(f => ({ nombre: f.cuenta, donde: f.centro_costo, debe: f.neto_debe, haber: f.neto_haber, conceptos: f.conceptos })),
  piano_asiento: r => (r.filas || []).map(f => ({ nombre: `${f.cuenta} ${f.nombre_cuenta || ''}`.trim(), donde: f.c_costo, debe: f.debe, haber: f.haber, conceptos: f.conceptos })),
  neteo_asiento_marval: r => (r.freno ? [] : (r.lineas || []).map(l => ({ nombre: `${l.cuenta_contab} ${l.n_cuenta_contable || ''}`.trim(), donde: l.id_centro_costo, debe: l.debe, haber: l.haber }))),
};
/** Acá la contrapartida de cada concepto está dentro del concepto del neto: sumado solo, ninguno da cero. */
const SIN_PRUEBA_POR_CONCEPTO = new Set(['conta_desglosada']);
export const CONTROLES_DE_ASIENTO = Object.keys(LINEAS_DEL_ASIENTO);

const nombreConcepto = (c) => [c.nro, c.concepto].filter(Boolean).join(' ') || '(sin concepto)';

/** El importe que da invertir dos dígitos vecinos de `v` y corre la cuenta en `dif` centavos, o `null`. */
function invertido(v, dif) {
  const s = String(v);
  for (let i = 0; i < s.length - 1; i++) {
    const t = Number(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2));
    if (t - v === dif) return t / 100;
  }
  return null;
}

/**
 * Las tres pruebas que se hacen con la calculadora cuando un asiento no cierra. Trabaja en centavos enteros. Mira las
 * líneas y también cada concepto sumado en todo el asiento: la contrapartida que falta suele ser la de un concepto.
 *
 * @returns {null | { debe:number, haber:number, dif:number, mayor:'debe'|'haber',
 *   exacto:object[], mitad:object[], digitos:object[] }}  `null` si cierra o el control no guarda las líneas
 */
export function pistasDelAsiento(controlId, results) {
  const lineas = LINEAS_DEL_ASIENTO[controlId]?.(results) || [];
  const debe = lineas.reduce((s, l) => s + enCentavos(l.debe), 0), haber = lineas.reduce((s, l) => s + enCentavos(l.haber), 0);
  const dif = Math.abs(debe - haber);
  if (!lineas.length || dif <= 1) return null;
  const mayor = debe > haber ? 'debe' : 'haber';

  const conceptos = new Map();
  for (const l of SIN_PRUEBA_POR_CONCEPTO.has(controlId) ? [] : lineas) {
    for (const c of l.conceptos || []) {
      const nombre = nombreConcepto(c);
      conceptos.set(nombre, (conceptos.get(nombre) || 0) + enCentavos(c.debe) - enCentavos(c.haber));
    }
  }
  const candidatos = [
    ...lineas.flatMap(l => ['debe', 'haber'].map(lado => ({ que: 'cuenta', nombre: l.nombre, donde: l.donde || '', lado, c: enCentavos(l[lado]), conceptos: l.conceptos || [] }))),
    ...[...conceptos].map(([nombre, neto]) => ({ que: 'concepto', nombre, donde: '', lado: neto > 0 ? 'debe' : 'haber', c: Math.abs(neto) })),
  ].filter(x => x.c > 0).map(x => ({ ...x, importe: x.c / 100 }));
  // Una cuenta con un solo concepto y ese concepto son lo mismo: se nombra una vez.
  const repetido = (x) => x.que === 'concepto' && candidatos.some(l => l.que === 'cuenta' && l.lado === x.lado && l.c === x.c
    && l.conceptos.length === 1 && nombreConcepto(l.conceptos[0]) === x.nombre);
  const enElMayor = candidatos.filter(x => x.lado === mayor && !repetido(x));

  return {
    debe: debe / 100, haber: haber / 100, dif: dif / 100, mayor,
    exacto: enElMayor.filter(x => x.c === dif),
    mitad: enElMayor.filter(x => x.c * 2 === dif),
    digitos: dif % 9 ? [] : candidatos.filter(x => x.que === 'cuenta')
      .map(x => ({ ...x, seria: invertido(x.c, x.lado === mayor ? -dif : dif) })).filter(x => x.seria !== null),
  };
}

// ── Entre períodos ───────────────────────────────────────────────────────────

/**
 * La variación de cada legajo contra el mes anterior, para dibujar la nómina entera en una franja. Es la misma cuenta
 * con la que marca el control: la del neto habitual y, si no la hay, la cruda. Si con el corte de la corrida no da los
 * mismos que marcó el control (una corrida vieja, un corte distinto por empresa), no se dibuja: devuelve `null`.
 *
 * @returns {null | { puntos:{id:string, v:number, anticipo:boolean}[], egresos:number, sinAnterior:number, sinAnteriorMarcados:number,
 *   corte:number, cortePorEmpresa:boolean, mesAnterior:string }}
 */
export function franjaDeVariacion(results) {
  const filas = results.filas || [];
  const conV = filas.map(f => ({ f, v: f.varHabPct ?? f.varPct })).filter(x => x.v !== null && x.v !== undefined);
  if (!conV.length) return null;
  const cortes = String(results.umbralPct ?? '').split(' / ').map(t => Number(t.replace(',', '.')));
  const sin = filas.filter(f => !f.baja && (f.varHabPct ?? f.varPct ?? null) === null);
  const franja = {
    puntos: conV.map(({ f, v }) => ({ id: String(f.legajo), v, anticipo: (f.anticipoSinPagar ?? null) !== null })),
    egresos: filas.filter(f => f.baja).length, sinAnterior: sin.length, sinAnteriorMarcados: sin.filter(f => f.alerta).length,
    corte: cortes[0] || 10,
    cortePorEmpresa: cortes.length > 1 || (results.parametrosCliente || []).some(p => p.nombre === 'umbral_neto_pct' && String(p.origen).startsWith('empresa')),
    mesAnterior: results.mesAnterior,
  };
  const marcadas = conV.filter(x => x.f.alerta).map(x => String(x.f.legajo)).sort().join();
  return marcadosConCorte(franja, franja.corte).map(p => p.id).sort().join() === marcadas ? franja : null;
}

/** Con ese corte, los que el control marcaría de los que tienen con qué compararse. */
export const marcadosConCorte = (franja, corte) => franja.puntos.filter(p => p.anticipo || Math.abs(p.v) > corte);

/** La cuenta de la dotación, de un mes al otro. */
export function rielDeDotacion(results) {
  const c = results.cuenta;
  if (!c) return null;
  return {
    pasos: [
      { label: 'Liquidados el mes anterior', n: c.anterior, tipo: 'punta' },
      { label: 'Bajas del mes anterior', n: -c.bajasAnt },
      { label: 'Altas', n: c.altas },
      { label: 'Pases desde otra empresa', n: c.pasesIn },
      { label: 'Pases a otra empresa', n: -c.pasesOut },
      { label: 'Tendrían que ser', n: c.esperado, tipo: 'punta' },
      { label: 'Liquidados este mes', n: c.actual, tipo: 'punta' },
    ].filter(p => p.tipo || p.n),
    cierra: c.cuadra, falta: c.actual - c.esperado,
  };
}

// ── Fechas ───────────────────────────────────────────────────────────────────

/** Los feriados de fecha fija, que no se trasladan (Ley 27.399, art. 1). Los demás cambian cada año y no están acá. */
const FERIADOS_FIJOS = new Set(['01-01', '03-24', '04-02', '05-01', '05-25', '06-20', '07-09', '12-08', '12-25']);

/** Una fecha con la forma correcta puede no existir (31/11, o el mes y el día al revés): esa no tiene día en el calendario. */
const esFecha = (t) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const d = new Date(`${t}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t;
};
const EVENTOS = {
  // «Prueba de más de 6 meses» guarda la fecha de alta, que no es la del vencimiento: no va al calendario.
  m4p_vencimientos: r => (r.filas || []).map(f => ({ fecha: f.caso === 'Prueba de más de 6 meses' || f.caso === 'Fecha ilegible' || f.aviso ? '' : f.fecha,
    que: String(f.caso ?? '').replace(' (calculado)', ''), ids: [f.legajo], n: 1 })),
  acreditaciones_reporte: r => [
    ...(r.listas || []).map(l => ({ fecha: l.fecha, que: [l.label, l.empresa].filter(Boolean).join(' · '), n: l.count, importe: l.total })),
    ...(r.sinAsignar || []).map(g => ({ fecha: '', que: `Sin fecha: ${g.listado || g.tipo?.label || 'listado'}`, n: g.count, importe: g.total })),
  ],
  m4p_acreditacion: r => (r.filas || []).map(f => ({ fecha: f.pago, que: !f.legajo ? 'Observación del archivo' : f.alerta ? 'Para revisar' : 'Coincide',
    ids: f.alerta && f.legajo ? [f.legajo] : [], n: 1 })),
};
export const CONTROLES_CON_FECHAS = Object.keys(EVENTOS);

/**
 * Los días del calendario con lo que cae en cada uno. Un vencimiento importa por cuándo cae: en una tabla ordenada por
 * legajo eso no se ve.
 *
 * @returns {null | { meses:{ mes:string, blancos:number, dias:{fecha:string, dia:number, fin:boolean, feriado:boolean, eventos:object[]}[] }[],
 *   sinFecha:{que:string,n:number,ids:string[]}[], enDiaNoHabil:number }}  `null` si no hay ninguna fecha
 */
export function calendarioDe(controlId, results) {
  const eventos = EVENTOS[controlId]?.(results) || [];
  const agrupar = (es) => {
    const m = new Map();
    for (const e of es) {
      const x = m.get(e.que) || { que: e.que, n: 0, ids: [], importe: null };
      x.n += e.n; x.ids.push(...(e.ids || []));
      if (e.importe !== undefined) x.importe = (x.importe ?? 0) + e.importe;
      m.set(e.que, x);
    }
    return [...m.values()];
  };
  const conFecha = eventos.filter(e => esFecha(e.fecha));
  if (!conFecha.length) return null;
  const meses = [...new Set(conFecha.map(e => e.fecha.slice(0, 7)))].sort().map(mes => {
    const [a, m] = mes.split('-').map(Number);
    const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
    const dias = [...Array(total).keys()].map(i => {
      const fecha = `${mes}-${String(i + 1).padStart(2, '0')}`, ds = new Date(Date.UTC(a, m - 1, i + 1)).getUTCDay();
      return { fecha, dia: i + 1, fin: ds === 0 || ds === 6, feriado: FERIADOS_FIJOS.has(fecha.slice(5)),
        eventos: agrupar(conFecha.filter(e => e.fecha === fecha)) };
    });
    return { mes, blancos: (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7, dias };
  });
  return {
    meses, sinFecha: agrupar(eventos.filter(e => !esFecha(e.fecha)).map(e => (e.fecha ? { ...e, que: `${e.que}, con fecha ${e.fecha} que no existe` } : e))),
    enDiaNoHabil: meses.flatMap(m => m.dias).filter(d => d.fin || d.feriado).reduce((s, d) => s + d.eventos.reduce((x, e) => x + e.n, 0), 0),
  };
}
