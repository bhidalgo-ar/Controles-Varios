// solapaResumen.js — Una corrida se abre en la solapa «Controles» (D-222). Los tests de lo que vive en el Resumen pasan por acá.
import { expect } from '@playwright/test';

export const irAlResumen = (page) => page.locator('[data-tab="resumen"]').click();

/** Abre una corrida que todavía no se miró y va al Resumen, sin confundirla con la que estaba en pantalla. */
export async function abrirEnElResumen(page, url) {
  await page.goto(url);
  await expect(page.locator('[data-tab="controles"][aria-selected="true"]')).toBeVisible();
  await irAlResumen(page);
}
