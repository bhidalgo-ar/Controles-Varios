// meta4PaqueteParser.js — Leer el paquete de extracción de Meta4
//
// El paquete lo deja el portero de extracciones (fuera de este repo,
// `extraer_paquete.py` en la carpeta de Migraciones): una carpeta con un CSV por
// tabla de Meta4, separado por `;`, en UTF-8 con BOM, más un `resumen.json` con
// el cliente, el período, la empresa, cuántos meses de acumulado trae y los
// errores de la bajada. Ver specs/importador-paquete-meta4.md.
//
// Acá sólo se LEE: texto → filas. Qué control puede correr con lo que llegó lo
// decide `js/controls/meta4Paquete.js`.
//
// **Los importes del CSV no pasan por `toNum()`, y es a propósito.** El CSV lo
// escribe Python (`str(Decimal)`): punto decimal, sin separador de miles
// ("1234.5600", "150.000"). `toNum()` está pensado para lo que escribe una
// persona o un Excel en es-AR, y lee "150.000" como ciento cincuenta mil. Acá el
// formato es de máquina y fijo, así que se lee con `numPaquete()`, que no
// adivina: vacío es `null` (no hay dato), y algo que no es un número de punto
// decimal también es `null` y se cuenta como celda ilegible.

import { periodToLabel } from '../utils/dates.js';
import { mensajeErrorSeguido } from '../utils/mensajeError.js';

/**
 * Las tablas que la app sabe usar, con las columnas que cada una TIENE que
 * traer. Es la forma mínima: si falta una, el control que la usa no corre y la
 * pantalla dice cuál falta (un default silencioso es un bug). El paquete puede
 * traer más columnas y más tablas; las de más se ignoran.
 *
 * `algunaDe`: grupos de nombres de los que tiene que venir uno (se lee con el
 * primero). `opcionales`: columnas que los controles leen si vienen; no se
 * exigen, pero se leen sin distinguir mayúsculas, igual que las obligatorias.
 * `soloConCorte`: la tabla viene sólo cuando el portero corta por empresa.
 * `siempreConDatos`: ninguna base la tiene vacía. Si llega con el encabezado y
 * sin filas, la extracción falló y vale como si no hubiera venido (`vinoVacia`).
 */
export const PAQUETE_TABLAS = {
  acumulado_largo: {
    label: 'Acumulado largo (importes por legajo, pago y columna)',
    columnas: ['legajo', 'fec_pago', 'fec_imputacion', 'columna', 'valor'],
  },
  rl_columnas: {
    label: 'Columnas del acumulado largo',
    columnas: ['tabla', 'columna'],
    siempreConDatos: true,
  },
  conceptos: {
    label: 'Catálogo de conceptos',
    columnas: ['ID_CONCEPTO', 'NOMBRE_LARGO', 'N_ACUMULADO'],
    siempreConDatos: true,
  },
  totales: {
    label: 'Totales de la liquidación',
    columnas: ['ID_TOTAL', 'N_TOTAL'],
    siempreConDatos: true,
  },
  normas: {
    label: 'Normas de cálculo (qué concepto suma a qué total)',
    columnas: ['ID_CONCEPTO', 'SALIDA_TOTAL', 'ID_TOTAL'],
    siempreConDatos: true,
  },
  hist_empresas: {
    label: 'Historia de empresas por legajo',
    columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_EMPRESA'],
    opcionales: ['ID_SOCIEDAD', 'FEC_ALTA_EMPLEADO'],
    siempreConDatos: true,
  },
  fases_alta: {
    label: 'Altas y bajas',
    columnas: ['ID_EMPLEADO', 'FEC_ALTA_EMPLEADO', 'FEC_BAJA'],
    siempreConDatos: true,
  },
  datos_pago: {
    label: 'Datos de pago (banco, CBU, forma de pago)',
    columnas: ['ID_EMPLEADO', 'ID_DATO_PAGO', 'FEC_INICIO', 'FEC_FIN', 'ID_FORMA_PAGO', 'CBU'],
    opcionales: ['ID_BANCO', 'NUM_CUENTA', 'FEC_ULT_ACTUALIZAC', 'ID_USUARIO'],
    siempreConDatos: true,
  },
  formas_pago: {
    label: 'Formas de pago',
    columnas: ['ID_FORMA_PAGO', 'N_FORMA_PAGO'],
    siempreConDatos: true,
  },
  val_sociedad: {
    label: 'Parámetros por sociedad (tope, mínimo, deducciones)',
    columnas: ['ID_SOCIEDAD', 'ID_CONCEPTO', 'NOMBRE_LARGO', 'FEC_INICIO', 'FEC_FIN', 'VALOR'],
  },
  hist_contratos: {
    label: 'Contratos (fin de contrato y de período de prueba)',
    columnas: ['ID_EMPLEADO', 'FEC_INI_CONTRATO', 'FEC_FIN_CONTRATO', 'FEC_FIN_PER_PRUEBA'],
  },
  hist_tp_empl: {
    label: 'Situación de revista y modalidad por legajo',
    columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_MOD_CONTRAT'],
    opcionales: ['ID_COD_CONDICI', 'ID_SITUA_REVIS'],
    siempreConDatos: true,
  },
  mod_contrat: {
    label: 'Modalidades de contrato',
    columnas: ['ID_MOD_CONTRAT'],
    siempreConDatos: true,
  },
  situa_revis: {
    label: 'Situaciones de revista',
    columnas: ['ID_SITUA_REVIS'],
  },
  ausentismos: {
    label: 'Ausencias cargadas (licencias, enfermedad)',
    columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_TIPO_AUSENTISMO'],
  },
  // Las tres que siguen las usan los controles 09, 11 y 22
  // (meta4PaqueteEntregables.js). Vienen en el paquete desde la primera versión.
  val_incidencia: {
    label: 'Novedades cargadas por legajo (el 09 las busca en lo liquidado)',
    columnas: ['ID_EMPLEADO', 'ID_CONCEPTO', 'FEC_INICIO', 'FEC_FIN', 'VALOR'],
    opcionales: ['FEC_ULT_ACTUALIZAC'],
  },
  val_fase_alta: {
    label: 'Valores cargados a mano en la fase de alta, como el sueldo (el 11 los compara por paga)',
    columnas: ['ID_EMPLEADO', 'FEC_ALTA_EMPLEADO', 'ID_CONCEPTO', 'FEC_INICIO', 'FEC_FIN', 'VALOR'],
    opcionales: ['FEC_ULT_ACTUALIZAC'],
  },
  contab_desg: {
    label: 'Contabilidad desglosada (líneas del asiento por legajo y concepto)',
    columnas: ['ID_EMPLEADO', 'FEC_PAGO', 'ID_CONCEPTO', 'DEBE', 'HABER'],
  },
  // Los conceptos del recibo, uno por fila: lo liquidado del 26 (meta4Ganancias.js). TIPO: H haber, D descuento, U unidades.
  i_acumulado: {
    label: 'Conceptos del recibo por legajo y pago (el 26 los compara con lo que tomó Ganancias)',
    columnas: ['ID_EMPLEADO', 'FEC_PAGO', 'FEC_IMPUTACION', 'ID_CONCEPTO', 'IMPORTE', 'TIPO'],
  },
  // Las que siguen las usa la versión 3 del script de controles y el portero las
  // sumó después (`extra: true`): un paquete viejo no las trae. Si vienen, los
  // controles las usan; si no, corren con lo que hay y lo dicen en los resultados.
  cod_condici: {
    label: 'Condiciones de SICOSS (jubilado, etc.)',
    columnas: ['ID_COD_CONDICI'],
    opcionales: ['N_COD_CONDICI'],
    siempreConDatos: true,
    extra: true,
  },
  formulas_vigentes: {
    label: 'Fórmulas vigentes de los conceptos',
    columnas: ['ID_CONCEPTO', 'LONG_INFO'],
    siempreConDatos: true,
    extra: true,
  },
  bancos: {
    label: 'Bancos (nombres)',
    columnas: ['ID_BANCO', 'N_BANCO'],
    siempreConDatos: true,
    extra: true,
  },
  // Historia completa de 8508 (sobregiro) y 8505 (recupero), sin tope de fecha y
  // ya cortada por empresa: el 04 busca ahí el sobregiro que cierra un recupero
  // de más. El importe puede venir como `importe` o como `valor`.
  sobregiros_historia: {
    label: 'Historia completa de sobregiros y recuperos (8508 y 8505)',
    columnas: ['legajo', 'fec_pago', 'columna'],
    algunaDe: [['importe', 'valor']],
    opcionales: ['sociedad', 'fec_imputacion', 'tp_pago', 'tp_imput', 'tabla', 'id_concepto'],
    extra: true,
  },
  // Las dos que siguen vienen sólo cuando el portero cortó por empresa en una
  // base compartida: lo de TODA la base, para mirar más allá del corte.
  netos_base: {
    label: 'Netos de toda la base, mes y anterior (el 01 busca ahí el mes anterior en otra empresa)',
    columnas: ['legajo', 'fec_pago', 'fec_imputacion', 'id_concepto'],
    algunaDe: [['importe', 'valor']],
    opcionales: ['sociedad'],
    extra: true,
    soloConCorte: true,
  },
  hist_empresas_base: {
    label: 'Historia de empresas de toda la base (el 01 y el 07, con corte por empresa)',
    columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_EMPRESA'],
    opcionales: ['ID_SOCIEDAD', 'FEC_ALTA_EMPLEADO'],
    siempreConDatos: true,
    extra: true,
    soloConCorte: true,
  },
  // Controles 03, 13, 14 y 19 (js/controls/meta4PaqueteFiscal.js). Las dos de
  // SIRADIG vigentes vienen en cualquier paquete; las demás las sumó la v3 del
  // script y un paquete viejo no las trae (`extra`). Las columnas de importes de
  // `siradig_deducciones` (una por deducción) no se declaran: se leen todas.
  siradig_deducciones: {
    label: 'SIRADIG: deducciones declaradas (importación vigente)',
    columnas: ['ID_EMPLEADO', 'FEC_PROCESO', 'FEC_ULT_PRES'],
    opcionales: ['ANIO'],
  },
  siradig_familiares: {
    label: 'SIRADIG: cargas de familia declaradas (importación vigente)',
    columnas: ['ID_EMPLEADO', 'FEC_PROCESO', 'FEC_ULT_PRES', 'PARENTESCO', 'MES_DESDE', 'MES_HASTA', 'PORCENTAJE'],
    opcionales: ['ANIO', 'FEC_NAC', 'CUIL_F', 'ID_EMPRESA'],
  },
  // Otros empleos declarados (M4T_SIRADIG_RETENCIONES): el 13 compara ganancia bruta, SAC y retención contra el F.572.
  siradig_retenciones: {
    label: 'SIRADIG: otros empleos declarados (importación vigente)',
    columnas: ['ID_EMPLEADO', 'FEC_PROCESO', 'FEC_ULT_PRES'],
    opcionales: ['ANIO', 'GAN_BRUTA', 'SAC', 'RET_GAN'],
    extra: true,
  },
  siradig_anterior: {
    label: 'SIRADIG: deducciones de la importación anterior (el 13 mira si la presentación importada retrocedió)',
    columnas: ['ID_EMPLEADO', 'FEC_PROCESO'],
    opcionales: ['ANIO', 'FEC_ULT_PRES'],
    extra: true,
  },
  siradig_familiares_anterior: {
    label: 'SIRADIG: cargas de familia de la importación anterior (ya no la usa ningún control)',
    columnas: ['ID_EMPLEADO', 'FEC_PROCESO', 'PARENTESCO', 'MES_DESDE', 'MES_HASTA', 'PORCENTAJE'],
    opcionales: ['ANIO', 'FEC_ULT_PRES'],
    extra: true,
  },
  rl_fechas: {
    label: 'Fechas del acumulado largo por pago (fecha de pago de Ganancias, fecha de baja)',
    columnas: ['legajo', 'fec_pago', 'fec_imputacion', 'columna', 'valor'],
    extra: true,
  },
  // `ID_SOCIEDAD` no se exige: el portero todavía no la baja. Sin ella el 19 no
  // puede usar las filas (no sabe de qué sociedad son) y lo dice.
  val_empresa: {
    label: 'Parámetros con vigencia cargados por empresa',
    columnas: ['ID_EMPRESA', 'ID_CONCEPTO', 'FEC_INICIO', 'FEC_FIN', 'VALOR'],
    opcionales: ['ID_SOCIEDAD', 'NOMBRE_LARGO', 'ID_TIPO_APLICACION'],
    extra: true,
  },
  sociedades: {
    label: 'Sociedades (nombres)',
    columnas: ['ID_SOCIEDAD'],
    opcionales: ['N_SOCIEDAD'],
    extra: true,
  },
  // Control 08, parte sindical (js/controls/meta4PaqueteContribuciones.js): los
  // valores por convenio y por sindicato, y el convenio y el sindicato de cada
  // legajo. El portero las baja desde diciembre de 2026; sin ellas la parte
  // sindical no corre y lo dice, y el resto del 08 corre igual.
  val_convenio: {
    label: 'Valores por convenio (porcentajes y fijos sindicales)',
    columnas: ['ID_CONVENIO', 'ID_CONCEPTO', 'FEC_INICIO', 'FEC_FIN', 'VALOR'],
    opcionales: ['NOMBRE_LARGO', 'ID_SOCIEDAD', 'ID_TIPO_APLICACION'],
    extra: true,
  },
  hist_convenios: {
    label: 'Convenio de cada legajo, con su vigencia',
    columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_CONVENIO'],
    opcionales: ['ID_SOCIEDAD', 'FEC_ALTA_EMPLEADO', 'FEC_ULT_ACTUALIZAC'],
    extra: true,
  },
  val_sindicato: {
    label: 'Valores por sindicato (porcentajes y fijos sindicales)',
    columnas: ['ID_SINDICATO', 'ID_CONCEPTO', 'FEC_INICIO', 'FEC_FIN', 'VALOR'],
    opcionales: ['NOMBRE_LARGO', 'ID_SOCIEDAD', 'ID_TIPO_APLICACION'],
    extra: true,
  },
  // El 20 busca por CUIL a quien el archivo del banco identifica sólo así; el 12 usa los nombres de los tipos de ausentismo.
  empleados: {
    label: 'Empleados (CUIL de cada legajo; el 13 y el 14 lo usan para cruzar con el F.572 de ARCA, y el 20 cuando el archivo del banco trae CUIL y no legajo)',
    columnas: ['ID_EMPLEADO', 'CUIL'],
    opcionales: ['APELLIDO_1', 'APELLIDO_2', 'NOMBRE'],
    extra: true,
  },
  // Quién es cada legajo, para leer su caso (js/controls/datosDelLegajo.js), y qué cambió en su ficha (cambiosDeFicha.js): el nombre va en `empleados`.
  convenios: { label: 'Convenios (nombres)', columnas: ['ID_CONVENIO', 'N_CONVENIO'], extra: true },
  hist_categor: { label: 'Categoría de cada legajo, con su vigencia', columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_CATEGORIA'], opcionales: ['FEC_ALTA_EMPLEADO', 'FEC_ULT_ACTUALIZAC'], extra: true },
  categorias: { label: 'Categorías (nombres)', columnas: ['ID_CATEGORIA', 'N_CATEGORIA'], extra: true },
  hist_puestos: { label: 'Cargo de cada legajo, con su vigencia', columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_PUESTO'], opcionales: ['FEC_ALTA_EMPLEADO', 'FEC_ULT_ACTUALIZAC'], extra: true },
  puestos: { label: 'Cargos (nombres)', columnas: ['ID_PUESTO', 'N_PUESTO'], extra: true },
  tipos_ausentismo: {
    label: 'Tipos de ausentismo (nombres; el 12 los usa para explicar lo liquidado sin novedad)',
    columnas: ['ID_TIPO_AUSENTISMO'],
    opcionales: ['N_TIPO_AUSENTISMO'],
    extra: true,
  },
  hist_sindicato: {
    label: 'Sindicato de cada legajo, con su vigencia',
    columnas: ['ID_EMPLEADO', 'FEC_INICIO', 'FEC_FIN', 'ID_SINDICATO'],
    opcionales: ['ID_SOCIEDAD'],
    extra: true,
  },
  // Número de empleado del cliente de cada legajo. El portero la baja para los
  // clientes cuya planilla de novedades no trae el legajo de Meta4 (qué tabla y
  // qué columnas usa cada uno lo dice su formato en `meta4PlanillasFormatos.js`,
  // `equivalencia_legajo.tabla`). Sin ella esa planilla no se lee y el control
  // dice qué falta.
  legajo_sap: {
    label: 'Número de empleado del cliente de cada legajo (el control de la planilla de novedades lo usa cuando la planilla no trae el legajo de Meta4)',
    columnas: ['ID_EMPLEADO', 'ID_LEGAJO_SAP'],
    opcionales: ['ID_SOCIEDAD', 'FEC_ALTA_EMPLEADO'],
    extra: true,
  },
};

/** ¿Llegó con el encabezado y sin una sola fila una tabla que siempre tiene datos? */
export function vinoVacia(tabla, filas) {
  return !!PAQUETE_TABLAS[tabla]?.siempreConDatos && Array.isArray(filas) && filas.length === 0;
}

/** Nombre del archivo → tabla del paquete. El nombre es la semilla (como las `siglas`). */
export function tablaDeArchivo(fileName) {
  const base = String(fileName || '').split(/[\\/]/).pop().toLowerCase();
  if (base === 'resumen.json') return 'resumen';
  const m = base.match(/^(.+)\.csv$/);
  return m ? m[1] : null;
}

/**
 * Lector de CSV por partes: se le pasa el texto de a pedazos (como llega de un
 * archivo grande) y llama a `onRecord` con cada registro, como array. Respeta
 * comillas (un campo puede traer `;` o saltos de línea adentro y entonces viene
 * entre comillas, con las internas duplicadas: es lo que escribe `csv.writer` de
 * Python), aunque el corte entre dos pedazos caiga en el medio. Las líneas
 * vacías no se emiten.
 *
 * Existe porque el acumulado largo de un cliente grande pesa más de 100 MB:
 * leerlo entero como texto y armar un objeto por fila cuelga el navegador.
 */
export function crearLectorCsv(onRecord) {
  let field = '';
  let record = [];
  let inQuotes = false;
  let quotePending = false;     // el pedazo terminó en una comilla dentro de un campo entre comillas
  let started = false;
  let cortado = false;          // el texto terminó con unas comillas sin cerrar
  const emit = () => {
    if (!(record.length === 1 && record[0] === '')) onRecord(record);
    record = [];
  };
  function push(chunk) {
    let s = String(chunk ?? '');
    if (!started) { started = true; if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1); }
    const n = s.length;
    let i = 0;
    if (quotePending && n > 0) {
      quotePending = false;
      if (s.charCodeAt(0) === 34) { field += '"'; i = 1; } else inQuotes = false;
    }
    let start = i;
    while (i < n) {
      const ch = s.charCodeAt(i);
      if (inQuotes) {
        if (ch === 34) {                                   // "
          field += s.slice(start, i);
          if (i + 1 === n) { quotePending = true; start = n; break; }
          if (s.charCodeAt(i + 1) === 34) { field += '"'; i += 2; start = i; continue; }
          inQuotes = false; i++; start = i; continue;
        }
        i++; continue;
      }
      if (ch === 34) { field += s.slice(start, i); inQuotes = true; i++; start = i; continue; }
      if (ch === 59) { record.push(field + s.slice(start, i)); field = ''; i++; start = i; continue; }   // ;
      if (ch === 13) { field += s.slice(start, i); i++; start = i; continue; }                            // \r
      if (ch === 10) { record.push(field + s.slice(start, i)); field = ''; emit(); i++; start = i; continue; } // \n
      i++;
    }
    if (start < n) field += s.slice(start, n);
  }
  function end() {
    if (quotePending) { quotePending = false; inQuotes = false; }
    if (inQuotes) cortado = true;
    if (field !== '' || record.length) { record.push(field); field = ''; emit(); }
  }
  return { push, end, get cortado() { return cortado; } };
}

/**
 * Un CSV separado por `;` → `{ headers, rows }`, para las tablas chicas (y los
 * tests). El acumulado largo no pasa por acá: va por partes (`leerCarga`).
 *
 * @param {string} text
 * @returns {{ headers: string[], rows: object[] }}
 */
export function parseCsvPaquete(text) {
  const records = [];
  const lector = crearLectorCsv(r => records.push(r));
  lector.push(text);
  lector.end();
  if (records.length === 0) return { headers: [], rows: [] };
  const headers = records[0].map(h => h.trim());
  const rows = records.slice(1).map(r => {
    const o = {};
    headers.forEach((h, j) => { o[h] = r[j] ?? ''; });
    return o;
  });
  return { headers, rows };
}

/**
 * Lee un archivo como CSV por partes, cediendo el turno a la pantalla cada
 * pocos MB para que no se cuelgue y pueda mostrar el avance.
 *
 * @param {{ stream?: Function, text: Function, size?: number }} file
 * @param {(record: string[]) => void} onRecord
 * @param {(fraccion: number) => void} [onProgress]
 * @returns {Promise<{ cortado: boolean }>} cortado: terminó en medio de un campo entre comillas.
 */
export async function leerArchivoCsv(file, onRecord, onProgress) {
  const lector = crearLectorCsv(onRecord);
  if (typeof file.stream === 'function' && typeof TextDecoderStream !== 'undefined') {
    const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
    let leidos = 0;
    let desdePausa = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      lector.push(value);
      leidos += value.length;
      desdePausa += value.length;
      if (desdePausa > 4e6) {
        desdePausa = 0;
        if (onProgress && file.size) onProgress(Math.min(0.99, leidos / file.size));
        await new Promise(r => setTimeout(r, 0));
      }
    }
  } else {
    lector.push(await file.text());
  }
  lector.end();
  return { cortado: lector.cortado };
}

/**
 * El acumulado largo, sumado mientras se lee: por legajo (tal como viene),
 * fecha de pago e imputación, una suma por columna. Es lo único que los
 * controles necesitan del acumulado, y ocupa una fracción de las filas (un
 * legajo tiene unas pocas pagas por mes y cientos de columnas por paga).
 * `armarPaquete` le aplica después la clave de legajo del cliente y el corte
 * por empresa.
 */
export function nuevoAcumulado() {
  // 'legajo|pago|imput' → { legajo, pago, imput, cols: Map(columna → suma), filas,
  //   sociedad, filaSociedad }. `filas` y la sociedad van por grupo para que el
  // corte por empresa (que se aplica después) los respete.
  const entradas = new Map();
  // Las filas del acumulado por concepto (tabla M4T_ACUMULADO_RC): el portero
  // las escribe con la columna vacía y el número de concepto. Van aparte, por
  // legajo, pago, imputación y concepto, para no cambiar lo que suman los
  // controles que trabajan por columna. Las usan el 09 y el 11.
  // 'legajo|pago|imput' → { legajo, pago, imput, concs: Map(concepto → suma), filas }
  const porConcepto = new Map();
  let filas = 0;
  let ilegibles = 0;
  return {
    esAcumulado: true,
    entradas,
    porConcepto,
    /** Filas leídas (las que muestra la pantalla). */
    get length() { return filas; },
    get ilegibles() { return ilegibles; },
    agregar(legajo, fecPago, fecImput, columna, valor, sociedad, tpPago, idConcepto) {
      filas++;
      const col = String(columna ?? '').trim().toUpperCase();
      if (!col) {
        // Fila del acumulado por concepto (RC): sin columna, con número de
        // concepto. Sin un número entero de concepto no hay dónde guardarla.
        const conc = String(idConcepto ?? '').trim().replace(/\.0+$/, '');
        if (!/^-?\d+$/.test(conc)) return;
        const pagoRc = fechaPaquete(fecPago);
        const vRc = numPaquete(valor);
        if (!pagoRc || vRc === null) { ilegibles++; return; }
        const imputRc = fechaPaquete(fecImput);
        const legRc = String(legajo ?? '').trim();
        const kRc = `${legRc}|${pagoRc}|${imputRc ?? ''}`;
        let x = porConcepto.get(kRc);
        if (!x) { x = { legajo: legRc, pago: pagoRc, imput: imputRc, concs: new Map(), filas: 0 }; porConcepto.set(kRc, x); }
        x.filas++;
        x.concs.set(conc, (x.concs.get(conc) || 0) + vRc);
        return;
      }
      const pago = fechaPaquete(fecPago);
      const v = numPaquete(valor);
      if (!pago || v === null) { ilegibles++; return; }
      const imput = fechaPaquete(fecImput);
      const leg = String(legajo ?? '').trim();
      // El tipo de pago entra en la clave: el control de vacaciones compara sólo
      // en los tipos de pago donde se descuentan días (v3). Para las sumas por
      // legajo y mes no cambia nada: una paga tiene un solo tipo.
      const tp = String(tpPago ?? '').trim();
      const k = `${leg}|${pago}|${imput ?? ''}|${tp}`;
      let e = entradas.get(k);
      if (!e) { e = { legajo: leg, pago, imput, tp, cols: new Map(), filas: 0, sociedad: null, filaSociedad: -1 }; entradas.set(k, e); }
      e.filas++;
      e.cols.set(col, (e.cols.get(col) || 0) + v);
      if (sociedad !== undefined && sociedad !== null && String(sociedad).trim() !== '') {
        const soc = String(sociedad).trim();
        // El mismo pago con dos sociedades: pueden ser dos personas con el mismo número. Se guarda para avisarlo.
        if (e.sociedad && e.sociedad !== soc) (e.sociedades ||= new Set([e.sociedad])).add(soc);
        e.sociedad = soc;
        e.filaSociedad = filas;          // para que gane la última fila del archivo, como antes
      }
    },
  };
}

/** Filas del acumulado ya leídas como objetos (tests, paquetes chicos) → acumulado sumado. */
export function acumularFilas(rows) {
  const acum = nuevoAcumulado();
  for (const r of rows || []) acum.agregar(r.legajo, r.fec_pago, r.fec_imputacion, r.columna, r.valor, r.sociedad, r.tp_pago, r.id_concepto);
  return acum;
}

/**
 * Las columnas obligatorias de una tabla que no vinieron. Vacío = la forma
 * está bien. Compara sin mayúsculas: el portero escribe las de Meta4 en
 * mayúscula y las armadas por él en minúscula, y eso no es un error.
 */
export function columnasFaltantes(tabla, headers) {
  const def = PAQUETE_TABLAS[tabla];
  if (!def) return [];
  const tiene = new Set((headers || []).map(h => String(h).trim().toUpperCase()));
  return [
    ...def.columnas.filter(c => !tiene.has(c.toUpperCase())),
    ...(def.algunaDe || []).filter(g => !g.some(c => tiene.has(c.toUpperCase()))).map(g => g.join(' o ')),
  ];
}

/**
 * Encabezado del CSV → nombre con el que lo leen los controles: las columnas
 * obligatorias y opcionales quedan con el nombre de PAQUETE_TABLAS (sin importar
 * mayúsculas) y cada grupo de `algunaDe`, con el primero del grupo.
 */
export function nombresCanonicos(tabla, headers) {
  const def = PAQUETE_TABLAS[tabla] || {};
  const porMayus = new Map([...(def.columnas || []), ...(def.opcionales || [])].map(c => [c.toUpperCase(), c]));
  for (const g of def.algunaDe || []) for (const c of g) porMayus.set(c.toUpperCase(), g[0]);
  return (headers || []).map(h => porMayus.get(String(h).trim().toUpperCase()) || h);
}

/** Número del CSV del paquete (punto decimal, sin miles). Vacío o ilegible → null. */
export function numPaquete(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (s === '') return null;
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** '2026-11-25 00:00:00' o '2026-11-25' → '2026-11-25'. Vacío → null. */
export function fechaPaquete(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * `resumen.json` → lo que la pantalla usa. Tolera que falte un campo; lo que no
 * tolera es que no sea JSON (eso lo informa quien llama).
 */
export function leerResumen(text) {
  const r = JSON.parse(String(text).replace(/^﻿/, ''));
  const periodo = String(r.periodo ?? '');
  return {
    cliente: r.cliente ?? null,
    // El portero escribe AAAAMM; la app usa AAAA-MM.
    period: /^\d{6}$/.test(periodo) ? `${periodo.slice(0, 4)}-${periodo.slice(4)}` : (periodo || null),
    empresa: r.empresa ?? null,
    mesesAcumulado: Number.isFinite(Number(r.meses_acumulado)) ? Number(r.meses_acumulado) : null,
    tablas: Array.isArray(r.tablas) ? r.tablas : [],
    errores: Array.isArray(r.errores) ? r.errores : [],
  };
}

/**
 * Tipo y versión del paquete, del nombre de la carpeta que deja el portero:
 * `<AAAA-MM> <Tipo> v<N>` ("2026-11 Mensual v2", "2026-11 1Q v1"; puede venir
 * con el cliente adelante). Si el nombre no tiene esa forma devuelve null: el
 * tipo y la versión no se adivinan.
 *
 * @param {string|null} carpeta
 * @returns {{ period: string, tipo: string, version: number } | null}
 */
export function leerNombreCarpeta(carpeta) {
  const m = String(carpeta ?? '').trim().match(/(?:^|\s)(\d{4})-(\d{2})\s+(\S(?:.*\S)?)\s+v(\d+)$/i);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return { period: `${m[1]}-${m[2]}`, tipo: m[3], version: Number(m[4]) };
}

/** La carpeta dice un mes y el paquete es de otro: el aviso, o null si coinciden o no se puede saber. No frena. */
export function avisoOtroMes(carpeta, period) {
  const deLaCarpeta = leerNombreCarpeta(carpeta)?.period;
  if (!period || !deLaCarpeta || deLaCarpeta === period) return null;
  return `La carpeta se llama "${carpeta}" y el paquete de adentro es de ${periodToLabel(period)}. Fijate si es la carpeta correcta.`;
}

/** La carpeta que contiene a un archivo, si se sabe ('2026-11 Mensual v2'). */
const carpetaDe = (f) => String(f.webkitRelativePath || '').split('/').slice(-2, -1)[0] || null;

/**
 * Dos carpetas soltadas juntas (dos versiones, dos meses): cada tabla llega
 * repetida y quedaría la última de cada una, un paquete que no existió nunca.
 * Devuelve el texto del freno, o null si cada archivo llegó una sola vez.
 */
export function motivoPaqueteRepetido(files) {
  const vistos = new Map();
  const repetidos = [];
  const carpetas = new Set();
  for (const f of files || []) {
    const tabla = tablaDeArchivo(f.name);
    if (!tabla || (tabla !== 'resumen' && !PAQUETE_TABLAS[tabla])) continue;
    const c = carpetaDe(f);
    if (vistos.has(tabla)) {
      if (!repetidos.includes(f.name)) repetidos.push(f.name);
      for (const x of [vistos.get(tabla), c]) if (x) carpetas.add(x);
    } else vistos.set(tabla, c);
  }
  if (!repetidos.length) return null;
  const n = repetidos.length;
  return `Llegó más de un paquete junto${carpetas.size > 1 ? ` (${[...carpetas].sort().map(c => `"${c}"`).join(' y ')})` : ''}: `
    + `${repetidos.slice(0, 3).join(', ')}${n > 3 ? ` y ${n - 3} archivo${n - 3 === 1 ? '' : 's'} más` : ''} ${n === 1 ? 'vino repetido' : 'vinieron repetidos'}. `
    + 'No se cargó nada, para no mezclar datos de dos paquetes. Soltá una sola carpeta.';
}

const NO_LLEGO = 'no llegó', VACIA = 'llegó vacía', SIN_LEER = 'no se pudo leer';
/** "llegó cortada: …" o "no llegó: …" (o vacía, o sin poder leerse), según lo que diga `carga.cortadas`. */
export const comoLlego = (motivo) => ([NO_LLEGO, VACIA, SIN_LEER].some(x => motivo.startsWith(x)) ? motivo : `llegó cortada: ${motivo}`);

const nFilas = (n) => `${n.toLocaleString('es-AR')} fila${n === 1 ? '' : 's'}`;

/**
 * Compara las filas leídas de cada tabla con las que la extracción anotó en
 * resumen.json, si las anotó. Menos filas = el archivo llegó cortado, y si bajó
 * filas y no hay archivo, se perdió al copiar la carpeta (D-184). Más filas
 * no es un corte, pero el archivo y el resumen no son del mismo momento: se avisa.
 * `sinDatos`: tabla → qué pasó con el archivo que sí está en la carpeta y no dio ninguna fila.
 */
function compararConResumen(carga, sinDatos) {
  for (const t of carga.resumen?.tablas || []) {
    const filas = carga.tablas[t?.tabla];
    const informadas = t?.filas === null || t?.filas === undefined || t.filas === '' ? NaN : Number(t.filas);
    if (!Number.isFinite(informadas) || filas?.length === informadas) continue;
    if (!filas) {
      if (informadas > 0 && PAQUETE_TABLAS[t.tabla]) carga.cortadas[t.tabla] = `${sinDatos.get(t.tabla) || NO_LLEGO}: la extracción bajó ${nFilas(informadas)}`;
    } else if (filas.length < informadas) {
      carga.cortadas[t.tabla] = `trae ${nFilas(filas.length)} de las ${informadas.toLocaleString('es-AR')} que bajó la extracción`;
    } else {
      carga.avisos.push(`${t.tabla}.csv trae ${nFilas(filas.length)} y resumen.json dice ${informadas.toLocaleString('es-AR')}: el archivo y el resumen no son de la misma extracción.`);
    }
  }
}

const normTxt = (x) => String(x ?? '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '');

/**
 * Lee la lista de archivos soltados y arma la carga: tablas reconocidas,
 * columnas que faltan, resumen.json y lo que no se pudo leer. El acumulado
 * largo se lee por partes y se guarda ya sumado (`nuevoAcumulado`); las tablas
 * que esta versión no usa no se leen.
 *
 * @param {{ name: string, text: () => Promise<string>, stream?: Function, size?: number }[]} files
 * @param {{ onProgress?: (archivo: string, fraccion: number) => void, carpeta?: string|null }} [opts]
 *   carpeta: el nombre de la carpeta cuando se sabe por otro lado (al arrastrarla, los
 *   archivos pueden llegar sin la ruta); si no, sale de la ruta de los archivos.
 * La carga trae `cortadas`: tabla → por qué se sabe que el archivo no llegó entero, o que no llegó.
 * Lanza un error si llegaron dos paquetes juntos (`motivoPaqueteRepetido`).
 */
export async function leerCarga(files, { onProgress, carpeta = null } = {}) {
  const repetido = motivoPaqueteRepetido(files);
  if (repetido) throw new Error(repetido);
  const carga = {
    tablas: {}, headers: {}, faltantesPorTabla: {}, cortadas: {}, avisos: [], resumen: null,
    ignorados: [], noUsadas: [], errores: [], carpeta: String(carpeta ?? '').trim() || null,
  };
  const sinDatos = new Map();
  for (const f of files) {
    const rel = f.webkitRelativePath || f.name;
    if (!carga.carpeta && rel.includes('/')) carga.carpeta = rel.split('/').slice(-2, -1)[0];
    const tabla = tablaDeArchivo(f.name);
    if (!tabla) { carga.ignorados.push(f.name); continue; }
    if (tabla !== 'resumen' && !PAQUETE_TABLAS[tabla]) { carga.noUsadas.push(tabla); continue; }
    try {
      if (tabla === 'resumen') {
        try { carga.resumen = leerResumen(await f.text()); }
        catch { carga.errores.push('resumen.json no es un JSON válido: el paquete puede haber quedado a medio escribir.'); }
        continue;
      }
      onProgress?.(f.name, 0);
      let headers = null;
      let canon = null;
      let filas = null;
      let idx = null;
      let anchoUltima = null;
      const onRecord = (r) => {
        if (!headers) {
          headers = r.map(h => h.trim());
          // La validación de columnas no distingue mayúsculas, así que la
          // lectura tampoco: cada columna obligatoria queda con el nombre de
          // PAQUETE_TABLAS, que es como la leen los controles (si no, `fec_baja`
          // pasaría la validación y el control leería `FEC_BAJA` vacío).
          canon = nombresCanonicos(tabla, headers);
          if (tabla === 'acumulado_largo') {
            filas = nuevoAcumulado();
            const pos = (c) => canon.indexOf(c);
            const posMin = (c) => headers.findIndex(h => h.toLowerCase() === c);
            idx = { leg: pos('legajo'), pago: pos('fec_pago'), imput: pos('fec_imputacion'), col: pos('columna'), valor: pos('valor'), soc: posMin('sociedad'), tp: posMin('tp_pago'), conc: posMin('id_concepto') };
          } else {
            filas = [];
          }
          return;
        }
        anchoUltima = r.length;
        if (idx) {
          filas.agregar(r[idx.leg], r[idx.pago], r[idx.imput], r[idx.col], r[idx.valor], idx.soc >= 0 ? r[idx.soc] : undefined, idx.tp >= 0 ? r[idx.tp] : undefined, idx.conc >= 0 ? r[idx.conc] : undefined);
        } else {
          const o = {};
          for (let j = 0; j < canon.length; j++) o[canon[j]] = r[j] ?? '';
          filas.push(o);
        }
      };
      const { cortado } = await leerArchivoCsv(f, onRecord, (x) => onProgress?.(f.name, x));
      if (!headers) { sinDatos.set(tabla, VACIA); carga.errores.push(`${f.name} está vacío.`); continue; }
      carga.tablas[tabla] = filas;
      carga.headers[tabla] = headers;
      // La extracción escribe todas las filas con todas las columnas: si a la última le faltan, la copia se cortó ahí.
      if (cortado || (anchoUltima !== null && anchoUltima < headers.length)) carga.cortadas[tabla] = 'la última fila está incompleta';
      const faltan = columnasFaltantes(tabla, headers);
      if (faltan.length) carga.faltantesPorTabla[tabla] = faltan;
    } catch (err) {
      sinDatos.set(tabla, SIN_LEER);
      carga.errores.push(`No se pudo leer ${f.name}: ${mensajeErrorSeguido(err)}`);
    }
  }
  compararConResumen(carga, sinDatos);
  return carga;
}

/** Tablas que llegaron cortadas o vacías: los controles que las usan no corren. */
export function tablasRotas(carga) {
  if (!carga) return [];
  const cortadas = Object.entries(carga.cortadas || {}).map(([t, motivo]) => `La tabla ${t} ${comoLlego(motivo)}. Los controles que la usan no corren.`);
  const vacias = Object.keys(carga.tablas).filter(t => vinoVacia(t, carga.tablas[t]))
    .map(t => `La tabla ${t} vino vacía y siempre tiene datos: se toma como si no hubiera venido.`);
  return [...cortadas, ...vacias];
}

/**
 * ¿El cliente de resumen.json es el cliente elegido? null = no se puede saber.
 * El paquete lo nombra con la clave del portero; si no es el código de la app,
 * el admin la carga en el cliente (`meta4Clave`, D2 de la spec).
 */
export function clienteCoincide(resumenCliente, client) {
  const r = normTxt(resumenCliente);
  if (!r) return null;
  if (normTxt(client?.meta4Clave) === r) return true;
  const candidatos = [client?.code, client?.name].map(normTxt).filter(Boolean);
  return candidatos.some(c => c === r || c.includes(r) || r.includes(c));
}

/**
 * P1 de specs/paquete-meta4-que-corre.md (D-111): si el paquete es de otro
 * cliente, la pantalla no deja correr ni guardar nada. Devuelve el texto del
 * freno (por qué y qué hacer), o null si no frena: el cliente coincide, o no se
 * puede saber (sin resumen.json o sin cliente en él), que se avisa sin frenar.
 */
export function motivoFrenoCliente(resumen, client) {
  if (!resumen || clienteCoincide(resumen.cliente, client) !== false) return null;
  const nombre = client?.name || client?.code || 'este cliente';
  return `Este paquete es del cliente "${resumen.cliente}" y estás en ${nombre}. No se puede correr ningún control: `
    + `usaría los parámetros de ${nombre} sobre los datos de otro cliente. Si te equivocaste de cliente, volvé al `
    + 'inicio y abrí el correcto. Si es el mismo cliente con otro nombre en la extracción, pedile al admin que cargue '
    + 'esa clave del paquete en el cliente (modo admin) y volvé a soltar la carpeta.';
}
