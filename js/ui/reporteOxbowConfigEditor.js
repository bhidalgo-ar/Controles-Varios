// reporteOxbowConfigEditor.js — El panel del Paso 2 del Reporte Oxbow (COPETRO):
// los tres totales de la preliquidación completa del mes.
//
// Primera opción: el analista sube el PDF de la preli y los tres totales salen
// de la hoja de totales (js/parsers/preliPdfParser.js). Respaldo: si el PDF no
// se puede leer —no carga el lector, no es la preli, no cierra—, el mensaje dice
// qué se esperaba y qué se encontró, y los campos quedan para tipear.
//
// Los campos siempre se pueden editar. Si el analista cambia a mano un total que
// vino del PDF, el origen pasa a "tipeado": el resultado no puede decir "del
// PDF" de un número que ya no es el del PDF. Lo vuelve a verificar
// `origenTotalesDe()` del control, comparando los campos contra lo leído.
//
// Son un dato DE LA CORRIDA y no se guardan (`perRun` en el registry): la
// corrida siguiente arranca vacía. Precargar los del mes anterior daría un
// cierre contra la preli de otro mes, coherente y equivocado.
//
// Se guardan tal cual están en el campo (texto) para que no le cambie lo que
// escribió; cómo se leyó cada uno se muestra abajo del campo. Lo que frena el
// avance lo decide `motivosReporteOxbow()` del control, que es lo mismo que
// mira el gate del wizard: el panel lo muestra, no lo decide.

import { GRUPOS_OXBOW, parseImportePreli, origenTotalesDe } from '../controls/reporteOxbow.js';
import { leerPreliPdf } from '../parsers/preliPdfParser.js';
import { icon } from './icons.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const fmt = (v) => v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const AYUDA = {
  haberes: 'Bruto, con los descuentos de haberes ya restados',
  retenciones: 'Aportes y descuentos al empleado («Total Descuentos» de la preli)',
  contribuciones: 'El «Total Contribuciones» tal como sale en la preli. OSDE y crédito fiscal se apartan solos',
};

/** Qué total de la hoja de la preli va en cada campo. */
const DEL_PDF = { haberes: 'haberes', retenciones: 'descuentos', contribuciones: 'contribuciones' };

const esPdf = (file) => /\.pdf$/i.test(file?.name || '') || file?.type === 'application/pdf';

/**
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {{haberes?: string, retenciones?: string, contribuciones?: string, origen?: object}} [opts.config]
 *        lo que ya está en el state (no se guarda entre corridas)
 * @param {(c: object) => void} [opts.onChange]  recibe una copia nueva con los tres textos y el origen
 * @param {(file: File) => Promise<object>} [opts.leerPdf]  para pruebas; por default lee con pdf.js
 */
export function renderReporteOxbowTotalesEditor(container, opts = {}) {
  const { config = null, onChange = () => {}, leerPdf = leerPreliPdf } = opts;
  const valores = { haberes: '', retenciones: '', contribuciones: '', ...(config || {}) };
  let origen = config?.origen || null;
  let leyendo = null;   // nombre del PDF que se está leyendo
  let fallo = null;     // { archivo, error, esperado, encontrado } del último intento

  const card = document.createElement('div');
  card.className = 'card';
  card.style.padding = 'var(--sp-4)';
  card.innerHTML = `
    <div class="rb-section-h" style="margin:0 0 var(--sp-1);">Totales de la preliquidación completa · obligatorios</div>
    <p class="text-muted" style="font-size:var(--text-sm);margin:0 0 var(--sp-3);">
      Subí el PDF de la preli y los tres totales se completan solos. Si no se puede leer, escribilos como aparecen
      al pie (se acepta 601.742.853,75 o 601742853.75). No se guardan: la corrida siguiente arranca vacía.
    </p>
    <div data-oxbow-pdf-host style="margin-bottom:var(--sp-3);"></div>
    <input type="file" accept=".pdf,application/pdf" style="display:none" data-oxbow-pdf-input>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--sp-3);">
      ${GRUPOS_OXBOW.map(g => `
        <label class="form-label" style="display:block;">
          ${esc(g.totalLabel)}
          <input type="text" inputmode="decimal" autocomplete="off" class="form-input"
                 placeholder="0,00" value="${esc(valores[g.id])}" data-oxbow-total="${esc(g.id)}"
                 aria-describedby="oxbow-msg-${esc(g.id)}">
          <span class="text-muted" style="display:block;font-size:var(--text-xs);margin-top:2px;">${esc(AYUDA[g.id])}</span>
          <span id="oxbow-msg-${esc(g.id)}" style="display:block;font-size:var(--text-xs);margin-top:2px;" data-oxbow-msg="${esc(g.id)}"></span>
        </label>`).join('')}
    </div>
    <div class="text-muted" style="font-size:var(--text-sm);margin-top:var(--sp-3);" data-oxbow-suma></div>
  `;
  container.appendChild(card);

  const host = card.querySelector('[data-oxbow-pdf-host]');
  const fileInput = card.querySelector('[data-oxbow-pdf-input]');

  const emitir = () => onChange({
    haberes: valores.haberes, retenciones: valores.retenciones, contribuciones: valores.contribuciones,
    ...(origen ? { origen } : {}),
  });

  // ── Los campos ──
  const pintarCampos = () => {
    let suma = 0;
    let completos = 0;
    for (const g of GRUPOS_OXBOW) {
      const raw = String(valores[g.id] ?? '').trim();
      const n = parseImportePreli(raw);
      const msg = card.querySelector(`[data-oxbow-msg="${g.id}"]`);
      if (n === null) {
        msg.style.color = 'var(--color-danger)';
        msg.textContent = raw === '' ? 'Obligatorio.' : `«${raw}» no es un importe.`;
      } else {
        msg.style.color = '';
        msg.textContent = `Se leyó: ${fmt(n)}`;
        suma += n;
        completos++;
      }
    }
    card.querySelector('[data-oxbow-suma]').innerHTML = completos === GRUPOS_OXBOW.length
      ? `Suma de los tres: <strong>${esc(fmt(suma))}</strong>`
      : `Suma de los tres: — (faltan ${GRUPOS_OXBOW.length - completos})`;
  };

  // ── La zona del PDF ──
  const pintarZona = () => {
    const o = origenTotalesDe({ ...valores, origen });
    let zona;
    let debajo = '';
    if (leyendo) {
      zona = `
        <div class="dropzone dropzone--loading" data-oxbow-pdf-zone data-estado="leyendo" aria-busy="true">
          <span class="dropzone__icon" aria-hidden="true">⋯</span>
          <div class="dropzone__body">
            <div class="dropzone__title">Leyendo el PDF…</div>
            <div class="dropzone__meta"><span class="dropzone__file">${esc(leyendo)}</span></div>
          </div>
        </div>`;
    } else if (fallo) {
      zona = `
        <div class="dropzone dropzone--warn" data-oxbow-pdf-zone data-estado="error" role="button" tabindex="0">
          <span class="dropzone__icon" aria-hidden="true">⚠</span>
          <div class="dropzone__body">
            <div class="dropzone__title">No se pudieron leer los totales del PDF</div>
            <div class="dropzone__meta"><span class="dropzone__file">${esc(fallo.archivo)}</span></div>
          </div>
          <span class="dropzone__tag dropzone__tag--plain">Subir otro</span>
        </div>`;
      debajo = `
        <div role="alert" data-oxbow-pdf-error
             style="margin-top:var(--sp-2);padding:var(--sp-2) var(--sp-3);border-radius:var(--radius-md);
                    background:var(--color-danger-bg);color:var(--color-danger);font-size:var(--text-sm);">
          <strong>${esc(fallo.error)}</strong>
          ${fallo.esperado ? `<div style="margin-top:2px;">Se esperaba: ${esc(fallo.esperado)}.</div>` : ''}
          ${fallo.encontrado ? `<div>Se encontró: ${esc(fallo.encontrado)}.</div>` : ''}
          <div style="margin-top:var(--sp-1);color:var(--color-text);">${o.tipo === 'pdf'
            ? `Los campos siguen con los totales del PDF anterior («${esc(o.archivo)}»). Subí otro PDF o corregilos a mano.`
            : 'Tipeá los tres totales abajo, tal como salen al pie de la preli, o subí otro PDF.'}</div>
        </div>`;
    } else if (o.tipo === 'pdf') {
      const per = o.periodo;
      zona = `
        <div class="dropzone dropzone--loaded" data-oxbow-pdf-zone data-estado="leido">
          <span class="dropzone__icon" aria-hidden="true">✓</span>
          <div class="dropzone__body">
            <div class="dropzone__title">Totales leídos del PDF</div>
            <div class="dropzone__meta">
              <span class="dropzone__file">${esc(o.archivo)}</span>
              <span>· ${esc(per?.texto || 'período sin leer')}</span>
              ${o.pagina ? `<span>· hoja de totales en la página ${esc(o.pagina)}${o.paginas ? ` de ${esc(o.paginas)}` : ''}</span>` : ''}
            </div>
            ${Number.isFinite(o.netos) ? `<div class="dropzone__hint">Total Netos ${esc(fmt(o.netos))}: cierra con haberes − descuentos.</div>` : ''}
          </div>
          <div class="dropzone__actions">
            <button type="button" class="btn btn--ghost btn--sm" data-oxbow-pdf-cambiar>Cambiar PDF</button>
          </div>
        </div>`;
      const avisos = Array.isArray(origen?.avisos) ? origen.avisos : [];
      debajo = `
        ${avisos.map(a => `
          <div role="status" data-oxbow-pdf-aviso
               style="margin-top:var(--sp-2);padding:var(--sp-2) var(--sp-3);border-radius:var(--radius-md);
                      background:var(--color-warning-bg);color:var(--color-text);font-size:var(--text-sm);">
            ⚠ ${esc(a)}</div>`).join('')}
        <p class="text-muted" style="font-size:var(--text-xs);margin:var(--sp-1) 0 0;">
          El período de la corrida se elige en el Paso 3: si no coincide con el del PDF, el resultado lo avisa.
        </p>`;
    } else {
      zona = `
        <div class="dropzone dropzone--empty" data-oxbow-pdf-zone data-estado="vacio" role="button" tabindex="0">
          <span class="dropzone__icon" aria-hidden="true">${icon('subir')}</span>
          <div class="dropzone__body">
            <div class="dropzone__title">Arrastrá el PDF de la preli</div>
            <div class="dropzone__hint">o hacé clic para buscarlo — .pdf. La «Liquidación TOTAL» del mes o sólo los «TOTALES».</div>
          </div>
          <span class="dropzone__tag dropzone__tag--plain">Recomendado</span>
        </div>`;
      if (o.editadoDesde) {
        debajo = `<p data-oxbow-pdf-editado style="font-size:var(--text-sm);margin:var(--sp-2) 0 0;color:var(--color-warning);">
          Los totales se leyeron de «${esc(o.editadoDesde)}» y después se cambiaron a mano: en el resultado van a
          figurar como tipeados.</p>`;
      }
    }
    host.innerHTML = `${zona}${debajo}`;
    cablearZona();
  };

  const cablearZona = () => {
    const zona = host.querySelector('[data-oxbow-pdf-zone]');
    if (!zona || leyendo) return;
    const abrir = () => fileInput.click();
    const cambiar = host.querySelector('[data-oxbow-pdf-cambiar]');
    if (cambiar) cambiar.addEventListener('click', abrir);
    else {
      zona.addEventListener('click', abrir);
      zona.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); }
      });
    }
    zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('dropzone--dragover'); });
    zona.addEventListener('dragleave', (e) => {
      if (!zona.contains(e.relatedTarget)) zona.classList.remove('dropzone--dragover');
    });
    zona.addEventListener('drop', (e) => {
      e.preventDefault();
      zona.classList.remove('dropzone--dragover');
      if (e.dataTransfer?.files?.length) leer(e.dataTransfer.files[0]);
    });
  };

  // ── Leer el PDF ──
  const leer = async (file) => {
    if (!file || leyendo) return;
    if (!esPdf(file)) {
      fallo = { archivo: file.name, error: 'El archivo no es un PDF.',
        esperado: 'el PDF de la preliquidación (.pdf)', encontrado: `«${file.name}»` };
      pintarZona();
      return;
    }
    leyendo = file.name;
    fallo = null;
    pintarZona();
    let r;
    try {
      r = await leerPdf(file);
    } catch (err) {
      r = { error: `No se pudo leer el PDF: ${err?.message || 'error desconocido'}.` };
    }
    leyendo = null;
    if (!r || r.error) {
      fallo = { archivo: file.name, error: r?.error || 'No se pudo leer el PDF.', esperado: r?.esperado, encontrado: r?.encontrado };
      pintarZona();
      return;
    }
    const t = r.totales;
    const leidos = {};
    for (const g of GRUPOS_OXBOW) {
      leidos[g.id] = t[DEL_PDF[g.id]];
      valores[g.id] = fmt(leidos[g.id]);
      card.querySelector(`[data-oxbow-total="${g.id}"]`).value = valores[g.id];
    }
    origen = {
      tipo: 'pdf', archivo: file.name, periodo: r.periodo || null, pagina: r.pagina ?? null,
      paginas: r.paginas ?? null, netos: t.netos, avisos: r.avisos || [], valores: leidos,
    };
    pintarCampos();
    pintarZona();
    emitir();
  };

  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) leer(f);
  });

  card.querySelectorAll('[data-oxbow-total]').forEach(input => {
    input.addEventListener('input', () => {
      valores[input.dataset.oxbowTotal] = input.value;
      // Un total del PDF cambiado a mano deja de ser "del PDF".
      if (origen?.tipo === 'pdf') origen = { tipo: 'tipeado', editadoDesde: origen.archivo };
      pintarCampos();
      pintarZona();
      emitir();
    });
  });

  pintarCampos();
  pintarZona();
}
