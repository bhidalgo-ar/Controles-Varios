// abrirPaquete.mjs — Abre un paquete de Meta4 desde una carpeta, fuera del navegador,
// con el código y la configuración de UNA versión de la app.
//
// Lo usan `corredorDeVersion.mjs` (comparar dos versiones) y
// `controles-automaticos.mjs` (correr los controles al terminar la extracción).

import { readdirSync, readFileSync, statSync, openAsBlob } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Lo que se puede mostrar por consola: no lleva datos del paquete. Cualquier otro
// error puede traer un legajo en el texto.
export class Aviso extends Error {}

// Los que dejan Windows y Office (`~$Novedades.xlsx` es el candado de un Excel abierto) no son del paquete.
const DEL_SISTEMA = /^(~\$.*|desktop\.ini|thumbs\.db|\..*)$/i;
const esCarpeta = (x) => { try { return statSync(x).isDirectory(); } catch { return false; } };
const contenido = (dir) => (esCarpeta(dir) ? readdirSync(dir).filter(n => !DEL_SISTEMA.test(n)).map(n => join(dir, n)).sort() : []);
const archivosDe = (dir) => contenido(dir).filter(x => !esCarpeta(x));
const carpetasDe = (dir) => contenido(dir).filter(esCarpeta);

// Lo que la extracción deja siempre y ningún control usa: avisarlo en cada corrida tapa lo que sí hay que mirar.
const SIEMPRE_AFUERA = new Set(['extraccion.log', 'val_contrato', 'val_conv_categ', 'i_acumulado', 'iacum_conceptos_13m', 'siradig_adicional', 'hist_categor']);

const norm = (x) => String(x ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]/g, '');

/**
 * @param {string} raiz - la carpeta de la versión de la app
 * @param {string} ruta - la carpeta del paquete; las subcarpetas `planilla`, `acreditacion` y
 *   `siradig`, si están, son los archivos del período; un ZIP suelto es el de ARCA, como en la pantalla
 * @returns {Promise<{ de: Function, carga: object, archivos: object, cliente: string, client: object|null,
 *   parametros: object|null, period: string, pedidas: string[], sinUsar: string[], armar: (empresas: string[]) => { paquete: object, mapping: object } }>}
 *   `de(modulo)` importa un módulo de `js/` de esa versión; `client` es null si la configuración no lo tiene;
 *   `sinUsar` dice qué archivos de la carpeta quedaron afuera y por qué.
 */
export async function abrirPaquete(raiz, ruta) {
  const de = (modulo) => import(pathToFileURL(join(resolve(raiz), 'js', ...modulo.split('/'))).href);

  globalThis.XLSX ??= await import('xlsx');
  // El registry importa pantallas, que tocan `document` al cargar.
  globalThis.document ??= { addEventListener: () => {} };
  globalThis.window ??= { matchMedia: () => ({ matches: false }), addEventListener: () => {} };

  const { leerCarga } = await de('parsers/meta4PaqueteParser.js');
  const { armarPaquete, ARCHIVOS_PERIODO } = await de('controls/meta4Paquete.js');
  const { PARAMETROS_CONFIG_ID } = await de('controls/meta4Parametros.js');
  const seed = JSON.parse(readFileSync(join(raiz, 'hya-controles-config.seed.json'), 'utf8'));

  const carga = await leerCarga(await Promise.all(archivosDe(ruta).map(async (x) => {
    let blob;
    try { blob = await openAsBlob(x); }
    catch { throw new Aviso(`no se pudo abrir ${basename(x)}: puede estar abierto en otro programa o sin bajar de OneDrive`); }
    return { name: basename(x), webkitRelativePath: `${basename(ruta)}/${basename(x)}`, size: blob.size, text: () => blob.text(), stream: () => blob.stream() };
  })));
  const { cliente, period } = carga.resumen || {};
  if (!norm(cliente)) throw new Aviso('resumen.json no se pudo leer o no dice de qué cliente es');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period || '')) throw new Aviso('resumen.json no dice de qué mes es');

  // Exacto o nada: la app acepta un nombre adentro de otro porque hay una persona
  // eligiendo el cliente; acá correría con los parámetros de otro sin que se note.
  const candidatos = seed.clients.filter(c => [c.code, c.name, c.meta4Clave].some(x => x && norm(x) === norm(cliente)));
  if (candidatos.length > 1) throw new Aviso(`"${cliente}" puede ser ${candidatos.map(c => c.code).join(' o ')}`);
  const parecidos = seed.clients.filter(c => [c.code, c.name].some(x => x && (norm(x).includes(norm(cliente)) || norm(cliente).includes(norm(x)))));
  if (!candidatos.length && parecidos.length) throw new Aviso(`el paquete dice "${cliente}" y se parece a ${parecidos.map(c => c.code).join(' o ')} sin ser igual: cargá esa clave del paquete en el cliente (modo admin) y publicá la configuración`);
  const client = candidatos[0] || null;
  const parametros = seed.controlConfigs.find(c => c.clientCode === client?.code && c.controlId === PARAMETROS_CONFIG_ID)?.params || null;

  const TIPOS = ['planilla', 'acreditacion', 'siradig'];
  const sinUsar = carga.noUsadas.filter(t => !SIEMPRE_AFUERA.has(t)).map(t => `la app no usa la tabla ${t}`);
  for (const x of [...carpetasDe(ruta).filter(d => !TIPOS.includes(basename(d).toLowerCase())), ...TIPOS.flatMap(t => carpetasDe(join(ruta, t)))]) {
    sinUsar.push(`la subcarpeta "${basename(x)}": sólo se miran los archivos que están adentro de "planilla", "acreditacion" o "siradig"`);
  }
  const sueltos = archivosDe(ruta).filter(x => carga.ignorados.includes(basename(x)));
  const esZip = x => extname(x).toLowerCase() === '.zip';
  for (const x of sueltos) if (!esZip(x) && !SIEMPRE_AFUERA.has(basename(x).toLowerCase())) sinUsar.push(`${basename(x)} está suelto en la carpeta y no se sabe qué es: si es la planilla de novedades o el archivo del banco, va en la subcarpeta "planilla" o "acreditacion"`);
  function delPeriodo(tipo) {
    const out = [];
    for (const x of [...archivosDe(join(ruta, tipo)), ...(tipo === 'siradig' ? sueltos.filter(esZip) : [])]) {
      if (!ARCHIVOS_PERIODO[tipo].acepta.split(',').includes(extname(x).toLowerCase())) sinUsar.push(`${tipo}/${basename(x)} no es de un tipo que se pueda leer (${ARCHIVOS_PERIODO[tipo].acepta})`);
      else {
        try { out.push({ nombre: basename(x), bytes: new Uint8Array(readFileSync(x)) }); }
        catch { sinUsar.push(`${basename(x)} no se pudo abrir: puede estar abierto en otro programa o sin bajar de OneDrive`); }
      }
    }
    return out;
  }
  const archivos = { planilla: delPeriodo('planilla'), acreditacion: delPeriodo('acreditacion'), siradig: delPeriodo('siradig') };

  function armar(empresas) {
    const paquete = armarPaquete(carga.tablas, { legajoKeyMode: client?.legajoKeyMode, empresas, parametros, empresaExtraccion: carga.resumen.empresa || null });
    return { paquete, mapping: { paquete, period, carga, archivos, clientCode: client?.code || String(cliente) } };
  }

  const pedidas = carga.resumen.empresa ? String(carga.resumen.empresa).split(',').map(s => s.trim()).filter(Boolean) : [];
  return { de, carga, archivos, sinUsar, cliente, client, parametros, period, pedidas, armar };
}
