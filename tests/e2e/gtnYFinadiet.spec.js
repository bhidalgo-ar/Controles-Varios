// gtnYFinadiet.spec.js — Lo que sólo se ve en pantalla: la Planilla del GTN de
// GSMA y los avisos del asiento de FINADIET. Datos inventados.
// La página base es un fixture cualquiera con los estilos de resultados.

import { test, expect } from '@playwright/test';

const BASE = '/tests/e2e/fixtures/finadietAsiento.html';

async function abrirGtn(page, { totalDeMas = 0 } = {}) {
  await page.goto(BASE);
  await expect(page.locator('[role="tab"]', { hasText: 'Resumen' })).toBeVisible();
  await page.evaluate(async ({ totalDeMas }) => {
    const { runGtnGsma, renderGtnGsmaResults } = await import('/js/controls/gtnGsma.js');
    const { DEFAULT_GTN_GSMA_CONFIG } = await import('/js/controls/gtnGsmaConfig.js');
    const concepto = (codigo, nombre, i) => ({
      codigo, codigoBase: codigo, duplicado: false, nombre, label: `${codigo} - ${nombre}`,
      letra: `X${i}`, keyCant: `cant_${codigo}`, keyImp: `imp_${codigo}`,
    });
    const conceptos = [['1000', 'Sueldo Basico'], ['605110', 'JUBILACION'], ['605203', 'ER Net Paid']]
      .map(([c, n], i) => concepto(c, n, i));
    const filas = [
      { legajo: '1', apellido_nombre: 'SANGUINETTI JAVIER', imp_1000: 1000, imp_605110: 110, imp_605203: 890 },
      { legajo: '2', apellido_nombre: 'ALBELLA GUSTAVO', imp_1000: 500, imp_605110: 55, imp_605203: 440 },
    ];
    const totalGeneral = {};
    for (const c of conceptos) totalGeneral[c.keyImp] = filas.reduce((s, f) => s + f[c.keyImp], 0);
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
  }, { totalDeMas });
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
