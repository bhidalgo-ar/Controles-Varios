// respaldo.js — El archivo de respaldo, escrito y leído por partes
//
// Chrome no puede tener un texto de más de unos 512 MB, y un navegador con muchas corridas los pasa. Por eso el respaldo no se
// arma ni se lee nunca entero: se escribe y se lee fila por fila. El archivo es el JSON de siempre, así que un respaldo viejo
// se lee igual.
//
// JSON no conserva todo lo que guarda la base: un Map o un Set salen vacíos, una fecha vuelve como texto, y NaN o un dato sin
// valor vuelven como null. Esos van con una marca, `{ "$tipo": "Map", "valor": [...] }`, y al leer vuelven a ser lo que eran.

const MARCA = '$tipo';

/** Un archivo sin `formato` es de antes de las marcas. */
export const FORMATO_RESPALDO = 2;

const con = (tipo, valor) => ({ [MARCA]: tipo, valor });

/** El mismo valor, con marca en lo que JSON perdería. No modifica `v`, y si no hay nada que marcar devuelve el mismo. */
export function codificar(v) {
  if (v === undefined) return { [MARCA]: 'undefined' };
  if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : con('Number', Object.is(v, -0) ? '-0' : String(v));
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Map) return con('Map', [...v].map(par => par.map(codificar)));
  if (v instanceof Set) return con('Set', [...v].map(codificar));
  if (v instanceof Date) return con('Date', v.toJSON());
  let copia = null;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const c = codificar(v[i]);
      if (c !== v[i]) (copia ??= [...v])[i] = c;
    }
    return copia || v;
  }
  // Mejor no bajar el respaldo que bajarlo con un hueco que nadie ve.
  const clase = Object.prototype.toString.call(v);
  if (clase !== '[object Object]') throw new Error(`No sé guardar un dato de tipo ${clase} en el respaldo.`);
  for (const k of Object.keys(v)) {
    const c = codificar(v[k]);
    if (c !== v[k]) (copia ??= { ...v })[k] = c;
  }
  return MARCA in v ? con('Object', Object.entries(copia || v)) : copia || v;
}

/** Lo contrario de `codificar`. Escribe sobre `v`, que es de quien lo acaba de leer. */
export function decodificar(v) {
  if (v === null || typeof v !== 'object') return v;
  if (!Array.isArray(v) && MARCA in v) {
    switch (v[MARCA]) {
      case 'undefined': return undefined;
      case 'Number': return Number(v.valor);
      case 'Date':   return new Date(v.valor ?? NaN);
      case 'Map':    return new Map(decodificar(v.valor));
      case 'Set':    return new Set(decodificar(v.valor));
      case 'Object': return Object.fromEntries(v.valor.map(([k, x]) => [k, decodificar(x)]));
      default: throw new Error(`El respaldo trae un dato de tipo ${v[MARCA]}, que esta versión no conoce.`);
    }
  }
  for (const k of Object.keys(v)) if (v[k] !== null && typeof v[k] === 'object') v[k] = decodificar(v[k]);
  return v;
}

const TROZO = 8 * 1024 * 1024;
// Una fila tiene que entrar en un texto al leerla: una más grande se bajaría y no se podría restaurar.
const FILA_MAX = 256 * 1024 * 1024;

/** Arma el archivo de a poco. Lo ya escrito pasa a un `Blob`, que el navegador puede sacar de la memoria. */
export function escritorDeRespaldo(encabezado) {
  const partes = [];
  let textos = [], largo = 0, tablas = 0, filas = 0;
  const escribir = (texto) => {
    textos.push(texto);
    largo += texto.length;
    if (largo >= TROZO) { partes.push(new Blob(textos)); textos = []; largo = 0; }
  };
  escribir(`${JSON.stringify({ ...encabezado, formato: FORMATO_RESPALDO }).slice(0, -1)},"tables":{`);
  return {
    tabla(nombre) {
      escribir(`${tablas++ ? '],' : ''}\n${JSON.stringify(nombre)}:[`);
      filas = 0;
    },
    fila(fila) {
      const texto = JSON.stringify(codificar(fila));
      if (texto.length > FILA_MAX) throw new Error('Hay un archivo guardado demasiado grande para el respaldo.');
      escribir(`${filas++ ? ',' : ''}\n${texto}`);
    },
    terminar() {
      escribir(`${tablas ? ']' : ''}\n}}`);
      return new Blob([...partes, ...textos], { type: 'application/json' });
    },
  };
}

const NO_SE_LEE = 'El archivo no es un respaldo, o está cortado.';

/**
 * Recorre un respaldo sin cargarlo entero. Devuelve, en el orden del archivo, `{ clave, valor }` por cada dato suelto
 * (`tables`, vacío, antes de sus tablas), `{ tabla }` cuando empieza una tabla y `{ tabla, fila, largo }` por cada fila. Falla si el archivo está cortado o mal armado.
 */
export async function* leerRespaldo(blob) {
  const decoder = new TextDecoder();
  let texto = '', pos = 0, leido = 0;

  async function leerMas() {
    if (leido >= blob.size) throw new Error(NO_SE_LEE);
    const bytes = await blob.slice(leido, leido + TROZO).arrayBuffer();
    leido += bytes.byteLength;
    texto = texto.slice(pos) + decoder.decode(bytes, { stream: leido < blob.size });
    pos = 0;
  }
  async function proximo() {
    for (;;) {
      while (pos < texto.length && texto.charCodeAt(pos) <= 32) pos++;
      if (pos < texto.length) return texto[pos];
      await leerMas();
    }
  }
  async function pasar(...esperados) {
    const c = await proximo();
    if (!esperados.includes(c)) throw new Error(NO_SE_LEE);
    pos++;
    return c;
  }
  /** El texto de un valor entero: busca dónde termina sin interpretarlo. */
  async function valor() {
    const abre = await proximo();
    const suelto = !'"{['.includes(abre);
    const corte = suelto ? /[,\]}\s]/g : /["{}[\]]/g;
    let i = pos, nivel = 0, entreComillas = false;
    for (;;) {
      if (entreComillas) {
        const fin = texto.indexOf('"', i);
        if (fin >= 0) {
          let barras = 0;
          while (texto[fin - 1 - barras] === '\\') barras++;
          i = fin + 1;
          if (barras % 2) continue;
          entreComillas = false;
          if (nivel === 0) break;
          continue;
        }
        i = texto.length;
      } else {
        corte.lastIndex = i;
        const m = corte.exec(texto);
        if (m && suelto) { i = m.index; break; }
        if (m) {
          i = m.index + 1;
          if (m[0] === '"') entreComillas = true;
          else if (m[0] === '{' || m[0] === '[') nivel++;
          else if (--nivel === 0) break;
          continue;
        }
        i = texto.length;
      }
      i -= pos;
      await leerMas();
    }
    const entero = texto.slice(pos, i);
    pos = i;
    return entero;
  }
  /** Recorre lo que hay entre `abre` y `cierra`, separado por comas. */
  async function* lista(abre, cierra) {
    await pasar(abre);
    if (await proximo() === cierra) { pos++; return; }
    do yield; while (await pasar(',', cierra) === ',');
  }

  let marcas = false;
  for await (const _ of lista('{', '}')) {
    const clave = JSON.parse(await valor());
    await pasar(':');
    if (clave !== 'tables' || await proximo() !== '{') {
      const dato = JSON.parse(await valor());
      if (clave === 'formato') marcas = true;
      yield { clave, valor: dato };
      continue;
    }
    yield { clave, valor: {} };
    for await (const _t of lista('{', '}')) {
      const tabla = JSON.parse(await valor());
      await pasar(':');
      if (await proximo() !== '[') { JSON.parse(await valor()); continue; }
      yield { tabla };
      for await (const _f of lista('[', ']')) {
        const crudo = await valor();
        const fila = JSON.parse(crudo);
        yield { tabla, fila: marcas && crudo.includes(`"${MARCA}"`) ? decodificar(fila) : fila, largo: crudo.length };
      }
    }
  }
  if (texto.slice(pos).trim() || leido < blob.size) throw new Error(NO_SE_LEE);
}
