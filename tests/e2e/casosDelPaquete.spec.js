// casosDelPaquete.spec.js — La planilla de un control del paquete: tres vistas, responder por categoría y quién elige cómo se ve (D-221).
import { test, expect } from '@playwright/test';
import { guardarCorridaConAvisos } from './helpers/corridaConAvisos.js';
import { abrirPlanilla, planilla } from './helpers/resultados.js';

const ficha = (page) => planilla(page, 'm4p_dotacion');
async function abrirFicha(page) {
  // Al recargar queda donde estaba.
  await expect(page.locator('.tablero__cierre, .tablero__cab')).toBeVisible();
  if (await page.locator('.tablero__cierre').isVisible()) await abrirPlanilla(page, 'm4p_dotacion');
  await expect(ficha(page).locator('.casos__barra')).toBeVisible();
}
async function abrir(page) {
  await page.goto('/');
  await page.goto(await guardarCorridaConAvisos(page, { controles: ['m4p_dotacion'], altas: 12 }));
  await abrirFicha(page);
}

test('los casos iguales van juntos, se busca un legajo y «Todo junto» los muestra sin agrupar', async ({ page }) => {
  await abrir(page);
  const f = ficha(page);
  await expect(f.locator('.casos__cat')).toHaveCount(1);
  await expect(f.locator('.casos__cat .casos__n').first()).toContainText('12');
  await expect(f.locator('.casos__tabla .casos__legajo')).toHaveCount(10);
  await f.locator('[data-mas]').click();
  await expect(f.locator('.casos__tabla .casos__legajo')).toHaveCount(12);

  await f.getByRole('button', { name: 'Todo junto' }).click();
  await expect(f.locator('.casos__cuenta-filas')).toContainText('12 observaciones, en 12 legajos');
  await f.locator('.casos .table-search__input').fill('103');
  await expect(f.locator('.casos__cuenta-filas')).toContainText('1 de 12 observaciones');
  await expect(f.locator('.casos__legajo')).toHaveText(/103/);
});

test('se responde la categoría de una vez, uno puede quedar distinto, y el modo revisión lo sabe', async ({ page }) => {
  await abrir(page);
  const f = ficha(page), revision = f.locator('.casos__revision');
  await revision.locator('select').selectOption('bien');
  await expect(revision.getByRole('status')).toContainText('12 de 12 con respuesta');
  await f.getByRole('button', { name: 'Por legajo' }).click();
  await expect(f.locator('.casos__tabla .casos__legajo')).toHaveCount(12);
  await f.getByLabel('Respuesta de 101').selectOption('preguntar');
  await expect(f.getByLabel('Respuesta de 101')).toHaveValue('preguntar');
  await expect(f.getByLabel('Respuesta de 102')).toHaveValue('bien');

  await page.reload();
  await abrirFicha(page);
  await expect(f.getByLabel('Respuesta de 101')).toHaveValue('preguntar');
  await expect(f.getByLabel('Respuesta de 102')).toHaveValue('bien');
  await page.locator('.tablero__nav [data-volver]').click();
  await expect(page.locator('.tablero [data-revisar]')).not.toHaveText('Revisar de a uno');
});

test('arranca con la vista del cliente, cada uno la cambia para sí y puede volver', async ({ page }) => {
  await page.goto('/');
  await guardarCorridaConAvisos(page, { controles: ['m4p_dotacion'], altas: 12 });
  await page.evaluate(async () => {
    const db = await import('/js/db.js'), c = await db.getClientByCode('BANFIELD');
    await db.updateClient(c.id, { vistaResultados: { vista: 'cuadro', rojoPct: 80 } });
  });
  await abrir(page);
  const f = ficha(page), marcada = f.locator('[data-vista][aria-pressed="true"]');
  await expect(marcada).toHaveText('Cuadro resumen');
  await expect(f.locator('.casos__celda').first()).toHaveClass(/casos__n--warn/);   // 12 de 20 no pasan el 80 %
  await f.getByRole('button', { name: 'Todo junto' }).click();
  await page.reload();
  await abrirFicha(page);
  await expect(marcada).toHaveText('Todo junto');
  await f.getByRole('button', { name: 'Volver a la vista de ' }).click();
  await expect(marcada).toHaveText('Cuadro resumen');
});
