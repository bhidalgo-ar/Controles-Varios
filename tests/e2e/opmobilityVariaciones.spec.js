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

// ── Cantidad e Importe por concepto: el título ocupa dos columnas ────────────

/** El mismo Tabulado con Cantidad e Importe. `subs` son los dos subtítulos; sin ellos no hay renglón de abajo. */
function conCantidades(nombre, periodo, empleados, total, subs = ['Cant', 'Imp']) {
  const dos = (cant, imp) => (subs?.[0] === 'Imp' ? [imp, cant] : [cant, imp]).map(v => `<td>${v}</td>`).join('');
  const titulos = ['Legajo', 'Nombre', 'CC'].map(t => `<th${subs ? ' rowspan="2"' : ''}>${t}</th>`).join('')
    + ['1000 - Mensuales', ...RELLENO].map(t => `<th colspan="2">${t}</th>`).join('');
  const abajo = subs ? `<tr>${['1000', ...RELLENO].map(() => subs.map(s => `<th>${s}</th>`).join('')).join('')}</tr>` : '';
  const relleno = RELLENO.map(() => dos(1, 0)).join('');
  const html = `<div>EA: Banfield SA | Usuario: x</div><div>Periodo: ${periodo} - ${periodo}</div><table><tr>${titulos}</tr>${abajo}`
    + empleados.map(([leg, nom, imp]) => `<tr><td>${leg}</td><td>${nom}</td><td>A</td>${dos(30, imp)}${relleno}</tr>`).join('')
    + `<tr><td colspan="3">TOTAL GENERAL</td>${dos(60, total)}${relleno}</tr></table>`;
  return { name: nombre, mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(html, 'latin1') };
}
const NOV = [[1, 'SANGUINETTI JAVIER', '1.000,00'], [2, 'FALCIONI JULIO CESAR', '500,00']];
const DIC = [[1, 'SANGUINETTI JAVIER', '1.300,00'], [2, 'FALCIONI JULIO CESAR', '500,00']];

for (const subs of [['Cant', 'Imp'], ['Imp', 'Cant']]) {
  test(`con Cantidad e Importe por concepto toma el importe (${subs.join(' / ')})`, async ({ page }) => {
    await abrir(page);
    await generar(page, conCantidades('dic.xls', '12/2026', DIC, '1.800,00', subs), conCantidades('nov.xls', '11/2026', NOV, '1.500,00', subs));
    const total = page.locator('#doc-sueldos tfoot tr');
    await expect(total).toContainText('1.500,00');
    await expect(total).toContainText('1.800,00');
    await expect(page.locator('#hero-sueldos')).toContainText('1 con variación');
  });
}

test('con dos columnas por concepto y sin los subtítulos corta y dice qué hacer', async ({ page }) => {
  await abrir(page);
  await generar(page, conCantidades('dic.xls', '12/2026', DIC, '1.800,00', null), noviembre);
  await expect(page.locator('#msg-sueldos')).toHaveClass(/error/);
  await expect(page.locator('#msg-sueldos')).toContainText('no dice cuál es la cantidad y cuál el importe');
  await expect(page.locator('#res-sueldos')).toBeHidden();
});

test('un .xlsx no se ofrece, y si lo sueltan igual dice qué archivo va', async ({ page }) => {
  await abrir(page);
  await expect(page.locator('#file-sueldos-act')).toHaveAttribute('accept', '.xls,.html,.htm');
  await generar(page, { name: 'dic.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\x03\x04 lo que sea') }, noviembre);
  await expect(page.locator('#msg-sueldos')).toContainText('lee sólo el .xls tal como baja del sistema');
});

test('un período guardado cuando se leía la cantidad no se usa contra uno con Cantidad e Importe', async ({ page }) => {
  await abrir(page);
  await generar(page, conCantidades('dic.xls', '12/2026', DIC, '1.800,00'), conCantidades('nov.xls', '11/2026', NOV, '1.500,00'));
  await expect(page.locator('#res-sueldos')).toBeVisible();
  await page.evaluate(() => {
    const periodos = getPeriodos('sueldos');
    delete periodos['2026-11'].conCantidades;   // así lo guardaba la versión anterior
    setPeriodos('sueldos', periodos);
  });
  await page.reload();
  await page.locator('#plist-sueldos .pitem', { hasText: 'Noviembre' }).click();
  await generar(page, conCantidades('dic.xls', '12/2026', DIC, '1.800,00'));
  await expect(page.locator('#msg-sueldos')).toContainText('cargá su archivo en lugar de elegirlo de la lista');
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
