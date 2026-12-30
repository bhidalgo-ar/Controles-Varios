// tablero.spec.js — La solapa «Controles», lo primero que se ve de una corrida (D-222): una línea por control, los que tienen
// casos arriba y los que dieron bien abajo, y adentro elegir, filtrar y responder varios juntos.
import { test, expect } from '@playwright/test';
import { guardarCorridaConAvisos } from './helpers/corridaConAvisos.js';
import { guardarCorridaPorEtapa } from './helpers/corridaPorEtapa.js';
import { guardarCorridaPorTipo } from './helpers/corridasPorTipo.js';

const linea = (page, id) => page.locator(`.tablero__linea[data-abrir="${id}"]`);
const legajos = (page) => page.locator('.tablero__tabla .casos__num');
const pestania = (page, id) => page.locator(`[data-grupo="${id}"]`);
const decisiones = (page) => page.evaluate(async () => (await (await import('/js/db.js')).getControlRun(Number(location.hash.split('/').pop()))).decisiones || []);
async function abrir(page, armar, opciones) {
  await page.goto('/');
  const url = await armar(page, opciones);
  await page.goto(url);
  await expect(page.locator('.tablero__cierre')).toBeVisible();
  return url;
}
const abrirDotacion = async (page) => {
  const url = await abrir(page, guardarCorridaConAvisos, { controles: ['m4p_dotacion'], altas: 12 });
  await linea(page, 'm4p_dotacion').click();
  await expect(legajos(page)).toHaveCount(12);
  return url;
};

test('una línea por control: los que hay que resolver arriba y los que dieron bien abajo, por etapa', async ({ page }) => {
  await abrir(page, guardarCorridaPorEtapa, { conPost: true });
  await expect(page.locator('.tablero__cierre h2')).toHaveText('Faltan resolver 4 casos en 3 controles');
  await expect(page.locator('.tablero__grupo h3')).toHaveText(['Para resolver 3', 'Dieron bien 2']);
  // En cada grupo, por momento de la nómina y no por color: el rojo de Netos no pasa adelante del amarillo de Dotación (D-228).
  await expect(page.locator('.tablero__grupo').first().locator('strong')).toHaveText(['Dotación', 'Variación de netos', 'Acreditación bancaria']);
  await expect(page.locator('.tablero__grupo').last().locator('strong')).toHaveText([/^Vencimientos/, 'Aportes con tope']);
  await expect(linea(page, 'm4p_netos')).toContainText('2 de 78 legajos');
  await expect(linea(page, 'm4p_vencimientos')).toContainText('Se miraron 78 legajos');

  // Debajo de cada filtro, cuántos de los suyos dieron bien.
  await expect(page.locator('.tablero__etapa')).toHaveText([/Todos 5\s*2 bien/, /Pre nómina 2\s*1 bien/, /^Nómina 2\s*1 bien/, /Post nómina 1\s*0 bien/]);
  await expect(page.locator('[data-etapa-tablero="pre"] b')).toHaveAttribute('style', 'width:50%');
  await page.locator('[data-etapa-tablero="post"]').click();
  await expect(page.locator('.tablero__linea')).toHaveCount(1);
  await page.locator('[data-etapa-tablero=""]').click();
  await linea(page, 'm4p_vencimientos').click();
  await expect(page.locator('.tablero__cab')).toContainText('Se miraron 78 legajos: todos dieron bien.');
  await expect(page.locator('.tablero__pie')).toContainText('volvé a ejecutarla');   // una corrida que no guardó a los que dieron bien
});

test('en un control que dio bien se abre la cuenta de cada legajo', async ({ page }) => {
  await abrir(page, guardarCorridaPorEtapa, { conCuentas: true });
  await linea(page, 'm4p_concepto_falta').click();
  await expect(legajos(page)).toHaveCount(2);
  await expect(page.locator('.tablero__pie')).toHaveCount(0);
  const erviti = page.locator('.tablero__tabla tbody tr', { hasText: 'ERVITI WALTER' });
  await expect(erviti).toContainText('Este mes también cobró los 2 conceptos que cobra todos los meses');
  await erviti.getByRole('button').click();
  await expect(page.locator('.casos__cuenta tbody tr').first()).toContainText('1000 Sueldo básico');
  await expect(page.locator('.casos__cuenta tbody tr').first()).toContainText('950.000,00');
});

test('se elige del legajo tanto al tanto, se responden juntos, se deshace y queda guardado', async ({ page }) => {
  await abrirDotacion(page);
  await page.getByLabel('Desde el legajo').fill('101');
  await page.getByLabel('Hasta el legajo').fill('104');
  await expect(legajos(page)).toHaveCount(4);
  await page.getByLabel('Elegir los 4 de la lista').click();
  const varias = page.locator('.tablero__acciones').getByRole('button', { name: 'Está bien' });
  await varias.click();
  await expect(page.locator('.tablero__ultima')).toContainText('4 filas: «Está bien».');
  await expect(legajos(page)).toHaveCount(8);   // respondido todo lo filtrado, vuelve la lista entera
  await expect(pestania(page, 'resueltos')).toContainText('4');
  await expect.poll(async () => (await decisiones(page)).length).toBe(4);

  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(legajos(page)).toHaveCount(12);
  expect(await decisiones(page)).toEqual([]);

  await page.getByLabel('Elegir 101').click();
  await page.getByLabel('Elegir 103').click({ modifiers: ['Shift'] });
  await expect(page.locator('.tablero__todos')).toContainText('3 elegidos de 12');
  await page.locator('.tablero__acciones').getByRole('button', { name: 'Lo corrijo' }).click();
  await expect(legajos(page)).toHaveCount(9);

  await page.reload();
  await expect(linea(page, 'm4p_dotacion')).toContainText('3 de 12');
  await page.locator('.tablero__corregir > summary').click();
  await expect(page.locator('.tablero__corregir tbody tr')).toHaveCount(3);
});

test('lo que se filtró afuera no se responde', async ({ page }) => {
  await abrirDotacion(page);
  await page.getByLabel('Elegir los 12 de la lista').click();
  await page.getByPlaceholder('Legajo o nombre').fill('105');
  await expect(legajos(page)).toHaveText(['105']);
  await expect(page.locator('.tablero__todos')).toContainText('1 elegido');
  await page.locator('.tablero__acciones').getByRole('button', { name: 'Está bien' }).click();
  await expect(legajos(page)).toHaveCount(11);
  expect((await decisiones(page)).length).toBe(1);
});

test('de a uno: se abre la cuenta, se responde y al terminar se marca como revisada', async ({ page }) => {
  await abrir(page, guardarCorridaConAvisos, { controles: ['m4p_dotacion'], altas: 2 });
  await linea(page, 'm4p_dotacion').click();
  await page.getByRole('button', { name: '101' }).first().click();
  await expect(page.locator('.casos__cuenta')).toContainText('Cómo lo calculó el control');
  for (const quedan of [1, 0]) {
    await page.locator('.tablero__resp').first().getByRole('button', { name: 'Está bien' }).click();
    if (quedan) await expect(legajos(page)).toHaveCount(quedan);
  }
  await expect(page.locator('.tablero__listo')).toContainText('Este control está resuelto.');
  await page.getByRole('button', { name: 'Volver a todos los controles' }).click();
  await expect(page.locator('.tablero__cierre h2')).toHaveText('Todos los casos están resueltos');
  await expect(page.locator('.tablero__grupo h3')).toHaveText(['Ya resueltos 1']);
  await page.getByRole('button', { name: 'Marcar como revisada' }).click();
  await expect(page.locator('#js-results-tabs')).toContainText('Revisada');
  await linea(page, 'm4p_dotacion').click();
  await expect(page.locator('.tablero')).toContainText('Para cambiar una respuesta, volvela a borrador.');
  await expect(page.locator('.tablero [data-responder], .tablero [data-varias]')).toHaveCount(0);
});

test('lo respondido acá es lo mismo del Detalle, y al volver sigue abierto donde estaba', async ({ page }) => {
  const url = await abrirDotacion(page);
  await page.getByLabel('Elegir los 12 de la lista').click();
  await page.locator('.tablero__acciones').getByRole('button', { name: 'Está bien' }).click();
  await expect(page.locator('.tablero__listo')).toBeVisible();
  await page.getByRole('button', { name: 'Ver en el Detalle' }).click();
  await expect(page.locator('.control-card[data-control-id="m4p_dotacion"] .casos__revision')).toContainText('12 de 12 con respuesta');

  await page.locator('[data-tab="controles"]').click();
  await page.goto('/#/');
  await expect(page.locator('.home-table')).toBeVisible();
  await page.goto(url);
  await expect(page.locator('.tablero__cab h2')).toContainText('Dotación');
});

test('en el celular no hace falta correrse al costado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrirDotacion(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByLabel('Ordenar por').selectOption('legajo');
  await expect(legajos(page).first()).toHaveText('101');
});

test('el cuadradito de «Elegir todos» y los de la lista están en la misma línea, en la compu y en el celular', async ({ page }) => {
  await abrirDotacion(page);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const x = async (sel) => (await page.locator(sel).first().boundingBox()).x;
    expect(Math.abs(await x('[data-todos]') - await x('.tablero__tabla .tablero__tilde input'))).toBeLessThan(1);
  }
});

test('variación de netos: quién es, cuánto más cobró y por qué, sin abrir nada; y la cuenta por partes al abrirlo', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await abrir(page, guardarCorridaPorTipo, 'recibos');
  await linea(page, 'm4p_netos').click();
  await expect(page.locator('.tablero__tabla thead')).toContainText(/Neto de.Noviembre.2026/);
  // Qué compara el control está detrás del «?»: aparece al pasar por encima y se va al salir (D-231).
  const ayuda = page.locator('.tablero__titulo .help-popover__panel');
  await expect(ayuda).toBeHidden();
  await page.locator('.tablero__titulo .help-popover__btn').hover();
  await expect(ayuda).toContainText('contra el mes anterior. Marca a quien varía más del 10 %.');
  await page.mouse.move(0, 0);
  await expect(ayuda).toBeHidden();
  const caso = page.locator('.tablero__caso', { hasText: '1007' });
  await expect(caso.locator('.casos__legajo')).toContainText('ERVITI WALTER');
  await expect(caso.locator('.casos__legajo')).toContainText('Comercio · Vendedor A · Encargado de salón · 6 años de antigüedad');
  await expect(caso).toContainText('Cobró 1.104.210,00 más');
  await expect(caso.locator('.porque li b')).toHaveText(['Variables', 'Fijos o habituales', 'Retroactivos', 'Ganancias']);
  await expect(caso.locator('.porque li').first()).toHaveText(/Variables\s*Bono por objetivos\s*\+780\.000,00\s*Bono transporte\s*-110\.000,00/);
  await expect(caso.locator('.porque')).not.toContainText('portes');
  await expect(caso.locator('.liq')).toHaveCount(0);

  await caso.locator('[data-abre]').click();
  await expect(caso.locator('.liq__parte')).toContainText([/Fijos o habituales.*\+11,11 %/, /Variables.*\+387,36 %/, /Retroactivos.*nuevo/]);
  await expect(caso.locator('.liq__total')).toContainText('+1.104.210,00');
  // Las dos tablas van al lado y ocupan todo el ancho.
  const [izq, der, lista] = await Promise.all([caso.locator('.liq').first(), caso.locator('.liq').last(), page.locator('.tablero__tabla')].map(l => l.boundingBox()));
  expect(Math.abs(izq.y - der.y)).toBeLessThan(1);
  expect(der.x + der.width - izq.x).toBeGreaterThan(lista.width * 0.95);
  expect(lista.width).toBeGreaterThan(1500);

  await page.locator('[data-f="busca"]').fill('erviti');
  await expect(legajos(page)).toHaveText(['1007']);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
