// paqueteAxton.spec.js — La pantalla «Paquete de Axton» (#/paquete-axton/:clientId) en un navegador real (D-178).
// Los reportes se arman acá con la forma de los que se bajan de Axton. Datos 100% inventados.

import * as XLSX from 'xlsx';
import { test, expect } from '@playwright/test';
import { NOV, formulario, control, xml, zip } from '../helpers/ganancias.js';
import { irAlResumen } from './helpers/solapaResumen.js';

const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const excel = (name, hoja, aoa) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), hoja);
  return { name, mimeType: TIPO, buffer: Buffer.from(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })) };
};
const GENTE = [[1, 'SANGUINETTI JAVIER', 1000000], [2, 'ERVITI WALTER', 800000], [3, 'SILVA SANTIAGO', 600000]];
const cbu = (n) => String(n).repeat(22);

function tabulado(name, mes, mesNro, ultimo, { conCbu = true } = {}) {
  const h1 = ['Legajo', 'Apellido y Nombre', 'F.R.P.', 'Ingreso', 'Egreso', 'Banco', 'CBU', 'Bruto', null, 'Retenciones', null, 'Exento', null, 'Neto', null,
    '1000 - Sueldo Basico', null, '605110 - JUBILACION', null, '605120 - INSSJ Y P', null, '605130 - OBRA SOCIAL', null, 'liquidacion'];
  const h2 = h1.map((_, i) => (i < 7 || i === h1.length - 1 ? null : i % 2 ? 'Cant' : 'Imp'));
  const filas = [h1, h2, ...GENTE.map(([leg, nombre, s]) => [leg, nombre, `${ultimo}/${mesNro}/2026`, '01/03/2020', null, 'BANCO UNO', cbu(leg),
    1, s, 1, s * 0.17, 1, 0, 1, s * 0.83, 30, s, 11, s * 0.11, 3, s * 0.03, 3, s * 0.03, `Mensual ${mes} 2026 (Mensuales ${mesNro}-2026) - (c)`])];
  return excel(name, 'Liquidaciones', conCbu ? filas : filas.map(f => f.filter((_, i) => i !== 5 && i !== 6)));
}
const totales = (name, mesNro) => excel(name, 'ConceptosTabular', [
  ['Legajo', 'Apellido y Nombre', 'Ingreso', 'Egreso', 'Grupo', 'Nro', 'Concepto', `Cant ${mesNro}/2026`, `Importe ${mesNro}/2026`, 'Liquidacion'],
  ...GENTE.flatMap(([leg, nombre, s]) => [['Remunerativo', 1000, 'Sueldo Basico', 30, s], ['Retenciones', 605110, 'JUBILACION', 11, s * 0.11],
    ['Retenciones', 605120, 'INSSJ Y P', 3, s * 0.03], ['Retenciones', 605130, 'OBRA SOCIAL', 3, s * 0.03]]
    .map(c => [leg, nombre, '01/03/2020', null, ...c, `Liquidación: Mensual - Mensuales ${mesNro}-2026 - (c)`])),
]);

async function abrirPaquete(page) {
  await page.goto('/');
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', 'Banfield Axton');
  await page.locator('[name="js-client-source-system"][value="axton"]').check({ force: true });
  await page.click('#js-confirm-create');
  const fila = page.locator('.home-table__row', { hasText: 'Banfield Axton' });
  await fila.locator('.js-menu-btn').click();
  await expect(fila.locator('.js-paquete-btn')).toHaveText('Paquete de Axton');
  await fila.locator('.js-paquete-btn').click();
  await expect(page.locator('h1', { hasText: 'Paquete de Axton' })).toBeVisible();
}

/** Corre el paquete y va al Resumen de la corrida. */
async function correr(page) {
  await page.locator('.js-run').click();
  await irAlResumen(page);
}

test('se sueltan los reportes, se carga el tope, corre y se vuelve con todo cargado', async ({ page }) => {
  await abrirPaquete(page);
  await page.locator('.js-input-sueltos').setInputFiles([
    tabulado('a.xlsx', 'Noviembre', '11', '30'), totales('b.xlsx', '11'), tabulado('c.xlsx', 'Octubre', '10', '31'),
    excel('otro.xlsx', 'h', [['Legajo', 'Sector'], [1, 'X']]),
  ]);
  await expect(page.locator('.js-identificacion')).toContainText('Tabulado: 2');
  await expect(page.locator('#js-period')).toHaveValue('2026-11');
  // Un Excel que no es de Axton puede ser la planilla del cliente: se pregunta.
  await expect(page.locator('.js-sin-reconocer')).toContainText('otro.xlsx');
  await page.locator('.js-es[data-kind=""]').click();
  await expect(page.locator('.js-no-usados')).toContainText('otro.xlsx');

  // El neto de cada mes está a la vista para cotejarlo: 2.400.000 menos el 17 %.
  await page.locator('.js-ver-tablas').click();
  await expect(page.locator('.js-tablas')).toContainText('1.992.000,00');

  // Lo que falta se dice con el reporte de Axton y el mes.
  await expect(page.locator('.paq-ctrl', { hasText: 'Variación de netos' }).first()).toContainText('Falta el Tabulado de 08/2026, 09/2026');
  const aportes = page.locator('.paq-ctrl', { hasText: 'Aportes con tope' }).first();
  await expect(aportes).toContainText('Falta el tope de aportes de 11/2026');
  await page.fill('.js-tope', '4.000.000,00');
  await page.click('.js-tope-guardar');
  await expect(aportes).not.toContainText('Falta el tope');
  // Lo que se arregla subiendo un reporte va aparte de lo que todavía no corre con ninguno.
  await expect(page.locator('.js-grupo[data-estado="no_puede"] summary')).toContainText('No alcanza con lo que subiste');
  await expect(page.locator('.js-grupo[data-estado="no_puede"] .paq-ctrl', { hasText: 'Novedades cargadas' })).toContainText('Consulta de novedades');
  await expect(page.locator('.js-grupo[data-estado="todavia"] summary')).toContainText('Todavía no corren con Axton');
  await expect(page.locator('.js-grupo[data-estado="todavia"] .paq-ctrl', { hasText: 'Ausentismo' })).toHaveCount(1);
  await expect(page.locator('.js-pie')).toContainText('todavía no corren con Axton');

  await correr(page);
  await expect(page.locator('.results-ctrl-card').first()).toBeAttached();
  await expect(page.getByRole('img', { name: /Aportes con tope: verde/ })).toBeVisible();

  await page.getByText('Volver al paquete').click();
  await expect(page.locator('.js-sigue-cargado')).toBeVisible();
  await expect(page.locator('.js-tope')).toHaveValue('4.000.000,00');

  // Sacar el Tabulado del mes deja al control sin poder correr, y dice cuál falta.
  await page.locator('.js-ver-tablas').click();
  await page.locator('.js-quitar-reporte[data-nombre="a.xlsx"]').click();
  await expect(aportes).toContainText('Falta el Tabulado de 11/2026');
});

test('si el Tabulado no trae el CBU, Datos bancarios lo toma del Listado de Acreditación', async ({ page }) => {
  await abrirPaquete(page);
  await page.locator('.js-input-sueltos').setInputFiles([tabulado('a.xlsx', 'Noviembre', '11', '30', { conCbu: false })]);
  const datos = page.locator('.paq-ctrl[data-control="m4p_bancarios"]');
  await expect(datos).toHaveAttribute('data-estado', 'no_puede');
  await expect(datos).toContainText('Listado de Acreditación del mes');
  await page.locator('.js-input-sueltos').setInputFiles([excel('listado.xlsx', 'h', [['Legajo', 'Persona', 'Neto a Acreditar', 'Banco', 'CBU', 'FormaDeCobro', 'Periodo'],
    ...GENTE.map(([leg, nombre, s]) => [leg, nombre, s * 0.83, 'BANCO UNO', cbu(leg), 'BANCO', 'Noviembre 2026'])])]);
  await expect(datos).toHaveAttribute('data-estado', 'listo_con_menos');
  await expect(datos).toContainText('sumá el Listado de Acreditación de 10/2026');
  await page.locator('.js-quitar-archivo[data-kind="acreditacion"]').click();
  await expect(datos).toHaveAttribute('data-estado', 'no_puede');
});

test('correr apenas se cambia el período usa las tablas de ese mes, y un archivo con el mismo nombre reemplaza al anterior', async ({ page }) => {
  await abrirPaquete(page);
  const sueltos = page.locator('.js-input-sueltos');
  await sueltos.setInputFiles([tabulado('oct.xlsx', 'Octubre', '10', '31')]);
  await expect(page.locator('#js-period')).toHaveValue('2026-10');
  await sueltos.setInputFiles([tabulado('nov.xlsx', 'Noviembre', '11', '30')]);
  await expect(page.locator('#js-period')).toHaveValue('2026-11');   // sigue a los archivos mientras no se elija otro

  const listado = (name) => excel(name, 'h', [['Legajo', 'Persona', 'Neto a Acreditar', 'Periodo', 'CBU'], ...GENTE.map(([leg, nombre, s]) => [leg, nombre, s * 0.83, 'Noviembre 2026', cbu(leg)])]);
  await sueltos.setInputFiles([listado('reporte.xlsx')]);
  await expect(page.locator('.js-archivo[data-kind="acreditacion"]')).toContainText('reporte.xlsx');
  await sueltos.setInputFiles([totales('reporte.xlsx', '11')]);
  await expect(page.locator('.js-identificacion')).toContainText('Totales de Concepto: 1');
  await expect(page.locator('.js-archivo[data-kind="acreditacion"]')).not.toContainText('reporte.xlsx');

  // Con dos Tabulados del mismo mes no se usa ninguno: se dice cuáles son y se saca el que sobra.
  await sueltos.setInputFiles([tabulado('repetido.xlsx', 'Noviembre', '11', '30')]);
  await expect(page.locator('.js-no-entraron')).toContainText('repetido.xlsx');
  await page.locator('.js-no-entraron .js-quitar-reporte[data-nombre="repetido.xlsx"]').click();
  await expect(page.locator('.js-no-entraron')).toHaveCount(0);

  await page.evaluate(() => {
    const campo = document.querySelector('#js-period');
    campo.value = '2026-10';
    campo.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('.js-run').click();
  });
  await irAlResumen(page);
  await expect(page.getByRole('img', { name: /Acumuladores negativos: verde/ })).toBeVisible();
  const evaluados = await page.evaluate(async () => {
    const { db } = await import('/js/db.js');
    const [corrida] = await db.controlRuns.toArray();
    const r = (await db.controlRunResults.toArray()).find(x => x.controlId === 'm4p_negativos');
    return [corrida.period, r.results.conteos.evaluados];
  });
  expect(evaluados).toEqual(['2026-10', 3]);
});

test('con los reportes de Ganancias corre «lo liquidado contra lo tomado» y nombra el concepto que falta', async ({ page }) => {
  await abrirPaquete(page);
  const sueltos = page.locator('.js-input-sueltos');
  await sueltos.setInputFiles([tabulado('tab.xlsx', 'Noviembre', '11', '30'), totales('tot.xlsx', '11')]);
  const ganancias = page.locator('.paq-ctrl', { hasText: 'Ganancias: lo liquidado contra lo tomado' }).first();
  await expect(ganancias).toContainText('Reporte de conceptos ganancias');
  await expect(ganancias).toContainText('Reporte de Acumuladores');

  await sueltos.setInputFiles([
    excel('conceptos.xlsx', 'h', [['Reporte de conceptos ganancias'], ['Empresa Administrada:', 'BANFIELD', 'Usuario', 'erviti', 'Fecha', '01/12/2026'],
      ['Numero', 'Concepto', 'Reducido', 'Tipo', 'Grupo', 'Ganancias', 'Tipo Ing/Ded', 'Excluye SAC T.', 'Prorratea'],
      ['1000', 'Sueldo Basico', '', 'Directo', 'Remunerativos', 'Si', 'Rem. Gravada por Gcias (Ac1100 o Ac1101)', 'No', 'No'],
      ['605110', 'JUBILACION', '', 'Directo', 'Retención', 'Si', 'Aportes a fondos de jub (Ac1120)', 'No', 'No'],
      ['605120', 'INSSJ Y P', '', 'Directo', 'Retención', 'Si', 'Aportes a fondos de jub (Ac1120)', 'No', 'No'],
      ['605130', 'OBRA SOCIAL', '', 'Directo', 'Retención', 'Si', 'Aportes a obra sociales (Ac1122)', 'No', 'No']]),
    // A Erviti no le tomó la obra social.
    excel('acumuladores.xlsx', 'h', [['Legajo', 'Apellido y Nombre', 'CUIL', 'Ingreso', 'Egreso', 'Nro', 'Acumulador', 'Operacion', 'Valor', 'Empresa'],
      ...GENTE.flatMap(([leg, nombre, s]) => [[1100, 'Bruto para ganancias', s], [1120, 'jubilación', s * 0.14], ...(leg === 2 ? [] : [[1122, 'obra social', s * 0.03]])]
        .flatMap(([nro, acum, v]) => [[leg, nombre, null, null, null, nro, acum, 'SUMA', v * 10, 'B'], [leg, nombre, null, null, null, nro, acum, null, v, 'B']]))]),
  ]);
  await expect(page.locator('.js-identificacion')).toContainText('Reporte de Acumuladores: 1');
  await page.locator('.js-ver-tablas').click();
  await expect(page.locator('.js-tablas')).toContainText('conceptos.xlsx');
  await expect(ganancias).not.toContainText('Falta');

  await correr(page);
  const tarjeta = page.locator('.results-ctrl-card', { hasText: 'Ganancias: lo liquidado contra lo tomado' }).first();
  await expect(tarjeta).toContainText('1 de 3 legajos');
  await tarjeta.getByText('Ver la diferencia').click();
  await expect(page.locator('body')).toContainText('Coincide con el importe de 605130 OBRA SOCIAL');
});

test('sólo con el Control de Ganancias y el ZIP de ARCA se recalcula el impuesto y se compara con el mes anterior', async ({ page }) => {
  await abrirPaquete(page);
  const sueltos = page.locator('.js-input-sueltos');
  const comoArchivo = ({ name, bytes }) => ({ name, mimeType: TIPO, buffer: Buffer.from(bytes) });
  await sueltos.setInputFiles([
    comoArchivo(control([formulario('1'), formulario('2', { conyuge: NOV.conyuge }), formulario('3')], 'nov.xlsx')),
    comoArchivo(control(['1', '2', '3'].map(l => formulario(l, { periodo: '10/2026', actual: 3000000 })), 'oct.xlsx')),
  ]);
  await expect(page.locator('#js-period')).toHaveValue('2026-11');
  const impuesto = page.locator('.paq-ctrl', { hasText: 'Ganancias: el impuesto recalculado' }).first();
  await expect(impuesto).toContainText('falta el ZIP del F.572');
  // El ZIP no es obligatorio, y la pantalla dice quién lo espera. A Sanguinetti no le tomó el hijo que declaró.
  await expect(page.locator('.js-archivo[data-kind="siradig"]')).toContainText('Ganancias: el impuesto recalculado');
  const [f572] = zip([xml(1, { cargas: [3] }), xml(2, { cargas: [1] }), xml(3)]);
  await sueltos.setInputFiles([{ name: f572.nombre, mimeType: 'application/zip', buffer: Buffer.from(f572.bytes) }]);
  await expect(page.locator('.js-archivo[data-kind="siradig"]')).toContainText('resultadosXML.zip');
  await expect(impuesto).not.toContainText('falta el ZIP');

  await correr(page);
  const tarjeta = page.locator('.results-ctrl-card', { hasText: 'Ganancias: el impuesto recalculado' }).first();
  await expect(tarjeta).toContainText('1 de 3 legajos');
  await expect(page.locator('.results-ctrl-card', { hasText: 'Ganancias: contra los meses anteriores' }).first()).toContainText('3 de 3 legajos');
  await tarjeta.getByText('Ver la diferencia').click();
  await expect(page.locator('body')).toContainText('Hijos: corresponde 2.414.706,87 y se tomó 0,00');
});
