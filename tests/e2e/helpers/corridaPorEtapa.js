// corridaPorEtapa.js — Deja guardada una corrida inventada con controles de las tres etapas (D-219).
//   · Pre nómina: Dotación con 1 legajo marcado y Vencimientos sin nada.
//   · Nómina:     Variación de netos con 2 marcados y un aviso, y Aportes con tope sin nada y con un aviso y seis notas.
//   · Post:       nada, si no se pide `conPost`; con eso, Acreditación bancaria con 1 marcado.
// Con `conCuentas`, en Nómina también Concepto que falta, sin nada para marcar y con la cuenta de los dos que miró.
export async function guardarCorridaPorEtapa(page, { conPost = false, conCuentas = false } = {}) {
  return page.evaluate(async ({ conPost, conCuentas }) => {
    const db = await import('/js/db.js');
    const { stampTolerance } = await import('/js/controls/tolerance.js');
    const comun = { period: '2026-11', mesAnterior: '2026-10', notas: [], parametrosCliente: [], sistema: 'axton' };
    const fila = (legajo, obs, extra = {}) => ({ legajo, caso: obs, obs, alerta: true, sugerencia: null, ...extra });
    const neto = (legajo, netoAnt, netoAct) => { const v = (netoAct / netoAnt - 1) * 100;
      return fila(legajo, `El neto varió ${v.toFixed(1)} %`, { netoAnt, netoAct, retro: 0, varPct: v, habAnt: netoAnt, habAct: netoAct, varHabPct: v, cualesAct: '', cualesAnt: '', hhAnt: null, hhAct: null, igAnt: null, igAct: null }); };
    const datos = {
      m4p_dotacion: { filas: [fila('7', 'Baja sin liquidación final')], legajosAlerta: ['7'], conteos: { evaluados: 78, alertas: 1 },
        cuenta: { anterior: 78, bajasAnt: 1, altas: 1, pasesIn: 0, pasesOut: 0, esperado: 78, actual: 77, bajasMes: 1, bajasSinLiquidar: 1, altasSinLiquidar: 0, cuadra: false } },
      m4p_vencimientos: { filas: [], legajosAlerta: [], mesesPrueba: 6, conteos: { evaluados: 78, alertas: 0, avisos: 0 } },
      m4p_netos: { columnaNeto: 'IMP_NETO', deDonde: '', umbralPct: '10', filas: [neto('3', 1000000, 1320000), neto('5', 900000, 610000)], legajosAlerta: ['3', '5'],
        sinMirar: ['puede marcar de más: de 09/2026 y 10/2026 vino el Tabulado sin el Totales de Concepto'], conteos: { evaluados: 78, alertas: 2 } },
      m4p_aportes: { filas: [{ legajo: '1', alerta: false, obs: '', regimen: null, rem: 1000000, topeEf: 4000000, baseSac: 0, osExtra: 0, real: {}, esp: {}, dif: {} }], legajosAlerta: [], aportes: [],
        sinMirar: ['no reconoce a los jubilados, porque los reportes que se leen no dicen la condición previsional'],
        notas: ['Tope por mes de pago sobre todo lo pagado en el mes, retroactivo incluido.', 'Esperado = alícuota por la remuneración hasta el tope, contra el total de cada aporte. Norma: Ley 24.241, art. 9; la validación legal es de un profesional.',
          'Obra social: tope sobre remuneración más sumas no remunerativas con aporte de obra social.', 'ANSSAL: sin concepto de aporte ANSSAL con columna.', 'Regímenes especiales: ninguno.', '0 con retroactivo en la paga, 78 con SAC en el mes.'],
        conteos: { evaluados: 78, alertas: 0 } },
      ...(conPost ? { m4p_acreditacion: { filas: [fila('2', 'El importe del banco no es el neto')], legajosAlerta: ['2'], conteos: { evaluados: 78, alertas: 1 } } } : {}),
      ...(conCuentas ? { m4p_concepto_falta: { filas: [], legajosAlerta: [], conteos: { evaluados: 2, alertas: 0 }, nombres: { 1: 'ERVITI WALTER', 2: 'ALBELLA GUSTAVO' }, columnasMiradas: ['Concepto', '10/2026', '11/2026'],
        miradas: [{ legajo: '1', dice: 'Este mes también cobró los 2 conceptos que cobra todos los meses', cuenta: [['1000 Sueldo básico', 900000, 950000], ['1200 Antigüedad', 9000, 9500]] },
          { legajo: '2', dice: 'No tiene conceptos que haya cobrado todos los meses', cuenta: [] }] } } : {}),
    };
    if (!(await db.getClientByCode('BANFIELD'))) await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
    const id = await db.saveCompleteControlRun({ clientCode: 'BANFIELD', period: '2026-11', selectedControls: Object.keys(datos),
      results: Object.entries(datos).map(([controlId, r]) => ({ controlId, results: stampTolerance({ controlId, ...comun, ...r }, 0.01) })) });
    return `/#/control-results/${id}`;
  }, { conPost, conCuentas });
}
