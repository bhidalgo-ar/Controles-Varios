// volumen.spec.js — El Inicio y el Estado mensual con una cartera entera: 30 clientes y 24 meses de corridas inventadas.
//
// El tope es amplio a propósito: no mide la máquina, frena una lectura que crezca con toda la historia en vez de con el mes.

import { test, expect } from '@playwright/test';

const CLIENTES = 30, MESES = 24, LEGAJOS = 300, TOPE_MS = 4000;

test('con 30 clientes y 24 meses de corridas, el Inicio y el Estado mensual abren enseguida', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  const { id, mes } = await page.evaluate(async ([clientes, meses, legajos]) => {
    const db = await import('/js/db.js');
    const { runBrutos } = await import('/js/controls/brutos.js');
    const { currentPeriod, previousPeriod } = await import('/js/utils/dates.js');
    const mapa = { brutos: { legajoColumn: 'L', salBaseColumn: 'S', aCuFutAumenColumn: 'A' }, tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S', tabACuFutAumenColumn: 'A' } };
    const filas = (extra) => Array.from({ length: legajos }, (_, i) => ({ L: String(i + 1), N: 'SANGUINETTI JAVIER', S: 1000 + (i < 30 ? extra : 0), A: 0 }));
    const bien = runBrutos(filas(0), filas(0), mapa), mal = runBrutos(filas(500), filas(0), mapa);
    for (let c = 0; c < clientes; c++) {
      await db.createClient(`Banfield ${c + 1}`, '', { code: `BANFIELD_${c + 1}`, sourceSystem: 'meta4' });
      for (let m = 0, period = currentPeriod(); m < meses; m++, period = previousPeriod(period)) {
        // Un mes real son varias corridas: los archivos llegan de a poco.
        for (const results of [mal, bien]) {
          const run = await db.saveCompleteControlRun({ clientCode: `BANFIELD_${c + 1}`, period, selectedControls: ['brutos', 'gs_pers'], results: [{ controlId: 'brutos', results }] });
          await db.updateControlRun(run, { isDefinitive: true });
        }
      }
    }
    return { id: (await db.getClientByCode('BANFIELD_1')).id, mes: currentPeriod() };
  }, [CLIENTES, MESES, LEGAJOS]);

  /** Milisegundos desde que se pide la pantalla hasta que se ve. */
  const tarda = async (hash, listo) => {
    const desde = await page.evaluate(h => { const t = performance.now(); location.hash = h; return t; }, hash);
    await listo();
    return await page.evaluate(() => performance.now()) - desde;
  };
  const anio = await tarda(`#/checklist/${id}`, () => expect(page.locator('table.anio')).toBeVisible());
  const inicio = await tarda('#/', () => expect(page.locator('.home-table__row')).toHaveCount(CLIENTES));
  await expect(page.locator(`[data-mes="${mes}"][title]`)).toHaveCount(CLIENTES, { timeout: 30000 });
  console.log(`Inicio ${Math.round(inicio)} ms, Estado mensual ${Math.round(anio)} ms`);
  expect(inicio).toBeLessThan(TOPE_MS);
  expect(anio).toBeLessThan(TOPE_MS);
});
