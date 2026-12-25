// adminExport.spec.js — Prueba de extremo a extremo de T6 (modo admin + export
// del seed). Simula DOS navegadores distintos (dos BrowserContext de
// Playwright, con storage totalmente separado):
//
//   Navegador A: importa el seed de prueba, entra a modo admin, cambia el
//   sistema de origen de ACME (Meta4 → Axton) y exporta el seed actualizado.
//
//   Navegador B: ya tiene el seed de prueba importado (con ACME en Meta4) Y
//   un cliente propio creado a mano (que no viene de ningún seed). Importa
//   el archivo exportado por A y confirma dos cosas: el cambio de A llegó
//   (ACME ahora figura como Axton), y su cliente local no se perdió.
//
// La contraseña de abajo es la que se generó al implementar T6 (Guillermo
// no llegó a elegir una propia) — puede rotarla cambiando el hash en
// js/ui/adminView.js.
import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';

const ADMIN_PASSWORD = 'KjZiorNwZ8hyfS';

function testSeed() {
  return {
    schemaVersion: 1,
    configVersion: 1,
    updatedAt: '2026-07-30',
    updatedBy: 'test',
    sourceSystems: [{ id: 'meta4', label: 'Meta4' }, { id: 'axton', label: 'Axton' }],
    teams: [{ code: 'EQ_TEST', lead: 'Alguien' }],
    consultants: [{ name: 'Alguien' }],
    clients: [
      { code: 'ACME', name: 'Acme Demo SA', team: 'EQ_TEST', consultant: 'Alguien', pays: 50, ccts: ['Comercio'], entityCount: 1, sourceSystem: 'meta4', active: true, attributes: { confidential: true } },
    ],
    controlConfigs: [],
    catalogs: [],
  };
}

async function importSeedFile(page, path) {
  const fileChooserPromise = page.waitForEvent('filechooser');
  await page.click('#js-data-menu-btn');
  await page.click('#js-seed-import-btn');
  const fileChooser = await fileChooserPromise;
  // El contenido y no la ruta: la carpeta del test lleva su título, y donde el
  // sistema no está en UTF-8 el navegador no abre una ruta con tildes.
  await fileChooser.setFiles({ name: 'seed.json', mimeType: 'application/json', buffer: await readFile(path) });
  await expect(page.locator('.modal__footer')).toBeVisible();
  await page.click('#js-confirm-ok');
  // `.last()` y no el locator pelado: los toasts duran 4,5s y dos imports
  // seguidos (los dos dicen "Seed importado") dejan dos `.toast--success`
  // visibles a la vez, y el strict mode rompe (flaky visto en CI el 2026-08-21).
  await expect(page.locator('.toast--success').last()).toBeVisible();
}

test('editar y exportar desde admin en un navegador llega a otro sin perder sus datos locales', async ({ page, browser }, testInfo) => {
  const seedPath = testInfo.outputPath('test-seed.json');
  await writeFile(seedPath, JSON.stringify(testSeed()));

  // El export se frena si hay una configuración publicada más nueva (D-150), y
  // la del repo lo es frente al seed de prueba.
  await page.route('**/hya-controles-config.seed.json', route => route.fulfill({ status: 404, body: '' }));

  // ── Navegador A ──────────────────────────────────────────────────────────
  await page.goto('/');
  await importSeedFile(page, seedPath);
  await expect(page.locator('.home-table__row', { hasText: 'Acme Demo SA' })).toContainText('Meta4');

  await page.goto('/#/admin');
  await page.fill('#js-admin-password', ADMIN_PASSWORD);
  await page.click('#js-admin-password-form button[type="submit"]');
  await expect(page.locator('#js-admin-cambios')).toContainText('No hay cambios sin publicar');
  const acme = page.locator('#js-admin-cartera tr', { hasText: 'Acme Demo SA' });
  await expect(acme).toContainText('Con valores de fábrica: Parámetros del paquete Meta4.');

  await acme.getByRole('button', { name: 'Acme Demo SA' }).click();
  await page.selectOption('#js-admin-source-system', 'axton');
  await page.click('#js-admin-save-client-btn');
  // Por texto y no por clase sola: el toast de "Seed importado" dura 4,5s y
  // puede seguir en pantalla acá, y dos `.toast--success` a la vez rompen el
  // locator en strict mode (test flaky, sin relación con lo que se prueba).
  await expect(page.locator('.toast--success', { hasText: 'Cliente actualizado' })).toBeVisible();

  await expect(page.locator('#js-admin-cambios')).toContainText('ACME: cambió sistema de origen.');
  await expect(acme).toContainText('Axton');

  const downloadPromise = page.waitForEvent('download');
  await page.click('#js-admin-export-btn');
  const download = await downloadPromise;
  const exportedPath = testInfo.outputPath('exported-seed.json');
  await download.saveAs(exportedPath);
  // «Guardar cliente» no toca los atributos que la pantalla no muestra.
  expect(JSON.parse(await readFile(exportedPath, 'utf8')).clients[0].attributes.confidential).toBe(true);

  // ── Navegador B (storage completamente separado) ────────────────────────
  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();

  await pageB.goto('/');
  await importSeedFile(pageB, seedPath);
  await expect(pageB.locator('.home-table__row', { hasText: 'Acme Demo SA' })).toContainText('Meta4');

  // Dato propio de este navegador, que ningún seed trae — tiene que sobrevivir.
  await pageB.click('#js-new-client-btn');
  await pageB.fill('#js-client-name', 'Cliente Local De B');
  await pageB.click('#js-confirm-create');
  await expect(pageB.locator('.home-table__row', { hasText: 'Cliente Local De B' })).toBeVisible();

  await importSeedFile(pageB, exportedPath);

  await expect(pageB.locator('.home-table__row', { hasText: 'Acme Demo SA' })).toContainText('Axton');
  await expect(pageB.locator('.home-table__row', { hasText: 'Cliente Local De B' })).toBeVisible();
  await expect(pageB.locator('.home-table__row')).toHaveCount(2);

  await contextB.close();
});

test('no se exporta desde un navegador que no tiene la última configuración publicada', async ({ page }, testInfo) => {
  const seedPath = testInfo.outputPath('test-seed.json');
  await writeFile(seedPath, JSON.stringify(testSeed()));
  const publicado = { ...testSeed(), configVersion: 2 };
  publicado.clients[0].pays = 60;
  await page.route('**/hya-controles-config.seed.json', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify(publicado),
  }));
  await page.goto('/');
  await importSeedFile(page, seedPath);
  await page.goto('/#/admin');
  await page.fill('#js-admin-password', ADMIN_PASSWORD);
  await page.click('#js-admin-password-form button[type="submit"]');
  await page.click('#js-admin-export-btn');
  await expect(page.locator('.toast--warning')).toContainText('no tiene la última configuración publicada');
});

test('el monto de diferencia muestra qué habría marcado la última corrida, sin guardar ni tocar nada', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#js-new-client-btn')).toBeVisible();
  await guardarCorridaBrutos(page);
  await page.goto('/#/admin');
  await page.fill('#js-admin-password', ADMIN_PASSWORD);
  await page.click('#js-admin-password-form button[type="submit"]');
  await page.getByRole('button', { name: 'Club Atlético Banfield' }).click();
  const efecto = page.locator('#js-admin-efecto');
  await expect(efecto).toContainText('habría marcado lo mismo');
  await page.fill('#js-admin-diff-tolerance', '50.000');
  await expect(efecto).toContainText('Brutos — Controlar: 12 legajos, y marcó 18');
  await expect(efecto).toContainText('4 de los que dejarías de ver tienen la misma diferencia');
  expect(await page.evaluate(async () => (await (await import('/js/db.js')).getClientByCode('BANFIELD')).diffTolerance)).toBe(0.01);
});

test('una contraseña incorrecta no entra al modo admin', async ({ page }) => {
  await page.goto('/#/admin');
  await page.fill('#js-admin-password', 'contraseña-incorrecta');
  await page.click('#js-admin-password-form button[type="submit"]');
  await expect(page.locator('.toast--danger')).toBeVisible();
  await expect(page.locator('#js-admin-cartera')).toHaveCount(0);
});

async function entrar(page, clave = ADMIN_PASSWORD) {
  await page.fill('#js-admin-password', clave);
  await page.click('#js-admin-password-form button[type="submit"]');
}

test('los motivos escritos a mano se muestran antes de exportar, y los legajos no salen', async ({ page }, testInfo) => {
  await page.route('**/hya-controles-config.seed.json', route => route.fulfill({ status: 404, body: '' }));
  const seed = testSeed();
  seed.controlConfigs.push({ clientCode: 'ACME', controlId: 'm4p_parametros', status: 'activo', overrideReason: null,
    params: { cliente: { acredita_por_cuil: true }, empresas: {}, motivos: { acredita_por_cuil: 'el banco <b>acredita</b> así' } } });
  const seedPath = testInfo.outputPath('seed.json');
  await writeFile(seedPath, JSON.stringify(seed));
  await page.goto('/');
  await importSeedFile(page, seedPath);
  await page.evaluate(async () => {
    const { saveControlConfig } = await import('/js/db.js');
    await saveControlConfig('ACME', 'control_netos_config', { params: { tolerancia: 5, jubilados: { tab: ['9002'] } } });
  });

  await page.goto('/#/admin');
  await entrar(page);
  await page.click('#js-admin-export-btn');
  await expect(page.locator('#js-export-textos li')).toHaveCount(1);
  await expect(page.locator('#js-export-textos')).toContainText('Acme Demo SA · El banco acredita por CUIL');
  await expect(page.locator('#js-export-textos')).toContainText('el banco <b>acredita</b> así');
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/motivos.png` });
  await page.click('#js-export-cancel');
  await expect(page.locator('.modal-overlay')).toHaveCount(0);

  await page.click('#js-admin-export-btn');
  const downloadPromise = page.waitForEvent('download');
  await page.click('#js-export-ok');
  const texto = await readFile(await (await downloadPromise).path(), 'utf8');
  expect(texto).toContain('"tolerancia": 5');
  expect(texto).not.toContain('jubilados');
});

test('la dotación se muestra como texto y una que no es número queda vacía', async ({ page }, testInfo) => {
  const seed = testSeed();
  seed.clients[0].pays = '"><img src=x onerror="window.corrio=1">';
  const seedPath = testInfo.outputPath('seed.json');
  await writeFile(seedPath, JSON.stringify(seed));
  await page.goto('/');
  await importSeedFile(page, seedPath);
  await expect(page.locator('.toast--warning', { hasText: 'La dotación de ACME' })).toBeVisible();
  // Una guardada antes de que se validara.
  await page.evaluate(async (pays) => {
    const { getClients, updateClient } = await import('/js/db.js');
    await updateClient((await getClients())[0].id, { pays });
  }, seed.clients[0].pays);
  await page.goto('/#/admin');
  await entrar(page);
  await page.locator('.cartera__cliente', { hasText: 'ACME' }).click();
  await expect(page.locator('#js-admin-pays')).toBeVisible();
  await expect(page.locator('#js-admin-client-detail img')).toHaveCount(0);
  expect(await page.evaluate(() => window.corrio)).toBeUndefined();
});

test('quien olvidó su contraseña puede volver a la de arranque', async ({ page }) => {
  await page.goto('/#/admin');
  await expect(page.locator('#js-admin-password-reset')).toHaveCount(0);
  await entrar(page);
  await page.fill('#js-admin-new-password', 'una frase bien larga');
  await page.fill('#js-admin-new-password-2', 'una frase bien larga');
  await page.click('#js-admin-password-change-form button[type="submit"]');
  await expect(page.locator('.toast--success', { hasText: 'Contraseña actualizada' })).toBeVisible();
  await page.click('#js-admin-lock-btn');
  await page.goto('/#/admin');
  await entrar(page);
  await expect(page.locator('.toast--danger', { hasText: 'Contraseña incorrecta' })).toBeVisible();

  await page.click('#js-admin-password-reset');
  await expect(page.locator('.modal__body')).toContainText('no una medida de seguridad');
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/arranque.png` });
  await page.click('#js-confirm-ok');
  await expect(page.locator('#js-admin-password-reset')).toHaveCount(0);
  await entrar(page);
  await expect(page.locator('#js-admin-password-change-form')).toBeVisible();
});

test('sin https la pantalla dice por qué no se puede entrar', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(globalThis.crypto, 'subtle', { value: undefined }); });
  await page.goto('/#/admin');
  await expect(page.locator('.alert--warning')).toContainText('no está abierta con https');
  await expect(page.locator('#js-admin-password-form button[type="submit"]')).toBeDisabled();
});

test('un cliente borrado se nombra como borrado y dice quién no lo va a recibir; uno oculto sí va en el archivo', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const { applySeed } = await import('/js/seed/importSeed.js');
    await applySeed({ schemaVersion: 1, configVersion: 1, updatedAt: '2026-12-01', controlConfigs: [], clients: ['Banfield', 'Oculto', 'Borrado'].map(name => ({ code: name.toUpperCase(), name, sourceSystem: 'meta4' })) });
    await db.hideClient((await db.getClientByCode('OCULTO')).id);
    await db.deleteClient((await db.getClientByCode('BORRADO')).id);
    sessionStorage.setItem('admin-unlocked', '1');
    location.hash = '#/admin';
  });
  await expect(page.locator('#js-admin-cambios')).toContainText('No van en el archivo porque se borraron en este navegador: BORRADO.');
  await expect(page.locator('#js-admin-cambios')).not.toContainText('OCULTO');
});
