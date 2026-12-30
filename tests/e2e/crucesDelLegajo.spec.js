// crucesDelLegajo.spec.js — Buscar un control por su nombre y ver, en un caso, qué dio el mismo legajo en los demás (D-238).
import { test, expect } from '@playwright/test';
import { guardarCorridaConCruces } from './helpers/corridaConCruces.js';

const lineas = (page) => page.locator('.tablero__linea');
const buscador = (page) => page.getByLabel('Buscar un control');
async function abrir(page, opciones) {
  await page.goto('/');
  await page.goto(await guardarCorridaConCruces(page, opciones));
  await expect(page.locator('.tablero__cierre')).toBeVisible();
}
const abrirCaso = async (page, legajo) => {
  await page.locator('.tablero__linea[data-abrir="m4p_netos"]').click();
  await page.locator('.casos__legajo', { hasText: legajo }).click();
  await expect(page.locator('.cruces')).toBeVisible();
};

test('se busca un control por su nombre, también entre los que dieron bien, y por tema', async ({ page }) => {
  await abrir(page);
  await buscador(page).fill('dotac');
  await expect(lineas(page)).toHaveCount(1);
  await expect(lineas(page)).toBeVisible();   // dio bien: estaba plegado
  await expect(lineas(page)).toContainText('Dotación');
  await expect(buscador(page)).toBeFocused();
  await buscador(page).fill('ig');
  await expect(lineas(page).locator('strong')).toHaveCount(4);
  await expect(lineas(page).locator('strong', { hasText: 'SIRADIG' })).toBeVisible();
  await buscador(page).fill('zzz');
  await expect(page.locator('.casos__nada')).toHaveText('Ningún control de esta corrida se llama así.');
  await page.locator('[data-etapa-tablero=""]').click();
  await expect(buscador(page)).toHaveValue('');
  await expect(lineas(page)).toHaveCount(7);
});

test('en un caso se abre lo que dio el legajo en otro control, sin salir', async ({ page }) => {
  await abrir(page);
  await abrirCaso(page, '1007');
  const cruces = page.locator('.cruces');
  await expect(cruces.locator('[data-cruce]')).toHaveCount(6);
  await expect(cruces.locator('[data-cruce="m4p_cargas_familia"] .status-dot')).toHaveClass(/status-dot--error/);
  await expect(cruces.locator('[data-cruce="m4p_ganancias_variaciones"] .status-dot')).toHaveClass(/status-dot--warn/);
  await cruces.locator('[data-cruce="m4p_siradig"]').click();
  await expect(cruces.locator('.cruces__adentro tbody tr', { hasText: 'Alquileres' })).toContainText('5.400.000,00');
  await expect(page.locator('.tablero__cab h2')).toContainText('Variación de netos');
  await cruces.locator('[data-cruce="m4p_ganancias_impuesto"]').click();
  await expect(cruces.locator('.cruces__adentro')).toHaveCount(1);
  await expect(cruces.locator('.cruces__adentro')).toContainText('Retención del mes');
  await cruces.locator('[data-cruce="m4p_ganancias_impuesto"]').click();
  await expect(cruces.locator('.cruces__adentro')).toHaveCount(0);
});

test('varios renglones del legajo van en una sola tabla, con la causa arriba, de quién es y de dónde sale', async ({ page }) => {
  await abrir(page);
  await abrirCaso(page, '1007');
  await page.locator('[data-cruce="m4p_ganancias_variaciones"]').click();
  const panel = page.locator('.cruces__adentro');
  await expect(panel.locator('.cruces__cab')).toContainText('Legajo 1007');
  await expect(panel).toBeInViewport({ ratio: 0.7 });
  await expect(panel.locator('table')).toHaveCount(3);
  await expect(panel.locator('table').first().locator('tbody tr')).toHaveCount(6);
  await expect(panel.locator('tbody tr', { hasText: 'Bruto gravado' })).toContainText('1.487.000,00');
  await expect(panel.locator('tbody tr', { hasText: 'imputado a 11/2026' })).toContainText('330.000,00');
  await expect(panel.getByText('Causa posible')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Ir al control' }).click();
  await expect(page.locator('.tablero__tabla .casos__num')).toHaveText(['1007']);
  await expect(page.locator('.casos__cuenta')).toContainText('Bono por objetivos');
});

test('Ganancias va por empleado o por problema, y se responde el legajo entero', async ({ page }) => {
  await abrir(page);
  await page.locator('.tablero__linea[data-abrir="m4p_ganancias_variaciones"]').click();
  await expect(page.locator('.tablero__tabla .casos__num')).toHaveText(['1007', '1005', '1000']);
  await page.getByRole('button', { name: 'Problema', exact: true }).click();
  await expect(page.locator('.tablero__problema th')).toHaveText([/Sin causa a la vista 1 legajo/, /Cambió un concepto 1 legajo/, /Distinta cantidad de liquidaciones 1 legajo/]);
  await page.getByLabel('Elegir todos: Cambió un concepto').check();
  await page.locator('[data-varias="bien"]').click();
  await expect(page.locator('.tablero__ultima')).toContainText('1007');
  await expect(page.locator('[data-grupo="falta"]')).toContainText('2');
  // La respuesta del legajo es la de cada renglón: la planilla la muestra respondida.
  await page.locator('[data-grupo="planilla"]').click();
  await page.getByRole('button', { name: 'Por legajo' }).click();
  await expect(page.getByLabel('Respuesta de 1007')).toHaveValue('bien');
  await expect(page.getByLabel('Respuesta de 1005')).toHaveValue('');
});

test('se va al otro control con el legajo puesto y se vuelve al caso como estaba', async ({ page }) => {
  await abrir(page);
  await abrirCaso(page, '1007');
  await page.locator('[data-cruce="m4p_siradig"]').click();
  await page.getByRole('button', { name: 'Ir al control' }).click();
  await expect(page.locator('.tablero__cab h2')).toContainText('SIRADIG');
  await expect(page.locator('.tablero__tabla .casos__num')).toHaveText(['1007']);
  await page.getByRole('button', { name: '← Variación de netos, legajo 1007' }).click();
  await expect(page.locator('.tablero__cab h2')).toContainText('Variación de netos');
  await expect(page.locator('.cruces__adentro')).toContainText('Alquileres');
  await expect(page.locator('[data-vuelve-al-caso]')).toHaveCount(0);
});

test('sin el ZIP de ARCA lo dice en el caso', async ({ page }) => {
  await abrir(page, { sinF572: true });
  await abrirCaso(page, '1007');
  await expect(page.locator('.cruces__nota')).toContainText('falta subir el ZIP de ARCA');
  await expect(page.locator('[data-cruce="m4p_siradig"]')).toHaveCount(0);
});
