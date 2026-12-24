// tabuladoDeOtroMes.spec.js — El Tabulado que dice ser de otro mes, o de otra empresa.
//
// El período de la corrida arranca en el mes actual y el archivo se elige por el
// nombre: con el del mes pasado la corrida salía igual y quedaba guardada donde no
// va, sin una palabra (LEC-9). Se avisa junto al archivo, se puede corregir el
// período ahí nomás, y si se ejecuta igual el aviso queda con la corrida.
//
// Datos inventados: legajos '1'/'2', Sanguinetti/Falcioni.

import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';

const RELLENO = ['CUIL', 'PUESTO', 'ID_CENTRO_COSTO', 'CENTRO_COSTO'];
const tr = (tag, celdas) => `<tr>${celdas.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
const tabulado = empresa => Buffer.from(
  `<html><body><span>EA: ${empresa} | Liquidacion: Todas | Periodo: 03/2025 - 03/2025 | Tipo: Mensual |</span><table>`
  + tr('th', ['Legajo', 'Apellido y Nombre', ...RELLENO, '1003-SUELDO', '1017-A_CTA_FUT_AUMEN'])
  + tr('td', ['1', 'SANGUINETTI JAVIER', '', '', '10', 'Administracion', '1.000,00', '100,00'])
  + tr('td', ['2', 'FALCIONI JULIO CESAR', '', '', '10', 'Administracion', '2.000,00', '200,00'])
  + '</table></body></html>');

async function abrirPaso2(page, control) {
  await page.goto('/');
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', 'Banfield');
  // El código decide qué controles se ofrecen: el de Marval trae los de siempre.
  await page.locator('details', { has: page.locator('#js-client-code') }).locator('summary').click();
  await page.fill('#js-client-code', 'MARVAL');
  await page.click('#js-confirm-create');
  const fila = page.locator('.home-table__row', { hasText: 'Banfield' });
  await fila.locator('.js-menu-btn').click();
  await fila.locator('.js-run-btn').click();
  await page.locator(`#js-control-rows [data-ctrl="${control}"]`).click();
  await page.getByRole('button', { name: /Siguiente/ }).first().click();
}

async function subirTabulado(page, empresa) {
  await page.locator('#js-tab-upload input[type=file]').setInputFiles({ name: 'Tabulado.xls', mimeType: 'application/vnd.ms-excel', buffer: tabulado(empresa) });
  await page.locator('#js-tab-upload #js-mapping-form button[type=submit]').click();
}

test('avisa junto al archivo que es de otro mes, y también en el Paso 3 hasta que se corrige', async ({ page }) => {
  await abrirPaso2(page, 'brutos');
  await subirTabulado(page, 'Banfield S.A.');

  const aviso = page.locator('[data-tab-origin]');
  await expect(aviso).toHaveCount(1);
  await expect(aviso).toContainText('Marzo 2025');
  await expect(aviso).toBeVisible();

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['LEGAJO', 'SAL_BASE', 'A_CTA_FUT_AUMEN'], ['1', 1000, 100], ['2', 2000, 'S/D']]), 'Hoja1');
  const slot = page.locator('.dropzone--empty input[type=file]').first();
  await slot.setInputFiles({ name: 'Reporte de Brutos.xlsx', mimeType: 'application/octet-stream', buffer: XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) });
  await page.locator('#js-mapping-form button[type=submit]').click();
  // El importe que no se puede leer también se dice en el casillero, con la celda escrita como vino.
  await expect(page.locator('.dropzone--loaded', { hasText: 'Reporte de Brutos.xlsx' })).toBeVisible();
  await expect(page.getByText(/no se puede leer/).first()).toContainText('S/D');

  // Paso 3: el aviso sigue al lado del período, y corrigiéndolo se va.
  await page.getByRole('button', { name: /Siguiente/ }).first().click();
  await expect(page.locator('#js-execute-btn')).toBeVisible();
  await expect(aviso).toHaveCount(1);
  const periodo = page.locator('#js-period-select');
  const elegido = await periodo.inputValue();
  if (await periodo.locator('option[value="2025-03"]').count()) {
    await periodo.selectOption('2025-03');
    await expect(aviso).toHaveCount(0);
    await periodo.selectOption(elegido);
    await expect(aviso).toHaveCount(1);
  }

  // Si se ejecuta igual, queda con la corrida.
  await page.click('#js-execute-btn');
  await page.getByRole('button', { name: /Ver resultados/ }).first().click();
  await expect(page.locator('[data-tab-origin]')).toContainText('el archivo es de Marzo 2025');
});

test('avisa que la empresa del archivo no es la del cliente', async ({ page }) => {
  await abrirPaso2(page, 'brutos');
  await subirTabulado(page, 'Taladro del Sur S.A.');
  await expect(page.locator('[data-tab-origin]')).toHaveCount(2);
  await expect(page.locator('[data-tab-origin]').nth(1)).toContainText('«Taladro del Sur S.A.» y estás en Banfield');
});
