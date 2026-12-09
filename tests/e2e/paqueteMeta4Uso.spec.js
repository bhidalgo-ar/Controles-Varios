// paqueteMeta4Uso.spec.js — La pantalla Paquete Meta4 (#/paquete-meta4/:clientId) en un navegador real,
// con el paquete inventado de tests/e2e/helpers/paqueteBanfield.js (cliente BANFIELD, legajos 1 a 5).
// Cada bloque fija un paso del plan de uso (specs/plan-implementacion-paquete-uso).
//
// Datos 100% inventados.

import { test, expect } from '@playwright/test';
import { carpetaPaquete } from './helpers/paqueteBanfield.js';

async function crearCliente(page, nombre, code) {
  await page.goto('/');
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', nombre);
  await page.locator('details', { has: page.locator('#js-client-code') }).locator('summary').click();
  await page.fill('#js-client-code', code);
  await page.click('#js-confirm-create');
  await expect(page.locator('.home-table__row', { hasText: nombre })).toBeVisible();
}

/** Abre la pantalla del paquete del cliente por el menú ⋯ de la lista, como lo hace el analista. */
async function abrirPaquete(page, nombre) {
  const fila = page.locator('.home-table__row', { hasText: nombre });
  await fila.locator('.js-menu-btn').click();
  await fila.locator('.js-paquete-btn').click();
  await expect(page.locator('h1', { hasText: 'Paquete Meta4' })).toBeVisible();
}

async function soltarPaquete(page, opciones) {
  await page.locator('.js-input').setInputFiles(carpetaPaquete(opciones));
  await expect(page.locator('.js-identificacion')).toBeVisible();
}

test.describe('Paso 1 · los archivos que la app no usó se nombran', () => {
  test('un PDF suelto en la carpeta aparece con su nombre y diciendo que no se usó', async ({ page }) => {
    await crearCliente(page, 'Banfield Uso', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Uso');
    await soltarPaquete(page, { mas: { 'notas.txt': 'no es del paquete', 'resumen-reunion.pdf': 'x' } });
    const aviso = page.locator('.js-no-usados');
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText('No usé estos archivos');
    await expect(aviso).toContainText('notas.txt');
    await expect(aviso).toContainText('resumen-reunion.pdf');
  });

  test('con la carpeta limpia no sale ningún aviso de archivos no usados', async ({ page }) => {
    await crearCliente(page, 'Banfield Limpio', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Limpio');
    await soltarPaquete(page);
    await expect(page.locator('.js-no-usados')).toHaveCount(0);
  });
});
