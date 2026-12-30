// etapas.spec.js — El Detalle separado en pre nómina, nómina y post nómina, con cada control en un renglón (D-219).
// Datos 100% inventados.
import { test, expect } from '@playwright/test';
import { guardarCorridaPorEtapa } from './helpers/corridaPorEtapa.js';
import { abrirEnElResumen } from './helpers/solapaResumen.js';

const etapa = (page, nombre) => page.locator('.etapas__btn', { hasText: nombre });
const ficha = (page, id) => page.locator(`.control-card[data-control-id="${id}"]`);
const detalle = (page) => page.getByRole('tab', { name: 'Detalle', exact: true }).first().click();

async function abrir(page, opciones) {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaPorEtapa(page, opciones));
  await expect(page.locator('.results-ctrl-card').first()).toBeAttached();
}

test('muestra una etapa por vez y arranca en la primera que pide algo', async ({ page }) => {
  await abrir(page);
  await detalle(page);
  await expect(etapa(page, 'Pre nómina')).toHaveAttribute('aria-pressed', 'true');
  await expect(etapa(page, 'Pre nómina')).toContainText('1 con diferencias');
  await expect(etapa(page, 'Post nómina')).toBeDisabled();
  await expect(etapa(page, 'Post nómina')).toContainText('No se corrió');
  await expect(ficha(page, 'm4p_dotacion')).toBeVisible();
  await expect(ficha(page, 'm4p_netos')).toBeHidden();
  // El que cerró no se pierde: está plegado al final de su etapa.
  await expect(ficha(page, 'm4p_vencimientos')).toBeHidden();
  await page.locator('.etapas__cerraron:visible > summary').click();
  await expect(ficha(page, 'm4p_vencimientos')).toBeVisible();

  await etapa(page, 'Nómina').nth(1).click();
  await expect(ficha(page, 'm4p_netos')).toBeVisible();
  await expect(ficha(page, 'm4p_dotacion')).toBeHidden();
});

test('cerrada, la tarjeta es una línea; abierta, el aviso se lee una vez y las notas van detrás del «?»', async ({ page }) => {
  await abrir(page);
  await detalle(page);
  await etapa(page, 'Nómina').nth(1).click();
  await page.locator('.etapas__cerraron:visible > summary').click();
  const aportes = ficha(page, 'm4p_aportes');
  await expect(aportes.locator('.control-card__headline')).toHaveText('78 legajos bien');
  await expect(aportes.locator('.control-card__summary')).not.toContainText('Corrió con menos');
  await aportes.locator('[data-ctrl-toggle]').click();
  await expect(aportes.getByText('Corrió con menos')).toHaveCount(1);
  await expect(aportes.getByText('Regímenes especiales')).toBeHidden();
  await aportes.getByRole('button', { name: 'Qué compara' }).click();
  await aportes.getByText('Cómo se calculó').click();
  await expect(aportes.locator('.ayuda-notas li')).toHaveCount(6);
  await expect(aportes.getByText('Regímenes especiales')).toBeVisible();
});

test('desde el Resumen, «Ver detalle» abre la etapa del control, y al volver queda la misma', async ({ page }) => {
  await abrir(page, { conPost: true });
  await page.locator('[data-hero-detail="m4p_acreditacion"]').first().click();
  await expect(etapa(page, 'Post nómina')).toHaveAttribute('aria-pressed', 'true');
  await expect(ficha(page, 'm4p_acreditacion').locator('[data-ctrl-toggle]')).toHaveAttribute('aria-expanded', 'true');

  // Uno que cerró se abre aunque esté plegado.
  await page.getByRole('tab', { name: 'Resumen', exact: true }).first().click();
  await page.locator('.rsm-estado--plegado > summary').click();
  await page.locator('[data-hero-detail="m4p_aportes"]').first().click();
  await expect(ficha(page, 'm4p_aportes')).toBeVisible();

  const url = page.url();
  await page.goto('/#/');
  await expect(page.locator('.home-table__row').first()).toBeVisible();
  await page.goto(url);
  await expect(ficha(page, 'm4p_aportes')).toBeVisible();
});
