// membrete.test.js — El logo y la línea arriba de un Excel: nada de lo que ya estaba cambia (D-216)
// Corre con: node --input-type=module < tests/membrete.test.js

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ExcelJS = (await import('exceljs')).default;
const { correrReferencias, ponerMembrete, fijarClienteDelExcel, lineaDelMembrete } = await import('./js/exports/membrete.js');

let ok = 0;
const caso = (nombre, fn) => Promise.resolve(fn()).then(() => { ok++; console.log(`✓ ${nombre}`); });

await caso('una fórmula se corre entera, también con $ y con rangos', () => {
  assert.equal(correrReferencias('SUM(B2:B10)', 2), 'SUM(B4:B12)');
  assert.equal(correrReferencias('$C$3-D4', 2), '$C$5-D6');
  assert.equal(correrReferencias('G5+G12+AA7', 2), 'G7+G14+AA9');
});

await caso('lo que no es una fila de esta hoja queda igual', () => {
  assert.equal(correrReferencias('LOG10(B2)', 2), 'LOG10(B4)');
  assert.equal(correrReferencias('IF(B2>0,"A1","")', 2), 'IF(B4>0,"A1","")');
  assert.equal(correrReferencias("'Hoja 2'!B2+B2", 2), "'Hoja 2'!B2+B4");
});

await caso('la línea dice control, cliente y mes, y no deja separadores sueltos', () => {
  fijarClienteDelExcel('Cliente Demo A');
  assert.equal(lineaDelMembrete({ control: 'Brutos', period: '2026-11' }), 'Brutos · Cliente Demo A · Noviembre 2026');
  fijarClienteDelExcel(null);
  assert.equal(lineaDelMembrete({ control: 'Brutos', period: '' }), 'Brutos');
});

const armar = () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Datos');
  ws.columns = [{ width: 12 }, { width: 18 }, { width: 18 }];
  ws.addRow(['Legajo', 'Tabulado', 'Reporte']).font = { bold: true };
  ws.addRow(['1', 100.5, 90]);
  ws.addRow(['2', 200, 200]);
  const total = ws.addRow(['TOTAL', { formula: 'SUM(B2:B3)', result: 300.5 }, { formula: 'SUM(C2:C3)', result: 290 }]);
  total.getCell(2).numFmt = '#,##0.00';
  for (const c of ['A6', 'B6', 'C6']) ws.getCell(c).border = { bottom: { style: 'thin' } };
  ws.mergeCells('A6:C6');
  ws.getCell('C6').border = { bottom: { style: 'thin' } };
  ws.getCell('A6').value = 'Nota al pie';
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 3 } };
  wb.addWorksheet('Otra').addRow(['queda igual']);
  return wb;
};
const releer = async (wb) => { const x = new ExcelJS.Workbook(); await x.xlsx.load(await wb.xlsx.writeBuffer()); return x; };

const png = readFileSync('assets/marca/logo-excel.png');
await caso('con el logo: dos filas arriba y todo lo demás corrido, guardado y vuelto a abrir', async () => {
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => png });
  fijarClienteDelExcel('Cliente Demo A');
  const wb = armar();
  await ponerMembrete(wb, { control: 'Brutos', period: '2026-11' });
  const leido = await releer(wb);
  const ws = leido.worksheets[0];
  assert.equal(ws.getImages().length, 1);
  assert.equal(ws.getCell('A2').value, 'Brutos · Cliente Demo A · Noviembre 2026');
  assert.deepEqual(['A3', 'B3', 'C3'].map(c => ws.getCell(c).value), ['Legajo', 'Tabulado', 'Reporte']);
  assert.equal(ws.getCell('A3').font.bold, true);
  assert.equal(ws.getCell('B4').value, 100.5);
  assert.equal(ws.getCell('B6').value.formula, 'SUM(B4:B5)');
  assert.equal(ws.getCell('B6').value.result, 300.5);
  assert.equal(ws.getCell('B6').numFmt, '#,##0.00');
  assert.equal(ws.getCell('A8').value, 'Nota al pie');
  assert.equal(ws.getCell('C8').master.address, 'A8');
  assert.equal(ws.getCell('C8').border?.bottom?.style, 'thin');   // la celda tapada también conserva su borde
  assert.equal(ws.getCell('B6').isMerged, false);
  assert.equal(ws.views[0].ySplit, 3);
  assert.equal(ws.autoFilter, 'A3:C3');
  assert.equal(ws.getColumn(2).width, 18);
  assert.equal(leido.worksheets[1].getCell('A1').value, 'queda igual');
});

console.log(`${ok} ok, 0 falla(s)`);
