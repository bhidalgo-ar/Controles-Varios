// pdfjs.js — Carga pdf.js (la librería de Mozilla para leer PDF) recién cuando
// hace falta: al subir un PDF. No va en index.html como <script> fijo, igual
// que ExcelJS en js/utils/exportData.js: la mayoría de las corridas no leen
// ningún PDF y no tienen por qué bajarla.
//
// Versión fija, de jsdelivr. Son dos piezas de la misma versión: la librería
// (`pdf.min.mjs`, un módulo que se trae con import()) y el "worker"
// (`pdf.worker.min.mjs`), que es el que desarma el PDF en segundo plano. Si las
// versiones no coinciden, pdf.js se niega a arrancar: por eso salen las dos de
// la misma base.
//
// `scripts/servir-local.mjs` reemplaza la base de jsdelivr por /vendor/pdfjs/ al servir
// este archivo, para usar la copia de node_modules (devDependency
// `pdfjs-dist@4.10.38`) en un entorno sin internet. Si se cambia la versión acá,
// hay que cambiarla también en package.json.

export const PDFJS_VERSION = '4.10.38';
export const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/`;

let pdfjsPromise = null;

/**
 * Trae pdf.js una sola vez. Si no se puede cargar (sin conexión, CDN caído),
 * rechaza con un mensaje para el analista y permite reintentar.
 *
 * @returns {Promise<object>} el módulo de pdf.js (`getDocument`, `GlobalWorkerOptions`…)
 */
export function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(/* webpackIgnore: true */ `${PDFJS_BASE}pdf.min.mjs`)
      .then((lib) => {
        lib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}pdf.worker.min.mjs`;
        return lib;
      })
      .catch(() => {
        pdfjsPromise = null; // permitir reintentar si falló por conexión
        throw new Error('No se pudo cargar el lector de PDF. Verificá la conexión a internet y volvé a subir el '
          + 'archivo, o tipeá los totales a mano.');
      });
  }
  return pdfjsPromise;
}
