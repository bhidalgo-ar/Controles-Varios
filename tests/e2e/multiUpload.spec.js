// multiUpload.spec.js — Las dos pantallas de carga multi-archivo (Fase 4, Paso 2)
//
// Son la única superficie de carga que NO tenía cobertura: los e2e que levantan
// la app entera necesitan Dexie/SheetJS del CDN y no corren en un sandbox sin
// red. Este fixture sirve las dos librerías desde `node_modules` y monta
// `initFileUploadStep` solo, así que corre en cualquier lado — y ejercita lo que
// el Paso 2 rewireó: que el flujo salga del `flow` declarado en la ficha y no de
// un `if` por nombre de archivo, y que los textos de la zona de drop salgan de
// `dropLabelFor`/`dropHintFor` (D-050: Acumuladores ya no tiene un `dropLabel`
// propio, cae al mismo fallback que CONTA).
//
// Datos inventados, como manda el repo: legajos '1'/'2', Sanguinetti/Falcioni.

import { test, expect } from '@playwright/test';

const errores = [];
test.beforeEach(async ({ page }) => { page.on('pageerror', e => errores.push(String(e))); });

test('CONTA: la pantalla multi-archivo sale de la ficha y concatena', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/multiUpload.html');
  await expect(page.locator('#out')).toHaveText('listo', { timeout: 15000 });
  await page.evaluate(() => window.__mount('conta_file'));

  expect(await page.evaluate(() => window.__dropText()))
    .toBe('Arrastrá la Contabilidad Desglosada o hacé clic para buscarla — .xlsx. Podés soltar varios meses juntos.');

  await page.evaluate(() => window.__drop('conta_file', ['abril.xlsx', 'mayo.xlsx']));
  const d = await page.evaluate(() => window.__completes.at(-1));
  expect(d.fileType).toBe('conta_file');            // sale del parámetro, ya no cableado
  // 2 archivos × 2 filas con CC. La de "Null" no cuenta: llega aparte, marcada `sin_cc` (D-129).
  expect(d.parsedRows.filter(r => !r.sin_cc).length).toBe(4);
  expect(d.parseMetadata.totalRows).toBe(4);
  expect(d.fileName).toBe('2 archivos · 4 filas');
  expect(await page.locator('#host').textContent()).toContain('sin CC descartadas');
  // El casillero cargado dice cuántos archivos se sumaron y deja quitar cada uno.
  await expect(page.locator('#host .dropzone__count')).toHaveText('2 archivos');
  await expect(page.locator('#host [data-multi-remove]')).toHaveCount(2);
  expect(errores).toEqual([]);
});

test('CONTA: quitar un archivo del casillero deja el otro cargado', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/multiUpload.html');
  await expect(page.locator('#out')).toHaveText('listo', { timeout: 15000 });
  await page.evaluate(() => window.__mount('conta_file'));
  await page.evaluate(() => window.__drop('conta_file', ['abril.xlsx', 'mayo.xlsx']));

  await page.locator('#host [data-multi-remove]').first().click();

  const d = await page.evaluate(() => window.__completes.at(-1));
  expect(d.parsedRows.filter(r => !r.sin_cc).length).toBe(2);
  expect(d.fileName).toBe('mayo.xlsx');
  // El ✕ no abre el selector de archivos: el casillero sigue mostrando el que quedó.
  await expect(page.locator('#host [data-multi-remove]')).toHaveCount(1);
  expect(errores).toEqual([]);
});

test('Acumuladores: pantalla propia, con período por archivo', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/multiUpload.html');
  await expect(page.locator('#out')).toHaveText('listo', { timeout: 15000 });
  await page.evaluate(() => window.__mount('acumuladores_file'));

  expect(await page.evaluate(() => window.__dropText()))
    .toBe('Acumuladores (export de Axton) — arrastrá uno o varios .xlsx (uno por mes), o hacé clic para elegir');

  await page.evaluate(() => window.__drop('acumuladores_file', ['repacumuladores.20260428.101010.xlsx']));
  const d = await page.evaluate(() => window.__completes.at(-1));
  expect(d.fileType).toBe('acumuladores_file');
  expect(d.parsedRows.length).toBe(2);
  expect(d.parsedRows[0]._period).toBe('2026-04');  // inferido del nombre
  await expect(page.locator('#host input[type=month]')).toHaveCount(1);
  expect(errores).toEqual([]);
});

// El nombre trae el día en que se bajó el archivo, no el mes de los datos: dos crudos bajados juntos
// quedaban con el mismo mes y los importes se sumaban dos veces.
test('Acumuladores: el mismo mes no se propone dos veces, se marca, y se puede declarar otra empresa', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/multiUpload.html');
  await expect(page.locator('#out')).toHaveText('listo', { timeout: 15000 });
  await page.evaluate(() => window.__mount('acumuladores_file'));
  await page.evaluate(() => window.__drop('acumuladores_file', [
    ['repacumuladores.20260728.101010.xlsx', 'ACUM'], ['repacumuladores.20260728.111111.xlsx', 'ACUM_2']]));

  const meses = page.locator('#host input[type=month]');
  await expect(meses).toHaveCount(2);
  await expect(meses.nth(0)).toHaveValue('');
  await expect(meses.nth(1)).toHaveValue('');
  await expect(page.locator('#host')).toContainText('Asigná el período a 2 archivos');

  await meses.nth(0).fill('2026-06');
  await meses.nth(0).dispatchEvent('change');
  await meses.nth(1).fill('2026-06');
  await meses.nth(1).dispatchEvent('change');
  await expect(page.locator('#host [data-acum-repeat]')).toHaveCount(2);
  await expect(page.locator('#host [data-acum-entry="warn"]')).toHaveCount(2);

  await page.locator('#host [data-acum-company="1"]').check();
  await expect(page.locator('#host [data-acum-entry="ok"]')).toHaveCount(2);
  await expect(page.locator('#host [data-acum-repeat]')).toHaveCount(0);
  const d = await page.evaluate(() => window.__completes.at(-1));
  expect(d.entries.map(e => !!e.otraEmpresa)).toEqual([false, true]);
  expect(d.parsedRows.map(r => !!r._otraEmpresa)).toEqual([false, false, true, true]);

  // El mismo archivo dos veces no tiene declaración que lo salve: se pide quitar uno.
  await page.evaluate(() => window.__drop('acumuladores_file', [['repacumuladores.20260728.101010.xlsx', 'ACUM']]));
  await expect(page.locator('#host [data-acum-repeat]')).toHaveCount(1);
  await expect(page.locator('#host [data-acum-repeat]')).toContainText('subido dos veces');
  expect(errores).toEqual([]);
});

test('CONTA: el mismo archivo elegido dos veces se avisa aunque se llame igual', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/multiUpload.html');
  await expect(page.locator('#out')).toHaveText('listo', { timeout: 15000 });
  await page.evaluate(() => window.__mount('conta_file'));
  await page.evaluate(() => window.__drop('conta_file', ['abril.xlsx', 'abril.xlsx']));
  await expect(page.locator('#host .dropzone__count')).toHaveText('2 archivos');
  expect(await page.evaluate(() => window.__completes.at(-1).parseMetadata.duplicates.length)).toBe(1);
  await expect(page.locator('#host')).toContainText('idénticas a otro archivo ya cargado');
});

// D-109: el Reporte de Rendimiento en la casilla multi de Rendimiento vs Asiento.
// Tiene columnas que mapear: el formulario sale una vez, con el primer archivo,
// y un archivo con otras columnas no se suma.
test('Rendimiento multi: un mapeo para todos y rechazo por columnas distintas', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/multiUpload.html');
  await expect(page.locator('#out')).toHaveText('listo', { timeout: 15000 });
  await page.evaluate(() => window.__mount('rend_file', 'multi'));

  const texto = await page.evaluate(() => window.__dropText());
  expect(texto).toContain('Arrastrá el Reporte de Rendimiento');
  expect(texto).not.toContain('meses');

  await page.evaluate(() => window.__drop('rend_file', [['rend_a.xlsx', 'REND_A'], ['rend_b.xlsx', 'REND_B']]));
  await expect(page.locator('#host #js-mapping-form')).toBeVisible();
  await page.locator('#host #js-mapping-form button[type=submit]').click();

  await expect(page.locator('#host .dropzone__count')).toHaveText('2 archivos');
  const d = await page.evaluate(() => window.__completes.at(-1));
  expect(d.parsedRows.length).toBe(3);                 // se concatenan; la suma por CC la hace el control
  expect(d.mapping.ccNameColumn).toBe('CENTRO COSTO');  // un solo mapeo para los dos
  expect(await page.locator('#host').textContent()).not.toContain('con CC');

  // "+ Sumar" con un archivo de otras columnas: no entra y se dice por qué.
  await page.evaluate(() => window.__drop('rend_file', [['rend_otro.xlsx', 'REND_OTRO']]));
  await expect(page.locator('#host [data-multi-rejected]')).toHaveCount(1);
  await expect(page.locator('#host [data-multi-rejected]')).toContainText('rend_otro.xlsx');
  await expect(page.locator('#host [data-multi-rejected]')).toContainText('PRECIO');
  await expect(page.locator('#host .dropzone__count')).toHaveText('2 archivos');
  await expect(page.locator('#host [data-multi-sinsigla]')).toHaveCount(0);

  // Un archivo con las mismas columnas pero sin la sigla en el nombre entra,
  // y la casilla avisa (y la corrida también, por `siglaMismatch`).
  await page.evaluate(() => window.__drop('rend_file', [['planilla_c.xlsx', 'REND_B']]));
  await expect(page.locator('#host .dropzone__count')).toHaveText('3 archivos');
  await expect(page.locator('#host [data-multi-sinsigla]')).toHaveCount(1);
  await expect(page.locator('#host [data-multi-sinsigla]')).toContainText('planilla_c.xlsx');
  expect(await page.evaluate(() => window.__completes.at(-1).siglaMismatch)).toBe(true);
  expect(errores).toEqual([]);
});
