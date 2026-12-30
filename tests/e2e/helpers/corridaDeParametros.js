// corridaDeParametros.js — Una corrida con sólo «Parámetros con vigencia», corrido de verdad sobre tests/helpers/paqueteParametros.js (D-245).
export async function guardarCorridaDeParametros(page) {
  return page.evaluate(async () => {
    const db = await import('/js/db.js');
    const { stampTolerance } = await import('/js/controls/tolerance.js');
    const { armarPaquete } = await import('/js/controls/meta4Paquete.js');
    const { runM4pParametrosVigencia } = await import('/js/controls/meta4PaqueteFiscal.js');
    const { conDatosDelLegajo } = await import('/js/controls/datosDelLegajo.js');
    const { paqueteParametros } = await import('/tests/helpers/paqueteParametros.js');
    const tablas = paqueteParametros(), paquete = armarPaquete(tablas), period = '2026-11', id = 'm4p_parametros_vigencia';
    const results = conDatosDelLegajo(runM4pParametrosVigencia([], [], { paquete, period, carga: { tablas } }), paquete, period);
    if (!(await db.getClientByCode('BANFIELD'))) await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
    const corrida = await db.createControlRun('BANFIELD', period, [id]);
    await db.saveControlRunResults(corrida, id, stampTolerance(results, 0.01));
    return `/#/control-results/${corrida}`;
  });
}
