// novedadesImportador.spec.js — La pantalla del generador de importador de
// novedades (N1 · Axton, D-070) en un navegador real.
//
// Lo que se verifica acá y no en el test de unidad: que el Resumen y la Planilla
// se dibujen de verdad, que la celda `cantidad$importe` se vea en pantalla tal
// como va a salir al archivo —es lo único que le confirma al analista qué va a
// subir a Axton—, que lo que quedó afuera se lea con su motivo, y que todo se lea
// en los tres temas. Fixture con datos inventados.

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/e2e/fixtures/novedadesImportador.html';

test.beforeEach(async ({ page }) => {
  const errores = [];
  page.on('pageerror', e => errores.push(String(e)));
  page.__errores = errores;
  await page.goto(FIXTURE);
  await page.waitForFunction(() => window.__listo);
});

test('el Resumen muestra el veredicto, las tarjetas, lo que quedó afuera y los chequeos', async ({ page }) => {
  await expect(page.locator('.rb-verdict')).toBeVisible();
  // 5 tarjetas: legajos, conceptos, novedades que entran, quedó afuera, y la de
  // la comparación contra el importador ya armado.
  await expect(page.locator('.rb-tile')).toHaveCount(5);

  // Lo que quedó afuera sale con su motivo, no como un conteo suelto.
  const issues = page.locator('.rb-issues .rb-issue');
  expect(await issues.count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.rb-issues').first()).toContainText('sin código');

  // Los chequeos de armado: cuadre de importes, de cantidades, columnas con
  // concepto, unidad organizativa y comparación contra el armado.
  expect(await page.locator('.rb-chk').count()).toBeGreaterThanOrEqual(5);

  // El botón de descarga del importador está en el Resumen: es el entregable.
  await expect(page.locator('[data-f2-download]')).toBeVisible();
  await expect(page.locator('[data-f2-download]')).toContainText('F2');
  expect(page.__errores).toEqual([]);
});

test('la Planilla muestra el importador tal como va a salir, con el formato cantidad$importe', async ({ page }) => {
  await page.locator('[role="tab"]', { hasText: 'Planilla' }).click();
  const tabla = page.locator('table.data-table');
  await expect(tabla).toBeVisible();

  const celdas = await tabla.locator('tbody td').allInnerTexts();
  // La celda del importador: cantidad y importe pegados con $, coma decimal.
  expect(celdas.some(t => /^\d+\$[\d.,]+$/.test(t.trim()))).toBe(true);
  // Una cantidad suelta sale como número, sin un importe inventado al lado.
  expect(celdas.some(t => /^\d+$/.test(t.trim()))).toBe(true);
  // La celda vacía queda vacía: no viaja un 0,00 al importador.
  expect(celdas.filter(t => t.trim() === '0,00').length).toBe(0);
});

test('las cuatro vistas de la Planilla se dibujan, cada una con su barra estándar', async ({ page }) => {
  await page.locator('[role="tab"]', { hasText: 'Planilla' }).click();
  const tabla = page.locator('table.data-table:visible');

  for (const vista of ['Totales por concepto', 'Quedó afuera', 'Contra el F2 armado', 'Lo que entra al importador']) {
    await page.locator('[role="tab"]').filter({ hasText: vista }).click();
    await expect(tabla).toBeVisible();
    // Los cinco chips del estándar, en cada una de las cuatro (§3).
    await expect(page.locator('.results-chip:visible')).toHaveCount(5);
  }

  // "Contra el F2 armado" ordena las columnas en bandas: lo que arma la app
  // contra el F2 que ya estaba, y la diferencia.
  await page.locator('[role="tab"]').filter({ hasText: 'Contra el F2 armado' }).click();
  // La barra arranca filtrada en "Con diferencia" cuando hay alguna (§3): para
  // ver también lo que falta de un lado hay que volver a "Todos".
  await page.locator('.results-chip:visible', { hasText: 'Todos' }).click();
  await expect(tabla.locator('thead')).toContainText('Generado');
  await expect(tabla.locator('thead')).toContainText('Importador armado');
  await expect(tabla.locator('thead')).toContainText('Δ importe');
  // La novedad que está de un solo lado NO es una diferencia de importe: es que
  // falta un lado, y sale así en vez de como un cero.
  await expect(tabla.locator('tbody')).toContainText('falta de un lado');

  // Y la de totales cierra con su fila de TOTAL nombrando la unidad (D-058/D-060).
  await page.locator('[role="tab"]').filter({ hasText: 'Totales por concepto' }).click();
  await page.locator('.results-chip:visible', { hasText: 'Todos' }).click();
  await expect(tabla.locator('tfoot')).toContainText('conceptos');
  expect(page.__errores).toEqual([]);
});

// Los tres temas — la pantalla se recorre en los tres antes de darla por cerrada
// (D-059). Acá se verifica lo que un screenshot no puede afirmar solo: que el
// veredicto y el caso de lo que quedó afuera —el texto que el analista tiene que
// poder leer antes de subir el archivo— tengan contraste suficiente contra su
// fondo en cada tema, y que el botón de descarga quede pintado. El `__why` de
// abajo va en `--t3` a 11,5 px: ese par es del sistema de diseño, lo comparten
// las listas de casos de todos los controles y se mide donde se define.
for (const tema of ['sobrio', 'intenso', 'oscuro']) {
  test(`${tema}: el veredicto y los casos de lo que quedó afuera se leen`, async ({ page }) => {
    await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), tema);

    for (const sel of ['.rb-verdict h3', '.rb-issue__what', '.rb-issue__who']) {
      const contraste = await page.locator(sel).first().evaluate((el) => {
        const lum = (c) => {
          const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        let fondo = 'rgb(255, 255, 255)';
        for (let n = el; n; n = n.parentElement) {
          const bg = getComputedStyle(n).backgroundColor;
          if (bg && !bg.startsWith('rgba(0, 0, 0, 0)')) { fondo = bg; break; }
        }
        const a = lum(getComputedStyle(el).color), b = lum(fondo);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      // 4,5:1 es AA para texto normal.
      expect(contraste).toBeGreaterThanOrEqual(4.5);
    }

    // El botón de descarga: que esté pintado en el tema (no transparente sobre
    // transparente). El par de colores de `.btn--primary` es del sistema de
    // diseño y se mide donde se define, no acá.
    const bg = await page.locator('[data-f2-download]').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(bg.startsWith('rgba(0, 0, 0, 0)')).toBe(false);
  });
}

test('con una planilla por unidad organizativa, sale un importador por cada una', async ({ page }) => {
  await page.goto(`${FIXTURE}?varias`);
  await page.waitForFunction(() => window.__listo);

  // Un botón por unidad, con lo que lleva y de qué planilla sale: a Axton se suben de a uno.
  const botones = page.locator('[data-f2-download]');
  await expect(botones).toHaveText(['Descargar CHOFERES', 'Descargar FUERA DE CONVENIO']);
  await expect(page.locator('#host')).toContainText('sin número de unidad');
  await expect(page.locator('.rb-issue').filter({ hasText: 'en los dos importadores' })).toContainText('choferes.xlsx y fuera de convenio.xlsx');

  // La planilla dice de qué unidad es cada legajo y deja quedarse con una sola.
  await page.locator('[role="tab"]', { hasText: 'Planilla' }).click();
  const tabla = page.locator('table.data-table:visible');
  await expect(tabla.locator('thead')).toContainText('Unidad');
  await expect(tabla.locator('tbody')).toContainText('CHOFERES y FUERA DE CONVENIO');
  expect(page.__errores).toEqual([]);
});

test('el importador ya armado propone qué hacer con cada concepto, y alcanza con «Usar esto»', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/novedadesImportadorConfig.html');
  await page.waitForFunction(() => window.__listo);

  // Con algo para contestar se abre solo.
  const boton = page.locator('[data-nov-aplicar]');
  await expect(boton).toBeVisible();
  const propuesta = page.locator('.alert--info');
  await expect(propuesta).toContainText('520400 (Adicional Función)');
  await expect(propuesta).toContainText('La columna «Horas nocturnas» es el concepto 1210');
  await expect(propuesta).toContainText('No va: 1000 (Básico)');

  await boton.click();
  await expect(propuesta).toHaveCount(0);
  await expect(page.locator('[data-nov-trato="520400"]')).toHaveValue('importe');
  await expect(page.locator('[data-nov-trato="1000"]')).toHaveValue('no_va');
  expect(await page.evaluate(() => window.__config)).toMatchObject({
    tratamiento: { 520400: 'importe', 1000: 'no_va' }, codigoPorRotulo: { 'HORAS NOCTURNAS': '1210' }, cerosNoVan: false,
  });

  // Una columna resuelta por nombre también se decide abajo.
  await expect(page.locator('[data-nov-trato="1210"]')).toBeVisible();

  // Se puede cambiar a mano, y volver a «Como está escrito» no deja nada guardado.
  await page.locator('[data-nov-trato="1000"]').selectOption('');
  expect(await page.evaluate(() => window.__config.tratamiento)).toEqual({ 520400: 'importe' });
  await expect(propuesta).toHaveCount(0);

  // En el celular la tabla se corre adentro del panel, no estira la pantalla.
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(page.__errores).toEqual([]);
});

test('de lo que propone el importador ya armado se puede usar una parte, o nada', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/novedadesImportadorConfig.html');
  await page.waitForFunction(() => window.__listo);
  await page.locator('[data-nov-renglon]').last().uncheck();
  // Cambiar algo abajo redibuja la propuesta: lo destildado sigue destildado, y lo que ya se contestó no se pisa.
  await page.locator('[data-nov-ceros]').check();
  await expect(page.locator('[data-nov-renglon]').last()).not.toBeChecked();
  await page.locator('[data-nov-codigo="HORAS NOCTURNAS"]').fill('5555');
  await expect(page.locator('.alert--info')).not.toContainText('Horas nocturnas');
  await page.locator('[data-nov-aplicar]').click();
  await expect(page.locator('.alert--info')).toHaveCount(0);
  expect(await page.evaluate(() => window.__config)).toMatchObject({
    tratamiento: { 520400: 'importe' }, codigoPorRotulo: { 'HORAS NOCTURNAS': '5555' },
  });
  expect(await page.evaluate(() => window.__config.tratamiento['1000'])).toBeUndefined();

  await page.reload();
  await page.waitForFunction(() => window.__listo);
  await page.locator('[data-nov-descartar]').click();
  await expect(page.locator('.alert--info')).toHaveCount(0);
  expect(await page.evaluate(() => window.__config)).toBeNull();
});
