// axtonGanancias.js — Control 26 del paquete: Ganancias, lo liquidado contra lo tomado (`m4p_ganancias`)
//
// La cuenta con los reportes de Axton. Con el paquete de Meta4 la hace `meta4Ganancias.js`, y la
// pantalla, las columnas y los textos comunes son los mismos.
// Es la parte «Acumulados» del Control IG de Guille: por legajo y por renglón de Ganancias, lo que
// suman los conceptos liquidados tiene que ser lo que Ganancias tomó.
//   · Lo liquidado: el Totales de Concepto (`ganancias_liquidado`).
//   · A qué renglón va cada concepto: el Reporte de conceptos ganancias (`ganancias_conceptos`).
//   · Lo tomado: el Reporte de Acumuladores o, si no vino, el Control de Ganancias (`ganancias_tomado`).
//
// Reglas que no se pueden perder:
//   · Los dos lados salen de reportes distintos: lo tomado nunca se completa con lo liquidado.
//   · El Reporte de conceptos es la misma configuración que usa Axton. Un concepto mal marcado da
//     igual de los dos lados y no se ve como diferencia: por eso se listan aparte los que llaman
//     la atención por su nombre o su grupo.
//   · Un concepto que no está en el reporte se marca; no se adivina a dónde va.
//
// Este archivo NO importa `meta4Paquete.js` (ése lo importa a éste).

import { legajosDeFilas } from './consolidate.js';
import { DEFAULT_DIFF_TOLERANCE, isDiff } from './tolerance.js';
import { formatAmount as fmtNum } from '../utils/currency.js';

/** Un haber que por el nombre es SAC. */
export const ES_SAC = /\bs\.? ?a\.? ?c(\b|prop)|aguinaldo|sueldo anual comp/i;

/** Los renglones de Ganancias que salen de un concepto, en el orden de la pantalla. El que un reporte nombre y no esté acá usa el nombre de Axton. */
const RENGLONES = {
  1100: 'Bruto', 1101: 'No remunerativo gravado', 1107: 'Retribuciones no habituales', 1108: 'SAC', 1120: 'Jubilación y ley 19.032',
  1121: 'Cuota sindical', 1122: 'Obra social', 1137: 'Excluido del SAC teórico', 1150: 'Retención de Ganancias',
};
/** Axton parte el mismo renglón en dos: lo prorrateado (1103 y 1104) y el SAC por cuota (1108 y 1109). Se comparan juntos. */
const MISMO_RENGLON = { 1103: '1100', 1104: '1101', 1109: '1108' };
const renglon = (acum) => MISMO_RENGLON[acum] || acum;
const EXCLUIDO_SAC = '1137', PREPAGA = '1123', OBRA_SOCIAL = '1122', JUBILACION = '1120', SAC = '1108';
/** A dónde va un concepto que entra a Ganancias y no dice el tipo, y también el remunerativo y el exento de «Ac1100 o Ac1101». */
const POR_GRUPO = { rem: '1100', exe: '1101', ret: '1121' };
/** Retenciones de ley que tienen que ir a su renglón. Los códigos coinciden en los clientes de Axton que se miraron (D-035). */
const DE_LEY = { 605110: '1120', 605120: '1120', 605130: '1122', 609995: '1150' };
/**
 * El Reporte de Acumuladores no dice el mes; lo prueba la jubilación. Si coincide en menos de la mitad de los legajos es de otro
 * mes. Entre la mitad y el 90 % no alcanza para afirmarlo (con sueldos estables, el mes anterior se parece): corre y lo avisa.
 */
const PARTE_OTRO_MES = 0.5, PARTE_MISMO_MES = 0.9, MIN_MISMO_MES = 3;

const difiere = (v) => isDiff(v, DEFAULT_DIFF_TOLERANCE);
export const centavos = (v) => Math.round(v * 100) / 100 || 0;
export const pesos = (v) => fmtNum(centavos(v));
export const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;
export const lista = (xs, max = 6) => `${xs.slice(0, max).join(', ')}${xs.length > max ? ` y ${xs.length - max} más` : ''}`;
export const porNumero = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
export const sumar = (mapa, k, v) => mapa.set(k, (mapa.get(k) || 0) + v);

/** Lo que necesita con los reportes de Axton. Con el paquete de Meta4, `meta4Ganancias.js`. */
export const NECESITA_EN_AXTON = {
  tablas: ['ganancias_liquidado', 'ganancias_conceptos', 'ganancias_tomado'], meses: 1, anclas: [],
  chequeos: [], opcionales: [], pide: [], archivos: [],
};
export const TITULOS_GANANCIAS = { m4p_ganancias: 'Ganancias: lo liquidado contra lo tomado' };

/** La cuenta de los que dieron bien: se ve al abrir el legajo en la solapa «Controles». */
export const COLUMNAS_MIRADAS = ['Renglón', 'Liquidado', 'Tomado por Ganancias', 'Diferencia'];

/**
 * A qué renglones va un concepto según el Reporte de conceptos ganancias.
 * @param {{ ganancias: boolean, tipo: string, grupo: string|null, excluyeSac: boolean }|undefined} c
 * @returns {string[]|null} vacío = no entra a Ganancias; null = no está en el reporte o no se sabe
 */
export function renglonesDelConcepto(c) {
  if (!c) return null;
  if (!c.ganancias) return [];
  const codigos = [...c.tipo.matchAll(/\bAc\s?(\d{4})\b/gi)].map(m => m[1]);
  const va = !codigos.length || codigos.includes('1100') ? POR_GRUPO[c.grupo] : renglon(codigos[0]);
  if (!va) return null;
  return c.excluyeSac ? [va, EXCLUIDO_SAC] : [va];
}

export function calcularGanancias(p, period, notasBase = []) {
  const { ganancias_liquidado: filasLiq, ganancias_conceptos: filasCon, ganancias_tomado: filasTom } = p.tablas;
  const conAcumuladores = filasTom[0].fuente === 'acumuladores';
  const reporte = new Map(filasCon.map(c => [c.codigo, c]));
  const nombres = new Map(Object.entries(RENGLONES));
  const conceptos = new Map();           // código → { nombre, grupo, va }
  const liquidado = new Map();           // legajo → { porConcepto, porRenglon, incompleto }
  for (const f of filasLiq) {
    if (f.grupo === 'pat') continue;
    const leg = p.keyFn(f.legajo);
    if (!liquidado.has(leg)) liquidado.set(leg, { porConcepto: new Map(), porRenglon: new Map(), incompleto: false });
    if (f.incompleto) liquidado.get(leg).incompleto = true;
    if (!f.codigo) continue;             // la fila que dice que el legajo tiene un recibo en el mes
    if (!conceptos.has(f.codigo)) conceptos.set(f.codigo, { nombre: f.nombre, grupo: f.grupo, va: renglonesDelConcepto(reporte.get(f.codigo)) });
    const l = liquidado.get(leg);
    sumar(l.porConcepto, f.codigo, f.importe);
    for (const r of conceptos.get(f.codigo).va || []) sumar(l.porRenglon, r, f.importe);
  }
  const tomado = new Map();              // legajo → renglón → importe
  const trae = new Set();                // renglones que el reporte de lo tomado puede informar
  for (const f of filasTom) {
    const leg = p.keyFn(f.legajo), r = renglon(f.acumulador);
    trae.add(r);
    if (!nombres.has(r)) nombres.set(r, f.nombre);
    if (!f.importe) continue;
    if (!tomado.has(leg)) tomado.set(leg, new Map());
    sumar(tomado.get(leg), r, f.importe);
  }
  // Se compara todo renglón al que algún concepto del cliente puede ir. El resto (prepaga, tickets, lo que se carga a mano) no sale de un concepto.
  const deConceptos = new Set([...reporte.values()].flatMap(c => renglonesDelConcepto(c) || []));
  const seComparan = [...deConceptos].filter(r => conAcumuladores || trae.has(r)).sort();
  const conNombre = (r) => `${r} ${nombres.get(r) || ''}`.trim();
  const deConcepto = (cod) => `${cod} ${conceptos.get(cod).nombre}`.trim();
  const tiene = (mapa) => [...(mapa || [])].some(([, v]) => difiere(v));

  const liquido = (l) => [...(liquidado.get(l)?.porRenglon || [])].some(([r, v]) => seComparan.includes(r) && difiere(v));
  const legajos = [...new Set([...liquidado.keys(), ...tomado.keys()])].filter(l => liquido(l) || tiene(tomado.get(l))).sort(porNumero);
  const enLosDos = legajos.filter(l => liquido(l) && tiene(tomado.get(l)));
  const delRenglon = (l, r) => ({ liq: centavos(liquidado.get(l)?.porRenglon.get(r) || 0), tom: centavos(tomado.get(l)?.get(r) || 0) });

  // El Reporte de Acumuladores no dice el mes: la jubilación, que la tienen todos, prueba que sea el que se controla.
  const conJubilacion = legajos.filter(l => difiere(delRenglon(l, JUBILACION).liq));
  const iguales = conJubilacion.filter(l => { const { liq, tom } = delRenglon(l, JUBILACION); return !difiere(tom - liq); }).length;
  if (conAcumuladores && conJubilacion.length >= MIN_MISMO_MES && iguales / conJubilacion.length < PARTE_OTRO_MES) {
    const malMarcados = [...conceptos.keys()].filter(c => DE_LEY[c] === JUBILACION && !conceptos.get(c).va?.includes(JUBILACION));
    if (malMarcados.length) {
      return { controlId: 'm4p_ganancias', period, filas: [],
        error: `Sin controlar: según el Reporte de conceptos ganancias, ${malMarcados.map(deConcepto).join(' y ')} no va a ${conNombre(JUBILACION)}, o no está en el reporte. Sin eso no se puede probar que el Reporte de Acumuladores sea del mes. Bajá de nuevo el de conceptos y, si sigue igual, corregí la marca en Axton.` };
    }
    return { controlId: 'm4p_ganancias', period, filas: [],
      error: `Sin controlar: el Reporte de Acumuladores no parece ser del mes que controlás, o no trae todas sus liquidaciones. La jubilación coincide en ${iguales} de ${conJubilacion.length} legajos. Bajalo de nuevo con ese período y todas las liquidaciones.` };
  }

  const mesProbado = !conAcumuladores || (conJubilacion.length >= MIN_MISMO_MES && iguales / conJubilacion.length >= PARTE_MISMO_MES);

  /**
   * El concepto del legajo que explica solo la diferencia: uno que se tomó acá y no iba (o no está en el reporte), o uno que
   * iba a este renglón y no se tomó. Con el mismo importe en dos conceptos manda el que no está en el reporte, y se nombran los dos.
   */
  const explicar = (l, r, dif) => {
    const posibles = [];
    for (const [cod, v] of liquidado.get(l).porConcepto) {
      if (!difiere(v)) continue;
      const { va } = conceptos.get(cod);
      const iba = !!va?.includes(r);
      if (difiere(iba ? v + dif : v - dif)) continue;
      const segun = va?.length ? `va a ${va.map(conNombre).join(' y ')}` : 'no entra a Ganancias';
      posibles.push({ orden: va === null ? 0 : 1, cod, caso: `${deConcepto(cod)}: ${iba ? 'no se tomó' : 'se tomó'} en ${conNombre(r)}`,
        obs: `Coincide con el importe de ${deConcepto(cod)}: ${va === null ? `${reporte.has(cod) ? 'el Reporte de conceptos ganancias no alcanza para saber a qué renglón va' : 'no está en el Reporte de conceptos ganancias'} y Ganancias lo tomó acá.${reporte.has(cod) ? '' : ' Bajá el reporte de nuevo.'}`
          : iba ? 'según el Reporte de conceptos ganancias va a este renglón, y Ganancias no lo tomó acá.'
            : `según el Reporte de conceptos ganancias ${segun}, y Ganancias lo tomó acá. Si el concepto se cambió después de bajar el reporte, bajalo de nuevo.`}` });
    }
    posibles.sort((a, b) => a.orden - b.orden);
    const [x, ...otros] = posibles;
    const empatan = otros.map(o => deConcepto(o.cod));
    return x ? { caso: x.caso, obs: `${x.obs}${empatan.length ? ` También es el importe de ${lista(empatan)}.` : ''}` } : null;
  };
  /** Los conceptos del legajo que pasan la prueba, con su importe. */
  const susConceptos = (l, prueba) => [...liquidado.get(l).porConcepto].filter(([cod, v]) => difiere(v) && prueba(conceptos.get(cod).va)).map(([cod, v]) => ({ cod, texto: `${deConcepto(cod)} ${pesos(v)}` }));

  const filas = [], miradas = [];
  const totales = new Map(seComparan.map(r => [r, { liq: 0, tom: 0 }]));
  let conPrepaga = 0;
  /** Lo que Ganancias tomó de prepaga que no sale de un concepto: Axton lo saca de la obra social. */
  const dePrepaga = (l) => { const { liq, tom } = delRenglon(l, PREPAGA); return centavos(tom - liq); };
  /** Lo que falta en obra social es justo lo que Ganancias tomó de más en prepaga. */
  const pasada = (l) => { const { liq, tom } = delRenglon(l, OBRA_SOCIAL); return dePrepaga(l) > 0 && difiere(dePrepaga(l)) && !difiere(tom - liq + dePrepaga(l)); };
  for (const l of legajos) {
    const reciboMal = liquidado.get(l)?.incompleto ? ' Ojo: los conceptos de su recibo no suman lo que dice el Tabulado, así que la diferencia puede venir de ahí.' : '';
    for (const r of seComparan) { const x = delRenglon(l, r), t = totales.get(r); t.liq += x.liq; t.tom += x.tom; }
    if (!tiene(tomado.get(l))) {
      const suyos = susConceptos(l, va => va?.length);
      filas.push({ legajo: l, renglon: 'Todos', liquidado: null, tomado: null, dif: null, alerta: true,
        caso: suyos.length === 1 ? `${deConcepto(suyos[0].cod)}: Ganancias no lo tomó` : 'cobró y Ganancias no tomó nada',
        obs: `Según el Reporte de conceptos ganancias, le entra a Ganancias ${lista(suyos.map(x => x.texto))}, y no figura ${conAcumuladores ? 'en el Reporte de Acumuladores' : 'en el Control de Ganancias'} con ningún importe del mes.${reciboMal}` });
      continue;
    }
    if (!liquido(l)) {
      filas.push({ legajo: l, renglon: 'Todos', liquidado: null, tomado: null, dif: null, alerta: true,
        caso: liquidado.has(l) ? 'Ganancias tomó importes y lo liquidado no entra o da cero' : 'Ganancias tomó importes y no tiene recibo en el Tabulado',
        obs: `Ganancias tomó ${[...tomado.get(l)].filter(([, v]) => difiere(v)).map(([r, v]) => `${conNombre(r)} ${pesos(v)}`).join('; ')}. ${!liquidado.has(l) ? 'En el Tabulado del mes no tiene ningún recibo, o el que tiene no trae la fecha de pago.'
          : `Lo que cobró, según el Reporte de conceptos ganancias, no entra, no está en ese reporte o suma cero: ${lista(susConceptos(l, () => true).map(x => x.texto)) || 'su recibo no trae ningún concepto'}.`}${reciboMal}` });
      continue;
    }
    const suyas = filas.length, cuenta = [];
    for (const r of seComparan) {
      const { liq, tom } = delRenglon(l, r);
      const dif = centavos(tom - liq);
      if (difiere(liq) || difiere(tom)) cuenta.push([conNombre(r), liq, tom, dif]);
      if (!difiere(dif)) continue;
      // El aporte a una prepaga se descuenta como obra social, y Axton lo pasa a su propio renglón.
      if (r === OBRA_SOCIAL && pasada(l)) { conPrepaga++; continue; }
      if (r === PREPAGA && pasada(l)) continue;
      const porQue = explicar(l, r, dif);
      const van = susConceptos(l, va => va?.includes(r)).map(x => x.texto), sinReporte = susConceptos(l, va => va === null).filter(x => !reporte.has(x.cod)).map(x => x.texto);
      filas.push({ legajo: l, renglon: conNombre(r), liquidado: liq, tomado: tom, dif, alerta: true,
        caso: porQue?.caso || `${conNombre(r)}: no coincide`,
        obs: (porQue?.obs || (van.length ? `A este renglón van: ${lista(van)}. Ninguno explica solo la diferencia.` : 'No se le liquidó ningún concepto que vaya a este renglón.'))
          + (sinReporte.length && !porQue ? ` No están en el Reporte de conceptos ganancias: ${lista(sinReporte)}.` : '')
          + (r === OBRA_SOCIAL && !porQue && dePrepaga(l) > 0 && difiere(dePrepaga(l)) ? ` En medicina prepaga Ganancias tomó ${pesos(dePrepaga(l))}, que Axton saca de la obra social: quedan ${pesos(dif + dePrepaga(l))} sin explicar.` : '') + reciboMal });
    }
    if (filas.length === suyas) miradas.push({ legajo: l, cuenta, dice: `Ganancias tomó lo mismo que se liquidó en ${plural(cuenta.filter(([, , , dif]) => !difiere(dif)).length, 'renglón', 'renglones')}${pasada(l) ? '. Parte de la obra social está en medicina prepaga' : ''}` });
  }

  // Los conceptos liquidados que conviene mirar: la diferencia por legajo no los muestra si Axton usa la misma marca.
  const alertas = new Set(filas.map(f => f.legajo)).size;
  const paraMirar = [];
  for (const [cod, c] of [...conceptos].sort(([a], [b]) => porNumero(a, b))) {
    const total = [...liquidado.values()].reduce((t, l) => t + (l.porConcepto.get(cod) || 0), 0);
    if (![...liquidado.values()].some(l => difiere(l.porConcepto.get(cod) || 0))) continue;
    const enReporte = reporte.get(cod);
    const ley = DE_LEY[cod];
    const obs = !enReporte ? 'No está en el Reporte de conceptos ganancias: no se sabe si entra ni a qué renglón, y no se suma. Bajá el reporte de nuevo.'
      : !c.va ? `El reporte no alcanza para saber a qué renglón va (tipo «${enReporte.tipo || 'vacío'}», grupo que no se conoce): no se suma.`
        : ley && !c.va.includes(ley) ? `Es una retención de ley y ${c.va.length ? `va a ${conNombre(c.va[0])}` : 'no entra a Ganancias'}. Tendría que ir a ${conNombre(ley)}.`
          : c.grupo === 'rem' && !c.va.length ? 'Es remunerativo y está marcado para no entrar a Ganancias. Confirmá que sea a propósito.'
            : c.grupo !== 'ret' && ES_SAC.test(c.nombre) && c.va.length && !c.va.includes(SAC) ? `Por el nombre es SAC y va a ${conNombre(c.va[0])}, no al renglón del SAC.`
              : c.grupo === 'exe' && c.va.length && !enReporte.tipo ? `Entra a Ganancias y el reporte no dice en qué renglón: se tomó como ${conNombre(c.va[0])}.` : null;
    if (obs) paraMirar.push({ legajo: '', quien: `Concepto ${deConcepto(cod)}`, renglon: `Concepto ${deConcepto(cod)}`, liquidado: centavos(total), tomado: null, dif: null, alerta: false, aviso: true, caso: '', obs });
  }
  const raros = paraMirar.map(f => f.quien.replace(/^Concepto (\d+).*/, '$1'));

  // Lo que Ganancias tomó en un renglón al que no va ningún concepto no se puede comparar: se avisa con sus legajos. La excepción es la prepaga que sale de la obra social.
  const sueltos = new Map();
  for (const [l, m] of tomado) for (const [r, v] of m) if (!deConceptos.has(r) && difiere(v)) { if (!sueltos.has(r)) sueltos.set(r, { total: 0, legs: [] }); const x = sueltos.get(r); x.total += v; x.legs.push(l); }
  const prepaga = sueltos.get(PREPAGA);
  if (prepaga) {                         // la que no sale de la obra social sí se avisa
    prepaga.legs = prepaga.legs.filter(l => !pasada(l));
    prepaga.total = prepaga.legs.reduce((t, l) => t + tomado.get(l).get(PREPAGA), 0);
  }
  const sinConcepto = [...sueltos].filter(([, x]) => x.legs.length).sort();
  for (const [r, x] of sinConcepto) {
    paraMirar.push({ legajo: '', quien: `Renglón ${conNombre(r)}`, renglon: conNombre(r), liquidado: null, tomado: centavos(x.total), dif: null, alerta: false, aviso: true, caso: '',
      obs: `Ganancias tomó importes acá y, según el Reporte de conceptos ganancias, ningún concepto va a este renglón. Mirá de dónde salen. ${plural(x.legs.length, 'legajo', 'legajos')}: ${lista(x.legs.sort(porNumero), 20)}.` });
  }
  // Un recibo sin todos sus conceptos puede dar igual de los dos lados y esconder justo lo que Ganancias no tomó.
  const incompletos = [...liquidado].filter(([, x]) => x.incompleto).map(([l]) => l).sort(porNumero);
  if (incompletos.length) {
    paraMirar.push({ legajo: '', quien: 'Recibos que no cierran', renglon: 'Recibos que no cierran', liquidado: null, tomado: null, dif: null, alerta: false, aviso: true, caso: '',
      obs: `Los conceptos del Totales no suman lo que dice el Tabulado: puede faltar uno, y si Ganancias tampoco lo tomó no sale como diferencia. ${plural(incompletos.length, 'legajo', 'legajos')}: ${lista(incompletos, 20)}. Bajá de nuevo el Totales de Concepto.` });
  }

  const notas = [...notasBase];
  notas.push(`Lo liquidado es la suma de los conceptos del mes; a qué renglón va cada concepto, del Reporte de conceptos ganancias${filasCon[0].bajado ? ` bajado el ${filasCon[0].bajado} (si después cambió un concepto, bajalo de nuevo)` : ''}; lo tomado, del ${conAcumuladores ? 'Reporte de Acumuladores (sólo lo del mes, sin lo acumulado de antes)' : 'Control de Ganancias (columna «Actual»)'}.`);
  if (conAcumuladores) notas.push(`El Reporte de Acumuladores no dice de qué mes es. ${conJubilacion.length ? `La jubilación coincide en ${iguales} de ${conJubilacion.length} legajos` : 'Nadie tiene jubilación para comparar'}: ${mesProbado ? 'se toma como del mes que se controla' : 'no alcanza para asegurar que sea el mes que se controla. Fijate con qué período lo bajaste'}.`);
  notas.push(`Totales de los ${legajos.length} legajos, liquidado y tomado: ${seComparan.filter(r => difiere(totales.get(r).liq) || difiere(totales.get(r).tom))
    .map(r => `${conNombre(r)}, ${pesos(totales.get(r).liq)} y ${pesos(totales.get(r).tom)}`).join('; ')}.`);
  if (conPrepaga) notas.push(`${plural(conPrepaga, 'legajo tiene', 'legajos tienen')} parte de la obra social en el renglón de medicina prepaga (1123), por el mismo importe que falta en la obra social: no se marca.`);
  const sinComparar = [...deConceptos].filter(r => !seComparan.includes(r)).sort();
  if (sinComparar.length) notas.push(`El Control de Ganancias no trae ${sinComparar.map(conNombre).join(', ')}: para mirarlos hace falta el Reporte de Acumuladores.`);

  filas.sort((a, b) => porNumero(a.legajo, b.legajo));
  return {
    controlId: 'm4p_ganancias', period, filas: [...filas, ...paraMirar], miradas, columnasMiradas: COLUMNAS_MIRADAS, notas, parametrosCliente: [],
    fueraDeLegajo: [
      ...(raros.length ? [`${plural(raros.length, 'concepto para revisar cómo entra', 'conceptos para revisar cómo entran')} a Ganancias (${lista(raros)})`] : []),
      ...(sinConcepto.length ? [`${plural(sinConcepto.length, 'renglón', 'renglones')} con importes que no salen de ningún concepto (${lista(sinConcepto.map(([r]) => r))})`] : []),
      ...(incompletos.length ? [`${plural(incompletos.length, 'recibo', 'recibos')} con conceptos que no suman lo que dice el Tabulado`] : []),
      ...(mesProbado ? [] : ['no se pudo confirmar que el Reporte de Acumuladores sea del mes']),
    ],
    legajosAlerta: legajosDeFilas(filas),
    fichas: [{ label: 'Legajos en los dos reportes', value: enLosDos.length, sub: `${seComparan.length} renglones comparados` }],
    conteos: { evaluados: legajos.length, alertas },
  };
}

// ── Columnas de la planilla y del CSV ────────────────────────────────────────

const escHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const importe = (key, label, extra = {}) => ({ key, label, band: 'Mes controlado', num: true, total: false, cell: f => escHtml(fmtNum(f[key])), csv: f => (f[key] === null || f[key] === undefined ? '' : fmtNum(f[key])), ...extra });

export const COLUMNAS_GANANCIAS = {
  // Sin fila de total: sumar bruto con aportes y retención no quiere decir nada. Los totales por renglón van en las notas.
  m4p_ganancias: ({ legajo, obs }) => [legajo,
    { key: 'renglon', label: 'Renglón de Ganancias', band: 'Mes controlado', cell: f => escHtml(f.renglon), csv: f => f.renglon },
    importe('liquidado', 'Liquidado', { sub: 'suma de los conceptos' }),
    importe('tomado', 'Tomado por Ganancias'),
    importe('dif', 'Diferencia', { sub: 'tomado − liquidado', close: true }),
    obs],
};
