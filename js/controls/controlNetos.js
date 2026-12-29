// controlNetos.js — Control de Netos (Sportline: IFSA / FGRP / RLF)
//
// Qué controla
// ────────────
// El cliente pide un **neto acordado** por empleado. Para llegar a ese neto, el
// estudio ajusta a mano el A CUENTA DE FUTUROS AUMENTOS (AFA) con un "buscar
// objetivo" de Excel. Si una alícuota de retención se pone mal, se llega a un
// bruto y a un neto equivocados y nadie lo ve hasta que sale al cliente.
//
// Este control **reconstruye el recibo teórico** de cada legajo a partir de la
// estructura salarial del mes y lo compara contra lo que efectivamente se
// liquidó. Lo que sobra de esa comparación se desarma en los conceptos del mes
// que la explican (feriados, vacaciones, adicionales); lo que queda sin explicar
// por encima de la tolerancia es el hallazgo.
//
// El recibo teórico, línea por línea
// ──────────────────────────────────
//   base          = SUELDO + A_CTA_FUT_AUMEN
//   antigüedad    = base × 1% × años de antigüedad
//   presentismo   = (base + antigüedad) × 8,33%
//   no remunerativo del acuerdo = NR × (1 + 1% × años) × 1,0833
//   retenciones   = base imponible × (jubilación + ley 19032 + obra social + ANSSAL)
//                 + (remunerativo + no remunerativo) × (sindicato + FAECYS
//                                                       + CEC + AMECYS + afiliado)
//                 + no remunerativo × 3%  ← sólo si la obra social es la que lo cobra
//   neto teórico  = remunerativo + no remunerativo − retenciones
//
// **Las alícuotas salen del Tabulado, empleado por empleado.** El archivo trae
// una columna de porcentaje por cada aporte (610 jubilación, 612 ley 19.032, 616
// obra social, 632 ANSSAL, 676 sindicato, 623 FAECYS, 669 CEC, 677 AMECYS, 678
// retención del afiliado) y ahí está declarado quién aporta qué: hay empleados
// con el 1% de AMECYS, otros con el 1% del CEC —que se liquida bajo el código
// 8538— y otros sin obra social, que aportan sólo jubilación. Las alícuotas del
// Paso 2 quedan como respaldo para cuando el archivo no traiga la columna. Si la
// columna está y dice 0, manda el 0: "no aporta" es un dato (Willy, 2026-08-20).
//
// **El acuerdo es del convenio.** Los adicionales del acuerdo —antigüedad,
// presentismo y el no remunerativo de paritaria— y el aporte sindical valen sólo
// para los empleados del convenio que firmó ese acuerdo (`cfg.convenio`, la
// columna CONVENIO del Tabulado). Al de fuera de convenio el control lo sigue
// mirando, pero su recibo teórico es sueldo + AFA menos sus propios aportes: sin
// acuerdo, sin adicionales y sin descuento sindical (Willy, 2026-08-20).
//
// Dos cosas que no estaban en el armado manual y que salieron de verificarlo
// contra la liquidación real de 05/2026 (22 legajos de IFSA), donde 5 no
// cerraban:
//
//   · **El 2% del afiliado.** Al empleado con AFILIADO_PORC = 2 se le retiene
//     dos veces el 2% sobre la misma base: una como cuota sindical y otra como
//     retención voluntaria. La segunda no estaba en el modelo, así que a esos 4
//     legajos el neto liquidado les daba más bajo que el teórico por exactamente
//     ese importe. Willy confirmó (2026-08-19) que el control tiene que
//     reconocerlo: es un descuento fijo de ese empleado, no un error. La
//     alícuota es la de esa misma columna, no un porcentaje del Paso 2: es el
//     único lugar que dice quién está afiliado.
//
//   · **El tope de la base imponible.** Los cuatro aportes de arriba se calculan
//     hasta un tope; sindicato y FAECYS no lo tienen. El legajo que lo superó (le
//     alcanzó el tope por el plus vacacional) aportó 17% menos sobre el excedente
//     y el neto le quedó *más alto* que el teórico, por 12.219,53 = 71.879,63 × 17%.
//     El tope se muestra siempre en pantalla y el analista puede cambiarlo y
//     volver a ejecutar (pedido de Willy, 2026-08-19).
//
//   · **El SAC tiene su propio tope** (D-185): la mitad del tope del mes, por los
//     días del semestre. Junio y diciembre se topean en dos partes, el mensual
//     por un lado y el SAC por el otro.
//
// Nada de esto está cableado: las alícuotas, el tope, el no remunerativo del mes
// y los códigos de concepto son configuración del cliente (D-035/D-039), con
// semilla confirmada contra el Tabulado real. Una renumeración del cliente se
// arregla desde el Paso 2, no con un commit.

import { groupRowsByLegajo, sumColumn, sumReadable, hasUnreadable, lastRow } from './consolidate.js';
import { buildColByCode, codeOfColumn } from './tabCodes.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { toNum, isUnreadableAmount, formatAmount } from '../utils/currency.js';
import { categoriaKey } from '../parsers/escalaComercioParser.js';
import { toIsoDate } from '../parsers/acreditacionesParser.js';
import { periodToLabel } from '../utils/dates.js';
import { diffStats, coverageFlags } from './semaforo.js';
import { isDiff } from './tolerance.js';
import { resumenStats } from './resumenStats.js';
import {
  renderVerdict, renderTiles, renderIssues, renderChecks,
  diffCellHtml, diffBadgeHtml,
} from '../ui/resultBlocks.js';
import { initTabs } from '../ui/tabs.js';
import { getViewPreference, setViewPreference } from '../ui/viewPreference.js';
import { createResultsToolbar, wireTableTools, initSearchCombobox, viendoHtml } from '../ui/tableTools.js';
import { renderExportMenu } from '../ui/exportMenu.js';
import { lectorDeNetos, historiaNetoHtml } from '../ui/historiaNeto.js';
import { loadExcelJS, downloadCsv, copyRowsToClipboard, downloadWorkbook } from '../utils/exportData.js';

// El redondeo de Meta4: el piso de todo el repo. No es "el monto de diferencia"
// del cliente (D-069) —ese lo tiene este control aparte, editable en su panel—
// sino el centavo con el que se decide si un básico coincide con la escala, si
// un concepto se liquidó, y si un legajo cerró exacto o quedó en la zona gris.
const REDONDEO_EPS = 0.01;

// ── Configuración por defecto ────────────────────────────────────────────────
//
// Semilla, no identidad. Confirmada contra el Tabulado real de IFSA de 05/2026
// que trajo Willy: los códigos existen en ese archivo y los importes cierran al
// centavo. Para el cliente que ya configuró lo suyo, gana su configuración.

export const DEFAULT_NETOS_CONFIG = () => ({
  // Alícuotas en porcentaje, tal como se leen en el recibo.
  tasas: {
    jubilacion:  11,
    ley19032:     3,
    obraSocial:   2.55,
    anssal:       0.45,
    sindicato:    2,
    faecys:       0.5,
    // Aporte extra sobre lo NO remunerativo, sólo para la obra social de abajo.
    obraSocialNoRemu: 3,
    // El segundo 2% del afiliado al sindicato NO está acá: es la alícuota que
    // el Tabulado declara empleado por empleado en 678-AFILIADO_PORC, y sin esa
    // columna no hay forma de saber QUIÉN está afiliado — un porcentaje suelto
    // acá se lo cobraría a toda la nómina.
  },
  // Obra social que cobra aporte sobre lo no remunerativo. Se compara como texto.
  obraSocialConAporteNoRemu: '126205',
  // Convenio al que pertenece el acuerdo: sus adicionales y su descuento sindical
  // valen sólo para estos empleados. Se compara contra la columna CONVENIO del
  // Tabulado, sin distinguir mayúsculas. Semilla, no identidad (D-035).
  convenio: 'Comercio',
  // Puestos a los que no se les retiene seguridad social. Los directores no
  // están en relación de dependencia: la liquidación no les retiene nada, pero
  // el Tabulado igual les declara las alícuotas 11 / 3 / 2,55 / 0,45 en las
  // columnas de porcentaje, así que sin esta lista el control les descontaba un
  // 17% que nadie les descontó. Se compara contra la columna PUESTO, sin
  // distinguir mayúsculas. El criterio es el puesto y NO la obra social en
  // cero: hay empleados con la obra social en cero que aportan normal y cierran
  // (Willy, 2026-08-20).
  puestosSinAportes: ['Director'],
  // Jubilados que siguen trabajando, CONFIRMADOS por el analista en el Paso 2.
  // Aportan jubilación y nada más: ni ley 19.032 (ya son beneficiarios), ni obra
  // social, ni ANSSAL. El Tabulado igual les declara las cuatro alícuotas, y no
  // trae ninguna columna que diga que están jubilados: el control **sospecha**
  // el perfil —le retuvieron sólo jubilación teniendo las cuatro declaradas— lo
  // muestra en el Paso 2, y recién cuando el analista lo tilda deja de
  // calcularles esos tres aportes. Se guarda por casillero de Tabulado porque
  // las tres empresas numeran sus legajos por su cuenta (Willy, 2026-08-20).
  jubilados: { tab: [], tab2: [], tab3: [] },
  antiguedadPorAnio: 1,      // % por año
  presentismo:       8.33,   // %
  // Tope de la base imponible de los cuatro aportes. `null` = no se aplica tope
  // y el control avisa si detecta que la liquidación sí lo aplicó.
  topeBaseImponible: null,
  // Suma de los acuerdos no remunerativos del mes (paritaria). `null` = no está
  // declarado y el control no puede correr: se pide, no se asume cero.
  noRemuAcuerdo: null,
  // Tolerancia en pesos por legajo.
  tolerancia: 1,
  // Nombre de cada razón social, uno por casillero de Tabulado. Ninguno de los
  // tres Tabulados trae una columna "EMPRESA" que lo diga, así que sin esto la
  // pantalla mostraba "Tabulado 1/2/3" — un rótulo que no identifica a nadie
  // (Willy, 2026-08-20). `''` = todavía no lo cargó; el control cae al mismo
  // "Empresa N" mientras tanto.
  empresaLabels: { tab: '', tab2: '', tab3: '' },
  codigos: { ...DEFAULT_CONCEPT_CODES },
  // Los conceptos que no están en `codigos` y el analista asignó en el Paso 2: código → id de `TRATAMIENTOS`.
  conceptosAsignados: {},
});

// Códigos de concepto del Tabulado. Un código puede ser una lista: el Tabulado
// de Sportline duplica cada concepto no remunerativo en dos códigos —uno para
// quien aporta obra social sobre lo NR y otro para quien no— y los dos suman
// para el mismo renglón del recibo.
export const DEFAULT_CONCEPT_CODES = {
  sueldo:           ['1003'],  // 1003-SUELDO
  aCuentaFutAumen:  ['1017'],  // 1017-A_CTA_FUT_AUMEN
  aniosAntiguedad:  ['1050'],  // 1050-ANIOS_ANTI (años, no importe)
  antiguedad:       ['3513'],  // 3513-COMP_ANTIGUEDAD
  presentismo:      ['1011'],  // 1011-PRESENTISMO

  // Alícuotas que el Tabulado declara para CADA empleado (porcentaje, no
  // importe). Ganan sobre las del Paso 2: el archivo sabe quién aporta qué.
  porcJubilacion:   ['610'],   // 610-PORC_JUBILACION
  porcLey19032:     ['612'],   // 612-PORC_LEY_19032
  porcObraSocial:   ['616'],   // 616-PORC_OBR_SOCIAL
  porcAnssal:       ['632'],   // 632-ANSSAL_PORC
  porcSindicato:    ['676'],   // 676-SINDICAT_PORC
  porcFaecys:       ['623'],   // 623-PORC_FAECYS
  porcCec:          ['669'],   // 669-APORTE_CEC_PORC   (se liquida en 8538)
  porcAmecys:       ['677'],   // 677-APO_CUOT_AMECYS   (se liquida en 8559)
  afiliadoPorc:     ['678'],   // 678-AFILIADO_PORC     (se liquida en 8520)

  // Aportes liquidados, para contrastar contra los teóricos.
  apJubilacion:     ['6005'],  // 6005-TOT_JUB
  apLey19032:       ['6018'],  // 6018-TOT_LEY19032
  apObraSocial:     ['6030'],  // 6030-OBRA_SOCIAL
  apAnssal:         ['6039'],  // 6039-AP_ANSSAL
  apSindicato:      ['8522'],  // 8522-C_SINDIC_VOL
  apFaecys:         ['8536'],  // 8536-FAECYS
  apAfiliadoExtra:  ['8520'],  // 8520-RET_VOL
  apCec:            ['8538'],  // 8538-FAECYS_VAC  (el nombre engaña: es el CEC)
  apAmecys:         ['8559'],  // 8559-CTA_SOC_AMECYS

  // Descuentos que no hacen al neto acordado: se suman de vuelta.
  // Confirmados por Willy el 2026-08-19 — los sindicales NO van acá.
  devolverAlNeto:   ['8500', '5010', '8530', '8540', '8820', '6031'],
  //                 anticipo, ganancias, ret. alimentaria, ret. judicial,
  //                 descuento de préstamo, imp. adicional de obra social

  // El pago del anticipo. Sale en una liquidación aparte, con su propio neto: en
  // el Tabulado que trae esa fila, el anticipo está sumado en el NETO y además
  // vuelve por el 8500. Se resta para no contarlo dos veces (D-168).
  anticipoPagado:     ['3024'],  // 3024-ACRED_ANTIC
  anticipoDescontado: ['8500'],  // 8500-ANTICIPO: el mismo de arriba, para comparar los dos

  // No remunerativos del acuerdo (los que el recibo teórico ya contempla).
  noRemuAcuerdo:    ['4566', '4567', '4568', '4569', '4612', '4613', '4614', '4615'],

  // Resto de los no remunerativos del mes.
  noRemuOtros:      ['4556', '4557', '4558', '4559', '4660', '4661', '4658',
                     '4604', '4410', '4483', '4484', '3022', '3025'],

  // No remunerativos que NO aportan nada: suman al neto enteros. Estaban en
  // `noRemuOtros`, donde el control les cobraba el 2,5% gremial que la
  // liquidación no les cobra: en 109 legajos de 05/2026 la diferencia sin
  // explicar era exactamente ese 2,5% (Willy confirmó el criterio, 2026-08-20).
  noRemuSinAporte:  ['1684'],

  // Haberes remunerativos del mes que el recibo teórico no contempla.
  // Ojo con los códigos de UNIDADES: el Tabulado trae, para varios conceptos,
  // una columna con la cantidad (`1064-UN_ADIC_MES`, `4450-U_DIAS_FERIADOS`) y
  // otra con el importe (`1062-ADIC_ART30`, `4453-DIAS_FERIADOS`). Los dos
  // primeros estaban en esta lista y sumaban su cantidad como si fueran pesos:
  // "2,00" de haberes en 263 legajos de 05/2026, que es exactamente la clase de
  // número mal pero coherente que no detecta nadie (CLAUDE.md). Van sólo los
  // importes; si un código nuevo resuelve a una columna de unidades, el control
  // avisa en vez de sumarla.
  remuOtros:        ['4096', '3553', '4743', '3556', '4100', '4105', '1062',
                     '4110', '4115', '4120', '4124', '4125', '4126', '4127',
                     '4135', '4060', '4089', '4091', '4093', '4099', '4101',
                     '1004', '1012', '1013', '1076', '1215', '1690',
                     '2311', '2998', '3515', '4453', '4486'],

  // El SAC remunerativo: aporta como los de arriba, pero con su propio tope (D-185). Son los códigos de Meta4 que ya usa
  // el Paquete (el de cada semestre, el de la liquidación final y los ajustes); el 3613, visto en un Tabulado real de IFSA.
  remuSac:          ['3613', '3623', '3813', '3823', '3633', '3643'],
};

// El SAC que se paga en una final: sin los días del archivo no se sabe cuál fue su tope.
const SAC_DE_FINAL = ['3813', '3823'];

// Los días del semestre que corresponden a cada pago del SAC.
const DIAS_DEL_SAC = { 3613: '3614', 3623: '3624', 3813: '3814', 3823: '3824' };
const DIAS_SEMESTRE = 180;

// Nombre en criollo de cada renglón, para la pantalla.
const CODE_LABELS = {
  '4096': 'Plus feriados',      '3553': 'Vacaciones',
  '4743': 'Descuento vacaciones', '3556': 'Plus vacacional',
  '4100': 'Examen',             '4105': 'Descuento examen',
  '1062': 'Adicional del mes',  '4556': 'Vacaciones no remunerativas',
  '4557': 'Desc. vacaciones no rem.', '4558': 'Vacaciones no rem. (sin obra social)',
  '4559': 'Desc. vacaciones no rem. (sin obra social)',
  '4660': 'Adicional del mes no rem.', '4661': 'Adicional del mes no rem. (sin obra social)',
  '1684': 'Anticipo de incentivo (sin aportes)',
  '3024': 'Anticipo pagado en el mes',
  '3613': 'SAC primer semestre',   '3623': 'SAC segundo semestre',
};

// La columna del neto no tiene código de concepto: viene con su nombre.
const NETO_HEADERS = ['NETO', 'NETO A PAGAR', 'NETO_A_PAGAR'];

const norm = (s) => String(s ?? '').trim();
const pct  = (v) => (toNum(v) ?? 0) / 100;

/**
 * ¿Esta columna del Tabulado es de unidades y no de pesos?
 *
 * El archivo lo dice en el nombre: `1064-UN_ADIC_MES` es la cantidad y
 * `1062-ADIC_ART30` el importe del mismo concepto. Sumar la cantidad como si
 * fueran pesos da un número mal pero coherente, que es el que no detecta nadie.
 */
const esColumnaDeUnidades = (col) => /^\d+[-_](UN|U)_/i.test(String(col));

/** ¿El título de la columna dice que es SAC? La palabra suelta: «VACACIONES» no lo es. */
const diceSac = (col) => /(^|[^A-Z])SAC([^A-Z]|$)|AGUINALDO/i.test(String(col ?? ''));

/** ¿Este haber remunerativo es SAC? Lo dice el código de Meta4 o el nombre. */
const esSac = (code, col) => DEFAULT_CONCEPT_CODES.remuSac.includes(code) || diceSac(col);

// ── Los conceptos que el control no contempla ────────────────────────────────

/**
 * Qué se puede hacer con un concepto que el control no conoce. Son los tratamientos que el recibo ya distingue: el
 * `id` es la familia de `codigos` a la que se suma. «No tenerlo en cuenta» no cambia la cuenta: sólo deja de avisarlo.
 */
export const TRATAMIENTOS = [
  { id: 'remuOtros',       para: 'haber',     label: 'Remunerativo, con todos los aportes' },
  { id: 'remuSac',         para: 'haber',     label: 'SAC (aguinaldo) remunerativo, con su propio tope' },
  { id: 'noRemuAcuerdo',   para: 'haber',     label: 'No remunerativo del acuerdo de paritaria' },
  { id: 'noRemuOtros',     para: 'haber',     label: 'Otro no remunerativo, con aporte sindical' },
  { id: 'noRemuSinAporte', para: 'haber',     label: 'No remunerativo sin ningún aporte' },
  { id: 'devolverAlNeto',  para: 'descuento', label: 'Descuento que no hace al neto acordado: se suma de vuelta' },
  { id: 'noCuenta',        para: null,        label: 'No tenerlo en cuenta ni avisarlo' },
];

/**
 * Los códigos de cada familia con lo que asignó el analista, que gana siempre (D-039). Un remunerativo que es SAC, por su
 * código o por su título en `colByCode`, va con el SAC aunque esté guardado con el resto: antes no se podía elegir (D-185).
 */
export function codigosDe(config, colByCode = {}) {
  const codigos = { ...DEFAULT_CONCEPT_CODES, ...(config?.codigos || {}) };
  for (const [code, tratamiento] of Object.entries(config?.conceptosAsignados || {})) {
    for (const { id } of TRATAMIENTOS) {
      const otros = (codigos[id] || []).filter(c => c !== code);
      if (id === tratamiento && id !== 'noCuenta') codigos[id] = [...otros, code];
      else if (codigos[id]) codigos[id] = otros;
    }
  }
  const enOtraFamilia = new Set(Object.entries(codigos).filter(([id]) => !['remuOtros', 'remuSac'].includes(id)).flatMap(([, x]) => x || []));
  const sac = (codigos.remuOtros || []).filter(code => esSac(code, colByCode[code]));
  codigos.remuSac = [...new Set([...(codigos.remuSac || []), ...sac])].filter(code => !enOtraFamilia.has(code));
  if (sac.length > 0) codigos.remuOtros = codigos.remuOtros.filter(code => !sac.includes(code));
  return codigos;
}

// Lo que hay antes del sueldo son cantidades: días, horas, años, porcentajes. Un valor de cuatro cifras ya no lo parece.
const MAX_CANTIDAD = 1000;

/**
 * Las columnas de concepto del Tabulado que traen importe y no están en ninguna familia del control: lo que valen no
 * entra en el recibo y queda como diferencia sin que se vea por qué.
 *
 * Qué es un importe lo dice el orden del Tabulado de Meta4: primero las cantidades y los porcentajes, después los
 * haberes desde el sueldo, después los descuentos, el NETO, y a la derecha las contribuciones del empleador, que no
 * hacen al neto. Lo que no se puede ubicar así sale igual, marcado `dudoso`.
 *
 * @param {{label: string, rows: object[], legajoCol: string}[]} empresas
 * @returns {{code: string, titulo: string, para: 'haber'|'descuento'|null, dudoso: boolean, legajos: number,
 *   total: number, empresas: string[], tratamiento: string|null, sac?: true}[]} `sac`: el código o el título dicen que es SAC
 */
export function conceptosSinContemplar(empresas, { keyFn, config } = {}) {
  const asignados = config?.conceptosAsignados || {};
  const c = { ...DEFAULT_CONCEPT_CODES, ...(config?.codigos || {}) };
  const conocidos = new Set(Object.values(c).flat());
  const descuentos = [c.devolverAlNeto, c.apJubilacion, c.apLey19032, c.apObraSocial, c.apAnssal,
    c.apSindicato, c.apFaecys, c.apAfiliadoExtra, c.apCec, c.apAmecys].flat();

  const porCodigo = new Map();
  for (const { label, rows, legajoCol } of empresas) {
    if (!rows?.length || !legajoCol) continue;
    const headers = Object.keys(rows[0]);
    const colByCode = buildColByCode(headers);
    const posicion = (code) => headers.indexOf(colByCode[code]);
    const sueldo = posicion(c.sueldo[0]);
    const neto = headers.findIndex(h => NETO_HEADERS.includes(norm(h).toUpperCase()));
    // Un título que es sólo un número no conserva su lugar en la fila, así que tampoco sirve para ubicar a los demás.
    const conOrden = sueldo >= 0 && sueldo < neto && !headers.some(h => /^\d+$/.test(h));
    const primerDescuento = Math.min(...descuentos.map(posicion).filter(i => i > sueldo), neto);
    const grupos = [...groupRowsByLegajo(rows, legajoCol, { keyFn: keyFn || makeLegajoKey() }).values()];

    for (const [i, col] of headers.entries()) {
      const code = codeOfColumn(col);
      if (!code || (conocidos.has(code) && !asignados[code]) || esColumnaDeUnidades(col)) continue;
      if (conOrden && i > neto) continue;
      if (conOrden && i < sueldo && !rows.some(r => Math.abs(toNum(r[col]) ?? 0) >= MAX_CANTIDAD)) continue;
      const importes = grupos.map(g => sumReadable(g, col)).filter(v => isDiff(v, REDONDEO_EPS));
      if (importes.length === 0) continue;

      const dudoso = !conOrden || i < sueldo;
      const sac = esSac(code, col);
      const asignado = sac && asignados[code] === 'remuOtros' ? 'remuSac' : asignados[code];
      const previo = porCodigo.get(code) || { code, titulo: norm(col), para: null, dudoso, legajos: 0, total: 0,
        empresas: [], tratamiento: TRATAMIENTOS.some(t => t.id === asignado) ? asignado : null, ...(sac ? { sac } : {}) };
      if (!dudoso) previo.para = i < primerDescuento ? 'haber' : 'descuento';
      previo.dudoso = previo.dudoso && dudoso;
      previo.legajos += importes.length;
      previo.total += importes.reduce((a, v) => a + v, 0);
      if (!previo.empresas.includes(label)) previo.empresas.push(label);
      porCodigo.set(code, previo);
    }
  }
  return [...porCodigo.values()].sort((a, b) => a.dudoso - b.dudoso || b.legajos - a.legajos);
}

/** Suma los códigos de una familia dentro de un grupo de liquidaciones. */
function sumCodes(group, codes, colByCode) {
  let total = null;
  for (const code of codes || []) {
    const col = colByCode[code];
    if (!col || esColumnaDeUnidades(col)) continue;
    const v = sumColumn(group, col);
    if (v === null) continue;
    total = (total ?? 0) + v;
  }
  return total;
}

// Lo que entra en la cuenta del recibo: los importes, y los datos de los que sale una alícuota.
const FAMILIAS_DEL_RECIBO = ['sueldo', 'aCuentaFutAumen', 'antiguedad', 'presentismo', 'remuOtros', 'remuSac', 'noRemuOtros',
  'noRemuSinAporte', 'noRemuAcuerdo', 'devolverAlNeto', 'anticipoPagado', 'anticipoDescontado'];
// Del mes anterior sólo se arma el recibo teórico: los importes liquidados no entran.
const FAMILIAS_DEL_TEORICO = ['sueldo', 'aCuentaFutAumen'];

/** Las columnas de las que sale una alícuota de ESTE legajo: la que no se le aplica no se mira (D-185). */
const familiasDeTasas = ({ aplicaAcuerdo, sinAportes, jubilado }) => [
  ...(aplicaAcuerdo ? ['aniosAntiguedad'] : []),
  ...(sinAportes ? [] : ['porcJubilacion']),
  ...(sinAportes || jubilado ? [] : ['porcLey19032', 'porcObraSocial', 'porcAnssal']),
  'porcSindicato', 'porcFaecys', 'porcCec', 'porcAmecys', 'afiliadoPorc'];

/**
 * Las celdas del recibo de un legajo que tienen algo escrito y no se pueden leer. Con una sola ya no se sabe cuánto
 * tendría que dar el neto (D-184). Una alícuota ilegible no molesta si otra liquidación la trae: es el mismo dato.
 *
 * @param {object} perfil   cómo aporta el legajo: `{ aplicaAcuerdo, sinAportes, jubilado }`
 * @param {string[]} importes  las familias de importes que entran en la cuenta
 * @returns {{ col: string, valor: string }[]}
 */
function celdasIlegibles(group, colByCode, codigos, perfil, { netoCol = null, importes = FAMILIAS_DEL_RECIBO } = {}) {
  const columnas = (familias) => familias.flatMap(f => (codigos[f] || []).map(code => colByCode[code])).filter(Boolean);
  const cols = new Set([
    ...columnas(importes).filter(col => !esColumnaDeUnidades(col)),
    ...columnas(familiasDeTasas(perfil)).filter(col => group.every(row => toNum(row[col]) === null)),
    ...(netoCol ? [netoCol] : []),
  ].filter(col => hasUnreadable(group, col)));
  return [...cols].flatMap(col => group.filter(row => isUnreadableAmount(row[col])).map(row => ({ col, valor: norm(row[col]) })));
}

/** «S/D» en 1003-SUELDO y «#N/A» en NETO */
const textoDeIlegibles = (ilegibles) => ilegibles.map(i => `«${i.valor}» en ${i.col}`).join(' y ');

/** ¿Este legajo quedó sin comparar por algo que no se pudo leer? */
const conIlegible = (r) => r.ilegibles?.length > 0;

/** Los importes de la fila que salen del recibo: con un concepto que no se puede leer, no se conoce ninguno. */
const IMPORTES_DEL_RECIBO = ['base', 'antiguedadTeo', 'antiguedadLiq', 'presentismoTeo', 'presentismoLiq', 'remuTeo',
  'remuLiquidado', 'noRemuTeo', 'noRemuLiquidado', 'noRemuSinAporteLiq', 'retencionesTeo', 'netoTeorico', 'devuelto',
  'netoAjustado', 'explicado', 'residuo', 'netoEsperado', 'excedenteTope', 'efectoTope', 'baseJubLiquidada', 'variacionMes'];

/** Igual que `sumCodes` pero devuelve 0 en vez de `null` — para totalizar. */
const sum0 = (group, codes, colByCode) => sumCodes(group, codes, colByCode) ?? 0;

/**
 * El valor MÁS ALTO de los códigos de una familia dentro del grupo de
 * liquidaciones, o `null` si ninguna columna está en el archivo.
 *
 * Para lo que NO es un importe —una alícuota, los años de antigüedad— sumar es
 * el error: el Tabulado trae una fila por liquidación (CLAUDE.md) y el legajo
 * con la mensual y la baja del mismo mes declara su 11% de jubilación en las
 * dos filas. Sumadas darían 22% y un neto teórico disparatado. El dato es el
 * mismo en cada fila, así que el máximo es el dato.
 */
function maxCodes(group, codes, colByCode) {
  let max = null;
  for (const code of codes || []) {
    const col = colByCode[code];
    if (!col) continue;
    for (const row of group) {
      const v = toNum(row?.[col]);
      if (v === null) continue;
      if (max === null || v > max) max = v;
    }
  }
  return max;
}

/**
 * La alícuota de un aporte para ESTE legajo.
 *
 * Manda el archivo: si el Tabulado trae la columna del porcentaje, ése es el
 * dato del empleado —incluso cuando dice 0, que significa "no aporta" y no
 * "falta el dato" (CLAUDE.md: `null` no es `0`)—. El valor del Paso 2 es el
 * respaldo para el Tabulado que no traiga la columna.
 */
function tasaDelLegajo(group, codes, colByCode, fallback) {
  const v = maxCodes(group, codes, colByCode);
  return v === null ? (toNum(fallback) ?? 0) : v;
}

/**
 * Las alícuotas con las que se arma el recibo de un legajo, ya resueltas.
 *
 * `aplicaAcuerdo` sólo cambia el respaldo de las gremiales: al empleado de
 * fuera de convenio no se le cobra sindicato porque el acuerdo no es suyo, así
 * que cuando el archivo no declara la alícuota el respaldo es 0 y no el 2% del
 * Paso 2. Si el archivo SÍ la declara, manda el archivo igual que para todos.
 */
/**
 * ¿Este legajo tiene el perfil de un jubilado que sigue trabajando?
 *
 * El Tabulado no trae ninguna columna que lo diga, pero la liquidación lo deja
 * ver: le retuvieron jubilación y **nada más** —ni ley 19.032, ni obra social,
 * ni ANSSAL— teniendo las cuatro alícuotas declaradas en sus columnas de
 * porcentaje. Es una sospecha, no un hecho: la confirma el analista con un tilde
 * en el Paso 2. Estimarlo por la edad que se deduce del CUIL sería numerología
 * (Willy, 2026-08-20).
 */
export function perfilJubilado(group, colByCode, cfg) {
  const c = cfg.codigos;
  const declara = (codes) => (maxCodes(group, codes, colByCode) ?? 0) > 0;
  // Un importe que no se puede leer también dice que hubo retención.
  const retuvo  = (codes) => Math.abs(sumCodes(group, codes, colByCode) ?? 0) > REDONDEO_EPS
    || (codes || []).some(code => hasUnreadable(group, colByCode[code]));

  if (!declara(c.porcJubilacion) || !retuvo(c.apJubilacion)) return false;
  const declaraOtros = declara(c.porcLey19032) || declara(c.porcObraSocial) || declara(c.porcAnssal);
  const retuvoOtros  = retuvo(c.apLey19032)  || retuvo(c.apObraSocial)  || retuvo(c.apAnssal);
  return declaraOtros && !retuvoOtros;
}

/**
 * Los legajos con perfil de jubilado de un Tabulado, para ofrecerlos en el Paso 2.
 *
 * La usan la pantalla —para pintar la lista con el tilde— y el control, que
 * vuelve a evaluar el perfil sobre lo que se cargó. Una sola función para las
 * dos cosas: con la detección duplicada, el analista tilda una lista y el
 * control mira otra.
 */
export function detectarPerfilJubilado(rows, { legajoColumn, keyFn, config } = {}) {
  if (!rows?.length || !legajoColumn) return [];
  const cfg = { ...DEFAULT_NETOS_CONFIG(), ...(config || {}) };
  cfg.codigos = { ...DEFAULT_CONCEPT_CODES, ...(config?.codigos || {}) };
  const colByCode = buildColByCode(rows[0]);
  const nombreCol = Object.keys(rows[0] || {})
    .find(h => /APE?LL?IDO/i.test(norm(h)));
  const out = [];
  for (const [legajo, group] of groupRowsByLegajo(rows, legajoColumn, { keyFn: keyFn || makeLegajoKey() })) {
    if (!perfilJubilado(group, colByCode, cfg)) continue;
    const ficha = lastRow(group);
    out.push({
      legajo,
      nombre: nombreCol ? norm(ficha?.[nombreCol]) : '',
      puesto: norm(ficha?.PUESTO),
    });
  }
  return out;
}

/** ¿La alícuota del archivo es el doble (o más) de la que corresponde? Pasa cuando el Tabulado suma dos liquidaciones en una fila. */
const alDoble = (delArchivo, esperada) => (toNum(esperada) ?? 0) > 0 && delArchivo >= 2 * toNum(esperada);

function tasasDelLegajo(group, colByCode, cfg, { aplicaAcuerdo, sinAportes, jubilado }) {
  const c = cfg.codigos;
  const t = cfg.tasas;
  const gremial = (codes, fb) => tasaDelLegajo(group, codes, colByCode, aplicaAcuerdo ? fb : 0);
  // Al puesto sin aportes no se le retiene seguridad social, diga lo que diga la
  // columna del porcentaje: el director tiene declarado el 11 / 3 / 2,55 / 0,45
  // y la liquidación no le retiene nada. Lo gremial sí sale del archivo — si
  // declara una cuota, es un dato de ese empleado.
  const aporte = (codes, fb) => sinAportes ? 0 : tasaDelLegajo(group, codes, colByCode, fb);
  // Al jubilado confirmado le queda sólo la jubilación: ya es beneficiario de la
  // ley 19.032 y su obra social es la del PAMI, así que esos tres no se le
  // retienen aunque el Tabulado los declare.
  const deJubilado = (codes, fb) => jubilado ? 0 : aporte(codes, fb);
  return {
    jubilacion: aporte(c.porcJubilacion, t.jubilacion),
    ley19032:   deJubilado(c.porcLey19032,   t.ley19032),
    obraSocial: deJubilado(c.porcObraSocial, t.obraSocial),
    anssal:     deJubilado(c.porcAnssal,     t.anssal),
    sindicato:  gremial(c.porcSindicato, t.sindicato),
    faecys:     gremial(c.porcFaecys,    t.faecys),
    cec:        gremial(c.porcCec,       0),
    amecys:     gremial(c.porcAmecys,    0),
    afiliado:   gremial(c.afiliadoPorc,  0),
    // De dónde salieron: para poder decirlo en pantalla en vez de que el
    // analista tenga que adivinar si el control usó el archivo o su config.
    delArchivo: maxCodes(group, c.porcJubilacion, colByCode) !== null
      || (sinAportes && (c.porcJubilacion || []).some(code => hasUnreadable(group, colByCode[code]))),
  };
}

/**
 * El neto teórico de un legajo, a partir de su estructura salarial.
 *
 * Se usa dos veces: para el mes que se controla y —cuando el analista sube el
 * Tabulado del mes anterior— para ese otro mes, y así poder decir si el neto de
 * acuerdo se movió de un mes al otro. Por eso está afuera del recorrido: la
 * cuenta tiene que ser **la misma** de los dos lados, o la comparación entre
 * meses mide la diferencia entre dos fórmulas y no entre dos liquidaciones.
 */
function reciboTeorico(group, colByCode, cfg, { obraSocial, aplicaAcuerdo, sinAportes, jubilado }) {
  const c = cfg.codigos;
  const t = cfg.tasas;
  const tasas = tasasDelLegajo(group, colByCode, cfg, { aplicaAcuerdo, sinAportes, jubilado });
  const tasaAportes = pct(tasas.jubilacion) + pct(tasas.ley19032)
                    + pct(tasas.obraSocial) + pct(tasas.anssal);
  const tasaGremial = pct(tasas.sindicato) + pct(tasas.faecys)
                    + pct(tasas.cec) + pct(tasas.amecys) + pct(tasas.afiliado);

  const base   = sum0(group, c.sueldo, colByCode) + sum0(group, c.aCuentaFutAumen, colByCode);
  const anios  = maxCodes(group, c.aniosAntiguedad, colByCode) ?? 0;

  // Antigüedad, presentismo y el no remunerativo son del acuerdo del convenio:
  // el de fuera de convenio no los cobra, y dárselos le inflaba el recibo
  // teórico —hasta un 39% de antigüedad— y lo sacaba con diferencia siempre.
  const antiguedad  = aplicaAcuerdo ? base * pct(cfg.antiguedadPorAnio) * anios : 0;
  const presentismo = aplicaAcuerdo ? (base + antiguedad) * pct(cfg.presentismo) : 0;
  const remu        = base + antiguedad + presentismo;

  const nrBase = aplicaAcuerdo ? (toNum(cfg.noRemuAcuerdo) ?? 0) : 0;
  const nrAnt  = nrBase * pct(cfg.antiguedadPorAnio) * anios;
  const noRemu = nrBase + nrAnt + (nrBase + nrAnt) * pct(cfg.presentismo);

  const tope = toNum(cfg.topeBaseImponible);
  const baseImponible = tope === null ? remu : Math.min(remu, tope);
  // Tampoco al jubilado confirmado: ese aporte también es de obra social, y no se le retiene (D-075).
  const aportaOsNoRemu = !jubilado && obraSocial === norm(cfg.obraSocialConAporteNoRemu);

  const retenciones = baseImponible * tasaAportes
    + (remu + noRemu) * tasaGremial
    + (aportaOsNoRemu ? noRemu * pct(t.obraSocialNoRemu) : 0);

  return {
    base, anios, antiguedad, presentismo, remu, noRemu,
    baseImponible, retenciones, aportaOsNoRemu, tasas, tasaAportes, tasaGremial,
    neto: remu + noRemu - retenciones,
  };
}

/**
 * Detecta el tope DEL MES mirando los aportes liquidados.
 *
 * Si a un legajo le retuvieron jubilación sobre una base menor que sus haberes
 * remunerativos, esa base es el tope. Se toma el valor más alto de los
 * detectados: es el techo, y los que no llegan no lo revelan.
 *
 * Con SAC esa base son dos topes sumados, así que se despeja el del mes y vale
 * el que más legajos repiten: la suma nunca es el tope del mes (D-185).
 *
 * Devuelve `null` si nadie topeó — que no es lo mismo que "no hay tope": es que
 * este mes no afectó a nadie, y entonces tampoco hace falta.
 *
 * @param {{ base: number, mes: number, sac: number, dias?: number }[]} casos  base con aportes, y haberes sin SAC y del SAC
 */
function detectTope(casos) {
  const topeados = casos.filter(llegoAlTope);
  if (topeados.length === 0) return null;
  if (!topeados.some(c => c.sac !== 0)) return Math.round(Math.max(...topeados.map(c => c.base)) * 100) / 100;

  const superado = (t) => casos.filter(x => x.base > Math.min(x.mes, t) + Math.max(0, Math.min(x.sac, t * parteDelSac(x.dias ?? DIAS_SEMESTRE))) + 1).length;
  const candidatos = topeados.map(despejarTope).filter(c => c.tope > 0);
  const votos = (c) => candidatos.filter(x => !isDiff(x.tope - c.tope, 1)).length - superado(c.tope);
  const [mejor] = candidatos.map(c => ({ ...c, votos: votos(c) }))
    .sort((a, b) => b.votos - a.votos || (isDiff(b.tope - a.tope, 1) ? b.tope - a.tope : a.error - b.error));
  return mejor ? Math.round(mejor.tope * 100) / 100 : null;
}

/** ¿Le retuvieron sobre menos que sus haberes? */
const llegoAlTope = ({ base, mes, sac }) => base < mes + sac - 1;

/** El tope del mes que explica la base de un legajo con SAC. `error`: cuánto agranda la cuenta el redondeo del aporte. */
function despejarTope({ base, mes, sac, dias = DIAS_SEMESTRE }) {
  if (sac <= 0) return { tope: base - sac, error: 1 };
  const parte = parteDelSac(dias);
  const losDos = base / (1 + parte);
  if (losDos <= mes && losDos * parte <= sac) return { tope: losDos, error: 1 / (1 + parte) };
  return (base - sac) * parte >= sac ? { tope: base - sac, error: 1 } : { tope: (base - mes) / parte, error: 1 / parte };
}

/** Qué parte del tope del mes es el tope del SAC: la mitad, por los días del semestre (D-185). */
const parteDelSac = (dias) => dias / DIAS_SEMESTRE / 2;

/** Las columnas del recibo, entre el sueldo y el neto, que hablan de SAC y no son ni el SAC remunerativo ni un no remunerativo. */
function columnasQueHablanDeSac(headers, colByCode, codigos, config) {
  const sueldo = headers.indexOf(colByCode[codigos.sueldo?.[0]]);
  const neto = headers.findIndex(h => NETO_HEADERS.includes(norm(h).toUpperCase()));
  if (sueldo < 0) return [];
  const conocidos = new Set([...['remuSac', 'noRemuOtros', 'noRemuAcuerdo', 'noRemuSinAporte'].flatMap(f => codigos[f] || []),
    ...Object.keys(config?.conceptosAsignados || {})]);
  return headers.slice(sueldo, Math.max(neto, 0)).filter(h => diceSac(h) && codeOfColumn(h) && !conocidos.has(codeOfColumn(h)));
}

/** ¿A este legajo le liquidaron algo del SAC y no se encontró el SAC? Entonces no se sabe qué parte de la base es de él. */
const conSacSinIdentificar = (group, columnas, sac) => !isDiff(sac, REDONDEO_EPS)
  && columnas.some(col => isDiff(sumReadable(group, col), REDONDEO_EPS));

/**
 * El tope del mes que delata un Tabulado, para sugerirlo en el Paso 2 antes de ejecutar. El control lo vuelve a calcular
 * sobre lo que corrió. No mira los días del semestre: el que tiene menos da un tope más bajo, que no se repite.
 *
 * @returns {{ tope: number|null, conSac: boolean, sinIdentificar: string[] }} `sinIdentificar`: las columnas que dicen SAC
 *   cuando no se encontró el haber que lo paga. `enFinal`: sólo llegó al tope quien cobró el SAC en una final
 */
export function topeDelTabulado(rows, config) {
  const nada = { tope: null, conSac: false, sinIdentificar: [] };
  if (!Array.isArray(rows) || rows.length === 0) return nada;
  const colByCode = buildColByCode(rows[0]);
  const c = codigosDe(config, colByCode);
  const tasaJub = pct(config.tasas.jubilacion);
  const jubCol = colByCode[(c.apJubilacion || [])[0]];
  if (!tasaJub || !jubCol) return nada;

  const hablanDeSac = columnasQueHablanDeSac(Object.keys(rows[0]), colByCode, c, config);
  const casos = [], sinIdentificar = new Set();
  let conSac = false, enFinal = false;
  for (const row of rows) {
    const jub = toNum(row[jubCol]);
    if (jub === null || jub === 0) continue;
    const group = [row];
    const sac = sum0(group, c.remuSac, colByCode);
    if (conSacSinIdentificar(group, hablanDeSac, sac)) {
      hablanDeSac.filter(col => isDiff(toNum(row[col]), REDONDEO_EPS)).forEach(col => sinIdentificar.add(col));
      continue;
    }
    conSac ||= isDiff(sac, REDONDEO_EPS);
    const caso = { base: jub / tasaJub, sac,
      mes: ['sueldo', 'aCuentaFutAumen', 'antiguedad', 'presentismo', 'remuOtros'].reduce((a, f) => a + sum0(group, c[f], colByCode), 0) };
    if (isDiff(sum0(group, SAC_DE_FINAL, colByCode), REDONDEO_EPS)) enFinal ||= llegoAlTope(caso);
    else casos.push(caso);
  }
  const tope = detectTope(casos);
  return { tope, conSac, sinIdentificar: conSac ? [] : [...sinIdentificar], ...(tope === null && enFinal ? { enFinal } : {}) };
}

const FECHA_ALTA = /^(FECHA|FEC)[ _.]*(DE[ _])?(ALTA|INGRESO)$/i;

/**
 * Los días del semestre con los que se achica el tope del SAC: los que trae el Tabulado para ese pago o, en junio y
 * diciembre, los que van desde el ingreso, con meses de 30 días. `sinDato`: no se pudo saber, y va el semestre entero.
 *
 * @returns {{ dias: number, sinDato?: 'columna'|'fecha' }}
 */
function diasDelSac(group, colByCode, codigos, { period, altaCol }) {
  const pagados = codigos.remuSac.filter(code => isDiff(sum0(group, [code], colByCode), REDONDEO_EPS));
  const delArchivo = maxCodes(group, pagados.map(code => DIAS_DEL_SAC[code]).filter(Boolean), colByCode);
  if (delArchivo > 0) return { dias: Math.min(delArchivo, DIAS_SEMESTRE) };

  const [anio, mes] = String(period ?? '').split('-').map(Number);
  if ((mes !== 6 && mes !== 12) || pagados.some(code => SAC_DE_FINAL.includes(code))) return { dias: DIAS_SEMESTRE, sinDato: 'final' };
  if (!altaCol) return { dias: DIAS_SEMESTRE, sinDato: 'columna' };
  const alta = lastRow(group)[altaCol];
  const [a, m, d] = (toIsoDate(alta) ?? '').split('-').map(Number);
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return { dias: DIAS_SEMESTRE, sinDato: 'fecha' };
  if (a !== anio || m <= mes - 6 || m > mes) return { dias: DIAS_SEMESTRE };
  // El último día del mes cuenta como 30, igual que en el Paquete (`dia30`): el 28 de febrero también.
  const dia = d === new Date(a, m, 0).getDate() ? 30 : d;
  return { dias: DIAS_SEMESTRE - (m - (mes - 5)) * 30 - (dia - 1) };
}

/**
 * Ejecuta el control.
 *
 * @param {object[]} escalaRows  filas de la escala salarial del convenio
 * @param {object[]} tabRows     filas del Tabulado (la primera empresa)
 * @param {object}   mapping
 * @returns {object} resultados, o `{ error }` si no se puede correr
 */
export function runControlNetos(escalaRows, tabRows, mapping) {
  const cfg = { ...DEFAULT_NETOS_CONFIG(), ...(mapping?.netosConfig || {}) };
  cfg.tasas   = { ...DEFAULT_NETOS_CONFIG().tasas, ...(mapping?.netosConfig?.tasas || {}) };
  cfg.codigos = codigosDe(mapping?.netosConfig);

  // Los Tabulados de las otras empresas del grupo entran por su propio casillero
  // y se controlan en la misma corrida. Se consolida por legajo DENTRO de cada
  // empresa y no entre empresas: las tres numeran los legajos por su cuenta, así
  // que el mismo número puede ser dos empleados distintos.
  //
  // El nombre de cada empresa lo pone el analista en la configuración —el
  // Tabulado de cada razón social no trae una columna "EMPRESA" que lo diga— y
  // se usa tal cual, o "Empresa N" si todavía no lo cargó. `nameCol` es la
  // columna de apellido y nombre QUE ESE ARCHIVO mapeó al subirse: cada
  // Tabulado tiene su propio mapeo, así que no se puede asumir el de la
  // primera empresa para las otras dos.
  // Lo mismo la de legajo: con la de la primera para las tres, una empresa que la
  // llama distinto no aportaba ni una fila y figuraba igual como controlada.
  const legajoCol = mapping?.tab?.empleadoColumn;
  const empresaLabels = cfg.empresaLabels || {};
  const empresas = [
    { key: 'tab',  label: empresaLabels.tab || 'Empresa 1', rows: tabRows || [],
      nameCol: mapping?.tab?.apellidoNombreColumn, legajoCol },
    { key: 'tab2', label: empresaLabels.tab2 || 'Empresa 2', rows: mapping?.tab2Rows || [],
      nameCol: mapping?.tab2?.apellidoNombreColumn, legajoCol: mapping?.tab2?.empleadoColumn || legajoCol },
    { key: 'tab3', label: empresaLabels.tab3 || 'Empresa 3', rows: mapping?.tab3Rows || [],
      nameCol: mapping?.tab3?.apellidoNombreColumn, legajoCol: mapping?.tab3?.empleadoColumn || legajoCol },
  ].filter(e => e.rows.length > 0);

  if (empresas.length === 0) {
    return { error: 'No llegó ninguna fila del Tabulado. Cargá al menos un Tabulado para correr el control.' };
  }

  if (!legajoCol) {
    return { error: 'No está indicada la columna de legajo del Tabulado. Confirmala al cargar el archivo.' };
  }

  if (cfg.noRemuAcuerdo === null || cfg.noRemuAcuerdo === undefined) {
    return {
      error: 'Falta declarar el acuerdo no remunerativo del mes (la suma de los conceptos de paritaria '
        + 'que cobran todos). Cargalo en la configuración del control, en el Paso 2 — sin ese dato el '
        + 'neto teórico no se puede calcular y no se asume cero.',
    };
  }

  const keyFn = makeLegajoKey(mapping?.legajoKeyMode);
  const t = cfg.tasas;

  // Quién está en el convenio del acuerdo. La columna la trae el Tabulado; si no
  // la trae, no se adivina: se avisa y se los trata a todos como del convenio,
  // que es lo que el control hacía antes de conocer el dato.
  const CONVENIO_HEADERS = ['CONVENIO'];
  const mismoConvenio = (valor) =>
    norm(valor).toUpperCase() === norm(cfg.convenio).toUpperCase();

  // Los jubilados que el analista confirmó, por casillero de Tabulado. Se
  // normalizan con la MISMA clave de legajo que el resto del cruce: guardados a
  // mano como '007' y comparados contra '7', el tilde no tendría efecto.
  const jubiladosDe = (slot) => new Set(
    ((cfg.jubilados || {})[slot] || []).map(v => keyFn(v)));

  // Los puestos a los que no se les retiene seguridad social (los directores).
  const PUESTO_HEADERS = ['PUESTO'];
  const puestosSinAportes = (cfg.puestosSinAportes || []).map(p => norm(p).toUpperCase());
  const esSinAportes = (valor) => puestosSinAportes.includes(norm(valor).toUpperCase());

  // Escala por categoría: clave normalizada → { categoria, basicos }. Si dos categorías se leen igual ("Cajero B" y
  // "Cajeros B") y no tienen el mismo básico, no se elige ninguna: esos legajos quedan sin verificar.
  const escalaByCat = new Map();
  const escalaRepetidas = new Map();
  for (const e of escalaRows || []) {
    const key = categoriaKey(e?.categoria);
    if (!key) continue;
    const otra = escalaByCat.get(key);
    if (otra && JSON.stringify(otra.basicos) !== JSON.stringify(e.basicos)) {
      escalaRepetidas.set(key, [...(escalaRepetidas.get(key) || [otra.categoria]), e.categoria]);
    } else if (!otra) escalaByCat.set(key, e);
  }
  for (const key of escalaRepetidas.keys()) escalaByCat.delete(key);

  // ── El mes anterior, si el analista lo subió ────────────────────────────────
  //
  // Es opcional y por ahora **informativo**: se calcula el mismo recibo teórico
  // sobre el Tabulado del mes pasado y se muestra cuánto se movió el neto de
  // acuerdo. Todavía NO marca diferencia ni pinta el semáforo — falta que Willy
  // defina cuánto movimiento es normal (la antigüedad que cumple un año mueve el
  // neto de forma legítima, y es él quien lo justifica hoy a mano en su planilla).
  // Lo que este casillero permite ya mismo es tener el dato a la vista, que es lo
  // que detecta un AFA mal ajustado después de una paritaria.
  //
  // El archivo es uno solo y el de la primera empresa: las otras dos no se
  // comparan contra él, porque el mismo número de legajo es otra persona.
  const prevRows = mapping?.tab_prevRows || [];
  const prevLegajoCol = mapping?.tab_prev?.empleadoColumn || legajoCol;
  const netoPrevPorLegajo = new Map();
  const ilegiblesPrevPorLegajo = new Map();
  if (prevRows.length > 0) {
    const prevColByCode = buildColByCode(prevRows[0]);
    const prevHeaders   = Object.keys(prevRows[0] || {});
    const prevOsCol     = prevHeaders.find(h => norm(h).toUpperCase() === 'OBRA_SOCIAL');
    const prevConvCol   = prevHeaders.find(h => CONVENIO_HEADERS.includes(norm(h).toUpperCase()));
    const prevPuestoCol = prevHeaders.find(h => PUESTO_HEADERS.includes(norm(h).toUpperCase()));
    for (const [legajo, group] of groupRowsByLegajo(prevRows, prevLegajoCol, { keyFn })) {
      const fichaPrev = lastRow(group);
      const perfil = {
        obraSocial:    prevOsCol ? norm(fichaPrev?.[prevOsCol]) : '',
        aplicaAcuerdo: prevConvCol ? mismoConvenio(fichaPrev?.[prevConvCol]) : true,
        sinAportes:    prevPuestoCol ? esSinAportes(fichaPrev?.[prevPuestoCol]) : false,
        jubilado:      jubiladosDe('tab').has(legajo),
      };
      const ilegibles = celdasIlegibles(group, prevColByCode, cfg.codigos, perfil, { importes: FAMILIAS_DEL_TEORICO });
      if (ilegibles.length > 0) ilegiblesPrevPorLegajo.set(legajo, ilegibles);
      else netoPrevPorLegajo.set(legajo, reciboTeorico(group, prevColByCode, cfg, perfil).neto);
    }
  }

  const rows = [];
  const avisos = [];
  const tolerancia = toNum(cfg.tolerancia) ?? 1;
  const anticiposTapados = [];
  const casosDeTope = [];
  let topeSinSaber = false, topeEnFinal = false;   // `topeEnFinal`: llegó al tope con el SAC de una final, y ahí no se sabe cuál es

  // Las empresas que se cargaron y no se pudieron mirar, con el motivo: van al
  // color y al titular, no sólo a la lista de avisos.
  const empresasSinControlar = [];
  const salteadas = new Set();
  const noSeControlo = (empresa, motivo) => {
    salteadas.add(empresa.key);
    empresasSinControlar.push({ empresa: empresa.label, motivo });
    avisos.push(`${empresa.label}: ${motivo}. Los legajos de esta empresa quedaron sin controlar.`);
  };

  if ((escalaRows || []).length === 0) {
    avisos.push('No llegó la escala salarial del convenio: no se pudo verificar que el básico '
      + 'liquidado sea el de la categoría de cada empleado.');
  }

  for (const nombres of escalaRepetidas.values()) {
    avisos.push(`La escala trae ${nombres.map(n => `«${n}»`).join(' y ')}, que son la misma categoría, con básicos distintos: `
      + 'no se eligió ninguno y los legajos de esa categoría quedaron sin verificar. Dejá una sola fila y volvé a subirla.');
  }

  for (const empresa of empresas) {
    const colByCode = buildColByCode(empresa.rows[0]);
    const c = codigosDe(mapping?.netosConfig, colByCode);
    const cfgEmpresa = { ...cfg, codigos: c };

    // La columna del neto se resuelve por nombre: no tiene código de concepto.
    const headers = Object.keys(empresa.rows[0] || {});
    const netoCol = headers.find(h => NETO_HEADERS.includes(norm(h).toUpperCase()));
    if (!netoCol) {
      noSeControlo(empresa, 'no encontré la columna del neto liquidado (se busca "NETO")');
      continue;
    }
    const grupos = groupRowsByLegajo(empresa.rows, empresa.legajoCol, { keyFn });
    if (grupos.size === 0) {
      noSeControlo(empresa, `no encontré ningún legajo en la columna "${empresa.legajoCol}"`);
      continue;
    }
    const filasAntes = rows.length;
    // Un código de importe que cae en una columna de unidades sumaría cantidades
    // como si fueran pesos. El Tabulado marca esas columnas con el prefijo `UN_`
    // o `U_` después del código, así que se puede avisar en vez de sumarlas.
    for (const familia of ['remuOtros', 'remuSac', 'noRemuOtros', 'noRemuSinAporte', 'noRemuAcuerdo', 'devolverAlNeto', 'anticipoPagado']) {
      for (const code of c[familia] || []) {
        const col = colByCode[code];
        if (col && esColumnaDeUnidades(col)) {
          avisos.push(`${empresa.label}: el concepto ${col} está declarado como importe pero la `
            + 'columna es de unidades (cantidad, no pesos). No se sumó al recibo: revisá el código '
            + 'en la configuración del control.');
        }
      }
    }

    const catCol = headers.find(h => norm(h).toUpperCase() === 'CATEGORIA');
    const osCol  = headers.find(h => norm(h).toUpperCase() === 'OBRA_SOCIAL');
    const convCol = headers.find(h => CONVENIO_HEADERS.includes(norm(h).toUpperCase()));
    const puestoCol = headers.find(h => PUESTO_HEADERS.includes(norm(h).toUpperCase()));
    const altaCol = headers.find(h => FECHA_ALTA.test(norm(h)));
    const hablanDeSac = columnasQueHablanDeSac(headers, colByCode, c, mapping?.netosConfig);
    const sacSinIdentificar = [], sacSinColumna = [], sacSinFecha = [], sacDeFinal = [];
    let hayAlgunSac = false;
    if (!convCol) {
      avisos.push(`${empresa.label}: el Tabulado no trae la columna CONVENIO, así que no se pudo `
        + `distinguir quién está fuera del convenio de ${cfg.convenio}. Se les calculó el recibo `
        + 'con el acuerdo y los adicionales de todos, que a un fuera de convenio le da diferencia.');
    }
    let hayObraSocial = false, hayNoRemu = false;
    const alicuotasAlDoble = [];

    for (const [legajo, group] of grupos) {
      const ficha  = lastRow(group);
      const nombre = empresa.nameCol ? norm(ficha?.[empresa.nameCol]) : '';

      const base   = sum0(group, c.sueldo, colByCode) + sum0(group, c.aCuentaFutAumen, colByCode);
      const netoLiquidado = sumColumn(group, netoCol);

      const obraSocial = osCol ? norm(ficha?.[osCol]) : '';
      const categoria  = catCol ? norm(ficha?.[catCol]) : '';
      const convenio   = convCol ? norm(ficha?.[convCol]) : '';
      const puesto     = puestoCol ? norm(ficha?.[puestoCol]) : '';
      const aplicaAcuerdo = convCol ? mismoConvenio(convenio) : true;
      const sinAportes    = puestoCol ? esSinAportes(puesto) : false;
      // La sospecha la calcula el control; el efecto lo habilita el tilde del
      // Paso 2. Sin confirmar, el legajo sale con diferencia y con el motivo a
      // la vista: el control no se corrige solo con lo que la liquidación hizo.
      const perfilJub  = perfilJubilado(group, colByCode, cfgEmpresa);
      const jubilado   = jubiladosDe(empresa.key).has(legajo);

      // Un legajo sin neto ni base no es un empleado de este control (fila de
      // totales, separador): no se cuenta ni se informa como diferencia.
      const ilegibles = celdasIlegibles(group, colByCode, c, { aplicaAcuerdo, sinAportes, jubilado }, { netoCol });
      if (netoLiquidado === null && base === 0 && ilegibles.length === 0) continue;

      // ── El recibo teórico ──────────────────────────────────────────────────
      const teo = reciboTeorico(group, colByCode, cfgEmpresa,
        { obraSocial, aplicaAcuerdo, sinAportes, jubilado });
      const afiliado       = teo.tasas.afiliado > 0;
      if (alDoble(teo.tasas.jubilacion, cfg.tasas.jubilacion) && alDoble(teo.tasas.ley19032, cfg.tasas.ley19032)) alicuotasAlDoble.push(legajo);
      const aniosAnt       = !aplicaAcuerdo && (c.aniosAntiguedad || []).some(code => hasUnreadable(group, colByCode[code]))
        ? maxCodes(group, c.aniosAntiguedad, colByCode) : teo.anios;
      const antiguedadTeo  = teo.antiguedad;
      const presentismoTeo = teo.presentismo;
      const remuTeo        = teo.remu;
      const noRemuTeo      = teo.noRemu;

      // ── Lo liquidado ───────────────────────────────────────────────────────
      const antiguedadLiq  = sum0(group, c.antiguedad, colByCode);
      const presentismoLiq = sum0(group, c.presentismo, colByCode);
      const remuOtrosLiq   = sum0(group, c.remuOtros, colByCode);
      const noRemuAcdoLiq  = sum0(group, c.noRemuAcuerdo, colByCode);
      const noRemuOtrosLiq = sum0(group, c.noRemuOtros, colByCode);
      const noRemuSinAporteLiq = sum0(group, c.noRemuSinAporte, colByCode);
      hayObraSocial ||= obraSocial !== '';
      hayNoRemu     ||= [noRemuTeo, noRemuAcdoLiq, noRemuOtrosLiq].some(v => isDiff(v, REDONDEO_EPS));

      const sacLiq          = sum0(group, c.remuSac, colByCode);
      const haySac          = isDiff(sacLiq, REDONDEO_EPS);
      const remuMes         = base + antiguedadLiq + presentismoLiq + remuOtrosLiq;
      const remuLiquidado   = remuMes + sacLiq;
      const noRemuLiquidado = noRemuAcdoLiq + noRemuOtrosLiq + noRemuSinAporteLiq;

      const apJub = sumCodes(group, c.apJubilacion, colByCode);
      const baseJubLiquidada = apJub === null || pct(teo.tasas.jubilacion) === 0
        ? null
        : apJub / pct(teo.tasas.jubilacion);

      // ── Lo que el recibo teórico no contempla ──────────────────────────────
      const remuExtra   = (antiguedadLiq - antiguedadTeo)
                        + (presentismoLiq - presentismoTeo)
                        + remuOtrosLiq + sacLiq;
      const noRemuExtra = (noRemuAcdoLiq - noRemuTeo) + noRemuOtrosLiq;

      // Las mismas alícuotas con las que se armó el recibo teórico de ESTE
      // legajo: con las del Paso 2 acá, un empleado sin obra social o con el 1%
      // de AMECYS quedaba explicado con la tasa de otro.
      const aportaOsNoRemu = teo.aportaOsNoRemu;
      const tasaNoRemu = teo.tasaGremial + (aportaOsNoRemu ? pct(t.obraSocialNoRemu) : 0);
      const tasaRemu   = teo.tasaAportes + teo.tasaGremial;

      // ── Tope de la base imponible ──────────────────────────────────────────
      const tope = toNum(cfg.topeBaseImponible);
      const baseImponibleTeo  = teo.baseImponible;
      // El mensual y el SAC se topean por separado (D-185).
      const { dias: diasSac, sinDato } = haySac ? diasDelSac(group, colByCode, c, { period: mapping?.period, altaCol }) : { dias: DIAS_SEMESTRE };
      const topeSac           = tope === null || !haySac ? null : tope * parteDelSac(diasSac);
      const excedenteMes      = tope === null ? 0 : remuMes - Math.min(remuMes, tope);
      const excedenteSac      = topeSac === null ? 0 : sacLiq - Math.min(sacLiq, topeSac);
      const excedenteTope     = excedenteMes + excedenteSac;
      hayAlgunSac ||= haySac;
      if (sinDato === 'columna') sacSinColumna.push(legajo);
      if (sinDato === 'fecha') sacSinFecha.push(legajo);
      if (sinDato === 'final' && topeSac !== null && base > 0 && sacLiq > 0) sacDeFinal.push(legajo);
      // Sólo la parte del excedente que aportan los conceptos del mes: la que ya
      // supera el tope en el recibo teórico está descontada dentro de
      // `retencionesTeo`, y contarla de nuevo acá la restaría dos veces.
      const excedenteExtra    = excedenteMes - (remuTeo - baseImponibleTeo);

      const retencionesTeo = teo.retenciones;
      const netoTeorico    = teo.neto;

      // ── El cruce ───────────────────────────────────────────────────────────
      // El anticipo no es sueldo del mes, así que no cuenta: se devuelve lo descontado y se
      // resta lo pagado. Con los dos en el Tabulado, sólo hasta el menor: lo que uno tiene de
      // más queda en el residuo, porque es una diferencia (Willy, 2026-12-24, D-168).
      const anticipoPagado     = sum0(group, c.anticipoPagado, colByCode);
      const anticipoDescontado = sum0(group, c.anticipoDescontado, colByCode);
      const hayPago      = isDiff(anticipoPagado, REDONDEO_EPS);
      const anticipoFuera = !hayPago ? anticipoDescontado
        : anticipoPagado > 0 && anticipoDescontado > 0 ? Math.min(anticipoPagado, anticipoDescontado) : 0;
      const parte = (total) => (total === 0 ? 0 : anticipoFuera / total);
      const ajustesAlNeto = [
        ...(c.devolverAlNeto || []).map(code => ({ code,
          factor: (c.anticipoDescontado || []).includes(code) ? parte(anticipoDescontado) : 1 })),
        ...(c.anticipoPagado || []).map(code => ({ code, factor: -parte(anticipoPagado) })),
      ];
      // Qué descuentos se sumaron de vuelta, uno por uno: el analista tiene que
      // poder ver que el anticipo que le falta al neto es el que él cargó.
      let devuelto = 0;
      const devueltoDetalle = ajustesAlNeto.map(({ code, factor }) => {
        const col = colByCode[code];
        if (!col || esColumnaDeUnidades(col)) return null;
        const total = sumColumn(group, col) ?? 0;
        const v = total * factor;
        devuelto += v;
        if (Math.abs(v) <= REDONDEO_EPS) return null;
        const label = (CODE_LABELS[code] || String(col).replace(/^\d+[-_]/, ''))
          + (isDiff(Math.abs(v) - Math.abs(total), REDONDEO_EPS) ? ` (de un total de ${fmt(total)})` : '');
        return { code, label, importe: v,
          ...((c.anticipoPagado || []).includes(code) ? { pagado: true } : {}) };
      }).filter(Boolean);
      const netoAjustado = netoLiquidado === null ? null : netoLiquidado + devuelto;

      // El excedente del tope no aportó, así que sube el neto en esa proporción.
      const efectoTope = (excedenteExtra + excedenteSac) * teo.tasaAportes;
      // Los no remunerativos sin aportes entran enteros: no se les descuenta
      // nada, y cobrarles el 2,5% gremial dejaba ese 2,5% como diferencia.
      const explicado  = remuExtra * (1 - tasaRemu) + noRemuExtra * (1 - tasaNoRemu)
                       + noRemuSinAporteLiq + efectoTope;

      const residuo = netoAjustado === null ? null : netoAjustado - netoTeorico - explicado;
      // El neto que este legajo TENDRÍA que haber cobrado con lo que pasó en el
      // mes: es el que se compara de verdad contra el liquidado, y el que hace
      // legible la cascada (teórico → conceptos del mes → esperado → liquidado).
      const netoEsperado = netoTeorico + explicado;
      const difAnticipo = anticipoPagado - anticipoDescontado;
      const anticipoDistinto = hayPago && isDiff(difAnticipo, tolerancia)
        ? { pagado: anticipoPagado, descontado: anticipoDescontado,
            resto: residuo === null || !isDiff(residuo - difAnticipo, tolerancia) ? 0 : residuo - difAnticipo } : null;
      if (anticipoDistinto && ilegibles.length === 0 && residuo !== null && !isDiff(residuo, tolerancia)) anticiposTapados.push(`${legajo} (${empresa.label})`);
      const cascada = cascadaDelMes(group, colByCode, cfgEmpresa, {
        tasaRemu, tasaNoRemu, tasaAportes: teo.tasaAportes,
        antiguedadLiq, antiguedadTeo, presentismoLiq, presentismoTeo,
        noRemuAcdoLiq, noRemuTeo, excedenteExtra, excedenteSac,
      });

      // Verificación de la escala: el básico liquidado tiene que ser el de la
      // categoría. Se prueba contra todas las columnas de la escala y se informa
      // con cuál coincidió — elegir "la del mes" a mano compara contra la escala
      // equivocada sin que nada avise.
      const sueldoLiq = sum0(group, c.sueldo, colByCode);
      const escala    = escalaByCat.get(categoriaKey(categoria)) || null;
      let escalaMatch = null;
      if (escala) {
        for (const [col, valor] of Object.entries(escala.basicos)) {
          if (!isDiff(valor - sueldoLiq, REDONDEO_EPS)) { escalaMatch = col; break; }
        }
      }

      // Cuánto se movió el neto de acuerdo respecto del mes pasado. `null` = no se
      // subió el mes anterior, o ese legajo no estaba en él (un alta): las dos
      // cosas son «no hay con qué comparar», nunca cero.
      const netoTeoricoPrev = empresa.key === 'tab' && netoPrevPorLegajo.has(legajo)
        ? netoPrevPorLegajo.get(legajo) : null;
      const variacionMes    = netoTeoricoPrev === null ? null : netoTeorico - netoTeoricoPrev;

      const row = {
        legajo, nombre, empresa: empresa.label, categoria, obraSocial, afiliado,
        convenio, aplicaAcuerdo, puesto, sinAportes, tasas: teo.tasas, noRemuSinAporteLiq,
        perfilJubilado: perfilJub, jubilado,
        netoTeoricoPrev, variacionMes,
        aniosAntiguedad: aniosAnt,
        base, sueldoLiq,
        antiguedadTeo, antiguedadLiq,
        presentismoTeo, presentismoLiq,
        remuTeo, remuLiquidado, noRemuTeo, noRemuLiquidado,
        retencionesTeo, netoTeorico,
        netoLiquidado, devuelto, netoAjustado,
        explicado, residuo, netoEsperado, cascada, devueltoDetalle,
        ...(anticipoDistinto ? { anticipoDistinto } : {}),
        ...(haySac ? { sac: { importe: sacLiq, dias: diasSac, tope: topeSac, ...(sinDato ? { sinDato } : {}) } } : {}),
        ...(empresa.key === 'tab' && ilegiblesPrevPorLegajo.has(legajo) ? { ilegiblesPrev: ilegiblesPrevPorLegajo.get(legajo) } : {}),
        excedenteTope, efectoTope,
        baseJubLiquidada,
        escalaEsperada: escala ? escala.categoria : null,
        escalaMatch,
        escalaOk: !escala ? null : escalaMatch !== null,
        detalle: detalleDeExtras(group, colByCode, c),
      };
      if (ilegibles.length > 0) {
        row.ilegibles = ilegibles;
        if (ilegibles.some(i => i.col !== netoCol)) {
          for (const k of IMPORTES_DEL_RECIBO) row[k] = null;
          Object.assign(row, { cascada: [], detalle: [], devueltoDetalle: [] });
          delete row.anticipoDistinto;
          delete row.sac;
          if ((c.sueldo || []).some(code => hasUnreadable(group, colByCode[code]))) Object.assign(row, { sueldoLiq: null, escalaMatch: null, escalaOk: null });
        }
        avisos.push(`${empresa.label}, legajo ${legajo}: no se puede leer ${textoDeIlegibles(ilegibles)}. `
          + 'Quedó sin comparar. Corregilo en el Tabulado y volvé a ejecutar.');
      }
      // Las marcas se calculan sobre la fila ya armada: son una lectura de lo
      // que quedó, no un dato más que haya que ir a buscar al Tabulado.
      row.marcas = marcasDelLegajo(row, cfg);
      rows.push(row);
      if (row.ilegiblesPrev) {
        avisos.push(`${empresa.label}, legajo ${legajo}: en el Tabulado del mes anterior no se puede leer `
          + `${textoDeIlegibles(row.ilegiblesPrev)}. No se comparó su neto teórico contra el del mes pasado.`);
      }
      if (row.baseJubLiquidada === null) continue;
      if (conSacSinIdentificar(group, hablanDeSac, sacLiq)) sacSinIdentificar.push(...hablanDeSac.filter(col => isDiff(sumReadable(group, col), REDONDEO_EPS)));
      else {
        const caso = { base: row.baseJubLiquidada, mes: remuMes, sac: haySac ? sacLiq : 0, dias: diasSac };
        if (sinDato === 'final') topeEnFinal ||= caso.base > 0 && llegoAlTope(caso);
        else casosDeTope.push(caso);
      }
    }
    if (!hayObraSocial && hayNoRemu && norm(cfg.obraSocialConAporteNoRemu) && pct(cfg.tasas.obraSocialNoRemu) > 0) {
      avisos.push(`${empresa.label}: el Tabulado ${osCol ? 'trae vacía' : 'no trae'} la columna OBRA_SOCIAL, así que no se supo a quién se le `
        + `descuenta obra social sobre lo no remunerativo (los de la obra social ${norm(cfg.obraSocialConAporteNoRemu)}). `
        + 'A nadie se le calculó ese descuento, y a los que lo tienen les da diferencia. Bajá el Tabulado con esa columna.');
    }
    if (alicuotasAlDoble.length > 0) {
      const cuales = alicuotasAlDoble.slice(0, 5).join(', ') + (alicuotasAlDoble.length > 5 ? ` y ${alicuotasAlDoble.length - 5} más` : '');
      avisos.push(`${empresa.label}: el Tabulado trae la jubilación y la ley 19.032 al doble (o más) de lo configurado en ${alicuotasAlDoble.length === 1 ? 'el legajo' : 'los legajos'} ${cuales}. `
        + 'El recibo se calculó con lo que dice el archivo, así que la diferencia puede venir de ahí: revisá todos los porcentajes de esas filas en el Tabulado, corregilos y volvé a ejecutar.');
    }
    if (!hayAlgunSac && sacSinIdentificar.length > 0) {
      topeSinSaber = true;
      avisos.push(`${empresa.label}: el Tabulado trae ${[...new Set(sacSinIdentificar)].slice(0, 3).join(', ')} y no encontré el concepto que paga el SAC. `
        + 'Sin saber cuál es, no se le puede aplicar su propio tope. Decilo en el Paso 2, en «Conceptos que el control no contempla».');
    }
    if (sacSinColumna.length > 0) {
      avisos.push(`${empresa.label}: el Tabulado no trae los días del SAC ni la fecha de ingreso. A todos se les tomó el semestre entero para el tope `
        + 'del SAC: el que ingresó en el semestre y lo pasó puede salir con diferencia.');
    }
    if (sacDeFinal.length > 0) {
      avisos.push(`${empresa.label}: el Tabulado no trae los días del SAC pagado en una final o fuera de junio y diciembre. Pasa con ${legajosN(sacDeFinal.length)} (${sacDeFinal.slice(0, 20).join(', ')}${sacDeFinal.length > 20 ? '…' : ''}). `
        + 'Para el tope se les tomó el semestre entero: si pasan el tope, puede quedar una diferencia que no es de la liquidación.');
    }
    if (sacSinFecha.length > 0) {
      avisos.push(`${empresa.label}: no se puede leer la fecha de ingreso de ${legajosN(sacSinFecha.length)} con SAC (${sacSinFecha.slice(0, 20).join(', ')}${sacSinFecha.length > 20 ? '…' : ''}). `
        + 'Para el tope del SAC se les tomó el semestre entero.');
    }
    if (rows.length === filasAntes) {
      noSeControlo(empresa, 'ningún legajo trae neto ni sueldo');
    }
  }

  // Cuántas empresas se miraron de verdad. Sin esto, una corrida con un solo
  // archivo se lee igual que una con los tres y "sin diferencias" pasaría por
  // "revisé a todos" (D-036).
  const controladas = empresas.filter(e => !salteadas.has(e.key));
  if (controladas.length > 0 && controladas.length < 3) {
    avisos.unshift(
      `${controladas.length === 1 ? 'Se controló 1 empresa' : `Se controlaron ${controladas.length} empresas`}`
      + ` de las 3 del grupo (${controladas.map(e => e.label).join(', ')}).`
      + ' Los legajos de las otras no se miraron.'
    );
  }

  // El tope detectado del propio archivo, para mostrarlo siempre. Si el analista
  // ya declaró uno, se informan los dos: el que se usó y el que el archivo sugiere.
  const topeDetectado = detectTope(casosDeTope);
  const topeUsado     = toNum(cfg.topeBaseImponible);

  if (topeUsado === null && topeDetectado !== null) {
    avisos.push(
      `La liquidación aplicó un tope a la base de aportes (${fmt(topeDetectado)}) y el control corrió `
      + 'sin tope, así que esos legajos van a mostrar diferencia. Cargá el tope en la configuración '
      + 'del control y volvé a ejecutar.'
      + (rows.some(r => r.sac) ? ' Es el del mes: para el SAC, el control usa la mitad.' : '')
    );
  } else if (topeUsado !== null && topeDetectado !== null && rows.some(r => r.sac) && isDiff(topeUsado - topeDetectado, 1)) {
    avisos.push(`El tope cargado es ${fmt(topeUsado)} y, por los aportes retenidos, la liquidación usó ${fmt(topeDetectado)} para el mes. `
      + 'Cargá el del mes solo, sin sumarle el del SAC: para el SAC, el control usa la mitad.');
  }

  if (anticiposTapados.length > 0) {
    avisos.push(`El anticipo pagado no coincide con el descontado, y otra diferencia del mismo importe lo compensa, en ${
      anticiposTapados.length === 1 ? 'el legajo' : `${anticiposTapados.length} legajos:`} ${anticiposTapados.join(', ')}. `
      + 'El neto cierra, así que no cuenta como diferencia: miralo.');
  }

  if (prevRows.length === 0) {
    avisos.push('No se cargó el Tabulado del mes anterior, así que no se comparó si el neto de '
      + 'acuerdo de cada legajo se movió respecto del mes pasado.');
  } else if (controladas.some(e => e.key !== 'tab')) {
    avisos.push(`El Tabulado del mes anterior se comparó sólo contra ${empresaLabels.tab || 'Empresa 1'}: en las otras `
      + 'empresas el mismo número de legajo es otra persona.');
  }

  return {
    rows,
    avisos,
    sinContemplar: conceptosSinContemplar(controladas, { keyFn, config: mapping?.netosConfig }).filter(x => !x.tratamiento),
    tienePrev: prevRows.length > 0,
    // De qué mes es, según el propio archivo: los rótulos lo nombran (D-226). `null` si no lo dice.
    mesAnterior: mapping?.tab_prevMeta?.period || null,
    empresas: controladas.map(e => e.label),
    empresasSinControlar,
    escalaCargada: (escalaRows || []).length > 0,
    ...(escalaRepetidas.size > 0 ? { escalaRepetida: true } : {}),
    config: cfg,
    topeUsado,
    topeDetectado,
    ...(topeSinSaber ? { topeSinSaber } : {}),
    ...(topeDetectado === null && topeEnFinal ? { topeEnFinal } : {}),
    tolerancia: toNum(cfg.tolerancia) ?? 1,
    period: mapping?.period || null,
    // El modo de clave de legajo del cliente (D-038), guardado con los
    // resultados: el `summarize` publica las claves de las unidades con
    // diferencia para los cortes cruzados del Resumen, y ahí la clave tiene
    // que ser la MISMA que usan los otros controles del run.
    legajoKeyMode: mapping?.legajoKeyMode ?? null,
    // El puente del Resumen: Neto teórico → + Explicado por el mes → + Sin
    // explicar → Neto liquidado. Se agrega ACÁ, en el run(), desde los mismos
    // `netoTeorico` / `explicado` / `residuo` por legajo que ya se calcularon —
    // el tablero no recalcula nada.
    bridge: bridgeDelRun(rows),
  };
}

/**
 * El puente del Resumen, agregado sobre las filas del run.
 *
 * **Sólo entran los legajos comparables** (los que tienen neto liquidado). El
 * legajo sin neto no se resta contra nada: se informa aparte, con su importe y
 * su lado, que es la regla de D-086 aplicada acá. Con esos legajos adentro, los
 * cuatro pasos no cerrarían y el analista descarta la pantalla entera.
 *
 * Los cuatro pasos cierran al centavo porque por legajo vale, por construcción:
 *   netoAjustado = netoTeorico + explicado + residuo
 * El tercer paso va con el **signo** (la suma de los residuos, no de sus valores
 * absolutos): es lo que hace que el puente cierre contra la fila TOTAL de la
 * Planilla. El bruto —los dos signos sumados— lo dice el bloque "Para qué lado",
 * que es donde significa algo.
 */
function bridgeDelRun(rows) {
  const comparables = rows.filter(r => r.residuo !== null);
  if (comparables.length === 0) return null;

  const suma = (get) => comparables.reduce((s, r) => s + (get(r) || 0), 0);
  const teorico   = suma(r => r.netoTeorico);
  const explicado = suma(r => r.explicado);
  const residuo   = suma(r => r.residuo);
  const liquidado = suma(r => r.netoAjustado);

  // El que tiene un concepto ilegible no entra acá: no se sabe por cuánto queda afuera. Lo dicen el titular y el aviso.
  const sinComparar = rows.filter(r => r.residuo === null && r.netoTeorico !== null);
  const porque = sinComparar.some(conIlegible) ? 'sin comparar' : 'sin neto liquidado';
  const pctSinExplicar = teorico !== 0 ? (Math.abs(residuo) / Math.abs(teorico)) * 100 : null;

  return {
    steps: [
      { label: 'Neto teórico',            amount: teorico,   note: 'remun + no rem − ret',              tone: 'ink' },
      { label: '+ Explicado por el mes',  amount: explicado, note: 'licencias, altas, ajustes del mes', tone: 'accent' },
      { label: '+ Sin explicar',          amount: residuo,   note: 'neto de los dos signos',            tone: 'error' },
      { label: 'Neto liquidado',          amount: liquidado, note: 'lo que se pagó',                    tone: 'ink' },
    ],
    proportion: {
      parts: [
        { tone: 'neutral', amount: Math.abs(teorico),   label: 'Neto teórico' },
        { tone: 'accent',  amount: Math.abs(explicado), label: 'Explicado por el mes' },
        { tone: 'error',   amount: Math.abs(residuo),   label: 'Sin explicar' },
      ],
      note: pctSinExplicar === null
        ? null
        : `Lo sin explicar es el ${pctSinExplicar.toLocaleString('es-AR', {
            minimumFractionDigits: 2, maximumFractionDigits: 2,
          })} % del neto teórico del mes.`,
    },
    uncompared: sinComparar.length === 0 ? null : {
      label: sinComparar.length === 1
        ? `1 legajo ${porque}, por`
        : `${sinComparar.length} legajos ${porque}, por`,
      amount: sinComparar.reduce((s, r) => s + (r.netoTeorico || 0), 0),
    },
  };
}

/** Los conceptos del mes que explican la diferencia, con nombre y código. */
function detalleDeExtras(group, colByCode, codigos) {
  const out = [];
  for (const tipo of ['remuOtros', 'remuSac', 'noRemuOtros', 'noRemuSinAporte']) {
    for (const code of codigos[tipo] || []) {
      const col = colByCode[code];
      if (!col || esColumnaDeUnidades(col)) continue;
      const v = sumColumn(group, col);
      if (v === null || Math.abs(v) <= REDONDEO_EPS) continue;
      out.push({
        code,
        label: CODE_LABELS[code] || String(col).replace(/^\d+[-_]/, ''),
        importe: v,
        remunerativo: tipo === 'remuOtros' || tipo === 'remuSac',
      });
    }
  }
  return out;
}

/**
 * La cascada del residuo, renglón por renglón.
 *
 * El control ya sabía CUÁNTO explicaban los conceptos del mes; esto dice de
 * dónde sale cada peso de ese número. Cada renglón lleva su importe liquidado,
 * la alícuota que le corresponde y el efecto que tiene sobre el neto —lo que
 * queda después de los aportes—, que es lo único comparable contra el neto.
 *
 * **La suma de los efectos es, al centavo, `explicado`.** Es lo que hace que la
 * pantalla se pueda leer de arriba abajo y cierre: si el desglose no suma lo
 * mismo que el número que usa el cruce, el analista descarta la pantalla entera.
 * Está escrito como assert en `tests/controlNetosControl.test.js`.
 */
function cascadaDelMes(group, colByCode, cfg, ctx) {
  const { tasaRemu, tasaNoRemu, antiguedadLiq, antiguedadTeo, presentismoLiq,
          presentismoTeo, noRemuAcdoLiq, noRemuTeo, excedenteExtra, excedenteSac, tasaAportes } = ctx;
  const c = cfg.codigos;
  const out = [];

  const push = (label, code, tipo, importe, tasa, efecto) => {
    if (Math.abs(importe) <= REDONDEO_EPS && Math.abs(efecto) <= REDONDEO_EPS) return;
    out.push({ label, code, tipo, importe, tasa, efecto });
  };

  const porFamilia = (familia, tipo, tasa) => {
    for (const code of c[familia] || []) {
      const col = colByCode[code];
      if (!col || esColumnaDeUnidades(col)) continue;
      const v = sumColumn(group, col);
      if (v === null) continue;
      push(CODE_LABELS[code] || String(col).replace(/^\d+[-_]/, ''), code, tipo, v, tasa, v * (1 - tasa));
    }
  };

  porFamilia('remuOtros',       'Remunerativo',                 tasaRemu);
  porFamilia('remuSac',         'Remunerativo (SAC)',           tasaRemu);
  porFamilia('noRemuOtros',     'No remunerativo',              tasaNoRemu);
  porFamilia('noRemuSinAporte', 'No remunerativo sin aportes',  0);

  // Lo que el recibo teórico daba por sentado y el mes movió: una licencia baja
  // el sueldo y con él la antigüedad y el presentismo. Sin estos tres renglones
  // la cuenta no cierra y el analista no puede ver por qué.
  const difAnt  = antiguedadLiq  - antiguedadTeo;
  const difPres = presentismoLiq - presentismoTeo;
  const difNr   = noRemuAcdoLiq  - noRemuTeo;
  push(difAnt < 0 ? 'Antigüedad no liquidada este mes' : 'Antigüedad liquidada por encima del teórico',
    c.antiguedad?.[0], 'Remunerativo', difAnt, tasaRemu, difAnt * (1 - tasaRemu));
  push(difPres < 0 ? 'Presentismo no liquidado este mes' : 'Presentismo liquidado por encima del teórico',
    c.presentismo?.[0], 'Remunerativo', difPres, tasaRemu, difPres * (1 - tasaRemu));
  push(difNr < 0 ? 'Acuerdo no remunerativo no liquidado este mes'
                 : 'Acuerdo no remunerativo liquidado por encima del teórico',
    null, 'No remunerativo', difNr, tasaNoRemu, difNr * (1 - tasaNoRemu));

  // El excedente del tope no aportó, así que sube el neto en esa proporción.
  push('Excedente del tope de aportes', null, 'Sin aportes por el tope',
    excedenteExtra, tasaAportes, excedenteExtra * tasaAportes);
  push('Excedente del tope del SAC', null, 'Sin aportes por el tope',
    excedenteSac, tasaAportes, excedenteSac * tasaAportes);

  return out;
}

const ANTICIPO_DISTINTO = 'Anticipo pagado y descontado por importes distintos';
/** El mes con que se compara, por su nombre si el Tabulado lo dice. */
const elMesAnterior = (results) => periodToLabel(results.mesAnterior) || 'el mes anterior';

const PREV_ILEGIBLE = 'El mes anterior no se puede leer';

const textoDelAnticipo = ({ anticipoDistinto: a }) => `Se le pagó un anticipo de ${fmt(a.pagado)} y se le descontó ${fmt(a.descontado)}: `
  + (a.pagado > a.descontado ? `faltan descontar ${fmt(a.pagado - a.descontado)}` : `se descontaron ${fmt(a.descontado - a.pagado)} de más`)
  + (a.resto ? `. Eso no explica toda la diferencia: quedan ${fmt(a.resto)} por otra causa` : '');

/** Las marcas de la ficha: lo que hay que saber del legajo antes de mirar los números. */
function marcasDelLegajo(r, cfg) {
  const m = [];
  if (conIlegible(r))       m.push({ label: 'Un importe no se puede leer', tone: 'warn' });
  else if (r.residuo === null) m.push({ label: 'Sin neto liquidado',     tone: 'warn' });
  if (fueraDeEscala(r))     m.push({ label: 'Básico fuera de escala',    tone: 'warn' });
  if (escalaSinVerificar(r)) m.push({ label: 'Básico sin verificar',     tone: 'warn' });
  if (r.escalaOk === true)  m.push({ label: `Básico en escala (${r.escalaMatch})`, tone: 'neutral' });
  if (r.excedenteTope > REDONDEO_EPS) m.push({ label: 'Topeó aportes',   tone: 'info' });
  if (!r.aplicaAcuerdo)     m.push({ label: `Fuera del convenio de ${cfg.convenio}`, tone: 'info' });
  if (r.sinAportes)         m.push({ label: 'Sin aportes por su puesto', tone: 'info' });
  if (r.jubilado)           m.push({ label: 'Jubilado confirmado',       tone: 'info' });
  if (r.anticipoDistinto)   m.push({ label: ANTICIPO_DISTINTO, tone: 'warn' });
  if (r.perfilJubilado && !r.jubilado) m.push({ label: 'Perfil de jubilado sin confirmar', tone: 'warn' });
  if (r.afiliado)           m.push({ label: `Afiliado ${fmt(r.tasas.afiliado)} %`, tone: 'info' });
  const n = r.cascada.length;
  // Con un concepto que no se puede leer no se armó el recibo: no se sabe si tuvo conceptos del mes.
  if (r.netoTeorico !== null) m.push(n === 0
    ? { label: 'Sin conceptos del mes', tone: 'muted' }
    : { label: `${n} ${n === 1 ? 'concepto' : 'conceptos'} del mes`, tone: 'info' });
  if (r.ilegiblesPrev) m.push({ label: PREV_ILEGIBLE, tone: 'muted' });
  else if (r.netoTeoricoPrev === null) m.push({ label: 'Sin mes anterior cargado', tone: 'muted' });
  return m;
}

// ── Qué se pudo controlar y qué no ───────────────────────────────────────────

/**
 * ¿Este básico quedó sin verificar? Es el del convenio cuya categoría no está en
 * la escala (o no llegó la escala). Al de fuera de convenio no se le pide: esa
 * escala no es la suya, ni al que tiene el sueldo ilegible, que ya se avisa. `undefined` es una corrida vieja, no un dato que falte.
 */
const escalaSinVerificar = (r) => r.escalaOk === null && r.aplicaAcuerdo !== false && r.sueldoLiq !== null;

/** Vale cero de verdad: `null` es que no hay dato. */
const enCero = (v) => typeof v === 'number' && Math.abs(v) <= REDONDEO_EPS;

/**
 * ¿Su básico no es el de la escala, y tendría que serlo? No se le pide al de fuera de convenio (esa escala no
 * es la suya) ni al que no cobró sueldo en el mes: neto 0, o sólo el anticipo.
 */
const fueraDeEscala = (r) => r.escalaOk === false && r.aplicaAcuerdo !== false
  && !(enCero(r.sueldoLiq) && (enCero(r.netoLiquidado) || soloAnticipo(r)));

/** ¿Todo lo que cobró es el anticipo? Si se descontó por el mismo importe, el neto ya es cero. */
const soloAnticipo = (r) => !!r.anticipoDistinto
  && enCero(r.netoLiquidado - (r.anticipoDistinto.pagado - r.anticipoDistinto.descontado));

/**
 * Los básicos fuera de escala, separados por lo que significan. Un caso suelto suele ser un sueldo proporcional
 * (licencia, alta o baja a mitad de mes): se informa y no cambia el color, porque pasa todos los meses. Media
 * categoría o más afuera es otra cosa: la paritaria no se aplicó, y eso no puede salir en verde.
 */
function basicosFueraDeEscala(rows) {
  const porCategoria = new Map();
  for (const r of rows) {
    const fuera = fueraDeEscala(r);
    // Cuentan sólo los que se pudieron verificar: los demás no dicen nada de la categoría.
    if (!fuera && !(r.escalaOk === true && r.aplicaAcuerdo !== false)) continue;
    const key = categoriaKey(r.categoria);
    let c = porCategoria.get(key);
    if (!c) porCategoria.set(key, c = { categoria: r.categoria, total: 0, fuera: [] });
    c.total++;
    if (fuera) c.fuera.push(r);
  }
  const conCasos = [...porCategoria.values()].filter(c => c.fuera.length > 0);
  const esMasiva = c => c.fuera.length * 2 >= c.total;
  const categorias = conCasos.filter(esMasiva);
  return {
    categorias,
    masivos: categorias.flatMap(c => c.fuera),
    sueltos: conCasos.filter(c => !esMasiva(c)).flatMap(c => c.fuera),
  };
}

const SUELE_SER_PROPORCIONAL = 'suele ser un sueldo proporcional por licencia, alta o baja';

/** Las categorías afectadas, con cuántos legajos de cada una. */
function nombresDeCategorias(categorias) {
  const MAX = 5;
  const nombres = categorias.slice(0, MAX).map(c => `${c.categoria} (${c.fuera.length} de ${c.total})`).join(', ');
  const resto = categorias.length - MAX;
  return resto > 0 ? `${nombres} y ${resto} más` : nombres;
}

/**
 * ¿Llegó la escala? Una corrida guardada antes de que se anotara no lo dice: se deduce de si alguna fila
 * encontró su categoría.
 */
const llegoLaEscala = (results) => results.escalaCargada ?? results.rows.some(r => r.escalaOk != null);

/** Por qué hay básicos sin verificar. */
const motivoEscala = (results) => (!llegoLaEscala(results) ? 'no llegó la escala'
  : results.escalaRepetida ? 'su categoría no está en la escala, o está dos veces con básicos distintos'
  : 'su categoría no está en la escala');

const legajosN = (n) => `${n} ${n === 1 ? 'legajo' : 'legajos'}`;
const conceptosN = (n) => `${n} ${n === 1 ? 'concepto' : 'conceptos'}`;

/**
 * El balance de la corrida: lo usan el color, el titular, el veredicto y los
 * contadores, para que ninguno diga "todo cierra" por su cuenta.
 */
function balanceDe(results) {
  const rows = results.rows;
  const comparados   = rows.filter(r => r.residuo !== null).length;
  const ilegibles    = rows.filter(conIlegible).length;
  const sinNeto      = rows.length - comparados - ilegibles;
  const escala       = basicosFueraDeEscala(rows);
  const masivos      = escala.masivos.length;
  const sinVerificar = rows.filter(escalaSinVerificar).length;
  const sinEmpresa   = results.empresasSinControlar || [];

  const pendientes = [];
  if (sinEmpresa.length > 0) {
    pendientes.push(`${sinEmpresa.length === 1 ? 'no se controló' : 'no se controlaron'} ${sinEmpresa.map(e => e.empresa).join(' ni ')}`);
  }
  if (ilegibles > 0) pendientes.push(`${legajosN(ilegibles)} sin comparar por un importe que no se puede leer`);
  if (sinNeto > 0) pendientes.push(`${legajosN(sinNeto)} sin neto para comparar`);
  if (masivos > 0) {
    pendientes.push(`${legajosN(masivos)} con el básico fuera de la escala del convenio en `
      + `${nombresDeCategorias(escala.categorias)}: fijate si se aplicó la paritaria`);
  }
  if (sinVerificar > 0) {
    pendientes.push(`${legajosN(sinVerificar)} con el básico sin verificar (${motivoEscala(results)})`);
  }
  // Va aparte de lo pendiente: se dice, pero no cambia el color.
  const sueltos = escala.sueltos.length;
  const notaSueltos = sueltos === 0 ? null
    : `${legajosN(sueltos)} con el básico fuera de la escala: ${SUELE_SER_PROPORCIONAL} `
      + (sueltos === 1 ? '(miralo)' : '(miralos)');
  const conImporte = (results.sinContemplar || []).filter(x => !x.dudoso);
  const notas = [notaSueltos, conImporte.length === 0 ? null
    : `${conceptosN(conImporte.length)} con importe que el control no contempla: `
      + `${conImporte.slice(0, 3).map(x => x.titulo).join(', ')}${conImporte.length > 3 ? ` y ${conImporte.length - 3} más` : ''}`]
    .filter(Boolean);
  return { comparados, ilegibles, sinNeto, escala, masivos, sueltos, notaSueltos, conImporte, notas, sinVerificar, sinEmpresa, pendientes };
}

/** Por qué no se pudo comparar ni un neto. */
function motivoDeNada({ sinEmpresa, sinNeto, ilegibles }) {
  if (sinEmpresa.length > 0) return sinEmpresa.map(e => `${e.empresa}: ${e.motivo}`).join('; ');
  if (ilegibles > 0) return `${legajosN(ilegibles)} sin comparar por un importe que no se puede leer en el Tabulado`;
  return sinNeto > 0 ? 'ningún legajo trae el neto liquidado en el Tabulado'
    : 'el Tabulado no trajo ningún legajo con neto. Revisá si es el archivo correcto y cómo se llama la columna del neto';
}

// ── Resumen para la tarjeta ──────────────────────────────────────────────────

export function summarizeControlNetos(results) {
  if (!results || results.error) {
    // Falta un archivo o un dato: no se controló nada. "Sin controlar", como los demás — no un rojo, que dice "hay diferencias".
    return { status: 'error', sinControlar: true, headline: results?.error || 'El control no pudo ejecutarse.', insights: [], unit: null };
  }

  const tol  = results.tolerancia;
  const rows = results.rows;
  const { unitsWithDiff, diffTotalAmount, worstCase } = diffStats(
    rows,
    [{ key: 'residuo', get: r => r.residuo, threshold: tol }],
    (r) => `Legajo ${r.legajo}`,
  );

  const balance = balanceDe(results);
  const { comparados, ilegibles, sinNeto, masivos, sueltos, notas, conImporte, sinVerificar, sinEmpresa, pendientes } = balance;

  // La tarjeta colapsada pinta badges, no frases: cada insight es
  // `{ type, label, value }` y un string suelto sale como "undefined undefined".
  // Lo que necesita prosa (el tope usado, las empresas que faltaron, el mes
  // anterior) va a los chequeos de la pantalla de resultados, que tienen lugar.
  const insights = [
    { type: unitsWithDiff > 0 ? 'warning' : 'success',
      label: unitsWithDiff === 1 ? 'legajo con diferencia sin explicar'
                                 : 'legajos con diferencia sin explicar',
      value: unitsWithDiff },
    { type: 'info',
      label: comparados === 1 ? 'legajo controlado' : 'legajos controlados',
      value: comparados },
  ];
  if (masivos + sueltos > 0) {
    insights.push({ type: masivos > 0 ? 'warning' : 'info', label: 'con el básico fuera de escala', value: masivos + sueltos });
  }
  if (sinVerificar > 0) {
    insights.push({ type: 'warning', label: 'con el básico sin verificar', value: sinVerificar });
  }
  if (ilegibles > 0) {
    insights.push({ type: 'warning', label: 'con un importe que no se puede leer', value: ilegibles });
  }
  if (sinNeto > 0) {
    insights.push({ type: 'warning', label: 'sin neto para comparar', value: sinNeto });
  }
  if (conImporte.length > 0) {
    insights.push({ type: 'info', label: 'con importe y sin contemplar', value: conceptosN(conImporte.length) });
  }
  if (sinEmpresa.length > 0) {
    insights.push({ type: 'warning',
      label: sinEmpresa.length === 1 ? 'empresa sin controlar' : 'empresas sin controlar',
      value: sinEmpresa.length });
  }

  const status = unitsWithDiff === 0 && pendientes.length === 0 ? 'success' : 'warning';
  const cierre = unitsWithDiff > 0
    ? `${unitsWithDiff} de ${comparados} legajos con diferencia sin explicar.`
    : comparados === 1 ? 'El neto comparado cierra contra el recibo teórico.'
    : `Los ${comparados} netos comparados cierran contra el recibo teórico.`;

  return {
    status,
    headline: comparados === 0 ? `No se pudo controlar ningún neto: ${motivoDeNada(balance)}.`
      : (pendientes.length > 0 ? `${cierre} Para revisar: ${pendientes.join('; ')}.`
        : unitsWithDiff > 0 ? cierre
        : rows.length === 1 ? 'El neto cierra contra el recibo teórico.' : `Los ${rows.length} netos cierran contra el recibo teórico.`)
        + (notas.length > 0 ? ` Además, ${notas.join('; ')}.` : ''),
    insights,
    unit: 'legajo',
    // Sobre los que se pudieron comparar: el que no trae neto va en "Sin comparar", no como uno que cerró.
    unitsTotal: comparados,
    unitsWithDiff,
    unitsUncompared: sinNeto + ilegibles,
    ...coverageFlags({ compared: comparados, uncompared: sinNeto + ilegibles + sinVerificar + sinEmpresa.length }),
    // La paritaria sin aplicar no mueve el neto (se compensa con el AFA): sin este piso el control la
    // detectaba y salía en verde igual.
    ...(comparados > 0 && masivos > 0 ? { semaforoFloor: 'warn' } : {}),
    warnText: masivos > 0 ? `${masivos} con el básico fuera de escala`
      : pendientes.length > 0 ? 'quedó algo sin comparar' : null,
    diffTotalAmount,
    worstCase,
    contextNote: [`Tolerancia ${fmt(tol)}`, ...pendientes, ...notas].join(' · '),
    resumen: resumenDelControl(results, tol),
  };
}

// ── El sub-objeto que dibuja el tablero del Resumen ─────────────────────────
//
// `resumenStats` agrupa y suma; **quién tiene diferencia ya lo decidió acá**, con
// la tolerancia de este control: las filas que le pasamos son las que
// `diffStats` cuenta en `unitsWithDiff`, ni una más.

/**
 * El rubro causante de un legajo con diferencia.
 *
 * **Sólo lo que el control PUEDE afirmar.** El residuo es, por definición, lo
 * que los conceptos del mes no explican: no se puede descomponer en rubros a
 * partir de la cascada —la cascada es justamente lo EXPLICADO, y atribuirle la
 * diferencia diría lo contrario de lo que pasó—. Lo que sí es una causa son las
 * marcas que el propio control detecta y que mueven el neto teórico: un básico
 * que no es el de la escala, un tope de aportes que la liquidación aplicó y el
 * control no, un perfil de jubilado sin confirmar. El resto va entero a "Sin
 * identificar", con su banda rayada, y se abre a mano en Fichas.
 *
 * El anticipo va primero, si explica toda la diferencia, porque su importe se conoce. Después, de más determinante a menos: un legajo con el básico fuera de
 * escala tiene ahí su causa, aunque además haya topeado.
 */
function rubroCausante(r, results) {
  if (r.anticipoDistinto?.resto === 0) {
    return { key: 'anticipo', label: ANTICIPO_DISTINTO, base: 'pagado contra descontado' };
  }
  if (fueraDeEscala(r)) {
    return { key: 'escala', label: 'Básico fuera de escala', base: 'escala del convenio' };
  }
  if (results.topeUsado === null && r.excedenteTope > REDONDEO_EPS) {
    return { key: 'tope', label: 'Tope de aportes sin declarar', base: 'base imponible' };
  }
  if (r.perfilJubilado && !r.jubilado) {
    return { key: 'jubilado', label: 'Perfil de jubilado sin confirmar', base: 'tasas de aportes' };
  }
  return null;
}

function resumenDelControl(results, tol) {
  const rows = results.rows;
  const conDif = rows.filter(r => isDiff(r.residuo, tol));

  // La clave de unidad para los cortes cruzados de 3b. Con más de un Tabulado, el
  // número de legajo NO alcanza: cada razón social los numera por su cuenta y el
  // mismo número puede ser dos empleados distintos (el mismo cuidado que ya toma
  // el cruce dentro de `runControlNetos`). Con un solo Tabulado la clave es la
  // del cliente, pelada, así los otros controles del run la reconocen.
  const legajoKey = makeLegajoKey(results.legajoKeyMode);
  const variasEmpresas = (results.empresas || []).length > 1;
  const keyOf = (r) => (variasEmpresas ? `${r.empresa}|${legajoKey(r.legajo)}` : legajoKey(r.legajo));

  return resumenStats({
    unit: 'legajo',
    tolerance: tol,
    rows: conDif,
    allRows: rows,
    diff: (r) => r.residuo,
    key: keyOf,
    unitLabel: (r) => r.nombre,
    // Una empresa por Tabulado (1 a 3). Con una sola, `resumenStats` devuelve el
    // corte igual y el tablero muestra una barra al 100 %: es cierto y no
    // estorba, pero el bloque sólo aporta cuando hay más de una.
    group: variasEmpresas ? { empresa: (r) => r.empresa } : null,
    cause: (r) => rubroCausante(r, results),
    top: (r) => ({
      legajo: r.legajo,
      nombre: r.nombre,
      empresa: variasEmpresas ? r.empresa : null,
      rubro: rubroCausante(r, results)?.label ?? null,
    }),
    bridge: results.bridge || null,
    sideLabels: {
      over:  { label: 'Pagamos de más',  note: 'plata que hay que recuperar' },
      under: { label: 'Pagamos de menos', note: 'reclamo del empleado si no se corrige' },
    },
  });
}

// ── Pantalla de resultados ───────────────────────────────────────────────────

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function fmt(v) {
  return v === null || v === undefined ? '—' : formatAmount(Number(v));
}

export function renderControlNetosResults(results, container, { historia } = {}) {
  if (!results || results.error) {
    container.innerHTML = `<div class="alert alert--warning">${esc(results?.error || 'El control no pudo ejecutarse.')}</div>`;
    return;
  }
  // Sin ningún legajo no hay fichas ni planilla, pero el porqué tiene que verse.
  if (results.rows.length === 0) {
    container.innerHTML = '';
    renderVerdict(container, {
      tone: 'warn',
      title: 'No se pudo controlar ningún neto',
      body: esc(`${motivoDeNada(balanceDe(results))}.`),
    });
    if (results.avisos?.length > 0) {
      renderChecks(container, { heading: 'Chequeos',
        items: results.avisos.map(a => ({ label: 'Aviso', ok: false, detail: a })) });
    }
    return;
  }
  // Tres solapas —Resumen · Fichas · Planilla— con esos nombres, que son los de
  // la vista estándar de toda la app (`specs/vista-estandar-resultados.md`,
  // D-074). Abre en **Fichas si el control terminó con diferencias** —lo primero
  // que se ve es por qué falla— y en **Planilla si cerró**, donde lo que sirve es
  // comparar y totalizar. La preferencia del analista pisa ese default pero se
  // guarda por control Y POR ESTADO: con una sola clave, la primera vez que
  // alguien cambia de solapa la regla de arriba deja de aplicar para siempre.
  const tol = results.tolerancia;
  const conDif = results.rows.some(r => isDiff(r.residuo, tol));
  const prefKey = `control_netos:${conDif ? 'conDif' : 'sinDif'}`;
  const guardada = getViewPreference(prefKey).tab;
  const activeId = ['resumen', 'fichas', 'planilla'].includes(guardada)
    ? guardada
    : (conDif ? 'fichas' : 'planilla');
  initTabs(container, {
    tabs: [
      { id: 'resumen',  label: 'Resumen',  render: (host) => renderResumen(results, host) },
      { id: 'fichas',   label: 'Fichas',   render: (host) => renderFichas(results, host, historia) },
      { id: 'planilla', label: 'Planilla', render: (host) => renderRubro(results, host) },
    ],
    activeId,
    onChange(id) { setViewPreference(prefKey, { tab: id }); },
  });
}

// ── Las categorías de un legajo ──────────────────────────────────────────────
//
// Las mismas para las dos vistas: los chips de filtro, el conteo de cada uno y
// el color del avatar de la ficha salen de acá. Con la lista duplicada en cada
// vista, el chip "Sin explicar 116" de una solapa y el de la otra empezaban a
// contar distinto.

// Los CINCO estados de la vista estándar, con las palabras y el orden exactos:
// son los mismos en los 21 controles, y se leen de peor a cerrado. "Sin
// comparar" va último y no es un grado de cierre, es el resto — nunca se lee
// como aprobado (D-073). Lo que le pasa ADEMÁS al legajo (fuera de escala,
// topeó aportes) no entra acá: eso es una marca, no un estado, y va al
// desplegable "Marcas ▾" (D-074, §3).
const CATEGORIAS = [
  { id: 'todos',       label: 'Todos',             test: () => true },
  { id: 'diferencia',  label: 'Con diferencia',    test: (r, tol) => isDiff(r.residuo, tol) },
  { id: 'margen',      label: 'Dentro del margen', test: (r, tol) => isDiff(r.residuo, REDONDEO_EPS) && !isDiff(r.residuo, tol) },
  { id: 'exacto',      label: 'Al centavo',        test: (r) => r.residuo !== null && !isDiff(r.residuo, REDONDEO_EPS) },
  { id: 'sinComparar', label: 'Sin comparar',      test: (r) => r.residuo === null },
];

// Las marcas del control: el segundo eje. El estado dice CÓMO CERRÓ el legajo;
// la marca, QUÉ MÁS le pasa. Van en su propio desplegable y no en la fila de
// chips, que tiene que decir lo mismo en las 21 pantallas (D-074, §3).
const MARCAS_FILTRO = [
  { id: 'escala',   label: 'Básico fuera de escala',        test: fueraDeEscala },
  { id: 'sinEscala', label: 'Básico sin verificar',         test: escalaSinVerificar },
  { id: 'tope',     label: 'Topeó aportes',                 test: (r) => r.excedenteTope > REDONDEO_EPS },
  { id: 'vacaciones', label: 'Vacaciones en el mes',        test: (r) => (r.cascada || []).some(x => VACACIONES_CODES.includes(x.code)) },
  { id: 'jubilado', label: 'Perfil de jubilado sin confirmar', test: (r) => r.perfilJubilado && !r.jubilado },
  { id: 'anticipo', label: ANTICIPO_DISTINTO,               test: (r) => !!r.anticipoDistinto },
  { id: 'fueraConv', label: 'Fuera del convenio',           test: (r) => r.aplicaAcuerdo === false },
  { id: 'sinPrev',  label: 'Sin mes anterior cargado',      test: (r) => r.netoTeoricoPrev === null && !r.ilegiblesPrev },
  { id: 'prevIlegible', label: PREV_ILEGIBLE,               test: (r) => !!r.ilegiblesPrev },
];

/** Los conceptos que hacen que un legajo tenga "vacaciones en el mes". */
const VACACIONES_CODES = ['3553', '4743', '3556', '4556', '4557', '4558', '4559'];

/**
 * El `<select>` de estado, ya con los conteos de esta corrida.
 *
 * **Los cinco estados se muestran siempre**, incluso en cero: sacar el que no
 * tiene casos movería los demás de lugar, que es justo lo que la vista estándar
 * viene a arreglar. El que está en cero queda deshabilitado y su `title` dice
 * que en esta corrida no hubo ninguno. Arranca en "Con diferencia" si hay alguno
 * —errores primero— y en "Todos" si el control cerró limpio.
 *
 * `data-chips` es la marca explícita de que ESTE select se dibuja como chips.
 * Sin ella se queda desplegable, tenga las opciones que tenga: qué se chipifica
 * se declara y no se adivina (D-074, §3).
 */
function selectDeEstado(rows, tol) {
  const sel = document.createElement('select');
  sel.className = 'form-select';
  sel.dataset.chips = '1';
  const conteos = CATEGORIAS.map(c => ({ ...c, n: rows.filter(r => c.test(r, tol)).length }));
  sel.innerHTML = conteos.map(c => `
    <option value="${esc(c.id)}"${c.n === 0 ? ' disabled title="Ningún legajo en este estado en esta corrida"' : ''}>
      ${esc(c.label)} (${c.n})
    </option>`).join('');
  sel.value = conteos.find(c => c.id === 'diferencia').n > 0 ? 'diferencia' : 'todos';
  return sel;
}

/** El desplegable "Marcas ▾": las marcas con casos en esta corrida. */
function selectDeMarcas(rows) {
  const disponibles = MARCAS_FILTRO
    .map(m => ({ ...m, n: rows.filter(r => m.test(r)).length }))
    .filter(m => m.n > 0);
  if (disponibles.length === 0) return null;
  const sel = document.createElement('select');
  sel.className = 'form-select';
  // Desplegable por diseño: las marcas son el otro eje y no van a la fila de
  // chips, que tiene que decir lo mismo en las 21 pantallas (D-074, §3). No
  // lleva `data-chips`, y con eso alcanza.
  sel.setAttribute('aria-label', 'Filtrar por marca del legajo');
  // Para que el buscador lo pueda sacar cuando tapa al legajo buscado (`initSearchCombobox`).
  sel.dataset.marcaFilter = '1';
  sel.innerHTML = `<option value="">Marcas: todas</option>`
    + disponibles.map(m => `<option value="${esc(m.id)}">${esc(m.label)} (${m.n})</option>`).join('');
  return sel;
}

const testDeMarca = (id) => MARCAS_FILTRO.find(m => m.id === id)?.test || (() => true);

const testDeCategoria = (id) => CATEGORIAS.find(c => c.id === id)?.test || (() => true);

function renderResumen(results, host) {
  const tol  = results.tolerancia;
  const rows = results.rows;
  const conDif = rows.filter(r => isDiff(r.residuo, tol));
  const sinVerificar = rows.filter(escalaSinVerificar);
  const balance = balanceDe(results);
  const { comparados, pendientes, escala, notaSueltos, notas } = balance;
  const cuantosFuera = balance.masivos + balance.sueltos;
  const topearon = rows.filter(r => r.excedenteTope > REDONDEO_EPS);
  const conSac = rows.some(r => r.sac);
  const movidos = rows.filter(r => isDiff(r.variacionMes, tol));
  const conMesAnterior = rows.filter(r => r.variacionMes !== null).length;
  const fueraConvenio  = rows.filter(r => r.aplicaAcuerdo === false);
  const sinTasasPropias = rows.filter(r => r.tasas?.delArchivo === false);
  const sinAportes      = rows.filter(r => r.sinAportes === true);
  const jubConfirmados  = rows.filter(r => r.jubilado === true);
  const jubSinConfirmar = rows.filter(r => r.perfilJubilado === true && r.jubilado !== true);

  renderVerdict(host, {
    tone: conDif.length === 0 && pendientes.length === 0 ? 'ok' : 'warn',
    title: comparados === 0 ? 'No se pudo controlar ningún neto'
      : conDif.length > 0 ? `${legajosN(conDif.length)} con diferencia sin explicar`
      : pendientes.length === 0 ? (rows.length === 1 ? 'El neto cierra' : `Los ${rows.length} netos cierran`)
      : `${comparados === 1 ? 'El neto comparado cierra' : `Los ${comparados} netos comparados cierran`}, pero hay algo para revisar`,
    body: (comparados === 0 ? esc(`${motivoDeNada(balance)}.`)
      : conDif.length === 0
        ? 'El neto liquidado coincide con el recibo teórico una vez descontados los conceptos del mes.'
          + (pendientes.length === 0 && notas.length === 0 ? ' No hay nada que revisar.' : '')
        : 'En estos legajos, la diferencia entre el neto liquidado y el teórico no queda explicada por '
          + 'los conceptos del mes. Mirá el detalle de cada uno abajo.')
      + (comparados > 0 && pendientes.length > 0 ? ` <strong>Para revisar:</strong> ${esc(pendientes.join('; '))}.` : '')
      + (comparados > 0 && notas.length > 0 ? ` Además, ${esc(notas.join('; '))}.` : ''),
  });

  renderTiles(host, [
    { label: 'Legajos controlados', value: String(comparados),
      sub: esc(results.empresas.join(' · '))
        + (balance.ilegibles > 0 ? ` · ${balance.ilegibles} con un importe que no se puede leer` : '')
        + (balance.sinNeto > 0 ? ` · ${balance.sinNeto} sin neto para comparar` : '')
        + (balance.sinEmpresa.length > 0 ? ` · sin controlar: ${esc(balance.sinEmpresa.map(e => e.empresa).join(', '))}` : '')
        + (fueraConvenio.length > 0 ? ` · ${fueraConvenio.length} fuera de convenio` : '') },
    { label: 'Con diferencia', value: String(conDif.length),
      sub: `tolerancia ${fmt(tol)}` },
    { label: 'Tope de aportes usado',
      value: results.topeUsado === null ? 'sin tope' : fmt(results.topeUsado),
      sub: results.topeDetectado === null
        ? (results.topeSinSaber ? 'no se sabe cuál es el SAC' : results.topeEnFinal ? 'sólo llegó quien cobró SAC en una final' : 'ningún legajo llegó al tope este mes')
        : `${topearon.length} ${topearon.length === 1 ? 'legajo lo superó' : 'legajos lo superaron'}`
          + ` · el archivo sugiere ${fmt(results.topeDetectado)}`
          + (conSac ? ' · para el SAC, la mitad' : '') },
    { label: 'Básico fuera de escala',
      // Si no se verificó ninguno, un 0 se leería como "todos bien".
      value: cuantosFuera === 0 && sinVerificar.length > 0 && !rows.some(r => r.escalaOk === true)
        ? '—' : String(cuantosFuera),
      sub: [
        balance.masivos > 0 ? `en ${esc(nombresDeCategorias(escala.categorias))}: ¿se aplicó la paritaria?` : '',
        balance.sueltos > 0 ? `${balance.sueltos} ${balance.sueltos === 1 ? 'suelto' : 'sueltos'}: ${SUELE_SER_PROPORCIONAL}` : '',
        sinVerificar.length > 0 ? `${sinVerificar.length} sin verificar: ${motivoEscala(results)}` : '',
      ].filter(Boolean).join(' · ') || 'todos coinciden con el convenio' },
    { label: `Neto movido contra ${elMesAnterior(results)}`,
      value: results.tienePrev ? String(movidos.length) : '—',
      sub: results.tienePrev
        ? (conMesAnterior === 0 ? 'ningún legajo está en el Tabulado del mes anterior'
          : movidos.length === 0
            ? 'ninguno cambió de un mes al otro'
            : 'todavía informativo: no marca diferencia')
        : 'cargá el Tabulado del mes anterior para verlo' },
  ]);

  // Va antes que los legajos: un solo concepto nuevo puede ser el motivo de todos.
  const listarSinContemplar = (heading, conceptos, why) => {
    if (conceptos.length === 0) return;
    renderIssues(host, {
      heading,
      items: conceptos.map(x => ({
        who: x.titulo,
        what: `${legajosN(x.legajos)}, ${fmt(x.total)} en total`,
        why: why(x) + (results.empresas.length > 1 ? ` Está en ${x.empresas.join(', ')}.` : ''),
        sev: 'lo',
      })),
    });
  };
  const sinContemplar = results.sinContemplar || [];
  listarSinContemplar('Conceptos con importe que el control no contempla', balance.conImporte,
    (x) => `Está entre los ${x.para === 'haber' ? 'haberes' : 'descuentos'} del Tabulado y no entra en la cuenta: lo que vale queda como diferencia en esos legajos. `
      + 'Decí cómo se trata en el Paso 2, en «Datos del mes y alícuotas de retención», y volvé a ejecutar.');
  listarSinContemplar('Columnas que no se sabe si son un importe del recibo', sinContemplar.filter(x => x.dudoso),
    () => 'Por el lugar que ocupa en el Tabulado no se puede saber si es un importe del recibo o un dato informativo. '
      + 'Si hace al neto, asignala en el Paso 2.');

  if (conDif.length > 0) {
    renderIssues(host, {
      heading: 'Legajos para revisar',
      items: conDif
        .slice()
        .sort((a, b) => Math.abs(b.residuo) - Math.abs(a.residuo))
        .map(r => ({
          who: `Legajo ${r.legajo}`,
          what: `Quedan ${fmt(r.residuo)} sin explicar`,
          why: `Neto liquidado ajustado ${fmt(r.netoAjustado)} contra teórico ${fmt(r.netoTeorico)}. `
            + `Los conceptos del mes explican ${fmt(r.explicado)}.`
            + (r.anticipoDistinto ? ` ${textoDelAnticipo(r)}.` : '')
            + (r.perfilJubilado && !r.jubilado
                ? ' Tiene perfil de jubilado que sigue trabajando: le retuvieron sólo jubilación '
                  + 'teniendo las cuatro alícuotas declaradas. Si lo es, tildalo en el Paso 2.'
                : ''),
          sev: 'hi',
        })),
    });
  }

  const listarFueraDeEscala = (heading, casos, porque, sev) => {
    if (casos.length === 0) return;
    renderIssues(host, {
      heading,
      items: casos.map(r => ({
        who: `Legajo ${r.legajo}`,
        what: `Sueldo liquidado ${fmt(r.sueldoLiq)}`,
        why: `La categoría "${r.categoria}" no tiene ese básico en ninguna columna de la escala. ${porque}`,
        sev,
      })),
    });
  };
  listarFueraDeEscala('Básico distinto al de la escala en la mitad o más de la categoría', escala.masivos,
    'Le pasa a la mitad o más de la categoría: fijate si se aplicó la paritaria.', 'hi');
  listarFueraDeEscala('Casos sueltos con el básico distinto al de la escala', escala.sueltos,
    'Suele ser un sueldo proporcional por licencia, alta o baja: confirmá que sea eso.', 'lo');

  if (sinVerificar.length > 0 && llegoLaEscala(results)) {
    // Una línea por categoría y no por legajo: lo que hay que corregir es la escala o el nombre.
    const porCategoria = new Map();
    for (const r of sinVerificar) {
      const cat = r.categoria || '(sin categoría en el Tabulado)';
      porCategoria.set(cat, [...(porCategoria.get(cat) || []), r.legajo]);
    }
    renderIssues(host, {
      heading: 'Básico sin verificar: la categoría no está en la escala',
      items: [...porCategoria].map(([cat, legajos]) => ({
        who: cat,
        what: `${legajosN(legajos.length)}: ${legajos.slice(0, 20).join(', ')}${legajos.length > 20 ? '…' : ''}`,
        why: `La escala que subiste no trae esta categoría${results.escalaRepetida ? ' o la trae dos veces con básicos distintos' : ''}, así que no se sabe si el básico es el correcto. `
          + 'Revisá que sea la escala vigente y que la categoría se llame igual en los dos archivos.',
        sev: 'lo',
      })),
    });
  }

  if (movidos.length > 0) {
    renderIssues(host, {
      heading: `El neto de acuerdo se movió contra ${elMesAnterior(results)}`,
      items: movidos
        .slice()
        .sort((a, b) => Math.abs(b.variacionMes) - Math.abs(a.variacionMes))
        .map(r => ({
          who: `Legajo ${r.legajo}`,
          what: `${r.variacionMes > 0 ? '+' : ''}${fmt(r.variacionMes)}`,
          why: `De ${fmt(r.netoTeoricoPrev)} a ${fmt(r.netoTeorico)}. Cumplir un año de antigüedad `
            + 'lo mueve de forma legítima; un a cuenta de futuros aumentos mal ajustado tras una '
            + 'paritaria, no. Por ahora esto se informa y no cuenta como diferencia.',
          sev: 'lo',
        })),
    });
  }

  const checks = [
    { label: 'Tope de aportes',
      ok: results.topeUsado !== null || (results.topeDetectado === null && !results.topeSinSaber && !results.topeEnFinal),
      detail: results.topeUsado !== null
        ? `Se usó ${fmt(results.topeUsado)}${conSac ? ` para lo del mes y la mitad, ${fmt(results.topeUsado / 2)}, para el SAC. Al que no trabajó todo el semestre, por sus días` : ''}. Para cambiarlo, editalo en la configuración del control (Paso 2) y volvé a ejecutar.`
        : results.topeSinSaber ? 'No se encontró el concepto que paga el SAC, así que no se puede saber qué tope aplicó la liquidación.'
        : results.topeEnFinal ? 'Sólo llegó al tope quien cobró el SAC en una final o fuera de junio y diciembre. De ahí no sale el tope del mes: cargalo en el Paso 2 y volvé a ejecutar.'
        : results.topeDetectado === null
          ? 'Ningún legajo llegó al tope este mes, así que no afecta el resultado.'
          : `La liquidación aplicó ${fmt(results.topeDetectado)} y el control corrió sin tope.` },
    { label: 'Acuerdo no remunerativo del mes', ok: true,
      detail: `${fmt(results.config.noRemuAcuerdo)} por legajo, más antigüedad y presentismo. `
        + `Se aplicó a los ${fueraConvenio.length === 0 ? '' : `${results.rows.length - fueraConvenio.length} `}`
        + `empleados del convenio de ${results.config.convenio}`
        + (fueraConvenio.length === 0
            ? '.'
            : `; los otros ${fueraConvenio.length} quedaron con su sueldo y sus propios aportes, `
              + 'sin acuerdo, sin adicionales y sin descuento sindical.') },
    { label: 'Puestos sin aportes', ok: true,
      detail: (results.config.puestosSinAportes || []).length === 0
        ? 'No hay ningún puesto declarado sin aportes: a todos se les calcula la seguridad social.'
        : `A ${sinAportes.length} ${sinAportes.length === 1 ? 'empleado' : 'empleados'} no se les `
          + 'calculó jubilación, ley 19.032, obra social ni ANSSAL, por su puesto ('
          + `${results.config.puestosSinAportes.join(', ')}).` },
    { label: 'Jubilados que siguen trabajando',
      ok: jubSinConfirmar.length === 0,
      detail: jubSinConfirmar.length === 0
        ? (jubConfirmados.length === 0
            ? 'Ningún legajo tiene el perfil: a todos les retuvieron los aportes que declaran.'
            : `${jubConfirmados.length} confirmados en el Paso 2: se les calcula jubilación y nada más.`)
        : `${jubSinConfirmar.length} ${jubSinConfirmar.length === 1 ? 'legajo tiene' : 'legajos tienen'} `
          + 'el perfil (les retuvieron sólo jubilación teniendo las cuatro alícuotas declaradas) y '
          + 'todavía no están confirmados. Tildalos en el Paso 2 y volvé a ejecutar: hasta entonces '
          + 'salen con diferencia, porque el control les calcula los cuatro aportes.' },
    { label: 'Alícuotas de retención',
      ok: sinTasasPropias.length === 0,
      detail: sinTasasPropias.length === 0
        ? 'Se leyeron del Tabulado, una por empleado: así entran el 1% de AMECYS, el del CEC y '
          + 'los que no tienen obra social.'
        : `${results.rows.length - sinTasasPropias.length} legajos usaron las alícuotas del propio `
          + `Tabulado y ${sinTasasPropias.length} las del Paso 2, porque su archivo no trae las `
          + 'columnas de porcentaje.' },
    { label: 'Comparación con el mes anterior',
      ok: results.tienePrev,
      detail: results.tienePrev
        ? `${movidos.length} ${movidos.length === 1 ? 'legajo movió' : 'legajos movieron'} su neto de `
          + 'acuerdo respecto del mes pasado. Se informa y todavía no cuenta como diferencia.'
        : 'No se cargó el Tabulado del mes anterior (es opcional).' },
    { label: 'Escala del convenio',
      ok: balance.masivos === 0 && sinVerificar.length === 0,
      detail: cuantosFuera === 0 && sinVerificar.length === 0
        ? 'Todos los básicos coinciden con la escala de su categoría.'
        : [balance.masivos > 0 ? `${legajosN(balance.masivos)} sin coincidencia en ${nombresDeCategorias(escala.categorias)}` : '',
           notaSueltos || '',
           sinVerificar.length > 0 ? `${sinVerificar.length} sin verificar: ${motivoEscala(results)}` : '']
          .filter(Boolean).join('; ') + '.' },
  ];
  for (const a of results.avisos) checks.push({ label: 'Aviso', ok: false, detail: a });
  renderChecks(host, { heading: 'Chequeos', items: checks });
}

// ── Vista Fichas — una tarjeta por legajo ────────────────────────────────────
//
// Es la vista de entrada del Detalle. La planilla de 12 columnas dejaba el
// "por qué" de cada legajo en una sola línea de texto, que con cientos de
// legajos no se lee ni se compara: acá cada legajo abre y muestra su recibo
// teórico, lo que se liquidó, y la cascada del residuo concepto por concepto
// (importe → aportes → efecto real en el neto). El patrón —`<details>` nativo,
// lista paginada, buscador— es el de Acumuladores de Ganancias.

function renderFichas(results, host, historia) {
  const tol  = results.tolerancia;
  // Una corrida guardada ANTES de que el control publicara el desglose no tiene
  // cascada, marcas ni alícuotas por legajo: la app re-dibuja los resultados
  // desde la base cuando el analista vuelve a abrir una corrida vieja, y sin
  // esto la pantalla se caía. Se completa con lo que sí se puede afirmar —una
  // lista vacía no es un cero inventado— y se dice que hay que volver a
  // ejecutar para ver el detalle.
  const vieja = results.rows.some(r => !Array.isArray(r.cascada));
  const rows = results.rows.map(r => ({
    ...r,
    cascada: Array.isArray(r.cascada) ? r.cascada : [],
    marcas:  Array.isArray(r.marcas)  ? r.marcas  : [],
    devueltoDetalle: Array.isArray(r.devueltoDetalle) ? r.devueltoDetalle : [],
    netoEsperado: r.netoEsperado ?? (r.netoTeorico === null ? null : r.netoTeorico + (r.explicado ?? 0)),
    tasas: r.tasas ?? { ...results.config.tasas, afiliado: 0, cec: 0, amecys: 0, delArchivo: false },
  }));

  if (vieja) {
    const aviso = document.createElement('p');
    aviso.className = 'netos-nota text-muted';
    aviso.textContent = 'Esta corrida se guardó antes de que el control desarmara la diferencia '
      + 'concepto por concepto, así que las fichas no traen ese detalle. Volvé a ejecutar el control '
      + 'con los mismos archivos para verlo.';
    host.appendChild(aviso);
  }

  const netosDe = lectorDeNetos(historia, results.period);

  const estadoSel = selectDeEstado(rows, tol);
  const marcaSel  = selectDeMarcas(rows);
  const ordenSel  = document.createElement('select');
  ordenSel.className = 'form-select';
  ordenSel.dataset.fichaOrden = '';   // «Quitar filtros» no toca el orden
  ordenSel.innerHTML = `
    <option value="residuo">Mayor sin explicar</option>
    <option value="legajo">Legajo</option>
    <option value="nombre">Nombre</option>
    <option value="empresa">Empresa</option>
  `;

  const { searchEl, exportEl, kpisEl } = createResultsToolbar(host,
    { left: marcaSel ? [estadoSel, marcaSel] : estadoSel });
  const ordenWrap = document.createElement('label');
  ordenWrap.className = 'netos-orden';
  ordenWrap.append(document.createTextNode('Orden '), ordenSel);
  kpisEl.appendChild(ordenWrap);
  const sumaEl = document.createElement('span');
  sumaEl.className = 'results-kpi__badge results-kpi__badge--error';
  const viendoEl = document.createElement('span');
  viendoEl.className = 'results-kpi';
  kpisEl.append(viendoEl, sumaEl);
  renderExportMenu(exportEl, {
    onExcel: () => exportExcel(results),
    onCsv:   () => exportCsv(results),
    onCopy:  () => copiarAlPortapapeles(results),
  });

  const listHost = document.createElement('div');
  listHost.className = 'netos-fichas';
  host.appendChild(listHost);

  const pieHost = document.createElement('div');
  pieHost.className = 'netos-fichas__pie';
  host.appendChild(pieHost);

  // El buscador se monta UNA vez sobre la lista completa —así el desplegable
  // ofrece cualquier legajo, no sólo los del filtro activo— y escribe su
  // selección en el mismo lugar que el filtro de estado.
  let porBusqueda = null;
  const estado = { pagina: 1 };
  const PAGE = 50;

  function visibles() {
    const test = testDeCategoria(estadoSel.value);
    let out = rows.filter(r => test(r, tol));
    if (marcaSel?.value) out = out.filter(testDeMarca(marcaSel.value));
    if (porBusqueda) out = out.filter(r => porBusqueda.has(r));
    const orden = ordenSel.value;
    return out.slice().sort((a, b) => {
      if (orden === 'residuo') return Math.abs(b.residuo ?? 0) - Math.abs(a.residuo ?? 0);
      if (orden === 'nombre')  return String(a.nombre).localeCompare(String(b.nombre));
      if (orden === 'empresa') return String(a.empresa).localeCompare(String(b.empresa))
        || String(a.legajo).localeCompare(String(b.legajo), undefined, { numeric: true });
      return String(a.legajo).localeCompare(String(b.legajo), undefined, { numeric: true });
    });
  }

  function pintar() {
    const shown = visibles();
    const enPantalla = shown.slice(0, estado.pagina * PAGE);

    // La suma sigue la SELECCIÓN, no la página: con 50 fichas a la vista, el
    // total de las 116 filtradas es el número que el analista está mirando.
    sumaEl.textContent = `Σ sin explicar ${fmt(shown.reduce((a, r) => a + Math.abs(r.residuo ?? 0), 0))}`;

    viendoEl.innerHTML = shown.length < rows.length ? viendoHtml(shown.length, rows.length, 'legajos') : '';

    listHost.innerHTML = enPantalla.length === 0
      ? '<p class="text-muted" style="padding:var(--sp-4);">Ningún legajo en esta categoría.</p>'
      : enPantalla.map(r => fichaHtml(r, tol, historiaNetoHtml(netosDe(r), results.period, { conDiferencia: isDiff(r.residuo, tol) }))).join('');

    const faltan = shown.length - enPantalla.length;
    // Cuántos legajos se están viendo ya lo dice la barra de arriba: acá sólo cuántas fichas faltan dibujar.
    pieHost.innerHTML = faltan > 0 ? `
      <button type="button" class="btn btn--ghost btn--sm js-mas">Mostrar ${Math.min(PAGE, faltan)} más</button>
      <span class="text-muted">${enPantalla.length} de ${shown.length} fichas</span>
    ` : '';
    pieHost.querySelector('.js-mas')?.addEventListener('click', () => { estado.pagina++; pintar(); });
  }

  // El cuerpo de cada ficha se arma al abrirla y no antes: con cientos de
  // legajos, pintar de entrada las tres tablas de cada uno cuesta segundos de
  // pantalla en blanco para algo que el analista abre de a uno.
  listHost.addEventListener('toggle', (e) => {
    const det = e.target.closest?.('.netos-ficha');
    if (!det || !det.open || det.dataset.pintada === '1') return;
    const r = rows.find(x => `${x.empresa}|${x.legajo}` === det.dataset.legajoKey);
    if (!r) return;
    det.querySelector('.netos-ficha__body').innerHTML = fichaBodyHtml(r, tol, results);
    det.dataset.pintada = '1';
  }, true);

  for (const el of [estadoSel, marcaSel, ordenSel].filter(Boolean)) {
    el.addEventListener('change', () => { estado.pagina = 1; pintar(); });
  }

  initSearchCombobox(searchEl, {
    rows,
    // El combobox trabaja con elementos del DOM; acá la "fila" de cada legajo
    // es su ficha, que puede no estar pintada todavía. Se le pasa un elemento
    // testigo por legajo y se traduce su selección a filas de datos.
    trEls: rows.map(r => {
      const el = document.createElement('span');
      el.dataset.legajoKey = `${r.empresa}|${r.legajo}`;
      return el;
    }),
    getLabel: r => `${r.legajo} ${r.nombre} — ${r.empresa}`,
    isShown: el => visibles().some(r => `${r.empresa}|${r.legajo}` === el.dataset.legajoKey),
    pagination: {
      setFilter(matchSet) {
        if (!matchSet) { porBusqueda = null; }
        else {
          const claves = new Set([...matchSet].map(el => el.dataset.legajoKey));
          porBusqueda = new Set(rows.filter(r => claves.has(`${r.empresa}|${r.legajo}`)));
        }
        estado.pagina = 1;
        pintar();
      },
    },
  });

  pintar();
}

/** La ficha cerrada: identidad, marcas y el importe sin explicar. */
function fichaHtml(r, tol, historia = '') {
  const sev = r.residuo === null ? 'warn' : isDiff(r.residuo, tol) ? 'error' : 'ok';
  const importe = r.residuo === null
    ? '<span class="netos-ficha__sin">sin comparar</span>'
    : `<span class="netos-ficha__monto netos-ficha__monto--${sev}">${r.residuo > 0 ? '+' : ''}${fmt(r.residuo)}</span>`;

  return `
    <details class="netos-ficha" data-legajo-key="${esc(`${r.empresa}|${r.legajo}`)}">
      <summary class="netos-ficha__head">
        <span class="netos-ficha__avatar netos-ficha__avatar--${sev}">${esc(r.legajo)}</span>
        <span class="netos-ficha__id">
          <span class="netos-ficha__l1">
            <strong class="netos-ficha__nombre">${esc(r.nombre || '(sin nombre)')}</strong>
            <span class="netos-ficha__empresa">${esc(r.empresa)}</span>
            ${r.marcas.filter(m => m.tone === 'error' || m.tone === 'warn')
              .map(m => `<span class="netos-tag netos-tag--${m.tone}">${esc(m.label)}</span>`).join('')}
          </span>
          <span class="netos-ficha__l2">
            ${r.categoria ? `Cat. <b>${esc(r.categoria)}</b>` : ''}
            ${r.aniosAntiguedad ? `<span class="netos-sep">·</span> ${esc(r.aniosAntiguedad)} ${r.aniosAntiguedad === 1 ? 'año' : 'años'} de antigüedad` : ''}
            ${r.obraSocial ? `<span class="netos-sep">·</span> OS ${esc(r.obraSocial)}` : ''}
            ${r.convenio ? `<span class="netos-sep">·</span> ${esc(r.convenio)}` : ''}
          </span>
          <span class="netos-ficha__l3">
            ${r.marcas.filter(m => m.tone !== 'error' && m.tone !== 'warn')
              .map(m => `<span class="netos-pill netos-pill--${m.tone}">${esc(m.label)}</span>`).join('')}
          </span>
        </span>
        ${historia}
        <span class="netos-ficha__right">
          <span class="netos-ficha__label">Sin explicar</span>
          ${importe}
        </span>
        <span class="netos-caret" aria-hidden="true">›</span>
      </summary>
      <div class="netos-ficha__body"></div>
    </details>
  `;
}

/**
 * El recibo del legajo con las dos columnas, la que debería ser y la que salió. Las retenciones de lo liquidado no se
 * leen del Tabulado: son lo que falta entre los haberes y el neto, así que ahí adentro cae cualquier otro descuento.
 *
 * `explica` es el renglón que, al centavo, da lo que quedó sin explicar, y por qué camino: entró al neto dos veces, no
 * entró, o entró sin aportes. Se mide con su efecto en el neto, que es contra lo que se mide el residuo. Si lo dan
 * varios no se marca ninguno (`varios`): elegir uno sería adivinar.
 *
 * @returns {{ lineas: { label:string, nota?:string, teo:number|null, liq:number|null, dif:number|null, sub?:boolean }[], explica: object|null, causa: string, varios: number }}
 */
export function reciboDelLegajo(r, cfg) {
  const linea = (label, nota, teo, liq, { sub = false, code = null } = {}) => ({ label, nota, code, teo: teo ?? null, liq: liq ?? null, dif: (liq ?? null) === null ? null : liq - (teo ?? 0), sub });
  const detalle = r.detalle || [], suma = (xs) => xs.reduce((s, x) => s + x.importe, 0);
  const remu = detalle.filter(d => d.remunerativo), noRemu = detalle.filter(d => !d.remunerativo);
  const acuerdoLiq = (r.noRemuLiquidado ?? null) === null ? null : r.noRemuLiquidado - suma(noRemu);
  const delMes = (d) => linea(d.label, d.code, null, d.importe, { code: d.code });
  const c = cfg.codigos || {}, tiene = (v) => Math.abs(v ?? 0) > REDONDEO_EPS;
  const haberes = (r.remuLiquidado ?? null) === null || (r.noRemuLiquidado ?? null) === null ? null : r.remuLiquidado + r.noRemuLiquidado;
  const conceptos = [
    linea('Sueldo + a cuenta de futuros aumentos', [...(c.sueldo || []), ...(c.aCuentaFutAumen || [])].join(' + '), r.base, r.base),
    linea('Antigüedad', tiene(r.antiguedadTeo) ? `${r.aniosAntiguedad} ${r.aniosAntiguedad === 1 ? 'año' : 'años'} × ${fmt(cfg.antiguedadPorAnio)} %` : null, r.antiguedadTeo, r.antiguedadLiq, { code: c.antiguedad?.[0] }),
    linea('Presentismo', tiene(r.presentismoTeo) ? `${fmt(cfg.presentismo)} %` : null, r.presentismoTeo, r.presentismoLiq, { code: c.presentismo?.[0] }),
    ...remu.map(delMes),
    linea('Remunerativo', null, r.remuTeo, r.remuLiquidado, { sub: true }),
    linea('No remunerativo del acuerdo', null, r.noRemuTeo, acuerdoLiq),
    ...noRemu.map(delMes),
  ];
  const tasa = r.tasas ? `${fmt(r.tasas.jubilacion + r.tasas.ley19032 + r.tasas.obraSocial + r.tasas.anssal)} % + gremiales` : null;
  const lineas = [...conceptos, linea('Retenciones y otros descuentos', tasa, -r.retencionesTeo, haberes === null || r.netoAjustado === null ? null : r.netoAjustado - haberes)];
  const da = (v) => tiene(v) && Math.abs(r.residuo - v) <= REDONDEO_EPS;
  const causas = !tiene(r.residuo) ? [] : (r.cascada || []).flatMap(x => {
    const l = x.code ? conceptos.find(y => y.code === x.code) : null;
    if (!l) return [];
    if (da(x.efecto)) return [[l, 'entró al neto dos veces']];
    if (da(-x.efecto)) return [[l, 'no entró al neto']];
    return da(x.importe - x.efecto) ? [[l, 'no se le hicieron los aportes']] : [];
  });
  const [explica, causa] = causas.length === 1 ? causas[0] : [null, ''];
  return { lineas, explica, causa, varios: causas.length };
}

/** El cuerpo de la ficha: la cascada del residuo, en el orden en que se lee. */
function fichaBodyHtml(r, tol, results) {
  // Sin poder leer un concepto no hay recibo que armar: se dice qué celda es.
  if (conIlegible(r) && r.netoTeorico === null) return conclusionHtml(r, tol, {});
  const cfg = results.config;
  const tira = [
    { label: 'Neto teórico',            valor: fmt(r.netoTeorico) },
    { label: 'Explicado por el mes',    valor: fmt(r.explicado) },
    { label: 'Neto esperado',           valor: fmt(r.netoEsperado) },
    { label: 'Neto liquidado ajustado', valor: fmt(r.netoAjustado), tone: 'dark' },
    { label: 'Sin explicar',            valor: r.residuo === null ? 'sin comparar' : fmt(r.residuo), tone: isDiff(r.residuo ?? 0, tol) ? 'error' : undefined },
  ];

  const recibo = reciboDelLegajo(r, cfg), { lineas, explica } = recibo;
  const celda = (v) => (v === null || v === undefined ? '—' : fmt(v));
  const conSigno = (v) => (v === null || Math.abs(v) <= REDONDEO_EPS ? '' : `${v > 0 ? '+' : ''}${fmt(v)}`);
  const difNeto = r.netoAjustado === null ? null : r.netoAjustado - r.netoTeorico;
  const pie = [
    difNeto === null || Math.max(Math.abs(r.residuo), Math.abs(r.explicado)) <= REDONDEO_EPS ? '' : `De los ${conSigno(difNeto) || fmt(0)} de diferencia, los conceptos del mes explican ${fmt(r.explicado)} y quedan ${fmt(r.residuo)} sin explicar.`,
    r.devueltoDetalle?.length ? `El recibo pagó ${fmt(r.netoLiquidado)}. Para comparar no se cuenta lo que no es sueldo del mes: ${r.devueltoDetalle.map(d => `${d.label} ${fmt(Math.abs(d.importe))}${d.pagado ? '' : d.importe < 0 ? ' devuelto' : ' descontado'}`).join(', ')}.` : '',
    r.excedenteTope > REDONDEO_EPS && !r.sinAportes ? `Con el tope cargado tendría que haber aportado sobre ${fmt(r.remuLiquidado - r.excedenteTope)}${(r.baseJubLiquidada ?? null) === null ? '' : `; por la jubilación retenida, aportó sobre ${fmt(r.baseJubLiquidada)}`}.` : '',
    r.sac && r.sac.tope !== null && !r.sinAportes ? `Tope usado: ${fmt(results.topeUsado)} para lo del mes y ${fmt(r.sac.tope)} para el SAC, ${
      r.sac.dias < DIAS_SEMESTRE ? `que es la mitad por ${r.sac.dias} de los ${DIAS_SEMESTRE} días del semestre` : 'que es la mitad'}.` : '',
    r.ilegiblesPrev ? `Neto teórico del mes anterior: no se sabe, porque ese Tabulado trae ${textoDeIlegibles(r.ilegiblesPrev)}.`
      : r.netoTeoricoPrev === null ? (results.tienePrev ? 'Neto teórico del mes anterior: este legajo no estaba en el Tabulado del mes anterior, o es de otra empresa.' : 'Neto teórico del mes anterior: sin Tabulado cargado.') : `Neto teórico del mes anterior: ${fmt(r.netoTeoricoPrev)}.`,
  ].filter(Boolean).join(' ');

  return `
    <div class="netos-tira">
      ${tira.map(p => `
        <span class="netos-tira__p${p.tone ? ` netos-tira__p--${p.tone}` : ''}">
          <span class="netos-tira__l">${esc(p.label)}:</span>
          <b>${esc(p.valor)}</b>
        </span>`).join('')}
    </div>

    <div class="rb-section-h">El recibo, renglón por renglón</div>
    <div class="netos-recibo"><table class="netos-t">
      <thead><tr><th>Concepto</th><th class="num">Debería ser</th><th class="num">Salió</th><th class="num">Diferencia</th></tr></thead>
      <tbody>${lineas.map(l => `
        <tr class="${l === explica ? 'netos-t__row--explica' : l.sub ? 'netos-t__row--sub' : ''}">
          <th scope="row">${esc(l.label)}${l.nota ? ` <span class="netos-t__code">(${esc(l.nota)})</span>` : ''}</th>
          <td class="num">${celda(l.teo)}</td><td class="num">${celda(l.liq)}</td><td class="num">${conSigno(l.dif)}</td>
        </tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Neto</th><td class="num">${fmt(r.netoTeorico)}</td><td class="num">${celda(r.netoAjustado)}</td>
        <td class="num">${difNeto === null ? 'sin comparar' : conSigno(difNeto) || fmt(0)}</td></tr></tfoot>
    </table></div>
    <p class="netos-recibo__pie">${esc(pie)}</p>

    ${r.cascada.length === 0 ? '' : `
    <details class="netos-recibo__mes"><summary>Cuánto movió el neto cada concepto del mes: ${fmt(r.explicado)} en total</summary>
    <table class="netos-t netos-t--cascada">
      <thead><tr>
        <th>Concepto</th><th>Tipo</th><th class="num">Importe</th>
        <th class="num">Aportes</th><th class="num">Efecto en el neto</th>
      </tr></thead>
      <tbody>
        ${r.cascada.map(x => `
          <tr class="netos-t__row--${x.efecto >= 0 ? 'pos' : 'neg'}">
            <th scope="row">${esc(x.label)}${x.code ? ` <span class="netos-t__code">(${esc(x.code)})</span>` : ''}</th>
            <td>${esc(x.tipo)}</td>
            <td class="num">${x.importe > 0 ? '+' : ''}${fmt(x.importe)}</td>
            <td class="num">${fmt(x.tasa * 100)} %</td>
            <td class="num"><b>${x.efecto > 0 ? '+' : ''}${fmt(x.efecto)}</b></td>
          </tr>`).join('')}
      </tbody>
      <tfoot><tr>
        <th scope="row" colspan="2">Explicado por el mes</th>
        <td class="num">${fmt(r.cascada.reduce((a, x) => a + x.importe, 0))}</td>
        <td></td>
        <td class="num">${fmt(r.explicado)}</td>
      </tr></tfoot>
    </table></details>`}

    ${conclusionHtml(r, tol, recibo)}
  `;
}

/**
 * La conclusión de la ficha: qué mirar, descartando lo ya explicado.
 *
 * Es la única parte de la pantalla que no es un número: le dice al analista
 * dónde seguir. Sin esto la ficha explica muy bien una diferencia y lo deja
 * igual de solo que antes para resolverla.
 */
function conclusionHtml(r, tol, { explica, causa, varios }) {
  if (conIlegible(r)) {
    return `<div class="netos-conclusion netos-conclusion--warn">
      <span aria-hidden="true">⚠</span>
      <span>El Tabulado trae ${esc(textoDeIlegibles(r.ilegibles))}, que no se puede leer como importe, así que este
      legajo quedó sin comparar. Corregilo en el archivo y volvé a ejecutar.</span>
    </div>`;
  }
  if (r.residuo === null) {
    return `<div class="netos-conclusion netos-conclusion--warn">
      <span aria-hidden="true">⚠</span>
      <span>Este legajo no tiene neto liquidado en el Tabulado, así que no hay contra qué comparar el
      recibo teórico. Revisá si corresponde que esté en la nómina de este mes.</span>
    </div>`;
  }
  if (!isDiff(r.residuo, tol)) {
    return `<div class="netos-conclusion netos-conclusion--ok">
      <span aria-hidden="true">✓</span>
      <span>El neto liquidado coincide con el recibo teórico una vez descontados los conceptos del
      mes${isDiff(r.residuo, REDONDEO_EPS) ? `, con ${fmt(Math.abs(r.residuo))} de diferencia, dentro de la tolerancia de ${fmt(tol)}` : ''}.
      ${r.anticipoDistinto ? `Pero ojo: ${esc(textoDelAnticipo(r).charAt(0).toLowerCase() + textoDelAnticipo(r).slice(1))}. Miralo.`
        : fueraDeEscala(r) ? `Pero su básico no es el de la escala de la categoría "${esc(r.categoria)}": ${SUELE_SER_PROPORCIONAL}. Miralo.`
        : escalaSinVerificar(r) ? 'Falta verificar el básico contra la escala del convenio.'
        : 'No hay nada que revisar.'}</span>
    </div>`;
  }

  const pistas = [];
  if (r.anticipoDistinto) pistas.push(textoDelAnticipo(r));
  if (explica) pistas.push(`el renglón marcado, ${explica.label}, lo explica al centavo si ${causa}: verificalo en el recibo`);
  if (varios > 1) pistas.push(`hay ${varios} renglones del recibo que lo explican al centavo, así que no se sabe cuál es: miralos en el recibo`);
  if (r.perfilJubilado && !r.jubilado) {
    pistas.push('tiene perfil de jubilado que sigue trabajando (le retuvieron sólo jubilación '
      + 'teniendo las cuatro alícuotas declaradas): si lo es, tildalo en el Paso 2');
  }
  if (fueraDeEscala(r)) {
    pistas.push('su básico no coincide con ninguna columna de la escala de la categoría '
      + `"${r.categoria}", así que la diferencia puede venir de ahí`);
  }
  if (r.excedenteTope > REDONDEO_EPS && !r.sinAportes) {
    pistas.push(`superó el tope de la base de aportes en ${fmt(r.excedenteTope)}, verificá que el `
      + 'tope cargado sea el del mes');
  }
  if (pistas.length === 0) {
    pistas.push('ningún renglón la explica solo. Puede ser un concepto del recibo que no está en la configuración del control, o las '
      + 'retenciones: fijate si el recibo trae alguno que acá no aparece, y revisá el a cuenta de futuros aumentos y las alícuotas de retención de este legajo');
  }

  // La primera pista arranca la oración, así que va en mayúscula: se arma con
  // fragmentos y sin esto la frase queda "de la tolerancia de 100,00. los
  // conceptos del mes…".
  const frase = pistas.join('; ');
  return `<div class="netos-conclusion netos-conclusion--error">
    <span aria-hidden="true">⚠</span>
    <span>Quedan <b>${fmt(Math.abs(r.residuo))}</b> arriba de la tolerancia de ${fmt(tol)}.
    ${esc(frase.charAt(0).toUpperCase() + frase.slice(1))}.</span>
  </div>`;
}

// ── Vista "Totales por rubro" — la planilla, ordenada en bandas ──────────────
//
// Los mismos rubros de siempre, agrupados en tres bandas que se leen de
// izquierda a derecha: cómo se arma el neto teórico → qué se liquidó → qué
// queda sin explicar. Cada rubro dice abajo del título su base de cálculo, y la
// fila de TOTAL cierra por columna: eso es lo que hace que la vista sirva para
// comparar entre legajos, que es lo que la ficha no puede hacer.

export const BANDAS = [
  { label: 'Identificación',    cols: 2 },
  { label: 'Recibo teórico',    cols: 7 },
  { label: 'Lo que se liquidó', cols: 3 },
  { label: 'Conciliación',      cols: 2 },
];

/** Las 14 columnas de la planilla, con la base de cálculo de cada rubro. */
export const RUBROS = [
  { key: 'legajo',         label: 'Legajo',               num: false },
  { key: 'nombre',         label: 'Empleado',             num: false, empresa: true },
  { key: 'base',           label: 'Sueldo + AFA',         sub: '1003 + 1017',           num: true },
  { key: 'antiguedadTeo',  label: 'Antigüedad',           sub: '1 % por año',           num: true },
  { key: 'presentismoTeo', label: 'Presentismo',          sub: '8,33 %',                num: true },
  { key: 'remuTeo',        label: 'Remunerativo',         sub: 'base de aportes',       num: true },
  { key: 'noRemuTeo',      label: 'No remunerativo',      sub: 'acuerdo, c/ antig.',    num: true },
  { key: 'retencionesTeo', label: 'Retenciones',          sub: 'aportes + gremiales',   num: true },
  { key: 'netoTeorico',    label: 'Neto teórico',         sub: 'remun + no rem − ret',  num: true, cierre: true },
  { key: 'netoLiquidado',  label: 'Neto del recibo',      sub: 'Tabulado',              num: true },
  { key: 'devuelto',       label: 'Ajustes',              sub: 'anticipos + ganancias', num: true },
  { key: 'netoAjustado',   label: 'Neto ajustado',        sub: 'lo comparable',         num: true, cierre: true },
  { key: 'explicado',      label: 'Explicado por el mes', sub: 'efecto en el neto',     num: true },
  { key: 'residuo',        label: 'Sin explicar',         sub: null,                    num: true, dif: true },
];

function renderRubro(results, host) {
  const tol  = results.tolerancia;
  const rows = results.rows;

  const estadoSel = selectDeEstado(rows, tol);
  const marcaSel  = selectDeMarcas(rows);
  const { searchEl, exportEl, kpisEl } = createResultsToolbar(host,
    { left: marcaSel ? [estadoSel, marcaSel] : estadoSel });
  const filasEl = document.createElement('span');
  filasEl.className = 'results-kpi';
  kpisEl.appendChild(filasEl);
  renderExportMenu(exportEl, {
    onExcel: () => exportExcel(results),
    onCsv:   () => exportCsv(results),
    onCopy:  () => copiarAlPortapapeles(results),
  });

  const tableHost = document.createElement('div');
  host.appendChild(tableHost);

  const nota = document.createElement('p');
  nota.className = 'netos-nota text-muted';
  nota.textContent = 'Los mismos rubros de siempre, en tres bandas que se leen de izquierda a '
    + 'derecha: cómo se arma el neto teórico, qué se liquidó, y qué queda sin explicar. Legajo y '
    + 'empleado quedan fijos y la fila de TOTAL cierra por columna. El detalle largo de cada legajo '
    + 'vive en Fichas: acá se compara entre legajos y se totaliza.';
  host.appendChild(nota);

  const maxDiff = rows.reduce((m, r) => Math.max(m, Math.abs(r.residuo ?? 0)), 0);

  const draw = () => {
    const test  = testDeCategoria(estadoSel.value);
    const marca = marcaSel?.value ? testDeMarca(marcaSel.value) : () => true;
    const shown = rows.filter(r => test(r, tol) && marca(r));
    filasEl.innerHTML = `<strong>${shown.length}</strong> fila${shown.length === 1 ? '' : 's'}`;
    tableHost.innerHTML = shown.length === 0
      ? '<p class="text-muted">Ningún legajo en esta categoría.</p>'
      : tablaRubroHtml(shown, maxDiff, tol);
    const table = tableHost.querySelector('table');
    if (!table) return;
    wireTableTools(table, {
      rows: shown,
      getLabel: r => `${r.legajo} ${r.nombre} — ${r.empresa}`,
      searchEl,
      // enhanceGrid sólo sabe fijar 0, 1 o 2 columnas (css/components.css no
      // define un tercer nivel): legajo + empleado quedan fijas y el resto
      // scrollea — no es un límite de esta tabla en particular.
      stickyCols: 2,
    });
  };

  for (const el of [estadoSel, marcaSel].filter(Boolean)) el.addEventListener('change', draw);
  draw();
}

export function tablaRubroHtml(rows, maxDiff, tol) {
  // El rótulo de cada banda va dentro de un `<span>` sticky: al scrollear a la
  // derecha, sin eso se mete abajo de las dos columnas congeladas y desaparece
  // —y la banda ES la idea de esta vista.
  const bandas = BANDAS.map((b, i) => `
    <th colspan="${b.cols}" class="netos-banda${i === 0 ? ' netos-banda--id' : ''}">
      <span class="netos-banda__l">${esc(b.label)}</span>
    </th>`).join('');

  // La base de cálculo va debajo del título de cada rubro de importe. Legajo y
  // Empleado no tienen base: un sublabel ahí es ruido, no ayuda.
  const rubros = RUBROS.map(c => {
    const sub = c.dif ? `tolerancia ${fmt(tol)}` : c.sub;
    return `
    <th class="${c.num ? 'num ' : ''}${c.cierre ? 'netos-cierre ' : ''}${c.dif ? 'netos-dif-h' : ''}">
      ${esc(c.label)}
      ${sub ? `<span class="netos-sub">${esc(sub)}</span>` : ''}
    </th>`;
  }).join('');

  const celda = (r, c) => {
    if (c.dif) return diffCellHtml(r.residuo, { max: maxDiff, eps: tol, absentLabel: 'sin comparar' });
    if (!c.num) {
      return `<td>${esc(r[c.key])}${c.empresa ? ` <span class="netos-ficha__empresa">${esc(r.empresa)}</span>` : ''}</td>`;
    }
    return `<td class="num${c.cierre ? ' netos-cierre' : ''}">${r[c.key] === null ? '—' : fmt(r[c.key])}</td>`;
  };

  const body = rows.map(r => `<tr>${RUBROS.map(c => celda(r, c)).join('')}</tr>`).join('');

  // Se totaliza TODA columna de importe, no sólo las de cierre: es lo que hace
  // que la vista se llame "por rubro" — el analista compara el total de
  // antigüedad del mes contra el del mes pasado, no sólo el del neto.
  // Si ninguna fila trae el dato, el total tampoco: un 0,00 abajo de una columna de «—» parece un importe.
  const totales = RUBROS.slice(2).map(c => {
    const suma = rows.some(r => (r[c.key] ?? null) !== null) ? rows.reduce((a, r) => a + (r[c.key] ?? 0), 0) : null;
    if (c.dif) return `<td class="num netos-dif-h">${fmt(suma)}</td>`;
    return `<td class="num${c.cierre ? ' netos-cierre' : ''}">${fmt(suma)}</td>`;
  }).join('');

  return `
    <table class="data-table data-table--compact netos-rubro">
      <thead>
        <tr>${bandas}</tr>
        <tr>${rubros}</tr>
      </thead>
      <tbody>${body}</tbody>
      <tfoot><tr><td colspan="2">TOTAL — ${legajosN(rows.length)}</td>${totales}</tr></tfoot>
    </table>
  `;
}

// ── Export ───────────────────────────────────────────────────────────────────
//
// Las tres salidas llevan todos los legajos y todas las columnas, sin importar
// el filtro de pantalla. Este archivo lo mira el analista de Payroll, no
// Finanzas: por eso lleva la reconstrucción completa (D-020 no aplica).

const exportHeadersDelMes = (results) => [
  'Legajo', 'Nombre', 'Empresa', 'Convenio', 'Aplica el acuerdo', 'Categoría', 'Puesto',
  'Años antigüedad', 'Alícuotas', 'Sueldo + AFA',
  'Remunerativo teórico', 'No remun. teórico', 'Retenciones teóricas', 'Neto teórico',
  'Neto liquidado', 'Devuelto al neto', 'Neto liquidado ajustado',
  'Explicado por el mes', 'Sin explicar', 'Excedente del tope', 'Básico en escala',
  `Neto teórico, ${elMesAnterior(results)}`, `Movió contra ${elMesAnterior(results)}`,
];

// Sólo en el mes que trae SAC: el archivo de los demás no cambia.
const EXPORT_HEADERS_SAC = ['Tope usado para lo del mes', 'SAC remunerativo', 'Tope usado para el SAC', 'Días del semestre para el SAC'];
export const exportHeaders = (results) => (results.rows.some(r => r.sac) ? [...exportHeadersDelMes(results), ...EXPORT_HEADERS_SAC] : exportHeadersDelMes(results));

const exportRows = (results) => results.rows.map(r => ([
  r.legajo, r.nombre, r.empresa, r.convenio, r.aplicaAcuerdo ? 'sí' : 'no',
  r.categoria, r.puesto, r.aniosAntiguedad,
  r.sinAportes ? 'sin aportes por su puesto'
               : r.jubilado ? 'jubilado confirmado: sólo jubilación'
               : r.perfilJubilado ? 'perfil de jubilado sin confirmar'
               : r.tasas.delArchivo ? 'del Tabulado' : 'del Paso 2', r.base,
  r.remuTeo, r.noRemuTeo, r.retencionesTeo, r.netoTeorico,
  r.netoLiquidado, r.devuelto, r.netoAjustado,
  r.explicado, r.residuo, r.excedenteTope,
  r.sueldoLiq === null ? 'sueldo ilegible' : r.escalaOk === null ? (llegoLaEscala(results) ? 'sin categoría en la escala' : 'no llegó la escala') : r.escalaOk ? r.escalaMatch
    : fueraDeEscala(r) ? 'fuera de escala' : 'no se le pide la escala',
  r.netoTeoricoPrev, r.variacionMes,
  ...(!results.rows.some(x => x.sac) ? []
    : [r.sinAportes ? null : results.topeUsado, r.sac?.importe ?? null, r.sinAportes ? null : r.sac?.tope ?? null, r.sac?.dias ?? null]),
]));

/**
 * Las mismas filas para el .csv y para copiar: los importes como se leen en pantalla (coma decimal, dos decimales). Los
 * años de antigüedad y los días del SAC son una cantidad y van tal cual. En el .xlsx, en cambio, tienen que ser números.
 */
export function exportRowsTexto(results) {
  const cantidades = ['Años antigüedad', EXPORT_HEADERS_SAC[3]].map(h => exportHeaders(results).indexOf(h));
  return exportRows(results).map(fila => fila.map((v, i) => (typeof v === 'number' && !cantidades.includes(i) ? fmt(v) : v)));
}

function fileName(results, ext) {
  const p = results.period ? `_${String(results.period).replace(/[^\w-]/g, '')}` : '';
  return `ControlNetos${p}.${ext}`;
}

async function exportExcel(results) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Control de Netos');
  ws.addRow(exportHeaders(results));
  for (const r of exportRows(results)) ws.addRow(r);
  ws.getRow(1).font = { bold: true };
  await downloadWorkbook(wb, fileName(results, 'xlsx'), { control: 'Control de Netos', period: results.period });
}

function exportCsv(results) {
  downloadCsv(exportHeaders(results), exportRowsTexto(results), fileName(results, 'csv'));
}

const copiarAlPortapapeles = (results) => copyRowsToClipboard(exportHeaders(results), exportRowsTexto(results));
