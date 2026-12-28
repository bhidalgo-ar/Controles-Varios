// legajosPorControl.spec.js — Con varios controles: agrupados por estado, y cada legajo una sola vez con
// un cuadradito por control (D-135). La corrida se arma con dos controles reales sobre los mismos legajos.
import { test, expect } from '@playwright/test';
import { abrirEnElResumen } from './helpers/solapaResumen.js';

const guardarCorrida = (page) => page.evaluate(async () => {
  const db = await import('/js/db.js');
  const { runBrutos } = await import('/js/controls/brutos.js');
  const { runGsPers } = await import('/js/controls/gsPers.js');
  await db.createClient('Club Atlético Banfield', '', { code: 'BANFIELD' });
  const nombres = ['SANGUINETTI JAVIER', 'ALBELLA GUSTAVO', 'FALCIONI JULIO CESAR', 'SILVA SANTIAGO', 'LUCCHETTI CRISTIAN', 'ERVITI WALTER'];
  // El Tabulado escribe el legajo con ceros adelante y el Reporte no: es el mismo empleado en los dos controles.
  const tab = [], rep = [];
  for (let i = 1; i <= 60; i++) {
    tab.push({ L: `00${100 + i}`, N: nombres[i % 6], S: 900000 + i * 1000, G: 5000 });
    rep.push({ L: String(100 + i), S: 900000 + i * 1000 + ([5, 6, 7].includes(i) ? 777 : 0), G: 5000 + ([6, 7, 9].includes(i) ? 300 : 0) });
  }
  const base = { empleadoColumn: 'L', apellidoNombreColumn: 'N' };
  const id = await db.createControlRun('BANFIELD', '2026-11', ['brutos', 'gs_pers']);
  await db.saveControlRunResults(id, 'brutos', runBrutos(rep, tab, { brutos: { legajoColumn: 'L', salBaseColumn: 'S' }, tab: { ...base, tabSalBaseColumn: 'S' } }));
  await db.saveControlRunResults(id, 'gs_pers', runGsPers(rep, tab, { gs_pers: { legajoColumn: 'L', gtosPersonalesColumn: 'G' }, tab: { ...base, tabGtosPersonalesColumn: 'G' } }));
  return `/#/control-results/${id}`;
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorrida(page));
  await expect(page.locator('.legxctrl')).toBeVisible();
});

test('de entrada se ven los que salen en más de un control, y "Todos" suma el resto', async ({ page }) => {
  const filas = page.locator('.legxctrl__tabla tbody tr');
  await expect(filas).toHaveCount(2);
  await expect(filas.nth(0).locator('.legxctrl__n')).toHaveText('2');
  await expect(filas.nth(0).locator('.legxctrl__c--si')).toHaveCount(2);
  await page.getByRole('button', { name: 'Todos 4' }).click();
  await expect(filas).toHaveCount(4);
  await expect(filas.nth(3).locator('.legxctrl__c--si')).toHaveCount(1);
});

test('tocar un legajo abre el panel con lo que marcó cada control, y de ahí se va al Detalle', async ({ page }) => {
  await page.locator('[data-legajo="106"]').click();
  const panel = page.locator('.leg-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('2 de 2 controles con diferencia');
  await expect(panel).toContainText('Lo comparten otros 2');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  await page.locator('[data-legajo="106"]').click();
  await panel.locator('[data-ir="gs_pers"]').click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('#js-tab-detalle')).toBeVisible();
  await expect(page.locator('[data-control-id="gs_pers"] .table-search__input')).toHaveValue('106');
});
