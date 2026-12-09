// paqueteBanfield.js — Un paquete Meta4 inventado (legajos 1 a 5, empresas A y B, importes redondos)
// para los e2e de la pantalla #/paquete-meta4. Es el mismo de tests/meta4PaqueteControl.test.js,
// sin la tabla de pagos (no hace falta para lo que miran estos tests). Nada es de un cliente real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ENC_ACUM = 'legajo;fec_pago;fec_imputacion;tp_pago;tp_imput;tabla;columna;id_concepto;nombre;tipo_concepto;valor;sociedad';
const acum = (leg, pago, imput, col, valor) => `${leg};${pago} 00:00:00;${imput} 00:00:00;1;1;M4T_ACUMULADO_RL;${col};;;;${valor};S1`;
const csv = (lineas) => '﻿' + lineas.join('\r\n') + '\r\n';

const ARCHIVOS = {
  'acumulado_largo.csv': csv([
    ENC_ACUM,
    // 1: dos pagas en noviembre, que se SUMAN (600 + 500 = 1100 contra 1000: +10 %).
    // Historia de julio a septiembre: el 01 mira la habitualidad de 3 meses
    // antes del mes anterior, así que el paquete tiene que traer 5 meses.
    acum('1', '2026-07-28', '2026-07-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-08-28', '2026-08-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-09-28', '2026-09-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-10-28', '2026-10-01', 'IMP_NETO', '1000.0000'),
    acum('1', '2026-11-15', '2026-11-01', 'IMP_NETO', '600.0000'),
    acum('1', '2026-11-28', '2026-11-01', 'IMP_NETO', '500.0000'),
    acum('1', '2026-11-28', '2026-11-01', 'CANT_VACP', '14.000'),
    acum('1', '2026-11-28', '2026-11-01', 'CANT_VACD', '-14.000'),
    // 2: 1000 del mes más 300 imputados a octubre (retroactivo): +30 %, sin el
    // retro queda en 0 %.
    acum('2', '2026-10-28', '2026-10-01', 'IMP_NETO', '1000.0000'),
    acum('2', '2026-11-28', '2026-11-01', 'IMP_NETO', '1000.0000'),
    acum('2', '2026-11-28', '2026-10-01', 'IMP_NETO', '300.0000'),
    acum('2', '2026-11-28', '2026-11-01', 'CANT_VACP', '10.000'),
    // 3: alta del mes.
    acum('3', '2026-11-28', '2026-11-01', 'IMP_NETO', '800.0000'),
    // 4: baja el 31/10, la final se paga el 05/11 con la fila de la empresa ya cerrada.
    acum('4', '2026-10-28', '2026-10-01', 'IMP_NETO', '1000.0000'),
    acum('4', '2026-11-05', '2026-10-01', 'IMP_NETO', '200.0000'),
    // 5: de la empresa B: con el corte por A no tiene que aparecer.
    acum('5', '2026-10-28', '2026-10-01', 'IMP_NETO', '5000.0000'),
    acum('5', '2026-11-28', '2026-11-01', 'IMP_NETO', '5000.0000'),
    // Fila del acumulado por concepto (sin columna): se ignora.
    '1;2026-11-28 00:00:00;2026-11-01 00:00:00;1;1;M4T_ACUMULADO_RC;;9000;LIQUIDO;;99999.0000;S1',
  ]),
  'rl_columnas.csv': csv(['tabla;columna', ...['IMP_NETO', 'CANT_VACP', 'CANT_VACD', 'IMP_SUELDO', 'IMP_PREMIO', 'IMP_ANTIC', 'IMP_DTOANT']
    .map(c => `M4T_ACUMULADO_RL;${c}`)]),
  'conceptos.csv': csv(['ID_CONCEPTO;NOMBRE_LARGO;N_ACUMULADO', '9000;LIQUIDO;IMP_NETO', '3550;DIAS VACACIONES;CANT_VACP',
    '450;DTO VACACIONES;CANT_VACD', '1000;SUELDO BASICO;IMP_SUELDO', '1500;PREMIO;IMP_PREMIO', '1900;ANTICIPO DE HABERES;IMP_ANTIC',
    '8900;DTO ANTICIPO HABERES;IMP_DTOANT']),
  // Total 1 = Haberes, 2 = Descuentos. El bitmap SALIDA_TOTAL dice a qué total suma cada concepto.
  'totales.csv': csv(['ID_TOTAL;N_TOTAL', '1;Haberes', '2;Descuentos']),
  'normas.csv': csv(['ID_CONCEPTO;FEC_INICIO_VALIDEZ;FEC_FIN_VALIDEZ;SALIDA_TOTAL;ID_TOTAL',
    '1000;2020-01-01 00:00:00;;10;1', '1500;2020-01-01 00:00:00;;10;', '1900;2020-01-01 00:00:00;;10;', '8900;2020-01-01 00:00:00;;01;']),
  'hist_empresas.csv': csv([
    'ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_INICIO;FEC_FIN;ID_EMPRESA',
    '1;2020-01-01 00:00:00;2020-01-01 00:00:00;;A',
    '2;2020-01-01 00:00:00;2020-01-01 00:00:00;;A',
    '3;2026-11-03 00:00:00;2026-11-03 00:00:00;;A',
    '4;2020-01-01 00:00:00;2020-01-01 00:00:00;2026-10-31 00:00:00;A',
    '5;2020-01-01 00:00:00;2020-01-01 00:00:00;;B',
  ]),
  'fases_alta.csv': csv([
    'ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_BAJA',
    '1;2020-01-01 00:00:00;', '2;2020-01-01 00:00:00;', '3;2026-11-03 00:00:00;',
    '4;2020-01-01 00:00:00;2026-10-31 00:00:00', '5;2020-01-01 00:00:00;',
  ]),
  'formas_pago.csv': csv(['ID_FORMA_PAGO;N_FORMA_PAGO', '1;Transferencia bancaria', '2;Efectivo']),
  'resumen.json': '{"cliente":"BANFIELD","periodo":"202611","empresa":"A","meses_acumulado":2,"tablas":[],"errores":[]}',
};

/**
 * Escribe el paquete en una carpeta temporal con el nombre que le pone el portero y devuelve su ruta:
 * el selector de carpeta de la pantalla (`webkitdirectory`) sólo acepta una carpeta, no una lista de archivos.
 * `sin` saca archivos del paquete; `mas` suma o pisa archivos (nombre → texto).
 */
export function carpetaPaquete({ sin = [], mas = {} } = {}) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'paquete-e2e-'));
  const carpeta = path.join(raiz, 'BANFIELD 2026-11 Mensual v1');
  fs.mkdirSync(carpeta);
  for (const [name, text] of Object.entries({ ...ARCHIVOS, ...mas })) {
    if (!sin.includes(name)) fs.writeFileSync(path.join(carpeta, name), text, 'utf8');
  }
  return carpeta;
}
