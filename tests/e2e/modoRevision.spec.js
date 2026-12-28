// modoRevision.spec.js — Una diferencia por vez y cuatro respuestas, que quedan guardadas con la corrida (D-139).
import { test, expect } from '@playwright/test';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';
import { abrirEnElResumen, irAlResumen } from './helpers/solapaResumen.js';

const decisiones = (page) => page.evaluate(async () => {
  const db = await import('/js/db.js');
  return (await db.getControlRun(location.hash.split('/').pop())).decisiones;
});
const boton = (page) => page.locator('[data-hero-revisar]');

test('se responde con el teclado, se deshace, y al volver sigue donde quedó', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await expect(boton(page)).toHaveText('Empezar a revisar');
  await boton(page).click();
  const caja = page.locator('.revision');
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 1 de 5');
  await expect(caja.locator('.revision__titulo')).toContainText('el Reporte trae 12,00 % más');

  await page.keyboard.press('1');
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 2 de 5');
  await expect(caja.locator('.revision__cuenta')).toHaveText('9 de 18 legajos resueltos');
  await page.keyboard.press('z');
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 1 de 5');
  await expect(caja.locator('.revision__cuenta')).toHaveText('0 de 18 legajos resueltos');

  // Un número escrito en la nota es parte de la nota.
  await caja.locator('[data-nota]').fill('');
  await caja.locator('[data-nota]').pressSequentially('paritaria 12');
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 1 de 5');
  await caja.locator('[data-opcion="bien"]').click();
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 2 de 5');
  await page.keyboard.press('Escape');
  await expect(caja).toHaveCount(0);
  await expect(boton(page)).toHaveText('Seguir revisando (faltan 4)');
  await expect(boton(page)).toBeFocused();

  await page.reload();
  await irAlResumen(page);
  await expect(boton(page)).toHaveText('Seguir revisando (faltan 4)');
  await boton(page).click();
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 2 de 5');
  const guardadas = await decisiones(page);
  expect(guardadas).toHaveLength(1);
  expect(guardadas[0]).toMatchObject({ controlId: 'brutos', opcion: 'bien', nota: 'paritaria 12' });
  expect(guardadas[0].claves).toHaveLength(9);
});

test('al terminar resume lo decidido, y con pendientes avisa antes de marcar la corrida como revisada', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await boton(page).click();
  const caja = page.locator('.revision');
  for (const [i, opcion] of ['corregir', 'bien', 'preguntar', 'despues', 'corregir'].entries()) {
    await expect(caja.locator('.rsm-card__title')).toHaveText(`Decisión ${i + 1} de 5`);
    await caja.locator(`[data-opcion="${opcion}"]`).click();
  }
  await expect(caja.locator('.revision__titulo')).toHaveText('Queda 1 sin resolver.');
  await expect(caja.locator('.revision__grupo h5')).toHaveText([
    'Corregir en el sistema · 2', 'Está bien, explicado · 1', 'Preguntar al cliente · 1', 'Dejar para después · 1']);

  await page.locator('[data-hero-definitive]').click();
  await expect(page.locator('.modal')).toContainText('Queda 1 decisión sin resolver');
  await page.locator('#js-confirm-cancel').click();
  await expect(page.locator('[data-hero-definitive]')).toHaveText('Marcar como revisado');

  await caja.locator('[data-repasar]').click();
  await caja.locator('[data-opcion="bien"]').click();
  await expect(caja.locator('.revision__titulo')).toHaveText('Terminaste: 5 decisiones y ninguna pendiente.');
  await page.locator('[data-hero-definitive]').click();
  await expect(page.locator('[data-hero-definitive]')).toHaveText('Volver a borrador');
  await expect(caja.locator('[data-cambiar]')).toHaveCount(0);
  await expect(caja).toContainText('primero volvela a borrador');
});

test('la corrida siguiente muestra lo que se respondió por la misma diferencia, sin darlo por respondido', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await boton(page).click();
  await expect(page.locator('.revision')).toBeVisible();
  await page.locator('[data-nota]').fill('falta cargar');
  await page.locator('[data-opcion="corregir"]').click();
  await expect(page.locator('.revision .rsm-card__title')).toHaveText('Decisión 2 de 5');

  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await expect(boton(page)).toHaveText('Empezar a revisar');
  await boton(page).click();
  await expect(page.locator('.revision__previa')).toHaveText('En una corrida anterior de este mes, por esta misma diferencia, respondiste Corregir en el sistema: «falta cargar».');
});

test('una nota a medio escribir no se pierde al cerrar, y un doble toque no responde el caso siguiente', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await boton(page).click();
  await page.locator('[data-nota]').fill('a medio escribir');
  await page.locator('[data-nota]').press('Escape');
  await expect(page.locator('.revision')).toHaveCount(0);
  await boton(page).click();
  await expect(page.locator('[data-nota]')).toHaveValue('a medio escribir');
  await page.locator('.revision').focus();
  await page.keyboard.press('2');
  await expect(page.locator('.revision .rsm-card__title')).toHaveText('Decisión 2 de 5');
  await expect(boton(page)).toHaveText('Seguir revisando (faltan 4)');
  await page.keyboard.press('2');
  await page.keyboard.press('z');
  await expect(page.locator('.revision .rsm-card__title')).toHaveText('Decisión 1 de 5');
  await expect(page.locator('[data-nota]')).toHaveValue('a medio escribir');
});

test('lo que otra pestaña respondió no se pisa', async ({ page, context }) => {
  await page.goto('/');
  const url = await guardarCorridaBrutos(page);
  const otra = await context.newPage();
  for (const p of [page, otra]) {
    await abrirEnElResumen(p, url);
    await boton(p).click();
    await expect(p.locator('.revision')).toBeVisible();
  }
  await page.locator('[data-opcion="corregir"]').click();
  await expect(page.locator('.revision .rsm-card__title')).toHaveText('Decisión 2 de 5');
  await otra.locator('[data-opcion="bien"]').click();
  await expect(otra.locator('.revision [role="alert"]')).toContainText('ya se respondió desde otra pestaña');
  expect((await decisiones(page)).map(d => d.opcion)).toEqual(['corregir']);
});

test('si la corrida se marcó como revisada en otra pestaña, no guarda y lo dice', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await boton(page).click();
  await expect(page.locator('.revision')).toBeVisible();
  await page.evaluate(async () => { await (await import('/js/db.js')).updateControlRun(location.hash.split('/').pop(), { isDefinitive: true }); });
  await page.locator('[data-nota]').fill('mi nota');
  await page.locator('[data-opcion="corregir"]').click();
  await expect(page.locator('.revision [role="alert"]')).toContainText('No se guardó la respuesta');
  await expect(page.locator('.revision .rsm-card__title')).toHaveText('Decisión 1 de 5');
  await expect(page.locator('[data-nota]')).toHaveValue('mi nota');
  expect(await decisiones(page)).toBeUndefined();
});

test('se responde el control entero de una vez, sin pisar lo ya respondido, y se deshace entero', async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await boton(page).click();
  const caja = page.locator('.revision');
  await caja.locator('[data-opcion="corregir"]').click();
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 2 de 5');
  await caja.locator('[data-nota]').fill('paritaria');
  await expect(caja.locator('[data-bloque]')).toHaveText('Responder todo el control (quedan 4)');
  await caja.locator('[data-bloque]').click();
  await expect(caja.locator('.revision__bloque')).toContainText('4 decisiones, 9 legajos');
  await expect(caja.locator('[data-nota]')).toHaveValue('paritaria');

  // Escape vuelve a responder de a uno, sin cerrar.
  await page.keyboard.press('Escape');
  await expect(caja.locator('[data-bloque]')).toHaveText('Responder todo el control (quedan 4)');
  await caja.locator('[data-bloque]').click();
  await caja.locator('[data-opcion="bien"]').click();
  await expect(caja.locator('.revision__titulo')).toHaveText('Terminaste: 5 decisiones y ninguna pendiente.');
  expect((await decisiones(page)).map(d => [d.opcion, d.nota])).toEqual([['corregir', ''], ...Array(4).fill(['bien', 'paritaria'])]);

  await caja.locator('[data-deshacer]').click();
  await expect(caja.locator('.rsm-card__title')).toHaveText('Decisión 2 de 5');
  await expect(caja.locator('[data-nota]')).toHaveValue('paritaria');
  expect((await decisiones(page)).map(d => d.opcion)).toEqual(['corregir']);

  // Dejar el control para después no lo da por resuelto, y al repasarlo se puede volver a responder entero.
  await caja.locator('[data-bloque]').click();
  await caja.locator('[data-opcion="despues"]').click();
  await expect(caja.locator('.revision__titulo')).toHaveText('Quedan 4 sin resolver.');
  await caja.locator('[data-repasar]').click();
  await expect(caja.locator('[data-bloque]')).toHaveText('Responder todo el control (quedan 4)');
});

test.describe('en el celular', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  test('la barra ocupa dos renglones, el caso no se corre de costado y de la planilla ampliada se puede salir', async ({ page }) => {
    await page.goto('/');
    await abrirEnElResumen(page, await guardarCorridaBrutos(page));
    await boton(page).click();
    await expect(page.locator('.revision')).toBeVisible();
    expect(await page.locator('.app-header').evaluate(e => e.offsetHeight)).toBeLessThan(125);
    await expect(page.locator('#js-privacy-btn')).toBeVisible();
    expect(await page.locator('.revision .motivos__scroll').evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await page.locator('.revision [data-detalle]').click();
    await page.locator('.js-rb-expand:visible').first().click();
    const salir = page.locator('.js-rb-expand[aria-pressed="true"]');
    await salir.click();
    await expect(salir).toHaveCount(0);
  });
});
