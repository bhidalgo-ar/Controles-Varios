// ganancias.js — El Control de Ganancias de Axton y el ZIP del F.572, inventados, con la forma de los reales
//
// Los usan tests/gananciasRecalculo.test.js y tests/e2e/paqueteAxton.spec.js.

import * as XLSX from 'xlsx';
import { impuestoDeEscala } from '../../js/controls/gananciasTablas.js';

export const r2 = (v) => Math.round(v * 100) / 100;
/** Las deducciones de ARCA acumuladas a noviembre de 2026, copiadas de la tabla publicada. */
export const NOV = { minimo: 5084097.65, especial: 24403668.74, conyuge: 4788200.27, hijo: 2414706.87 };
export const NOMBRES = { 1: 'SANGUINETTI JAVIER', 2: 'FALCIONI JULIO CESAR', 3: 'ERVITI WALTER' };
export const cuil = (n) => `20${String(n).padStart(8, '0')}${Number(n) % 10}`;
export const xlsx = (aoa) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Hoja1');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
};
/**
 * Un formulario que cierra: sujeta 10.000.000 sin deducciones. Lo que se cambia por `x` cambia la cuenta entera, como en
 * Axton; `rompe` pisa un resultado sin tocar lo demás.
 */
export function formulario(legajo, x = {}, rompe = {}) {
  const v = { periodo: '11/2026', liq: 'Mensual - Mensuales 11-2026', anterior: 43000000, actual: 4445080.26, sac1: 0, jubAnt: 5400000, jub: 600000, osAnt: 900000, os: 100000, sind: 0, sacT: 1500000,
    otroBruto: 0, otroRet: 0, otroJub: 0, otroOs: 0, prepaga: 0, prepagaRecibo: 0, seguro: 0, domestico: 0, conyuge: 0, hijos: 0, retenido: 1000000, idb: 0, minimo: NOV.minimo, especial: NOV.especial, tope: 1555778.09, ...x };
  const r1 = r2(v.anterior + v.actual + v.sac1 + v.sacT + v.otroBruto);
  const jub = v.jubAnt + v.jub + v.otroJub, os = v.osAnt + v.os + v.otroOs;
  const deduc = r2(jub + os + v.sind + v.prepaga + v.seguro + v.domestico);
  const doceava = r2((v.minimo + v.especial + v.conyuge + v.hijos) / 12);
  const r6 = r2(v.minimo + v.especial + doceava + v.conyuge + v.hijos);
  const sujeta = rompe.sujeta ?? Math.max(0, r2(r1 - deduc - r6));
  const det = rompe.det ?? impuestoDeEscala(2026, 11, sujeta);
  const retener = rompe.retener ?? Math.min(r2(det - v.retenido), v.tope);
  const fila = (inc, detalle, ...cols) => [null, inc, detalle, ...cols];
  const ac = (inc, n, detalle, ant, act, imp572 = null) => fila(inc, `${detalle} Ac${n}`, imp572, ant, act, ant + act + (imp572 || 0), null, ant + act + (imp572 || 0));
  return [
    ['CLIENTE DE PRUEBA S.A.', null, null, null, 'C.U.I.T:XX', null, null, null, `Fecha:${v.fecha || '02/12/2026'}`],
    ['Control de Retención del Impuesto a las Ganancias', null, null, null, `Periodo:${v.periodo}`, null, null, null, `Tabla:${v.tabla || 'noviembre'} 2026`],
    [`Empleado:${legajo} - ${NOMBRES[Number(legajo)]}`, null, null, null, `Liquidacion:${v.liq}`],
    [`C.U.I.L:${cuil(Number(legajo))}`],
    ['Rubro', 'Inc', 'Detalle', 'Imp. 572', 'Anterior', 'Actual', 'Total', 'Tope', 'Determinado', 'Importes'],
    [1, 'a', 'Empresa actual'],
    ac(null, 1100, '1 Bruto', v.anterior, v.actual), ac(null, 1103, '2 Bruto Prorrateado', 0, 0), ac(null, 1101, '3 No Remunerativo', 0, 0), ac(null, 1104, '4 No Rem Prorrateado', 0, 0),
    ac(null, 1107, '8 Retribuciones no habituales', 0, 0), ac(null, 1108, '9 SAC primera cuota', 0, 0), ac(null, 1109, '10 SAC segunda cuota', 0, v.sac1),
    fila(null, 'Total', null, v.anterior, v.actual, v.anterior + v.actual, null, v.anterior + v.actual),
    fila('b', 'Liquidadas por CUIT'), fila(null, 'Total', v.otroBruto, null, null, v.otroBruto, null, v.otroBruto),
    fila('c', 'SAC TEORICO semestral', null, null, null, null, '+', v.sacT), fila(null, 'Total Rubro 1', null, null, null, null, null, null, r1),
    [2, null, 'DEDUCCIONES'],
    ac('a1', 1120, 'Jubilacion', v.jubAnt, v.jub, v.otroJub), ac('a2', 1121, 'Cuota Sindical', 0, v.sind, 0), ac('a3', 1128, 'Desc obligatorios', 0, 0), ac('b1', 1122, 'Obras Sociales', v.osAnt, v.os, v.otroOs),
    fila('c', 'Seg. Vida Ac1124 (NP)', v.seguro, 0, 0, v.seguro, 690682.85, v.seguro), fila('d', 'Sepelio Ac1125 (NP)', 0, 0, 0, 0, 913.22, 0),
    fila('f', 'Otras Ded. (Rubro 15)'), ...(v.domestico ? [fila(null, 'Serv. Domestico', v.domestico, null, null, v.domestico, v.minimo, v.domestico)] : []),
    fila('b2', 'Medicina Prepaga Ac1123 (NP)', v.prepaga - v.prepagaRecibo, 0, v.prepagaRecibo, v.prepaga, 2201566.37, v.prepaga), fila('f', '2-H. Medicos (NP)', 0, null, null, 0, 2201566.37, 0),
    fila(null, 'Total Rubro 2', null, null, null, null, null, null, deduc),
    [3, null, 'Resultado Neto (R1 - R2)', null, null, null, null, null, null, r2(r1 - deduc)], [4, null, 'Donaciones (NP)', 0, null, null, 0, 2201566.37, 0, 0],
    [6, null, 'Ded. Art. 23'], fila('a', 'Ded. Esp.', null, 1, v.especial, v.especial, null, v.especial), fila('a1', 'Deducción Ley 27743 Art 71 Inc C Punto 2', null, null, null, doceava, null, doceava),
    fila('d', 'Deducción específica', null, 0, 0, 0, null, 0), fila('b', 'Gcia. No Imp.', null, 1, v.minimo, v.minimo, null, v.minimo),
    fila(null, 'Cony.', 0, 0, 0, 0, 0, v.conyuge), fila(null, 'Hijos.', 0, 0, 0, 0, 0, v.hijos), fila(null, 'Hijos discapacitados.', 0, 0, 0, 0, 0, 0), fila(null, 'Total Rubro 6', null, null, null, r6, null, r6, r6),
    [7, 'a', 'Ganancia Neta Sujeta a Impuesto', null, null, null, null, null, null, sujeta], [8, null, 'Imp. Determinado', '(tabla)', null, null, null, null, null, det],
    [9, 'a', 'Retenciones', v.otroRet, v.retenido - v.otroRet, 0, v.retenido], fila('b', 'P. a Cta. - IDB', v.idb, null, null, v.idb), fila('c', 'Percep. - RG 3378-12', 0, null, null, 0), fila('d', 'Autoretencion RG 5683', 0, 0, 0, 0),
    fila(null, 'Total Rubro 9', 'Parametro', null, null, v.retenido, null, null, v.retenido), [10, null, 'SALDO', null, null, null, null, null, null, r2(det - v.retenido)],
    [11, null, 'A retener s/RG 2437/2008 ART 7: (Todos)', v.actual, null, 'x * 35,00% =', v.tope, null, retener],
    [],
  ];
}
export const control = (forms, name = 'control.xlsx') => ({ name, bytes: xlsx(forms.flat()) });
/** Las presentaciones del F.572 como las baja ARCA. ded: [tipo, importe por mes de enero a diciembre] */
export const xml = (leg, { nro = 1, fecha = '2026-11-05', ded = [], cargas = [], otro = null, ajuste = null, aCuenta = 0, b = false } = {}) => ({
  nombre: `${cuil(leg)}_2026_presentacion_${String(nro).padStart(3, '0')}${b ? '_b' : ''}.xml`,
  xml: `<?xml version="1.0" encoding="UTF-8"?><presentacion version="1.24"><periodo>2026</periodo><nroPresentacion>${nro}</nroPresentacion><fechaPresentacion>${fecha}</fechaPresentacion><empleado><cuit>${cuil(leg)}</cuit></empleado>`
    + (b ? `<agenteRetencion><cuit>${cuil(900)}</cuit></agenteRetencion>` : '')
    + (cargas.length ? `<cargasFamilia>${cargas.map(par => `<cargaFamilia><mesDesde>1</mesDesde><mesHasta>12</mesHasta><parentesco>${par}</parentesco><porcentajeDeduccion>100</porcentajeDeduccion></cargaFamilia>`).join('')}</cargasFamilia>` : '')
    + (otro ? `<ganLiqOtrosEmpEnt><empEnt><cuit>${cuil(901)}</cuit><ingresosAportes><ingAp mes="2"><ganBrut>${otro.bruto}</ganBrut><retGan>${otro.ret}</retGan>${otro.jub ? `<segSocANSES>${otro.jub}</segSocANSES><segSocCajas>${otro.cajas || 0}</segSocCajas>` : ''}${otro.os ? `<obraSoc>${otro.os}</obraSoc>` : ''}</ingAp></ingresosAportes></empEnt></ganLiqOtrosEmpEnt>` : '')
    + (ded.length ? `<deducciones>${ded.map(([tipo, porMes]) => `<deduccion tipo="${tipo}"><montoTotal>${porMes * 12}</montoTotal><periodos><periodo mesDesde="1" mesHasta="12" montoMensual="${porMes}"/></periodos></deduccion>`).join('')}</deducciones>` : '')
    + (ajuste ? `<ajustes><ajuste tipo="${ajuste[0]}"><montoTotal>${ajuste[1]}</montoTotal></ajuste></ajustes>` : '')
    + (aCuenta ? `<retPerPagos><retPerPago tipo="6"><montoTotal>${aCuenta}</montoTotal></retPerPago></retPerPagos>` : '')
    + '</presentacion>',
});
export function zip(presentaciones, { bajada = '2026-11-20', nombre = 'resultadosXML.zip' } = {}) {
  const CFB = XLSX.CFB || XLSX.default?.CFB, cfb = CFB.utils.cfb_new();
  for (const p of presentaciones) CFB.utils.cfb_add(cfb, p.nombre, new TextEncoder().encode(p.xml), { mt: new Date(`${bajada}T12:00:00`) });
  return [{ nombre, bytes: new Uint8Array(CFB.write(cfb, { fileType: 'zip', type: 'buffer' })) }];
}
