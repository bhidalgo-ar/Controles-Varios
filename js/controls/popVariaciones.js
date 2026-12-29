// popVariaciones.js — Variación entre quincenas (OPmobility Pilar · Axton)
//
// Compara dos Tabulados de Axton —quincena anterior vs quincena actual— y arma
// el reporte de variaciones que recibe HR del cliente: valor hora de cada
// legajo, cuánto varió, cambio de CBU, altas, bajas y neto. Si además se sube el
// reporte de variaciones que exporta Axton, controla campo a campo lo generado
// contra ése y lista los legajos donde difieren.
//
// **No cruza contra el Tabulado de Meta4.** Es el segundo control del repo que
// compara un Tabulado contra otro de otro período (el primero es `variaciones.js`,
// de OPmobility Florida), y el único que lo hace con el Tabulado de Axton. Que
// los dos clientes se llamen OPmobility no los vuelve el mismo control: Florida
// (POF) compara IMPORTES de conceptos mes contra mes en Meta4; Pilar (POP)
// deriva el VALOR HORA de dos quincenas de Axton. Ver D-024.
//
// El valor hora no es una columna del archivo: se DERIVA como
// `Imp ÷ Cant` del concepto de horas normales (código 1010 en POP) de cada
// Tabulado, sumando las liquidaciones de cada legajo antes de dividir.
//
// Lo que este control NO genera, a propósito: la columna Puesto del reporte de
// Axton (M100, M0016…). No está en ninguna columna del Tabulado — sale de otro
// módulo de Axton — así que no se inventa ni se valida.
//
// Ver specs/control-variacion-quincenas-pop.md.

import { renderExportMenu } from '../ui/exportMenu.js';
import { renderPlanillaPanel } from '../ui/planillaPanel.js';
import { loadExcelJS, downloadWorkbook, downloadCsv, copyRowsToClipboard } from '../utils/exportData.js';
import { formatAmount as fmtNum } from '../utils/currency.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { groupRowsByLegajo, sumColumn, lastRow } from './consolidate.js';
import { periodSuffix } from '../utils/dates.js';
import { resumenStats } from './resumenStats.js';
import { coverageFlags } from './semaforo.js';
import {
  renderVerdict, renderTiles, renderIssues, renderChecks, renderMinorObservations,
  renderResumenDetalle, mvClass, mvArrow, fmtSigned,
} from '../ui/resultBlocks.js';

/**
 * Semilla del cliente que todavía no configuró nada, **no identidad** (D-035).
 * El `1010` está confirmado contra los Tabulados reales de POP de julio 2026 y
 * verificado contra el reporte de variaciones de Axton del mismo período
 * (198 de 203 legajos coinciden por `Imp ÷ Cant`). Si el cliente renumera el
 * concepto, se cambia desde el Paso 2 y no con un commit.
 */
export const DEFAULT_POP_VARIACIONES_CONFIG = {
  valorHoraCode: '1010',
};

// Tolerancias. Cada una tiene su porqué y no son intercambiables:
const TOL_MOD        = 0.01;  // los floats de Excel no dan igualdad exacta
const TOL_TOTAL      = 0.05;  // suma calculada contra la fila TOTAL GENERAL
const TOL_CTRL_VH    = 0.02;  // Axton informa el valor hora redondeado a 2 decimales
const TOL_CTRL_NETO  = 1;     // …y el neto redondeado a entero

/**
 * Lo que se muestra cuando no hay dato. **No es `0,00` y no es `'N'`**: es la
 * tercera respuesta. Un valor hora que no se pudo derivar, un CBU que falta en
 * un lado o una fecha que el archivo no trae no son "sin variación" — se ven
 * distinto y se comparan distinto contra el reporte de Axton.
 */
const SIN_DATO = '—';

// ── El control ────────────────────────────────────────────────────────────────

/**
 * @param {object[]} prevRows   Tabulado de la quincena ANTERIOR (additionalFiles[0])
 * @param {object[]} _tabRows   sin uso: este control no lleva Tabulado pivote
 * @param {object}   mapping    + `tab_actRows`, `variacRows`, `popVariacionesConfig`
 */
export function runPopVariaciones(prevRows, _tabRows, mapping) {
  const cfg  = { ...DEFAULT_POP_VARIACIONES_CONFIG, ...(mapping.popVariacionesConfig || {}) };
  const code = String(cfg.valorHoraCode ?? '').trim();
  const actRows    = mapping.tab_actRows || [];
  const variacRows = mapping.variacRows  || [];

  if (!prevRows?.length) return { error: 'Falta el Tabulado de la quincena anterior.' };
  if (!actRows.length)   return { error: 'Falta el Tabulado de la quincena actual.' };
  if (!code) {
    return { error: 'No está definido el código del concepto de horas normales. Completalo en '
      + '«Concepto del valor hora» (Paso 2): sin ese código no se puede derivar el valor hora de ningún legajo.' };
  }

  const keyCant = `cant_${code}`;
  const keyImp  = `imp_${code}`;
  // Que el concepto no esté en el archivo no se completa con 0,00: sin él no hay
  // valor hora que derivar y el reporte no existe.
  const faltaEn = [];
  if (!tieneConcepto(prevRows, keyCant)) faltaEn.push('la quincena anterior');
  if (!tieneConcepto(actRows,  keyCant)) faltaEn.push('la quincena actual');
  if (faltaEn.length) {
    return { error: `El concepto ${code} (horas normales) no aparece en el Tabulado de ${faltaEn.join(' ni en ')}. `
      + 'Revisá que el código sea el correcto en «Concepto del valor hora» (Paso 2), o que los archivos sean los del período que querés comparar.' };
  }

  // Los DOS lados con la misma clave de legajo, resuelta una vez por corrida
  // (D-038): con criterios distintos por lado, el control informa faltantes que
  // no faltan.
  const keyFn = makeLegajoKey(mapping.legajoKeyMode);
  const A = indexQuincena(prevRows, { keyFn, keyCant, keyImp });
  const B = indexQuincena(actRows,  { keyFn, keyCant, keyImp });

  // Alta y Baja salen de las FECHAS de ingreso y egreso del Tabulado, no de que
  // el legajo aparezca en un archivo y no en el otro (decisión de Willy,
  // 2026-08-14). Verificado con los archivos reales: un legajo que liquidó sólo
  // en la 1ª quincena no tiene fecha de egreso —no se fue, no liquidó horas— y
  // marcarlo Baja por ausencia le avisa a HR de una baja que no existió. Los que
  // aparecen en una sola quincena salen listados aparte, sin llamarlos ni una
  // cosa ni la otra.
  const rango = quincenaRango(B.periodoKey);

  const legajos = [...new Set([...A.emps.keys(), ...B.emps.keys()])];
  const rows = legajos.map((legajo) => {
    const a = A.emps.get(legajo) || null;
    const b = B.emps.get(legajo) || null;
    const ficha = b || a;                       // la ficha de la quincena actual manda

    const vhAnterior = valorHora(a);
    const vhActual   = valorHora(b);

    let mod = SIN_DATO, dif = null, pct = null, pctSinBase = false;
    if (vhAnterior !== null && vhActual !== null) {
      const bruto = vhActual - vhAnterior;
      mod = Math.abs(bruto) > TOL_MOD ? 'S' : 'N';
      // Dentro de tolerancia la variación ES cero: mostrar 0,004 como variación
      // contradice el MOD = N de la misma fila.
      dif = mod === 'S' ? bruto : 0;
      if (vhAnterior !== 0)   pct = (dif / vhAnterior) * 100;
      else if (dif === 0)     pct = 0;
      else                    pctSinBase = true;  // sin base no hay porcentaje: no es 100%
    }

    return {
      legajo,
      legajoNum: Number(legajo) || 0,
      nombre:    (b?.nombre || a?.nombre) || null,
      vhAnterior,
      vhActual,
      mod,
      dif,
      pct,
      pctSinBase,
      pctLabel:  pctSinBase ? 's/base' : (pct === null ? SIN_DATO : `${fmtNum(pct)}%`),
      modCbu:    flagCbu(a, b),
      alta:      flagAlta(ficha, rango),
      baja:      flagBaja(ficha, rango),
      // El neto que se informa es el de la quincena ACTUAL, y no se compara
      // contra nada: es el dato que HR necesita al lado de la variación.
      neto:      b ? b.neto : null,
      ...(a?.horasIlegibles || b?.horasIlegibles ? { horasIlegibles: true } : {}),
      ...(b?.netoIlegible ? { netoIlegible: true } : {}),
      soloEn:    (a && b) ? null : (b ? 'actual' : 'anterior'),
      liquidaciones: (b?.liquidaciones ?? 0) + (a?.liquidaciones ?? 0),
    };
  }).sort((x, y) => x.legajoNum - y.legajoNum || x.legajo.localeCompare(y.legajo));

  const control = variacRows.length ? controlarContraAxton(rows, variacRows, keyFn) : null;

  return {
    conceptCode: code,
    periodos: { anterior: etiquetaPeriodo(A), actual: etiquetaPeriodo(B) },
    // Para el sufijo del nombre de archivo: el período de la quincena actual.
    period: B.periodoKey ? `${B.periodoKey.anio}-${String(B.periodoKey.mes).padStart(2, '0')}` : (mapping.period || ''),
    quincenaActual: B.periodoKey?.q ?? null,
    rows,
    checks: coherencia(A, B, code),
    // Dos cosas distintas, y por eso van separadas: `observaciones` es una por
    // LEGAJO (la pantalla las agrupa por texto y las lista al abrir), y `notas`
    // son del reporte entero. Mezclarlas hacía que un aviso general se mostrara
    // como "1 legajo", que es falso.
    observaciones: observacionesPorLegajo(rows, A, B),
    notas:         notasDelReporte(rows, rango, code),
    control,
    summary: {
      total:         rows.length,
      conVariacion:  rows.filter(r => r.mod === 'S').length,
      sinVariacion:  rows.filter(r => r.mod === 'N').length,
      sinValorHora:  rows.filter(r => r.vhAnterior === null || r.vhActual === null).length,
      soloAnterior:  rows.filter(r => r.soloEn === 'anterior').length,
      soloActual:    rows.filter(r => r.soloEn === 'actual').length,
      altas:         rows.filter(r => r.alta === 'S').length,
      bajas:         rows.filter(r => r.baja === 'S').length,
      cambiosCbu:    rows.filter(r => r.modCbu === 'S').length,
      comparados:    control?.comparados ?? null,
      conDifAxton:   control?.difs.length ?? null,
    },
  };
}

/**
 * Un Tabulado de Axton, consolidado por legajo.
 *
 * **Consolida los dos lados del cruce** (D-042): el Tabulado trae una fila por
 * LIQUIDACIÓN, no por empleado, así que un legajo con dos pagas en la misma
 * quincena aparece dos veces. La cantidad de horas, el importe y el neto se
 * SUMAN entre sus liquidaciones; la ficha (nombre, CBU, fechas) sale de la
 * última. Si se pisara en vez de sumar, el valor hora de todo empleado con doble
 * paga saldría calculado sobre una sola de ellas.
 */
function indexQuincena(rows, { keyFn, keyCant, keyImp }) {
  const emps = new Map();
  const repetidos = [];

  for (const [legajo, group] of groupRowsByLegajo(rows, 'legajo', { keyFn })) {
    const ficha = lastRow(group);
    if (group.length > 1) repetidos.push(legajo);
    // Con una liquidación que no se puede leer la suma es un parcial, y el valor hora sale de otra cuenta: queda sin
    // dato (D-184). El lector deja la celda en `null` y anota la clave en `sinLeer`.
    const ilegible = key => group.some(r => r.sinLeer?.includes(key));
    const suma = key => (ilegible(key) ? null : sumColumn(group, key));
    emps.set(legajo, {
      legajo,
      nombre: ficha.apellido_nombre || null,
      // `tieneX` distingue "la columna no está en el archivo" (no se puede
      // afirmar nada) de "la celda vino vacía" (hay dato y dice que no hay).
      // El parser omite la clave cuando la columna no existe.
      cbu:         ficha.cbu || null,      tieneCbu:     'cbu'     in ficha,
      ingreso:     ficha.ingreso || null,  tieneIngreso: 'ingreso' in ficha,
      egreso:      ficha.egreso  || null,  tieneEgreso:  'egreso'  in ficha,
      liquidaciones: group.length,
      cant: suma(keyCant),
      imp:  suma(keyImp),
      // El Neto viene en un par Cant/Imp como cualquier concepto, y el importe
      // es el de `Imp`: verificado contra los archivos reales (cierra como
      // Bruto − Retenciones + Exento en los 202 legajos y coincide con el Neto
      // del reporte de Axton). El `Cant` del par es Axton sumando la columna de
      // cantidades, que para el Neto no significa nada.
      neto: suma('neto_imp'),
      horasIlegibles: ilegible(keyCant) || ilegible(keyImp),
      netoIlegible:   ilegible('neto_imp'),
    });
  }

  const totalRow = rows.find(r => r.esTotalGeneral) || null;
  const sumaLegible = key => rows.filter(r => !r.esTotalGeneral).reduce((s, r) => s + (r[key] ?? 0), 0);
  const periodo = rows.find(r => !r.esTotalGeneral && r.liquidacion)?.liquidacion || null;

  return {
    emps,
    repetidos,
    periodo,
    periodoKey: leerQuincena(periodo),
    // Suma calculada vs. la que informa el archivo — para el chequeo de coherencia.
    sumaCant:  sumaLegible(keyCant),
    sumaImp:   sumaLegible(keyImp),
    totalCant: totalRow ? totalRow[keyCant] ?? null : null,
    totalImp:  totalRow ? totalRow[keyImp]  ?? null : null,
    tieneTotalGeneral: !!totalRow,
  };
}

/** `Imp ÷ Cant` del concepto de horas, o `null` si no hay con qué dividir. */
function valorHora(e) {
  if (!e) return null;
  if (e.cant === null || e.imp === null) return null;  // no liquidó el concepto
  if (e.cant === 0) return null;                       // sin horas no hay valor hora
  return e.imp / e.cant;
}

/** CBU de la quincena anterior contra el de la actual. */
function flagCbu(a, b) {
  if (!a || !b) return SIN_DATO;                       // no hay dos CBU que comparar
  if (!a.tieneCbu || !b.tieneCbu) return SIN_DATO;     // el archivo no trae la columna
  if (!a.cbu || !b.cbu) return SIN_DATO;               // falta el CBU de un lado
  return a.cbu === b.cbu ? 'N' : 'S';
}

/**
 * Alta = la fecha de ingreso cae dentro de la quincena actual.
 *
 * La celda vacía sale `'—'` y no `'N'`: todo empleado tiene fecha de ingreso, así
 * que una vacía es un dato que falta, no un "no ingresó".
 */
function flagAlta(ficha, rango) {
  if (!rango || !ficha || !ficha.tieneIngreso || !ficha.ingreso) return SIN_DATO;
  return enRango(ficha.ingreso, rango) ? 'S' : 'N';
}

/**
 * Baja = la fecha de egreso cae dentro de la quincena actual.
 *
 * Acá la celda vacía SÍ decide: en el Tabulado de Axton un empleado activo no
 * tiene fecha de egreso, así que vacío es "no se fue" → `'N'`. Lo que no decide
 * nada es que la columna no esté en el archivo → `'—'` y sale como aviso.
 */
function flagBaja(ficha, rango) {
  if (!rango || !ficha || !ficha.tieneEgreso) return SIN_DATO;
  if (!ficha.egreso) return 'N';
  return enRango(ficha.egreso, rango) ? 'S' : 'N';
}

const enRango = (iso, { desde, hasta }) => iso >= desde && iso <= hasta;

/**
 * La quincena como rango de fechas: la 1ª va del 1 al 15, la 2ª del 16 al último
 * día del mes. Devuelve `null` si no se pudo leer el período del archivo — sin
 * rango, Alta y Baja salen en `'—'` en vez de calcularse contra un mes inventado.
 */
function quincenaRango(periodoKey) {
  if (!periodoKey) return null;
  const { q, mes, anio } = periodoKey;
  const mm = String(mes).padStart(2, '0');
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return q === 1
    ? { desde: `${anio}-${mm}-01`, hasta: `${anio}-${mm}-15` }
    : { desde: `${anio}-${mm}-16`, hasta: `${anio}-${mm}-${String(ultimoDia).padStart(2, '0')}` };
}

/**
 * La quincena y el período, del texto de la columna `liquidacion` del propio
 * archivo — nunca del selector de período de la app, que es del mes y no sabe de
 * quincenas. Ej.: `"2da Quincena c/ sobregiro Julio 2026 (2da Quincena 07-2026) - (v)"`.
 */
function leerQuincena(texto) {
  if (!texto) return null;
  const m = String(texto).match(/\((\d)\s*(?:era|er|ra|da|do|ª)?\s*Quincena\s+(\d{1,2})-(\d{4})\)/i);
  if (!m) return null;
  return { q: Number(m[1]), mes: Number(m[2]), anio: Number(m[3]) };
}

function etiquetaPeriodo(lado) {
  const k = lado.periodoKey;
  return {
    texto: lado.periodo,
    corta: k ? `${k.q}ª quinc. ${String(k.mes).padStart(2, '0')}/${k.anio}` : null,
  };
}

const tieneConcepto = (rows, key) => rows.length > 0 && Object.prototype.hasOwnProperty.call(rows[0], key);

// ── Chequeos de coherencia y avisos ───────────────────────────────────────────

/** Lo que se verifica siempre: que las sumas cierren y que los períodos tengan sentido. */
function coherencia(A, B, code) {
  const items = [];
  for (const [nombre, lado] of [['anterior', A], ['actual', B]]) {
    if (!lado.tieneTotalGeneral) {
      items.push({ label: `TOTAL GENERAL (${nombre})`, ok: false,
        detail: 'no está en el archivo: no se pueden validar las sumas' });
      continue;
    }
    const okImp  = lado.totalImp  === null || Math.abs(lado.sumaImp  - lado.totalImp)  <= TOL_TOTAL;
    const okCant = lado.totalCant === null || Math.abs(lado.sumaCant - lado.totalCant) <= TOL_TOTAL;
    items.push({
      label: `Concepto ${code} cierra contra el archivo (${nombre})`,
      ok: okImp && okCant,
      detail: okImp && okCant
        ? `${fmtNum(lado.sumaCant)} hs · ${fmtNum(lado.sumaImp)}`
        : `calculado ${fmtNum(lado.sumaCant)} hs / ${fmtNum(lado.sumaImp)} vs archivo `
          + `${fmtNum(lado.totalCant)} hs / ${fmtNum(lado.totalImp)}`,
    });
  }

  const ka = A.periodoKey, kb = B.periodoKey;
  if (!ka || !kb) {
    items.push({ label: 'Períodos leídos del archivo', ok: false,
      detail: 'no pude leer la quincena de ' + (!ka && !kb ? 'ninguno de los dos Tabulados' : (!ka ? 'la quincena anterior' : 'la quincena actual')) });
  } else {
    const na = ka.anio * 100 + ka.mes, nb = kb.anio * 100 + kb.mes;
    const invertido = na > nb || (na === nb && ka.q > kb.q);
    const misma     = na === nb && ka.q === kb.q;
    items.push({
      label: 'Orden de los dos Tabulados',
      ok: !invertido && !misma,
      detail: misma ? 'los dos archivos son de la misma quincena'
        : invertido ? 'el archivo de "anterior" es posterior al de "actual"'
        : `${ka.q}ª ${String(ka.mes).padStart(2, '0')}/${ka.anio} → ${kb.q}ª ${String(kb.mes).padStart(2, '0')}/${kb.anio}`,
    });
  }
  return items;
}

/**
 * Las observaciones de calidad del dato, **una por legajo**: la pantalla las
 * agrupa por texto y muestra cuántos legajos y cuáles. Avisan, no traban (D-036).
 */
function observacionesPorLegajo(rows, A, B) {
  const items = [];
  const quien = r => ({ who: `Legajo ${r.legajo}`, sub: r.nombre || undefined });

  for (const r of rows) {
    if (r.horasIlegibles) {
      items.push({ ...quien(r), what: 'Sin valor hora: en el Tabulado hay un valor que no se puede leer',
        why: `las horas o el importe no son un número. Sale "${SIN_DATO}". Corregilo en el archivo y volvé a ejecutar` });
    } else if (r.vhAnterior === null || r.vhActual === null) {
      items.push({ ...quien(r),
        what: 'Sin valor hora derivable en alguna de las dos quincenas',
        why: 'no liquidó el concepto de horas o liquidó 0 horas (licencia, alta o baja a mitad de quincena). '
          + `Sale "${SIN_DATO}", nunca 0,00: Axton muestra ahí el valor hora de la ficha del empleado, que el Tabulado no trae` });
    }
    if (r.netoIlegible) {
      items.push({ ...quien(r), what: 'Sin neto: el del Tabulado no se puede leer',
        why: `Sale "${SIN_DATO}". Corregilo en el archivo y volvé a ejecutar` });
    }
    if (r.soloEn === 'anterior') {
      items.push({ ...quien(r), what: 'Liquidó sólo en la quincena anterior',
        why: 'no se marca como baja — Alta y Baja salen de las fechas de ingreso y egreso, no de la presencia en un archivo' });
    }
    if (r.soloEn === 'actual') {
      items.push({ ...quien(r), what: 'Liquidó sólo en la quincena actual',
        why: 'no se marca como alta — Alta y Baja salen de las fechas de ingreso y egreso' });
    }
    if (r.modCbu === SIN_DATO && r.soloEn === null) {
      items.push({ ...quien(r), what: 'Sin CBU en alguna de las dos quincenas',
        why: `su MOD CBU sale "${SIN_DATO}" y no "N"` });
    }
    if (r.alta === SIN_DATO && r.soloEn === null) {
      items.push({ ...quien(r), what: 'Sin fecha de ingreso en el Tabulado',
        why: `su Alta sale "${SIN_DATO}"` });
    }
  }

  for (const [nombre, lado] of [['anterior', A], ['actual', B]]) {
    for (const legajo of lado.repetidos) {
      items.push({ who: `Legajo ${legajo}`,
        what: `Más de una liquidación en la quincena ${nombre}`,
        why: 'las horas, el importe y el neto se suman entre sus liquidaciones; la ficha sale de la última' });
    }
  }
  return items;
}

/** Lo que vale para el reporte entero, no para un legajo. Texto plano. */
function notasDelReporte(rows, rango, code) {
  const notas = [];
  if (!rango) {
    notas.push(`Alta y Baja salen en "${SIN_DATO}": no se pudo leer la quincena del Tabulado actual, así que no hay rango de fechas contra el cual evaluarlas.`);
  }
  if (rows.some(r => r.baja === SIN_DATO)) {
    notas.push(`El Tabulado no trae la columna de Egreso: la Baja sale en "${SIN_DATO}" en vez de "N", porque sin esa columna no se puede afirmar que nadie se fue.`);
  }
  notas.push(`El valor hora se deriva del concepto ${code} (importe ÷ cantidad de horas), y el reporte cubre sólo al personal que lo liquida: los mensualizados no entran.`);
  notas.push('Puesto y MOD Puesto no se generan ni se controlan: el código de puesto no viene en ninguna columna del Tabulado, sale de otro módulo de Axton.');
  return notas;
}

// ── El control contra el reporte de variaciones de Axton ──────────────────────

/**
 * Campo a campo, sólo para los legajos que están en los dos lados. Puesto y MOD
 * Puesto quedan afuera: no se generan, así que no hay contra qué compararlos.
 *
 * En quien liquidó en una sola quincena, su único valor hora va contra el «actual» de Axton, que lo escribe ahí sea de
 * la quincena que sea. El otro valor hora, el MOD y la Baja no se comparan: Axton los deja sin dato (D-185).
 */
function controlarContraAxton(rows, variacRows, keyFn) {
  const gen = new Map(rows.map(r => [r.legajo, r]));
  const ax  = new Map();
  for (const r of variacRows) {
    const k = keyFn(r.legajo);
    if (k) ax.set(k, r);
  }

  const difs = [];
  const sinLeer = [];   // sin diferencias a la vista, pero con un importe que no se pudo leer: tampoco coincide
  const unaQuincena = [];   // ídem: liquidó en una sola quincena y no se comparó entero
  let comparados = 0;
  for (const [legajo, axRow] of ax) {
    const g = gen.get(legajo);
    if (!g) continue;
    comparados++;
    const campos = [];
    const enLasDos = g.soloEn === null;
    if (!enLasDos) cmpNum(campos, 'VH actual', axRow.vh_actual, g.vhActual ?? g.vhAnterior, TOL_CTRL_VH);
    else {
      cmpNum(campos,  'VH anterior', axRow.vh_anterior, g.vhAnterior, TOL_CTRL_VH);
      cmpNum(campos,  'VH actual',   axRow.vh_actual,   g.vhActual,   TOL_CTRL_VH);
      cmpFlag(campos, 'MOD',         axRow.mod,         g.mod);
    }
    cmpFlag(campos, 'MOD CBU',     axRow.mod_cbu,     g.modCbu);
    cmpFlag(campos, 'Alta',        axRow.alta,        g.alta);
    if (enLasDos) cmpFlag(campos, 'Baja', axRow.baja, g.baja);
    // `undefined` es que el reporte vino sin la columna Neto; `null`, que la trae y está vacía.
    if (axRow.neto !== undefined) cmpNum(campos, 'Neto', axRow.neto, g.neto, TOL_CTRL_NETO);
    if (campos.length) difs.push({ legajo, nombre: g.nombre, campos });
    else if (g.horasIlegibles || g.netoIlegible) sinLeer.push(legajo);
    else if (!enLasDos) unaQuincena.push(legajo);
  }

  const numerico = (a, b) => (Number(a) || 0) - (Number(b) || 0);
  return {
    comparados,
    ...(variacRows.length && variacRows.every(r => r.neto === undefined) ? { sinNeto: true } : {}),
    coinciden:   comparados - difs.length - sinLeer.length - unaQuincena.length,
    difs,
    ...(sinLeer.length ? { sinLeer } : {}),
    ...(unaQuincena.length ? { unaQuincena: unaQuincena.sort(numerico) } : {}),
    soloAxton:   [...ax.keys()].filter(k => !gen.has(k)).sort(numerico),
    soloGenerado: [...gen.keys()].filter(k => !ax.has(k)).sort(numerico),
  };
}

/**
 * Compara dos importes con tolerancia. Que uno tenga dato y el otro no ES una
 * diferencia y se informa como tal ("0,00 vs —"): Axton completa con cero donde
 * el Tabulado no trae valor, y taparlo es exactamente el default silencioso que
 * el proyecto no admite.
 */
function cmpNum(out, campo, axVal, genVal, tol) {
  const axNulo = axVal === null || axVal === undefined;
  const gNulo  = genVal === null || genVal === undefined;
  if (axNulo && gNulo) return;
  if (axNulo !== gNulo || Math.abs(axVal - genVal) > tol) {
    out.push({ campo, axton: axNulo ? SIN_DATO : fmtNum(axVal), generado: gNulo ? SIN_DATO : fmtNum(genVal) });
  }
}

/** Los S/N. El `-` de Axton llega como `null` del parser y se lee como `'—'`. */
function cmpFlag(out, campo, axVal, genVal) {
  const ax = axVal === null || axVal === undefined ? SIN_DATO : String(axVal);
  if (ax !== String(genVal)) out.push({ campo, axton: ax, generado: String(genVal) });
}

/** Los que están en los dos lados y no se compararon enteros. Una corrida vieja no trae estas listas. */
const incompletos = c => [...(c.sinLeer ?? []), ...(c.unaQuincena ?? [])];

/** Cuántos quedaron sin comparar: los que están en un solo archivo y los que no se compararon enteros. */
const cuantosSueltos = c => c.soloAxton.length + c.soloGenerado.length + incompletos(c).length;

/** Por qué quedaron sin comparar, y cuántos de cada motivo. */
function motivosSueltos({ soloAxton, soloGenerado, sinLeer = [], unaQuincena = [] }) {
  return [
    soloGenerado.length ? `${soloGenerado.length} ${soloGenerado.length === 1 ? 'no está' : 'no están'} en el reporte de Axton` : '',
    soloAxton.length ? `${soloAxton.length} sólo en el reporte de Axton` : '',
    sinLeer.length ? `${sinLeer.length} con un importe que no se puede leer` : '',
    unaQuincena.length ? `${unaQuincena.length} ${unaQuincena.length === 1 ? 'liquidó' : 'liquidaron'} en una sola quincena` : '',
  ].filter(Boolean).join(', ');
}

/**
 * Los legajos que quedaron sin comparar, dicho para el analista. Los que están en un solo archivo **no cuentan
 * como diferencia**: Axton deja legajos afuera de su reporte por motivos que
 * todavía no se conocen (§8 de la spec). Quedan sin comparar, y con eso no hay verde.
 */
function textoSueltos(c) {
  const n = cuantosSueltos(c);
  return n === 0 ? '' : `${n} sin comparar (${motivosSueltos(c)})`;
}

const NINGUNO_COINCIDE = 'Ningún legajo del reporte de Axton está en los Tabulados. '
  + 'Revisá si es el reporte de este cliente y de esta quincena.';

// ── Resumen para la tarjeta colapsada ─────────────────────────────────────────

export function summarizePopVariaciones(results) {
  if (results?.error) {
    return {
      status: 'error', sinControlar: true, headline: results.error, insights: [],
      unit: null, unitsTotal: null, unitsWithDiff: null, diffTotalAmount: null, worstCase: null, contextNote: null,
    };
  }

  const s = results.summary;
  const periodos = `${results.periodos.anterior.corta || 'quincena anterior'} → ${results.periodos.actual.corta || 'quincena actual'}`;

  const ilegibles = results.rows.filter(r => r.horasIlegibles || r.netoIlegible).length;
  const avisoIlegibles = ilegibles === 0 ? ''
    : ` · ${ilegibles} con un dato vacío porque el del Tabulado no se puede leer`;

  // Sin el reporte de Axton no se comparó nada: el control generó un archivo, y
  // eso es `'info'` con la unidad en `null` — el semáforo no tiene qué contar
  // (mismo criterio que las variantes "Generar Reporte", ver `summarizeNrReporte`).
  if (!results.control) {
    return {
      status: 'info',
      headline: `${s.total} legajos · ${s.conVariacion} con variación de valor hora · ${periodos}${avisoIlegibles}`,
      insights: [
        ...(ilegibles > 0 ? [{ type: 'warning', label: 'legajos con un importe que no se puede leer', value: ilegibles }] : []),
        { type: 'info', label: 'legajos con variación de valor hora', value: s.conVariacion },
      ],
      unit: null, unitsTotal: null, unitsWithDiff: null, diffTotalAmount: null, worstCase: null,
      contextNote: 'reporte generado — subí el reporte de Axton para controlarlo',
      // Sin el reporte de Axton no hay nada que cruzar (mismo criterio que
      // brutos_reporte/gs_pers_reporte/nr_reporte, D-077/D-078): el tablero no
      // tiene semáforo del que colgar ningún bloque.
      resumen: null,
    };
  }

  const c = results.control;
  const sueltos = cuantosSueltos(c);
  const faltaMirar = textoSueltos(c);
  return {
    status: (c.difs.length > 0 || sueltos > 0) ? 'warning' : 'success',
    headline: c.comparados === 0 ? NINGUNO_COINCIDE
      : `${c.comparados} ${c.comparados === 1 ? 'legajo comparado' : 'legajos comparados'} contra el reporte de Axton · `
        + `${c.coinciden} ${c.coinciden === 1 ? 'coincide' : 'coinciden'} · ${faltaMirar ? `${faltaMirar} · ` : ''}${periodos}.`,
    insights: [
      { type: c.difs.length > 0 ? 'warning' : 'success',
        label: 'legajos con alguna diferencia contra el reporte de Axton',
        value: c.difs.length },
      ...(sueltos > 0 ? [{ type: 'warning', label: incompletos(c).length ? 'sin comparar' : 'sin comparar: están en un solo archivo', value: sueltos }] : []),
    ],
    unit: 'legajo',
    unitsTotal:    c.comparados,
    unitsWithDiff: c.difs.length,
    unitsUncompared: sueltos,
    ...coverageFlags({ compared: c.comparados, uncompared: sueltos }),
    warnText: sueltos > 0 ? `${sueltos} sin comparar` : c.sinNeto ? 'el Neto no se comparó' : null,
    // Sin la columna Neto el control miró menos de lo que dice su nombre: no sale en verde.
    ...(c.sinNeto ? { semaforoFloor: 'warn' } : {}),
    // No hay una diferencia en pesos que sumar: lo que difiere son valores hora,
    // netos y marcas S/N, que no se totalizan entre sí.
    diffTotalAmount: null,
    worstCase: null,
    contextNote: sueltos > 0
      ? faltaMirar
      : `concepto ${results.conceptCode} · ${c.sinNeto ? 'Puesto y Neto no se controlan' : 'Puesto no se controla'}`,
    resumen: resumenDelControl(c),
  };
}

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// Lo que este control mide contra Axton no es una diferencia de plata: son
// campos de distinta naturaleza (valor hora, MOD, MOD CBU, Alta, Baja, Neto) y
// no hay un solo número con signo que diga "de qué lado está" un legajo sin
// inventar un criterio que nadie pidió. Y el valor hora, aunque fuera uno de
// los campos, no se puede sumar entre legajos (D-081: "no da un número que
// signifique algo"). Por eso el puente es de CONTEOS —comparados, con alguna
// diferencia, coinciden—, fiel a lo que este control realmente hizo, y
// diffSigned/diffBuckets/byGroup/byCause/topUnits quedan `notApplicable`: no
// se aproximan con un signo inventado.
//
// PENDIENTE DE WILLY: si prefiere en cambio un puente sobre la variación de
// NETO entre las dos quincenas (un número real, pero que mediría algo
// DISTINTO del chequeo contra Axton que pinta el semáforo) — a confirmar en
// pantalla, spec §7.

function bridgeDeConteos(c) {
  if (!c || c.comparados === 0) return null;
  const sueltos = cuantosSueltos(c);
  return {
    kind: 'counts',
    steps: [
      { label: 'Legajos comparados',    amount: c.comparados,   tone: 'ink' },
      { label: 'Con alguna diferencia', amount: c.difs.length,  tone: 'error',
        note: 'contra el reporte de variaciones de Axton' },
      { label: 'Coinciden',             amount: c.coinciden,    tone: 'accent' },
      ...(sueltos > 0 ? [{ label: 'Sin comparar', amount: sueltos, tone: 'warn', note: motivosSueltos(c) }] : []),
    ],
  };
}

function resumenDelControl(c) {
  const rows = c.difs;

  return resumenStats({
    unit: 'legajo',
    rows,
    allRows: rows,
    key: (d) => d.legajo,
    unitLabel: (d) => d.nombre,
    bridge: bridgeDeConteos(c),
    notApplicable: ['signed', 'buckets', 'group', 'cause', 'top'],
  });
}

// ── Pantalla de resultados ────────────────────────────────────────────────────

export function renderPopVariacionesResults(results, container) {
  if (results?.error) {
    container.innerHTML = `<div class="alert alert--danger" style="margin:0;">❌ ${esc(results.error)}</div>`;
    return;
  }
  if (results.rows.length === 0) {
    container.innerHTML = `<p class="text-muted" style="padding:var(--sp-4);">Acá vas a ver el resultado de este control. Esta corrida no trajo ninguna fila para comparar: revisá los archivos y volvé a ejecutarlo.</p>`;
    return;
  }

  container.innerHTML = '';
  renderResumenDetalle(container, {
    controlId: 'pop_variaciones',
    conDiferencias: (results.control?.difs?.length ?? 0) > 0,
    resumen(panel) { renderResumen(panel, results); },
    planilla(panel) { renderPlanilla(panel, results); },
  });
}

function renderResumen(panel, results) {
  const s = results.summary;
  const c = results.control;
  const ilegibles = results.rows.filter(r => r.horasIlegibles || r.netoIlegible).length;
  const periodos = `${esc(results.periodos.anterior.corta || 'quincena anterior')} → ${esc(results.periodos.actual.corta || 'quincena actual')}`;

  if (!c) {
    renderVerdict(panel, {
      tone: 'info',
      title: `Reporte de variaciones generado — ${s.total} legajos.`,
      body: `Comparando <strong>${periodos}</strong>. ${s.conVariacion} legajo${s.conVariacion === 1 ? '' : 's'} `
        + `con variación de valor hora. `
        + (ilegibles > 0 ? `<strong>${ilegibles} con un dato vacío porque el del Tabulado no se puede leer</strong>: `
          + `está${ilegibles === 1 ? '' : 'n'} abajo, en las observaciones. ` : '') + `Para controlarlo, cargá el reporte de variaciones que exporta Axton `
        + `en el Paso 2 y volvé a ejecutar.`,
    });
  } else {
    const faltaMirar = textoSueltos(c);
    const tone = c.difs.length === 0 && !faltaMirar && !c.sinNeto && c.comparados > 0 ? 'ok' : 'warn';
    const comparados = incompletos(c).length ? `${c.coinciden} de ${c.comparados} legajos coinciden`
      : c.comparados === 1 ? 'El legajo comparado coincide' : `Los ${c.comparados} legajos comparados coinciden`;
    renderVerdict(panel, {
      tone,
      title: c.comparados === 0
        ? 'No se pudo controlar: ningún legajo coincide con el reporte de Axton.'
        : c.difs.length > 0
          ? `${c.difs.length} de ${c.comparados} legajos difieren contra el reporte de Axton.`
          : faltaMirar
            ? `${comparados}, pero quedaron legajos sin comparar.`
            : `Los ${c.comparados} legajos del reporte de Axton coinciden con lo generado.`,
      body: (c.comparados === 0 ? 'Revisá si es el reporte de este cliente y de esta quincena. ' : '')
        + (faltaMirar ? `<strong>${esc(faltaMirar)}</strong>: están listados abajo, en las observaciones. ` : '')
        + `Comparando <strong>${periodos}</strong>. Se controlan valor hora de las dos quincenas, MOD, MOD CBU, `
        + `${c.sinNeto ? 'Alta y Baja. <strong>El Neto no se controla</strong>: el reporte de Axton no trae la columna; bajalo con el Neto y volvé a ejecutar.' : 'Alta, Baja y Neto.'} `
        + `<strong>Puesto y MOD Puesto no se controlan</strong>: no vienen en el Tabulado.`,
    });
  }

  renderTiles(panel, [
    { label: 'Legajos en el reporte', value: s.total,
      sub: s.soloAnterior + s.soloActual > 0 ? `${s.soloAnterior + s.soloActual} en una sola quincena` : 'en las dos quincenas' },
    { label: 'Con variación de valor hora', value: s.conVariacion, tone: s.conVariacion > 0 ? 'warn' : 'ok' },
    { label: 'Sin variación', value: s.sinVariacion, tone: 'ok' },
    { label: 'Sin valor hora', value: s.sinValorHora, tone: s.sinValorHora > 0 ? 'warn' : 'ok',
      sub: 'sale «—», no 0,00' },
    { label: 'Altas / Bajas', value: `${s.altas} / ${s.bajas}`, sub: 'por fecha de ingreso y egreso' },
    { label: 'Cambios de CBU', value: s.cambiosCbu, tone: s.cambiosCbu > 0 ? 'warn' : 'ok' },
  ]);

  renderChecks(panel, { heading: 'Chequeos de coherencia', items: results.checks });

  if (c && c.difs.length > 0) {
    const top = c.difs.slice(0, 12);
    renderIssues(panel, {
      heading: `Diferencias contra el reporte de Axton · ${top.length} de ${c.difs.length}`,
      items: top.flatMap(d => d.campos.map(campo => ({
        sev: d.campos.length > 1 ? 'hi' : 'lo',
        who: `Legajo ${d.legajo}`,
        sub: d.nombre || undefined,
        what: `${campo.campo}: Axton ${campo.axton} · generado ${campo.generado}`,
        why: 'Axton − generado.',
      }))),
    });
  }

  // UNA sola llamada: cada `renderMinorObservations` pinta su propio título, y
  // dos seguidas mostraban "Observaciones menores" dos veces.
  renderMinorObservations(panel, [
    ...results.observaciones,
    ...(c?.soloAxton || []).map(l => ({ who: `Legajo ${l}`,
      what: 'Está en el reporte de Axton y no en los Tabulados',
      why: 'no se pudo comparar' })),
    ...(c?.soloGenerado || []).map(l => ({ who: `Legajo ${l}`,
      what: 'Está en los Tabulados y no en el reporte de Axton',
      why: 'si es una exclusión intencional de Axton, confirmá el criterio con el analista' })),
    ...(c?.unaQuincena || []).map(l => ({ who: `Legajo ${l}`,
      what: 'Sin comparar contra Axton: liquidó en una sola de las dos quincenas',
      why: 'Axton muestra su único valor hora como «actual», sea de la quincena que sea. No se comparan el valor hora de la otra, el MOD ni la Baja. '
        + (c.sinNeto ? 'Ese valor hora, el CBU y el Alta coinciden; el Neto no se comparó' : 'Ese valor hora, el CBU, el Alta y el Neto coinciden') })),
  ]);

  // Las notas del reporte entero no son observaciones "de N legajos": van como
  // pie de la pantalla, no como una lista que se pueda abrir por legajo.
  const notas = document.createElement('ul');
  notas.className = 'text-muted';
  notas.style.cssText = 'font-size:var(--text-sm);margin:var(--sp-3) 0 0;padding-left:var(--sp-4);display:grid;gap:var(--sp-1);';
  notas.innerHTML = results.notas.map(n => `<li>${esc(n)}</li>`).join('');
  panel.appendChild(notas);
}

// ── Solapa Planilla ───────────────────────────────────────────────────────────
//
// El reporte entero en una sola tabla, en cuatro bandas que se leen de izquierda
// a derecha: el valor hora de las dos quincenas y cómo se movió · las marcas del
// período · el neto · y, si se cargó el reporte de Axton, el cuadre contra él.
//
// El escalón/histograma de este control vive en el Resumen y ahí se queda: acá
// el eje es el legajo, no el tiempo.

/** Las columnas del reporte, para el CSV y para copiar: el entregable completo. */
const COLS_DETALLE = [
  { key: 'legajo',     label: 'Legajo',            tipo: 'txt' },
  { key: 'nombre',     label: 'Apellido y Nombre', tipo: 'txt' },
  { key: 'vhAnterior', label: 'VH anterior',       tipo: 'num' },
  { key: 'vhActual',   label: 'VH actual',         tipo: 'num' },
  { key: 'mod',        label: 'MOD',               tipo: 'flag' },
  { key: 'dif',        label: 'Variación $',       tipo: 'signo' },
  { key: 'pctLabel',   label: 'Variación %',       tipo: 'pct' },
  { key: 'modCbu',     label: 'MOD CBU',           tipo: 'flag' },
  { key: 'alta',       label: 'Alta',              tipo: 'flag' },
  { key: 'baja',       label: 'Baja',              tipo: 'flag' },
  { key: 'neto',       label: 'Neto',              tipo: 'num' },
];

/**
 * En qué estado cerró cada legajo. Lo que este control **controla** es el cuadre
 * contra el reporte de variaciones de Axton: sin ese archivo no se comparó nada
 * y todos los legajos salen en "Sin comparar" — que es la verdad, y nunca se lee
 * como aprobado (D-073). La variación de valor hora no es un estado: es lo que
 * el reporte informa, y va en "Marcas ▾".
 */
export function estadoDePop(r, { control, conDifAxton, soloGenerado }) {
  if (!control) return 'sinComparar';
  if (soloGenerado.has(r.legajo)) return 'sinComparar';
  return conDifAxton.has(r.legajo) ? 'conDif' : 'centavo';
}

function renderPlanilla(container, results) {
  const { rows, control } = results;

  const conDifAxton  = new Set((control?.difs || []).map(d => d.legajo));
  const soloGenerado = new Set([...(control?.soloGenerado || []), ...(control ? incompletos(control) : [])]);   // los que no se cotejaron
  const difsPorLegajo = new Map((control?.difs || []).map(d => [d.legajo, d.campos.length]));

  const qAnterior = results.periodos.anterior.corta || 'quincena anterior';
  const qActual   = results.periodos.actual.corta   || 'quincena actual';
  const contra    = results.periodos.anterior.corta || 'la quincena anterior';   // toda variación dice contra qué es (D-226)

  const columns = [
    { key: 'legajo', label: 'Legajo',            band: 'Identificación' },
    { key: 'nombre', label: 'Apellido y Nombre', band: 'Identificación' },

    // El valor hora no se totaliza: sumar el valor hora de legajos distintos no
    // da un número que signifique algo, y con los "sin dato" afuera el total de
    // las dos quincenas ni siquiera cerraría contra el de la variación. El pie
    // suma lo que ya sumaba: la variación y el neto.
    { key: 'vhAnterior', label: `VH ${qAnterior}`, sub: `${results.conceptCode}: importe ÷ horas`,
      num: true, band: 'Valor hora', total: false },
    { key: 'vhActual',   label: `VH ${qActual}`,   sub: `${results.conceptCode}: importe ÷ horas`,
      num: true, band: 'Valor hora', total: false },
    // La variación NO es una diferencia contra otra fuente: es lo que este
    // reporte informa. Va con flecha y signo (nunca sólo color) y no como badge
    // de error — el badge rojo es para lo que no cuadra, que acá es el cuadre
    // contra Axton y no el hecho de que el valor hora se haya movido.
    { key: 'dif', label: `Variación contra ${contra}`, sub: 'actual − anterior', dosRenglones: true, num: true, band: 'Valor hora',
      cell: r => (r.dif === null
        ? SIN_DATO
        : `<span class="${mvClass(r.dif, TOL_MOD)}">${mvArrow(r.dif, TOL_MOD)} ${esc(fmtSigned(r.dif))}</span>`) },
    { key: 'pctLabel', label: `Variación % contra ${contra}`, sub: 'sobre el anterior', dosRenglones: true, num: true, band: 'Valor hora',
      close: true, total: false, cell: r => esc(r.pctLabel) },

    { key: 'mod',    label: 'MOD',     sub: 'cambió el valor hora', band: 'Marcas del período',
      total: false, cell: r => flagHtml(r.mod) },
    { key: 'modCbu', label: 'MOD CBU', sub: 'cambió el CBU',        band: 'Marcas del período',
      total: false, cell: r => flagHtml(r.modCbu) },
    { key: 'alta',   label: 'Alta',    sub: 'ingresó en el rango',  band: 'Marcas del período',
      total: false, cell: r => flagHtml(r.alta) },
    { key: 'baja',   label: 'Baja',    sub: 'egresó en el rango',   band: 'Marcas del período',
      close: true, total: false, cell: r => flagHtml(r.baja) },

    { key: 'neto', label: 'Neto', sub: 'de la quincena actual', num: true, close: true, band: 'Liquidación' },

    // La columna "vs Axton" lleva CUÁNTOS campos difieren, no la lista: los
    // nombres de los campos ensanchan la planilla y quedan cortados. Cuáles son
    // está en el bloque de diferencias del Resumen, y el chip los aísla.
    ...(control ? [{ key: 'vsAxton', label: 'vs Axton', sub: 'campos que no coinciden',
      band: 'Contra el reporte de Axton', close: true, total: false,
      cell: r => celdaVsAxton(r, difsPorLegajo, control) }] : []),
  ];

  // Las tres salidas llevan SIEMPRE el reporte completo, sin importar el filtro
  // de pantalla: es el entregable que recibe HR del cliente.
  const csvHeaders = COLS_DETALLE.map(c => c.label);
  const csvRows = () => rows.map(r => COLS_DETALLE.map(c => (
    c.tipo === 'num' || c.tipo === 'signo' ? fmtNum(r[c.key]) : (r[c.key] ?? SIN_DATO)
  )));

  const sinControl = 'no se cargó el reporte de variaciones de Axton, así que no se comparó nada';
  const noAplica = control
    ? { margen: 'los campos se cotejan uno a uno contra el reporte de Axton, no contra un umbral' }
    : { margen: sinControl, conDif: sinControl, centavo: sinControl };

  renderPlanillaPanel(container, {
    rows,
    columns,
    unitLabel: 'legajos',
    estadoDe: r => estadoDePop(r, { control, conDifAxton, soloGenerado }),
    noAplica,
    marcas: [
      { value: 'var',     label: 'Con variación de valor hora',   match: r => r.mod === 'S' },
      { value: 'movs',    label: 'Altas, bajas y cambios de CBU', match: esMovimiento },
      { value: 'sindato', label: 'Sin valor hora',                match: r => r.vhAnterior === null || r.vhActual === null },
    ],
    getLabel: r => (r.nombre ? `${r.legajo} — ${r.nombre}` : `${r.legajo}`),
    searchLabel: 'Buscar legajo o nombre',
    onExport: (exportEl) => renderExportMenu(exportEl, {
      onExcel: () => exportPopVariacionesToXlsx(results),
      onCsv:   () => downloadCsv(csvHeaders, csvRows(), `${nombreArchivo(results)}.csv`),
      onCopy:  () => copyRowsToClipboard(csvHeaders, csvRows()),
    }),
    emptyText: 'Ningún legajo quedó con los filtros puestos.',
    footnote: (shown) => `Mostrando ${shown.length} de ${rows.length} legajos. «${SIN_DATO}» es sin dato, no cero. `
      + `El valor hora sale del concepto ${results.conceptCode} (importe ÷ cantidad de horas).`
      + (control ? '' : ' Sin el reporte de variaciones de Axton no hay contra qué cotejar: los legajos salen en «Sin comparar».'),
  });
}

const esMovimiento = r => r.alta === 'S' || r.baja === 'S' || r.modCbu === 'S';

/**
 * La celda "vs Axton": cuántos campos difieren, `ok` si coincide, y `—` si ese
 * legajo no está en el reporte de Axton o no se comparó entero, que no es lo
 * mismo que coincidir.
 */
function celdaVsAxton(r, difsPorLegajo, control) {
  const n = difsPorLegajo.get(r.legajo);
  if (n) return `<span class="badge badge--warning">${n} dif${n === 1 ? '' : 's'}</span>`;
  if (control.soloGenerado.includes(r.legajo) || incompletos(control).includes(r.legajo)) return `<span class="text-muted">${SIN_DATO}</span>`;
  return '<span class="text-muted">ok</span>';
}

function flagHtml(v) {
  const clase = v === 'S' ? 'badge badge--warning' : v === 'N' ? 'badge' : 'text-muted';
  return `<span class="${clase}">${esc(v)}</span>`;
}

// ── Export a Excel — el entregable que recibe HR del cliente ──────────────────

/** `POP_Variaciones_2Q_072026` — la quincena en el nombre, no sólo el mes. */
function nombreArchivo(results) {
  const q = results.quincenaActual ? `${results.quincenaActual}Q_` : '';
  return `POP_Variaciones_${q}${periodSuffix(results.period)}`;
}

/**
 * El .xlsx del reporte. Lo recibe **HR** del cliente, no Finanzas: por eso lleva
 * altas, bajas y variaciones además del neto (D-020 aplica al revés — lo que no
 * puede llevar información de HR es un entregable de Finanzas).
 *
 * Las columnas salen del contrato (`EXPORT_CONTRACTS.pop_variaciones`), que es
 * la misma fuente que declara qué se le pide al analista: no hay una segunda
 * lista de columnas acá.
 */
export async function exportPopVariacionesToXlsx(results) {
  await loadExcelJS();
  const [{ EXPORT_CONTRACTS }, { writeContractSheet }] = await Promise.all([
    import('../exports/contracts.js'),
    import('../exports/contractSheet.js'),
  ]);
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'H&A Controles Nómina';
  wb.created = new Date();
  // Los encabezados son los del contrato, tal cual ("VH anterior" / "VH
  // actual"). La quincena de cada uno va en el nombre del archivo y en la
  // pantalla, no en el rótulo de la columna: el layout del entregable es fijo.
  writeContractSheet(wb, EXPORT_CONTRACTS.pop_variaciones, results.rows);
  await downloadWorkbook(wb, `${nombreArchivo(results)}.xlsx`, { control: 'Variación entre quincenas', period: results.period });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
