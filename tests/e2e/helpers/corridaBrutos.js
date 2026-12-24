// corridaBrutos.js — Deja guardada en el navegador una corrida inventada de Brutos y devuelve su dirección.
//
// 80 legajos (1001 a 1080) con jugadores de Banfield y sueldos redondos. El Reporte trae, a propósito:
//   · 9 con un aumento del 12 % que el Tabulado no tiene (uno de los 9 comparte sueldo con otros dos: tienen que
//     quedar en UN motivo por porcentaje, y no partidos por importe);
//   · 4 con el A cuenta de futuros aumentos 45.000 más alto;
//   · 3 con el sueldo un doceavo más bajo;
//   · 2 sueltos.
// `sinArreglar` corre lo mismo con otra lista de casos, para comparar dos corridas del mismo mes.
export const CASOS = { aumento: [3, 4, 5, 6, 7, 8, 9, 10, 11], fijo: [20, 21, 22, 23], doceavo: [30, 31, 32], suelto: [41, 57] };

export async function guardarCorridaBrutos(page, { casos = CASOS, code = 'BANFIELD', period = '2026-11', total = 80 } = {}) {
  return page.evaluate(async ({ casos, code, period, total }) => {
    const db = await import('/js/db.js');
    const { runBrutos } = await import('/js/controls/brutos.js');
    const { stampTolerance } = await import('/js/controls/tolerance.js');
    const nombres = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'FALCIONI JULIO CESAR', 'SILVA SANTIAGO', 'LUCCHETTI CRISTIAN', 'ERVITI WALTER',
      'RODRIGUEZ JAMES', 'PALACIO RODRIGO', 'CVITANICH DARIO', 'DATOLO JESUS', 'URZI AGUSTIN', 'CARRANZA JULIAN'];
    const cliente = (await db.getClientByCode(code)) || (await db.createClient('Club Atlético Banfield', '', { code }), await db.getClientByCode(code));
    const rep = [], tab = [];
    for (let i = 1; i <= total; i++) {
      const legajo = String(1000 + i);
      const basico = [3, 4, 5].includes(i) ? 1200000 : 900000 + i * 13000;
      const acuenta = i % 5 ? 0 : 30000;
      tab.push({ Legajo: legajo, Nombre: nombres[i % 12], SAL: basico, ACU: acuenta });
      const sal = casos.aumento.includes(i) ? Math.round(basico * 112) / 100
        : casos.doceavo.includes(i) ? Math.round(basico * 11 / 12 * 100) / 100
          : casos.suelto.includes(i) ? basico + i * 777.5 : basico;
      rep.push({ Legajo: legajo, SAL: sal, ACU: acuenta + (casos.fijo.includes(i) ? 45000 : 0) });
    }
    const mapping = {
      brutos: { legajoColumn: 'Legajo', salBaseColumn: 'SAL', aCuFutAumenColumn: 'ACU' },
      tab: { empleadoColumn: 'Legajo', apellidoNombreColumn: 'Nombre', tabSalBaseColumn: 'SAL', tabACuFutAumenColumn: 'ACU' },
    };
    const id = await db.createControlRun(cliente.code, period, ['brutos']);
    await db.saveControlRunResults(id, 'brutos', stampTolerance(runBrutos(rep, tab, mapping), 0.01));
    return `/#/control-results/${id}`;
  }, { casos, code, period, total });
}
