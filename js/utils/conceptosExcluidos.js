// conceptosExcluidos.js — Qué conceptos quedaron afuera de un asiento, con cuántas filas y qué importe.
//
// Los tres asientos (Piano, FINADIET y la Desglosada) dejan afuera a propósito lo que no tiene cuenta contable:
// suelen ser cantidades o bases. Está bien excluirlo, pero el asiento cierra igual con o sin esas filas, así que
// si nadie lo muestra un concepto nuevo sin configurar no se ve en ningún lado. Es información de pantalla: no
// entra al archivo del asiento, que lo recibe Finanzas (D-020).

/** Suma una fila excluida a su concepto. `motivo` separa el mismo concepto excluido por dos razones distintas. */
export function acumularExcluido(map, { nro, concepto, importe, motivo = '' }) {
  const n = String(nro ?? '').trim(), c = String(concepto ?? '').trim();
  const clave = `${n}⋮${n ? '' : c}⋮${motivo}`;
  let e = map.get(clave);
  if (!e) { e = { nro: n, concepto: c, motivo, filas: 0, importe: null }; map.set(clave, e); }
  e.filas++;
  // `null` no es 0: un concepto cuyo importe no se pudo leer en ninguna fila no "suma cero".
  if (importe !== null && importe !== undefined) e.importe = Math.round(((e.importe ?? 0) + importe) * 100) / 100;
  if (!e.concepto && c) e.concepto = c;
}

/** Los conceptos excluidos, el de mayor importe primero. */
export function excluidosEnOrden(map) {
  return [...map.values()].sort((a, b) => Math.abs(b.importe ?? 0) - Math.abs(a.importe ?? 0) || b.filas - a.filas);
}

/** Las líneas para `renderIssues`: una por concepto, agrupadas bajo un mismo título. */
export function itemsDeExcluidos(lista, { who, why, sev = 'lo', fmt }) {
  return (lista || []).map((e, i, todos) => ({
    sev, who,
    what: `${[e.nro, e.concepto].filter(Boolean).join(' ') || '(sin concepto)'}: ${e.filas} fila${e.filas === 1 ? '' : 's'}, `
      + `${e.importe === null ? 'sin importe legible' : `importe ${fmt(e.importe)}`}${e.motivo ? ` — ${e.motivo}` : ''}`,
    why: i === todos.length - 1 ? why : undefined,
  }));
}

/** ['a', 'b', 'c'] → 'a, b y c'. */
export function enumerar(partes) {
  const p = partes.filter(Boolean);
  return p.length > 1 ? `${p.slice(0, -1).join(', ')} y ${p[p.length - 1]}` : (p[0] || '');
}
