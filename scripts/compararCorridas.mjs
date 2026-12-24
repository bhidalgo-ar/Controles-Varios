// compararCorridas.mjs — Qué cambió entre dos corridas del mismo paquete
//
// Recibe lo que escribe `corredorDeVersion.mjs` con la versión de antes y con la
// nueva, y compara TODO lo que cada control devolvió, no sólo lo que marca: la
// pregunta es "¿cambió algo?", y la respuesta "no" tiene que ser cierta. Módulo
// puro: lo usa `comparar-versiones.mjs` y lo prueba tests/compararCorridas.test.js.

export const SE_MARCA = 'Se marca ahora';
export const YA_NO = 'Dejó de marcarse';
export const DETALLE = 'Marcado, con otro detalle';
export const SIN_MARCAR = 'Sin marcar, con otro detalle';
export const CAMBIOS = [SE_MARCA, YA_NO, DETALLE, SIN_MARCAR];

const MAX_CELDA = 2000;   // Excel corta en 32.767 y nadie lee tanto

// Que un dato falte o esté vacío es lo mismo: una versión anterior no escribía
// campos que después se agregaron vacíos.
const vacio = (v) => v === undefined || v === null || v === '' || v === false
  || (Array.isArray(v) ? !v.length : typeof v === 'object' && !Object.keys(v).length);

function canonico(v) {
  if (vacio(v)) return null;
  if (typeof v === 'number') return Math.round(v * 1e6) / 1e6;   // ruido decimal
  if (Array.isArray(v)) return v.map(canonico);
  if (typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).sort().map(k => [k, canonico(v[k])]).filter(([, x]) => x !== null));
}
const clave = (v) => JSON.stringify(canonico(v));

const texto = (v) => {
  const s = typeof v === 'string' ? v : JSON.stringify(canonico(v)) ?? '';
  return s === 'null' ? '(vacío)' : s;
};
// Los dos textos se cortan juntos: si son largos, desde un poco antes de donde se separan.
function cortarPar(antes, despues) {
  let igual = 0;
  while (igual < antes.length && antes[igual] === despues[igual]) igual++;
  const desde = Math.max(antes.length, despues.length) > MAX_CELDA ? Math.max(0, igual - 200) : 0;
  const cortar = (s) => `${desde ? '… ' : ''}${s.slice(desde, desde + MAX_CELDA)}${s.length > desde + MAX_CELDA ? '… (sigue)' : ''}`;
  return { antes: cortar(antes), despues: cortar(despues) };
}

// El control de parámetros con vigencia no mira legajos: mira un concepto de una sociedad.
function quien(f) {
  const x = f.legajo ?? f.quien;
  if (!vacio(x)) return String(x);
  if (f.concepto !== undefined) return `${f.sociedad ?? ''} · ${f.concepto}`;
  return '(sin legajo)';
}

function agrupar(filas) {
  const out = new Map();
  for (const f of filas || []) {
    const k = quien(f);
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(f);
  }
  return out;
}

// Las filas que están iguales en los dos lados se descartan; quedan las distintas.
function distintas(a, d) {
  const restan = new Map();
  for (const f of d) restan.set(clave(f), [...(restan.get(clave(f)) || []), f]);
  const soloAntes = a.filter((f) => {
    const iguales = restan.get(clave(f));
    if (!iguales?.length) return true;
    iguales.pop();
    return false;
  });
  return [soloAntes, [...restan.values()].flat()];
}

function describir(filas, contra) {
  // Con una fila de cada lado se muestran sólo los datos que difieren.
  if (filas.length === 1 && contra.length === 1) {
    const [f, c] = [filas[0], contra[0]];
    return Object.keys({ ...f, ...c }).filter(k => clave(f[k]) !== clave(c[k])).map(k => `${k}: ${texto(f[k])}`).join(' | ');
  }
  return filas.map(f => Object.keys(f).filter(k => !vacio(f[k]) && k !== 'legajo').map(k => `${k}: ${texto(f[k])}`).join(' | ')).join(' // ');
}

function compararFilas(antes, despues) {
  const a = agrupar(antes);
  const d = agrupar(despues);
  const out = [];
  for (const k of new Set([...a.keys(), ...d.keys()])) {
    const [fa, fd] = [a.get(k) || [], d.get(k) || []];
    const [soloA, soloD] = distintas(fa, fd);
    if (!soloA.length && !soloD.length) continue;
    const [marcaA, marcaD] = [fa.some(f => f.alerta), fd.some(f => f.alerta)];
    out.push({
      legajo: k,
      cambio: marcaA === marcaD ? (marcaA ? DETALLE : SIN_MARCAR) : marcaD ? SE_MARCA : YA_NO,
      ...cortarPar(describir(soloA, soloD), describir(soloD, soloA)),
    });
  }
  return out;
}

// Un control que no corrió, o que no tuvo a quién mirar, no prueba nada.
function porQueNoProbo(c) {
  if (!c) return 'no está en esta versión';
  if (c.res.error) return String(c.res.error);
  if (c.res.sinDato) return typeof c.res.sinDato === 'string' ? c.res.sinDato : 'le falta un dato';
  if (!c.resumen.total) return 'corrió, pero no tenía nada para mirar en este paquete';
  return null;
}

/**
 * @param {Record<string, object>} antes    `controles` de un corte, con la versión anterior
 * @param {Record<string, object>} despues  ídem, con la nueva
 * @returns {{id, nombre, antes, despues, legajos: object[], otros: object[], cambia: boolean, noProbado: string|null}[]}
 *   `otros`: lo que cambió sin ser de un legajo. `noProbado`: por qué no dice
 *   nada sobre el cambio (sólo si ninguna de las dos versiones pudo mirar algo).
 */
export function compararControles(antes, despues) {
  return [...new Set([...Object.keys(antes), ...Object.keys(despues)])].map((id) => {
    const [a, d] = [antes[id], despues[id]];
    const otros = [];
    let legajos = [];
    if (!a || !d) otros.push({ que: 'control', antes: a ? 'estaba' : 'no existía', despues: d ? 'está' : 'ya no está' });
    else {
      legajos = compararFilas(a.res.filas, d.res.filas);
      for (const [k, nombre] of [['estado', 'estado'], ['color', 'color'], ['total', 'cuántos miró'], ['conAlerta', 'cuántos marcó'], ['titular', 'titular'], ['avisos', 'avisos']]) {
        if (clave(a.resumen[k]) !== clave(d.resumen[k])) otros.push({ que: nombre, ...soloLoDistinto(a.resumen[k], d.resumen[k]) });
      }
      for (const k of new Set([...Object.keys(a.res), ...Object.keys(d.res)])) {
        if (k === 'filas' || clave(a.res[k]) === clave(d.res[k])) continue;
        otros.push({ que: k, ...soloLoDistinto(a.res[k], d.res[k]) });
      }
    }
    const [na, nd] = [porQueNoProbo(a), porQueNoProbo(d)];
    return { id, nombre: (d || a).nombre, antes: a?.resumen ?? null, despues: d?.resumen ?? null, legajos, otros, cambia: !!(legajos.length || otros.length), noProbado: na && nd ? nd : null };
  });
}

// De una lista larga interesa lo que entró y lo que salió, no la lista entera.
function soloLoDistinto(a, d) {
  if (Array.isArray(a) && Array.isArray(d)) {
    const [soloA, soloD] = distintas(a, d);
    if (soloA.length || soloD.length) return cortarPar(soloA.map(texto).join(' // '), soloD.map(texto).join(' // '));
    return { antes: '(las mismas filas, en otro orden)', despues: '' };
  }
  return cortarPar(texto(a), texto(d));
}

/** Lo que se leyó distinto del paquete: errores, columnas que faltan, avisos de parámetros, filas por tabla. */
export function compararLectura(antes, despues) {
  const lado = (c) => ({ cliente: c.cliente, ...c.lectura, ...Object.fromEntries(Object.entries(c.tablas).map(([t, n]) => [`filas de ${t}`, n])) });
  const [a, d] = [lado(antes), lado(despues)];
  return Object.keys({ ...a, ...d }).filter(k => clave(a[k]) !== clave(d[k])).map(k => ({ que: k, ...cortarPar(texto(a[k]), texto(d[k])) }));
}

/** Los problemas del paquete que limitan lo que se probó, aunque sean iguales en las dos versiones. */
export function problemasDelPaquete(corrida) {
  return ['errores de lectura', 'errores de la bajada', 'columnas que faltan', 'avisos de parámetros', 'empresas del pedido que no están en la historia']
    .filter(k => !vacio(corrida.lectura[k]))
    .map(k => ({ que: k, detalle: texto(corrida.lectura[k]).slice(0, MAX_CELDA) }));
}

/**
 * Compara dos corridas enteras: la del paquete completo y la de cada empresa. Lo
 * que ya salió en el paquete completo no se repite en el corte de la empresa, pero
 * el control sigue figurando como que cambia (`yaContado`: todo salió arriba).
 */
export function compararCorridas(antes, despues) {
  const empresas = [...new Set([...antes.cortes, ...despues.cortes].map(c => c.empresa))];
  const vistos = new Set();
  return empresas.map((empresa, i) => {
    const de = (c) => c.cortes.find(x => x.empresa === empresa)?.controles || {};
    const controles = compararControles(de(antes), de(despues));
    for (const c of controles) {
      const nuevo = (x) => {
        const k = JSON.stringify([c.id, x]);
        if (vistos.has(k)) return false;
        if (i === 0) vistos.add(k);
        return true;
      };
      c.legajos = c.legajos.filter(nuevo);
      c.otros = c.otros.filter(nuevo);
      c.yaContado = c.cambia && !c.legajos.length && !c.otros.length;
    }
    return { empresa, controles };
  });
}
