// columnasPorResolver.js — Qué columnas de un archivo hay que preguntar y cuáles ya están resueltas (D-165)

import { NECESSITY, blocksProgress, esOmitido, necessityOfKey, typeOfKey } from '../exports/contracts.js';
import { checkColumnType, columnValuesFromMatrix } from './columnHints.js';

/**
 * Las columnas que necesitan que alguien las mire, con el motivo. Vacío = no hay nada que preguntar.
 *
 *   'no-esta'   la columna confirmada otro mes no viene en este archivo (aunque sea optativa: dejarla pasar
 *               la convertiría en «sin dato» sin que nadie se entere)
 *   'contenido' la columna está, pero lo que trae no parece lo que se espera ahí
 *   'volvio'    se había declarado ausente y este archivo trae una que podría ser
 *   'parecida'  la reconoció la app, pero por parecido y no por el nombre exacto (`dudosas` de la ficha)
 *   'aparecio'  se había dejado vacía y este archivo sí la trae: seguir sin ella cambia el total sin avisar
 *   'falta'     no hay columna. Si es optativa se pregunta sólo la primera vez: con un perfil guardado, haberla
 *               dejado vacía ya fue la respuesta
 *
 * @returns {Map<string, 'no-esta'|'contenido'|'volvio'|'parecida'|'aparecio'|'falta'>}
 */
export function columnasPorResolver({ fileType, fields, headers, preview, mapping, autoDetected, omitCandidates, dudosas = [], missingColumns = {}, aparecidas = {} }) {
  const preguntar = new Map();
  const conPerfil = !!mapping && !autoDetected;
  for (const f of fields) {
    const val = mapping?.[f.key];
    if (esOmitido(val)) {
      // Un «no viene» en una columna que no lo admite sólo puede salir de un perfil roto: es una que falta.
      if (f.required || necessityOfKey(fileType, f.key) !== NECESSITY.OBLIGATORIA) preguntar.set(f.key, 'falta');
      else if (omitCandidates?.[f.key]) preguntar.set(f.key, 'volvio');
      continue;
    }
    if (missingColumns[f.key]) {
      // Aunque se haya encontrado otra que podría ser: el sistema le cambió el nombre, y eso lo confirma alguien.
      preguntar.set(f.key, 'no-esta');
    } else if (!val && aparecidas[f.key]) {
      preguntar.set(f.key, 'aparecio');
    } else if (!val) {
      if (blocksProgress(fileType, f.key, f.required) || !conPerfil) preguntar.set(f.key, 'falta');
    } else if (!headers.includes(val)) {
      preguntar.set(f.key, 'no-esta');
    } else if (checkColumnType(columnValuesFromMatrix(preview, headers, val), typeOfKey(fileType, f.key))) {
      preguntar.set(f.key, 'contenido');
    } else if (autoDetected && dudosas.includes(f.key)) {
      preguntar.set(f.key, 'parecida');
    }
  }
  // Apellido y nombre van aparte de los demás campos (una columna o dos), pero una que desapareció se pregunta igual.
  for (const key of ['nombreApellidoColumn', 'apellidoColumn', 'nombreColumn']) {
    const val = mapping?.[key];
    if (fields.some(f => f.key === key)) continue;
    if (missingColumns[key] || (val && !esOmitido(val) && !headers.includes(val))) preguntar.set(key, 'no-esta');
  }
  return preguntar;
}

const palabras = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z0-9]+/).filter(p => p.length >= 3 && !/^\d+$/.test(p));
const VACIAS = new Set(['COLUMNA', 'DEL', 'LOS', 'LAS', 'POR', 'CON', 'PARA', 'IMPORTE', 'NOMBRE', 'CODIGO']);

/**
 * Hasta tres columnas del archivo que se parecen al nombre del campo, para ofrecerlas a un toque. Es una ayuda
 * para elegir: nunca se asigna sola. Dos palabras se parecen si una empieza con la otra («AUMENTOS» y «AUMEN»).
 */
export function candidatas(textos, headers, ocupadas = [], max = 3) {
  const busco = [...new Set(textos.flatMap(palabras))].filter(p => !VACIAS.has(p));
  return headers
    .filter(h => h && !ocupadas.includes(h))
    .map(h => ({ h, n: busco.filter(b => palabras(h).some(p => p.startsWith(b) || b.startsWith(p))).length }))
    .filter(x => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map(x => x.h);
}
