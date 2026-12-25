// backup.spec.js — Prueba de extremo a extremo de T1 (respaldo local).
// Abre la app en un navegador real (Chromium), crea un cliente, exporta el
// respaldo, borra el cliente, lo restaura, y verifica que vuelve igual.
// Corre en CI vía `npm run test:e2e` (ver playwright.config.js).

import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('exportar e importar el respaldo preserva los clientes', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#js-new-client-btn')).toBeVisible();

  // Crear un cliente
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', 'Cliente E2E');
  await page.fill('#js-client-notes', 'Creado por el test de extremo a extremo');
  await page.click('#js-confirm-create');
  await expect(page.locator('.home-table__row')).toContainText('Cliente E2E');

  // Exportar el respaldo
  const downloadPromise = page.waitForEvent('download');
  await page.click('#js-data-menu-btn');
  await page.click('#js-backup-export-btn');
  // Lleva datos de empleados: se dice antes de bajarlo.
  await expect(page.locator('.modal__body')).toContainText('datos personales');
  await page.click('#js-confirm-ok');
  const download = await downloadPromise;
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();

  // Borrar el cliente de verdad (simula haber perdido los datos). "Ocultar"
  // por sí solo no alcanza: a propósito no borra nada — el borrado real vive
  // detrás del panel "Clientes ocultos" y pide tipear el nombre para confirmar.
  await page.click('.js-menu-btn');
  await page.click('.js-hide-btn');
  await page.click('#js-confirm-ok');

  await page.click('#js-hidden-clients-btn');
  await page.click('.js-hard-delete-btn');
  await page.fill('#js-confirm-typed', 'Cliente E2E');
  await page.click('#js-confirm-ok');
  await page.click('#js-close-hidden-modal');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();

  // Restaurar el respaldo
  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.click('#js-data-menu-btn');
  await page.click('#js-backup-import-btn');
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(backupPath);

  // Confirmar el diálogo de advertencia, que dice qué trae el archivo
  await expect(page.locator('.modal__body')).toContainText(/1 cliente y 0 corridas, del \d{2}\/\d{2}\/\d{4}/);
  await page.click('#js-confirm-ok');

  // La app recarga sola después de restaurar
  await page.waitForLoadState('load');
  await expect(page.locator('.home-table__row')).toContainText('Cliente E2E', { timeout: 10000 });
});

async function crearCliente(page, nombre) {
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', nombre);
  await page.click('#js-confirm-create');
  await expect(page.locator('.home-table__row', { hasText: nombre })).toBeVisible();
}

async function elegirRespaldo(page, contenido) {
  const texto = typeof contenido === 'string' ? contenido : JSON.stringify(contenido);
  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.click('#js-data-menu-btn');
  await page.click('#js-backup-import-btn');
  await (await fileChooserPromise).setFiles({ name: 'respaldo.json', mimeType: 'application/json', buffer: Buffer.from(texto) });
}

const respaldoDeAca = (page) => page.evaluate(async () => (await import('/js/db.js')).exportDbBackup());

test('un respaldo que no se puede restaurar se rechaza con el motivo y no toca nada', async ({ page }) => {
  await page.goto('/');
  await crearCliente(page, 'Cliente Intacto');
  const bueno = await respaldoDeAca(page);

  const casos = [
    [{ hola: 'no soy un respaldo' }, 'no es un respaldo válido'],
    ['{ cortado', 'no se puede leer'],
    [{ ...bueno, schemaVersion: 5 }, 'versión vieja'],
    [{ ...bueno, schemaVersion: 99 }, 'versión más nueva'],
    [{ ...bueno, tables: {} }, 'incompleto'],
  ];
  for (const [contenido, motivo] of casos) {
    await elegirRespaldo(page, contenido);
    await expect(page.locator('.toast--danger').last()).toContainText(motivo);
    await expect(page.locator('#js-confirm-ok')).toHaveCount(0);
  }
  await expect(page.locator('.home-table__row')).toContainText('Cliente Intacto');
});

test('antes de restaurar se baja un respaldo de lo que había', async ({ page }) => {
  await page.goto('/');
  await crearCliente(page, 'Cliente Viejo');
  const viejo = await respaldoDeAca(page);
  await crearCliente(page, 'Cliente Nuevo');

  await elegirRespaldo(page, viejo);
  await expect(page.locator('.modal__body')).toContainText('(2 clientes y 0 corridas)');
  const downloadPromise = page.waitForEvent('download');
  await page.click('#js-confirm-ok');
  const bajado = JSON.parse(await readFile(await (await downloadPromise).path(), 'utf8'));
  expect(bajado.tables.clients.map(c => c.name).sort()).toEqual(['Cliente Nuevo', 'Cliente Viejo']);
  await expect(page.locator('.home-table__row')).toHaveCount(1);
  await expect(page.locator('.home-table__row')).toContainText('Cliente Viejo');
});

test('si no se confirma, no se baja ni se restaura nada', async ({ page }) => {
  await page.goto('/');
  await crearCliente(page, 'Cliente Viejo');
  const viejo = await respaldoDeAca(page);
  await crearCliente(page, 'Cliente Nuevo');
  let bajadas = 0;
  page.on('download', () => { bajadas++; });
  await elegirRespaldo(page, viejo);
  await page.click('#js-confirm-cancel');
  await expect(page.locator('.modal-overlay')).toHaveCount(0);
  await page.click('#js-data-menu-btn');
  await page.click('#js-backup-export-btn');
  await page.click('#js-confirm-cancel');
  await page.reload();
  await expect(page.locator('.home-table__row')).toHaveCount(2);
  expect(bajadas).toBe(0);
});

test('si el respaldo no se puede armar, lo dice en castellano y el aviso queda en pantalla', async ({ page }) => {
  await page.goto('/');
  await crearCliente(page, 'Cliente Viejo');
  // La base acepta una expresión regular y el archivo no: es un dato que no sabría guardar.
  await page.evaluate(async () => (await import('/js/db.js')).setConfig('raro', /x/));
  await page.click('#js-data-menu-btn');
  await page.click('#js-backup-export-btn');
  await page.click('#js-confirm-ok');
  const aviso = page.locator('.toast--danger');
  await expect(aviso).toContainText('No se pudo armar el respaldo y no se bajó nada');
  await expect(aviso).not.toContainText('RegExp');
  await page.waitForTimeout(5000);   // los avisos que se van solos duran 4,5 segundos
  await expect(aviso).toBeVisible();
});
