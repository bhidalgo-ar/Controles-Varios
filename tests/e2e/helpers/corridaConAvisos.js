// corridaConAvisos.js — Deja guardada una corrida inventada con los avisos que el liquidador puede aceptar.
//   · m4p_dotacion:           `altas` ingresos que todavía no se liquidaron, sobre 20 legajos.
//   · m4p_vencimientos:       un cliente sin ningún contrato cargado.
//   · acumuladores_ganancias: ALBELLA y SILVA están en el crudo del mes anterior y no en el último.
export async function guardarCorridaConAvisos(page, { controles = ['m4p_dotacion', 'm4p_vencimientos', 'acumuladores_ganancias'], period = '2026-11', altas = 1 } = {}) {
  return page.evaluate(async ({ controles, period, altas }) => {
    const db = await import('/js/db.js');
    const { stampTolerance } = await import('/js/controls/tolerance.js');
    const { runAcumuladoresGanancias } = await import('/js/controls/acumuladoresGanancias.js');
    const { previousPeriod } = await import('/js/utils/dates.js');
    const armar = {
      m4p_dotacion() {
        const nuevos = Array.from({ length: altas }, (_, i) => String(101 + i));
        const filas = nuevos.map(legajo => ({ legajo, caso: 'Alta sin liquidar este mes', alta: `${period}-24`, alerta: true, sugerencia: null,
          obs: `Tiene alta el ${period}-24 y ningún pago en el mes. Conviene revisarlo` }));
        return { controlId: 'm4p_dotacion', period, mesAnterior: previousPeriod(period), filas, notas: [], parametrosCliente: [], legajosAlerta: nuevos,
          cuenta: { anterior: 20, bajasAnt: 0, altas, pasesIn: 0, pasesOut: 0, esperado: 20 + altas, actual: 20, bajasMes: 0, bajasSinLiquidar: 0, altasSinLiquidar: altas, cuadra: false },
          conteos: { evaluados: 20, alertas: altas } };
      },
      m4p_vencimientos: () => ({ controlId: 'm4p_vencimientos', period, filas: [], notas: [], mesesPrueba: 6, parametrosCliente: [], legajosAlerta: [], pisoAmarillo: true,
        sinMirar: ['la tabla de contratos vino sin filas: no hay ninguna fecha de fin de contrato ni de prueba para mirar'],
        conteos: { evaluados: 20, alertas: 0, avisos: 0 } }),
      acumuladores_ganancias() {
        const fila = (mes, legajo, nombre, operacion, valor) => ({ _period: mes, legajo, apellido_nombre: nombre, cuil: '1', nro: 1100, acumulador: '', operacion, valor });
        const de = (mes, legajo, nombre) => [fila(mes, legajo, nombre, 'SUMA', 1200000), fila(mes, legajo, nombre, '', 300000)];
        const ant = previousPeriod(period);
        return runAcumuladoresGanancias([...de(ant, '1', 'SANGUINETTI JAVIER'), ...de(period, '1', 'SANGUINETTI JAVIER'),
          ...de(ant, '2', 'ALBELLA GUSTAVO'), ...de(ant, '3', 'SILVA SANTIAGO')], [], { period });
      },
    };
    if (!(await db.getClientByCode('BANFIELD'))) await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
    const id = await db.saveCompleteControlRun({ clientCode: 'BANFIELD', period, selectedControls: controles,
      results: controles.map(controlId => ({ controlId, results: stampTolerance(armar[controlId](), 0.01) })) });
    return `/#/control-results/${id}`;
  }, { controles, period, altas });
}
