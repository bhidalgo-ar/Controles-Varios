// pianoAsiento.js — Asiento Piano (modo Generar Reporte)
//
// Arma el asiento contable mensual de sueldos de Piano desde el "Totales de
// Concepto" de Axton, con el layout que Piano recibe (asiento_piano_MM-AAAA):
// CUENTA, NOMBRE_CUENTA, C COSTO, ID_FU, NOMBRE_FUNCION, DEPTO, NOMBRE_DEPTO,
// DEBE, HABER. Lo único que controla —porque es lo único controlable sin otro
// archivo— es que el asiento **cierre** y que cada línea de resultado tenga su
// función y su departamento.
//
// Viene de un prototipo HTML que armó el equipo (`docs/traspaso-controles-equipo.md`).
// Las reglas son las del prototipo, verificadas contra el export real de
// noviembre 2026 (ver `specs/asiento-piano.md`):
//   1. **Qué filas entran.** Todas, salvo: "Nada al asiento" en alguna de las
//      cuentas, la misma cuenta en el Debe y en el Haber (no mueve saldo), o sin
//      código de cuenta en alguno de los dos lados (casi siempre conceptos de
//      cantidad). Entran todas las liquidaciones del archivo: la mensual, un
//      ajuste retroactivo y la de provisiones.
//   2. **Imputación.** El importe va al Debe del "Codigo Debe" y al Haber del
//      "Codigo Haber". Se agrupa por cuenta + centro de costo + función +
//      departamento y cada grupo se netea: saldo deudor a DEBE, acreedor a HABER,
//      el otro lado en 0. Un grupo que netea en cero queda con 0 y 0, como en el
//      asiento de referencia.
//   3. **Dimensiones.** Centro de costo a 4 dígitos con ceros a la izquierda.
//      Cuentas patrimoniales (empiezan con 1, 2 o 3): función "00"
//      "Desconocido" y departamento vacío. Cuentas de resultado: función del
//      Sector Interno del legajo y departamento de su Cal. Profesional, con el
//      código de las tablas maestras de Axton (departamento a 2 dígitos).
//   4. **Importes en centavos**, para que el total del Resumen sea exactamente
//      el del archivo.
//
// **Las tablas de Sector Interno y Calificación Profesional son configuración de
// Piano** (`controlConfigs`, `piano_asiento_config`), cargadas desde el Paso 2 y
// distribuidas con el seed. No van al repo ni se siembran: un sector que no esté
// en la tabla no se completa con nada —sale "sin código" y listado en
// resultados—, porque un código de función puesto por analogía da un asiento que
// cierra y está mal.
//
// **Consolidación por legajo:** acá la unidad es la línea del asiento, no el
// empleado, así que no se agrupa por legajo (mismo caso que `contaDesglosada.js`
// y `finadietAsiento.js`). El legajo sólo viaja para la pantalla y el respaldo.

import { renderResumenDetalle, renderVerdict, renderTiles, renderIssues, renderChecks } from '../ui/resultBlocks.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { renderFichasPanel } from '../ui/fichaList.js';
import { conciliarCuenta, tiraDeCuenta, detalleDeConceptos, contextoDeCuenta, rotuloDeSaldo, concordancia }
  from '../ui/fichaCuenta.js';
import { acumularConcepto, conceptosEnOrden } from './cuentaConceptos.js';
import { initTabs } from '../ui/tabs.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, nombreSegunFiltro, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum, toNum } from '../utils/currency.js';
import { periodToLabel, periodSuffix } from '../utils/dates.js';
import { EXPORT_CONTRACTS } from '../exports/contracts.js';
import { writeContractSheet } from '../exports/contractSheet.js';
import { RESUMEN_BLOCKS, resumenStats } from './resumenStats.js';
import { periodMismatch, periodMismatchText } from './otroMes.js';
import { normMaestro } from '../parsers/axtonMaestroParser.js';
import { acumularExcluido, excluidosEnOrden, itemsDeExcluidos, enumerar } from '../utils/conceptosExcluidos.js';

// Un asiento cuadra al centavo: este número no se afloja para que cierre.
const TOL = 0.01;

const MOTIVO_NADA        = 'Nada al asiento';
const MOTIVO_MISMA       = 'Misma cuenta en Debe y Haber';
const MOTIVO_SIN_CUENTA  = 'Sin cuenta en Debe o Haber';
const MOTIVO_SIN_IMPORTE = 'Importe vacío o ilegible';

/** Cuenta patrimonial: empieza con 1, 2 o 3. Regla del plan de cuentas de Piano. */
export const esPatrimonial = (cod) => /^[123]/.test(String(cod ?? ''));

const texto = (v) => String(v ?? '').replace(/\u00a0/g, ' ').trim();

/** "2" → "0002"; un código con letras sale tal cual (no se inventa un relleno). */
function rellenar(v, n) {
  const s = texto(v).replace(/\.0+$/, '');
  return /^\d+$/.test(s) ? s.padStart(n, '0') : s;
}

/** Una tabla maestra guardada → índice nombre normalizado → { nombre, codigo }. */
function indexarTabla(tabla, digitos) {
  const idx = new Map();
  for (const c of (tabla?.codigos || [])) {
    const k = normMaestro(c.nombre);
    if (k && !idx.has(k)) idx.set(k, { nombre: texto(c.nombre), codigo: rellenar(c.codigo, digitos) });
  }
  return idx;
}

const sumar = (map, k) => map.set(k, (map.get(k) || 0) + 1);
const plural = (n, uno, varios) => (n === 1 ? uno : varios);

// ── run() ─────────────────────────────────────────────────────────────────────

/**
 * @param {object[]} primaryRows - filas de `parseTotalesConceptoAsiento`
 * @param {object[]} _tabRows    - sin uso (tabRequired: false)
 * @param {object}   mapping     - { period, pianoAsientoConfig }
 */
export function runPianoAsiento(primaryRows, _tabRows, mapping = {}) {
  if (!primaryRows?.length) {
    return { error: 'No hay datos del "Totales de Concepto". Subilo en el Paso 2 antes de ejecutar.' };
  }

  const cfg = mapping.pianoAsientoConfig || {};
  const sectores = indexarTabla(cfg.sectores, 2);
  const califs   = indexarTabla(cfg.califs, 2);

  const lineas = new Map();
  const excluidas = [];
  const faltaSector = new Map();
  const faltaCalif = new Map();
  const nombresCuenta = new Map();
  const liquidaciones = new Map();
  const sinCentro = [];
  const detalle = [];
  let incluidas = 0;

  for (const r of primaryRows) {
    const codD = texto(r.codigo_debe), codH = texto(r.codigo_haber);
    const ctaD = texto(r.cuenta_debe), ctaH = texto(r.cuenta_haber);
    const importe = toNum(r.importe);
    const liq = texto(r.liquidacion).replace(/^Liquidaci[oó]n:\s*/i, '') || '—';
    const base = {
      legajo: texto(r.legajo), nro: texto(r.nro_concepto), concepto: texto(r.concepto), liquidacion: liq,
      cuenta_debe: ctaD, codigo_debe: codD, cuenta_haber: ctaH, codigo_haber: codH,
      importe, fila: r.fila ?? null,
    };

    const nada = [codD, codH, ctaD, ctaH].some(v => normMaestro(v).includes('nada al asiento'));
    const motivo = nada ? MOTIVO_NADA
      : (codD && codD === codH) ? MOTIVO_MISMA
        : (!codD || !codH) ? MOTIVO_SIN_CUENTA
          : importe === null ? MOTIVO_SIN_IMPORTE
            : null;
    if (motivo) { excluidas.push({ ...base, motivo }); continue; }

    incluidas++;
    sumar(liquidaciones, liq);
    const cc = texto(r.centro_costo) ? rellenar(r.centro_costo, 4) : '';
    if (!cc) sinCentro.push(base);
    const centavos = Math.round(importe * 100);

    for (const [cod, nom, lado] of [[codD, ctaD, 'D'], [codH, ctaH, 'H']]) {
      if (!nombresCuenta.has(cod)) nombresCuenta.set(cod, new Set());
      nombresCuenta.get(cod).add(nom);

      let idFu = '00', nomFu = 'Desconocido', depto = '', nomDepto = '';
      if (!esPatrimonial(cod)) {
        const sec = texto(r.sector_interno), cal = texto(r.cal_profesional);
        const s = sectores.get(normMaestro(sec));
        const q = califs.get(normMaestro(cal));
        if (s) { idFu = s.codigo; nomFu = s.nombre; } else { idFu = ''; nomFu = sec; sumar(faltaSector, sec || '(vacío)'); }
        if (q) { depto = q.codigo; nomDepto = q.nombre; } else { depto = ''; nomDepto = cal; sumar(faltaCalif, cal || '(vacío)'); }
      }

      const clave = [cod, cc, idFu, nomFu, depto, nomDepto].join('|');
      let L = lineas.get(clave);
      if (!L) {
        L = {
          cuenta: cod, nombre_cuenta: nom, c_costo: cc,
          id_fu: idFu, nombre_funcion: nomFu, depto, nombre_depto: nomDepto,
          debeC: 0, haberC: 0, conceptos: new Map(),
          sinCodigo: !esPatrimonial(cod) && (!idFu || !depto),
        };
        lineas.set(clave, L);
      }
      if (lado === 'D') L.debeC += centavos; else L.haberC += centavos;
      acumularConcepto(L.conceptos, {
        nro: base.nro, concepto: base.concepto,
        debe: lado === 'D' ? importe : 0, haber: lado === 'H' ? importe : 0,
      });
      detalle.push({ ...base, lado: lado === 'D' ? 'DEBE' : 'HABER', cuenta: cod, nombre_cuenta: nom,
        c_costo: cc, id_fu: idFu, nombre_funcion: nomFu, depto, nombre_depto: nomDepto });
    }
  }

  if (incluidas === 0) {
    // Un asiento sin líneas tiene Debe = Haber = 0 y "cierra": sería un falso
    // verde (D-046 punto 5). Cero filas imputables es un error, no un asiento.
    return {
      error: `Ninguna de las ${primaryRows.length} filas del "Totales de Concepto" tiene cuenta al Debe y al Haber, `
        + 'así que no hay nada que asentar. Verificá que el reporte se haya bajado con los códigos de cuenta.',
    };
  }

  // Desempate por el nombre de cuenta que llegó primero (regla de la guía del equipo):
  // si un código vino con dos nombres, todas sus líneas salen con el mismo.
  const primerNombre = new Map([...nombresCuenta].map(([cod, set]) => [cod, [...set][0]]));
  const cuentasConVariosNombres = [...nombresCuenta]
    .filter(([, set]) => set.size > 1)
    .map(([cuenta, set]) => ({ cuenta, nombres: [...set] }));

  const filas = [...lineas.values()].map(L => {
    const neto = L.debeC - L.haberC;
    return {
      cuenta: L.cuenta, nombre_cuenta: primerNombre.get(L.cuenta) ?? L.nombre_cuenta, c_costo: L.c_costo,
      id_fu: L.id_fu, nombre_funcion: L.nombre_funcion, depto: L.depto, nombre_depto: L.nombre_depto,
      debe: neto > 0 ? neto / 100 : 0,
      haber: neto < 0 ? -neto / 100 : 0,
      bruto_debe: L.debeC / 100, bruto_haber: L.haberC / 100,
      sinCodigo: L.sinCodigo,
      conceptos: conceptosEnOrden(L.conceptos),
    };
  }).sort((a, b) =>
    a.cuenta.localeCompare(b.cuenta, 'es', { numeric: true })
    || a.c_costo.localeCompare(b.c_costo, 'es', { numeric: true })
    || a.id_fu.localeCompare(b.id_fu) || a.depto.localeCompare(b.depto));

  const totalDebeC  = filas.reduce((s, f) => s + Math.round(f.debe * 100), 0);
  const totalHaberC = filas.reduce((s, f) => s + Math.round(f.haber * 100), 0);
  const totalDebe = totalDebeC / 100, totalHaber = totalHaberC / 100;
  const diferencia = (totalDebeC - totalHaberC) / 100;

  return {
    period: mapping.period || '',
    // `null` si coincide o si el archivo no dice de qué mes es (el .xlsx guardado a mano no trae el encabezado).
    otroMes: periodMismatch(mapping.totales_conceptoMeta?.periodo, mapping.period),
    filasOrigen: primaryRows.length,
    filas,
    excluidas,
    detalle,
    incluidas,
    totalDebe, totalHaber, diferencia,
    cierra: totalDebeC === totalHaberC,
    lineasSinCodigo: filas.filter(f => f.sinCodigo).length,
    faltaSector: [...faltaSector].map(([nombre, movimientos]) => ({ nombre, movimientos })),
    faltaCalif:  [...faltaCalif].map(([nombre, movimientos]) => ({ nombre, movimientos })),
    sinCentro: sinCentro.map(r => ({ legajo: r.legajo, nro: r.nro, concepto: r.concepto, fila: r.fila })),
    cuentasConVariosNombres,
    lineasEnCero: filas.filter(f => f.debe === 0 && f.haber === 0).length,
    liquidaciones: [...liquidaciones].map(([nombre, filasLiq]) => ({ nombre, filas: filasLiq })),
    tablas: {
      sectores: cfg.sectores ? { archivo: cfg.sectores.archivo || null, fecha: cfg.sectores.fecha || null, codigos: sectores.size } : null,
      califs:   cfg.califs   ? { archivo: cfg.califs.archivo || null,   fecha: cfg.califs.fecha || null,   codigos: califs.size }   : null,
    },
    bridge: {
      title: 'De dónde sale el descuadre',
      steps: [
        { label: 'Debe',  amount: totalDebe,  tone: 'ink' },
        { label: 'Haber', amount: totalHaber, tone: 'ink' },
        { label: 'Descuadre', amount: diferencia, note: 'Debe − Haber',
          tone: Math.abs(diferencia) <= TOL ? 'ink' : 'error' },
      ],
    },
  };
}

const textoOtroMes = (results) => (results.otroMes
  ? periodMismatchText({ fileLabel: 'Totales de Concepto', ...results.otroMes, period: results.period }) : '');

/** Las filas sin cuenta en alguno de los dos lados: se excluyen a propósito (spec §3.1) y se informan. */
export function excluidasSinCuenta(results) {
  return (results.excluidas || []).filter(e => e.motivo === MOTIVO_SIN_CUENTA);
}

/**
 * Las filas con las dos cuentas y sin un importe que se pueda leer. Tendrían que estar en el asiento y no están, y
 * el cierre no lo detecta: le faltan por igual al Debe y al Haber.
 */
export function excluidasSinImporte(results) {
  return (results.excluidas || []).filter(e => e.motivo === MOTIVO_SIN_IMPORTE);
}

/** Las filas sin cuenta, por concepto, diciendo qué cuenta falta. */
function conceptosSinCuenta(results) {
  const map = new Map();
  for (const e of excluidasSinCuenta(results)) {
    acumularExcluido(map, { nro: e.nro, concepto: e.concepto, importe: e.importe,
      motivo: e.codigo_debe ? 'falta la cuenta del Haber' : e.codigo_haber ? 'falta la cuenta del Debe' : 'sin ninguna cuenta' });
  }
  return excluidosEnOrden(map);
}

// ── summarize() ───────────────────────────────────────────────────────────────

export function summarizePianoAsiento(results) {
  if (results.error) {
    return {
      // Falta un archivo o un dato: no se controló nada, no es una diferencia.
      status: 'error', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null,
      diffTotalAmount: null, worstCase: null, contextNote: null,
    };
  }

  const unitsTotal = results.filas.length;
  const unitsWithDiff = results.cierra ? results.lineasSinCodigo : unitsTotal;
  const sinCentro = results.sinCentro.length;

  const insights = [];
  const otroMes = textoOtroMes(results);
  if (otroMes) insights.push({ type: 'warning', label: 'archivo de otro mes', value: 1 });
  if (!results.cierra) insights.push({ type: 'warning', label: 'el asiento no cierra, diferencia', value: fmtNum(Math.abs(results.diferencia)) });
  if (results.lineasSinCodigo > 0) insights.push({ type: 'warning', label: plural(results.lineasSinCodigo, 'línea sin función o departamento', 'líneas sin función o departamento'), value: results.lineasSinCodigo });
  if (sinCentro > 0) insights.push({ type: 'warning', label: plural(sinCentro, 'movimiento sin centro de costo', 'movimientos sin centro de costo'), value: sinCentro });
  const sinImporte = excluidasSinImporte(results).length;
  if (sinImporte > 0) insights.push({ type: 'warning', label: plural(sinImporte, 'fila con cuentas que quedó afuera por no tener un importe legible', 'filas con cuentas que quedaron afuera por no tener un importe legible'), value: sinImporte });
  const sinCuenta = excluidasSinCuenta(results).length;
  if (sinCuenta > 0) insights.push({ type: 'warning', label: plural(sinCuenta, 'fila sin cuenta que quedó afuera', 'filas sin cuenta que quedaron afuera'), value: sinCuenta });
  if (results.cuentasConVariosNombres.length > 0) {
    insights.push({ type: 'warning', label: plural(results.cuentasConVariosNombres.length, 'cuenta con más de un nombre', 'cuentas con más de un nombre'), value: results.cuentasConVariosNombres.length });
  }

  const todoResuelto = results.cierra && results.lineasSinCodigo === 0 && sinCentro === 0 && sinImporte === 0 && !otroMes;
  const falta = enumerar([
    sinImporte > 0 ? `${sinImporte} fila${sinImporte === 1 ? '' : 's'} sin importe quedaron afuera`.replace(/^1 fila sin importe quedaron/, '1 fila sin importe quedó') : null,
    sinCentro > 0 ? `${sinCentro} movimiento${sinCentro === 1 ? '' : 's'} sin centro` : null,
  ]);
  return {
    status: todoResuelto ? 'success' : 'warning',
    headline: `${unitsTotal} línea${unitsTotal === 1 ? '' : 's'} de asiento · ${fmtNum(results.totalDebe)} al DEBE`
      + (falta ? ` · ${falta}.` : '') + (otroMes ? ` · ${otroMes}` : ''),
    insights,
    unit: 'cuenta',
    unitsTotal,
    unitsWithDiff,
    diffTotalAmount: Math.abs(results.diferencia),
    worstCase: null,
    contextNote: results.cierra ? `el asiento cierra: DEBE = HABER${sinImporte > 0 ? ', pero no está completo' : ''}`
      : `DEBE ${fmtNum(results.totalDebe)} contra HABER ${fmtNum(results.totalHaber)}`,
    // Un asiento que cierra pero tiene una línea sin función, o un movimiento sin
    // centro de costo, no se manda así: no sale verde aunque sea una sola línea
    // entre doscientas (D-107). Tampoco si una fila con sus dos cuentas quedó
    // afuera por no tener importe: el asiento cierra y está incompleto.
    semaforoFloor: todoResuelto ? null : 'warn',
    warnText: otroMes ? 'el archivo es de otro mes' : falta ? 'para revisar' : null,
    resumen: resumenDelAsiento(results),
  };
}

function resumenDelAsiento(results) {
  // Si el asiento cierra, lo marcado son líneas a las que les falta un código: su importe es el de la línea y no una
  // diferencia, así que no hay lado, tamaño ni descuadre que mostrar.
  if (results.cierra) return resumenStats({ unit: 'cuenta', tolerance: TOL, rows: [], notApplicable: RESUMEN_BLOCKS });
  const fichas = fichasDeLineas(results);
  const causaDe = (f) => (esPatrimonial(f.cuenta)
    ? { key: 'patrimonial', label: 'Patrimonial' }
    : { key: 'resultado', label: 'Resultado' });
  const labelDe = (f) => `${f.cuenta} · ${f.nombre_cuenta} · CC ${f.c_costo || '—'}`;
  return resumenStats({
    unit: 'cuenta',
    tolerance: TOL,
    rows: fichas.filter(f => f.estado !== 'centavo'),
    allRows: fichas,
    diff: (f) => f.conciliacion.saldo,
    unitLabel: labelDe,
    cause: causaDe,
    top: (f) => ({ legajo: null, nombre: labelDe(f), empresa: null, rubro: causaDe(f).label }),
    bridge: results.bridge || null,
    notApplicable: ['group', 'keys'],
    sideLabels: { over: { label: 'Debe > Haber' }, under: { label: 'Haber > Debe' } },
  });
}

// ── Pantalla de resultados ────────────────────────────────────────────────────

export function renderPianoAsientoResults(results, container) {
  if (results.error) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">${esc(results.error)}</p>`;
    return;
  }
  renderResumenDetalle(container, {
    controlId: 'piano_asiento',
    conDiferencias: !(results.cierra && results.lineasSinCodigo === 0 && results.sinCentro.length === 0),
    resumen:  (panel) => renderResumenTab(panel, results),
    fichas:   (panel) => renderFichasTab(panel, results),
    planilla: (panel) => renderPlanillaTab(panel, results),
  });
}

function renderResumenTab(panel, results) {
  const n = results.lineasSinCodigo;
  const sinCentro = results.sinCentro.length;
  const sinImporte = excluidasSinImporte(results);
  const sinCuenta = excluidasSinCuenta(results);
  const liqs = results.liquidaciones.map(l => `${esc(l.nombre)} (${l.filas} filas)`).join(', ');

  const otroMes = textoOtroMes(results);
  if (otroMes) renderVerdict(panel, { tone: 'error', title: 'El archivo es de otro mes: no mandes el asiento sin revisarlo', body: esc(otroMes) });

  renderVerdict(panel, {
    tone: !results.cierra ? 'error' : (n > 0 || sinCentro > 0 || sinImporte.length > 0 || otroMes) ? 'warn' : 'ok',
    title: !results.cierra
      ? `No cierra: DEBE y HABER difieren en ${fmtNum(Math.abs(results.diferencia))}`
      : n > 0
        ? `El asiento cierra, pero ${n} línea${n === 1 ? ' quedó' : 's quedaron'} sin código de función o departamento — revisalo antes de mandarlo`
        : sinCentro > 0
          ? `El asiento cierra, pero ${sinCentro} movimiento${sinCentro === 1 ? '' : 's'} vino sin centro de costo — revisalo antes de mandarlo`
          : sinImporte.length > 0
            ? `El asiento cierra, pero no está completo: ${sinImporte.length} fila${sinImporte.length === 1 ? '' : 's'} con cuentas `
              + `${sinImporte.length === 1 ? 'quedó' : 'quedaron'} afuera por no tener un importe legible`
            // Con filas sin cuenta no se dice "listo para mandar": se excluyen a propósito, pero alguien las tiene que mirar.
            : sinCuenta.length > 0
              ? `El asiento cierra: ${results.filas.length} líneas, todas con función y departamento. ${sinCuenta.length === 1 ? 'Quedó' : 'Quedaron'} afuera `
                + `${sinCuenta.length} fila${sinCuenta.length === 1 ? '' : 's'} sin cuenta: mirá abajo cuáles son`
              : `${otroMes ? 'El asiento cierra' : 'Listo para mandar'}: ${results.filas.length} líneas, DEBE = HABER y todas con función y departamento`,
    body: [
      results.period ? periodToLabel(results.period) : null,
      `${results.filasOrigen} filas en el "Totales de Concepto"`,
      `${results.liquidaciones.length} liquidaci${results.liquidaciones.length === 1 ? 'ón' : 'ones'}: ${liqs}`,
    ].filter(Boolean).join(' · '),
  });

  renderTiles(panel, [
    { label: 'Líneas del asiento', value: results.filas.length,
      sub: `${new Set(results.filas.map(f => f.cuenta)).size} cuentas contables` },
    { label: 'Total DEBE', value: fmtNum(results.totalDebe), sub: `HABER ${fmtNum(results.totalHaber)}` },
    { label: 'Diferencia', value: fmtNum(results.diferencia),
      tone: results.cierra ? undefined : 'error', sub: results.cierra ? 'cierra' : 'no cierra' },
    { label: 'Filas imputadas', value: results.incluidas, sub: `${results.excluidas.length} quedaron afuera` },
    { label: 'Sin función o depto', value: n, tone: n > 0 ? 'warn' : undefined,
      sub: n > 0 ? 'falta en las tablas de Piano' : 'todas resueltas' },
  ]);

  const items = [];
  const reemplazar = (tabla) => `Si es nuevo en Axton, bajá de nuevo la tabla de ${tabla}, reemplazala en `
    + '"Tablas de Piano" del Paso 2 y volvé a ejecutar.';
  for (const s of results.faltaSector) {
    items.push({ sev: 'hi', who: `Sector Interno "${s.nombre}"`,
      what: results.tablas.sectores
        ? `No está en la tabla de Sector Interno guardada para Piano, así que ${s.movimientos} movimiento(s) salen sin código de función.`
        : `No hay tabla de Sector Interno cargada para Piano, así que ${s.movimientos} movimiento(s) salen sin código de función.`,
      why: results.tablas.sectores ? reemplazar('Sector Interno') : 'Subila en "Tablas de Piano" del Paso 2 y volvé a ejecutar.' });
  }
  for (const c of results.faltaCalif) {
    items.push({ sev: 'hi', who: `Cal. Profesional "${c.nombre}"`,
      what: results.tablas.califs
        ? `No está en la tabla de Calificación Profesional guardada para Piano, así que ${c.movimientos} movimiento(s) salen sin código de departamento.`
        : `No hay tabla de Calificación Profesional cargada para Piano, así que ${c.movimientos} movimiento(s) salen sin código de departamento.`,
      why: results.tablas.califs ? reemplazar('Calificación Profesional') : 'Subila en "Tablas de Piano" del Paso 2 y volvé a ejecutar.' });
  }
  if (sinCentro > 0) {
    const legs = [...new Set(results.sinCentro.map(r => r.legajo || '—'))];
    items.push({ sev: 'hi', who: 'Movimientos sin centro de costo',
      what: `${sinCentro} movimiento(s) no traen centro de costo (legajo ${legs.slice(0, 8).join(', ')}${legs.length > 8 ? ', …' : ''}).`,
      why: 'Corregilo en Axton y volvé a bajar el Totales de Concepto.' });
  }
  if (!results.cierra) {
    items.push({ sev: 'hi', who: 'El asiento no balancea',
      what: `DEBE ${fmtNum(results.totalDebe)} contra HABER ${fmtNum(results.totalHaber)}.`,
      why: 'No sale de los importes ni de las cuentas del Totales: cada importe entra igual al Debe y al Haber, y la fila que '
        + 'no se puede leer queda afuera entera. Volvé a ejecutar el control con el mismo archivo; si sigue sin cerrar, no lo mandes y avisá.' });
  }
  if (sinImporte.length > 0) {
    const conceptos = [...new Set(sinImporte.map(e => `${e.nro ? `${e.nro} ` : ''}${e.concepto || '—'}`))];
    items.push({ sev: 'hi', who: 'Filas sin importe',
      what: `${sinImporte.length} fila(s) tienen las dos cuentas pero el importe vacío o ilegible, y quedaron afuera: `
        + `${conceptos.slice(0, 6).join(' · ')}${conceptos.length > 6 ? ' y otros' : ''}.`,
      why: 'El asiento cierra igual porque el importe falta en el DEBE y en el HABER. Están en Planilla › Excluidas: '
        + 'corregí el importe en el Totales, o confirmá que es cero, y volvé a ejecutar.' });
  }
  for (const c of results.cuentasConVariosNombres) {
    items.push({ sev: 'mid', who: `Cuenta ${c.cuenta}`,
      what: `Viene con más de un nombre en el Totales: ${c.nombres.join(' · ')}. Se usa el primero.`,
      why: 'Revisá la configuración contable de la cuenta en Axton.' });
  }
  if (results.lineasEnCero > 0) {
    items.push({ sev: 'low', who: 'Líneas que netean en cero',
      what: `${results.lineasEnCero} línea(s) suman lo mismo al Debe y al Haber.`,
      why: 'Es informativo: se dejan en el asiento con 0 y 0, igual que el asiento de referencia.' });
  }
  if (items.length) renderIssues(panel, { heading: 'Para revisar antes de mandarlo', items });

  if (sinCuenta.length > 0) {
    renderIssues(panel, {
      heading: `Sin cuenta en el DEBE o en el HABER: ${sinCuenta.length} fila(s) que no van al asiento (no cambian el color)`,
      items: itemsDeExcluidos(conceptosSinCuenta(results), {
        who: 'Conceptos sin cuenta', fmt: fmtNum,
        why: 'Normalmente son cantidades o bases informativas. El que tiene una sola de las dos cuentas puede ser un concepto '
          + 'a medio configurar en Axton: confirmá en Planilla › Excluidas que ninguno debería imputarse.',
      }),
    });
  }

  const t = results.tablas;
  const fechaTabla = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('es-AR'); };
  const tablaTxt = (x) => (x ? `${x.codigos} códigos${x.fecha ? ` (cargada el ${fechaTabla(x.fecha)})` : ''}` : 'sin cargar');
  renderChecks(panel, { heading: 'Chequeos de coherencia', items: [
    { ok: results.cierra, label: 'El asiento cierra (DEBE = HABER)',
      detail: `${fmtNum(results.totalDebe)} contra ${fmtNum(results.totalHaber)}` },
    { ok: n === 0, label: 'Todas las cuentas de resultado tienen función y departamento',
      detail: n === 0 ? `${results.filas.length} líneas` : `${n} línea(s) sin código` },
    { ok: sinCentro === 0, label: 'Todos los movimientos tienen centro de costo',
      detail: sinCentro === 0 ? `${results.incluidas} filas imputadas` : `${sinCentro} sin centro` },
    { ok: sinImporte.length === 0, label: 'Todas las filas con cuentas traen importe',
      detail: sinImporte.length === 0 ? 'todas' : `${sinImporte.length} sin importe` },
    { ok: results.cuentasConVariosNombres.length === 0, label: 'Cada cuenta viene con un solo nombre',
      detail: `${new Set(results.filas.map(f => f.cuenta)).size} cuentas` },
    { ok: !!(t.sectores && t.califs), label: 'Tablas de Piano usadas',
      detail: `Sector Interno: ${tablaTxt(t.sectores)} · Cal. Profesional: ${tablaTxt(t.califs)}` },
  ]});
}

// ── Fichas: una por línea del asiento ─────────────────────────────────────────

const NO_APLICA = {
  margen: 'el asiento cuadra al centavo contra sí mismo (DEBE = HABER), no hay un umbral que medir',
};

const SEVERIDAD = { conDif: 'error', sinComparar: 'warn', centavo: 'ok' };

/** En qué estado cerró una línea: el mismo criterio en Fichas, Planilla y el tablero. */
function estadoDeLinea(f, cierra) {
  if (f.sinCodigo) return 'sinComparar';
  return cierra ? 'centavo' : 'conDif';
}

const MARCAS = [
  { value: 'sin_codigo',  label: 'Sin código de función o depto', match: f => f.sinCodigo },
  { value: 'patrimonial', label: 'Cuenta patrimonial (empieza con 1, 2 o 3)', match: f => esPatrimonial(f.cuenta) },
  { value: 'cero',        label: 'Netean en cero', match: f => f.debe === 0 && f.haber === 0 },
];

export function fichasDeLineas(results) {
  return results.filas.map(f => {
    const c = conciliarCuenta({ debe: f.bruto_debe, haber: f.bruto_haber, conceptos: f.conceptos });
    const estado = estadoDeLinea(f, results.cierra);
    const sev = SEVERIDAD[estado];
    const tag = esPatrimonial(f.cuenta)
      ? `patrimonial · CC ${f.c_costo || '—'}`
      : `CC ${f.c_costo || '—'} · ${f.id_fu || 's/código'} ${f.nombre_funcion} · ${f.depto || 's/código'} ${f.nombre_depto}`;
    return {
      ...f,
      id: `${f.cuenta}|${f.c_costo}|${f.id_fu}|${f.nombre_funcion}|${f.depto}|${f.nombre_depto}`,
      estado,
      conciliacion: c,
      unit: f.cuenta,
      severity: sev,
      name: f.nombre_cuenta || '(sin nombre de cuenta)',
      tag: { text: tag },
      badge: f.sinCodigo ? { text: 'Sin código de función o depto', tone: 'warn' }
        : !results.cierra ? { text: 'El asiento no cierra', tone: 'error' } : undefined,
      context: contextoDeCuenta(c, fmtNum),
      marks: MARCAS.filter(m => m.value !== 'sin_codigo' && m.match(f)).map(m => ({ text: m.label, tone: 'info' })),
      amountLabel: rotuloDeSaldo(c, 'NETO'),
      amount: c.monto,
      amountTone: sev === 'error' ? 'error' : sev === 'warn' ? 'warn' : undefined,
      body: {
        strip: tiraDeCuenta(c),
        detail: detalleDeConceptos(f.conceptos, c),
        conclusion: conclusionDeLinea(f, c, results),
      },
    };
  });
}

function conclusionDeLinea(f, c, results) {
  if (c.cuadra === false) {
    return { tone: 'error', title: `El desglose de esta línea no suma al saldo: sobran ${fmtNum(c.residuo)}`,
      text: 'Los conceptos se acumulan con el mismo importe que el saldo, así que esto no debería pasar. No mandes el asiento y avisá.' };
  }
  if (!results.cierra) {
    return { tone: 'error', title: `El asiento no cierra por ${fmtNum(Math.abs(results.diferencia))}`,
      text: 'Esta línea cuadra con sus conceptos, así que la diferencia no sale de acá. No mandes el archivo hasta que cierre.' };
  }
  if (f.sinCodigo) {
    const falta = [!f.id_fu ? `el sector "${f.nombre_funcion || '(vacío)'}"` : null,
      !f.depto ? `la calificación "${f.nombre_depto || '(vacía)'}"` : null].filter(Boolean).join(' y ');
    return { tone: 'warn', title: `Falta ${falta} en las tablas de Piano`,
      text: 'La línea suma al asiento, pero sale sin código. Bajá de Axton la tabla que corresponda, reemplazala en '
        + '"Tablas de Piano" del Paso 2 y volvé a ejecutar. El código no se completa por parecido.' };
  }
  return { tone: 'ok', title: `Cuadra al centavo: ${fmtNum(c.monto)} al ${c.lado || 'saldo cero'}`,
    text: `${concordancia(c.cantidad).sujeto} de arriba ${concordancia(c.cantidad).suman} exactamente el saldo de esta línea, y el asiento cierra.` };
}

function renderFichasTab(panel, results) {
  renderFichasPanel(panel, {
    fichas: fichasDeLineas(results),
    unitLabel: 'líneas del asiento',
    estadoDe: f => f.estado,
    noAplica: NO_APLICA,
    marcas: MARCAS,
    ordenes: [
      { value: 'saldo',  label: 'Mayor saldo', compare: (a, b) => b.conciliacion.monto - a.conciliacion.monto },
      { value: 'codigo', label: 'Código de cuenta',
        compare: (a, b) => a.cuenta.localeCompare(b.cuenta, 'es', { numeric: true }) || a.c_costo.localeCompare(b.c_costo) },
      { value: 'conceptos', label: 'Más conceptos adentro', compare: (a, b) => b.conceptos.length - a.conceptos.length },
    ],
    getLabel: f => `${f.cuenta} ${f.nombre_cuenta} ${f.c_costo} ${f.nombre_funcion} ${f.nombre_depto}`,
    searchLabel: 'Buscar cuenta, centro de costo, sector o calificación',
    searchPlaceholder: 'Código o nombre de cuenta…',
    getAmount: f => f.conciliacion.monto,
    amountLabel: 'Σ saldo de las líneas',
    onExport: (el, filas) => mountExportMenu(el, results, 'asiento', filas),
  });
}

// ── Planilla: el asiento y las excluidas ──────────────────────────────────────

function renderPlanillaTab(panel, results) {
  initTabs(panel, { tabs: [
    { id: 'asiento', label: 'Asiento', render: (p) => vistaAsiento(p, results) },
    { id: 'excluidas', label: `Excluidas (${results.excluidas.length})`, render: (p) => vistaExcluidas(p, results) },
  ]});
}

function vistaAsiento(panel, results) {
  renderPlanillaPanel(panel, {
    rows: results.filas,
    unitLabel: 'líneas',
    columns: [
      { key: 'cuenta', label: 'CUENTA', band: 'Cuenta', cell: f => esc(f.cuenta) },
      { key: 'nombre_cuenta', label: 'NOMBRE_CUENTA', band: 'Cuenta' },
      { key: 'c_costo', label: 'C COSTO', band: 'Cuenta', close: true, cell: f => esc(f.c_costo || '—') },
      { key: 'id_fu', label: 'ID_FU', sub: 'Sector Interno', band: 'Función y departamento',
        cell: f => esc(f.id_fu || 's/código') },
      { key: 'nombre_funcion', label: 'NOMBRE_FUNCION', band: 'Función y departamento' },
      { key: 'depto', label: 'DEPTO', sub: 'Cal. Profesional', band: 'Función y departamento',
        cell: f => esc(f.depto || (esPatrimonial(f.cuenta) ? '' : 's/código')) },
      { key: 'nombre_depto', label: 'NOMBRE_DEPTO', band: 'Función y departamento', close: true },
      { key: 'debe', label: 'DEBE', sub: 'neto', num: true, band: 'Importe' },
      { key: 'haber', label: 'HABER', sub: 'neto', num: true, band: 'Importe', close: true },
    ],
    estadoDe: f => estadoDeLinea(f, results.cierra),
    noAplica: NO_APLICA,
    marcas: MARCAS,
    getLabel: f => `${f.cuenta} ${f.nombre_cuenta} ${f.nombre_funcion} ${f.nombre_depto}`,
    searchLabel: 'Buscar cuenta',
    searchPlaceholder: 'Código o nombre de cuenta…',
    stickyCols: 2,
    onExport: (el, filas) => mountExportMenu(el, results, 'asiento', filas),
    emptyText: 'Ninguna línea quedó con los filtros puestos.',
    footnote: (shown) => `Mostrando ${shown.length} de ${results.filas.length} líneas. Es el archivo que se le manda `
      + 'a Piano, tal cual: cuentas patrimoniales (empiezan con 1, 2 o 3) con función 00 "Desconocido" y sin '
      + 'departamento; las de resultado, con la función y el departamento del legajo.',
  });
}

function vistaExcluidas(panel, results) {
  renderPlanillaPanel(panel, {
    rows: results.excluidas,
    unitLabel: 'filas',
    empty: 'Todas las filas del Totales entraron al asiento.',
    columns: [
      { key: 'legajo', label: 'Legajo', band: 'Movimiento' },
      { key: 'nro', label: 'Nro', band: 'Movimiento' },
      { key: 'concepto', label: 'Concepto', band: 'Movimiento' },
      { key: 'liquidacion', label: 'Liquidación', band: 'Movimiento', close: true },
      { key: 'cuenta_debe', label: 'Cuenta Debe', band: 'Cuentas', cell: r => esc(r.cuenta_debe || '—') },
      { key: 'cuenta_haber', label: 'Cuenta Haber', band: 'Cuentas', close: true, cell: r => esc(r.cuenta_haber || '—') },
      { key: 'importe', label: 'Importe', num: true, band: 'Importe' },
      { key: 'motivo', label: 'Motivo', band: 'Importe', close: true },
    ],
    marcas: [
      { value: 'sin_cuenta', label: 'Sin cuenta en Debe o Haber', match: r => r.motivo === MOTIVO_SIN_CUENTA },
      { value: 'nada', label: 'Nada al asiento', match: r => r.motivo === MOTIVO_NADA },
      { value: 'misma', label: 'Misma cuenta en Debe y Haber', match: r => r.motivo === MOTIVO_MISMA },
      { value: 'sin_importe', label: 'Importe vacío o ilegible', match: r => r.motivo === MOTIVO_SIN_IMPORTE },
    ],
    getLabel: r => `${r.legajo} ${r.nro} ${r.concepto}`,
    searchLabel: 'Buscar legajo o concepto',
    searchPlaceholder: 'Legajo, concepto…',
    stickyCols: 2,
    totals: false,
    onExport: (el, filas) => mountExportMenu(el, results, 'excluidas', filas),
    footnote: () => 'Las filas del Totales que no entran al asiento, con el motivo. Se ven en pantalla y en el '
      + 'respaldo; no van al archivo de Piano.',
  });
}

// ── Lo que se descarga ────────────────────────────────────────────────────────

function mountExportMenu(exportEl, results, vistaId, filasALaVista) {
  renderExportMenu(exportEl, {
    items: [
      { key: 'asiento', label: '📊 Asiento Piano (.xlsx)',
        desc: `${nombreAsiento(results)} — las 9 columnas del asiento que se le manda a Piano, con la fila de totales.`,
        action: () => exportAsientoToXlsx(results) },
      { key: 'respaldo', label: '📊 Respaldo del cálculo (.xlsx)',
        desc: 'Para el analista: el asiento, el detalle por legajo y concepto de cada línea, las filas excluidas y los avisos.',
        action: () => exportRespaldoToXlsx(results) },
      { key: 'csv',  label: '📄 Exportar CSV de lo que estás viendo', desc: 'La tabla de esta pantalla, tal como está.',
        action: () => filasDeVista(results, vistaId, filasALaVista()).csv() },
      { key: 'copy', label: '📋 Copiar la tabla de esta pantalla', desc: 'Se pega directo en Excel, respetando las columnas.',
        action: () => filasDeVista(results, vistaId, filasALaVista()).copiar() },
    ],
    note: 'El Asiento Piano no lleva legajos ni nombres. El respaldo sí lleva legajos: es sólo para el equipo.',
  });
}

/** asiento_piano_MM-AAAA, el nombre que Piano ya recibe. */
export function nombreAsiento(results, ext = 'xlsx') {
  const [y, m] = String(results.period || '').split('-');
  return y && m ? `asiento_piano_${m}-${y}.${ext}` : `asiento_piano_${periodSuffix(results.period)}.${ext}`;
}

/** Las filas del archivo para Piano: las líneas, una fila en blanco y la de totales. */
export function filasDelArchivoAsiento(results) {
  return results.filas.map(f => ({
    cuenta: f.cuenta, nombre_cuenta: f.nombre_cuenta, centro_costo: f.c_costo,
    id_fu: f.id_fu, nombre_funcion: f.nombre_funcion, depto: f.depto, nombre_depto: f.nombre_depto,
    debe: f.debe, haber: f.haber,
  }));
}

async function exportAsientoToXlsx(results) {
  await loadExcelJS();
  const wb = new window.ExcelJS.Workbook();
  // La fila vacía antes de los totales es la del asiento de referencia.
  writeContractSheet(wb, EXPORT_CONTRACTS.piano_asiento, [...filasDelArchivoAsiento(results), {}], {
    totalRow: { debe: results.totalDebe, haber: results.totalHaber },
  });
  await downloadWorkbook(wb, nombreAsiento(results));
}

/** Las observaciones del respaldo: lo mismo que lista el Resumen, en texto plano. */
export function observacionesDelRespaldo(results) {
  const obs = [];
  const add = (nivel, titulo, detalle) => obs.push({ nivel, titulo, detalle });
  for (const s of results.faltaSector) add('Revisar', `Sector Interno "${s.nombre}" sin código en la tabla`, `${s.movimientos} movimiento(s)`);
  for (const c of results.faltaCalif) add('Revisar', `Cal. Profesional "${c.nombre}" sin código en la tabla`, `${c.movimientos} movimiento(s)`);
  if (results.sinCentro.length) add('Revisar', 'Movimientos sin centro de costo', `${results.sinCentro.length} movimiento(s)`);
  if (!results.cierra) add('Revisar', 'El asiento no balancea', `DEBE ${fmtNum(results.totalDebe)} · HABER ${fmtNum(results.totalHaber)}`);
  const sinImporte = excluidasSinImporte(results);
  if (sinImporte.length) add('Revisar', 'Filas con cuentas y sin importe legible quedaron afuera', `${sinImporte.length} fila(s)`);
  const sinCuenta = excluidasSinCuenta(results);
  if (sinCuenta.length) add('Aviso', 'Filas sin cuenta contable quedaron afuera', `${sinCuenta.length} fila(s)`);
  for (const c of results.cuentasConVariosNombres) add('Aviso', `La cuenta ${c.cuenta} viene con más de un nombre`, c.nombres.join(' · '));
  if (results.lineasEnCero) add('Info', 'Líneas que netean en cero', `${results.lineasEnCero} línea(s), quedan con 0 y 0`);
  for (const l of results.liquidaciones) add('Info', `Liquidación incluida: ${l.nombre}`, `${l.filas} fila(s)`);
  return obs;
}

async function exportRespaldoToXlsx(results) {
  await loadExcelJS();
  const wb = new window.ExcelJS.Workbook();
  writeContractSheet(wb, EXPORT_CONTRACTS.piano_asiento, filasDelArchivoAsiento(results), {
    totalRow: { cuenta: 'TOTAL', debe: results.totalDebe, haber: results.totalHaber },
  });
  writeContractSheet(wb, EXPORT_CONTRACTS.piano_detalle, results.detalle);
  writeContractSheet(wb, EXPORT_CONTRACTS.piano_excluidas, results.excluidas);
  writeContractSheet(wb, EXPORT_CONTRACTS.piano_observaciones, observacionesDelRespaldo(results));
  await downloadWorkbook(wb, nombreAsiento(results).replace('.xlsx', '_control.xlsx'), { control: 'Respaldo del Asiento Piano', period: results.period });
}

/** Encabezados y filas de la vista en pantalla, con el filtro y la búsqueda puestos, para el CSV y para copiar. */
function filasDeVista(results, vistaId, filas) {
  let headers, rows, nombre;
  if (vistaId === 'excluidas') {
    headers = ['Legajo', 'Nro', 'Concepto', 'Liquidación', 'Cuenta Debe', 'Cuenta Haber', 'Importe', 'Motivo'];
    rows = filas.map(e => [e.legajo, e.nro, e.concepto, e.liquidacion, e.cuenta_debe, e.cuenta_haber,
      e.importe === null ? '' : fmtNum(e.importe), e.motivo]);
    nombre = nombreAsiento(results, 'csv').replace('.csv', '_excluidas.csv');
  } else {
    headers = ['CUENTA', 'NOMBRE_CUENTA', 'C COSTO', 'ID_FU', 'NOMBRE_FUNCION', 'DEPTO', 'NOMBRE_DEPTO', 'DEBE', 'HABER'];
    rows = filas.map(f => [f.cuenta, f.nombre_cuenta, f.c_costo, f.id_fu, f.nombre_funcion, f.depto,
      f.nombre_depto, fmtNum(f.debe), fmtNum(f.haber)]);
    nombre = nombreAsiento(results, 'csv');
  }
  const total = (vistaId === 'excluidas' ? results.excluidas : results.filas).length;
  return { csv: () => downloadCsv(headers, rows, nombreSegunFiltro(nombre, rows.length, total)), copiar: () => copyRowsToClipboard(headers, rows) };
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
