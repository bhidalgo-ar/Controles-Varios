// abrirPaquete.mjs — Abre un paquete de Meta4 desde una carpeta, fuera del navegador,
// con el código y la configuración de UNA versión de la app.
//
// Lo usan `corredorDeVersion.mjs` (comparar dos versiones) y
// `controles-automaticos.mjs` (correr los controles al terminar la extracción).

import { existsSync, readdirSync, readFileSync, statSync, openAsBlob } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Lo que se puede mostrar por consola: no lleva datos del paquete. Cualquier otro
// error puede traer un legajo en el texto.
export class Aviso extends Error {}

const archivosDe = (dir) => (existsSync(dir) && statSync(dir).isDirectory()
  ? readdirSync(dir).map(n => join(dir, n)).filter(x => statSync(x).isFile()).sort()
  : []);

const norm = (x) => String(x ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '');

/**
 * @param {string} raiz - la carpeta de la versión de la app
 * @param {string} ruta - la carpeta del paquete; las subcarpetas `planilla`, `acreditacion` y
 *   `siradig`, si están, son los archivos del período
 * @returns {Promise<{ de: Function, carga: object, archivos: object, cliente: string, client: object|null,
 *   parametros: object|null, period: string, pedidas: string[], armar: (empresas: string[]) => { paquete: object, mapping: object } }>}
 *   `de(modulo)` importa un módulo de `js/` de esa versión; `client` es null si la configuración no lo tiene.
 */
export async function abrirPaquete(raiz, ruta) {
  const de = (modulo) => import(pathToFileURL(join(resolve(raiz), 'js', ...modulo.split('/'))).href);

  globalThis.XLSX ??= await import('xlsx');
  // El registry importa pantallas, que tocan `document` al cargar.
  globalThis.document ??= { addEventListener: () => {} };
  globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

  const { leerCarga } = await de('parsers/meta4PaqueteParser.js');
  const { armarPaquete } = await de('controls/meta4Paquete.js');
  const { PARAMETROS_CONFIG_ID } = await de('controls/meta4Parametros.js');
  const seed = JSON.parse(readFileSync(join(raiz, 'hya-controles-config.seed.json'), 'utf8'));

  const carga = await leerCarga(await Promise.all(archivosDe(ruta).map(async (x) => {
    const blob = await openAsBlob(x);
    return { name: basename(x), webkitRelativePath: `${basename(ruta)}/${basename(x)}`, size: blob.size, text: () => blob.text(), stream: () => blob.stream() };
  })));
  const { cliente, period } = carga.resumen || {};
  if (!cliente) throw new Aviso('resumen.json no se pudo leer o no dice de qué cliente es');
  if (!/^\d{4}-\d{2}$/.test(period || '')) throw new Aviso('resumen.json no dice de qué mes es');

  // Exacto o nada: la app acepta un nombre adentro de otro porque hay una persona
  // eligiendo el cliente; acá correría con los parámetros de otro sin que se note.
  const candidatos = seed.clients.filter(c => [c.code, c.name, c.meta4Clave].some(x => x && norm(x) === norm(cliente)));
  if (candidatos.length > 1) throw new Aviso(`"${cliente}" puede ser ${candidatos.map(c => c.code).join(' o ')}`);
  const parecidos = seed.clients.filter(c => [c.code, c.name].some(x => x && (norm(x).includes(norm(cliente)) || norm(cliente).includes(norm(x)))));
  if (!candidatos.length && parecidos.length) throw new Aviso(`el paquete dice "${cliente}" y se parece a ${parecidos.map(c => c.code).join(' o ')} sin ser igual: cargá esa clave del paquete en el cliente (modo admin) y publicá la configuración`);
  const client = candidatos[0] || null;
  const parametros = seed.controlConfigs.find(c => c.clientCode === client?.code && c.controlId === PARAMETROS_CONFIG_ID)?.params || null;

  const bytes = (dir) => archivosDe(join(ruta, dir)).map(x => ({ nombre: basename(x), bytes: new Uint8Array(readFileSync(x)) }));
  const archivos = { planilla: bytes('planilla'), acreditacion: bytes('acreditacion'), siradig: bytes('siradig') };

  function armar(empresas) {
    const paquete = armarPaquete(carga.tablas, { legajoKeyMode: client?.legajoKeyMode, empresas, parametros, empresaExtraccion: carga.resumen.empresa || null });
    return { paquete, mapping: { paquete, period, carga, archivos, clientCode: client?.code || String(cliente) } };
  }

  const pedidas = carga.resumen.empresa ? String(carga.resumen.empresa).split(',').map(s => s.trim()).filter(Boolean) : [];
  return { de, carga, archivos, cliente, client, parametros, period, pedidas, armar };
}
