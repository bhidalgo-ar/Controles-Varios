// gtnYFinadiet.spec.js — Lo que sólo se ve en pantalla: la Planilla del GTN de
// GSMA, los avisos del asiento de FINADIET, y que el CSV de los asientos (Conta
// desglosada, Piano, FINADIET) baje lo que se está viendo. Datos inventados.
// La página base es un fixture cualquiera con los estilos de resultados.

import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

const BASE = '/tests/e2e/fixtures/finadietAsiento.html';

async function abrirGtn(page, { totalDeMas = 0, er = [890, 440] } = {}) {
  await page.goto(BASE);
  await expect(page.locator('[role="tab"]', { hasText: 'Resumen' })).toBeVisible();
  await page.evaluate(async ({ totalDeMas, er }) => {
    const { runGtnGsma, renderGtnGsmaResults } = await import('/js/controls/gtnGsma.js');
    const { DEFAULT_GTN_GSMA_CONFIG } = await import('/js/controls/gtnGsmaConfig.js');
    const concepto = (codigo, nombre, i) => ({
      codigo, codigoBase: codigo, duplicado: false, nombre, label: `${codigo} - ${nombre}`,
      letra: `X${i}`, keyCant: `cant_${codigo}`, keyImp: `imp_${codigo}`,
    });
    const conceptos = [['1000', 'Sueldo Basico'], ['605110', 'JUBILACION'], ['605203', 'ER Net Paid']]
      .map(([c, n], i) => concepto(c, n, i));
    const filas = [
      { legajo: '1', apellido_nombre: 'SANGUINETTI JAVIER', imp_1000: 1000, imp_605110: 110, imp_605203: er[0] },
      { legajo: '2', apellido_nombre: 'ALBELLA GUSTAVO', imp_1000: 500, imp_605110: 55, imp_605203: er[1] },
    ];
    const totalGeneral = {};
    for (const c of conceptos) totalGeneral[c.keyImp] = filas.reduce((s, f) => s + (f[c.keyImp] ?? 0), 0);
    totalGeneral.imp_1000 += totalDeMas;
    const previo = (fila, employeeNumber, nombre) => ({
      fila, employeeNumber, nombre, costCentre: 'CC-1', locationCode: 'AR-BA', usdAnual: 1000, usdValor: null, usdOrigen: 'formula',
    });
    const results = runGtnGsma(filas, [], {
      tabAxtonMeta: { conceptos, totalGeneral, periodo: '2026-11', columnasSinClasificar: [] },
      gtnPrevRows: [previo(9, 4011, 'SANGUINETTI JAVIER'), previo(10, 4012, 'ALBELLA GUSTAVO')],
      gtnPrevMeta: { periodo: '2026-10', origen: 'meta4', avisos: [] },
      gtnConfig: DEFAULT_GTN_GSMA_CONFIG(), gtnTipoCambio: 1050, period: '2026-11',
    });
    if (results.error) throw new Error(results.error);
    renderGtnGsmaResults(results, document.getElementById('host'));
  }, { totalDeMas, er });
}

test('GTN: en la Planilla la columna «Diferencia» queda debajo de su título', async ({ page }) => {
  await abrirGtn(page);
  await page.locator('[role="tab"]', { hasText: 'Planilla' }).first().click();
  const tabla = page.locator('table.rb-rubro:visible').first();
  await expect(tabla.locator('tbody tr')).toHaveCount(2);

  // Tantas celdas por fila como títulos: una de más corre todo a la derecha.
  const titulos = await tabla.locator('thead tr').last().locator('th').allInnerTexts();
  const fila = tabla.locator('tbody tr').nth(1);
  await expect(fila.locator('td')).toHaveCount(titulos.length);
  const i = titulos.findIndex(t => /diferencia/i.test(t));
  // 500 − 55 = 445 contra 440 de ER Net Paid.
  await expect(fila.locator('td').nth(i)).toContainText('5,00');
});

test('GTN: un concepto que no da el TOTAL GENERAL se dice arriba de todo', async ({ page }) => {
  await abrirGtn(page, { totalDeMas: 100 });
  await page.locator('[role="tab"]', { hasText: 'Resumen' }).click();
  await expect(page.locator('.rb-verdict').first()).toContainText('1 concepto no cierra contra el TOTAL GENERAL');
  await expect(page.locator('#host')).toContainText('sólo los conceptos que no cierran contra el TOTAL GENERAL cambian el color');
});

test('GTN: uno de más y otro de menos no se anulan en el Resumen', async ({ page }) => {
  // 890 − 390 = +500 y 445 − 945 = −500: el neto da cero y son dos empleados a revisar.
  await abrirGtn(page, { er: [390, 945] });
  await page.locator('[role="tab"]', { hasText: 'Resumen' }).click();
  await expect(page.locator('.rb-verdict').first()).toContainText('2 empleados no cierran por $ 1.000,00');
  await expect(page.locator('.rb-tile', { hasText: 'Diferencia' }).first()).toContainText('$ 1.000,00 sumando las de más y las de menos');
});

test('GTN: la Planilla dice que el TOTAL de la diferencia suma sólo lo comparado, si hace falta', async ({ page }) => {
  const nota = 'El TOTAL de «Diferencia» suma sólo lo comparado.';
  const planilla = page.locator('[role="tabpanel"]:visible').last();
  const verTodos = async () => {
    await page.locator('[role="tab"]', { hasText: 'Planilla' }).first().click();
    await planilla.locator('.results-chip', { hasText: 'Todos' }).click();
  };
  await abrirGtn(page);
  await verTodos();
  await expect(planilla).toContainText('Mostrando 2 de 2');
  await expect(planilla).not.toContainText(nota);
  await abrirGtn(page, { er: [890, null] });
  await verTodos();
  await expect(planilla).toContainText(nota);
});

test('FINADIET: avisa las filas con la misma cuenta al Debe y al Haber, y de qué concepto son', async ({ page }) => {
  await page.goto(BASE);
  await expect(page.locator('[role="tab"]', { hasText: 'Resumen' })).toBeVisible();
  const dibujar = (quitarDetalle) => page.evaluate(async (quitar) => {
    const { renderFinadietAsientoResults } = await import('/js/controls/finadietAsiento.js');
    const results = { ...window.__results, filasMismaCuenta: 2,
      conceptosMismaCuenta: [{ nro: '7', concepto: 'Base informativa', filas: 2, importe: 3000 }] };
    if (quitar) delete results.conceptosMismaCuenta;
    renderFinadietAsientoResults(results, document.getElementById('host'));
  }, quitarDetalle);

  const resumen = page.locator('[role="tab"]', { hasText: 'Resumen' });
  await dibujar(false);
  await resumen.click();
  await expect(page.locator('#host')).toContainText('Misma cuenta al Debe y al Haber: 2 fila(s) que no van al asiento');
  const aviso = page.locator('.rb-issue', { hasText: 'Misma cuenta en los dos lados' });
  await expect(aviso).toContainText('7 Base informativa: 2 filas, importe 3.000,00');

  // Una corrida guardada antes sabe cuántas fueron, no de qué concepto.
  await dibujar(true);
  await resumen.click();
  await expect(aviso).toContainText('2 fila(s) del archivo');
});

// ── El CSV baja lo que se está viendo: la solapa abierta, con el filtro puesto ──

// La de más adentro: Planilla tiene sus propias solapas.
const visible = (page) => page.locator('[role="tabpanel"]:visible').last();
const solapa = (page, nombre) => page.locator('[role="tab"]', { hasText: nombre }).first().click();

/** Aprieta el CSV de la solapa abierta y devuelve su nombre y sus filas, sin el encabezado. */
async function bajarCsv(page) {
  await visible(page).getByRole('button', { name: /Exportar/ }).click();
  const [bajada] = await Promise.all([
    page.waitForEvent('download'),
    visible(page).locator('[data-key="csv"]').click(),
  ]);
  const texto = (await readFile(await bajada.path(), 'utf8')).replace(/^\uFEFF/, '').trim();
  const [encabezado, ...filas] = texto.split(/\r?\n/);
  return { nombre: bajada.suggestedFilename(), encabezado, filas };
}

/** Elige la primera coincidencia. */
async function buscar(page, texto) {
  const input = visible(page).locator('.table-search__input').first();
  await input.fill(texto);
  await input.press('ArrowDown');
  await input.press('Enter');
}
const filasEnPantalla = (page) => visible(page).locator('table.rb-rubro tbody tr:visible');

test('FINADIET: cada solapa baja su tabla, y con la búsqueda puesta sólo lo buscado', async ({ page }) => {
  await page.goto(BASE);
  await solapa(page, 'Planilla');
  const asiento = await bajarCsv(page);
  expect(asiento.encabezado).toContain('Bloque');
  const total = await filasEnPantalla(page).count();
  expect(asiento.filas).toHaveLength(total);
  expect(asiento.nombre).not.toContain('filtrado');

  await buscar(page, '213111');
  await expect(filasEnPantalla(page).first()).toBeVisible();
  const n = await filasEnPantalla(page).count();
  expect(n).toBeLessThan(total);
  const buscado = await bajarCsv(page);
  expect(buscado.filas).toHaveLength(n);
  expect(buscado.filas.every(f => f.includes('213111'))).toBe(true);
  expect(buscado.nombre).toBe(asiento.nombre.replace('.csv', '_filtrado.csv'));

  await solapa(page, 'CENTRO COSTO');
  const cc = await bajarCsv(page);
  await solapa(page, 'GRAL');
  const gral = await bajarCsv(page);
  expect(cc.nombre).toContain('Ctas_CC');
  expect(gral.nombre).toContain('Ctas_GRAL');
  expect(new Set([asiento.encabezado + asiento.filas, cc.encabezado + cc.filas, gral.encabezado + gral.filas]).size).toBe(3);
});

test('Conta desglosada: el CSV respeta la búsqueda en las Fichas y en las dos tablas', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/contaDesglosada.html');
  await solapa(page, 'Fichas');
  const todas = await bajarCsv(page);
  expect(todas.filas).toHaveLength(await page.evaluate(() => window.__results.asiento.filas.length));
  await buscar(page, 'Cargas sociales a pagar');
  await expect(visible(page).locator('.ficha:visible')).toHaveCount(1);
  const una = await bajarCsv(page);
  expect(una.filas).toHaveLength(1);
  expect(una.filas[0]).toContain('Cargas sociales a pagar');
  // Con el filtro puesto el archivo no es el asiento entero, y el nombre lo dice.
  expect([todas.nombre, una.nombre]).toEqual(['Asiento_Contable_052026.csv', 'Asiento_Contable_052026_filtrado.csv']);

  await solapa(page, 'Planilla');
  for (const tabla of ['Asiento', 'Desglosada']) {
    await solapa(page, tabla);
    const antes = await bajarCsv(page);
    await buscar(page, 'Cargas sociales a pagar');
    await expect(filasEnPantalla(page)).toHaveCount(1);
    const csv = await bajarCsv(page);
    expect(antes.filas.length).toBeGreaterThan(1);
    expect(csv.filas).toHaveLength(1);
    expect(csv.filas[0]).toContain('48.000,00');
    expect(csv.nombre).toBe(antes.nombre.replace('.csv', '_filtrado.csv'));
  }
});

test('Piano: el CSV del asiento y el de lo que no entró respetan la búsqueda', async ({ page }) => {
  await page.goto(BASE);
  await expect(page.locator('[role="tab"]', { hasText: 'Resumen' })).toBeVisible();
  await page.evaluate(async () => {
    const { runPianoAsiento, renderPianoAsientoResults } = await import('/js/controls/pianoAsiento.js');
    const codigos = (nombre, codigo) => ({ archivo: 'x.xlsx', fecha: '2026-12-01T12:00:00.000Z', codigos: [{ nombre, codigo }] });
    const fila = (o) => ({ legajo: '1', nro_concepto: '100', concepto: 'Sueldo', importe: 1000, centro_costo: '2',
      sector_interno: 'Ventas', cal_profesional: 'Analista', cuenta_debe: 'Sueldos', codigo_debe: '511000',
      cuenta_haber: 'Sueldos a pagar', codigo_haber: '211000', liquidacion: 'Mensual', fila: null, ...o });
    const fuera = { cuenta_debe: 'Nada al asiento', codigo_debe: '', cuenta_haber: 'Nada al asiento', codigo_haber: '' };
    const results = runPianoAsiento([
      fila({}), fila({ legajo: '2', importe: 300, centro_costo: '15' }),
      fila({ nro_concepto: '900', concepto: 'Base', importe: 10, ...fuera }),
      fila({ nro_concepto: '901', concepto: 'Tope', importe: 20, ...fuera }),
    ], [], { period: '2026-11',
      pianoAsientoConfig: { sectores: codigos('Ventas', '3'), califs: codigos('Analista', '5') } });
    if (results.error) throw new Error(results.error);
    renderPianoAsientoResults(results, document.getElementById('host'));
  });
  await solapa(page, 'Fichas');
  const fichas = await visible(page).locator('.ficha:visible').count();
  expect((await bajarCsv(page)).filas).toHaveLength(fichas);
  await buscar(page, 'Sueldos a pagar');
  await expect(visible(page).locator('.ficha:visible')).toHaveCount(1);
  // Con una sola ficha la tarjeta es más baja que el menú: la última opción igual se tiene que poder tocar.
  await visible(page).getByRole('button', { name: /Exportar/ }).click();
  await visible(page).locator('[data-key="copy"]').click({ trial: true, timeout: 5000 });
  await page.keyboard.press('Escape');
  await expect(visible(page).locator('[data-key="copy"]')).toBeHidden();
  expect((await bajarCsv(page)).filas).toHaveLength(1);

  await solapa(page, 'Planilla');
  expect((await bajarCsv(page)).filas.length).toBeGreaterThan(2);
  // La cuenta tiene una línea por centro de costo: buscarla trae las dos.
  await buscar(page, '511000');
  await expect(filasEnPantalla(page)).toHaveCount(2);
  const asiento = await bajarCsv(page);
  expect(asiento.filas).toHaveLength(2);
  for (const f of asiento.filas) expect(f).toContain('511000');
  expect(asiento.nombre).toBe('asiento_piano_11-2026_filtrado.csv');

  await solapa(page, 'xcluid');
  const excluidas = await bajarCsv(page);
  expect(excluidas.filas).toHaveLength(2);
  expect(excluidas.nombre).toBe('asiento_piano_11-2026_excluidas.csv');
  await buscar(page, 'Tope');
  await expect(filasEnPantalla(page)).toHaveCount(1);
  const csv = await bajarCsv(page);
  expect(csv.filas).toHaveLength(1);
  expect(csv.filas[0]).toContain('Tope');
  expect(csv.nombre).toBe('asiento_piano_11-2026_excluidas_filtrado.csv');
});
