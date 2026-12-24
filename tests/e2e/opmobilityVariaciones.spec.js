// opmobilityVariaciones.spec.js — El reporte suelto de OPmobility
// (reportes/opmobility-variaciones.html) no pasa por los módulos de la app: tiene
// su propio lector. Lo que se fija acá: las liquidaciones de un mismo empleado se
// suman, y con un total que no cierra el reporte no sale. Datos inventados.

import { test, expect } from '@playwright/test';

const RELLENO = Array.from({ length: 10 }, (_, i) => `${3000 + i} - Otro ${i}`);
const ceros = RELLENO.map(() => '<td>0</td>').join('');
const fila = (legajo, nombre, importe) => `<tr><td>${legajo}</td><td>${nombre}</td><td>A</td><td>${importe}</td>${ceros}</tr>`;

function tabulado(nombre, periodo, filas, total) {
  const titulos = ['Legajo', 'Nombre', 'CC', '1000 - Mensuales', ...RELLENO].map(t => `<th>${t}</th>`).join('');
  const html = `<div>EA: Banfield SA | Usuario: x</div><div>Periodo: ${periodo} - ${periodo}</div><table><tr>${titulos}</tr>`
    + `${filas.join('')}<tr><td colspan="3">TOTAL GENERAL</td><td>${total}</td>${ceros}</tr></table>`;
  return { name: nombre, mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(html, 'latin1') };
}

const noviembre = tabulado('nov.xls', '11/2026',
  [fila(1, 'SANGUINETTI JAVIER', '1.000,00'), fila(2, 'FALCIONI JULIO CESAR', '500,00')], '1.500,00');
const filasDiciembre = [
  fila(1, 'SANGUINETTI JAVIER', '1.000,00'), fila(1, 'SANGUINETTI JAVIER', '300,00'), fila(2, 'FALCIONI JULIO CESAR', '500,00'),
];

async function abrir(page) {
  // Las tipografías y el logo vienen de afuera: no hacen falta para esto.
  await page.route(u => u.hostname !== 'localhost', r => r.abort());
  await page.goto('/reportes/opmobility-variaciones.html');
}

async function generar(page, actual, anterior) {
  await page.locator('#file-sueldos-act').setInputFiles(actual);
  if (anterior) await page.locator('#file-sueldos-ant').setInputFiles(anterior);
  await page.locator('#gen-sueldos').click();
}

test('el empleado con dos liquidaciones en el mes sale sumado, y se avisa', async ({ page }) => {
  await abrir(page);
  await generar(page, tabulado('dic.xls', '12/2026', filasDiciembre, '1.800,00'), noviembre);

  await expect(page.locator('#res-sueldos')).toBeVisible();
  const deSanguinetti = page.locator('#doc-sueldos tr', { hasText: 'SANGUINETTI JAVIER' });
  await expect(deSanguinetti).toHaveCount(1);
  await expect(deSanguinetti).toContainText('1.300,00');
  await expect(deSanguinetti.locator('td').nth(4)).toContainText('300,00');
  await expect(page.locator('#hero-sueldos')).toContainText('1 empleado vino con más de una liquidación: se sumaron');
});

test('un total que no cierra es un error: no sale el reporte ni queda a la vista el anterior', async ({ page }) => {
  await abrir(page);
  await generar(page, tabulado('dic.xls', '12/2026', filasDiciembre, '1.800,00'), noviembre);
  await expect(page.locator('#res-sueldos')).toBeVisible();

  await generar(page, tabulado('dic.xls', '12/2026', filasDiciembre, '9.999,00'), noviembre);
  const mensaje = page.locator('#msg-sueldos');
  await expect(mensaje).toHaveClass(/error/);
  await expect(mensaje).toContainText('No se generó el reporte');
  await expect(mensaje).toContainText('9.999,00');
  await expect(page.locator('#res-sueldos')).toBeHidden();
});

test('un período guardado antes con el total mal tampoco se usa', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => {
    // Así lo guardaba la versión que se quedaba con la última liquidación.
    const p = {
      periodKey: '2026-11', mes: '11', anio: '2026', quincena: null, mesLabel: 'Noviembre 2026', periodLabel: 'Noviembre 2026',
      empresa: 'Banfield SA', nombreArchivo: 'nov.xls', nombrePorCodigo: {}, faltantes: [], cantidadEmpleados: 1,
      validaciones: [{ codigo: '1000', totalArchivo: 1300, totalCalculado: 300, coincide: false }],
      empleados: { 1: { legajo: '1', nombre: 'SANGUINETTI JAVIER', valores: { 1000: 300, 899999: 0 } } },
    };
    localStorage.setItem(storageKey('sueldos'), JSON.stringify({ '2026-11': p }));
  });
  await page.reload();
  await page.locator('#plist-sueldos .pitem').click();
  await generar(page, tabulado('dic.xls', '12/2026', filasDiciembre, '1.800,00'));
  await expect(page.locator('#msg-sueldos')).toContainText('cargá su archivo en lugar de elegirlo de la lista');
  await expect(page.locator('#res-sueldos')).toBeHidden();
});
