// dates.js — Manejo de períodos (mes/año)
//
// En esta app, un "período" es siempre un string 'YYYY-MM', ej: '2026-05'.
// Ese formato permite ordenarlos fácilmente como texto ('2026-05' < '2026-06').

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** Convierte '2026-05' en 'Mayo 2026' */
export function periodToLabel(period) {
  if (!period) return '';
  const [year, month] = period.split('-');
  return `${MESES[parseInt(month, 10) - 1]} ${year}`;
}

/**
 * Convierte '2026-05' en 'may' — el rótulo de una barra del gráfico de
 * evolución del Resumen, donde el año no entra y no hace falta: las 6 barras
 * son meses consecutivos y el año completo está en la barra superior.
 */
export function periodToShortLabel(period) {
  if (!period) return '';
  const [, month] = period.split('-');
  const nombre = MESES[parseInt(month, 10) - 1];
  return nombre ? nombre.slice(0, 3).toLowerCase() : '';
}

const FECHA = { day: '2-digit', month: '2-digit', year: 'numeric' };

/** Una fecha como se escribe en toda la app: '27/12/2026' (D-216). Lo que no es una fecha vuelve tal cual. */
export function fechaCorta(fecha) {
  if (!fecha) return '';
  // Un día sin hora se da vuelta tal cual: leído como fecha es medianoche en UTC, que en Argentina es el día anterior.
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fecha.split('-').reverse().join('/');
  const d = new Date(fecha);
  return Number.isNaN(d.getTime()) ? String(fecha ?? '') : d.toLocaleDateString('es-AR', FECHA);
}

/** Igual, con la hora: '27/12/2026, 08:46'. */
export function fechaYHora(fecha) {
  if (!fecha) return '';
  const d = new Date(fecha);
  return Number.isNaN(d.getTime()) ? String(fecha ?? '')
    : d.toLocaleString('es-AR', { ...FECHA, hour: '2-digit', minute: '2-digit', hour12: false });
}

const MESES_CORTOS = [...MESES.map(m => m.slice(0, 3)), 'sept', 'set', 'setiembre'];
const UN_MES = [...MESES, ...MESES_CORTOS].join('|').toLowerCase();
// Un mes y un año pegados a otro número no son un mes: «02-12-2026» es el día en que se bajó y «11-2026_01» lleva la empresa.
const SUELTO = ['(?<!\\d)(?<!\\d[-_./])', '(?!\\d)(?![-_./]\\d)'];
export const MES_Y_ANIO = {
  numeros: `${SUELTO[0]}(0?[1-9]|1[0-2])[-_./](20\\d\\d)${SUELTO[1]}`,
  alReves: `${SUELTO[0]}(20\\d\\d)[-_./](0[1-9]|1[0-2])${SUELTO[1]}`,
  escrito: `(?<![a-z])(?<!\\d[-_. ]*(?:de )?)(${UN_MES})[-_. ]+(?:de )?(20\\d\\d)${SUELTO[1]}`,
};

/**
 * El mes que dice el nombre de un archivo («Tabulado 11-2026 v3», «2026_11», «noviembre 2026») y la quincena si la dice.
 * `null` si no dice ninguno o dice dos distintos. Una fecha con día no cuenta: es la de cuándo se generó o se bajó, y el
 * Tabulado de octubre se puede bajar en diciembre.
 *
 * @returns {{ period: string, quincena: number|null }|null} period 'AAAA-MM'
 */
export function periodoDelNombre(nombre) {
  const plano = String(nombre ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const numero = (mes) => String(mes.startsWith('set') ? 9 : MESES.findIndex(x => x.toLowerCase().startsWith(mes.slice(0, 3))) + 1).padStart(2, '0');
  const buscar = (patron) => [...plano.matchAll(new RegExp(patron, 'g'))];
  const meses = new Set([
    ...buscar(MES_Y_ANIO.numeros).map(([, m, a]) => `${a}-${m.padStart(2, '0')}`),
    ...buscar(MES_Y_ANIO.alReves).map(([, a, m]) => `${a}-${m}`),
    ...buscar(MES_Y_ANIO.escrito).map(([, m, a]) => `${a}-${numero(m)}`),
  ]);
  if (meses.size !== 1) return null;
  const [period] = meses;
  // «Tabulado octubre 11-2026»: el mes escrito y el del número no son el mismo, y no se sabe cuál vale.
  if (buscar(`(?<![a-z])(${UN_MES})(?![a-z])`).some(([, m]) => numero(m) !== period.slice(5))) return null;
  const quincena = plano.match(/(?<!\d)([12]) ?(?:era|ra|da|a|°|º|ª)?[ _.]*q(?:uinc|\b|_)/);
  return { period, quincena: quincena ? Number(quincena[1]) : null };
}

/** Devuelve el período del mes actual, ej: '2026-05' */
export function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Devuelve el período del mes anterior. Ej: '2026-01' → '2025-12' */
export function previousPeriod(period) {
  const [year, month] = period.split('-').map(Number);
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${String(month - 1).padStart(2, '0')}`;
}

/** Devuelve el período del mes siguiente. Ej: '2025-12' → '2026-01' */
export function nextPeriod(period) {
  const [year, month] = period.split('-').map(Number);
  if (month === 12) return `${year + 1}-01`;
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

/**
 * Sufijo de fecha para nombres de archivo exportados: 'YYYYMMDD'.
 *
 * En hora **local**, no UTC, y a propósito: con `toISOString()` un export
 * hecho a las 22:00 de Argentina salía fechado al día siguiente. Vivía
 * copiado en los 9 controles, con dos formatos distintos entre ellos
 * (8 en 'YYYYMMDD' UTC y Variaciones en 'DDMMYYYY' local).
 */
export function dateSuffix(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * Sufijo de período para nombres de archivo: '2026-05' → '052026'.
 * Sin período, o con uno que no tenga la forma 'YYYY-MM', cae al sufijo del día.
 */
export function periodSuffix(period) {
  if (!period) return dateSuffix();
  const [year, month] = String(period).split('-');
  return (!year || !month) ? dateSuffix() : String(month).padStart(2, '0') + year;
}

/**
 * Devuelve una lista de los últimos N períodos para usar en un selector.
 * Cada elemento tiene { value: '2026-05', label: 'Mayo 2026' }
 */
export function periodOptions(count = 13) {
  const options = [];
  let period = currentPeriod();
  for (let i = 0; i < count; i++) {
    options.push({ value: period, label: periodToLabel(period) });
    period = previousPeriod(period);
  }
  return options;
}

/** Junio y diciembre, cuando se paga el aguinaldo. `period`: 'AAAA-MM'. */
export const esMesDeSac = (period) => ['06', '12'].includes(String(period).slice(5, 7));
