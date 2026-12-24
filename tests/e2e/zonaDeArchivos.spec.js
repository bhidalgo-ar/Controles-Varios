// zonaDeArchivos.spec.js — El Paso 2 con todos los archivos soltados juntos (D-165). Datos inventados.

import { test, expect } from '@playwright/test';
import XLSX from 'xlsx';

const NOMBRES = ['SANGUINETTI JAVIER', 'FALCIONI JULIO CESAR', 'ERVITI WALTER', 'SILVA SANTIAGO'];
const planilla = (name, rows) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Hoja1');
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
};
const tabulado = (name, aCuenta = '1017-A_CTA_FUT_AUMEN') => planilla(name, NOMBRES.map((n, i) => ({
  EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '1003-SUELDO': 1000 * (i + 1), [aCuenta]: 0, '4830-GTOS_PERSONALES': 100, '8805-DTO_COCHERA': 0,
})));
const brutos = (name, sueldo = 'SAL_BASE') => planilla(name, NOMBRES.map((_, i) => ({ LEGAJO: String(i + 1), [sueldo]: 1000 * (i + 1), A_CTA_FUT_AUMEN: 0 })));
const gsPers = (name) => planilla(name, NOMBRES.map((_, i) => ({ LEGAJO: String(i + 1), GTOS_PERSONALES: 100, DTO_COCHERA: 0 })));

/** Un cliente con las columnas del Tabulado ya confirmadas, parado en el Paso 2. */
async function hastaArchivos(page, controles) {
  await page.goto('/');
  await expect(page.locator('#js-app-root')).not.toBeEmpty();
  const id = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    await db.createClient('Banfield', '', { code: 'MARVAL', sourceSystem: 'meta4' });
    await db.saveFileProfile('MARVAL', 'tab_control', { empleadoColumn: 'EMPLEADO', apellidoNombreColumn: 'APELLIDO Y NOMBRE' });
    return (await db.getClientByCode('MARVAL')).id;
  });
  await page.evaluate(h => { location.hash = h; }, `#/controls/${id}`);
  for (const c of controles) await page.locator(`#js-control-rows [data-ctrl="${c}"]`).click();
  await page.locator('#js-next-btn').click();
}
const zona = (page) => page.locator('[data-zona-input]');
const cargados = (page) => page.locator('#js-file-dropzones .dropzone--loaded');

test('todo junto y con las columnas reconocidas: no pregunta nada y queda listo para ejecutar', async ({ page }) => {
  await hastaArchivos(page, ['brutos', 'gs_pers']);
  await expect(page.locator('#js-file-dropzones .dropzone--empty')).toHaveCount(3);
  await zona(page).setInputFiles([gsPers('GS_PERS_dic.xlsx'), tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(3);
  await expect(page.locator('#js-mapping-form')).toHaveCount(0);
  await expect(page.locator('[data-tab-extra-panel]')).toContainText('Está todo lo que pide');
  await expect(page.locator('#js-next-btn')).toBeEnabled();
  // Lo que la app reconoció sola no queda guardado como si alguien lo hubiera confirmado.
  expect(await page.evaluate(async () => !!(await (await import('/js/db.js')).getFileProfile('MARVAL', 'brutos_file')))).toBe(false);
});

test('pregunta sólo la columna que falta, y lo contestado no se pierde cuando el Tabulado redibuja el paso', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([brutos('BRUTOS_dic.xlsx', 'BASICO_MES')]);
  const form = page.locator('#js-mapping-form');
  await expect(form.locator('[data-fu-field-group="salBaseColumn"]')).toBeVisible();
  await expect(form.locator('[data-fu-field-group="legajoColumn"]')).toBeHidden();
  await form.locator('[name="salBaseColumn"]').selectOption('BASICO_MES');

  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx')]);
  await expect(page.locator('#js-tab-upload .dropzone--loaded')).toBeVisible();
  await expect(form.locator('[name="salBaseColumn"]')).toHaveValue('BASICO_MES');
  await form.locator('button[type=submit]').click();
  await expect(cargados(page)).toHaveCount(2);
  expect(await page.evaluate(async () => (await (await import('/js/db.js')).getFileProfile('MARVAL', 'brutos_file')).mapping.salBaseColumn)).toBe('BASICO_MES');
});

test('un archivo que no dice qué es se pregunta y va adonde se conteste', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx'), brutos('diciembre.xlsx')]);
  const pregunta = page.locator('[data-zona-pregunta]');
  await expect(pregunta).toHaveCount(1);
  await expect(pregunta).toContainText('diciembre.xlsx');
  await expect(cargados(page)).toHaveCount(1);
  await expect(page.locator('#js-next-btn')).toBeDisabled();
  await pregunta.locator('[data-hueco-id="brutos:brutos"]').click();
  await expect(pregunta).toHaveCount(0);
  await expect(cargados(page)).toHaveCount(2);
  await expect(page.locator('.dropzone__warnchip')).toHaveText('sigla no coincide');
});

test('una columna del Tabulado que falta se contesta con un toque', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx', '1999-FUTUROS_ANTICIPO'), brutos('BRUTOS_dic.xlsx')]);
  const panel = page.locator('[data-tab-extra-panel]');
  await expect(panel).toContainText('Una sola pregunta');
  await expect(page.locator('#js-next-btn')).toBeDisabled();
  await panel.locator('[data-tab-extra-candidata="1999-FUTUROS_ANTICIPO"]').click();
  await expect(panel).toContainText('Listo. Guardado para el mes que viene.');
  await expect(page.locator('#js-next-btn')).toBeEnabled();
});

// ── Lo que encontró la auditoría: archivos o columnas equivocadas sin que nadie lo viera ──

const catalogo = (name, alias) => planilla(name, [
  { CODIGO: 'SAL_BASE', DESCRIPCION: 'SUELDO', CLASIFICACION: 'remu', ALIAS: alias },
  { CODIGO: 'A_CTA_FUT_AUMEN', DESCRIPCION: 'A_CTA_FUT_AUMEN', CLASIFICACION: 'remu', ALIAS: 'A_CTA_FUT_AUMEN' },
]);
const rend = (name, sufijo = '', extra = {}) => planilla(name, [1, 2].map(i => ({ CC: `C${i}`, 'CENTRO DE COSTO': `AREA ${i}${sufijo}`, PRECIO: 100 * i, ...extra })));
const ilegible = (name) => ({ name, mimeType: 'application/vnd.ms-excel', buffer: Buffer.from([0x50, 0x4b, 3, 4, 9, 9, 9, 9, 1, 2, 3]) });
const soltar = async (page, selector, archivos) => {
  const datos = await page.evaluateHandle(fs => {
    const d = new DataTransfer();
    fs.forEach(f => d.items.add(new File([Uint8Array.from(atob(f.b), c => c.charCodeAt(0))], f.name)));
    return d;
  }, archivos.map(f => ({ name: f.name, b: f.buffer.toString('base64') })));
  await page.dispatchEvent(selector, 'drop', { dataTransfer: datos });
};

test('varios Rendimientos soltados juntos entran todos, y los que llegan con la pregunta abierta también', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_asiento']);
  await zona(page).setInputFiles([rend('REND 1.xlsx'), rend('REND 2.xlsx', ' B')]);
  const casillero = page.locator('[data-hueco="rend_vs_asiento:rend"]');
  await expect(casillero.locator('#js-mapping-form')).toBeVisible();
  await zona(page).setInputFiles([rend('REND 3.xlsx', ' C')]);
  await expect(page.locator('.toast')).toContainText('REND 3.xlsx');
  await expect(casillero.locator('#js-mapping-form')).toBeVisible();
  await casillero.locator('#js-mapping-form button[type=submit]').click();
  await expect(casillero.locator('.dropzone__count')).toHaveText('3 archivos');
  await expect(casillero).toContainText('6 filas de centro de costo');
});

test('un Rendimiento con otras columnas no se suma y se dice cuál', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_asiento']);
  await zona(page).setInputFiles([rend('REND 1.xlsx'), planilla('REND 2.xlsx', [{ X: 1, 'CENTRO DE COSTO': 'A', PRECIO: 3 }])]);
  const casillero = page.locator('[data-hueco="rend_vs_asiento:rend"]');
  await expect(casillero.locator('[data-multi-rejected]')).toContainText('REND 2.xlsx');
  await casillero.locator('#js-mapping-form button[type=submit]').click();
  await expect(casillero.locator('.dropzone__count')).toHaveText('1 archivo');
  await expect(casillero.locator('[data-multi-rejected]')).toContainText('REND 2.xlsx');
});

test('la cochera de Ganancias no se toma por el descuento de cochera: se pregunta', async ({ page }) => {
  await hastaArchivos(page, ['gs_pers']);
  await zona(page).setInputFiles([
    planilla('TAB_dic.xlsx', NOMBRES.map((n, i) => ({ EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '4830-GTOS_PERSONALES': 100, '4899-COCHERA_IG': 77 }))),
    planilla('GS_PERS_dic.xlsx', NOMBRES.map((_, i) => ({ LEGAJO: String(i + 1), GTOS_PERSONALES: 100, '4899-COCHERA_IG': 77 }))),
  ]);
  const cochera = page.locator('#js-mapping-form [data-fu-field-group="dtoCocheraColumn"]');
  await expect(cochera).toBeVisible();
  await expect(cochera.locator('[name="dtoCocheraColumn"]')).toHaveValue('');
  // En el Tabulado queda sin elegir, ofrecida: sin contestar no se sigue.
  await expect(page.locator('[data-tab-extra-panel]')).toContainText('Una sola pregunta');
  await expect(page.locator('[data-tab-extra-key="tabDtoCocheraColumn"]')).toHaveValue('');
  await expect(page.locator('[data-tab-extra-candidata="4899-COCHERA_IG"]')).toBeVisible();
  await expect(page.locator('#js-next-btn')).toBeDisabled();
});

test('dos archivos sobre un control que pide uno solo: se pregunta cuál', async ({ page }) => {
  await hastaArchivos(page, ['brutos_reporte']);
  await expect(page.locator('[data-zona]')).toBeHidden();
  await soltar(page, '#js-tab-upload .dropzone', [tabulado('TAB_nov.xlsx'), tabulado('TAB_dic.xlsx')]);
  const preguntas = page.locator('[data-zona-pregunta]');
  await expect(preguntas).toHaveCount(2);
  await preguntas.filter({ hasText: 'TAB_dic' }).locator('[data-hueco-id="tab"]').click();
  await expect(preguntas).toHaveCount(0);
  await expect(cargados(page)).toContainText('TAB_dic.xlsx');
});

test('lo elegido en un selector que quedó abierto mientras se redibujaba el paso no se pierde', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  const [deLaZona] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-zona]').click()]);
  await soltar(page, '[data-zona]', [tabulado('TAB_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(1);
  await deLaZona.setFiles([brutos('BRUTOS_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);

  await page.locator('#js-tab-upload #js-replace-btn').click();
  const [delRenglon] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#js-tab-upload .dropzone').click()]);
  await soltar(page, '[data-zona]', [tabulado('TAB_nov.xlsx')]);
  await expect(page.locator('#js-tab-upload')).toContainText('TAB_nov.xlsx');
  await delRenglon.setFiles([tabulado('TAB_bis.xlsx')]);
  await expect(page.locator('#js-tab-upload .dropzone--loaded')).toContainText('TAB_bis.xlsx');
});

test('un catálogo que no se puede leer lo dice, aunque el Tabulado termine después', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([ilegible('CATALOGO.xlsx'), tabulado('TAB_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(1);
  await expect(page.locator('#js-catalog-row .alert--danger')).toBeVisible();
});

test('cambiar un archivo por uno que no se puede leer no deja el anterior en uso', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx')]);
  await expect(page.locator('#js-next-btn')).toBeEnabled();
  await zona(page).setInputFiles([ilegible('BRUTOS_nuevo.xlsx')]);
  await expect(page.locator('[data-zona-pregunta]')).toContainText('Ese lugar ya tiene un archivo');
  await expect(page.locator('#js-next-btn')).toBeDisabled();
  await page.locator('[data-zona-pregunta] [data-hueco-id="brutos:brutos"]').click();
  await expect(page.locator('[data-hueco="brutos:brutos"] .alert--danger')).toBeVisible();
  await expect(page.locator('#js-next-btn')).toBeDisabled();
});

test('una pregunta sin contestar sigue a la vista si cambian los controles', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([brutos('diciembre.xlsx')]);
  await expect(page.locator('[data-zona-pregunta]')).toHaveCount(1);
  await page.locator('#js-prev-btn').click();
  await page.locator('#js-control-rows [data-ctrl="brutos"]').click();
  await page.locator('#js-control-rows [data-ctrl="gs_pers"]').click();
  await page.locator('#js-next-btn').click();
  await expect(page.locator('[data-zona-pregunta]')).toContainText('diciembre.xlsx');
  await expect(page.locator('[data-zona-pregunta] [data-hueco-id="gs_pers:gs_pers"]')).toBeVisible();
});

test('una columna opcional que se usaba y ya no viene se dice, y se puede dejar sin columna', async ({ page }) => {
  await hastaArchivos(page, ['brutos_reporte']);
  await page.evaluate(async () => (await import('/js/db.js')).saveControlConfig('MARVAL', 'brutos_tab_config', { params: {
    tabSalBaseColumn: '1003-SUELDO', tabACuFutAumenColumn: '1017-A_CTA_FUT_AUMEN', tabFecAltaColumn: 'INGRESO_REAL' } }));
  await page.evaluate(() => { const h = location.hash; location.hash = '#/'; setTimeout(() => { location.hash = h; }, 300); });
  await expect(page.locator('#js-control-rows')).toBeVisible();
  if (await page.locator('#js-next-btn').isDisabled()) await page.locator('#js-control-rows [data-ctrl="brutos_reporte"]').click();
  await page.locator('#js-next-btn').click();
  await page.locator('#js-tab-upload #js-file-input').setInputFiles([tabulado('TAB_dic.xlsx')]);
  const panel = page.locator('[data-tab-extra-panel]');
  await expect(panel).toContainText('INGRESO_REAL');
  await panel.locator('[data-tab-extra-vaciar="tabFecAltaColumn"]').click();
  await expect(panel).not.toContainText('INGRESO_REAL');
});

// ── Lo que encontró la segunda auditoría ──

test('soltar un archivo encima de uno cargado lo cambia', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([tabulado('TAB_nov.xlsx'), brutos('BRUTOS_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);
  await soltar(page, '#js-tab-upload .dropzone--loaded', [tabulado('TAB_dic.xlsx')]);
  await expect(page.locator('#js-tab-upload .dropzone--loaded')).toContainText('TAB_dic.xlsx');
  await expect(cargados(page)).toHaveCount(2);
  // Uno que no se puede leer no saca al que estaba.
  await soltar(page, '#js-tab-upload .dropzone--loaded', [{ name: 'nota.pdf', buffer: Buffer.from('x') }]);
  await expect(page.locator('.toast').last()).toContainText('nota.pdf');
  await expect(page.locator('#js-tab-upload .dropzone--loaded')).toContainText('TAB_dic.xlsx');
});

test('dos tandas de Rendimientos seguidas entran enteras', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_asiento']);
  const casillero = page.locator('[data-hueco="rend_vs_asiento:rend"]');
  await zona(page).setInputFiles([rend('REND 1.xlsx')]);
  await casillero.locator('#js-mapping-form button[type=submit]').click();
  await expect(casillero.locator('.dropzone__count')).toHaveText('1 archivo');
  // Sin esperar entre una y otra.
  const lote = (n) => [rend(`REND ${n}.xlsx`, ` ${n}`)].map(f => ({ name: f.name, b: f.buffer.toString('base64') }));
  await page.evaluate(lotes => {
    const input = document.querySelector('[data-zona-input]');
    for (const lote of lotes) {
      const d = new DataTransfer();
      lote.forEach(f => d.items.add(new File([Uint8Array.from(atob(f.b), c => c.charCodeAt(0))], f.name)));
      input.files = d.files;
      input.dispatchEvent(new Event('change'));
    }
  }, [lote(2), lote(3)]);
  await expect(casillero.locator('.dropzone__count')).toHaveText('3 archivos');
  await expect(casillero).toHaveAttribute('data-estado', 'cargado');
});

test('irse del paso con una pregunta abierta y volver no pierde el archivo', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([brutos('BRUTOS_dic.xlsx', 'BASICO_MES'), tabulado('TAB_dic.xlsx')]);
  const form = page.locator('#js-mapping-form');
  await form.locator('[name="salBaseColumn"]').selectOption('BASICO_MES');
  await expect(page.locator('#js-tab-upload .dropzone--loaded')).toBeVisible();
  await expect(page.locator('#js-next-btn')).toBeDisabled();
  await page.locator('#js-prev-btn').click();
  await expect(page.locator('#js-control-rows')).toBeVisible();
  await page.locator('#js-next-btn').click();
  await expect(form.locator('[name="salBaseColumn"]')).toHaveValue('BASICO_MES');
  await form.locator('button[type=submit]').click();
  await expect(cargados(page)).toHaveCount(2);
  await expect(page.locator('#js-next-btn')).toBeEnabled();
});

test('irse del paso apenas se sueltan los archivos no los pierde ni redibuja la pantalla de atrás', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  const fs = [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx')].map(f => ({ name: f.name, b: f.buffer.toString('base64') }));
  await page.evaluate(lote => {
    const d = new DataTransfer();
    lote.forEach(f => d.items.add(new File([Uint8Array.from(atob(f.b), c => c.charCodeAt(0))], f.name)));
    const input = document.querySelector('[data-zona-input]');
    input.files = d.files;
    input.dispatchEvent(new Event('change'));
    document.querySelector('#js-prev-btn').click();
  }, fs);
  await expect(page.locator('#js-control-rows')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('#js-control-rows')).toBeVisible();
  await page.locator('#js-next-btn').click();
  await expect(cargados(page)).toHaveCount(2);
  await expect(page.locator('#js-next-btn')).toBeEnabled();
  // El paso sigue siendo uno solo y la zona recibe.
  await page.locator('[data-hueco="brutos:brutos"] #js-replace-btn').click();
  await zona(page).setInputFiles([brutos('BRUTOS_bis.xlsx')]);
  await expect(page.locator('[data-hueco="brutos:brutos"] .dropzone--loaded')).toContainText('BRUTOS_bis.xlsx');
});

test('el catálogo soltado junto con los reportes se lee primero', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  const orden = await page.evaluateHandle(() => {
    const visto = [];
    document.addEventListener('estado-casillero', e => visto.push(`${e.target.dataset.hueco} ${e.detail}`), true);
    return visto;
  });
  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx', 'BASICO_DEL_MES'), catalogo('CATALOGO.xlsx', 'BASICO_DEL_MES')]);
  // Esa columna sólo la reconoce el catálogo propio: si se leyera con el estándar, preguntaría.
  await expect(cargados(page)).toHaveCount(2);
  const pasos = await orden.jsonValue();
  const termina = pasos.findIndex(p => /^catalogo cargado$/.test(p));
  expect(termina).toBeGreaterThan(-1);
  expect(termina).toBeLessThan(pasos.indexOf('tab leyendo'));
});

test('una columna que se dejó sin asignar no se vuelve a ofrecer en la misma sesión', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([
    planilla('TAB_dic.xlsx', NOMBRES.map((n, i) => ({ EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '1003-SUELDO': 1000, '1017-A_CTA_FUT_AUMEN': 0, FECHA_ALTA_REC: '01/02/2020', FECHA_ALTA_ANT: '01/02/2010' }))),
    brutos('BRUTOS_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);
  const panel = page.locator('[data-tab-extra-panel]');
  const dejar = panel.locator('[data-tab-extra-vaciar]');
  await expect(dejar.first()).toBeVisible();
  const cuantas = await dejar.count();
  for (let i = 0; i < cuantas; i++) await dejar.first().click();
  await expect(dejar).toHaveCount(0);
  await page.locator('[data-hueco="brutos:brutos"] #js-replace-btn').click();
  await zona(page).setInputFiles([brutos('BRUTOS_bis.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);
  await expect(dejar).toHaveCount(0);
});

test('destildar un control y volver a elegirlo no obliga a subir sus archivos de nuevo', async ({ page }) => {
  await hastaArchivos(page, ['brutos', 'gs_pers']);
  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx'), gsPers('GS_PERS_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(3);
  await page.locator('#js-prev-btn').click();
  await page.locator('#js-control-rows [data-ctrl="brutos"]').click();
  await page.locator('#js-next-btn').click();
  await expect(cargados(page)).toHaveCount(2);
  await page.locator('#js-prev-btn').click();
  await page.locator('#js-control-rows [data-ctrl="brutos"]').click();
  await page.locator('#js-next-btn').click();
  await expect(cargados(page)).toHaveCount(3);
  await expect(page.locator('#js-next-btn')).toBeEnabled();
});

// ── Lo que encontró la tercera auditoría ──

const config = (page) => page.evaluate(async () => (await (await import('/js/db.js')).getControlConfig('MARVAL', 'brutos_tab_config'))?.params || null);
const otroMesDe = (page, params) => page.evaluate(async p => (await import('/js/db.js')).saveControlConfig('MARVAL', 'brutos_tab_config', { params: p }), params);
async function volverAEntrar(page, control) {
  await page.evaluate(() => { const h = location.hash; location.hash = '#/'; setTimeout(() => { location.hash = h; }, 300); });
  await expect(page.locator('#js-control-rows')).toBeVisible();
  if (await page.locator('#js-next-btn').isDisabled()) await page.locator(`#js-control-rows [data-ctrl="${control}"]`).click();
  await page.locator('#js-next-btn').click();
}

test('un archivo que comparten dos controles es el mismo para los dos, aunque uno se haya destildado', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_tabu']);
  const otra = page.locator('[data-hueco="compartido:tab_otra_empresa_file"]');
  await soltar(page, '[data-zona]', [tabulado('TAB_dic.xlsx')]);
  await page.locator('[data-zona-pregunta] [data-hueco-id="tab"]').click();
  await expect(page.locator('#js-tab-upload .dropzone--loaded')).toBeVisible();
  await soltar(page, '[data-zona]', [tabulado('TAB_03.xlsx')]);
  await page.locator('[data-zona-pregunta] [data-hueco-id="compartido:tab_otra_empresa_file"]').click();
  await expect(otra).toContainText('TAB_03.xlsx');
  await page.locator('#js-prev-btn').click();
  for (const c of ['rend_vs_tabu', 'rend_x_ee', 'rend_vs_tabu']) await page.locator(`#js-control-rows [data-ctrl="${c}"]`).click();
  await page.locator('#js-next-btn').click();
  await expect(otra).toHaveCount(1);
  await expect(otra).toContainText('TAB_03.xlsx');
});

test('una columna del Tabulado confirmada que ya no viene se pregunta, no se reemplaza sola', async ({ page }) => {
  await hastaArchivos(page, ['brutos_reporte']);
  await otroMesDe(page, { tabSalBaseColumn: '1500-SUELDO_CONFORMADO', tabACuFutAumenColumn: '1017-A_CTA_VIEJO', tabFecAltaColumn: 'INGRESO_REAL' });
  await volverAEntrar(page, 'brutos_reporte');
  await page.locator('#js-tab-upload #js-file-input').setInputFiles([planilla('TAB_dic.xlsx', NOMBRES.map((n, i) => ({ EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '1003-SUELDO': 1000, '1017-A_CTA_FUT_AUMEN': 0, FECHA_ALTA: '01/02/2020' })))]);
  const panel = page.locator('[data-tab-extra-panel]');
  await expect(panel).toContainText('1500-SUELDO_CONFORMADO');
  await expect(panel).toContainText('INGRESO_REAL');
  await expect(page.locator('#js-next-btn')).toBeDisabled();
  // El mismo concepto con otro nombre sí se sigue: lo identifica el código.
  await expect(panel.locator('[data-tab-extra-key="tabACuFutAumenColumn"]')).toHaveValue('1017-A_CTA_FUT_AUMEN');
  await panel.locator('[data-tab-extra-candidata="1003-SUELDO"]').click();
  await panel.locator('[data-tab-extra-candidata="FECHA_ALTA"]').click();
  await expect(page.locator('#js-next-btn')).toBeEnabled();
  expect(await config(page)).toEqual({ tabSalBaseColumn: '1003-SUELDO', tabACuFutAumenColumn: '1017-A_CTA_FUT_AUMEN', tabFecAltaColumn: 'FECHA_ALTA' });
});

test('las columnas del Tabulado que la app reconoce sola no quedan guardadas como confirmadas', async ({ page }) => {
  await hastaArchivos(page, ['brutos_reporte']);
  await page.locator('#js-tab-upload #js-file-input').setInputFiles([tabulado('TAB_dic.xlsx')]);
  await expect(page.locator('[data-tab-extra-panel]')).toContainText('Está todo lo que pide');
  await page.locator('#js-next-btn').click();
  await page.locator('#js-execute-btn').click();
  await expect(page.getByRole('button', { name: /Ver resultados/ }).first()).toBeVisible();
  expect(await config(page)).toBe(null);
});

test('un Rendimiento que no entró sigue dicho aunque enseguida llegue otra tanda', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_asiento']);
  const casillero = page.locator('[data-hueco="rend_vs_asiento:rend"]');
  await zona(page).setInputFiles([rend('REND 1.xlsx')]);
  await casillero.locator('#js-mapping-form button[type=submit]').click();
  await expect(casillero.locator('.dropzone__count')).toHaveText('1 archivo');
  const lotes = [[planilla('REND 2.xlsx', [{ X: 1, 'CENTRO DE COSTO': 'A', PRECIO: 3 }])], [ilegible('REND 3.xlsx')], [rend('REND 4.xlsx', ' D')]]
    .map(l => l.map(f => ({ name: f.name, b: f.buffer.toString('base64') })));
  await page.evaluate(ls => {
    const input = document.querySelector('[data-zona-input]');
    for (const l of ls) {
      const d = new DataTransfer();
      l.forEach(f => d.items.add(new File([Uint8Array.from(atob(f.b), c => c.charCodeAt(0))], f.name)));
      input.files = d.files;
      input.dispatchEvent(new Event('change'));
    }
  }, lotes);
  await expect(casillero.locator('.dropzone__count')).toHaveText('2 archivos');
  await expect(casillero.locator('[data-multi-rejected]')).toHaveCount(2);
  await expect(casillero.locator('[data-multi-rejected]').nth(1)).toContainText('REND 3.xlsx');
});

test('si hay que contestar por el catálogo, los reportes esperan y se leen con el elegido', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([catalogo('CATALOGO_1.xlsx', 'SAL_BASE')]);
  await expect(page.locator('#js-catalog-status')).toContainText('CATALOGO_1.xlsx');
  await zona(page).setInputFiles([catalogo('CATALOGO_2.xlsx', 'BASICO_DEL_MES'), tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx', 'BASICO_DEL_MES')]);
  await expect(page.locator('[data-zona-pregunta]')).toHaveCount(1);
  await expect(page.locator('[data-zona-esperan]')).toBeVisible();
  await expect(cargados(page)).toHaveCount(0);
  await expect(page.locator('#js-next-btn')).toBeDisabled();
  await page.locator('[data-zona-pregunta] [data-hueco-id="catalogo"]').click();
  await expect(cargados(page)).toHaveCount(2);
  await expect(page.locator('#js-catalog-status')).toContainText('CATALOGO_2.xlsx');
  await expect(page.locator('#js-next-btn')).toBeEnabled();
  // Y si la respuesta es que no, entran igual con el que estaba.
  await zona(page).setInputFiles([catalogo('CATALOGO_3.xlsx', 'OTRO'), brutos('BRUTOS_bis.xlsx', 'BASICO_DEL_MES')]);
  await page.locator('[data-zona-pregunta]', { hasText: 'CATALOGO_3' }).getByText('No usarlo').click();
  await expect(page.locator('#js-catalog-status')).toContainText('CATALOGO_2.xlsx');
  await page.locator('[data-zona-pregunta] [data-hueco-id="brutos:brutos"]').click();
  await expect(page.locator('[data-hueco="brutos:brutos"] .dropzone--loaded')).toContainText('BRUTOS_bis.xlsx');
});

test('deshacer lo único que se había elegido también borra lo guardado', async ({ page }) => {
  await hastaArchivos(page, ['brutos_reporte']);
  await page.locator('#js-tab-upload #js-file-input').setInputFiles([tabulado('TAB_dic.xlsx')]);
  const panel = page.locator('[data-tab-extra-panel]');
  await panel.locator('[data-tab-extra-resueltas] summary').click();
  const noViene = panel.locator('[aria-pressed][data-tab-extra-omit="tabSalBaseColumn"]');
  await noViene.click();
  await expect(noViene).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => config(page)).toEqual({ tabSalBaseColumn: '__omitido__' });
  await noViene.click();
  await expect(panel.locator('[data-tab-extra-key="tabSalBaseColumn"]')).toHaveValue('1003-SUELDO');
  await expect.poll(() => config(page)).toEqual({});
  await expect(page.locator('#js-next-btn')).toBeEnabled();
});

test('sumar un control con la pregunta del catálogo abierta no pierde los archivos que esperan', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([catalogo('CATALOGO_1.xlsx', 'SAL_BASE')]);
  await expect(page.locator('#js-catalog-status')).toContainText('CATALOGO_1.xlsx');
  await zona(page).setInputFiles([catalogo('CATALOGO_2.xlsx', 'BASICO_DEL_MES'), tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx', 'BASICO_DEL_MES')]);
  await expect(page.locator('[data-zona-pregunta]')).toHaveCount(1);
  await page.locator('#js-prev-btn').click();
  await page.locator('#js-control-rows [data-ctrl="gs_pers"]').click();
  await page.locator('#js-next-btn').click();
  await expect(page.locator('[data-zona-pregunta]')).toHaveCount(1);
  await expect(page.locator('[data-zona-esperan]')).toBeVisible();
  await page.locator('[data-zona-pregunta] [data-hueco-id="catalogo"]').click();
  await expect(cargados(page)).toHaveCount(2);
});

test('lo que se contesta sobre un nombre no se vuelve a preguntar el mes siguiente', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([brutos('sueldos banfield 11-2026.xlsx')]);
  const pregunta = page.locator('[data-zona-pregunta]');
  await expect(page.locator('[data-zona-preguntas]')).toContainText('queda para la próxima vez');
  await pregunta.locator('[data-hueco-id="brutos:brutos"]').click();
  await expect(cargados(page)).toHaveCount(1);
  await page.reload();
  const id = await page.evaluate(async () => (await (await import('/js/db.js')).getClientByCode('MARVAL')).id);
  await page.evaluate(h => { location.hash = '#/'; location.hash = h; }, `#/controls/${id}`);
  await page.locator('#js-control-rows [data-ctrl="brutos"]').click();
  await page.locator('#js-next-btn').click();
  await expect(cargados(page)).toHaveCount(0);
  await zona(page).setInputFiles([brutos('sueldos banfield 12-2026.xlsx')]);
  await expect(cargados(page)).toHaveCount(1);
  await expect(pregunta).toHaveCount(0);
  // Se dice que fue por lo contestado, y si estaba mal se deshace y se olvida.
  await expect(page.locator('[data-zona-sabido]')).toContainText('sueldos banfield 12-2026.xlsx');
  await page.locator('[data-zona-no-es]').click();
  await expect(page.locator('[data-zona-sabido]')).toHaveCount(0);
  await expect(pregunta).toContainText('sueldos banfield 12-2026.xlsx');
  await expect(pregunta.locator('[data-hueco-id="brutos:brutos"]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('archivos:MARVAL'))).toBe('{}');
});

test('un archivo que ningún control elegido pide queda afuera en un renglón, y se puede recuperar', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx'), gsPers('GS_PERS_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);
  const afuera = page.locator('[data-zona-afuera]');
  await expect(afuera).toContainText('GS_PERS_dic.xlsx');
  await expect(page.locator('[data-zona-pregunta]')).toHaveCount(0);
  await expect(page.locator('#js-next-btn')).toBeEnabled();
  await afuera.locator('[data-zona-revisar]').click();
  await expect(page.locator('[data-zona-pregunta]')).toContainText('GS_PERS_dic.xlsx');
  await expect(afuera).toHaveCount(0);
});

test('«No usar ninguno de estos» contesta todas las preguntas juntas', async ({ page }) => {
  await hastaArchivos(page, ['brutos', 'gs_pers']);
  await zona(page).setInputFiles([brutos('uno.xlsx'), brutos('dos.xlsx'), brutos('tres.xlsx')]);
  await expect(page.locator('[data-zona-pregunta]')).toHaveCount(3);
  await page.locator('[data-zona-ninguno]').click();
  await expect(page.locator('[data-zona-pregunta]')).toHaveCount(0);
  await expect(page.locator('#js-file-dropzones .dropzone--empty')).toHaveCount(3);
});

test('dos controles que piden el mismo archivo preguntan sus columnas una sola vez', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_tabu', 'rend_vs_asiento']);
  const rend = planilla('REND 12-2026.xlsx', [{ ID_CENTRO_COSTO: 'C1', 'CENTRO DE COSTO': 'ZONA SUR', SUELDOS: 1000, 'ASIGNACION ESTIMULO': 0, RETIROS: 0, 'CARGAS SOCIALES (Sin sac)': 0, 'PROVISION MES': 0, 'PROVISION CARGAS SOCIALES MES': 0, 'COSTO TOTAL': 1000 }]);
  await zona(page).setInputFiles([rend]);
  const forms = page.locator('#js-mapping-form');
  await expect(forms).toHaveCount(2);
  const primero = forms.first();
  for (const g of await primero.locator('[data-fu-field-group]:visible').all()) {
    const sel = g.locator('select');
    if (!(await sel.inputValue())) {
      if (await g.locator('[data-fu-omit]').count()) await g.locator('[data-fu-omit]').click();
      else await sel.selectOption('SUELDOS');
    }
  }
  await primero.locator('button[type=submit]').click();
  await expect(forms).toHaveCount(0);
  await expect(page.locator('.dropzone--loaded', { hasText: 'REND 12-2026.xlsx' })).toHaveCount(2);

  // Un archivo que no dice qué es no cambia los que ya están sin decirlo.
  await zona(page).setInputFiles([{ ...rend, name: 'datos.xlsx' }]);
  const respuestas = page.locator('[data-zona-pregunta]').getByRole('button', { name: /Rendimiento.*(cambia el|se suma al) que está/ });
  await expect(respuestas).toHaveCount(2);
  await page.locator('[data-zona-pregunta]').getByRole('button', { name: 'No usarlo' }).click();

  // Corregir la columna en uno corrige también al que usaba la misma.
  const datos = page.locator('.dropzone--loaded', { hasText: 'REND 12-2026.xlsx' });
  const panel = page.locator('[data-hueco="rend_vs_tabu:rend"] details').first();
  await panel.locator('summary').first().click();
  const campo = page.locator('[data-hueco="rend_vs_tabu:rend"] [data-fu-remap-key]:not([disabled])').last();
  const clave = await campo.getAttribute('data-fu-remap-key');
  await campo.selectOption('PROVISION MES');
  await page.locator('[data-hueco="rend_vs_tabu:rend"] #js-remap-apply').click();
  await expect(page.locator('body')).toContainText('También corregí la columna en «REND 12-2026.xlsx»');
  await expect(datos).toHaveCount(2);
  expect(await page.evaluate(async k => (await (await import('/js/db.js')).getFileProfile('MARVAL', 'rend_file')).mapping[k], clave)).toBe('PROVISION MES');
});

test('si los archivos dicen otro mes, el Paso 3 ofrece pasar la corrida a ese mes', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  const otro = await page.evaluate(async () => { const d = await import('/js/utils/dates.js'); return d.previousPeriod(d.currentPeriod()); });
  const enNombre = otro.split('-').reverse().join('-');
  await zona(page).setInputFiles([tabulado(`TAB ${enNombre}.xlsx`), brutos(`BRUTOS ${enNombre}.xlsx`)]);
  await expect(cargados(page)).toHaveCount(2);
  await page.locator('#js-next-btn').click();
  await expect(page.locator('#js-period-select')).not.toHaveValue(otro);
  await page.locator('[data-usar-mes]').click();
  await expect(page.locator('#js-period-select')).toHaveValue(otro);
  await expect(page.locator('[data-otro-mes]')).toHaveCount(0);
});
