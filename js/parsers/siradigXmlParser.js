// siradigXmlParser.js — Lector del ZIP del F.572 (SIRADIG) que el empleador baja de ARCA
//
// Abre el ZIP "resultadosXML", lee cada XML y devuelve una presentación por
// archivo, con lo que el empleado declaró tal cual lo dice ARCA. No compara
// nada: eso lo hacen los controles 13 y 14 del paquete Meta4
// (js/controls/meta4PaqueteFiscal.js). Portado del Control IG de H&A
// (`control_ig_siradig_xml.js`), por decisión de Guille del 05/12/2026.
//
// Cómo es el XML (manual SiRADIG-Empleador v1.24):
//   · un archivo por empleado, con su última presentación al momento de la bajada;
//   · "sección A" (…presentacion_NNN.xml): el empleado eligió a ESTE empleador
//     como agente de retención; trae cargas de familia, otros empleos,
//     deducciones y pagos a cuenta;
//   · "sección B" (…_b.xml, o con <agenteRetencion>): eligió a OTRO empleador;
//     trae sólo quién es ese agente.
//
// Reglas de la casa: un dato que no viene queda null, nunca cero. No usa
// DOMParser (en node no existe): el lector de XML es propio y chico, así el
// test corre exactamente lo mismo que la pantalla. El ZIP se abre con la parte
// CFB de SheetJS, que la app ya trae: no se suma ninguna librería.
//
// Privacidad: del familiar se guarda el documento, la fecha de nacimiento y lo
// declarado; el nombre no. Del empleado, el CUIL (es la clave contra Meta4).

/** Textos de los avisos que salen del propio XML. */
export const AVISOS_XML = {
  sinDetalleMensual: 'Sin detalle mensual en el XML',
  mesesNoSuman: 'Los meses no suman el total',
  duplicado: 'Dos XML del mismo empleado en el ZIP',
};

// ── Lector de XML chico, sin DOMParser ───────────────────────────────────────
// Arma un árbol { tag, attrs, children, text }. Alcanza para los XML de ARCA:
// sin DTD ni CDATA. Saca el prefijo de namespace de los nombres, porque ARCA
// los manda sin namespace aunque el XSD declare uno.

function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e === 'amp') return '&';
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    return String.fromCharCode(e.charAt(1) === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  });
}
const localName = (n) => { const i = n.indexOf(':'); return i >= 0 ? n.slice(i + 1) : n; };

/** Texto XML → nodo raíz, o null si no hay ninguno. */
export function parseXml(text) {
  const root = { tag: '#doc', attrs: {}, children: [], text: '' };
  const stack = [root];
  const clean = String(text ?? '').replace(/^﻿/, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const re = /<(\/?)([A-Za-z_][\w:.\-]*)((?:\s+[\w:.\-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(clean))) {
    const current = stack[stack.length - 1];
    if (m[5] !== undefined) { if (m[5].trim()) current.text += unescapeXml(m[5]); continue; }
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const node = { tag: localName(m[2]), attrs: {}, children: [], text: '' };
    const ra = /([\w:.\-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = ra.exec(m[3] || ''))) node.attrs[localName(a[1])] = unescapeXml(a[3] !== undefined ? a[3] : a[4]);
    current.children.push(node);
    if (!m[4]) stack.push(node);
  }
  return root.children[0] || null;
}
const child = (n, tag) => (n ? n.children.find(h => h.tag === tag) || null : null);
const childrenOf = (n, tag) => (n ? n.children.filter(h => h.tag === tag) : []);
const textOf = (n, tag) => { const h = child(n, tag); return h ? h.text.trim() : null; };

/** Número del XML: punto decimal, sin miles. Un campo que no viene es null, no cero. */
function xmlNumber(s) {
  if (s === null || s === undefined || String(s).trim() === '') return null;
  const v = parseFloat(String(s).replace(',', '.'));
  return Number.isNaN(v) ? null : v;
}
/** Sólo los dígitos de un CUIL o documento ('' si no hay). */
export const onlyDigits = (s) => String(s ?? '').replace(/\D/g, '');
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * El detalle mes a mes de una deducción: <periodos><periodo mesDesde mesHasta
 * montoMensual/>. Los períodos se pueden solapar (pasa en el tipo 21): se suman.
 */
function byMonthOf(n) {
  const ps = childrenOf(child(n, 'periodos'), 'periodo');
  if (!ps.length) return null;
  const out = {};
  for (const p of ps) {
    const d = parseInt(p.attrs.mesDesde, 10), h = parseInt(p.attrs.mesHasta, 10), mm = xmlNumber(p.attrs.montoMensual);
    if (!(d >= 1 && h >= d && h <= 12) || mm === null) continue;
    for (let k = d; k <= h; k++) out[k] = round2((out[k] || 0) + mm);
  }
  return out;
}
function detailsOf(n) {
  const o = {};
  for (const d of childrenOf(child(n, 'detalles'), 'detalle')) if (d.attrs.nombre) o[d.attrs.nombre] = d.attrs.valor;
  return o;
}

/**
 * De un XML a una presentación. Devuelve null si el archivo no es una
 * <presentacion>.
 *
 * @param {string} text - el XML
 * @param {string|null} fileName - nombre del archivo dentro del ZIP
 * @returns {object|null} presentación: { fileName, section: 'A'|'B', year,
 *   number, date, cuil, isWithholdingAgent, otherAgentCuil, dependents[],
 *   deductions[], otherJobs[], adjustments[], payments[], notices[] }
 */
export function presentationFromXml(text, fileName = null) {
  const root = parseXml(text);
  if (!root || root.tag !== 'presentacion') return null;
  const emp = child(root, 'empleado'), agent = child(root, 'agenteRetencion');
  const section = agent || /_b\.xml$/i.test(fileName || '') ? 'B' : 'A';
  const p = {
    fileName: fileName || null, zipDate: null,
    version: root.attrs.version || null, section,
    year: xmlNumber(textOf(root, 'periodo')), number: xmlNumber(textOf(root, 'nroPresentacion')),
    date: textOf(root, 'fechaPresentacion'),
    cuil: onlyDigits(textOf(emp, 'cuit')),
    isWithholdingAgent: section === 'A',
    otherAgentCuil: agent ? onlyDigits(textOf(agent, 'cuit')) || null : null,
    dependents: [], deductions: [], otherJobs: [], adjustments: [], payments: [], notices: [],
  };
  // Si falta el año en <periodo>, se toma del nombre del archivo (CUIL_AAAA_presentacion_NNN.xml).
  if (p.year === null) { const ma = /_(\d{4})_presentacion/i.exec(fileName || ''); if (ma) p.year = Number(ma[1]); }
  // Cargas de familia, tal cual: el parentesco va con el código de ARCA; cada
  // control lo traduce con la tabla de la norma. El nombre del familiar no se guarda.
  for (const c of childrenOf(child(root, 'cargasFamilia'), 'cargaFamilia')) {
    p.dependents.push({
      relationship: textOf(c, 'parentesco'), document: onlyDigits(textOf(c, 'nroDoc')),
      birthDate: textOf(c, 'fechaNac'),
      monthFrom: xmlNumber(textOf(c, 'mesDesde')), monthTo: xmlNumber(textOf(c, 'mesHasta')),
      percentage: xmlNumber(textOf(c, 'porcentajeDeduccion')),
    });
  }
  // Otros empleos: por empleador y por mes, todos los campos numéricos con su nombre de ARCA.
  for (const e of childrenOf(child(root, 'ganLiqOtrosEmpEnt'), 'empEnt')) {
    const o = { cuit: onlyDigits(textOf(e, 'cuit')), byMonth: {} };
    for (const ia of childrenOf(child(e, 'ingresosAportes'), 'ingAp')) {
      const m = parseInt(ia.attrs.mes, 10);
      if (!(m >= 1 && m <= 12)) continue;
      const d = o.byMonth[m] || (o.byMonth[m] = {});
      for (const c of ia.children) {
        if (/Detalle$/.test(c.tag)) continue;
        const v = xmlNumber(c.text);
        if (v === null) continue;
        d[c.tag] = round2((d[c.tag] || 0) + v);   // un mismo mes puede venir dos veces: se suma
      }
    }
    p.otherJobs.push(o);
  }
  // Deducciones: un elemento por prestador, por familiar y tipo de gasto (32) o por mes y motivo (99).
  for (const d of childrenOf(child(root, 'deducciones'), 'deduccion')) {
    const det = detailsOf(d), total = xmlNumber(textOf(d, 'montoTotal'));
    const x = { type: d.attrs.tipo, total, byMonth: byMonthOf(d), reason: det.motivo || null,
      month: det.mes ? parseInt(det.mes, 10) : null, notices: [] };
    if (x.type === '99' && x.month >= 1 && x.month <= 12 && total !== null) x.byMonth = { [x.month]: total };
    if (!x.byMonth) x.notices.push(AVISOS_XML.sinDetalleMensual);
    else if (total !== null) {
      const sum = round2(Object.values(x.byMonth).reduce((a, v) => a + v, 0));
      if (Math.abs(sum - total) > 0.01) x.notices.push(AVISOS_XML.mesesNoSuman);
    }
    p.deductions.push(x);
  }
  // Ajustes de años anteriores. El tipo 2 es el retiro de un aporte a una SGR: lo que se había deducido vuelve a la base.
  for (const a of childrenOf(child(root, 'ajustes'), 'ajuste')) {
    p.adjustments.push({ type: a.attrs.tipo ?? null, total: xmlNumber(textOf(a, 'montoTotal')) });
  }
  // Pagos a cuenta: impuesto al cheque, percepciones y demás.
  for (const r of childrenOf(child(root, 'retPerPagos'), 'retPerPago')) p.payments.push({ type: r.attrs.tipo ?? null, total: xmlNumber(textOf(r, 'montoTotal')) });
  return p;
}

/**
 * Las fechas internas ('AAAA-MM-DD') de los XML de un ZIP, leídas del encabezado de cada uno. No se usa la que arma SheetJS: parte de la fecha de hoy, y si
 * hoy es 29, 30 o 31 y el mes del archivo es más corto, la corre al mes siguiente.
 */
function fechasDelZip(data) {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength), out = [];
  let fin = data.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054B50) fin--;
  if (fin < 0) return out;
  for (let p = v.getUint32(fin + 16, true); p + 46 <= fin && v.getUint32(p, true) === 0x02014B50;) {
    const f = v.getUint16(v.getUint32(p + 42, true) + 12, true), largo = v.getUint16(p + 28, true), dia = f & 31, mes = (f >> 5) & 15;
    if (dia && mes && /\.xml$/i.test(new TextDecoder().decode(data.subarray(p + 46, p + 46 + largo)))) {
      out.push(`${(f >> 9) + 1980}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`);
    }
    p += 46 + largo + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}

/**
 * Abre un ZIP del F.572 y lee sus XML.
 *
 * @param {Uint8Array|ArrayBuffer} bytes - el ZIP tal como se leyó del disco
 * @param {object} [XLSXlib] - SheetJS (por defecto, el global que carga index.html)
 * @returns {{ presentations: object[], files: number, downloadDate: string|null, errors: string[] }}
 *   `downloadDate`: la fecha interna de las entradas del ZIP, que es el día en
 *   que se bajó de ARCA (null si el ZIP no la trae). `errors`: los archivos que
 *   no se pudieron leer, en castellano.
 */
export function readSiradigZip(bytes, XLSXlib = globalThis.XLSX) {
  // En node, `await import('xlsx')` deja la librería en `default`.
  const CFB = XLSXlib?.CFB || XLSXlib?.default?.CFB;
  if (!CFB) throw new Error('No está cargada la librería que abre el ZIP (SheetJS).');
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!(data.length > 3 && data[0] === 0x50 && data[1] === 0x4B)) {
    throw new Error('el archivo no es un ZIP (se espera el "resultadosXML.zip" que se baja de ARCA)');
  }
  const cfb = CFB.read(data, { type: 'array' });
  const decoder = new TextDecoder('utf-8');
  const presentations = [], errors = [];
  let files = 0;
  cfb.FileIndex.forEach((fi, i) => {
    const path = String(cfb.FullPaths[i] || '');
    if (fi.type !== 2 || !/\.xml$/i.test(path)) return;
    files += 1;
    const name = path.split('/').pop();
    const content = fi.content instanceof Uint8Array ? fi.content : Uint8Array.from(fi.content || []);
    const p = presentationFromXml(decoder.decode(content), name);
    if (p && p.cuil) presentations.push(p);
    else errors.push(`${name}: no es una presentación del F.572 o no trae el CUIL del empleado`);
  });
  const downloadDate = fechasDelZip(data).sort().pop() ?? null;
  for (const p of presentations) p.zipDate = downloadDate;
  return { presentations, files, downloadDate, errors };
}

/**
 * Una presentación por empleado: por CUIL gana el número de presentación más
 * alto (D-048 del Control IG: los ZIP de varios meses se juntan antes de
 * elegir). Si empatan una A y una B, gana la A. El mismo XML en dos ZIP no es
 * "dos veces"; dos presentaciones distintas del mismo CUIL sí, y se avisa.
 *
 * @param {object[]} list - presentaciones de `readSiradigZip`
 * @returns {{ byCuil: Map<string, object>, duplicates: number }}
 */
export function choosePresentations(list) {
  const byCuil = new Map();
  let duplicates = 0;
  for (const p of list) {
    if (!p.cuil) continue;
    const prev = byCuil.get(p.cuil);
    if (!prev) { byCuil.set(p.cuil, p); continue; }
    const np = p.number || 0, nprev = prev.number || 0;
    if (prev === p || (prev.fileName && prev.fileName === p.fileName && nprev === np)) continue;
    duplicates += 1;
    const wins = np > nprev || (np === nprev && p.section === 'A' && prev.section === 'B');
    const kept = wins ? p : prev;
    if (!kept.notices.includes(AVISOS_XML.duplicado)) kept.notices.push(AVISOS_XML.duplicado);
    byCuil.set(p.cuil, kept);
  }
  return { byCuil, duplicates };
}

/** Total del año de cada tipo de deducción: la suma de todos sus elementos. Un tipo sin ninguno no figura. */
export function totalByType(p) {
  const t = {};
  for (const d of p.deductions) { if (d.total === null) continue; t[d.type] = round2((t[d.type] || 0) + d.total); }
  return t;
}

/**
 * Lo declarado de un tipo acumulado hasta el mes m. null si ese tipo no trae
 * detalle mensual (9, 10, 25): el que llama decide, nunca se lee como cero.
 */
export function accumulatedToMonth(p, type, m) {
  const ds = p.deductions.filter(d => d.type === String(type));
  if (!ds.length) return 0;
  if (ds.some(d => !d.byMonth)) return null;
  return round2(ds.reduce((a, d) => a + Object.keys(d.byMonth).reduce((b, k) => (Number(k) <= m ? b + d.byMonth[k] : b), 0), 0));
}

/** Otros empleos sumados en el año, por campo de ARCA (ganBrut, sac, retGan…), todos los empleadores. */
export function totalOtherJobs(p) {
  const t = {};
  for (const o of p.otherJobs) {
    for (const d of Object.values(o.byMonth)) {
      for (const [k, v] of Object.entries(d)) if (typeof v === 'number') t[k] = round2((t[k] || 0) + v);
    }
  }
  return t;
}
