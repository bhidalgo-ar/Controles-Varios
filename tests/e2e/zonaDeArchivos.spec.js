// zonaDeArchivos.spec.js — El Paso 2 con todos los archivos soltados juntos (D-165). Datos inventados.

import { test, expect } from '@playwright/test';
import ExcelJS from 'exceljs';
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

test('un ZIP con todo adentro se reparte igual, en la zona o sobre un casillero (D-215)', async ({ page }) => {
  const zip = (...archivos) => {
    const cfb = XLSX.CFB.utils.cfb_new();
    for (const a of archivos) XLSX.CFB.utils.cfb_add(cfb, `/${a.name}`, a.buffer);
    return { name: 'mes.zip', mimeType: 'application/zip', buffer: Buffer.from(XLSX.CFB.write(cfb, { fileType: 'zip', type: 'buffer', compression: true })) };
  };
  await hastaArchivos(page, ['brutos', 'gs_pers']);
  await zona(page).setInputFiles([zip(gsPers('GS_PERS_dic.xlsx'))]);
  await expect(cargados(page)).toHaveCount(1);
  await page.locator('#js-file-dropzones .dropzone--empty input[type="file"]').first().setInputFiles([zip(tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx'))]);
  await expect(cargados(page)).toHaveCount(3);
  await expect(page.locator('#js-next-btn')).toBeEnabled();
});

test('si se pasa a otro cliente mientras se abre el ZIP, no se carga en ése (D-215)', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await page.evaluate(async () => {
    const { conZipsAbiertos } = await import('/js/ui/fileUpload.js');
    window.entro = false;
    const cerrojo = new Promise(r => { window.soltar = r; });
    const lento = new File(['x'], 'mes.zip');
    lento.slice = () => ({ arrayBuffer: () => cerrojo.then(() => new ArrayBuffer(0)) });
    window.termino = conZipsAbiertos([lento], () => { window.entro = true; });
    window.location.hash = '#/';
  });
  await expect(page.locator('.home-table__row')).toBeVisible();
  await page.evaluate(() => { window.soltar(); return window.termino; });
  await expect(page.locator('.toast', { hasText: 'saliste de la pantalla' })).toBeVisible();
  expect(await page.evaluate(() => window.entro)).toBe(false);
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

// ── Segunda vuelta de la auditoría (D-184) ──

const rendCorto = (name, extra = {}) => planilla(name, [1, 2].map(i => ({ CC: `C${i}`, 'CENTRO DE COSTO': `AREA ${i}`, PRECIO: 100 * i, 'COSTO TOTAL': 100 * i, ...extra })));
/** Confirma el formulario de columnas que esté abierto, declarando ausentes las que no se reconocieron. */
async function confirmarColumnas(page) {
  const form = page.locator('#js-mapping-form').first();
  await expect(form).toBeVisible();
  for (const g of await form.locator('[data-fu-field-group]:visible').all()) {
    if (!(await g.locator('select').inputValue()) && await g.locator('[data-fu-omit]').count()) await g.locator('[data-fu-omit]').click();
  }
  await form.locator('button[type=submit]').click();
}
const ejecutar = async (page) => {
  await page.locator('#js-next-btn').click();
  await page.locator('#js-execute-btn').click();
  await expect(page.locator('.runbar--ok')).toBeVisible();
};

test('un concepto marcado «no la trae» que vuelve con importe se dice en el Paso 2 y arriba del resultado', async ({ page }) => {
  await hastaArchivos(page, ['gs_pers']);
  await page.evaluate(async () => (await import('/js/db.js')).saveControlConfig('MARVAL', 'brutos_tab_config', { params: { tabDtoCocheraColumn: '__omitido__' } }));
  await page.reload();
  await page.locator('#js-control-rows [data-ctrl="gs_pers"]').click();
  await page.locator('#js-next-btn').click();
  const conCochera = planilla('TAB_dic.xlsx', NOMBRES.map((n, i) => ({ EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '4830-GTOS_PERSONALES': 100, '8805-DTO_COCHERA': 300 })));
  await zona(page).setInputFiles([conCochera, gsPers('GS_PERS_dic.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);
  const aviso = page.locator('[data-tab-extra-volvio="tabDtoCocheraColumn"]');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('«8805-DTO_COCHERA» con importe en 4 filas');
  // Avisa y deja seguir.
  await ejecutar(page);
  await page.locator('#js-run-results').click();
  await expect(page.locator('[data-tab-origin]')).toContainText('«8805-DTO_COCHERA» (4 filas)');

  await page.goBack();
  await page.locator('#js-control-rows [data-ctrl="gs_pers"]').waitFor();
  if (await page.locator('#js-control-rows [data-ctrl="gs_pers"]').getAttribute('aria-pressed') === 'false') await page.locator('#js-control-rows [data-ctrl="gs_pers"]').click();
  await page.locator('#js-next-btn').click();
  await aviso.getByRole('button', { name: 'Usar esta columna' }).click();
  await expect(page.locator('[data-tab-extra-key="tabDtoCocheraColumn"]')).toHaveValue('8805-DTO_COCHERA');
  await expect(aviso).toHaveCount(0);
});

test('el reporte que armó la propia app no entra sin preguntar', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  const ws = wb.addWorksheet('Brutos');
  ws.addRow(['LEGAJO', 'SAL_BASE', 'A_CTA_FUT_AUMEN']);
  NOMBRES.forEach((_, i) => ws.addRow([String(i + 1), 1000 * (i + 1), 0]));
  const deLaApp = { name: 'Brutos_Reporte_122026.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  await zona(page).setInputFiles([tabulado('TAB_dic.xlsx'), deLaApp]);
  const pregunta = page.locator('[data-dz-de-la-app]');
  await expect(pregunta).toContainText('lo armó esta app, no es el archivo del cliente');
  await expect(page.locator('#js-tab-upload .dropzone--loaded')).toBeVisible();
  await expect(page.locator('#js-next-btn')).toBeDisabled();
  await pregunta.getByRole('button', { name: 'Elegir otro' }).click();
  await expect(cargados(page)).toHaveCount(1);
  await zona(page).setInputFiles([deLaApp]);
  await pregunta.getByRole('button', { name: 'Usarlo igual' }).click();
  await expect(cargados(page)).toHaveCount(2);
  await expect(page.locator('.dropzone__warnchip')).toHaveText('lo armó esta app');
  // Uno del cliente que se llama parecido entra solo.
  await zona(page).setInputFiles([brutos('Reporte_Brutos_122026.xlsx')]);
  await page.locator('[data-zona-pregunta] [data-hueco-id="brutos:brutos"]').click();
  await expect(page.locator('[data-hueco="brutos:brutos"] .dropzone--loaded')).toContainText('Reporte_Brutos_122026.xlsx');
  await expect(pregunta).toHaveCount(0);
});

test('cambiar el Rendimiento lo cambia en los dos controles que lo usan', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_tabu', 'rend_vs_asiento']);
  await zona(page).setInputFiles([rendCorto('REND.xlsx')]);
  await confirmarColumnas(page);
  const uno = page.locator('[data-hueco="rend_vs_tabu:rend"]'), varios = page.locator('[data-hueco="rend_vs_asiento:rend"]');
  await expect(uno.locator('.dropzone--loaded')).toBeVisible();
  await expect(varios.locator('.dropzone__count')).toHaveText('1 archivo');
  await zona(page).setInputFiles([rendCorto('REND nuevo.xlsx')]);
  const pregunta = page.locator('[data-zona-pregunta]');
  await expect(pregunta).toHaveCount(1);
  await expect(pregunta).toContainText('¿Lo cambiás por éste o lo sumás?');
  await expect(pregunta.getByRole('button', { name: /se suma al que está/ })).toHaveCount(1);
  await pregunta.getByRole('button', { name: /cambia el que está/ }).click();
  await expect(uno).toContainText('REND nuevo.xlsx');
  await expect(varios).toContainText('REND nuevo.xlsx');
  await expect(varios.locator('.dropzone__count')).toHaveText('1 archivo');
  await zona(page).setInputFiles([rendCorto('REND parte 2.xlsx')]);
  await pregunta.getByRole('button', { name: /se suma al que está/ }).click();
  await expect(varios.locator('.dropzone__count')).toHaveText('2 archivos');
  await expect(uno).toContainText('REND nuevo.xlsx');
});

test('con dos Rendimientos, el que no se usa en un control dice en cuál', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_tabu', 'rend_vs_asiento']);
  await zona(page).setInputFiles([rendCorto('REND 01.xlsx'), rendCorto('REND 03.xlsx')]);
  await page.locator('[data-zona-pregunta]').first().locator('[data-hueco-id="rend_vs_tabu:rend"]').click();
  await expect(page.locator('.toast', { hasText: 'REND 03.xlsx' })).toContainText(/no se usó en Rendimiento vs Tabulado/i);
});

test('corregir una columna llega también al control que estaba destildado', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_tabu', 'rend_vs_asiento']);
  await zona(page).setInputFiles([rendCorto('REND.xlsx', { 'PROVISION MES': 7, 'PROVISION SAC MES': 900 })]);
  await confirmarColumnas(page);
  const varios = page.locator('[data-hueco="rend_vs_asiento:rend"]');
  await expect(varios.locator('.dropzone__count')).toHaveText('1 archivo');
  const destildar = async () => {
    await page.locator('#js-prev-btn').click();
    await page.locator('#js-control-rows [data-ctrl="rend_vs_asiento"]').click();
    await page.locator('#js-next-btn').click();
  };
  await destildar();
  const uno = page.locator('[data-hueco="rend_vs_tabu:rend"]');
  await uno.locator('details summary').first().click();
  await uno.locator('[data-fu-remap-key="provMesColumn"]').selectOption('PROVISION SAC MES');
  await uno.locator('#js-remap-apply').click();
  await expect(uno.locator('.dropzone--loaded')).toBeVisible();
  await destildar();
  await expect(page.locator('.toast', { hasText: 'También corregí la columna en «REND.xlsx»' })).toBeVisible();
  await expect(varios.locator('.dropzone__count')).toHaveText('1 archivo');
  await varios.locator('#js-multi-remap').click();
  await expect(varios.locator('[name="provMesColumn"]')).toHaveValue('PROVISION SAC MES');
});

test('el renglón de lo que se ubicó solo se va cuando ese lugar tiene otro archivo', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([brutos('Listado empresa 11-2026.xlsx')]);
  await page.locator('[data-zona-pregunta] [data-hueco-id="brutos:brutos"]').click();
  const casillero = page.locator('[data-hueco="brutos:brutos"]');
  await expect(casillero.locator('.dropzone--loaded')).toBeVisible();
  await casillero.locator('#js-replace-btn').click();
  await zona(page).setInputFiles([brutos('Listado empresa 12-2026.xlsx')]);
  await expect(page.locator('[data-zona-sabido]')).toContainText('Listado empresa 12-2026.xlsx');
  await expect(casillero.locator('.dropzone--loaded')).toBeVisible();
  await expect(page.locator('[data-zona-sabido]')).toBeVisible();
  await casillero.locator('#js-replace-btn').click();
  await casillero.locator('#js-file-input').setInputFiles([brutos('BRUTOS dos.xlsx')]);
  await expect(casillero.locator('.dropzone--loaded')).toContainText('BRUTOS dos.xlsx');
  await expect(page.locator('[data-zona-sabido]')).toHaveCount(0);
});

test('un archivo vacío o que no es una planilla se rechaza con el motivo', async ({ page }) => {
  await hastaArchivos(page, ['brutos', 'gs_pers']);
  await zona(page).setInputFiles([{ ...brutos('BRUTOS.xlsx'), buffer: Buffer.alloc(0) }, planilla('GS_PERS.xlsx', []), { ...brutos('TAB.xlsx'), buffer: Buffer.from('hola\nqué tal\n') }]);
  await expect(page.locator('[data-hueco="brutos:brutos"] .alert--danger')).toContainText('está vacío');
  await expect(page.locator('[data-hueco="gs_pers:gs_pers"] .alert--danger')).toContainText('está vacío');
  await expect(page.locator('#js-tab-upload .alert--danger')).toContainText('una sola columna');
  await expect(page.locator('#js-mapping-form')).toHaveCount(0);
});

test('volver a la configuración trae los archivos de esa corrida, aunque después se hayan cambiado', async ({ page }) => {
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([tabulado('TAB.xlsx'), brutos('BRUTOS uno.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);
  await ejecutar(page);
  await page.locator('#js-run-results').click();
  await expect(page).toHaveURL(/control-results/);
  const resultado = page.url();
  const clientId = await page.evaluate(async () => (await (await import('/js/db.js')).getClientByCode('MARVAL')).id);
  const volver = `#/controls/${clientId}/run/${resultado.split('/').pop()}`;
  await page.evaluate(h => { location.hash = h; }, volver);
  const casillero = page.locator('[data-hueco="brutos:brutos"]');
  await expect(casillero).toContainText('BRUTOS uno.xlsx');
  await casillero.locator('#js-replace-btn').click();
  await casillero.locator('#js-file-input').setInputFiles([brutos('BRUTOS dos.xlsx')]);
  await expect(casillero).toContainText('BRUTOS dos.xlsx');
  await page.evaluate(h => { location.hash = h; }, resultado.split('#')[1]);
  await expect(page.locator('#js-control-rows, .wizard-onepane')).toHaveCount(0);
  await page.evaluate(h => { location.hash = h; }, volver);
  await expect(casillero).toContainText('BRUTOS uno.xlsx');
});

test('archivos de meses distintos: el Paso 3 dice cuál es de cuál', async ({ page }) => {
  await hastaArchivos(page, ['brutos', 'gs_pers']);
  await zona(page).setInputFiles([tabulado('TAB 12-2026.xlsx'), brutos('BRUTOS 11-2026.xlsx'), gsPers('GS_PERS 12-2026.xlsx')]);
  await expect(cargados(page)).toHaveCount(3);
  await page.locator('#js-next-btn').click();
  await expect(page.locator('[data-meses-distintos]')).toContainText('de Noviembre 2026, «BRUTOS 11-2026.xlsx»');
  await expect(page.locator('#js-execute-btn')).toBeEnabled();
});

// ── Tercera vuelta (D-184) ──

const conta = (name, debe, desde = 0) => planilla(name, NOMBRES.map((_, i) => ({ ID_EMPLEADO: String(i + 1 + desde), NOMBRE: 'X', APELLIDO_1: 'Y', ID_CONCEPTO: '1003', NOMBRE_LARGO: 'SUELDO',
  CUENTA_CONTAB: '5101', N_CUENTA_CONTABLE: 'S', ID_CONTA: '1', ID_CENTRO_COSTO: '10', CC_NOMBRE: 'VENTAS', DEBE: debe, HABER: 0 })));
const nombresEn = (casillero) => casillero.locator('.dropzone__fileitem .dropzone__file');

test('corregir un mes de la Contabilidad cambia ése y deja los otros', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_asiento']);
  const casillero = page.locator('[data-hueco="rend_vs_asiento:conta"]');
  await zona(page).setInputFiles([conta('CONTA oct.xlsx', 1), conta('CONTA nov.xlsx', 2, 10), conta('CONTA dic.xlsx', 3, 20)]);
  await expect(casillero.locator('.dropzone__count')).toHaveText('3 archivos');
  await zona(page).setInputFiles([conta('CONTA dic (1).xlsx', 9, 20)]);
  const pregunta = page.locator('[data-zona-pregunta]');
  await expect(pregunta.getByRole('button', { name: /se suma a los que están/ })).toBeVisible();
  await pregunta.getByRole('button', { name: /cambia «CONTA dic\.xlsx»/ }).click();
  await expect(nombresEn(casillero)).toHaveText(['CONTA oct.xlsx', 'CONTA nov.xlsx', 'CONTA dic (1).xlsx']);
  await expect(pregunta).toHaveCount(0);
});

test('dos partes corregidas soltadas juntas entran las dos, cada una en lugar de la suya', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_asiento']);
  const casillero = page.locator('[data-hueco="rend_vs_asiento:conta"]');
  await zona(page).setInputFiles([conta('CONTA 01.xlsx', 1), conta('CONTA 03.xlsx', 2, 10)]);
  await expect(casillero.locator('.dropzone__count')).toHaveText('2 archivos');
  await zona(page).setInputFiles([conta('CONTA 01 (1).xlsx', 5), conta('CONTA 03 (1).xlsx', 6, 10)]);
  const pregunta = page.locator('[data-zona-pregunta]');
  await pregunta.filter({ hasText: 'CONTA 01 (1).xlsx' }).getByRole('button', { name: /cambia «CONTA 01\.xlsx»/ }).click();
  await expect(nombresEn(casillero)).toHaveText(['CONTA 03.xlsx', 'CONTA 01 (1).xlsx']);
  await pregunta.getByRole('button', { name: /cambia «CONTA 03\.xlsx»/ }).click();
  await expect(nombresEn(casillero)).toHaveText(['CONTA 01 (1).xlsx', 'CONTA 03 (1).xlsx']);
  // Contestar la segunda sin esperar a que se lea la primera da lo mismo.
  await zona(page).setInputFiles([conta('CONTA 01 (2).xlsx', 7), conta('CONTA 03 (2).xlsx', 8, 10)]);
  await expect(pregunta).toHaveCount(2);
  await page.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('[data-zona-pregunta] [data-accion="cambia"]').click(); });
  await expect(nombresEn(casillero)).toHaveText(['CONTA 01 (2).xlsx', 'CONTA 03 (2).xlsx']);
});

test('dos Rendimientos nuevos con otro nombre: el segundo no puede sacar al primero, y el botón dice cuántos se van', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_tabu', 'rend_vs_asiento']);
  await zona(page).setInputFiles([rendCorto('REND.xlsx')]);
  await confirmarColumnas(page);
  const uno = page.locator('[data-hueco="rend_vs_tabu:rend"]'), varios = page.locator('[data-hueco="rend_vs_asiento:rend"]');
  await expect(uno.locator('.dropzone--loaded')).toBeVisible();
  await expect(varios.locator('.dropzone__count')).toHaveText('1 archivo');
  await varios.locator('#js-multi-file-input').setInputFiles([rendCorto('REND bis.xlsx', { 'COSTO TOTAL': 1 })]);
  await expect(varios.locator('.dropzone__count')).toHaveText('2 archivos');

  await zona(page).setInputFiles([rendCorto('REND norte.xlsx'), rendCorto('REND sur.xlsx', { 'COSTO TOTAL': 5 })]);
  const deVarios = (nombre) => page.locator('[data-zona-pregunta]').filter({ hasText: nombre }).filter({ hasText: '¿' }).filter({ has: page.locator('[data-hueco-id="rend_vs_asiento:rend"]') });
  await deVarios('REND norte.xlsx').getByRole('button', { name: /cambia los 2 que están/ }).click();
  await expect(nombresEn(varios)).toHaveText(['REND norte.xlsx']);
  const segunda = deVarios('REND sur.xlsx');
  await expect(segunda).toContainText('¿Sumás éste?');
  await expect(segunda.getByRole('button', { name: /cambia/ })).toHaveCount(0);
  await segunda.getByRole('button', { name: /se suma al que está/ }).click();
  await expect(nombresEn(varios)).toHaveText(['REND norte.xlsx', 'REND sur.xlsx']);
});

test('el que no se usó nombra el control que lo dejó afuera, no el que todavía pregunta', async ({ page }) => {
  await hastaArchivos(page, ['rend_vs_tabu', 'rend_vs_asiento']);
  await page.locator('[data-hueco="rend_vs_asiento:rend"] input[type=file]').setInputFiles([rendCorto('REND 01.xlsx')]);
  await confirmarColumnas(page);
  await expect(page.locator('[data-hueco="rend_vs_asiento:rend"] .dropzone__count')).toHaveText('1 archivo');
  await zona(page).setInputFiles([rendCorto('REND 01.xlsx'), rendCorto('REND 03.xlsx')]);
  await page.locator('[data-zona-pregunta]').first().locator('[data-hueco-id="rend_vs_tabu:rend"]').click();
  const aviso = page.locator('.toast', { hasText: 'REND 03.xlsx' });
  await expect(aviso).toContainText(/no se usó en Rendimiento vs Tabulado/i);
  await expect(aviso).not.toContainText(/Asiento/i);
});

test('volver a una corrida trae las columnas que usó, aunque después se hayan corregido', async ({ page }) => {
  const conDos = (name) => planilla(name, NOMBRES.map((_, i) => ({ LEGAJO: String(i + 1), SAL_BASE: 1000 * (i + 1), SAL_OTRO: 7, A_CTA_FUT_AUMEN: 0 })));
  const tabDos = (name) => planilla(name, NOMBRES.map((n, i) => ({ EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '1003-SUELDO': 1000 * (i + 1), '1004-SUELDO_BIS': 7, '1017-A_CTA_FUT_AUMEN': 0 })));
  await hastaArchivos(page, ['brutos']);
  await zona(page).setInputFiles([tabDos('TAB.xlsx'), conDos('BRUTOS.xlsx')]);
  await expect(cargados(page)).toHaveCount(2);
  const deBrutos = page.locator('[data-hueco="brutos:brutos"] [data-fu-remap-key="salBaseColumn"]');
  const delTab = page.locator('[data-tab-extra-key="tabSalBaseColumn"]');
  await expect(deBrutos).toHaveValue('SAL_BASE');
  await expect(delTab).toHaveValue('1003-SUELDO');
  await ejecutar(page);
  await page.locator('#js-run-results').click();
  await expect(page).toHaveURL(/control-results/);
  const run = page.url().split('/').pop();
  const clientId = await page.evaluate(async () => (await (await import('/js/db.js')).getClientByCode('MARVAL')).id);
  const ir = async (h) => { await page.evaluate(x => { location.hash = x; }, h); };

  // Otro mes, con las dos columnas corregidas y sin ejecutar.
  await ir(`#/controls/${clientId}`);
  await page.locator('#js-control-rows [data-ctrl="brutos"]').waitFor();
  if (await page.locator('#js-control-rows [data-ctrl="brutos"]').getAttribute('aria-pressed') === 'false') await page.locator('#js-control-rows [data-ctrl="brutos"]').click();
  await page.locator('#js-next-btn').click();
  await zona(page).setInputFiles([conDos('BRUTOS otro mes.xlsx')]);
  await expect(page.locator('[data-hueco="brutos:brutos"]')).toContainText('BRUTOS otro mes.xlsx');
  await page.locator('[data-hueco="brutos:brutos"] details summary').first().click();
  await deBrutos.selectOption('SAL_OTRO');
  await page.locator('[data-hueco="brutos:brutos"] #js-remap-apply').click();
  await expect(deBrutos).toHaveValue('SAL_OTRO');
  await page.locator('[data-tab-extra-resueltas] summary').click();
  await delTab.selectOption('1004-SUELDO_BIS');

  await ir(`#/controls/${clientId}/run/${run}`);
  await expect(page.locator('[data-hueco="brutos:brutos"]')).toContainText('BRUTOS.xlsx');
  await expect(deBrutos).toHaveValue('SAL_BASE');
  await expect(delTab).toHaveValue('1003-SUELDO');
  await expect(page.locator('.toast', { hasText: 'También corregí' })).toHaveCount(0);
  // Volver a correr la vieja no pisa la corrección que ya estaba guardada.
  await ejecutar(page);
  expect(await page.evaluate(async () => (await (await import('/js/db.js')).getControlConfig('MARVAL', 'brutos_tab_config')).params.tabSalBaseColumn)).toBe('1004-SUELDO_BIS');
});
