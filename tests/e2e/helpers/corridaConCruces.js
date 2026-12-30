// corridaConCruces.js — Una corrida inventada de siete controles sobre los mismos legajos, para mirar uno en todos (D-238).
//   · Variación de netos corre de verdad sobre tests/helpers/paqueteNetos.js; los demás van con el resultado ya armado.
//   · El legajo 1007 está marcado en Netos y en Cargas de familia, cambió cinco renglones de Ganancias y dio bien en el resto.
//   · `sinF572`: sin SIRADIG, como cuando nadie subió el ZIP de ARCA.
export async function guardarCorridaConCruces(page, { sinF572 = false } = {}) {
  return page.evaluate(async (sinF572) => {
    const db = await import('/js/db.js');
    const { stampTolerance } = await import('/js/controls/tolerance.js');
    const { armarPaquete, runM4pNetos } = await import('/js/controls/meta4Paquete.js');
    const { paqueteNetos } = await import('/tests/helpers/paqueteNetos.js'), { conDatosDelLegajo } = await import('/js/controls/datosDelLegajo.js');
    const tablas = paqueteNetos(), paquete = armarPaquete(tablas), period = '2026-12';
    const legajos = [...new Set(tablas.empleados.map(e => e.ID_EMPLEADO))];
    const armado = (controlId, filas, miradas, extra = {}) => { const legajosAlerta = [...new Set(filas.filter(f => f.alerta).map(f => f.legajo))];
      return [controlId, conDatosDelLegajo({ controlId, period, mesAnterior: '2026-11', notas: [], parametrosCliente: [], filas, miradas, legajosAlerta, conteos: { evaluados: legajos.length, alertas: legajosAlerta.length }, ...extra }, paquete, period)]; };
    const menos = (...ls) => legajos.filter(l => !ls.includes(l));
    const declaro = [['Presentación', 'N.º 3 del 2026-12-10', '2026-12-10'], ['Cuotas médico asistenciales (tipo 1)', 2640000, 2640000], ['Intereses hipotecarios (tipo 4)', 20000, 20000], ['Alquileres (tipo 22)', 5400000, 5400000]];
    // Ganancias contra los meses anteriores: tres legajos, por tres motivos distintos, y el 1007 con todo lo que hace falta para decidirlo.
    const cambio = (legajo, renglon, anterior, actual, porque, alerta = true) => ({ legajo, renglon, mesRef: '2026-11', anterior, promedio: anterior, actual, dif: actual - anterior, variacion: (actual - anterior) / anterior, alerta, caso: renglon,
      obs: porque ? `Subió contra 11/2026. Puede ser porque ${porque}. Confirmalo en el recibo.` : 'Subió contra 11/2026. No se encontró una causa en estos datos.' });
    const dos = 'este mes suma 2 liquidaciones y 11/2026 suma 1', bono = 'cambió el concepto 2100 Bono por objetivos (+780.000,00)';
    const renglones = [cambio('1007', 'Bruto gravado', 5093000, 6580000, `${dos}; o porque ${bono}`), cambio('1007', 'Jubilación', 560230, 723800, dos), cambio('1007', 'Ganancia sujeta a impuesto', 1920000, 2440000, dos),
      cambio('1007', 'Impuesto determinado', 480000, 610000, dos), cambio('1007', 'Impuesto retenido', 480000, 610000, dos)];
    const deGanancias = [...renglones, cambio('1005', 'Impuesto determinado', 90000, 160000, dos), cambio('1005', 'Impuesto retenido', 90000, 160000, dos), cambio('1000', 'Cargas de familia', 200000, 420000, '')];
    const detalle = { 1007: { mesRef: '2026-11', renglones: [...renglones, cambio('1007', 'Cargas de familia', 210000, 210000, '', false)],
      liquidaciones: [{ mes: '2026-11', que: 'Pago del 30/11/2026', bruto: 5093000, retenido: 480000 }, { mes: '2026-12', que: 'Pago del 30/12/2026, imputado a 11/2026', bruto: 330000, retenido: 0 }, { mes: '2026-12', que: 'Pago del 30/12/2026', bruto: 6250000, retenido: 610000 }],
      conceptos: [{ codigo: '1000', nombre: 'Sueldo básico', antes: 4600000, ahora: 5380000 }, { codigo: '2100', nombre: 'Bono por objetivos', antes: 0, ahora: 780000 }, { codigo: '2200', nombre: 'Bono transporte', antes: 110000, ahora: 0 }, { codigo: '1010', nombre: 'Presentismo', antes: 383000, ahora: 420000 }] } };
    const controles = [
      ['m4p_netos', conDatosDelLegajo(runM4pNetos([], [], { paquete, period, carga: { tablas } }), paquete, period)],
      armado('m4p_dotacion', [], legajos.map(legajo => ({ legajo, dice: 'Sigue' }))),
      armado('m4p_concepto_falta', [], legajos.map(legajo => ({ legajo, dice: 'Este mes también cobró los 2 conceptos que cobra todos los meses', cuenta: [['1000 Sueldo básico', 4600000, 5050000], ['1010 Presentismo', 383000, 420000]] })),
        { columnasMiradas: ['Concepto', '11/2026', '12/2026'] }),
      armado('m4p_ganancias_impuesto', [], legajos.map(legajo => ({ legajo, dice: 'La retención da igual con las deducciones que tomó el sistema',
        cuenta: [['Ganancia sujeta a impuesto', 24800000, 24800000], ['Impuesto determinado', 5420000, 5420000], ['Ya retenido en el año', null, 4810000], ['Retención del mes', 610000, 610000]] })),
        { columnasMiradas: ['Paso', 'Corresponde', 'Sistema'] }),
      armado('m4p_ganancias_variaciones', deGanancias, menos('1007', '1005', '1000').map(legajo => ({ legajo, dice: 'Sin cambios contra los meses anteriores', cuenta: [['Impuesto retenido', 100000, 100000, 100000, '0 %']] })), { detalle, columnasMiradas: ['Renglón', 'Último mes con dato', 'Promedio del año', 'Este mes', 'Variación contra el último mes con dato'] }),
      armado('m4p_cargas_familia', [{ legajo: '1007', familiares: 2, enMeta4: 1, mesTope: 12, espC: 0, compC: 0, difC: 0, espH: 2500000, compH: 1250000, difH: 1250000, alerta: true, caso: 'Distinto', obs: 'Declaró dos hijos y Meta4 tomó uno.' }],
        menos('1007').map(legajo => ({ legajo, dice: 'Las cargas coinciden' }))),
      ...(sinF572 ? [] : [armado('m4p_siradig', legajos.map(legajo => ({ legajo, caso: 'Coincide', rubro: 'Presentación', arca: declaro[0][1], meta4: declaro[0][2], dif: null, alerta: false, obs: 'La presentación del ZIP es la importada y cada rubro declarado quedó con su importe.', cuenta: declaro })), undefined,
        { columnasMiradas: ['Rubro', 'Declarado en ARCA', 'Importado'] })]),
    ];
    if (!(await db.getClientByCode('BANFIELD'))) await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
    const id = await db.createControlRun('BANFIELD', period, controles.map(([c]) => c));
    for (const [controlId, results] of controles) await db.saveControlRunResults(id, controlId, stampTolerance(results, 0.01));
    return `/#/control-results/${id}`;
  }, sinF572);
}
