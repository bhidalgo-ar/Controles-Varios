// seedImport.spec.js — Prueba de extremo a extremo de T3 (import del seed).
// El seed de prueba se arma en memoria y se escribe a un archivo temporal
// (el seed real vive fuera del repo, ver DECISIONS.md D-010 — no hay
// ejemplo commiteado, D-012).

import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

function testSeed(overrides = {}) {
  return {
    schemaVersion: 1,
    configVersion: 1,
    updatedAt: '2026-07-30',
    updatedBy: 'test',
    sourceSystems: [{ id: 'meta4', label: 'Meta4' }, { id: 'axton', label: 'Axton' }],
    teams: [{ code: 'EQ_TEST', lead: 'Alguien' }],
    consultants: [{ name: 'Alguien' }],
    clients: [
      { code: 'ACME', name: 'Acme Demo SA', team: 'EQ_TEST', consultant: 'Alguien', complexity: 2, pays: 50, ccts: ['Comercio'], entityCount: 1, sourceSystem: 'meta4', active: true, attributes: {} },
      { code: 'DEMOCORP', name: 'Demo Corp SRL', team: 'EQ_TEST', consultant: 'Alguien', complexity: 3, pays: 200, ccts: ['Camioneros'], entityCount: 2, sourceSystem: 'axton', active: true, attributes: { paymentUsd: true } },
    ],
    controlConfigs: [],
    catalogs: [],
    ...overrides,
  };
}

async function writeTestSeed(testInfo, overrides = {}) {
  const path = testInfo.outputPath('test-seed.json');
  await writeFile(path, JSON.stringify(testSeed(overrides)));
  return path;
}

test('importar un seed de prueba crea los clientes y muestra la versión', async ({ page }, testInfo) => {
  const seedPath = await writeTestSeed(testInfo);

  await page.goto('/');
  await expect(page.locator('#js-seed-version')).toHaveText('Sin seed importado');

  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.click('#js-data-menu-btn');
  await page.click('#js-seed-import-btn');
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles(seedPath);

  await expect(page.locator('.modal__footer')).toBeVisible();
  await page.click('#js-confirm-ok');

  await expect(page.locator('.home-table__row')).toHaveCount(2);
  await expect(page.locator('.home-table__row', { hasText: 'Acme Demo SA' })).toBeVisible();
  await expect(page.locator('.home-table__row', { hasText: 'Demo Corp SRL' })).toContainText('Axton');
  await expect(page.locator('#js-seed-version')).toContainText('Seed v1');
});

test('importar el mismo seed dos veces no duplica clientes', async ({ page }, testInfo) => {
  const seedPath = await writeTestSeed(testInfo);

  await page.goto('/');

  for (let i = 0; i < 2; i++) {
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.click('#js-data-menu-btn');
    await page.click('#js-seed-import-btn');
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(seedPath);
    await expect(page.locator('.modal__footer')).toBeVisible();
    await page.click('#js-confirm-ok');
    // El aviso del import anterior sigue en pantalla (dura 4,5 s y las dos
    // importaciones pasan mucho más rápido), así que se busca el de ESTA
    // vuelta: la primera crea los 2 clientes y la segunda no crea ninguno.
    const esperado = i === 0 ? '2 clientes nuevos' : '0 clientes nuevos';
    await expect(page.locator('.toast--success').filter({ hasText: esperado })).toBeVisible();
  }

  await expect(page.locator('.home-table__row')).toHaveCount(2);
});

// D-150: la configuración publicada con la app se ofrece desde el inicio.
test('la configuración publicada se carga con un clic y una versión nueva se avisa', async ({ page }) => {
  let publicado = testSeed();
  await page.route('**/hya-controles-config.seed.json', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify(publicado),
  }));
  const aviso = page.locator('#js-seed-aviso');

  await page.goto('/');
  await expect(aviso).toContainText('Podés cargar la cartera');
  await page.click('#js-seed-aplicar');
  await expect(page.locator('.home-table__row')).toHaveCount(2);
  await expect(page.locator('#js-seed-version')).toContainText('Seed v1');
  await expect(aviso).toBeHidden();

  // Misma versión: no hay nada que avisar.
  await page.reload();
  await expect(page.locator('.home-table__row')).toHaveCount(2);
  await expect(page.locator('#js-seed-version')).toContainText('Seed v1');
  await expect(aviso).toBeHidden();

  publicado = testSeed({ configVersion: 2 });
  publicado.clients[0].sourceSystem = 'axton';
  await page.reload();
  await expect(aviso).toContainText('Hay una configuración nueva');
  await expect(page.locator('.home-table__row', { hasText: 'Acme Demo SA' })).toContainText('Meta4');
  await page.click('#js-seed-aplicar');
  await expect(page.locator('.home-table__row', { hasText: 'Acme Demo SA' })).toContainText('Axton');
  await expect(page.locator('#js-seed-version')).toContainText('Seed v2');
  await expect(aviso).toBeHidden();
});

// Las configuraciones se guardan con una clave propia (`brutos_tab_config`), no
// siempre con el id de un control: nombrarlas no puede romper el inicio.
test('un ajuste propio en el Paso 2 se cuenta en el inicio y una versión nueva lo respeta', async ({ page }) => {
  const conConfig = (configVersion, params) => testSeed({
    configVersion,
    controlConfigs: [{ clientCode: 'ACME', controlId: 'brutos_tab_config', status: 'activo', overrideReason: null, params }],
  });
  let publicado = conConfig(1, { columna: 'A' });
  await page.route('**/hya-controles-config.seed.json', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify(publicado),
  }));
  await page.goto('/');
  await page.click('#js-seed-aplicar');
  await expect(page.locator('.home-table__row')).toHaveCount(2);

  await page.evaluate(async () => {
    const { saveControlConfig } = await import('/js/db.js');
    await saveControlConfig('ACME', 'brutos_tab_config', { params: { columna: 'MIA' } });
  });
  publicado = conConfig(2, { columna: 'B' });
  await page.reload();
  await expect(page.locator('#js-seed-version')).toContainText('1 control con ajuste propio');
  await page.click('#js-seed-aplicar');
  await expect(page.locator('.toast--warning')).toContainText('ACME / Brutos');
  await expect(page.locator('#js-seed-version')).toContainText('Seed v2');
  await expect(page.locator('.home-table__row')).toHaveCount(2);
});

test('una configuración publicada que no se puede leer se avisa y no frena el inicio', async ({ page }) => {
  await page.route('**/hya-controles-config.seed.json', route => route.fulfill({ contentType: 'application/json', body: '{ roto' }));
  await page.goto('/');
  await expect(page.locator('#js-seed-aviso')).toContainText('No se pudo leer la configuración publicada');
  await expect(page.locator('#js-seed-version')).toHaveText('Sin seed importado');
});
