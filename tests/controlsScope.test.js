// controlsScope.test.js — Segmentación de controles por cliente/sistema
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/controlsScope.test.js
//
// Ver specs/segmentacion-controles-por-cliente.md. Confirma que:
//   - Marval (MARVAL, meta4) ve los 10 controles de Meta4.
//   - Un cliente Meta4 nuevo no ve ninguno ("agrupadores" está `hidden`, ver
//     scope.js — pendiente hasta definir el archivo de Nómina Maestra estándar).
//   - Un cliente Axton ve Acreditaciones (D-021) + Acumuladores Ganancias.
//   - scope 'sistema' aplica por sourceSystem, no por cliente puntual.
//   - el override de admin (controlConfigs.status) gana por sobre el scope.

globalThis.document = { addEventListener: () => {} };

const { CONTROL_REGISTRY } = await import('./js/controls/registry.js');
const { controlAppliesToClient, filterControlsForClient, scopeMatchesClient, scopeLabel } =
  await import('./js/controls/scope.js');

let ok = 0, fail = 0;
function assert(desc, val) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc); fail++; }
}

// Los controles del paquete de Meta4 (`paquete: true`) son `sistema` meta4 y no
// se eligen en el wizard: tienen su propio bloque al final. Las aserciones de
// clasificación de abajo son sobre el resto del catálogo.
const deCualquierPaquete = Object.values(CONTROL_REGISTRY).filter(c => c.paquete);
const paqueteControls = deCualquierPaquete.filter(c => !c.scopeMeta.soloPaqueteAxton);
const allControls = Object.values(CONTROL_REGISTRY).filter(c => !c.paquete);
const marval  = { code: 'MARVAL',  sourceSystem: 'meta4', ccts: [], attributes: {} };
const nuevoM4 = { code: 'NUEVOM4', sourceSystem: 'meta4', ccts: [], attributes: {} };
const nuevoAx = { code: 'NUEVOAX', sourceSystem: 'axton', ccts: [], attributes: {} };

// ── Clasificación actual (decisión de Guillermo, 2026-07-31) ────────────────

// El 11º de Marval es el Neteo del asiento (specs/neteo-asiento-marval.md).
assert('Marval ve los 10 controles de Meta4 más el Neteo del asiento (no el de Axton, no agrupadores — está `hidden`)',
  filterControlsForClient(allControls, marval).map(c => c.id).join(',').includes('acreditaciones_reporte') === false
  && filterControlsForClient(allControls, marval).map(c => c.id).includes('neteo_asiento_marval')
  && filterControlsForClient(allControls, marval).length === 11);

assert('un cliente Meta4 nuevo no ve ningún control ("agrupadores" es el único general y está `hidden`)',
  filterControlsForClient(allControls, nuevoM4).map(c => c.id).join(',') === '');

// D-021: el reporte de Acreditaciones es el primer control con scope 'sistema'
// para Axton; acumuladores_ganancias es el segundo (ver
// specs/control-acumuladores-ganancias.md). "agrupadores" queda afuera por
// `hidden`, no por scope.
// D-070: el generador de importador de novedades es el tercero con scope
// 'sistema' para Axton (ver specs/familia-novedades-axton.md).
// D-070: y el cruce de Novedades vs Liquidación es el cuarto, el que cierra ese
// circuito contra la liquidación del período.
assert('un cliente Axton ve Acreditaciones + Acumuladores Ganancias + el generador de importador + Novedades vs Liquidación (no agrupadores, está `hidden`)',
  filterControlsForClient(allControls, nuevoAx).map(c => c.id).sort().join(',')
    === 'acreditaciones_reporte,acumuladores_ganancias,novedades_importador,novedades_liquidacion');

assert('los 10 controles de Marval son scope "cliente"',
  allControls
    .filter(c => !['agrupadores', 'acreditaciones_reporte', 'acumuladores_ganancias',
      'novedades_importador', 'novedades_liquidacion'].includes(c.id))
    .every(c => c.scope === 'cliente'));

assert('acreditaciones_reporte es scope "sistema" de Axton',
  CONTROL_REGISTRY.acreditaciones_reporte.scope === 'sistema'
  && CONTROL_REGISTRY.acreditaciones_reporte.scopeMeta.sourceSystems.join(',') === 'axton');

assert('acumuladores_ganancias es scope "sistema" de Axton',
  CONTROL_REGISTRY.acumuladores_ganancias.scope === 'sistema'
  && CONTROL_REGISTRY.acumuladores_ganancias.scopeMeta.sourceSystems.join(',') === 'axton');

assert('novedades_importador es scope "sistema" de Axton',
  CONTROL_REGISTRY.novedades_importador.scope === 'sistema'
  && CONTROL_REGISTRY.novedades_importador.scopeMeta.sourceSystems.join(',') === 'axton');

assert('agrupadores es scope "general"',
  CONTROL_REGISTRY.agrupadores.scope === 'general');

// ── scope 'sistema' (el mecanismo, más allá del control de Axton que ya lo usa) ──

const controlDeSistema = { id: 'x', scope: 'sistema', scopeMeta: { sourceSystems: ['meta4'] } };
assert('scope sistema: aplica a un cliente meta4', scopeMatchesClient(controlDeSistema, nuevoM4) === true);
assert('scope sistema: no aplica a un cliente axton', scopeMatchesClient(controlDeSistema, nuevoAx) === false);

// ── scope 'convenio' (mecanismo, idem) ──────────────────────────────────────

const controlDeConvenio = { id: 'y', scope: 'convenio', scopeMeta: { ccts: ['Comercio'] } };
const clienteComercio = { code: 'X', sourceSystem: 'meta4', ccts: ['Comercio', 'UOM'] };
const clienteOtroCct  = { code: 'Y', sourceSystem: 'meta4', ccts: ['UOM'] };
assert('scope convenio: aplica si el cliente tiene el CCT', scopeMatchesClient(controlDeConvenio, clienteComercio) === true);
assert('scope convenio: no aplica si no tiene el CCT', scopeMatchesClient(controlDeConvenio, clienteOtroCct) === false);

// ── El override de admin gana sobre el scope ────────────────────────────────

const brutos = CONTROL_REGISTRY.brutos; // scope 'cliente', sólo MARVAL

assert('sin override: Brutos no aplica a un cliente nuevo',
  controlAppliesToClient(brutos, nuevoM4, undefined) === false);

assert('forzado_activo: Brutos SÍ aplica a un cliente nuevo aunque el scope lo excluya',
  controlAppliesToClient(brutos, nuevoM4, { status: 'forzado_activo' }) === true);

assert('forzado_no_aplica: Agrupadores NO aplica a Marval aunque el scope lo incluya',
  controlAppliesToClient(CONTROL_REGISTRY.agrupadores, marval, { status: 'forzado_no_aplica' }) === false);

assert('no_aplica: excluye igual que forzado_no_aplica',
  controlAppliesToClient(CONTROL_REGISTRY.agrupadores, marval, { status: 'no_aplica' }) === false);

assert('status "activo" no altera la resolución por scope (Brutos sigue sin aplicar a un cliente nuevo)',
  controlAppliesToClient(brutos, nuevoM4, { status: 'activo' }) === false);

// ── scopeLabel (columna informativa de #/admin) ─────────────────────────────

assert('scopeLabel de un control general', scopeLabel(CONTROL_REGISTRY.agrupadores) === 'Todos los clientes');
assert('scopeLabel de un control de cliente incluye MARVAL', scopeLabel(brutos).includes('MARVAL'));

// ── Paquete de extracción de Meta4 (specs/importador-paquete-meta4.md) ─────
assert('los controles del paquete son 25 (los 16 de antes + 08, 10, 12, 12 de la planilla y 20, + 23 a 26) y todos sistema meta4',
  paqueteControls.length === 25
  && paqueteControls.every(c => c.scope === 'sistema' && c.scopeMeta.sourceSystems?.join(',') === 'meta4'));
assert('un cliente Meta4 nuevo ve los 25 del paquete',
  filterControlsForClient(paqueteControls, nuevoM4).length === 25);
assert('un cliente Axton no ve ninguno del paquete',
  filterControlsForClient(paqueteControls, nuevoAx).length === 0);
// Los que sólo existen con los reportes de Axton los ofrece la pantalla «Paquete de Axton», no el alcance.
const soloAxton = deCualquierPaquete.filter(c => c.scopeMeta.soloPaqueteAxton);
assert('los dos que recalculan Ganancias son los únicos que por ahora corren sólo con Axton, y no se le ofrecen a nadie fuera de esa pantalla',
  soloAxton.map(c => c.id).join() === 'm4p_ganancias_impuesto,m4p_ganancias_variaciones' && [nuevoM4, nuevoAx].every(c => filterControlsForClient(soloAxton, c).length === 0));
assert('su alcance se lee en castellano', scopeLabel(soloAxton[0]) === 'Sólo en el Paquete de Axton');
assert('ninguno del paquete pide archivos del Paso 2 ni el Tabulado',
  deCualquierPaquete.every(c => c.tabRequired === false && (c.additionalFiles || []).length === 0));

console.log(`\n${ok} ✓  ${fail} ✗`);
if (fail) process.exit(1);
