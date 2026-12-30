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
import { leerLiquidacion, mesTxt } from '../parsers/axtonPaqueteParser.js';
import { necesidadesDe, META4_ANCLAS, evaluarNecesidades, mesMas } from './meta4Paquete.js';
import { cambiosEntreMeses } from './cambiosDeFicha.js';
import { esDelMes, leerAcreditaciones } from './meta4PaqueteAcreditacion.js';
import { ES_SAC, renglonesDelConcepto } from './axtonGanancias.js';
import { tigDeAxton } from './axtonGananciasTig.js';

/** Qué suma cada grupo de Axton. */
const GRUPOS = [[/^remunerativ/, 'rem'], [/^exent/, 'exe'], [/^retenci/, 'ret'], [/^salario familiar/, 'exe'], [/^patronal/, 'pat']];
const TOL = 0.01;

/**
 * El aguinaldo: 1er y 2do semestre (2804, 2808), proporcional, anticipos (2809) y ajustes (2807, 2810). Verificado con recibos de
 * junio y diciembre de 2026 de nueve empresas: con el tope del SAC sobre estos códigos los aportes cierran, salvo en una
 * que en diciembre retuvo por encima del tope. El SAC de un bono lleva otros códigos y Axton lo suma al tope del mes.
 */
const SAC = ['2800', '2804', '2805', '2807', '2808', '2809', '2810'];

/**
 * Cómo se lee cada anticipo en Variación de netos, por código: el nombre no alcanza, porque lo escribe cada cliente. POP descuenta
 * el anticipo de SAC con «Descuento Ant SAC DC» y SIASA el de vacaciones con «Desc. Ant. Vacaciones», que no dicen «anticipo»;
 * y el «Anticipo Sac Segundo Sem.» (2808) dice anticipo y es el aguinaldo, con sus aportes. El 605700 y el 605701 quedan por
 * nombre: hay clientes que los usan para la cuota de un préstamo.
 */
const ANTICIPOS = new Map([
  ...['507700', '507701', '507704', '507705', '507708', '507709'].map(c => [c, 'pagado']),
  ...['605704', '605705', '605708', '605709'].map(c => [c, 'descontado']),
  ...SAC.map(c => [c, 'no']),
]);

/** La retención de Ganancias cargada a mano: se liquida en lugar de la que calcula Axton (609995), y Axton la cuenta como retenida (D-227). */
const GANANCIAS_FORZADA = '609996';

/**
 * Los números de concepto de Axton que ocupan el lugar de un concepto de Meta4. Son semilla
 * (D-035): salen de los nueve clientes que se miraron, donde los códigos legales coinciden.
 * `campo`: qué se toma, el importe o la cantidad. `nombre`: el que buscan los controles.
 */
export const EQUIVALENCIAS_AXTON = [
  { meta4: '5010', nombre: 'Retención de Ganancias', codigos: ['609995', GANANCIAS_FORZADA] },
  { meta4: '6005', nombre: 'Total jubilación (mes + SAC)', codigos: ['605110'] },
  { meta4: '6018', nombre: 'Total ley 19.032 (mes + SAC)', codigos: ['605120'] },
  { meta4: '6041', nombre: 'Total obra social (mes + SAC)', codigos: ['605130'] },
  { meta4: '5845', nombre: 'SAC pagado', codigos: SAC },
  { meta4: '5820', nombre: 'SAC imponible', codigos: SAC },
  { meta4: '3550', nombre: 'Días de vacaciones pagos', codigos: ['2250'], campo: 'cant' },
  { meta4: '450',  nombre: 'Días de vacaciones descontados', codigos: ['2251'], campo: 'cant' },
  { meta4: '8508', nombre: 'Sobregiro (ajuste por neto negativo)', codigos: ['599997'] },
  { meta4: '8505', nombre: 'Recupero de sobregiro', codigos: ['600001', '600011'] },
];
/**
 * Exentos que igual llevan aporte de obra social, por cliente (su `code`). Axton no lo marca en ningún reporte y el mismo
 * número puede ser otra cosa en otro cliente, así que se carga sólo lo confirmado (D-181): el que falte se ve como
 * diferencia de obra social en Aportes con tope. 503818 = suspensión (LCT art. 223 bis: paga obra social y no jubilación).
 */
const EXENTOS_CON_OBRA_SOCIAL = { POP: ['503818'] };
/** Los nombres con que el control de contribuciones reconoce estos conceptos. */
const NOMBRES_PATRONALES = { 880021: 'ART fijo', 880025: 'Seguro de vida obligatorio' };
/** Patronales con alícuota: Axton la guarda en la cantidad. */
const CON_ALICUOTA = new Set(['880011', '880012', '880013', '880014', '880015', '880022']);
const ART_VARIABLE = '880022';
/** Los totales del recibo que el Tabulado tiene que traer: sin uno, un cero se confunde con "no vino". */
const TOTALES_RECIBO = { bruto: 'Bruto', exento: 'Exento', retenciones: 'Retenciones', neto: 'Neto' };

/** Los totales de la liquidación: [columna, id, nombre]. El concepto que ES cada total lleva el mismo nombre. */
const TOTALES = [
  ['T_HAB', 1, 'Haberes'], ['T_REM', 2, 'Haberes con aporte'], ['T_DES', 3, 'Total descuentos'], ['T_NETO', 4, 'Neto a cobrar'],
  ['T_EXE_OS', 5, 'No remunerativos con aporte de obra social'],
];
const ID_NETO = '9000';
/** Los controles que ningún reporte de los que se leen alcanza a cubrir: control → qué falta. */
export const TODAVIA_NO_AXTON = {
  m4p_aportes_sac: 'los días trabajados del semestre no salen en ninguno de los reportes que se leen',
  m4p_cargas_familia: 'la Consulta Formulario 572 de Axton trae cuántos familiares hay y no cuáles; el importe que se dedujo se comprueba en «Ganancias: el impuesto recalculado»',
  m4p_parametros_vigencia: 'ninguno de los reportes que se leen trae desde cuándo vale cada parámetro',
  m4p_planilla_novedades: 'falta configurar la planilla de este cliente con los números de concepto de Axton',
  m4p_ausentismo: 'todavía no se lee el Reporte de Licencias de Axton',
  m4p_planilla_ausencias: 'todavía no se lee el Reporte de Licencias de Axton',
  m4p_sac: 'ningún reporte de Axton de los que se leen trae la base del SAC de cada mes ni los días del semestre',
  m4p_aumento_sin_retro: 'ninguno de los reportes que se leen trae el valor anterior de cada concepto ni desde cuándo cambió',
};
/** Lo que un control mira de menos con Axton, siempre. Va en la pantalla y en el resultado. */
const SALVEDADES_AXTON = {
  m4p_aportes: ['no reconoce a los jubilados, porque los reportes que se leen no dicen la condición previsional'],
  m4p_negativos: ['mira los totales del recibo, no los acumuladores de Axton'],
  m4p_contribuciones: ['marca lo que cambió de un mes al otro; no recalcula la ART ni los aportes sindicales'],
  m4p_siradig: ['no compara cuántos familiares hay cargados: el importe de las cargas de familia se comprueba en «Ganancias: el impuesto recalculado»', 'no dice si se importó antes o después de cada presentación, porque Axton no trae la fecha de importación'],
  m4p_acreditacion: ['si el archivo es el Listado de Acreditación de Axton, prueba lo que se mandó a pagar y no lo que pagó el banco'],
};
/** Con qué dato de Axton se arma cada tabla que puede faltar. */
const FALTA_TABLA = {
  acumulado_largo: 'el Tabulado del mes', conceptos: 'el Tabulado del mes', totales: 'el Tabulado del mes', normas: 'el Tabulado del mes',
  fases_alta: 'la fecha de ingreso (columna «Ingreso» del Tabulado o el Reporte de Legajos)',
  hist_empresas: 'la fecha de ingreso (columna «Ingreso» del Tabulado o el Reporte de Legajos)',
  datos_pago: 'el banco y el CBU: vienen en el Listado de Acreditación del mes, o en el Tabulado si se baja con esas columnas',
  formas_pago: 'el banco y el CBU: vienen en el Listado de Acreditación del mes, o en el Tabulado si se baja con esas columnas',
  hist_contratos: 'el Reporte de Legajos con la columna «F. vto. per. prueba»',
  ganancias_liquidado: 'el Totales de Concepto del mes, con todos los conceptos',
  ganancias_conceptos: 'el Reporte de conceptos ganancias (uno por cliente)',
  ganancias_tomado: 'el Reporte de Acumuladores del mes, o el Control de Ganancias',
  ganancias_tig: 'el Control de Ganancias del mes, de todos los legajos',
  axton_novedades: 'la Consulta de novedades del mes', axton_conceptos_fijos: 'el Reporte de Conceptos (lo que está fijo en cada legajo)',
  axton_asiento: 'el Asiento de Sueldos del mes, con el legajo y el número de concepto', axton_liquidado: 'el Tabulado del mes', recibos: 'el Tabulado del mes',
  siradig_deducciones: 'la Consulta Formulario 572', empleados: 'el CUIL de cada legajo (el Tabulado o la Consulta Formulario 572)',
};
/** Renglón de Ganancias en Axton → la columna que mira cada control. */
const RENGLON_TIG = { 1100: 'TOT_CON_IMP', 1101: 'TOT_CON_IMP', 1107: 'TOT_CON_IMP', 1120: 'TOT_JUBILACION', 1121: 'TOT_OTRAS_DED', 1122: 'TOT_OBRA_SOC', 1150: 'IMPUESTO' };
/** Los parámetros del cliente que valen igual en Axton. Los demás nombran conceptos, columnas o empresas de Meta4. */
export const PARAMETROS_EN_AXTON = ['umbral_neto_pct', 'tope_proporcional_ingreso_baja', 'acredita_por_cuil'];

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
 * @param {{ meses: object[], legajos: object|null, ganancias?: object, cargado?: object }} carpeta lo que devuelve `leerCarpetaAxton`
 * @param {object} opts
 * @param {string} opts.period el mes controlado ('AAAA-MM')
 * @param {string} [opts.legajoKeyMode]
 * @param {string} [opts.cliente] su `code`: define qué exentos llevan obra social
 * @param {{ desde: string, hasta?: string, valor: number }[]} [opts.topes] tope de aportes por mes (pantalla Período)
 * @returns {{ tablas: object, faltantesPorTabla: object, avisos: string[], meses: object[], parametros: object, noCorren: object }}
 *   `noCorren`: control → por qué no puede correr con estos archivos, aunque las tablas alcancen
 */
export function armarTablasAxton({ meses, legajos = null, ganancias = null, acreditacion = [], cargado = null }, { period, legajoKeyMode, cliente, topes = [] } = {}) {
  const conObraSocial = new Set(EXENTOS_CON_OBRA_SOCIAL[cliente] || []);
  const keyFn = makeLegajoKey(legajoKeyMode);
  const avisos = [];
  const incompletos = [];                 // meses sin Totales: { period, grupos sin cerrar, códigos que trae }
  const resumenMeses = [];
  const acum = new Map();                 // 'legajo|pago|tipo' → { ..., cols: Map }
  const catalogo = new Map();             // código → { nombre, grupo }
  const columnas = new Set();
  const personas = new Map();             // clave de legajo → { legajo, cuil, nombre, ficha: { convenio, categoria, cargo }, fases: Map(ingreso → egreso) }
  const fichas = new Map();               // mes → clave de legajo → { convenio, categoria, cargo }: para ver qué cambió de un mes al otro
  const cuentas = new Map();              // clave de legajo → [{ pago, period, cbu, banco }]
  const netos = [];                       // el mes controlado: { legajo, fec_pago, neto }, uno por recibo
  const liquidado = [];                   // el mes controlado, para Ganancias: { legajo, codigo, importe }, y una fila sin código por recibo
  const porConcepto = [];                 // el mes controlado, para lo cargado: { legajo, codigo, nombre, grupo, cantidad, importe }, uno por recibo y concepto
  const porMes = [];                       // todos los meses: { legajo, pago, codigo, importe }, para decir qué concepto cambió en Ganancias
  const retenciones = new Map();           // 'legajo|mes' → [{ clave, cuil, importe, forzada }]: la retención de Ganancias de cada recibo
  let sinCerrar = null;                   // del mes controlado: { recibos, de }, los que no suman lo que dice el Tabulado

  const persona = (legajo) => {
    const k = keyFn(legajo);
    if (!personas.has(k)) personas.set(k, { legajo: String(legajo).trim(), cuil: null, nombre: '', ficha: {}, fases: new Map() });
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
      avisos.push(`${mesTxt(m.period)}: REVISAR, vino el Totales de Concepto sin el Tabulado, que es el que dice qué recibos se pagaron. El mes no entra.`);
      continue;
    }
    const faltan = Object.entries(TOTALES_RECIBO).filter(([key]) => !m.tabulado.parseMetadata.totalizadores.some(t => t.key === key)).map(([, n]) => n);
    if (faltan.length) {
      avisos.push(`${mesTxt(m.period)}: REVISAR, el Tabulado no trae ${faltan.join(', ')}. Sin esos totales no se puede probar cada recibo y el mes no entra.`);
      continue;
    }
    const info = { period: m.period, fuente: m.totales ? 'totales' : 'tabulado', sinFecha: !m.tabulado.parseMetadata.fichaPresente.includes('fechaPago'),
      cantidades: m.totales ? true : m.tabulado.parseMetadata.cantidadesDisponibles, recibos: 0, legajos: 0, neto: 0, corridos: 0 };
    const meta = m.tabulado.parseMetadata;
    // 1. Los recibos, del Tabulado.
    const recibos = new Map();            // 'legajo|liquidación' → recibo
    const clavesLiq = new Set();
    const sinFecha = [], repetidos = [];
    // Un diseño sin la columna F.R.P.: todos los reportes de Axton filtran por período, así que el recibo es de ese mes igual. La
    // fecha se toma al último día y se dice. Si la columna vino y falta en algún recibo, ése queda afuera: puede no estar pagado.
    const sinColumnaFecha = info.sinFecha;
    for (const fila of m.tabulado.parsedRows) {
      const r = sinColumnaFecha ? { ...fila, fecha_pago: ultimoDia(m.period) } : fila;
      const liq = leerLiquidacion(r.liquidacion);
      const k = `${keyFn(r.legajo)}|${liq.clave}`;
      clavesLiq.add(liq.clave);
      fase(r.legajo, r.ingreso, r.egreso);
      if (r.cuil) persona(r.legajo).cuil = r.cuil;
      if (r.apellido_nombre) persona(r.legajo).nombre = r.apellido_nombre;
      for (const k of ['convenio', 'categoria', 'cargo']) if (r[k]) {
        persona(r.legajo).ficha[k] = String(r[k]).trim();
        if (!fichas.has(m.period)) fichas.set(m.period, new Map());
        const suyas = fichas.get(m.period), leg = keyFn(r.legajo);
        suyas.set(leg, { ...suyas.get(leg), [k]: String(r[k]).trim() });
      }
      if (!r.fecha_pago) { sinFecha.push(r.legajo); continue; }
      if (recibos.has(k)) repetidos.push(r.legajo);
      const x = recibos.get(k) || { legajo: persona(r.legajo).legajo, pago: r.fecha_pago, clave: liq.clave, tipo: liq.tipo || liq.clave, neto: 0, rem: 0, exe: 0, ret: 0, filas: [] };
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
    if (sinColumnaFecha) {
      avisos.push(`${mesTxt(m.period)}: el Tabulado se bajó con un diseño sin la fecha de pago (columna F.R.P.). Todos sus recibos se toman como pagados el ${ultimoDia(m.period).split('-').reverse().join('/')}.`);
    }
    if (sinFecha.length) {
      avisos.push(`${mesTxt(m.period)}: REVISAR, ${plural(sinFecha.length, 'recibo', 'recibos')} del Tabulado sin fecha de pago (columna F.R.P.) quedaron afuera (legajos ${lista(sinFecha)}).`);
    }
    if (!recibos.size) continue;
    if (repetidos.length) avisos.push(`${mesTxt(m.period)}: ${plural(repetidos.length, 'legajo', 'legajos')} con dos recibos de la misma liquidación, sumados: ${lista(repetidos)}.`);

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
        avisos.push(`${mesTxt(m.period)}: REVISAR, ninguna liquidación del Totales de Concepto coincide con las del Tabulado: no son del mismo mes o de la misma empresa. El mes no entra.`);
        continue;
      }
      for (const [liq, x] of noPagadas) {
        avisos.push(`${mesTxt(m.period)}: "${liq}" no está en el Tabulado y no se toma como paga (${plural(x.filas, 'fila', 'filas')}`
          + `${x.conHaberes ? '). REVISAR: tiene haberes o retenciones, así que falta en el Tabulado' : ', sólo conceptos patronales)'}.`);
      }
      if (sinRecibo.size) avisos.push(`${mesTxt(m.period)}: REVISAR, ${plural(sinRecibo.size, 'legajo', 'legajos')} con conceptos en el Totales y sin ese recibo en el Tabulado, afuera: ${lista([...sinRecibo])}.`);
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
      const malos = noCierran.length + sinFilas.length;
      const s = { rem: 0, exe: 0, ret: 0, pat: 0 };
      for (const d of detalle.get(rec) || []) { const g = catalogo.get(d.cod)?.grupo; if (g) s[g] += d.imp || 0; }
      if (m.totales) {
        if ([s.rem - rec.rem, s.exe - rec.exe, s.ret - rec.ret, s.rem + s.exe - s.ret - rec.neto].some(d => Math.abs(d) > TOL)) noCierran.push(rec.legajo);
        else if (!detalle.has(rec)) sinFilas.push(rec.legajo);
      } else {
        if (Math.abs(rec.rem + rec.exe - rec.ret - rec.neto) > TOL) noCierran.push(rec.legajo);
        for (const g of ['rem', 'exe', 'ret']) { const d = rec[g] - s[g]; if (Math.abs(d) > TOL) { falta[g][0]++; falta[g][1] += d; } }
      }
      if (m.period === period) liquidado.push({ legajo: rec.legajo, codigo: '', importe: 0, incompleto: noCierran.length + sinFilas.length > malos });
      // 4. Al acumulado. Los totales salen del recibo del Tabulado. Un recibo pagado en otro mes queda en su período, que es
      // como Axton filtra todos los reportes: la fecha se lleva al primer o al último día.
      let { pago } = rec;
      if (pago.slice(0, 7) !== m.period) { info.corridos++; pago = pago > m.period ? ultimoDia(m.period) : `${m.period}-01`; }
      const k = [rec.legajo, pago, rec.tipo].join('|');
      if (m.period === period) netos.push({ legajo: rec.legajo, fec_pago: pago, neto: redondo(rec.neto) });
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
        if (d.imp) porMes.push({ legajo: rec.legajo, pago, codigo: d.cod, importe: d.imp });
        if (m.period === period && d.imp) liquidado.push({ legajo: rec.legajo, codigo: d.cod, importe: d.imp });
        if (conObraSocial.has(d.cod)) sumar('T_EXE_OS', d.imp);
        if (CON_ALICUOTA.has(d.cod)) alicuota(`P${d.cod}`, d.cant);
        for (const e of EQUIVALENCIAS_AXTON) if (e.codigos.includes(d.cod)) sumar(`E${e.meta4}`, e.campo === 'cant' ? d.cant : d.imp);
      }
      if (ganancias) {
        const enElMes = `${keyFn(rec.legajo)}|${m.period}`, retuvo = (cods) => (detalle.get(rec) || []).reduce((t, d) => t + (cods.includes(d.cod) ? d.imp || 0 : 0), 0);
        if (!retenciones.has(enElMes)) retenciones.set(enElMes, []);
        const cuils = [...new Set(rec.filas.map(f => String(f.cuil || '').replace(/\D/g, '')))];
        retenciones.get(enElMes).push({ clave: rec.clave, cuil: cuils.length === 1 && cuils[0] ? cuils[0] : null, importe: redondo(retuvo(['609995', GANANCIAS_FORZADA])), forzada: Math.abs(retuvo([GANANCIAS_FORZADA])) > TOL });
      }
      if (m.period === period) {
        const deEste = new Map();
        for (const d of detalle.get(rec) || []) {
          const x = deEste.get(d.cod) || { legajo: rec.legajo, codigo: d.cod, nombre: catalogo.get(d.cod)?.nombre || '', grupo: catalogo.get(d.cod)?.grupo || null, cantidad: null, importe: null };
          if (d.cant !== null) x.cantidad = redondo((x.cantidad || 0) + d.cant);
          if (d.imp !== null) x.importe = redondo((x.importe || 0) + d.imp);
          deEste.set(d.cod, x);
        }
        porConcepto.push(...deEste.values());
      }
      info.recibos++; info.neto += rec.neto; legs.add(keyFn(rec.legajo));
    }
    // Qué grupos quedaron incompletos y qué columnas trae el diseño: con eso se sabe de qué concepto no hay historia.
    if (!m.totales) incompletos.push({ period: m.period, grupos: new Set(Object.keys(falta).filter(g => falta[g][0])), trae: new Set(meta.conceptos.map(c => c.codigoBase)) });
    info.legajos = legs.size; info.neto = redondo(info.neto);
    info.noCierran = noCierran.length;
    if (m.period === period) sinCerrar = { recibos: noCierran.length + sinFilas.length, de: recibos.size };
    info.sinDetalle = Object.fromEntries(Object.entries(falta).map(([g, [n, v]]) => [g, { recibos: n, importe: redondo(v) }]));
    resumenMeses.push(info);
    if (noCierran.length) avisos.push(`${mesTxt(m.period)}: REVISAR, ${plural(noCierran.length, 'recibo', 'recibos')} ${m.totales ? 'donde los conceptos no suman el Bruto, el Exento, las Retenciones o el Neto' : 'donde Bruto más Exento menos Retenciones no da el Neto'} del Tabulado: legajos ${lista(noCierran)}.`);
    if (sinFilas.length) avisos.push(`${mesTxt(m.period)}: REVISAR, ${plural(sinFilas.length, 'recibo', 'recibos')} del Tabulado sin ningún concepto en el Totales: legajos ${lista(sinFilas)}.`);
    if (distintas.size) avisos.push(`${mesTxt(m.period)}: dos recibos del mismo día con alícuota distinta, queda la del primero: ${lista([...distintas])}.`);
    const nombresGrupo = { rem: 'remunerativos', exe: 'exentos', ret: 'retenciones' };
    const partes = Object.entries(falta).filter(([, [n]]) => n).map(([g, [n]]) => `${nombresGrupo[g]} en ${plural(n, 'recibo', 'recibos')}`);
    if (partes.length) {
      avisos.push(`${mesTxt(m.period)}: vino sólo el Tabulado y su diseño deja conceptos afuera (${partes.join('; ')}). El neto y los haberes salen de los totales del recibo; `
        + `el detalle por concepto de ese mes está incompleto${falta.ret[0] ? ', y ahí puede haber un recupero de sobregiro que no se ve' : ''}.`);
    }
    if (info.corridos) {
      avisos.push(`${mesTxt(m.period)}: ${plural(info.corridos, 'recibo se pagó', 'recibos se pagaron')} en otro mes. ${info.corridos === 1 ? 'Queda' : 'Quedan'} en el período de Axton.`);
    }
  }

  // Un sobregiro o un recupero que no se ve se lee como deuda cancelada o como deuda de más: con un mes sin Totales no se arma.
  // También cuenta uno más viejo que los doce meses: el control busca hacia atrás de dónde viene cada saldo.
  const noCorren = { ...TODAVIA_NO_AXTON };
  const conTabuladoSolo = resumenMeses.filter(x => x.fuente === 'tabulado' && x.period <= period).map(x => mesTxt(x.period));
  if (conTabuladoSolo.length) {
    const cols = new Set(['E8508', 'E8505']);
    for (const e of acum.values()) for (const c of cols) e.cols.delete(c);
    cols.forEach(c => columnas.delete(c));
    noCorren.m4p_sobregiros = `necesita el Totales de Concepto de los doce meses y de ${lista(conTabuladoSolo, 24)} vino sólo el Tabulado, que puede no traer el recupero`;
    avisos.push(`Sobregiros no se controla: ${noCorren.m4p_sobregiros}.`);
  }
  // Los tres de D-180. Un haber que el Tabulado deja afuera se leería como un concepto que falta.
  if (incompletos.some(x => x.period === period && (x.grupos.has('rem') || x.grupos.has('exe')))) {
    noCorren.m4p_concepto_falta = `de ${mesTxt(period)} vino sólo el Tabulado y su diseño deja haberes afuera: necesita el Totales de Concepto del mes`;
  }
  if (sinCerrar && sinCerrar.recibos * 2 >= sinCerrar.de) {
    noCorren.m4p_ganancias = `en ${sinCerrar.recibos} de ${sinCerrar.de} recibos de ${mesTxt(period)} los conceptos no suman lo que dice el Tabulado: bajá de nuevo el Totales de Concepto, con todos los conceptos`;
  }
  // El mismo número no es el mismo concepto en todos los clientes (en Geopagos el 2250 es el plus): no se cuentan días de otra cosa.
  const [pagos] = EQUIVALENCIAS_AXTON.find(e => e.meta4 === '3550').codigos;
  if (/\bplus\b/i.test(catalogo.get(pagos)?.nombre || '')) {
    noCorren.m4p_vacaciones = `en este cliente el ${pagos} es «${catalogo.get(pagos).nombre}» y no los días de vacaciones: falta configurar cuál es el concepto`;
  }
  // Un haber del mes controlado o del anterior (el control compara los dos) que en uno de los tres meses previos no tiene columna, cuando a ese mes le falta algo de su grupo: "no vino" se
  // va a leer como "no lo cobró". No se deduce cuál es el que falta: puede ser uno que hoy ya no se liquida.
  const columnasDe = (...ms) => new Set([...acum.values()].filter(e => ms.includes(e.pago.slice(0, 7))).flatMap(e => [...e.cols.keys()]));
  const delMes = columnasDe(period), delMesYElAnterior = columnasDe(period, mesMenos(period, 1));
  const previos = incompletos.filter(x => x.period < period && x.period >= mesMenos(period, 3) && (x.grupos.has('rem') || x.grupos.has('exe')));
  const sinHistoria = [...catalogo].filter(([cod, c]) => ['rem', 'exe'].includes(c.grupo) && delMesYElAnterior.has(`C${cod}`) && previos.some(x => x.grupos.has(c.grupo) && !x.trae.has(cod)));
  const anteriorIncompleto = previos.some(x => x.period === mesMenos(period, 1));
  if (anteriorIncompleto) {
    avisos.push(`REVISAR Variación de netos: ${mesTxt(mesMenos(period, 1))}, el mes contra el que se compara, vino sólo con el Tabulado y le faltan conceptos. Puede marcar de más o de menos.`);
  }
  if (sinHistoria.length) {
    avisos.push(`REVISAR Variación de netos: ${lista(sinHistoria.map(([cod, c]) => `${cod} ${c.nombre}`), 40)}. Se liquidaron este mes o el anterior y el Tabulado de un mes previo no trae la columna, `
      + `así que el control los toma como no habituales aunque se cobren siempre. Se resuelve con el Totales de Concepto de ${lista(previos.map(x => mesTxt(x.period)))}.`);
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
    tablas.recibos = netos;                // el acumulado junta los del mismo tipo y día: Acreditación necesita cada recibo
    tablas.rl_columnas = [...columnas].sort().map(columna => ({ tabla: 'axton', columna }));
    tablas.conceptos = [];
    tablas.normas = [];
    // Un total que ningún recibo usó no se declara: el control no tiene que creer que lo hay.
    const totales = TOTALES.filter(([col]) => columnas.has(col));
    tablas.totales = totales.map(([, id, n]) => ({ ID_TOTAL: String(id), N_TOTAL: n }));
    const alta = (id, nombre, col, anticipo = '') => tablas.conceptos.push({ ID_CONCEPTO: String(id), NOMBRE_LARGO: nombre, N_ACUMULADO: col, ANTICIPO: anticipo });
    const bits = (...ids) => TOTALES.map(([, id]) => (ids.includes(id) ? '1' : '0')).join('');
    for (const [col, id, n] of totales) {
      const idc = col === 'T_NETO' ? ID_NETO : String(9 * CORRIDO + id);
      alta(idc, n.startsWith('Total') || col === 'T_NETO' ? n : `Total ${n.toLowerCase()}`, col);
      tablas.normas.push({ ID_CONCEPTO: idc, SALIDA_TOTAL: '', ID_TOTAL: String(id) });
    }
    for (const [cod, c] of catalogo) {
      if (!columnas.has(`C${cod}`)) continue;
      const id = RESERVADOS.has(cod) ? String(CORRIDO + Number(cod)) : cod;
      alta(id, NOMBRES_PATRONALES[cod] || c.nombre, `C${cod}`, c.grupo === 'pat' ? 'no' : ANTICIPOS.get(cod));
      const suma = { rem: bits(1, 2), exe: conObraSocial.has(cod) ? bits(1, 5) : bits(1), ret: bits(3) }[c.grupo];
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
  for (const f of ganancias?.formulario572?.filas || []) persona(f.legajo).cuil ||= f.cuil;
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

  // El CBU de un mes en que el Tabulado no lo trae sale del Listado de Acreditación, que dice a qué cuenta se mandó a pagar.
  const conCuenta = new Set([...cuentas.values()].flat().map(x => x.period));
  const cbuDelListado = !conCuenta.has(period);
  for (const a of acreditacion) {
    const mes = esDelMes(a, period) ? period : a.mes;
    if (mes > period || conCuenta.has(mes)) continue;
    for (const r of leerAcreditaciones([a], { axton: true }).renglones) {
      if (!r.legajo || r.forma === undefined) continue;   // un archivo del banco no es el listado de Axton
      persona(r.legajo);
      const k = keyFn(r.legajo);
      if (!cuentas.has(k)) cuentas.set(k, []);
      cuentas.get(k).push({ pago: r.fecha || ultimoDia(mes), period: mes, cbu: r.cbu[0]?.[2] || '', banco: r.banco, forma: r.forma });
    }
  }

  // Datos de pago del mes controlado: el banco y el CBU de cada recibo. El cambio de cuenta se ve comparando contra lo
  // último que cobró en un mes anterior, que es lo más cerca que está Axton de la fecha de modificación de Meta4.
  if (cuentas.size) {
    tablas.datos_pago = [];
    const formas = new Map([['TR', 'Transferencia']]);
    const hayAnterior = [...cuentas.values()].flat().some(x => x.period < period);
    let cambios = 0;
    for (const [k, pagos] of cuentas) {
      const orden = pagos.filter(x => x.period <= period).sort((a, b) => a.period.localeCompare(b.period) || a.pago.localeCompare(b.pago));
      const ultimo = orden.filter(x => x.period < period).at(-1);
      const antes = new Set(orden.filter(x => x.period === ultimo?.period && x.pago === ultimo.pago).map(x => x.cbu));
      const vistos = new Set();
      for (const x of orden.filter(o => o.period === period)) {
        if (vistos.has(`${x.cbu}|${x.banco}`)) continue;
        vistos.add(`${x.cbu}|${x.banco}`);
        // El listado escribe «BANCO» a quien cobra en una cuenta. Otra forma (efectivo, cheque) queda con su nombre.
        const forma = !x.forma || /banc|transf|cuenta/i.test(x.forma) ? 'TR' : x.forma;
        if (forma !== 'TR') formas.set(forma, forma);
        const cambio = !!ultimo && !!x.cbu && !antes.has(x.cbu);
        if (cambio) cambios++;
        tablas.datos_pago.push({ ID_EMPLEADO: personas.get(k).legajo, ID_DATO_PAGO: String(vistos.size), FEC_INICIO: '', FEC_FIN: '',
          ID_FORMA_PAGO: forma, CBU: x.cbu, ID_BANCO: x.banco, ...(cbuDelListado ? { DEL_LISTADO: '1' } : {}),
          ...(hayAnterior ? { FEC_ULT_ACTUALIZAC: cambio ? (x.pago.slice(0, 7) === period ? x.pago : ultimoDia(period)) : '' } : {}) });
      }
    }
    if (tablas.datos_pago.length) {
      tablas.formas_pago = [...formas].map(([id, n]) => ({ ID_FORMA_PAGO: id, N_FORMA_PAGO: n }));
      tablas.bancos = [...new Set(tablas.datos_pago.map(r => r.ID_BANCO).filter(Boolean))].map(b => ({ ID_BANCO: b, N_BANCO: b }));
      avisos.push(cbuDelListado
        ? `El Tabulado de ${mesTxt(period)} no trae el CBU ni el banco: salen del Listado de Acreditación, que dice a qué cuenta se mandó a pagar.`
        : 'El Tabulado trae el CBU y el banco, no la forma de cobro: se toma a todos como transferencia, así que a quien cobra de otra forma lo va a marcar sin CBU.');
      if (hayAnterior) avisos.push(`Cambios de CBU: ${cambios}, comparando con el recibo anterior. La fecha que se muestra es la del primer pago con la cuenta nueva, no la del cambio.`);
    } else delete tablas.datos_pago;
  }

  // Lo cargado y lo contabilizado del mes (js/controls/axtonCargado.js). Con un Tabulado que deja conceptos afuera va qué columnas trae: lo que no se ve no es lo que no se liquidó.
  if (porConcepto.length) {
    tablas.axton_liquidado = porConcepto;
    const incompleto = incompletos.find(x => x.period === period && x.grupos.size);
    if (incompleto) tablas.axton_columnas = [...incompleto.trae].map(codigo => ({ codigo }));
  }
  const delMesCargado = (r) => cargado?.[r]?.find(x => x.period === period || x.period === null)?.filas;
  for (const [tabla, r] of [['axton_novedades', 'novedades'], ['axton_conceptos_fijos', 'conceptosFijos'], ['axton_asiento', 'asiento']]) {
    const filas = delMesCargado(r);
    if (filas?.length) tablas[tabla] = filas;
  }

  if (topes.length) {
    tablas.val_sociedad = topes.map(t => ({ ID_SOCIEDAD: '1', ID_CONCEPTO: '606', NOMBRE_LARGO: 'Tope de aportes', FEC_INICIO: t.desde, FEC_FIN: t.hasta || '', VALOR: String(t.valor) }));
  }
  // Ganancias: lo liquidado, a qué acumulador va cada concepto y lo que tomó. Con un concepto afuera, lo liquidado daría de menos.
  if (liquidado.some(x => x.codigo) && !incompletos.some(x => x.period === period && x.grupos.size)) {
    tablas.ganancias_liquidado = liquidado.map(x => ({ ...x, nombre: catalogo.get(x.codigo)?.nombre || '', grupo: catalogo.get(x.codigo)?.grupo || null }));
  }
  if (ganancias?.conceptosGanancias) {
    tablas.ganancias_conceptos = ganancias.conceptosGanancias.filas.map(c => ({ ...c, grupo: grupoDe(c.grupo), bajado: ganancias.conceptosGanancias.fecha }));
  }
  // Con más de un formulario por legajo no se sabe si el último incluye a los otros: para lo tomado en el mes hace falta el de acumuladores.
  const repetidos = ganancias?.control[period]?.repetidos || [];
  if (!ganancias?.acumuladores && repetidos.length) {
    noCorren.m4p_ganancias = `el Control de Ganancias trae más de un formulario de un mismo legajo (${lista(repetidos, 5)}): para éste hace falta el Reporte de Acumuladores del mes`;
  }
  const tomado = ganancias?.acumuladores || (repetidos.length ? null : ganancias?.control[period]);
  if (tomado) tablas.ganancias_tomado = tomado.filas.map(f => ({ ...f, fuente: ganancias.acumuladores ? 'acumuladores' : 'control' }));

  if (ganancias?.control[period]) {
    const fechas = (legajo) => {
      const [alta, baja] = [...(personas.get(keyFn(legajo))?.fases || [])].sort(([a], [b]) => a.localeCompare(b)).at(-1) || [];
      return { alta: alta || null, baja: baja || null };
    };
    const tig = tigDeAxton(ganancias.control, { keyFn, fechas, retenciones: (legajo, mes) => retenciones.get(`${keyFn(legajo)}|${mes}`) || [] });
    tablas.ganancias_tig = tig.filas;
    avisos.push(...tig.avisos);
    if (ganancias.conceptosGanancias) {
      const destino = new Map(ganancias.conceptosGanancias.filas.map(c => [c.codigo, renglonesDelConcepto({ ...c, grupo: grupoDe(c.grupo) })]));
      tablas.ganancias_tnm = porMes.map(x => ({ legajo: x.legajo, fec_pago: x.pago, fec_imputacion: x.pago, codigo: x.codigo, nombre: catalogo.get(x.codigo)?.nombre || '',
        tipo: ['rem', 'exe'].includes(catalogo.get(x.codigo)?.grupo) ? 'H' : 'D', renglon: (destino.get(x.codigo) || []).map(r => RENGLON_TIG[r]).find(Boolean) || null,
        es_sac: ES_SAC.test(catalogo.get(x.codigo)?.nombre || ''), importe: x.importe }));
    }
  }
  if (ganancias?.formulario572) {
    const { anios } = ganancias.formulario572, otros = anios.filter(a => a !== period.slice(0, 4));
    if (!anios.includes(period.slice(0, 4))) noCorren.m4p_siradig = `la Consulta Formulario 572 es de ${anios.join(' y ') || 'un año que no dice'} y el mes controlado es de ${period.slice(0, 4)}`;
    else if (otros.length) avisos.push(`La Consulta Formulario 572 trae también filas de ${otros.join(' y ')}: no se usan.`);
    tablas.siradig_deducciones = ganancias.formulario572.deducciones;
    tablas.siradig_retenciones = ganancias.formulario572.retenciones;
  }

  const cambios = cambiosEntreMeses(fichas, mesMas(period, -1), period);
  if (cambios) tablas.cambios_ficha = cambios;

  const porRango = [...catalogo].filter(([, c]) => c.porRango).map(([cod]) => cod);
  if (porRango.length) avisos.push(`Conceptos que sólo se vieron en un Tabulado (sin grupo): se clasificaron por el rango de su número y así cierran o no contra los totales del recibo: ${lista(porRango, 30)}.`);
  // El total armado acá para la obra social no es un acumulador del cliente: una suspensión que se corrige lo deja negativo y está bien.
  const parametros = { cliente: { columnas_negativas_por_diseno: ['T_EXE_OS'] }, motivos: { columnas_negativas_por_diseno: 'Total armado por la app a partir de Axton: baja cuando se corrige una suspensión' } };
  /** El nombre de estos legajos y lo que dice su ficha, para mostrarlos al lado del número. */
  const nombresDe = (legajos) => Object.fromEntries(legajos.map(l => [l, personas.get(keyFn(l))?.nombre]).filter(([, n]) => n));
  const fichasDe = (legajos) => Object.fromEntries(legajos.map(l => [l, personas.get(keyFn(l))?.ficha]).filter(([, f]) => f && Object.keys(f).length));
  return { tablas, faltantesPorTabla: {}, avisos, meses: resumenMeses, parametros, noCorren, nombresDe, fichasDe, cbuDelListado: cbuDelListado && !!tablas.datos_pago };
}

/**
 * Los parámetros para correr con Axton: los del cliente que valen en los dos sistemas y los que arma el lector.
 * @param {object|null} parametros lo guardado para el cliente ({ cliente, empresas, motivos })
 * @param {{ parametros: object }} armado lo que devuelve `armarTablasAxton`
 */
export function parametrosParaAxton(parametros, armado) {
  const propios = Object.fromEntries(Object.entries(parametros?.cliente || {}).filter(([k]) => PARAMETROS_EN_AXTON.includes(k)));
  return { cliente: { ...propios, ...armado.parametros.cliente }, empresas: {}, motivos: { ...(parametros?.motivos || parametros?._motivos), ...armado.parametros.motivos } };
}

/**
 * Qué puede correr un control con los reportes que se subieron, dicho con los nombres de Axton. Misma forma que
 * `evaluarNecesidades`, que es quien decide; acá se dice qué bajar en vez de qué tabla falta.
 *
 * @param {string} controlId
 * @param {{ armado: object, carga: object, paquete: object, period: string, archivos?: object }} ctx
 *   `archivos.acreditacion[].mes`: de qué mes es la mayoría de sus fechas, si se sabe
 */
export function evaluarAxton(controlId, { armado, carga, paquete, period, archivos = {} }) {
  const no = (motivos) => ({ estado: 'no_puede', motivos, sinMirar: [], pide: [], faltanArchivos: [], pedirDeNuevo: false });
  const nec = necesidadesDe(controlId, 'axton');
  // `todavia`: no lo arregla ningún archivo. La pantalla lo separa de los que esperan un reporte.
  if (TODAVIA_NO_AXTON[controlId] || !nec) return { ...no([TODAVIA_NO_AXTON[controlId] || 'no hay definición de qué necesita']), todavia: true };
  const sinMes = Array.from({ length: nec.meses }, (_, k) => mesMenos(period, k)).filter(m => !paquete.tieneMes(m)).reverse();
  // Uno que se subió y no entró no falta: el aviso de arriba dice qué tiene.
  const subido = (m) => (carga.leidos || []).some(l => l.reporte === 'tabulado' && l.period === m);
  const noEntro = sinMes.filter(subido), noVino = sinMes.filter(m => !subido(m));
  if (sinMes.length) {
    return no([
      ...(noVino.length ? [`falta el Tabulado de ${lista(noVino.map(mesTxt), 12)}${controlId === 'm4p_sobregiros' ? ', y el Totales de Concepto de los doce meses' : ''}`] : []),
      ...(noEntro.length ? [`el Tabulado de ${lista(noEntro.map(mesTxt), 12)} se cargó y no se incluyó: el motivo está en los avisos`] : []),
    ]);
  }
  if (controlId === 'm4p_vacaciones') {
    // Este control cuenta días, y los días son la cantidad del concepto: con un Tabulado de importes solos no hay qué contar.
    const sinDias = armado.meses.filter(m => !m.cantidades && [period, mesMenos(period, 1)].includes(m.period)).map(m => mesTxt(m.period));
    if (sinDias.length) return no([`cuenta días y el Tabulado de ${sinDias.join(' y ')} trae sólo importes: bajalo de nuevo con las cantidades`]);
  }
  if (armado.noCorren[controlId]) return no([armado.noCorren[controlId]]);

  const faltan = nec.tablas.filter(t => !carga.tablas[t] || carga.faltantesPorTabla?.[t]?.length);
  const otras = [...new Set(faltan.filter(t => t !== 'val_sociedad').map(t => FALTA_TABLA[t] || `la tabla ${t}`))];
  if (otras.length) return no([`falta ${otras.join(' y ')}`]);
  if (faltan.includes('val_sociedad')) {
    return { ...no([`falta el tope de aportes de ${mesTxt(period)}`]), estado: 'necesita_dato', pide: ['tope'] };
  }
  const sinConcepto = nec.anclas.filter(a => a !== 'neto' && !paquete.col(a)).map(a => {
    const e = EQUIVALENCIAS_AXTON.find(x => META4_ANCLAS[a].ids.includes(x.meta4));
    return e ? `${e.nombre} (${e.codigos.join(', ')})` : META4_ANCLAS[a].label;
  });
  if (sinConcepto.length) return no([`los reportes que subiste no traen ${sinConcepto.join(' ni ')}: o no se liquidó, o el diseño del Tabulado lo deja afuera`]);
  const deOtroMes = nec.archivos.includes('acreditacion') && (archivos.acreditacion || []).length
    && !archivos.acreditacion.some(a => esDelMes(a, period));
  if (deOtroMes) return no([`el listado de acreditación es de ${lista([...new Set(archivos.acreditacion.map(a => mesTxt(a.mes)))])}: hace falta el de ${mesTxt(period)}`]);

  const e = evaluarNecesidades(controlId, { ...carga, sistema: 'axton' }, paquete, period, archivos);
  if (!['listo', 'listo_con_menos'].includes(e.estado)) return e;
  const sinMirar = salvedadesAxton(controlId, armado, period, e.sinMirar);
  const noDicen = nec.archivos.includes('acreditacion') ? (archivos.acreditacion || []).filter(a => a.mes === null).map(a => a.nombre) : [];
  if (noDicen.length) sinMirar.push(`no comprueba que el listado sea de ${mesTxt(period)}: ${lista(noDicen)} no dice${noDicen.length > 1 ? 'n' : ''} de qué mes es`);
  return { ...e, estado: sinMirar.length ? 'listo_con_menos' : 'listo', sinMirar, noAplica: [] };
}

/** Lo que el control dice que no mira y con Axton ya está dicho de otra manera, o no pasa: el que ingresó no tiene con qué compararse y el CBU no viene en el número de cuenta. */
const YA_DICHO = /jubilados|fórmula de cada concepto|val_convenio|val_sindicato|primer dato de pago de un ingreso|CBU cargado en el número de cuenta/;

/** Lo que este control mira de menos con estos reportes: lo propio de Axton más lo que el control mismo declaró. */
function salvedadesAxton(controlId, armado, period, propias = []) {
  const out = [...(SALVEDADES_AXTON[controlId] || [])];
  if (controlId === 'm4p_netos') {
    const previos = armado.meses.filter(m => m.fuente === 'tabulado' && m.period < period && m.period >= mesMenos(period, 3)).map(m => mesTxt(m.period));
    if (previos.length) out.push(`puede marcar de más: de ${lista(previos)} vino el Tabulado sin el Totales de Concepto, y puede faltarle algún concepto`);
  }
  if (controlId === 'm4p_concepto_falta') {
    const previos = armado.meses.filter(m => m.fuente === 'tabulado' && m.period < period && m.period >= mesMenos(period, 3)).map(m => mesTxt(m.period));
    if (previos.length) out.push(`puede marcar de menos: de ${lista(previos)} vino el Tabulado sin el Totales de Concepto, y lo que ese diseño deja afuera no se ve como habitual`);
  }
  if (controlId === 'm4p_bancarios') {
    out.push(armado.cbuDelListado ? 'mira a quienes están en el Listado de Acreditación, porque el Tabulado no trae el CBU'
      : 'toma a todos como que cobran por transferencia, porque el Tabulado no trae la forma de cobro');
  }
  if (controlId === 'm4p_contribuciones') {
    const sinCant = armado.meses.filter(m => !m.cantidades && [period, mesMenos(period, 1)].includes(m.period)).map(m => mesTxt(m.period));
    if (sinCant.length) out.push(`no informa si cambió una alícuota: de ${lista(sinCant)} vino sólo un Tabulado sin cantidades`);
  }
  if (['m4p_novedades', 'm4p_forzados'].includes(controlId)) {
    if (armado.tablas.axton_columnas) out.push('no mira los conceptos que el Tabulado del mes deja afuera: para eso sumá el Totales de Concepto');
    if (armado.meses.some(m => m.period === period && !m.cantidades)) out.push('comprueba que se liquidó y no la cantidad: el Tabulado del mes trae sólo importes');
  }
  // Sin el Reporte de Legajos el control lo dice junto con los jubilados, que en Axton ya está dicho arriba.
  if (propias.some(t => /pasantías/.test(t))) out.push('no reconoce las pasantías, y puede marcarlas de más: falta el Reporte de Legajos');
  return [...out, ...propias.filter(t => !YA_DICHO.test(t)).map(t => (t === 'no informa los cambios de CBU del mes'
    ? `${t}: para eso sumá el Listado de Acreditación de ${mesTxt(mesMenos(period, 1))}` : textoEnAxton(t)))];
}

const TABLA = '(?:val|hist|cod|mod|datos|formulas|formas|rl|netos|situa|siradig|contab)_[a-z_]+';
/** Los textos de los controles nombran a Meta4 y a sus tablas. En una corrida de Axton eso manda a buscar al lugar equivocado. */
const EN_AXTON = [
  [/\bval_convenio o hist_convenios\b/g, 'los valores del convenio'],
  [new RegExp(`\\s*\\(columna [A-Z_]+ de ${TABLA}\\)`, 'g'), ''],
  [new RegExp(`\\s*\\((?:faltan? )?${TABLA}(?:(?:, | o | y )${TABLA})*\\)`, 'g'), ''],
  [new RegExp(`${TABLA}(?:(?:, | o | y )${TABLA})*, la `, 'g'), 'la '],
  [new RegExp(`(?:,|:) ${TABLA}(?:(?:, | o | y )${TABLA})*(?=[:;.)\\]]|$)`, 'g'), ''],
  [/(?::|\.) [Pp]edir un paquete nuevo/g, ''],
  [/\b([Ee])l paquete no trae\b/g, (_, e) => `${e === 'E' ? 'L' : 'l'}os reportes que se subieron no traen`],
  [/\ben lo que trae el paquete\b/g, 'en los reportes que se subieron'],
  [/\bque trae el paquete\b/g, 'que se subieron'],
  [/\(concepto 3550\)/g, '(concepto 2250)'], [/\bel 450 tiene valor\b/g, 'el 2251 tiene valor'], [/, concepto 5820,/g, ','],
  [/\bforma de pago en Meta4: \S+?\)/g, 'el Tabulado no trae la forma de cobro)'],
  [/\bMeta4\b/g, 'Axton'],
  [/\b[CP](\d{3,6})\b/g, '$1'],
  [/\bE(\d{3,4})\b(?: \(concepto \d+\)| \(\d+\))?/g, (todo, id) => EQUIVALENCIAS_AXTON.find(x => x.meta4 === id)?.codigos.join('/') ?? todo],
];
const textoEnAxton = (t) => (t.includes(' ') ? EN_AXTON.reduce((x, [re, por]) => x.replace(re, por), t) : t);

/**
 * El resultado de un control corrido con Axton: los textos nombran a Axton y `sinMirar` dice lo que se miró de menos con estos
 * reportes. Los números y los códigos sueltos no se tocan.
 */
export function resultadoEnAxton(controlId, res, armado, period) {
  const pasar = (v) => {
    if (typeof v === 'string') return textoEnAxton(v);
    if (Array.isArray(v)) return v.map(pasar);
    if (v && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pasar(x)]));
    return v;
  };
  const out = { ...pasar(res), sistema: 'axton' };
  if (!res.error) {
    out.sinMirar = salvedadesAxton(controlId, armado, period, res.sinMirar);
    const legajos = [...new Set([...(res.filas || []), ...(res.miradas || [])].map(f => f.legajo).filter(Boolean))];
    out.nombres = armado.nombresDe(legajos);
    // El ingreso ya lo puso el paquete (js/controls/datosDelLegajo.js): acá se suma lo que dice el Tabulado.
    const datos = { ...res.datosLegajo };
    for (const [l, ficha] of Object.entries(armado.fichasDe?.(legajos) || {})) datos[l] = { ...datos[l], ...ficha };
    out.datosLegajo = datos;
  }
  return out;
}
