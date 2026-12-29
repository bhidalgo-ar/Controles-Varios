// paqueteMeta4Uso.spec.js — La pantalla Paquete Meta4 (#/paquete-meta4/:clientId) en un navegador real,
// con el paquete inventado de tests/e2e/helpers/paqueteBanfield.js (cliente BANFIELD, legajos 1 a 5).
// Cada bloque fija un paso del plan de uso (specs/plan-implementacion-paquete-uso).
//
// Datos 100% inventados.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { carpetaPaquete } from './helpers/paqueteBanfield.js';
import { irAlResumen } from './helpers/solapaResumen.js';

async function crearCliente(page, nombre, code) {
  await page.goto('/');
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', nombre);
  await page.locator('details', { has: page.locator('#js-client-code') }).locator('summary').click();
  await page.fill('#js-client-code', code);
  await page.click('#js-confirm-create');
  await expect(page.locator('.home-table__row', { hasText: nombre })).toBeVisible();
}

/** Abre la pantalla del paquete del cliente por el menú ⋯ de la lista, como lo hace el analista. */
async function abrirPaquete(page, nombre) {
  const fila = page.locator('.home-table__row', { hasText: nombre });
  await fila.locator('.js-menu-btn').click();
  await fila.locator('.js-paquete-btn').click();
  await expect(page.locator('h1', { hasText: 'Paquete Meta4' })).toBeVisible();
}

async function soltarPaquete(page, opciones) {
  await page.locator('.js-input').setInputFiles(carpetaPaquete(opciones));
  await expect(page.locator('.js-identificacion')).toBeVisible();
}

test.describe('Paso 1 · los archivos que la app no usó se nombran', () => {
  test('un PDF suelto en la carpeta aparece con su nombre y diciendo que no se usó', async ({ page }) => {
    await crearCliente(page, 'Banfield Uso', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Uso');
    await soltarPaquete(page, { mas: { 'notas.txt': 'no es del paquete', 'resumen-reunion.pdf': 'x' } });
    const aviso = page.locator('.js-no-usados');
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText('No usé este archivo: resumen-reunion.pdf');
    // Un .txt podría ser el archivo del banco: la app no lo adivina, lo pregunta.
    const duda = page.locator('.js-sin-reconocer');
    await expect(duda).toContainText('notas.txt');
    await duda.getByRole('button', { name: 'No es del mes' }).click();
    await expect(page.locator('.js-sin-reconocer')).toHaveCount(0);
    await expect(aviso).toContainText('notas.txt');
  });

  test('un archivo suelto se suma al paquete: se dice qué es y el control que lo esperaba deja de pedirlo', async ({ page }) => {
    await crearCliente(page, 'Banfield Suelto', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Suelto');
    await soltarPaquete(page);
    const control = page.locator('.js-control[data-control="m4p_acreditacion"]');
    await expect(control).toContainText('Falta:');
    await expect(page.locator('.paq-barra')).toContainText('va a salir «sin controlar»');
    await page.locator('.js-input-sueltos').setInputFiles({ name: 'sueldos.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    await page.locator('.js-sin-reconocer').getByRole('button', { name: 'Es del banco' }).click();
    await expect(page.locator('.js-archivo[data-kind="acreditacion"]')).toContainText('sueldos.txt');
    await expect(control).not.toContainText('Falta: ');
    await expect(page.locator('.paq-barra')).not.toContainText('sin controlar');
    await expect(page.locator('.js-identificacion')).toContainText('BANFIELD');
  });

  test('el control que espera un archivo y se destilda no entra a la corrida', async ({ page }) => {
    await crearCliente(page, 'Banfield Destilda', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Destilda');
    await soltarPaquete(page);
    await page.locator('.js-control[data-control="m4p_acreditacion"] input[type="checkbox"]').uncheck();
    await expect(page.locator('.paq-barra')).not.toContainText('sin controlar');
    await page.locator('.js-run').click();
    await expect(page.locator('.results-ctrl-card').first()).toBeAttached();
    await expect(page.locator('.results-ctrl-card', { hasText: 'Acreditación bancaria' })).toHaveCount(0);
  });

  test('un CSV suelto no borra el paquete cargado, y un doble clic contesta una sola pregunta', async ({ page }) => {
    await crearCliente(page, 'Banfield Csv', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Csv');
    await soltarPaquete(page);
    const barra = page.locator('.paq-barra');
    const antes = await barra.locator('b').innerText();
    const txt = (name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('x') });
    await page.locator('.js-input-sueltos').setInputFiles([txt('conceptos.csv'), txt('uno.txt'), txt('dos.txt')]);
    await expect(page.locator('.alert', { hasText: 'No sumé conceptos.csv' })).toBeVisible();
    await expect(barra.locator('b')).toHaveText(antes);
    await expect(barra).toContainText('falta decir qué son 2 archivos');
    await page.locator('.js-sin-reconocer').first().getByRole('button', { name: 'Es del banco' }).dblclick();
    await expect(page.locator('.js-sin-reconocer')).toHaveCount(1);
    await expect(page.locator('.js-sin-reconocer')).toContainText('dos.txt');
    // Lo que quedó sin contestar sigue ahí al volver de los resultados.
    await page.locator('.js-run').click();
    await page.getByRole('link', { name: '← Volver al paquete' }).click();
    await expect(page.locator('.js-sin-reconocer')).toContainText('dos.txt');
  });

  test('cambiar el período y volver deja los controles como estaban', async ({ page }) => {
    await crearCliente(page, 'Banfield Periodo', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Periodo');
    await soltarPaquete(page);
    const cuenta = page.locator('.paq-barra b');
    const antes = await cuenta.innerText();
    const periodo = await page.locator('#js-period').inputValue();
    await page.locator('#js-period').fill('2026-07');
    await expect(cuenta).not.toHaveText(antes);
    await page.locator('#js-period').fill(periodo);
    await expect(cuenta).toHaveText(antes);
    // Con el teclado, «12» no se corta en «1»: el campo sigue siendo el mismo hasta que se termina de escribir.
    await page.locator('#js-period').focus();
    await page.keyboard.type('12', { delay: 60 });
    await expect(page.locator('#js-period')).toHaveValue(`${periodo.slice(0, 4)}-12`);
  });

  test('con la carpeta limpia no sale ningún aviso de archivos no usados', async ({ page }) => {
    await crearCliente(page, 'Banfield Limpio', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Limpio');
    await soltarPaquete(page);
    await expect(page.locator('.js-no-usados')).toHaveCount(0);
  });
});

test.describe('Paso 3 · volver al paquete desde los resultados, con todo cargado', () => {
  async function correrPaquete(page, nombre) {
    await crearCliente(page, nombre, 'BANFIELD');
    await abrirPaquete(page, nombre);
    await soltarPaquete(page);
    const correr = page.locator('.js-run');
    await expect(correr).toBeEnabled();
    await correr.click();
    await expect(page).toHaveURL(/#\/control-results\/\d+/);
    await expect(page.getByRole('link', { name: '← Volver al paquete' })).toBeVisible();
  }
  const idDeCorrida = (page) => Number(new URL(page.url()).hash.match(/control-results\/(\d+)/)[1]);

  test('«Volver al paquete» deja la pantalla del paquete con la carpeta puesta, sin soltarla otra vez', async ({ page }) => {
    await correrPaquete(page, 'Banfield Vuelta');
    await page.getByRole('link', { name: '← Volver al paquete' }).click();
    await expect(page).toHaveURL(/#\/paquete-meta4\/\d+/);
    await expect(page.locator('.js-sigue-cargado')).toBeVisible();
    await expect(page.locator('.js-identificacion')).toBeVisible();
    await expect(page.locator('.file-drop__text')).toContainText('BANFIELD 2026-11 Mensual v1');
    // Se puede sumar el archivo que faltaba (acá uno cualquiera) sin volver a soltar la carpeta.
    await page.locator('.js-control[data-control="m4p_acreditacion"] .js-archivo-input').setInputFiles({ name: 'banco-noviembre.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    await expect(page.locator('.js-archivo[data-kind="acreditacion"]')).toContainText('banco-noviembre.txt');
    // Se puede correr otra vez sin volver a soltar nada.
    await expect(page.locator('.js-run')).toBeEnabled();
    await page.locator('.js-run').click();
    await expect(page).toHaveURL(/#\/control-results\/\d+/);
  });

  test('«Reconfigurar» también vuelve al paquete y «Ejecutar controles de nuevo» lo corre otra vez', async ({ page }) => {
    await correrPaquete(page, 'Banfield Repetir');
    const primera = idDeCorrida(page);
    await page.click('.run-details > summary');
    await page.getByRole('button', { name: /Reconfigurar/ }).click();
    await expect(page).toHaveURL(/#\/paquete-meta4\/\d+/);
    await expect(page.locator('.js-identificacion')).toBeVisible();
    await page.goBack();
    await page.click('.run-details > summary');
    await page.getByRole('button', { name: /Ejecutar controles de nuevo/ }).click();
    // Corre de nuevo solo: termina en los resultados de una corrida nueva.
    await expect.poll(() => { const m = page.url().match(/control-results\/(\d+)/); return m ? Number(m[1]) : 0; }).toBeGreaterThan(primera);
  });

  test('si se recarga la pestaña, el paquete ya no está en memoria: la pantalla abre vacía', async ({ page }) => {
    await correrPaquete(page, 'Banfield Recarga');
    await page.reload();
    await page.getByRole('link', { name: '← Volver al paquete' }).click();
    await expect(page.locator('h1', { hasText: 'Paquete Meta4' })).toBeVisible();
    await expect(page.locator('.js-identificacion')).toHaveCount(0);
    await expect(page.locator('.js-sigue-cargado')).toHaveCount(0);
    await expect(page.locator('.file-drop__text')).toContainText('Soltá acá todo lo del mes');
  });
});

test.describe('Paso 4 · «legajos con diferencia» cuenta cada legajo una vez', () => {
  test('la corrida de un paquete muestra el total de legajos en el veredicto, sin errores en pantalla', async ({ page }) => {
    const errores = [];
    page.on('pageerror', e => errores.push(String(e)));
    await crearCliente(page, 'Banfield Legajos', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Legajos');
    await soltarPaquete(page);
    await page.locator('.js-run').click();
    await expect(page).toHaveURL(/#\/control-results\/\d+/);
    await irAlResumen(page);
    await expect(page.locator('.rsm-kpis').first()).toBeVisible();
    await expect(page.locator('.rsm-kpis').first()).toContainText(/legajos/i);
    expect(errores).toEqual([]);
  });
});

test.describe('Paso 5 · «sin controlar» no es rojo ni aprobado, en las pantallas que pintan el semáforo', () => {
  test('un control que corrió sin poder comparar a nadie sale «sin controlar» en resultados, lista de clientes y checklist', async ({ page }) => {
    const errores = [];
    page.on('pageerror', e => errores.push(String(e)));
    await crearCliente(page, 'Banfield Sin Controlar', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Sin Controlar');
    await soltarPaquete(page);
    await page.locator('.js-run').click();
    await expect(page).toHaveURL(/#\/control-results\/\d+/);

    // Resultados: el titular separa lo que tiene diferencias de lo que no se controló.
    const veredicto = page.locator('.rsm-verdict').first();
    await expect(veredicto).toContainText('No liberar');
    await expect(veredicto).toContainText('sin controlar');
    await expect(veredicto).not.toContainText('Listo para liberar');
    // Contribuciones no pudo comparar y Acreditación bancaria esperaba el archivo del banco: los dos quedan en la corrida.
    await expect(page.locator('.rsm-strip__block--unchecked')).toHaveCount(2);
    // El sin controlar no suma al rojo: los bloques rojos son los controles con diferencias.
    const rojos = await page.locator('.rsm-strip__block--error').count();
    const tarjetasConDif = await page.locator('.results-ctrl-card--error').count();
    expect(rojos).toBe(tarjetasConDif);
    const tarjeta = page.locator('.results-ctrl-card--unchecked');
    await expect(tarjeta).toHaveCount(2);
    await expect(tarjeta.filter({ hasText: 'Contribuciones' })).toContainText('No cuenta como aprobado');
    await expect(tarjeta.filter({ hasText: 'Acreditación bancaria' })).toContainText('Sin controlar:');
    // «Marcar como revisado» queda como estaba: no se bloquea.
    await expect(page.locator('[data-hero-definitive]')).toBeEnabled();

    // Lista de clientes: los dice aparte, no como diferencias. El «sin comparar» es Concepto que falta: el paquete de prueba no trae los tres meses anteriores de nadie.
    await page.goto('/');
    // La lista muestra el mes de hoy: se va al del paquete (noviembre de 2026).
    for (let i = 0; i < 24 && !/noviembre 2026/i.test(await page.locator('#js-month-label').innerText()); i++) {
      await page.locator('#js-month-prev').click();
    }
    const fila = page.locator('.home-table__row', { hasText: 'Banfield Sin Controlar' });
    await expect(fila.locator('.home-table__status')).toHaveText(/controles con diferencias, 1 sin comparar, 2 sin controlar/);

    // Checklist del cliente: la celda del control dice «sin controlar», no rojo.
    const clienteId = await fila.getAttribute('data-client-id');
    await page.goto(`/#/checklist/${clienteId}`);
    await page.locator('#js-include-drafts').check();
    await expect(page.locator('a.anio__celda--unchecked').first()).toBeVisible();
    expect(errores).toEqual([]);
  });
});

test.describe('Paso 6 · los textos en idioma del analista', () => {
  test('carga y resultados dicen lo de la tabla aprobada, sin nombres internos', async ({ page }) => {
    const errores = [];
    page.on('pageerror', e => errores.push(String(e)));
    await crearCliente(page, 'Banfield Textos', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Textos');
    await soltarPaquete(page);
    await page.locator('.js-ver-tablas').click();
    const carga = page.locator('main, #app, body').first();
    await expect(carga).toContainText('No vino en este paquete. Si lo necesitás, pedilo de nuevo en monday.');
    await expect(carga).not.toContainText('portero');
    await expect(carga).not.toContainText('paquete de antes de la v3');
    await expect(carga).not.toContainText('(paquete Meta4)');
    await page.locator('.js-run').click();
    await expect(page).toHaveURL(/#\/control-results\/\d+/);
    await irAlResumen(page);
    const resultados = page.locator('.rsm-board').first();
    await expect(resultados).toBeVisible();
    await expect(resultados).not.toContainText('(paquete Meta4)');
    await expect(resultados).not.toContainText('Hallazgos "a revisar"');
    await expect(resultados).toContainText('Variación de netos');
    await expect(page.locator('.results-ctrl-card--unchecked').first()).toContainText('Sin controlar:');
    // Una sola marca, con un solo nombre.
    await page.locator('.run-details > summary').click();
    await expect(page.locator('.run-details')).toContainText('Marcar como revisado');
    await expect(page.locator('.run-details')).not.toContainText('Marcar como definitivo');
    expect(errores).toEqual([]);
  });
});

test.describe('Auditoría del 24/12/2026 · lo que llega roto, repetido o tarde', () => {
  test('un paquete cortado lo dice en rojo y los controles que usan esa tabla no corren', async ({ page }) => {
    await crearCliente(page, 'Banfield Cortado', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Cortado');
    await soltarPaquete(page, { mas: { 'fases_alta.csv': 'ID_EMPLEADO;FEC_ALTA_EMPLEADO;FEC_BAJA\r\n1;2020-01-01 00:00:00;\r\n2;2020-0' } });
    await expect(page.locator('.js-tablas-rotas')).toContainText('La tabla fases_alta llegó cortada: la última fila está incompleta');
    await expect(page.locator('.js-control[data-control="m4p_dotacion"]')).toHaveAttribute('data-estado', 'no_puede');
    await expect(page.locator('.js-control[data-control="m4p_vacaciones"]')).not.toHaveAttribute('data-estado', 'no_puede');
    await page.locator('.js-ver-tablas').click();
    await expect(page.locator('.js-tablas tr', { hasText: 'fases_alta' }).locator('.badge--danger')).toContainText('llegó cortada');
  });

  test('una tabla que se perdió al copiar y una carpeta con el nombre de otro mes se avisan', async ({ page }) => {
    await crearCliente(page, 'Banfield Perdida', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Perdida');
    const carpeta = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'paquete-e2e-perdida-')), '2026-10 Mensual v1');
    fs.cpSync(carpetaPaquete(), carpeta, { recursive: true });
    const resumen = JSON.parse(fs.readFileSync(path.join(carpeta, 'resumen.json'), 'utf8'));
    fs.writeFileSync(path.join(carpeta, 'resumen.json'), JSON.stringify({ ...resumen, tablas: [{ tabla: 'fases_alta', filas: 5 }] }));
    fs.rmSync(path.join(carpeta, 'fases_alta.csv'));
    await page.locator('.js-input').setInputFiles(carpeta);
    await expect(page.locator('.js-tablas-rotas')).toContainText('La tabla fases_alta no llegó: la extracción bajó 5 filas');
    // Le pasó a Guille el 29/12/2026: eligió los archivos en SharePoint y bajaron 30 de 35.
    await expect(page.locator('.js-tablas-rotas')).toContainText('tocá «Descargar» sin elegir ningún archivo');
    await expect(page.locator('.js-control[data-control="m4p_netos"]')).toHaveAttribute('data-estado', 'no_puede');
    await expect(page.locator('.alert--warning', { hasText: 'La carpeta se llama "2026-10 Mensual v1" y el paquete de adentro es de Noviembre 2026' })).toBeVisible();
    await expect(page.locator('.js-run')).toBeEnabled();
    await page.locator('.js-ver-tablas').click();
    await expect(page.locator('.js-tablas tr', { hasText: 'fases_alta' }).locator('.badge--danger')).toContainText('no llegó');
  });

  test('una carpeta con dos paquetes adentro no se carga, lo dice, y el que estaba sigue', async ({ page }) => {
    await crearCliente(page, 'Banfield Dos', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Dos');
    await soltarPaquete(page);
    const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'paquete-e2e-dos-'));
    for (const v of ['v1', 'v2']) fs.cpSync(carpetaPaquete(), path.join(raiz, `2026-11 Mensual ${v}`), { recursive: true });
    await page.locator('.js-input').setInputFiles(raiz);
    const error = page.locator('.js-error-carga');
    await expect(error).toContainText('Llegó más de un paquete junto ("2026-11 Mensual v1" y "2026-11 Mensual v2")');
    await expect(error).toContainText('Sigue cargado el paquete que estaba (BANFIELD 2026-11 Mensual v1)');
    await expect(page.locator('.js-run')).toBeEnabled();
  });

  test('si el analista se va mientras se lee la carpeta, el paquete no aparece sobre la otra pantalla', async ({ page }) => {
    await crearCliente(page, 'Banfield Seva', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Seva');
    await page.evaluate(() => {
      const leer = Blob.prototype.text;
      Blob.prototype.text = async function () { await new Promise((r) => { window.__seguir = r; }); window.__siguio = true; return leer.call(this); };
    });
    await page.locator('.js-input').setInputFiles(carpetaPaquete());
    await page.waitForFunction(() => !!window.__seguir);
    await page.evaluate(() => { window.location.hash = '#/'; });
    await expect(page.locator('.home-table__row', { hasText: 'Banfield Seva' })).toBeVisible();
    await page.evaluate(() => window.__seguir());
    await page.waitForFunction(() => window.__siguio === true);
    await page.waitForTimeout(500);     // lo que se prueba es que no pase nada después
    await expect(page.locator('.home-table__row', { hasText: 'Banfield Seva' })).toBeVisible();
    await expect(page.locator('.js-identificacion')).toHaveCount(0);
  });

  test('la corrida guarda qué empresas miró', async ({ page }) => {
    await crearCliente(page, 'Banfield Empresas', 'BANFIELD');
    await abrirPaquete(page, 'Banfield Empresas');
    await soltarPaquete(page);
    await page.locator('.js-run').click();
    await expect(page).toHaveURL(/#\/control-results\/\d+/);
    const empresas = await page.evaluate(async () => {
      const { getControlRun } = await import('/js/db.js');
      return (await getControlRun(Number(window.location.hash.split('/').pop()))).empresas;
    });
    expect(empresas).toEqual(['A']);
  });
});
