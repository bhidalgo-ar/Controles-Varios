// registry.js — Registro central de todos los controles disponibles
//
// Para agregar un control nuevo:
//   1. Crear js/controls/{id}.js con runXxx(), renderXxxResults() y summarizeXxx()
//   2. Importarlos acá y agregar la entrada al CONTROL_REGISTRY
//
// Cada entrada define:
//   id              — identificador único (snake_case)
//   label           — nombre visible al usuario
//   scope           — a qué universo de clientes se le ofrece el control:
//                       'general'  → cualquier cliente
//                       'sistema'  → scopeMeta.sourceSystems: ['meta4'] / ['axton']
//                       'convenio' → scopeMeta.ccts: ['Comercio', ...]
//                       'cliente'  → scopeMeta.clients: ['MARVAL', ...] (por `code`)
//                     La resolución vive en js/controls/scope.js, no acá.
//   scopeMeta       — datos del scope según el caso (ver arriba) — {} si scope es 'general'
//   appliesWhen(client) — predicado fino sobre atributos del cliente, *además* del scope
//                     (T4 de PLAN_v2.md). Hoy todos devuelven true: ningún control real
//                     depende de un atributo puntual todavía. Cuando se construya uno que sí
//                     (ej. atado a `pluriempleo`/`paymentUsd`/`holding`), este es el lugar
//                     para restringirlo — ver ejemplos en ARCHITECTURE.md §4.
//   description     — descripción breve
//   tabRequired     — si necesita el Tabulado como archivo pivote
//   additionalFiles — archivos adicionales requeridos: [{ key, label, fileType }], más
//                     tres opcionales por archivo:
//                       optional        — se puede avanzar sin él
//                       shared          — lo piden varios controles y es literalmente el
//                                         mismo archivo: se muestra una vez y el resultado
//                                         se espeja en todos (el Tabulado anterior)
//                       slot            — selector CSS de un hueco propio en el layout del
//                                         paso; si el hueco no está en pantalla, el archivo
//                                         cae a la lista de abajo como cualquier otro
//                       rerenderOnLoad  — al cargarse cambia lo que OTRO panel del mismo paso
//                                         puede ofrecer, así que hay que redibujar el paso.
//                                         Sólo se dispara con un archivo nuevo de verdad:
//                                         renderAlreadyLoaded llama a onComplete de forma
//                                         sincrónica al re-mostrar uno ya cargado, y sin ese
//                                         guard el redibujo entra en bucle re-entrante.
//   group           — { id, label, mode, primary } para agrupar variantes del mismo control bajo una pill.
//                     `primary: true` marca la variante que "Seleccionar todos" incluye. Es una
//                     declaración explícita y no se infiere de `mode`: el filtro anterior miraba
//                     `mode === 'Controlar'` y dejaba afuera a POF (modes 'Sueldos'/'Conceptos') y
//                     a Acreditaciones, así que el botón no seleccionaba nada en esos clientes.
//                     Un grupo puede tener más de una primary (Variaciones tiene dos). Ver D-040.
//                     Si está, se renderiza dentro del grupo. Si falta, el control es standalone.
//   config          — configuración propia del control, guardada por cliente en
//                     `controlConfigs` (D-035). Es un ARRAY: un control puede tener
//                     más de una (Variaciones tiene dos), y varios controles pueden
//                     declarar la MISMA (Brutos/GS Pers/NR comparten las columnas del
//                     Tabulado). Antes cada una estaba cableada en 7 lugares de
//                     controlsWizard.js —import, carga, state, constante de ids,
//                     editor, guardado y `mapping`— sin nada que ligara los siete.
//                     Campos:
//                       key           — clave en `controlConfigs`
//                       stateKey      — dónde vive en el state del wizard
//                       default()     — valor cuando el cliente no configuró nada.
//                                       Devuelve una copia nueva, no una referencia
//                                       compartida: el editor la muta en el lugar.
//                       editor        — render del panel del Paso 2, si tiene uno
//                       editorProps(state) — opts extra del editor (lo que necesita
//                                       del resto del state)
//                       openByDefault — booleano o (state) => booleano
//                       mappingKey    — cómo la ve `run()`. Sin esto no viaja al
//                                       control (el caso de las que se arman a mano,
//                                       como el merge de `mapping.tab`)
//                       mappingValue(state) — override del valor que viaja
//                       perRun        — es un dato DE LA CORRIDA y no se guarda
//                                       nunca: arranca vacío cada vez. Es el tipo
//                                       de cambio del GTN de GSMA: precargar el del
//                                       mes anterior daría un GTN con un tipo de
//                                       cambio viejo, coherente y equivocado. A
//                                       diferencia de `readOnly`, SÍ tiene editor.
//                       personalFields — OBLIGATORIO. Qué campos de la config son de
//                                       empleados o de contacto (un legajo, un mail);
//                                       `[]` si ninguno. Quedan en el navegador de
//                                       quien los cargó: no salen en el seed que se
//                                       exporta ni los toca uno que se importa
//                                       (js/seed/camposPersonales.js).
//                       affectsNav    — al cambiar, redibuja la barra del wizard
//                                       (lo que habilita "Siguiente" depende de él)
//                       readOnly      — la lee pero no la guarda. Es el caso de
//                                       rend_vs_asiento con la agrupación de
//                                       conceptos: la usa, pero quien la edita y la
//                                       persiste son Rend vs Tabulado y Rend x EE.
//   ownTolerance    — OPCIONAL. El control NO mide con el monto de diferencia
//                     que el cliente puso en "Umbrales" (D-069). Un control
//                     nuevo no declara nada y hereda ese monto sin escribir una
//                     línea; esto es para los dos casos en que no corresponde:
//                       (a) el control ya tiene su propio monto editable en su
//                           panel del Paso 2 (Netos, Agrupadores) — declara
//                           `from` y el panel lateral muestra ese número;
//                       (b) el control no compara importes contra un umbral:
//                           cuadra un asiento al centavo, compara campos de
//                           texto, o verifica que la app haya leído bien un
//                           archivo. Declara sólo `note` y el panel avisa que
//                           el monto no lo toca.
//                     Campos:
//                       from(mapping) — OPCIONAL. De dónde sale su número.
//                                       `null`/`undefined` = el analista no lo
//                                       cargó, y ahí manda el del cliente.
//                       note          — qué se le dice al analista en el panel
//                                       lateral, en criollo.
//   blockers(state) — OPCIONAL. Lo que todavía impide ejecutar, con el motivo:
//                     `[{ kind: 'concepto'|'dato', label, detail?, count }]`. Con
//                     algún motivo, "Siguiente" queda deshabilitado y los
//                     motivos salen en la barra y en "Para ejecutar te falta". Es
//                     para lo que depende de una decisión del Paso 2 que el
//                     archivo solo no resuelve (el GTN de GSMA: un concepto del
//                     Tabulado sin columna asignada, o el tipo de cambio). El
//                     `run()` del control igual se defiende con `{ error }`.
//   run(primaryRows, tabRows, mapping) → resultados
//   summarize(results)                 → { status, headline, insights[] } para la tarjeta colapsada
//   renderResults(results, container, { historia }?)  → HTML del detalle dentro del container
//   usaHistoria     — true si el detalle muestra algo de los meses anteriores: `historia` le trae esas corridas
//
// Sobre la clasificación actual (decisión de Guillermo, 2026-07-31 — ver
// specs/segmentacion-controles-por-cliente.md): los 10 controles construidos
// contra los reportes de M4 de Marval son hoy `scope: 'cliente'` de MARVAL. A
// medida que se confirme que uno aplica a cualquier cliente Meta4, se lo
// "promueve" cambiándolo a `scope: 'sistema'` con `sourceSystems: ['meta4']`.
// El único genuinamente general es `agrupadores` (nómina vs resumen, con los
// agrupadores configurables por cliente).

import {
  runNovedadesImportador,
  renderNovedadesImportadorResults,
  summarizeNovedadesImportador,
  DEFAULT_NOVEDADES_CONFIG,
  columnasConDatos,
  conceptosQueParecenPlata, novedadesConCodigo,
} from './novedadesImportador.js';

import { renderNovedadesImportadorConfigEditor } from '../ui/novedadesImportadorConfigEditor.js';

import {
  runNovedadesLiquidacion,
  renderNovedadesLiquidacionResults,
  summarizeNovedadesLiquidacion,
  DEFAULT_NOV_LIQ_CONFIG,
} from './novedadesLiquidacion.js';

import { renderNovedadesLiquidacionConfigEditor } from '../ui/novedadesLiquidacionConfigEditor.js';

import {
  runControlNetos,
  renderControlNetosResults,
  summarizeControlNetos,
  DEFAULT_NETOS_CONFIG,
} from './controlNetos.js';

import {
  runCatXEmpleados,
  renderCatXEmpleadosResults,
  summarizeCatXEmpleados,
} from './catXEmpleados.js';

import {
  runBrutos,
  renderBrutosResults,
  summarizeBrutos,
  runBrutosReporte,
  renderBrutosReporteResults,
  summarizeBrutosReporte,
} from './brutos.js';

import {
  runGsPers,
  renderGsPersResults,
  summarizeGsPers,
  runGsPersReporte,
  renderGsPersReporteResults,
  summarizeGsPersReporte,
} from './gsPers.js';

import {
  runNr,
  renderNrResults,
  summarizeNr,
  runNrReporte,
  renderNrReporteResults,
  summarizeNrReporte,
} from './nr.js';

import {
  runRendVsTabu,
  renderRendVsTabuResults,
  summarizeRendVsTabu,
} from './rendVsTabu.js';

import {
  runRendVsAsiento,
  renderRendVsAsientoResults,
  summarizeRendVsAsiento,
  DEFAULT_RVA_CONFIG,
  avisoSinListadoPorPersona,
} from './rendVsAsiento.js';

import { renderRendVsAsientoConfigEditor } from '../ui/rendVsAsientoConfigEditor.js';

import {
  runNeteoAsientoMarval,
  summarizeNeteoAsientoMarval,
  renderNeteoAsientoMarvalResults,
} from './neteoAsientoMarval.js';
import { renderNeteoAsientoMarvalConfigEditor } from '../ui/neteoAsientoMarvalConfigEditor.js';
import { makeLegajoKey, DEFAULT_LEGAJO_KEY_MODE } from '../utils/legajo.js';

import {
  runRendXEe,
  renderRendXEeResults,
  summarizeRendXEe,
} from './rendXEe.js';

import {
  runAgrupadores,
  renderAgrupadoresResults,
  summarizeAgrupadores,
  renderAgrupadoresConfigEditor,
  DEFAULT_AGRUPADORES_CONFIG,
} from './agrupadores.js';

import {
  runVariacionesSueldos,
  summarizeVariacionesSueldos,
  renderVariacionesSueldosResults,
  runVariacionesConceptos,
  summarizeVariacionesConceptos,
  renderVariacionesConceptosResults,
} from './variaciones.js';

import {
  runAcreditacionesReporte,
  renderAcreditacionesReporteResults,
  summarizeAcreditacionesReporte,
  renderAcreditacionesConfigEditor,
  DEFAULT_ACREDITACIONES_CONFIG,
} from './acreditaciones.js';

import {
  runAcumuladoresGanancias,
  renderAcumuladoresResults,
  summarizeAcumuladoresGanancias,
  renderAcumuladoresConfigEditor,
  DEFAULT_ACUMULADORES_CONFIG,
} from './acumuladoresGanancias.js';

import {
  runFinadietAsiento,
  renderFinadietAsientoResults,
  summarizeFinadietAsiento,
  renderFinadietAsientoConfigEditor,
} from './finadietAsiento.js';

import {
  runPopVariaciones,
  summarizePopVariaciones,
  renderPopVariacionesResults,
  DEFAULT_POP_VARIACIONES_CONFIG,
} from './popVariaciones.js';

import { renderPopVariacionesConfigEditor } from '../ui/popVariacionesConfigEditor.js';
import { renderControlNetosConfigEditor } from '../ui/controlNetosConfigEditor.js';

import {
  runContaDesglosada,
  summarizeContaDesglosada,
  renderContaDesglosadaResults,
} from './contaDesglosada.js';

import {
  runSaldoVacaciones,
  summarizeSaldoVacaciones,
  renderSaldoVacacionesResults,
} from './saldoVacaciones.js';

import {
  runPlanillaPerfumistas,
  summarizePlanillaPerfumistas,
  renderPlanillaPerfumistasResults,
} from './planillaPerfumistas.js';

import {
  runM4pNetos, summarizeM4pNetos, renderM4pNetosResults,
  runM4pAportes, summarizeM4pAportes, renderM4pAportesResults,
  runM4pVacaciones, summarizeM4pVacaciones, renderM4pVacacionesResults,
  runM4pBancarios, summarizeM4pBancarios, renderM4pBancariosResults,
  runM4pDotacion, summarizeM4pDotacion, renderM4pDotacionResults,
  runM4pSobregiros, summarizeM4pSobregiros, renderM4pSobregirosResults,
  runM4pVencimientos, summarizeM4pVencimientos, renderM4pVencimientosResults,
  runM4pNetosImposibles, summarizeM4pNetosImposibles, renderM4pNetosImposiblesResults,
  runM4pNegativos, summarizeM4pNegativos, renderM4pNegativosResults,
  runM4pNovedades, summarizeM4pNovedades, renderM4pNovedadesResults,
  runM4pForzados, summarizeM4pForzados, renderM4pForzadosResults,
  runM4pDesglosada, summarizeM4pDesglosada, renderM4pDesglosadaResults,
  runM4pContribuciones, summarizeM4pContribuciones, renderM4pContribucionesResults,
  runM4pAusentismo, summarizeM4pAusentismo, renderM4pAusentismoResults,
  runM4pPlanillaNovedades, summarizeM4pPlanillaNovedades, renderM4pPlanillaNovedadesResults,
  runM4pPlanillaAusencias, summarizeM4pPlanillaAusencias, renderM4pPlanillaAusenciasResults,
  runM4pAcreditacion, summarizeM4pAcreditacion, renderM4pAcreditacionResults,
  runM4pSac, summarizeM4pSac, renderM4pSacResults,
  runM4pConceptoFalta, summarizeM4pConceptoFalta, renderM4pConceptoFaltaResults,
  runM4pAumentoSinRetro, summarizeM4pAumentoSinRetro, renderM4pAumentoSinRetroResults,
  runM4pGanancias, summarizeM4pGanancias, renderM4pGananciasResults,
  runM4pGananciasImpuesto, summarizeM4pGananciasImpuesto, renderM4pGananciasImpuestoResults,
  runM4pGananciasVariaciones, summarizeM4pGananciasVariaciones, renderM4pGananciasVariacionesResults,
  UMBRAL_NETOS_PCT, MESES_PRUEBA, MESES_SOBREGIRO, MESES_HABITUAL, columnasDe,
} from './meta4Paquete.js';
import {
  runM4pAportesSac, summarizeM4pAportesSac, renderM4pAportesSacResults,
  runM4pSiradig, summarizeM4pSiradig, renderM4pSiradigResults,
  runM4pCargasFamilia, summarizeM4pCargasFamilia, renderM4pCargasFamiliaResults,
  runM4pParametrosVigencia, summarizeM4pParametrosVigencia, renderM4pParametrosVigenciaResults,
  columnasFiscal,
} from './meta4PaqueteFiscal.js';

import { renderContaDesglosadaConfigEditor } from '../ui/contaDesglosadaConfigEditor.js';
import { runPianoAsiento, summarizePianoAsiento, renderPianoAsientoResults } from './pianoAsiento.js';
import { renderPianoAsientoConfigEditor } from '../ui/pianoAsientoConfigEditor.js';

import {
  runGtnGsma,
  summarizeGtnGsma,
  renderGtnGsmaResults,
  GTN_NET_TOLERANCE,
} from './gtnGsma.js';
import { DEFAULT_GTN_GSMA_CONFIG, motivosGtnGsma } from './gtnGsmaConfig.js';
import {
  runReporteOxbow,
  summarizeReporteOxbow,
  renderReporteOxbowResults,
  OXBOW_TOLERANCE,
  mappingTotalesPreli,
  motivosReporteOxbow,
} from './reporteOxbow.js';
import { renderReporteOxbowTotalesEditor } from '../ui/reporteOxbowConfigEditor.js';
import {
  renderGtnGsmaTipoCambioEditor,
  renderGtnGsmaAsignacionesEditor,
} from '../ui/gtnGsmaConfigEditor.js';

// Los 10 controles construidos contra los reportes de M4 de Marval comparten
// clasificación: hoy se ofrecen sólo a MARVAL. Para "promover" uno a control
// estándar de Meta4 (que lo vea cualquier cliente meta4), reemplazar su
// `...MARVAL_ONLY` por:
//     scope: 'sistema', scopeMeta: { sourceSystems: ['meta4'] },
// Controles que corren sobre el paquete de extracción de Meta4 (la carpeta de
// CSV que deja el portero) y no sobre el Tabulado. No se eligen en el wizard: se
// corren desde #/paquete-meta4/:clientId, que lee la carpeta, dice qué control
// puede correr con lo que llegó y guarda la corrida como cualquier otra. Por eso
// no declaran `additionalFiles`: el paquete no es un archivo del Paso 2. Ver
// specs/importador-paquete-meta4.md.
const META4_PAQUETE = {
  scope: 'sistema',
  scopeMeta: { sourceSystems: ['meta4'] },
  paquete: true,
  appliesWhen: () => true,
  tabRequired: false,
  additionalFiles: [],
  // Las columnas de sus hallazgos, para el Excel que se arma sin pantalla (D-152).
  columnas: columnasDe,
};
const META4_PAQUETE_FISCAL = { ...META4_PAQUETE, columnas: columnasFiscal };
const NOTA_PAQUETE = 'No compara importes contra la tolerancia del cliente: marca o no marca un legajo con su propio criterio, y todo sale "a revisar".';

const MARVAL_ONLY = { scope: 'cliente', scopeMeta: { clients: ['MARVAL'] } };

// Plastic Omnium Florida (OPmobility C-Power Argentina S.A.). Los códigos de
// concepto de Variaciones (899999/1000/2517/2519) son de la liquidación de este
// cliente; para otro cliente los códigos son otros. Se promueve a 'sistema'
// cuando se confirme contra un segundo cliente, igual que los de Marval (D-015).
const POF_ONLY = { scope: 'cliente', scopeMeta: { clients: ['POF'] } };

// FINADIET. El plan de cuentas contables, los centros de costo y las categorías
// patrimoniales del asiento son de este cliente: para otro cliente son otros. Se
// promueve a 'sistema' cuando un segundo cliente pida el mismo asiento y la
// tabla de cuentas ya viva entera en `controlConfigs` (mismo camino que D-015).
const FINADIET_ONLY = { scope: 'cliente', scopeMeta: { clients: ['FINADIET'] } };

// Sportline (IFSA / FGRP / RLF). El Control de Netos es del convenio de Comercio
// y de la mecánica de A CUENTA DE FUTUROS AUMENTOS con la que este cliente llega
// a un neto acordado: las alícuotas, los códigos de concepto y el acuerdo no
// remunerativo del mes son suyos. Se promueve a `scope: 'convenio'` (Comercio)
// cuando un segundo cliente pida el mismo control y se confirme que la mecánica
// del AFA es la misma — mismo camino que D-015.
const SPORTLINE_ONLY = { scope: 'cliente', scopeMeta: { clients: ['SPORTLINE'] } };

// OPmobility / Plastic Omnium **Pilar** (Axton), el otro OPmobility: el equipo lo
// trata como cliente independiente de Florida (POF, Meta4) — ver D-024. El
// código de concepto del valor hora (1010) es de la liquidación de Pilar, y la
// lógica de valor hora también: el parser del Tabulado de Axton serviría para
// cualquier cliente Axton con ese layout, pero el concepto hay que confirmarlo
// contra el archivo real de ese cliente antes de ofrecérselo. Se promueve a
// 'sistema' cuando eso pase (mismo camino que D-015).
const POP_ONLY = { scope: 'cliente', scopeMeta: { clients: ['POP'] } };

// COTY (Axton). El Paso 1 —desdoblar el "Totales de Concepto" en DEBE/HABER— es
// genérico de Axton, pero el asiento se arma con el plan de cuentas del cliente
// y con su forma de nombrar las cuentas en la liquidación. Se promueve a
// 'sistema' cuando un segundo cliente Axton pida el mismo asiento y se verifique
// contra sus archivos (mismo camino que D-015).
const COTY_ONLY = { scope: 'cliente', scopeMeta: { clients: ['COTY'] } };

// GSMA. El GTN es el informe propio de GSMA (su layout, sus Element Codes y GL
// Accounts, el 13,3 del sueldo en USD) y las asignaciones código → columna son
// de su liquidación en Axton. No hay otro cliente que lo pida.
const GSMA_ONLY = { scope: 'cliente', scopeMeta: { clients: ['GSMA'] } };

// PIANO. El asiento lleva el plan de cuentas, las funciones y los departamentos
// de este cliente. Va por `code` y no por sistema de origen a propósito: Willy
// pidió que lo vea sólo Piano, se haya dado de alta como Meta4 o como Axton.
const PIANO_ONLY = { scope: 'cliente', scopeMeta: { clients: ['PIANO'] } };

// COPETRO. El reporte Oxbow es el informe que Copetro le manda a Oxbow (su
// layout de 20 columnas, sus Party, el ART fijo de su nómina mensual). No hay
// otro cliente que lo pida.
const COPETRO_ONLY = { scope: 'cliente', scopeMeta: { clients: ['COPETRO'] } };

export const CONTROL_REGISTRY = {

  cat_x_empleados: {
    id:          'cat_x_empleados',
    // No compara importes: cruza quién está en cada archivo y tres campos de
    // texto (puesto, centro de costo, departamento). Un monto de diferencia no
    // tiene dónde aplicarse (D-069).
    ownTolerance: {
      note: 'Compara empleados y campos de texto (puesto, centro de costo, departamento), no importes.',
    },
    label:       'EE x CATEG',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Empleados por Categoría. Compara el catálogo del sistema contra el Tabulado: '
      + 'valida quién está en cada uno, diferencias de cantidad, discrepancias de campo y distribución por puesto y centro de costo.',
    help: {
      what: 'Compara la lista de empleados del sistema de RRHH contra el Tabulado. '
        + 'Detecta empleados que están en uno y no en el otro, y diferencias en puesto, centro de costo y departamento.',
      how: [
        'Bajá de M4 el Tabulado y el reporte de Empleados por Categoría.',
        'Cargalos en el Paso 2, cada uno en su casillero.',
        'Ejecutá. El sistema cruza automáticamente los legajos.',
      ],
    },
    tabRequired: true,
    additionalFiles: [
      { key: 'cat', label: 'Empleados por Categoría', fileType: 'cat_empleados' },
    ],
    run:           runCatXEmpleados,
    summarize:     summarizeCatXEmpleados,
    renderResults: renderCatXEmpleadosResults,
  },

  brutos: {
    id:          'brutos',
    label:       'Brutos — Controlar',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Cruza SAL_BASE y A_CTA_FUT_AUMEN del Reporte de Brutos contra '
      + 'las columnas configuradas en el Tabulado (SUELDO y A_CTA_FUT_AUMEN).',
    help: {
      what: 'Toma el Reporte de Brutos bajado de M4 y verifica que los valores de '
        + 'SAL_BASE y A_CTA_FUT_AUMEN coincidan con las columnas del Tabulado. '
        + 'Muestra en rojo los empleados con diferencias.',
      how: [
        'Bajá de M4 el Tabulado y el Reporte de Brutos.',
        'Cargalos en el Paso 2, cada uno en su casillero.',
        'En el panel de configuración indicá qué columnas del Tabulado corresponden a Sueldo básico y A cuenta de futuros aumentos.',
        'Ejecutá.',
      ],
    },
    group:       { id: 'brutos', label: 'Brutos', mode: 'Controlar', primary: true },
    tabRequired: true,
    additionalFiles: [
      { key: 'brutos', label: 'Reporte de Brutos', fileType: 'brutos_file' },
    ],
    // Columnas del Tabulado que piden Brutos, GS Pers y NR. La comparten los 6
    // controles (clave histórica 'brutos_tab_config'), su panel es bespoke
    // (renderTabExtraConfig) y no viaja como `mappingKey` porque se mergea
    // dentro de `mapping.tab` junto al mapeo del propio archivo.
    config: [{ key: 'brutos_tab_config', stateKey: 'tabExtraConfig', personalFields: [], default: () => ({}) }],
    run:           runBrutos,
    summarize:     summarizeBrutos,
    renderResults: renderBrutosResults,
  },

  brutos_reporte: {
    id:          'brutos_reporte',
    label:       'Brutos — Generar Reporte',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Genera el Reporte de Brutos directamente desde el Tabulado, '
      + 'sin necesitar el archivo de Brutos.',
    help: {
      what: 'Genera el archivo de Brutos directamente desde el Tabulado, '
        + 'sin necesitar bajar el reporte de M4. '
        + 'Útil para armar el archivo en el formato estándar.',
      how: [
        'En el panel de configuración del Paso 2 indicá qué columnas del Tabulado corresponden a Sueldo básico y A cuenta de futuros aumentos.',
        'Ejecutá.',
        'Descargá el .xlsx generado desde el resultado.',
      ],
    },
    group:       { id: 'brutos', label: 'Brutos', mode: 'Generar Reporte' },
    tabRequired: true,
    additionalFiles: [],
    // Columnas del Tabulado que piden Brutos, GS Pers y NR. La comparten los 6
    // controles (clave histórica 'brutos_tab_config'), su panel es bespoke
    // (renderTabExtraConfig) y no viaja como `mappingKey` porque se mergea
    // dentro de `mapping.tab` junto al mapeo del propio archivo.
    config: [{ key: 'brutos_tab_config', stateKey: 'tabExtraConfig', personalFields: [], default: () => ({}) }],
    run:           runBrutosReporte,
    summarize:     summarizeBrutosReporte,
    renderResults: renderBrutosReporteResults,
  },

  gs_pers: {
    id:          'gs_pers',
    label:       'GS Pers — Controlar',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Cruza GTOS_PERSONALES y DTO_COCHERA del Reporte de Gastos Personales y Cochera '
      + 'contra las columnas configuradas en el Tabulado.',
    help: {
      what: 'Toma el Reporte de Gastos Personales y Cochera de M4 y compara los valores de '
        + 'GTOS_PERSONALES y DTO_COCHERA contra las columnas del Tabulado. '
        + 'Muestra en rojo los empleados con diferencias.',
      how: [
        'Bajá de M4 el Tabulado y el Reporte de Gastos Personales y Cochera.',
        'Cargalos en el Paso 2, cada uno en su casillero.',
        'En el panel de configuración indicá qué columnas del Tabulado corresponden a GTOS_PERSONALES y DTO_COCHERA.',
        'Ejecutá.',
      ],
    },
    group:       { id: 'gs_pers', label: 'GS Pers', mode: 'Controlar', primary: true },
    tabRequired: true,
    additionalFiles: [
      { key: 'gs_pers', label: 'Reporte de GS Pers', fileType: 'gs_pers_file' },
    ],
    // Columnas del Tabulado que piden Brutos, GS Pers y NR. La comparten los 6
    // controles (clave histórica 'brutos_tab_config'), su panel es bespoke
    // (renderTabExtraConfig) y no viaja como `mappingKey` porque se mergea
    // dentro de `mapping.tab` junto al mapeo del propio archivo.
    config: [{ key: 'brutos_tab_config', stateKey: 'tabExtraConfig', personalFields: [], default: () => ({}) }],
    run:           runGsPers,
    summarize:     summarizeGsPers,
    renderResults: renderGsPersResults,
  },

  gs_pers_reporte: {
    id:          'gs_pers_reporte',
    label:       'GS Pers — Generar Reporte',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Genera el Reporte de Gastos Personales y Cochera directamente desde el Tabulado.',
    help: {
      what: 'Genera el archivo de GS Pers directamente desde el Tabulado, '
        + 'sin necesitar bajar el reporte de M4.',
      how: [
        'En el panel de configuración del Paso 2 indicá qué columnas del Tabulado corresponden a GTOS_PERSONALES y DTO_COCHERA.',
        'Ejecutá.',
        'Descargá el .xlsx generado desde el resultado.',
      ],
    },
    group:       { id: 'gs_pers', label: 'GS Pers', mode: 'Generar Reporte' },
    tabRequired: true,
    additionalFiles: [],
    // Columnas del Tabulado que piden Brutos, GS Pers y NR. La comparten los 6
    // controles (clave histórica 'brutos_tab_config'), su panel es bespoke
    // (renderTabExtraConfig) y no viaja como `mappingKey` porque se mergea
    // dentro de `mapping.tab` junto al mapeo del propio archivo.
    config: [{ key: 'brutos_tab_config', stateKey: 'tabExtraConfig', personalFields: [], default: () => ({}) }],
    run:           runGsPersReporte,
    summarize:     summarizeGsPersReporte,
    renderResults: renderGsPersReporteResults,
  },

  nr: {
    id:          'nr',
    label:       'Control NR — Controlar',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Cruza los 19 conceptos No Remunerativos del Reporte de M4 contra '
      + 'las columnas configuradas en el Tabulado (Indemnizatorios y Otros NR).',
    help: {
      what: 'Controla que los 19 conceptos no remunerativos queden cargados '
        + 'correctamente en el Tabulado, comparando el Reporte de M4 contra los valores '
        + 'del Tabulado. Agrupa los conceptos en Indemnizatorios y Otros NR.',
      how: [
        'Bajá de M4 el Tabulado y el Reporte de NR.',
        'Cargalos en el Paso 2, cada uno en su casillero.',
        'En el panel de configuración indicá la columna del Tabulado de cada uno de los 19 conceptos, o marcá ⊘ si tu Tabulado no lo trae.',
        'Ejecutá. Las diferencias se muestran en rojo.',
      ],
    },
    group:       { id: 'nr', label: 'Control NR', mode: 'Controlar', primary: true },
    tabRequired: true,
    additionalFiles: [
      { key: 'nr', label: 'Reporte de NR', fileType: 'nr_file' },
    ],
    // Columnas del Tabulado que piden Brutos, GS Pers y NR. La comparten los 6
    // controles (clave histórica 'brutos_tab_config'), su panel es bespoke
    // (renderTabExtraConfig) y no viaja como `mappingKey` porque se mergea
    // dentro de `mapping.tab` junto al mapeo del propio archivo.
    config: [{ key: 'brutos_tab_config', stateKey: 'tabExtraConfig', personalFields: [], default: () => ({}) }],
    run:           runNr,
    summarize:     summarizeNr,
    renderResults: renderNrResults,
  },

  nr_reporte: {
    id:          'nr_reporte',
    label:       'Control NR — Generar Reporte',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Genera el Reporte de No Remunerativos directamente desde el Tabulado, '
      + 'sin necesitar el archivo de M4.',
    help: {
      what: 'Genera el archivo de NR directamente desde el Tabulado con los 19 conceptos '
        + 'no remunerativos. Para ejecutar, cada concepto necesita su columna: el que tu Tabulado no trae '
        + 'se marca con ⊘ y sale vacío en el reporte.',
      how: [
        'En el panel de configuración del Paso 2 indicá la columna del Tabulado de cada uno de los 19 conceptos, o marcá ⊘ si tu Tabulado no lo trae.',
        'Ejecutá.',
        'Descargá el .xlsx generado desde el resultado.',
      ],
    },
    group:       { id: 'nr', label: 'Control NR', mode: 'Generar Reporte' },
    tabRequired: true,
    additionalFiles: [],
    // Columnas del Tabulado que piden Brutos, GS Pers y NR. La comparten los 6
    // controles (clave histórica 'brutos_tab_config'), su panel es bespoke
    // (renderTabExtraConfig) y no viaja como `mappingKey` porque se mergea
    // dentro de `mapping.tab` junto al mapeo del propio archivo.
    config: [{ key: 'brutos_tab_config', stateKey: 'tabExtraConfig', personalFields: [], default: () => ({}) }],
    run:           runNrReporte,
    summarize:     summarizeNrReporte,
    renderResults: renderNrReporteResults,
  },


  rend_vs_tabu: {
    id:          'rend_vs_tabu',
    label:       'Rendimiento vs Tabulado',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Cruza el Reporte de Rendimiento contra el Tabulado agrupado por centro de costo. '
      + 'Compara PRECIO, ASIG. ESTÍMULO, RETIROS, CARGAS SS, PROV. MES, PROV. CCSS MES, FAL y COSTO TOTAL.',
    help: {
      what: 'Toma el Reporte de Rendimiento (resumen de costos por CC de M4) y lo contrasta '
        + 'contra el Tabulado agrupado por centro de costo. Muestra diferencia por columna y por CC. '
        + 'FAL sale del concepto 6097 y RETIROS de 9200 + 9205.',
      how: [
        'Bajá de M4 el Tabulado y el Reporte de Rendimiento.',
        'Cargalos en el Paso 2, cada uno en su casillero.',
        '(Opcional) Cargá el Tabulado de la otra empresa en su casillero: el reporte trae a las dos '
          + 'juntas, y sin ese Tabulado sus RETIROS salen sin comparar.',
        'Ejecutá. Las diferencias se muestran en rojo.',
      ],
    },
    tabRequired: true,
    additionalFiles: [
      { key: 'rend', label: 'Reporte de Rendimiento', fileType: 'rend_file' },
      // `shared`: con Rend x EE en la misma corrida se sube una sola vez.
      { key: 'tab2', label: 'Tabulado — la otra empresa (01 o 03, opcional)',
        fileType: 'tab_otra_empresa_file', optional: true, shared: true },
    ],
    // Agrupación de conceptos de Rendimiento. La comparten Rend vs Tabulado y
    // Rend x EE, que son quienes la editan y la guardan; Rend vs Asiento la lee.
    config: [{ key: 'rendvstabu_concept_grouping', stateKey: 'rendVsTabuGrouping', personalFields: [],
               default: () => null, mappingKey: 'conceptGrouping' }],
    run:           runRendVsTabu,
    summarize:     summarizeRendVsTabu,
    renderResults: renderRendVsTabuResults,
  },

  rend_vs_asiento: {
    id:          'rend_vs_asiento',
    label:       'Rendimiento vs Asiento',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Cruza el Reporte de Rendimiento de M4 contra la Contabilidad Desglosada (CONTA). '
      + 'Agrupa CONTA por CC × categoría (Σ Debe − Σ Haber) y compara contra el Rendimiento.',
    help: {
      what: 'Toma el Reporte de Rendimiento (resumen de costos por CC de M4) y lo contrasta '
        + 'contra la Contabilidad Desglosada. Cada fila de CONTA se clasifica por su cuenta contable '
        + '(la PROV. CCSS MES, por su concepto) en PRECIO / ASIG. ESTÍMULO / CARGAS SS / PROV. MES / PROV. CCSS MES, '
        + 'se suma DEBE − HABER y se junta por centro de costo: primero por código y después por nombre. '
        + 'Opcionalmente, un archivo CC x Empleado dice de qué área es cada persona de los centros que el '
        + 'Rendimiento reparte entre varias. El FAL se compara por total: el '
        + 'asiento lo carga sin centro de costo.',
      how: [
        'Bajá el Reporte de Rendimiento de M4.',
        'Bajá de M4 la Contabilidad Desglosada del período.',
        'Cargá los dos en el Paso 2. El CC x Empleado es opcional: sirve si hay centros de costo que se reparten persona por persona.',
        'Ejecutá. Las diferencias (CONTA − Rend) se muestran en rojo.',
      ],
    },
    tabRequired: false,
    additionalFiles: [
      // rerenderOnLoad: con el Rendimiento cargado, el editor ofrece sus áreas
      // como destino de los legajos que van a otra área (D-103).
      // flow 'multi': el mes puede venir partido en varios reportes (uno por
      // empresa o convenio); se suben juntos y `runRendVsAsiento` suma cada CC
      // (D-109). Sólo en este control: Rend vs Tabulado lo sigue pidiendo de a uno.
      { key: 'rend',  label: 'Reporte de Rendimiento',          fileType: 'rend_file', rerenderOnLoad: true, flow: 'multi' },
      // rerenderOnLoad: con CONTA cargada, el editor de config de abajo puede mostrar
      // el nombre de cada cuenta y concepto al lado de su código.
      { key: 'conta', label: 'Contabilidad Desglosada',         fileType: 'conta_file', rerenderOnLoad: true },
      // avisoSinArchivo: con centros "por persona" declarados (Directores) el
      // listado deja de ser opcional de verdad; el casillero lo dice antes de
      // ejecutar en vez de que el analista se entere en los resultados.
      { key: 'ccXEe', label: 'CC x Empleado (opcional)',         fileType: 'cc_x_ee_file', optional: true,
        avisoSinArchivo: (state) => avisoSinListadoPorPersona(state.rvaConfig) },
    ],
    config: [
      // Lee la agrupación de conceptos pero no la edita ni la guarda: de eso se
      // encargan Rend vs Tabulado y Rend x EE. Sin `readOnly`, correr sólo este
      // control persistiría una agrupación que su pantalla nunca mostró.
      { key: 'rendvstabu_concept_grouping', stateKey: 'rendVsTabuGrouping', personalFields: [],
        default: () => null, mappingKey: 'conceptGrouping', readOnly: true },
      { key: 'rva_config', stateKey: 'rvaConfig', personalFields: ['legajoAreas'], mappingKey: 'rvaConfig',
        default: () => JSON.parse(JSON.stringify(DEFAULT_RVA_CONFIG)),
        editor: renderRendVsAsientoConfigEditor,
        // Con la CONTA cargada, cada clasificación puede decir cuántas filas
        // matchea de verdad ("✓ 1.240 filas" / "⚠ sin match") y mostrar hasta
        // dos nombres reales de cuenta como muestra. Sin CONTA no se cuenta
        // nada: el editor lo dice en vez de mostrar un 0 que parecería un
        // código equivocado.
        editorProps: (state) => {
          const contaRows = state.controlFiles?.rend_vs_asiento?.conta?.parsedRows || [];
          const accountStats = {}, conceptStats = {};
          const sumar = (stats, code, name) => {
            if (!code) return;
            const st = stats[code] || (stats[code] = { rows: 0, names: [] });
            st.rows++;
            if (name && st.names.length < 2 && !st.names.includes(name)) st.names.push(name);
          };
          for (const r of contaRows) {
            if (r.sin_cc) continue;   // no entran en ninguna clasificación por centro
            sumar(accountStats, String(r.cuenta_contab || '').trim(), String(r.n_cuenta_contable || '').trim());
            sumar(conceptStats, String(r.id_concepto || '').trim(),   String(r.nombre_largo || '').trim());
          }
          // Para los legajos que van a otra área (D-103): las áreas del
          // Rendimiento cargado y el nombre de cada legajo según la CONTA (sólo
          // se muestra al lado, no se guarda).
          const legajoKeyMode = state.client?.legajoKeyMode || DEFAULT_LEGAJO_KEY_MODE;
          const legajoKeyOf = makeLegajoKey(legajoKeyMode);
          const nombrePorLegajo = {};
          for (const r of contaRows) {
            const k = legajoKeyOf(r.id_empleado);
            if (!k || nombrePorLegajo[k]) continue;
            const nombre = [String(r.apellido_1 || '').trim(), String(r.nombre || '').trim()].filter(Boolean).join(', ');
            if (nombre) nombrePorLegajo[k] = nombre;
          }
          const rend = state.controlFiles?.rend_vs_asiento?.rend;
          const colArea = rend?.mapping?.ccNameColumn;
          const areasRendimiento = (rend?.parsedRows?.length && colArea)
            ? [...new Set(rend.parsedRows
              .map(r => String(r[colArea] ?? '').trim())
              .filter(n => n && !n.toLowerCase().startsWith('total')))]
            : null;
          return {
            accountStats, conceptStats, contaCargada: contaRows.some(r => !r.sin_cc),
            areasRendimiento, nombrePorLegajo, legajoKeyMode,
          };
        },
      },
    ],
    run:           runRendVsAsiento,
    summarize:     summarizeRendVsAsiento,
    renderResults: renderRendVsAsientoResults,
  },

  // Neteo del asiento (Marval): arma el asiento del mes desde la Contabilidad
  // Desglosada y junta en una línea el Debe y el Haber de la misma cuenta,
  // dimensión y centro de costo. Pedido de Marval, reglas de Guille del
  // 26/11/2026 — ver specs/neteo-asiento-marval.md.
  neteo_asiento_marval: {
    id:          'neteo_asiento_marval',
    // Netea al centavo y no compara importes contra un umbral: el monto de
    // diferencia del cliente no le cambia nada (D-069).
    ownTolerance: {
      note: 'Netea al centavo y no compara contra un umbral: la tolerancia no lo toca.',
    },
    label:       'Neteo del asiento',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Arma el asiento contable del mes desde la Contabilidad Desglosada de Meta4 y junta en una '
      + 'sola línea el Debe y el Haber de la misma cuenta, dimensión y centro de costo. Las cuentas de pasivo '
      + 'y las líneas sin dimensión quedan abiertas.',
    help: {
      what: 'Reemplaza la tabla dinámica del asiento y el neteo a mano. Cuando una cuenta tiene importe al '
        + 'Debe y al Haber con la misma dimensión y el mismo centro de costo, deja una sola línea con la '
        + 'diferencia. Antes controla la regla de centros de costo: si no se cumple, no deja descargar.',
      how: [
        'Bajá de Meta4 la Contabilidad Desglosada del período.',
        'Cargala en el Paso 2 y revisá en "Neteo del asiento" el dígito de las cuentas de pasivo y el centro compartido.',
        'Ejecutá y mirá el Resumen: si frena, corregí lo que dice en Meta4 y volvé a bajar la desglosada.',
        'Descargá el asiento neteado desde "⬇ Exportar" en la solapa Planilla.',
      ],
    },
    group:       { id: 'neteo_asiento_marval', label: 'Neteo del asiento', mode: 'Generar Reporte', primary: true },
    tabRequired: false,
    additionalFiles: [
      { key: 'conta_neteo', label: 'Contabilidad Desglosada de Meta4', fileType: 'conta_neteo_file' },
    ],
    config: [{ key: 'neteo_asiento_marval_config', stateKey: 'neteoAsientoConfig', personalFields: [],
               mappingKey: 'neteoAsientoConfig',
               // `null` = nunca se configuró: el control cae a sus valores
               // iniciales ("2" y "13"). No se manda la semilla para que "sin
               // configurar" y "configurado igual a la semilla" no se vuelvan
               // indistinguibles (D-035).
               default: () => null,
               mappingValue: (state) => state.neteoAsientoConfig || null,
               editor: renderNeteoAsientoMarvalConfigEditor,
               openByDefault: false }],
    run:           runNeteoAsientoMarval,
    summarize:     summarizeNeteoAsientoMarval,
    renderResults: renderNeteoAsientoMarvalResults,
  },

  rend_x_ee: {
    id:          'rend_x_ee',
    label:       'Rendimiento x EE',
    ...MARVAL_ONLY,
    appliesWhen: () => true,
    description: 'Cruza el Costo Total por empleado del reporte de M4 contra el Costo Total '
      + 'calculado desde el Tabulado (PRECIO + ASIG. ESTÍMULO + RETIROS + CARGAS SS + PROV. MES + PROV. CCSS MES + FAL).',
    help: {
      what: 'Toma el Reporte de Costo Total por empleado de M4 (Legajo + Costo Total) y lo contrasta '
        + 'contra el Costo Total calculado desde el Tabulado: por cada legajo suma los 6 totalizadores '
        + 'de Rend vs Tabulado usando la misma agrupación de conceptos, más RETIROS (conceptos 9200 + 9205, '
        + 'lo que cobra la gente de la empresa 03). La columna Dif muestra '
        + 'Reporte − Calculado; las diferencias se pintan en rojo.',
      how: [
        'Bajá de M4 el Tabulado y el Reporte de Costo Total por empleado.',
        'Cargalos en el Paso 2, cada uno en su casillero.',
        '(Opcional) Cargá el Tabulado de la otra empresa en su casillero: el reporte trae a la gente '
          + 'de las dos empresas juntas, y sin ese Tabulado sus legajos salen sin comparar.',
        '(Opcional) Ajustá la agrupación de conceptos — es la misma que usa Rend vs Tabulado.',
        'Ejecutá. Las diferencias se muestran en rojo dentro de la columna Dif.',
      ],
    },
    tabRequired: true,
    additionalFiles: [
      { key: 'costoTotal', label: 'Reporte de Costo Total (por empleado)', fileType: 'costo_total_file' },
      // La otra empresa del cliente (Marval liquida por la 01 y la 03, y el
      // reporte trae a las dos juntas). Da igual cuál va en el Tabulado
      // principal y cuál acá: no hay lógica de empresa, a propósito (Willy,
      // 2026-10-13). Opcional: sin él el control corre y avisa que los legajos
      // de la otra empresa quedan sin comparar (D-036).
      { key: 'tab2', label: 'Tabulado — la otra empresa (01 o 03, opcional)',
        fileType: 'tab_otra_empresa_file', optional: true, shared: true },
    ],
    // Agrupación de conceptos de Rendimiento. La comparten Rend vs Tabulado y
    // Rend x EE, que son quienes la editan y la guardan; Rend vs Asiento la lee.
    config: [{ key: 'rendvstabu_concept_grouping', stateKey: 'rendVsTabuGrouping', personalFields: [],
               default: () => null, mappingKey: 'conceptGrouping' }],
    run:           runRendXEe,
    summarize:     summarizeRendXEe,
    renderResults: renderRendXEeResults,
  },

  agrupadores: {
    id:          'agrupadores',
    label:       'Cruce por Agrupadores',
    scope:       'general',
    scopeMeta:   {},
    appliesWhen: () => true,
    // PENDIENTE (2026-08-14, Willy): no se muestra todavía en el Paso 1 — no
    // hay un archivo de Nómina Maestra predeterminado para ningún cliente
    // todavía. Sacar `hidden` cuando eso esté definido. Ver scope.js.
    hidden:      true,
    description: 'Cruza la Nómina Maestra contra un archivo Resumen del mismo período, sumando los '
      + 'conceptos de cada agrupador configurado para el cliente y marcando las diferencias por legajo. '
      + 'No usa el Tabulado como pivote (a diferencia del resto de los controles).',
    help: {
      what: 'Reemplaza el cruce manual entre la Nómina Maestra y un Resumen: agrupa los conceptos '
        + 'según los agrupadores del cliente (ver "Agrupadores" en el menú "⋯" de cada cliente) y '
        + 'compara los totales por legajo entre ambos archivos.',
      how: [
        'Cargá la Nómina Maestra exportada de Meta4.',
        'Cargá el archivo Resumen del mismo período — el formato Largo (una fila por concepto) o el '
          + 'Tabulado Horizontal (mismo formato que la nómina), el que corresponda.',
        'Elegí qué agrupadores incluir y ajustá los umbrales si hace falta.',
        'Ejecutá. Las diferencias se muestran por agrupador y por legajo.',
      ],
    },
    tabRequired: false,
    // El único control con umbral porcentual y con "marcar los que están de un
    // lado y no del otro": tiene los dos lados del cruce fila a fila, así que el
    // porcentaje tiene un "sobre cuánto" claro. Los tres se editan juntos en su
    // panel — separar el monto del porcentaje dejaría media regla en cada lado
    // (D-069).
    ownTolerance: {
      from: (mapping) => mapping?.agrupadoresConfig?.thresholds?.absoluteAmount,
      note: 'El monto, el porcentaje y los legajos que faltan de un lado se editan '
        + 'juntos en "Agrupadores y umbrales".',
    },
    // El Resumen puede venir en 2 formatos distintos (a diferencia del resto de los
    // additionalFiles, que tienen un fileType fijo). En vez de un selector de tipo en
    // runtime (que el registry no soporta), se declaran los dos como additionalFiles
    // opcionales — el analista sube el que tenga, y run() usa el que haya llegado
    // (ver agrupadores.js). controlsWizard.js exige "al menos uno de los dos" con un
    // caso puntual en canGoNext, igual que otros controles validan sus propios extras.
    additionalFiles: [
      { key: 'nomina',          label: 'Nómina Maestra',                                    fileType: 'nomina_maestra' },
      { key: 'resumenLargo',    label: 'Resumen — Formato Largo (opcional)',                fileType: 'resumen_largo_excel', optional: true },
      { key: 'resumenTabulado', label: 'Resumen — Formato Tabulado Horizontal (opcional)',  fileType: 'resumen_tabulado_horizontal', optional: true },
    ],
    config: [{ key: 'agrupadores_config', stateKey: 'agrupadoresConfig', personalFields: [],
               mappingKey: 'agrupadoresConfig',
               default: () => JSON.parse(JSON.stringify(DEFAULT_AGRUPADORES_CONFIG)),
               mappingValue: (state) => state.agrupadoresConfig || {},
               editor: renderAgrupadoresConfigEditor,
               openByDefault: true,
               // El editor cambia qué agrupadores entran, y eso decide si se
               // puede avanzar — por eso su onChange redibuja la nav (lo hace el
               // wizard al ver `affectsNav`).
               affectsNav: true,
               editorProps: (state) => ({ groupers: state.groupers, clientId: state.clientId }) }],
    run:           runAgrupadores,
    summarize:     summarizeAgrupadores,
    renderResults: renderAgrupadoresResults,
  },

  // Primer control construido sobre un archivo de Axton (los otros 11 son de
  // reportes Meta4). El export `contacred` tiene el mismo formato en todas las
  // cuentas de Axton, así que arranca directo como control de sistema y no como
  // control de un cliente puntual. Ver specs/control-acreditaciones-axton.md.
  acreditaciones_reporte: {
    id:          'acreditaciones_reporte',
    // El reporte tiene que cerrar EXACTO contra el archivo de origen — es plata
    // que el banco va a acreditar. Ese cuadre mide siempre al centavo (D-069).
    ownTolerance: {
      note: 'Cierra al centavo contra el TOTAL GENERAL del archivo de Axton: es lo que el banco va a acreditar.',
    },
    label:       'Acreditaciones — Generar Reporte',
    scope:       'sistema',
    scopeMeta:   { sourceSystems: ['axton'] },
    appliesWhen: () => true,
    description: 'Ordena las acreditaciones del mes del export de Axton en un archivo limpio: '
      + 'una hoja por acreditación (tipo de liquidación × fecha) más una hoja CONTROL que las '
      + 'lista con su total y cierra contra el TOTAL GENERAL del archivo.',
    help: {
      what: 'Toma el export de Acreditaciones de Axton (una fila por legajo y liquidación) y lo '
        + 'parte en una hoja por acreditación real: cada tipo de liquidación en cada fecha de '
        + 'acreditación, mergeando los listados del mismo pago. La hoja CONTROL numera las listas '
        + 'con su fecha y total, y cierra con fórmulas contra el TOTAL GENERAL del archivo de Axton.',
      how: [
        'Bajá el export de Acreditaciones (contacred) del período desde Axton.',
        'Cargalo en el Paso 2 cuando te lo pida.',
        '(Opcional) Si el cliente tiene más de una empresa, elegí en "Opciones del reporte" si las listas se separan por empresa.',
        'Ejecutá y descargá el .xlsx desde el resultado.',
      ],
    },
    group:       { id: 'acreditaciones', label: 'Acreditaciones', mode: 'Generar Reporte', primary: true },
    tabRequired: false,
    additionalFiles: [
      { key: 'acreditaciones', label: 'Acreditaciones (export de Axton)', fileType: 'acreditaciones_file' },
    ],
    config: [{ key: 'acreditaciones_config', stateKey: 'acreditacionesConfig', personalFields: [],
               mappingKey: 'acreditacionesConfig',
               default: () => ({ ...DEFAULT_ACREDITACIONES_CONFIG }),
               mappingValue: (state) => state.acreditacionesConfig || { ...DEFAULT_ACREDITACIONES_CONFIG },
               editor: renderAcreditacionesConfigEditor,
               openByDefault: false }],
    run:           runAcreditacionesReporte,
    summarize:     summarizeAcreditacionesReporte,
    renderResults: renderAcreditacionesReporteResults,
  },

  // Segundo control Axton del proyecto, después de acreditaciones (D-021). Control
  // de generación: arma el archivo mensual de Acumuladores de Ganancias desde los
  // crudos repacumuladores, sin comparar nada contra el Tabulado. Ver
  // specs/control-acumuladores-ganancias.md.
  acumuladores_ganancias: {
    id:          'acumuladores_ganancias',
    // No es un cruce de dos archivos: lee los acumuladores y muestra chequeos de
    // coherencia sobre un solo lado, cada uno con su propio criterio (D-069).
    ownTolerance: {
      note: 'No cruza dos archivos: son chequeos de coherencia sobre los acumuladores, cada uno con su criterio.',
    },
    label:       'Acumuladores Ganancias',
    scope:       'sistema',
    scopeMeta:   { sourceSystems: ['axton'] },
    appliesWhen: () => true,
    description: 'Genera el archivo mensual de Acumuladores de Ganancias desde los crudos repacumuladores '
      + 'de Axton (uno por mes de la ventana del SAC teórico), con la doceava parte y el acumulado del año.',
    help: {
      what: 'Reemplaza las dos tablas dinámicas encadenadas y el VLOOKUP que hoy arma el analista a mano: '
        + 'toma un crudo repacumuladores por cada mes que entra en el cálculo del SAC teórico (con RG 4030, desde el '
        + 'inicio del semestre; con RG 4003, desde enero) y arma la hoja del mes de proceso más la hoja DATOS con el '
        + 'acumulado del año.',
      how: [
        'Elegí el régimen (RG 4003 o RG 4030) en "Régimen y códigos de acumulador".',
        'Bajá de Axton un crudo repacumuladores por cada mes de la ventana. Trae sólo el acumulado al mes anterior: pegale abajo '
          + 'los valores de ese mes, del detalle de acumuladores por liquidación (Legajo, Nro y Valor, con Operacion vacía). Subilos todos juntos.',
        'Revisá el período detectado de cada archivo y corregilo si no coincide con el mes de los datos.',
        'Ejecutá y descargá el .xlsx (hojas MM-AAAA y DATOS) desde el resultado.',
      ],
    },
    tabRequired: false,
    additionalFiles: [
      { key: 'acumuladores', label: 'Acumuladores (export repacumuladores de Axton) — uno por mes', fileType: 'acumuladores_file' },
    ],
    config: [{ key: 'acumuladores_config', stateKey: 'acumuladoresConfig', personalFields: [],
               mappingKey: 'acumuladoresConfig',
               default: () => JSON.parse(JSON.stringify(DEFAULT_ACUMULADORES_CONFIG)),
               mappingValue: (state) => state.acumuladoresConfig || { ...DEFAULT_ACUMULADORES_CONFIG },
               editor: renderAcumuladoresConfigEditor,
               openByDefault: true }],
    run:           runAcumuladoresGanancias,
    summarize:     summarizeAcumuladoresGanancias,
    renderResults: renderAcumuladoresResults,
  },

  // Tercer control Axton de generación, y el primero de la familia de Novedades
  // (N1 de specs/familia-novedades-axton.md, D-070): arma el importador
  // `F2_Consolidada` desde la planilla de novedades del cliente, en vez de
  // controlar a posteriori que la transcripción a mano haya salido bien.
  novedades_importador: {
    id:          'novedades_importador',
    // No cruza dos archivos de dos sistemas: arma uno y lo cuadra contra el dato
    // del que salió (la planilla, y el importador ya armado si el analista lo
    // carga). Los dos lados son el mismo dato del mismo mes, así que eso cierra
    // al centavo — no es una diferencia de criterio del analista (D-069).
    ownTolerance: {
      note: 'Cierra al centavo contra la planilla y contra el importador ya armado: son chequeos de armado, no diferencias de criterio.',
    },
    label:       'Importador de Novedades — Generar Reporte',
    scope:       'sistema',
    scopeMeta:   { sourceSystems: ['axton'] },
    appliesWhen: () => true,
    description: 'Arma el importador F2_Consolidada de Axton desde la planilla de novedades del '
      + 'cliente, con el formato de celda cantidad$importe, y muestra qué entra y qué quedó afuera '
      + 'antes de descargarlo.',
    help: {
      what: 'Toma la planilla de novedades del cliente (la familia ExpNov de Axton), consolida por '
        + 'legajo y arma el importador F2_Consolidada listo para subir. Antes de descargarlo muestra qué '
        + 'va a entrar —legajos, conceptos y totales por concepto— y qué quedó afuera y por qué: columnas '
        + 'sin código de concepto, filas sin legajo, valores que no son un número. El período lo declarás '
        + 'vos en el selector de la app: la fecha del archivo puede ser la de la plantilla original.',
      how: [
        'Cargá la planilla de novedades del cliente en el Paso 2. Si hay una por unidad organizativa, cargalas todas juntas: sale un importador por cada una.',
        'En «Conceptos y unidad organizativa del importador» resolvé las columnas que no traen código y decí qué conceptos son plata y cuáles no van. Si cargaste el importador ya armado, la app te lo propone.',
        '(Opcional) Si el importador ya se armó a mano, cargalo también: el control te dice qué difiere contra el que arma la app.',
        'Ejecutá y revisá en el resultado qué entra al importador y qué quedó afuera.',
        'Descargá el .xlsx del importador desde el resultado.',
      ],
    },
    group:       { id: 'novedades_importador', label: 'Importador de Novedades', mode: 'Generar Reporte', primary: true },
    tabRequired: false,
    additionalFiles: [
      // rerenderOnLoad: las columnas de la planilla son lo que ofrece el panel
      // de conceptos de abajo, así que el paso se redibuja al cargarla.
      // flow 'multi': hay clientes que cargan una planilla por unidad organizativa (SIASA, cuatro). Van juntas y sale un
      // importador por cada una (D-175). El importador ya armado, igual.
      { key: 'novedades', label: 'Planilla de novedades del cliente', fileType: 'novedades_axton_file',
        rerenderOnLoad: true, flow: 'multi' },
      // Opcional: el importador que ya se armó a mano. Sin él, el control genera
      // el F2 y no compara nada; con él, dice qué difiere entre lo que arma la
      // app y lo que se subió — incluido el legajo que está en la planilla del
      // cliente y no llegó al importador, que es el caso que originó el frente
      // (SIASA Aguas y Gaseosas 07/2026). Mismo criterio que el reporte de
      // variaciones de Axton en pop_variaciones.
      { key: 'f2Armado', label: 'Importador F2 ya armado (opcional)', fileType: 'f2_armado_file',
        // rerenderOnLoad: con él, el panel de abajo propone qué hacer con cada concepto (D-176).
        optional: true, flow: 'multi', rerenderOnLoad: true },
    ],
    config: [{ key: 'novedades_importador_config', stateKey: 'novedadesImportadorConfig', personalFields: [],
               mappingKey: 'novedadesConfig',
               default: () => DEFAULT_NOVEDADES_CONFIG(),
               mappingValue: (state) => state.novedadesImportadorConfig || DEFAULT_NOVEDADES_CONFIG(),
               editor: renderNovedadesImportadorConfigEditor,
               editorProps: (state) => ({
                 meta: state.controlFiles?.novedades_importador?.novedades?.parseMetadata || null,
                 // El catálogo de conceptos del cliente, si lo cargó: es lo que
                 // le permite al panel SUGERIR el código de una columna que sólo
                 // trae nombre en criollo. Sugerir, no decidir (D-039).
                 catalogRows: state.catalog?.rows || [],
                 novRows: state.controlFiles?.novedades_importador?.novedades?.parsedRows || [],
                 f2Rows:  state.controlFiles?.novedades_importador?.f2Armado?.parsedRows || [],
                 f2Meta:  state.controlFiles?.novedades_importador?.f2Armado?.parseMetadata || null,
                 legajoKeyMode: state.client?.legajoKeyMode,
               }),
               // Se abre solo cuando hay algo que resolver: una columna con
               // datos y sin código no puede pasar desapercibida (D-070).
               openByDefault: (state) => {
                 const planilla = state.controlFiles?.novedades_importador?.novedades;
                 const cfg = state.novedadesImportadorConfig || {};
                 return columnasConDatos(planilla?.parseMetadata, cfg).length > 0
                   || conceptosQueParecenPlata(novedadesConCodigo(planilla?.parsedRows, planilla?.parseMetadata, cfg), cfg.tratamiento).length > 0;
               } }],
    run:           runNovedadesImportador,
    summarize:     summarizeNovedadesImportador,
    renderResults: renderNovedadesImportadorResults,
  },

  // Cuarto control Axton, y el segundo de la familia de Novedades (N2 de
  // specs/familia-novedades-axton.md, D-070): el que cierra el circuito. Toma el
  // importador que se subió a Axton —idealmente el que generó y validó N1— y lo
  // cruza contra lo que efectivamente se liquidó.
  //
  // Grupo propio y NO el de `novedades_importador`: ése es un grupo cuyo modo es
  // "Generar Reporte"; N2 no es otra forma del mismo cruce sino otro control, con
  // otros archivos. Con el grupo compartido, el checklist los mostraría como dos
  // modos alternativos del mismo ítem y correr uno taparía al otro.
  novedades_liquidacion: {
    id:          'novedades_liquidacion',
    label:       'Novedades vs Liquidación',
    scope:       'sistema',
    scopeMeta:   { sourceSystems: ['axton'] },
    appliesWhen: () => true,
    description: 'Cruza el importador de novedades del período contra el Tabulado de Axton y el '
      + 'reporte de Totales de Concepto, legajo por legajo y concepto por concepto, comparando '
      + 'cantidad e importe cuando los dos lados los traen.',
    help: {
      what: 'Compara lo que se pidió liquidar —el importador de novedades del mes— contra lo que '
        + 'efectivamente se liquidó. Cada legajo y concepto cae en una de cuatro bandas: coincide, '
        + 'difiere, no comparable (por ejemplo, la novedad vino en horas y el Tabulado no trae '
        + 'cantidades) o sin contraparte. Si el Tabulado no trae el concepto en una columna propia, lo compara '
        + 'contra el reporte de Totales de Concepto; si tampoco está ahí, sale «sin contraparte». Lo que no se puede '
        + 'comparar sale listado con el motivo y el control no sale en verde, salvo lo que marcaste en el Paso 2 como '
        + 'otra unidad.',
      how: [
        'Cargá el importador de novedades del período: el mismo que se subió a Axton. Si hay uno por unidad organizativa, cargalos todos juntos.',
        'Cargá el Tabulado de Axton del mismo período. Si el export trae los pares Cant/Imp, también se comparan las cantidades.',
        'Cargá el reporte de Totales de Concepto del mismo período (Axton, el mismo que usa la Contabilidad Desglosada).',
        'En «Conceptos que no se comparan» marcá los que liquidan en otra unidad y los informativos que no llegan a la liquidación.',
        'Ejecutá y revisá las Fichas o la Planilla, empezando por «Con diferencia» y siguiendo por «Sin comparar».',
      ],
    },
    group:       { id: 'novedades_liquidacion', label: 'Novedades vs Liquidación', mode: 'Controlar', primary: true },
    // El Tabulado de Axton NO entra por el casillero del Tabulado: ése cablea el
    // lector de Meta4, y además el parseMetadata del Tabulado principal no llega
    // a run() — y este control lo necesita entero (qué conceptos tienen columna,
    // si el export trae cantidades). Como archivo adicional, el wizard le pasa
    // las filas Y la metadata sin ningún caso especial.
    tabRequired: false,
    additionalFiles: [
      // additionalFiles[0] es además el `primaryRows` que recibe run().
      // rerenderOnLoad: los conceptos del importador cargado son lo que ofrece
      // el panel del Paso 2, así que cargarlo cambia ese panel.
      { key: 'importador', label: 'Importador de novedades del período', fileType: 'f2_cruce_file',
        rerenderOnLoad: true, flow: 'multi' },
      // rerenderOnLoad: el panel marca qué concepto tiene columna propia en el
      // Tabulado y qué se compara contra el totalizador.
      { key: 'tabAxton', label: 'Tabulado de Axton del período', fileType: 'tab_axton_cruce_file',
        rerenderOnLoad: true },
      // Obligatorio a propósito: sin el totalizador, "sin contraparte" no puede
      // distinguir "no se liquidó" de "el Tabulado no lo muestra", que es la
      // pregunta que el analista se hace justo en la banda que más le importa
      // (hay conceptos liquidados sin columna propia — verificado en Red Bull,
      // Epiroc y SIASA). Es el mismo export que ya baja la Contabilidad
      // Desglosada. El control corre igual si algún día se declara opcional: las
      // filas salen con el motivo "no se puede determinar sin el totalizador".
      { key: 'totalizador', label: 'Totales de Concepto del período', fileType: 'totales_concepto_cruce_file' },
    ],
    config: [{ key: 'novedades_liquidacion_config', stateKey: 'novedadesLiquidacionConfig', personalFields: [],
               mappingKey: 'novLiqConfig',
               default: () => DEFAULT_NOV_LIQ_CONFIG(),
               mappingValue: (state) => state.novedadesLiquidacionConfig || DEFAULT_NOV_LIQ_CONFIG(),
               editor: renderNovedadesLiquidacionConfigEditor,
               editorProps: (state) => ({
                 importadorMeta: state.controlFiles?.novedades_liquidacion?.importador?.parseMetadata || null,
                 tabMeta:        state.controlFiles?.novedades_liquidacion?.tabAxton?.parseMetadata || null,
               }),
               openByDefault: false }],
    run:           runNovedadesLiquidacion,
    summarize:     summarizeNovedadesLiquidacion,
    renderResults: renderNovedadesLiquidacionResults,
  },

  variaciones_sueldos: {
    id:          'variaciones_sueldos',
    label:       'Variación Sueldos',
    ...POF_ONLY,
    appliesWhen: () => true,
    description: 'Compara el Tabulado del período actual contra el del período anterior y muestra, '
      + 'por empleado, la variación del sueldo (concepto 899999 de jornales + 1000 de mensuales '
      + 'sumados en una sola columna).',
    help: {
      what: 'Cruza el Tabulado contra el Tabulado de otro período. Se suben siempre los '
        + 'dos archivos y el período y la quincena salen de cada archivo, no del selector de la app. Suma '
        + 'los conceptos 899999 (jornales) y 1000 (mensuales) por empleado — cada uno liquida por uno de los '
        + 'dos — y muestra la variación en pesos y en porcentaje, con total general.',
      how: [
        'Cargá los dos Tabulados en el Paso 2: el del período anterior y el del actual.',
        'Confirmá en "Conceptos a comparar" qué columna es cada concepto en cada archivo.',
        'Ejecutá y revisá los empleados con variación en la pantalla de resultados.',
        'Abrí «Exportar» y elegí «Imprimir / PDF» para el entregable A4 horizontal, o el .xlsx.',
      ],
    },
    group:       { id: 'variaciones', label: 'Variación entre períodos', mode: 'Sueldos', primary: true },
    tabRequired: true,
    additionalFiles: [
      // `shared: true` → si los dos controles de Variaciones están seleccionados,
      // el wizard pide este archivo UNA sola vez y lo comparte (ver controlsWizard.js).
      // slot: tiene su propio hueco en la grilla de dos columnas, arriba.
      // rerenderOnLoad: sus encabezados son los que ofrece el panel "Conceptos a comparar".
      { key: 'tab_prev', label: 'Tabulado del período anterior', fileType: 'tab_prev_file', optional: false, shared: true,
        slot: '#js-var-prev-upload', rerenderOnLoad: true },
    ],
    // Dos configs: la lista de conceptos a comparar (sin editor todavía) y el
    // mapeo concepto → columna que confirma el analista. Ninguna viaja por
    // `mappingKey`: las dos se arman dentro de `mapping.variaciones`.
    // Las dos van `readOnly`: `variaciones_config` todavía no tiene editor (se
    // edita a mano en la base), y el mapeo de conceptos lo guarda su propio
    // panel en el momento en que el analista confirma — no al ejecutar. Sin
    // esto, ejecutar escribiría de nuevo lo mismo por una segunda vía.
    config: [
      { key: 'variaciones_config',      stateKey: 'variacionesConfig', personalFields: [], default: () => null, readOnly: true },
      { key: 'variaciones_concept_map', stateKey: 'variacionesMapGuardado', personalFields: [], default: () => null, readOnly: true },
    ],
    run:           runVariacionesSueldos,
    summarize:     summarizeVariacionesSueldos,
    renderResults: renderVariacionesSueldosResults,
  },

  variaciones_conceptos: {
    id:          'variaciones_conceptos',
    label:       'Variación Conceptos',
    ...POF_ONLY,
    appliesWhen: () => true,
    description: 'Compara el Tabulado del período actual contra el del período anterior para los '
      + 'conceptos 2517 (Premio de progreso) y 2519 (Premio productividad), cada uno en su propia '
      + 'sección con su total.',
    help: {
      what: 'Misma comparación que Variación Sueldos (dos Tabulados, uno por período), pero sobre los '
        + 'premios: 2517 (Premio de progreso) y 2519 (Premio productividad). Cada concepto va en su propia '
        + 'sección, con el código y el nombre tal como figuran en el Tabulado, y arranca en página nueva '
        + 'del PDF.',
      how: [
        'Cargá los dos Tabulados en el Paso 2: el del período anterior y el del actual.',
        'Confirmá en "Conceptos a comparar" qué columna es cada concepto en cada archivo.',
        'Ejecutá y revisá los premios: en Fichas, empleado por empleado; en la Planilla, cada premio tiene su grupo de columnas.',
        'Abrí «Exportar» y elegí «Imprimir / PDF» para el entregable A4 horizontal, o el .xlsx.',
      ],
    },
    group:       { id: 'variaciones', label: 'Variación entre períodos', mode: 'Conceptos', primary: true },
    tabRequired: true,
    additionalFiles: [
      // slot: tiene su propio hueco en la grilla de dos columnas, arriba.
      // rerenderOnLoad: sus encabezados son los que ofrece el panel "Conceptos a comparar".
      { key: 'tab_prev', label: 'Tabulado del período anterior', fileType: 'tab_prev_file', optional: false, shared: true,
        slot: '#js-var-prev-upload', rerenderOnLoad: true },
    ],
    // Dos configs: la lista de conceptos a comparar (sin editor todavía) y el
    // mapeo concepto → columna que confirma el analista. Ninguna viaja por
    // `mappingKey`: las dos se arman dentro de `mapping.variaciones`.
    // Las dos van `readOnly`: `variaciones_config` todavía no tiene editor (se
    // edita a mano en la base), y el mapeo de conceptos lo guarda su propio
    // panel en el momento en que el analista confirma — no al ejecutar. Sin
    // esto, ejecutar escribiría de nuevo lo mismo por una segunda vía.
    config: [
      { key: 'variaciones_config',      stateKey: 'variacionesConfig', personalFields: [], default: () => null, readOnly: true },
      { key: 'variaciones_concept_map', stateKey: 'variacionesMapGuardado', personalFields: [], default: () => null, readOnly: true },
    ],
    run:           runVariacionesConceptos,
    summarize:     summarizeVariacionesConceptos,
    renderResults: renderVariacionesConceptosResults,
  },

  // Variación entre quincenas de OPmobility Pilar. Segundo control del repo que
  // compara un Tabulado contra otro de otro período (el primero es Variaciones
  // de POF) y el único que lo hace con el Tabulado de Axton, que es otro archivo
  // y otro parser. No usa el Tabulado como pivote: los dos archivos del cruce
  // son additionalFiles, así que `tabRequired: false`.
  //
  // **Un solo control y no dos variantes agrupadas**, a diferencia de Brutos /
  // GS Pers / NR: acá el reporte generado es el entregable en los dos casos, y
  // controlarlo contra Axton es el mismo cálculo con un archivo más. Como dos
  // entradas, seleccionar las dos generaría el reporte dos veces y el analista
  // tendría que elegir de antemano si va a tener el archivo de Axton a mano.
  // Por eso el reporte de Axton es un `additionalFile` opcional: sin él el
  // control genera y no compara (status 'info'), con él además controla.
  pop_variaciones: {
    id:          'pop_variaciones',
    // En modo Controlar verifica que la app haya reconstruido bien el reporte de
    // Axton, así que compara con el redondeo de ESE archivo (2 decimales en el
    // valor hora, el peso en el neto). Subir ese margen taparía una
    // reconstrucción mal hecha, que no es una diferencia a tolerar (D-069).
    ownTolerance: {
      note: 'Verifica la reconstrucción contra el reporte de Axton, con el redondeo de ese archivo.',
    },
    label:       'Variación entre quincenas',
    ...POP_ONLY,
    appliesWhen: () => true,
    description: 'Compara dos Tabulados de Axton —quincena anterior vs actual— y arma el reporte de '
      + 'variaciones: valor hora de cada legajo (importe ÷ cantidad del concepto de horas normales), '
      + 'variación en $ y en %, cambio de CBU, altas, bajas y neto. Si se sube el reporte de variaciones '
      + 'de Axton, lo controla campo a campo contra lo generado.',
    help: {
      what: 'Reemplaza el reporte de variaciones que hoy sale de Axton: deriva el valor hora de cada '
        + 'legajo desde los dos Tabulados (importe ÷ cantidad de horas normales, sumando las liquidaciones '
        + 'de cada legajo) y arma el archivo que recibe HR del cliente. Alta y Baja salen de las fechas de '
        + 'ingreso y egreso del Tabulado, no de que el legajo aparezca en un archivo y no en el otro. '
        + 'Puesto y MOD Puesto no se generan: no vienen en el Tabulado. Si además cargás el reporte de '
        + 'Axton, el control te dice legajo por legajo dónde difiere de lo generado.',
      how: [
        'Bajá de Axton el Tabulado de la quincena anterior y el de la actual (.xlsx). Pueden ser de meses distintos.',
        'Cargá los dos en el Paso 2 — el período de cada uno sale del propio archivo, no del selector de la app.',
        'Revisá en «Concepto del valor hora» que el código sea el que liquida las horas normales.',
        '(Opcional) Cargá el reporte de variaciones de Axton de la quincena actual para controlar lo generado contra él.',
        'Ejecutá y descargá el .xlsx desde el resultado.',
      ],
    },
    tabRequired: false,
    additionalFiles: [
      // El orden es el de la pantalla y el del reporte: anterior → actual. El
      // primero es además el `primaryRows` que recibe `run()`.
      { key: 'tab_prev', label: 'Tabulado de Axton — quincena anterior', fileType: 'tab_axton_prev_file',
        rerenderOnLoad: true },
      { key: 'tab_act',  label: 'Tabulado de Axton — quincena actual',   fileType: 'tab_axton_file',
        rerenderOnLoad: true },
      // Sin él el control genera el reporte y no compara nada.
      { key: 'variac',   label: 'Reporte de variaciones de Axton (opcional)', fileType: 'pop_variac_file',
        optional: true },
    ],
    // `rerenderOnLoad` en los dos Tabulados: el panel de abajo muestra si el
    // código de concepto matchea una columna en CADA archivo cargado, así que al
    // cargar uno cambia lo que ese panel puede decir.
    config: [{ key: 'pop_variaciones_config', stateKey: 'popVariacionesConfig', personalFields: [],
               mappingKey: 'popVariacionesConfig',
               default: () => ({ ...DEFAULT_POP_VARIACIONES_CONFIG }),
               mappingValue: (state) => state.popVariacionesConfig || { ...DEFAULT_POP_VARIACIONES_CONFIG },
               editor: renderPopVariacionesConfigEditor,
               editorProps: (state) => ({
                 rowsAnterior: state.controlFiles?.pop_variaciones?.tab_prev?.parsedRows || [],
                 rowsActual:   state.controlFiles?.pop_variaciones?.tab_act?.parsedRows  || [],
               }),
               openByDefault: false }],
    run:           runPopVariaciones,
    summarize:     summarizePopVariaciones,
    renderResults: renderPopVariacionesResults,
  },

  // Tercer control de generación del proyecto, después de acreditaciones (D-021)
  // y acumuladores (D-033): arma el asiento contable de remuneraciones de
  // FINADIET desde el excel mensual de conceptos liquidados, sin comparar nada
  // contra el Tabulado. Ver specs/finadiet-asiento-remuneraciones.md.
  finadiet_asiento: {
    id:          'finadiet_asiento',
    // Igual que Contabilidad Desglosada: el asiento cuadra al centavo (D-069).
    ownTolerance: {
      note: 'Un asiento cuadra al centavo: DEBE contra HABER, sin margen.',
    },
    label:       'Asiento de Remuneraciones',
    ...FINADIET_ONLY,
    appliesWhen: () => true,
    description: 'Arma el asiento contable de remuneraciones del mes desde el excel "FINADIET CONCEPTOS" '
      + 'de Meta4: cuentas de Resultado agrupadas por centro de costo, cuentas Patrimoniales consolidadas '
      + 'por categoría, y el control de que el asiento cierre (Debe = Haber).',
    help: {
      what: 'Reemplaza el armado a mano del asiento que Payroll le manda a Contaduría de FINADIET. Cada fila '
        + 'del excel de conceptos es un movimiento (un importe al Debe de una cuenta y al Haber de otra): el '
        + 'control las clasifica con el plan de cuentas del cliente, le pone a cada cuenta de Resultado el '
        + 'prefijo de su centro de costo, consolida las Patrimoniales entre todos los centros y controla que '
        + 'Debe y Haber cierren. Una cuenta o un centro que no esté en la tabla del cliente no se clasifica '
        + 'sola: queda afuera y se lista en los resultados.',
      how: [
        'Bajá de Meta4 el excel "FINADIET CONCEPTOS" del período.',
        'Cargalo en el Paso 2 y confirmá el mapeo de columnas (importe, códigos de cuenta Debe/Haber, centro de costo).',
        'Completá o actualizá la fecha de emisión en "Cuentas contables y centros de costo", y revisá ahí la tabla de cuentas si el cliente agregó alguna.',
        'Ejecutá, revisá que el asiento cierre y descargá el .xlsx de 3 solapas desde el resultado.',
      ],
    },
    group:       { id: 'finadiet_asiento', label: 'Asiento de Remuneraciones', mode: 'Generar Reporte', primary: true },
    tabRequired: false,
    additionalFiles: [
      { key: 'asiento_conceptos', label: 'Conceptos liquidados (excel "FINADIET CONCEPTOS" de Meta4)', fileType: 'asiento_conceptos_file' },
    ],
    config: [{ key: 'finadiet_asiento_config', stateKey: 'finadietAsientoConfig', personalFields: [],
               mappingKey: 'finadietAsientoConfig',
               // `null` = nunca se configuró nada: el control cae a su semilla. No
               // se manda el DEFAULT para que "sin configurar" y "configurado igual
               // a la semilla" no se vuelvan indistinguibles (D-035). Y viaja
               // explícitamente como `null`, no ausente: el `run()` distingue.
               default: () => null,
               mappingValue: (state) => state.finadietAsientoConfig || null,
               editor: renderFinadietAsientoConfigEditor,
               openByDefault: (state) => !state.finadietAsientoConfig?.fechaEmision }],
    run:           runFinadietAsiento,
    summarize:     summarizeFinadietAsiento,
    renderResults: renderFinadietAsientoResults,
  },

  // Contabilidad Desglosada + Asiento (COTY): convierte el "Totales de Concepto"
  // de Axton en la desglosada DEBE/HABER y, con el reporte de cuentas del
  // cliente, en el asiento contable. Verificado contra los dos archivos reales
  // del período 05/2026 — ver specs/conta-desglosada-asiento.md y D-066.
  conta_desglosada: {
    id:          'conta_desglosada',
    // Un asiento cuadra o no cuadra: DEBE contra HABER, al centavo. No hay
    // margen que el analista pueda elegir (D-069).
    ownTolerance: {
      note: 'Un asiento cuadra al centavo: DEBE contra HABER, sin margen.',
    },
    label:       'Contabilidad Desglosada + Asiento',
    ...COTY_ONLY,
    appliesWhen: () => true,
    description: 'Desdobla el reporte "Totales de Concepto" de Axton en la Contabilidad Desglosada '
      + '(una línea por cada lado del movimiento, con el neto a pagar de cada empleado en una sola fila) '
      + 'y arma con ella el Asiento Contable agrupado por cuenta y centro de costo, controlando que '
      + 'DEBE y HABER cierren.',
    help: {
      what: 'Reemplaza el armado a mano de la contabilidad del mes. Cada concepto liquidado trae en los '
        + 'Totales de Concepto su cuenta al Debe y su cuenta al Haber: el control genera una línea por cada lado, '
        + 'descarta las que entran y salen de la misma cuenta, netea por empleado la cuenta de sueldos a '
        + 'pagar y controla que el total del Debe sea igual al del Haber. Con el reporte de cuentas del '
        + 'cliente le pone además el código a cada cuenta y agrupa el asiento. Una cuenta que no esté en '
        + 'ese reporte no se resuelve sola: sale listada en los resultados.',
      how: [
        'Bajá de Axton el reporte "Totales de Concepto" del período, con las columnas contables incluidas.',
        'Pedile al cliente el "Reporte de Cuentas de Redefinición" (el que trae nombre y código de cada cuenta).',
        'Cargá los dos en el Paso 2. Sin el segundo, la desglosada se genera igual pero el asiento no.',
        'Ejecutá, revisá que cierre y que no queden cuentas sin código, y descargá los .xlsx desde el resultado.',
      ],
    },
    group:       { id: 'conta_desglosada', label: 'Contabilidad Desglosada + Asiento', mode: 'Generar Reporte', primary: true },
    tabRequired: false,
    additionalFiles: [
      { key: 'totales_concepto', label: 'Totales de Concepto (export de Axton)', fileType: 'totales_concepto_file' },
      { key: 'cuentas_ref',      label: 'Reporte de Cuentas de Redefinición del cliente (opcional)',
        fileType: 'cuentas_redefinicion_file', optional: true },
    ],
    config: [{ key: 'conta_desglosada_config', stateKey: 'contaDesglosadaConfig', personalFields: [],
               mappingKey: 'contaDesglosadaConfig',
               // `null` = nunca se configuró: el control cae a su semilla. No se
               // manda el DEFAULT para que "sin configurar" y "configurado igual
               // a la semilla" no se vuelvan indistinguibles (D-035).
               default: () => null,
               mappingValue: (state) => state.contaDesglosadaConfig || null,
               editor: renderContaDesglosadaConfigEditor,
               openByDefault: false }],
    run:           runContaDesglosada,
    summarize:     summarizeContaDesglosada,
    renderResults: renderContaDesglosadaResults,
  },

  // Asiento Piano: arma el asiento mensual de sueldos con el layout que Piano
  // recibe, desde el "Totales de Concepto" de Axton y las tablas de Sector
  // Interno y Calificación Profesional guardadas en la configuración del
  // cliente. Viene de un prototipo del equipo, verificado contra el export real
  // de noviembre 2026 — ver specs/asiento-piano.md.
  piano_asiento: {
    id:          'piano_asiento',
    ownTolerance: {
      note: 'Un asiento cuadra al centavo: DEBE contra HABER, sin margen.',
    },
    label:       'Asiento Piano',
    ...PIANO_ONLY,
    appliesWhen: () => true,
    description: 'Arma el asiento contable de sueldos del mes desde el reporte "Totales de Concepto" de Axton, '
      + 'con cuenta, centro de costo, función y departamento, y controla que DEBE y HABER cierren.',
    help: {
      what: 'Reemplaza el armado a mano del asiento de Piano. Cada concepto liquidado trae su cuenta al Debe y '
        + 'al Haber: el control los agrupa por cuenta, centro de costo, función y departamento, netea cada '
        + 'grupo y controla que el asiento cierre. La función y el departamento salen de las tablas de Sector '
        + 'Interno y Calificación Profesional de Axton; un sector o una calificación que no esté en la tabla '
        + 'no se completa sola: sale listado en los resultados.',
      how: [
        'Bajá de Axton el "Totales de Concepto" del mes con "Liquidación: Todas", así entra también la de provisiones.',
        'La primera vez, o si en Axton se creó un sector o una calificación nueva, subí las tablas en "Tablas de Piano".',
        'Ejecutá, revisá que cierre y que no queden líneas sin función o departamento.',
        'Descargá el Asiento Piano (.xlsx) desde el resultado.',
      ],
    },
    group:       { id: 'piano_asiento', label: 'Asiento Piano', mode: 'Generar Reporte', primary: true },
    tabRequired: false,
    additionalFiles: [
      { key: 'totales_concepto', label: 'Totales de Concepto (export de Axton, con "Liquidación: Todas")',
        fileType: 'totales_concepto_asiento_file' },
    ],
    config: [{ key: 'piano_asiento_config', stateKey: 'pianoAsientoConfig', personalFields: [],
               mappingKey: 'pianoAsientoConfig',
               // `null` = todavía no se subió ninguna tabla. No hay semilla: las
               // tablas son de Piano y no van al repo.
               default: () => null,
               mappingValue: (state) => state.pianoAsientoConfig || null,
               editor: renderPianoAsientoConfigEditor,
               openByDefault: (state) => !state.pianoAsientoConfig?.sectores || !state.pianoAsientoConfig?.califs }],
    run:           runPianoAsiento,
    summarize:     summarizePianoAsiento,
    renderResults: renderPianoAsientoResults,
  },

  // ── Saldo de vacaciones (COTY) ────────────────────────────────────────────
  // Arma el "Saldo vac MM-AAAA.xlsx" desde dos archivos de Axton (Vacaciones y
  // Liquidaciones). Genera un archivo y no cruza contra el Tabulado: sin
  // tabulado, y su única validación es que la suma cierre con el TOTAL GENERAL
  // del propio archivo. Ver specs/saldo-vacaciones-coty.md.
  saldo_vacaciones: {
    id:          'saldo_vacaciones',
    // No compara importes contra un umbral: el reporte sale con lo que informa
    // Axton, y lo que se valida (la suma contra TOTAL GENERAL) es la forma del
    // archivo, no una preferencia del analista (D-069).
    ownTolerance: {
      note: 'Arma el reporte con lo que informa Axton y valida la suma contra el TOTAL GENERAL del archivo, al centavo.',
    },
    label:       'Saldo de vacaciones',
    ...COTY_ONLY,
    appliesWhen: () => true,
    description: 'Arma el Saldo de vacaciones del mes (un .xlsx con una fila por legajo) desde el reporte de '
      + 'Vacaciones y el de Liquidaciones de Axton: saldo y provisión del mes, días que corresponden, días '
      + 'gozados y lo que pasó en las bajas.',
    help: {
      what: 'Reemplaza el armado a mano del saldo de vacaciones. Toma del reporte de Liquidaciones la '
        + 'provisión de vacaciones de cada legajo (cantidad e importe), las gozadas en el mes y las no gozadas de las '
        + 'bajas, del reporte de Vacaciones el ingreso, el egreso, los días y los gozados, y los junta por '
        + 'legajo. Antes de armarlo controla que la suma de Liquidaciones cierre con su TOTAL GENERAL. '
        + 'Las altas del mes y las bajas salen marcadas: su criterio todavía está por definir.',
      how: [
        'Bajá de Axton el reporte de Vacaciones del período.',
        'Bajá de Axton el reporte de Liquidaciones (totales por concepto) con las liquidaciones de provisiones y bajas del mismo período.',
        'Cargá los dos en el Paso 2, tal cual se bajan (.xls o .xlsx).',
        'Ejecutá, revisá los avisos de altas, bajas y legajos sin provisión, y descargá el .xlsx desde el resultado.',
      ],
    },
    group:       { id: 'saldo_vacaciones', label: 'Saldo de vacaciones', mode: 'Generar Reporte', primary: true },
    tabRequired: false,
    additionalFiles: [
      { key: 'vacaciones',    label: 'Reporte de Vacaciones (export de Axton)',
        fileType: 'vacaciones_axton_file' },
      { key: 'liquidaciones', label: 'Reporte de Liquidaciones — totales por concepto (export de Axton)',
        fileType: 'liquidaciones_vac_file' },
    ],
    run:           runSaldoVacaciones,
    summarize:     summarizeSaldoVacaciones,
    renderResults: renderSaldoVacacionesResults,
  },

  // ── Planilla del Sindicato de Perfumistas (COTY) ─────────────────────────
  // Arma desde el Tabulado General de Axton la planilla que COTY sube al portal
  // del sindicato, en el .xls que armaba Meta4 (encabezado amarillo y hoja
  // Ayuda). Genera un archivo y no cruza contra otro reporte. Ver
  // specs/planilla-sindicato-perfumistas-coty.md.
  planilla_perfumistas: {
    id:          'planilla_perfumistas',
    // No compara contra un umbral: los totales de la planilla contra los del
    // Tabulado filtrado miden si el armado perdió algo, al centavo (D-069).
    ownTolerance: {
      note: 'Arma la planilla con lo que informa Axton y controla sus totales contra el Tabulado filtrado, al centavo.',
    },
    label:       'Planilla Sindicato Perfumistas',
    ...COTY_ONLY,
    appliesWhen: () => true,
    description: 'Arma la planilla mensual del Sindicato de Perfumistas (un .xls con una fila por legajo del '
      + 'convenio 157/91) desde el Tabulado General de Axton, en el formato que acepta el portal del sindicato.',
    help: {
      what: 'Reemplaza el copiado a mano del Tabulado a la planilla vieja de Meta4. Toma sólo las filas del '
        + 'convenio 157/91 Perfumistas, suma las liquidaciones de cada legajo y arma las 16 columnas de la '
        + 'planilla: datos del empleado, sueldo bruto y básico, cuota sindical, solidaria, contribución, cuota '
        + 'sobre el aguinaldo, vacaciones y S.A.C. Controla que los totales de la planilla sean los del Tabulado '
        + 'y avisa lo que conviene revisar antes de subirla.',
      how: [
        'Bajá de Axton el Tabulado General del mes (COTY - Tabulado Gral MM-AAAA.xlsx).',
        'Cargalo en el Paso 2.',
        'Ejecutá y revisá los avisos y los totales de control.',
        'Descargá la planilla (.xls) desde el resultado y subila al portal del sindicato.',
      ],
    },
    group:       { id: 'planilla_perfumistas', label: 'Planilla Sindicato Perfumistas', mode: 'Generar Reporte', primary: true },
    // El Tabulado de Axton va como archivo propio (el casillero estándar cablea
    // el lector de Meta4), igual que en el GTN de GSMA: así llegan las filas y
    // la metadata (ficha presente, conceptos, período).
    tabRequired: false,
    additionalFiles: [
      { key: 'tabAxton', label: 'Tabulado General de Axton del mes', fileType: 'tab_axton_gtn_file' },
    ],
    run:           runPlanillaPerfumistas,
    summarize:     summarizePlanillaPerfumistas,
    renderResults: renderPlanillaPerfumistasResults,
  },

  // ── GTN GSMA desde Tabulado Axton (GSMA) ──────────────────────────────────
  // Arma el "Gross to Net" que GSMA recibe todos los meses —el que armaba Meta4—
  // desde el Tabulado de Axton, y controla por empleado que Net Pay cierre contra
  // ER Net Paid. Ver specs/gtn-gsma-axton.md.
  gtn_gsma: {
    id:          'gtn_gsma',
    // El neto y el ER Net Paid salen del mismo Tabulado, así que cierran al
    // centavo: es la forma del archivo, no una preferencia del analista (D-069).
    ownTolerance: {
      from: () => GTN_NET_TOLERANCE,
      note: 'Controla Net Pay contra ER Net Paid al centavo: los dos salen del mismo Tabulado, así que no es una diferencia de criterio.',
    },
    label:       'GTN GSMA — Generar Reporte',
    ...GSMA_ONLY,
    appliesWhen: () => true,
    description: 'Arma el Excel Gross to Net (GTN) de GSMA desde el Tabulado de Axton, con el layout y las '
      + 'fórmulas del de Meta4 más la columna Recognition Award, y controla que el neto de cada empleado '
      + 'cierre contra ER Net Paid.',
    help: {
      what: 'Reemplaza el GTN que armaba Meta4. Suma los conceptos del Tabulado de Axton en las columnas del GTN '
        + 'según la asignación de GSMA (cada código de Axton va a una columna, o queda fuera a propósito), toma '
        + 'del GTN del mes anterior el Employee Number, el centro de costo, la locación y el sueldo en USD, y '
        + 'arma el Excel con las mismas fórmulas, el cuadro de autorización y la hoja del Payroll Authorisation '
        + 'Form (PAF), que también se baja en PDF para firmar. Controla que Net Pay (Gross menos '
        + 'deducciones) cierre con ER Net Paid en cada empleado. Si aparece un concepto que nunca se asignó, '
        + 'no deja ejecutar hasta que le elijas la columna.',
      how: [
        'Bajá de Axton el Tabulado del mes (Resumen de Liquidacion). El .xls se sube tal como baja: si la app avisa que no trae los datos, abrilo en Excel y guardalo como .xlsx.',
        'Cargalo en el Paso 2, junto con el GTN que se mandó el mes anterior (el .xls de Meta4 o el .xlsx que generó la app).',
        'Escribí el tipo de cambio del mes (ARS por USD).',
        'Si la tabla de asignaciones marca algún concepto sin asignar, elegí su columna del GTN (o «Fuera del GTN»).',
        'Ejecutá, revisá los avisos (empleados nuevos, nombres que no cruzaron, premios con importe) y descargá el GTN y el PAF en PDF desde el resultado.',
      ],
    },
    group:       { id: 'gtn_gsma', label: 'GTN GSMA', mode: 'Generar Reporte', primary: true },
    // El Tabulado de Axton NO entra por el casillero del Tabulado (cablea el
    // lector de Meta4): va como archivo propio, igual que en N2, y así el
    // wizard le pasa las filas Y la metadata (los conceptos, el TOTAL GENERAL).
    tabRequired: false,
    additionalFiles: [
      // additionalFiles[0] es además el `primaryRows` que recibe run().
      // rerenderOnLoad: los conceptos del Tabulado cargado son lo que lista la
      // tabla de asignaciones del Paso 2.
      { key: 'tabAxton', label: 'Tabulado de Axton del mes', fileType: 'tab_axton_gtn_file',
        rerenderOnLoad: true },
      { key: 'gtnPrev', label: 'GTN del mes anterior', fileType: 'gtn_gsma_prev_file' },
    ],
    config: [
      // El tipo de cambio va primero: es el dato del mes, el que se tipea siempre.
      { key: 'gtn_gsma_tipo_cambio', stateKey: 'gtnGsmaTipoCambio', personalFields: [],
        mappingKey: 'gtnTipoCambio',
        default: () => null,
        mappingValue: (state) => state.gtnGsmaTipoCambio ?? null,
        editor: renderGtnGsmaTipoCambioEditor,
        perRun: true,
        affectsNav: true,
        openByDefault: true },
      { key: 'gtn_gsma_config', stateKey: 'gtnGsmaConfig', personalFields: ['pafEmail'],
        mappingKey: 'gtnConfig',
        default: () => DEFAULT_GTN_GSMA_CONFIG(),
        mappingValue: (state) => state.gtnGsmaConfig || DEFAULT_GTN_GSMA_CONFIG(),
        editor: renderGtnGsmaAsignacionesEditor,
        editorProps: (state) => ({
          tabMeta: state.controlFiles?.gtn_gsma?.tabAxton?.parseMetadata || null,
          tabRows: state.controlFiles?.gtn_gsma?.tabAxton?.parsedRows || [],
        }),
        affectsNav: true,
        // Se abre solo cuando hay algo sin asignar: es lo único que frena.
        openByDefault: (state) => motivosGtnGsma({
          tabMeta: state.controlFiles?.gtn_gsma?.tabAxton?.parseMetadata || null,
          config: state.gtnGsmaConfig,
          tipoCambio: 1,
        }).some(m => m.kind === 'concepto') },
    ],
    blockers: (state) => motivosGtnGsma({
      tabMeta: state.controlFiles?.gtn_gsma?.tabAxton?.parseMetadata || null,
      config: state.gtnGsmaConfig,
      tipoCambio: state.gtnGsmaTipoCambio,
    }),
    run:           runGtnGsma,
    summarize:     summarizeGtnGsma,
    renderResults: renderGtnGsmaResults,
  },

  // ── Reporte Oxbow (COPETRO) ───────────────────────────────────────────────
  // Controla el CSV que Copetro sube al portal de Oxbow contra los tres totales
  // de la preliquidación, abierto por grupo, más el formato del archivo. Es el
  // "Validador Reporte Oxbow" (HTML suelto, 08/10/2026) dentro de la app, con la
  // regla del ART fijo. Sin Tabulado.
  reporte_oxbow: {
    id:          'reporte_oxbow',
    // Un grupo cierra con hasta $ 1,00 contra la preli: es la forma de comparar
    // miles de filas redondeadas contra un total, no una preferencia del
    // analista (D-069). La del validador original.
    ownTolerance: {
      from: () => OXBOW_TOLERANCE,
      note: 'Da por cerrado cada grupo con hasta $ 1,00 de diferencia contra la preli, como el validador que se usaba antes: el reporte suma miles de filas contra un total. La diferencia del ART fijo se explica con el mismo margen.',
    },
    label:       'Reporte Oxbow — Controlar',
    ...COPETRO_ONLY,
    appliesWhen: () => true,
    description: 'Controla el CSV del reporte Oxbow antes de subirlo al portal: que cierre contra la preliquidación '
      + 'abierto por grupo (haberes, retenciones y contribuciones) y que el formato del archivo esté bien.',
    help: {
      what: 'Reemplaza al Validador Reporte Oxbow. Suma el reporte por grupo según la columna Party y lo compara '
        + 'contra los tres totales de la preli, con un margen de $1: mira cada grupo por separado, porque un importe del '
        + 'lado equivocado '
        + 'compensa y el total cierra igual. Fiscal Credit y OSDE Plan Difference se apartan solos. Si Contribuciones '
        + 'da de más el ART fijo de la nómina mensual, con hasta $1 de margen (Meta4 no lo suma al pie de la preli), lo marca '
        + 'como explicado, en amarillo. Además revisa el formato: 20 columnas, UTF-8, fechas, períodos del mes, '
        + 'columna A, Debit igual a Credit, conceptos sin nombre en inglés y ceros a la izquierda.',
      how: [
        'Bajá de Meta4 el CSV del reporte Oxbow y el PDF de la preliquidación completa del mes (la «Liquidación TOTAL» o sólo los «TOTALES», los dos sirven).',
        'Cargá en el Paso 2 el CSV del reporte Oxbow (el crudo de Meta4 o el archivo final, los dos sirven).',
        'Subí el PDF de la preli en el Paso 2: los tres totales se completan solos. Si el PDF no se puede leer, tipealos tal como salen al pie.',
        'Ejecutá. Resolvé lo que salga en rojo; el amarillo se revisa y el informativo es sólo para mirar.',
      ],
    },
    group:       { id: 'reporte_oxbow', label: 'Reporte Oxbow', mode: 'Controlar', primary: true },
    tabRequired: false,
    additionalFiles: [
      // additionalFiles[0] es además el `primaryRows` que recibe run().
      { key: 'oxbow', label: 'Reporte Oxbow (el CSV que se sube al portal)', fileType: 'reporte_oxbow_file' },
    ],
    config: [
      // Los totales de la preli son un dato del mes: se leen del PDF (o se
      // tipean) cada vez y no se guardan nunca. Viajan ya leídos (número o
      // null), con su origen (PDF o tipeados), y el run() los vuelve a validar
      // por su cuenta.
      { key: 'reporte_oxbow_totales', stateKey: 'reporteOxbowTotales', personalFields: [],
        mappingKey: 'oxbowTotales',
        default: () => ({ haberes: '', retenciones: '', contribuciones: '' }),
        mappingValue: (state) => mappingTotalesPreli(state.reporteOxbowTotales),
        editor: renderReporteOxbowTotalesEditor,
        perRun: true,
        affectsNav: true,
        openByDefault: true },
    ],
    blockers: (state) => motivosReporteOxbow(state.reporteOxbowTotales),
    run:           runReporteOxbow,
    summarize:     summarizeReporteOxbow,
    renderResults: renderReporteOxbowResults,
  },

  control_netos: {
    id:          'control_netos',
    label:       'Control de Netos',
    ...SPORTLINE_ONLY,
    appliesWhen: () => true,
    description: 'Reconstruye el recibo teórico de cada legajo desde el Tabulado y verifica que el '
      + 'neto liquidado coincida, una vez descontados los conceptos variables del mes.',
    help: {
      what: 'El cliente pide un neto acordado por empleado y el bruto se ajusta a mano con el A CUENTA '
        + 'DE FUTUROS AUMENTOS. Este control rearma el recibo que debería haber salido —básico + AFA, '
        + 'antigüedad, presentismo, el acuerdo no remunerativo y las retenciones— y lo compara contra lo '
        + 'liquidado. La diferencia se desarma en los conceptos del mes (feriados, vacaciones, '
        + 'adicionales); lo que queda sin explicar es lo que hay que revisar. Reconoce el 2% extra del '
        + 'afiliado al sindicato y el tope de la base de aportes.',
      how: [
        'Bajá de Meta4 el Tabulado definitivo del mes, uno por empresa del grupo.',
        'Cargá el primero como Tabulado y los otros dos en sus casilleros, en la misma corrida.',
        'Cargá la planilla de la escala salarial del convenio de Comercio.',
        'En el panel de configuración indicá el acuerdo no remunerativo del mes y revisá el tope de aportes.',
        'Ejecutá. Los legajos con diferencia sin explicar salen en la solapa Resumen, y en Fichas está el desglose de cada uno.',
      ],
    },
    tabRequired: true,
    // Mide con su propia tolerancia por legajo, que el analista edita en el
    // panel del Paso 2 junto con las alícuotas — el resto de los datos con los
    // que se arma el recibo teórico están ahí, y el número se decide mirándolos.
    // Declararlo acá es lo que hace que el panel "Umbrales" lo diga con el monto
    // en vez de mostrar dos cifras sin decir cuál mandó (D-069).
    ownTolerance: {
      from: (mapping) => mapping?.netosConfig?.tolerancia,
      note: 'Se edita en "Datos del mes y alícuotas de retención".',
    },
    additionalFiles: [
      { key: 'escala', label: 'Escala salarial del convenio de Comercio', fileType: 'escala_comercio_file' },
      // Las otras dos razones sociales del grupo. Opcionales porque un mes puede
      // controlarse de a una empresa; el control informa cuántos Tabulados entraron
      // para que "sin diferencias" no se lea como "revisé a todos" (D-036).
      // rerenderOnLoad: el panel de abajo lista los legajos con perfil de jubilado y
      // pide el nombre de cada empresa cargada.
      { key: 'tab2', label: 'Tabulado — segunda empresa (opcional)', fileType: 'tab_empresa2_file', optional: true,
        rerenderOnLoad: true },
      { key: 'tab3', label: 'Tabulado — tercera empresa (opcional)', fileType: 'tab_empresa3_file', optional: true,
        rerenderOnLoad: true },
      // El mes anterior, para ver si el neto de acuerdo se movió. Opcional y por
      // ahora informativo: se muestra, no marca diferencia — falta definir cuánto
      // movimiento es normal (pedido de Willy, 2026-08-19).
      { key: 'tab_prev', label: 'Tabulado del mes anterior (opcional)', fileType: 'tab_netos_prev_file', optional: true },
    ],
    config: [{ key: 'control_netos_config', stateKey: 'controlNetosConfig', personalFields: ['jubilados'],
               mappingKey: 'netosConfig',
               // `null` no sirve acá: el control necesita las alícuotas para
               // calcular y la semilla es un punto de partida legítimo. Lo que sí
               // arranca sin valor es el acuerdo no remunerativo del mes, y ese
               // bloquea la corrida desde `run()` con un mensaje que lo pide.
               default: () => DEFAULT_NETOS_CONFIG(),
               editor: renderControlNetosConfigEditor,
               editorProps: (state) => ({
                 tabRows:  state.tab?.parsedRows || [],
                 // Para detectar los legajos con perfil de jubilado hace falta
                 // la columna de legajo y la clave con la que este cliente
                 // compara dos legajos (D-038): el tilde se guarda con esa
                 // clave y el control lo busca con la misma.
                 legajoColumn:  state.tab?.mapping?.empleadoColumn,
                 legajoKeyMode: state.client?.legajoKeyMode,
                 legajoColumn2: state.controlFiles?.control_netos?.tab2?.mapping?.empleadoColumn,
                 legajoColumn3: state.controlFiles?.control_netos?.tab3?.mapping?.empleadoColumn,
                 tab2Rows: state.controlFiles?.control_netos?.tab2?.parsedRows || [],
                 tab3Rows: state.controlFiles?.control_netos?.tab3?.parsedRows || [],
               }),
               openByDefault: (state) => state.controlNetosConfig?.noRemuAcuerdo == null }],
    run:           runControlNetos,
    summarize:     summarizeControlNetos,
    renderResults: renderControlNetosResults,
    usaHistoria:   true,
  },

  // ── Paquete de extracción de Meta4 ────────────────────────────────────────
  // Los controles del importador del paquete. La lógica es la de
  // correr_controles_v3.py (el script que Guille corrió sobre los clientes de
  // Meta4), reescrita en JS. Lo que un cliente liquida distinto de la norma se
  // carga como parámetro del cliente desde la pantalla del paquete y sale como
  // "específico del cliente". Ver specs/importador-paquete-meta4.md (§12).
  m4p_netos: {
    id: 'm4p_netos',
    ...META4_PAQUETE,
    ownTolerance: { note: `Marca la variación del neto habitual, o de los haberes habituales, de más de ${UMBRAL_NETOS_PCT} % contra el mes anterior, o del porcentaje cargado en "Parámetros del cliente". ` + NOTA_PAQUETE },
    label: 'Variación de netos',
    description: `Compara el neto de cada legajo contra el del mes anterior, sin contar retroactivos, anticipos ni haberes no habituales, y también sus haberes habituales; marca las variaciones de más de ${UMBRAL_NETOS_PCT} % (o del porcentaje que tenga cargado el cliente).`,
    help: {
      what: 'Suma por legajo el neto (concepto 9000, o el que el cliente tenga cargado como parámetro) de todas las '
        + 'pagas del mes y del anterior; los pagos imputados a un mes anterior entran en el neto del mes y se muestran '
        + 'aparte como retroactivo. Los egresos del mes quedan fuera. Además arma el neto "habitual": sin retroactivo, '
        + 'sin los anticipos que se cubren con lo pagado y sin los haberes que el legajo no cobró en alguno de los '
        + `${MESES_HABITUAL} meses anteriores al controlado. Marca si el habitual varía más del umbral (o el neto entero, `
        + `si el legajo no tiene habitual), si los haberes habituales (sin horas extras, vacaciones ni enfermedad) `
        + 'varían más del umbral aunque el neto no se mueva, y siempre un anticipo descontado sin pagar.',
      how: [
        'Pedí la extracción del cliente y el período en el tablero de Extracciones Meta4.',
        'Cuando esté Lista, abrí "Paquete Meta4" desde el menú del cliente y soltá la carpeta.',
        'Revisá cada legajo marcado: la sugerencia del control es una pista, no una clasificación.',
      ],
    },
    run: runM4pNetos,
    summarize: summarizeM4pNetos,
    renderResults: renderM4pNetosResults,
  },

  m4p_aportes: {
    id: 'm4p_aportes',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Marca la diferencia de más de 1 peso en jubilación, ley 19032 u obra social. ' + NOTA_PAQUETE },
    label: 'Aportes con tope',
    description: 'Recalcula los aportes de jubilación, ley 19032 y obra social de cada legajo con el tope del mes y los compara con lo retenido.',
    help: {
      what: 'Para cada legajo liquidado suma lo remunerativo pagado en el mes (retroactivos incluidos), le aplica el tope '
        + 'de aportes cargado en la sociedad para esa fecha (concepto 606) y calcula 11 % de jubilación y 3 % de ley 19032 y '
        + 'de obra social. El SAC se topea aparte, en proporción a los días del semestre. Si los archivos no los traen, como los '
        + 'de Axton, el tope es la mitad del tope del mes, o los días que salen de las fechas de ingreso y de baja. La obra social suma las sumas no remunerativas '
        + 'que llevan su aporte. Los pasantes y los jubilados se comparan contra su propia norma. Marca la diferencia de más '
        + 'de 1 peso; si el tope cargado es menor que el de un año antes, no corre y lo dice.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Si el cliente proporciona el tope en el mes de ingreso o de baja, cargalo en "Parámetros del cliente".',
        'Revisá cada legajo marcado contra el recibo.',
      ],
    },
    run: runM4pAportes,
    summarize: summarizeM4pAportes,
    renderResults: renderM4pAportesResults,
  },

  m4p_vacaciones: {
    id: 'm4p_vacaciones',
    ...META4_PAQUETE,
    ownTolerance: { note: NOTA_PAQUETE },
    label: 'Vacaciones pagas contra descontadas',
    description: 'Cruza los días de vacaciones pagos contra los descontados de cada legajo, en el mes y el anterior.',
    help: {
      what: 'Para cada legajo con días de vacaciones pagos en el mes, suma los días pagos del mes y del anterior y '
        + 'les resta los descontados de los dos meses. Compara sólo en los tipos de pago donde la base descuenta días; '
        + 'lo pagado en otros (jornalizados) sale como no comparable. Marca a quien no le da cero.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Revisá los legajos marcados contra la novedad de vacaciones.',
      ],
    },
    run: runM4pVacaciones,
    summarize: summarizeM4pVacaciones,
    renderResults: renderM4pVacacionesResults,
  },

  m4p_bancarios: {
    id: 'm4p_bancarios',
    ...META4_PAQUETE,
    ownTolerance: { note: NOTA_PAQUETE },
    label: 'Datos bancarios',
    description: 'Controla que cada legajo liquidado en el mes tenga forma de pago y, si cobra por transferencia, un CBU válido, y que dos personas no cobren en la misma cuenta.',
    help: {
      what: 'Para cada legajo liquidado en el mes, busca el dato de pago vigente: que exista, que tenga forma de '
        + 'pago y, si es transferencia, que el CBU tenga 22 dígitos con los dígitos verificadores correctos (un CBU de '
        + 'ceros cuenta como vacío). También marca el mismo CBU en dos legajos con distinto CUIL (se mira contra '
        + 'todos los datos de pago vigentes, también los de quien no cobró), el mismo CUIL cobrando con dos legajos de '
        + 'la misma empresa y el CBU que cambió en el mes. '
        + 'Lo que el cliente hace distinto (CBU dentro del número de cuenta, acreditación por CUIL, cuenta sueldo por '
        + 'número, cruce del banco con el CBU) se carga como parámetro del cliente. Si el banco acredita por CUIL, los '
        + 'legajos sin CBU salen en un solo aviso: no frenan el pago y hay que cargarlo antes de migrar. En pantalla el CBU se muestra sólo '
        + 'con los últimos cuatro dígitos.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Corregí en Meta4 los datos de pago marcados antes de mandar la acreditación.',
      ],
    },
    run: runM4pBancarios,
    summarize: summarizeM4pBancarios,
    renderResults: renderM4pBancariosResults,
  },

  m4p_dotacion: {
    id: 'm4p_dotacion',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Cuadra la dotación en cantidad de legajos, sin tolerancia. ' + NOTA_PAQUETE },
    label: 'Dotación',
    description: 'Cuadra los liquidados del mes contra los del anterior: menos las bajas de ese mes, más las altas de este, más o menos los pases de empresa.',
    help: {
      what: 'Cuenta los legajos liquidados en el mes y en el anterior y explica la diferencia con las altas, las '
        + 'bajas y los pases entre empresas (la empresa de cada legajo es la vigente al último día del mes de '
        + 'imputación). Alta del mes es la que ingresó después del cierre del mes anterior. Marca a quien se liquidó '
        + 'sin ser alta ni venir del mes anterior, a quien dejó de liquidarse sin baja y a la baja del mes sin liquidación '
        + 'final. Marca también el alta del mes que no cobró. Muestra, sin marcarlo, quién cambió de puesto, categoría o convenio.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Si la cuenta no cuadra, empezá por los legajos marcados.',
      ],
    },
    run: runM4pDotacion,
    summarize: summarizeM4pDotacion,
    renderResults: renderM4pDotacionResults,
  },

  m4p_sobregiros: {
    id: 'm4p_sobregiros',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Marca cualquier saldo distinto de cero entre sobregiros y recuperos. ' + NOTA_PAQUETE },
    label: 'Sobregiros',
    description: `Controla que lo ajustado por neto negativo en los últimos ${MESES_SOBREGIRO} meses se haya recuperado.`,
    help: {
      what: `Para cada legajo con movimiento, suma en los últimos ${MESES_SOBREGIRO} meses lo ajustado por neto negativo `
        + '(concepto 8508) y lo recuperado (8505), y marca a quien le queda saldo. Si se recuperó de más, busca el sobregiro '
        + `anterior que lo cierra y lo da por explicado si se recuperó en ${MESES_SOBREGIRO} meses o menos; el sobregiro del mes `
        + 'todavía sin recuperar sale como probablemente explicado. Si el cliente no tiene esos conceptos, avisa que no '
        + 'hay nada que medir y queda en amarillo.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente (necesita 12 meses de pagos).',
        'Revisá los saldos marcados: un saldo a favor del empleado puede venir de antes de la ventana.',
      ],
    },
    run: runM4pSobregiros,
    summarize: summarizeM4pSobregiros,
    renderResults: renderM4pSobregirosResults,
  },

  m4p_vencimientos: {
    id: 'm4p_vencimientos',
    ...META4_PAQUETE,
    ownTolerance: { note: NOTA_PAQUETE },
    label: 'Vencimientos de contrato y de período de prueba',
    description: 'Avisa los contratos y los períodos de prueba que vencen este mes o el próximo. Avisa sin frenar: nunca sale en rojo.',
    help: {
      what: 'Para cada legajo liquidado sin egreso mira su último contrato. Avisa el fin de contrato y el fin de prueba '
        + 'que vencen este mes o el próximo (no el fin de contrato que coincide con la baja), un plazo fijo sin fecha de fin, '
        + `una prueba de más de ${MESES_PRUEBA} meses y una modalidad de prueba sin fecha de fin. Sin fecha de prueba cargada, a los `
        + `indeterminados, a los que están en modalidad de prueba y a quien no tiene modalidad la calcula como el alta + `
        + `${MESES_PRUEBA} meses. A los pasantes no los mira. Es un aviso: el semáforo no pasa de amarillo.`,
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Actualizá en Meta4 las fechas vencidas que siguen cargadas.',
      ],
    },
    run: runM4pVencimientos,
    summarize: summarizeM4pVencimientos,
    renderResults: renderM4pVencimientosResults,
  },

  m4p_netos_imposibles: {
    id: 'm4p_netos_imposibles',
    ...META4_PAQUETE,
    ownTolerance: { note: NOTA_PAQUETE },
    label: 'Netos imposibles',
    description: 'Marca netos negativos, netos en cero con haberes y netos mayores que los haberes.',
    help: {
      what: 'Para cada legajo liquidado compara el neto del mes (concepto 9000, o el del parámetro del cliente) contra los '
        + 'haberes (el total que se llama "Haberes"), sumando todas las pagas del mes, con tolerancia de 1 peso. Un neto '
        + 'negativo sale como probablemente real; un neto mayor que los haberes suele ser una devolución de Ganancias.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Revisá primero los netos negativos.',
      ],
    },
    run: runM4pNetosImposibles,
    summarize: summarizeM4pNetosImposibles,
    renderResults: renderM4pNetosImposiblesResults,
  },

  m4p_negativos: {
    id: 'm4p_negativos',
    ...META4_PAQUETE,
    ownTolerance: { note: NOTA_PAQUETE },
    label: 'Acumuladores negativos',
    description: 'Marca los totales y acumuladores que quedan negativos en el mes.',
    help: {
      what: 'Para cada legajo suma en el mes, con todas las imputaciones, cada columna que es un total de la liquidación '
        + 'o un concepto que se llama "acumulado", y marca las que dan negativo. Un retroactivo negativo solo no se '
        + 'marca: se suma con el resto del mes. No marca los totales de licencias, los totales de retenciones o descuentos '
        + 'que explica una devolución de Ganancias ni el presentismo descontado a quien egresó o tuvo ausencias; las '
        + 'columnas que el cliente deja negativas por '
        + 'diseño se cargan como parámetro.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Revisá cada columna marcada contra la liquidación del legajo.',
      ],
    },
    run: runM4pNegativos,
    summarize: summarizeM4pNegativos,
    renderResults: renderM4pNegativosResults,
  },

  // 03, 13, 14 y 19 del paquete (js/controls/meta4PaqueteFiscal.js; spec §13).
  m4p_aportes_sac: {
    id: 'm4p_aportes_sac',
    ...META4_PAQUETE_FISCAL,
    ownTolerance: { note: 'Marca la diferencia de más de 1 peso en la base del SAC para aportes. ' + NOTA_PAQUETE },
    label: 'Aportes sobre SAC',
    description: 'Controla la base del aguinaldo para aportes de cada legajo que cobró SAC en el mes, con el tope proporcional a los días del semestre.',
    help: {
      what: 'Para cada legajo con SAC pagado en el mes calcula la base esperada: el menor entre el SAC pagado y el tope '
        + 'de aportes (concepto 606 de la sociedad, a la fecha de pago) por los días del semestre sobre 360, menos el SAC ya tomado en el semestre. La compara '
        + 'con el SAC imponible que tomó Meta4 (concepto 5820) y marca la diferencia de más de 1 peso. En una liquidación '
        + 'final los días salen de los conceptos de egreso o de la fecha de baja. Un SAC sin días cargados que no llega al tope de los días corridos es un aviso. Si la base no tiene el SAC imponible, '
        + 'compara los aportes de jubilación, ley 19032 y obra social sobre el SAC. En un mes sin SAC avisa que no hay '
        + 'nada que medir y queda en amarillo.',
      how: [
        'Corré el paquete Meta4 del mes del aguinaldo (o de una liquidación final) desde el menú del cliente.',
        'Revisá cada legajo marcado contra el recibo: días del semestre y tope aplicado.',
      ],
    },
    run: runM4pAportesSac,
    summarize: summarizeM4pAportesSac,
    renderResults: renderM4pAportesSacResults,
  },

  m4p_siradig: {
    id: 'm4p_siradig',
    ...META4_PAQUETE_FISCAL,
    ownTolerance: { note: 'Compara con un peso de tolerancia lo declarado en ARCA contra lo importado en Meta4: es una copia, no una medición con margen. ' + NOTA_PAQUETE },
    label: 'SIRADIG: deducciones',
    description: 'Compara lo que cada empleado declaró en el F.572 (el ZIP que se baja de ARCA) con lo que quedó importado en Meta4.',
    help: {
      what: 'Lee el ZIP del F.572 que el empleador baja de ARCA y, de cada empleado, toma la presentación más nueva. La compara '
        + 'con lo importado en Meta4: primero la presentación (si el empleado presentó después de la importación hay que '
        + 'reimportar; si quedó una más vieja, se importó una vieja; si Meta4 tiene una más nueva que el ZIP, no se compara) y '
        + 'después cada rubro de deducción, total del año contra total del año, y los otros empleos. Marca también a quien '
        + 'presentó y no quedó importado, a quien está importado y no figura en el ZIP y al CUIL del ZIP que no es de ningún '
        + 'legajo. Mide la importación: no mira lo que Ganancias tomó ni los topes. Mismo criterio que el Control IG de H&A.',
      how: [
        'Bajá de ARCA el ZIP del F.572 (resultadosXML) y cargalo en "Archivos pendientes" de la pantalla del paquete. Si se baja uno por mes, cargá todos los del año.',
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Revisá cada legajo marcado: el caso dice si hay que reimportar, conseguir otra bajada o mirar un importe.',
      ],
    },
    run: runM4pSiradig,
    summarize: summarizeM4pSiradig,
    renderResults: renderM4pSiradigResults,
  },

  m4p_cargas_familia: {
    id: 'm4p_cargas_familia',
    ...META4_PAQUETE_FISCAL,
    ownTolerance: { note: 'Compara con un peso de tolerancia la deducción que corresponde por lo declarado contra la computada. ' + NOTA_PAQUETE },
    label: 'Cargas de familia',
    description: 'Compara las cargas de familia declaradas en el F.572 de ARCA con las importadas en Meta4 y con la deducción por cónyuge y por hijos que Ganancias computó.',
    help: {
      what: 'Lee el ZIP del F.572 que se baja de ARCA. Primero compara familiar por familiar lo declarado (parentesco, meses y '
        + 'porcentaje) con lo importado en Meta4. Después calcula el importe que corresponde con la tabla de deducciones que '
        + 'publica ARCA para el año: los meses se cuentan hasta el mes de la fecha de pago de Ganancias y, en una liquidación '
        + 'final, se usa la tabla anual. Lo compara con la deducción por cónyuge y por hijos del último pago del mes. El '
        + 'parentesco se toma del código de ARCA (cónyuge o unión convivencial, hijo o hijastro, hijo incapacitado); el hijo '
        + 'de 18 a 24 años no es carga. Marca también la deducción computada a quien no está en el ZIP. Mismo criterio que el '
        + 'Control IG de H&A.',
      how: [
        'Bajá de ARCA el ZIP del F.572 (resultadosXML) y cargalo en "Archivos pendientes" de la pantalla del paquete.',
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Revisá cada legajo marcado: si la carga no quedó importada o quedó distinta, hay que reimportar; si el importe no cierra, mirá los meses y el porcentaje declarados.',
      ],
    },
    run: runM4pCargasFamilia,
    summarize: summarizeM4pCargasFamilia,
    renderResults: renderM4pCargasFamiliaResults,
  },

  m4p_parametros_vigencia: {
    id: 'm4p_parametros_vigencia',
    ...META4_PAQUETE_FISCAL,
    ownTolerance: { note: 'No compara importes contra la tolerancia del cliente: marca o no marca un parámetro con su propio criterio, y todo sale "a revisar".' },
    label: 'Parámetros con vigencia',
    description: 'Revisa los parámetros de la sociedad (topes, mínimos, valores de Ganancias): que no falte valor en una paga y que no haya dos valores a la vez. Avisa sin frenar: nunca sale en rojo.',
    help: {
      what: 'Agrupa los parámetros con vigencia por sociedad y concepto. Marca dos filas con el mismo período y distinto '
        + 'valor, vigencias superpuestas con distinto valor y la falta de valor en una paga que lo lee (las pagas que '
        + 'calculan aportes, su fecha de pago de Ganancias y las pagas donde se calculó una fórmula que usa el parámetro). '
        + 'Si el parámetro se carga con vigencia de un día, pide valor en las pagas del mes que lo leen, sólo si el mes '
        + 'anterior lo tenía. El hueco en el que no '
        + 'cayó ninguna paga y el parámetro que ninguna fórmula usa salen como aviso. De cada uno dice qué concepto lo usa, '
        + 'para qué y a qué legajos les cambia la cuenta, según las fórmulas vigentes: si le faltó valor y a nadie le cambió '
        + 'la cuenta, también es un aviso. No cuenta legajos: cuenta parámetros. '
        + 'Es un aviso: el semáforo no pasa de amarillo.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Cargá en Meta4 el valor que falta antes de la próxima liquidación que lo lea.',
      ],
    },
    run: runM4pParametrosVigencia,
    summarize: summarizeM4pParametrosVigencia,
    renderResults: renderM4pParametrosVigenciaResults,
  },

  // 09, 11 y 22: la capa "entregables" del script (correr_entregables_v3.py),
  // en js/controls/meta4PaqueteEntregables.js. Ver specs/importador-paquete-meta4.md §14.
  m4p_novedades: {
    id: 'm4p_novedades',
    ...META4_PAQUETE,
    ownTolerance: { note: NOTA_PAQUETE },
    label: 'Novedades cargadas contra liquidadas',
    description: 'Marca las novedades cargadas para el mes que no se liquidaron.',
    help: {
      what: 'Toma cada novedad cargada al legajo con vigencia en el mes y valor distinto de cero, y la busca en lo '
        + 'liquidado: en los conceptos que la usan en su fórmula vigente y en ella misma, sumando todas las pagas del '
        + 'mes. Si ninguno tiene importe, sale como cargada y no liquidada. También marca la novedad cargada a un legajo '
        + 'sin ninguna paga en el mes. Necesita las fórmulas vigentes en el paquete: sin ellas no corre. Controla que la '
        + 'novedad se liquidó, no por cuánto. Con Axton usa la Consulta de novedades: busca el mismo concepto en los '
        + 'recibos del mes y compara también la cantidad o el importe.',
      how: [
        'Corré el paquete del período, de Meta4 o de Axton, desde el menú del cliente.',
        'Revisá cada novedad sin liquidar: la columna "Conceptos donde se busca" dice dónde tendría que haber salido.',
      ],
    },
    run: runM4pNovedades,
    summarize: summarizeM4pNovedades,
    renderResults: renderM4pNovedadesResults,
  },

  m4p_forzados: {
    id: 'm4p_forzados',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Compara al centavo el valor cargado contra lo liquidado en cada paga. ' + NOTA_PAQUETE },
    label: 'Valores forzados y permanentes',
    description: 'Compara el valor que está fijo en cada legajo (típicamente el sueldo) contra lo liquidado en cada paga del mes.',
    help: {
      what: 'Para cada valor cargado a mano en la fase de alta vigente del legajo, mira las pagas del mes en las que '
        + 'está vigente, sin retroactivos, y pide que alguna tenga ese mismo importe en el concepto. Compara paga por '
        + 'paga, nunca contra la suma del mes: con dos quincenas la suma da el doble del sueldo. Un valor cargado cuyo '
        + 'concepto no tiene importe en ninguna paga sale como aviso por concepto (valor que no se usa), no como alerta '
        + 'de cada legajo. Lo mismo el que Meta4 calcula con otros conceptos y no coincide en ningún legajo. Con Axton usa '
        + 'el Reporte de Conceptos, que trae lo que está fijo en cada legajo.',
      how: [
        'Corré el paquete del período, de Meta4 o de Axton, desde el menú del cliente.',
        'Revisá los legajos marcados: la columna "Liquidado por paga" muestra lo que salió en cada paga.',
      ],
    },
    run: runM4pForzados,
    summarize: summarizeM4pForzados,
    renderResults: renderM4pForzadosResults,
  },

  m4p_desglosada: {
    id: 'm4p_desglosada',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Tolera 1 peso entre debe y haber de una paga y 1 centavo en el neto de cada legajo. ' + NOTA_PAQUETE },
    label: 'Contabilidad desglosada',
    description: 'Controla que la contabilidad de la liquidación balancee y que el neto que quedó a pagar coincida con el neto liquidado de cada legajo.',
    help: {
      what: 'Sobre la contabilidad desglosada que guarda Meta4, con pago en el mes: suma debe y haber de cada fecha de '
        + 'pago y marca la que no balancea; y compara, por legajo y fecha de pago, la línea del neto (concepto 9000, o el '
        + 'del parámetro del cliente) contra el neto liquidado. Una paga del mes que no está en la desglosada sale como '
        + 'aviso. No lee el asiento que se le entrega al cliente: controla sólo la desglosada de la base. Con Axton usa el '
        + 'Asiento de Sueldos bajado con el detalle por concepto, y compara el mes entero.',
      how: [
        'Corré el paquete del período, de Meta4 o de Axton, desde el menú del cliente.',
        'Si una paga no balancea, empezá por ahí y fijate si alguna diferencia de neto de esa misma fecha tiene el mismo importe.',
      ],
    },
    run: runM4pDesglosada,
    summarize: summarizeM4pDesglosada,
    renderResults: renderM4pDesglosadaResults,
  },

  m4p_sac: {
    id: 'm4p_sac',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Tolera un peso por el redondeo y, a quien no tiene el semestre entero, un día por cómo se cuentan el alta y la baja: esos se cuentan en las notas. ' + NOTA_PAQUETE },
    label: 'SAC liquidado contra recalculado',
    description: 'Recalcula el aguinaldo de cada legajo con la mejor remuneración del semestre y los días trabajados, y lo compara contra lo que se pagó.',
    help: {
      what: 'Para cada legajo que cobró SAC en el mes o se fue, y en junio y diciembre para todos los que cobraron sueldo, toma la '
        + 'mejor remuneración mensual del semestre (la base del SAC que guarda Meta4, con los retroactivos en el mes al que '
        + 'corresponden), la divide por 360 y la multiplica por los días trabajados del semestre (LCT, art. 121 a 123). '
        + 'Compara contra todo el SAC del semestre pagado hasta ese mes: la mensual, la liquidación final y los ajustes. '
        + 'Si no da, prueba las explicaciones más comunes rehaciendo la cuenta y dice cuál coincide. También mira a quien '
        + 'cobró un retroactivo de un semestre cerrado, porque el SAC de ese semestre se tiene que ajustar, y en enero y julio '
        + 'avisa a quién le quedó pendiente el ajuste del semestre que cerró.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente. Necesita los meses del semestre: si faltan, avisa cuál.',
        'Empezá por los que dicen "Probablemente real": la observación trae la cuenta, para rehacerla a mano.',
        'Lo que está mal se corrige con un ajuste de SAC, casi siempre en la liquidación siguiente.',
      ],
    },
    run: runM4pSac,
    summarize: summarizeM4pSac,
    renderResults: renderM4pSacResults,
  },

  m4p_concepto_falta: {
    id: 'm4p_concepto_falta',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Mira si el concepto está o no está, no el importe. ' + NOTA_PAQUETE },
    label: 'Concepto que falta',
    description: 'Marca a quien cobró un concepto los tres meses anteriores y este mes no.',
    help: {
      what: 'Para cada legajo que sigue en la empresa, busca los haberes que cobró en cada uno de los tres meses '
        + 'anteriores y que este mes no están. No mira lo que va y viene por su naturaleza: horas extras, vacaciones, '
        + 'enfermedad, licencias, feriados, francos, suspensiones, SAC, anticipos de sueldo, retroactivos y descuentos. Si un '
        + 'concepto le falta a la mitad o más de los que lo cobraban, sale un solo aviso por concepto y no uno por legajo.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Empezá por los que dicen "Probablemente real": el concepto le falta a muy pocos de los que lo cobran.',
        'Si un concepto de ese cliente se cobra un mes sí y otro no (guardias, nocturno), cargalo en el parámetro del cliente "Conceptos que no se cobran todos los meses" y no se marca más.',
      ],
    },
    run: runM4pConceptoFalta,
    summarize: summarizeM4pConceptoFalta,
    renderResults: renderM4pConceptoFaltaResults,
  },

  m4p_aumento_sin_retro: {
    id: 'm4p_aumento_sin_retro',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Cuenta como pagado si la paga es el valor nuevo o subió al menos la mitad del aumento. ' + NOTA_PAQUETE },
    label: 'Aumento sin retroactivo',
    description: 'Marca los aumentos cargados con vigencia desde un mes que ya se pagó, sin que se haya pagado la diferencia.',
    help: {
      what: 'Toma los valores cargados en la fase de alta (sueldo, compensación total) con vigencia en el mes o en los tres '
        + 'anteriores, y mira si lo liquidado para el mes de la vigencia, sumando los retroactivos pagados después, ya es el '
        + 'valor nuevo o subió respecto del mes anterior. Si bajó o subió menos de la mitad del aumento, lo lista en las notas '
        + 'para mirarlo a mano. Si quedó igual, el aumento está cargado y la diferencia no se pagó. Pasa cuando se '
        + 'carga después de liquidar, o cuando la paga sube en un mes posterior y nadie liquida la diferencia de los anteriores.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Si el aumento es del mes controlado, la diferencia tiene que salir como retroactivo en la próxima liquidación: guardá la lista.',
        'La diferencia estimada es lo pagado en el mes por el porcentaje del aumento, en bruto y de un solo mes: sirve para ordenar, no para pagar.',
      ],
    },
    run: runM4pAumentoSinRetro,
    summarize: summarizeM4pAumentoSinRetro,
    renderResults: renderM4pAumentoSinRetroResults,
  },

  m4p_ganancias: {
    id: 'm4p_ganancias',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Compara al centavo con Axton y tolera hasta un peso de redondeo con Meta4. ' + NOTA_PAQUETE },
    label: 'Ganancias: lo liquidado contra lo tomado',
    description: 'Compara, legajo por legajo, lo que suman los conceptos liquidados contra lo que tomó Ganancias: bruto, aportes, cuota sindical, retención y, en Axton, también el SAC.',
    help: {
      what: 'Para cada legajo suma los conceptos del mes según a qué renglón de Ganancias va cada uno y lo compara contra lo que '
        + 'Ganancias tomó: bruto, jubilación, cuota sindical, obra social y la retención. Con Axton compara también el no '
        + 'remunerativo gravado, las retribuciones no habituales y el SAC; Meta4 reparte el SAC en el año y no guarda lo que tomó '
        + 'en cada mes, pero sí controla, en el último pago del año o de la baja, que haya tomado el aporte sobre el SAC. Si un solo concepto explica la diferencia, dice cuál. También lista los conceptos que conviene mirar '
        + 'aunque no haya diferencia, porque el sistema usa esa misma configuración: un haber que no entra a Ganancias y, en '
        + 'Axton, un concepto que no está en el reporte o un SAC que no va al renglón del SAC. No recalcula el impuesto. Es la '
        + 'parte «Acumulados» del Control IG.',
      how: [
        'Con Meta4, corré el paquete del período desde el menú del cliente: no hay que bajar nada más.',
        'Con Axton, sumá al Tabulado y al Totales de Concepto el Reporte de Acumuladores del mismo mes con todas sus liquidaciones (si no lo tenés, el Control de Ganancias) y, una vez por cliente, el Reporte de conceptos ganancias.',
        'Si un mismo concepto aparece en muchos legajos, mirá primero su configuración, y en Axton si el Reporte de conceptos ganancias quedó viejo.',
      ],
    },
    run: runM4pGanancias,
    summarize: summarizeM4pGanancias,
    renderResults: renderM4pGananciasResults,
  },

  m4p_ganancias_impuesto: {
    id: 'm4p_ganancias_impuesto',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Compara a un peso. ' + NOTA_PAQUETE },
    label: 'Ganancias: el impuesto recalculado',
    description: 'Rehace el impuesto de cada legajo con las tablas de ARCA y con lo que declaró en el F.572, y dice en qué rubro y en qué paso se separa del que liquidó el sistema.',
    help: {
      what: 'Para cada legajo rehace la cuenta de Ganancias: bruto del año, aportes, deducciones, ganancia sujeta a impuesto, escala y '
        + 'retención del mes. La hace dos veces. Primero con las deducciones que tomó el sistema, para ver si están bien las tablas, la '
        + 'suma y el tope del 35 %. Después con las que el empleado declaró en el F.572, con el límite de cada una, y dice qué rubro '
        + 'difiere y cuánto se retuvo de más o de menos. Es la parte «Impuesto» del Control IG.',
      how: [
        'Con Meta4 alcanza con el paquete del período. Con Axton, bajá el Control de Ganancias (4ta. categoría) del mes, en estado Todas y con todos los legajos. Si lo bajás por liquidación, soltá todos los archivos.',
        'Soltá también el ZIP del F.572 que se baja de ARCA. Sin él se revisan las tablas y la cuenta, y el control queda en amarillo.',
        'Si el mismo rubro difiere en muchos legajos, mirá primero si falta importar la última presentación: lo dice el control de SIRADIG.',
      ],
    },
    run: runM4pGananciasImpuesto,
    summarize: summarizeM4pGananciasImpuesto,
    renderResults: renderM4pGananciasImpuestoResults,
  },

  m4p_ganancias_variaciones: {
    id: 'm4p_ganancias_variaciones',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Marca lo que cambia más de 30 %. ' + NOTA_PAQUETE },
    label: 'Ganancias: contra los meses anteriores',
    description: 'Compara cada renglón de Ganancias de cada legajo contra el último mes y contra el promedio de los anteriores, y propone por qué puede haber cambiado.',
    help: {
      what: 'Mira si lo que Ganancias tomó este mes es razonable para esa misma persona: bruto, SAC presunto, aportes, deducciones, '
        + 'cargas de familia, impuesto determinado y retención. Marca lo que cambia más de 30 % contra el último mes con dato o contra '
        + 'el promedio de los meses anteriores, y propone una causa posible: cambió el bruto, un concepto, las cargas de familia, el '
        + 'F.572, o uno de los meses tuvo aguinaldo. Que algo se marque no quiere decir que esté mal: por eso avisa en amarillo y no frena el cierre. Es la parte «Variaciones» del Control IG.',
      how: [
        'Con Meta4 alcanza con el paquete del período: los meses anteriores del año ya vienen adentro.',
        'Con Axton, bajá el Control de Ganancias (4ta. categoría) del mes y el de uno o más meses anteriores del mismo año. Con el Totales de Concepto de esos meses y el Reporte de conceptos ganancias, dice además qué concepto cambió.',
        'Empezá por los que no tienen una causa posible.',
      ],
    },
    run: runM4pGananciasVariaciones,
    summarize: summarizeM4pGananciasVariaciones,
    renderResults: renderM4pGananciasVariacionesResults,
  },

  m4p_contribuciones: {
    id: 'm4p_contribuciones',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Compara al centavo contra las tablas de Meta4, salvo la ART variable cuando falta su fórmula, que tolera un peso; lo que no se puede recalcular se avisa. ' + NOTA_PAQUETE },
    label: 'Contribuciones: ART, seguro de vida y sindicales',
    description: 'Controla que la ART, el seguro de vida obligatorio y los aportes sindicales liquidados sean los que dicen las tablas de Meta4, y marca los cambios de un mes al otro.',
    help: {
      what: 'Reconoce por nombre la ART, el seguro de vida obligatorio y lo sindical con porcentaje o importe fijo y mira '
        + 'tres cosas: si cambió el valor de todos '
        + 'de un mes al otro, si cambió el de un legajo, y si un legajo que entra este mes tiene un valor distinto del de '
        + 'la gran mayoría (el que ya lo tenía queda nombrado en las notas). '
        + 'Después compara la ART fija, la ART variable y el seguro de vida contra los valores cargados en Meta4 (la empresa gana '
        + 'sobre la sociedad) y, con las tablas de convenio y de sindicato, recalcula los aportes sindicales: primero vale el '
        + 'del sindicato del legajo y después el de su convenio. Avisa la cuota solidaria APM liquidada cuando la excepción '
        + 'vigente dice que no corresponde. Lo que no se puede recalcular (por falta de tabla o de fórmula) se dice.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Revisá primero lo que sale sin legajo (un cambio general) y después los legajos con un valor distinto.',
      ],
    },
    run: runM4pContribuciones,
    summarize: summarizeM4pContribuciones,
    renderResults: renderM4pContribucionesResults,
  },

  m4p_ausentismo: {
    id: 'm4p_ausentismo',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Compara cantidades de la novedad contra lo liquidado. ' + NOTA_PAQUETE },
    label: 'Ausentismo cargado contra liquidado',
    description: 'Marca las ausencias cargadas que no se liquidaron o se liquidaron con otra cantidad, y lo liquidado por ausencia que nadie cargó (en los conceptos que alguna vez se cargaron como novedad).',
    help: {
      what: 'Toma las novedades de ausencia cargadas para el mes (por el nombre del concepto, sin vacaciones) y las busca en lo '
        + 'liquidado en el mismo concepto y en los conceptos que siempre se liquidan junto con ella, que el control deduce de '
        + 'los últimos meses del acumulado. Marca la ausencia cargada sin liquidar, la cantidad distinta y lo liquidado '
        + 'sin ausencia cargada, y '
        + 'usa la tabla de ausentismos para explicar lo liquidado sin carga cuando el paquete la trae.',
      how: [
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Si una novedad sale como no liquidada, mirá primero si el concepto se paga por otro nombre en este cliente.',
      ],
    },
    run: runM4pAusentismo,
    summarize: summarizeM4pAusentismo,
    renderResults: renderM4pAusentismoResults,
  },

  m4p_planilla_novedades: {
    id: 'm4p_planilla_novedades',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Compara al centavo lo informado por el cliente contra lo cargado en Meta4. ' + NOTA_PAQUETE },
    label: 'Planilla de novedades del cliente contra lo cargado',
    description: 'Compara lo que el cliente informó en su planilla de novedades del mes contra lo que quedó cargado en Meta4, por legajo y concepto.',
    help: {
      what: 'Lee la planilla del cliente con el formato que tiene cargado (cada cliente manda la suya), suma por legajo y concepto '
        + 'y la compara contra las novedades cargadas en Meta4. Marca lo informado y no cargado, lo cargado y no informado, y las '
        + 'diferencias de cantidad o importe. Las ausencias van en su propio control. Una planilla que no coincide con el '
        + 'formato no se lee y se avisa. Con la planilla estándar de novedades corre cualquier cliente, tenga o no formato: '
        + 'compara también los sueldos nuevos, los retroactivos y los cambios de puesto, categoría y convenio, y si subís al lado la del cliente comprueba dato por dato que digan lo mismo. Si la planilla no trae novedades de las empresas de la corrida, dice que no aplica. '
        + 'Se carga desde "Archivos pendientes".',
      how: [
        'Soltá la planilla del cliente en "Archivos pendientes", y la estándar si la tenés: van juntas. Si el cliente mandó una corrección, mirá antes "La última planilla reemplaza a la anterior" en "Parámetros del cliente": si no está tildado, las dos se suman.',
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Con la columna «Dónde está en la planilla», abrí cada celda marcada antes de corregir la carga.',
      ],
    },
    run: runM4pPlanillaNovedades,
    summarize: summarizeM4pPlanillaNovedades,
    renderResults: renderM4pPlanillaNovedadesResults,
  },

  m4p_planilla_ausencias: {
    id: 'm4p_planilla_ausencias',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Compara las cantidades de ausencias de la planilla contra lo cargado. ' + NOTA_PAQUETE },
    label: 'Ausencias de la planilla del cliente contra lo cargado',
    description: 'Compara las ausencias que el cliente informó en su planilla contra las cargadas en Meta4. Las fechas van a la nota, salvo que el cliente tenga prendido compararlas.',
    help: {
      what: 'De la planilla del cliente toma las novedades que son ausencias (con las vacaciones, salvo que el cliente decida sacarlas) y '
        + 'las compara contra lo cargado en Meta4: lo que importa es la cantidad, las fechas que trae la planilla van a la nota. '
        + 'Las ausencias se comparan sólo acá: el control de la planilla de novedades no las cruza. Si no hay ausencias en '
        + 'la planilla ni cargadas de más en Meta4, el control dice que no aplica; si las hay y ninguna se puede '
        + 'comparar contra lo cargado, sale «Sin controlar». Se carga desde "Archivos pendientes".',
      how: [
        'Soltá la planilla del cliente en "Archivos pendientes".',
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Revisá las cantidades marcadas: la columna «Dónde está en la planilla» dice de qué celda sale cada una.',
      ],
    },
    run: runM4pPlanillaAusencias,
    summarize: summarizeM4pPlanillaAusencias,
    renderResults: renderM4pPlanillaAusenciasResults,
  },

  m4p_acreditacion: {
    id: 'm4p_acreditacion',
    ...META4_PAQUETE,
    ownTolerance: { note: 'Tolera 1 centavo entre el neto y lo acreditado (1 peso si el banco manda pesos enteros). ' + NOTA_PAQUETE },
    label: 'Acreditación bancaria',
    description: 'Compara el archivo de acreditación del banco contra el neto liquidado y el CBU cargado de cada legajo.',
    help: {
      what: 'Lee el archivo que se le manda al banco (TXT con el formato de cada banco, o un Excel) y busca a cada empleado '
        + 'por CUIL o legajo, empareja cada acreditación con una paga por el importe y marca la que no coincide con el '
        + 'neto. Si el archivo trae la fecha de acreditación (Santander, BBVA) y no cae en el mes ni cerca de una de sus '
        + 'pagas, avisa que puede ser el archivo de otro mes. También compara el CBU del archivo contra el '
        + 'vigente en el maestro. '
        + 'Suma las cuentas partidas por legajo, marca los netos sin acreditación, los acreditados sin neto, los duplicados '
        + 'de otro mes, las cuentas en dólares y el archivo que no trae su registro de control al final. El resultado es '
        + 'para el analista: no genera '
        + 'ningún archivo para Finanzas.',
      how: [
        'Soltá el archivo de acreditación (o todos, si hay quincenas o más de un banco) en "Archivos pendientes".',
        'Corré el paquete Meta4 del período desde el menú del cliente.',
        'Mirá primero si falta una paga entera y después los importes y los CBU marcados.',
      ],
    },
    run: runM4pAcreditacion,
    summarize: summarizeM4pAcreditacion,
    renderResults: renderM4pAcreditacionResults,
  },

};
