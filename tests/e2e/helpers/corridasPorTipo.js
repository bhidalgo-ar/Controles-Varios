// corridasPorTipo.js — Deja guardada una corrida inventada de los controles que tienen una vista propia (D-160).
//   · centros:  Rendimiento vs Tabulado. Prensa y Sede social se compensan en Precio; Utilería entre Precio y Cargas SS.
//   · franja, dotacion, fechas: tres controles del Paquete Meta4, con el resultado ya armado (100 legajos).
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
      async asiento() {
        const { runFinadietAsiento } = await import('/js/controls/finadietAsiento.js');
        const mov = (importe, debe, haber, nro, concepto) => ({ centro: 'ADMINISTRACION', importe, cuenta_debe: debe, cuenta_debe_nombre: '',
          cuenta_haber: haber, cuenta_haber_nombre: '', nro_concepto: nro, concepto });
        return ['finadiet_asiento', runFinadietAsiento([mov(1240000, '521101', '213111', '1010', 'Sueldo'), mov(310000, '521201', '213212', '1120', 'Jubilacion'),
          mov(96000, '521101', '', '1200', 'SAC')], [], { period: '2026-11', finadietAsientoConfig: null })];
      },
    };
    const [controlId, results] = await armar[tipo]();
    if (!(await db.getClientByCode('BANFIELD'))) await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
    const id = await db.createControlRun('BANFIELD', '2026-11', [controlId]);
    await db.saveControlRunResults(id, controlId, stampTolerance(results, 0.01));
    return `/#/control-results/${id}`;
  }, tipo);
}
