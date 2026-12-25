// axtonFormulario572.js — La Consulta Formulario 572 de Axton: lo que Axton tiene cargado del SIRADIG
//
// Una fila por legajo. Arriba hay dos filas de encabezado: la descripción y el código de cada renglón («2B2», «2F19»). Se
// busca por el código, que no cambia; las que no lo tienen, por su nombre. Se lleva a las tablas que lee el control de
// SIRADIG, con los nombres de columna de Meta4: así es el mismo control para los dos sistemas.
// Ver specs/importador-paquete-axton.md.

import { toNum, isUnreadableAmount } from '../utils/currency.js';

const texto = (v) => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const norm = (v) => texto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Código del renglón en Axton → columna de la tabla de deducciones. Los de «Otras» van juntos: el F.572 los declara en un solo tipo (99).
 * El 2F5 se llama «Aportes voluntarios afjp», pero ahí deja Axton las cajas provinciales y profesionales (99, motivo 2): comprobado con dos formularios reales. */
const DEDUCCIONES = {
  '2B2': 'CUOTMED', '2C': 'SEGVIDA', '4': 'DONAC', '2F3': 'HIPOT', '2D': 'SEPEL', '2F2': 'HONOR', '2F6': 'PERDOM', '2F18': 'SOCGAR',
  '2F10': 'AMORT', '2F9': 'VIATICOS', '2F11': 'INDUMEN', '2F8': 'ALQUILER', '2F14': 'SEGMIX', '2F1': 'SEGRETPRIV', '2F12': 'FONDCOMINV',
  '2F19': 'GTOSEDU', '2F20': 'ALQINQUI', '2F21': 'ALQPROP', '2F15': 'ANSES', '2F13': 'CAJAS', '2F5': 'CAJAS', '2F16': 'OTRAS', '2F17': 'OTRAS', '2F7': 'OTRAS',
};
/** Lo del otro empleo → columna de la tabla de retenciones. */
const OTRO_EMPLEO = { '1B1': 'GAN_BRUTA', '1B6': 'SAC', '1B7': 'SAC', '9A': 'RET_GAN' };
/** Importes del reporte que el control no compara: si traen plata, se muestran sin comparar en vez de saltearlos. */
const SIN_RUBRO = ['1135', '1136', '1B2', '1B3', '1B4', '1B5', '1B9', '1B10', '2A1', '2A2', '2B1', '2F4', '9B', '9C'];
/** Columna de la tabla → los códigos del reporte, para nombrarlos en las observaciones. */
const NOMBRES = Object.fromEntries([...new Set(Object.values(DEDUCCIONES))].map(c => [c, Object.keys(DEDUCCIONES).filter(k => DEDUCCIONES[k] === c).join(', ')]));
const FICHA = { legajo: 'legajo', cuil: 'cuil', anio: 'ano', presentacion: 'presentacion', numero: 'numero' };

const aIso = (v) => {
  if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
  const s = texto(v), m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : (s.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? '');
};

/** ¿Es la Consulta Formulario 572? Por los códigos de los renglones, que ningún otro reporte trae. */
export const esFormulario572 = (rows) => rows.slice(0, 15).some(f => { const h = (f || []).map(texto); return ['2B2', '2D', '2F2', '2F19'].every(c => h.includes(c)); });

/**
 * @param {any[][]} rows
 * @returns {{ filas: object[], deducciones: object[], retenciones: object[], anios: string[] }}
 *   `filas`: una por legajo, con su CUIL. `deducciones` y `retenciones`: las tablas `siradig_deducciones` y `siradig_retenciones`.
 */
export function leerFormulario572(rows) {
  const enc = rows.findIndex(f => (f || []).some(c => texto(c) === '2B2'));
  const codigos = (rows[enc] || []).map(texto);
  // La ficha del empleado (CUIL, Año, Presentación) está repartida entre las dos filas de encabezado.
  const nombres = codigos.map((c, i) => [norm(c), norm(rows[enc - 1]?.[i])]);
  const col = Object.fromEntries(Object.entries(FICHA).map(([k, n]) => [k, nombres.findIndex(xs => xs.includes(n))]));
  const faltan = [...Object.entries(FICHA).filter(([k]) => col[k] < 0).map(([, n]) => n), ...[...Object.keys(DEDUCCIONES), ...Object.keys(OTRO_EMPLEO)].filter(c => !codigos.includes(c))];
  if (faltan.length) throw new Error(`a la Consulta Formulario 572 le faltan las columnas ${faltan.join(', ')}`);
  const out = { filas: [], deducciones: [], retenciones: [], anios: [] };
  const ilegibles = [], sinFecha = new Set(), vistos = new Map();
  for (const f of rows.slice(enc + 1)) {
    const legajo = texto(f?.[col.legajo]);
    if (!legajo || !/\d/.test(legajo) || /^total/i.test(legajo)) continue;
    const sumar = (mapa) => {
      const r = {};
      for (const [codigo, columna] of Object.entries(mapa)) {
        const v = f[codigos.indexOf(codigo)];
        if (isUnreadableAmount(v)) ilegibles.push(`legajo ${legajo}, ${codigo}`);
        r[columna] = (r[columna] || 0) + (toNum(v) || 0);
      }
      return r;
    };
    const anio = texto(f[col.anio]).replace(/\.0+$/, '');
    // Sin FEC_PROCESO: Axton no dice cuándo se importó, y la columna que falta no es lo mismo que una vacía.
    const comun = { ID_EMPLEADO: legajo, CUIL: texto(f[col.cuil]), ANIO: anio, ID_EMPRESA: '1', FEC_ULT_PRES: aIso(f[col.presentacion]) };
    const deducciones = sumar(DEDUCCIONES), otro = sumar(OTRO_EMPLEO), aparte = sumar(Object.fromEntries(SIN_RUBRO.filter(c => codigos.includes(c)).map(c => [c, c])));
    out.filas.push({ legajo, cuil: comun.CUIL });
    if (anio && !out.anios.includes(anio)) out.anios.push(anio);
    // El reporte trae una fila por legajo aunque no haya cargado nada: sin presentación ni importes no hay un SIRADIG que comparar.
    const hay = (r) => Object.values(r).some(v => v);
    const comoPaquete = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(Math.round(v * 100) / 100)]));
    if (comun.FEC_ULT_PRES || hay(deducciones) || hay(otro) || hay(aparte)) out.deducciones.push({ ...comun, ...comoPaquete(deducciones), SIN_RUBRO: Object.fromEntries(Object.entries(aparte).filter(([, v]) => v)), NOMBRES });
    if (!comun.FEC_ULT_PRES && (hay(deducciones) || hay(otro) || hay(aparte))) sinFecha.add(`${legajo}|${anio}`);
    vistos.set(`${legajo}|${anio}`, (vistos.get(`${legajo}|${anio}`) || 0) + 1);
    if (hay(otro)) out.retenciones.push({ ...comun, ...comoPaquete(otro) });
  }
  if (ilegibles.length) throw new Error(`la Consulta Formulario 572 trae importes que no se pueden leer (${ilegibles.slice(0, 5).join('; ')})`);
  // Con dos filas de un legajo vale la de presentación más nueva: si una no trae la fecha, no se puede elegir.
  const dudosos = [...sinFecha].filter(k => vistos.get(k) > 1).map(k => k.split('|')[0]);
  if (dudosos.length) throw new Error(`la Consulta Formulario 572 trae más de una fila de un mismo legajo y alguna sin fecha de presentación (${dudosos.slice(0, 5).join(', ')}): no se sabe cuál vale`);
  if (!out.filas.length) throw new Error('la Consulta Formulario 572 no trae ningún legajo');
  return out;
}
