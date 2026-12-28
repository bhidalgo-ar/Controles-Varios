// corridaIncompleta.spec.js — Con la app real: lo que falta o no se puede leer se dice, y no tapa lo demás.
//
//   · el inicio mira todas las corridas del mes, y «Resultados» no abre otro mes;
//   · una corrida con parte de los controles sin guardar nombra a los que faltan y no dice «Listo para liberar»;
//   · un resultado viejo ilegible no impide abrir el de este mes, ni el checklist;
//   · el Excel lleva el estado del momento en que se exporta;
//   · borrar una corrida: sólo en borrador, y con confirmación.
import { test, expect } from '@playwright/test';
import { irAlResumen } from './helpers/solapaResumen.js';

const pad = (n) => String(n).padStart(2, '0');
const hoy = new Date();
const mes = (atras) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() - atras, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

/** Guarda corridas inventadas de Brutos (y lo que se pida) y devuelve sus ids. */
async function guardar(page, corridas) {
  await page.goto('/');
  return page.evaluate(async (corridas) => {
    const db = await import('/js/db.js');
    const { runBrutos } = await import('/js/controls/brutos.js');
    if (!await db.getClientByCode('BANFIELD')) await db.createClient('Banfield', '', { code: 'BANFIELD', sourceSystem: 'meta4' });
    const mapping = {
      brutos: { legajoColumn: 'L', salBaseColumn: 'S', aCuFutAumenColumn: 'A' },
      tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S', tabACuFutAumenColumn: 'A' },
    };
    const tab = [{ L: '1', N: 'SANGUINETTI JAVIER', S: 1000, A: 0 }, { L: '2', N: 'ALBELLA GUSTAVO', S: 2000, A: 0 }];
    const hacer = {
      brutosRojo: () => ['brutos', runBrutos([{ L: '1', S: 1500, A: 0 }, { L: '2', S: 2000, A: 0 }], tab, mapping)],
      brutosVerde: () => ['brutos', runBrutos([{ L: '1', S: 1000, A: 0 }, { L: '2', S: 2000, A: 0 }], tab, mapping)],
      brutosIlegible: () => ['brutos', { rows: null }],
      vacacionesVerde: () => ['m4p_vacaciones', { controlId: 'm4p_vacaciones', filas: [], notas: [], conteos: { evaluados: 2, alertas: 0 } }],
      vacacionesRoto: () => ['m4p_vacaciones', { roto: true, error: 'Se cortó al calcular' }],
    };
    const ids = [];
    for (const c of corridas) {
      const res = c.res.map(k => hacer[k]());
      const id = await db.createControlRun('BANFIELD', c.period, c.elegidos || res.map(([k]) => k));
      for (const [k, r] of res) await db.saveControlRunResults(id, k, r);
      ids.push(id);
      await new Promise(r => setTimeout(r, 5));   // que no compartan la hora
    }
    return ids;
  }, corridas);
}

const irA = async (page, hash) => { await page.goto(`/#${hash}`); await page.reload(); };

test('el inicio no pierde un rojo por correr después otro control, y no abre otro mes', async ({ page }) => {
  const [rojo] = await guardar(page, [
    { period: mes(0), res: ['brutosRojo'] },
    { period: mes(0), res: ['vacacionesVerde'] },
    { period: mes(0), res: [], elegidos: ['brutos'] },
  ]);
  await irA(page, '/');
  const fila = page.locator('.home-table__row');
  await expect(fila.locator('.home-table__status')).toHaveText(/1 control con diferencias/);

  await page.locator('#js-month-prev').click();
  await expect(fila.locator('.home-table__status')).toHaveText(/Sin correr este mes/);
  const boton = fila.locator('.js-results-btn');
  await expect(boton).toBeDisabled();
  await expect(boton).toHaveAttribute('title', /^No hay corridas de /);

  await page.locator('#js-month-next').click();
  await expect(fila.locator('.home-table__status')).toHaveText(/con diferencias/);
  await fila.locator('.js-next-btn').click();
  await expect(page).toHaveURL(new RegExp(`#/control-results/${rojo}$`));
});

test('una corrida incompleta nombra lo que falta y un resultado roto no la tira', async ({ page }) => {
  const [id] = await guardar(page, [{ period: mes(0), res: ['brutosVerde', 'vacacionesRoto'], elegidos: ['brutos', 'm4p_vacaciones', 'm4p_netos'] }]);
  await irA(page, `/control-results/${id}`);
  await expect(page.locator('.rsm-verdict__title')).toHaveText('Falta controlar');
  await expect(page.locator('#js-column-warnings')).toContainText('Falta 1 de los 3 controles que elegiste: Variación de netos');
  await expect(page.locator('#js-hero')).not.toContainText('Listo para liberar');
  await expect(page.locator('#js-hero')).toContainText('Se cortó al calcular. Volvé a correr este control.');
  await page.getByRole('tab', { name: 'Detalle' }).click();
  await expect(page.locator('[data-control-id="m4p_vacaciones"] .control-card__detail')).toContainText('Volvé a correr este control.');
});

test('una corrida vieja ilegible no impide abrir la de este mes ni el checklist', async ({ page }) => {
  const [, id] = await guardar(page, [{ period: mes(1), res: ['brutosIlegible'] }, { period: mes(0), res: ['brutosVerde'] }]);
  await irA(page, `/control-results/${id}`);
  await expect(page.locator('.rsm-verdict__title')).toHaveText('Listo para liberar');
  await page.goto('/');
  const cliente = await page.evaluate(async () => (await (await import('/js/db.js')).getClientByCode('BANFIELD')).id);
  await irA(page, `/checklist/${cliente}`);
  await page.locator('#js-include-drafts').check();
  await expect(page.locator('a.anio__celda--ok')).toHaveCount(1);
  // En enero el mes anterior está en la grilla del otro año.
  if (mes(1).slice(0, 4) !== mes(0).slice(0, 4)) await page.locator(`[data-anio="${mes(1).slice(0, 4)}"]`).click();
  await expect(page.locator('a.anio__celda--unchecked')).toHaveCount(1);
});

test('el JSON dice «Definitivo» si se marcó antes de exportar, y una definitiva no se puede borrar', async ({ page }) => {
  const [id, otra] = await guardar(page, [{ period: mes(0), res: ['brutosVerde'] }, { period: mes(0), res: ['brutosRojo'] }]);
  await irA(page, `/control-results/${id}`);
  await irAlResumen(page);
  await page.locator('[data-hero-definitive]').click();
  await expect(page.locator('[data-hero-definitive]')).toHaveText('Volver a borrador');

  await page.getByRole('button', { name: /Exportar corrida/ }).click();
  const [bajada] = await Promise.all([page.waitForEvent('download'), page.getByText('JSON de la corrida').click()]);
  const json = JSON.parse(await (await import('fs/promises')).readFile(await bajada.path(), 'utf8'));
  expect(json.corrida.estado).toBe('Definitivo');

  await page.getByText('Detalles de la corrida').first().click();
  await expect(page.locator('[data-run-delete]')).toBeDisabled();
  await expect(page.locator('.run-details__popover')).toContainText('primero volvela a borrador');

  await page.locator('[data-run-toggle-def]').click();
  await expect(page.locator('[data-hero-definitive]')).toHaveText('Marcar como revisado');
  await page.locator('.run-details > summary').click();
  await page.locator('[data-run-delete]').click();
  await expect(page.locator('.modal')).toContainText('No se puede deshacer');
  await page.locator('#js-confirm-cancel').click();
  await expect(page.locator('.rsm-verdict__title')).toHaveText('Listo para liberar');

  if (!await page.locator('[data-run-delete]').isVisible()) await page.locator('.run-details > summary').click();
  await page.locator('[data-run-delete]').click();
  await page.locator('#js-confirm-ok').click();
  await expect(page).toHaveURL(/#\/checklist\//);
  const quedan = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const runs = await db.getControlRuns('BANFIELD');
    return { runs: runs.map(r => r.id) };
  });
  expect(quedan.runs).toEqual([otra]);
});

test('el inicio junta por estado, busca y pinta los meses anteriores', async ({ page }) => {
  await guardar(page, [
    { period: mes(0), res: ['brutosRojo'] },
    { period: mes(1), res: ['brutosVerde'] },
  ]);
  await page.evaluate(async () => { const db = await import('/js/db.js'); await db.createClient('Taladro', '', { sourceSystem: 'axton' }); });
  await irA(page, '/');
  const fila = (nombre) => page.locator('.home-table__row', { hasText: nombre });
  await expect(page.locator('.home-table__row')).toHaveCount(2);
  await expect(fila('Banfield').locator('.js-next-btn')).toHaveText('Seguir revisando');
  await expect(fila('Taladro').locator('.js-next-btn')).toHaveText('Elegir controles');

  // El mes pasado cerró sin diferencias, éste no, y los de antes no se corrieron.
  await expect(fila('Banfield').locator('.home-mes--ok')).toHaveCount(1);
  await expect(fila('Banfield').locator('.home-mes').nth(4)).toHaveAttribute('title', /: sin diferencias$/);
  await expect(fila('Banfield').locator('.home-mes').nth(5)).toHaveClass(/home-mes--error/);
  await expect(fila('Banfield').locator('.home-mes').nth(3)).toHaveAttribute('title', /: sin correr$/);

  await page.locator('[data-filtro-grupo="empezar"]').click();
  await expect(fila('Banfield')).toBeHidden();
  await expect(fila('Taladro')).toBeVisible();
  await page.fill('#js-home-buscar', 'banf');
  await expect(page.locator('#js-home-nadie')).toBeVisible();
  await page.locator('[data-filtro-grupo="todos"]').click();
  await expect(fila('Banfield')).toBeVisible();
  await expect(fila('Taladro')).toBeHidden();
});

test('el alta muestra el código, avisa si ya hay un cliente parecido y se cierra con Escape', async ({ page }) => {
  await guardar(page, []);
  await irA(page, '/');
  await page.click('#js-new-client-btn');
  await expect(page.locator('#js-confirm-create')).toBeDisabled();
  await page.fill('#js-client-name', 'Banfield S.A.');
  await expect(page.locator('#js-client-code-preview')).toHaveText('Código: BANFIELD_S_A');
  await expect(page.locator('#js-client-parecido')).toContainText('Ya tenés un cliente parecido: Banfield.');
  await page.fill('#js-client-name', 'Banfield');
  await expect(page.locator('#js-client-code-preview')).toHaveText('Código: BANFIELD_2');
  await expect(page.locator('#js-confirm-create')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-overlay')).toHaveCount(0);
});
