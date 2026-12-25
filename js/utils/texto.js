// texto.js — Comparar textos como los busca una persona.

/** «Administración» y «ADMINISTRACION» son lo mismo para quien busca. */
export const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
