// controles-automaticos.mjs — Corre los controles del paquete de Meta4 apenas termina la extracción (D-152)
//
//   node scripts/controles-automaticos.mjs "<carpeta del paquete>"
//
// Corre lo mismo que la pantalla "Paquete Meta4", con los mismos controles, la configuración publicada
// (`hya-controles-config.seed.json`) y el mismo freno de cliente (D-111), y deja un Excel adentro de esa
// carpeta. Si ya hay uno, deja otro numerado. El Excel lleva legajos e importes.
//
// La última línea que imprime empieza con "CONTROLES" y sólo tiene conteos: es la que copia el portero en
// el pedido de monday. Un control que espera un archivo (el del banco, la planilla del cliente, el ZIP de
// ARCA) sale "Sin controlar", con lo que le falta: se completa en la app.

import { existsSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirPaquete, Aviso } from './abrirPaquete.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');

process.on('uncaughtException', (err) => {
  // Un error que no es un `Aviso` puede traer un legajo en el texto, y esta línea va a monday.
  const motivo = err instanceof Aviso ? err.message
    : err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES' ? 'no se pudo escribir en la carpeta del paquete'
    : 'el programa falló con este paquete: abrilo en la app';
  console.log(`CONTROLES no corrieron: ${motivo}.`);
  process.exit(1);
});

const ruta = process.argv[2] && resolve(process.argv[2]);
if (!ruta || process.argv.length > 3) throw new Aviso('falta la carpeta del paquete, o sobra algo: node scripts/controles-automaticos.mjs "<carpeta del paquete>"');
if (!existsSync(ruta) || !statSync(ruta).isDirectory()) throw new Aviso('no existe la carpeta del paquete');

const { de, carga, archivos, cliente, client, parametros, period, pedidas, armar } = await abrirPaquete(RAIZ, ruta);
if (!client) throw new Aviso(`"${cliente}" no está en la configuración de la app`);

const { CONTROL_REGISTRY } = await de('controls/registry.js');
const { filterControlsForClient } = await de('controls/scope.js');
const { semaforoTierOf } = await de('controls/semaforo.js');
const { resolveClientTolerance, stampTolerance, summarizeWithTolerance } = await de('controls/tolerance.js');
const { evaluarNecesidades } = await de('controls/meta4Paquete.js');
const { EXCEL_AUTOMATICO } = await de('parsers/meta4PaqueteParser.js');
const { TIER_LABEL } = await de('ui/runExport.js');
const { toNum } = await de('utils/currency.js');
const { periodToLabel } = await de('utils/dates.js');

// ── Correr ──────────────────────────────────────────────────────────────────

let { paquete, mapping } = armar(pedidas);
// Igual que la pantalla: una empresa del pedido que no está en la historia de empresas no se usa para
// filtrar; si no queda ninguna, se controlan todas juntas.
const empresas = pedidas.filter(e => paquete.empresasDeLaBase.includes(e));
if (empresas.length < pedidas.length) ({ paquete, mapping } = armar(empresas));

const avisos = [
  ...(carga.resumen.errores || []).map(e => `La extracción informó un error: ${typeof e === 'string' ? e : JSON.stringify(e)}`),
  ...(empresas.length < pedidas.length ? [`La extracción se pidió para la empresa ${pedidas.join(', ')}, pero ${pedidas.filter(e => !empresas.includes(e)).join(', ')} no aparece en la historia de empresas del paquete.${empresas.length ? '' : ' Se controlaron todas las empresas juntas.'}`] : []),
  ...carga.errores,
  ...(paquete.parametros?.avisos || []),
];

const tolerancia = resolveClientTolerance(client);
const corridas = filterControlsForClient(Object.values(CONTROL_REGISTRY).filter(c => c.paquete), client).map((ctrl) => {
  const { estado, motivos } = evaluarNecesidades(ctrl.id, carga, paquete, period, archivos);
  let res;
  if (estado !== 'listo' && estado !== 'listo_con_menos') res = { error: `Sin controlar: ${motivos.join('; ')}.` };
  else {
    try { res = ctrl.run([], [], mapping); }
    catch { res = { error: 'No se pudo ejecutar: algo del paquete o de la configuración hizo fallar el cálculo, así que no se comparó nada. Abrilo en la app; si sigue pasando, avisá.' }; }
  }
  stampTolerance(res, tolerancia);
  const resumen = summarizeWithTolerance(ctrl, res);
  return { ctrl, res, resumen, tier: semaforoTierOf(resumen) };
});

// ── El Excel ────────────────────────────────────────────────────────────────

const { default: ExcelJS } = await import('exceljs');
const wb = new ExcelJS.Workbook();
const FUENTE = { name: 'Calibri', size: 10 };
const ROJO = { argb: 'FFCC0000' };
const COLOR = { error: ROJO, warn: { argb: 'FF9C5700' } };

function hoja(nombre, anchos) {
  // Excel no acepta estos caracteres en el nombre de una hoja, ni más de 31.
  const limpio = nombre.replace(/[[\]:*?/\\]/g, '').slice(0, 31).trim();
  let final = limpio;
  for (let n = 2; wb.worksheets.some(w => w.name.toLowerCase() === final.toLowerCase()); n++) final = `${limpio.slice(0, 28)} ${n}`;
  const ws = wb.addWorksheet(final);
  ws.columns = anchos.map(width => ({ width }));
  return ws;
}
function fila(ws, valores, { negrita = false } = {}) {
  const r = ws.addRow(valores);
  r.eachCell((c) => { c.font = { ...FUENTE, bold: negrita }; c.alignment = { vertical: 'top', wrapText: true }; });
  return r;
}
function encabezado(ws, titulos) {
  const r = fila(ws, titulos, { negrita: true });
  r.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' } }; });
  ws.views = [{ state: 'frozen', ySplit: r.number }];
  ws.autoFilter = { from: { row: r.number, column: 1 }, to: { row: r.number, column: titulos.length } };
}

const deLaBase = paquete.empresasDeLaBase;
const resumenWs = hoja('Resumen', [48, 14, 12, 13, 70, 80]);
for (const par of [
  ['Cliente', client.name],
  ['Período', periodToLabel(period)],
  ['Paquete', basename(ruta)],
  ['Empresas', empresas.length ? empresas.join(', ') : deLaBase.length > 1 ? `todas (${deLaBase.join(', ')})` : deLaBase.join(', ')],
  ['Parámetros del cliente', parametros ? 'los publicados en la configuración' : 'ninguno cargado: todo se mide con la norma'],
  ['Corrido', new Date().toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' })],
]) {
  const r = fila(resumenWs, par);
  r.getCell(1).font = { ...FUENTE, bold: true };
  r.getCell(2).alignment = { vertical: 'top', wrapText: false };
}
fila(resumenWs, ['Corrida automática: es un borrador. Todo lo marcado sale a revisar y lo decide el analista. Contiene datos personales: tratalo como información confidencial.']).getCell(1).alignment = { wrapText: false };
resumenWs.addRow([]);
encabezado(resumenWs, ['Control', 'Estado', 'Evaluados', 'Para revisar', 'Qué dio', 'Con qué tener cuidado']);
for (const { ctrl, resumen, tier } of corridas) {
  const r = fila(resumenWs, [
    ctrl.label, TIER_LABEL[tier] || tier, resumen.unitsTotal ?? null, resumen.unitsWithDiff ?? null, resumen.headline || '',
    (resumen.insights || []).filter(x => x.type === 'warning').map(x => x.label).join('\n'),
  ]);
  if (COLOR[tier]) r.getCell(2).font = { ...FUENTE, bold: true, color: COLOR[tier] };
  if (resumen.unitsWithDiff > 0) r.getCell(4).font = { ...FUENTE, bold: true };
}
resumenWs.addRow([]);
fila(resumenWs, [avisos.length ? `Avisos de la corrida (${avisos.length})` : 'Sin avisos de la corrida'], { negrita: true });
for (const a of avisos) fila(resumenWs, [a]).getCell(1).alignment = { wrapText: false };

// Cada legajo una sola vez, con todos los controles que lo marcaron.
const porLegajo = new Map();
for (const { ctrl, res } of corridas) {
  const marcar = (leg, obs) => {
    const k = String(leg);
    if (!porLegajo.has(k)) porLegajo.set(k, { legajo: leg, controles: new Map() });
    const controles = porLegajo.get(k).controles;
    if (!controles.has(ctrl.label)) controles.set(ctrl.label, new Set());
    if (obs) controles.get(ctrl.label).add(obs);
  };
  for (const f of res.filas || []) if (f.alerta && f.legajo) marcar(f.legajo, f.obs);
  // Lo que el control marcó y no salió en una fila también cuenta.
  for (const leg of res.legajosAlerta || []) marcar(leg);
}
const legajos = [...porLegajo.values()].sort((a, b) => b.controles.size - a.controles.size
  || String(a.legajo).localeCompare(String(b.legajo), 'es', { numeric: true }));
const legajosWs = hoja('Legajos para revisar', [14, 12, 12, 40, 100]);
encabezado(legajosWs, ['Legajo', 'Empresa', 'Controles', 'Cuáles', 'Qué marcó cada uno']);
for (const { legajo, controles } of legajos) {
  fila(legajosWs, [legajo, paquete.empresaDe(legajo, period) ?? '', controles.size, [...controles.keys()].join('\n'),
    [...controles].map(([c, obs]) => `${c}: ${[...obs].join('; ') || 'para revisar'}`).join('\n')]);
}
if (!legajos.length) fila(legajosWs, ['Ningún legajo marcado.']).getCell(1).alignment = { wrapText: false };

// El detalle: las mismas columnas que la planilla y el CSV de la app, con lo marcado arriba.
for (const { ctrl, res } of corridas) {
  if (!res.filas?.length) continue;
  const columnas = ctrl.columnas(res);
  const ws = hoja(ctrl.label, [13, ...columnas.map(c => (c.key === 'obs' ? 70 : c.num ? 16 : 20))]);
  // Arriba del título, la banda que agrupa las columnas en la planilla de la app ("Jubilación": Retenido, Esperado…).
  fila(ws, ['', ...columnas.map((c, i) => (c.band === columnas[i - 1]?.band ? '' : c.band || ''))], { negrita: true });
  encabezado(ws, ['Para revisar', ...columnas.map(c => c.label)]);
  const orden = f => (f.alerta ? 0 : f.aviso ? 1 : 2);
  for (const f of [...res.filas].sort((a, b) => orden(a) - orden(b))) {
    const r = fila(ws, [f.alerta ? 'Sí' : f.aviso ? 'Aviso' : 'No', ...columnas.map(c => (c.num ? toNum(c.csv(f)) ?? c.csv(f) : c.csv(f)))]);
    columnas.forEach((c, i) => { if (c.num) r.getCell(i + 2).numFmt = '#,##0.00'; });
    if (f.alerta) r.getCell(1).font = { ...FUENTE, bold: true, color: ROJO };
  }
}

// Con qué criterio miró cada control: va aparte para que el resumen se lea de un vistazo.
const criteriosWs = hoja('Criterios de cada control', [48, 140]);
encabezado(criteriosWs, ['Control', 'Cómo lo miró']);
for (const { ctrl, resumen } of corridas) {
  for (const x of resumen.insights || []) if (x.type !== 'warning') fila(criteriosWs, [ctrl.label, x.label]);
}

const base = `${EXCEL_AUTOMATICO}${client.code}_${period}`;
let nombre = `${base}.xlsx`;
for (let n = 2; existsSync(join(ruta, nombre)); n++) nombre = `${base} (${n}).xlsx`;
await wb.xlsx.writeFile(join(ruta, nombre));

const cuenta = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const sinControlar = corridas.filter(c => c.tier === 'unchecked').length;
const conAlgo = corridas.filter(c => c.resumen.unitsWithDiff > 0).length;
console.log(`CONTROLES: corrieron ${corridas.length - sinControlar} de ${corridas.length}, ${conAlgo} con algo para revisar`
  + ` (${cuenta(legajos.length, 'legajo', 'legajos')}), ${sinControlar} sin controlar${avisos.length ? `, ${cuenta(avisos.length, 'aviso', 'avisos')}` : ''}. Detalle: ${nombre}`);
