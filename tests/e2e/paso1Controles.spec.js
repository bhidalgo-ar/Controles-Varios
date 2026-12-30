// paso1Controles.spec.js — Elegir los controles: agrupados, con los del mes pasado ya marcados, y buscador con salida (D-164).
import { test, expect } from '@playwright/test';

const hoy = new Date();
const mes = (atras) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** Un cliente con controles propios y las corridas pedidas. Devuelve su id. */
async function abrirPaso1(page, corridas) {
  await page.goto('/');
  await page.waitForSelector('#js-new-client-btn');
  const id = await page.evaluate(async (corridas) => {
    const db = await import('/js/db.js');
    await db.createClient('Banfield', '', { code: 'MARVAL', sourceSystem: 'meta4' });
    for (const [period, ids] of corridas) await db.createControlRun('MARVAL', period, ids);
    return (await db.getClientByCode('MARVAL')).id;
  }, corridas);
  await page.goto(`/#/controls/${id}`);
  await expect(page.locator('#js-control-rows')).toBeVisible();
}
const fila = (page, id) => page.locator(`#js-control-rows [data-ctrl="${id}"]`);
const elegidos = (page) => page.locator('.run-list__item');

test('vienen marcados los del mes pasado y se cambian con un toque', async ({ page }) => {
  await abrirPaso1(page, [[mes(1), ['brutos', 'nr']], [mes(1), ['gs_pers']], [mes(2), ['rend_x_ee']]]);
  await expect(page.locator('.ctrl-rows__grupo').first()).toHaveText('Sueldos y conceptos');
  await expect(fila(page, 'brutos')).toHaveAttribute('aria-pressed', 'true');
  await expect(fila(page, 'brutos')).toContainText('Mes pasado');
  await expect(fila(page, 'rend_x_ee')).toHaveAttribute('aria-pressed', 'false');
  await expect(elegidos(page)).toHaveCount(3);
  await expect(page.locator('[data-atajo="ultima"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.wizard-onepane__side .ctrl-row__file', { hasText: 'Tabulado' })).toHaveCount(1);

  await fila(page, 'nr').click();
  await expect(elegidos(page)).toHaveCount(2);
  await expect(page.locator('[data-atajo="ultima"]')).toHaveAttribute('aria-pressed', 'false');

  await page.locator('[data-atajo="ninguno"]').click();
  await expect(elegidos(page)).toHaveCount(0);
  await expect(page.locator('#js-seguir-archivos')).toBeDisabled();
  await page.locator('[data-atajo="ultima"]').click();
  await expect(elegidos(page)).toHaveCount(3);
  await page.locator('#js-seguir-archivos').click();
  await expect(page.locator('h3', { hasText: 'Cargá los archivos del control' })).toBeVisible();
});

test('si el mes pasado no se corrió, dice de qué mes son', async ({ page }) => {
  await abrirPaso1(page, [[mes(3), ['brutos']]]);
  await expect(fila(page, 'brutos')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-atajo="ultima"]')).toHaveText(/^\s*Los de [a-z]+\s*$/);
});

test('un cliente sin historial arranca vacío, y el buscador siempre tiene salida', async ({ page }) => {
  await abrirPaso1(page, []);
  await expect(page.locator('[data-atajo="ultima"]')).toHaveCount(0);
  await expect(page.locator('.wizard-onepane__side')).toContainText('Marcá uno de la lista');

  await page.fill('#js-ctrl-search', 'brut');
  await expect(page.locator('#js-control-rows mark').first()).toBeVisible();
  await page.fill('#js-ctrl-search', 'brutox');
  await expect(page.locator('.ctrl-rows__empty')).toContainText('Ningún control coincide con «brutox»');
  await page.click('#js-ctrl-search-reset-empty');
  await expect(fila(page, 'brutos')).toBeVisible();
});

test('el buscador encuentra con tilde o sin tilde, y marca la palabra entera', async ({ page }) => {
  await abrirPaso1(page, []);
  for (const texto of ['categorias', 'CATEGORÍAS']) {
    await page.fill('#js-ctrl-search', texto);
    await expect(fila(page, 'cat_x_empleados').locator('mark')).toHaveText('Categorías');
  }
});

test('la lista se filtra por de dónde sale el control, y «Todos» respeta lo ya marcado', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('#js-new-client-btn');
  const id = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    await db.createClient('Banfield', '', { code: 'COTY', sourceSystem: 'axton' });
    return (await db.getClientByCode('COTY')).id;
  });
  await page.goto(`/#/controls/${id}`);
  const filas = page.locator('#js-control-rows [data-ctrl]');
  await expect(page.locator('[data-origen=""]')).toHaveAttribute('aria-pressed', 'true');
  await fila(page, 'conta_desglosada').click();

  await page.locator('[data-origen="Axton"]').click();
  await expect(page.locator('[data-origen="Axton"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(fila(page, 'acreditaciones_reporte')).toBeVisible();
  await expect(fila(page, 'conta_desglosada')).toHaveCount(0);
  const deAxton = await filas.count();
  await page.locator('[data-atajo="todos"]').click();
  await expect(elegidos(page)).toHaveCount(deAxton + 1);

  await page.locator('[data-origen="Banfield"]').click();
  await expect(fila(page, 'conta_desglosada')).toHaveAttribute('aria-pressed', 'true');
  await expect(fila(page, 'acreditaciones_reporte')).toHaveCount(0);
});
