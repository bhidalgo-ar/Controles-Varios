// meta4Ganancias.js — Control 26 del paquete: Ganancias, lo liquidado contra lo tomado, con Meta4
//
// El mismo control que `axtonGanancias.js` (mismo resultado, mismas columnas, misma pantalla), con
// la cuenta que corresponde a Meta4. Sale del Control 2 del Control IG de Guille.
//   · Lo liquidado: los conceptos del recibo (`i_acumulado`), sumados por legajo y pago.
//   · A qué renglón va cada concepto: los totales a los que suma según las normas (`normas`).
//   · Lo tomado: las columnas del acumulado largo que lee el cálculo de Ganancias.
//
// Reglas que no se pueden perder:
//   · Los dos lados salen de tablas distintas: lo tomado nunca se completa con lo liquidado.
//   · `i_acumulado` puede traer pagos que después se borraron. Una fila cuyo pago no está en el
//     acumulado largo no entra (y así también vale el corte por empresa).
//   · Los aportes salen del concepto del recibo (6005, 6018, 6041) o de sus componentes, nunca de
//     los dos: hay bases que graban ambos. El Anssal que sale en un renglón propio del recibo se suma siempre.
//   · El aporte sobre el SAC hay bases que no lo toman con el recibo sino junto, el de todo el año, en
//     la última liquidación (4991 a 4994). Esa diferencia no se marca en el mes; la jubilación, la ley
//     y la obra social se controlan en el último pago del año o de la baja, que es donde tienen que estar.
//   · Hay bases en las que a los fuera de convenio Meta4 les deduce ese aporte estimado, mes a mes (4989), y el real recién en la liquidación
//     anual. Al que lo tiene así no le falta, y no cuenta para saber qué le tomó a la mayoría.
//   · Lo que se lee de la misma tabla en los dos lados no queda controlado, y se dice.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste).

import { legajosDeFilas } from './consolidate.js';
import { DEFAULT_DIFF_TOLERANCE, isDiff } from './tolerance.js';
import { COLUMNAS_MIRADAS, NECESITA_EN_AXTON, calcularGanancias, centavos, pesos, plural, lista, porNumero, sumar } from './axtonGanancias.js';
import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';

const ID = 'm4p_ganancias';
/** Un peso: Meta4 redondea cada concepto por su lado y la suma del mes puede correrse centavos. */
const TOLERANCIA = 1;
const difiere = (v) => isDiff(v, TOLERANCIA);
const hay = (v) => isDiff(v || 0, DEFAULT_DIFF_TOLERANCE);
/** Un pago sin conceptos para la mitad o más de los que lo cobraron es un pago que Meta4 no graba, no un error de esos legajos. */
const PARTE_SIN_CONCEPTOS = 0.5;
/** Menos pagos que éstos no prueban que un concepto nunca salga en el recibo: puede ser una fila que falta. */
const PAGOS_QUE_PRUEBAN = 2;
/** El concepto que guarda la cuota del mes de lo que se prorratea. */
const CUOTA_PRORRATEADA = '5030';
/** El concepto con el centro de trabajo del empleado: hay bases que con él dejan a un centro (Tierra del Fuego) sin cálculo de Ganancias. */
const CENTRO_DE_TRABAJO = '223';
/** El aporte sobre el SAC estimado que la Base del Impuesto (5002) resta, acumulado del año, y el SAC estimado del que sale. */
const APORTE_ESTIMADO = '4989', SAC_ESTIMADO = '4996';
/** El porcentaje de cada aporte. El de obra social puede venir sin el Anssal: alcanza para saber lo mínimo que tenía que estimar. */
const PORCENTAJES = { 6005: '610', 6018: '612', 6041: '616' };
const tieneCentro = (p) => /centro de trabajo/i.test(p.nombreConcepto(CENTRO_DE_TRABAJO));

/**
 * Los renglones que se comparan, en el orden de la pantalla. Los números son del producto Meta4 y valen de semilla (D-035):
 * la columna sale del catálogo del paquete, y los totales a los que suma cada concepto, de su nombre.
 *   · `total`: suman los conceptos que las normas mandan a ese total de la liquidación.
 *   · `partes`: el concepto del recibo; si el pago no lo trae, sus componentes. `sac`: el aporte sobre el SAC del recibo
 *     (una manera por cada número que las bases usan para el Anssal del SAC, y otra para las que no lo separan). `aparte`: el
 *     Anssal, que hay bases que descuentan en un renglón propio del recibo, además del 6041 o de los componentes.
 *     `mensual`: el total del aporte en la liquidación. Un descuento que suma ahí y no está en la lista (un ajuste de jubilación) es del aporte.
 *   · `tomado`: el concepto que graba lo que Ganancias tomó. `sacDelAnio`: el que graba, dentro de eso, lo del SAC del año.
 */
export const RENGLONES = [
  { nombre: 'Bruto', total: /^conceptos tributables/, tomado: '4999' },
  { nombre: 'Jubilación y ley 19.032', partes: [
    { recibo: '6005', componentes: ['6000', '6002', '6003'], sac: [['6002']], sacDelAnio: '4992', mensual: /^total mensual jubilacion/, tomado: '6015' },
    { recibo: '6018', componentes: ['6010', '6012', '6013'], sac: [['6012']], sacDelAnio: '4993', mensual: /^total mensual ley/, tomado: '6017' }] },
  { nombre: 'Cuota sindical', total: /^total mensual (ded )?(sindic|otras ded)/, sacDelAnio: '4991', tomado: '6070' },
  { nombre: 'Obra social', partes: [
    { recibo: '6041', componentes: ['6030', '6034', '6035', '6044'], sac: [['6034'], ['6034', '6043'], ['6034', '6044']], aparte: ['6039', '6043', '6044'], sacDelAnio: '4994', mensual: /^total mensual obra social/, tomado: '6040' }] },
  { nombre: 'Retención de Ganancias', partes: [{ recibo: '5010', componentes: [], sac: [], tomado: '5010' }] },
];
const BRUTO = RENGLONES[0];
/** Un renglón con sus aportes por separado, o él mismo si es uno solo. */
export const partes = (r) => r.partes || [r];
/** Los números del Anssal son otra cosa en algunas bases (vales de comedor, plan de salud): vale el que se llama así. */
const esAnssal = (p, cod) => /anssal/i.test(p.nombreConcepto(cod));
const esAparte = (p, parte, cod) => !!parte.aparte?.includes(cod) && esAnssal(p, cod);
/** Los conceptos con los que se arma una parte en un pago: el del recibo o sus componentes, nunca los dos, más el Anssal si el recibo lo trae aparte. `esAjuste(cod, parte)`: el descuento que la base manda al total de ese aporte. */
export const conceptosDeParte = (p, parte, items, esAjuste) => [...items.keys()].filter(cod => cod === parte.recibo
  || ((parte.componentes.includes(cod) || esAjuste(cod, parte)) && !items.has(parte.recibo)) || esAparte(p, parte, cod));
/** Los números que ya tienen su lugar en un renglón: no son un ajuste aunque sumen al total del aporte. */
const CONOCIDOS = new Set(RENGLONES.flatMap(partes).flatMap(x => [x.recibo, ...(x.componentes || []), ...(x.aparte || []), x.tomado, x.sacDelAnio]));
const tomadosDe = (r) => partes(r).map(x => x.tomado);
/** Haberes que no entran a Ganancias por lo que son: el anticipo se descuenta después y la indemnización por antigüedad está exenta. */
const NO_ENTRA_BIEN = /anticipo(?!.*aument)|indemniz\w* .*antig|antig\w* .*indemniz/i;

const idNum = (v) => String(v ?? '').trim().replace(/\.0+$/, '');
const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const dia = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export const chequeoTotales = (p) => (p.totalesPorNombre(n => BRUTO.total.test(n)).length ? null
  : 'la tabla totales no trae el de los conceptos que pagan Ganancias («Conceptos Tributables»), y sin él no se sabe qué concepto entra');
const chequeoBruto = (p) => (p.colConcepto(BRUTO.tomado) ? null : p.faltaConcepto(BRUTO.tomado, 'Bruto que tomó Ganancias'));

export const NECESIDADES_GANANCIAS = {
  m4p_ganancias: {
    tablas: ['acumulado_largo', 'i_acumulado', 'conceptos', 'totales', 'normas'], meses: 1, anclas: ['ganancias'],
    chequeos: [chequeoTotales, chequeoBruto],
    opcionales: [
      { tabla: 'fases_alta', falta: p => !p.tablas.fases_alta,
        sinElla: 'no reconoce las bajas: el aporte sobre el SAC que Ganancias tiene que tomar en la liquidación final sólo se controla al cierre del año' },
      { tabla: 'rl_fechas',
        sinElla: 'para el aporte sobre el SAC del año usa la fecha del pago y no la de pago de Ganancias: a mes vencido, el pago de diciembre es del año siguiente' },
      { tabla: 'formulas_vigentes', falta: p => !p.hayFormulas && tieneCentro(p),
        sinElla: 'no se sabe si Meta4 deja a algún centro de trabajo sin cálculo de Ganancias: marca a esos legajos como si Ganancias no les hubiera tomado nada' },
      { tabla: 'hist_empresas', falta: p => !p.tablas.hist_empresas && centrosSinCalculo(p).length > 0,
        sinElla: 'no separa por empresa a los legajos del centro de trabajo al que Meta4 no le calcula Ganancias: puede marcarlos como si no les hubiera tomado nada' },
    ],
    pide: [], archivos: [],
    enAxton: NECESITA_EN_AXTON,
  },
};

/** Los conceptos del recibo de un mes (o de un año, con 'AAAA'): por legajo, pago e imputación, y qué conceptos dejan alguna fila en el paquete. */
export function leerRecibos(p, period) {
  const recibos = new Map();             // 'legajo|pago|imputación' → Map(concepto → importe)
  const conFila = new Set();
  const tipos = new Map();               // concepto → H (haber) o D (descuento)
  let ilegibles = 0;
  for (const f of p.tablas.i_acumulado) {
    if (String(f.TIPO ?? '').trim() === 'U') continue;     // unidades (días, horas), no plata
    const cod = idNum(f.ID_CONCEPTO);
    conFila.add(cod);
    const pago = fechaPaquete(f.FEC_PAGO), v = numPaquete(f.IMPORTE);
    if (pago && !pago.startsWith(period)) continue;
    if (!pago || v === null) { ilegibles++; continue; }
    tipos.set(cod, String(f.TIPO ?? '').trim());
    const k = `${p.keyFn(f.ID_EMPLEADO)}|${pago}|${fechaPaquete(f.FEC_IMPUTACION) ?? ''}`;
    if (!recibos.has(k)) recibos.set(k, new Map());
    sumar(recibos.get(k), cod, v);
  }
  return { recibos, conFila, tipos, ilegibles };
}

/** A qué totales de la liquidación suma cada concepto, según el bitmap de su norma del mes, la última que empezó (posición = id del total − 1). */
export function marcas(p, period) {
  const ids = (prueba) => p.totalesPorNombre(prueba);
  const quiere = {
    haberes: ids(n => n === 'haberes'), prorratea: ids(n => /^haberes imp(onibles)? prorr/.test(n)), sac: ids(n => /^s ?a ?c pagados?\b/.test(n)), exento: ids(n => /^conceptos exentos/.test(n)),
    seguro: ids(n => /^total mensual seguro vida/.test(n)), sepelio: ids(n => /^total mensual seguro sepelio/.test(n)),
    prepaga: ids(n => /^ig total diferencia plan de salud/.test(n)),
  };
  RENGLONES.forEach((r, i) => { if (r.total) quiere[i] = ids(n => r.total.test(n)); });
  for (const x of RENGLONES.flatMap(partes)) if (x.mensual) quiere[x.recibo] = ids(n => x.mensual.test(n));
  const de = new Map(), sonTotal = new Set();
  const inicio = (f) => (fechaPaquete(f.FEC_INICIO_VALIDEZ) ?? '').slice(0, 7);
  const ultima = new Map();
  for (const f of p.tablas.normas) {
    const cod = idNum(f.ID_CONCEPTO), desde = fechaPaquete(f.FEC_INICIO_VALIDEZ) ?? '';
    if (inicio(f) <= period && desde >= (ultima.get(cod) ?? '')) ultima.set(cod, desde);
  }
  for (const f of p.tablas.normas) {
    if (ultima.get(idNum(f.ID_CONCEPTO)) !== (fechaPaquete(f.FEC_INICIO_VALIDEZ) ?? '')) continue;
    const cod = idNum(f.ID_CONCEPTO), bm = String(f.SALIDA_TOTAL ?? '');
    if (String(f.ID_TOTAL ?? '').trim()) sonTotal.add(cod);
    if (!de.has(cod)) de.set(cod, new Set());
    for (const [k, xs] of Object.entries(quiere)) if (xs.some(id => bm[id - 1] === '1')) de.get(cod).add(k);
  }
  const suma = (cod, k) => !!de.get(cod)?.has(String(k));
  const esAjuste = (cod, parte) => !!parte.mensual && !CONOCIDOS.has(cod) && !sonTotal.has(cod) && suma(cod, parte.recibo);
  return { suma, esAjuste, hayTotal: (k) => quiere[k].length > 0, hayNorma: (cod) => de.has(cod), codigos: [...de.keys()], sonTotal };
}

/** La fecha de pago de Ganancias de cada pago: 'legajo|pago|imputación' → fecha. Sin `rl_fechas`, vacío: vale la del pago. */
function fechasDeGanancias(p) {
  const out = new Map();
  for (const r of p.tablas.rl_fechas || []) {
    if (String(r.columna ?? '').trim().toUpperCase() !== 'FECHA_PAGO_IG_ST') continue;
    const f = fechaPaquete(r.valor);
    if (f) out.set(`${p.keyFn(r.legajo)}|${fechaPaquete(r.fec_pago)}|${fechaPaquete(r.fec_imputacion) ?? ''}`, f);
  }
  return out;
}

/** Los centros de trabajo para los que la fórmula del Bruto que toma Ganancias corta en cero. */
function centrosSinCalculo(p) {
  if (!tieneCentro(p)) return [];
  const corte = new RegExp(`\\bsi\\s+[@#]${CENTRO_DE_TRABAJO}\\s*=\\s*"([^"]+)"\\s+entonces\\s+acaba\\s*\\(\\s*0\\s*\\)`, 'gi');
  return [...new Set([...p.textoFormula(BRUTO.tomado).matchAll(corte)].map(x => x[1]))];
}

/**
 * La fórmula del Bruto que toma Ganancias puede cortar en cero para un centro de trabajo. El paquete no dice el centro de cada legajo, así
 * que se reconocen por lo que se ve: no se les tomó nada en ningún mes, y a la mitad o más de los que cobraron en su empresa les pasa lo mismo.
 */
function sinCalculoPorCentro(p, period, legajos, sinNadaEnElMes, tomoAlgo) {
  const centros = centrosSinCalculo(p);
  const exceptuados = new Set(), porEmpresa = new Map();
  if (!centros.length) return { centros, exceptuados };
  for (const k of legajos) {
    const empresa = p.empresaDe(k, period) ?? '';
    if (!porEmpresa.has(empresa)) porEmpresa.set(empresa, { todos: 0, sin: [] });
    const g = porEmpresa.get(empresa);
    g.todos++;
    if (sinNadaEnElMes(k) && !p.mesesConPagos.some(m => p.entradas(k, m).some(tomoAlgo))) g.sin.push(k);
  }
  for (const g of porEmpresa.values()) if (g.sin.length > 1 && g.sin.length / g.todos >= PARTE_SIN_CONCEPTOS) g.sin.forEach(k => exceptuados.add(k));
  return { centros, exceptuados };
}

function calcularConMeta4(p, period, notasBase) {
  const error = (texto) => ({ controlId: ID, period, filas: [], error: `Sin controlar: ${texto}` });
  const { recibos, conFila, tipos, ilegibles } = leerRecibos(p, period);
  const m = marcas(p, period);
  const col = (cod) => p.colConcepto(cod);
  const deConcepto = (cod) => `${cod} ${p.nombreConcepto(cod)}`.trim();

  // Un aporte o la cuota sindical que esta base no graba en el acumulado largo no se compara, y se dice.
  const comparados = RENGLONES.filter(r => tomadosDe(r).every(col));
  const sinColumna = RENGLONES.filter(r => !comparados.includes(r) && r !== BRUTO);
  const colsTomado = new Set(comparados.flatMap(tomadosDe).map(col));

  const veces = (c) => [...p.todasLasEntradas()].filter(e => hay(e.cols.get(c))).length;
  const delSacDelAnio = new Set(RENGLONES.flatMap(partes).map(x => x.sacDelAnio));
  /** Un concepto que entra a Ganancias y nunca deja fila en `i_acumulado` (la cuota prorrateada, el plan de salud): se lee de su columna, si es sólo suya. */
  const porColumna = m.codigos.filter(cod => !conFila.has(cod) && !m.sonTotal.has(cod) && !delSacDelAnio.has(cod)).flatMap(cod => {
    const r = comparados.find(x => x.total && m.suma(cod, RENGLONES.indexOf(x)));
    const c = r && col(cod);
    return c && !colsTomado.has(c) && p.conceptosDeColumna(c).length === 1 ? [{ cod, r, col: c }] : [];
  });
  /** Los que aparecen muy poco para saberlo: no se leen, y si son la diferencia de un legajo se dice. */
  const sinProbar = porColumna.filter(x => veces(x.col) < PAGOS_QUE_PRUEBAN);
  const esAjuste = (cod, parte) => tipos.get(cod) === 'D' && m.esAjuste(cod, parte);
  const esDeParte = (x, cod) => x.recibo === cod || esAjuste(cod, x) || x.componentes.includes(cod) || esAparte(p, x, cod);
  /** Los renglones a los que va un concepto. */
  const va = (cod, l) => l?.ajustesAparte.has(cod) ? [] : comparados.filter(r => (r.partes ? r.partes.some(x => esDeParte(x, cod)) : m.suma(cod, RENGLONES.indexOf(r))));

  /**
   * Las maneras de armar el aporte sobre el SAC de una parte. El segundo concepto es el Anssal, sólo en las bases que así lo llaman; al que
   * lo tiene descontado (`tiene`) le corresponde con él: sin el Anssal no está completo.
   */
  const aportesDelSac = (parte, tiene) => {
    const conAnssal = (parte.sac || []).filter(([, anssal]) => anssal && esAnssal(p, anssal) && tiene(anssal));
    return conAnssal.length ? conAnssal : (parte.sac || []).filter(cods => cods.length === 1);
  };

  // ── Lo liquidado y lo tomado de cada legajo ──────────────────────────────
  const pagos = [];                      // { legajo, pago, cols, items }
  for (const l of p.liquidados(period)) {
    const juntos = new Map();
    for (const e of p.entradas(l, period)) {
      const k = `${l}|${e.pago}|${e.imput ?? ''}`;
      if (!juntos.has(k)) juntos.set(k, { legajo: l, pago: e.pago, imput: e.imput, cols: new Map(), items: recibos.get(k) || null });
      for (const [c, v] of e.cols) sumar(juntos.get(k).cols, c, v);
    }
    pagos.push(...juntos.values());
  }
  const tomoAlgo = (x) => [...colsTomado].some(c => hay(x.cols.get(c)));
  const delAnio = (x, parte) => (parte.sacDelAnio && x.cols.get(col(parte.sacDelAnio))) || 0;
  /** Un pago sin recibo que sólo toma los aportes del SAC del año (la liquidación de fin de año): no hay nada para comparar. */
  const soloSacDelAnio = (x) => !x.items && comparados.every(r => partes(r).every(y => !difiere((x.cols.get(col(y.tomado)) || 0) - delAnio(x, y))));
  const cierranElAnio = pagos.filter(x => tomoAlgo(x) && soloSacDelAnio(x));
  // Pagos de los que no hay conceptos del recibo: no hay contra qué comparar.
  const porFecha = new Map();
  for (const x of pagos) {
    if (!tomoAlgo(x) || soloSacDelAnio(x)) continue;
    if (!porFecha.has(x.pago)) porFecha.set(x.pago, { con: new Set(), sin: new Set() });
    porFecha.get(x.pago)[x.items ? 'con' : 'sin'].add(x.legajo);
  }
  const sinConceptos = [...porFecha].filter(([, x]) => x.sin.size / (x.con.size + x.sin.size) >= PARTE_SIN_CONCEPTOS).sort();
  const noCompara = new Set(sinConceptos.map(([f]) => f));

  const legajo = new Map();              // legajo → { porConcepto, liq, tom, sac, anio, enOtroAnio, sinItems, sinRecibo }: los importes van por renglón o por su parte
  const nombresDeSac = new Set(), prorrateados = new Set();
  /** Los conceptos de una parte que son del mes y no del SAC. */
  const delMes = (y) => [...(y.componentes || []), ...(y.aparte || []).filter(c => esAnssal(p, c))].filter(c => !(y.sac || []).flat().includes(c));
  /**
   * Lo imputado a un año anterior puede llevarse parte del aporte sobre el SAC: queda guardado ahí, y lo que esa fila no tomó no lo toma
   * Ganancias de este año. Salvo que la fila de este año del mismo pago haya tomado, además de lo suyo, justo ese importe.
   */
  const sinTomar = (x, y, k = x.legajo) => {
    const anio = period.slice(0, 4), esDeAntes = (e) => !!e.imput && e.imput.slice(0, 4) < anio;
    const deSac = (e) => (e.cols.get(col(y.tomado)) || 0) - delMes(y).reduce((u, c) => u + (e.cols.get(col(c)) || 0), 0);   // lo tomado, sin el aporte del mes
    const quedo = (e) => Math.max(0, delAnio(e, y) - deSac(e)), v = esDeAntes(x) ? quedo(x) : 0;
    if (!difiere(v) || !y.componentes) return v;
    const delPago = p.entradas(k, x.pago.slice(0, 7)).filter(e => e.pago === x.pago);
    const deMas = delPago.filter(e => !esDeAntes(e)).reduce((t, e) => t + deSac(e) - delAnio(e, y), 0);
    return difiere(deMas - delPago.filter(esDeAntes).reduce((t, e) => t + quedo(e), 0)) ? v : 0;
  };
  const deOtroAnio = (x) => comparados.flatMap(partes).some(y => difiere(sinTomar(x, y)));
  const conAjusteAparte = new Set();
  for (const x of pagos) {
    if (!x.items && !deOtroAnio(x) && (noCompara.has(x.pago) || !tomoAlgo(x) || soloSacDelAnio(x))) continue;
    if (!legajo.has(x.legajo)) legajo.set(x.legajo, { porConcepto: new Map(), liq: new Map(), tom: new Map(), sac: new Map(), anio: new Map(), enOtroAnio: new Map(), sinItems: [], sinRecibo: [], ajustesAparte: new Set() });
    const l = legajo.get(x.legajo);
    if (!x.items && !(deOtroAnio(x) && !tomoAlgo(x))) l.sinItems.push(x.pago);
    const items = new Map(x.items || []);
    for (const y of porColumna) {
      const v = x.cols.get(y.col);
      if (hay(v)) { if (sinProbar.includes(y)) l.sinRecibo.push({ ...y, v }); else items.set(y.cod, v); }
    }
    for (const r of comparados) {
      if (r.total) {
        for (const cod of items.keys()) if (m.suma(cod, RENGLONES.indexOf(r))) sumar(l.liq, r, items.get(cod));
        sumar(l.tom, r, x.cols.get(col(r.tomado)) || 0);
        sumar(l.anio, r, delAnio(x, r));
        continue;
      }
      for (const parte of r.partes) {
        const usa = conceptosDeParte(p, parte, items, esAjuste);
        // Con el total del aporte en el recibo no se sabe si el ajuste ya está adentro: va aparte sólo si así da justo lo que se tomó.
        const ajustes = items.has(parte.recibo) ? [...items.keys()].filter(cod => esAjuste(cod, parte)) : [];
        const falta = (x.cols.get(col(parte.tomado)) || 0) - usa.reduce((t, cod) => t + items.get(cod), 0);
        if (ajustes.length && difiere(falta) && !difiere(falta - ajustes.reduce((t, cod) => t + items.get(cod), 0))) { usa.push(...ajustes); conAjusteAparte.add(x.legajo); }
        else for (const cod of ajustes) l.ajustesAparte.add(cod);
        for (const cod of usa) sumar(l.liq, parte, items.get(cod));
        // El detalle de un aporte que ya se contó por su total no se lista dos veces.
        for (const cod of parte.componentes) if (!usa.includes(cod)) items.delete(cod);
        sumar(l.tom, parte, x.cols.get(col(parte.tomado)) || 0);
        sumar(l.anio, parte, delAnio(x, parte));
        if (difiere(sinTomar(x, parte))) l.enOtroAnio.set(parte, [...(l.enOtroAnio.get(parte) || []), { mes: `${x.imput.slice(5, 7)}/${x.imput.slice(0, 4)}`, v: sinTomar(x, parte) }]);
        for (const c of new Set((parte.sac || []).flat())) sumar(l.sac, c, x.cols.get(col(c)) || 0);
      }
    }
    for (const [cod, v] of items) {
      sumar(l.porConcepto, cod, v);
      if (hay(v) && m.suma(cod, 'sac')) nombresDeSac.add(cod);
      if (hay(v) && m.suma(cod, 'prorratea')) prorrateados.add(cod);
    }
  }
  const suma = (mapa, r) => centavos(partes(r).reduce((t, x) => t + (mapa.get(x) || 0), 0));
  const cobro = (l) => comparados.some(r => partes(r).some(x => hay(l.liq.get(x))));
  const tomo = (l) => comparados.some(r => partes(r).some(x => hay(l.tom.get(x))));
  const legajos = [...legajo.keys()].filter(k => cobro(legajo.get(k)) || tomo(legajo.get(k))).sort(porNumero);

  // Sin los conceptos del recibo no hay control: no se muestra un resultado con la mitad de la gente afuera.
  const conTomado = new Set(pagos.filter(x => tomoAlgo(x) && !soloSacDelAnio(x)).map(x => x.legajo));
  const comparables = [...conTomado].filter(k => legajo.has(k) && cobro(legajo.get(k))).length;
  if (conTomado.size && comparables / conTomado.size <= PARTE_SIN_CONCEPTOS) {
    return error(`de ${conTomado.size - comparables} de los ${conTomado.size} legajos a los que Ganancias les tomó importes, el paquete no trae los conceptos liquidados (tabla i_acumulado). Si la liquidación del mes está cerrada, pedí el paquete de nuevo.`);
  }
  if (!legajos.length) return error('ningún legajo del mes tiene conceptos que entren a Ganancias ni importes tomados.');

  // ── Las diferencias ──────────────────────────────────────────────────────
  const susConceptos = (l, prueba) => [...l.porConcepto].filter(([cod, v]) => hay(v) && prueba(cod)).map(([cod, v]) => ({ cod, texto: `${deConcepto(cod)} ${pesos(v)}` }));
  /** El concepto que explica solo la diferencia: uno que se tomó en este renglón y no iba, o uno que iba y no se tomó. */
  const explicar = (l, r, dif) => {
    const suelto = l.sinRecibo.find(x => x.r === r && !difiere(x.v - dif));
    if (suelto) return { caso: `${deConcepto(suelto.cod)}: se tomó en ${r.nombre} y no está en el recibo`, obs: `Coincide con el importe de ${deConcepto(suelto.cod)}, que está en el acumulado y no entre los conceptos del recibo. Fijate si es un concepto que Meta4 no imprime o si falta en la liquidación.` };
    const posibles = [];
    for (const [cod, v] of l.porConcepto) {
      if (!difiere(v)) continue;
      const suyos = va(cod, l), iba = suyos.includes(r);
      if (difiere(iba ? v + dif : v - dif)) continue;
      posibles.push({ cod, caso: `${deConcepto(cod)}: ${iba ? 'no se tomó' : 'se tomó'} en ${r.nombre}`,
        obs: `Coincide con el importe de ${deConcepto(cod)}: ${iba ? 'por cómo está configurado en Meta4 va a este renglón, y Ganancias no lo tomó acá.'
          : `por cómo está configurado en Meta4 ${suyos.length ? `va a ${suyos.map(x => x.nombre).join(' y ')}` : 'no entra a Ganancias'}, y Ganancias lo tomó acá.`} Fijate si el concepto se cambió después de liquidar.` });
    }
    const [x, ...otros] = posibles;
    return x ? { caso: x.caso, obs: `${x.obs}${otros.length ? ` También es el importe de ${lista(otros.map(o => deConcepto(o.cod)))}.` : ''}` } : null;
  };
  /** El aporte sobre el SAC que se le descontó en el mes, de cada manera en que la base lo puede guardar. */
  const sacDe = (l, parte) => aportesDelSac(parte, c => hay(l.sac.get(c))).map(cods => cods.reduce((t, c) => t + (l.sac.get(c) || 0), 0));
  const difDe = (l, parte) => (l.tom.get(parte) || 0) - (l.liq.get(parte) || 0);
  /**
   * Las partes en las que este mes Ganancias tomó el aporte sobre el SAC con el recibo: así le quedó a la mayoría de los que
   * lo tienen, sin las bajas (la final lo toma siempre) ni los que lo deducen estimado. En ésas, al que no se lo tomó le falta.
   */
  const seFue = (k) => { const f = p.fases.get(k)?.at(-1); return f?.baja && f.baja.slice(0, 7) <= p.mesesConPagos.at(-1) ? f.baja : null; };
  // El año es el de la fecha de pago de Ganancias: a mes vencido, el pago de diciembre es del año siguiente.
  const fechasIg = fechasDeGanancias(p);
  const fechaIg = (k, e) => fechasIg.get(`${k}|${e.pago}|${e.imput ?? ''}`) ?? e.pago;
  const anioDelPago = (k, e) => fechaIg(k, e).slice(0, 4);
  /**
   * El aporte sobre el SAC estimado que dedujo el último pago de `meses` (del año de Ganancias `anio`, si se pide), o null si no dedujo. Se mira
   * lo imputado al mes de pago, que es donde está la cuenta. Es un acumulado del año: si bajó de un pago a otro arrancó de nuevo, y lo de
   * antes se perdió. En una final no vale: ahí tiene que estar el real.
   */
  const estimadoDe = (k, meses, anio) => {
    if (seFue(k) || !col(APORTE_ESTIMADO)) return null;
    const juntas = new Map();            // un pago puede venir en dos tipos de pago
    for (const m of p.mesesConPagos.filter(x => x <= meses.at(-1))) for (const e of p.entradas(k, m)) {
      if ((e.imput ?? e.pago).slice(0, 7) !== m) continue;
      const q = `${fechaIg(k, e)}|${e.pago}`, y = juntas.get(q) || { ig: fechaIg(k, e), pago: e.pago, v: 0, sac: 0 };
      y.v += e.cols.get(col(APORTE_ESTIMADO)) || 0; y.sac += e.cols.get(col(SAC_ESTIMADO)) || 0;
      juntas.set(q, y);
    }
    const suyos = [...juntas].sort(([a], [b]) => a.localeCompare(b)).map(([, y]) => y);
    const ultimo = suyos.findLast(y => meses.includes(y.pago.slice(0, 7)) && (!anio || y.ig.startsWith(anio)));
    if (!ultimo || !(ultimo.v > TOLERANCIA)) return null;
    return suyos.some(y => y.ig.slice(0, 4) === ultimo.ig.slice(0, 4) && `${y.ig}|${y.pago}` < `${ultimo.ig}|${ultimo.pago}` && y.v > ultimo.v + TOLERANCIA) ? null : ultimo;
  };
  /**
   * ¿El aporte sobre el SAC de este mes entra a Ganancias estimado? El estimado no puede ser menos que los porcentajes de los aportes por el SAC
   * estimado, con el tope que se alcance a ver: lo que se le descontó es de medio año, así que por mes le toca un sexto. Si la base no trae
   * los porcentajes o el SAC estimado, vale esa segunda cuenta sola. Como el SAC estimado también puede estar mal, y ahí los dos salen mal
   * juntos, nunca puede ser menos que la mitad de la segunda: con los aumentos del año el promedio queda abajo, pero no tanto. Si alguna de las partes ya la tomó con el recibo, el estimado encima la deduce dos veces: ése no vale.
   */
  const estimado = new Set([...legajo].filter(([k, l]) => {
    const x = estimadoDe(k, [period]);
    if (!x) return false;
    const suyas = comparados.flatMap(partes).map(parte => ({ parte, v: Math.max(0, ...sacDe(l, parte)) })).filter(y => hay(y.v));
    const pct = suyas.reduce((t, { parte }) => t + (p.entradas(k, period).map(e => e.cols.get(col(PORCENTAJES[parte.recibo]))).find(hay) || 0), 0);
    if (!suyas.length || suyas.some(({ parte, v }) => difiere(difDe(l, parte) + v))) return false;
    const mes = Math.min(Number(x.ig.slice(5, 7)), Number(x.pago.slice(5, 7)));
    const porMes = suyas.reduce((t, y) => t + y.v, 0) * mes / 6;
    return x.v >= Math.max(porMes / 2, Math.min(x.sac * pct / 100 || Infinity, porMes)) - TOLERANCIA;
  }).map(([k]) => k));
  const conElRecibo = new Set(comparados.flatMap(partes).filter(parte => {
    let con = 0, sin = 0;
    for (const [k, l] of legajo) {
      if (seFue(k) || estimado.has(k)) continue;
      const sacs = sacDe(l, parte).filter(difiere);
      if (sacs.length && !difiere(difDe(l, parte))) con++;
      else if (sacs.some(v => !difiere(difDe(l, parte) + v))) sin++;
    }
    return con > sin;
  }));
  /**
   * Cuánto de la diferencia de una parte es por cómo toma Meta4 el aporte sobre el SAC, si la explica entera; 0 si no. En el
   * mes en que toma el de todo el año, sobra ése y falta el del recibo; en los demás, falta el del recibo. Si lo que tomó es menos
   * que lo descontado en este mes, no es el de todo el año: es el del mes, tomado en parte, y es una diferencia.
   */
  const delSac = (l, parte, k) => {
    const dif = difDe(l, parte), anio = l.anio.get(parte) || 0;
    if (!difiere(dif) || (!anio && conElRecibo.has(parte) && !estimado.has(k))) return 0;
    return (parte.sac?.length ? sacDe(l, parte) : [0]).filter(sac => !hay(anio) || anio > sac - TOLERANCIA).map(sac => anio - sac).find(v => hay(v) && !difiere(dif - v)) || 0;
  };

  const cuentas = new Map();             // legajo → lo que se comparó, para los que dieron bien
  const filas = [], conAporteSac = new Set(), conAporteDelAnio = new Set(), conEstimado = new Set();
  const totales = new Map(comparados.map(r => [r, { liq: 0, tom: 0 }]));
  const { centros, exceptuados } = sinCalculoPorCentro(p, period, legajos, k => cobro(legajo.get(k)) && !tomo(legajo.get(k)), tomoAlgo);
  for (const k of legajos) {
    if (exceptuados.has(k)) continue;
    const l = legajo.get(k);
    const faltaPago = l.sinItems.length ? ` Del pago del ${lista([...new Set(l.sinItems)].sort().map(dia))} el paquete no trae sus conceptos liquidados, y a los demás legajos sí: la diferencia puede venir de ahí.` : '';
    for (const r of comparados) { const t = totales.get(r); t.liq += suma(l.liq, r); t.tom += suma(l.tom, r); }
    if (!tomo(l)) {
      const suyos = susConceptos(l, cod => va(cod, l).length);
      filas.push({ legajo: k, renglon: 'Todos', liquidado: null, tomado: null, dif: null, alerta: true,
        caso: suyos.length === 1 ? `${deConcepto(suyos[0].cod)}: Ganancias no lo tomó` : 'cobró y Ganancias no tomó nada',
        obs: `Por cómo están configurados los conceptos, le entra a Ganancias ${lista(suyos.map(x => x.texto))}, y en el acumulado no figura con ningún importe tomado en el mes.` });
      continue;
    }
    if (!cobro(l)) {
      const suyos = susConceptos(l, () => true);
      filas.push({ legajo: k, renglon: 'Todos', liquidado: null, tomado: null, dif: null, alerta: true,
        caso: suyos.length ? 'Ganancias tomó importes y lo liquidado no entra o da cero' : 'Ganancias tomó importes y no tiene conceptos liquidados',
        obs: `Ganancias tomó ${comparados.filter(r => hay(suma(l.tom, r))).map(r => `${r.nombre} ${pesos(suma(l.tom, r))}`).join('; ')}. ${suyos.length ? `Lo que cobró no entra a Ganancias o suma cero: ${lista(suyos.map(x => x.texto))}.` : ''}${faltaPago}`.trim() });
      continue;
    }
    const cuenta = comparados.map(r => [r.nombre, suma(l.liq, r), suma(l.tom, r), centavos(suma(l.tom, r) - suma(l.liq, r))]).filter(([, liq, tom]) => hay(liq) || hay(tom));
    cuentas.set(k, cuenta);
    for (const r of comparados) {
      const deSac = partes(r).reduce((t, x) => t + delSac(l, x, k), 0);
      if (deSac) (partes(r).some(x => l.anio.get(x)) ? conAporteDelAnio : estimado.has(k) ? conEstimado : conAporteSac).add(k);
      const liq = suma(l.liq, r), tom = suma(l.tom, r), dif = centavos(tom - liq);
      // Las dos partes de un renglón se miran por separado: que se compensen no las arregla.
      const mal = partes(r).filter(x => difiere(difDe(l, x)) && !delSac(l, x, k));
      if (!mal.length) continue;
      const explicarSac = () => {
        const afuera = mal.flatMap(x => l.enOtroAnio.get(x) || []), v = centavos(afuera.reduce((t, x) => t + x.v, 0)), meses = lista([...new Set(afuera.map(x => x.mes))]);
        if (v && mal.every(x => !difiere(difDe(l, x) + (l.enOtroAnio.get(x) || []).reduce((t, o) => t + o.v, 0)))) return { caso: `aporte sobre el SAC imputado a ${meses}: Ganancias no lo tomó`,
          obs: `En lo que este pago tiene con imputación a ${meses}, Ganancias de ${period.slice(0, 4)} dejó sin deducir ${pesos(v)} de aporte sobre el SAC. Fijate si se corrige en otro pago del año.` };
        if (mal.every(x => !hay(l.anio.get(x)) && sacDe(l, x).some(sac => hay(sac) && !difiere(difDe(l, x) + sac)))) return { caso: 'aporte sobre el SAC: Ganancias no lo tomó',
          obs: `Son los ${pesos(-mal.reduce((t, x) => t + difDe(l, x), 0))} de aporte sobre el SAC que se le descontaron en este mes. A la mayoría Ganancias se los tomó en el mismo mes. Fijate si se toman en otro pago del año.` };
        const tomado = mal.reduce((t, x) => t + (l.anio.get(x) || 0), 0);
        return mal.every(x => hay(l.anio.get(x)) && sacDe(l, x).some(sac => !difiere(difDe(l, x) - l.anio.get(x) + sac))) ? { caso: 'aporte sobre el SAC: Ganancias lo tomó en parte',
          obs: `De los ${pesos(tomado - mal.reduce((t, x) => t + difDe(l, x), 0))} de aporte sobre el SAC que se le descontaron en este mes, Ganancias tomó ${pesos(tomado)}. Fijate si el resto se toma en otro pago del año.` } : null;
      };
      const porQue = explicarSac() || explicar(l, r, centavos(dif - deSac));
      const van = susConceptos(l, cod => va(cod, l).includes(r)).map(x => x.texto);
      filas.push({ legajo: k, renglon: r.nombre, liquidado: liq, tomado: tom, dif, alerta: true,
        caso: porQue?.caso || `${r.nombre}: no coincide`,
        obs: (porQue?.obs || (van.length ? `A este renglón van: ${lista(van)}. Ninguno explica solo la diferencia.` : 'No se le liquidó ningún concepto que vaya a este renglón.'))
          + (deSac ? ` De la diferencia, ${pesos(deSac)} es el aporte sobre el SAC, que Meta4 toma aparte: quedan ${pesos(dif - deSac)} sin explicar.` : '') + faltaPago });
    }
  }

  // ── El aporte sobre el SAC del año, en el último pago del año o de la baja ──
  const anioDe = period.slice(0, 4);
  const aMesVencido = [...fechasIg].some(([k, f]) => f.slice(0, 4) > k.split('|')[1].slice(0, 4));
  const ultimoMes = p.mesesConPagos.at(-1);
  const conSac = comparados.flatMap(r => partes(r).filter(x => x.sac?.length && col(x.sacDelAnio)).map(parte => ({ r, parte })));
  /** Sin nadie en todo el paquete, la base no lo guarda aparte y no hay con qué controlarlo. */
  const guardaElDelAnio = conSac.some(({ parte }) => veces(col(parte.sacDelAnio)));
  const conOtraEmpresa = new Set(), estimadoDelAnio = new Set();
  const cierran = [];                    // { anio, entero, legajos } de los que tienen en este mes el último pago del año o de su baja
  let anioCerrado = false;               // el del mes que se controla
  const delPeriodo = guardaElDelAnio ? p.liquidados(period) : [];
  const anios = new Set([anioDe, ...delPeriodo.flatMap(k => p.entradas(k, period).map(e => anioDelPago(k, e)))]);
  for (const anio of [...anios].sort()) {
    const anterior = `${Number(anio) - 1}-12`, mesesDelAnio = p.mesesConPagos;   // el año lo dice la fecha de pago de Ganancias, no el mes
    const entero = p.mesesConPagos[0] <= (aMesVencido ? anterior : `${anio}-01`);
    const suyos = (k) => mesesDelAnio.flatMap(m => p.entradas(k, m).filter(e => anioDelPago(k, e) === anio));
    const enElAnio = (k, cods) => { const cs = cods.map(col).filter(Boolean); return suyos(k).reduce((t, e) => t + cs.reduce((u, c) => u + (e.cols.get(c) || 0), 0), 0); };
    /** El aporte sobre el SAC tomado en el año, sin lo que quedó imputado a un año anterior y no se dedujo. */
    const tomadoEnElAnio = (k, parte) => suyos(k).reduce((t, e) => t + delAnio(e, parte) - sinTomar(e, parte, k), 0);
    /**
     * ¿Lo que Ganancias tomó en todos los pagos del año, menos el aporte del mes, es el del SAC? El que graba lo del SAC (4992 a 4994) es un
     * acumulado: un retroactivo repite lo del pago al que se imputa, y un ajuste posterior puede revertirlo sin que se vea ahí (D-208).
     */
    const cierraConLoTomado = (k, parte, pagado) => !!parte.componentes && !!col(parte.tomado)
      && !difiere(suyos(k).reduce((t, e) => t + (e.cols.get(col(parte.tomado)) || 0) - delMes(parte).reduce((u, c) => u + (e.cols.get(col(c)) || 0), 0), 0) - pagado);
    const loTomo = (k) => conSac.some(({ parte }) => hay(enElAnio(k, [parte.sacDelAnio])));
    const activosConSac = p.liquidados(ultimoMes).filter(k => !seFue(k) && conSac.some(({ parte }) => hay(enElAnio(k, parte.sac[0]))));
    /** El año está cerrado si el paquete llega al siguiente, o si en diciembre ya se le tomó a la mitad o más de los que siguen. */
    const cerrado = ultimoMes.slice(0, 4) > anio || (ultimoMes === `${anio}-12` && activosConSac.length > 0
      && activosConSac.filter(loTomo).length / activosConSac.length >= PARTE_SIN_CONCEPTOS);
    if (anio === anioDe) anioCerrado = cerrado;
    const legajosDelAnio = new Set();
    for (const k of delPeriodo) {
      if (exceptuados.has(k)) continue;
      const pagosDelAnio = suyos(k);
      if (!pagosDelAnio.some(e => e.pago.startsWith(period)) || pagosDelAnio.some(e => e.pago.slice(0, 7) > period)) continue;
      const baja = seFue(k);
      if (!baja && !cerrado) continue;
      // Lo pagado en otra empresa quedó afuera del corte: el año de ese legajo no está entero.
      if (mesesDelAnio.some(m => p.entradasFuera(k, m).some(e => anioDelPago(k, e) === anio))) { conOtraEmpresa.add(k); continue; }
      // Si la liquidación anual no se hizo, lo que falta tomar tiene que entrar en lo estimado en el último pago del año.
      const est = estimadoDe(k, p.mesesConPagos.filter(m => m <= period), anio);
      const falta = conSac.reduce((t, { parte }) => t + enElAnio(k, aportesDelSac(parte, c => hay(enElAnio(k, [c])))[0]) - tomadoEnElAnio(k, parte), 0);
      for (const r of comparados) {
        const mal = [];
        for (const { parte } of conSac.filter(x => x.r === r)) {
          const tomado = centavos(tomadoEnElAnio(k, parte));
          const conceptos = aportesDelSac(parte, c => hay(enElAnio(k, [c]))), pagado = conceptos.map(cods => centavos(enElAnio(k, cods)));
          if (!pagado.some(difiere) && !hay(tomado)) continue;
          legajosDelAnio.add(k);
          // Si el paquete no trae el año entero, el aporte de los meses que faltan no se sabe: sólo se ve si lo tomó.
          if (!(entero ? pagado.some(v => !difiere(v - tomado) || (hay(tomado) && cierraConLoTomado(k, parte, v))) : hay(tomado))) mal.push({ cods: conceptos[0], pagado: pagado[0], tomado });
        }
        if (!mal.length || filas.some(f => f.legajo === k && f.renglon === r.nombre)) continue;
        if (est && est.v >= falta - TOLERANCIA && mal.every(x => x.pagado > x.tomado)) { estimadoDelAnio.add(k); continue; }
        const pagado = centavos(mal.reduce((t, x) => t + x.pagado, 0)), tomado = centavos(mal.reduce((t, x) => t + x.tomado, 0));
        const deDiciembre = [...new Set(pagosDelAnio.filter(e => e.pago.startsWith(anterior)).map(e => e.pago))].sort();
        filas.push({ legajo: k, renglon: r.nombre, liquidado: pagado, tomado, dif: centavos(tomado - pagado), alerta: true,
          caso: hay(tomado) ? 'aporte sobre el SAC del año: no coincide' : 'aporte sobre el SAC: Ganancias no lo tomó',
          obs: `Es ${lista(mal.flatMap(x => x.cods).map(deConcepto))}, con los importes de ${anio}${entero ? '' : ` desde ${p.mesesConPagos[0].slice(5)}/${p.mesesConPagos[0].slice(0, 4)}`}${deDiciembre.length ? `, contando el pago del ${lista(deDiciembre.map(dia))}, que para Ganancias es de ${anio}` : ''}. ${hay(tomado) ? 'Lo que Ganancias tomó en el año no es lo que se le descontó.' : `Se le descontó y Ganancias no lo tomó en ningún pago del año${entero ? '' : ' que trae el paquete'}.`} Este es su último pago ${baja ? `(baja del ${dia(baja)}): si todavía le falta una liquidación, volvé a mirarlo cuando esté.` : 'del año.'}` });
      }
    }
    if (legajosDelAnio.size) cierran.push({ anio, entero, legajos: legajosDelAnio });
  }

  // ── Lo que se paga una vez y entra en cuotas ─────────────────────────────
  if (col(CUOTA_PRORRATEADA)) {
    for (const k of legajos) {
      const bonos = susConceptos(legajo.get(k), cod => m.suma(cod, 'prorratea') && legajo.get(k).porConcepto.get(cod) > 0);
      if (!bonos.length || hay(p.suma(k, period, [col(CUOTA_PRORRATEADA)]))) continue;
      filas.push({ legajo: k, renglon: BRUTO.nombre, liquidado: null, tomado: null, dif: null, alerta: true, caso: 'se paga una vez y entra en cuotas: Ganancias no tomó la cuota',
        obs: `Cobró ${lista(bonos.map(x => x.texto))}, que entra a Ganancias en cuotas, y en el mes no figura ninguna cuota (${deConcepto(CUOTA_PRORRATEADA)}).` });
    }
  }

  // ── Lo que no es de un legajo ────────────────────────────────────────────
  const totalDe = (cod) => [...legajo.values()].reduce((t, l) => t + (l.porConcepto.get(cod) || 0), 0);
  const cobrados = [...new Set([...legajo.values()].flatMap(l => [...l.porConcepto].filter(([, v]) => hay(v)).map(([cod]) => cod)))].sort(porNumero);
  const entra = (cod) => va(cod).length > 0 || ['sac', 'prorratea', 'exento'].some(x => m.suma(cod, x));
  const paraMirar = [], noEntranBien = [];
  const exentos = cobrados.filter(cod => tipos.get(cod) === 'H' && m.suma(cod, 'exento') && !va(cod).length);
  const aviso = (quien, obs, x = {}) => paraMirar.push({ legajo: '', quien, renglon: quien, liquidado: null, tomado: null, dif: null, alerta: false, aviso: true, caso: '', obs, ...x });
  for (const cod of cobrados) {
    const nombre = sinTildes(p.nombreConcepto(cod));
    if (tipos.get(cod) === 'H' && m.suma(cod, 'haberes') && !entra(cod)) {
      if (NO_ENTRA_BIEN.test(nombre)) { noEntranBien.push(deConcepto(cod)); continue; }
      aviso(`Concepto ${deConcepto(cod)}`, 'Es un haber y en Meta4 no está marcado para entrar a Ganancias, ni como exento. Confirmá que sea a propósito.', { liquidado: centavos(totalDe(cod)) });
    }
  }
  const raros = paraMirar.length;
  for (const [f, x] of sinConceptos) {
    const quienes = [...x.sin].sort(porNumero);
    const tomo = comparados.map(r => ({ r, v: centavos(pagos.filter(y => y.pago === f && !y.items).reduce((t, y) => t + tomadosDe(r).reduce((s, c) => s + (y.cols.get(col(c)) || 0), 0), 0)) })).filter(y => hay(y.v));
    aviso(`Pago del ${dia(f)}`, `Ganancias tomó importes en este pago y el paquete no trae sus conceptos liquidados, así que no se comparó. Tomó ${tomo.map(y => `${y.r.nombre} ${pesos(y.v)}`).join('; ')}. ${plural(quienes.length, 'legajo', 'legajos')}: ${lista(quienes, 20)}.`);
  }
  // Conceptos del recibo de un pago que no está en el acumulado: si le pasa a la mitad o más de los de ese pago, se borró; si no, le falta a ese legajo.
  const sinAcumulado = new Map();        // 'pago|imputación' → { estan, faltan: [legajo] }
  for (const [k, conceptos] of recibos) {
    if (![...conceptos.values()].some(hay)) continue;
    const [l, pago, imput] = k.split('|');
    const es = (e) => e.pago === pago && (e.imput ?? '') === imput;
    if (p.entradasFuera(l, period).some(es)) continue;
    const g = sinAcumulado.get(`${pago}|${imput}`) || { estan: 0, faltan: [] };
    if (p.entradas(l, period).some(es)) g.estan++; else g.faltan.push(l);
    sinAcumulado.set(`${pago}|${imput}`, g);
  }
  const seLiquido = (r) => cobrados.some(cod => (r.partes ? r.partes.some(x => esDeParte(x, cod)) : m.suma(cod, RENGLONES.indexOf(r))));
  const borrados = new Set(), sueltos = new Map();   // sueltos: pago → legajos
  for (const [k, g] of sinAcumulado) {
    const seBorro = g.faltan.length > 1 && g.faltan.length / (g.faltan.length + g.estan) >= PARTE_SIN_CONCEPTOS;
    const [pago] = k.split('|');
    if (!seBorro && g.faltan.length && !sueltos.has(pago)) sueltos.set(pago, new Set());
    for (const l of g.faltan) (seBorro ? borrados : sueltos.get(pago)).add(l);
  }
  for (const [pago, ls] of [...sueltos].sort()) {
    aviso(`Pago del ${dia(pago)}`, `${plural(ls.size, 'legajo tiene', 'legajos tienen')} conceptos liquidados en este pago que no están en el acumulado, así que no se compararon: ${lista([...ls].sort(porNumero), 20)}. Puede ser una liquidación que se borró o que Ganancias no la tenga: confirmalo en Meta4.`);
  }

  const notas = [...notasBase];
  notas.push('Lo liquidado es la suma de los conceptos del recibo de los pagos del mes; a qué renglón va cada uno, de cómo está configurado en Meta4; lo tomado, de lo que el cálculo de Ganancias guardó en el acumulado. Diferencias de hasta un peso son redondeo y no se marcan.');
  notas.push(`Totales de los ${legajos.length - exceptuados.size} legajos${exceptuados.size ? ' comparados' : ''}, liquidado y tomado: ${comparados.filter(r => hay(totales.get(r).liq) || hay(totales.get(r).tom))
    .map(r => `${r.nombre}, ${pesos(totales.get(r).liq)} y ${pesos(totales.get(r).tom)}`).join('; ')}.`);
  if (exceptuados.size) notas.push(`A ${plural(exceptuados.size, 'legajo', 'legajos')} Ganancias no le tomó nada en ningún mes del paquete y no se marca: la fórmula de Meta4 no calcula Ganancias al centro de trabajo ${lista(centros.map(c => `«${c}»`))}. El paquete no dice en qué centro está cada uno: confirmá que sean de ése. Son ${[...exceptuados].sort(porNumero).join(', ')}.`);
  if (conAporteSac.size) notas.push(`${plural(conAporteSac.size, 'legajo tiene', 'legajos tienen')} una diferencia en los aportes que es, justa, la del SAC: Meta4 no toma ese aporte con el recibo sino todo junto, en la última liquidación del año o en la final. En el mes no se marca. ${guardaElDelAnio ? 'Que lo haya tomado se controla en ese último pago.' : 'En este paquete a nadie se le tomó todavía, así que no se pudo controlar.'}`);
  const tambienDelAnio = [...estimadoDelAnio].filter(k => !conEstimado.has(k)).length;
  if (conEstimado.size) notas.push(`A ${plural(conEstimado.size, 'legajo', 'legajos')} Ganancias no le tomó con el recibo el aporte sobre el SAC de este mes, y no se marca: Meta4 se lo deduce estimado, un poco cada mes (${deConcepto(APORTE_ESTIMADO)}), y pone el real en la liquidación anual o en la final. Se controló que el estimado no sea menos que el que da la cuenta con sus porcentajes de aportes, ni quede lejos de lo que se le descontó. Que se lo haya restado de la ganancia lo dice «Ganancias: el impuesto recalculado», menos en los que ahí salen sin comparar. Son ${[...conEstimado].sort(porNumero).join(', ')}.`);
  if (estimadoDelAnio.size) notas.push(`A ${plural(estimadoDelAnio.size, 'legajo', 'legajos')} ${tambienDelAnio === estimadoDelAnio.size ? '' : '(contando los de la nota anterior) '}todavía no se le tomó el aporte real sobre el SAC del año, y no se marca: en su último pago del año Meta4 le dedujo el estimado (${deConcepto(APORTE_ESTIMADO)}), que alcanza para cubrirlo. El real entra en la liquidación anual: volvé a mirarlo cuando esté.`);
  if (conAjusteAparte.size) notas.push(`A ${plural(conAjusteAparte.size, 'legajo', 'legajos')} Ganancias le tomó un ajuste de aportes además del total del recibo: ${lista([...conAjusteAparte].sort(porNumero))}. No se marca, pero si ese total ya trae el ajuste, se dedujo dos veces.`);
  if (conAporteDelAnio.size) notas.push(`A ${plural(conAporteDelAnio.size, 'legajo', 'legajos')} Ganancias le tomó en este mes los aportes sobre el SAC de todo el año. No es una diferencia con el recibo del mes y no se marca.`);
  if (conOtraEmpresa.size) notas.push(`A ${plural(conOtraEmpresa.size, 'legajo', 'legajos')} con pagos del año en otra empresa no se le controló el aporte sobre el SAC: ${lista([...conOtraEmpresa].sort(porNumero))}.`);
  for (const { anio, entero, legajos: suyos } of cierran) notas.push(`A ${plural(suyos.size, 'legajo que tiene', 'legajos que tienen')} en este mes el último pago del año o de su baja se les controló que Ganancias haya tomado el aporte sobre el SAC${entero ? ` de ${anio}` : `, no el importe: el paquete no trae ${anio} entero`}.`);
  if (cierranElAnio.length) notas.push(`El pago del ${lista([...new Set(cierranElAnio.map(x => x.pago))].sort().map(dia))} no tiene recibo y sólo toma los aportes sobre el SAC de todo el año (${plural(new Set(cierranElAnio.map(x => x.legajo)).size, 'legajo', 'legajos')}): no se compara.`);
  if (nombresDeSac.size) notas.push(`El SAC pagado (${lista([...nombresDeSac].sort(porNumero).map(deConcepto))}) no se compara: Meta4 lo reparte en el año junto con el que estima, y no guarda lo tomado en cada mes.`);
  if (prorrateados.size) notas.push(`Se pagan una vez y entran a Ganancias en cuotas: ${lista([...prorrateados].sort(porNumero).map(c => `${deConcepto(c)} ${pesos(totalDe(c))}`))}. ${va(CUOTA_PRORRATEADA).includes(BRUTO) ? 'En el Bruto está la cuota del mes, no lo pagado.' : 'No están en el Bruto.'} ${col(CUOTA_PRORRATEADA) ? 'Se controla que Ganancias haya tomado una cuota en el mes, no de cuánto es.' : 'En el paquete no figura la cuota, así que no se controla.'}`);
  const leidosDeColumna = porColumna.filter(x => !sinProbar.includes(x) && cobrados.includes(x.cod));
  // Un renglón al que sólo van conceptos leídos del acumulado compara el acumulado consigo mismo.
  const sinControl = comparados.filter(r => r.total && leidosDeColumna.some(x => x.r === r) && cobrados.every(cod => !va(cod).includes(r) || leidosDeColumna.some(x => x.cod === cod)));
  if (leidosDeColumna.length) notas.push(`No salen en el recibo y su importe se leyó del acumulado: ${lista(leidosDeColumna.map(x => deConcepto(x.cod)))}. Que ese importe esté bien no lo prueba este control.${sinControl.length ? ` Por eso ${lista(sinControl.map(r => r.nombre))} no queda controlada.` : ''}`);
  if (exentos.length) notas.push(`Haberes exentos, que no van al Bruto: ${lista(exentos.map(deConcepto))}.`);
  if (noEntranBien.length) notas.push(`Haberes que no entran a Ganancias por lo que son: ${lista(noEntranBien)}.`);
  if (sinColumna.length) notas.push(`No se compara ${sinColumna.map(r => r.nombre).join(' ni ')}: ${p.colsRlDerivadas ? 'en el paquete no figura nada tomado, y sin la tabla rl_columnas no se sabe si la base no lo guarda o si nadie lo tiene' : 'esta base no guarda lo que Ganancias tomó'}.`);
  if (borrados.size) notas.push(`${plural(borrados.size, 'legajo tiene', 'legajos tienen')} conceptos de un pago que no está en el acumulado de casi nadie (una liquidación que se borró): no entran.`);

  const conAlerta = new Set(filas.map(f => f.legajo));
  filas.sort((a, b) => porNumero(a.legajo, b.legajo));
  const miradas = [...cuentas].filter(([k]) => !conAlerta.has(k)).map(([k, cuenta]) => ({ legajo: k, cuenta,
    dice: `Ganancias tomó lo mismo que se liquidó en ${plural(cuenta.filter(([, , , dif]) => !difiere(dif)).length, 'renglón', 'renglones')}${
      cuenta.some(([, , , dif]) => difiere(dif)) ? '. En los aportes la diferencia es la del SAC, que Meta4 toma aparte' : ''}` }));
  return {
    controlId: ID, period, filas: [...filas, ...paraMirar], miradas, columnasMiradas: COLUMNAS_MIRADAS, notas, parametrosCliente: [],
    fueraDeLegajo: [
      ...(raros ? [`${plural(raros, 'concepto', 'conceptos')} para revisar si ${raros === 1 ? 'entra' : 'entran'} a Ganancias (${lista(paraMirar.slice(0, raros).map(f => f.quien.replace(/^Concepto (-?\d+).*/, '$1')))})`] : []),
      ...sinConceptos.map(([f]) => `el pago del ${dia(f)} no se pudo comparar`),
      ...(sueltos.size ? [`${plural(sueltos.size, 'pago', 'pagos')} con conceptos liquidados que no están en el acumulado`] : []),
      ...(period === `${anioDe}-12` && (conAporteSac.size || conEstimado.size) && !anioCerrado ? ['todavía no está el pago en el que Ganancias toma el aporte sobre el SAC del año: volvé a correrlo cuando esté'] : []),
      ...sinColumna.filter(seLiquido).map(r => `${r.nombre} no se pudo comparar`),
      ...(ilegibles ? [`${plural(ilegibles, 'concepto liquidado', 'conceptos liquidados')} con fecha o importe que no se pudo leer`] : []),
    ],
    legajosAlerta: legajosDeFilas(filas),
    fichas: [{ label: 'Legajos con los dos lados', value: legajos.filter(k => cobro(legajo.get(k)) && tomo(legajo.get(k))).length, sub: `${comparados.length} renglones comparados` }],
    conteos: { evaluados: new Set([...legajos.filter(k => !exceptuados.has(k)), ...conAlerta]).size, alertas: conAlerta.size },
  };
}

/** El control 26, con la cuenta del sistema del que es la carga. */
export function calcularGananciasDelPaquete(p, period, notasBase, { carga }) {
  return (carga.sistema === 'axton' ? calcularGanancias : calcularConMeta4)(p, period, notasBase);
}
