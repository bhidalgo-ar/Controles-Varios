// content.js — Lo que la Guía cuenta de cada control, además de lo que ya dice el registry.
//
// La Guía (js/guide/) arma sola la mayor parte de lo que muestra: el nombre, los
// archivos que pide y los pasos salen de `CONTROL_REGISTRY` (`additionalFiles`,
// `help.what`, `help.how`). Acá va sólo lo que el registry no sabe: contra qué cruza,
// un ejemplo con números y qué hacer cuando marca una diferencia. Por eso un cambio en
// el registry cambia la Guía sin tocar nada de acá.
//
// **Un control nuevo suma su entrada en el archivo de su familia** (js/guide/content/).
// `tests/guide.test.js` falla si un control que el analista puede ver no la tiene, o si
// quedó una de un control que ya no existe.
//
// Forma de cada entrada (la clave es el id del control):
//
//   crosses   — la escena "Qué cruza":
//     sentence  {string}  una oración, hasta 170 caracteres. Se lee en voz alta.
//     a, b      { name, detail }  los dos lados del cruce, en el orden en que los nombra
//                         la pantalla. `b: null` si el control mira un solo archivo o
//                         arma un reporte en vez de comparar.
//     key       {string}  por qué se junta un lado con el otro ("Legajo", "Centro de costo").
//     compares  {string[]} de 1 a 8 rubros o chequeos, cortos (hasta 34 caracteres).
//     output    {string|null} qué archivo arma, si arma alguno.
//   screens   {(string|null)[]}  qué pantalla dibuja cada renglón de `help.how`, en
//                         paralelo y con el mismo largo. Valores: ver SCREENS. `null` =
//                         ese renglón ya lo cubre un paso común y no se repite.
//   stepFiles { [renglón]: string[] } opcional. Qué archivos dibuja un paso 'download' o
//                         'files' cuando el reparto automático (las obligatorias en orden,
//                         las opcionales en el paso que dice "(Opcional)") no es el que
//                         cuenta el texto. En 'files', con el nombre del casillero.
//   stepConfig { [renglón]: { panel, fields } } opcional. Qué panel dibuja ese paso 'config'
//                         si no es el de `config`.
//   exportAs  {string} opcional. Cómo se llama en el menú «Exportar» del control lo que se
//                         baja, si no es «Exportar a Excel (.xlsx)».
//   config    { panel, fields } | null  el panel que hay que revisar antes de ejecutar:
//                         su título tal como sale en la pantalla y hasta 4 campos.
//   example   — la escena del resultado, con datos inventados:
//     title     {string}  qué caso muestra.
//     columns   {string[]} de 3 a 5 encabezados cortos.
//     rows      [{ cells, state }]  de 3 a 4 filas. state: 'ok' | 'diff' | 'warn'
//                         (warn = sin comparar o para mirar). Tiene que haber al menos una
//                         que no sea 'ok', y las cuentas tienen que cerrar.
//     reading   {string}  cómo se lee, hasta 230 caracteres. Se lee en voz alta.
//   onDiff    {string[]}  de 2 a 4: qué hacer con lo que marca, en orden.
//   limits    {string[]}  de 1 a 5: qué NO mira y dónde es fácil confundirse.
//
// Todo dato es inventado: nombres de la lista de Banfield de CLAUDE.md, legajos de una o
// dos cifras, importes redondos.

import { GUIDE_MARVAL }    from './content/marval.js';
import { GUIDE_AXTON }     from './content/axton.js';
import { GUIDE_CLIENTS }   from './content/clients.js';
import { GUIDE_PACKAGE_A } from './content/packageA.js';
import { GUIDE_PACKAGE_B } from './content/packageB.js';

/** Las pantallas que `screens` puede pedir. Los dibujos viven en screens.js. */
export const SCREENS = ['download', 'pick', 'files', 'config', 'run', 'result', 'export'];

export const GUIDE_CONTENT = {
  ...GUIDE_MARVAL,
  ...GUIDE_AXTON,
  ...GUIDE_CLIENTS,
  ...GUIDE_PACKAGE_A,
  ...GUIDE_PACKAGE_B,
};
