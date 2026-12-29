// corridasPorTipo.js — Deja guardada una corrida inventada de los controles que tienen una vista propia (D-160).
//   · centros:  Rendimiento vs Tabulado. Prensa y Sede social se compensan en Precio; Utilería entre Precio y Cargas SS.
//   · recibos:  Variación de netos corrida de verdad sobre un paquete inventado (tests/helpers/paqueteNetos.js).
//   · franja, dotacion, fechas: tres controles del Paquete Meta4, con el resultado ya armado (100 legajos).
//   · novedades: la planilla del cliente contra lo cargado y lo cargado contra lo liquidado, en la misma corrida.
//   · archivo:  Reporte de Brutos, con dos legajos sin fecha de alta.
//   · asiento:  Asiento de Remuneraciones, con el SAC cargado sólo en el Debe.
export async function guardarCorridaPorTipo(page, tipo) {
  return page.evaluate(async (tipo) => {
    const db = await import('/js/db.js');
    const { stampTolerance } = await import('/js/controls/tolerance.js');
    const armar = {
      async centros() {
        const { runRendVsTabu } = await import('/js/controls/rendVsTabu.js');
        const datos = [['1', 'Administración', 9000, 9000, 1500, 1500], ['2', 'Prensa', 1000, 1612, 200, 200], ['3', 'Sede social', 5000, 4388, 900, 900],
          ['4', 'Socios', 700, 700, 90, 90], ['5', 'Utilería', 300, 340, 50, 10]];
        return ['rend_vs_tabu', runRendVsTabu(
          datos.map(([CC, n, Precio, , Cargas]) => ({ CC, 'Nombre CC': n, Precio, Cargas })),
          datos.map(([ID_CC, N_CC, , s, , c]) => ({ ID_CC, N_CC, '1003-SUELDO': s, '6050-CARGA': c })), {
            rend: { ccCodeColumn: 'CC', ccNameColumn: 'Nombre CC', precioColumn: 'Precio', estimuloColumn: 'E', cargasColumn: 'Cargas', provMesColumn: 'P', provCcssColumn: 'Q' },
            tab: { idCCColumn: 'ID_CC', ccColumn: 'N_CC' },
            conceptGrouping: { precio: [{ code: '1003', sign: 1 }], estimulo: [], cargas: [{ code: '6050', sign: 1 }], provMes: [], provCcss: [] },
          })];
      },
      async franja() {
        const base = { netoAnt: 1000, netoAct: 1000, retro: 0, dif: 0, habAnt: 1000, habAct: 1000, cualesAct: '', cualesAnt: '', igAnt: null, igAct: null, hhAnt: 1000, hhAct: 1000, varHhPct: 0,
          otraEmpresa: null, anticipoSinPagar: null, alerta: false, obs: '', sugerencia: null };
        const otros = { 38: 31.4, 85: -80, 130: 27.9, 160: 340, 170: -11 };
        const filas = [...Array(180).keys()].map(i => { const v = otros[i] ?? Math.round(Math.sin(i * 7.3) * 700) / 100; return { ...base, legajo: String(1000 + i), varPct: v, varHabPct: v, alerta: Math.abs(v) > 10 }; });
        filas.push({ ...base, legajo: '1200', varPct: null, varHabPct: null, alerta: true });
        return ['m4p_netos', { controlId: 'm4p_netos', period: '2026-11', mesAnterior: '2026-10', columnaNeto: 'IMP_NETO', deDonde: '', umbralPct: '10', notas: [], parametrosCliente: [], filas,
          legajosAlerta: filas.filter(f => f.alerta).map(f => f.legajo), conteos: { evaluados: 181, alertas: filas.filter(f => f.alerta).length } }];
      },
      async recibos() {
        const { armarPaquete, runM4pNetos } = await import('/js/controls/meta4Paquete.js');
        const { paqueteNetos } = await import('/tests/helpers/paqueteNetos.js'), { conDatosDelLegajo } = await import('/js/controls/datosDelLegajo.js');
        const tablas = paqueteNetos(), paquete = armarPaquete(tablas);
        return ['m4p_netos', conDatosDelLegajo(runM4pNetos([], [], { paquete, period: '2026-12', carga: { tablas } }), paquete, '2026-12')];
      },
      async dotacion() {
        return ['m4p_dotacion', { controlId: 'm4p_dotacion', period: '2026-11', mesAnterior: '2026-10', notas: [], parametrosCliente: [], legajosAlerta: ['1003'],
          filas: [{ legajo: '1003', caso: 'Liquidado el mes anterior y no este mes', alerta: true, obs: 'Sin baja', sugerencia: null }],
          cuenta: { anterior: 211, bajasAnt: 4, altas: 6, pasesIn: 1, pasesOut: 0, esperado: 214, actual: 213, bajasMes: 0, bajasSinLiquidar: 0, altasSinLiquidar: 0, cuadra: false },
          conteos: { evaluados: 214, alertas: 1 } }];
      },
      async fechas() {
        const f = (legajo, caso, fecha) => ({ legajo, caso, fecha, alerta: true, sugerencia: null, obs: caso });
        const filas = [f('1001', 'Fin de contrato', '2026-11-13'), f('1002', 'Fin de contrato', '2026-11-13'), f('1003', 'Fin del período de prueba (calculado)', '2026-11-30'),
          f('1004', 'Fin del período de prueba', '2026-12-08'), f('1005', 'Fin de contrato', '2026-12-31'), f('1006', 'Plazo fijo sin fecha de fin', '')];
        return ['m4p_vencimientos', { controlId: 'm4p_vencimientos', period: '2026-11', filas, notas: [], mesesPrueba: 6, parametrosCliente: [], legajosAlerta: filas.map(x => x.legajo),
          conteos: { evaluados: 180, alertas: 6, avisos: 0 } }];
      },
      async novedades() {
        const pedidas = [...Array(126).keys()].map(i => {
          const falta = [17, 44, 71, 90, 113].includes(i), otro = i === 30, idc = i % 3 ? 1210 : 1330, concepto = `${idc} ${i % 3 ? 'Horas extra 50%' : 'Premio'}`;
          return { legajo: String(1000 + i), concepto, idc, caso: falta ? 'En la planilla y no cargado' : otro ? 'Cargado con otro valor' : 'Igual', planilla: 10, cargado: falta ? null : otro ? 8 : 10,
            diferencia: falta ? null : otro ? -2 : 0, origen: '', alerta: falta || otro, sugerencia: null, obs: '' };
        });
        const cargadas = pedidas.filter(f => f.cargado !== null).map((f, i) => ({ legajo: f.legajo, novedad: f.concepto, valor: f.cargado, vigencia: '', buscados: '', liquidado: '',
          alerta: [8, 60, 100].includes(i), sugerencia: null, obs: '' })).filter(f => f.legajo !== '1050');
        cargadas.push({ legajo: '1300', novedad: '1210 Horas extra 50%, 1330 Premio', valor: null, vigencia: '', buscados: '', liquidado: '', alerta: true, sugerencia: null, obs: 'Sin paga' });
        pedidas.push({ ...pedidas[0], legajo: '1200', caso: 'Cargado sin estar en la planilla', planilla: null, alerta: true });
        const base = (controlId, filas) => ({ controlId, period: '2026-11', filas, notas: [], parametrosCliente: [], legajosAlerta: filas.filter(f => f.alerta).map(f => f.legajo),
          conteos: { evaluados: filas.length, alertas: filas.filter(f => f.alerta).length, comparados: filas.length } });
        return [['m4p_planilla_novedades', base('m4p_planilla_novedades', pedidas)], ['m4p_novedades', base('m4p_novedades', cargadas)]];
      },
      async archivo() {
        const { runBrutosReporte } = await import('/js/controls/brutos.js');
        const nombres = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'ERVITI WALTER', 'URZI AGUSTIN'];
        return ['brutos_reporte', runBrutosReporte([], nombres.map((n, i) => ({ L: String(i + 1), N: n, A: i > 1 ? '' : '01/03/2020', B: 1000 * (i + 1), F: 10, P: '30/11/2026' })),
          { period: '2026-11', tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabFecAltaColumn: 'A', tabFecPagoColumn: 'P', tabSalBaseColumn: 'B', tabACuFutAumenColumn: 'F' } })];
      },
      async asiento() {
        const { runFinadietAsiento } = await import('/js/controls/finadietAsiento.js');
        const mov = (importe, debe, haber, nro, concepto) => ({ centro: 'ADMINISTRACION', importe, cuenta_debe: debe, cuenta_debe_nombre: '',
          cuenta_haber: haber, cuenta_haber_nombre: '', nro_concepto: nro, concepto });
        return ['finadiet_asiento', runFinadietAsiento([mov(1240000, '521101', '213111', '1010', 'Sueldo'), mov(310000, '521201', '213212', '1120', 'Jubilacion'),
          mov(96000, '521101', '', '1200', 'SAC')], [], { period: '2026-11', finadietAsientoConfig: null })];
      },
    };
    const armada = await armar[tipo](), controles = Array.isArray(armada[0]) ? armada : [armada];
    if (!(await db.getClientByCode('BANFIELD'))) await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
    const id = await db.createControlRun('BANFIELD', controles[0][1].period || '2026-11', controles.map(([c]) => c));
    for (const [controlId, results] of controles) await db.saveControlRunResults(id, controlId, stampTolerance(results, 0.01));
    return `/#/control-results/${id}`;
  }, tipo);
}
