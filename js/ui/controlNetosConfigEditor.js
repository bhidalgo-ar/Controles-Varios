// controlNetosConfigEditor.js — El panel del Paso 2 del Control de Netos
//
// Está acá y no en el módulo del control porque es pantalla y no cálculo (mismo
// lugar que `rendVsAsientoConfigEditor.js` y los otros editores de config).
//
// Tres decisiones del mes, en orden de cuánto mueven el resultado:
//
//   1. **El acuerdo no remunerativo.** Lo que cobran todos por paritaria. No
//      tiene semilla: cambia todos los meses, y si se asumiera cero el neto
//      teórico saldría bajo para toda la nómina sin que nada avise. Sin este
//      dato el control no corre — es el único campo que bloquea.
//
//   2. **El tope de la base imponible.** Willy pidió que se muestre siempre y
//      que se pueda cambiar y volver a ejecutar (2026-08-19). El panel propone el
//      tope que el propio archivo delata —al empleado que lo superó le
//      retuvieron sobre una base menor que sus haberes— pero no lo aplica solo:
//      el número oficial lo pone el analista.
//
//   3. **Las alícuotas de retención.** Son el RESPALDO: el control usa las que
//      el Tabulado declara para cada empleado (Willy, 2026-08-20), y estas
//      valen sólo para el archivo que no traiga esas columnas. Se muestran
//      igual porque son exactamente lo que el control existe para detectar: una
//      alícuota mal puesta llega a un bruto y a un neto equivocados sin que
//      nadie lo vea.
//
//   4. **El convenio del acuerdo.** Los adicionales y el descuento sindical son
//      del convenio que firmó la paritaria: al de fuera de convenio se lo sigue
//      controlando, pero con su sueldo y sus propios aportes.
//
//   5. **Los jubilados que siguen trabajando.** El Tabulado no trae ninguna
//      columna que lo diga, así que el panel muestra la SOSPECHA —los legajos a
//      los que les retuvieron sólo jubilación teniendo las cuatro alícuotas
//      declaradas— y el analista la confirma con un tilde. Hasta que la tilde,
//      el control les calcula los cuatro aportes y salen con diferencia: la
//      alternativa era que el control se corrigiera solo mirando lo que la
//      liquidación hizo, y ahí deja de ser un control (Willy, 2026-08-20).
//
//   6. **Los conceptos que el control no contempla.** Todos los meses puede
//      aparecer un código nuevo, y su importe queda como diferencia en todos los
//      que lo cobran. El panel los lista y el analista dice cómo se trata cada
//      uno; el control no lo propone, porque el Tabulado no dice si aporta.

import { DEFAULT_NETOS_CONFIG, TRATAMIENTOS, codigosDe, conceptosSinContemplar,
         detectarPerfilJubilado } from '../controls/controlNetos.js';
import { makeLegajoKey } from '../utils/legajo.js';
import { toNum } from '../utils/currency.js';

const TASA_LABELS = {
  jubilacion:       'Jubilación',
  ley19032:         'Ley 19.032',
  obraSocial:       'Obra social',
  anssal:           'ANSSAL',
  sindicato:        'Sindicato',
  faecys:           'FAECYS',
  obraSocialNoRemu: 'Obra social sobre lo no remunerativo',
  // La retención del afiliado no se edita acá: su alícuota la declara el
  // Tabulado por empleado (678-AFILIADO_PORC), que es además el único lugar
  // donde dice quién está afiliado.
};

/**
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {object}   [opts.config]         valor guardado del cliente
 * @param {boolean}  [opts.openByDefault]
 * @param {function} [opts.onChange]       recibe la config nueva completa
 * @param {object[]} [opts.tabRows]        filas del Tabulado, para sugerir el tope
 * @param {object[]} [opts.tab2Rows]       filas del Tabulado de la segunda empresa, si se cargó
 * @param {object[]} [opts.tab3Rows]       filas del Tabulado de la tercera empresa, si se cargó
 * @param {string}   [opts.legajoColumn]   columna de legajo del Tabulado, para detectar jubilados
 * @param {string}   [opts.legajoColumn2]  la de la segunda empresa: cada archivo puede llamarla distinto
 * @param {string}   [opts.legajoColumn3]  la de la tercera
 * @param {string}   [opts.legajoKeyMode]  cómo se comparan dos legajos en este cliente (D-038)
 */
export function renderControlNetosConfigEditor(container, opts = {}) {
  const {
    config = {},
    openByDefault = false,
    onChange = () => {},
    tabRows = [],
    tab2Rows = [],
    tab3Rows = [],
    legajoColumn = '',
    legajoColumn2 = '',
    legajoColumn3 = '',
    legajoKeyMode,
  } = opts;

  const base = DEFAULT_NETOS_CONFIG();
  const current = {
    ...base,
    ...config,
    tasas:         { ...base.tasas,         ...(config.tasas         || {}) },
    codigos:       { ...base.codigos,       ...(config.codigos       || {}) },
    empresaLabels: { ...base.empresaLabels, ...(config.empresaLabels || {}) },
    jubilados:     { ...base.jubilados,     ...(config.jubilados     || {}) },
    conceptosAsignados: { ...(config.conceptosAsignados || {}) },
  };

  const empresaSlots = [
    { key: 'tab',  label: 'Tabulado principal',  rows: tabRows,  legajoColumn },
    { key: 'tab2', label: 'Segunda empresa',     rows: tab2Rows, legajoColumn: legajoColumn2 || legajoColumn },
    { key: 'tab3', label: 'Tercera empresa',     rows: tab3Rows, legajoColumn: legajoColumn3 || legajoColumn },
  ].filter(s => s.rows.length > 0);

  let sugerido = sugerirTope(tabRows, current);

  // Los legajos con perfil de jubilado, por casillero. Se detectan con la misma
  // función que usa el control, así el analista tilda exactamente la lista que
  // el control después va a mirar.
  const keyFn = makeLegajoKey(legajoKeyMode);
  const sospechas = empresaSlots.map(s => ({
    ...s,
    legajos: detectarPerfilJubilado(s.rows, { legajoColumn: s.legajoColumn, keyFn, config: current }),
  })).filter(s => s.legajos.length > 0);
  const totalSospechas = sospechas.reduce((a, s) => a + s.legajos.length, 0);

  // Los que ya se asignaron siguen en la lista mientras el archivo los traiga: es donde se cambian.
  const conceptos = conceptosSinContemplar(
    empresaSlots.map(s => ({ label: s.label, rows: s.rows, legajoCol: s.legajoColumn })), { keyFn, config: current });
  const sinAsignar = conceptos.some(x => !x.tratamiento && !x.dudoso);

  const editor = document.createElement('details');
  if (openByDefault || current.noRemuAcuerdo === null || sinAsignar) editor.open = true;
  editor.style.cssText = 'margin-top:var(--sp-3);padding:var(--sp-3) var(--sp-4);'
    + 'border:1px solid var(--color-border);border-radius:var(--radius-md);background:var(--color-surface);';

  editor.innerHTML = `
    <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--fw-semibold);color:var(--color-primary);list-style:none;">
      ▸ Datos del mes y alícuotas de retención
    </summary>

    <div style="margin-top:var(--sp-3);display:flex;flex-wrap:wrap;gap:var(--sp-4);align-items:flex-start;">
      <label style="display:block;">
        <span class="form-label" style="font-size:var(--text-sm);">Acuerdo no remunerativo del mes</span>
        <input type="text" class="form-input form-input--sm" style="max-width:160px;"
               data-netos-nr inputmode="decimal" autocomplete="off"
               value="${esc(current.noRemuAcuerdo ?? '')}" placeholder="ej. 120000">
      </label>
      <p class="text-muted" style="font-size:var(--text-sm);max-width:52ch;margin:var(--sp-4) 0 0;">
        La suma de los conceptos de paritaria que cobran todos, antes de antigüedad y presentismo.
        <strong>Sin este dato el control no corre</strong>: asumirlo en cero daría un neto teórico bajo
        para toda la nómina.
      </p>
    </div>

    <div style="margin-top:var(--sp-3);display:flex;flex-wrap:wrap;gap:var(--sp-4);align-items:flex-start;">
      <label style="display:block;">
        <span class="form-label" style="font-size:var(--text-sm);">Convenio del acuerdo</span>
        <input type="text" class="form-input form-input--sm" style="max-width:160px;"
               data-netos-convenio autocomplete="off"
               value="${esc(current.convenio ?? '')}" placeholder="ej. Comercio">
      </label>
      <p class="text-muted" style="font-size:var(--text-sm);max-width:52ch;margin:var(--sp-4) 0 0;">
        Se compara contra la columna CONVENIO del Tabulado. Al empleado que no es de este convenio
        el control le arma el recibo con su sueldo y sus propios aportes: <strong>sin el acuerdo, sin
        antigüedad ni presentismo y sin descuento sindical</strong>. Igual se lo controla y aparece en
        la lista.
      </p>
    </div>

    <div style="margin-top:var(--sp-3);display:flex;flex-wrap:wrap;gap:var(--sp-4);align-items:flex-start;">
      <label style="display:block;">
        <span class="form-label" style="font-size:var(--text-sm);">Puestos sin aportes</span>
        <input type="text" class="form-input form-input--sm" style="max-width:200px;"
               data-netos-puestos autocomplete="off"
               value="${esc((current.puestosSinAportes || []).join(', '))}" placeholder="ej. Director">
      </label>
      <p class="text-muted" style="font-size:var(--text-sm);max-width:52ch;margin:var(--sp-4) 0 0;">
        Separados por coma, se comparan contra la columna PUESTO. A estos empleados no se les
        descuenta jubilación, ley 19.032, obra social ni ANSSAL: el director no está en relación de
        dependencia y la liquidación no le retiene nada, pero el Tabulado igual le declara las
        alícuotas. Lo gremial, si el archivo declara alguna cuota, se le sigue calculando.
      </p>
    </div>

    <div style="margin-top:var(--sp-3);display:flex;flex-wrap:wrap;gap:var(--sp-4);align-items:flex-start;">
      <label style="display:block;">
        <span class="form-label" style="font-size:var(--text-sm);">Tope de la base de aportes</span>
        <input type="text" class="form-input form-input--sm" style="max-width:160px;"
               data-netos-tope inputmode="decimal" autocomplete="off"
               value="${esc(current.topeBaseImponible ?? '')}" placeholder="sin tope">
      </label>
      <div data-netos-tope-hint style="flex:1 1 280px;min-width:260px;margin-top:var(--sp-4);"></div>
    </div>

    <div style="margin-top:var(--sp-3);display:flex;flex-wrap:wrap;gap:var(--sp-4);align-items:flex-start;">
      <label style="display:block;">
        <span class="form-label" style="font-size:var(--text-sm);">Tolerancia por legajo, en pesos ($)</span>
        <input type="text" class="form-input form-input--sm" style="max-width:120px;"
               data-netos-tol inputmode="decimal" autocomplete="off"
               value="${esc(current.tolerancia ?? 1)}">
      </label>
      <p class="text-muted" style="font-size:var(--text-sm);max-width:52ch;margin:var(--sp-4) 0 0;">
        Cuánto puede quedar sin explicar, <strong>en pesos</strong>, antes de marcar el legajo. Meta4
        redondea cada concepto a dos decimales, así que unos centavos de diferencia son redondeo y no
        un error.
      </p>
    </div>


    ${totalSospechas > 0 ? `
    <div style="margin-top:var(--sp-3);">
      <span class="form-label" style="font-size:var(--text-sm);">Jubilados que siguen trabajando</span>
      <p class="text-muted" style="font-size:var(--text-sm);margin:2px 0 var(--sp-2);max-width:72ch;">
        A ${totalSospechas === 1 ? 'este legajo' : `estos ${totalSospechas} legajos`} la liquidación
        les retuvo <strong>sólo jubilación</strong>, teniendo las cuatro alícuotas declaradas en el
        Tabulado. Es el perfil de un jubilado que sigue trabajando: no paga la ley 19.032 porque ya
        es beneficiario, y su obra social es la del PAMI. El archivo no dice que lo sean, así que
        <strong>confirmalo con el tilde</strong> y el control les va a calcular jubilación y nada
        más. Sin tildar, salen con diferencia.
      </p>
      ${sospechas.map(s => `
        <div style="margin-bottom:var(--sp-2);">
          ${sospechas.length > 1 ? `<div class="text-muted" style="font-size:var(--text-sm);">${esc(s.label)}</div>` : ''}
          ${s.legajos.map(l => `
            <label style="display:flex;gap:var(--sp-2);align-items:baseline;font-size:var(--text-sm);">
              <input type="checkbox" data-netos-jubilado="${esc(s.key)}" value="${esc(l.legajo)}"
                     ${(current.jubilados[s.key] || []).map(String).includes(String(l.legajo)) ? 'checked' : ''}>
              <span>Legajo <strong>${esc(l.legajo)}</strong>${l.nombre ? ` — ${esc(l.nombre)}` : ''}${l.puesto ? ` <span class="text-muted">(${esc(l.puesto)})</span>` : ''}</span>
            </label>
          `).join('')}
        </div>
      `).join('')}
    </div>
    ` : ''}

    ${listaDeConceptos('Conceptos que el control no contempla', conceptos.filter(x => !x.dudoso),
      'El Tabulado los trae con importe y el control no los conoce: lo que valen queda como diferencia en los '
      + 'legajos que los cobran. Decí cómo se trata cada uno; se guarda para los meses que siguen.')}
    ${listaDeConceptos('Columnas que no se sabe si son un importe del recibo', conceptos.filter(x => x.dudoso),
      'Por el lugar que ocupan en el Tabulado pueden ser un dato informativo. Asignalas sólo si hacen al neto.')}

    ${empresaSlots.length ? `
    <div style="margin-top:var(--sp-3);">
      <span class="form-label" style="font-size:var(--text-sm);">Nombre de cada empresa</span>
      <p class="text-muted" style="font-size:var(--text-sm);margin:2px 0 var(--sp-2);">
        Ninguno de los Tabulados trae de qué empresa es — sin esto, el detalle del resultado
        va a mostrar "Empresa 1", "Empresa 2", etc. en su lugar.
      </p>
      <div style="display:flex;flex-wrap:wrap;gap:var(--sp-3);">
        ${empresaSlots.map(s => `
          <label style="display:block;">
            <span class="text-muted" style="font-size:var(--text-sm);">${esc(s.label)}</span>
            <input type="text" class="form-input form-input--sm" style="max-width:140px;"
                   data-netos-empresa="${esc(s.key)}" autocomplete="off"
                   placeholder="ej. IFSA" value="${esc(current.empresaLabels[s.key] || '')}">
          </label>
        `).join('')}
      </div>
    </div>
    ` : ''}

    <details style="margin-top:var(--sp-3);">
      <summary style="cursor:pointer;font-size:var(--text-sm);color:var(--color-primary);">
        ▸ Alícuotas de retención (%)
      </summary>
      <div data-netos-tasas style="margin-top:var(--sp-2);display:flex;flex-wrap:wrap;gap:var(--sp-3);"></div>
      <p class="text-muted" style="font-size:var(--text-sm);max-width:60ch;margin-top:var(--sp-2);">
        <strong>Son el respaldo</strong>: cuando el Tabulado trae la columna de porcentaje de un
        aporte —y los de Sportline la traen— el control usa la del propio empleado, que es la que
        sabe quién aporta el 1% de AMECYS, quién el del CEC y quién no tiene obra social. Estos
        valores se usan sólo para el archivo que no traiga esas columnas.
      </p>
      <p class="text-muted" style="font-size:var(--text-sm);max-width:60ch;margin-top:var(--sp-2);">
        La obra social que además cobra sobre lo no remunerativo es la
        <strong>${esc(current.obraSocialConAporteNoRemu)}</strong>; al resto no se le aplica ese
        porcentaje.
      </p>
    </details>
  `;

  const nrEl      = editor.querySelector('[data-netos-nr]');
  const topeEl    = editor.querySelector('[data-netos-tope]');
  const tolEl     = editor.querySelector('[data-netos-tol]');
  const convEl    = editor.querySelector('[data-netos-convenio]');
  const puestosEl = editor.querySelector('[data-netos-puestos]');
  const hintEl    = editor.querySelector('[data-netos-tope-hint]');
  const tasasEl   = editor.querySelector('[data-netos-tasas]');
  const empresaEls = editor.querySelectorAll('[data-netos-empresa]');
  const jubiladoEls = editor.querySelectorAll('[data-netos-jubilado]');
  const conceptoEls = editor.querySelectorAll('[data-netos-concepto]');

  tasasEl.innerHTML = Object.keys(TASA_LABELS).map(k => `
    <label style="display:block;">
      <span class="form-label" style="font-size:var(--text-sm);">${esc(TASA_LABELS[k])}</span>
      <input type="text" class="form-input form-input--sm" style="max-width:90px;"
             data-netos-tasa="${esc(k)}" inputmode="decimal" autocomplete="off"
             value="${esc(current.tasas[k])}">
    </label>
  `).join('');

  function pintarHint() {
    const declarado = num(topeEl.value);
    if (sugerido === null) {
      hintEl.innerHTML = linea('Ningún legajo llegó al tope en este archivo, así que este mes no afecta el resultado.', 'muted');
      return;
    }
    if (declarado === null) {
      hintEl.innerHTML = linea(
        `La liquidación aplicó un tope de ${fmt(sugerido)}. Cargalo acá para que el control lo use.`, 'warn');
      return;
    }
    hintEl.innerHTML = Math.abs(declarado - sugerido) <= 1
      ? linea(`Coincide con el tope que aplicó la liquidación (${fmt(sugerido)}).`, 'ok')
      : linea(`Ojo: la liquidación aplicó ${fmt(sugerido)} y acá está cargado ${fmt(declarado)}.`, 'warn');
  }

  const emitir = () => {
    current.noRemuAcuerdo     = num(nrEl.value);
    current.topeBaseImponible = num(topeEl.value);
    current.tolerancia        = num(tolEl.value) ?? 1;
    current.convenio          = convEl.value.trim();
    current.puestosSinAportes = puestosEl.value.split(',').map(v => v.trim()).filter(Boolean);
    for (const el of tasasEl.querySelectorAll('[data-netos-tasa]')) {
      current.tasas[el.dataset.netosTasa] = num(el.value) ?? 0;
    }
    for (const el of empresaEls) {
      current.empresaLabels[el.dataset.netosEmpresa] = el.value.trim();
    }
    // Se rearma la lista completa de cada casillero: destildar tiene que borrar
    // el legajo, no dejarlo guardado de una corrida anterior.
    for (const slot of ['tab', 'tab2', 'tab3']) {
      const enPantalla = [...jubiladoEls].filter(el => el.dataset.netosJubilado === slot);
      if (enPantalla.length === 0) continue;
      current.jubilados[slot] = enPantalla.filter(el => el.checked).map(el => el.value);
    }
    for (const el of conceptoEls) {
      if (el.value) current.conceptosAsignados[el.dataset.netosConcepto] = el.value;
      else delete current.conceptosAsignados[el.dataset.netosConcepto];
    }
    pintarHint();
    onChange({
      ...current,
      tasas: { ...current.tasas }, codigos: { ...current.codigos },
      empresaLabels: { ...current.empresaLabels },
      conceptosAsignados: { ...current.conceptosAsignados },
    });
  };

  for (const el of [nrEl, topeEl, tolEl, convEl, puestosEl]) el.addEventListener('input', emitir);
  tasasEl.addEventListener('input', emitir);
  for (const el of empresaEls) el.addEventListener('input', emitir);
  for (const el of jubiladoEls) el.addEventListener('change', emitir);
  for (const el of conceptoEls) {
    el.addEventListener('change', () => {
      emitir();
      // Un remunerativo nuevo cambia los haberes contra los que se busca el tope.
      sugerido = sugerirTope(tabRows, current);
      pintarHint();
    });
  }

  pintarHint();
  container.appendChild(editor);
}

/** Los conceptos de una lista, cada uno con su desplegable. A un haber no se le ofrece devolverlo como descuento, ni al revés. */
function listaDeConceptos(titulo, conceptos, ayuda) {
  if (conceptos.length === 0) return '';
  const opciones = (x) => TRATAMIENTOS.filter(t => !t.para || !x.para || t.para === x.para || t.id === x.tratamiento)
    .map(t => `<option value="${esc(t.id)}"${t.id === x.tratamiento ? ' selected' : ''}>${esc(t.label)}</option>`).join('');
  return `
    <div style="margin-top:var(--sp-3);">
      <span class="form-label" style="font-size:var(--text-sm);">${esc(titulo)}</span>
      <p class="text-muted" style="font-size:var(--text-sm);margin:2px 0 var(--sp-2);max-width:72ch;">${esc(ayuda)}</p>
      ${conceptos.map(x => `
        <label style="display:flex;flex-wrap:wrap;gap:var(--sp-1) var(--sp-3);align-items:center;margin-bottom:var(--sp-2);font-size:var(--text-sm);">
          <span style="flex:1 1 260px;min-width:0;overflow-wrap:anywhere;"><strong>${esc(x.titulo)}</strong>
            <span class="text-muted">· ${x.legajos} ${x.legajos === 1 ? 'legajo' : 'legajos'} · ${esc(fmt(x.total))}</span></span>
          <select class="form-select" style="flex:1 1 260px;max-width:420px;min-width:0;font-size:var(--text-sm);"
                  data-netos-concepto="${esc(x.code)}">
            <option value="">Sin asignar</option>
            ${opciones(x)}
          </select>
        </label>
      `).join('')}
    </div>
  `;
}

/**
 * El tope que delata el propio Tabulado: si a alguien le retuvieron jubilación
 * sobre una base menor que sus haberes remunerativos, esa base es el techo.
 *
 * Se calcula acá y no en el control porque es una ayuda de pantalla —el control
 * lo recalcula por su cuenta sobre lo que efectivamente corrió—, y porque el
 * panel tiene que poder mostrarlo antes de ejecutar.
 */
function sugerirTope(tabRows, cfg) {
  if (!Array.isArray(tabRows) || tabRows.length === 0) return null;

  const colByCode = {};
  for (const col of Object.keys(tabRows[0])) {
    const m = String(col).trim().match(/^(\d+)[-_]/);
    if (m && !colByCode[m[1]]) colByCode[m[1]] = col;
  }

  const tasaJub = (cfg.tasas.jubilacion ?? 0) / 100;
  if (!tasaJub) return null;

  const jubCol = colByCode[(cfg.codigos.apJubilacion || [])[0]];
  if (!jubCol) return null;

  // Los haberes remunerativos de la fila, con los mismos códigos que usa el
  // control. No hace falta que sea exacto: alcanza con detectar que la base
  // sobre la que se retuvo quedó por debajo.
  const remuCodes = [
    ...(cfg.codigos.sueldo || []), ...(cfg.codigos.aCuentaFutAumen || []),
    ...(cfg.codigos.antiguedad || []), ...(cfg.codigos.presentismo || []),
    ...(codigosDe(cfg).remuOtros || []),
  ];

  let tope = null;
  for (const row of tabRows) {
    const jub = toNum(row[jubCol]);
    if (jub === null || jub === 0) continue;
    const baseRetenida = jub / tasaJub;
    const remu = remuCodes.reduce((a, c) => {
      const col = colByCode[c];
      return a + (col ? (toNum(row[col]) ?? 0) : 0);
    }, 0);
    if (baseRetenida >= remu - 1) continue;
    if (tope === null || baseRetenida > tope) tope = baseRetenida;
  }
  return tope === null ? null : Math.round(tope * 100) / 100;
}

/**
 * Lee un número del formulario. `''` es "no declarado" (`null`), no cero.
 *
 * Usa el `toNum()` del repo y no un parser propio: el analista puede escribir
 * `4.303.618,99` (es-AR) o `4303618.99`, y `toNum` distingue los dos casos. Un
 * `replace(/\./g, '')` a mano toma el punto decimal por separador de miles y
 * convierte el segundo en 430.361.899 — un tope cien veces más alto, que además
 * no rompe nada visible: el control corre igual y nadie topea nunca.
 */
function num(value) {
  return toNum(value);
}

function fmt(v) {
  return Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function linea(texto, tono) {
  const color = tono === 'warn' ? 'var(--color-danger)'
    : tono === 'ok' ? 'var(--color-success)' : 'var(--color-text-muted)';
  const icono = tono === 'warn' ? '⚠' : tono === 'ok' ? '✓' : '·';
  return `
    <div style="font-size:var(--text-sm);display:flex;gap:var(--sp-2);align-items:baseline;">
      <span style="color:${color};" aria-hidden="true">${icono}</span>
      <span style="color:${color};">${esc(texto)}</span>
    </div>
  `;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
