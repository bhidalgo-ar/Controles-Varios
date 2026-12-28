// rendimientoPanels.spec.js — Los dos paneles densos de Rendimiento (Fase 4, Paso 8)
//
// Pantallas 9 y 10 del rediseño: "Clasificación por cuenta contable" (vs
// Asiento) y "Agrupación de conceptos" (vs Tabulado). Los e2e que levantan la
// app entera necesitan Dexie/SheetJS del CDN y no corren en un sandbox sin red,
// así que el fixture monta los dos módulos solos con las librerías servidas
// desde `node_modules`.
//
// Lo que cubre es lo intocable de estas pantallas: el signo +/− de cada
// concepto (un clic lo invierte), el ✕ que lo saca del grupo y que "+ N más…"
// sea SÓLO colapso visual — plegar no puede cambiar lo que se va a ejecutar.
//
// Datos inventados, como manda el repo.

import { test, expect } from '@playwright/test';

const errores = [];
test.beforeEach(async ({ page }) => {
  errores.length = 0;
  page.on('pageerror', e => errores.push(String(e)));
  await page.goto('/tests/e2e/fixtures/rendimientoPanels.html');
  await expect(page.locator('#out')).toHaveText('listo', { timeout: 20000 });
});

// ── Agrupación de conceptos (Rendimiento vs Tabulado) ────────────────────────

test('un clic en el signo del chip invierte si el concepto suma o resta', async ({ page }) => {
  const chip = page.locator('#grouping .concept-chip', { hasText: '1003' }).first();
  const signo = chip.locator('.concept-chip__sign');

  await expect(signo).toHaveText('+');
  await expect(signo).toHaveClass(/concept-chip__sign--plus/);

  await signo.click();

  // Lo que importa no es el color del chip: es el signo que viaja al control.
  expect(await page.evaluate(() => window.__signo('precio', '1003'))).toBe(-1);
  await expect(page.locator('#grouping .concept-chip', { hasText: '1003' }).first()
    .locator('.concept-chip__sign')).toHaveText('−');

  await page.locator('#grouping .concept-chip', { hasText: '1003' }).first()
    .locator('.concept-chip__sign').click();
  expect(await page.evaluate(() => window.__signo('precio', '1003'))).toBe(1);
  expect(errores).toEqual([]);
});

test('el ✕ saca el concepto del grupo', async ({ page }) => {
  const antes = await page.evaluate(() => window.__cuantos('precio'));
  await page.locator('#grouping .concept-chip', { hasText: '1003' }).first()
    .locator('.concept-chip__x').click();

  expect(await page.evaluate(() => window.__cuantos('precio'))).toBe(antes - 1);
  expect(await page.evaluate(() => window.__signo('precio', '1003'))).toBe(null);
  expect(errores).toEqual([]);
});

test('"+ N más…" pliega sin tocar la agrupación: los conceptos escondidos siguen adentro', async ({ page }) => {
  const precio = page.locator('#grouping .bucket', { hasText: 'Precio' }).first();
  // 20 conceptos, 10 visibles → el resto queda plegado.
  await expect(precio.locator('.concept-chip--more')).toHaveText('+ 10 más…');

  const cambiosAntes = await page.evaluate(() => window.__cambios);
  await precio.locator('.concept-chip--more').click();

  // Se ven los 20, y la agrupación no cambió: plegar es sólo visual.
  await expect(precio.locator('.concept-chip__sign')).toHaveCount(20);
  expect(await page.evaluate(() => window.__cambios)).toBe(cambiosAntes);
  expect(errores).toEqual([]);
});

test('el concepto que este Tabulado no trae se avisa y se queda en el grupo', async ({ page }) => {
  const chip = page.locator('#grouping .concept-chip', { hasText: '2000' }).first();
  await expect(chip).toHaveClass(/concept-chip--warn/);
  // Sigue contando como concepto del grupo — avisa, no borra (D-036).
  expect(await page.evaluate(() => window.__signo('precio', '2000'))).toBe(1);

  await expect(page.locator('#grouping .grouping-legend')).toContainText('no está en este Tabulado');
  expect(errores).toEqual([]);
});

test('ocultar los que no están deja sólo los conceptos que el Tabulado trae', async ({ page }) => {
  const precio = page.locator('#grouping .bucket', { hasText: 'Precio' }).first();
  await page.locator('#js-rtv-hide-notfound').check();

  // De los 20 de Precio, este Tabulado trae 1003, 1004 y 1017.
  await expect(precio.locator('.concept-chip__sign')).toHaveCount(3);
  // Esconderlos no los saca del grupo.
  expect(await page.evaluate(() => window.__cuantos('precio'))).toBe(20);
  expect(errores).toEqual([]);
});

// ── Copiar / pegar la configuración (para mandarla por ticket) ───────────────

/** Reemplaza el portapapeles por uno que guarda lo copiado (o que falla). */
async function portapapeles(page, { falla = false } = {}) {
  await page.evaluate((falla) => {
    window.__copiado = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t) => { if (falla) throw new Error('sin permiso'); window.__copiado = t; } },
    });
  }, falla);
}

test('"Copiar configuración" copia la agrupación de la pantalla y "Pegar" la vuelve a aplicar', async ({ page }) => {
  await portapapeles(page);
  await expect(page.locator('#js-rtv-copy')).toBeVisible();
  await expect(page.locator('#js-rtv-paste')).toBeVisible();

  await page.locator('#js-rtv-copy').click();
  await expect(page.locator('.toast', { hasText: 'Configuración copiada' })).toBeVisible();
  const copiado = await page.evaluate(() => window.__copiado);
  const env = JSON.parse(copiado);
  expect(env.tipo).toBe('agrupacion-conceptos-rendimiento');
  expect(env.cliente).toBe('BANFIELD');
  expect(env.agrupacion).toEqual(await page.evaluate(() => window.__grouping));

  // La vuelta "corregida": 1003 pasa a restar en Precio.
  env.agrupacion.precio.find(e => e.code === '1003').sign = -1;
  const cambiosAntes = await page.evaluate(() => window.__cambios);
  await page.locator('#js-rtv-paste').click();
  await page.locator('#js-rtv-paste-text').fill(JSON.stringify(env, null, 2));
  await page.locator('#js-rtv-paste-apply').click();

  await expect(page.locator('.toast', { hasText: 'Configuración pegada' })).toBeVisible();
  await expect(page.locator('#js-rtv-paste-text')).toHaveCount(0);
  // Viaja por el mismo onChange que cualquier edición: es lo que se guarda al ejecutar.
  expect(await page.evaluate(() => window.__signo('precio', '1003'))).toBe(-1);
  expect(await page.evaluate(() => window.__cambios)).toBe(cambiosAntes + 1);
  await expect(page.locator('#grouping .concept-chip', { hasText: '1003' }).first()
    .locator('.concept-chip__sign')).toHaveText('−');
  expect(errores).toEqual([]);
});

test('un texto pegado que no es una configuración se rechaza en pantalla y no cambia nada', async ({ page }) => {
  const antes = await page.evaluate(() => JSON.stringify(window.__grouping));
  const cambiosAntes = await page.evaluate(() => window.__cambios);

  await page.locator('#js-rtv-paste').click();
  await page.locator('#js-rtv-paste-text').fill('{ "tipo": "agrupacion-conceptos-rendimiento", "agrup');
  await page.locator('#js-rtv-paste-apply').click();

  await expect(page.locator('#js-rtv-paste-error')).toContainText('no se puede leer');
  // Lo pegado sigue ahí para corregirlo, y la agrupación no se tocó.
  await expect(page.locator('#js-rtv-paste-text')).toHaveValue(/agrup$/);
  expect(await page.evaluate(() => JSON.stringify(window.__grouping))).toBe(antes);
  expect(await page.evaluate(() => window.__cambios)).toBe(cambiosAntes);
  expect(errores).toEqual([]);
});

test('si el portapapeles falla, el texto se muestra para copiarlo a mano', async ({ page }) => {
  await portapapeles(page, { falla: true });
  await page.locator('#js-rtv-copy').click();

  const area = page.locator('#js-rtv-copy-fallback');
  await expect(area).toBeVisible();
  expect(JSON.parse(await area.inputValue()).tipo).toBe('agrupacion-conceptos-rendimiento');
  await expect(page.locator('.toast', { hasText: 'Configuración copiada' })).toHaveCount(0);
  expect(errores).toEqual([]);
});

// ── Clasificación por cuenta contable (Rendimiento vs Asiento) ────────────────

test('cada clasificación dice cuántas filas de la Contabilidad matchea', async ({ page }) => {
  const precio = page.locator('#rva .field', { hasText: 'Precio' }).first();
  await expect(precio.locator('.field__badge')).toHaveText('✓ 1.240 filas');
  await expect(precio.locator('.col-hint')).toHaveText('ej.: SUELDOS AGO · SUELDOS JUL');

  const cargas = page.locator('#rva .field', { hasText: 'Cargas SS' }).first();
  await expect(cargas.locator('.field__badge')).toHaveText('⚠ sin match');

  // El aviso de arriba cuenta lo mismo que se ve abajo.
  await expect(page.locator('#rva .wizard-panel__warn')).toHaveText('⚠ 4 códigos sin match');
  expect(errores).toEqual([]);
});

test('el "revisá el código o dejalo" se dice una vez, no en los cuatro', async ({ page }) => {
  const largos = page.locator('#rva .field__help', { hasText: 'las filas sin clasificar salen aparte' });
  await expect(largos).toHaveCount(1);
  // Los demás lo dicen corto.
  await expect(page.locator('#rva .field__help', { hasText: 'No encontrado en la Contabilidad cargada.' }))
    .toHaveCount(3);
  expect(errores).toEqual([]);
});

test('"＋ Agregar clasificación…" suma un código a la clasificación elegida', async ({ page }) => {
  await page.locator('#rva [data-rva-add-open]').click();
  await page.locator('#rva [data-rva-add-cat]').selectOption('cargas');
  await page.locator('#rva [data-rva-add-code]').fill('5208099');
  await page.locator('#rva [data-rva-add-ok]').click();

  expect(await page.evaluate(() => window.__rva.cuentaCats.cargas))
    .toEqual(['5208005', '5208099']);
  await expect(page.locator('#rva [data-rva-codes="cargas"]')).toHaveValue('5208005, 5208099');
  expect(errores).toEqual([]);
});

test('el FAL trae su cuenta y su concepto, y lo que se escribe viaja en la config', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/rendimientoPanels.html');
  const cuenta = page.locator('#rva [data-rva-fal="cuentas"]');
  await expect(cuenta).toHaveValue('1230013');
  await expect(page.locator('#rva [data-rva-fal="conceptos"]')).toHaveValue('6097');
  await cuenta.fill('1230099');
  await cuenta.blur();
  await expect.poll(() => page.evaluate(() => window.__rva?.fal))
    .toEqual({ cuentas: ['1230099'], conceptos: ['6097'] });
});

test('la Planilla de Rendimiento vs Asiento muestra el FAL arriba de la tabla', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/rendimientoPanels.html');
  await expect(page.locator('#rva [data-rva-fal="cuentas"]')).toHaveValue('1230013');
  const dibujar = (falConta) => page.evaluate(async (importe) => {
    const m = await import('/js/controls/rendVsAsiento.js');
    const contaRows = [
      { id_empleado: '1', cc_nombre: 'Sistemas', cuenta_contab: '5208001', id_concepto: '1003', debe: 1000, haber: 0 },
      ...(importe === null ? [] : [{ sin_cc: true, filas: 1, cuenta_contab: '1230013', id_concepto: '6097', debe: importe, haber: 0 }]),
    ];
    const results = m.runRendVsAsiento(
      [{ CC: '20', Nombre: 'Sistemas', Precio: 1000, FAL: 30 }], [],
      { rend: { ccCodeColumn: 'CC', ccNameColumn: 'Nombre', precioColumn: 'Precio', falColumn: 'FAL' }, contaRows, ccXEeRows: [] });
    document.querySelector('#res')?.remove();
    const host = document.createElement('div');
    host.id = 'res';
    document.body.appendChild(host);
    m.renderRendVsAsientoResults(results, host);
  }, falConta);
  const linea = page.locator('#res [data-rva-fal-planilla]');

  await dibujar(30);
  await page.locator('#res').getByRole('tab', { name: 'Planilla' }).click();
  await expect(linea).toContainText('Rend 30,00 · CONTA 30,00');
  await expect(linea.locator('.badge--success')).toHaveText('Dif. FAL 0,00');

  // La segunda corrida abre sola en la Planilla: es la solapa que quedó guardada.
  await dibujar(25);
  await expect(linea.locator('.badge--danger')).toContainText('5,00');

  await dibujar(null);
  await expect(linea.locator('.badge--warning')).toHaveText('sin comparar');
});

test('la Planilla de Rendimiento vs Asiento lleva el FAL como un bloque antes del COSTO TOTAL', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/rendimientoPanels.html');
  await expect(page.locator('#rva [data-rva-fal="cuentas"]')).toHaveValue('1230013');
  const dibujar = (conFal) => page.evaluate(async (fal) => {
    const m = await import('/js/controls/rendVsAsiento.js');
    const sueldo = (id, cc, debe) => ({ id_empleado: id, cc_nombre: cc, cuenta_contab: '5208001', id_concepto: '1003', debe, haber: 0 });
    const results = m.runRendVsAsiento(
      [{ CC: '20', Nombre: 'Sistemas', Precio: 1000, ...(fal ? { FAL: 30 } : {}) }, { CC: '30', Nombre: 'Ventas', Precio: 500, ...(fal ? { FAL: 12.5 } : {}) }], [],
      { rend: { ccCodeColumn: 'CC', ccNameColumn: 'Nombre', precioColumn: 'Precio', falColumn: 'FAL' }, ccXEeRows: [],
        contaRows: [sueldo('1', 'Sistemas', 1000), sueldo('2', 'Ventas', 400),
          ...(fal ? [{ sin_cc: true, filas: 2, cuenta_contab: '1230013', id_concepto: '6097', debe: 40, haber: 0 }] : [])] });
    document.querySelector('#res')?.remove();
    const host = document.createElement('div');
    host.id = 'res';
    document.body.appendChild(host);
    m.renderRendVsAsientoResults(results, host);
  }, conFal);
  const tabla = page.locator('#res table.rb-rubro');
  const bandas = tabla.locator('tr.rb-rubro__bands th');
  const fila = (nombre) => tabla.locator('tbody tr', { hasText: nombre }).locator('td');
  const total = tabla.locator('tfoot td');

  await dibujar(true);
  await page.locator('#res').getByRole('tab', { name: 'Planilla' }).click();
  await expect(bandas.nth(-2)).toHaveText('FAL');
  await expect(bandas.last()).toHaveText('COSTO TOTAL');

  // Arranca en «Con diferencia»: el total del asiento es de toda la corrida, no de los centros elegidos.
  await expect(total.nth(-6)).toHaveText('12,50');
  await expect(total.nth(-5)).toHaveText('—');
  await expect(total.nth(-4)).not.toContainText(/\d/);

  await page.locator('#res button', { hasText: 'Todos' }).click();
  await expect(fila('Sistemas').nth(-6)).toHaveText('30,00');
  await expect(fila('Sistemas').nth(-5)).toHaveText('');
  await expect(fila('Sistemas').nth(-4)).toHaveText('');
  await expect(total.nth(-6)).toHaveText('42,50');
  await expect(total.nth(-5)).toHaveText('40,00');
  await expect(total.nth(-4)).toContainText('2,50');
  await expect(total.nth(-3)).toHaveText('1.500,00');

  // Un mes sin FAL no lleva el bloque.
  await dibujar(false);
  await expect(bandas.last()).toHaveText('COSTO TOTAL');
  await expect(bandas.filter({ hasText: 'FAL' })).toHaveCount(0);
});
