// vistaEstandar.spec.js — La vista estándar de resultados en un navegador real
// (specs/vista-estandar-resultados.md), sobre el control piloto: Acumuladores
// Ganancias.
//
// Lo que fija, en orden de qué cuesta más caro si se rompe:
//   1. **Los cinco chips, con esas palabras y en ese orden**, en todos los
//      controles. Es literalmente lo que se pidió: que el analista reconozca la
//      pantalla sin leerla.
//   2. **El ⬇ Exportar ▾ último a la derecha, en las dos solapas.** Hasta acá la
//      solapa de fichas de este control no tenía exportar.
//   3. La solapa que abre: con diferencias, Fichas; si cerró, Planilla.
//   4. La ficha dibuja su cuerpo al abrirse y no antes (500 legajos = 500
//      cuerpos que nadie mira).
//   5. La planilla: bandas, base de cálculo, TOTAL por columna, y —lo que se
//      arregló en esta tanda— que las columnas congeladas y el rótulo de la
//      banda sigan visibles al scrollear a la derecha.
//
// Corre sobre un fixture (monta el run + el render reales con datos inventados,
// sin IndexedDB) — mismo patrón que detalleTabla.spec.js.

import { test, expect } from '@playwright/test';

const FIXTURE = '/tests/e2e/fixtures/vistaEstandar.html';

test.beforeEach(async ({ page }) => {
  page.__errores = [];
  page.on('pageerror', e => page.__errores.push(String(e)));
  await page.goto(FIXTURE);
  await expect(page.locator('.rb-verdict')).toBeVisible();
});

test('las tres solapas son Resumen · Fichas · Planilla, en ese orden', async ({ page }) => {
  await expect(page.locator('.tabs__list > [role="tab"]')).toHaveText(['Resumen', 'Fichas', 'Planilla']);
});

test('el control terminó con diferencias, así que abre en Fichas', async ({ page }) => {
  await expect(page.locator('[role="tab"][aria-selected="true"]').first()).toHaveText('Fichas');
});

test('los cinco chips de estado, con esas palabras y en ese orden', async ({ page }) => {
  const chips = page.locator('.results-chips .results-chip');
  await expect(chips).toHaveCount(5);
  for (const [i, palabra] of ['Todos', 'Con diferencia', 'Dentro del margen', 'Al centavo', 'Sin comparar'].entries()) {
    await expect(chips.nth(i)).toContainText(palabra);
  }

  // Arranca en "Con diferencia" porque hay uno, y se dice cuántos se ven.
  await expect(page.locator('.results-chip--active')).toContainText('Con diferencia');
  await expect(page.locator('.results-kpi', { hasText: 'Viendo' }).first()).toBeVisible();
  await expect(page.locator('.ficha:visible')).toHaveCount(1);

  // El estado que no aplica a este control se muestra igual, en gris, sin poder
  // tocarse y diciendo por qué en el title.
  const margen = chips.nth(2);
  await expect(margen).toContainText('0');
  await expect(margen).toBeDisabled();
  await expect(margen).toHaveAttribute('title', /No aplica a este control/);
});

test('el chip filtra la lista y el KPI dice qué se está mirando', async ({ page }) => {
  await page.locator('.results-chip', { hasText: 'Todos' }).click();
  await expect(page.locator('.ficha:visible')).toHaveCount(5);
  await expect(page.locator('.results-toolbar__kpis')).toContainText('5 legajos');

  await page.locator('.results-chip', { hasText: 'Sin comparar' }).click();
  await expect(page.locator('.ficha:visible')).toHaveCount(2);
  await expect(page.locator('.results-toolbar__kpis')).toContainText('2 de 5 legajos');
  // Los chips son la piel de un <select> real, que es lo que sigue leyendo el control.
  await expect(page.locator('.results-toolbar select[data-chips="1"]')).toHaveValue('sinComparar');
});

test('la ficha dibuja su cuerpo al abrirla, no al pintar la lista', async ({ page }) => {
  await page.locator('.results-chip', { hasText: 'Todos' }).click();
  const ficha = page.locator('.ficha').first();
  await expect(ficha.locator('[data-ficha-body]')).toBeEmpty();

  await ficha.locator('summary').click();
  // La tira de conciliación y la conclusión son obligatorias: siempre están.
  await expect(ficha.locator('.ficha-strip__pill')).not.toHaveCount(0);
  await expect(ficha.locator('.ficha-conclusion')).toBeVisible();
  // Y el detalle explica de dónde sale el número grande de la tarjeta.
  await expect(ficha.locator('.ficha-detail')).toContainText('SAC teórico acumulado');
  expect(page.__errores).toEqual([]);
});

test('el ⬇ Exportar ▾ está último a la derecha, en Fichas y en Planilla', async ({ page }) => {
  await expect(page.locator('.results-toolbar__right .row-menu > button')).toHaveText('Exportar tabla ▾');
  // Último: no hay ningún otro control a su derecha en la barra.
  await expect(page.locator('.results-toolbar__right > *:last-child')).toContainText('Exportar');

  await page.locator('[role="tab"]', { hasText: /^Planilla$/ }).click();
  await expect(page.locator('.tabs__panel:not([hidden]) .results-toolbar__right > *:last-child')).toContainText('Exportar');
});

test('la planilla agrupa en bandas, dice la base de cálculo y totaliza cada columna', async ({ page }) => {
  await page.locator('[role="tab"]', { hasText: /^Planilla$/ }).click();
  const tabla = page.locator('table.rb-grid').first();
  await expect(tabla).toBeVisible();

  // Fila 1: bandas. La primera es siempre Identificación y viaja con las
  // columnas congeladas.
  const bandas = tabla.locator('thead tr:first-child th');
  await expect(bandas.first()).toHaveText('Identificación');
  await expect(bandas.first()).toHaveAttribute('colspan', '2');

  // Fila 2: cada rubro con su base de cálculo abajo (el código del acumulador).
  await expect(tabla.locator('thead .rb-col__sub').first()).toHaveText('1100');

  // El TOTAL cuenta en la unidad del control y totaliza las columnas de importe.
  const total = tabla.locator('tfoot tr').first();
  await expect(total).toContainText('legajos');
  await expect(total.locator('td').nth(1)).toHaveText('2.250.000,00');
});

test('cada total cae debajo de su columna, y la barra es un solo renglón con Ampliar adentro', async ({ page }) => {
  await page.locator('[role="tab"]', { hasText: /^Planilla$/ }).click();
  const tabla = page.locator('table.rb-grid').first();
  await expect(tabla).toBeVisible();

  // El borde derecho del TEXTO del total contra el del encabezado de su columna.
  const corridos = await tabla.evaluate(t => {
    const der = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; };
    const heads = t.tHead.rows[1].cells;
    let col = 0; const out = [];
    for (const c of t.tFoot.rows[0].cells) {
      if (c.colSpan === 1 && c.textContent.trim() && c.classList.contains('rb-col--num')) {
        out.push(Math.abs(der(c) - der(heads[col])));
      }
      col += c.colSpan;
    }
    return out;
  });
  expect(corridos.length).toBeGreaterThan(0);
  for (const d of corridos) expect(d).toBeLessThanOrEqual(1);

  const barra = page.locator('.tabs__panel:not([hidden]) .results-toolbar--sticky');
  expect((await barra.boundingBox()).height).toBeLessThan(75);

  const ampliar = barra.getByRole('button', { name: 'Ampliar' });
  await ampliar.click();
  await expect(page.locator('.rb-grid-wrap--full')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Salir de pantalla completa' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(ampliar).toBeVisible();
});

test('al scrollear a la derecha, las columnas congeladas y el rótulo de la banda siguen visibles', async ({ page }) => {
  await page.locator('[role="tab"]', { hasText: /^Planilla$/ }).click();
  const wrap = page.locator('.rb-grid-wrap').first();
  await expect(wrap).toBeVisible();
  await wrap.evaluate(el => { el.scrollLeft = 99999; });

  const pos = await wrap.evaluate(el => {
    const izq = el.getBoundingClientRect().left;
    const finCongeladas = el.querySelector('tbody tr td:nth-child(2)').getBoundingClientRect().right;
    const primeraColumna = el.querySelector('thead tr:nth-child(2) th').getBoundingClientRect().left;
    const rotulos = [...el.querySelectorAll('thead tr:first-child .rb-grid__band')].map(s => {
      const th = s.parentElement;
      const finBanda = th.getBoundingClientRect().right - parseFloat(getComputedStyle(th).paddingRight);
      return { left: s.getBoundingClientRect().left, alBorde: finBanda - s.getBoundingClientRect().right };
    });
    return { izq, finCongeladas, primeraColumna, rotulos };
  });

  // La 1ª columna del encabezado sigue pegada a la izquierda (antes se iba con
  // el scroll y quedaba "Legajo" arriba de un importe).
  expect(Math.round(pos.primeraColumna - pos.izq)).toBeLessThanOrEqual(1);
  // Y ningún rótulo de banda quedó abajo de las columnas congeladas, salvo el de una banda que ya se está
  // yendo: ése viaja pegado al borde derecho de su banda, y cuánto asoma depende de la tipografía de la máquina.
  expect(pos.rotulos.length).toBeGreaterThan(0);
  for (const { left, alBorde } of pos.rotulos) {
    if (Math.abs(alBorde) > 1) expect(left).toBeGreaterThanOrEqual(pos.finCongeladas - 1);
  }
  expect(pos.rotulos.some(r => r.left >= pos.finCongeladas - 1)).toBe(true);
});

test('en el celular la planilla deja fijo sólo el legajo, y los importes se ven', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[role="tab"]', { hasText: /^Planilla$/ }).click();
  const wrap = page.locator('.rb-grid-wrap').first();
  await expect(wrap).toBeVisible();
  await wrap.evaluate(el => { el.scrollLeft = 200; });

  const pos = await wrap.evaluate(el => {
    const izq = el.getBoundingClientRect().left;
    const x = sel => el.querySelector(sel).getBoundingClientRect().left - izq;
    return {
      corrido: el.scrollLeft,
      legajo: [x('thead tr:nth-child(2) th'), x('tbody tr td')],
      nombre: [x('thead tr:nth-child(2) th:nth-child(2)'), x('tbody tr td:nth-child(2)')],
    };
  });
  expect(pos.corrido).toBe(200);
  for (const v of pos.legajo) expect(Math.abs(v)).toBeLessThanOrEqual(1.5);
  for (const v of pos.nombre) expect(v).toBeLessThan(0);
});

test('en el celular el importe de la ficha baja a su renglón y nada se sale de la pantalla', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.results-chip', { hasText: 'Todos' }).click();
  const ficha = page.locator('.ficha').first();
  await expect(ficha).toBeVisible();
  const nombre = await ficha.locator('.ficha__main').boundingBox();
  const importe = await ficha.locator('.ficha__right').boundingBox();
  expect(importe.y).toBeGreaterThanOrEqual(nombre.y + nombre.height - 1);
  const barra = await page.locator('.results-toolbar').first().evaluate(el => [el.scrollWidth, el.clientWidth]);
  expect(barra[0]).toBeLessThanOrEqual(barra[1] + 1);
});

test('un legajo largo se lee entero en la columna congelada', async ({ page }) => {
  const [necesita, tiene] = await page.evaluate(async () => {
    const { renderRubroGrid } = await import('/js/ui/resultBlocks.js');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { tableEl } = renderRubroGrid(host, {
      columns: [{ key: 'legajo', label: 'Legajo', band: 'ID' }, { key: 'nombre', label: 'Nombre', band: 'ID' }],
      rows: [{ legajo: '9000001', nombre: 'ERVITI WALTER' }],
    });
    const td = tableEl.tBodies[0].rows[0].cells[0];
    return [td.scrollWidth, td.clientWidth];
  });
  expect(necesita).toBeLessThanOrEqual(tiene);
});

test('la preferencia de solapa se guarda por control Y por estado', async ({ page }) => {
  await page.locator('[role="tab"]', { hasText: /^Planilla$/ }).click();
  const guardado = await page.evaluate(() => ({
    conDif: localStorage.getItem('viewPref:acumuladores_ganancias:conDif'),
    sinDif: localStorage.getItem('viewPref:acumuladores_ganancias:sinDif'),
  }));
  expect(JSON.parse(guardado.conDif).tab).toBe('planilla');
  // La preferencia del control que cerró no la tocó nadie: si se guardara sólo
  // por control, esta corrida acaba de pisar la regla "con diferencias abre en
  // Fichas" para siempre.
  expect(guardado.sinDif).toBe(null);
});

test('en Fichas, buscar un legajo que el filtro esconde lo muestra y lo avisa', async ({ page }) => {
  await page.locator('.results-chip', { hasText: 'Todos' }).click();
  const total = await page.locator('.ficha:visible').count();
  expect(total).toBeGreaterThan(1);
  await page.locator('.results-chip', { hasText: 'Con diferencia' }).click();
  await expect(page.locator('.ficha:visible')).toHaveCount(1);
  const conDif = await page.locator('.ficha:visible').getAttribute('data-ficha-id');
  const otro = await page.locator('.ficha').evaluateAll(
    (els, id) => els.map(e => e.dataset.fichaId).find(x => x !== id), conDif);

  await page.locator('.table-search__input').first().fill(otro);
  await page.locator('.table-search__option').first().click();
  await expect(page.locator(`.ficha[data-ficha-id="${otro}"]`)).toBeVisible();
  await expect(page.locator('.results-chip--active')).toHaveText(/Todos/);
  await expect(page.locator('.results-toolbar__hint')).toContainText('se pasó a «Todos»');
});
