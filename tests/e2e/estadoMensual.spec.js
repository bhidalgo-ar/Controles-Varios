// estadoMensual.spec.js — El año de un cliente en una grilla (D-166). Datos inventados.

import { test, expect } from '@playwright/test';

/** Un año de Brutos: marzo cierra, julio con diferencias, agosto sin poder correr, noviembre sólo en borrador; y uno de 2025. */
async function abrir(page) {
  await page.goto('/');
  await expect(page.locator('#js-app-root')).not.toBeEmpty();
  const { id, julio } = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const { runBrutos } = await import('/js/controls/brutos.js');
    await db.createClient('Banfield', '', { code: 'MARVAL', sourceSystem: 'meta4' });
    const mapa = { brutos: { legajoColumn: 'L', salBaseColumn: 'S', aCuFutAumenColumn: 'A' }, tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S', tabACuFutAumenColumn: 'A' } };
    const tab = [{ L: '1', N: 'SANGUINETTI JAVIER', S: 1000, A: 0 }, { L: '2', N: 'ALBELLA GUSTAVO', S: 2000, A: 0 }];
    const corrida = (dif) => runBrutos([{ L: '1', S: 1000 + dif, A: 0 }, { L: '2', S: 2000, A: 0 }], tab, mapa);
    const guardar = async (mes, res, definitivo = true) => {
      const run = await db.createControlRun('MARVAL', mes, ['brutos']);
      await db.saveControlRunResults(run, 'brutos', res);
      if (definitivo) await db.updateControlRun(run, { isDefinitive: true });
      return run;
    };
    await guardar('2025-12', corrida(0));
    await guardar('2026-03', corrida(0));
    const julio = await guardar('2026-07', corrida(500));
    await guardar('2026-08', { roto: true, error: 'Se cortó' });
    await guardar('2026-11', corrida(500), false);
    return { id: (await db.getClientByCode('MARVAL')).id, julio };
  });
  await page.evaluate(h => { location.hash = h; }, `#/checklist/${id}`);
  await expect(page.locator('table.anio')).toBeVisible();
  return julio;
}
const celda = (page, mes) => page.locator('table.anio tbody tr', { hasText: 'Brutos' }).locator('td').nth(mes - 1).locator('.anio__celda');

test('el año entero en un renglón por control, y un toque abre la corrida', async ({ page }) => {
  const julio = await abrir(page);
  await expect(page.locator('h2')).toHaveText('Estado mensual 2026');
  await expect(page.locator('table.anio thead th')).toHaveCount(13);
  await expect(page.locator('table.anio tbody tr:not(.anio__grupo)')).toHaveCount(1);
  await expect(celda(page, 3)).toHaveClass(/--ok/);
  await expect(celda(page, 7)).toHaveText('1');
  await expect(celda(page, 7)).toHaveClass(/--error/);
  await expect(celda(page, 8)).toHaveClass(/--unchecked/);
  await expect(celda(page, 5)).toHaveText('–');
  await expect(page.locator('details', { hasText: 'nunca se corrieron' })).toContainText('GS Pers');
  await celda(page, 7).click();
  await expect(page).toHaveURL(new RegExp(`#/control-results/${julio}$`));
});

test('un mes en borrador lo dice y no cuenta hasta tildar «Incluir borradores»', async ({ page }) => {
  await abrir(page);
  await expect(celda(page, 11)).toHaveClass(/--borrador/);
  await expect(page.locator('.anio__vistazo')).toContainText('Último mes, agosto');
  await page.locator('#js-include-drafts').check();
  await expect(celda(page, 11)).toHaveText('1');
  await expect(page.locator('.anio__vistazo')).toContainText('Último mes, noviembre');
});

test('se puede mirar otro año y dejar sólo los que tuvieron diferencias', async ({ page }) => {
  await abrir(page);
  await page.locator('[data-solo="1"]').click();
  await expect(celda(page, 7)).toHaveText('1');
  await page.locator('[data-anio="2025"]').click();
  await expect(page.getByText('Ningún control tuvo diferencias en este año.')).toBeVisible();
  await page.locator('[data-solo="0"]').click();
  await expect(celda(page, 12)).toHaveClass(/--ok/);
});

test('un año con sólo reportes revisados no dice que no hay ninguna corrida revisada', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#js-app-root')).not.toBeEmpty();
  const id = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const { runBrutosReporte } = await import('/js/controls/brutos.js');
    await db.createClient('Banfield', '', { code: 'MARVAL', sourceSystem: 'meta4' });
    const run = await db.createControlRun('MARVAL', '2026-11', ['brutos_reporte']);
    await db.saveControlRunResults(run, 'brutos_reporte', runBrutosReporte([], [{ L: '1', N: 'SANGUINETTI JAVIER', S: 1000, A: 0 }],
      { brutos: {}, tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S', tabACuFutAumenColumn: 'A' } }));
    await db.updateControlRun(run, { isDefinitive: true });
    return (await db.getClientByCode('MARVAL')).id;
  });
  await page.evaluate(h => { location.hash = h; }, `#/checklist/${id}`);
  await expect(page.locator('.anio__vistazo')).toHaveText('En 2026 sólo se generaron reportes: no hay ningún control revisado.');
});
