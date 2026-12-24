// otroMes.js — ¿El archivo es del mes que se está controlando?
//
// Con el archivo del mes pasado, el control compara bien dos cosas que no van
// juntas. Avisa fuerte y deja seguir: hay casos legítimos (un retroactivo, una
// final que se paga al mes siguiente) y eso lo sabe el analista.

import { periodToLabel } from '../utils/dates.js';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'se[pt]', 'oct', 'nov', 'dic'];
const MONTH_NAME = 'ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|mayo?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|se(?:pt?|t)(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?';

const toPeriod = (year, month) => {
  const y = Number(year) < 100 ? 2000 + Number(year) : Number(year);
  const m = Number(month);
  return m >= 1 && m <= 12 && y >= 2000 && y <= 2099 ? `${y}-${String(m).padStart(2, '0')}` : null;
};

/** Los meses que nombra un texto, sin repetir y en orden. */
function periodsInText(text) {
  let s = String(text ?? '').toLowerCase();
  const found = new Set();
  // Cada forma se saca del texto al reconocerla: "01/05/2026" también contiene "05/2026".
  const take = (re, build) => {
    s = s.replace(re, (...m) => {
      const p = build(m);
      if (p) found.add(p);
      return p ? ' ' : m[0];
    });
  };
  take(/(?<!\d)(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/g, m => toPeriod(m[1], m[2]));          // 2026-05-31
  take(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})(?!\d)/g, m => toPeriod(m[3], m[2]));    // 31/05/2026
  take(/(?<!\d)(20\d{2})[-/](\d{1,2})(?!\d)/g, m => toPeriod(m[1], m[2]));                         // 2026-05
  take(/(?<!\d)(\d{1,2})[-/](20\d{2})(?!\d)/g, m => toPeriod(m[2], m[1]));                         // 05/2026
  take(new RegExp(`(?<![a-záéíóúñ])(${MONTH_NAME})\\.?(?:\\s+de(?:l)?)?[\\s\\-/_']*(20\\d{2}|\\d{2})(?!\\d)`, 'g'), // Mayo 2026, may-26
    m => toPeriod(m[2], MONTHS.findIndex(re => new RegExp(`^${re}`).test(m[1])) + 1));
  return [...found].sort();
}

/** De qué meses dice ser el archivo: `{ from, to }`, o `null` si no lo dice. */
function rangeOf(source) {
  if (source === null || source === undefined || source === '') return null;
  if (typeof source === 'object' && !(source instanceof Date)) {
    const from = periodsInText(source.desde)[0] ?? null;
    const to = periodsInText(source.hasta)[0] ?? null;
    if (!from && !to) return null;
    const ends = [from ?? to, to ?? from].sort();
    return { from: ends[0], to: ends[1] };
  }
  const all = periodsInText(source instanceof Date ? source.toISOString().slice(0, 10) : source);
  return all.length ? { from: all[0], to: all.at(-1) } : null;
}

/**
 * ¿El archivo dice ser de otro mes que la corrida?
 *
 * @param {string|{desde: string, hasta: string}} source 'AAAA-MM', un texto del archivo
 *   ("Periodo: 05/2026", "del 01/05/2026 al 31/05/2026", "Mayo 2026") o sus dos fechas
 * @param {string} period el período de la corrida, 'AAAA-MM'
 * @returns {null | { filePeriod: string }} `null` si coincide o si no se sabe. Un archivo que
 *   abarca varios meses coincide si el de la corrida está adentro; si no, `filePeriod` es el último.
 */
export function periodMismatch(source, period) {
  if (!/^\d{4}-\d{2}$/.test(String(period ?? ''))) return null;
  const range = rangeOf(source);
  if (!range || (period >= range.from && period <= range.to)) return null;
  return { filePeriod: range.to };
}

/**
 * El aviso en criollo. `fileLabel` es cómo se llama el archivo en pantalla ("Tabulado"). Con `guessed`, el archivo no
 * declara su mes y se dedujo de lo que trae: dice "parece".
 */
export function periodMismatchText({ fileLabel, filePeriod, period, guessed = false }) {
  return `${fileLabel}: el archivo ${guessed ? 'parece' : 'es'} de ${periodToLabel(filePeriod)} y estás controlando ${periodToLabel(period)}. `
    + 'Fijate si subiste el del mes que corresponde.';
}

// Lo que no distingue a una empresa de otra: la forma legal y las palabras de cualquier razón social.
const COMPANY_FILLER = new Set(['sa', 'srl', 'sas', 'sau', 'saic', 'saci', 'sociedad', 'anonima', 'limitada', 'argentina', 'arg',
  'compania', 'cia', 'grupo', 'servicios', 'industrias', 'laboratorios', 'laboratorio', 'empresa', 'suc', 'sucursal', 'del', 'los', 'las', 'de', 'la', 'el']);

const companyWords = name => String(name ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\b([a-z])\.\s*(?=[a-z]\b)/g, '$1')   // "S. A." y "S.A." → "sa"
  .split(/[^a-z0-9]+/).filter(w => w && !COMPANY_FILLER.has(w));

/**
 * ¿La razón social de un archivo puede ser la de alguno de estos nombres? Alcanza con una
 * palabra en común que diga algo ("OPmobility C-Power Argentina S.A." y "OPmobility"), o con
 * que uno contenga al otro escrito todo junto.
 */
export function companyMatches(company, names) {
  const words = companyWords(company);
  const joined = words.join('');
  return names.some(name => {
    const other = companyWords(name);
    const otherJoined = other.join('');
    if (!otherJoined || !joined) return false;
    return other.some(w => w.length >= 3 && words.includes(w))
      || (Math.min(joined.length, otherJoined.length) >= 3 && (joined.includes(otherJoined) || otherJoined.includes(joined)));
  });
}
