// corridaVigente.spec.js — Lo que se ve en el asistente es de ESTA corrida, de ESTE cliente y de ESTE mes.
//
// Cubre lo que sólo pasa en la app andando: salir de un resultado y cambiar un archivo, pasar de un cliente a
// otro con las flechas o con una corrida en curso, volver a la configuración de otro mes, un control que se
// rompe y el navegador sin espacio. Los archivos se arman acá, con datos inventados.

import { test, expect } from '@playwright/test';
import XLSX from 'xlsx';

const NOMBRES = ['SANGUINETTI JAVIER', 'FALCIONI JULIO CESAR', 'ERVITI WALTER', 'SILVA SANTIAGO'];
const planilla = (name, rows) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Hoja1');
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
};
const tabulado = (name) => planilla(name, NOMBRES.map((n, i) => ({
  EMPLEADO: String(i + 1), 'APELLIDO Y NOMBRE': n, '1003-SUELDO': 1000 * (i + 1), '1017-A_CTA_FUT_AUMEN': 0,
  '4830-GTOS_PERSONALES': 100, '8805-DTO_COCHERA': 0,
})));
const brutos = (name, extra = 0) => planilla(name, NOMBRES.map((_, i) => ({ LEGAJO: String(i + 1), SAL_BASE: 1000 * (i + 1) + extra, A_CTA_FUT_AUMEN: 0 })));
const gsPers = (name) => planilla(name, NOMBRES.map((_, i) => ({ LEGAJO: String(i + 1), GTOS_PERSONALES: 100, DTO_COCHERA: 0 })));

const crearCliente = (page, name, code) => page.evaluate(async ([name, code]) => {
  const db = await import('/js/db.js');
  await db.createClient(name, '', { code, sourceSystem: 'meta4' });
  return (await db.getClientByCode(code)).id;
}, [name, code]);

const ir = (page, hash) => page.evaluate(h => { location.hash = h; }, hash);

/** Suelta un archivo en la zona del Paso 2, contesta las columnas si pregunta alguna y espera a que quede cargado. */
async function subir(page, archivo) {
  // El botón de cambiar el archivo aparece recién cuando quedó cargado; el nombre se ve antes, mientras se lee.
  const cargados = page.locator('#js-step-content #js-replace-btn');
  const antes = await cargados.count();
  await page.locator('#js-step-content input[type=file]').first().setInputFiles(archivo);
  const confirmar = page.locator('#js-mapping-form button[type=submit]');
  await expect(async () => {
    if (await confirmar.count()) await confirmar.click();
    expect(await cargados.count()).toBe(antes + 1);
  }).toPass();
  await expect(cargados).toHaveCount(antes + 1);
  await expect(page.locator('#js-step-content').getByText(archivo.name).first()).toBeVisible();
}

async function hastaArchivos(page, clientId, controles, archivos) {
  await ir(page, `#/controls/${clientId}`);
  for (const id of controles) await page.locator(`#js-control-rows [data-ctrl="${id}"]`).click();
  await page.locator('#js-next-btn').click();
  for (const a of archivos) await subir(page, a);
}

/** Lo que hay guardado de un cliente: por corrida, el mes, cuántos archivos y qué controles. */
const guardado = (page, code) => page.evaluate(async (code) => {
  const db = await import('/js/db.js');
  const out = [];
  for (const r of await db.getControlRuns(code)) {
    out.push({
      id: r.id, period: r.period, archivos: (await db.getControlRunFiles(r.id)).length,
      controles: (await db.getControlRunResults(r.id)).map(x => ({ id: x.controlId, roto: !!x.results.roto, error: x.results.error || '' })),
    });
  }
  return out;
}, code);

test.beforeEach(async ({ page }) => { await page.goto('/'); await expect(page.locator('#js-app-root')).not.toBeEmpty(); });

test('ejecución rápida: reconfigurar y cambiar el archivo obliga a correr de nuevo', async ({ page }) => {
  const id = await crearCliente(page, 'Banfield A', 'MARVAL');
  await hastaArchivos(page, id, ['brutos'], [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_cierra.xlsx')]);
  await page.locator('#js-next-btn').click();
  await page.locator('#js-quick-run').check();
  await page.locator('#js-execute-btn').click();
  await page.locator('#js-run-results').click();
  await expect(page.locator('body')).toContainText('1 de 1 control en verde');

  await page.locator('.run-details summary').click();
  await page.locator('[data-run-reconfigure]').click();
  await page.locator('#js-step-content #js-replace-btn').last().click();
  await subir(page, brutos('BRUTOS_nocierra.xlsx', 750));
  await page.locator('#js-next-btn').click();
  await expect(page.locator('#js-execute-btn')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('1 de 1 control en verde');
  await page.locator('#js-execute-btn').click();
  await page.locator('#js-run-results').click();
  await expect(page.locator('body')).toContainText('1 en rojo');

  // «Volver a los controles» también lo descarta: sin tocar nada, igual hay que ejecutar.
  await page.getByText('Volver a los controles').first().click();
  await page.locator('#js-next-btn').click();
  await page.locator('#js-next-btn').click();
  await expect(page.locator('#js-execute-btn')).toBeVisible();
});

test('las flechas del cliente anterior no andan en el siguiente', async ({ page }) => {
  const a = await crearCliente(page, 'Banfield A', 'MARVAL');
  const b = await crearCliente(page, 'Banfield B', 'FINADIET');
  await hastaArchivos(page, a, ['brutos'], [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx')]);
  await ir(page, `#/controls/${b}`);
  await expect(page.locator('h2')).toHaveText('Controles — Banfield B');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#js-control-rows')).toBeVisible();
  await expect(page.locator('#js-execute-btn')).toHaveCount(0);
  await expect(page.locator('#js-header-context')).toContainText('Banfield B');
});

test('una corrida en curso termina en su cliente y no toca la pantalla del otro', async ({ page }) => {
  const a = await crearCliente(page, 'Banfield A', 'MARVAL');
  const b = await crearCliente(page, 'Banfield B', 'FINADIET');
  await hastaArchivos(page, a, ['brutos', 'gs_pers'], [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx'), gsPers('GS_PERS_dic.xlsx')]);
  await page.locator('#js-next-btn').click();
  // Al correr el primer control se cambia de cliente: el segundo todavía no arrancó.
  await page.evaluate(async (b) => {
    const { CONTROL_REGISTRY } = await import('/js/controls/registry.js');
    const run = CONTROL_REGISTRY.brutos.run;
    CONTROL_REGISTRY.brutos.run = (...args) => { location.hash = `#/controls/${b}`; return run(...args); };
  }, b);
  await page.locator('#js-execute-btn').click();
  await expect(page.locator('h2')).toHaveText('Controles — Banfield B');
  await expect.poll(async () => (await guardado(page, 'MARVAL')).map(r => r.controles.length)).toEqual([2]);
  expect(await guardado(page, 'FINADIET')).toEqual([]);
  await expect(page.locator('#js-header-context')).toContainText('Banfield B');
  await expect(page.locator('#js-control-rows')).toBeVisible();
  await expect(page.locator('#js-run-results-header')).toHaveCount(0);
});

test('un control que terminó se abre sin esperar a los demás, y sigue abierto cuando termina la corrida', async ({ page }) => {
  const a = await crearCliente(page, 'Banfield A', 'MARVAL');
  await hastaArchivos(page, a, ['brutos', 'gs_pers'], [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx', 750), gsPers('GS_PERS_dic.xlsx')]);
  await page.locator('#js-next-btn').click();
  // El segundo control se queda esperando hasta que la prueba lo suelta, y ahí se rompe.
  await page.evaluate(async () => {
    const { CONTROL_REGISTRY } = await import('/js/controls/registry.js');
    CONTROL_REGISTRY.gs_pers.run = () => new Promise((_, mal) => { window.__romper = () => mal(new Error('prueba')); });
  });
  await page.locator('#js-execute-btn').click();
  await expect(page.locator('#js-run-title')).toHaveText('Van 1 de 2 controles. Ya podés abrir el que terminó.');
  await page.locator('[data-abrir="brutos"]').click();
  const abierto = page.locator('[data-unidad="brutos"] .run-item__detalle');
  await expect(abierto).toContainText('SANGUINETTI JAVIER');

  await page.evaluate(() => window.__romper());
  await expect(page.locator('#js-run-title')).toHaveText('Listo');
  await expect(abierto).toBeVisible();
  await expect(page.locator('[data-unidad="gs_pers"]')).toContainText('No se pudo ejecutar');
  await expect(page.locator('[data-abrir="gs_pers"]')).toHaveCount(0);
  await page.locator('[data-abrir="brutos"]').click();
  await expect(abierto).toBeHidden();
  await expect.poll(async () => (await guardado(page, 'MARVAL'))[0]?.controles.length).toBe(2);
});

test('volver a la configuración trae el Tabulado con que se corrió, no el último cargado', async ({ page }) => {
  const a = await crearCliente(page, 'Banfield A', 'MARVAL');
  await hastaArchivos(page, a, ['brutos'], [tabulado('TAB_NOVIEMBRE.xlsx'), brutos('BRUTOS_NOVIEMBRE.xlsx')]);
  await page.locator('#js-next-btn').click();
  await page.locator('#js-execute-btn').click();
  await page.locator('#js-run-results').click();
  await expect(page).toHaveURL(/control-results/);
  await expect(page.getByText('Volver a la configuración').first()).toBeVisible();
  const corrida = new URL(page.url()).hash;

  await ir(page, `#/controls/${a}`);
  await page.locator('#js-control-rows [data-ctrl="brutos"]').click();
  await page.locator('#js-next-btn').click();
  await page.locator('#js-step-content #js-replace-btn').first().click();
  await subir(page, tabulado('TAB_DICIEMBRE.xlsx'));

  await ir(page, corrida);
  await page.getByText('Volver a la configuración').first().click();
  await expect(page.locator('#js-step-content')).toContainText('TAB_NOVIEMBRE.xlsx');
  await expect(page.locator('#js-step-content')).toContainText('BRUTOS_NOVIEMBRE.xlsx');
  await expect(page.locator('#js-step-content')).not.toContainText('TAB_DICIEMBRE.xlsx');
});

test('un control que se rompe queda «Sin controlar» y los demás se guardan', async ({ page }) => {
  const consola = [];
  page.on('console', m => { if (m.type() === 'error') consola.push(m.text()); });
  const a = await crearCliente(page, 'Banfield A', 'MARVAL');
  await hastaArchivos(page, a, ['brutos', 'gs_pers'], [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx'), gsPers('GS_PERS_dic.xlsx')]);
  await page.locator('#js-next-btn').click();
  await page.evaluate(async () => {
    const { CONTROL_REGISTRY } = await import('/js/controls/registry.js');
    CONTROL_REGISTRY.brutos.run = (rep, tab) => { throw new TypeError(`no se pudo leer ${tab[0]['APELLIDO Y NOMBRE']}`); };
  });
  await page.locator('#js-execute-btn').click();
  const rota = page.locator('.run-card--unchecked');
  await expect(rota).toHaveCount(1);
  await expect(rota).toContainText('Brutos');
  await expect(rota).toContainText('No se pudo ejecutar');
  await expect(rota).toContainText('sin controlar');
  await expect(page.locator('.runbar')).toContainText('1 control sin controlar');
  await expect(page.locator('.runbar')).toContainText('1 control en verde');

  const [corrida] = await guardado(page, 'MARVAL');
  expect(corrida.controles.map(c => [c.id, c.roto])).toEqual([['brutos', true], ['gs_pers', false]]);
  expect(corrida.controles[0].error).not.toContain('SANGUINETTI');
  // El detalle técnico va a la consola, y sin el dato que venía en el mensaje.
  expect(consola.some(t => /brutos se rompió/.test(t))).toBe(true);
  expect(consola.join('\n')).not.toContain('SANGUINETTI');
});

test('sin espacio en el navegador: dice qué hacer y no deja una corrida a medias', async ({ page }) => {
  const a = await crearCliente(page, 'Banfield A', 'MARVAL');
  await hastaArchivos(page, a, ['brutos', 'gs_pers'], [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx'), gsPers('GS_PERS_dic.xlsx')]);
  await page.locator('#js-next-btn').click();
  await page.evaluate(() => {
    let n = 0;
    for (const m of ['add', 'put']) {
      const orig = IDBObjectStore.prototype[m];
      IDBObjectStore.prototype[m] = function (...args) {
        if (this.name === 'controlRunResults' && ++n >= 2) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return orig.apply(this, args);
      };
    }
  });
  await page.locator('#js-execute-btn').click();
  await expect(page.locator('.runbar--error')).toContainText('se quedó sin espacio');
  await expect(page.locator('.runbar--error')).toContainText('respaldo');
  await expect(page.locator('.runbar--error')).not.toContainText('quota');
  expect(await guardado(page, 'MARVAL')).toEqual([]);
});

test('si el cliente se borró en otra pestaña, la corrida no se guarda y lo dice', async ({ page }) => {
  const a = await crearCliente(page, 'Banfield A', 'MARVAL');
  await hastaArchivos(page, a, ['brutos'], [tabulado('TAB_dic.xlsx'), brutos('BRUTOS_dic.xlsx')]);
  await page.locator('#js-next-btn').click();
  await page.evaluate(async (id) => (await import('/js/db.js')).deleteClient(id), a);
  await page.locator('#js-execute-btn').click();
  await expect(page.locator('.runbar--error')).toContainText('se borró');
  expect(await guardado(page, 'MARVAL')).toEqual([]);
  expect(await page.evaluate(async () => (await (await import('/js/db.js')).getControlConfigsForClient('MARVAL')).length)).toBe(0);
});
