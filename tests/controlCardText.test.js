// controlCardText.test.js — Qué texto queda a la vista en la tarjeta de un control (solapa Detalle) y qué va
// plegado en "Cómo se calculó". Paso 10 del plan de uso de la pantalla Paquete Meta4. Correr desde la raíz:
//   node --input-type=module < tests/controlCardText.test.js
//
// Lo que fija:
//   1. El titular no repite el nombre del control, que ya está al lado.
//   2. El titular no repite un aviso que ya sale como aviso debajo.
//   3. En un control del paquete, las notas informativas van plegadas y los avisos quedan a la vista.
//   4. Los controles que no son del paquete no cambian: todas sus notas siguen a la vista.

import assert from 'node:assert/strict';
import { controlCardText } from './js/ui/controlCardText.js';

const fuera = 'Además, fuera de la cuenta de legajos: 3 conceptos con un valor cargado que no se usa en el mes.';
{
  const { headline } = controlCardText({ label: 'Control de Netos' }, {
    headline: '2 de 3 legajos con diferencia sin explicar. Para revisar: 1 legajo sin neto para comparar.',
    insights: [{ type: 'warning', label: 'legajos con diferencia sin explicar', value: 2 }, { type: 'warning', label: 'sin neto para comparar', value: 1 }],
  });
  assert('un aviso que es parte de una oración no la deja cortada (D-216)',
    headline === '2 de 3 legajos con diferencia sin explicar. Para revisar: 1 legajo sin neto para comparar.');
}

const paquete = controlCardText({ label: 'Valores forzados y permanentes', paquete: true }, {
  headline: `Valores forzados y permanentes: 4 de 168 legajos para revisar. ${fuera}`,
  insights: [
    { type: 'warning', label: fuera },
    { type: 'info', label: 'Tabla de valores cargados, comparada por paga.' },
    { type: 'info', label: 'Conceptos con un valor cargado que no se guardan en el acumulado: 9050.' },
  ],
});
assert.equal(paquete.headline, '4 de 168 legajos para revisar.', 'sin el nombre del control ni el aviso repetido');
assert.deepEqual(paquete.alerts.map(i => i.type), ['warning'], 'el aviso queda a la vista');
assert.equal(paquete.notes.length, 2, 'las dos notas informativas van plegadas');

const sinAviso = controlCardText({ label: 'Variación de netos', paquete: true }, {
  headline: 'Variación de netos: 2 de 12 legajos para revisar.',
  insights: [{ type: 'info', label: 'Se marca si el neto varía más del 20 %.' }],
});
assert.equal(sinAviso.headline, '2 de 12 legajos para revisar.');
assert.equal(sinAviso.alerts.length, 0);
assert.equal(sinAviso.notes.length, 1);

const clasico = controlCardText({ label: 'Control NR' }, {
  headline: 'Control NR: 2 legajos con diferencia',
  insights: [{ type: 'info', label: '1 legajo sin centro de costo' }],
});
assert.equal(clasico.headline, '2 legajos con diferencia');
assert.equal(clasico.alerts.length, 1, 'un control clásico no pliega nada');
assert.equal(clasico.notes.length, 0);

const vacio = controlCardText({ label: 'Dotación', paquete: true }, { headline: 'Sin controlar: no se pudo comparar a ningún legajo.' });
assert.equal(vacio.headline, 'Sin controlar: no se pudo comparar a ningún legajo.', 'un titular sin el nombre adelante queda igual');

console.log('controlCardText: ok');
