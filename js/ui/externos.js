// externos.js — Lo que la página trae de afuera: las librerías.
//
// Va en index.html como un <script> aparte, ANTES de js/main.js y sin importar
// nada: si Dexie no llegó, main.js no puede ni arrancar (js/db.js la necesita
// apenas se carga), y este aviso tiene que salir igual.

const QUE_HACER = 'Revisá la conexión a internet y recargá la página. Si con internet sigue igual, la red de la oficina '
  + 'está bloqueando la descarga o la librería que llegó no es exactamente la que la app espera, y por seguridad no se '
  + 'usa: avisale a quien mantiene la herramienta.';

const LIBRARIES = [
  {
    global: 'Dexie',
    title: 'La app no puede abrir: no se cargó la librería que guarda los datos en tu navegador (Dexie).',
    text: 'Los clientes y las corridas que ya tenías guardados siguen en este navegador.',
  },
  {
    global: 'XLSX',
    title: 'No se cargó la librería que lee los Excel (SheetJS).',
    text: 'Hasta que cargue no vas a poder subir archivos; lo que ya corriste se puede mirar.',
  },
];

/** Aviso fijo arriba de la pantalla por cada librería que no llegó. No se cierra: sin ella la app no sirve entera. */
function warnMissingLibraries() {
  const root = document.getElementById('js-app-root');
  for (const lib of LIBRARIES.filter((l) => typeof globalThis[l.global] === 'undefined')) {
    const box = document.createElement('div');
    box.className = 'alert alert--danger';
    box.setAttribute('role', 'alert');
    box.dataset.missingLibrary = lib.global;
    const body = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = lib.title;
    body.append(title, document.createElement('br'), `${lib.text} ${QUE_HACER}`);
    box.append(body);
    root.before(box);
    if (lib.global === 'Dexie') root.replaceChildren(); // sin base no hay pantalla que esperar
  }
}

warnMissingLibraries();
