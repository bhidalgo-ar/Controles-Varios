// staleTabConfig.test.js — Detección de valores obsoletos en "Columnas del
// Tabulado" (Paso 3 de specs/contrato-export.md)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/staleTabConfig.test.js
//
// Hallazgo de la auditoría de campos-vs-export (2026-08-12): el gate de este
// panel era de *truthiness*, no de existencia. Un valor guardado de una
// renumeración vieja del cliente (u otro layout) pasaba el gate mientras el
// <select> se dibujaba vacío en "— Sin asignar —" — el badge seguía diciendo
// "✓ auto" o "↺ sesión anterior" en verde, afirmando lo contrario de lo que
// se veía en pantalla, y la auto-detección nunca lo corregía porque el guard
// de merge sólo miraba "vacío", no "obsoleto".
//
// `isStaleTabValue` es el predicado que cierra las dos puntas.

globalThis.document = { addEventListener: () => {} };

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
globalThis.Dexie = Dexie;

const {
  renderTabExtraConfig, isStaleTabValue, pendingTabRequirements, alignTabConfig, canGoNext, step2Checklist, shouldAutoFillTabValue,
} = await import('./js/ui/controlsWizard.js');
const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { OMITIDO } = await import('./js/exports/contracts.js');
const { alignSavedMapping, resolveInitialMapping, parserWarningsHtml } = await import('./js/ui/fileUpload.js');
const { saveFileProfile } = await import('./js/db.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

const HEADERS_ACTUALES = ['LEGAJO', '1003-SUELDO', '1017-A_CTA_FUT_AUMEN'];

assert('un valor que YA NO está en los encabezados de este Tabulado es obsoleto',
  isStaleTabValue('COLUMNA_DE_UNA_CARGA_VIEJA', HEADERS_ACTUALES) === true);
assert('un valor que SÍ está entre los encabezados no es obsoleto',
  isStaleTabValue('1003-SUELDO', HEADERS_ACTUALES) === false);
assert('vacío no es obsoleto — es simplemente "sin asignar", otro caso',
  isStaleTabValue('', HEADERS_ACTUALES) === false);
assert('null no es obsoleto', isStaleTabValue(null, HEADERS_ACTUALES) === false);
assert('undefined no es obsoleto', isStaleTabValue(undefined, HEADERS_ACTUALES) === false);

// Sin Tabulado cargado todavía (headers = []) no hay contra qué comparar — un
// valor guardado de sesiones anteriores NO se vacía antes de que el archivo
// termine de cargar. Sin este guard, todo el panel se vería "sin asignar" en
// el instante entre entrar al Paso 2 y que se resuelva el Tabulado.
assert('sin encabezados cargados todavía, ningún valor es obsoleto',
  isStaleTabValue('CUALQUIER_COSA', []) === false);

// El caso real que motivó el fix: el cliente renumeró conceptos, o se subió
// el Tabulado de otro cliente/período con headers distintos.
{
  const guardadoElMesPasado = '470-LIC_S_GOS_SUELDO';
  const nuevosHeaders = ['LEGAJO', '1003-SUELDO', '1017-A_CTA_FUT_AUMEN'];
  assert('renumeración del cliente entre dos cargas: el valor guardado queda obsoleto',
    isStaleTabValue(guardadoElMesPasado, nuevosHeaders) === true);
}

// ── El freno, y no sólo el cartel ────────────────────────────────────────────
// El panel decía "sin asignar" pero el paso dejaba seguir: ese concepto no se comparaba y el control
// salía en verde. Una columna vieja frena igual que una vacía, y el checklist dice cuál es y por qué.
{
  const fila = { 'LEGAJO': '1', '1003-SUELDO': 100, '3017-ANTICIPO_AUM': 50 };
  const HEADERS = Object.keys(fila);
  const BRUTOS = { hasBrutos: true, hasGsPers: false, hasNr: false };
  const claves = (cfg, headers) => pendingTabRequirements(cfg, BRUTOS, headers).map(f => f.key).join();
  const estado = (tabExtraConfig) => ({
    step: 1, selectedControls: ['brutos'], tab: { parsedRows: [fila] }, tabExtraConfig,
    controlFiles: { brutos: Object.fromEntries(CONTROL_REGISTRY.brutos.additionalFiles.map(f => [f.key, { parsedRows: [] }])) },
  });

  const vieja = { tabSalBaseColumn: '1003-SUELDO', tabACuFutAumenColumn: '2017-A_CTA_VIEJO' };
  assert('una columna guardada que ya no está queda pendiente', claves(vieja, HEADERS) === 'tabACuFutAumenColumn');
  assert('una columna guardada que ya no está no deja avanzar', canGoNext(estado(vieja)) === false);

  const { items, faltan } = step2Checklist(estado(vieja));
  const aviso = items.find(i => i.kind === 'columna');
  assert('el checklist nombra el concepto y la columna, y dice que ya no está en el Tabulado',
    faltan.columna === 1 && /ya no está en este Tabulado/.test(aviso?.label) && aviso.detail.includes('2017-A_CTA_VIEJO')
      && aviso.detail.toLowerCase().includes('futuros aumentos'));

  const mixta = step2Checklist(estado({ tabACuFutAumenColumn: '2017-A_CTA_VIEJO' }));
  assert('la vacía y la vieja salen en renglones distintos y suman las dos',
    mixta.faltan.columna === 2 && mixta.items.filter(i => i.kind === 'columna').length === 2);

  const omitida = { tabSalBaseColumn: '1003-SUELDO', tabACuFutAumenColumn: OMITIDO };
  assert('OMITIDO sigue contando como resuelto', claves(omitida, HEADERS) === '' && canGoNext(estado(omitida)) === true);
  const conCasillero = (estadoDelCasillero) => ({ ...estado(omitida), huecos: [{ nombre: 'Brutos', el: { dataset: { estado: estadoDelCasillero } } }] });
  assert('un archivo que se está leyendo no deja avanzar', canGoNext(conCasillero('leyendo')) === false);
  assert('uno con una pregunta abierta tampoco', canGoNext(conCasillero('preguntando')) === false);
  assert('uno ya cargado sí', canGoNext(conCasillero('cargado')) === true);
  assert('un archivo sin repartir no deja avanzar', canGoNext({ ...estado(omitida), sinRepartir: [{ file: { name: 'diciembre.xlsx' } }] }) === false);
  assert('sin Tabulado cargado no se da por vieja ninguna columna', claves(vieja, []) === '');

  // Los lectores recortan los espacios de los títulos: lo guardado con el espacio sigue valiendo.
  const conEspacio = { tabSalBaseColumn: ' 1003-SUELDO ', tabACuFutAumenColumn: OMITIDO };
  assert('una columna guardada con un espacio de más no es vieja',
    claves(conEspacio, HEADERS) === '' && shouldAutoFillTabValue(' 1003-SUELDO ', HEADERS) === false);
  const alineada = alignTabConfig({ ...conEspacio, tabNombreColumn: 'OTRA_VIEJA' }, HEADERS);
  assert('y se pasa al título de este archivo, que es con el que el control lee la fila', alineada.tabSalBaseColumn === '1003-SUELDO');
  assert('alinear no toca lo OMITIDO ni lo que de verdad ya no está',
    alineada.tabACuFutAumenColumn === OMITIDO && alineada.tabNombreColumn === 'OTRA_VIEJA');
  // La misma regla en la carga de los reportes, donde se guarda el perfil de columnas del cliente.
  const perfil = alignSavedMapping({ legajoColumn: 'LEGAJO ', salBaseColumn: 'NO_ESTA', nrColumn: OMITIDO }, ['LEGAJO', 'SAL_BASE']);
  assert('el perfil de un reporte guardado con un espacio de más se reconoce; lo demás no se toca',
    perfil.legajoColumn === 'LEGAJO' && perfil.salBaseColumn === 'NO_ESTA' && perfil.nrColumn === OMITIDO);
  assert('si el título es el que trae el espacio, también se reconoce', alignTabConfig({ a: 'SUELDO' }, ['SUELDO ']).a === 'SUELDO ');
}

// ── Que las dos pantallas de verdad la usen ──────────────────────────────────
{
  // Paso 2, panel "Columnas del Tabulado": con lo mínimo de una pantalla para que se pueda dibujar sin navegador.
  const nodo = () => ({ innerHTML: '', dataset: {}, style: {}, append() {}, appendChild() {}, remove() {},
    addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const antes = globalThis.document;
  globalThis.document = { ...antes, createElement: nodo };
  const state = {
    tab: { parsedRows: [{ LEGAJO: '1', '1003-SUELDO': 100 }] },
    tabExtraConfig: { tabSalBaseColumn: ' 1003-SUELDO ' }, tabExtraConfigAutoDetected: false,
  };
  renderTabExtraConfig(nodo(), state, nodo(), { hasBrutos: true, hasGsPers: false, hasNr: false });
  globalThis.document = antes;
  assert('al dibujar el Paso 2, la columna guardada con espacios queda como la trae este Tabulado',
    state.tabExtraConfig.tabSalBaseColumn === '1003-SUELDO' && state.tabExtraConfigAutoDetected === false);

  // La carga de un reporte arranca del perfil guardado del cliente.
  await saveFileProfile('BANFIELD', 'brutos', { legajoColumn: 'LEGAJO ', salBaseColumn: 'NO_ESTA' });
  const { savedMapping } = await resolveInitialMapping('BANFIELD', 'brutos', ['LEGAJO', 'SAL_BASE'], null);
  assert('al subir un reporte, el perfil guardado con espacios arranca con la columna de este archivo',
    savedMapping.legajoColumn === 'LEGAJO');

  // La columna que el sistema renombró no queda en blanco diciendo "sesión anterior": se vuelve a
  // detectar y, si no aparece, se dice cuál era. Lo demás del perfil no se toca.
  const { autoDetectFor } = await import('./js/ui/fileTypes.js');
  const sinDetectar = await resolveInitialMapping('BANFIELD', 'brutos', ['LEGAJO', 'SAL_BASE'], null);
  assert('una columna guardada que ya no está queda sin asignar, y se dice cuál era',
    !sinDetectar.savedMapping.salBaseColumn && sinDetectar.missingColumns.salBaseColumn === 'NO_ESTA');
  const detectada = await resolveInitialMapping('BANFIELD', 'brutos', ['LEGAJO', 'SAL_BASE'], autoDetectFor('brutos_file'));
  assert('…si la detección la encuentra, viene propuesta y marcada como tal',
    detectada.savedMapping.salBaseColumn === 'SAL_BASE' && detectada.autoKeys.join() === 'salBaseColumn'
      && detectada.missingColumns.salBaseColumn === 'NO_ESTA' && detectada.autoDetected === false);

  await saveFileProfile('BANFIELD', 'rend_file', { ccNameColumn: 'CENTRO COSTO', precioColumn: 'PRECIO', provMesColumn: 'PROVISIÓN MES', falColumn: OMITIDO });
  const rend = ['__EMPTY', 'CENTRO COSTO', 'PRECIO', 'PROVISIÓN SAC MES'];
  const mes2 = await resolveInitialMapping('BANFIELD', 'rend_file', rend, autoDetectFor('rend_file'));
  assert('Rendimiento: «PROVISIÓN MES» pasó a llamarse «PROVISIÓN SAC MES» y se propone sola',
    mes2.savedMapping.provMesColumn === 'PROVISIÓN SAC MES' && mes2.missingColumns.provMesColumn === 'PROVISIÓN MES');
  assert('…y lo declarado ausente sigue ausente', mes2.savedMapping.falColumn === OMITIDO);

  await saveFileProfile('BANFIELD', 'brutos', { legajoColumn: 'LEGAJO', salBaseColumn: 'VIEJA', aCuFutAumenColumn: 'SAL_BASE' });
  const tomada = await resolveInitialMapping('BANFIELD', 'brutos', ['LEGAJO', 'SAL_BASE'], autoDetectFor('brutos_file'));
  assert('una columna que ya usa otro campo no se propone de nuevo',
    !tomada.savedMapping.salBaseColumn && tomada.savedMapping.aCuFutAumenColumn === 'SAL_BASE');
}

// ── Los avisos del lector se leen, no sólo se cuentan ────────────────────────
{
  assert('sin avisos no se dibuja nada', parserWarningsHtml(undefined) === '' && parserWarningsHtml([]) === '');
  const pocos = parserWarningsHtml(['La columna «SUELDO» está repetida', '<img src=x>']);
  assert('sale el texto de cada aviso, escapado',
    pocos.includes('La columna «SUELDO» está repetida') && pocos.includes('&lt;img') && !pocos.includes('<img') && !/ más</.test(pocos));
  const muchos = parserWarningsHtml(Array.from({ length: 8 }, (_, i) => `aviso ${i + 1}`));
  assert('si son muchos, los primeros 5 y cuántos faltan',
    muchos.includes('aviso 5<') && !muchos.includes('aviso 6') && muchos.includes('y 3 más'));
}

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail > 0) process.exit(1);
