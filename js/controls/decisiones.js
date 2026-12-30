// decisiones.js — Qué se decidió sobre cada diferencia de una corrida.
//
// Arma la cola del modo revisión: un motivo repetido es UNA decisión, y cada legajo suelto es otra. No recalcula
// diferencias ni cambia el conteo o el color de ningún control: una diferencia explicada sigue siendo una diferencia.
//
// Cada decisión se guarda contra las DIFERENCIAS que resolvió y no contra el motivo: el motivo es una forma de
// mostrarlas, y si mañana se agrupan distinto lo decidido tiene que seguir valiendo.

import { difDeCaso } from './motivos.js';

/** En este orden: el número de la tecla es la posición más uno. */
export const OPCIONES = [
  { id: 'corregir',  label: 'Corregir en el sistema' },
  { id: 'bien',      label: 'Está bien, explicado' },
  { id: 'preguntar', label: 'Preguntar al cliente' },
  { id: 'despues',   label: 'Dejar para después' },
];
/** Lo que se dejó para después no está resuelto. */
const PENDIENTE = 'despues';
/** Un ítem de la revisión que se respondió legajo por legajo, con más de una respuesta. */
export const VARIAS = 'varias';
export const etiquetaDe = (opcion) => OPCIONES.find(o => o.id === opcion)?.label ?? '';

/** Resumen corto de un texto (cyrb53). Alcanza para distinguir las diferencias de un mismo legajo entre sí. */
function huella(texto) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/**
 * La identidad de una diferencia: el legajo y TODO lo que el control dijo de ella. Con los dos importes y el texto
 * adentro, dos pagas del mismo legajo con la misma diferencia son dos, y si un importe cambió es otra que hay que mirar.
 */
export const claveDeCaso = (c) => {
  const importe = (v) => (typeof v === 'number' ? v.toFixed(2) : null);
  return `${c.key}|${huella(JSON.stringify([c.concepto || null, c.caso || null, c.detalle || null, importe(c.a), importe(c.b), importe(c.dif)]))}`;
};

/** Con varias empresas la clave es «Empresa|legajo»: se muestra y se busca como «7 · Banfield SA». */
export const nombreDeClave = (key) => String(key).split('|').reverse().join(' · ');

/**
 * La cola de decisiones de una corrida, en el orden en que llegan los controles. En cada uno, primero los motivos.
 *
 * @param {{controlId:string, label:string, tier:string, summary:object, motivos:object|null, aparte?:string[]}[]} controles
 *   `aparte`: lo que el control marcó y no es de ningún legajo (`fueraDeLegajo` del Paquete Meta4);
 *   `detalleFuera`: cómo se muestra cada uno, si el control lo dice
 * @returns {object[]} `{ id, controlId, control, unit, tipo:'motivo'|'suelto'|'legajo'|'control'|'aparte', titulo, quien,
 *   pista, casos, claves, unidades }`; `unidades` son las claves de los que resuelve; `quien`, el legajo sin su nombre.
 *   Un control que no se agrupa entra igual: de a un legajo si dice a quiénes marcó, o entero si no lo dice.
 */
export function colaDeRevision(controles) {
  return controles.flatMap(({ controlId, label, tier, summary, motivos, aparte = [], detalleFuera = {} }) => {
    if (tier === 'unchecked') return [];
    const n = summary.unitsWithDiff || 0;
    const item = (tipo, resto) => ({ controlId, control: label, unit: summary.unit, tipo, quien: null, pista: null, casos: [], ...resto,
      id: `${controlId}|${tipo}|${resto.claves[0]}` });
    // Un control en rojo o en amarillo sin nadie marcado también espera una respuesta: por qué, lo dice su titular.
    const textos = aparte.length ? aparte : !n && (tier === 'error' || tier === 'warn') ? [summary.headline || 'El control quedó marcado'] : [];
    const deAparte = unicos(textos).map(t => item('aparte', { titulo: t.charAt(0).toUpperCase() + t.slice(1), unit: null, aviso: avisoDe(t, detalleFuera[t], label),
      claves: [`aparte|${huella(t)}`], unidades: [`aparte|${huella(t)}`] }));
    if (!n) return deAparte;

    if (motivos) {
      const sueltos = new Map();
      for (const c of motivos.sueltos) sueltos.set(c.key, [...(sueltos.get(c.key) || []), c]);
      const mayor = (cs) => Math.max(0, ...cs.map(c => Math.abs(difDeCaso(c) ?? 0)));
      return [
        ...motivos.motivos.map(m => item('motivo', { titulo: m.titulo, pista: m.pista, casos: m.casos, conceptos: m.conceptos, lados: motivos.lados,
          claves: clavesDe(m.casos), unidades: unicos(m.casos.map(c => c.key)) })),
        ...[...sueltos].sort((a, b) => mayor(b[1]) - mayor(a[1])).map(([key, cs]) => {
          const quien = summary.unit === 'legajo' && String(key).includes('|') ? nombreDeClave(key) : nombreDeClave(cs[0].id || key);
          return item('suelto', { quien, titulo: cs[0].nombre && cs[0].nombre !== cs[0].id ? `${quien} · ${cs[0].nombre}` : quien,
            casos: cs, lados: motivos.lados, claves: clavesDe(cs), unidades: [key] });
        }),
        ...deAparte,
      ];
    }
    const marcados = summary.resumen?.unitKeys;
    if (Array.isArray(marcados) && marcados.length === n) {
      return [...marcados.map(u => item('legajo', { titulo: nombreDeClave(u.key), quien: nombreDeClave(u.key),
        claves: [String(u.key)], unidades: [String(u.key)] })), ...deAparte];
    }
    // No informa a quiénes marcó: se decide entero, y vale por todos los que contó.
    return [item('control', { titulo: 'Todas las diferencias de este control', claves: ['*'],
      unidades: Array.from({ length: n }, (_, i) => `*${i}`) }), ...deAparte];
  });
}

const unicos = (xs) => [...new Set(xs)];
const clavesDe = (casos) => unicos(casos.map(claveDeCaso));

/** Clave de la diferencia → la decisión que la resolvió. */
const porDiferencia = (decisiones) => new Map((decisiones || []).flatMap(d => d.claves.map(k => [`${d.controlId}|${k}`, d])));

/**
 * Lo decidido sobre cada ítem de la cola: `null` si falta alguna de sus diferencias, o si quedaron con respuestas
 * distintas (pasa cuando se agrupan de otra forma que cuando se decidió). Si fueron distintas a propósito, porque se
 * respondió legajo por legajo desde el Detalle, está decidido: `opcion` es `VARIAS`, o la pendiente si alguna lo es.
 *
 * @returns {Map<string, {opcion:string, nota:string, at:string}|null>}
 */
export function decidido(cola, decisiones) {
  const por = porDiferencia(decisiones);
  return new Map(cola.map(i => {
    const ds = unicos(i.claves.map(k => por.get(`${i.controlId}|${k}`) ?? null));
    const una = ds.every(d => d && d.opcion === ds[0].opcion && d.nota === ds[0].nota) ? ds[0]
      : ds.every(Boolean) && ds.some(d => d.fila) ? { opcion: opcionDeVarias(ds), nota: '', at: ds.map(d => d.at || '').sort().at(-1) } : null;
    return [i.id, una && { opcion: una.opcion, nota: una.nota, at: una.at }];
  }));
}

const opcionDeVarias = (ds) => {
  const ops = unicos(ds.map(d => d.opcion));
  return ops.length === 1 ? ops[0] : ops.includes(PENDIENTE) ? PENDIENTE : VARIAS;
};

/**
 * Cuánto falta. Un legajo está resuelto en un control cuando no le queda ninguna diferencia sin responder.
 * @returns {{ items:number, decididos:number, pendientes:number, unidades:number, resueltas:number }}
 */
export function avance(cola, decisiones) {
  const estado = decidido(cola, decisiones);
  const resuelto = (i) => { const d = estado.get(i.id); return !!d && d.opcion !== PENDIENTE; };
  const unidades = new Map();
  for (const i of cola) {
    for (const u of i.unidades) unidades.set(`${i.controlId}|${u}`, (unidades.get(`${i.controlId}|${u}`) ?? true) && resuelto(i));
  }
  return {
    items: cola.length,
    decididos: cola.filter(i => estado.get(i.id)).length,
    pendientes: cola.filter(i => !resuelto(i)).length,
    unidades: unidades.size,
    resueltas: [...unidades.values()].filter(Boolean).length,
  };
}

/**
 * Lo respondido en todas estas corridas, de la más vieja a la más nueva: si una diferencia se respondió más de una vez,
 * vale la última.
 */
export const decisionesPrevias = (corridas) => corridas.flatMap(r => r.decisiones || [])
  .sort((a, b) => (a.at || '').localeCompare(b.at || ''));

/** Los ítems que respondieron a la misma diferencia en otra corrida. Sin importes con qué compararla no se afirma nada. */
export const respondidoAntes = (cola, previas) => decidido(cola.filter(i => i.casos.length), previas);

/** Las decisiones de una corrida con la de este ítem puesta (`opcion` null la saca). Devuelve otra lista. */
export function conDecision(decisiones, item, opcion, nota = '', at = new Date().toISOString()) {
  const mias = new Set(item.claves);
  const resto = (decisiones || [])
    .map(d => (d.controlId === item.controlId ? { ...d, claves: d.claves.filter(k => !mias.has(k)) } : d))
    .filter(d => d.claves.length);
  return opcion ? [...resto, { controlId: item.controlId, claves: [...item.claves], opcion, nota: nota.trim(), at }] : resto;
}

/**
 * La misma respuesta para varios ítems de una vez. Queda una decisión por ítem, igual que si se hubieran respondido de a
 * uno: se exportan, se cambian y se cuentan de la misma forma.
 * @param {(item:object) => string} notaDe
 */
export const conDecisiones = (decisiones, items, opcion, notaDe, at = new Date().toISOString()) =>
  items.reduce((ds, i) => conDecision(ds, i, opcion, notaDe(i), at), decisiones || []);

// ── Responder desde el Detalle (D-221) ───────────────────────────────────────
//
// La respuesta de una categoría vale para todos sus casos, menos para los que ya tienen la suya: `grupo` marca las que se
// dieron de una vez, y son las únicas que otra respuesta de la categoría cambia.

/** `{ opcion, grupo }` de cada clave respondida de un control. */
const respuestasDe = (decisiones, controlId) =>
  new Map((decisiones || []).filter(d => d.controlId === controlId).flatMap(d => d.claves.map(k => [k, d])));

/** La respuesta de una fila: la opción, si todas sus diferencias tienen la misma; si no, `''`. */
export function respuestaDeFila(decisiones, controlId, claves) {
  const por = respuestasDe(decisiones, controlId);
  const [una, ...resto] = unicos(claves.map(k => por.get(k)?.opcion ?? ''));
  return una && !resto.length ? una : '';
}

/** Lo respondido para una categoría entera: `opcion` es la que se dio de una vez; `propias`, cuántas filas tienen la suya. */
export function respuestaDeCategoria(decisiones, controlId, filasDeClaves) {
  const por = respuestasDe(decisiones, controlId);
  const conPropia = (claves) => claves.some(k => por.has(k) && !por.get(k).grupo);
  const enGrupo = unicos(filasDeClaves.filter(c => !conPropia(c)).flat().map(k => por.get(k)?.opcion ?? ''));
  return { opcion: enGrupo.length === 1 ? enGrupo[0] : '', propias: filasDeClaves.filter(conPropia).length };
}

/** Responde una categoría (`opcion` vacía la saca). Las filas con su propia respuesta quedan como estaban. */
export function conRespuestaDeCategoria(decisiones, controlId, filasDeClaves, opcion, at = new Date().toISOString()) {
  const por = respuestasDe(decisiones, controlId);
  const claves = unicos(filasDeClaves.flat()).filter(k => !por.has(k) || por.get(k).grupo);
  if (!claves.length) return decisiones || [];
  const out = conDecision(decisiones, { controlId, claves }, opcion || null, '', at);
  return opcion ? [...out.slice(0, -1), { ...out.at(-1), grupo: true }] : out;
}

/** Responde una sola fila. La nota que alguien haya escrito en el modo revisión no se pierde al cambiar la respuesta. */
export function conRespuestaDeFila(decisiones, controlId, claves, opcion, at = new Date().toISOString()) {
  const nota = respuestasDe(decisiones, controlId).get(claves[0])?.nota || '';
  const out = conDecision(decisiones, { controlId, claves }, opcion || null, nota, at);
  return opcion ? [...out.slice(0, -1), { ...out.at(-1), fila: true }] : out;
}

/**
 * La misma respuesta para varias filas elegidas (`opcion` vacía la saca). Queda una decisión por fila, igual que si se
 * hubieran respondido de a una, y cada una conserva la nota que tuviera.
 */
export function conRespuestaDeFilas(decisiones, controlId, filasDeClaves, opcion, at = new Date().toISOString()) {
  const por = respuestasDe(decisiones, controlId);
  const resto = conDecision(decisiones, { controlId, claves: filasDeClaves.flat() }, null);
  if (!opcion) return resto;
  const distintas = new Map(filasDeClaves.map(claves => [claves.join(), claves]));
  return [...resto, ...[...distintas.values()].map(claves => ({ controlId, claves: [...claves], opcion, nota: por.get(claves[0])?.nota || '', at, fila: true }))];
}

/** Vuelve a poner lo que un ítem tenía respondido en otra lista, sin tocar el resto: es el «Deshacer» del modo revisión. */
export function conLoDeAntes(decisiones, item, antes) {
  const mias = new Set(item.claves);
  return [...conDecision(decisiones, item, null), ...(antes || []).filter(d => d.controlId === item.controlId)
    .map(d => ({ ...d, claves: d.claves.filter(k => mias.has(k)) })).filter(d => d.claves.length)];
}

/** Hasta acá un aviso se lee como título. */
const TITULO_MAX = 70;
/**
 * El título de un aviso que el control escribió como una frase entera: sin el nombre del control, que ya está arriba, sin lo
 * que va entre paréntesis y, si sigue largo, hasta la última pausa que entra. Lo cortado termina en puntos suspensivos.
 */
export function tituloCorto(texto, control = '') {
  const sinControl = control && texto.toLowerCase().startsWith(`${control.toLowerCase()}: `) ? texto.slice(control.length + 2) : texto;
  let sinParentesis = sinControl;
  while (/\([^()]*\)/.test(sinParentesis)) sinParentesis = sinParentesis.replace(/\s*\([^()]*\)/g, '');
  const limpio = sinParentesis.replace(/\s+/g, ' ').trim();
  const pausas = [...limpio.slice(0, TITULO_MAX).matchAll(/[.,;:] /g)].map(m => m.index).filter(n => n >= 15);
  const corto = limpio.length <= TITULO_MAX ? limpio.replace(/\.$/, '') : pausas.length ? limpio.slice(0, pausas.at(-1)) : limpio;
  return corto.charAt(0).toUpperCase() + corto.slice(1);
}

/**
 * Cómo se lee en pantalla lo que un control marcó y no es de un legajo: `{ titulo, hacer, tabla?, completo? }`. Si el control no lo
 * dice (o es una corrida vieja), sale el título corto y, aparte, la frase entera cuando le falta algo.
 */
function avisoDe(texto, detalle, control) {
  if (detalle) return detalle;
  const titulo = tituloCorto(texto, control), sinControl = texto.toLowerCase().startsWith(`${control.toLowerCase()}: `) ? texto.slice(control.length + 2) : texto;
  return { titulo, hacer: '', ...(titulo.length < sinControl.replace(/\.$/, '').length ? { completo: sinControl.charAt(0).toUpperCase() + sinControl.slice(1) } : {}) };
}

/** Las que se exportan: una fila por ítem decidido y por respuesta distinta, sin el nombre del empleado. */
export function filasDeDecisiones(cola, decisiones) {
  const estado = decidido(cola, decisiones);
  const por = porDiferencia(decisiones);
  const fila = (i, casos, unidades, d) => ({
    control: i.control,
    que: i.quien ?? i.titulo,
    conceptos: unicos(casos.map(c => c.concepto).filter(Boolean)).join(', '),
    unidades: i.tipo === 'aparte' ? null : unidades,
    unit: i.unit,
    decision: etiquetaDe(d.opcion),
    nota: d.nota,
    at: d.at,
  });
  return cola.filter(i => estado.get(i.id)).flatMap(i => {
    const e = estado.get(i.id), grupos = new Map();
    for (const c of i.casos) {
      const d = por.get(`${i.controlId}|${claveDeCaso(c)}`), k = `${d?.opcion}|${d?.nota}`;
      grupos.set(k, { d, casos: [...(grupos.get(k)?.casos || []), c] });
    }
    return grupos.size < 2 ? [fila(i, i.casos, i.unidades.length, e)]
      : [...grupos.values()].map(({ d, casos }) => fila(i, casos, unicos(casos.map(c => c.key)).length, d));
  });
}
