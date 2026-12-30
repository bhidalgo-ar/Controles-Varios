// unidades.js — Cómo se nombra y se escribe en pantalla lo que contó un control: legajos, centros de costo, cuentas.

const esc = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ── Cómo se nombra en pantalla la unidad que verificó cada control ───────────
// `summary.unit` es el identificador interno de lo que cuentan `unitsTotal` /
// `unitsWithDiff` (ver la regla en CLAUDE.md); acá vive su nombre para el
// analista. Si sumás un control con una unidad nueva, agregala también acá:
// el resumen nombra la unidad, y nombrarla mal es peor que no nombrarla — un
// control por centro de costo mostraba "0 legajos verificados sin diferencias".
// `fem` es el género del sustantivo, para concordar "verificado/verificada".
export const UNIT_NAMES = {
  legajo: { one: 'legajo',          many: 'legajos',           fem: false },
  cc:     { one: 'centro de costo', many: 'centros de costo',  fem: false },
  cuenta: { one: 'cuenta contable', many: 'cuentas contables', fem: true  },
  lista:  { one: 'listado',         many: 'listados',          fem: false },
  // El control 19 del paquete Meta4 cuenta parámetros con vigencia (sociedad + concepto).
  parametro: { one: 'parámetro',    many: 'parámetros',        fem: false },
  // El Reporte Oxbow (COPETRO) cierra contra la preli por grupo: haberes,
  // retenciones y contribuciones.
  grupo:  { one: 'grupo del cierre', many: 'grupos del cierre', fem: false },
};

// Corrida sin ninguna unidad medible (sólo modos "Generar Reporte"): no hay
// unidad que nombrar.
const UNIT_NAMES_FALLBACK = { one: 'unidad', many: 'unidades', fem: true };

export function unitNames(unit) {
  if (!unit) return UNIT_NAMES_FALLBACK;
  // Unidad nueva sin etiqueta: mostramos el identificador crudo antes que
  // llamarla "legajos", que sería falso.
  return UNIT_NAMES[unit] || { one: String(unit), many: `${unit}s`, fem: false };
}

/** "24 centros de costo" · "1 legajo" (el nombre va escapado: entra a HTML). */
export function fmtUnitCount(n, unit) {
  const names = unitNames(unit);
  return `${fmtInt(n)} ${esc(n === 1 ? names.one : names.many)}`;
}

export function fmtInt(n) {
  return Math.round(n || 0).toLocaleString('es-AR');
}

export function fmtPct1(n) {
  return (n || 0).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/**
 * El umbral del semáforo tal como lo escribió el analista: "2 %", no "2,0 %".
 * Es el número que él puso en el panel Umbrales, y con un decimal de más deja
 * de reconocerlo como suyo.
 */
export function fmtThreshold(n) {
  const v = Number.isFinite(n) ? n : 0;
  return Number.isInteger(v) ? String(v) : fmtPct1(v);
}

/**
 * El ancho de una barra, en porcentaje, con punto decimal: entra a un
 * `style="width:N%"` y ahí la coma decimal de es-AR rompe la regla (el
 * navegador la descarta y la barra queda en 0). Los números que LEE el analista
 * siguen saliendo por `fmtPct1`.
 */
export function fmtPct2(n) {
  const v = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
  return v.toFixed(2);
}
