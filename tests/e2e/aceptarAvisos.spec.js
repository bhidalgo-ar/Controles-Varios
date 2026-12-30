// aceptarAvisos.spec.js — El liquidador acepta un aviso, sale del color en todas las pantallas y se puede volver a marcar.
import { test, expect } from '@playwright/test';
import { guardarCorridaConAvisos } from './helpers/corridaConAvisos.js';
import { abrirEnElResumen, irAlResumen } from './helpers/solapaResumen.js';

const bloque = (page) => page.locator('[data-aceptar]');
const aceptar = (page, texto) => bloque(page).locator('li', { hasText: texto }).getByRole('button', { name: /^Aceptar/ });

test('con un solo control se acepta desde el tablero, queda en verde al recargar y se vuelve a marcar', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaConAvisos(page, { controles: ['m4p_vencimientos'] }));
  const veredicto = page.locator('.rsm-verdict');
  await expect(veredicto).toHaveClass(/rsm-verdict--warn/);
  await expect(bloque(page)).toContainText('las próximas corridas de este cliente');
  await bloque(page).locator('[data-nota]').fill('no los usan <b>');
  await bloque(page).locator('[data-nota]').press('Enter');

  await expect(veredicto).toHaveClass(/rsm-verdict--ok/);
  await expect(bloque(page)).toContainText(/Aceptado por el liquidador el \d\d\/\d\d\/\d{4}: no los usan <b>\./);
  await expect(bloque(page).getByRole('button', { name: /^Volver a marcar/ })).toBeFocused();
  await page.reload();
  await irAlResumen(page);
  await expect(veredicto).toHaveClass(/rsm-verdict--ok/);

  await page.keyboard.press('Tab');
  await bloque(page).getByRole('button', { name: /^Volver a marcar/ }).press('Enter');
  await expect(veredicto).toHaveClass(/rsm-verdict--warn/);
  await expect(aceptar(page, 'contrato')).toBeFocused();
});

test('los tres juntos: sale del color en el tablero, el inicio y el estado mensual, y la corrida siguiente lo hereda', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaConAvisos(page));
  await expect(page.locator('.rsm-verdict')).toHaveClass(/rsm-verdict--error/);
  await aceptar(page, 'Legajo 101').click();
  await expect(page.locator('.rsm-verdict')).toHaveClass(/rsm-verdict--warn/);
  await aceptar(page, 'contrato').click();
  await expect(bloque(page).getByRole('button', { name: /^Volver a marcar/ })).toHaveCount(2);
  await aceptar(page, 'ALBELLA').click();
  await expect(bloque(page).getByRole('button', { name: /^Volver a marcar/ })).toHaveCount(3);
  await expect(page.locator('.rsm-verdict')).toHaveClass(/rsm-verdict--warn/);   // falta SILVA
  await aceptar(page, 'SILVA').click();
  await expect(page.locator('.rsm-verdict')).toHaveClass(/rsm-verdict--ok/);

  // En el Detalle, la ficha del control lo sigue nombrando.
  await page.locator('[data-tab="detalle"]').click();
  const ficha = page.locator('.control-card[data-control-id="m4p_dotacion"]');
  await expect(ficha).toHaveClass(/control-card--tier-ok/);
  await ficha.locator('[data-ctrl-toggle]').click();
  await ficha.getByText(/^Ver los \d+ legajos$/).click();
  await ficha.getByRole('button', { name: /^Aceptado por el liquidador/ }).click();
  await expect(ficha.locator('.casos__tabla')).toContainText('Aceptado por el liquidador el');

  // Otra corrida del mismo mes nace con lo aceptado; la del mes siguiente, sin el alta, que valía por el mes.
  await abrirEnElResumen(page, await guardarCorridaConAvisos(page));
  await expect(page.locator('.rsm-verdict')).toHaveClass(/rsm-verdict--ok/);
  await expect(bloque(page)).toContainText('Viene de una corrida anterior, de Noviembre 2026.');
  // El inicio abre en el mes de hoy: se busca noviembre de 2026.
  await page.goto('/#/');
  const mes = page.locator('#js-month-label');
  await expect(mes).toHaveText(/\d{4}/);
  for (let i = 0; i < 60 && (await mes.innerText()).toLowerCase() !== 'noviembre 2026'; i++) await page.locator('#js-month-prev').click();
  const cliente = page.locator('.home-table__row', { hasText: 'Banfield' });
  await expect(cliente.locator('.home-table__status--ok')).toBeVisible();
  // Y el estado mensual, contando los borradores.
  await page.goto(`/#/checklist/${await cliente.getAttribute('data-client-id')}`);
  await page.locator('#js-include-drafts').check();
  await expect(page.locator('.anio__celda--ok')).not.toHaveCount(0);
  await expect(page.locator('td .anio__celda--error, td .anio__celda--warn')).toHaveCount(0);
  await abrirEnElResumen(page, await guardarCorridaConAvisos(page, { period: '2026-12' }));
  await expect(page.locator('.rsm-verdict')).toHaveClass(/rsm-verdict--error/);
  await expect(aceptar(page, 'Legajo 101')).toBeVisible();
  await expect(bloque(page).locator('li', { hasText: 'contrato' })).toContainText('Aceptado por el liquidador');
});

test('con más de ocho se pliega el resto, y «Aceptar todos» pregunta antes', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaConAvisos(page, { controles: ['m4p_dotacion'], altas: 11 }));
  await expect(bloque(page).locator('li:visible')).toHaveCount(8);
  await expect(bloque(page).locator('summary')).toHaveText('Ver 3 avisos más');
  await bloque(page).locator('[data-aceptar-todos]').click();
  await page.locator('#js-confirm-cancel').click();
  await expect(bloque(page).locator('[data-aceptar-todos]')).toBeFocused();
  await bloque(page).locator('[data-aceptar-todos]').click();
  await page.locator('#js-confirm-ok').click();
  await expect(page.locator('.rsm-verdict')).toHaveClass(/rsm-verdict--ok/);
  await expect(bloque(page).locator('h5')).toHaveText('Aceptados · 11');
});

test('con la corrida marcada como revisada se ve y no se cambia, y si se marcó en otra pestaña el error se lee', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaConAvisos(page, { controles: ['m4p_dotacion'], altas: 2 }));
  await expect(aceptar(page, 'Legajo 101')).toBeVisible();
  await expect(bloque(page).locator('[data-error]')).toBeHidden();
  await page.evaluate(async () => { await (await import('/js/db.js')).updateControlRun(location.hash.split('/').pop(), { isDefinitive: true }); });
  await aceptar(page, 'Legajo 101').click();
  await expect(bloque(page).getByRole('alert')).toContainText('No se guardó el cambio. La corrida está marcada como revisada.');
  await page.reload();
  await irAlResumen(page);
  await expect(bloque(page)).toContainText('Legajo 101');
  await expect(bloque(page).getByRole('button')).toHaveCount(0);
  await page.locator('[data-hero-definitive]').click();
  await expect(aceptar(page, 'Legajo 101')).toBeVisible();
});
