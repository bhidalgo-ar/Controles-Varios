// inicio.spec.js — El Inicio: a qué corrida y a qué mes lleva cada botón, el buscador, e irse antes de que termine de cargar.
// Datos inventados.

import { test, expect } from '@playwright/test';

/** Un cliente con corridas de este mes. `corridas`: qué da Brutos en cada una y si ya está revisada. Devuelve sus ids. */
const sembrar = (page, nombre, code, corridas = []) => page.evaluate(async ([nombre, code, corridas]) => {
  const db = await import('/js/db.js');
  const { runBrutos } = await import('/js/controls/brutos.js');
  const { currentPeriod } = await import('/js/utils/dates.js');
  const mapa = { brutos: { legajoColumn: 'L', salBaseColumn: 'S', aCuFutAumenColumn: 'A' }, tab: { empleadoColumn: 'L', apellidoNombreColumn: 'N', tabSalBaseColumn: 'S', tabACuFutAumenColumn: 'A' } };
  const tab = [{ L: '1', N: 'SANGUINETTI JAVIER', S: 1000, A: 0 }, { L: '2', N: 'ALBELLA GUSTAVO', S: 2000, A: 0 }];
  const da = { rojo: 1500, verde: 1000, parcial: null };
  await db.createClient(nombre, '', { code, sourceSystem: 'meta4' });
  const ids = [];
  for (const { control = 'brutos', result, revisada } of corridas) {
    const run = await db.createControlRun(code, currentPeriod(), [control]);
    await db.saveControlRunResults(run, control, control === 'brutos' ? runBrutos([{ L: '1', S: da[result], A: 0 }, { L: '2', S: 2000, A: 0 }], tab, mapa)
      : { controlId: control, filas: [], notas: [], conteos: { evaluados: 2, alertas: 0 } });
    if (revisada) await db.updateControlRun(run, { isDefinitive: true });
    ids.push(run);
  }
  return { id: (await db.getClientByCode(code)).id, ids };
}, [nombre, code, corridas]);

const abrir = async (page) => { await page.goto('/'); await expect(page.locator('#js-first-client-btn')).toBeVisible(); };
const fila = (page, nombre) => page.locator('.home-table__row', { hasText: nombre });
const ir = (page, hash) => page.evaluate(h => { location.hash = h; }, hash);

/** Frena la lectura de los clientes y sus corridas hasta llamar a lo que devuelve: es la pantalla que tarda en cargar. */
async function frenarLectura(page) {
  await page.evaluate(async () => {
    const { db } = await import('/js/db.js');
    await new Promise(tomada => db.transaction('rw', db.clients, db.controlRuns, db.controlRunResults, () => { tomada(); return Dexie.waitFor(new Promise(r => { window.__soltar = r; }), 60000); }));
  });
  return () => page.evaluate(() => window.__soltar());
}

test('«Elegir controles» de un mes anterior abre ese mes', async ({ page }) => {
  await abrir(page);
  const { id } = await sembrar(page, 'Banfield', 'MARVAL');
  await page.reload();
  await expect(fila(page, 'Banfield').locator('.js-next-btn')).toHaveAttribute('href', `#/controls/${id}`);
  await page.click('#js-month-prev');
  await page.click('#js-month-prev');
  const mes = (await page.locator('#js-month-label').textContent()).trim();
  await expect(page.locator('.home-table__head')).toContainText(mes.split(' ')[0]);
  await fila(page, 'Banfield').locator('.js-next-btn').click();
  await expect(page.locator('#js-header-context')).toContainText(mes);
});

test('«Seguir revisando» abre la corrida que falta revisar, no la que ya está', async ({ page }) => {
  await abrir(page);
  const { ids: [roja, pendiente] } = await sembrar(page, 'Banfield', 'MARVAL', [{ result: 'rojo', revisada: true }, { control: 'm4p_vacaciones' }]);
  await page.reload();
  const sigue = fila(page, 'Banfield').locator('.js-next-btn');
  await expect(sigue).toHaveText('Seguir revisando');
  await expect(sigue).toHaveAttribute('href', `#/control-results/${pendiente}`);
  // El paquete queda a la vista aunque lo que siga sea otra cosa (D-217).
  await expect(fila(page, 'Banfield').locator('.js-subir-paquete')).toHaveText('Subir el paquete');
  // «Resultados del mes» sigue en la que explica el color (D-141).
  await fila(page, 'Banfield').locator('.js-menu-btn').click();
  await page.click('.js-results-btn');
  await expect(page).toHaveURL(new RegExp(`#/control-results/${roja}$`));
});

test('el estado del mes no queda tapado por los botones, y lo que va al lado del título está a su altura', async ({ page }) => {
  await abrir(page);
  await sembrar(page, 'Banfield', 'MARVAL', [{ result: 'rojo' }]);
  await page.reload();
  await expect(fila(page, 'Banfield').locator('.js-subir-paquete')).toBeVisible();
  // El texto más largo que arma la app: con diferencias, sin comparar y sin controlar.
  await fila(page, 'Banfield').locator('.home-table__status').evaluate(e => { e.lastChild.textContent = '1 control con diferencias, 3 sin comparar, 12 sin controlar'; });
  for (const width of [1332, 1090, 1024, 905]) {
    await page.setViewportSize({ width, height: 800 });
    const estado = await fila(page, 'Banfield').locator('.home-table__status').boundingBox();
    const boton = await fila(page, 'Banfield').locator('.js-next-btn').boundingBox();
    const menu = await fila(page, 'Banfield').locator('.js-menu-btn').boundingBox();
    const card = await page.locator('.home-table-card').boundingBox();
    expect(estado.x + estado.width, `ancho ${width}`).toBeLessThanOrEqual(boton.x);
    expect(menu.x + menu.width, `ancho ${width}`).toBeLessThanOrEqual(card.x + card.width);
  }
  const centro = (sel) => page.locator(sel).evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return b.y + b.height / 2; });
  expect(Math.abs(await centro('.page-actions__title h2') - await centro('#js-seed-version'))).toBeLessThan(3);
});

test('un mes que no comparó todo no dice que está dentro del umbral y nada más', async ({ page }) => {
  await abrir(page);
  await sembrar(page, 'Banfield', 'MARVAL', [{ result: 'parcial' }]);
  await page.reload();
  await expect(fila(page, 'Banfield').locator('.home-table__status')).toContainText('1 control sin comparar');
  await expect(fila(page, 'Banfield').locator('.home-mes').last()).toHaveAttribute('title', /no se pudo comparar todo/);
  await expect(page.locator('.home-leyenda')).toContainText('pocas diferencias o avisos');
});

test('el buscador encuentra con o sin acento', async ({ page }) => {
  await abrir(page);
  await sembrar(page, 'Perfumería Banfield', 'PERFU');
  await sembrar(page, 'Taladro', 'TALADRO');
  await page.reload();
  for (const busca of ['perfumeria', 'PERFUMERÍA']) {
    await page.fill('#js-home-buscar', busca);
    await expect(fila(page, 'Taladro')).toBeHidden();
    await expect(fila(page, 'Perfumería')).toBeVisible();
  }
});

for (const [pantalla, hash] of [['una corrida', d => `#/control-results/${d.ids[0]}`], ['el estado mensual', d => `#/checklist/${d.id}`], ['los agrupadores', d => `#/client/${d.id}/groupers`]]) {
  test(`salir de ${pantalla} antes de que cargue deja el Inicio entero`, async ({ page }) => {
    const errores = [];
    page.on('pageerror', e => errores.push(e.message));
    await abrir(page);
    const datos = await sembrar(page, 'Banfield', 'MARVAL', [{ result: 'rojo' }]);
    await page.reload();
    await expect(fila(page, 'Banfield')).toBeVisible();
    const soltar = await frenarLectura(page);
    await ir(page, hash(datos));
    await expect(page.locator('#js-month-label')).toHaveCount(0);
    await ir(page, '#/');
    await expect(page.locator('#js-month-label')).toBeVisible();
    await soltar();
    await expect(fila(page, 'Banfield')).toBeVisible();
    // La otra pantalla sigue leyendo un rato más: se espera a que termine para ver que no dibujó nada.
    await page.evaluate(async () => { const { db } = await import('/js/db.js'); for (let i = 0; i < 20; i++) { await db.controlRunResults.toArray(); await new Promise(r => setTimeout(r, 20)); } });
    await expect(page.locator('#js-month-label')).toBeVisible();
    await expect(page.locator('#js-header-nav')).toBeEmpty();
    await expect(page.locator('.alert--danger')).toHaveCount(0);
    await expect(page.locator('#js-app-root > .page-content')).toHaveCount(1);
    await expect(fila(page, 'Banfield')).toBeVisible();
    expect(errores).toEqual([]);
  });
}

test('si el Inicio falla, el link del error lo vuelve a intentar', async ({ page }) => {
  await abrir(page);
  await sembrar(page, 'Banfield', 'MARVAL');
  await ir(page, '#/admin');
  await expect(page.locator('#js-admin-password-form')).toBeVisible();
  await page.evaluate(async () => { const { db } = await import('/js/db.js'); db.clients.orderBy = () => { throw new Error('se rompió'); }; });
  await ir(page, '#/');
  await expect(page.locator('.alert--danger')).toContainText('No se pudo abrir esta pantalla');
  await expect(page.locator('.alert--danger')).not.toContainText('se rompió');   // el texto técnico no se muestra (D-216)
  await page.evaluate(async () => { const { db } = await import('/js/db.js'); delete db.clients.orderBy; });
  await page.locator('.alert--danger a').click();
  await expect(fila(page, 'Banfield')).toBeVisible();
});
