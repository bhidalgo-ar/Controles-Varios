// meta4PaqueteAcreditacion.js — Control 20 del paquete de Meta4: acreditación bancaria
//
// La lógica viene de `correr_entregables_v3.py` (`leer_acreditaciones` y
// `c20_acreditacion`, carpeta de Migraciones, fuera de este repo). Acá está
// reescrita en JS: lee los archivos que se le mandan al banco para acreditar
// los sueldos y los cruza contra el neto de cada paga del mes y contra el CBU
// vigente de cada legajo.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste). Recibe el
// paquete ya armado (`armarPaquete`), el período, las notas de contexto y los
// archivos del banco tal como se soltaron en la pantalla, y devuelve el
// resultado con la misma forma que los demás controles del paquete.
//
// Reglas que no se pueden perder:
//   · Cada formato de banco se reconoce por su FORMA (largo del renglón y cómo
//     empieza), nunca por el nombre del archivo. Un archivo que no se reconoce
//     no se ignora: sale como error que dice qué se esperaba y qué se encontró.
//   · El importe se compara al centavo, salvo el formato de Piano (PAY 1023),
//     que manda pesos enteros: ahí la tolerancia es 1 peso por acreditación.
//   · La unidad es la PAGA (legajo y fecha de pago), no el legajo-mes: es la
//     excepción escrita a "sumar por legajo", igual que en el 11 (dos quincenas
//     son dos acreditaciones). Lo que sí se suma por legajo es la cuenta
//     partida: una paga acreditada en dos o más renglones.
//   · Una acreditación que no es de ninguna paga del mes y coincide con una
//     paga de otro mes se dice aparte (¿pago repetido?); cada paga de otro mes
//     explica un solo renglón.
//   · El CBU se compara sólo en las posiciones que trae el archivo (hay bancos
//     que lo mandan partido) contra los datos de pago vigentes a la fecha de
//     pago. Una acreditación en la cuenta en dólares del legajo es un hallazgo.
//   · El registro de control del final del archivo (cantidad y total) se
//     controla contra el detalle; un archivo que debería traerlo y no lo trae
//     puede estar cortado, y se dice.
//   · El CBU nunca se muestra entero: sólo los últimos 4 dígitos.
//   · Un CUIL puede tener más de un legajo (reingreso, dos empresas): manda el
//     legajo del renglón y, si no viene, el que tenga una paga con ese neto.
//   · Un TXT con un renglón de otro largo, o vuelto a guardar en otra
//     codificación, no se lee: las posiciones pueden estar corridas y el importe
//     que saldría es otro. La excepción es el de Santander guardado sin los
//     espacios del final: si están todos los campos que se usan, se lee.

import { fechaPaquete } from '../parsers/meta4PaqueteParser.js';
import { toIsoDate } from '../parsers/acreditacionesParser.js';
import { formatAmount as fmtNum, toNum } from '../utils/currency.js';
import { leerLibro } from '../utils/leerExcel.js';
import { sheetsWithData } from '../parsers/leerHoja.js';
import { legajosDeFilas } from './consolidate.js';

/** Dos importes que tienen que ser iguales (un centavo). */
const TOL_IGUAL = 0.01;
/** PAY 1023 (Piano) manda el importe en pesos enteros, redondeado o truncado. */
export const TOL_PESOS_ENTEROS = 1;
/** Meses hacia atrás del período en que se buscan las pagas que explican un renglón (igual que el script). */
const MESES_ATRAS = 2;
/** Con más renglones sin pareja que éstos en un legajo no se prueban las combinaciones de una cuenta partida. */
const MAX_PARTIDA = 10;
/** Concepto del neto cuando el cliente no tiene cargado otro (parámetro neto_por_concepto). */
const CONCEPTO_NETO = '9000';
/**
 * La fecha de una acreditación puede no ser la de la paga (feriado, el 1° del mes siguiente): hasta tantos días es la
 * misma. Los 10 días son una elección nuestra, no salen del script, de una norma ni de un archivo real: alcanzan para
 * un fin de semana largo y no llegan a la otra quincena. CRITERIO A CONFIRMAR con Guille.
 */
const DIAS_CERCA_DE_LA_PAGA = 10;

const exacto = (v) => Math.round(v * 1e6) / 1e6 || 0;
const centavos = (v) => {
  const s = v < 0 ? -1 : 1;
  return (s * Math.round(Number((Math.abs(v) * 100).toPrecision(12)))) / 100 || 0;
};
const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
const soloDigitos = (v) => String(v ?? '').replace(/\D/g, '');
const sinCeros = (v) => String(v).replace(/^0+/, '') || '0';
const ultimoDia = (period) => {
  const [a, m] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
const diasEntre = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
const porLegajo = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });

// ── Lectores de los archivos del banco ───────────────────────────────────────

/** Lo que el lector no puede leer de un archivo que sí reconoció (se informa, no se adivina). */
class LecturaError extends Error {}

/** Santander: hasta qué posición llegan los datos que se usan de una acreditación (el importe termina en la 458). */
const FIN_SANTANDER = 458;
/**
 * ¿Es una acreditación de Santander a la que sólo le sacaron los espacios del
 * final? Termina en un dato (con un carácter de menos en el medio quedarían los
 * espacios), y la fecha y el importe siguen en su lugar.
 */
const santanderRecortado = (l) => l[0] === 'D' && l.length >= FIN_SANTANDER && l.length < 650 && !/\s$/.test(l)
  && fecha8(l.slice(435, 443)) !== null && /^\d{15}$/.test(l.slice(443, 458));

/** Campo de sólo dígitos (sin los espacios de relleno), o null. */
const dig = (s) => {
  const t = String(s ?? '').trim();
  return /^\d+$/.test(t) ? t : null;
};
/** Importe en centavos (entero). Lo que no es un número no vale cero: corta la lectura. */
const cent = (s, renglon) => {
  const t = String(s ?? '').trim();
  if (!/^\d+$/.test(t)) throw new LecturaError(`el renglón ${renglon} trae un importe que no es un número`);
  return Number(t);
};
const entero = (s, renglon, que) => {
  const t = String(s ?? '').trim();
  if (!/^\d+$/.test(t)) throw new LecturaError(`el renglón ${renglon} (registro de control) trae ${que} que no es un número`);
  return Number(t);
};
const fecha8 = (s) => {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(s ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
const renglonDe = (renglon, x) => ({ renglon, cuil: null, legajo: null, centavos: 0, cbu: [], fecha: null, periodo: null, ...x });

// Diseños de registro (posiciones como las del script: `l.slice(a, b)` es la
// posición a+1 a b). Cada lector devuelve los renglones y el registro de control
// (`{ cantidad, centavos }`) o null. El CBU puede venir partido: se guarda como
// tramos `[desde, hasta, texto]` sobre los 22 dígitos, para comparar sólo esos.

/** "SUELDO 11-2026" → '2026-11', o null si el texto no trae un período. */
const periodoDe = (s) => {
  const m = /\b(0[1-9]|1[0-2])-(\d{4})\b/.exec(s);
  return m ? `${m[2]}-${m[1]}` : null;
};

/** Piano: 'PAY' por acreditación, 1023 caracteres (qué se paga, "SUELDO MM-AAAA", en 26-39); 'TRL' con cantidad (4-18) y total en centavos (19-33). */
function leerPay1023(L) {
  const det = []; let control = null;
  L.forEach((l, i) => {
    const n = i + 1;
    if (l.startsWith('PAY')) {
      det.push(renglonDe(n, { cuil: dig(l.slice(48, 59)), centavos: cent(l.slice(91, 106), n),
        cbu: [[0, 7, l.slice(451, 458)], [8, 22, l.slice(462, 476)]], periodo: periodoDe(l.slice(25, 39)) }));
    } else if (l.startsWith('TRL')) {
      control = { cantidad: entero(l.slice(3, 18), n, 'una cantidad'), centavos: cent(l.slice(18, 33), n) };
    }
  });
  return { det, control };
}

/**
 * Santander: H / D / T, 650 caracteres. D: legajo 3-18, CUIL 224-234, CBU
 * partido (bloque 1 en 403-410, bloque 2 en 414-427), fecha 436-443, importe
 * 444-458 (centavos). T: total 2-31 (centavos) y cantidad 32-38.
 */
function leerSantander650(L) {
  const det = []; let control = null;
  L.forEach((l, i) => {
    const n = i + 1;
    if (l.startsWith('D')) {
      det.push(renglonDe(n, { cuil: dig(l.slice(223, 234)), legajo: dig(l.slice(2, 18)), centavos: cent(l.slice(443, 458), n),
        cbu: [[0, 8, l.slice(402, 410)], [8, 22, l.slice(413, 427)]], fecha: fecha8(l.slice(435, 443)) }));
    } else if (l.startsWith('T')) {
      control = { cantidad: entero(l.slice(31, 38), n, 'una cantidad'), centavos: cent(l.slice(1, 31), n) };
    }
  });
  return { det, control };
}

/**
 * BBVA: 211 cabecera, 221 acreditación (222 a 224 son textos del mismo
 * empleado), 291 control. 221: legajo en 12-29, CBU 35-56, importe 57-81
 * (centavos), fecha 88-95, CUIL 98-110 (11 dígitos desde la 100, o con guiones
 * desde la 98).
 */
function leerBbva250(L) {
  const det = []; let control = null;
  L.forEach((l, i) => {
    const n = i + 1;
    if (l.startsWith('221')) {
      const doc = dig(l.slice(99, 110)) || soloDigitos(l.slice(97, 110));
      det.push(renglonDe(n, { cuil: doc.length === 11 ? doc : null, legajo: dig(l.slice(11, 29)), centavos: cent(l.slice(56, 81), n),
        cbu: [[0, 22, l.slice(34, 56)]], fecha: fecha8(l.slice(87, 95)) }));
    } else if (l.startsWith('291')) {
      control = { cantidad: entero(l.slice(24, 32), n, 'una cantidad'), centavos: cent(l.slice(9, 24), n) };
    }
  });
  return { det, control };
}

/**
 * Banco Provincia: 1 cabecera, 2 acreditación, 3 control; 100 caracteres.
 * 2: CBU 2-23, importe 24-33 (centavos), CUIL 49-59. 3: renglones del archivo
 * 2-7 (cuenta la cabecera y el control: se le restan 2) y total 8-18 (centavos).
 */
function leerProvincia100(L) {
  const det = []; let control = null;
  L.forEach((l, i) => {
    const n = i + 1;
    if (l.startsWith('2')) {
      det.push(renglonDe(n, { cuil: dig(l.slice(48, 59)), centavos: cent(l.slice(23, 33), n), cbu: [[0, 22, l.slice(1, 23)]] }));
    } else if (l.startsWith('3')) {
      control = { cantidad: entero(l.slice(1, 7), n, 'una cantidad') - 2, centavos: cent(l.slice(7, 18), n) };
    }
  });
  return { det, control };
}

/** Credicoop: un renglón por acreditación, sin registro de control; 173 caracteres. Importe 16-30 (centavos), CUIL 71-81, CBU 152-173. */
function leerCredicoop173(L) {
  const det = L.map((l, i) => renglonDe(i + 1, { cuil: dig(l.slice(70, 81)), centavos: cent(l.slice(15, 30), i + 1), cbu: [[0, 22, l.slice(151, 173)]] }));
  return { det, control: null };
}

/**
 * Un renglón por acreditación, sin cabecera ni registro de control; 130
 * caracteres: banco 1-4, 'C', CBU 26-47, nombre desde la 48, '1' en la 80,
 * importe 81-97 (centavos), '6' en la 98 y CUIL 99-109. No hay diseño de registro
 * del banco: las posiciones se dedujeron de tres archivos de Bonafide en los que
 * los 27 renglones coinciden con el neto, el CBU y el CUIL de Meta4.
 */
function leerRenglon130(L) {
  const det = L.map((l, i) => renglonDe(i + 1, { cuil: dig(l.slice(98, 109)), centavos: cent(l.slice(80, 97), i + 1), cbu: [[0, 22, l.slice(25, 47)]] }));
  return { det, control: null };
}
/** Banco, CBU que empieza con ese banco, importe y CUIL, cada uno en su lugar: con un dato corrido no se reconoce. */
const RE_RENGLON_130 = /^0(\d{3})C {20}\1\d{19}.{27} {5}1\d{17}6\d{11} {21}$/;

/**
 * CUIL e importe: primer renglón CUIT de la empresa + TAB + cantidad; después
 * CUIL + TAB + importe con coma decimal. No trae CBU: se controla sólo el
 * importe. La cantidad del primer renglón hace de registro de control.
 */
function leerCuilTab(L) {
  const det = L.slice(1).map((l, i) => {
    const [cu, imp] = l.split('\t');
    return renglonDe(i + 2, { cuil: soloDigitos(cu), centavos: Number(soloDigitos(imp)) });
  });
  return { det, control: { cantidad: Number(L[0].split('\t')[1]), centavos: det.reduce((s, d) => s + d.centavos, 0) } };
}

const RE_CUIL_TAB_CABECERA = /^\d\d-\d{8}-\d\t\d+$/;
const RE_CUIL_TAB_RENGLON = /^\d\d-\d{8}-\d\t[\d.]*\d,\d\d$/;

/**
 * Los formatos de banco que se saben leer, en el orden en que se prueban.
 * `tol`: tolerancia por acreditación. `conCola`: el formato trae registro de
 * control al final (si no aparece, el archivo puede estar cortado). `largos` y
 * `detalle`: cuánto mide un renglón y cómo empieza el de una acreditación.
 * `recortado`: si un renglón más corto se puede leer igual porque sólo le faltan
 * los espacios del final; `hasta`: dónde termina el último dato que se usa.
 */
export const FORMATOS_ACREDITACION = [
  { nombre: 'PAY 1023 (Piano)', espera: 'renglones de 1023 caracteres que empiezan con PAY',
    reconoce: L => L[0].startsWith('PAY') && L[0].length === 1023, leer: leerPay1023, tol: TOL_PESOS_ENTEROS, conCola: true, largos: [1023], detalle: 'PAY' },
  { nombre: 'Santander 650', espera: 'renglones de 650 caracteres que empiezan con H, D o T',
    reconoce: L => 'HDT'.includes(L[0][0]) && (L[0].length === 650 || (L[0].length < 650 && L.every(l => 'HDT'.includes(l[0])) && L.some(santanderRecortado))),
    leer: leerSantander650, tol: TOL_IGUAL, conCola: true, largos: [650], detalle: 'D', recortado: santanderRecortado, hasta: FIN_SANTANDER },
  { nombre: 'BBVA 250', espera: 'renglones de 249 o 250 caracteres que empiezan con 211 o 221',
    reconoce: L => ['211', '221'].includes(L[0].slice(0, 3)) && [249, 250].includes(L[0].length), leer: leerBbva250, tol: TOL_IGUAL, conCola: true, largos: [249, 250], detalle: '221' },
  // Sin pedir el '3' del final: un archivo cortado se tiene que leer igual, para avisar que le falta el control.
  { nombre: 'Provincia 100', espera: 'renglones de 100 caracteres, el primero empieza con 1',
    reconoce: L => L[0].length === 100 && L[0][0] === '1', leer: leerProvincia100, tol: TOL_IGUAL, conCola: true, largos: [100], detalle: '2' },
  { nombre: 'Credicoop 173', espera: 'todos los renglones de 173 caracteres que empiezan con 2',
    reconoce: L => L.every(l => l.length === 173 && l[0] === '2'), leer: leerCredicoop173, tol: TOL_IGUAL, conCola: false, largos: [173], detalle: '2' },
  { nombre: '130 caracteres (Bonafide)', espera: 'todos los renglones de 130 caracteres, que empiezan con el código del banco y una C',
    reconoce: L => L.every(l => RE_RENGLON_130.test(l)), leer: leerRenglon130, tol: TOL_IGUAL, conCola: false, largos: [130], detalle: '0' },
  { nombre: 'CUIL e importe (Campari)', espera: 'CUIT de la empresa, tabulación y cantidad en el primer renglón; después CUIL, tabulación e importe con coma decimal',
    reconoce: L => RE_CUIL_TAB_CABECERA.test(L[0]) && L.slice(1).every(l => RE_CUIL_TAB_RENGLON.test(l)), leer: leerCuilTab, tol: TOL_IGUAL, conCola: false },
];

/** Una Ñ o una tilde guardada en UTF-8 y leída de a un byte: "Ã" o "Â" y un símbolo. En el archivo original no aparece. */
const RE_OTRA_CODIFICACION = /\xC3[\x80-\xBF]|\xC2[\xA0-\xBF]/;
const USAR_ORIGINAL = 'Usá el archivo original, el que se le manda al banco, sin abrirlo ni volver a guardarlo';

/**
 * Los campos de estos archivos van por posición: con un carácter de más o de
 * menos se lee otro importe. Un renglón corrido corta la lectura. Un renglón que
 * no es de una acreditación puede venir más corto (sin los espacios del final).
 */
function controlarPosiciones(L, formato) {
  if (!formato.largos) return;
  const maximo = Math.max(...formato.largos);
  L.forEach((l, i) => {
    if (RE_OTRA_CODIFICACION.test(l)) {
      throw new LecturaError(`el renglón ${i + 1} tiene una Ñ o una tilde guardada en otra codificación, así que las posiciones quedaron corridas. ${USAR_ORIGINAL}`);
    }
    if (formato.largos.includes(l.length) || formato.recortado?.(l)) return;
    if (formato.hasta && l.startsWith(formato.detalle) && l.length < formato.hasta) {
      throw new LecturaError(`el renglón ${i + 1} tiene ${l.length} caracteres y el importe termina en la posición ${formato.hasta}: le faltan datos del final. ${USAR_ORIGINAL}`);
    }
    if (l.length > maximo || l.startsWith(formato.detalle)) {
      throw new LecturaError(`el renglón ${i + 1} tiene ${l.length} caracteres y en este formato son ${formato.largos.join(' o ')}: las posiciones pueden estar corridas y se leería otro importe. ${USAR_ORIGINAL}`);
    }
  });
}

const FORMATO_EXCEL = 'Excel con encabezados';
const normTxt = (v) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.\s]+/g, ' ').trim();
const esExcel = (nombre, bytes) => /\.(xlsx?|xlsm)$/i.test(nombre)
  || (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)
  || (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);

/** ¿La celda es el rótulo de una fila de total ("TOTAL", "Total general", "Subtotal")? */
const esRotuloTotal = (v) => /^(sub ?)?total(es)?( |$)/.test(normTxt(v));

/**
 * Qué columna es la que se acredita: "importe", "neto" o "monto". Con más de una
 * manda la que dice neto; después, la que no dice bruto. Si con eso no queda una
 * sola no se elige: tomar el bruto marcaría a toda la nómina.
 */
function columnaImporte(enc, hoja) {
  const tiene = (i, palabra) => enc[i].split(' ').includes(palabra);
  const todas = enc.map((_, i) => i).filter(i => ['importe', 'neto', 'monto'].some(p => tiene(i, p)));
  if (todas.length < 2) return todas.length ? todas[0] : -1;
  for (const xs of [todas.filter(i => tiene(i, 'neto')), todas.filter(i => !tiene(i, 'bruto'))]) if (xs.length === 1) return xs[0];
  throw new LecturaError(`la hoja "${hoja}" tiene más de una columna de importe (${todas.map(i => `"${enc[i]}"`).join(', ')}) y no se sabe cuál es la que se acreditó: dejá una sola, o que diga "neto"`);
}

/**
 * El listado de acreditación que baja Axton, en el diseño que haya elegido quien lo baja (con el detalle del movimiento o el
 * corto: legajo, nombre, CBU, fecha de pago y neto). Los nombres de estas columnas los pone Axton, pero los del corto también
 * los puede traer la planilla de un cliente de Meta4: ése vale sólo con el Paquete de Axton.
 */
const esListadoAxton = (enc, axton) => (enc.includes('procesado en movimiento') && enc.includes('fecha acreditacion'))
  || (axton && enc.includes('cbu') && ((enc.includes('apellido y nombre') && enc.includes('neto')) || (enc.includes('persona') && enc.includes('neto a acreditar'))));

/** El mismo listado bajado en grilla trae los encabezados pegados: cómo se llaman en el otro diseño. Vale sólo con el Paquete de Axton. */
const DE_LA_GRILLA = { netoacreditar: 'neto a acreditar', cbancbu: 'cbu', apellidoynombre: 'persona' };

/** Una hoja del Excel: sus acreditaciones, o null si no tiene los encabezados (lo primero que trae se suma a `vistos`). */
function leerHojaExcel(ws, hoja, vistos, axton) {
  const aoa = globalThis.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  for (let i = 0; i < Math.min(aoa.length, 30); i++) {
    const enc = Array.from(aoa[i] || [], h => (axton && DE_LA_GRILLA[normTxt(h)]) || normTxt(h));
    const col = (clave) => enc.findIndex(h => h.split(' ').includes(clave));
    const cLeg = col('legajo'), cCuil = col('cuil'), cCbu = col('cbu');
    const cImp = cLeg < 0 && cCuil < 0 ? -1 : columnaImporte(enc, hoja);
    if (cImp < 0) { if (enc.some(Boolean) && vistos.length < 3) vistos.push(aoa[i].map(normTxt).filter(Boolean).slice(0, 6).join(', ')); continue; }
    // El listado de acreditación de Axton (contacred) deja el neto en blanco cuando el recibo da cero: no hay nada
    // que acreditar. Sólo ahí el renglón se saltea, y se avisa. Si ese recibo tenía neto, sale igual: queda una paga sin acreditar.
    const esContacred = esListadoAxton(enc, axton);
    const cProc = esContacred ? enc.indexOf('procesado en movimiento') : -1;
    const cFecha = esContacred ? enc.findIndex(h => ['fecha acreditacion', 'fecha de pago', 'f r pago'].includes(h)) : -1;
    const cBanco = esContacred ? enc.indexOf('banco') : -1;
    const cForma = esContacred ? enc.findIndex(h => ['formadecobro', 'forma de cobro'].includes(h)) : -1;
    const texto = (f, c) => (c >= 0 ? String(f[c] ?? '').trim() : '');
    // Axton pega dos listados en la misma hoja (el de dólares y el de pesos, o dos empresas) y repite el título y los
    // encabezados. Se saltea sólo lo que no es una persona, y sólo si abajo vienen esos encabezados: si no, el renglón se dice.
    const esPersona = (f) => (cCuil >= 0 && soloDigitos(f?.[cCuil]).length === 11) || (cCbu >= 0 && soloDigitos(f?.[cCbu]) !== '')
      || (cLeg >= 0 && /^\S*\d\S*$/.test(String(f?.[cLeg] ?? '').trim()));
    const columnas = [cLeg, cCuil, cCbu, cImp].filter(c => c >= 0);
    const otroEncabezado = (f) => columnas.every(c => normTxt(f?.[c]) === normTxt(aoa[i][c]));
    const finDelTitulo = (j) => {
      for (let k = j; k < aoa.length && !esPersona(aoa[k]); k++) if (otroEncabezado(aoa[k])) return k;
      return -1;
    };
    const det = []; let sinQuien = 0, enBlanco = 0, sinProcesar = 0, sinFecha = 0;
    for (let j = i + 1; j < aoa.length; j++) {
      const f = aoa[j] || [];
      const cuilTxt = cCuil >= 0 ? soloDigitos(f[cCuil]) : '';
      const cuil = cuilTxt.length === 11 ? cuilTxt : null;
      const crudo = cLeg >= 0 ? (String(f[cLeg] ?? '').trim().replace(/\.0+$/, '') || null) : null;
      const legajo = !cuil && esRotuloTotal(crudo) ? null : crudo;   // "TOTAL" escrito en la columna del legajo no es un legajo
      const vacio = f[cImp] === null || f[cImp] === undefined || String(f[cImp]).trim() === '';
      if (vacio && !legajo && !cuil) continue;
      if (!legajo && !cuil) { sinQuien++; continue; }          // fila de totales o sin identificar: se cuenta y se dice
      const otro = toNum(f[cImp]) === null ? finDelTitulo(j) : -1;
      if (otro >= 0) { j = otro; continue; }
      if (vacio && esContacred) { enBlanco++; continue; }
      const imp = toNum(f[cImp]);
      if (imp === null) throw new LecturaError(`la fila ${j + 1} de la hoja "${hoja}" tiene legajo o CUIL y un importe que no se puede leer`);
      const cbuTxt = cCbu >= 0 ? soloDigitos(f[cCbu]) : '';
      det.push(renglonDe(j + 1, { cuil, legajo, hoja, centavos: Math.round(Number((imp * 100).toPrecision(15))), cbu: cbuTxt ? [[0, 22, cbuTxt]] : [], fecha: cFecha >= 0 ? toIsoDate(f[cFecha]) : null,
        ...(esContacred ? { banco: texto(f, cBanco), forma: texto(f, cForma) } : {}) }));
      if (cFecha >= 0 && !det.at(-1).fecha) sinFecha++;
      if (cProc >= 0 && ['', '0', 'no', 'false'].includes(normTxt(f[cProc]))) sinProcesar++;
    }
    return { hoja, det, sinQuien, enBlanco, sinProcesar, sinFecha, esContacred };
  }
  return null;
}

/**
 * Excel de acreditación: todas las hojas que tengan una fila de encabezados con
 * una columna de importe y una de legajo o de CUIL; el CBU es opcional (un
 * archivo puede traer una hoja por banco). El script de referencia no lee Excel
 * y no hay una muestra real: por eso no se adivina nada por posición — si los
 * encabezados no están, el archivo no se lee y se dice qué se buscó.
 * `copias`: hojas con las mismas acreditaciones que otra (no se suman dos
 * veces). `sinLeer`: hojas con datos y sin esos encabezados.
 */
function leerExcel(bytes, axton) {
  if (!globalThis.XLSX) throw new LecturaError('no está disponible el lector de Excel en esta pantalla');
  let wb;
  try { wb = leerLibro(bytes); } catch { throw new LecturaError('el archivo no se pudo abrir como Excel'); }
  const vistos = [], leidas = [], copias = [], sinLeer = [], huellas = new Set();
  const conDatos = new Set(sheetsWithData(wb));
  for (const hoja of wb.SheetNames) {
    const x = leerHojaExcel(wb.Sheets[hoja], hoja, vistos, axton);
    if (!x) { if (conDatos.has(hoja)) sinLeer.push(hoja); continue; }
    const huella = x.det.map(d => `${d.legajo ?? ''}|${d.cuil ?? ''}|${d.centavos}`).sort().join('\n');
    if (huella && huellas.has(huella)) { copias.push(hoja); continue; }
    huellas.add(huella);
    leidas.push(x);
  }
  if (!leidas.length) {
    throw new LecturaError('no se encontró una fila de encabezados con una columna de importe ("Importe", "Neto" o "Monto") y una de "Legajo" o "CUIL"'
      + (vistos.length ? `; lo primero que trae es: ${vistos.join(' / ')}` : '; las hojas están vacías'));
  }
  return { det: leidas.flatMap(x => x.det), control: null, sinQuien: leidas.reduce((n, x) => n + x.sinQuien, 0), enBlanco: leidas.reduce((n, x) => n + x.enBlanco, 0), sinProcesar: leidas.reduce((n, x) => n + x.sinProcesar, 0), sinFecha: leidas.reduce((n, x) => n + x.sinFecha, 0), esContacred: leidas.some(x => x.esContacred), hojas: leidas.map(x => x.hoja), copias, sinLeer };
}

/**
 * Lee los archivos del banco (TXT o Excel) tal como se soltaron. Un mismo
 * archivo subido dos veces (aunque tenga otro nombre) se lee una sola vez.
 *
 * @param {{ nombre: string, bytes: Uint8Array }[]} archivos
 * @param {{ axton?: boolean }} [opciones]   // axton: los archivos vienen con el Paquete de Axton
 * @returns {{
 *   renglones: object[],   // { archivo, renglon, cuil, legajo, centavos, importe, cbu: [desde, hasta, texto][], fecha, periodo, tol }
 *   archivos: object[],    // { nombre, formato, renglones, control: { cantidad, centavos }|null, sinCola }
 *   avisos: string[],      // lo que no frena: copias, archivos vacíos, filas de Excel sin identificar
 *   hojasSinLeer: string[],  // hojas de un Excel con datos y sin los encabezados que se buscan
 *   errores: string[],     // archivos que NO se controlaron: formato no reconocido o ilegible
 *   sinControlar: string[],  // el nombre de cada uno de esos archivos
 * }}
 */
export function leerAcreditaciones(archivos, { axton = false } = {}) {
  const leidos = [], avisos = [], errores = [], sinControlar = [], renglones = [], hojasSinLeer = [];
  const vistos = new Set();
  for (const a of archivos || []) {
    const nombre = String(a?.nombre ?? 'archivo sin nombre');
    const bytes = a?.bytes instanceof Uint8Array ? a.bytes : new Uint8Array(a?.bytes || []);
    // Los TXT de banco son de un byte por carácter (latin-1): así las posiciones no se corren con una Ñ.
    let texto = '';
    for (let i = 0; i < bytes.length; i += 8192) texto += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    if (vistos.has(texto)) { avisos.push(`${nombre} es copia de otro archivo ya leído: no se suma dos veces.`); continue; }
    vistos.add(texto);

    let formato, lectura;
    try {
      if (esExcel(nombre, bytes)) {
        formato = { nombre: FORMATO_EXCEL, tol: TOL_IGUAL, conCola: false };
        lectura = leerExcel(bytes, axton);
        if (lectura.sinQuien) avisos.push(`${nombre}: ${plural(lectura.sinQuien, 'fila', 'filas')} con importe y sin legajo ni CUIL (¿totales?) no se ${lectura.sinQuien === 1 ? 'leyó' : 'leyeron'} como acreditación.`);
        if (lectura.enBlanco) avisos.push(`${nombre}: ${plural(lectura.enBlanco, 'renglón', 'renglones')} con el neto en blanco, que es como Axton escribe un recibo que da cero: no se ${lectura.enBlanco === 1 ? 'toma' : 'toman'} como acreditación.`);
        if (lectura.esContacred) {
          avisos.push(`${nombre} es el listado de Axton, no un archivo del banco: prueba lo que se mandó a acreditar, no que se haya acreditado${lectura.sinProcesar
            ? ` (${plural(lectura.sinProcesar, 'renglón dice', 'renglones dicen')} que no está procesado en un movimiento)` : ''}.`);
        }
        if (lectura.sinFecha) avisos.push(`${nombre}: ${plural(lectura.sinFecha, 'renglón', 'renglones')} sin una fecha de acreditación que se pueda leer: no se pudo comprobar que ${lectura.sinFecha === 1 ? 'sea' : 'sean'} de este mes.`);
        const comillas = (xs) => xs.map(x => `"${x}"`).join(', ');
        if (lectura.hojas.length > 1) avisos.push(`${nombre}: se leyeron y se sumaron las hojas ${comillas(lectura.hojas)}.`);
        for (const x of lectura.copias) avisos.push(`${nombre}: la hoja "${x}" trae las mismas acreditaciones que otra hoja del archivo: no se suma dos veces.`);
        if (lectura.sinLeer.length) {
          avisos.push(`${nombre}: ${lectura.sinLeer.length === 1 ? 'la hoja' : 'las hojas'} ${comillas(lectura.sinLeer)} ${lectura.sinLeer.length === 1 ? 'tiene' : 'tienen'} datos y no se ${lectura.sinLeer.length === 1 ? 'leyó' : 'leyeron'}, `
            + `porque no se encontró una columna de importe y una de legajo o CUIL (${lectura.hojas.length === 1 ? 'se leyó sólo' : 'se leyeron sólo'} ${comillas(lectura.hojas)}).`);
          hojasSinLeer.push(...lectura.sinLeer.map(x => `${nombre}, hoja "${x}"`));
        }
      } else {
        const L = texto.split(/\r\n|\n|\r/).filter(l => l.trim());
        if (!L.length) { avisos.push(`${nombre} está vacío: no tiene acreditaciones.`); continue; }
        formato = FORMATOS_ACREDITACION.find(f => f.reconoce(L));
        if (!formato) {
          sinControlar.push(nombre);
          errores.push(`${nombre}: formato de banco no reconocido y no se controló. Se encontró: ${plural(L.length, 'renglón', 'renglones')}, el primero de ${L[0].length} caracteres`
            + `${/^[\x20-\x7e]{3}/.test(L[0]) ? ` que empieza con "${L[0].slice(0, 3)}"` : ''}. Se esperaba uno de: `
            + `${FORMATOS_ACREDITACION.map(f => `${f.nombre} (${f.espera})`).join('; ')}; o un Excel con encabezados. [FALTA: diseño de registro de ese banco]`
            + `${RE_OTRA_CODIFICACION.test(texto) ? ` Además tiene una Ñ o una tilde guardada en otra codificación, que corre las posiciones. ${USAR_ORIGINAL}.` : ''}`);
          continue;
        }
        controlarPosiciones(L, formato);
        lectura = formato.leer(L);
      }
    } catch (ex) {
      if (!(ex instanceof LecturaError)) throw ex;
      sinControlar.push(nombre);
      errores.push(`${nombre}${formato ? ` (${formato.nombre})` : ''}: no se pudo leer y no se controló: ${ex.message}.`);
      continue;
    }
    // Con varias hojas, el "renglón 5" sólo se encuentra si se dice de cuál.
    for (const d of lectura.det) { d.archivo = lectura.hojas?.length > 1 ? `${nombre}, hoja "${d.hoja}"` : nombre; d.tol = formato.tol; d.importe = d.centavos / 100; }
    leidos.push({ nombre, formato: formato.nombre, renglones: lectura.det, control: lectura.control, sinCola: formato.conCola && !lectura.control });
    renglones.push(...lectura.det);
  }
  return { renglones, archivos: leidos, avisos, errores, sinControlar, hojasSinLeer };
}

/** Qué le falta a un total de los archivos del banco, para su rótulo. Vacío si se leyeron todos. */
const faltaEnElTotal = (sinControlar) => (!sinControlar.length ? ''
  : sinControlar.length === 1 ? `sin el archivo ${sinControlar[0]}` : `sin ${sinControlar.length} archivos del banco`);

// ── Qué necesita el control ─────────────────────────────────────────────────

/**
 * Los archivos del período que el control pide además del paquete. Propuesta
 * de forma para `evaluarNecesidades`: `NECESIDADES[id].archivos` lista los ids,
 * y acá está lo que la pantalla necesita para pedirlos.
 */
export const ARCHIVOS_ACREDITACION = {
  acreditacion: {
    label: 'Archivo de acreditación del banco (TXT o Excel)',
    ayuda: 'El archivo que se le manda al banco para acreditar los sueldos del mes. Si hay más de uno (quincenas, varios bancos), van todos juntos.',
    multiple: true,
    acepta: '.txt,.dat,.xls,.xlsx',
  },
};

/**
 * Los datos de pago cargados en el legajo. En Axton, si el Tabulado no trae el CBU, la tabla se arma con el mismo listado
 * que mira este control: comparar contra eso daría siempre bien, así que no cuenta.
 */
const datosDelLegajo = (p) => (p.tablas.datos_pago?.some(r => r.DEL_LISTADO) ? null : p.tablas.datos_pago);

/** Si un listado es del mes que se controla: también el que no dice de qué mes es y el que se pagó a principios del siguiente. */
export function esDelMes({ mes }, period) {
  const [a, m] = period.split('-').map(Number);
  return !mes || mes === period || mes === new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 7);
}

export const NECESIDADES_ACREDITACION = {
  // El neto es el 9000 o el concepto del parámetro neto_por_concepto.
  m4p_acreditacion: {
    tablas: ['acumulado_largo', 'conceptos'], meses: 1, anclas: ['neto'], tambienLee: ['hist_empresas_base'],
    opcionales: [
      { tabla: 'datos_pago', falta: p => !datosDelLegajo(p), sinElla: 'no compara el CBU del archivo contra el del legajo: controla sólo el importe' },
      { tabla: 'empleados', falta: p => !p.tablas.empleados,
        sinElla: 'no puede saber de qué legajo es cada CUIL: un archivo de banco que identifica al empleado sólo por CUIL no se puede controlar' },
    ],
    pide: ['neto'], archivos: ['acreditacion'],
  },
};

export const TITULOS_ACREDITACION = {
  m4p_acreditacion: 'Acreditación bancaria',
};

/**
 * Parámetros por cliente propios de este control: ninguno. Usa
 * `neto_por_concepto`, que ya existe (hay que sumarle 'm4p_acreditacion' a sus
 * `controles`). La tolerancia de pesos enteros es del formato del archivo, no
 * del cliente.
 */
export const PARAMETROS_ACREDITACION = {};

// ── 20 Acreditación bancaria ────────────────────────────────────────────────

const noCorrio = (period, motivo, extra = {}) => ({ error: `Sin controlar: ${motivo}.`, period, ...extra });

/**
 * 20: cada acreditación de los archivos del banco contra el neto de una paga
 * del mes del mismo legajo, y su CBU contra los datos de pago vigentes a la
 * fecha de pago.
 *
 * @param {object} p - el paquete armado (`armarPaquete`)
 * @param {string} period - 'AAAA-MM'
 * @param {string[]} notasBase - notas de contexto del paquete
 * @param {{ nombre: string, bytes: Uint8Array }[]} archivos - los archivos del banco
 */
export function calcularAcreditacion(p, period, notasBase = [], archivos = [], { axton = false } = {}) {
  const base0 = Array.isArray(notasBase) ? notasBase : (notasBase?.notas || []);
  if (!archivos || !archivos.length) return noCorrio(period, 'no se cargó ningún archivo de acreditación del banco para el mes');
  // En Axton el listado del mes anterior se sube para ver quién cambió de cuenta (Datos bancarios): acá no se compara.
  const delPeriodo = axton ? archivos.filter(a => esDelMes(a, period)) : archivos;
  const { renglones: recs, archivos: leidos, avisos, errores, sinControlar, hojasSinLeer } = leerAcreditaciones(delPeriodo, { axton });
  if (!leidos.length) return noCorrio(period, `ningún archivo de acreditación se pudo leer. ${[...errores, ...avisos].join(' ')}`.trim().replace(/\.$/, ''));
  const hayEmpleados = Array.isArray(p.tablas.empleados);
  if (!hayEmpleados && recs.some(r => r.cuil && !r.legajo)) {
    return noCorrio(period, 'los archivos identifican al empleado por CUIL y el paquete no trae la tabla de empleados con el CUIL de cada legajo. '
      + `[FALTA: tabla empleados (ID_EMPLEADO, CUIL) en el paquete del portero] ${[...errores, ...avisos].join(' ')}`.trim().replace(/\.$/, ''));
  }

  const parametrosCliente = [];
  const notas = [];
  const fueraDeLegajo = [];
  const sueltas = [];                // filas que no son de una paga del mes
  const deArchivo = (quien, obs, sugerencia, extra = {}) => sueltas.push({ legajo: '', quien, pago: '', neto: null, acreditado: null, diferencia: null,
    archivo: '', cbu: '', alerta: true, sugerencia, obs, ...extra });

  // 0. Archivos que no se controlaron: no se ignoran.
  for (const e of errores) deArchivo('Archivo sin controlar', e, null);
  if (errores.length) fueraDeLegajo.push(`${plural(errores.length, 'archivo', 'archivos')} que no se ${errores.length === 1 ? 'pudo' : 'pudieron'} leer y no se ${errores.length === 1 ? 'controló' : 'controlaron'}`);

  if (hojasSinLeer.length) fueraDeLegajo.push(`${plural(hojasSinLeer.length, 'hoja', 'hojas')} de un Excel con datos que no se ${hojasSinLeer.length === 1 ? 'leyó' : 'leyeron'} (${hojasSinLeer.join('; ')})`);

  // 1. Cada archivo contra su registro de control.
  let malControl = 0, sinCola = 0;
  for (const a of leidos) {
    if (a.control) {
      const suma = a.renglones.reduce((s, r) => s + r.centavos, 0);
      // Como el script: un centavo de diferencia en el total no es una diferencia.
      if (a.control.cantidad !== a.renglones.length || Math.abs(suma - a.control.centavos) > 1) {
        malControl++;
        deArchivo(a.nombre, `El registro de control dice ${plural(a.control.cantidad, 'acreditación', 'acreditaciones')} por ${fmtNum(a.control.centavos / 100)} `
          + `y el detalle suma ${a.renglones.length} por ${fmtNum(suma / 100)}.`, 'real', { acreditado: suma / 100, diferencia: (suma - a.control.centavos) / 100, archivo: a.nombre });
      }
    } else if (a.sinCola) {
      sinCola++;
      deArchivo(a.nombre, `Archivo (${a.formato}) sin registro de control al final: puede estar cortado. Se leyeron ${plural(a.renglones.length, 'acreditación', 'acreditaciones')}.`,
        null, { archivo: a.nombre });
    }
  }
  if (malControl) fueraDeLegajo.push(`${plural(malControl, 'archivo', 'archivos')} cuyo detalle no coincide con su registro de control`);
  if (sinCola) fueraDeLegajo.push(`${plural(sinCola, 'archivo', 'archivos')} sin registro de control (puede estar cortado)`);

  // 2. Renglón → legajo: por CUIL (tabla empleados) y, si no, por el legajo del renglón (sin ceros adelante).
  // Un mismo CUIL puede tener varios legajos (reingreso, dos empresas): se guardan todos.
  const legajosDeCuil = new Map();
  for (const r of p.tablas.empleados || []) {
    const cuil = soloDigitos(r.CUIL), leg = p.keyFn(r.ID_EMPLEADO);
    if (!cuil) continue;
    if (!legajosDeCuil.has(cuil)) legajosDeCuil.set(cuil, []);
    if (!legajosDeCuil.get(cuil).includes(leg)) legajosDeCuil.get(cuil).push(leg);
  }
  const legsBase = new Set();
  // Como el script: sólo las pagas desde dos meses antes del período (la paga del mes se puede acreditar el 1° del
  // siguiente, y un renglón se explica con una paga cercana). Un legajo sin pagas en esa ventana es "no está en la base".
  const [anioP, mesP] = period.split('-').map(Number);
  const desdeMes = (() => { const d = new Date(Date.UTC(anioP, mesP - 1 - MESES_ATRAS, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; })();
  const enVentana = (t) => String(t.pago).slice(0, 7) >= desdeMes;
  for (const t of p.todasLasEntradas()) if (enVentana(t)) legsBase.add(t.leg);
  const porNum = new Map();
  for (const l of [...legsBase, ...[...legajosDeCuil.values()].flat()]) if (!porNum.has(sinCeros(l))) porNum.set(sinCeros(l), l);
  for (const r of recs) {
    const porCuil = (r.cuil && legajosDeCuil.get(r.cuil)) || [];
    const delRenglon = r.legajo ? porNum.get(sinCeros(r.legajo)) ?? null : null;
    r.leg = porCuil.length > 1 ? (porCuil.includes(delRenglon) ? delRenglon : null) : porCuil[0] ?? delRenglon;
    if (!r.leg && porCuil.length > 1) r.posibles = porCuil;   // se elige más abajo, cuando se saben los netos
  }

  // 3. Netos por paga (legajo y fecha de pago, todas las imputaciones): las del
  // mes, que son las que hay que acreditar, y las de los otros meses del
  // paquete, que sirven para explicar un renglón.
  const conArchivo = new Set(recs.flatMap(r => r.posibles || [r.leg]).filter(Boolean));
  const netoDe = new Map();          // legajo → { concepto, col, especifico }
  const usados = new Map();
  const neto = (leg) => {
    if (!netoDe.has(leg)) {
      // Sólo los legajos del mes (o del archivo) anotan el parámetro como usado.
      const enJuego = p.cobroEnMes(leg, period) || conArchivo.has(leg);
      const param = enJuego ? p.usarParam('neto_por_concepto', parametrosCliente, leg, period) : p.param('neto_por_concepto', leg, period);
      const esp = param !== null && param !== undefined;
      const concepto = esp ? String(param) : CONCEPTO_NETO;
      netoDe.set(leg, { concepto, col: esp ? p.colConcepto(concepto) : p.col('neto'), especifico: esp });
      if (enJuego) usados.set(concepto, esp ? `concepto ${concepto} (específico del cliente)` : `concepto ${CONCEPTO_NETO}`);
    }
    return netoDe.get(leg);
  };
  const clave = (l, f) => `${l}|${f}`;
  const partes = (k) => { const i = k.lastIndexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
  const netos = new Map();           // 'legajo|pago' → neto
  for (const t of p.todasLasEntradas()) {
    if (!enVentana(t)) continue;
    const { col } = neto(t.leg);
    if (!col || !t.cols.has(col)) continue;
    netos.set(clave(t.leg, t.pago), (netos.get(clave(t.leg, t.pago)) || 0) + t.cols.get(col));
  }
  const delMes = new Map(), otras = new Map();
  for (const [k, v] of netos) {
    if (exacto(v) <= 0) continue;
    (partes(k)[1].slice(0, 7) === period ? delMes : otras).set(k, exacto(v));
  }
  // Parámetro sin_acreditacion (empresa que paga sin archivo de banco): sus pagas no se esperan en los archivos.
  let sinAcreditacion = 0;
  for (const k of [...delMes.keys()]) {
    if (p.usarParam('sin_acreditacion', parametrosCliente, partes(k)[0], period)) { delMes.delete(k); sinAcreditacion++; }
  }
  if (sinAcreditacion) notas.push(`${plural(sinAcreditacion, 'paga no se espera', 'pagas no se esperan')} en los archivos: la empresa del legajo no acredita por archivo de banco (parámetro del cliente).`);

  // 4. Emparejar por legajo: uno a uno por importe, primero con la paga de la
  // fecha del renglón si la trae (D-184); después, los renglones que
  // juntos dan una paga sin pareja (cuenta partida); si quedan tantos renglones
  // como pagas, es un importe distinto; después, pagas de otro mes (cada una
  // explica un solo renglón).
  const pagasLeg = new Map();
  for (const k of delMes.keys()) { const [l, f] = partes(k); (pagasLeg.get(l) || pagasLeg.set(l, []).get(l)).push(f); }
  const otrasLeg = new Map();
  for (const k of otras.keys()) { const [l, f] = partes(k); (otrasLeg.get(l) || otrasLeg.set(l, []).get(l)).push(f); }
  const igual = (a, b, tol) => Math.abs(exacto(a - b)) <= tol;
  const conCorte = p.empresasSel.length > 0;
  const fin = ultimoDia(period);
  const empresaDe = (l) => p.empresaEnBase(l, fin) ?? p.empresaEl(l, fin);
  elegirLegajo();
  const porLeg = new Map();
  const sinLeg = [], otraEmp = [];
  for (const r of recs) {
    if (!r.leg) sinLeg.push(r);
    else if (!legsBase.has(r.leg)) otraEmp.push(r);
    else (porLeg.get(r.leg) || porLeg.set(r.leg, []).get(r.leg)).push(r);
  }
  const acreditada = new Map();      // 'legajo|pago' → renglones que la pagan
  const distintas = new Set();       // 'legajo|pago' emparejada con un importe distinto
  const sueltos = [], otroMes = [];
  const mayorPrimero = (a, b) => b.centavos - a.centavos;

  /**
   * Renglones de un CUIL con varios legajos y sin un legajo propio que lo aclare:
   * va al que tenga una paga del mes con ese neto. Si ninguno la tiene, al que
   * tenga una paga sin acreditar (importe distinto o cuenta partida), al que lo
   * explique una paga de otro mes, al de otra empresa de la base, o al que esté
   * en la base.
   */
  function elegirLegajo() {
    const dudosos = recs.filter(r => r.posibles);
    if (!dudosos.length) return;
    const tomadas = new Set();
    const pagaIgual = (pagas, importes, l, r, sirve = () => true) => (pagas.get(l) || []).find(f => sirve(f) && !tomadas.has(clave(l, f)) && igual(importes.get(clave(l, f)), r.importe, r.tol));
    // Primero los renglones que ya tienen legajo: se llevan su paga. En cada grupo, antes que nada la de la fecha del renglón.
    for (const grupo of [recs.filter(x => x.leg), dudosos]) {
      let sinPaga = grupo;
      for (const deSuFecha of [true, false]) {
        sinPaga = sinPaga.filter(r => {
          for (const l of r.posibles || [r.leg]) {
            const f = pagaIgual(pagasLeg, delMes, l, r, x => !deSuFecha || x === r.fecha);
            if (!f) continue;
            tomadas.add(clave(l, f));
            r.leg = l;
            return false;
          }
          return true;
        });
      }
    }
    for (const r of dudosos.filter(x => !x.leg)) {
      const alguno = (condicion) => r.posibles.find(condicion);
      r.leg = alguno(l => (pagasLeg.get(l) || []).some(f => !tomadas.has(clave(l, f))))
        ?? alguno(l => pagaIgual(otrasLeg, otras, l, r))
        ?? alguno(l => conCorte && !legsBase.has(l) && !p.empresasSel.includes(empresaDe(l)))
        ?? alguno(l => pagasLeg.has(l)) ?? alguno(l => legsBase.has(l)) ?? r.posibles[r.posibles.length - 1];
    }
  }
  /**
   * Los renglones (dos o más) que juntos dan el neto de una paga. Un legajo puede
   * tener dos pagas en el mes y las dos partidas (PGI). Con una sola paga sin
   * pareja valen todos los que quedaron, vengan como vengan; si no, sólo los de
   * una misma acreditación (la misma fecha o, si el formato no la trae, el mismo
   * archivo): juntar los de dos taparía dos importes mal que se compensan. Entre
   * varios grupos, el que da más justo y con menos renglones.
   */
  function cuentaPartida(rs, netoPaga, unaSola, esDeLaPaga = xs => new Set(xs.map(r => r.fecha || r.archivo)).size === 1) {
    const total = (xs) => xs.reduce((s, r) => s + r.centavos, 0) / 100;
    const suman = (xs) => xs.length >= 2 && igual(total(xs), netoPaga, xs.reduce((s, r) => s + r.tol, 0));
    if (unaSola && suman(rs)) return rs;
    if (rs.length > MAX_PARTIDA) return null;
    const grupos = [];
    for (let m = 1; m < 2 ** rs.length; m++) {
      const xs = rs.filter((_, i) => m & (1 << i));
      if (suman(xs) && esDeLaPaga(xs)) grupos.push(xs);
    }
    const falta = (xs) => Math.abs(exacto(total(xs) - netoPaga));
    return grupos.sort((a, b) => falta(a) - falta(b) || a.length - b.length)[0] || null;
  }
  for (const [l, rs] of porLeg) {
    let libres = [...(pagasLeg.get(l) || [])].sort();
    let resto = [...rs].sort(mayorPrimero);
    const esElNeto = (f, r) => igual(delMes.get(clave(l, f)), r.importe, r.tol);
    const esDeOtraPaga = (r) => pagasLeg.get(l)?.includes(r.fecha) || (otrasLeg.get(l) || []).some(x => x === r.fecha || igual(otras.get(clave(l, x)), r.importe, r.tol));
    const pagar = (f, juntos) => { acreditada.set(clave(l, f), juntos); resto = resto.filter(r => !juntos.includes(r)); libres = libres.filter(x => x !== f); };
    // La paga de la fecha del renglón va antes que otra con el mismo neto.
    for (const r of [...resto]) { const f = libres.find(x => x === r.fecha && esElNeto(x, r)); if (f) pagar(f, [r]); }
    // Lo mismo si es una parte de la paga de su fecha y justo coincide con el neto de otra.
    for (const f of [...libres]) {
      const juntos = cuentaPartida(resto.filter(r => r.fecha === f), delMes.get(clave(l, f)), false);
      if (juntos?.some(r => libres.some(x => x !== f && esElNeto(x, r)))) pagar(f, juntos);
    }
    for (const r of [...resto]) { const f = libres.find(x => esElNeto(x, r)); if (f) pagar(f, [r]); }
    const unaSola = libres.length === 1;
    for (const f of [...libres]) {
      // Un renglón por paga (o menos): son importes distintos, no una partida. Salvo que la sumen justo los que llevan su
      // fecha con otros que no son de otra paga del legajo, ni de este mes ni de los anteriores: es la suya en partes, y la
      // que no se acreditó es la otra (D-205).
      const juntos = resto.length <= libres.length
        ? cuentaPartida(resto.filter(r => r.fecha === f || (r.fecha && !esDeOtraPaga(r))), delMes.get(clave(l, f)), false, xs => xs.some(r => r.fecha === f))
        : cuentaPartida(resto, delMes.get(clave(l, f)), unaSola);
      if (juntos) pagar(f, juntos);
    }
    if (resto.length && resto.length === libres.length) {
      // Mismo número de acreditaciones y de pagas sin pareja: es un importe distinto, no algo que falta y algo que sobra.
      const pagasOrd = [...libres].sort((a, b) => delMes.get(clave(l, b)) - delMes.get(clave(l, a)));
      [...resto].sort(mayorPrimero).forEach((r, i) => { acreditada.set(clave(l, pagasOrd[i]), [r]); distintas.add(clave(l, pagasOrd[i])); });
      resto = [];
    }
    let otrasLibres = [...(otrasLeg.get(l) || [])].sort();
    for (const r of resto) {
      const f = otrasLibres.find(x => igual(otras.get(clave(l, x)), r.importe, r.tol));
      if (f) { otrasLibres = otrasLibres.filter(x => x !== f); otroMes.push({ r, pago: f, conPagas: !!pagasLeg.get(l)?.length }); } else sueltos.push(r);
    }
  }

  // La fecha que trae el archivo (Santander, BBVA): si no cae en el mes ni cerca de una de sus pagas, puede ser el
  // archivo de otro mes, y con los mismos netos cerraría igual. Se avisa y se compara. El de Piano no trae fecha sino
  // el período de cada sueldo: se avisa si es otro en la mayoría, porque con el mes puede ir un sueldo atrasado.
  const pagasDelMes = [...new Set([...delMes.keys()].map(k => partes(k)[1]))];
  let deOtraFecha = 0;
  for (const a of leidos) {
    const cuantas = (xs) => (xs.length === a.renglones.length ? 'Todas las acreditaciones' : `${xs.length} de las ${a.renglones.length} acreditaciones`);
    const deOtroPeriodo = a.renglones.filter(r => r.periodo && r.periodo !== period);
    if (deOtroPeriodo.length > a.renglones.length / 2) {
      deOtraFecha++;
      deArchivo(a.nombre, `${cuantas(deOtroPeriodo)} de este archivo dicen ser del sueldo de ${[...new Set(deOtroPeriodo.map(r => r.periodo))].sort().join(', ')} y se está controlando ${period}: `
        + 'puede ser el archivo de otro mes. Fijate si es el que corresponde; se comparó igual.', null, { archivo: a.nombre });
      continue;
    }
    const lejos = a.renglones.filter(r => r.fecha && r.fecha.slice(0, 7) !== period && !pagasDelMes.some(f => diasEntre(f, r.fecha) <= DIAS_CERCA_DE_LA_PAGA));
    if (!lejos.length) continue;
    deOtraFecha++;
    deArchivo(a.nombre, `${cuantas(lejos)} de este archivo tienen fecha ${[...new Set(lejos.map(r => r.fecha))].sort().join(', ')}, `
      + `lejos de las pagas del mes${pagasDelMes.length ? ` (${[...pagasDelMes].sort().join(', ')})` : ''}: puede ser el archivo de otro mes. Fijate si es el que corresponde; se comparó igual.`, null, { archivo: a.nombre });
  }
  if (deOtraFecha) fueraDeLegajo.push(`${plural(deOtraFecha, 'archivo', 'archivos')} del banco con fecha de otro mes`);

  // 5. CBU de cada renglón emparejado contra los datos de pago vigentes a la fecha de pago.
  const hayDatosPago = Array.isArray(datosDelLegajo(p));
  const dp = new Map();
  for (const r of datosDelLegajo(p) || []) {
    const l = p.keyFn(r.ID_EMPLEADO);
    (dp.get(l) || dp.set(l, []).get(l)).push(r);
  }
  /** CBU de las cuentas vigentes del legajo a la fecha: en pesos y en dólares (la forma de pago lleva el signo $: "TU$"). */
  const cbusVigentes = (l, f) => {
    const pesos = new Set(), dolares = new Set();
    for (const r of dp.get(l) || []) {
      const ini = fechaPaquete(r.FEC_INICIO), fin = fechaPaquete(r.FEC_FIN), cbu = soloDigitos(r.CBU);
      if ((ini === null || ini <= f) && (fin === null || fin >= f) && cbu.length === 22) {
        (String(r.ID_FORMA_PAGO ?? '').includes('$') ? dolares : pesos).add(cbu);
      }
    }
    return { pesos: [...pesos].sort(), dolares: [...dolares].sort() };
  };
  const cbuDeRenglones = (rs) => [...new Set(rs.filter(r => r.cbu.length).map(r => r.cbu[r.cbu.length - 1][2].slice(-4)))].join(', ');
  const hallazgos = new Map();       // 'legajo|pago' → [{ sugerencia, obs }]
  const anotar = (k, sugerencia, obs) => (hallazgos.get(k) || hallazgos.set(k, []).get(k)).push({ sugerencia, obs });
  const sinCbuMeta4 = new Set();
  const segundas = new Map();        // 'legajo|pago' → renglones a una cuenta que el Tabulado de Axton no trae
  let cbuComparados = 0;
  for (const k of [...acreditada.keys()].sort()) {
    const [l, f] = partes(k);
    const vig = cbusVigentes(l, f);
    for (const r of acreditada.get(k)) {
      if (!r.cbu.length) continue;   // el formato no trae CBU: se controla sólo el importe
      const es = (cb) => r.cbu.every(([a, z, txt]) => cb.slice(a, z) === txt);
      if (vig.pesos.some(es)) { cbuComparados++; continue; }
      const enDolares = vig.dolares.find(es);
      if (enDolares) {
        cbuComparados++;
        anotar(k, 'real', `Acreditado en la cuenta en dólares del legajo (${r.archivo}, renglón ${r.renglon}; el CBU termina en ${enDolares.slice(-4)}) y no en la de pesos.`);
        continue;
      }
      if (!vig.pesos.length) { sinCbuMeta4.add(l); continue; }
      // El Tabulado de Axton trae una sola cuenta por recibo. Si la paga va partida y la otra parte está en esa cuenta, ésta puede ser la segunda cuenta del legajo.
      if (axton && acreditada.get(k).some(x => x !== r && x.cbu.length && vig.pesos.some(cb => x.cbu.every(([a, z, txt]) => cb.slice(a, z) === txt)))) {
        segundas.set(k, [...(segundas.get(k) || []), r]);
        continue;
      }
      cbuComparados++;
      // El vigente más parecido y en qué dígitos difiere (sin mostrar el CBU entero).
      const difs = (cb) => r.cbu.flatMap(([a, , txt]) => [...txt].map((ch, i) => (cb[a + i] !== ch ? a + i + 1 : 0)).filter(Boolean));
      const cerca = vig.pesos.reduce((m, cb) => (difs(cb).length < difs(m).length ? cb : m));
      const d = difs(cerca);
      anotar(k, 'real', `El CBU del archivo ${r.archivo} (renglón ${r.renglon}) no es ninguno de los ${vig.pesos.length} vigentes en Meta4 para el legajo; contra el más parecido (termina en ${cerca.slice(-4)}) difiere en `
        + `${d.length <= 4 ? `${d.length === 1 ? 'el dígito' : 'los dígitos'} ${d.join(', ')} del CBU` : `${d.length} de los dígitos comparados`}.`);
    }
  }

  // Lo que se reparte es un recibo. Un recibo entero en otra cuenta (el aguinaldo pagado el mismo día que el sueldo) no es un reparto: se marca.
  for (const [k, rs] of [...segundas]) {
    const [l, f] = partes(k);
    const recibos = (p.tablas.recibos || []).filter(r => p.keyFn(r.legajo) === l && r.fec_pago === f && r.neto > 0).map(r => r.neto);
    if (recibos.length < 2) continue;
    // Un renglón puede juntar dos recibos enteros: también se prueban las sumas, sin llegar a la paga entera.
    const sumas = recibos.slice(0, 8).reduce((xs, v) => [...xs, ...xs.map(x => x + v)], [0]).slice(1, -1);
    const esEntero = (importe) => sumas.some(v => igual(v, importe, rs[0].tol));
    const juntos = rs.reduce((s, r) => s + r.centavos, 0) / 100;
    const enteros = rs.filter(r => esEntero(r.importe));
    const van = enteros.length ? enteros : esEntero(juntos) ? rs : [];
    if (!van.length) continue;
    segundas.delete(k);
    anotar(k, 'real', `${van.map(r => `${fmtNum(r.importe)} (${r.archivo}, renglón ${r.renglon})`).join(' y ')} ${van.length === 1 ? 'fue' : 'fueron'} a una cuenta que no es la del Tabulado (termina en ${cbuDeRenglones(van)}) y no es una parte: es el neto entero de uno o más recibos de esa fecha.`);
  }

  // 6. Hallazgos de importe y armado de las filas.
  for (const k of distintas) {
    const r = acreditada.get(k)[0];
    anotar(k, 'real', `Acreditado ${fmtNum(r.importe)} (${r.archivo}, renglón ${r.renglon}) contra neto ${fmtNum(centavos(delMes.get(k)))}: diferencia ${fmtNum(centavos(r.importe - delMes.get(k)))}.`);
  }
  const pagasConArchivo = new Set([...acreditada.keys()].map(k => partes(k)[1]));
  const faltan = [...delMes.keys()].filter(k => !acreditada.has(k)).sort();
  const formas = new Map();
  for (const [l, rows] of dp) {
    const vig = [...new Set(rows.filter(r => !String(r.FEC_FIN ?? '').trim()).map(r => String(r.ID_FORMA_PAGO ?? '').trim()))].sort().join(', ');
    formas.set(l, vig || 'sin dato');
  }
  const filas = [];
  for (const k of [...delMes.keys()]) {
    const [l, f] = partes(k);
    const rs = acreditada.get(k);
    const base = { legajo: l, pago: f, neto: centavos(delMes.get(k)), especifico: neto(l).especifico };
    if (!rs) {
      if (!pagasConArchivo.has(f)) continue;       // la paga entera no está en los archivos: va una sola fila, abajo
      filas.push({ ...base, acreditado: null, diferencia: null, archivo: '', cbu: '', alerta: true, sugerencia: null,
        obs: `Neto de la paga sin acreditación en los archivos de esa paga (forma de pago en Meta4: ${formas.get(l) || 'sin dato'}).` });
      continue;
    }
    const acred = rs.reduce((s, r) => s + r.centavos, 0) / 100;
    const hs = hallazgos.get(k) || [];
    const obs = hs.map(h => h.obs);
    if (!hs.length && rs.length > 1) obs.push(`Cuenta partida: la paga se acreditó en ${rs.length} renglones que suman el neto.${segundas.has(k)
      ? ` El Tabulado trae una sola cuenta por recibo: ${segundas.get(k).map(r => `el renglón ${r.renglon}`).join(' y ')} va a otra (termina en ${cbuDeRenglones(segundas.get(k))}). Confirmá en la ficha de Axton que también es del legajo.` : ''}`);
    filas.push({ ...base, acreditado: acred, diferencia: centavos(acred - delMes.get(k)),
      archivo: [...new Set(rs.map(r => r.archivo))].join(', '), renglones: rs.map(r => r.renglon).join(', '), cbu: cbuDeRenglones(rs),
      alerta: hs.length > 0, ...(segundas.has(k) && !hs.length ? { aviso: true, sinComprobar: true } : {}), sugerencia: hs.some(h => h.sugerencia === 'real') ? 'real' : null, obs: obs.join(' ') });
  }
  const deRenglon = (r, sugerencia, obs, extra = {}) => filas.push({ legajo: r.leg, pago: '', neto: null, acreditado: r.importe, diferencia: null,
    archivo: r.archivo, renglones: String(r.renglon), cbu: cbuDeRenglones([r]), alerta: true, sugerencia, obs, ...extra, especifico: 'especifico' in extra ? extra.especifico : neto(r.leg).especifico });
  for (const { r, pago, conPagas } of otroMes) {
    if (conPagas) deRenglon(r, null, `Acreditación (renglón ${r.renglon}) que no es de ninguna paga del mes y coincide con el neto de la paga del ${pago}: ¿pago repetido o de otro mes?`, { pago });
    else deRenglon(r, 'explicado', `Acreditación (renglón ${r.renglon}): el legajo no tiene pagas en el mes y coincide con el neto de la paga del ${pago}, de otro mes.`, { pago });
  }
  for (const r of sueltos) deRenglon(r, null, `Acreditación (renglón ${r.renglon}) sin una paga del legajo con ese neto, ni en el mes ni en los otros meses del paquete.`);
  for (const r of sinLeg) {
    deArchivo(`${r.archivo}, renglón ${r.renglon}`, `Renglón ${r.renglon}: acreditación de un documento o legajo que no está en la base.`, null,
      { acreditado: r.importe, archivo: r.archivo, renglones: String(r.renglon) });
  }
  if (sinLeg.length) fueraDeLegajo.push(`${plural(sinLeg.length, 'acreditación', 'acreditaciones')} de un documento o legajo que no está en la base`);
  const pagasSinArchivo = [...new Set(faltan.map(k => partes(k)[1]))].filter(f => !pagasConArchivo.has(f)).sort();
  for (const f of pagasSinArchivo) {
    const ks = faltan.filter(k => partes(k)[1] === f);
    const total = centavos(ks.reduce((s, k) => s + delMes.get(k), 0));
    deArchivo(`Paga del ${f}`, `La paga (${plural(ks.length, 'legajo', 'legajos')}, neto ${fmtNum(total)}) no está en ninguno de los archivos leídos: falta su archivo o se pagó por otro medio.`,
      null, { pago: f, neto: total });
  }
  if (pagasSinArchivo.length) fueraDeLegajo.push(`${plural(pagasSinArchivo.length, 'paga', 'pagas')} del mes que no ${pagasSinArchivo.length === 1 ? 'está' : 'están'} en ningún archivo`);

  // Legajos del archivo sin ninguna paga en el acumulado. Con corte por
  // empresa pueden ser de otra empresa de la base (se controlan en su corrida).
  const ajenas = [];
  for (const r of otraEmp) {
    const empresa = conCorte ? empresaDe(r.leg) : null;
    if (conCorte && !p.empresasSel.includes(empresa)) { ajenas.push(r); continue; }
    let deEmpresa = '';
    if (conCorte) {
      const hist = (p.histEmpBase || p.histEmp).get(r.leg) || [];
      const vigente = hist.some(h => (!h.inicio || h.inicio <= fin) && (!h.fin || h.fin >= fin));
      const hasta = hist.filter(h => h.empresa === empresa && h.fin).map(h => h.fin).sort().pop();
      deEmpresa = vigente ? ` que es de la empresa ${empresa}` : `, cuya última empresa en la historia leída es la ${empresa}${hasta ? ` (hasta ${hasta})` : ''}`;
    }
    deRenglon(r, null, `Acreditación (renglón ${r.renglon}) de un legajo sin paga en el mes${deEmpresa}: no tiene pagas desde dos meses antes del período.`, { especifico: false });
  }

  // Notas.
  const totalArch = recs.reduce((s, r) => s + r.centavos, 0) / 100;
  const totalMes = centavos([...delMes.values()].reduce((s, v) => s + v, 0));
  const deNeto = [...usados.values()].sort().join('; ') || `concepto ${CONCEPTO_NETO}`;
  notas.push(`Archivos: ${leidos.map(a => `${a.nombre} (${a.formato}, ${a.renglones.length})`).join('; ')}. ${plural(recs.length, 'acreditación', 'acreditaciones')} por ${fmtNum(totalArch)}. `
    + `Neto (${deNeto}) de las pagas del mes: ${delMes.size} por ${fmtNum(totalMes)}.`);
  notas.push(...base0, ...avisos);
  if (otroMes.length) {
    notas.push(`${plural(otroMes.length, 'acreditación coincide', 'acreditaciones coinciden')} con el neto de una paga de otro mes (${[...new Set(otroMes.map(x => x.pago))].sort().join(', ')}): `
      + 'no cuentan para este mes y cada paga explica una sola.');
  }
  if (ajenas.length) {
    notas.push(`Base con varias empresas: ${plural(ajenas.length, 'acreditación', 'acreditaciones')} (${fmtNum(ajenas.reduce((s, r) => s + r.centavos, 0) / 100)}) `
      + 'son de legajos sin pagas en esta empresa, que según su historia de empresas son de otra o no figuran en ella: se controlan en la corrida de la suya.');
  }
  if (segundas.size) {
    const conDos = [...new Set([...segundas.keys()].map(k => partes(k)[0]))].sort(porLegajo);
    fueraDeLegajo.push(`${plural(segundas.size, 'paga', 'pagas')} con una parte en una cuenta que el Tabulado de Axton no trae, sin comprobar`);
    notas.push(`${plural(segundas.size, 'paga va', 'pagas van')} a más de una cuenta y el Tabulado de Axton trae una sola por recibo: la otra no se pudo comprobar. Confirmala en la ficha de Axton (legajos ${conDos.slice(0, 20).join(', ')}${conDos.length > 20 ? ` y ${conDos.length - 20} más, señalados en la planilla` : ''}).`);
  }
  if (sinCbuMeta4.size) notas.push(`${plural(sinCbuMeta4.size, 'legajo', 'legajos')} sin CBU en los datos de pago de Meta4 vigentes a la fecha de pago: el CBU no se pudo comparar.`);
  if (!hayDatosPago) notas.push('[FALTA: tabla datos_pago en el paquete; sin ella no se compara el CBU]');
  if (!hayEmpleados) notas.push('El paquete no trae la tabla de empleados (legajo y CUIL): los renglones se asignaron por el legajo que trae el archivo.');
  const sinTotal = [...new Set(leidos.filter(a => !a.control && !a.sinCola && a.formato !== FORMATO_EXCEL).map(a => a.formato))];
  if (sinTotal.length) notas.push(`El formato ${sinTotal.join(' y el ')} no trae registro de control, así que no se puede saber si el archivo está completo.`);
  if (leidos.some(a => a.formato === FORMATO_EXCEL)) {
    notas.push('El Excel se leyó por sus encabezados (legajo o CUIL, importe y, si está, CBU): no trae registro de control, así que no se puede saber si está completo.');
  }
  const porTol = new Map();
  for (const a of leidos) {
    if (!a.renglones.length) continue;
    const t = a.renglones[0].tol;
    porTol.set(t, (porTol.get(t) || new Set()).add(a.formato));
  }
  notas.push(`Tolerancia por acreditación: ${[...porTol].sort((a, b) => a[0] - b[0]).map(([t, fs]) => `${fmtNum(t)} en ${[...fs].sort().join(', ')}`).join('; ')} `
    + '(sólo el formato de Piano manda pesos enteros).');

  const unidades = new Set([...[...delMes.keys()].map(k => partes(k)[0]), ...porLeg.keys()]);
  const comparados = new Set([...acreditada.keys()].map(k => partes(k)[0]));
  filas.sort((a, b) => porLegajo(a.legajo, b.legajo) || String(a.pago).localeCompare(String(b.pago)));
  filas.push(...sueltas);
  const alertas = new Set(filas.filter(f => f.alerta && f.legajo !== '').map(f => f.legajo)).size;
  const totalSin = faltaEnElTotal(sinControlar);
  return {
    controlId: 'm4p_acreditacion', period, totalSin, filas, notas, parametrosCliente, fueraDeLegajo,
    // Ningún legajo se pudo comparar contra el archivo: el control no vale como "sin diferencias".
    sinComparables: comparados.size === 0,
    fichas: [
      { label: 'Archivos leídos', value: leidos.length, sub: errores.length ? `${errores.length} sin controlar` : `${plural(recs.length, 'acreditación', 'acreditaciones')}`, tone: errores.length ? 'warn' : undefined },
      { label: totalSin ? `Total ${totalSin}` : 'Total acreditado', value: fmtNum(totalArch), sub: `neto de las pagas del mes: ${fmtNum(totalMes)}` },
      { label: 'Pagas del mes', value: delMes.size, sub: `${acreditada.size} con acreditación`, tone: acreditada.size < delMes.size ? 'warn' : undefined },
    ],
    legajosAlerta: legajosDeFilas(filas, f => f.alerta && f.legajo !== ''),
    conteos: { evaluados: unidades.size, alertas, comparados: comparados.size, archivos: leidos.length, archivosSinControlar: errores.length,
      acreditaciones: recs.length, pagasDelMes: delMes.size, pagasAcreditadas: acreditada.size, cbuComparados,
      totalAcreditado: totalArch, totalNeto: totalMes, pagasSinArchivo: pagasSinArchivo.length, sinLegajo: sinLeg.length, otroMes: otroMes.length, deOtraEmpresa: ajenas.length },
  };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const texto = (key, label, band, extra = {}) => ({ key, label, band, cell: f => escHtml(f[key] || '—'), csv: f => f[key] || '', ...extra });
const importe = (key, label, band, extra = {}) => ({ key, label, band, num: true, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

/** Columnas de la planilla, con la misma forma que `COLUMNAS_ENTREGABLES`. El CBU va con los últimos 4 dígitos. */
export const COLUMNAS_ACREDITACION = {
  m4p_acreditacion: ({ legajo, obs, sug }) => [legajo,
    texto('pago', 'Fecha de pago', 'Paga'),
    importe('neto', 'Neto liquidado', 'Paga', { close: true }),
    importe('acreditado', 'Acreditado', 'Archivo del banco'),
    importe('diferencia', 'Diferencia', 'Archivo del banco'),
    texto('archivo', 'Archivo', 'Archivo del banco'),
    { key: 'cbu', label: 'CBU', sub: 'últimos 4 dígitos', band: 'Archivo del banco', close: true, cell: f => escHtml(f.cbu ? `…${f.cbu}` : '—'), csv: f => (f.cbu ? `…${f.cbu}` : '') },
    obs, sug],
};
