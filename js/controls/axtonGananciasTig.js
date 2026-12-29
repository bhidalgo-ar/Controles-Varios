// axtonGananciasTig.js — El Control de Ganancias de Axton, en la forma que usan los recálculos
//
// Los controles de Ganancias son los mismos para los dos sistemas y reciben una fila por legajo y corrida con los nombres de
// columna del acumulado de Ganancias de Meta4 (`ganancias_tig`). Acá se llena esa fila con el formulario de Axton. Lo que el
// formulario no trae queda en null, nunca en cero.
//
// Tres diferencias entre los dos sistemas que se resuelven acá y no en los controles:
//   · La jubilación de Axton (Ac1120) ya incluye la ley 19.032, y sus aportes ya incluyen lo del otro empleo.
//   · El SAC teórico de Axton ya viene neto de aportes: sale de lo cobrado menos lo descontado, sobre doce. Meta4 lo guarda
//     bruto y resta los aportes aparte. Por eso `IG_RET_PRES` va en cero: restarlos de nuevo los contaría dos veces.
//   · La remuneración y el SAC del otro empleo vienen en un solo renglón (1b): van juntos en `BASE_ANT_EMP`.

import { leerLiquidacion } from '../parsers/axtonPaqueteParser.js';

/** Los renglones de «Otras deducciones» → columna. Se reconocen por el texto: el número cambia de un cliente a otro. */
const OTRAS = [
  [/indumentaria/i, 'IG_INDUMENTARIA'], [/serv\.?\s*dom/i, 'IG_SERV_DOMES'], [/alquiler/i, 'IG_ALQUILER'], [/mixto/i, 'IG_SEGURO_MIXTO'],
  [/educativ/i, 'GASTOS_EDUC'], [/retiro/i, 'IG_RETIRO_REMUN'], [/hip/i, 'INT_CRED_HIPOT'],
];
/** Lo que no está arriba (cajas, SGR y demás) va a la columna de otras deducciones. */
const RESTO = 'IG_ODEDU_NOREM';

const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
/** 'dd/mm/aaaa' → 'aaaa-mm-dd', o null. */
const diaMesAnio = (v) => /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v || '')?.slice(1, 4).reverse().join('-') ?? null;
/** Lo que el sistema tenía cobrado en el año antes de esta liquidación y lo que suma ella, con el aguinaldo. */
const COBRADO = ['1100', '1101', '1103', '1104', '1107', '1108', '1109'];
const cobrado = (f, campo) => COBRADO.reduce((a, c) => a + (f.acum[c]?.[campo] || 0), 0);
const iguales = (a, b) => Math.abs(a - b) < 1;
/** ¿`g` se calculó después de `f`, con lo de `f` ya adentro? */
const sigueA = (g, f) => !iguales(cobrado(f, 'actual'), 0) && iguales(cobrado(g, 'anterior'), cobrado(f, 'anterior') + cobrado(f, 'actual'));

/**
 * Los formularios de un legajo en el mes, en el orden en que se liquidaron. Si cada uno arranca de donde terminó el otro son
 * liquidaciones distintas y valen todos. Si no, no se sabe si el último reemplaza a los demás: queda uno, con `duda`, y ese mes no se compara.
 */
function enOrden(formularios) {
  if (formularios.length === 1) return { valen: formularios, duda: false };
  const primeros = formularios.filter(f => !formularios.some(g => g !== f && sigueA(f, g)));
  const cadena = primeros.length === 1 ? [primeros[0]] : [];
  while (cadena.length && cadena.length < formularios.length) {
    const siguen = formularios.filter(g => !cadena.includes(g) && sigueA(g, cadena.at(-1)));
    if (siguen.length !== 1) break;
    cadena.push(siguen[0]);
  }
  if (cadena.length === formularios.length) return { valen: cadena, duda: false };
  return { valen: [formularios.at(-1)], duda: true };
}
/**
 * Con Ganancias forzada (609996) lo retenido es lo del recibo, y no lo que calculó el formulario (D-227). Cada recibo forzado va con el
 * formulario de su misma liquidación y persona. El que no lo encuentra no toca ninguno: `sueltos` dice que hay uno, para avisarlo.
 * @returns {{ de: Map<object, number>, sueltos: boolean }} formulario → lo que se retuvo
 */
function forzadas(valen, recibos, variasPersonas) {
  const de = new Map(), { cuil } = valen[0];
  let sueltos = false;
  for (const x of recibos.filter(y => y.forzada && !(y.cuil && cuil && y.cuil !== cuil))) {
    const suyos = valen.filter(f => leerLiquidacion(f.liquidacion).clave === x.clave);
    if (suyos.length === 1 && !de.has(suyos[0]) && (x.cuil || !variasPersonas)) de.set(suyos[0], x.importe); else sueltos = true;
  }
  return { de, sueltos };
}
const suma = (...vs) => (vs.some(v => v === null || v === undefined) ? null : Math.round(vs.reduce((a, v) => a + v, 0) * 100) / 100);

/**
 * @param {{ [period: string]: { formularios: object[] } }} control lo leído de cada mes (`leerControlGanancias`)
 * @param {{ keyFn: Function, fechas: (legajo: string) => { alta: string|null, baja: string|null },
 *   retenciones?: (legajo: string, period: string) => { clave: string, cuil: string|null, importe: number, forzada: boolean }[] }} opts lo retenido en cada recibo
 * @returns {{ filas: object[], avisos: string[] }} una fila por formulario
 */
export function tigDeAxton(control, { keyFn, fechas, retenciones = () => [] }) {
  const filas = [], avisos = [];
  for (const [period, { formularios }] of Object.entries(control).sort(([a], [b]) => a.localeCompare(b))) {
    // Un número de legajo puede ser de dos personas, si los archivos son de dos empresas.
    const porPersona = new Map();
    for (const f of formularios) { const k = `${keyFn(f.legajo)}|${f.cuil}`; if (!porPersona.has(k)) porPersona.set(k, []); porPersona.get(k).push(f); }
    // Un cliente que paga a mes vencido usa la tabla del mes siguiente. Si la usa la minoría, está mal y lo marca el control.
    const [a, m] = period.split('-').map(Number);
    const adelantados = formularios.filter(f => f.mesTabla === (m % 12) + 1).length;
    const siguiente = adelantados > formularios.length / 2 ? new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 7) : null;
    const dudosos = [], sinFormulario = [];
    for (const suyos of porPersona.values()) {
      const { valen, duda } = enOrden(suyos);
      if (duda) dudosos.push(suyos[0].legajo);
      const forz = forzadas(valen, retenciones(suyos[0].legajo, period), [...porPersona.keys()].filter(k => k.startsWith(`${keyFn(suyos[0].legajo)}|`)).length > 1);
      if (forz.sueltos) sinFormulario.push(suyos[0].legajo);
      valen.forEach((f, i) => filas.push({ ...filaDe(f, period, i + 1, fechas(f.legajo), siguiente && f.mesTabla === (m % 12) + 1 ? siguiente : period, forz.de.get(f)),
        DUDA: duda ? 'tiene más de un Control de Ganancias en el mes, y no se sabe si el último incluye a los otros' : null }));
    }
    const mes = period.split('-').reverse().join('/');
    if (siguiente) avisos.push(`${mes}: REVISAR, ${adelantados === formularios.length ? 'todos los' : `${adelantados} de ${formularios.length}`} Control de Ganancias usan la tabla del mes siguiente: se controlan con la de ese mes. Si el cliente no paga a mes vencido, están mal.`);
    if (sinFormulario.length) avisos.push(`${mes}: REVISAR, ${sinFormulario.length === 1 ? 'un legajo tiene' : `${sinFormulario.length} legajos tienen`} Ganancias forzada (609996) en un recibo que no se pudo unir a su Control de Ganancias: esa retención no se contó (${[...new Set(sinFormulario)].slice(0, 8).join(', ')}).`);
    if (dudosos.length) avisos.push(`${mes}: REVISAR, ${dudosos.length === 1 ? 'un legajo tiene' : `${dudosos.length} legajos tienen`} más de un Control de Ganancias y no se sabe si el último incluye a los otros: ese mes queda sin comparar (${dudosos.slice(0, 8).join(', ')}).`);
  }
  return { filas, avisos };
}

function filaDe(f, period, n, { alta, baja }, mesFiscal, forzada) {
  const ac = (cod, campo) => f.acum[cod]?.[campo] ?? null;
  const pago = ultimoDia(period), retuvo = forzada ?? f.retener;
  /** Lo que se deduce por el recibo y no por el F.572. */
  const recibo = (cod) => { const a = f.acum[cod]; return a ? (a.anterior || 0) + (a.actual || 0) : null; };
  const otras = Object.fromEntries([...OTRAS.map(([, c]) => c), RESTO].map(c => [c, 0]));
  for (const o of f.otras) otras[OTRAS.find(([re]) => re.test(o.texto))?.[1] ?? RESTO] += o.determinado || 0;
  return {
    legajo: f.legajo, CUIL: f.cuil, ID_EMPRESA: '1', TIPO_CORRIDA: f.liquidacion, ORDEN: n,
    FEC_PAGO: pago, FEC_IMPUTACION: pago, FECHA_PAGO_IG_ST: ultimoDia(mesFiscal), FEC_ALTA_EMPLEADO: alta, FECHA_BAJA: baja,
    EMITIDO: diaMesAnio(f.fecha),         // el pago no lo trae: el sistema no pudo usar nada posterior a esta fecha
    MODO_ACUM: 'normal',                  // el formulario ya trae lo del mes adentro del acumulado
    // Lo del mes.
    TOT_CON_IMP: suma(ac('1100', 'actual'), ac('1101', 'actual'), ac('1107', 'actual')), IG_CUOT_PRORRA: suma(ac('1103', 'actual'), ac('1104', 'actual')),
    TOT_JUBILACION: ac('1120', 'actual'), TOT_LEY_19032: 0, TOT_OBRA_SOC: ac('1122', 'actual'), TOT_OTRAS_DED: ac('1121', 'actual'), IMPUESTO: retuvo, CALCULADO: forzada === undefined ? undefined : f.retener, BRUTO_TOPE: f.brutoMes ?? undefined,
    // Lo acumulado del año.
    IG_TOT_C_IM_ST: f.r1, IG_TOT_JUB_ST: ac('1120', 'determinado'), IG_T_19032_ST: 0, IG_TOT_OB_S_ST: ac('1122', 'determinado'),
    IG_SAC_PRES: suma(f.sacTeorico, -(f.netoSac || 0)), IG_RET_PRES: 0, TOT_SAC_PRORRA: suma(ac('1108', 'total'), ac('1109', 'total')), IG_PROR_AC: suma(ac('1103', 'total'), ac('1104', 'total')),
    BASE_ANT_EMP: f.otrosEmpleos, REM_ANT_EMP: f.otrosEmpleos === null ? null : 0, RET_OTROS_EMP: f.retencionOtros, APORTES_OTROS_EMP: suma(ac('1120', 'imp572'), ac('1122', 'imp572')),
    PAGOS_A_CUENTA: suma(f.idb, f.percepciones, f.autorretencion),
    SINDICAL_ACUM: suma(ac('1121', 'anterior'), ac('1121', 'actual'), ac('1128', 'determinado')),
    IG_CMASIS_REMUN: ac('1123', 'determinado'), IG_SEGURO_REMUN: ac('1124', 'determinado'), IG_SEPELIO_REM: ac('1125', 'determinado'),
    RECIBO_1: recibo('1123'), RECIBO_2: recibo('1124'), RECIBO_5: recibo('1125'),
    IG_O_DEDUC_REM: suma(ac('1121', 'determinado'), ac('1128', 'determinado')), IG_DONAC_REMUN: f.donaciones, IMP_DED_HON_MED_ST: f.honorarios, ...otras,
    IG_G_NO_IMP: f.minimo, IG_DED_ESP: f.dedEspecial, IG_DEDPER_12: f.doceava, IG_CONYUGE_REM: f.conyuge, IG_HIJOS_REM: f.hijos, IG_OCARGAS_REM: f.hijosInc,
    BASE_IMPUESTO: f.r7, IMPUESTO_TOTAL: f.r8, ACM_IMPUESTO: suma(f.r9, retuvo), RETENIDO_ANTES: f.r9,
  };
}
