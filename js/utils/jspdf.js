// jspdf.js — Carga jsPDF (la librería que dibuja un PDF en el navegador) recién
// cuando hace falta: al descargar el PAF de GSMA. No va en index.html como
// <script> fijo, igual que ExcelJS (js/utils/exportData.js) y pdf.js
// (js/utils/pdfjs.js): la mayoría de las corridas no generan ningún PDF.
//
// Versión fija, de jsdelivr, con hash de integridad (SRI): si el archivo que
// sirve el CDN no es exactamente el de esta versión, el navegador no lo ejecuta.
// Si se cambia la versión, hay que recalcular el hash
// (`openssl dgst -sha384 -binary jspdf.umd.min.js | base64`).
//
// Es una excepción a "cero dependencias" (D-125): el dueño del repo eligió
// jsPDF para el PAF, en lugar de la impresión del navegador, el 18/12/2026.

export const JSPDF_VERSION = '2.5.1';
export const JSPDF_URL = `https://cdn.jsdelivr.net/npm/jspdf@${JSPDF_VERSION}/dist/jspdf.umd.min.js`;
const JSPDF_SRI = 'sha384-JcnsjUPPylna1s1fvi1u12X5qjY5OL56iySh75FdtrwhO/SWXgMjoVqcKyIIWOLk';

let jspdfPromise = null;

/**
 * Trae jsPDF una sola vez. Si no se puede cargar (sin conexión, CDN caído),
 * rechaza con un mensaje para el analista y permite reintentar.
 *
 * @returns {Promise<Function>} el constructor `jsPDF`
 */
export function loadJsPDF() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!jspdfPromise) {
    jspdfPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = JSPDF_URL;
      s.integrity = JSPDF_SRI;
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.jspdf.jsPDF);
      s.onerror = () => {
        jspdfPromise = null; // permitir reintentar si falló por conexión
        reject(new Error('No se pudo cargar la librería del PDF. Verificá la conexión a internet y probá de nuevo.'));
      };
      document.head.appendChild(s);
    });
  }
  return jspdfPromise;
}
