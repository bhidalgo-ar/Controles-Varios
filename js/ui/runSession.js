// runSession.js — La configuración de la última corrida, en memoria.
//
// Al ejecutar, el wizard navega a la pantalla de resultados (#/control-results/N)
// y su `state` se pierde: volver a entrar al wizard lo arma de cero, en el Paso 0
// y sin los archivos cargados. Esto guarda lo que el analista eligió y subió
// (controles, Tabulado, archivos, período, notas) para que "Volver a la configuración"
// lo deje en el Paso 2 como estaba, sin volver a subir nada.
//
// El Tabulado se guarda acá y no se toma de la caché del wizard: después de la
// corrida el analista puede haber cargado el de otro mes, y volver mezclaría los
// dos meses. Si ya no está, se pide de nuevo.
//
// Vive sólo en memoria, igual que la caché del Tabulado: no se escribe en
// IndexedDB y se pierde al recargar la página.

let _last = null;   // { clientId, runId, selectedControls, tab, controlFiles, period, notes, columnas }

/** `columnas`: las que se eligen aparte de cada archivo. Se guardan por cliente, y pudieron cambiar después de la corrida. */
export function saveRunSession({ clientId, runId, selectedControls, tab, controlFiles, period, notes, columnas = null }) {
  _last = {
    clientId: Number(clientId),
    runId:    Number(runId),
    selectedControls: [...(selectedControls || [])],
    tab:              tab || null,
    controlFiles:     { ...(controlFiles || {}) },
    period, notes, columnas,
  };
}

/** La configuración de esa corrida, si todavía está en memoria. */
export function getRunSession(clientId, runId) {
  if (!_last) return null;
  return (_last.clientId === Number(clientId) && _last.runId === Number(runId)) ? _last : null;
}

/** Suelta el Tabulado cuando se cumple el tiempo que puede quedar en memoria. */
export function dropRunSessionTab() {
  if (_last) _last.tab = null;
}
