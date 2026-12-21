// gtnGsmaPaf.js — El "Payroll Authorisation Form" (PAF) de GSMA: la hoja que va
// dentro del GTN y el PDF de una página que se manda a firmar
// (specs/gtn-gsma-axton.md §4, "Payroll Authorisation Form").
//
// Hasta noviembre 2026 el PAF se armaba a mano todos los meses, copiando del
// cuadro de autorización del GTN (AW1:BB10). Acá sale del mismo GTN:
//   · en el Excel, una hoja "Payroll Authorisation" con FÓRMULAS contra la hoja
//     GSMA (fila de totales, detracción y tipo de cambio de BB4), así si alguien
//     corrige el GTN a mano el PAF lo sigue;
//   · en PDF, el mismo formulario dibujado con jsPDF (D-125: excepción a "cero
//     dependencias", elegida por el dueño del repo el 18/12/2026).
//
// No decide nada: recibe las referencias de celda y los valores ya calculados
// por el layout (`lineasPaf()` de gtnGsmaLayout.js) y los escribe. No importa el
// layout, para no armar un ciclo de módulos.
//
// Medidas y textos: los del PAF de Meta4 de diciembre 2026 (el prototipo de la
// analista, ADDENDA_PAF_GTN_GSMA.md). Funding Date y Due Date van vacías: las
// completa quien firma.

export const PAF_SHEET = 'Payroll Authorisation';

const MARRON = 'FF800000';
const TITULO = 'FF993300';
const FMT_PAF = '_ * #,##0.00_ ;_ * \\-#,##0.00_ ;_ * \\-??_ ;_ @_ ';
const FMT_TOTAL = '#,##0.00';

/** `7_AAAA_MM_PAF.pdf` — el nombre con que se manda el PAF. */
export function pafFileName(period) {
  const [y, m] = String(period || '').split('-');
  return `7_${y || 'AAAA'}_${m || 'MM'}_PAF.pdf`;
}

/** 'AAAA-MM' → 'MM/AAAA' (lo que muestra el PAF al lado de "GSMA Argentina"). */
export function periodoPaf(period) {
  const [y, m] = String(period || '').split('-');
  return y && m ? `${m}/${y}` : '';
}

/** 'AAAA-MM' → la fecha del día 1 en UTC (el valor de GSMA!B2). */
function fechaPeriodo(period) {
  const [y, m] = String(period || '').split('-').map(Number);
  return y && m ? new Date(Date.UTC(y, m - 1, 1)) : null;
}

/**
 * Las fórmulas del PAF, por celda. `refs` son celdas de la hoja del GTN.
 * @param {{sheet: string, periodRef: string, netPayRef: string, fxRef: string,
 *          ssRefs: string[], whtRefs: string[]}} refs
 */
export function formulasPaf(refs) {
  const s = `'${refs.sheet.replace(/'/g, "''")}'!`;
  return {
    E9: `${s}${refs.periodRef}`,
    H13: `${s}${refs.netPayRef}`,
    H14: `${s}${refs.fxRef}`,
    H15: 'H13/H14',
    H17: refs.ssRefs.map(r => `${s}${r}`).join('+'),
    H18: refs.whtRefs.map(r => `${s}${r}`).join('+'),
    H21: 'H15',
    H23: 'H17+H18',
  };
}

/**
 * Agrega la hoja "Payroll Authorisation" al libro: A1:L41, A4 vertical, una
 * página, marco bordó.
 * @param {object} wb — Workbook de ExcelJS
 * @param {object} refs — ver `formulasPaf()`
 * @param {{period: string, pafEmail?: string, netPesos: number, tipoCambio: number|null, netUsd: number,
 *          socialSecurity: number, withholdingTax: number, statutory: number}} v
 */
export function escribirHojaPaf(wb, refs, v) {
  const ws = wb.addWorksheet(PAF_SHEET, {
    properties: { tabColor: { argb: MARRON } },
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1,
      horizontalCentered: true, printArea: 'A1:L41',
      margins: { left: 0.71, right: 0.71, top: 1.31, bottom: 0.75, header: 0.3, footer: 0.3 },
    },
  });
  const anchos = { A: 2.55, B: 2.88, C: 9.87, D: 10.1, E: 8.33, F: 8.43, G: 7.32, H: 16.77, I: 11.55, J: 9.21, K: 3.32, L: 3.21 };
  Object.entries(anchos).forEach(([k, w]) => { ws.getColumn(k).width = w; });
  for (let r = 1; r <= 40; r++) {
    ws.getRow(r).height = r === 2 ? 24.6 : r === 3 ? 21 : (r === 11 || r === 12) ? 15 : 15.6;
  }

  // Marco bordó: columnas B a K, filas 1 y 40, con borde negro por fuera.
  const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const negro = { style: 'medium', color: { argb: 'FF000000' } };
  for (let r = 1; r <= 40; r++) {
    for (let c = 2; c <= 11; c++) {
      const borde = r === 1 || r === 40 || c === 2 || c === 11;
      const cell = ws.getCell(r, c);
      cell.fill = solid(borde ? MARRON : 'FFFFFFFF');
      const b = {};
      if (r === 1) b.top = negro;
      if (r === 40) b.bottom = negro;
      if (c === 2) b.left = negro;
      if (c === 11) b.right = negro;
      if (Object.keys(b).length) cell.border = b;
    }
  }

  const put = (ref, value, font = {}, extra = {}) => {
    const cell = ws.getCell(ref);
    cell.value = value;
    cell.font = { name: 'Arial', size: 10, ...font };
    if (extra.numFmt) cell.numFmt = extra.numFmt;
    if (extra.alignment) cell.alignment = extra.alignment;
    if (extra.border) cell.border = extra.border;
    return cell;
  };
  const F = formulasPaf(refs);
  const resultados = {
    E9: fechaPeriodo(v.period),
    H13: v.netPesos, H14: v.tipoCambio, H15: v.netUsd,
    H17: v.socialSecurity, H18: v.withholdingTax,
    H21: v.netUsd, H23: v.statutory,
  };
  const fx = (k) => ({ formula: F[k], result: resultados[k] ?? undefined });
  const fino = { style: 'thin', color: { argb: 'FF000000' } };
  const doble = { style: 'double', color: { argb: 'FF000000' } };

  put('D2', 'PAYROLL AUTHORISATION FORM', { size: 20, bold: true, color: { argb: TITULO } });
  ['Hidalgo', 'Tucuman 829', 'Buenos Aires', 'Argentina'].forEach((t, i) => put(`C${4 + i}`, t, { bold: true }));
  [['Tel No: ', '+44 131 240 3400'], ['Fax No: ', 'n/a'], ['Email: ', null], ['Visit: ', 'www.activpayroll.com']]
    .forEach(([rotulo, valor], i) => {
      put(`F${4 + i}`, rotulo, { bold: true });
      if (valor) put(`G${4 + i}`, valor);
    });
  // El mail de contacto de activpayroll no vive en el código (repo público): es configuración de GSMA.
  if (v.pafEmail) {
    put('G6', { text: v.pafEmail, hyperlink: `mailto:${v.pafEmail}` }, { underline: true, color: { argb: 'FF0000FF' } });
  }
  put('C9', 'GSMA Argentina ', { size: 12, bold: true, italic: true, underline: true });
  put('E9', fx('E9'), { size: 11, bold: true, underline: true }, { numFmt: 'mm/yyyy', alignment: { horizontal: 'left' } });
  put('H11', 'Currency (Pesos)', { size: 8, bold: true }, { alignment: { horizontal: 'center' } });
  put('I11', 'Funding Date', { size: 8, bold: true }, { alignment: { horizontal: 'center' } });
  put('J11', 'Due Date', { size: 8, bold: true }, { alignment: { horizontal: 'center' } });
  put('C13', 'Net Payments - Pesos', { italic: true });
  put('H13', fx('H13'), { size: 11, italic: true }, { numFmt: FMT_PAF, border: { top: fino, bottom: fino, left: fino, right: fino } });
  put('C14', 'Exchange Rate', { italic: true });
  put('H14', fx('H14'), { size: 11, italic: true }, { numFmt: FMT_PAF });
  put('C15', '(Net Payments - USD)', { bold: true, italic: true });
  put('H15', fx('H15'), { size: 11, bold: true, italic: true }, { numFmt: FMT_PAF, border: { top: fino } });
  put('C17', 'Social Security Payments', { italic: true });
  put('H17', fx('H17'), { size: 11, italic: true }, { numFmt: FMT_PAF });
  put('C18', 'Withholding Tax Payments', { italic: true });
  put('H18', fx('H18'), { size: 11, italic: true }, { numFmt: FMT_PAF });
  put('C20', 'All Payments to be Arranged by GSMA', { bold: true, italic: true });
  put('D21', 'Net (USD)', { bold: true });
  put('H21', fx('H21'), { bold: true, italic: true }, { numFmt: FMT_TOTAL, border: { top: fino, bottom: doble } });
  put('D23', 'Statutory Payments', { bold: true });
  put('H23', fx('H23'), { bold: true, italic: true }, { numFmt: FMT_TOTAL, border: { top: fino, bottom: doble } });
  put('C28', 'Authorised Signature (1): ', { bold: true });
  put('H28', 'Date:', { bold: true });
  put('C33', 'Authorised Signature (2): ', { bold: true });
  put('H33', 'Date:', { bold: true });
  put('C38', 'Please return the signed authorisation to activpayroll, who will forward it to the partner',
    { size: 8, bold: true, italic: true });
  return ws;
}

/**
 * El PAF en PDF: una página A4, mismo dibujo que el PAF de Meta4 (medidas
 * tomadas del PDF de dic-2026, en píxeles de una página de 910 de ancho).
 * @param {Function} JsPDF — el constructor `jsPDF` (window.jspdf.jsPDF en el navegador)
 * @param {object} v — los valores de `valoresPaf()` del layout
 * @returns {object} el documento de jsPDF (`.save(nombre)` lo descarga)
 */
export function buildPafPdf(JsPDF, v) {
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const P = (px) => px * 210 / 910;
  const importe = (n) => (Number.isFinite(n)
    ? n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '');
  const per = periodoPaf(v.period);
  doc.setProperties({ title: `GSMA Argentina - Payroll Authorisation Form ${per}`, author: 'Hidalgo & Asociados' });

  doc.setFillColor(128, 0, 0); doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.5);
  doc.rect(P(99), P(147), P(721), P(883), 'FD');
  doc.setFillColor(255, 255, 255); doc.rect(P(123), P(169), P(669), P(838), 'F');

  const t = (x, y, s, size, style, opt) => {
    doc.setFont('helvetica', style || 'normal');
    doc.setFontSize(size);
    doc.text(s, P(x), P(y), { baseline: 'middle', ...(opt || {}) });
  };
  const subrayado = (x, y, s, size, style) => {
    t(x, y, s, size, style);
    doc.setLineWidth(0.25);
    doc.line(P(x), P(y) + 1.9, P(x) + doc.getTextWidth(s), P(y) + 1.9);
  };

  doc.setTextColor(153, 51, 0); t(453, 187, 'PAYROLL AUTHORISATION FORM', 20, 'bold', { align: 'center' });
  doc.setTextColor(0, 0, 0);
  ['Hidalgo', 'Tucuman 829', 'Buenos Aires', 'Argentina'].forEach((s, i) => t(127, 244 + i * 21.7, s, 10, 'bold'));
  ['Tel No:', 'Fax No:', 'Email:', 'Visit:'].forEach((s, i) => t(359, 244 + i * 21.7, s, 10, 'bold'));
  t(427, 244, '+44 131 240 3400', 10); t(427, 265.7, 'n/a', 10);
  if (v.pafEmail) {
    doc.setTextColor(0, 0, 255); subrayado(427, 287.4, v.pafEmail, 10);
    doc.link(P(427), P(280), doc.getTextWidth(v.pafEmail), 4, { url: `mailto:${v.pafEmail}` });
  }
  doc.setTextColor(0, 0, 0); t(427, 309, 'www.activpayroll.com', 10);
  subrayado(128, 351, 'GSMA Argentina ', 12, 'bolditalic');
  if (per) subrayado(296, 351, per, 10.5, 'bold');
  t(553, 396, 'Currency (Pesos)', 8, 'bold', { align: 'center' });
  t(670, 396, 'Funding Date', 8, 'bold', { align: 'center' });
  t(755, 396, 'Due Date', 8, 'bold', { align: 'center' });

  const R = 616;
  t(128, 436, 'Net Payments - Pesos', 10.5, 'italic'); t(R, 436, importe(v.netPesos), 11, 'italic', { align: 'right' });
  doc.setLineWidth(0.25); doc.rect(P(484), P(424), P(138), P(22));
  t(128, 458, 'Exchange Rate', 10.5, 'italic'); t(R, 458, importe(v.tipoCambio), 11, 'italic', { align: 'right' });
  doc.line(P(484), P(468), P(622), P(468));
  t(128, 479, '(Net Payments - USD)', 10.5, 'bolditalic'); t(R, 479, importe(v.netUsd), 11, 'bolditalic', { align: 'right' });
  t(128, 523, 'Social Security Payments', 10.5, 'italic'); t(R, 523, importe(v.socialSecurity), 11, 'italic', { align: 'right' });
  t(128, 544, 'Withholding Tax Payments', 10.5, 'italic'); t(R, 544, importe(v.withholdingTax), 11, 'italic', { align: 'right' });
  t(128, 587, 'All Payments to be Arranged by GSMA', 10.5, 'bolditalic');
  const total = (y, rotulo, valor) => {
    t(208, y, rotulo, 10.5, 'bold'); t(R, y, importe(valor), 10.5, 'bolditalic', { align: 'right' });
    doc.setLineWidth(0.25);
    doc.line(P(484), P(y - 12), P(622), P(y - 12));
    doc.line(P(484), P(y + 10), P(622), P(y + 10));
    doc.line(P(484), P(y + 12.5), P(622), P(y + 12.5));
  };
  total(609, 'Net (USD)', v.netUsd);
  total(652, 'Statutory Payments', v.statutory);

  doc.setFillColor(0, 0, 0);
  [760, 869].forEach((y, i) => {
    doc.rect(P(124), P(y - 10), 0.5, P(20), 'F');
    t(128, y, `Authorised Signature (${i + 1}):`, 10.5, 'bold');
    t(487, y, 'Date:', 10.5, 'bold');
  });
  doc.rect(P(124), P(968), 0.5, P(20), 'F');
  t(128, 978, 'Please return the signed authorisation to activpayroll, who will forward it to the partner', 8, 'bolditalic');
  return doc;
}
