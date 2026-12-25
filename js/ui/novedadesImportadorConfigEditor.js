// novedadesImportadorConfigEditor.js — El panel del Paso 2 del generador de importador
//
// Tres decisiones del analista, imposibles de resolver desde el archivo:
//
//   1. **Qué concepto es cada columna que no trae código.** El rótulo en criollo
//      no identifica nada (D-039): hay 17 códigos con rótulo distinto entre dos
//      archivos del mismo cliente y del mismo mes. Así que acá el analista pone
//      el código, o marca la columna como "no va al importador". Si el cliente
//      tiene su catálogo de conceptos cargado en la app, el panel **sugiere** el
//      código que matchea el rótulo — la sugerencia se ve, se puede clickear y
//      no entra al importador hasta que se la confirma.
//   2. **La unidad organizativa del importador**, cuando la planilla no la trae
//      (Epiroc, Merz y Geopagos declaran Empresa y no UO).
//   3. **Qué hacer con cada concepto que sí trae código** (D-176). Hay planillas que ponen la plata sin signo pesos, que
//      llevan un cero en cada celda sin novedad o que traen conceptos que no van al importador. Con el importador ya armado
//      cargado, el panel lo propone; sin él, el analista lo marca a mano. Se guarda por cliente.
//
// El mapeo se guarda **por rótulo**, no por letra de columna: el juego de
// conceptos cambia mes a mes y se corre de columna (Epiroc pasó de 12 a 11 entre
// junio y julio). Una config por posición quedaría mal al mes siguiente sin que
// nada avise.
//
// Está acá y no en el módulo del control porque es pantalla y no cálculo, igual
// que los otros editores de config del Paso 2.

import {
  DEFAULT_NOVEDADES_CONFIG, normalizarRotulo, sugerirSegunArmado, columnasConDatos, conceptosQueParecenPlata, novedadesConCodigo,
} from '../controls/novedadesImportador.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { enumerar } from '../utils/conceptosExcluidos.js';

/**
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {object}   [opts.config]         valor guardado del cliente
 * @param {boolean}  [opts.openByDefault]
 * @param {function} [opts.onChange]       recibe la config nueva completa
 * @param {object}   [opts.meta]           parseMetadata de la planilla cargada
 * @param {object[]} [opts.catalogRows]    catálogo de conceptos del cliente, si lo cargó
 * @param {object[]} [opts.novRows]        lo leído de la planilla
 * @param {object[]} [opts.f2Rows]         lo leído del importador ya armado, si lo cargó
 * @param {object}   [opts.f2Meta]         y su parseMetadata
 * @param {string}   [opts.legajoKeyMode]  cómo compara legajos el cliente
 */
export function renderNovedadesImportadorConfigEditor(container, opts = {}) {
  const {
    config = DEFAULT_NOVEDADES_CONFIG(),
    openByDefault = false,
    onChange = () => {},
    meta = null,
    catalogRows = [],
    novRows = [],
    f2Rows = [],
    f2Meta = null,
    legajoKeyMode,
  } = opts;

  const current = { ...DEFAULT_NOVEDADES_CONFIG(), ...config };
  current.codigoPorRotulo  = { ...(current.codigoPorRotulo || {}) };
  current.rotulosExcluidos = [...(current.rotulosExcluidos || [])];
  current.tratamiento      = { ...(current.tratamiento || {}) };

  const editor = document.createElement('details');
  if (openByDefault) editor.open = true;
  editor.style.cssText = 'margin-top:var(--sp-3);padding:var(--sp-3) var(--sp-4);'
    + 'border:1px solid var(--color-border);border-radius:var(--radius-md);background:var(--color-surface);';

  const varias    = (meta?.planillas || []).length > 1;
  // La misma columna viene en las planillas de todas las unidades: se cuenta una vez.
  const conCodigo = varias ? [...new Set(meta.columnas.map(c => String(c.codigo)))] : meta?.columnas || [];

  editor.innerHTML = `
    <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--fw-semibold);color:var(--color-primary);list-style:none;">
      ▸ Conceptos y unidad organizativa del importador
    </summary>
    <div style="margin-top:var(--sp-3);display:flex;flex-wrap:wrap;gap:var(--sp-4);align-items:flex-start;">
      ${varias ? '' : `<label style="display:block;">
        <span class="form-label" style="font-size:var(--text-sm);">Nº de unidad organizativa</span>
        <input type="text" class="form-input form-input--sm" style="max-width:120px;"
               data-nov-uo-nro value="${esc(current.uoNro)}" autocomplete="off">
      </label>
      <label style="display:block;">
        <span class="form-label" style="font-size:var(--text-sm);">Nombre de la unidad organizativa</span>
        <input type="text" class="form-input form-input--sm" style="max-width:260px;"
               data-nov-uo-nombre value="${esc(current.uoNombre)}" autocomplete="off">
      </label>`}
      <p class="text-muted" style="font-size:var(--text-sm);max-width:46ch;margin:0;">
        ${esc(uoAyuda(meta))}
      </p>
    </div>
    <div data-nov-propuesta></div>
    <div data-nov-columnas style="margin-top:var(--sp-4);"></div>
    <div data-nov-conceptos style="margin-top:var(--sp-4);"></div>
  `;

  const columnasEl = editor.querySelector('[data-nov-columnas]');

  editor.querySelector('[data-nov-uo-nro]')?.addEventListener('input', (e) => {
    current.uoNro = String(e.target.value || '').trim();
    onChange(copia(current));
  });
  editor.querySelector('[data-nov-uo-nombre]')?.addEventListener('input', (e) => {
    current.uoNombre = String(e.target.value || '').trim();
    onChange(copia(current));
  });

  function pintarColumnas() {
    if (!meta) {
      columnasEl.innerHTML = `
        <p class="text-muted" style="font-size:var(--text-sm);margin:0;">
          Cargá la planilla de novedades y acá aparecen sus columnas: las que traen código entran
          derecho al importador, y las que no, para resolverlas.
        </p>`;
      return;
    }

    const sinCodigo = agruparPorRotulo(columnasConDatos(meta, current));
    columnasEl.innerHTML = `
      <p style="font-size:var(--text-sm);margin:0 0 var(--sp-2);">
        <strong>${conCodigo.length}</strong> ${varias ? 'concepto' : 'columna'}${conCodigo.length === 1 ? '' : 's'} ${conCodigo.length === 1 ? 'trae' : 'traen'} código y no
        ${conCodigo.length === 1 ? 'hace' : 'hacen'} falta resolver nada para que ${conCodigo.length === 1 ? 'entre' : 'entren'}: abajo decís cómo va cada concepto.
        ${sinCodigo.length === 0
          ? 'Ninguna columna con datos quedó sin código.'
          : `<strong>${sinCodigo.length}</strong> columna${sinCodigo.length === 1 ? '' : 's'} con datos cargados no ${sinCodigo.length === 1 ? 'trae' : 'traen'} código: sin resolverla${sinCodigo.length === 1 ? '' : 's'}, no entra${sinCodigo.length === 1 ? '' : 'n'}.`}
      </p>
      ${sinCodigo.length === 0 ? '' : `
        <div style="overflow-x:auto;margin-top:var(--sp-2);">
        <table class="data-table data-table--compact">
          <thead>
            <tr>
              <th>Columna</th><th>Rótulo en la planilla</th><th style="text-align:right;">Celdas</th>
              <th>Código de concepto</th><th>No va al importador</th>
            </tr>
          </thead>
          <tbody>
            ${sinCodigo.map(c => renderFila(c, current, catalogRows)).join('')}
          </tbody>
        </table>
        </div>
        <p class="text-muted" style="font-size:var(--text-sm);margin:var(--sp-2) 0 0;">
          El rótulo en criollo no alcanza para decidir el concepto: dos archivos del mismo cliente
          y del mismo mes le ponen nombres distintos al mismo código. Por eso el código lo confirmás
          vos, aunque el catálogo lo sugiera. Lo que quede sin resolver sale listado en el resultado
          como «quedó afuera», con el motivo.
        </p>
      `}
    `;

    for (const input of columnasEl.querySelectorAll('[data-nov-codigo]')) {
      input.addEventListener('input', (e) => {
        const clave = e.target.dataset.novCodigo;
        const cod   = String(e.target.value || '').trim();
        if (cod) current.codigoPorRotulo[clave] = cod;
        else     delete current.codigoPorRotulo[clave];
        guardar();
        pintarConceptos();
        pintarPropuesta();
      });
    }
    for (const chk of columnasEl.querySelectorAll('[data-nov-excluir]')) {
      chk.addEventListener('change', (e) => {
        const clave = e.target.dataset.novExcluir;
        const set   = new Set(current.rotulosExcluidos.map(normalizarRotulo));
        if (e.target.checked) set.add(clave); else set.delete(clave);
        current.rotulosExcluidos = [...set];
        guardar();
        pintarTodo();
      });
    }
    for (const btn of columnasEl.querySelectorAll('[data-nov-sugerido]')) {
      btn.addEventListener('click', (e) => {
        const clave = e.target.dataset.novSugerido;
        const cod   = e.target.dataset.novCod;
        current.codigoPorRotulo[clave] = cod;
        guardar();
        pintarTodo();
      });
    }
  }

  // ── Qué hacer con cada concepto ─────────────────────────────────────────────
  const conceptosEl = editor.querySelector('[data-nov-conceptos]');
  const propuestaEl = editor.querySelector('[data-nov-propuesta]');
  const guardar = () => onChange(copia(current));

  const rotulos = new Map();
  for (const c of (meta?.columnas || [])) if (!rotulos.has(String(c.codigo))) rotulos.set(String(c.codigo), c.rotulo || '');
  // Sin las aclaraciones del rótulo («(Informar Cantidad)»): en una lista larga no dejan leer cuál es cuál.
  const nombre = (cod) => {
    const r = (rotulos.get(cod) || '').split('(')[0].trim();
    return r && r !== cod ? `${cod} (${r})` : cod;
  };

  /**
   * Los que traen algo este mes, con código en la planilla o resueltos arriba, y los que ya se marcaron: lo guardado se
   * tiene que poder ver y cambiar aunque este mes no venga. Un concepto en cero no pide ninguna decisión.
   */
  function conceptosParaDecidir(celdas) {
    const lista = new Map();
    const de = (cod, rotulo) => lista.get(cod) || lista.set(cod, { codigo: cod, rotulo, celdas: 0 }).get(cod);
    for (const cod of rotulos.keys()) de(cod, rotulos.get(cod));
    for (const r of celdas) if (r.cantidad || r.importe) de(r.codigo, r.rotulo || '').celdas++;
    for (const n of (meta?.noParseables || [])) if (n.codigo) de(String(n.codigo), '').celdas++;
    for (const cod of Object.keys(current.tratamiento)) de(cod, '');
    return [...lista.values()].filter(c => c.celdas > 0 || current.tratamiento[c.codigo]);
  }

  function pintarConceptos() {
    if (!meta) { conceptosEl.innerHTML = ''; return; }
    const celdas = novedadesConCodigo(novRows, meta, current);
    const lista  = conceptosParaDecidir(celdas);
    if (!lista.length) { conceptosEl.innerHTML = ''; return; }
    const plata = new Set(conceptosQueParecenPlata(celdas, current.tratamiento).map(c => c.codigo));
    conceptosEl.innerHTML = `
      <p style="font-size:var(--text-sm);margin:0 0 var(--sp-2);">
        <strong>Qué hacer con cada concepto.</strong> Una celda con un número solo viaja como cantidad. Si es plata, marcá «Importe».
        ${plata.size ? `<strong>${plata.size}</strong> ${plata.size === 1 ? 'parece' : 'parecen'} plata y todavía no ${plata.size === 1 ? 'lo' : 'los'} marcaste.` : ''}
      </p>
      <label style="display:flex;gap:var(--sp-2);align-items:center;font-size:var(--text-sm);margin-bottom:var(--sp-2);">
        <input type="checkbox" data-nov-ceros ${current.cerosNoVan ? 'checked' : ''}>
        En esta planilla un cero no es una novedad: no va al importador
      </label>
      <div style="overflow-x:auto;">
        <table class="data-table data-table--compact">
          <thead><tr><th>Código</th><th>Concepto en la planilla</th><th style="text-align:right;">Celdas</th><th>Qué hacer</th></tr></thead>
          <tbody>${lista.map(c => `
            <tr>
              <td>${esc(c.codigo)}</td>
              <td>${c.rotulo ? esc(c.rotulo) : `<span class="text-muted">${c.celdas ? '(sin rótulo)' : 'este mes no vino'}</span>`}</td>
              <td style="text-align:right;">${c.celdas}</td>
              <td>
                <select class="form-input form-input--sm" style="min-width:190px;" data-nov-trato="${esc(c.codigo)}" aria-label="Qué hacer con ${esc(c.codigo)}">
                  ${TRATOS.map(([v, texto]) => `<option value="${v}" ${(current.tratamiento[c.codigo] || '') === v ? 'selected' : ''}>${texto}</option>`).join('')}
                </select>
                ${plata.has(c.codigo) ? '<span class="badge badge--warning">parece plata</span>' : ''}
              </td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;

    conceptosEl.querySelector('[data-nov-ceros]').addEventListener('change', (e) => {
      current.cerosNoVan = e.target.checked;
      guardar();
      pintarColumnas();
      pintarPropuesta();
    });
    for (const sel of conceptosEl.querySelectorAll('[data-nov-trato]')) {
      sel.addEventListener('change', (e) => {
        const cod = e.target.dataset.novTrato;
        if (e.target.value) current.tratamiento[cod] = e.target.value;
        else                delete current.tratamiento[cod];
        guardar();
        pintarConceptos();
        pintarPropuesta();
      });
    }
  }

  // Lo que ya contestó el analista no se vuelve a proponer, aunque el armado diga otra cosa.
  let contestada = false;
  const destildados = new Set();   // sobreviven a que la propuesta se redibuje porque algo cambió abajo
  const pendiente = () => {
    const sugerido = contestada ? null
      : sugerirSegunArmado(novRows, meta, f2Rows, makeLegajoKey(legajoKeyMode), { f2Meta, config: current });
    if (!sugerido) return null;
    const libre = cod => !current.tratamiento[cod];
    const p = {
      importe: sugerido.importe.filter(libre),
      noVa:    sugerido.noVa.filter(libre),
      codigos: sugerido.codigos,
      cerosNoVan: sugerido.cerosNoVan && !current.cerosNoVan,
    };
    return p.importe.length || p.noVa.length || p.codigos.length || p.cerosNoVan ? p : null;
  };

  function pintarPropuesta() {
    const p = pendiente();
    if (!p) { propuestaEl.innerHTML = ''; return; }
    // Cada renglón se puede destildar: aceptar que tres conceptos son plata no obliga a sacar los que no van.
    const renglones = [
      ...(p.importe.length ? [{
        clave: 'importe',
        texto: `${p.importe.length === 1 ? 'Es plata' : 'Son plata'}, aunque en la planilla ${p.importe.length === 1 ? 'viene' : 'vienen'} sin signo pesos: ${enumerar(p.importe.map(nombre))}.`,
        aplicar: () => { for (const cod of p.importe) current.tratamiento[cod] = 'importe'; },
      }] : []),
      ...p.codigos.map(c => ({
        clave: `codigo|${normalizarRotulo(c.rotulo)}`,
        texto: `La columna «${c.rotulo}» es el concepto ${nombre(c.codigo)}${c.importe ? ', y es plata' : ''}.`,
        aplicar: () => {
          current.codigoPorRotulo[normalizarRotulo(c.rotulo)] = c.codigo;
          if (c.importe && !current.tratamiento[c.codigo]) current.tratamiento[c.codigo] = 'importe';
        },
      })),
      ...(p.cerosNoVan ? [{ clave: 'ceros', texto: 'Los ceros de la planilla no van.', aplicar: () => { current.cerosNoVan = true; } }] : []),
      ...(p.noVa.length ? [{
        clave: 'noVa',
        texto: `No ${p.noVa.length === 1 ? 'va' : 'van'}: ${enumerar(p.noVa.map(nombre))}. Fijate que no sea un olvido.`,
        aplicar: () => { for (const cod of p.noVa) current.tratamiento[cod] = 'no_va'; },
      }] : []),
    ];
    propuestaEl.innerHTML = `
      <div class="alert alert--info" style="margin-top:var(--sp-3);display:block;">
        <strong>Según el importador ya armado:</strong>
        <div style="margin:var(--sp-2) 0;">
          ${renglones.map((r, i) => `
            <label style="display:flex;gap:var(--sp-2);align-items:flex-start;margin-top:var(--sp-1);">
              <input type="checkbox" data-nov-renglon="${i}" ${destildados.has(r.clave) ? '' : 'checked'} style="margin-top:4px;flex:none;">
              <span>${esc(r.texto)}</span>
            </label>`).join('')}
        </div>
        <button type="button" class="btn btn--primary btn--sm" data-nov-aplicar>Usar esto</button>
        <button type="button" class="btn btn--ghost btn--sm" data-nov-descartar>Ahora no</button>
        <span class="text-muted" style="font-size:var(--text-sm);margin-left:var(--sp-2);">Queda para los próximos meses. Lo podés cambiar abajo.</span>
      </div>`;
    for (const chk of propuestaEl.querySelectorAll('[data-nov-renglon]')) {
      chk.addEventListener('change', () => {
        const { clave } = renglones[Number(chk.dataset.novRenglon)];
        if (chk.checked) destildados.delete(clave); else destildados.add(clave);
      });
    }
    propuestaEl.querySelector('[data-nov-aplicar]').addEventListener('click', () => {
      for (const chk of propuestaEl.querySelectorAll('[data-nov-renglon]')) {
        if (chk.checked) renglones[Number(chk.dataset.novRenglon)].aplicar();
      }
      contestada = true;
      guardar();
      pintarTodo();
    });
    propuestaEl.querySelector('[data-nov-descartar]').addEventListener('click', () => {
      contestada = true;
      pintarPropuesta();
    });
  }

  function pintarTodo() { pintarPropuesta(); pintarColumnas(); pintarConceptos(); }

  pintarTodo();
  // Con una propuesta sin contestar se abre solo: es lo que hace que el archivo salga bien.
  if (pendiente()) editor.open = true;
  container.appendChild(editor);
}

const TRATOS = [['', 'Como está escrito'], ['importe', 'Importe'], ['cantidad', 'Cantidad'], ['no_va', 'No va al importador']];

function renderFila(c, current, catalogRows) {
  const clave     = normalizarRotulo(c.rotulo);
  const excluida  = current.rotulosExcluidos.map(normalizarRotulo).includes(clave);
  const asignado  = current.codigoPorRotulo[clave] || '';
  const sugerido  = asignado ? null : sugerirCodigo(c.rotulo, catalogRows);

  return `
    <tr${excluida ? ' style="opacity:.55;"' : ''}>
      <td>${c.lugares.map(esc).join('<br>')}</td>
      <td>${esc(c.rotulo || '(sin rótulo)')}</td>
      <td style="text-align:right;">${c.celdasCargadas}</td>
      <td>
        <input type="text" class="form-input form-input--sm" style="max-width:110px;"
               data-nov-codigo="${esc(clave)}" value="${esc(asignado)}" autocomplete="off"
               ${excluida ? 'disabled' : ''}>
        ${sugerido && !excluida ? `
          <button type="button" class="btn btn--ghost btn--sm" style="margin-left:var(--sp-2);"
                  data-nov-sugerido="${esc(clave)}" data-nov-cod="${esc(sugerido.codigo)}"
                  title="Del catálogo de conceptos del cliente: ${esc(sugerido.descripcion)}">
            ¿${esc(sugerido.codigo)}?
          </button>` : ''}
      </td>
      <td>
        <input type="checkbox" data-nov-excluir="${esc(clave)}" ${excluida ? 'checked' : ''}>
      </td>
    </tr>
  `;
}

/** El código se guarda por rótulo: la misma columna de varias planillas se resuelve una sola vez. */
function agruparPorRotulo(columnas) {
  const grupos = new Map();
  for (const c of columnas) {
    // Sin rótulo no hay por qué juntarlas: cada una es una columna distinta.
    const clave = normalizarRotulo(c.rotulo) || `${c.planilla ?? 0}|${c.letra}`;
    const g = grupos.get(clave) || { ...c, celdasCargadas: 0, lugares: [] };
    g.celdasCargadas += c.celdasCargadas;
    g.lugares.push(c.archivo ? `${c.letra} de ${c.archivo}` : c.letra);
    grupos.set(clave, g);
  }
  return [...grupos.values()];
}

/**
 * Sugerencia del catálogo de conceptos del cliente: el código cuyo nombre (o
 * alguno de sus alias) coincide con el rótulo de la columna. Es una SUGERENCIA
 * y nada más — el código entra al importador recién cuando el analista lo
 * confirma (D-039). Match exacto sobre el rótulo normalizado: uno parcial
 * ("COCHERA" agarra `4899-COCHERA_IG` y `8805-DTO_COCHERA`) propone el concepto
 * equivocado con la misma cara de acierto.
 */
export function sugerirCodigo(rotulo, catalogRows = []) {
  const clave = normalizarRotulo(rotulo);
  if (!clave) return null;
  for (const r of catalogRows) {
    const nombres = [r.descripcion, ...(r.alias || [])].map(normalizarRotulo);
    if (nombres.includes(clave)) return { codigo: r.codigo, descripcion: r.descripcion };
  }
  return null;
}

function uoAyuda(meta) {
  if (meta?.planillas?.length > 1) {
    const sin = meta.planillas.filter(p => !p.meta.unidadOrganizativa).map(p => p.archivo);
    return `Cargaste ${meta.planillas.length} planillas: sale un importador por cada una, con la unidad organizativa que `
      + 'trae. Si la planilla no trae el número de la unidad, se toma del importador ya armado que lleve el mismo nombre.'
      + (sin.length ? ` No la trae${sin.length === 1 ? '' : 'n'}: ${sin.join(', ')}. Para escribirla a mano, corré esa planilla sola.` : '');
  }
  if (meta?.unidadOrganizativa) {
    const { numero, nombre } = meta.unidadOrganizativa;
    return `La planilla declara «${[numero, nombre].filter(Boolean).join(' — ')}». `
      + 'Dejalo vacío para usar ésa, o escribila acá para pisarla.';
  }
  if (meta?.empresa) {
    return `La planilla declara la empresa «${meta.empresa}» y no una unidad organizativa. `
      + 'Si el importador tiene que llevar UO, cargala acá.';
  }
  return 'La planilla no declara unidad organizativa. Si no la cargás acá, el importador sale sin ella '
    + 'y el resultado lo avisa.';
}

/** Copia nueva: el wizard guarda lo que le llega y el editor sigue mutando lo suyo. */
function copia(cfg) {
  return {
    ...cfg,
    codigoPorRotulo:  { ...cfg.codigoPorRotulo },
    rotulosExcluidos: [...cfg.rotulosExcluidos],
    tratamiento:      { ...cfg.tratamiento },
  };
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
