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
//     los dos: hay bases que graban ambos.
//   · El aporte sobre el SAC Meta4 no lo toma con el recibo: lo toma junto, el de todo el año, en la
//     última liquidación (4991 a 4994). Y el SAC lo reparte en el año. No son una diferencia.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste).

import { legajosDeFilas } from './consolidate.js';
import { DEFAULT_DIFF_TOLERANCE, isDiff } from './tolerance.js';
import { NECESITA_EN_AXTON, calcularGanancias, centavos, pesos, plural, lista, porNumero, sumar } from './axtonGanancias.js';
import { fechaPaquete, numPaquete } from '../parsers/meta4PaqueteParser.js';

const ID = 'm4p_ganancias';
/** Un peso: Meta4 redondea cada concepto por su lado y la suma del mes puede correrse centavos. */
const TOLERANCIA = 1;
const difiere = (v) => isDiff(v, TOLERANCIA);
const hay = (v) => isDiff(v || 0, DEFAULT_DIFF_TOLERANCE);
/** Un pago sin conceptos para la mitad o más de los que lo cobraron es un pago que Meta4 no graba, no un error de esos legajos. */
const PARTE_SIN_CONCEPTOS = 0.5;

/**
 * Los renglones que se comparan, en el orden de la pantalla. Los números son del producto Meta4 y valen de semilla (D-035):
 * la columna sale del catálogo del paquete, y los totales a los que suma cada concepto, de su nombre.
 *   · `total`: suman los conceptos que las normas mandan a ese total de la liquidación.
 *   · `partes`: el concepto del recibo; si el pago no lo trae, sus componentes. `sac`: el aporte sobre el SAC del recibo
 *     (dos maneras, según si la base separa el Anssal).
 *   · `tomado`: el concepto que graba lo que Ganancias tomó. `sacDelAnio`: el que graba, dentro de eso, lo del SAC del año.
 */
const RENGLONES = [
  { nombre: 'Bruto', total: /^conceptos tributables/, tomado: '4999' },
  { nombre: 'Jubilación y ley 19.032', partes: [
    { recibo: '6005', componentes: ['6000', '6002', '6003'], sac: [['6002']], sacDelAnio: '4992', tomado: '6015' },
    { recibo: '6018', componentes: ['6010', '6012', '6013'], sac: [['6012']], sacDelAnio: '4993', tomado: '6017' }] },
  { nombre: 'Cuota sindical', total: /^total mensual (sindic|otras ded)/, sacDelAnio: '4991', tomado: '6070' },
  { nombre: 'Obra social', partes: [
    { recibo: '6041', componentes: ['6030', '6034', '6035', '6044'], sac: [['6034'], ['6034', '6043']], sacDelAnio: '4994', tomado: '6040' }] },
  { nombre: 'Retención de Ganancias', partes: [{ recibo: '5010', componentes: [], sac: [], tomado: '5010' }] },
];
const BRUTO = RENGLONES[0];
/** Un renglón con sus aportes por separado, o él mismo si es uno solo. */
const partes = (r) => r.partes || [r];
const tomadosDe = (r) => partes(r).map(x => x.tomado);
/** Haberes que no entran a Ganancias por lo que son: el anticipo se descuenta después y la indemnización por antigüedad está exenta. */
const NO_ENTRA_BIEN = /anticipo|indemniz\w* .*antig|antig\w* .*indemniz/i;

const idNum = (v) => String(v ?? '').trim().replace(/\.0+$/, '');
const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const dia = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const chequeoTotales = (p) => (p.totalesPorNombre(n => BRUTO.total.test(n)).length ? null
  : 'la tabla totales no trae el de los conceptos que pagan Ganancias («Conceptos Tributables»), y sin él no se sabe qué concepto entra');
const chequeoBruto = (p) => (p.colConcepto(BRUTO.tomado) ? null : p.faltaConcepto(BRUTO.tomado, 'Bruto que tomó Ganancias'));

export const NECESIDADES_GANANCIAS = {
  m4p_ganancias: {
    tablas: ['acumulado_largo', 'i_acumulado', 'conceptos', 'totales', 'normas'], meses: 1, anclas: ['ganancias'],
    chequeos: [chequeoTotales, chequeoBruto], opcionales: [], pide: [], archivos: [],
    enAxton: NECESITA_EN_AXTON,
  },
};

/** Los conceptos del recibo: por legajo, pago e imputación, y qué conceptos dejan alguna fila en el paquete. */
function leerRecibos(p, period) {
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

/** A qué totales de la liquidación suma cada concepto, según el bitmap de las normas (posición = id del total − 1). */
function marcas(p) {
  const ids = (prueba) => p.totalesPorNombre(prueba);
  const quiere = {
    haberes: ids(n => n === 'haberes'), prorratea: ids(n => /^haberes imp prorr/.test(n)), sac: ids(n => /^s ?a ?c pagados/.test(n)), exento: ids(n => /^conceptos exentos/.test(n)),
  };
  RENGLONES.forEach((r, i) => { if (r.total) quiere[i] = ids(n => r.total.test(n)); });
  const de = new Map(), sonTotal = new Set();
  for (const f of p.tablas.normas) {
    const cod = idNum(f.ID_CONCEPTO), bm = String(f.SALIDA_TOTAL ?? '');
    if (String(f.ID_TOTAL ?? '').trim()) sonTotal.add(cod);
    if (!de.has(cod)) de.set(cod, new Set());
    for (const [k, xs] of Object.entries(quiere)) if (xs.some(id => bm[id - 1] === '1')) de.get(cod).add(k);
  }
  return { suma: (cod, k) => !!de.get(cod)?.has(String(k)), codigos: [...de.keys()], sonTotal };
}

function calcularConMeta4(p, period, notasBase) {
  const error = (texto) => ({ controlId: ID, period, filas: [], error: `Sin controlar: ${texto}` });
  const { recibos, conFila, tipos, ilegibles } = leerRecibos(p, period);
  const m = marcas(p);
  const col = (cod) => p.colConcepto(cod);
  const deConcepto = (cod) => `${cod} ${p.nombreConcepto(cod)}`.trim();

  // Un aporte o la cuota sindical que esta base no graba en el acumulado largo no se compara, y se dice.
  const comparados = RENGLONES.filter(r => tomadosDe(r).every(col));
  const sinColumna = RENGLONES.filter(r => !comparados.includes(r) && r !== BRUTO);
  const colsTomado = new Set(comparados.flatMap(tomadosDe).map(col));

  /** Un concepto que entra a Ganancias y nunca deja fila en `i_acumulado` (la cuota prorrateada, el plan de salud): se lee de su columna, si es sólo suya. */
  const porColumna = m.codigos.filter(cod => !conFila.has(cod) && !m.sonTotal.has(cod)).flatMap(cod => {
    const r = comparados.find(x => x.total && m.suma(cod, RENGLONES.indexOf(x)));
    const c = r && col(cod);
    return c && !colsTomado.has(c) && p.conceptosDeColumna(c).length === 1 ? [{ cod, r, col: c }] : [];
  });
  /** Los renglones a los que va un concepto. */
  const va = (cod) => comparados.filter(r => (r.partes ? r.partes.some(x => x.recibo === cod || x.componentes.includes(cod)) : m.suma(cod, RENGLONES.indexOf(r))));

  // ── Lo liquidado y lo tomado de cada legajo ──────────────────────────────
  const pagos = [];                      // { legajo, pago, cols, items }
  for (const l of p.liquidados(period)) {
    const juntos = new Map();
    for (const e of p.entradas(l, period)) {
      const k = `${l}|${e.pago}|${e.imput ?? ''}`;
      if (!juntos.has(k)) juntos.set(k, { legajo: l, pago: e.pago, cols: new Map(), items: recibos.get(k) || null });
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

  const legajo = new Map();              // legajo → { porConcepto, liq, tom, sac, anio, sinItems }: los importes van por renglón o por su parte
  const nombresDeSac = new Set(), prorrateados = new Set();
  for (const x of pagos) {
    if (!x.items && (noCompara.has(x.pago) || !tomoAlgo(x) || soloSacDelAnio(x))) continue;
    if (!legajo.has(x.legajo)) legajo.set(x.legajo, { porConcepto: new Map(), liq: new Map(), tom: new Map(), sac: new Map(), anio: new Map(), sinItems: [] });
    const l = legajo.get(x.legajo);
    if (!x.items) l.sinItems.push(x.pago);
    const items = new Map(x.items || []);
    for (const { cod, col: c } of porColumna) if (hay(x.cols.get(c))) items.set(cod, x.cols.get(c));
    for (const r of comparados) {
      if (r.total) {
        for (const cod of items.keys()) if (m.suma(cod, RENGLONES.indexOf(r))) sumar(l.liq, r, items.get(cod));
        sumar(l.tom, r, x.cols.get(col(r.tomado)) || 0);
        sumar(l.anio, r, delAnio(x, r));
        continue;
      }
      for (const parte of r.partes) {
        const usa = items.has(parte.recibo) ? [parte.recibo] : parte.componentes.filter(c => items.has(c));
        for (const cod of usa) sumar(l.liq, parte, items.get(cod));
        // El detalle de un aporte que ya se contó por su total no se lista dos veces.
        for (const cod of parte.componentes) if (!usa.includes(cod)) items.delete(cod);
        sumar(l.tom, parte, x.cols.get(col(parte.tomado)) || 0);
        sumar(l.anio, parte, delAnio(x, parte));
        for (const cods of parte.sac) sumar(l.sac, cods, cods.reduce((t, c) => t + (x.cols.get(col(c)) || 0), 0));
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
    const posibles = [];
    for (const [cod, v] of l.porConcepto) {
      if (!difiere(v)) continue;
      const suyos = va(cod), iba = suyos.includes(r);
      if (difiere(iba ? v + dif : v - dif)) continue;
      posibles.push({ cod, caso: `${deConcepto(cod)}: ${iba ? 'no se tomó' : 'se tomó'} en ${r.nombre}`,
        obs: `Coincide con el importe de ${deConcepto(cod)}: ${iba ? 'por cómo está configurado en Meta4 va a este renglón, y Ganancias no lo tomó acá.'
          : `por cómo está configurado en Meta4 ${suyos.length ? `va a ${suyos.map(x => x.nombre).join(' y ')}` : 'no entra a Ganancias'}, y Ganancias lo tomó acá.`} Fijate si el concepto se cambió después de liquidar.` });
    }
    const [x, ...otros] = posibles;
    return x ? { caso: x.caso, obs: `${x.obs}${otros.length ? ` También es el importe de ${lista(otros.map(o => deConcepto(o.cod)))}.` : ''}` } : null;
  };
  /**
   * Cuánto de la diferencia de una parte es por cómo toma Meta4 el aporte sobre el SAC, si la explica entera; 0 si no: falta
   * el del recibo, sobra el de todo el año (en la última liquidación), o las dos cosas en el mismo mes.
   */
  const delSac = (l, parte) => {
    const dif = (l.tom.get(parte) || 0) - (l.liq.get(parte) || 0);
    if (!difiere(dif)) return 0;
    const anio = l.anio.get(parte) || 0;
    return [0, ...(parte.sac || []).map(cods => l.sac.get(cods) || 0)].flatMap(sac => [-sac, anio - sac]).find(v => hay(v) && !difiere(dif - v)) || 0;
  };

  const filas = [], conAporteSac = new Set();
  const totales = new Map(comparados.map(r => [r, { liq: 0, tom: 0 }]));
  for (const k of legajos) {
    const l = legajo.get(k);
    const faltaPago = l.sinItems.length ? ` Del pago del ${lista([...new Set(l.sinItems)].sort().map(dia))} el paquete no trae sus conceptos liquidados, y a los demás legajos sí: la diferencia puede venir de ahí.` : '';
    for (const r of comparados) { const t = totales.get(r); t.liq += suma(l.liq, r); t.tom += suma(l.tom, r); }
    if (!tomo(l)) {
      const suyos = susConceptos(l, cod => va(cod).length);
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
    for (const r of comparados) {
      const deSac = partes(r).reduce((t, x) => t + delSac(l, x), 0);
      if (deSac) conAporteSac.add(k);
      const liq = suma(l.liq, r), tom = suma(l.tom, r), dif = centavos(tom - liq);
      // Las dos partes de un renglón se miran por separado: que se compensen no las arregla.
      const mal = partes(r).filter(x => difiere((l.tom.get(x) || 0) - (l.liq.get(x) || 0)) && !delSac(l, x));
      if (!mal.length) continue;
      const porQue = explicar(l, r, centavos(dif - deSac));
      const van = susConceptos(l, cod => va(cod).includes(r)).map(x => x.texto);
      filas.push({ legajo: k, renglon: r.nombre, liquidado: liq, tomado: tom, dif, alerta: true,
        caso: porQue?.caso || `${r.nombre}: no coincide`,
        obs: (porQue?.obs || (van.length ? `A este renglón van: ${lista(van)}. Ninguno explica solo la diferencia.` : 'No se le liquidó ningún concepto que vaya a este renglón.'))
          + (deSac ? ` De la diferencia, ${pesos(deSac)} es el aporte sobre el SAC, que Meta4 toma aparte: quedan ${pesos(dif - deSac)} sin explicar.` : '') + faltaPago });
    }
  }

  // ── Lo que no es de un legajo ────────────────────────────────────────────
  const alertas = new Set(filas.map(f => f.legajo)).size;
  const totalDe = (cod) => [...legajo.values()].reduce((t, l) => t + (l.porConcepto.get(cod) || 0), 0);
  const cobrados = [...new Set([...legajo.values()].flatMap(l => [...l.porConcepto].filter(([, v]) => hay(v)).map(([cod]) => cod)))].sort(porNumero);
  const entra = (cod) => va(cod).length > 0 || ['sac', 'prorratea', 'exento'].some(x => m.suma(cod, x));
  const paraMirar = [], noEntranBien = [];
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
  const borrados = new Set();
  for (const k of recibos.keys()) {
    const [l, pago, imput] = k.split('|');
    const es = (e) => e.pago === pago && (e.imput ?? '') === imput;
    if (!p.entradas(l, period).some(es) && !p.entradasFuera(l, period).some(es)) borrados.add(l);
  }

  const notas = [...notasBase];
  notas.push('Lo liquidado es la suma de los conceptos del recibo de los pagos del mes; a qué renglón va cada uno, de cómo está configurado en Meta4; lo tomado, de lo que el cálculo de Ganancias guardó en el acumulado. Diferencias de hasta un peso son redondeo y no se marcan.');
  notas.push(`Totales de los ${legajos.length} legajos, liquidado y tomado: ${comparados.filter(r => hay(totales.get(r).liq) || hay(totales.get(r).tom))
    .map(r => `${r.nombre}, ${pesos(totales.get(r).liq)} y ${pesos(totales.get(r).tom)}`).join('; ')}.`);
  if (conAporteSac.size) notas.push(`${plural(conAporteSac.size, 'legajo tiene', 'legajos tienen')} una diferencia en los aportes que es, justa, la del SAC: Meta4 no toma ese aporte con el recibo sino todo junto, en la última liquidación del año o en la final. No se marca.`);
  if (cierranElAnio.length) notas.push(`El pago del ${lista([...new Set(cierranElAnio.map(x => x.pago))].sort().map(dia))} no tiene recibo y sólo toma los aportes sobre el SAC de todo el año (${plural(new Set(cierranElAnio.map(x => x.legajo)).size, 'legajo', 'legajos')}): no se compara.`);
  if (nombresDeSac.size) notas.push(`El SAC pagado (${lista([...nombresDeSac].sort(porNumero).map(deConcepto))}) no se compara: Meta4 lo reparte en el año junto con el que estima, y no guarda lo tomado en cada mes.`);
  if (prorrateados.size) notas.push(`Se pagan una vez y entran a Ganancias en cuotas: ${lista([...prorrateados].sort(porNumero).map(c => `${deConcepto(c)} ${pesos(totalDe(c))}`))}. En el Bruto está la cuota del mes, no lo pagado.`);
  const leidosDeColumna = porColumna.filter(x => cobrados.includes(x.cod));
  if (leidosDeColumna.length) notas.push(`No salen en el recibo y su importe se leyó del acumulado: ${lista(leidosDeColumna.map(x => deConcepto(x.cod)))}. Que ese importe esté bien no lo prueba este control.`);
  if (noEntranBien.length) notas.push(`Haberes que no entran a Ganancias por lo que son: ${lista(noEntranBien)}.`);
  if (sinColumna.length) notas.push(`No se compara ${sinColumna.map(r => r.nombre).join(' ni ')}: esta base no guarda lo que Ganancias tomó.`);
  if (borrados.size) notas.push(`${plural(borrados.size, 'legajo tiene', 'legajos tienen')} conceptos de un pago que ya no está en el acumulado (una liquidación que se borró): no entran.`);

  filas.sort((a, b) => porNumero(a.legajo, b.legajo));
  return {
    controlId: ID, period, filas: [...filas, ...paraMirar], notas, parametrosCliente: [],
    fueraDeLegajo: [
      ...(raros ? [`${plural(raros, 'concepto', 'conceptos')} para revisar si ${raros === 1 ? 'entra' : 'entran'} a Ganancias (${lista(paraMirar.slice(0, raros).map(f => f.quien.replace(/^Concepto (-?\d+).*/, '$1')))})`] : []),
      ...sinConceptos.map(([f]) => `el pago del ${dia(f)} no se pudo comparar`),
      ...(ilegibles ? [`${plural(ilegibles, 'concepto liquidado', 'conceptos liquidados')} con fecha o importe que no se pudo leer`] : []),
    ],
    legajosAlerta: legajosDeFilas(filas),
    fichas: [{ label: 'Legajos con los dos lados', value: legajos.filter(k => cobro(legajo.get(k)) && tomo(legajo.get(k))).length, sub: `${comparados.length} renglones comparados` }],
    conteos: { evaluados: legajos.length, alertas },
  };
}

/** El control 26, con la cuenta del sistema del que es la carga. */
export function calcularGananciasDelPaquete(p, period, notasBase, { carga }) {
  return (carga.sistema === 'axton' ? calcularGanancias : calcularConMeta4)(p, period, notasBase);
}
