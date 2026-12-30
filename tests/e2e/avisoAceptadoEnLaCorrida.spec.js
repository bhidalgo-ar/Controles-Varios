// avisoAceptadoEnLaCorrida.spec.js — Lo que el liquidador ya aceptó en otra corrida se ve igual apenas termina la nueva,
// en la tarjeta y en la ejecución rápida. Lo guardado sigue siendo lo que calculó el control.
import { test, expect } from '@playwright/test';
import XLSX from 'xlsx';
import { abrirControl } from './helpers/resultados.js';

const TITULOS = ['Legajo', 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Egreso', 'Nro', 'Acumulador', 'Operacion', 'Valor'];
const crudo = (name, gente) => {
  const filas = gente.flatMap(([legajo, nombre]) => [['SUMA', 1200000], ['', 300000]].map(([op, valor]) => [legajo, nombre, '1', '', '', 1100, 'GANANCIA', op, valor]));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([TITULOS, ...filas]), 'Hoja1');
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
};

async function correr(page, id, { rapida }) {
  await page.goto('/#/');   // la ejecución rápida termina en la misma dirección en la que empieza
  await page.goto(`/#/controls/${id}`);
  const control = page.locator('#js-control-rows [data-ctrl="acumuladores_ganancias"]');
  await expect(control).toBeVisible();
  // Desde la segunda corrida ya viene marcado, por ser el de la última vez.
  if (await control.getAttribute('aria-pressed') === 'false') await control.click();
  await page.locator('#js-next-btn').click();
  await page.locator('#js-step-content input[type=file]').first().setInputFiles([
    crudo('repacumuladores.20261015.xlsx', [['1', 'SANGUINETTI JAVIER'], ['2', 'ALBELLA GUSTAVO']]),
    crudo('repacumuladores.20261115.xlsx', [['1', 'SANGUINETTI JAVIER']]),
  ]);
  await expect(page.locator('[data-acum-entry="ok"]')).toHaveCount(2);
  await page.locator('#js-next-btn').click();
  await page.locator('#js-period-select').selectOption('2026-11');
  await page.locator('#js-quick-run').setChecked(rapida);
  await page.locator('#js-execute-btn').click();
  await expect(page.locator('#js-run-results')).toBeVisible();
}

test('un aviso aceptado no vuelve a pintar la corrida siguiente, ni en la tarjeta ni en la ejecución rápida', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#js-app-root')).not.toBeEmpty();
  const id = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    await db.createClient('Banfield', '', { code: 'BANFIELD', sourceSystem: 'axton' });
    return (await db.getClientByCode('BANFIELD')).id;
  });

  await correr(page, id, { rapida: false });
  await expect(page.locator('#js-app-root')).toContainText('1 control en amarillo');
  await page.locator('#js-run-results').click();
  await abrirControl(page, 'acumuladores_ganancias');
  await page.locator('.tablero [data-aceptar]').getByRole('button', { name: /^Aceptar/ }).click();
  await expect(page.locator('.tablero [data-aceptar]').getByRole('button', { name: /^Volver a marcar/ })).toBeVisible();

  // Este control arma un archivo: sin nada pendiente no lleva color.
  await correr(page, id, { rapida: true });
  await expect(page.locator('#js-app-root')).toContainText('Acumuladores Ganancias');
  await expect(page.locator('#js-app-root')).not.toContainText('en amarillo');
  await expect(page.locator('#js-app-root')).not.toContainText('quedaron empleados afuera');
  await page.locator('#js-run-results').click();
  await expect(page.locator('body')).toContainText('sólo incluye controles de generación de reporte');
  await page.locator('#js-inline-results').getByRole('tab', { name: 'Resumen' }).click();
  await expect(page.locator('#js-inline-results')).toContainText('Aceptado por el liquidador');

  await correr(page, id, { rapida: false });
  await expect(page.locator('#js-app-root')).not.toContainText('en amarillo');
  await page.locator('#js-run-results').click();
  await abrirControl(page, 'acumuladores_ganancias');
  await expect(page.locator('.app-header .results-header-ctx > .status-dot')).toHaveClass(/status-dot--neutral/);
  // Se guardó lo que calculó el control y no lo que se mostró: al volver a marcarlo, el amarillo vuelve.
  await page.locator('.tablero [data-aceptar]').getByRole('button', { name: /^Volver a marcar/ }).click();
  await expect(page.locator('.app-header .results-header-ctx > .status-dot')).toHaveClass(/status-dot--warn/);
});
