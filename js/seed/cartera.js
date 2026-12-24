// cartera.js — Qué le falta a cada cliente y qué cambió desde la última configuración publicada (D-162)
//
// Dos preguntas del modo admin que antes pedían recorrer cliente por cliente. Módulo puro: recibe lo guardado y no toca la
// base ni la pantalla.

import { CONTROL_REGISTRY } from '../controls/registry.js';
import { controlAppliesToClient } from '../controls/scope.js';
import { PARAMETROS_CONFIG_ID, PARAMS_SOLO_LOCALES } from '../controls/meta4Parametros.js';
import { fieldsFor } from '../ui/fileTypes.js';
import { atributosDelSeed, CONFIG_VACIA, claveConfig, mismoValor, tieneAjustes } from './fusionSeed.js';

const conContenido = (cfg) => !!cfg && Object.keys(cfg.params || {}).length > 0;

/**
 * Cómo está configurado un cliente.
 *
 * Que un panel no se haya guardado nunca no es un error: el control corre con los valores de fábrica. Se nombra igual, porque
 * los códigos de fábrica son de la liquidación que había a mano cuando se armó el control y hay que mirarlos una vez.
 *
 * @param {object} client
 * @param {{ configs?: object[], perfiles?: {fileType:string}[] }} guardado  lo de ese cliente en este navegador
 * @returns {{ controles:number, paneles:{total:number, propios:number, deFabrica:string[]},
 *   archivos:{total:number, listos:number, faltan:string[]}, datos:string[] }}
 *   `deFabrica` son claves de `controlConfigs`; `faltan`, tipos de archivo; `datos`, lo que falta en la ficha.
 */
export function estadoDelCliente(client, { configs = [], perfiles = [] } = {}) {
  const porControl = new Map(configs.map(c => [c.controlId, c]));
  const suyos = Object.values(CONTROL_REGISTRY).filter(c => controlAppliesToClient(c, client, porControl.get(c.id)));

  const paneles = new Set(), archivos = new Set();
  for (const c of suyos) {
    // `readOnly` lo edita otro control; `perRun` es un dato de cada corrida y no se guarda.
    for (const k of c.config || []) if (!k.readOnly && !k.perRun) paneles.add(k.key);
    if (c.tabRequired) archivos.add('tab_control');
    for (const f of c.additionalFiles || []) if (!f.optional) archivos.add(f.fileType);
  }
  if (suyos.some(c => c.paquete)) paneles.add(PARAMETROS_CONFIG_ID);

  const conPerfil = new Set(perfiles.map(p => p.fileType));
  const conColumnas = [...archivos].filter(t => fieldsFor(t).length);
  const deFabrica = [...paneles].filter(k => !conContenido(porControl.get(k)));
  const faltan = conColumnas.filter(t => !conPerfil.has(t));
  return {
    controles: suyos.length,
    paneles: { total: paneles.size, propios: paneles.size - deFabrica.length, deFabrica },
    archivos: { total: conColumnas.length, listos: conColumnas.length - faltan.length, faltan },
    datos: [!client.team && 'equipo', !client.consultant && 'consultor', client.pays == null && 'dotación'].filter(Boolean),
  };
}

/**
 * Lo que se publicaría y el equipo todavía no tiene.
 *
 * @param {object} seed  lo que saldría en el archivo (`buildSeedExport`)
 * @param {object|undefined} base  la última configuración publicada que aplicó este navegador (`seedBase`)
 * @returns {null | { nuevos:string[], clientes:{code:string, campos:string[]}[], ausentes:string[],
 *   configs:{clientCode:string, controlId:string, nueva:boolean, sacada:boolean, claves:string[]}[], total:number }}
 *   `null` si no hay base: no se puede decir qué cambió.
 */
export function cambiosSinPublicar(seed, base) {
  if (!base) return null;
  const nuevos = [], clientes = [], configs = [];
  for (const c of seed.clients) {
    const publicado = base.clients?.[c.code];
    if (!publicado) { nuevos.push(c.code); continue; }
    const hoy = datosDe(c), antes = datosDe(publicado);
    const campos = Object.keys(hoy).filter(k => !mismoValor(hoy[k], antes[k]));
    if (c.name !== publicado.name) campos.unshift('name');
    if (campos.length) clientes.push({ code: c.code, campos });
  }
  const van = new Set(seed.clients.map(c => c.code));
  const deHoy = new Map(seed.controlConfigs.map(c => [claveConfig(c), c]));
  const publicadas = Object.entries(base.controlConfigs || {}).filter(([clave]) => van.has(clave.split('|')[0]));
  for (const [clave, cfg] of deHoy) {
    const antes = base.controlConfigs?.[clave];
    // Guardar la tabla de controles del admin deja una fila por control, casi todas sin nada adentro.
    if (!tieneAjustes(cfg.controlId, sinEfecto(cfg), sinEfecto(antes))) continue;
    configs.push({ clientCode: cfg.clientCode, controlId: cfg.controlId, nueva: !conContenido(antes) && !antes, sacada: false,
      claves: cfg.controlId === PARAMETROS_CONFIG_ID ? parametrosDistintos(cfg.params, antes?.params) : [] });
  }
  for (const [clave, antes] of publicadas) {
    if (deHoy.has(clave) || !tieneAjustes(clave.split('|')[1], CONFIG_VACIA, sinEfecto(antes))) continue;
    const [clientCode, controlId] = clave.split('|');
    configs.push({ clientCode, controlId, nueva: false, sacada: true, claves: [] });
  }
  // Un cliente oculto no viaja en el archivo, y no llevarlo no se lo saca a nadie: se avisa y no cuenta como cambio.
  const ausentes = Object.keys(base.clients || {}).filter(c => !van.has(c));
  return { nuevos, clientes, configs, ausentes, total: nuevos.length + clientes.length + configs.length };
}

// Guardar la ficha deja los atributos destildados como `false`: es lo mismo que no tenerlos.
function datosDe(c) {
  const d = atributosDelSeed(c);
  return { ...d, attributes: Object.fromEntries(Object.entries(d.attributes).filter(([, v]) => v !== false)) };
}

// «Activo» y «Sin configurar» son lo mismo para la app: los dos dejan que decida el alcance del control.
function sinEfecto(cfg) {
  if (!cfg) return CONFIG_VACIA;
  return { ...cfg, status: cfg.status === 'sin_configurar' ? 'activo' : cfg.status };
}

function parametrosDistintos(hoy = {}, antes = {}) {
  const capas = (p) => [p.cliente || {}, ...Object.values(p.empresas || {})];
  const nombres = new Set([...capas(hoy), ...capas(antes)].flatMap(c => Object.keys(c)));
  const valor = (p, n) => [p.cliente?.[n], Object.fromEntries(Object.entries(p.empresas || {}).filter(([, c]) => n in (c || {})).map(([e, c]) => [e, c[n]]))];
  return [...nombres].filter(n => !PARAMS_SOLO_LOCALES.has(n) && !mismoValor(valor(hoy, n), valor(antes, n)));
}
