// axtonPaquete.js — Los reportes de Axton, con la forma del paquete de Meta4
//
// Los 21 controles del paquete se escribieron sobre las tablas de Meta4. En vez de tocar
// cada uno, acá se arman esas mismas tablas a partir de los reportes de Axton y los
// controles corren sin enterarse. Ver specs/importador-paquete-axton.md.
//
// Las reglas que no se pueden perder:
//   · **Lo que Axton no trae no se completa.** La tabla que falta no se arma, y el control
//     que la necesita dice que no puede correr. Lo que se deduce se avisa en `avisos`.
//   · **Sólo entra lo que se pagó.** El Totales de Concepto trae también liquidaciones que
//     no son una paga (la de provisiones): la prueba de que una liquidación se pagó es que
//     esté en el Tabulado, que es además el único que trae la fecha.
//   · **El neto se prueba recibo por recibo**, lo que suman los conceptos contra el Neto del
//     Tabulado. Un recibo que no cierra se dice con su legajo.
//   · **El Tabulado solo no alcanza para mirar concepto por concepto**: su diseño puede dejar
//     conceptos afuera, y ahí el detalle suma distinto que sus propios totales. El neto y los
//     haberes salen de los totales del recibo, así que siguen bien; lo que falta se avisa.

import { makeLegajoKey } from '../utils/legajo.js';
import { leerLiquidacion } from '../parsers/axtonPaqueteParser.js';

/** Qué suma cada grupo de Axton. */
const GRUPOS = [[/^remunerativ/, 'rem'], [/^exent/, 'exe'], [/^retenci/, 'ret'], [/^salario familiar/, 'exe'], [/^patronal/, 'pat']];
const TOL = 0.01;

/**
 * Los números de concepto de Axton que ocupan el lugar de un concepto de Meta4. Son semilla
 * (D-035): salen de los nueve clientes que se miraron, donde los códigos legales coinciden.
 * `campo`: qué se toma, el importe o la cantidad. `nombre`: el que buscan los controles.
 */
export const EQUIVALENCIAS_AXTON = [
  { meta4: '5010', nombre: 'Retención de Ganancias', codigos: ['609995'] },
  { meta4: '6005', nombre: 'Total jubilación (mes + SAC)', codigos: ['605110'] },
  { meta4: '6018', nombre: 'Total ley 19.032 (mes + SAC)', codigos: ['605120'] },
  { meta4: '6041', nombre: 'Total obra social (mes + SAC)', codigos: ['605130'] },
  { meta4: '5845', nombre: 'SAC pagado', codigos: ['2800', '2804', '2805'] },
  { meta4: '5820', nombre: 'SAC imponible', codigos: ['2800', '2804', '2805'] },
  { meta4: '3550', nombre: 'Días de vacaciones pagos', codigos: ['2250'], campo: 'cant' },
  { meta4: '450',  nombre: 'Días de vacaciones descontados', codigos: ['2251'], campo: 'cant' },
  { meta4: '8508', nombre: 'Sobregiro (ajuste por neto negativo)', codigos: ['599997'] },
  { meta4: '8505', nombre: 'Recupero de sobregiro', codigos: ['600001', '600011'] },
];
/**
 * Exentos que igual llevan aporte de obra social. Axton no lo marca en ningún reporte: es semilla, y el que falte
 * se ve como diferencia de obra social en Aportes con tope. 503818 = suspensión (LCT art. 223 bis: paga obra social y no jubilación).
 */
const EXENTOS_CON_OBRA_SOCIAL = new Set(['503818']);
/** Los nombres con que el control de contribuciones reconoce estos conceptos. */
const NOMBRES_PATRONALES = { 880021: 'ART fijo', 880025: 'Seguro de vida obligatorio' };
/** Patronales con alícuota: Axton la guarda en la cantidad. */
const CON_ALICUOTA = new Set(['880011', '880012', '880013', '880014', '880015', '880022']);
const ART_VARIABLE = '880022';
/** Los totales del recibo que el Tabulado tiene que traer: sin uno, un cero se confunde con "no vino". */
const TOTALES_RECIBO = { bruto: 'Bruto', exento: 'Exento', retenciones: 'Retenciones', neto: 'Neto' };
/** Un haber que por el nombre es SAC. */
const ES_SAC = /\bs\.? ?a\.? ?c(\b|prop)|aguinaldo|sueldo anual comp/i;

/** Los totales de la liquidación: [columna, id, nombre]. El concepto que ES cada total lleva el mismo nombre. */
const TOTALES = [
  ['T_HAB', 1, 'Haberes'], ['T_REM', 2, 'Haberes con aporte'], ['T_DES', 3, 'Total descuentos'], ['T_NETO', 4, 'Neto a cobrar'],
  ['T_EXE_OS', 5, 'No remunerativos con aporte de obra social'],
];
const ID_NETO = '9000';
/** Números que en Meta4 quieren decir otra cosa: un concepto de Axton con el mismo número se corre para no confundirse. */
const RESERVADOS = new Set([ID_NETO, ...EQUIVALENCIAS_AXTON.map(e => e.meta4), '606', '3614', '3624', '3811', '3821', '3814', '3824',
  '4992', '4993', '4994', '5054', '5055', '5056', '5057', '5058', '5059', '6034']);
const CORRIDO = 1000000;

const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
const mesMenos = (period, n) => {
  const [a, m] = period.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 - n, 1)).toISOString().slice(0, 7);
};
const redondo = (v) => Number(v.toFixed(4));
const fechaIso = (v) => {
  const m = String(v ?? '').match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : (String(v ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null);
};
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const lista = (xs, max = 8) => `${xs.slice(0, max).join(', ')}${xs.length > max ? ` y ${xs.length - max} más` : ''}`;

function grupoDe(texto) {
  const n = String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  return GRUPOS.find(([re]) => re.test(n))?.[1] ?? null;
}
/** Sin el Totales de Concepto no hay grupo: se deduce por el rango del número, y se prueba contra los totales del recibo. */
const grupoPorRango = (cod) => { const n = Number(cod); return n >= 700000 ? 'pat' : n >= 600000 ? 'ret' : n >= 500000 ? 'exe' : 'rem'; };

/**
 * Arma las tablas del paquete.
 *
 * @param {{ meses: object[], legajos: object|null }} carpeta lo que devuelve `leerCarpetaAxton`
 * @param {object} opts
 * @param {string} opts.period el mes controlado ('AAAA-MM')
 * @param {string} [opts.legajoKeyMode]
 * @param {{ desde: string, hasta?: string, valor: number }[]} [opts.topes] tope de aportes por mes (pantalla Período)
 * @returns {{ tablas: object, faltantesPorTabla: object, avisos: string[], meses: object[], parametros: object, noCorren: object }}
 *   `noCorren`: control → por qué no puede correr con estos archivos, aunque las tablas alcancen
 */
export function armarTablasAxton({ meses, legajos = null }, { period, legajoKeyMode, topes = [] } = {}) {
  const keyFn = makeLegajoKey(legajoKeyMode);
  const avisos = [];
  const incompletos = [];                 // meses sin Totales: { period, grupos sin cerrar, códigos que trae }
  const resumenMeses = [];
  const acum = new Map();                 // 'legajo|pago|tipo' → { ..., cols: Map }
  const catalogo = new Map();             // código → { nombre, grupo }
  const columnas = new Set();
  const personas = new Map();             // clave de legajo → { legajo, cuil, fases: Map(ingreso → egreso) }
  const cuentas = new Map();              // clave de legajo → [{ pago, period, cbu, banco }]

  const persona = (legajo) => {
    const k = keyFn(legajo);
    if (!personas.has(k)) personas.set(k, { legajo: String(legajo).trim(), cuil: null, fases: new Map() });
    return personas.get(k);
  };
  const fase = (legajo, ingreso, egreso) => {
    const p = persona(legajo);
    if (ingreso && (egreso || !p.fases.has(ingreso))) p.fases.set(ingreso, egreso || null);
  };

  // El grupo de cada concepto lo dice el Totales de Concepto; vale también para los meses en que sólo vino el Tabulado.
  for (const m of meses) for (const r of m.totales?.parsedRows || []) {
    const grupo = grupoDe(r.grupo);
    if (!catalogo.has(r.codigo)) catalogo.set(r.codigo, { nombre: r.concepto || '', grupo });
  }
  const sinGrupo = [...catalogo].filter(([, c]) => !c.grupo).map(([cod]) => cod);
  if (sinGrupo.length) avisos.push(`Conceptos con un grupo que no se conoce, sin sumar al neto: ${lista(sinGrupo)}.`);

  for (const m of meses) {
    if (!m.tabulado) {
      avisos.push(`${m.period}: vino el Totales de Concepto sin el Tabulado. Sin la fecha de pago el mes no entra.`);
      continue;
    }
    const faltan = Object.entries(TOTALES_RECIBO).filter(([key]) => !m.tabulado.parseMetadata.totalizadores.some(t => t.key === key)).map(([, n]) => n);
    if (faltan.length) {
      avisos.push(`${m.period}: REVISAR, el Tabulado no trae ${faltan.join(', ')}. Sin esos totales no se puede probar cada recibo y el mes no entra.`);
      continue;
    }
    const info = { period: m.period, fuente: m.totales ? 'totales' : 'tabulado', recibos: 0, legajos: 0, neto: 0, corridos: 0 };
    const meta = m.tabulado.parseMetadata;
    // 1. Los recibos, del Tabulado.
    const recibos = new Map();            // 'legajo|liquidación' → recibo
    const clavesLiq = new Set();
    const sinFecha = [], repetidos = [];
    for (const r of m.tabulado.parsedRows) {
      const liq = leerLiquidacion(r.liquidacion);
      const k = `${keyFn(r.legajo)}|${liq.clave}`;
      clavesLiq.add(liq.clave);
      fase(r.legajo, r.ingreso, r.egreso);
      if (r.cuil) persona(r.legajo).cuil = r.cuil;
      if (!r.fecha_pago) { sinFecha.push(r.legajo); continue; }
      if (recibos.has(k)) repetidos.push(r.legajo);
      const x = recibos.get(k) || { legajo: persona(r.legajo).legajo, pago: r.fecha_pago, tipo: liq.tipo || liq.clave, neto: 0, rem: 0, exe: 0, ret: 0, filas: [] };
      if (r.fecha_pago > x.pago) x.pago = r.fecha_pago;
      x.neto += r.neto_imp || 0; x.rem += r.bruto_imp || 0; x.exe += r.exento_imp || 0; x.ret += r.retenciones_imp || 0;
      x.filas.push(r);
      recibos.set(k, x);
      if (r.cbu || r.banco) {
        const c = keyFn(r.legajo);
        if (!cuentas.has(c)) cuentas.set(c, []);
        cuentas.get(c).push({ pago: r.fecha_pago, period: m.period, cbu: r.cbu || '', banco: r.banco || '' });
      }
    }
    if (sinFecha.length) {
      avisos.push(`${m.period}: ${plural(sinFecha.length, 'recibo', 'recibos')} del Tabulado sin fecha de pago (columna F.R.P.) quedaron afuera`
        + `${sinFecha.length === m.tabulado.parsedRows.length ? ': el Tabulado se bajó con un diseño que no la trae y el mes no entra' : ` (legajos ${lista(sinFecha)})`}.`);
    }
    if (!recibos.size) continue;
    if (repetidos.length) avisos.push(`${m.period}: ${plural(repetidos.length, 'legajo', 'legajos')} con dos recibos de la misma liquidación, sumados: ${lista(repetidos)}.`);

    // 2. El detalle por concepto: del Totales de Concepto si vino, si no del Tabulado.
    const detalle = new Map();            // recibo → [{ cod, imp, cant }]
    if (m.totales) {
      const noPagadas = new Map();        // liquidación que no está en el Tabulado → { filas, conHaberes }
      const sinRecibo = new Set();
      for (const r of m.totales.parsedRows) {
        const liq = leerLiquidacion(r.liquidacion);
        const rec = recibos.get(`${keyFn(r.legajo)}|${liq.clave}`);
        fase(r.legajo, fechaIso(r.ingreso), fechaIso(r.egreso));
        if (!rec) {
          if (clavesLiq.has(liq.clave)) { sinRecibo.add(r.legajo); continue; }
          const x = noPagadas.get(r.liquidacion) || { filas: 0, conHaberes: false };
          x.filas++;
          if (grupoDe(r.grupo) !== 'pat' && r.importe) x.conHaberes = true;
          noPagadas.set(r.liquidacion, x);
          continue;
        }
        if (!detalle.has(rec)) detalle.set(rec, []);
        detalle.get(rec).push({ cod: r.codigo, imp: r.importe, cant: r.cantidad ?? null });
      }
      if (detalle.size === 0) {
        avisos.push(`${m.period}: ninguna liquidación del Totales de Concepto coincide con las del Tabulado: no son del mismo mes o de la misma empresa. El mes no entra.`);
        continue;
      }
      for (const [liq, x] of noPagadas) {
        avisos.push(`${m.period}: "${liq}" no está en el Tabulado y no se toma como paga (${plural(x.filas, 'fila', 'filas')}`
          + `${x.conHaberes ? '). REVISAR: tiene haberes o retenciones, así que falta en el Tabulado' : ', sólo conceptos patronales)'}.`);
      }
      if (sinRecibo.size) avisos.push(`${m.period}: ${plural(sinRecibo.size, 'legajo', 'legajos')} con conceptos en el Totales y sin ese recibo en el Tabulado, afuera: ${lista([...sinRecibo])}.`);
    } else {
      const conceptos = meta.conceptos;
      for (const rec of recibos.values()) {
        const det = [];
        for (const r of rec.filas) for (const c of conceptos) {
          const imp = r[c.keyImp], cant = r[c.keyCant];
          if (imp || cant) det.push({ cod: c.codigoBase, imp: imp ?? null, cant: cant ?? null });
        }
        detalle.set(rec, det);
      }
      for (const c of conceptos) if (!catalogo.has(c.codigoBase)) catalogo.set(c.codigoBase, { nombre: c.nombre, grupo: grupoPorRango(c.codigoBase), porRango: true });
    }

    // 3. Prueba por recibo: lo que suman los conceptos contra los totales del Tabulado.
    const falta = { rem: [0, 0], exe: [0, 0], ret: [0, 0] };
    const noCierran = [], sinFilas = [];
    const alicuotas = new Map(), distintas = new Set();
    const legs = new Set();
    for (const rec of recibos.values()) {
      const s = { rem: 0, exe: 0, ret: 0, pat: 0 };
      for (const d of detalle.get(rec) || []) { const g = catalogo.get(d.cod)?.grupo; if (g) s[g] += d.imp || 0; }
      if (m.totales) {
        if ([s.rem - rec.rem, s.exe - rec.exe, s.ret - rec.ret, s.rem + s.exe - s.ret - rec.neto].some(d => Math.abs(d) > TOL)) noCierran.push(rec.legajo);
        else if (!detalle.has(rec)) sinFilas.push(rec.legajo);
      } else {
        if (Math.abs(rec.rem + rec.exe - rec.ret - rec.neto) > TOL) noCierran.push(rec.legajo);
        for (const g of ['rem', 'exe', 'ret']) { const d = rec[g] - s[g]; if (Math.abs(d) > TOL) { falta[g][0]++; falta[g][1] += d; } }
      }
      // 4. Al acumulado. Los totales salen del recibo del Tabulado. Un recibo pagado en otro mes queda en su período, que es
      // como Axton filtra todos los reportes: la fecha se lleva al primer o al último día.
      let { pago } = rec;
      if (pago.slice(0, 7) !== m.period) { info.corridos++; pago = pago > m.period ? ultimoDia(m.period) : `${m.period}-01`; }
      const k = [rec.legajo, pago, rec.tipo].join('|');
      if (!acum.has(k)) acum.set(k, { legajo: rec.legajo, pago, tipo: rec.tipo, cols: new Map() });
      const { cols } = acum.get(k);
      const sumar = (col, v) => { if (v === null || v === undefined) return; columnas.add(col); cols.set(col, (cols.get(col) || 0) + v); };
      sumar('T_NETO', rec.neto); sumar('T_HAB', rec.rem + rec.exe); sumar('T_DES', rec.ret);
      // Una alícuota no se suma: con dos recibos el mismo día va una sola vez (los controles juntan los recibos por fecha).
      const alicuota = (col, v) => {
        if (v === null || v === undefined || v === 0) return;
        const ka = `${keyFn(rec.legajo)}|${pago}|${col}`;
        if (!alicuotas.has(ka)) { alicuotas.set(ka, v); sumar(col, v); } else if (Math.abs(alicuotas.get(ka) - v) > TOL) distintas.add(`${col.slice(1)} (legajo ${rec.legajo})`);
      };
      const sac = new Set(EQUIVALENCIAS_AXTON.find(e => e.meta4 === '5820').codigos);
      sumar('T_REM', rec.rem - (detalle.get(rec) || []).reduce((t, d) => t + (sac.has(d.cod) ? d.imp || 0 : 0), 0));
      for (const d of detalle.get(rec) || []) {
        sumar(`C${d.cod}`, d.imp);
        if (EXENTOS_CON_OBRA_SOCIAL.has(d.cod)) sumar('T_EXE_OS', d.imp);
        if (CON_ALICUOTA.has(d.cod)) alicuota(`P${d.cod}`, d.cant);
        for (const e of EQUIVALENCIAS_AXTON) if (e.codigos.includes(d.cod)) sumar(`E${e.meta4}`, e.campo === 'cant' ? d.cant : d.imp);
      }
      info.recibos++; info.neto += rec.neto; legs.add(keyFn(rec.legajo));
    }
    // Qué grupos quedaron incompletos y qué columnas trae el diseño: con eso se sabe de qué concepto no hay historia.
    if (!m.totales) incompletos.push({ period: m.period, grupos: new Set(Object.keys(falta).filter(g => falta[g][0])), trae: new Set(meta.conceptos.map(c => c.codigoBase)) });
    info.legajos = legs.size; info.neto = redondo(info.neto);
    info.noCierran = noCierran.length;
    info.sinDetalle = Object.fromEntries(Object.entries(falta).map(([g, [n, v]]) => [g, { recibos: n, importe: redondo(v) }]));
    resumenMeses.push(info);
    if (noCierran.length) avisos.push(`${m.period}: REVISAR, ${plural(noCierran.length, 'recibo', 'recibos')} ${m.totales ? 'donde los conceptos no suman el Bruto, el Exento, las Retenciones o el Neto' : 'donde Bruto más Exento menos Retenciones no da el Neto'} del Tabulado: legajos ${lista(noCierran)}.`);
    if (sinFilas.length) avisos.push(`${m.period}: REVISAR, ${plural(sinFilas.length, 'recibo', 'recibos')} del Tabulado sin ningún concepto en el Totales: legajos ${lista(sinFilas)}.`);
    if (distintas.size) avisos.push(`${m.period}: dos recibos del mismo día con alícuota distinta, queda la del primero: ${lista([...distintas])}.`);
    const nombresGrupo = { rem: 'remunerativos', exe: 'exentos', ret: 'retenciones' };
    const partes = Object.entries(falta).filter(([, [n]]) => n).map(([g, [n]]) => `${nombresGrupo[g]} en ${plural(n, 'recibo', 'recibos')}`);
    if (partes.length) {
      avisos.push(`${m.period}: vino sólo el Tabulado y su diseño deja conceptos afuera (${partes.join('; ')}). El neto y los haberes salen de los totales del recibo; `
        + `el detalle por concepto de ese mes está incompleto${falta.ret[0] ? ', y ahí puede haber un recupero de sobregiro que no se ve' : ''}.`);
    }
    if (info.corridos) {
      avisos.push(`${m.period}: ${plural(info.corridos, 'recibo se pagó', 'recibos se pagaron')} en otro mes. ${info.corridos === 1 ? 'Queda' : 'Quedan'} en el período de Axton.`);
    }
  }

  // Un sobregiro o un recupero que no se ve se lee como deuda cancelada o como deuda de más: con un mes sin Totales no se arma.
  // También cuenta uno más viejo que los doce meses: el control busca hacia atrás de dónde viene cada saldo.
  const noCorren = {};
  const conTabuladoSolo = resumenMeses.filter(x => x.fuente === 'tabulado' && x.period <= period).map(x => x.period);
  if (conTabuladoSolo.length) {
    const cols = new Set(['E8508', 'E8505']);
    for (const e of acum.values()) for (const c of cols) e.cols.delete(c);
    cols.forEach(c => columnas.delete(c));
    noCorren.m4p_sobregiros = `necesita el Totales de Concepto de los doce meses y de ${lista(conTabuladoSolo, 24)} vino sólo el Tabulado, que puede no traer el recupero`;
    avisos.push(`Sobregiros no se controla: ${noCorren.m4p_sobregiros}.`);
  }
  // Los tres de D-175. Un haber que el Tabulado deja afuera se leería como un concepto que falta.
  if (incompletos.some(x => x.period === period && (x.grupos.has('rem') || x.grupos.has('exe')))) {
    noCorren.m4p_concepto_falta = `de ${period} vino sólo el Tabulado y su diseño deja haberes afuera: necesita el Totales de Concepto del mes`;
  }
  noCorren.m4p_sac = 'ningún reporte de Axton de los que se leen trae la base del SAC de cada mes ni los días del semestre';
  noCorren.m4p_aumento_sin_retro = 'el valor cargado y su vigencia salen del Reporte de Conceptos de Axton, que todavía no se lee';
  // Un haber del mes controlado o del anterior (el control compara los dos) que en uno de los tres meses previos no tiene columna, cuando a ese mes le falta algo de su grupo: "no vino" se
  // va a leer como "no lo cobró". No se deduce cuál es el que falta: puede ser uno que hoy ya no se liquida.
  const columnasDe = (...ms) => new Set([...acum.values()].filter(e => ms.includes(e.pago.slice(0, 7))).flatMap(e => [...e.cols.keys()]));
  const delMes = columnasDe(period), delMesYElAnterior = columnasDe(period, mesMenos(period, 1));
  const previos = incompletos.filter(x => x.period < period && x.period >= mesMenos(period, 3) && (x.grupos.has('rem') || x.grupos.has('exe')));
  const sinHistoria = [...catalogo].filter(([cod, c]) => ['rem', 'exe'].includes(c.grupo) && delMesYElAnterior.has(`C${cod}`) && previos.some(x => x.grupos.has(c.grupo) && !x.trae.has(cod)));
  const anteriorIncompleto = previos.some(x => x.period === mesMenos(period, 1));
  if (anteriorIncompleto) {
    avisos.push(`REVISAR Variación de netos: ${mesMenos(period, 1)}, el mes contra el que se compara, vino sólo con el Tabulado y le faltan conceptos. Puede marcar de más o de menos.`);
  }
  if (sinHistoria.length) {
    avisos.push(`REVISAR Variación de netos: ${lista(sinHistoria.map(([cod, c]) => `${cod} ${c.nombre}`), 40)}. Se liquidaron este mes o el anterior y el Tabulado de un mes previo no trae la columna, `
      + `así que el control los toma como no habituales aunque se cobren siempre. Se resuelve con el Totales de Concepto de ${lista(previos.map(x => x.period))}.`);
  }
  const conocidos = new Set(EQUIVALENCIAS_AXTON.flatMap(e => e.codigos));
  const otroSac = [...catalogo].filter(([cod, c]) => c.grupo === 'rem' && ES_SAC.test(c.nombre) && !conocidos.has(cod) && delMes.has(`C${cod}`));
  if (otroSac.length) avisos.push(`${lista(otroSac.map(([cod, c]) => `${cod} ${c.nombre}`))}: por el nombre es SAC y no está en la lista de SAC, así que entra al tope del mes y no al del SAC. Confirmar.`);

  const tablas = {};
  if (acum.size) {
    tablas.acumulado_largo = [];
    for (const e of acum.values()) for (const [columna, v] of e.cols) {
      tablas.acumulado_largo.push({ legajo: e.legajo, fec_pago: e.pago, fec_imputacion: e.pago, tp_pago: e.tipo, sociedad: '1', columna, valor: String(redondo(v)) });
    }
    tablas.rl_columnas = [...columnas].sort().map(columna => ({ tabla: 'axton', columna }));
    tablas.conceptos = [];
    tablas.normas = [];
    // Un total que ningún recibo usó no se declara: el control no tiene que creer que lo hay.
    const totales = TOTALES.filter(([col]) => columnas.has(col));
    tablas.totales = totales.map(([, id, n]) => ({ ID_TOTAL: String(id), N_TOTAL: n }));
    const alta = (id, nombre, col) => tablas.conceptos.push({ ID_CONCEPTO: String(id), NOMBRE_LARGO: nombre, N_ACUMULADO: col });
    const bits = (...ids) => TOTALES.map(([, id]) => (ids.includes(id) ? '1' : '0')).join('');
    for (const [col, id, n] of totales) {
      const idc = col === 'T_NETO' ? ID_NETO : String(9 * CORRIDO + id);
      alta(idc, n.startsWith('Total') || col === 'T_NETO' ? n : `Total ${n.toLowerCase()}`, col);
      tablas.normas.push({ ID_CONCEPTO: idc, SALIDA_TOTAL: '', ID_TOTAL: String(id) });
    }
    for (const [cod, c] of catalogo) {
      if (!columnas.has(`C${cod}`)) continue;
      const id = RESERVADOS.has(cod) ? String(CORRIDO + Number(cod)) : cod;
      alta(id, NOMBRES_PATRONALES[cod] || c.nombre, `C${cod}`);
      const suma = { rem: bits(1, 2), exe: EXENTOS_CON_OBRA_SOCIAL.has(cod) ? bits(1, 5) : bits(1), ret: bits(3) }[c.grupo];
      if (suma) tablas.normas.push({ ID_CONCEPTO: id, SALIDA_TOTAL: suma, ID_TOTAL: '' });
      if (columnas.has(`P${cod}`)) alta(2 * CORRIDO + Number(cod), `% ${cod === ART_VARIABLE ? 'A.R.T. variable' : c.nombre}`, `P${cod}`);
    }
    // Un concepto de Meta4 se arma sólo si Axton liquidó alguno de los suyos: si no, el control dice que no lo tiene.
    for (const e of EQUIVALENCIAS_AXTON) if (columnas.has(`E${e.meta4}`)) alta(e.meta4, e.nombre, `E${e.meta4}`);
  }

  // Altas y bajas: las fechas de los recibos y, si vino, el Reporte de Legajos (que trae también a quien no cobró).
  for (const r of legajos?.filas || []) fase(r.legajo, r.ingreso, r.egreso);
  const conFase = [...personas.values()].filter(p => p.fases.size);
  if (conFase.length) {
    tablas.fases_alta = conFase.flatMap(p => [...p.fases].map(([alta, baja]) => ({ ID_EMPLEADO: p.legajo, FEC_ALTA_EMPLEADO: alta, FEC_BAJA: baja || '' })));
    // Cada bajada es de una sola empresa: la historia de empresas es una fila por persona.
    tablas.hist_empresas = conFase.map(p => ({ ID_EMPLEADO: p.legajo, FEC_INICIO: [...p.fases.keys()].sort()[0], FEC_FIN: '', ID_EMPRESA: '1', ID_SOCIEDAD: '1' }));
    if (!legajos) avisos.push('No vino el Reporte de Legajos: no se ve a quien ingresó y no tuvo ningún recibo, ni la baja que no salió en un recibo.');
  }
  const conCuil = [...personas.values()].filter(p => p.cuil);
  if (conCuil.length) tablas.empleados = conCuil.map(p => ({ ID_EMPLEADO: p.legajo, CUIL: p.cuil }));

  // Contratos y modalidad: del Reporte de Legajos, si el diseño trae la columna.
  const trae = (c) => !!legajos?.columnas.includes(c);
  if (trae('finPrueba')) {
    tablas.hist_contratos = legajos.filas.filter(r => r.finPrueba).map(r => ({ ID_EMPLEADO: r.legajo, FEC_INI_CONTRATO: r.ingreso || '', FEC_FIN_CONTRATO: '', FEC_FIN_PER_PRUEBA: r.finPrueba }));
  }
  if (trae('modalidad')) {
    tablas.hist_tp_empl = legajos.filas.filter(r => r.modalidad).map(r => ({ ID_EMPLEADO: r.legajo, FEC_INICIO: r.ingreso || '', FEC_FIN: '', ID_MOD_CONTRAT: r.modalidad }));
    tablas.mod_contrat = [...new Set(tablas.hist_tp_empl.map(r => r.ID_MOD_CONTRAT))].map(n => ({ ID_MOD_CONTRAT: n, N_MOD_CONTRAT: n }));
  }

  // Datos de pago del mes controlado: el banco y el CBU de cada recibo. El cambio de cuenta se ve comparando contra el
  // recibo anterior, que es lo más cerca que está Axton de la fecha de modificación de Meta4.
  if (cuentas.size) {
    tablas.datos_pago = [];
    let cambios = 0;
    for (const [k, pagos] of cuentas) {
      const orden = pagos.filter(x => x.period <= period).sort((a, b) => a.period.localeCompare(b.period) || a.pago.localeCompare(b.pago));
      const delMes = orden.filter(x => x.period === period);
      const previo = orden.filter(x => x.period < period).at(-1);
      const vistos = new Set();
      for (const x of delMes) {
        if (vistos.has(`${x.cbu}|${x.banco}`)) continue;
        vistos.add(`${x.cbu}|${x.banco}`);
        const cambio = !!previo && !!x.cbu && x.cbu !== previo.cbu;
        if (cambio) cambios++;
        tablas.datos_pago.push({ ID_EMPLEADO: personas.get(k).legajo, ID_DATO_PAGO: String(vistos.size), FEC_INICIO: '', FEC_FIN: '',
          ID_FORMA_PAGO: 'TR', CBU: x.cbu, ID_BANCO: x.banco, FEC_ULT_ACTUALIZAC: cambio ? (x.pago.slice(0, 7) === period ? x.pago : ultimoDia(period)) : '' });
      }
    }
    if (tablas.datos_pago.length) {
      tablas.formas_pago = [{ ID_FORMA_PAGO: 'TR', N_FORMA_PAGO: 'Transferencia' }];
      tablas.bancos = [...new Set(tablas.datos_pago.map(r => r.ID_BANCO).filter(Boolean))].map(b => ({ ID_BANCO: b, N_BANCO: b }));
      avisos.push('El Tabulado trae el CBU y el banco, no la forma de cobro: se toma a todos como transferencia, así que a quien cobra de otra forma lo va a marcar sin CBU.');
      avisos.push(`Cambios de CBU: ${cambios}, comparando con el recibo anterior. La fecha que se muestra es la del primer pago con la cuenta nueva, no la del cambio.`);
    } else delete tablas.datos_pago;
  }

  if (topes.length) {
    tablas.val_sociedad = topes.map(t => ({ ID_SOCIEDAD: '1', ID_CONCEPTO: '606', NOMBRE_LARGO: 'Tope de aportes', FEC_INICIO: t.desde, FEC_FIN: t.hasta || '', VALOR: String(t.valor) }));
  }
  const porRango = [...catalogo].filter(([, c]) => c.porRango).map(([cod]) => cod);
  if (porRango.length) avisos.push(`Conceptos que sólo se vieron en un Tabulado (sin grupo): se clasificaron por el rango de su número y así cierran o no contra los totales del recibo: ${lista(porRango, 30)}.`);
  // El total armado acá para la obra social no es un acumulador del cliente: una suspensión que se corrige lo deja negativo y está bien.
  const parametros = { cliente: { columnas_negativas_por_diseno: ['T_EXE_OS'] }, motivos: { columnas_negativas_por_diseno: 'Total armado por la app a partir de Axton: baja cuando se corrige una suspensión' } };
  return { tablas, faltantesPorTabla: {}, avisos, meses: resumenMeses, parametros, noCorren };
}
