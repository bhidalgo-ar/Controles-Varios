// subirZip.spec.js — Subir un ZIP es lo mismo que subir lo que trae (D-215). Datos 100% inventados.

import fs from 'node:fs';
import path from 'node:path';
import XLSX from 'xlsx';
import { test, expect } from '@playwright/test';
import { carpetaPaquete } from './helpers/paqueteBanfield.js';

const zip = (name, archivos) => {
  const cfb = XLSX.CFB.utils.cfb_new();
  for (const [ruta, contenido] of archivos) XLSX.CFB.utils.cfb_add(cfb, `/${ruta}`, Buffer.from(contenido));
  return { name, mimeType: 'application/zip', buffer: Buffer.from(XLSX.CFB.write(cfb, { fileType: 'zip', type: 'buffer', compression: true })) };
};
const delPaquete = () => { const dir = carpetaPaquete(); return fs.readdirSync(dir).map(n => [n, fs.readFileSync(path.join(dir, n))]); };

async function abrir(page, ruta, sourceSystem = 'meta4') {
  await page.goto('/');
  await expect(page.locator('#js-app-root')).not.toBeEmpty();
  const id = await page.evaluate(async (s) => (await import('/js/db.js')).createClient('Banfield', '', { code: 'BANFIELD', sourceSystem: s }), sourceSystem);
  await page.goto(`/#/${ruta}/${id}`);
  await expect(page.locator('.js-input-sueltos')).toBeAttached();
}

test('el paquete de Meta4 en un ZIP carga y corre; antes de cargarlo la barra dice qué falta', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  await abrir(page, 'paquete-meta4');
  await expect(page.locator('.js-pie')).toContainText('Falta el paquete de Meta4');
  await expect(page.locator('.js-run')).toBeDisabled();

  await page.locator('.js-input-sueltos').setInputFiles([zip('2026-11 Mensual v1.zip', [...delPaquete(), ['nota.pdf', 'x']])]);
  await expect(page.locator('.js-identificacion')).toContainText('Mensual, versión 1');
  await expect(page.locator('.js-no-usados')).toContainText('nota.pdf');
  await expect(page.locator('.js-archivo[data-kind="siradig"]')).toHaveCount(0);   // aparecería si algo hubiera quedado cargado ahí
  await expect(page.locator('.js-run')).toBeInViewport();
  await page.locator('.js-run').click();
  await expect(page.locator('.results-ctrl-card').first()).toBeAttached();
});

test('el paquete de Meta4 soltado en el de Axton se dice, y se pasa a la otra pantalla sin subirlo de nuevo', async ({ page }) => {
  await abrir(page, 'paquete-axton');
  await expect(page.locator('.js-pie')).toContainText('Falta el Tabulado del mes');
  await page.locator('.js-input-sueltos').setInputFiles([zip('mes.zip', [...delPaquete(), ['banco.txt', '1']])]);
  await expect(page.locator('.js-es-de-meta4')).toBeVisible();
  await expect(page.locator('.js-no-usados')).toHaveCount(0);
  await page.locator('.js-es[data-kind="acreditacion"]').click();
  // Sumar otra cosa no hace olvidar el paquete.
  await page.locator('.js-input-sueltos').setInputFiles([{ name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') }]);
  await expect(page.locator('.js-no-usados')).toContainText('nota.pdf');
  await page.locator('.js-pasar-a-meta4').click();
  await expect(page.locator('h1', { hasText: 'Paquete Meta4' })).toBeVisible();
  await expect(page.locator('.js-run')).toBeEnabled();
  await expect(page.locator('.js-archivo[data-kind="acreditacion"]')).toContainText('banco.txt');
});

test('un ZIP que no es el de ARCA no queda tildado como si fuera ése, y uno dañado se dice', async ({ page }) => {
  await abrir(page, 'paquete-meta4');
  await page.locator('.js-input-sueltos').setInputFiles([zip('p.zip', delPaquete())]);
  await expect(page.locator('.js-run')).toBeEnabled();
  await page.locator('.js-input-sueltos').setInputFiles([zip('otra-cosa.zip', [['leeme.pdf', 'x']])]);
  await expect(page.locator('.js-no-usados')).toContainText('leeme.pdf');
  await expect(page.locator('.js-archivo[data-kind="siradig"]')).toHaveCount(0);
  // Una tabla suelta en un ZIP tampoco reemplaza al paquete.
  await page.locator('.js-input-sueltos').setInputFiles([zip('tabla.zip', [['conceptos.csv', 'ID_CONCEPTO;NOMBRE_LARGO']])]);
  await expect(page.locator('.alert', { hasText: 'conceptos.csv' })).toContainText('van juntas');
  await expect(page.locator('.js-run')).toBeEnabled();
  await page.locator('.js-input-sueltos').setInputFiles([{ name: 'cortado.zip', mimeType: 'application/zip', buffer: Buffer.from('PK nada') }]);
  await expect(page.locator('.alert', { hasText: 'cortado.zip' })).toContainText('está dañado');
  await expect(page.locator('.js-run')).toBeEnabled();   // el paquete que estaba sigue
});

test('en el lugar del banco, un ZIP con varios archivos pregunta cuál es y uno solo entra derecho', async ({ page }) => {
  await abrir(page, 'paquete-meta4');
  await page.locator('.js-input-sueltos').setInputFiles([zip('p.zip', delPaquete())]);
  const banco = page.locator('.js-archivo[data-kind="acreditacion"]');
  await banco.locator('.js-archivo-input').setInputFiles([zip('dos.zip', [['uno.txt', '1'], ['leeme.txt', 'x']])]);
  await expect(page.locator('.js-sin-reconocer')).toHaveCount(2);
  await expect(banco.locator('.js-archivo-input')).toBeAttached();
  await expect(banco).not.toContainText('uno.txt');
  await banco.locator('.js-archivo-input').setInputFiles([zip('solo.zip', [['haberes.txt', '1']])]);
  await expect(banco).toContainText('haberes.txt');
});
