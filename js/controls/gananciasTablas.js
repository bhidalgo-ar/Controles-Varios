// gananciasTablas.js — Las tablas de ARCA para recalcular Ganancias de cuarta categoría
//
// Deducciones personales del art. 30 (acumuladas al mes) y escala del art. 94, tal como las publica ARCA para el régimen de
// retención de la RG 4003: enero a junio, julio a diciembre y liquidación anual o final. Las cargas de familia están en
// `CARGAS_POR_ANIO` de `siradigArca.js`: no se repiten acá.
//
// Para sumar un año: agregar su entrada con los importes publicados. Un año sin tabla no se calcula y se dice.

import { CARGAS_POR_ANIO } from './siradigArca.js';

/** Porcentajes de la escala, iguales en todos los meses. */
const PORCENTAJES = [5, 9, 12, 15, 19, 23, 27, 31, 35];

export const GANANCIAS_POR_ANIO = {
  2026: {
    fuente: 'ARCA, deducciones personales del art. 30 y escala del art. 94: enero a junio 2026, julio a diciembre 2026 y liquidación anual 2026',
    // Acumulado a cada mes, de enero a diciembre.
    minimo: [429316.88, 858633.75, 1287950.63, 1717267.5, 2146584.38, 2575901.25, 3077540.53, 3579179.81, 4080819.09, 4582458.37, 5084097.65, 5585736.93],
    dedEspecial: [2060721, 4121442, 6182163.01, 8242884.01, 10303605.01, 12364326.01, 14772194.56, 17180063.1, 19587931.65, 21995800.2, 24403668.74, 26811537.29],
    anual: { minimo: 6019671.36, dedEspecial: 28894422.56 },
    // Topes en pesos. El hipotecario y el sepelio están fijos en la ley; los tres seguros tienen cada uno el suyo.
    topeSeguros: 753472.14, topeHipotecario: 20000, topeSepelio: 996.23,
    // Un renglón por mes: [desde qué importe, impuesto fijo] de cada tramo, en el orden de PORCENTAJES.
    escala: [
      [[0, 0], [166669.17, 8333.46], [333338.35, 23333.68], [500007.52, 43333.99], [750011.28, 80834.55], [1500022.57, 223336.69], [2250033.85, 395839.29], [3375050.77, 699593.86], [5062576.16, 1222726.73]],
      [[0, 0], [333338.35, 16666.92], [666676.69, 46667.37], [1000015.04, 86667.97], [1500022.57, 161669.1], [3000045.13, 446673.39], [4500067.7, 791678.58], [6750101.55, 1399187.72], [10125152.33, 2445453.46]],
      [[0, 0], [500007.52, 25000.38], [1000015.04, 70001.05], [1500022.56, 130001.96], [2250033.85, 242503.65], [4500067.7, 670010.08], [6750101.55, 1187517.87], [10125152.32, 2098781.57], [15187728.49, 3668180.19]],
      [[0, 0], [666676.7, 33333.83], [1333353.39, 93334.74], [2000030.09, 173335.94], [3000045.13, 323338.2], [6000090.27, 893346.77], [9000135.4, 1583357.15], [13500203.1, 2798375.43], [20250304.65, 4890906.91]],
      [[0, 0], [833345.87, 41667.29], [1666691.74, 116668.42], [2500037.61, 216669.93], [3750056.42, 404172.75], [7500112.83, 1116683.47], [11250169.25, 1979196.44], [16875253.87, 3497969.29], [25312880.81, 6113633.64]],
      [[0, 0], [1000015.04, 50000.75], [2000030.08, 140002.11], [3000045.13, 260003.91], [4500067.7, 485007.3], [9000135.4, 1340020.16], [13500203.1, 2375035.73], [20250304.65, 4197563.15], [30375456.98, 7336360.37]],
      [[0, 0], [1194761.19, 59738.06], [2389522.36, 167266.57], [3584283.55, 310637.91], [5376425.33, 579459.17], [10752850.66, 1600979.99], [16129276, 2837557.81], [24193913.99, 5015010.07], [36290871, 8765066.75]],
      [[0, 0], [1389507.33, 69475.37], [2779014.64, 194531.02], [4168521.97, 361271.9], [6252782.96, 673911.05], [12505565.93, 1861939.82], [18758348.89, 3300079.9], [28137523.34, 5832457], [42206285.02, 10193773.12]],
      [[0, 0], [1584253.47, 79212.67], [3168506.93, 221795.48], [4752760.39, 411905.9], [7129140.6, 768362.93], [14258281.19, 2122899.64], [21387421.79, 3762601.98], [32081132.69, 6649903.92], [48121699.04, 11622479.49]],
      [[0, 0], [1778999.61, 88949.98], [3557999.21, 249059.94], [5336998.81, 462539.9], [8005498.23, 862814.81], [16010996.46, 2383859.47], [24016494.69, 4225124.07], [36024742.03, 7467350.85], [54037113.06, 13051185.87]],
      [[0, 0], [1973745.75, 98687.29], [3947491.49, 276324.4], [5921237.23, 513173.89], [8881855.86, 957266.69], [17763711.72, 2644819.3], [26645567.59, 4687646.15], [39968351.38, 8284797.77], [59952527.08, 14479892.24]],
      [[0, 0], [2168491.89, 108424.59], [4336983.77, 303588.86], [6505475.65, 563807.89], [9758213.49, 1051718.57], [19516426.99, 2905779.13], [29274640.48, 5150168.23], [43911960.73, 9102244.7], [65867941.1, 15908598.62]],
    ],
    escalaAnual: [[0, 0], [2336953.69, 116847.68], [4673907.36, 327173.52], [7010861.05, 607607.96], [10516291.59, 1133422.54], [21032583.18, 3131517.94], [31548874.77, 5550265.01], [47323312.16, 9809363.1], [70984968.25, 17144476.49]],
  },
};

/** Lo que se usa de la liquidación anual y de la final por baja, en vez de un mes. */
export const ANUAL = 13;
/**
 * Lo que se usa cuando se paga antes de julio y la tabla del segundo semestre todavía no existe: el valor mensual del primero, por
 * doce en una liquidación final y por siete en el sueldo de junio que se paga en julio para Ganancias.
 */
export const FINAL_PRIMER_SEMESTRE = 14, JULIO_SIN_TABLA_NUEVA = 15;
/** Todas: los doce meses y las tres de arriba. */
export const TABLAS = Array.from({ length: JULIO_SIN_TABLA_NUEVA }, (_, i) => i + 1);
export const esAnual = (mes) => mes === ANUAL || mes === FINAL_PRIMER_SEMESTRE;
/** Hasta qué mes del año llega cada una. */
export const ultimoMes = (mes) => (esAnual(mes) ? 12 : mes === JULIO_SIN_TABLA_NUEVA ? 7 : mes);
/** Por cuánto se multiplica junio para llegar a las que salen del primer semestre, o null. */
const vecesJunio = (mes) => (mes > ANUAL ? ultimoMes(mes) / 6 : null);
const centavos = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

/** Las deducciones de tabla de un mes (1 a 12, o las otras de `TABLAS`), o null si el año no está cargado. */
export function deduccionesDeTabla(anio, mes) {
  const t = GANANCIAS_POR_ANIO[anio], c = CARGAS_POR_ANIO[anio];
  if (!t || !c || !TABLAS.includes(mes)) return null;
  const veces = vecesJunio(mes);
  if (veces) return Object.fromEntries(Object.entries(deduccionesDeTabla(anio, 6)).map(([k, v]) => [k, centavos(v * veces)]));
  if (mes === ANUAL) return { ...t.anual, ...c.anual };
  return { minimo: t.minimo[mes - 1], dedEspecial: t.dedEspecial[mes - 1], conyuge: c.acumulado.conyuge[mes], hijo: c.acumulado.hijo[mes], hijo_incapacitado: c.acumulado.hijo_incapacitado[mes] };
}

/** El impuesto que da la escala: el fijo del tramo más el porcentaje sobre lo que pasa de su piso. */
export function impuestoDeEscala(anio, mes, sujeta) {
  const t = GANANCIAS_POR_ANIO[anio];
  const veces = vecesJunio(mes);
  const escala = veces ? t?.escala[5].map(tramo => tramo.map(v => v * veces)) : mes === ANUAL ? t?.escalaAnual : t?.escala[mes - 1];
  if (!escala) return null;
  if (sujeta <= 0) return 0;
  let i = escala.length - 1;
  while (i > 0 && sujeta <= escala[i][0]) i--;
  const [desde, fijo] = escala[i];
  return Math.round((fijo + (sujeta - desde) * PORCENTAJES[i] / 100) * 100) / 100;
}

/**
 * El orden en que se encadenan los pagos de una persona. En Meta4, dentro del mes, es el de la fecha de pago para Ganancias (`CUENTA`) y
 * no el de la fecha de pago: el SAC del 18 se puede haber calculado antes que la quincena del 15.
 */
export const enOrdenDeCuenta = (a, b) => String(a.FEC_PAGO).slice(0, 7).localeCompare(String(b.FEC_PAGO).slice(0, 7))
  || String(a.CUENTA || a.FEC_PAGO).localeCompare(String(b.CUENTA || b.FEC_PAGO)) || String(a.FEC_PAGO).localeCompare(String(b.FEC_PAGO)) || (a.ORDEN || 0) - (b.ORDEN || 0);
