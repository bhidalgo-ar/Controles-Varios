// resultados.js — Moverse por la pantalla de resultados (D-235): la lista, un control y su planilla completa.
import { expect } from '@playwright/test';

/** Lo de arriba de la lista: si se puede liberar y cuánto falta. */
export const cierre = (page) => page.locator('.tablero__cierre');

/** Abre una corrida que todavía no se miró, sin confundirla con la que estaba en pantalla. */
export async function abrirCorrida(page, url) {
  await page.evaluate(() => document.querySelector('#js-resultados')?.setAttribute('data-vieja', ''));
  await page.goto(url);
  await expect(page.locator('#js-resultados:not([data-vieja]) .tablero__cierre')).toBeVisible();
}

/** Desde la lista, entra a un control. */
export async function abrirControl(page, id) {
  const linea = page.locator(`.tablero__linea[data-abrir="${id}"]`);
  await expect(linea).toBeAttached();   // al recargar, la lista tarda en estar
  if (!await linea.isVisible()) await page.locator('details.tablero__grupo', { has: linea }).locator('> summary').click();
  await linea.click();
  await expect(page.locator('.tablero__cab')).toBeVisible();
}

/** La planilla completa de un control, esté o no abierta. */
export const planilla = (page, id) => page.locator(`.planilla[data-control-id="${id}"]`);

/** Desde la lista, entra a un control y a su planilla completa. */
export async function abrirPlanilla(page, id) {
  await abrirControl(page, id);
  // Si no hay casos para listar, la planilla se ve sin pedirla.
  if (!await planilla(page, id).isVisible()) await page.locator('.tablero [data-grupo="planilla"]').first().click();
  await expect(planilla(page, id)).toBeVisible();
  return planilla(page, id);
}
