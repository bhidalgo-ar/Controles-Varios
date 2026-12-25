// siradigArca.js — Tablas públicas de ARCA que usan los controles 13 y 14 del paquete Meta4
//
// Son datos de la norma, no de un cliente: los tipos de deducción del F.572
// (manual SiRADIG-Empleador v1.24), dónde guarda Meta4 cada uno
// (`M4T_SIRADIG_DEDUCCIONES`), los códigos de parentesco y los importes
// acumulados de las deducciones por cargas de familia que publica ARCA (art. 30
// de la Ley 20.628). Vienen del Control IG de H&A (`parametros_ig_2026.json` y
// la tabla RUBROS del Control 1), por decisión de Guille del 05/12/2026.
//
// Para sumar un año: agregar su entrada a `CARGAS_POR_ANIO` con los importes
// publicados por ARCA. Un año sin tabla no se calcula y se dice.

/** Tipo de deducción de ARCA → nombre y columnas de Meta4 donde tiene que quedar importado. */
export const RUBROS_SIRADIG = {
  1:  { nombre: 'Cuotas médico-asistenciales', cols: ['CUOTMED'] },
  2:  { nombre: 'Primas de seguro por muerte', cols: ['SEGVIDA'] },
  3:  { nombre: 'Donaciones', cols: ['DONAC'] },
  4:  { nombre: 'Intereses de préstamo hipotecario', cols: ['HIPOT'] },
  5:  { nombre: 'Gastos de sepelio', cols: ['SEPEL'] },
  7:  { nombre: 'Gastos médicos y paramédicos', cols: ['HONOR'] },
  8:  { nombre: 'Personal doméstico', cols: ['PERDOM'] },
  9:  { nombre: 'Aportes a SGR', cols: ['SOCGAR'] },
  10: { nombre: 'Vehículos de corredores y viajantes', cols: ['AMORT'] },
  11: { nombre: 'Gastos de representación e intereses de corredores', cols: ['VIATICOS'] },
  21: { nombre: 'Indumentaria y equipamiento de trabajo', cols: ['INDUMEN'] },
  22: { nombre: 'Alquiler, inquilinos 40 %', cols: ['ALQUILER'] },
  23: { nombre: 'Seguros mixtos', cols: ['SEGMIX'] },
  24: { nombre: 'Seguro de retiro privado', cols: ['SEGRETPRIV'] },
  25: { nombre: 'Fondos comunes con fines de retiro', cols: ['FONDCOMINV'] },
  32: { nombre: 'Gastos de educación', cols: ['GTOSEDU'] },
  33: { nombre: 'Alquiler, inquilinos 10 %', cols: ['ALQINQUI'] },
  34: { nombre: 'Alquiler, propietarios', cols: ['ALQPROP'] },
  99: { nombre: 'Otras deducciones', cols: ['ANSES', 'CAJAS', 'OTRAS'] },
};

/** Columnas de Meta4 con importe que no tienen un rubro medido: si traen plata, se muestran sin comparar. */
export const COLS_SIN_RUBRO = ['ACTORES', 'CAJ_COMP_PREV', 'FOND_COMP_PREV', 'BENEF', 'BENEF_NO', 'IMPCYDSINCBU'];

/** Otros empleos: campo del XML → columna de `M4T_SIRADIG_RETENCIONES` y cómo se nombra. */
export const OTROS_EMPLEOS = [
  { xml: 'ganBrut', col: 'GAN_BRUTA', nombre: 'ganancia bruta' },
  { xml: 'sac', col: 'SAC', nombre: 'SAC' },
  { xml: 'retGan', col: 'RET_GAN', nombre: 'retención de Ganancias' },
];

/**
 * Lo que se declara y no se deduce, por año: tipos enteros y motivos del tipo
 * 99. El control igual compara lo importado; sólo lo avisa.
 */
export const NO_DEDUCIBLE_POR_ANIO = {
  2026: { tipos: ['11', '25'], motivos99: ['4', '5', '6', '9'] },
};

/**
 * Código de parentesco de ARCA (manual SiRADIG v1.24, tabla 3) → categoría del
 * art. 30. `null` = se declara pero no es carga de familia (el 103 sólo
 * habilita gastos educativos). Un código que no está acá es desconocido: no se
 * calcula y se dice.
 */
export const PARENTESCOS_ARCA = {
  1:   { nombre: 'Cónyuge', categoria: 'conyuge' },
  51:  { nombre: 'Unión convivencial', categoria: 'conyuge' },
  3:   { nombre: 'Hijo/a menor de 18', categoria: 'hijo' },
  30:  { nombre: 'Hijastro/a menor de 18', categoria: 'hijo' },
  31:  { nombre: 'Hijo/a incapacitado/a para el trabajo', categoria: 'hijo_incapacitado' },
  32:  { nombre: 'Hijastro/a incapacitado/a para el trabajo', categoria: 'hijo_incapacitado' },
  103: { nombre: 'Hijo/a de 18 a 24 años', categoria: null },
};

/** Letra con la que Meta4 guarda cada categoría (convención de Meta4, no de la norma). */
export const LETRAS_META4 = { C: 'conyuge', H: 'hijo', HI: 'hijo_incapacitado' };

export const NOMBRE_CATEGORIA = { conyuge: 'cónyuge', hijo: 'hijo/a', hijo_incapacitado: 'hijo/a incapacitado/a' };

/**
 * Deducciones por cargas de familia del art. 30, por año fiscal.
 *   · `acumulado[categoría][mes]`: el importe acumulado de enero a ese mes que
 *     rige para la retención mensual (ARCA lo actualiza en enero y en julio: de
 *     julio a diciembre es el acumulado de junio más los meses al valor nuevo).
 *   · `anual[categoría]`: el de la liquidación anual o final (doce meses).
 * No hay incremento por zona patagónica desde el período fiscal 2024 (Ley
 * 27.743): ARCA publica una sola tabla nacional.
 */
export const CARGAS_POR_ANIO = {
  2026: {
    fuente: 'ARCA, deducciones personales del art. 30: enero a junio 2026, julio a diciembre 2026 y período anual 2026',
    acumulado: {
      conyuge: { 1: 404330.39, 2: 808660.78, 3: 1212991.17, 4: 1617321.55, 5: 2021651.94, 6: 2425982.33,
        7: 2898425.92, 8: 3370869.51, 9: 3843313.1, 10: 4315756.68, 11: 4788200.27, 12: 5260643.86 },
      hijo: { 1: 203905.29, 2: 407810.58, 3: 611715.87, 4: 815621.16, 5: 1019526.45, 6: 1223431.74,
        7: 1461686.77, 8: 1699941.79, 9: 1938196.82, 10: 2176451.84, 11: 2414706.87, 12: 2652961.9 },
      hijo_incapacitado: { 1: 407810.58, 2: 815621.16, 3: 1223431.74, 4: 1631242.32, 5: 2039052.9, 6: 2446863.48,
        7: 2923373.53, 8: 3399883.58, 9: 3876393.63, 10: 4352903.68, 11: 4829413.73, 12: 5305923.78 },
    },
    anual: { conyuge: 5669323.06, hijo: 2859060.31, hijo_incapacitado: 5718120.6 },
  },
};

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Importe esperado de las cargas de familia declaradas en una presentación.
 * Importe de cada carga = el acumulado de la tabla en los meses en que rige
 * (hasta `month`), por su porcentaje. En una liquidación final (`final`), la
 * tabla anual por los meses declarados sobre doce. Con `primerSemestre` (se paga
 * antes de julio) cada mes vale lo del primer semestre: es la única tabla que hay.
 *
 * @param {object[]} dependents - cargas de la presentación (siradigXmlParser.js)
 * @param {{ year: number, month: number, final?: boolean, primerSemestre?: boolean }} when - mes fiscal de la fecha de pago de Ganancias
 * @returns {{ amounts: {conyuge:number, hijo:number, hijo_incapacitado:number}|null, missing: string[], detail: object[] }}
 *   `amounts` null = no se pudo calcular; `missing` dice por qué (año sin
 *   tabla, parentesco desconocido). Nunca se completa con cero.
 */
export function expectedDependents(dependents, { year, month, final = false, primerSemestre = false }) {
  const table = CARGAS_POR_ANIO[year];
  if (!table) return { amounts: null, missing: [`[FALTA: tabla ARCA del año ${year}]`], detail: [] };
  const amounts = { conyuge: 0, hijo: 0, hijo_incapacitado: 0 };
  const missing = [], detail = [];
  for (const c of dependents || []) {
    const def = PARENTESCOS_ARCA[String(c.relationship ?? '').trim()];
    if (!def) { missing.push(`parentesco desconocido (${c.relationship ?? 'sin código'})`); continue; }
    if (!def.categoria) { detail.push({ relationship: c.relationship, category: null, amount: 0 }); continue; }
    const to = Math.min(Number(c.monthTo) || 12, final ? 12 : month), from = Number(c.monthFrom) || 1;
    if (to < from) continue;
    const acc = table.acumulado[def.categoria];
    const base = primerSemestre ? acc[6] / 6 * (to - from + 1) : final
      ? table.anual[def.categoria] * (to - from + 1) / 12
      : acc[to] - (from > 1 ? acc[from - 1] : 0);
    const amount = round2(base * (c.percentage === null || c.percentage === undefined ? 100 : Number(c.percentage)) / 100);
    amounts[def.categoria] += amount;
    detail.push({ relationship: c.relationship, category: def.categoria, from, to, percentage: c.percentage, amount });
  }
  if (missing.length) return { amounts: null, missing, detail };
  for (const k of Object.keys(amounts)) amounts[k] = round2(amounts[k]);
  return { amounts, missing, detail };
}
