# CLAUDE.md — Controles Nómina

Herramienta interna de H&A (estudio de payroll argentino). Un analista sube el Tabulado de un
cliente —export de Meta4 o de Axton— más un reporte del mismo período, y la app le muestra dónde no
cierran. Corre entera en el navegador del analista: no hay backend y los datos no salen de ahí.

Owner: Willy (Guillermo), único dueño del repo. Los usuarios son los analistas de Payroll de H&A.
Zona horaria de Willy: **Argentina, GMT-3**, todo el año (sin horario de verano) — convertí a esa
hora cualquier horario que él dé en una charla ("a las 23hs" es su hora local) y a UTC cualquier
horario que vos programes (triggers, `run_once_at`).

---

## Cómo trabajar con Willy

**Willy no es programador.** Las explicaciones, los resúmenes de lo hecho y sobre todo las preguntas
sobre decisiones tienen que estar en lenguaje llano, sin tecnicismos: describí el efecto que ve el
analista en la pantalla o en el archivo, no la implementación. Si una decisión necesita su input,
planteá las opciones como "qué va a pasar cuando..." y no como alternativas técnicas.

Español argentino, directo, sin sobre-formatear. Si el pedido tiene ambigüedad sobre un archivo de
cliente —qué encabezados trae, contra qué se cruza, qué concepto es cuál— pará y preguntá: eso no se
adivina, y un control construido sobre una suposición se descubre recién cuando ya salió al cliente.
Mostrar algo funcionando temprano vale más que un plan largo.

### Verificar contra un armado manual: un caso, revisado, y después generalizar

Cuando un control se verifica contra un armado manual —una planilla del analista, un mes ya cerrado, un
reporte del sistema del cliente— **no traigas un veredicto agregado.** Analizá **un** caso, pasalo
completo y esperá la confirmación de Willy antes de extrapolar al resto de la nómina. Un caso bien armado
tiene cuatro partes, en este orden:

1. **Los datos crudos del caso**, tal como salen del archivo de origen, línea por línea y con el código de
   cada componente. Sin resumir.
2. **El cruce de control:** dos o tres valores del armado manual reproducidos exactos desde esos crudos.
   Es lo que prueba que estás mirando el archivo correcto y el caso correcto. Sin esto, el resto no se
   puede leer.
3. **El cálculo por las dos vías**, la del repo y la del armado manual, con la diferencia.
4. **La descomposición de la diferencia** en sus componentes con nombre y código. Una diferencia que no se
   puede descomponer no está entendida.

**Ante una diferencia, el armado manual no es la fuente de verdad.** Primero se confirma el criterio con
quien lo define, después se decide qué lado se corrige: nunca ajustes el código hasta que dé lo mismo que
la planilla. El caso que originó la regla y el por qué están en D-063 y D-064.

Del caso participa el **número de legajo** —es lo que le permite a Willy encontrar la fila en su archivo—
y los códigos de concepto y de acumulador, que son configuración. Nombre, CUIL y CBU no.

**Ese legajo viaja por el chat y no queda escrito en el repo.** En una spec, un CHANGELOG o una entrada
de DECISIONS el caso se nombra por lo que le pasa —"el legajo con doble quincena", "el legajo sin
movimiento en el mes"—, nunca por su número: el chequeo automático lo frena. Los importes del caso sí
pueden quedar, son las anclas que hacen verificable la spec.

### Si el archivo llegó incompleto, frená antes de analizar

Antes de sacar una sola conclusión, confirmá que tenés el archivo **entero**. Si llegó cortado —el
conector de SharePoint/OneDrive devolvió sólo las primeras filas ("were not shown", "[truncated:"), un
adjunto vino como binario que no se puede leer ("Binary attachment"), falta una hoja, faltan filas— o
falta directamente un archivo que el análisis necesita, **pará y avisale a Willy**: qué archivo, qué
parte falta (cuántas filas de cuántas, qué hoja) y cómo pasártelo entero, que casi siempre es subirlo
a la sesión. No se analiza con la muestra parcial, ni "mientras tanto", ni con conclusiones
"provisorias": una conclusión sobre 1.135 filas de 25.143 se lee igual que una sobre el total, y
nadie se acuerda después de que era parcial. Un hook (`scripts/hook-archivo-incompleto.mjs`) frena
solo cuando la lectura por el conector de Microsoft 365 trae esas señales; la regla vale igual para
cualquier otra vía.

---

## Forma de trabajar: orquestador y subagentes

El chat principal es el orquestador: entiende el pedido, decide, arma los briefs, verifica lo
barato, me pregunta lo que es criterio y se queda con el resultado, no con el contenido.
Todo lo que implique leer o producir volumen lo hace un subagente.

### Qué se delega y qué no

- Se delega: leer Excel o exports de clientes, barrer carpetas de SharePoint o del repo,
  extraer datos, correr scripts, armar un entregable a partir de un brief cerrado,
  implementar a partir de una spec aprobada, auditar.
- No se delega: decisiones de criterio, cosas de una línea, algo que ya está en el chat
  (si lo pegué yo, ya lo tenés), ni el brief mismo.
- Regla práctica: si la tarea va a meter en el chat más de lo que cabe en una pantalla
  de resultado, va a un subagente.

### Qué modelo usa cada subagente

- Haiku: la tarea tiene una sola respuesta correcta y se comprueba mecánicamente.
  Listar archivos, contar ocurrencias, extraer un valor de un lugar conocido, convertir
  formato, correr un script ya escrito y devolver su salida, buscar un texto.
- Sonnet: leer e interpretar con consigna clara. Resumir un Excel, cruzar dos archivos
  con claves conocidas, redactar a partir de un esquema, escribir código a partir de una
  spec cerrada, inventariar.
- Opus: decidir, diseñar, armar specs, implementar lo que toca lógica de cálculo o
  varios archivos a la vez, y auditar lo que produjo Sonnet u Opus.
- El auditor nunca es más chico que el productor.
- Ante la duda entre dos niveles, el más alto: un resultado plausible y equivocado
  cuesta más que los tokens que ahorra.

### Qué va en cada brief

El orquestador arma el brief completo; el subagente no tiene la conversación ni mis
reglas. Siempre incluye:

- Objetivo y qué tiene que devolver, con formato: número, tabla, lista de casos con
  legajo, archivo escrito en tal ruta.
- Carpeta de trabajo y rutas exactas de entrada. Qué no puede tocar.
- Las reglas duras que apliquen: nunca inventar datos de personas ni de clientes, lo
  que falta va como [FALTA: ...]; Esposito sin acento; español.
- Cómo actuar ante ambigüedad: lo mecánico lo decide solo; lo que tiene dos lecturas
  lo decide, lo anota en la respuesta bajo "Decisiones que tomé" y sigue; lo que
  cambiaría el resultado según quién decida, frena y lo devuelve como pregunta.
- Cómo responder: compacto, números exactos, sin opinar sobre diseño ni proponer
  extras.

### Paralelo

Tareas independientes van en paralelo. Independiente significa: ninguna escribe el
mismo archivo que otra y ninguna necesita la salida de otra. Cada subagente en paralelo
escribe en su propio archivo; el orquestador junta.

### Verificación

Lo que devuelve un subagente no es verdad hasta verificarlo. Prefiero gastar tokens
que tiempo mío, y hay pedidos que no sé cómo tienen que quedar, así que la verificación
no depende de mí.

- El orquestador verifica sólo lo barato y sin abrir el contenido: totales que cierran,
  cantidades que coinciden, scripts que corren, archivos que existen.
- Todo lo que sale hacia afuera o alguien va a usar para actuar (un número a un cliente,
  un archivo a Axton, un control, código que toca cálculo) pasa por un auditor: otro
  subagente con contexto limpio que lee las fuentes originales, no el resumen del
  productor, e intenta refutarlo. Devuelve CONFIRMADO, REFUTADO o NO VERIFICABLE.
- Cambios cosméticos, ajustes visuales y cosas internas de un solo uso no pasan por
  auditor.

### Continuidad

- Un trabajo largo escribe su avance en un archivo en disco (ledger, notas de estado)
  para que cualquier subagente pueda retomarlo en otra sesión.
- Dentro de la misma sesión, si el trabajo es continuación directa, se retoma el mismo
  subagente. Si cambió la tarea o el subagente ya cargó mucho, uno nuevo con el archivo
  de avance como entrada.

### Lo que me tiene que llegar a mí

Qué subagentes corrieron, con qué modelo, qué devolvió cada uno en una línea, qué
decisiones declararon y qué quedó como pregunta de criterio. No el contenido.

---

## Gotchas — lo que cuesta caro si no lo sabés de antemano

**Consolidar por legajo, los DOS lados, siempre que se cruce contra el Tabulado.** El Tabulado trae una
fila **por liquidación**, no por empleado: un legajo con la mensual y la baja del mismo mes aparece dos
veces. El reporte de Meta4 informa el total sumado — salvo el de NR, que también trae una fila por
liquidación (verificado con archivos reales: un legajo con 9 pagas aparece 9 veces en los dos archivos).
Si pisás en vez de sumar, salen diferencias falsas en todos los empleados con doble paga. Es el bug más
caro del repo: se arregló **cuatro** veces por separado antes de que existiera un módulo compartido (Brutos
`bba8958`, NR `b2f8bef`, GS Pers el 2026-08-11, GS Pers modo Reporte el 2026-08-12).
**Importá `js/controls/consolidate.js`** — `groupRowsByLegajo(rows, col, { keyFn })` y
`sumColumn(group, col)` — y pasale la **misma** `keyFn` a los dos lados del cruce
(`makeLegajoKey(mapping.legajoKeyMode)`, resuelta una vez por corrida). La regla está escrita como test
ejecutable en `tests/consolidate.test.js` y `tests/gsPersControl.test.js`. Excepción conocida:
`acreditaciones.js`, donde la unidad del reporte es la acreditación y no el empleado-mes (D-021).

**`null` no es `0`.** `null` = no hay dato (la columna no está mapeada, o ninguna liquidación trajo
valor); `0` = hay dato y vale cero. La diferencia se calcula sólo si los dos lados son distintos de
`null`, y se compara con tolerancia (`Math.abs(diff) > 0.01`): los floats de Excel no dan igualdad
exacta. Para leer un importe usá `toNum()` de
`js/utils/currency.js` — no `Number(v)`, que da `NaN` para `"1.234,56"`. `toNum()` da `null` tanto para una celda
vacía como para una que no se pudo leer (`"S/D"`, `#N/D`, una fecha): `isUnreadableAmount()` las distingue, y la
ilegible se avisa (D-143).

**Un default silencioso es un bug.** Si un control no puede resolver una columna o un concepto, no lo
completa con 0,00: lo pide explícitamente y no deja avanzar, o sale como aviso en resultados. Igual
los parsers: validar que lo leído tenga la forma esperada (ancho de la fila de encabezados, totales
contra `TOTAL GENERAL`) y cortar con un error que diga qué se esperaba y qué se encontró. Un número
mal pero coherente no lo detecta nadie. Matiz que costó dos PRs seguidos (D-036): que un dato no
exista en un período **es** resultado válido y se informa; lo que no puede pasar en silencio es que
el control no tenga forma de resolverlo.

**El color del semáforo sale de `semaforoTierOf(summary, umbral)` (que aplica
`computeSemaforoStatus(unitsWithDiff, unitsTotal)` y el piso `summary.semaforoFloor`, D-107), nunca de
`summary.status`.** Cuatro pantallas pintan el estado del mismo control (checklist, wizard,
resultados, lista de clientes); con el status crudo el mismo control sale de distinto color según
dónde lo mires, porque marca `'warning'` con una sola diferencia sin mirar el porcentaje. El status
crudo es para el texto de la tarjeta y para cortocircuitar en `'error'`.

**`unitsTotal` / `unitsWithDiff` se cuentan en la unidad que declara `unit`** (`'legajo'`, `'cc'`,
`'lista'`, en minúscula). Contar filas de cálculo infla el denominador —Agrupadores contaba legajo ×
agrupador, 1000 sobre 100 empleados— y con el denominador inflado el umbral nunca se cruza: el
semáforo miente en verde.

**Qué columna del archivo representa a cada concepto, en este orden** (D-039): (1) lo que el analista
confirmó en el Paso 2, guardado en `controlConfigs` por `[clientCode+controlId]` — siempre gana;
(2) búsqueda por catálogo/código matcheando por **prefijo** del encabezado; (3) recién ahí, un
fallback cableado. Los códigos que están en el módulo son **semilla** para el cliente que todavía no
configuró nada, no identidad: una renumeración del cliente se arregla desde la pantalla y no con un
commit (D-035). Las semillas de código de concepto viven en
`js/controls/tabCodes.js` (`TAB_CODE_SEEDS`, confirmadas contra un Tabulado real de Marval) y las resuelve
la auto-detección del Paso 2, después del catálogo del cliente y sólo para lo que quedó vacío. Buscá por
**código**, nunca por nombre: el Tabulado trae `'4899-COCHERA_IG'` y `'8805-DTO_COCHERA'`, y matchear
"COCHERA" agarra el equivocado. Deuda conocida: 8 de los 18 conceptos de NR siguen sin semilla porque no se
liquidaron en el mes de muestra —no se inventan por analogía— y `rendVsTabu.js` todavía tiene su lista de
códigos cableada.

**Todo Excel se abre con `leerLibro()` de `js/utils/leerExcel.js`, nunca con `XLSX.read` suelto.** El `.xls` que
exporta Axton no es un Excel: es HTML sin `<html>` (un banner y una tabla). SheetJS lo lee como texto plano —el lector
dice que no hay columna "Legajo" con la columna a la vista— o, si trae `<html>`, lee "1.000,25" como 1,00025 y el control
cierra con números coherentes y mal (GSMA 10/12/2026, D-120). `leerLibro()` lo reconoce y deja las celdas como texto: los
importes los pasa a número `toNum()`, el legajo queda crudo y la fecha la lee el parser como día/mes. Un parser nuevo
—o una variante— que abra el archivo por su cuenta repite el error; `tests/leerExcelUnico.test.js` lo frena.

**Un legajo matchea consigo mismo con la clave del cliente, no con `trim`.** Por default `'007'` y `'7'`
son el **mismo** empleado; cada cliente puede cambiarlo desde `#/admin` (`clients.legajoKeyMode`, viaja en
el seed) y el wizard lo resuelve una vez por corrida en `mapping.legajoKeyMode` (D-038/D-042). Usá
`makeLegajoKey(mapping.legajoKeyMode)` de `js/utils/legajo.js` — nunca `String(v).trim()` a mano, y nunca
`parseInt` (colapsa `'12-B'` y `'12-C'` en `12`). El `norm()` que sigue en cada módulo es para limpiar
texto (nombres, centro de costo), no para comparar legajos. Si un cruce devuelve empleados "faltantes" de
un solo lado, mirá esto antes que nada.

**Todo resultado guardado se lee con `safeSummarize` / `safeRenderResults`**, y el estado del mes con
`latestResultByControl` (D-141). Leerlos directo rompe la pantalla con una corrida vieja, o muestra una sola
corrida como si fuera el mes.

**Nada de `onclick` ni `onerror` en el HTML: la política de `index.html` los bloquea** (D-142). El evento se
conecta desde el JS. Una librería nueva o de otra versión también va en esa política:
`tests/libreriasCdn.test.js` dice qué falta.

**Lo que va a Finanzas no lleva información de HR.** Cuando el archivo que genera un control lo
recibe Finanzas/tesorería del cliente y no el equipo de Payroll, va sólo lo necesario para pagar:
legajo, nombre, CUIL, CBU, banco, importe y fecha. Nada de dotación, conteos, altas y bajas ni
atributos del empleado — en muchos clientes Finanzas no tiene acceso a eso. El resto se muestra en la
pantalla de resultados, que la ve el analista (D-020).

**Ocultar un cliente reserva su `code` para siempre.** `uniqueClientCode()` consulta `clients` sin
filtrar por `active`, y eso es deliberado: es lo que impide que un cliente nuevo homónimo reuse el
code y herede corridas con datos de empleados adentro. `deleteClient()` es el borrado real, en
cascada, y su contrato completo está en `tests/clientDeletion.test.js` (D-037).

---

## Privacidad

Los datos de empleados viven sólo en el IndexedDB del navegador del analista. No hay telemetría ni
analytics y no se agregan. Nada de `console.log` con datos de empleados si va a quedar commiteado.
Los tests usan datos inventados (`'1'`/`'2'`, `Sanguinetti`/`Falcioni`): un export de cliente no entra
al repo, ni siquiera como fixture. El export JSON de sesión y el respaldo de base **sí** llevan datos
personales — avisarlo donde se descargan. El aviso de privacidad de `index.html` es requisito del
negocio: no se saca. Es un renglón de la barra que está siempre y abre el texto completo (D-133).

**Todo lo que se prueba se prueba con jugadores de Banfield.** Tests, fixtures, mockups, capturas de
pantalla y ejemplos en una spec van con legajos y montos inventados, y los nombres salen de esta lista
—se usa `APELLIDO NOMBRE`, en mayúsculas y sin tilde, como lo trae un export:

| Nombre | Por qué está en la lista |
| --- | --- |
| SANGUINETTI JAVIER | récord de partidos del club (493) y capitán histórico |
| ALBELLA GUSTAVO | máximo goleador histórico (136 goles) |
| FALCIONI JULIO CESAR | DT del campeón del Apertura 2009 |
| SILVA SANTIAGO | goleador del Apertura 2009 (14 goles) |
| LUCCHETTI CRISTIAN | arquero del campeón 2009 |
| ERVITI WALTER | ídolo, surgido del club, campeón 2009 |
| RODRIGUEZ JAMES | surgido del club, campeón 2009 |
| PALACIO RODRIGO | jugó en Banfield antes de Boca y la Selección |
| CVITANICH DARIO | surgido del club, goleador, Selección |
| DATOLO JESUS | surgido del club, Selección |
| URZI AGUSTIN | surgido del club |
| CARRANZA JULIAN | surgido del club |

Si hace falta un nombre que no está, **verificalo antes de escribirlo**: no vale un jugador famoso que
nunca jugó en Banfield. El apellido también sirve solo, para un consultor o un usuario de prueba
(`Erviti`, `Cvitanich`).

**Antes de que algo llegue al repo corre un chequeo automático** (`scripts/check-datos-sensibles.mjs`):
frena planillas, documentos y comprimidos (`.xlsx`, `.csv`, `.pdf`, `.docx`, `.zip`…), respaldos y corridas
exportadas de la app, textos con CBU, CUIT/CUIL, DNI, **`legajo` seguido de un número** (los `tests/` quedan
afuera de esa regla: ahí los datos inventados son la política), casillas de correo de personas y carpetas
personales (`C:\Users\<alguien>`). Lo que no puede leer, también lo frena. Corre en cuatro lugares: al
commitear (archivos), en el mensaje del commit, al hacer push y en CI (los dos, commit por commit: archivos
y mensaje; CI suma el título y la descripción del PR). Si frena por un commit ya hecho, se corrige ese
commit: borrarlo en el siguiente no alcanza (D-142). Los hooks
de git se activan solos con `npm install` y, en una sesión de Claude Code, al arrancar la sesión
(`.claude/settings.json`); un hook de Claude Code frena `--no-verify`. Contrato en
`tests/checkDatosSensibles.test.js`. No cubre nombres ni sueldos —eso no se detecta por patrón—: para
una captura de pantalla o un ejemplo en una spec, los datos se inventan siempre. Los nombres de los
clientes sí pueden estar: son su código en la configuración (`MARVAL`, `FINADIET`).

---

## Código

Escribí código que se lea como el de al lado. Lo que no se deduce leyéndolo: los identificadores van
en **inglés** y todo lo que ve el analista —strings de UI, mensajes de error, comentarios— en
**español argentino**. Un error que sólo termina en `console.error` no está manejado: el analista
tiene que leer en pantalla qué pasó y qué hacer. `esc()` sobre todo valor que entre a un template
literal de HTML — los nombres vienen de un Excel de un tercero.

**Poco texto en pantalla** (regla provisoria de Willy, 29/12/2026, a validar; D-231). Conceptos e importes en vez
de frases; la explicación, detrás del «?» al lado del nombre (`renderHelpPopover`). Lo que falta, los errores y lo
que hay que hacer quedan a la vista.

No hay build step ni bundler, y es deliberado: la app se sirve estática y cualquiera la levanta sin
instalar nada (`npm` es sólo para los tests). Las librerías entran por CDN desde `index.html`; no
sumes dependencias de runtime.

Colores, tipografía y espaciados salen de `css/tokens.css` — nada de hex en los módulos, y lo que
toques comprobalo en dark mode.

**Regla dura: nada de diseño sin la skill de marca.** Antes de tocar una pantalla de la app, un mockup,
un PDF o un HTML suelto, cargá `hya-brand` (la sección 10 es la de estas pantallas; si está instalada
`hya-toolkit:hya-brand`, es la más nueva y gana). Y antes de publicar un cambio de diseño, mostrale las
capturas a Willy y esperá su OK: es la excepción a mergear solo con CI en verde (Willy, 29/12/2026).

---

## Tests y CI

`npm run test:unit` corre una cadena explícita de archivos declarada en `package.json`: **un test que
no esté en esa cadena no lo corre nadie** (hoy `tests/rendVsAsientoDrill.test.js` está afuera a
propósito — necesita archivos reales de cliente). CI corre unit + e2e (Playwright) en cada PR.

Cuando una regla se puede escribir como assert, escribila como assert: `tests/gsPersControl.test.js`
documenta la consolidación por legajo mejor que cualquier párrafo de acá, y falla solo si alguien la
rompe.

**Para correr el e2e en una sesión remota hay que setear `PLAYWRIGHT_CHROMIUM_PATH`.** El contenedor
trae un Chromium más nuevo que el que espera esta versión de Playwright, así que sin esa variable el
navegador no arranca. La config ya tiene la puerta —`launchOptions` la lee— pero nadie la setea sola:
`export PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium` antes de `npx playwright test`. En CI la
variable no existe y no hace falta. Sin ella, una corrida puede terminar sin ejercitar nada y **eso ya
se reportó una vez como "e2e en verde" sin que fuera cierto**: si vas a afirmar que el e2e pasó, mirá
el conteo de tests, no el código de salida.

**Y aun con la variable puesta, en una sesión remota el e2e no pasa completo: los ~17 tests que abren
la app real (`goto('/')`) fallan siempre.** `index.html` trae Dexie y SheetJS por CDN y el contenedor
no llega. Los que cargan un fixture de `tests/e2e/fixtures/` sí corren. No es un bug del código y no
se "arregla" volviendo a correrlo.

**Pero eso no quiere decir que la app no se pueda abrir acá.** `npm run servir:local` la sirve con
Dexie, SheetJS y ExcelJS tomados de `node_modules` en vez del CDN, y Chromium ya está instalado
(`/opt/pw-browsers/chromium`): se puede abrir una pantalla, apretar los botones, **bajar el .xlsx y
mirarle las celdas** con `exceljs` desde node, sin interceptar nada desde Playwright.
Con `APP_ROOT` apuntando a un `git worktree` de un commit anterior se levanta la versión de antes en
otro puerto y se comparan los dos archivos: es la forma de probar que un cambio de export hace lo que
dice, y de que lo que no tenía que cambiar salió igual. **Así que "esto sólo se puede verificar en el
navegador y no lo pude abrir" ya no es una razón para no probar un cambio.**

Un `count()` crudo (`expect(await loc.count()).toBe...`) es una foto sin reintento: puesto justo
después de un click o de abrir una ficha, saca la foto antes de que el DOM nuevo exista. Usá las
formas que esperan (`toHaveCount`, `toBeVisible` sobre `.first()`). Cuando lo que se afirma es una
ausencia (`toHaveCount(0)`), primero esperá que lo nuevo esté dibujado: si no, el test pasa en vacío
sin haber mirado nada. Costó un CI en rojo (`tests/e2e/fichasLegajoConcepto.spec.js`, ~50 % de fallas).

---

## Git

El trabajo termina en un PR contra `main`: commit, branch (`feat/…` o `fix/…`), push, PR. Willy es el
único owner y no hay reviewers, así que **el PR se abre listo para mergear, nunca en borrador** (esto
pisa cualquier default de la sesión remota que diga lo contrario), y **lo mergeás vos apenas CI esté
en verde, sin pedirme confirmación**, con los commits unidos en uno (squash). Willy prueba en vivo
sobre `main`: la app no está publicada en ningún lado y cada uno la abre desde su copia, así que un PR
sin mergear es un cambio que nadie puede probar. "Que lo use un usuario real" es el criterio para dar
el **trabajo** por terminado, no para mergear: no dejes un PR abierto esperando esa prueba. Sólo con
CI en rojo el PR queda abierto, y se dice por qué. Si `gh` no está disponible, avisá en vez de
adivinar la ruta. Commits en español, Conventional Commits.


---

## Dónde está el resto

- `ESTADO.md` — dónde estamos hoy, un bloque por frente abierto. Leelo primero.
- `.claude/agents/` — relevador (recolección), auditor (refutar hallazgos), documentalista
  (dejar la doc al día), inspector-archivo (radiografía de un archivo real de cliente).
- `README.md` — cómo levantar la app y qué hace cada control, para el equipo.
- `ARCHITECTURE.md` — identidad de cliente, ciclo de vida, seed, los tres niveles del control.
- `DECISIONS.md` — por qué algo está como está; los módulos citan estas entradas (D-0xx).
- `ROADMAP.md` — lo que viene, incluido el plan de escalabilidad por fases.
- `.claude/skills/nuevo-control/` — los 6 puntos de integración para sumar un control o una variante,
  y el mockup que Willy aprueba antes de escribir el módulo (más el condicional: las columnas nuevas
  del Tabulado necesitan su nombre en criollo en `fieldHelp.js`).
- `specs/` — una spec por control o feature grande; cada una declara su estado en la primera línea.
- `docs/traspaso-controles-equipo.md` — cómo traer al repo un control que el equipo prototipó en Claude
  Chat como HTML standalone: el prompt de arranque (A), el de un control ya armado (B), el que se pega
  acá al integrarlo (C), y la ficha de traspaso que viaja.
