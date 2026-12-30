// resultsResumen.spec.js — La barra de arriba de los resultados, los gráficos de un control y su planilla, en un navegador real.
//
// Corre sobre un fixture y no sobre la app entera a propósito: monta los render reales con datos inventados —jugadores de
// Banfield—, sin IndexedDB ni los CDN de index.html. La lista y la franja con el estado de los controles se prueban en la app:
// tests/e2e/tablero.spec.js.
//
// Lo que fija, en orden de qué cuesta más caro si se rompe:
//   1. «Ver todos» deja la planilla **con el filtro puesto**: si no arranca, el analista cae en una tabla de 380 filas.
//   2. La banda rayada de «Sin identificar» está dibujada cuando la atribución es parcial: un corte que se muestra completo sin
//      serlo es peor que no mostrarlo.
//   3. El menú de export avisa que el archivo lleva datos personales (CLAUDE.md §Privacidad).

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/e2e/fixtures/resultsResumen.html';

test('los gráficos de un control: de dónde sale, para qué lado, qué tan grande y cómo venía', async ({ page }) => {
  await page.goto(`${FIXTURE}?caso=graficos`);

  // El puente cierra, y lo sin comparar se dice APARTE (D-086).
  const puente = page.locator('.rsm-card--bridge');
  await expect(puente).toContainText('Neto teórico');
  await expect(puente).toContainText('+ Sin explicar');
  await expect(puente).toContainText('Neto liquidado');
  await expect(puente.locator('.rsm-bridge__uncompared')).toContainText('sin neto liquidado');
  await expect(puente.locator('.rsm-prop__note')).toContainText('% del neto teórico del mes');

  // Los dos lados, con el neto y el bruto al pie.
  const lados = page.locator('.rsm-card--sides');
  await expect(lados).toContainText('Pagamos de más');
  await expect(lados).toContainText('Pagamos de menos');
  await expect(lados).toContainText('Neto');
  await expect(lados).toContainText('Bruto');

  // Los tres cortes, con la banda rayada de "Sin identificar".
  await expect(page.locator('.rsm-cut')).toHaveCount(3);
  await expect(page.locator('.rsm-cut__fill--unident')).toBeVisible();
  await expect(page.locator('.rsm-cut__row--unident')).toContainText('Sin identificar');

  // La evolución (6 barras: 5 períodos anteriores + el actual) y el top.
  await expect(page.locator('.rsm-history__bar')).toHaveCount(6);
  await expect(page.locator('.rsm-history__reading')).toContainText('Venía en 3,9 %');
  await expect(page.locator('.rsm-top__table tr')).toHaveCount(5);
  await expect(page.locator('.rsm-top__go .rsm-link').first()).toHaveText('›');
});

test('«Ver todos» deja la planilla con el filtro puesto', async ({ page }) => {
  await page.goto(`${FIXTURE}?caso=graficos`);
  await page.getByRole('button', { name: 'Ver todos' }).click();
  // El chip "Con diferencia" arranca activo, y la barra dice cuántos se ven.
  await expect(page.locator('.planilla .results-chip--active')).toContainText('Con diferencia');
  await expect(page.locator('.results-kpi', { hasText: 'Viendo' }).first()).toBeVisible();
});

test('"Detalles de la corrida" lista los avisos con los que se corrió', async ({ page }) => {
  await page.goto(`${FIXTURE}?caso=rojo`);

  await page.click('.run-details > summary');
  const popover = page.locator('.run-details__popover');
  await expect(popover).toBeVisible();

  // Los estados del run siguen igual — el bloque de avisos se suma, no reemplaza.
  await expect(popover).toContainText('Borrador —');

  const avisos = popover.locator('.run-warnings');
  await expect(avisos.locator('.run-warnings__label')).toHaveText('2 avisos de esta corrida');
  await expect(avisos).toContainText('la sigla del nombre no coincide');
  await expect(avisos).toContainText('no parecen importes');
});

test('una corrida sin avisos lo dice (y una vieja, sin el campo, se lee igual)', async ({ page }) => {
  await page.goto(`${FIXTURE}?caso=verde`);

  await page.click('.run-details > summary');
  await expect(page.locator('.run-details__popover .run-warnings--empty'))
    .toHaveText('Sin avisos en esta corrida.');
});

test('la barra de herramientas de la planilla queda a la vista al scrollear', async ({ page }) => {
  await page.goto(`${FIXTURE}?caso=rojo`);
  await page.click('.planilla .tabs__tab:has-text("Planilla")');

  const toolbar = page.locator('.results-toolbar--sticky');
  await expect(toolbar).toBeVisible();
  const antes = await toolbar.boundingBox();

  // Quien scrollea es .page-content (regla 1 del rediseño): un contenedor con
  // `overflow: hidden` en el medio sería otro scroller y la barra se anclaría ahí, o sea nunca.
  await page.locator('.page-content').evaluate(el => { el.scrollTop = 400; });
  await expect.poll(async () => (await toolbar.boundingBox()).y).toBeLessThanOrEqual(antes.y);
  await expect(toolbar).toBeInViewport();
  // Un solo botón lleno por pantalla, y ya es el de la barra de arriba.
  await expect(page.locator('.results-toolbar--sticky .btn--primary')).toHaveCount(0);
  await expect(toolbar.getByRole('button', { name: /Exportar tabla/ })).toBeVisible();
});

test('el menú Exportar ofrece Excel y JSON, y avisa que lleva datos personales', async ({ page }) => {
  await page.goto(`${FIXTURE}?caso=rojo`);

  const menu = page.locator('.app-header__primary');
  const trigger = menu.locator('.row-menu__trigger, .row-menu > button').first();
  await expect(trigger).toHaveText('Exportar corrida ▾');
  await trigger.click();

  const panel = menu.locator('.row-menu__panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Excel (.xlsx)');
  await expect(panel).toContainText('JSON de la corrida');
  await expect(panel.locator('.export-menu__note')).toContainText('datos personales');

  // El listener de click-afuera que comparte con el menú "⋯" del home sigue vivo.
  await page.locator('.app-header__client').click();
  await expect(panel).toBeHidden();
});

// ── Lo que la barra ink de Intenso rompe si nadie lo mira ───────────────────
// Los dos casos salieron de recorrer las pantallas en los tres temas: la barra
// de Intenso es ink, y todo lo que se apoya en ella necesita tonos de fondo
// oscuro. Los tonos --ok-tx/--warn-tx/--error-tx están calculados para
// superficies claras.

test('Intenso: el veredicto sobre la barra ink usa el tono de barra, no el de superficie clara', async ({ page }) => {
  await page.goto(`${FIXTURE}?caso=rojo`);
  const verdict = page.locator('.results-header-ctx__verdict');
  await expect(verdict).toBeVisible();

  const colorEn = async (tema) => {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), tema);
    return verdict.evaluate((el) => getComputedStyle(el).color);
  };

  // En Sobrio la barra es blanca: el rojo oscuro de siempre.
  expect(await colorEn('sobrio')).toBe('rgb(192, 66, 15)');
  // En Intenso la barra es ink y ese rojo queda en 2,9:1 — tiene que aclararse
  // (así se ve en docs/rediseno/screenshots/21-detalle-23-intenso.png).
  expect(await colorEn('intenso')).not.toBe('rgb(192, 66, 15)');
});

test('Intenso: los botones del popover de "Detalles de la corrida" no heredan el color de la barra', async ({ page }) => {
  // El popover cuelga del DOM de la barra pero se dibuja sobre una superficie
  // blanca. Con el color de la barra, "📌 Marcar como definitivo" quedaba en
  // #C7D5E4 sobre blanco: 1,5:1, invisible.
  await page.goto(`${FIXTURE}?caso=rojo`);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'intenso'));

  await page.locator('.run-details summary').click();
  const popover = page.locator('.run-details__popover');
  await expect(popover).toBeVisible();

  const boton = popover.locator('.btn--ghost').first();
  await expect(boton).toBeVisible();

  const { fg, bg } = await boton.evaluate((el) => {
    let node = el, bg = 'rgba(0, 0, 0, 0)';
    while (node) {
      const c = getComputedStyle(node).backgroundColor;
      if (c && c !== 'rgba(0, 0, 0, 0)') { bg = c; break; }
      node = node.parentElement;
    }
    return { fg: getComputedStyle(el).color, bg };
  });

  const canal = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const [r, g, b] = canal(c).map(f);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = lum(fg), l2 = lum(bg);
  const contraste = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  expect(contraste, `"${await boton.textContent()}" en ${fg} sobre ${bg}`).toBeGreaterThan(3);
});
