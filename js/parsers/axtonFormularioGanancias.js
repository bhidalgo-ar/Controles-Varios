// axtonFormularioGanancias.js — El Control de Ganancias (4ta. categoría) de Axton, renglón por renglón
//
// Un formulario por legajo y liquidación, con diez columnas que no cambian de lugar: Rubro, Inc, Detalle, Imp. 572,
// Anterior, Actual, Total, Tope, Determinado, Importes. Cambian dos cosas de un cliente a otro, y las dos se leen:
//   · las cargas de familia, en el formato viejo (Cantidad, Valor, Importe) y en el nuevo (meses y valor por semestre);
//   · el SAC teórico, por semestre o anual.
// Acá sólo se lee. Pasarlo a la forma que usa el recálculo es de `js/controls/axtonGananciasTig.js`.
// Ver specs/importador-paquete-axton.md.

import { toNum } from '../utils/currency.js';

const [RUBRO, INC, DETALLE, IMP572, ANTERIOR, ACTUAL, TOTAL, TOPE, DETERMINADO, IMPORTES] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const texto = (v) => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const norm = (v) => texto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Los renglones que se buscan por su nombre: [rubro, cómo empieza el detalle, clave, columna del importe]. */
const RENGLONES = [
  ['1', /^sac teorico/, 'sacTeorico', DETERMINADO],
  ['1', /^neto sac/, 'netoSac', DETERMINADO],
  ['1', /^total rubro 1/, 'r1', IMPORTES],
  ['2', /^total rubro 2/, 'r2', IMPORTES],
  ['2', /^2-? ?h\. ?medicos/, 'honorarios', DETERMINADO],
  ['3', /^resultado neto/, 'r3', IMPORTES],
  ['4', /^donaciones/, 'donaciones', DETERMINADO],
  ['6', /^ded\. ?esp/, 'dedEspecial', DETERMINADO],
  ['6', /^deduccion ley 27743/, 'doceava', DETERMINADO],
  ['6', /^deduccion especifica/, 'dedEspecifica', DETERMINADO],
  ['6', /^gcia\. ?no imp/, 'minimo', DETERMINADO],
  ['6', /^cony/, 'conyuge', DETERMINADO],
  ['6', /^hijos discapacitados/, 'hijosInc', DETERMINADO],
  ['6', /^hijos/, 'hijos', DETERMINADO],
  ['6', /^total rubro 6/, 'r6', IMPORTES],
  ['7', /^ganancia neta sujeta/, 'r7', IMPORTES],
  ['8', /^imp\. ?determinado/, 'r8', IMPORTES],
  ['9', /^total rubro 9/, 'r9', IMPORTES],
  ['10', /^saldo$/, 'saldo', IMPORTES],
  ['11', /^a retener/, 'retener', DETERMINADO],
  ['11', /^rubro 1 anterior y actual/, 'sacR1', IMP572],
  ['11', /^rubro 2 anterior y actual/, 'sacR2', IMP572],
  ['11', /^neto sac real/, 'sacNetoReal', IMP572],
  ['11', /^excluye del sac teorico/, 'sacExcluido', IMP572],
];
/** Lo que un formulario tiene que traer para poder rehacer la cuenta. */
const OBLIGATORIOS = ['r1', 'r2', 'r6', 'r7', 'r8', 'r9', 'retener', 'dedEspecial', 'doceava', 'minimo', 'sacTeorico'];
const RETENCIONES = { a: 'retenciones', b: 'idb', c: 'percepciones', d: 'autorretencion' };

/**
 * @param {any[][]} rows la hoja entera
 * @returns {{ legajo, cuil, liquidacion, period: string, fecha: string|null, acum: object, otras: object[],
 *   otrosEmpleos: number|null, brutoMes: number|null, topeMes: number|null, [renglon: string]: any }[]}
 *   `acum`: código de acumulador → { imp572, anterior, actual, total, tope, determinado }.
 *   `otras`: los renglones de «Otras deducciones», con su texto.
 *   Un renglón que el formulario no trae queda en null: nunca en cero. `falta` nombra los que hacen falta y no están.
 */
export function leerFormulariosGanancias(rows) {
  const out = [];
  let f = null, rubro = '', tramo = '', enc = {}, fila = 0;
  const importe = (r, col, que) => {
    const v = r[col];
    if (!texto(v)) return null;
    const n = toNum(v);
    if (n === null) throw new Error(`el Control de Ganancias trae un importe que no se puede leer (legajo ${f.legajo}, ${que}, fila ${fila})`);
    return n;
  };
  for (const r0 of rows) {
    fila++;
    const r = r0 || [];
    const c = r.slice(0, 10).map(texto);
    const busca = (re) => c.map(x => x.match(re)).find(Boolean);
    if (busca(/^C\.U\.I\.T\s*:/i) && c[0]) { enc = { fecha: busca(/^Fecha:\s*(.*)$/i)?.[1] ?? null }; continue; }
    const per = busca(/^Per[ií]odo:\s*(\d{1,2})\/(\d{4})$/i);
    if (per) {
      const tabla = norm(busca(/^Tabla:\s*(.*)$/i)?.[1]).split(' ')[0].replace('setiembre', 'septiembre');
      enc = { ...enc, period: `${per[2]}-${per[1].padStart(2, '0')}`, mesTabla: MESES.indexOf(tabla) + 1 || null };
      continue;
    }
    const emp = busca(/^Empleado:\s*(\S+)\s*-/i);
    if (emp) {
      f = { legajo: emp[1], cuil: '', liquidacion: busca(/^Liquidaci[oó]n:\s*(.*)$/i)?.[1] ?? '', period: enc.period ?? null, fecha: enc.fecha ?? null, mesTabla: enc.mesTabla ?? null,
        acum: {}, otras: [], otrosEmpleos: null, brutoMes: null, topeMes: null, retencionOtros: null };
      for (const [, , k] of RENGLONES) f[k] = null;
      for (const k of Object.values(RETENCIONES)) f[k] = null;
      out.push(f);
      rubro = ''; tramo = '';
      continue;
    }
    if (!f) continue;
    const cuil = busca(/^C\.U\.I\.L\s*:\s*([\d-]*)/i);
    if (cuil) { f.cuil = cuil[1].replace(/\D/g, ''); continue; }
    if (/^\d+$/.test(c[RUBRO])) { rubro = c[RUBRO]; tramo = ''; }
    const detalle = c[DETALLE], d = norm(detalle), inc = c[INC];
    if (inc) tramo = `${inc}${/^otras ded/.test(d) ? ' otras' : ''}`;

    const codigo = detalle.match(/\bAc\s?(\d{4})\b/i)?.[1];
    if (codigo && (rubro === '1' || rubro === '2') && !tramo.endsWith('otras')) {
      f.acum[codigo] = { imp572: importe(r, IMP572, detalle), anterior: importe(r, ANTERIOR, detalle), actual: importe(r, ACTUAL, detalle),
        total: importe(r, TOTAL, detalle), tope: importe(r, TOPE, detalle), determinado: importe(r, DETERMINADO, detalle) };
      continue;
    }
    if (rubro === '1' && tramo === 'b' && d === 'total') { f.otrosEmpleos = importe(r, DETERMINADO, 'otros empleos'); continue; }
    if (rubro === '2' && tramo.endsWith('otras') && detalle && !inc) {
      f.otras.push({ texto: detalle, imp572: importe(r, IMP572, detalle), tope: importe(r, TOPE, detalle), determinado: importe(r, DETERMINADO, detalle) });
      continue;
    }
    if (rubro === '9' && RETENCIONES[inc]) {
      f[RETENCIONES[inc]] = importe(r, TOTAL, detalle);
      if (inc === 'a') f.retencionOtros = importe(r, IMP572, detalle);
      continue;
    }
    const renglon = RENGLONES.find(([rb, re, k]) => rb === rubro && f[k] === null && re.test(d));
    if (!renglon) continue;
    const [, , clave, col] = renglon;
    f[clave] = importe(r, col, detalle);
    if (clave === 'retener') { f.brutoMes = importe(r, IMP572, detalle); f.topeMes = importe(r, TOTAL, detalle); }
    if (clave === 'sacTeorico') f.sacSemestral = /semestral/.test(d);
  }
  for (const x of out) x.falta = OBLIGATORIOS.filter(k => x[k] === null);
  return out;
}
