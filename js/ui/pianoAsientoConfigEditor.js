// pianoAsientoConfigEditor.js — Panel del Paso 2 del Asiento Piano
//
// Las dos tablas maestras de Axton que le dan a cada línea de resultado su
// función (Sector Interno → ID_FU) y su departamento (Calificación Profesional →
// DEPTO). Son de Piano, no del control: se suben acá una vez, quedan en la
// configuración del cliente (`controlConfigs`) y viajan al equipo con el seed.
// Nunca van al repo (D-035, y el repo es público).
//
// El cartel de arriba está **fuera** del recuadro plegable a propósito: lo pidió
// Willy para que se vea en cada carga del mes, no sólo la primera vez. Si en
// Axton se crea un sector o una calificación nueva y nadie reemplaza la tabla,
// el asiento sale igual pero con esas líneas sin código — y el aviso de
// resultados llega tarde, cuando ya se generó.
//
// Vive en js/ui/ y no en el módulo del control porque es pantalla, no cálculo
// (mismo criterio que contaDesglosadaConfigEditor.js).

import { readMaestroAxton } from '../parsers/axtonMaestroParser.js';
import { mensajeError } from '../utils/mensajeError.js';

const TABLAS = [
  { key: 'sectores', etiqueta: 'Sector Interno',           da: 'la función (ID_FU)' },
  { key: 'califs',   etiqueta: 'Calificación Profesional', da: 'el departamento (DEPTO)' },
];

export function renderPianoAsientoConfigEditor(container, opts = {}) {
  const { config = null, openByDefault = false, onChange = () => {} } = opts;
  const current = {
    sectores: config?.sectores ? { ...config.sectores } : null,
    califs:   config?.califs   ? { ...config.califs }   : null,
  };
  const errores = { sectores: null, califs: null };

  const wrap = document.createElement('div');
  container.appendChild(wrap);

  function dibujar(abierto) {
    const filas = TABLAS.map(t => {
      const tabla = current[t.key];
      const estado = tabla
        ? `${tabla.codigos?.length ?? 0} códigos · ${esc(tabla.archivo || 'sin nombre')}`
          + (tabla.fecha ? ` · cargada el ${esc(fechaCorta(tabla.fecha))}` : '')
        : '<span style="color:var(--color-warning);font-weight:var(--fw-semibold);">Sin cargar</span>';
      const error = errores[t.key]
        ? `<div role="alert" style="margin-top:var(--sp-1);color:var(--color-danger);font-size:var(--text-sm);">${esc(errores[t.key])}</div>`
        : '';
      return `
        <tr>
          <td style="padding:6px 8px;font-weight:var(--fw-semibold);white-space:nowrap;">${esc(t.etiqueta)}</td>
          <td style="padding:6px 8px;" class="text-muted">da ${esc(t.da)}</td>
          <td style="padding:6px 8px;">${estado}${error}</td>
          <td style="padding:6px 8px;text-align:right;white-space:nowrap;">
            <button type="button" class="btn btn--secondary btn--sm" data-pa-subir="${t.key}">
              ${tabla ? 'Reemplazar…' : 'Subir…'}
            </button>
            <input type="file" accept=".xlsx,.xls" hidden data-pa-input="${t.key}">
          </td>
        </tr>`;
    }).join('');

    wrap.innerHTML = `
      <div role="note" style="display:flex;gap:var(--sp-2);align-items:flex-start;margin-bottom:var(--sp-2);
        padding:var(--sp-2) var(--sp-3);border-left:3px solid var(--color-warning);
        background:var(--color-warning-bg);border-radius:var(--radius-md);font-size:var(--text-sm);">
        <span aria-hidden="true">⚠</span>
        <span>Si en Axton se creó un <strong>sector interno</strong> o una <strong>calificación profesional</strong>
        nueva, reemplazá la tabla antes de generar. Si no, esas líneas salen sin función o sin departamento.</span>
      </div>
      <details ${abierto ? 'open' : ''} style="padding:var(--sp-3) var(--sp-4);border:1px solid var(--color-border);
        border-radius:var(--radius-md);background:var(--color-surface);">
        <summary style="cursor:pointer;font-size:var(--text-sm);font-weight:var(--fw-semibold);color:var(--accion);list-style:none;">
          ▸ Tablas de Piano · Sector Interno y Calificación Profesional
        </summary>
        <p class="text-muted" style="font-size:var(--text-sm);margin:var(--sp-2) 0;max-width:680px;">
          Bajalas de Axton tal cual (una fila de título y el encabezado en la tercera). Quedan guardadas en la
          configuración de Piano y viajan al equipo con la configuración que se publica: no hace falta subirlas
          todos los meses, sólo cuando cambian.
        </p>
        <table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
          <tbody>${filas}</tbody>
        </table>
      </details>`;

    wrap.querySelectorAll('[data-pa-subir]').forEach(btn => {
      btn.addEventListener('click', () => wrap.querySelector(`[data-pa-input="${btn.dataset.paSubir}"]`).click());
    });
    wrap.querySelectorAll('[data-pa-input]').forEach(input => {
      input.addEventListener('change', () => cargar(input.dataset.paInput, input.files?.[0]));
    });
  }

  async function cargar(key, file) {
    if (!file) return;
    const t = TABLAS.find(x => x.key === key);
    try {
      const { codigos, columnaCodigo } = readMaestroAxton(await file.arrayBuffer(), t.etiqueta);
      current[key] = { archivo: file.name, fecha: new Date().toISOString(), columna: columnaCodigo, codigos };
      errores[key] = null;
      onChange({ sectores: current.sectores, califs: current.califs });
    } catch (e) {
      // La tabla anterior queda como estaba: un archivo equivocado no borra la buena.
      errores[key] = `No se pudo leer "${file.name}". ${mensajeError(e)}`;
    }
    dibujar(true);
  }

  dibujar(openByDefault);
}

function fechaCorta(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('es-AR');
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
