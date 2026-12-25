// cartera.test.js — Qué le falta a cada cliente y qué cambió sin publicar (D-162)
// Correr desde la raíz del proyecto:
//   node --input-type=module < tests/cartera.test.js
// Datos 100% inventados.

globalThis.document = { addEventListener: () => {} };

const { estadoDelCliente, cambiosSinPublicar } = await import('./js/seed/cartera.js');
const { baseDelSeed } = await import('./js/seed/fusionSeed.js');

let ok = 0, fail = 0;
function assert(desc, val, detalle) {
  if (val) { console.log('✓', desc); ok++; }
  else      { console.error('✗', desc, detalle !== undefined ? `\n    ${JSON.stringify(detalle)}` : ''); fail++; }
}

{
  const axton = { code: 'BANFIELD', sourceSystem: 'axton', team: 'A', consultant: 'Erviti', pays: 0 };
  const e = estadoDelCliente(axton, { configs: [{ controlId: 'acumuladores_config', status: 'activo', params: { regimen: 'RG4003' } }, { controlId: 'acreditaciones_config', status: 'activo', params: {} }] });
  assert('un panel guardado con algo adentro es propio; vacío, de fábrica', e.paneles.propios === 1 && e.paneles.deFabrica.includes('acreditaciones_config'), e.paneles);
  assert('una dotación en 0 es un dato, no un faltante', !e.datos.length, e.datos);
  assert('sin archivos con columnas para elegir, no hay nada que confirmar', e.archivos.total === 0, e.archivos);
  const sin = estadoDelCliente({ code: 'X', sourceSystem: 'axton' }, { configs: [{ controlId: 'acumuladores_ganancias', status: 'no_aplica', params: {} }] });
  assert('nombra los datos que faltan en la ficha', sin.datos.join() === 'equipo,consultor,dotación', sin.datos);
  assert('un control que no aplica no pide su panel', !sin.paneles.deFabrica.includes('acumuladores_config'), sin.paneles);
}
{
  const e = estadoDelCliente({ code: 'MARVAL', sourceSystem: 'meta4' }, { perfiles: [{ fileType: 'tab_control' }, { fileType: 'brutos_file' }] });
  assert('cuenta los archivos con columnas ya confirmadas', e.archivos.listos === 2 && e.archivos.faltan.includes('nr_file') && !e.archivos.faltan.includes('brutos_file'), e.archivos);
  assert('un archivo opcional no se cuenta como faltante', !e.archivos.faltan.includes('tab_otra_empresa_file'), e.archivos.faltan);
  assert('los parámetros del paquete cuentan como un panel', e.paneles.deFabrica.includes('m4p_parametros'));
}

const cli = (code, extra = {}) => ({ code, name: code, team: 'A', consultant: 'Erviti', sourceSystem: 'meta4', ...extra });
const cfg = (clientCode, controlId, params, status = 'activo') => ({ clientCode, controlId, status, overrideReason: null, params });
const publicado = { configVersion: 3, clients: [cli('A'), cli('B'), cli('C')], controlConfigs: [cfg('A', 'rva_config', { x: 1 }), cfg('B', 'm4p_parametros', { cliente: { art_id: 1 }, empresas: {}, motivos: {} }), cfg('C', 'rva_config', { x: 1 })] };
const base = baseDelSeed(publicado);
{
  // El export completa los datos que el archivo publicado no traía: eso no es un cambio.
  const reordenado = { clients: [cli('A', { ccts: ['APM', 'Sanidad'] })], controlConfigs: [] };
  assert('los mismos convenios en otro orden no son un cambio', !cambiosSinPublicar(reordenado, baseDelSeed({ configVersion: 3, clients: [cli('A', { ccts: ['Sanidad', 'APM'] })], controlConfigs: [] })).total);
  const igual = { clients: [cli('A', { legajoKeyMode: undefined, diffTolerance: 0.01, attributes: { holding: false }, ccts: [], active: true }), cli('B'), cli('C')], controlConfigs: publicado.controlConfigs };
  assert('sin tocar nada, no hay cambios', cambiosSinPublicar(igual, base).total === 0, cambiosSinPublicar(igual, base));
  assert('sin base no se inventa', cambiosSinPublicar(igual, undefined) === null);
  const c = cambiosSinPublicar({
    clients: [cli('A', { diffTolerance: 100, name: 'Banfield' }), cli('B'), cli('NUEVO')],
    controlConfigs: [cfg('A', 'rva_config', { x: 2 }), cfg('A', 'brutos', {}, 'sin_configurar'), cfg('A', 'nr', {}, 'forzado_no_aplica'),
      cfg('B', 'm4p_parametros', { cliente: { art_id: 2 }, empresas: { 1: { tope: 5 } }, motivos: {} })],
  }, base);
  assert('nombra los nuevos y los datos que cambiaron', c.nuevos.join() === 'NUEVO' && c.clientes[0].code === 'A' && c.clientes[0].campos.join() === 'name,diffTolerance', c);
  assert('una fila sin nada adentro no es un cambio; forzar un control sí', !c.configs.some(x => x.controlId === 'brutos') && c.configs.find(x => x.controlId === 'nr')?.nueva, c.configs);
  assert('distingue cambiada de nueva', c.configs.find(x => x.controlId === 'rva_config')?.nueva === false);
  assert('en los parámetros del paquete dice cuáles', c.configs.find(x => x.clientCode === 'B')?.claves.sort().join() === 'art_id,tope', c.configs);
  assert('un cliente oculto se avisa y su configuración no figura como sacada', c.ausentes.join() === 'C' && !c.configs.some(x => x.clientCode === 'C'), c);
  const sacada = cambiosSinPublicar({ clients: publicado.clients, controlConfigs: publicado.controlConfigs.slice(1) }, base);
  assert('sacar una configuración es un cambio', sacada.total === 1 && sacada.configs[0].sacada, sacada);
}

console.log(`\n${ok} ✓ · ${fail} ✗`);
if (fail) process.exit(1);
