// controlesAutomaticos.test.js — La corrida que se hace sola al terminar la extracción (D-152)
//
// Arma en el disco una carpeta como la que deja el portero, corre el script de verdad y lee el Excel que dejó.
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/controlesAutomaticos.test.js
//
// Datos inventados: legajos 1 a 5, empresas A y B, importes redondos. El cliente es un código que está en el seed.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

globalThis.document = { addEventListener: () => {} };
globalThis.window = { matchMedia: () => ({ matches: false }), addEventListener: () => {} };
const { default: ExcelJS } = await import('exceljs');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

const csv = (lineas) => `\uFEFF${lineas.join('\r\n')}\r\n`;
const neto = (leg, mes, valor) => `${leg};${mes}-28 00:00:00;${mes}-01 00:00:00;1;1;M4T_ACUMULADO_RL;IMP_NETO;;;;${valor};S1`;
const MESES = ['2026-07', '2026-08', '2026-09', '2026-10'];
const ARCHIVOS = {
  'acumulado_largo.csv': csv([
    'legajo;fec_pago;fec_imputacion;tp_pago;tp_imput;tabla;columna;id_concepto;nombre;tipo_concepto;valor;sociedad',
    ...['1', '2', '007'].flatMap(leg => MESES.map(m => neto(leg, m, '1000.0000'))),
    neto('1', '2026-11', '1000.0000'),
    neto('2', '2026-11', '1500.2500'),     // +50 %: Variación de netos lo marca
    neto('007', '2026-11', '2000.0000'),   // lo marcan Variación de netos y Datos bancarios
  ]),
  'rl_columnas.csv': csv(['tabla;columna', 'M4T_ACUMULADO_RL;IMP_NETO']),
  'conceptos.csv': csv(['ID_CONCEPTO;NOMBRE_LARGO;N_ACUMULADO', '9000;LIQUIDO;IMP_NETO']),
  'totales.csv': csv(['ID_TOTAL;N_TOTAL', '1;Haberes', '2;Descuentos']),
  'normas.csv': csv(['ID_CONCEPTO;FEC_INICIO_VALIDEZ;FEC_FIN_VALIDEZ;SALIDA_TOTAL;ID_TOTAL', '9000;2020-01-01 00:00:00;;00;']),
  'hist_empresas.csv': csv(['ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_INICIO;FEC_FIN;ID_EMPRESA',
    '1;2020-01-01 00:00:00;2020-01-01 00:00:00;;A', '2;2020-01-01 00:00:00;2020-01-01 00:00:00;;A', '007;2020-01-01 00:00:00;2020-01-01 00:00:00;;B']),
  'fases_alta.csv': csv(['ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_BAJA', '1;2020-01-01 00:00:00;', '2;2020-01-01 00:00:00;', '007;2020-01-01 00:00:00;']),
  'formas_pago.csv': csv(['ID_FORMA_PAGO;N_FORMA_PAGO', '1;Transferencia bancaria', '2;Efectivo']),
  'datos_pago.csv': csv(['ID_EMPLEADO;ID_DATO_PAGO;FEC_INICIO;FEC_FIN;ID_BANCO;ID_FORMA_PAGO;CBU',
    '1;1;2020-01-01 00:00:00;;7;2;', '2;1;2020-01-01 00:00:00;;7;2;', '007;1;2020-01-01 00:00:00;;7;1;']),
};
const resumen = (x = {}) => JSON.stringify({ cliente: 'SPORTLINE', periodo: '202611', empresa: null, meses_acumulado: 14, tablas: [], errores: [], ...x });

const raiz = mkdtempSync(join(tmpdir(), 'controles-automaticos-'));
let nro = 0;
function carpeta(res, archivos = ARCHIVOS, nombre = '2026-11 Mensual v1') {
  const dir = join(raiz, `${++nro}`, nombre);
  mkdirSync(dir, { recursive: true });
  for (const [n, t] of Object.entries(archivos)) writeFileSync(join(dir, n), t);
  if (res) writeFileSync(join(dir, 'resumen.json'), res);
  return dir;
}
/** Cada paquete tiene su carpeta de corridas al lado, para que las pruebas no se mezclen. */
const corridasDe = (dir) => join(dir, '..', 'Corridas');
function correr(dir) {
  mkdirSync(corridasDe(dir), { recursive: true });
  return lanzar(dir, corridasDe(dir));
}
function lanzar(...args) {
  const r = spawnSync(process.execPath, ['scripts/controles-automaticos.mjs', ...args], { encoding: 'utf8' });
  return { codigo: r.status, salida: r.stdout.trim(), todo: r.stdout + r.stderr };
}
const excels = (dir) => (existsSync(corridasDe(dir)) ? readdirSync(corridasDe(dir)).filter(n => n.endsWith('.xlsx')).sort() : []);
async function leer(archivo) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(archivo);
  return Object.fromEntries(wb.worksheets.map(ws => {
    const filas = [];
    ws.eachRow({ includeEmpty: true }, r => filas.push(Array.from({ length: ws.columnCount }, (_, i) => r.getCell(i + 1).value ?? '')));
    return [ws.name, filas];
  }));
}

try {
  // ── Una corrida completa ──────────────────────────────────────────────────
  const dir = carpeta(resumen());
  const r = correr(dir);
  assert('termina bien', r.codigo === 0, r.todo);
  assert('deja el Excel en la carpeta de las corridas: cliente, mes, tipo y versión', excels(dir).join() === 'SPORTLINE 2026-11 Mensual v1.xlsx', excels(dir));
  assert('en la carpeta del paquete no toca nada', !readdirSync(dir).some(n => n.endsWith('.xlsx')));
  assert('la consola es una sola línea, la que copia el portero', /^CONTROLES: corrieron \d+ de 24, 2 en rojo y \d+ en amarillo \(2 legajos para revisar\), \d+ sin controlar\. Detalle: SPORTLINE 2026-11 Mensual v1\.xlsx$/.test(r.todo.trim()), r.todo);

  const x = await leer(join(corridasDe(dir), excels(dir)[0]));
  const res = x.Resumen;
  const de = (nombre) => res.find(f => f[0] === nombre);
  assert('el resumen dice cliente, período y todas las empresas', de('Cliente')[1] === 'Sportline' && de('Período')[1] === 'Noviembre 2026' && de('Empresas')[1] === 'todas (A, B)', res.slice(0, 6));
  assert('el resumen avisa que el cliente no tiene parámetros', /norma/.test(de('Parámetros del cliente')[1]));
  assert('están los 24 controles, corran o no', Object.values(CONTROL_REGISTRY).filter(c => c.paquete && !c.scopeMeta.soloPaqueteAxton).every(c => de(c.label)));
  assert('Variación de netos: 3 evaluados, 2 para revisar', de('Variación de netos').slice(1, 4).join() === 'Rojo,3,2', de('Variación de netos'));
  assert('Datos bancarios: 3 evaluados, 1 para revisar', de('Datos bancarios').slice(1, 4).join() === 'Rojo,3,1', de('Datos bancarios'));
  assert('el que espera el archivo del banco sale "Sin controlar" y dice qué falta, sin ceros',
    de('Acreditación bancaria')[1] === 'Sin controlar' && de('Acreditación bancaria')[2] === '' && /Archivo de acreditación/.test(de('Acreditación bancaria')[4]), de('Acreditación bancaria'));
  assert('el que no tiene sus tablas también dice cuáles', de('Contabilidad desglosada')[1] === 'Sin controlar' && /contab_desg/.test(de('Contabilidad desglosada')[4]));

  const legs = x['Legajos para revisar'].slice(1);
  assert('cada legajo marcado sale una sola vez, con la clave del cliente (007 es 7) y primero el de más controles', legs.map(f => f[0]).join() === '7,2', legs);
  assert('con su empresa, cuántos y cuáles controles', legs[0][1] === 'B' && legs[0][2] === 2 && legs[0][3] === 'Variación de netos\nDatos bancarios', legs[0]);

  const netos = x['Variación de netos'];
  const titulos = netos[1];
  assert('la hoja del control trae las columnas de la app, con la banda arriba', titulos.slice(0, 4).join() === 'Para revisar,Legajo,Neto mes anterior,Neto del mes' && netos[0][2] === 'Neto', netos.slice(0, 2));
  const dos = netos.find(f => f[1] === '2');
  assert('los importes van como número, no como texto', dos[titulos.indexOf('Neto del mes')] === 1500.25, dos);
  assert('lo marcado va arriba', netos[2][0] === 'Sí' && netos[3][0] === 'Sí');

  correr(dir);
  assert('correr de nuevo no pisa el Excel anterior', excels(dir).join() === 'SPORTLINE 2026-11 Mensual v1 (2).xlsx,SPORTLINE 2026-11 Mensual v1.xlsx', excels(dir));

  // ── La empresa del pedido ─────────────────────────────────────────────────
  const soloA = carpeta(resumen({ empresa: 'A' }));
  correr(soloA);
  const a = (await leer(join(corridasDe(soloA), excels(soloA)[0])));
  assert('con la empresa pedida, controla sólo esa', a['Legajos para revisar'].slice(1).map(f => f[0]).join() === '2', a['Legajos para revisar']);
  const ausente = carpeta(resumen({ empresa: 'Z', errores: [{ tabla: 'bancos', error: 'sin permiso' }] }));
  const rz = correr(ausente);
  const z = (await leer(join(corridasDe(ausente), excels(ausente)[0]))).Resumen.map(f => f[0]);
  assert('una empresa que no está en el paquete y un error de la extracción salen como avisos',
    z.some(t => /empresa Z, pero Z no aparece/.test(t)) && z.some(t => /La extracción informó un error.*bancos/.test(t)) && /2 avisos/.test(rz.salida), rz.salida);

  // ── Lo que se perdió en el camino, y la carpeta de otro mes (D-184) ───────
  const { 'fases_alta.csv': _fa, ...sinFases } = ARCHIVOS;
  const incompleta = carpeta(resumen({ tablas: [{ tabla: 'fases_alta', filas: 3 }] }), sinFases, '2026-10 Mensual v1');
  const ri = correr(incompleta);
  const inc = (await leer(join(corridasDe(incompleta), excels(incompleta)[0]))).Resumen;
  assert('una tabla que la extracción bajó y no está en la carpeta sale como aviso', inc.some(f => /La tabla fases_alta no llegó: la extracción bajó 3 filas/.test(f[0])), inc.map(f => f[0]));
  assert('…y los controles que la usan quedan sin controlar', ['Variación de netos', 'Datos bancarios'].every(n => { const f = inc.find(y => y[0] === n); return f[1] === 'Sin controlar' && /fases_alta no llegó/.test(f[4]); }));
  assert('la carpeta dice octubre y el paquete es de noviembre: se avisa y corre igual',
    ri.codigo === 0 && inc.some(f => /La carpeta se llama "2026-10 Mensual v1" y el paquete de adentro es de Noviembre 2026/.test(f[0])) && /, 2 avisos\. Detalle:/.test(ri.salida), ri.salida);

  // ── Un mes que todavía no se liquidó ──────────────────────────────────────
  const sinMes = carpeta(resumen({ periodo: '202612' }));
  const rm = correr(sinMes);
  const m = (await leer(join(corridasDe(sinMes), excels(sinMes)[0]))).Resumen;
  assert('un mes sin pagos no sale aprobado: dice que no hay pagos de ese mes',
    m.find(f => f[0] === 'Variación de netos')[1] === 'Sin controlar' && /no trae pagos de 2026-12/.test(m.find(f => f[0] === 'Variación de netos')[4]) && !m.some(f => f[1] === 'Verde'), rm.salida);

  // ── Los archivos del período ──────────────────────────────────────────────
  const conArchivos = carpeta(resumen());
  mkdirSync(join(conArchivos, 'planilla', 'noviembre'), { recursive: true });
  mkdirSync(join(conArchivos, 'banco'));
  for (const n of ['planilla/~$Novedades.xlsx', 'planilla/desktop.ini', 'planilla/notas.txt', 'Novedades sueltas.xlsx', 'conceptos (1).csv']) writeFileSync(join(conArchivos, n), 'x');
  // Lo que la extracción deja siempre y ningún control usa no se avisa: repetido en cada corrida, tapa lo demás.
  for (const n of ['extraccion.log', 'val_contrato.csv', 'i_acumulado.csv']) writeFileSync(join(conArchivos, n), 'x');
  const rc = correr(conArchivos);
  const c = (await leer(join(corridasDe(conArchivos), excels(conArchivos)[0]))).Resumen;
  const quedaron = c.map(f => f[0]).filter(t => /^Quedó afuera/.test(t));
  assert('el candado de Excel y lo de Windows se saltean; lo que no se usa se avisa y no frena la corrida',
    rc.codigo === 0 && quedaron.length === 5 && ['"banco"', '"noviembre"', 'conceptos (1)'].every(n => quedaron.some(t => t.includes(n))) && quedaron.some(t => /Novedades sueltas\.xlsx está suelto/.test(t)) && quedaron.some(t => /planilla\/notas\.txt/.test(t)), [rc.todo, quedaron]);
  assert('y la planilla sigue figurando como faltante', c.find(f => f[0] === CONTROL_REGISTRY.m4p_planilla_novedades.label)[1] === 'Sin controlar');

  // ── Cuándo no corre, y qué dice ───────────────────────────────────────────
  const noCorre = (desc, args, patron) => {
    const n = args.length ? correr(...args) : lanzar();
    const dejo = args.length ? excels(args[0]) : [];
    assert(desc, n.codigo === 1 && /^CONTROLES no corrieron: [^\n]*$/.test(n.salida) && patron.test(n.salida) && !dejo.length, [n.todo, dejo]);
  };
  noCorre('un cliente que no está en la configuración no corre (D-111)', [carpeta(resumen({ cliente: 'BANFIELD' }))], /"BANFIELD" no está en la configuración/);
  noCorre('un nombre parecido no alcanza: correría con los parámetros de otro', [carpeta(resumen({ cliente: 'SPORTLINE SA' }))], /se parece a SPORTLINE sin ser igual/);
  noCorre('sin resumen.json no se sabe de quién es', [carpeta(null)], /resumen\.json/);
  noCorre('sin período no corre', [carpeta(resumen({ periodo: '' }))], /de qué mes/);
  noCorre('un mes que no existe no corre', [carpeta(resumen({ periodo: '202613' }))], /de qué mes/);
  noCorre('un nombre de cliente vacío no se compara con todos', [carpeta(resumen({ cliente: '---' }))], /de qué cliente/);
  noCorre('un nombre con saltos de línea sale en una sola', [carpeta(resumen({ cliente: 'BANFIELD\nOTRA' }))], /BANFIELD OTRA/);
  noCorre('sin carpetas lo dice', [], /van dos carpetas/);
  const sinDestino = lanzar(dir, join(raiz, 'no-existe'));
  assert('si la carpeta de las corridas no existe, lo dice y no la inventa', sinDestino.codigo === 1 && /no existe la carpeta de las corridas/.test(sinDestino.salida) && !existsSync(join(raiz, 'no-existe')), sinDestino.todo);
} finally {
  rmSync(raiz, { recursive: true, force: true });
}

console.log(`\n${ok} pasaron, ${fail} fallaron`);
if (fail > 0) process.exit(1);
