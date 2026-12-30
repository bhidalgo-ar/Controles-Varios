// legajosPorControl.spec.js — La lista por legajo: cada uno una sola vez, y en qué controles salió (D-135 y D-235). La corrida se arma con dos controles reales sobre los mismos legajos.
import { test, expect } from '@playwright/test';
import { abrirCorrida } from './helpers/resultados.js';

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
  await abrirCorrida(page, await guardarCorrida(page));
  await page.locator('[data-por="legajo"]').click();
  await expect(page.locator('.tablero__legajos')).toBeVisible();
});

test('se ven todos, primero los que salen en más de un control, y se pueden dejar sólo ésos', async ({ page }) => {
  const filas = page.locator('.tablero__legajos li');
  await expect(filas).toHaveCount(4);
  await expect(filas.nth(0).locator('[data-del-legajo]')).toHaveText(['Brutos', 'GS Pers']);
  await expect(filas.nth(3).locator('[data-del-legajo]')).toHaveCount(1);
  await page.getByRole('button', { name: 'En más de un control 2' }).click();
  await expect(filas).toHaveCount(2);
});

test('tocar un control abre ese control con el legajo ya buscado, y al volver sigue la lista por legajo', async ({ page }) => {
  const fila = page.locator('.tablero__legajos li', { hasText: '106' });
  await fila.locator('[data-abrir="gs_pers"]').click();
  await expect(page.locator('.tablero__cab h2')).toContainText('GS Pers');
  await expect(page.locator('.tablero__tabla .casos__num')).toHaveText([/106$/]);
  await expect(page.locator('.tablero__tabla [data-abre]')).toHaveAttribute('aria-expanded', 'true');

  // Respondido ahí, la lista lo da por hecho en ese control y no en el otro.
  await page.locator('.tablero__resp').getByRole('button', { name: 'Está bien' }).click();
  await page.locator('[data-k="volver"]').click();
  await expect(fila.locator('.tablero__hecho')).toHaveText([/^GS Pers/]);
});
