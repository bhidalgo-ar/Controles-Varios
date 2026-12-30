// vistasPropias.spec.js — Lo que se mira distinto según qué cruza el control (D-160).
import { test, expect } from '@playwright/test';
import { guardarCorridaPorTipo } from './helpers/corridasPorTipo.js';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';
import { abrirCorrida, abrirPlanilla } from './helpers/resultados.js';

/** Abre la planilla completa del primer control de la corrida. */
const abrir = async (page, armar, ...args) => {
  await page.goto('/');
  await abrirCorrida(page, await armar(page, ...args));
  await abrirPlanilla(page, await page.locator('.tablero__linea').first().getAttribute('data-abrir'));
};

test('la diferencia se abre por concepto y se dibuja a su escala', async ({ page }) => {
  await abrir(page, guardarCorridaBrutos);
  await page.locator('.planilla__plegado > summary', { hasText: 'Gráficos' }).click();
  const filas = page.locator('.rsm-card--bridge .escalera__fila');
  await expect(filas).toHaveCount(3);
  await expect(filas.nth(0)).toContainText('-1.090.005,00');
  await expect(filas.nth(1)).toContainText('Sueldo básico');
  await expect(page.locator('.rsm-card--bridge .rsm-prop')).toHaveCount(0);
});

test('centros de costo: avisa los que se compensan y abre el detalle del centro', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'centros');
  const vista = page.locator('[data-vista-control]');
  await expect(vista.locator('.grilla tbody tr')).toHaveCount(3);
  await expect(vista.locator('.grilla__pares li')).toHaveCount(2);
  await expect(vista.locator('.grilla__pares li').first()).toContainText('lo que hay de más en Prensa (+612,00) es lo que falta en Sede social (-612,00)');
  await expect(vista.locator('.grilla__c--par')).toHaveCount(4);

  await vista.getByRole('button', { name: 'Prensa' }).click();
  await expect(page.locator('.planilla__tabla .tabs__panel:not([hidden])')).toBeVisible();
});

test('asiento que no cierra: encuentra el concepto sin contrapartida', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'asiento');
  const vista = page.locator('[data-vista-control]');
  await expect(vista).toContainText('Al Haber le faltan 96.000,00');
  await expect(vista.locator('.pruebas__si')).toHaveCount(1);
  await expect(vista.locator('.pruebas__si')).toContainText('el concepto 1200 SAC');
});

test('variación de netos: el corte se prueba ahí mismo y se guarda para el cliente', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'franja');
  const vista = page.locator('[data-vista-control]');
  await expect(vista.locator('.franja__p--on')).toHaveCount(5);
  await expect(vista.locator('.franja__texto')).toContainText('Hay que mirar 5 con el corte en 10 %. Fuera del dibujo: 1 sin neto el mes anterior');
  await expect(vista.locator('.franja__guardar')).toBeHidden();

  await vista.locator('input').fill('30');
  await expect(vista.locator('.franja__p--on')).toHaveCount(3);
  await vista.getByRole('button', { name: /Usar 30 % para este cliente/ }).click();
  await expect(vista.locator('.franja__guardar')).toContainText('Listo: desde la próxima corrida');
  const guardado = await page.evaluate(async () => (await (await import('/js/db.js')).getControlConfig('BANFIELD', 'm4p_parametros')).params);
  expect(guardado).toEqual({ cliente: { umbral_neto_pct: 30 } });
});

test('dotación: la cuenta paso por paso dice cuántos faltan', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'dotacion');
  const vista = page.locator('[data-vista-control]');
  await expect(vista).toContainText('Falta liquidar 1');
  await expect(vista.locator('.riel li')).toHaveCount(6);
});

test('vencimientos: el calendario agrupa por día y abre quiénes son', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'fechas');
  const vista = page.locator('[data-vista-control]');
  await expect(vista.locator('.cal')).toHaveCount(2);
  await expect(vista).toContainText('1 cae en fin de semana o feriado');
  await expect(vista).toContainText('1 de «Plazo fijo sin fecha de fin»');
  await vista.locator('[data-dia="2026-11-13"]').click();
  await expect(vista.locator('.cal__dia')).toContainText('2 Fin de contrato: 1001, 1002');
  await vista.locator('.cal__dia').getByRole('button', { name: '1002' }).click();
});

test('novedades: con los dos controles en la corrida, el recorrido va de la planilla a lo liquidado', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'novedades');
  const vista = page.locator('[data-vista-control]');
  await expect(vista.locator('.recorrido dt')).toHaveText(['Pedidas', 'Cargadas', 'Liquidadas']);
  await expect(vista.locator('.recorrido dd')).toHaveText(['126', '121', '117']);
  await expect(vista.locator('[data-grupo]')).toHaveText(['Pedidas y sin cargar: 5', 'Cargadas con otro valor: 1', 'Cargadas y sin liquidar: 3',
    'Cargadas que nadie pidió: 1', 'Otras cargadas y sin liquidar: 2', 'Cargadas que no se pudo ver si se liquidaron: 1']);
  await vista.getByRole('button', { name: 'Cargadas que nadie pidió' }).click();
  await expect(vista.locator('.cal__dia [data-caso]')).toHaveText(['1200']);
});

test('un control que arma un archivo dice qué mirar antes de mandarlo y lleva a bajarlo', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'archivo');
  const vista = page.locator('[data-vista-control]');
  await expect(vista).toContainText('Hay 1 punto para mirar');
  await expect(vista.locator('.entrega li').first()).toHaveText(/Legajos sin FECHA_ALTA\s*2/);
  await expect(vista.locator('.entrega li', { hasText: 'Total SAL_BASE' })).toContainText('10.000,00');
  await vista.getByRole('button', { name: 'Ver el archivo y bajarlo' }).click();
  await expect(page.locator('.planilla table').first()).toBeVisible();
});

test('variación de netos: la liquidación del legajo, hacia abajo, en la revisión y en la planilla', async ({ page }) => {
  await abrir(page, guardarCorridaPorTipo, 'recibos');
  await page.locator('[data-k="volver"]').click();
  await page.locator('.tablero [data-revisar]').click();
  const caso = page.locator('.revision__caso .liq-caso');
  await expect(caso).toHaveCount(1);
  await expect(caso.locator('summary').first()).toContainText('PALACIO RODRIGO');
  await expect(caso.locator('summary').first()).toContainText('Cobró 1.228.400,00 menos que en noviembre (-85,55 %)');
  await expect(caso.locator('.porque li')).toHaveText(/Sueldo básico\s*-1\.350\.000,00/);
  await expect(caso.locator('.liq').first()).toBeVisible();

  await page.locator('.tablero [data-revisar]').click();
  await abrirPlanilla(page, 'm4p_netos');
  // Tocar un punto del gráfico lleva a la liquidación de ese legajo, ya abierta.
  await page.locator('.planilla circle[data-caso="1000"]').click();
  const ficha = page.locator('.planilla .ficha[data-ficha-id="1000"]');
  await expect(ficha.locator('.liq').first().locator('.liq__movio')).toHaveCount(1);
  await expect(ficha.locator('.liq').first().locator('.liq__movio')).toContainText('Horas extras al 100 %');
  await expect(ficha.locator('.liq__parte')).toContainText(['Fijos o habituales', 'Variables', 'Anticipos']);
  await expect(ficha.locator('.liq__total')).toContainText('4.106.600,00');

  // En el celular nada se corre al costado.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => ficha.locator('.liq').evaluateAll(es => Math.max(...es.map(e => e.scrollWidth - e.clientWidth)))).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
