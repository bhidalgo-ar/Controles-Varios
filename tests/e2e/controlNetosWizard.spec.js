// controlNetosWizard.spec.js — El Control de Netos en el navegador.
//
// Lo que este test cubre y los unitarios no: que el control se ofrezca sólo al
// cliente que lo pidió, y que sus tres casilleros de archivo se rotulen distinto
// (los tres Tabulados se distinguen por la etiqueta del TIPO — si compartieran
// uno, los tres dirían lo mismo y el analista no sabría cuál es cuál).

import { test, expect } from '@playwright/test';
import * as XLSX from 'xlsx';
import { desdeElMenu } from './helpers/desdeElMenu.js';

/**
 * Crea un cliente con un `code` fijo.
 *
 * El campo del código vive dentro del desplegable "Más datos del cliente", que
 * arranca cerrado: hay que abrirlo antes de escribir. Un `fill()` sobre un campo
 * oculto no falla — **espera** hasta agotar el timeout del test, así que sin este
 * click el test no falla por lo que mide, se cuelga.
 */
async function crearCliente(page, nombre, code) {
  await page.goto('/');
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', nombre);
  await page.locator('details', { has: page.locator('#js-client-code') }).locator('summary').click();
  await page.fill('#js-client-code', code);
  await page.click('#js-confirm-create');
  await expect(page.locator('.home-table__row', { hasText: nombre })).toBeVisible();
}

test('el Control de Netos se ofrece a Sportline y no a otro cliente', async ({ page }) => {
  await crearCliente(page, 'Sportline E2E', 'SPORTLINE');
  await desdeElMenu(page, 'Sportline E2E', '.js-run-btn');
  await expect(page.locator('#js-control-rows [data-ctrl="control_netos"]')).toBeVisible();

  await crearCliente(page, 'Otro Cliente E2E', 'OTROE2E');
  await desdeElMenu(page, 'Otro Cliente E2E', '.js-run-btn');
  await expect(page.locator('#js-control-rows [data-ctrl="control_netos"]')).toHaveCount(0);
});

test('los tres casilleros de Tabulado se distinguen entre sí', async ({ page }) => {
  await crearCliente(page, 'Sportline Slots E2E', 'SPORTLINE');
  await desdeElMenu(page, 'Sportline Slots E2E', '.js-run-btn');

  // El aparte "Archivos que te va a pedir" del Paso 1 ya lista los casilleros del
  // control seleccionado: alcanza para verificar que los tres Tabulados se
  // rotulan distinto, sin depender de cómo esté armado el Paso 2.
  await page.locator('#js-control-rows [data-ctrl="control_netos"]').click();

  const side = page.locator('.control-recap-pills');
  await expect(side).toContainText('Escala salarial del convenio de Comercio');
  await expect(side).toContainText('segunda empresa');
  await expect(side).toContainText('tercera empresa');
});

// ── Un concepto nuevo se asigna desde el Paso 2 ──────────────────────────────
//
// Básico 1.000.000 y acuerdo de 100.000: remunerativo 1.083.300 (con el presentismo) y no remunerativo 108.330.
// Retenciones: 17 % del remunerativo y 2,5 % de los dos = 213.951,75. Neto teórico: 977.678,25. El 4999 suma 25.000 sin
// ningún aporte: el neto cierra sólo cuando se lo asigna así.

const libro = (hoja, filas) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), hoja);
  return { mimeType: 'application/octet-stream', buffer: XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }) };
};
const TITULOS = ['ID_EMPLEADO', 'APELLIDO Y NOMBRE', 'CONVENIO', 'PUESTO', 'CATEGORIA', 'OBRA_SOCIAL', '1003-SUELDO', '1011-PRESENTISMO',
  '4567-INCRE_ADO', '4613-PRES_ADO', '4999-SUMA_NUEVA', '6005-TOT_JUB', 'NETO', '6100-JUBILACION_PAT'];
const persona = (legajo, nombre) => [legajo, nombre, 'Comercio', 'Vendedor', 'CAJERO B', '3009', 1000000, 83300, 100000, 8330, 25000, 119163, 1002678.25, 90000];

async function cargarNetos(page, filas = [TITULOS, persona('1', 'SANGUINETTI JAVIER'), persona('2', 'FALCIONI JULIO CESAR')]) {
  await desdeElMenu(page, 'Sportline Conceptos E2E', '.js-run-btn');
  await page.locator('#js-control-rows [data-ctrl="control_netos"]').click();
  await page.getByRole('button', { name: /Siguiente/ }).first().click();
  await page.locator('#js-tab-upload input[type=file]').setInputFiles({ name: 'Tabulado.xlsx',
    ...libro('Hoja1', filas) });
  const confirmar = page.locator('#js-tab-upload #js-mapping-form button[type=submit]');
  await expect(confirmar.or(page.locator('#js-tab-upload .dropzone--loaded'))).toBeVisible();
  if (await confirmar.isVisible()) await confirmar.click();
  await page.locator('.dropzone--empty input[type=file]').first().setInputFiles({ name: 'Escala.xlsx',
    ...libro('ESCALA COM', [['Cod Cat', 'Categoria', 'Basico mayo'], [1, 'Cajeros B', 1000000]]) });
  await expect(page.locator('.dropzone--loaded', { hasText: 'Escala.xlsx' })).toBeVisible();
}

async function ejecutar(page) {
  await page.getByRole('button', { name: /Siguiente/ }).first().click();
  await page.locator('#js-execute-btn').click();
  await expect(page.locator('#js-run-results')).toBeVisible();
}

test('un concepto que el control no contempla se avisa, se asigna en el Paso 2, cambia el resultado y queda guardado', async ({ page }) => {
  await crearCliente(page, 'Sportline Conceptos E2E', 'SPORTLINE');
  await cargarNetos(page);
  const concepto = page.locator('[data-netos-concepto="4999"]');
  await expect(concepto).toBeVisible();
  await expect(page.locator('[data-netos-concepto]')).toHaveCount(1);   // ni el aporte ni la contribución del empleador
  await expect(page.locator('label', { has: concepto })).toContainText('2 legajos · 50.000,00');
  // A un haber no se le ofrece devolverlo al neto como si fuera un descuento.
  await expect(concepto.locator('option[value="devolverAlNeto"]')).toHaveCount(0);
  await page.locator('[data-netos-nr]').fill('100000');

  await ejecutar(page);
  const tarjeta = page.locator('[data-unidad="control_netos"]');
  await expect(tarjeta).toContainText('2 legajos con diferencia');

  // Con el control ya corrido se vuelve a entrar desde el cliente, igual que lo hace el analista.
  await page.goto('/');
  await cargarNetos(page);
  await concepto.selectOption('noRemuSinAporte');
  await ejecutar(page);
  await expect(tarjeta).toContainText('sin diferencias');

  // Otra corrida del mismo cliente, desde cero: lo asignado sigue.
  await page.goto('/');
  await cargarNetos(page);
  await page.locator('details', { has: concepto }).first().evaluate(d => { d.open = true; });
  await expect(concepto).toHaveValue('noRemuSinAporte');
});

// ── El SAC se topea aparte (D-185) ───────────────────────────────────────────
//
// Tope del mes 900.000. Los dos cobran 1.083.300 del mes y 600.000 de SAC: aportan sobre 900.000 + 450.000 = 1.350.000,
// que es lo que se ve en la jubilación retenida (148.500). El panel tiene que proponer 900.000, no 1.350.000.
// Neto: 1.683.300 + 108.330 − 17 % de 1.350.000 − 2,5 % de 1.791.630 = 1.517.339,25.

test('con SAC, el Paso 2 propone el tope del mes y no la suma, y la ficha dice los dos topes', async ({ page }) => {
  const titulos = ['ID_EMPLEADO', 'APELLIDO Y NOMBRE', 'FECHA ALTA', 'CONVENIO', 'PUESTO', 'CATEGORIA', 'OBRA_SOCIAL', '1003-SUELDO', '1011-PRESENTISMO',
    '3613-PAGA_EXTRA_1', '4567-INCRE_ADO', '4613-PRES_ADO', '6005-TOT_JUB', 'NETO', '6100-JUBILACION_PAT'];
  const conSac = (legajo, nombre) => [legajo, nombre, 40000, 'Comercio', 'Vendedor', 'CAJERO B', '3009', 1000000, 83300, 600000, 100000, 8330, 148500, 1517339.25, 90000];
  await crearCliente(page, 'Sportline Conceptos E2E', 'SPORTLINE');
  await cargarNetos(page, [titulos, conSac('1', 'SANGUINETTI JAVIER'), conSac('2', 'FALCIONI JULIO CESAR')]);

  const pista = page.locator('[data-netos-tope-hint]');
  await expect(pista).toContainText('un tope de 900.000,00');
  await expect(pista).toContainText('para el SAC, el control usa la mitad');
  await expect(page.locator('[data-netos-concepto]')).toHaveCount(0);   // el SAC no se pregunta: ya se sabe
  await page.locator('[data-netos-nr]').fill('100000');
  await page.locator('[data-netos-tope]').fill('900000');
  await expect(pista).toContainText('Coincide');

  await ejecutar(page);
  await expect(page.locator('[data-unidad="control_netos"]')).toContainText('sin diferencias');
  await page.getByRole('button', { name: /Ver resultados/ }).first().click();
  await page.getByRole('tab', { name: 'Detalle' }).click();
  await page.locator('[data-ctrl-toggle]').first().click();
  await page.locator('.tabs__tab', { hasText: 'Fichas' }).click();
  const ficha = page.locator('.netos-ficha').first();
  await ficha.locator('summary').first().click();
  await expect(ficha.locator('.netos-recibo__pie')).toContainText('Tope usado: 900.000,00 para lo del mes y 450.000,00 para el SAC, que es la mitad.');
});
