// paqueteAlCostado.spec.js — Lo ya cargado al costado, los parámetros a la vista, el F.572 del mes anterior y la barra
// mientras corre (D-229). Datos 100% inventados.

import { test, expect } from '@playwright/test';
import { carpetaPaquete } from './helpers/paqueteBanfield.js';
import { cuil, xml, zip } from '../helpers/ganancias.js';

async function abrir(page, mas) {
  await page.goto('/');
  await expect(page.locator('#js-app-root')).not.toBeEmpty();
  const id = await page.evaluate(async () => (await import('/js/db.js')).createClient('Banfield', '', { code: 'BANFIELD', sourceSystem: 'meta4' }));
  await page.goto(`/#/paquete-meta4/${id}`);
  await page.locator('.js-input').setInputFiles(carpetaPaquete(mas ? { mas } : {}));
  await expect(page.locator('.js-identificacion')).toBeVisible();
}
const guardado = (page) => page.evaluate(async () => (await (await import('/js/db.js')).getControlConfig('BANFIELD', 'm4p_parametros'))?.params ?? null);

test('lo cargado queda a la derecha, y en el celular arriba', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await abrir(page);
  const lado = page.locator('.paq-lado'), centro = page.locator('.paq-centro');
  await expect(lado).toContainText('Archivos cargados');
  await expect(lado.locator('#js-period')).toBeVisible();
  const [a, b] = [await lado.boundingBox(), await centro.boundingBox()];
  expect(a.x).toBeGreaterThan(b.x + b.width - 1);
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  // Un archivo que se carga deja de pedirse en el medio y pasa al costado.
  await expect(centro.locator('.js-archivo[data-kind="acreditacion"]')).toBeVisible();
  await centro.locator('.js-archivo[data-kind="acreditacion"] .js-archivo-input').setInputFiles({ name: 'banco.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await expect(lado.locator('.js-archivo[data-kind="acreditacion"]')).toContainText('banco.txt');
  await expect(centro.locator('.js-archivo[data-kind="acreditacion"]')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 800 });
  const [c, d] = [await lado.boundingBox(), await centro.boundingBox()];
  expect(c.y + c.height).toBeLessThanOrEqual(d.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('sin aportes sindicales liquidados dice que no aplica, en vez de reclamar las tablas de convenio', async ({ page }) => {
  await abrir(page);
  await expect(page.locator('.js-no-aplica')).toContainText('La parte sindical no aplica');
  const fila = page.locator('.js-control[data-control="m4p_contribuciones"]');
  await expect(fila.locator('> .paq-dato')).toHaveText('Sindical: no aplica');
  await expect(fila).not.toContainText('valores del convenio');
  // Al lado del nombre no hay más texto: el resto sale al pasar el mouse por el «?».
  await expect(fila.getByRole('dialog')).toBeHidden();
  await fila.locator('.help-popover__btn').hover();
  await expect(fila.getByRole('dialog')).toBeVisible();
  await expect(fila.getByRole('dialog')).toContainText('Qué no aplica');
});

test('los parámetros están a la vista: se tildan, se guardan solos y la explicación sale a pedido', async ({ page }) => {
  await abrir(page);
  const param = (n) => page.locator(`.js-param[data-param="${n}"]`);
  const cuil = param('acredita_por_cuil');
  await expect(cuil.locator('.js-param-check')).toBeVisible();
  const ayuda = cuil.getByRole('dialog', { name: 'Acreditación por CUIL' });
  await expect(ayuda).toBeHidden();
  await cuil.scrollIntoViewIfNeeded();
  await cuil.locator('.help-popover__btn').click();
  await expect(ayuda).toContainText('CUIL');
  await expect(ayuda).toBeVisible();
  await cuil.locator('.js-param-check').check();
  await expect.poll(() => guardado(page)).toMatchObject({ cliente: { acredita_por_cuil: true } });
  await cuil.locator('.js-param-valor').click();
  await cuil.locator('.js-param-motivo').fill('Cobra por CUIL');
  await cuil.locator('.js-param-motivo').press('Tab');
  await expect.poll(() => guardado(page)).toMatchObject({ motivos: { acredita_por_cuil: 'Cobra por CUIL' } });

  // Uno con importe: tildarlo abre el campo encima de la página, sin mover ninguna casilla. Vacío no guarda nada.
  const umbral = param('umbral_neto_pct');
  const alto = async () => (await page.locator('.js-parametros').boundingBox()).height;
  const antes = await alto();
  await umbral.locator('.js-param-check').check();
  await expect(umbral.locator('[data-m4p-param]')).toBeVisible();
  expect(await alto()).toBe(antes);
  await page.keyboard.press('Escape');
  await expect(umbral.locator('.js-param-check')).not.toBeChecked();
  await umbral.locator('.js-param-check').check();
  await umbral.locator('[data-m4p-param]').fill('150');
  await umbral.locator('[data-m4p-param]').press('Tab');
  await expect(umbral.getByRole('alert')).toContainText('No se guardó');
  await umbral.locator('[data-m4p-param]').fill('12,5');
  await umbral.locator('[data-m4p-param]').press('Tab');
  await expect.poll(() => guardado(page)).toMatchObject({ cliente: { umbral_neto_pct: 12.5 } });
  await expect(page.locator('.js-control[data-control="m4p_netos"]')).toContainText('12,5');

  await page.keyboard.press('Escape');
  await expect(umbral.locator('.js-param-valor')).toHaveText('12,5 %');

  // Destildar lo devuelve a lo habitual, y uno que viene tildado se guarda al destildarlo.
  await umbral.locator('.js-param-check').uncheck();
  await cuil.locator('.js-param-check').uncheck();
  await param('planilla_leer_debajo_del_total').locator('.js-param-check').uncheck();
  await expect.poll(() => guardado(page)).toEqual({ cliente: { planilla_leer_debajo_del_total: false }, empresas: {}, motivos: {} });
});

test('un parámetro para una sola empresa no toca el del cliente', async ({ page }) => {
  await abrir(page);
  await page.locator('#js-m4p-nivel').selectOption('B');
  await page.locator('.js-param[data-param="sin_acreditacion"] .js-param-check').check();
  await expect.poll(() => guardado(page)).toMatchObject({ cliente: {}, empresas: { B: { sin_acreditacion: true } } });
  await expect(page.locator('#js-m4p-nivel')).toHaveValue('B');
});

test('con el F.572 del mes se ofrece sumar el del mes anterior, y deja de ofrecerlo cuando está', async ({ page }) => {
  const ded = 'ID_EMPLEADO;CUIL;ANIO;FEC_PROCESO;FEC_ULT_PRES;ID_SOCIEDAD;ID_EMPRESA;CUOTMED\r\n';
  await abrir(page, { 'siradig_deducciones.csv': `${ded}1;${cuil(1)};2026;2026-11-10 00:00:00;2026-11-05 00:00:00;S1;A;10\r\n`, 'empleados.csv': `ID_EMPLEADO;CUIL\r\n1;${cuil(1)}\r\n` });
  const siradig = page.locator('.js-control[data-control="m4p_siradig"]');
  await expect(siradig).toHaveAttribute('data-estado', 'necesita_dato');
  const f572 = (nombre, bajada) => { const [z] = zip([xml(1)], { bajada, nombre }); return { name: nombre, mimeType: 'application/zip', buffer: Buffer.from(z.bytes) }; };
  await page.locator('.js-archivo[data-kind="siradig"] .js-archivo-input').setInputFiles(f572('noviembre.zip', '2026-11-20'));
  const anterior = page.locator('.js-f572-anterior');
  await expect(anterior).toContainText('qué cambió cada empleado');
  await expect(page.locator('.paq-centro')).not.toContainText('más vieja que la de la importación anterior');
  await anterior.locator('.js-archivo-input').setInputFiles(f572('repetido.zip', '2026-11-20'));
  await expect(anterior).toContainText('no son del mes anterior');
  await anterior.locator('.js-archivo-input').setInputFiles(f572('octubre.zip', '2026-10-20'));
  await expect(anterior).toHaveCount(0);
  await expect(page.locator('.paq-lado .js-archivo[data-kind="siradig"]')).toContainText('octubre.zip');
});

test('mientras corre muestra la barra y cada control apenas termina; el que se abre no se cierra solo', async ({ page }) => {
  await abrir(page);
  // Sin dibujo del navegador cada control espera un quinto de segundo: alcanza para abrir uno antes de que terminen.
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await page.locator('.js-run').click();
  await expect(page.locator('.paq-avance__txt')).toContainText(/\d de 8 controles/);
  await page.locator('.run-item [data-abrir]').first().click();
  await expect(page.locator('.run-item__detalle').first()).not.toBeEmpty();
  await expect(page.locator('.exec-progress')).toHaveAttribute('aria-valuenow', '8');
  await expect(page.locator('.paq-avance__txt')).toContainText('8 de 8 controles · Finalizado');
  await expect(page.locator('.run-card')).toHaveCount(8);
  await expect(page.locator('.run-item__detalle').first()).toBeVisible();
  await page.locator('.js-ver-resultados').click();
  await expect(page).toHaveURL(/#\/control-results\/\d+/);
});
