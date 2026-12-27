// politicaSeguridad.spec.js — La app real, entera, con su política de seguridad puesta.
//
// Recorre inicio, asistente, resultados, exportar y Paquete Meta4 y falla si el navegador
// informa que la política bloqueó algo. En CI corre contra las librerías de verdad (los CDN);
// sin internet, contra las copias de `npm run servir:local`. Datos 100% inventados.

import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import XLSX from 'xlsx';
import { carpetaPaquete } from './helpers/paqueteBanfield.js';

const NOMBRES = ['SANGUINETTI JAVIER', 'FALCIONI JULIO CESAR', 'ERVITI WALTER', 'SILVA SANTIAGO'];
const planilla = (name, rows) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Hoja1');
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
};
const TABULADO = planilla('TAB_dic.xlsx', NOMBRES.map((n, i) => ({ EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '1003-SUELDO': 1000 * (i + 1), '1017-A_CTA_FUT_AUMEN': 0 })));
const BRUTOS = planilla('BRUTOS_dic.xlsx', NOMBRES.map((_, i) => ({ LEGAJO: String(i + 1), SAL_BASE: 1000 * (i + 1) + (i ? 0 : 50), A_CTA_FUT_AUMEN: 0 })));

/** Junta lo que la política bloquea en cualquier página (también en una ventana nueva). */
async function vigilarPolitica(context) {
  const bloqueos = [];
  await context.exposeBinding('__bloqueo', (_, b) => { bloqueos.push(b); });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__bloqueo(`${e.effectiveDirective} bloqueó ${e.blockedURI} (${e.sourceFile}:${e.lineNumber})`);
    });
  });
  // La consola cuenta además lo que pasa adentro del worker que lee el PDF.
  context.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) bloqueos.push(m.text()); });
  return bloqueos;
}

async function crearCliente(page, nombre, code) {
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', nombre);
  await page.locator('details', { has: page.locator('#js-client-code') }).locator('summary').click();
  await page.fill('#js-client-code', code);
  await page.click('#js-confirm-create');
  await expect(page.locator('.home-table__row', { hasText: nombre })).toBeVisible();
}

/** Sube un archivo en el primer casillero libre y espera a que quede cargado. */
async function subir(page, archivo) {
  const cargados = page.locator('#js-step-content #js-replace-btn');
  const antes = await cargados.count();
  await page.locator('#js-step-content input[type=file]').first().setInputFiles(archivo);
  // La pregunta por las columnas aparece sólo si alguna no se reconoció (D-165).
  const confirmar = page.locator('#js-mapping-form button[type=submit]');
  await expect(async () => {
    if (await confirmar.count()) await confirmar.click();
    expect(await cargados.count()).toBe(antes + 1);
  }).toPass();
}

/** Elige un ítem del menú Exportar y devuelve los bytes que se bajaron. */
async function exportar(page, boton, item) {
  await boton.click();
  const [bajada] = await Promise.all([page.waitForEvent('download'), page.getByText(item).click()]);
  return readFile(await bajada.path());
}

test('se recorre la app entera y la política no bloquea nada', async ({ page, context }) => {
  test.slow();
  const bloqueos = await vigilarPolitica(context);
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));

  // Inicio, vacío y con un cliente.
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  await expect(page.locator('[data-missing-library]')).toHaveCount(0);
  await crearCliente(page, 'Banfield Politica', 'MARVAL');

  // Asistente: leer dos Excel y ejecutar.
  await page.locator('.home-table__row', { hasText: 'Banfield Politica' }).locator('.js-menu-btn').click();
  await page.locator('.home-table__row', { hasText: 'Banfield Politica' }).locator('.js-run-btn').click();
  await page.locator('#js-control-rows [data-ctrl="brutos"]').click();
  await page.locator('#js-next-btn').click();
  await subir(page, TABULADO);
  await subir(page, BRUTOS);
  await page.locator('#js-next-btn').click();
  await page.locator('#js-execute-btn').click();
  await page.locator('#js-run-results').click();

  // Resultados y las dos descargas de la barra (la de Excel trae ExcelJS).
  const boton = page.getByRole('button', { name: /Exportar corrida/ });
  expect((await exportar(page, boton, 'Excel (.xlsx)')).subarray(0, 2).toString()).toBe('PK');
  expect(JSON.parse(await exportar(page, boton, 'JSON de la corrida')).app).toBe('Controles Nómina');

  // La Guía, con su animación y su voz.
  await page.getByRole('button', { name: '▶ Guía', exact: true }).click();
  await expect(page.locator('dialog.guide')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.guide')).toHaveCount(0);

  // Paquete Meta4.
  await page.goto('/#/');
  const fila = page.locator('.home-table__row', { hasText: 'Banfield Politica' });
  await fila.locator('.js-menu-btn').click();
  await fila.locator('.js-paquete-btn').click();
  await page.locator('.js-input').setInputFiles(carpetaPaquete());
  await expect(page.locator('.js-run')).toBeEnabled();

  expect(errores).toEqual([]);
  expect(bloqueos).toEqual([]);
});

test('leer un PDF anda con la política puesta', async ({ page, context }) => {
  const bloqueos = await vigilarPolitica(context);
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  const texto = await page.evaluate(async () => {
    const { loadPdfJs } = await import('/js/utils/pdfjs.js');
    const pdfjs = await loadPdfJs();
    const dibujo = 'BT /F1 12 Tf 20 100 Td (HOLA BANFIELD) Tj ET';
    const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${dibujo.length}>>stream
${dibujo}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;
    // Con las mismas opciones que js/parsers/preliPdfParser.js.
    const doc = await pdfjs.getDocument({ data: new TextEncoder().encode(pdf), isEvalSupported: false, verbosity: 0 }).promise;
    const { items } = await (await doc.getPage(1)).getTextContent();
    // `pdfjsWorker` aparece cuando el worker no pudo arrancar y pdf.js trabaja en la página.
    return { texto: items.map((i) => i.str).join(''), sinWorker: 'pdfjsWorker' in globalThis };
  });
  expect(texto).toEqual({ texto: 'HOLA BANFIELD', sinWorker: false });
  expect(bloqueos).toEqual([]);
});

test('la ventana de impresión se abre con sus estilos', async ({ page, context }) => {
  await context.addInitScript(() => { window.print = () => {}; });
  const bloqueos = await vigilarPolitica(context);
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  await page.evaluate(async () => {
    const m = await import('/js/controls/variaciones.js');
    const sueldo = '899999 - BASE de Escala para Reporte Variaciones';
    const filas = (importe) => [{ Legajo: '1', 'Apellido y Nombre': 'SANGUINETTI JAVIER', [sueldo]: importe }];
    const meta = (period) => ({ meta: { period, quincena: 2, tipoLiquidacion: '2da Quincena' }, columnas: null });
    const results = m.runVariacionesSueldos(filas('5.000,00'), filas('5.500,00'), {
      tab: { empleadoColumn: 'Legajo', apellidoNombreColumn: 'Apellido y Nombre' },
      variaciones: { config: null, anterior: meta('2026-06'), actual: meta('2026-07') },
    });
    const host = document.createElement('div');
    document.getElementById('js-app-root').after(host); // el inicio puede redibujar lo suyo mientras tanto
    m.renderVariacionesSueldosResults(results, host);
  });
  await page.locator('[role="tab"]', { hasText: 'Planilla' }).first().click();
  await page.getByRole('button', { name: /Exportar/ }).first().click();
  const [ventana] = await Promise.all([context.waitForEvent('page'), page.getByText('Imprimir / PDF').click()]);
  await expect(ventana.locator('.badge')).toHaveCSS('color', 'rgb(255, 255, 255)');
  expect(bloqueos).toEqual([]);
});

test('el PDF del PAF se arma con la política puesta', async ({ page, context }) => {
  const bloqueos = await vigilarPolitica(context);
  let llego = true;
  page.on('requestfailed', (r) => { if (r.url().includes('/jspdf@')) llego = false; });
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  const inicio = await page.evaluate(async () => {
    const { loadJsPDF } = await import('/js/utils/jspdf.js');
    const JsPDF = await loadJsPDF().catch(() => null);
    if (!JsPDF) return null;
    const doc = new JsPDF();
    doc.text('BANFIELD', 10, 10);
    return doc.output().slice(0, 5);
  });
  // jsPDF no está en node_modules: sin internet no hay de dónde sacarlo. En CI siempre tiene que llegar.
  test.skip(!process.env.CI && !llego, 'Sin internet: no se pudo traer jsPDF.');
  expect(inicio).toBe('%PDF-');
  expect(bloqueos).toEqual([]);
});

test('lo que lee la app no puede salir a otro sitio', async ({ page }) => {
  let salio = false;
  await page.route('https://ajeno.example.com/**', (r) => { salio = true; return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  const resultado = await page.evaluate(() => fetch('https://ajeno.example.com/x', { method: 'POST', body: 'x' }).then(() => 'salió', () => 'bloqueado'));
  expect(resultado).toBe('bloqueado');
  expect(salio).toBe(false);
});

test('si una librería no llega, o llega cambiada, el aviso queda en pantalla', async ({ page }) => {
  const aviso = (nombre) => page.locator(`[role="alert"][data-missing-library="${nombre}"]`);

  await page.route('**/xlsx.full.min.js', (r) => r.abort());
  await page.goto('/');
  await expect(aviso('XLSX')).toContainText('No se cargó la librería que lee los Excel');
  await expect(page.locator('#js-first-client-btn')).toBeVisible(); // lo demás se puede usar
  const mensaje = await page.evaluate(async () => {
    const { leerLibro } = await import('/js/utils/leerExcel.js');
    try { leerLibro(new ArrayBuffer(4)); return ''; } catch (e) { return e.message; }
  });
  expect(mensaje).toContain('No se cargó la librería que lee los Excel');
  await page.evaluate(() => { location.hash = '#/admin'; });
  await expect(page.locator('#js-first-client-btn')).toHaveCount(0);
  await expect(aviso('XLSX')).toBeVisible(); // cambiar de pantalla no lo saca

  // Dexie llega, pero con un byte de más: la huella no coincide y el navegador no la ejecuta.
  await page.route('**/dexie.min.js', async (r) => {
    await r.fulfill({
      contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' },
      body: `${await readFile('node_modules/dexie/dist/dexie.min.js', 'utf8')} `,
    });
  });
  await page.reload();
  await expect(aviso('Dexie')).toContainText('La app no puede abrir');
  await expect(page.locator('.loading-screen')).toHaveCount(0);
});

test('el logo sale de la app, sin pedirle nada a la web de H&A (D-216)', async ({ page }) => {
  const pedidos = [];
  page.on('request', (r) => { if (r.url().includes('hidalgoyasociados')) pedidos.push(r.url()); });
  await page.goto('/');
  await expect(page.locator('#js-first-client-btn')).toBeVisible();
  await expect.poll(() => page.locator('.app-header__logo img').evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
  expect(pedidos).toEqual([]);
});
