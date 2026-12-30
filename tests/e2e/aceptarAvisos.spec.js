// aceptarAvisos.spec.js — El liquidador acepta un aviso, sale del color en todas las pantallas y se puede volver a marcar.
import { test, expect } from '@playwright/test';
import { guardarCorridaConAvisos } from './helpers/corridaConAvisos.js';
import { abrirControl, abrirCorrida, abrirPlanilla } from './helpers/resultados.js';

/** Entra al control y despliega sus avisos: van debajo de la tabla, plegados si hay algo para resolver. */
async function abrirAvisos(page, id) {
  await abrirControl(page, id);
  const plegado = page.locator('.tablero [data-pliegue="aceptar"]');
  await expect(plegado).toBeVisible();
  if (!await plegado.evaluate(d => d.open)) await plegado.locator('> summary').click();
}
/** El color de la corrida entera: está en la barra de arriba, se mire lo que se mire. */
const color = (page) => page.locator('.app-header .results-header-ctx > .status-dot');
const bloque = (page) => page.locator('.tablero [data-aceptar]');
const volver = (page) => page.locator('[data-k="volver"]').click();
const aceptar = (page, texto) => bloque(page).locator('li', { hasText: texto }).getByRole('button', { name: /^Aceptar/ });

test('se acepta en la pantalla del control, queda en verde al recargar y se vuelve a marcar', async ({ page }) => {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaConAvisos(page, { controles: ['m4p_vencimientos'] }));
  await abrirAvisos(page, 'm4p_vencimientos');
  const veredicto = color(page);
  await expect(veredicto).toHaveClass(/status-dot--warn/);
  await expect(bloque(page)).toContainText('las próximas corridas de este cliente');
  await bloque(page).locator('[data-nota]').fill('no los usan <b>');
  await bloque(page).locator('[data-nota]').press('Enter');

  await expect(veredicto).toHaveClass(/status-dot--ok/);
  await expect(bloque(page)).toContainText(/Aceptado por el liquidador el \d\d\/\d\d\/\d{4}: no los usan <b>\./);
  await expect(bloque(page).getByRole('button', { name: /^Volver a marcar/ })).toBeFocused();
  await page.reload();
  await abrirAvisos(page, 'm4p_vencimientos');
  await expect(bloque(page)).toBeVisible();
  await expect(veredicto).toHaveClass(/status-dot--ok/);

  await bloque(page).getByRole('button', { name: /^Volver a marcar/ }).press('Enter');
  await expect(veredicto).toHaveClass(/status-dot--warn/);
  await expect(aceptar(page, 'contrato')).toBeFocused();
});

test('los tres juntos: sale del color en la corrida, el inicio y el estado mensual, y la corrida siguiente lo hereda', async ({ page }) => {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaConAvisos(page));
  await expect(color(page)).toHaveClass(/status-dot--error/);
  const aceptado = (n) => expect(bloque(page).getByRole('button', { name: /^Volver a marcar/ })).toHaveCount(n);
  await abrirAvisos(page, 'm4p_dotacion');
  await aceptar(page, 'Legajo 101').click();
  await aceptado(1);
  await expect(color(page)).toHaveClass(/status-dot--warn/);
  await volver(page);
  await abrirAvisos(page, 'm4p_vencimientos');
  await aceptar(page, 'contrato').click();
  await aceptado(1);
  await volver(page);
  await abrirAvisos(page, 'acumuladores_ganancias');
  await aceptar(page, 'ALBELLA').click();
  await aceptado(1);
  await expect(color(page)).toHaveClass(/status-dot--warn/);   // falta SILVA
  await aceptar(page, 'SILVA').click();
  await expect(color(page)).toHaveClass(/status-dot--ok/);

  // La planilla del control lo sigue nombrando.
  await volver(page);
  const ficha = await abrirPlanilla(page, 'm4p_dotacion');
  await ficha.getByRole('button', { name: /^Aceptado por el liquidador/ }).click();
  await expect(ficha.locator('.casos__tabla')).toContainText('Aceptado por el liquidador el');

  // Otra corrida del mismo mes nace con lo aceptado; la del mes siguiente, sin el alta, que valía por el mes.
  await abrirCorrida(page, await guardarCorridaConAvisos(page));
  await expect(color(page)).toHaveClass(/status-dot--ok/);
  await abrirAvisos(page, 'm4p_dotacion');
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
  await abrirCorrida(page, await guardarCorridaConAvisos(page, { period: '2026-12' }));
  await expect(color(page)).toHaveClass(/status-dot--error/);
  await abrirAvisos(page, 'm4p_dotacion');
  await expect(aceptar(page, 'Legajo 101')).toBeVisible();
  await volver(page);
  await abrirAvisos(page, 'm4p_vencimientos');
  await expect(bloque(page).locator('li', { hasText: 'contrato' })).toContainText('Aceptado por el liquidador');
});

test('con más de ocho se pliega el resto, y «Aceptar todos» pregunta antes', async ({ page }) => {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaConAvisos(page, { controles: ['m4p_dotacion'], altas: 11 }));
  await abrirAvisos(page, 'm4p_dotacion');
  await expect(bloque(page).locator('li:visible')).toHaveCount(8);
  await expect(bloque(page).locator('summary')).toHaveText('Ver 3 avisos más');
  await bloque(page).locator('[data-aceptar-todos]').click();
  await page.locator('#js-confirm-cancel').click();
  await expect(bloque(page).locator('[data-aceptar-todos]')).toBeFocused();
  await bloque(page).locator('[data-aceptar-todos]').click();
  await page.locator('#js-confirm-ok').click();
  await expect(color(page)).toHaveClass(/status-dot--ok/);
  await expect(page.locator('[data-pliegue="aceptar"] > summary')).toHaveText('Avisos aceptados · 11');
});

test('con la corrida marcada como revisada se ve y no se cambia, y si se marcó en otra pestaña el error se lee', async ({ page }) => {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaConAvisos(page, { controles: ['m4p_dotacion'], altas: 2 }));
  await abrirAvisos(page, 'm4p_dotacion');
  await expect(aceptar(page, 'Legajo 101')).toBeVisible();
  await expect(bloque(page).locator('[data-error]')).toBeHidden();
  await page.evaluate(async () => { await (await import('/js/db.js')).updateControlRun(location.hash.split('/').pop(), { isDefinitive: true }); });
  await aceptar(page, 'Legajo 101').click();
  await expect(bloque(page).getByRole('alert')).toContainText('No se guardó el cambio. La corrida está marcada como revisada.');
  await page.reload();
  await abrirAvisos(page, 'm4p_dotacion');
  await expect(bloque(page)).toContainText('Legajo 101');
  await expect(bloque(page).getByRole('button')).toHaveCount(0);
  await volver(page);
  await page.locator('.tablero [data-revisada]').click();
  await expect(page.locator('.tablero [data-revisada]')).toHaveText('Marcar como revisada');
  await abrirAvisos(page, 'm4p_dotacion');
  await expect(aceptar(page, 'Legajo 101')).toBeVisible();
});
