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
const fecha = (f) => String(f.fecha ?? '').split('/').reverse().join('');
/** Lo cobrado en el año antes de esta liquidación: es lo que dice cuál va primero. */
const cobradoAntes = (f) => ['1100', '1101', '1103', '1104', '1107'].reduce((a, c) => a + (f.acum[c]?.anterior || 0), 0);
const suma = (...vs) => (vs.some(v => v === null || v === undefined) ? null : Math.round(vs.reduce((a, v) => a + v, 0) * 100) / 100);

/**
 * @param {{ [period: string]: { formularios: object[] } }} control lo leído de cada mes (`leerControlGanancias`)
 * @param {{ keyFn: Function, fechas: (legajo: string) => { alta: string|null, baja: string|null } }} opts
 * @returns {{ filas: object[], avisos: string[] }} una fila por formulario
 */
export function tigDeAxton(control, { keyFn, fechas }) {
  const filas = [], avisos = [];
  for (const [period, { formularios }] of Object.entries(control).sort(([a], [b]) => a.localeCompare(b))) {
    const porLegajo = new Map();
    for (const f of formularios) { const k = keyFn(f.legajo); if (!porLegajo.has(k)) porLegajo.set(k, []); porLegajo.get(k).push(f); }
    const rehechos = [], mesSiguiente = [];
    for (const suyos of porLegajo.values()) {
      suyos.sort((a, b) => cobradoAntes(a) - cobradoAntes(b) || fecha(a).localeCompare(fecha(b)) || (a.r9 || 0) - (b.r9 || 0));
      // Dos formularios del mes son dos liquidaciones si el segundo ya cuenta lo del primero. Si arrancan de lo mismo, el último reemplaza al otro.
      const reemplaza = (g, f) => g.r9 === f.r9 && (!!f.retener || cobradoAntes(g) === cobradoAntes(f));
      const valen = suyos.filter((f, i) => i === suyos.length - 1 || !reemplaza(suyos[i + 1], f));
      if (valen.length < suyos.length) rehechos.push(suyos[0].legajo);
      valen.forEach((f, i) => {
        // Un cliente que paga a mes vencido usa la tabla del mes siguiente. Cualquier otra tabla se deja para que el control la marque.
        const sigue = f.mesTabla === Number(period.slice(5)) + 1;
        if (sigue) mesSiguiente.push(f.legajo);
        filas.push(filaDe(f, period, i + 1, fechas(f.legajo), sigue ? `${period.slice(0, 5)}${String(f.mesTabla).padStart(2, '0')}` : period));
      });
    }
    if (mesSiguiente.length) avisos.push(`${period.split('-').reverse().join('/')}: REVISAR, ${mesSiguiente.length === 1 ? 'un Control de Ganancias dice' : `${mesSiguiente.length} Control de Ganancias dicen`} que usa la tabla del mes siguiente (legajos ${mesSiguiente.slice(0, 8).join(', ')}): se toman como pagados en ese mes. Si el cliente no paga a mes vencido, están mal.`);
    if (rehechos.length) avisos.push(`${period.split('-').reverse().join('/')}: ${rehechos.length === 1 ? 'un legajo tiene' : `${rehechos.length} legajos tienen`} más de un Control de Ganancias del mes que arranca del mismo acumulado; se toma el de fecha más nueva (${rehechos.slice(0, 8).join(', ')}).`);
  }
  return { filas, avisos };
}

function filaDe(f, period, n, { alta, baja }, mesFiscal) {
  const ac = (cod, campo) => f.acum[cod]?.[campo] ?? null;
  const pago = ultimoDia(period);
  /** Lo que se deduce por el recibo y no por el F.572. */
  const recibo = (cod) => { const a = f.acum[cod]; return a ? (a.anterior || 0) + (a.actual || 0) : null; };
  const otras = Object.fromEntries([...OTRAS.map(([, c]) => c), RESTO].map(c => [c, 0]));
  for (const o of f.otras) otras[OTRAS.find(([re]) => re.test(o.texto))?.[1] ?? RESTO] += o.determinado || 0;
  return {
    legajo: f.legajo, CUIL: f.cuil, ID_EMPRESA: '1', TIPO_CORRIDA: f.liquidacion, ORDEN: n,
    FEC_PAGO: pago, FEC_IMPUTACION: pago, FECHA_PAGO_IG_ST: ultimoDia(mesFiscal), FEC_ALTA_EMPLEADO: alta, FECHA_BAJA: baja,
    MODO_ACUM: 'normal',                  // el formulario ya trae lo del mes adentro del acumulado
    // Lo del mes.
    TOT_CON_IMP: suma(ac('1100', 'actual'), ac('1101', 'actual'), ac('1107', 'actual')), IG_CUOT_PRORRA: suma(ac('1103', 'actual'), ac('1104', 'actual')),
    TOT_JUBILACION: ac('1120', 'actual'), TOT_LEY_19032: 0, TOT_OBRA_SOC: ac('1122', 'actual'), TOT_OTRAS_DED: ac('1121', 'actual'), IMPUESTO: f.retener, BRUTO_TOPE: f.brutoMes,
    // Lo acumulado del año.
    IG_TOT_C_IM_ST: f.r1, IG_TOT_JUB_ST: ac('1120', 'determinado'), IG_T_19032_ST: 0, IG_TOT_OB_S_ST: ac('1122', 'determinado'),
    IG_SAC_PRES: suma(f.sacTeorico, -(f.netoSac || 0)), IG_RET_PRES: 0, TOT_SAC_PRORRA: suma(ac('1108', 'total'), ac('1109', 'total')), IG_PROR_AC: suma(ac('1103', 'total'), ac('1104', 'total')),
    BASE_ANT_EMP: f.otrosEmpleos, REM_ANT_EMP: 0, RET_OTROS_EMP: f.retencionOtros, APORTES_OTROS_EMP: suma(ac('1120', 'imp572'), ac('1122', 'imp572')),
    PAGOS_A_CUENTA: suma(f.idb, f.percepciones, f.autorretencion),
    SINDICAL_ACUM: suma(ac('1121', 'anterior'), ac('1121', 'actual'), ac('1128', 'determinado')),
    IG_CMASIS_REMUN: ac('1123', 'determinado'), IG_SEGURO_REMUN: ac('1124', 'determinado'), IG_SEPELIO_REM: ac('1125', 'determinado'),
    RECIBO_1: recibo('1123'), RECIBO_2: recibo('1124'), RECIBO_5: recibo('1125'),
    IG_O_DEDUC_REM: suma(ac('1121', 'determinado'), ac('1128', 'determinado')), IG_DONAC_REMUN: f.donaciones, IMP_DED_HON_MED_ST: f.honorarios, ...otras,
    IG_G_NO_IMP: f.minimo, IG_DED_ESP: f.dedEspecial, IG_DEDPER_12: f.doceava, IG_CONYUGE_REM: f.conyuge, IG_HIJOS_REM: f.hijos, IG_OCARGAS_REM: f.hijosInc,
    BASE_IMPUESTO: f.r7, IMPUESTO_TOTAL: f.r8, ACM_IMPUESTO: suma(f.r9, f.retener), RETENIDO_ANTES: f.r9,
  };
}
