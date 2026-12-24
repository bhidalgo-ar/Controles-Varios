// matching.js — El corazón del cruce: compara nómina vs resumen
//
// Recibe dos listas de empleados (la nómina y el resumen) y una definición
// de agrupadores. Para cada agrupador, suma los importes de sus conceptos
// por empleado, calcula la diferencia y marca si supera los umbrales.

import { redondear } from './utils/currency.js';
import { groupRowsByLegajo, lastRow, sumColumn } from './controls/consolidate.js';
import { makeLegajoKey } from './utils/legajo.js';

/**
 * Ejecuta el cruce.
 *
 * @param {object[]} nominaRows    - Filas parseadas de la nómina maestra
 * @param {object[]} resumenRows   - Filas parseadas del resumen
 * @param {object}   grouperConceptsMap - { [grouperId]: string[] } - códigos de concepto por grupo
 * @param {object}   thresholds    - { absoluteAmount, percentage, flagMissing }
 * @param {object}   [opts]
 * @param {Function} [opts.keyFn]  - la clave de legajo del cliente (`makeLegajoKey(modo)`), la misma para
 *                                   los dos archivos
 *
 * @returns {object} { [grouperId]: RowResult[] }. Si ninguno de los dos archivos trae un concepto del
 *   agrupador, sus filas van con los importes en `null` y `sinComparar: true`: no hubo nada que cruzar,
 *   que no es lo mismo que cero contra cero.
 */
export function runMatching(nominaRows, resumenRows, grouperConceptsMap, thresholds, { keyFn = makeLegajoKey() } = {}) {
  const { absoluteAmount = 1, percentage = 0.1, flagMissing = true } = thresholds;

  // Los dos archivos se consolidan por legajo: el que tiene dos liquidaciones en el mes trae dos filas, y
  // vale la suma de las dos.
  const nominaIdx  = groupRowsByLegajo(nominaRows,  'legajo', { keyFn });
  const resumenIdx = groupRowsByLegajo(resumenRows, 'legajo', { keyFn });

  // Unión de todos los legajos que aparecen en alguno de los dos archivos
  const todosLosLegajos = new Set([...nominaIdx.keys(), ...resumenIdx.keys()]);

  const resultadosPorGrupo = {};

  for (const [grouperId, concepts] of Object.entries(grouperConceptsMap)) {
    const conceptSet = new Set(concepts.map(String));
    const hayConceptos = [...conceptSet].some(c => traeConcepto(nominaRows, c) || traeConcepto(resumenRows, c));
    const filas = [];

    for (const clave of todosLosLegajos) {
      const grupoNomina  = nominaIdx.get(clave);
      const grupoResumen = resumenIdx.get(clave);
      const filaNomina   = lastRow(grupoNomina);
      const filaResumen  = lastRow(grupoResumen);
      const quien = {
        // Como viene escrito en el archivo, no la clave con la que se cruza.
        legajo:    filaNomina?.legajo ?? filaResumen?.legajo ?? clave,
        apellido:  filaNomina?.apellido  || filaResumen?.apellido  || '',
        nombre:    filaNomina?.nombre    || filaResumen?.nombre    || '',
      };
      const lados = {
        soloEnNomina:  !!filaNomina  && !filaResumen,
        soloEnResumen: !filaNomina  && !!filaResumen,
      };

      if (!hayConceptos) {
        filas.push({ ...quien, sumNom: null, sumRes: null, diffAbs: null, diffPct: null, tieneDiff: false, ...lados, sinComparar: true });
        continue;
      }

      const sumNom = sumarConceptos(grupoNomina,  conceptSet);
      const sumRes = sumarConceptos(grupoResumen, conceptSet);
      const diffAbs = redondear(sumNom - sumRes);

      // Diferencia porcentual respecto al total de nómina (evitamos dividir por cero)
      let diffPct = null;
      if (sumNom !== 0)      diffPct = redondear((diffAbs / Math.abs(sumNom)) * 100);
      else if (sumRes !== 0) diffPct = null; // no hay base de cálculo

      const tieneDiff = detectarDiferencia(sumNom, sumRes, diffAbs, diffPct, absoluteAmount, percentage, flagMissing);

      filas.push({
        ...quien,
        sumNom,
        sumRes,
        diffAbs,
        diffPct,
        tieneDiff,
        ...lados,
      });
    }

    resultadosPorGrupo[grouperId] = filas;
  }

  return resultadosPorGrupo;
}

/** ¿El archivo trae el concepto? Alcanza con que alguna fila lo tenga, aunque valga cero. */
function traeConcepto(rows, code) {
  return rows.some(row => row[code] !== null && row[code] !== undefined);
}

/** Suma los importes de los conceptos del agrupador en todas las liquidaciones de un legajo */
function sumarConceptos(group, conceptSet) {
  let suma = 0;
  for (const code of conceptSet) suma += sumColumn(group, code) ?? 0;
  return redondear(suma);
}

/** Decide si una fila tiene diferencia según los umbrales configurados */
function detectarDiferencia(sumNom, sumRes, diffAbs, diffPct, umbralAbs, umbralPct, flagMissing) {
  if (Math.abs(diffAbs) > umbralAbs) return true;
  if (diffPct !== null && Math.abs(diffPct) > umbralPct) return true;
  // Legajo que existe en uno pero no en el otro
  if (flagMissing && (sumNom === 0) !== (sumRes === 0)) return true;
  return false;
}
