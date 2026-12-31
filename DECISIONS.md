# DECISIONS — Log de decisiones técnicas

> Registrar aquí decisiones no obvias: por qué se eligió algo, qué alternativas se descartaron y cuál fue el motivo.
> Una entrada por decisión. Formato: fecha · contexto · decisión · alternativas descartadas · motivo.

---

## D-001 — Los archivos MD de planificación viven en `Claude md/`

**Fecha:** 2026-05-18
**Contexto:** Los documentos de planificación (PRD, ARCHITECTURE, ROADMAP, CLAUDE.md) fueron creados en una carpeta `Claude md/` antes del bootstrap del código.
**Decisión:** Dejarlos en `Claude md/` sin moverlos. Los documentos operativos nuevos (DECISIONS.md, CHANGELOG.md, README.md) viven en la raíz del proyecto.
**Alternativas descartadas:** Mover todo a la raíz (hubiera roto referencias previas y confundido a Willy).
**Motivo:** Mínima fricción, máxima compatibilidad con el estado existente.

---

## D-002 — `@import` en base.css para tokens.css

**Fecha:** 2026-05-18
**Contexto:** `tokens.css` define las variables CSS. `base.css` las usa.
**Decisión:** Usar `@import './tokens.css'` al inicio de `base.css` en lugar de requerir que `index.html` declare los dos `<link>` en orden correcto.
**Alternativas descartadas:** Solo declarar ambos en `index.html` (más frágil: depende del orden).
**Motivo:** La dependencia queda explícita en el código, no en el HTML.

---

## D-003 — Fallback CSS para el logo H&A

**Fecha:** 2026-05-18
**Contexto:** La herramienta se usa en equipos corporativos que pueden estar offline o con acceso restringido a URLs externas.
**Decisión:** Usar `<img onerror="...">` que reemplaza la imagen por el isotipo CSS (círculo celeste con "H&A") si la URL del logo no carga.
**Alternativas descartadas:** Solo imagen (falla offline), solo CSS (no muestra logo real cuando hay red).
**Motivo:** Mejor experiencia en todos los contextos, sin costo extra.

---

## D-004 — Identidad de cliente pasa de `++id` a `code`

**Fecha:** 2026-07-29
**Contexto:** Escalado a 22 clientes / 15 analistas, con configuración distribuida por seed entre navegadores. Un `++id` autoincremental de Dexie no es estable entre instalaciones distintas.
**Decisión:** `clients.code` (string, ej. `MARVAL`) es la identidad estable. Toda referencia cruzada (`controlConfigs`, `controlRuns`, seed) usa `code`, no el id de Dexie. Migración de schema a v4 con backfill.
**Alternativas descartadas:** Mantener `++id` y mapear por nombre en runtime (frágil ante typos/renames); usar UUID generado (innecesario, `code` ya es legible y suficiente).
**Motivo:** El seed compartido entre 15 analistas no puede depender de un id que cada navegador genera de forma independiente.

---

## D-005 — Contraseña de modo admin es barrera de acceso, no control de seguridad

**Fecha:** 2026-07-29
**Contexto:** GitHub Pages sirve el JS sin ofuscar; cualquier hash o validación de contraseña es legible en el código fuente.
**Decisión:** Se implementa modo admin con contraseña (hash SHA-256 comparado del lado cliente) igual, entendiendo explícitamente que su función es evitar el acceso accidental de un analista, no proteger contra acceso deliberado. La protección real de integridad del sistema es el permiso de escritura sobre la carpeta de SharePoint donde se publica el seed: quien entra al modo admin puede editar su copia local, pero no puede afectar a los demás sin ese permiso.
**Alternativas descartadas:** No poner contraseña (peor UX, cualquiera cae en modo admin sin querer); auth real vía Microsoft 365 (over-engineering para el problema real, que es de distribución de un archivo, no de autenticación de usuarios).
**Motivo:** Resolver el problema real (integridad del seed compartido) con el mecanismo que ya existe (permisos de SharePoint) en vez de simular seguridad que la plataforma no puede dar.

---

## D-006 — Controles se activan por `appliesWhen`, no por tildado manual

**Fecha:** 2026-07-29
**Contexto:** Con 22 clientes y un catálogo de controles creciendo, tildar manualmente qué control aplica a qué cliente escala mal (22 × N decisiones, repetidas en cada cliente nuevo).
**Decisión:** Cada control declara `appliesWhen(client)`, un predicado sobre atributos ya existentes del cliente (pluriempleo, holding, CCT, paymentUsd, f1359, etc.). `controlConfigs.status` permite override manual explícito con motivo para las excepciones.
**Alternativas descartadas:** Tildado manual puro (no escala); motor de reglas genérico configurable desde la UI (over-engineering para los casos reales identificados).
**Motivo:** Los atributos que determinan si un control aplica ya existen en el tracker de clientes de Willy; conviene derivarlo en vez de duplicar la decisión a mano.

---

## D-007 — Parsers dejan de acoplarse a Meta4: seam de adaptadores por `sourceSystem`

**Fecha:** 2026-07-29
**Contexto:** 8 de 22 clientes liquidan en Axton, no en Meta4. Los controles y parsers actuales asumen layout de Meta4 (nombres de columna, textos de ayuda "Bajá el Reporte de M4").
**Decisión:** Los controles declaran inputs en forma lógica (`tabulado`, `reporte_brutos`), y un índice de adaptadores por `sourceSystem` (`js/adapters/meta4/`, `js/adapters/axton/`) resuelve el parsing real. El texto de ayuda de "cómo conseguir el archivo" se mueve del control al adaptador.
**Alternativas descartadas:** Un parser Axton paralelo por control, duplicando la lógica de cruce (mantenimiento doble); esperar a tener todos los archivos de Axton antes de tocar la arquitectura (ya hay 8 clientes activos en Axton, no es un caso futuro).
**Motivo:** El sistema de origen es una propiedad del cliente, no del control; la lógica de validación es la misma independientemente de dónde salió el archivo.

---

## D-008 — Se retira la ruta de agrupadores como flujo separado

**Fecha:** 2026-07-29
**Contexto:** `main.js` mantiene dos rutas de validación paralelas: agrupadores (`#/wizard/:clientId`) y registry de controles (`#/controls/:clientId`). Con 22 clientes no se sostienen dos sistemas.
**Decisión:** El cruce por agrupadores se reimplementa como un control más del `CONTROL_REGISTRY`, `scope: 'general'`. Se retira la ruta separada.
**Alternativas descartadas:** Mantener ambos flujos indefinidamente (confunde qué usar y duplica lógica de sesión).
**Motivo:** Es, de hecho, el único control genuinamente general que existe hoy — pertenece al registry, no a un flujo aparte.

---

## D-009 — Docs de planificación pasan de `Claude md/` a la raíz del repo

**Fecha:** 2026-07-30
**Contexto:** D-001 (18-may-2026) dejó los documentos de planificación en `Claude md/` por mínima fricción con el estado existente en ese momento. Las versiones v2.0 de PRD/ARCHITECTURE/ROADMAP se subieron directamente a la raíz del repo el 2026-07-29, dejando duplicados desactualizados en `Claude md/`. Además, Claude Code carga automáticamente `CLAUDE.md` solo cuando vive en la raíz del repo — desde una subcarpeta requiere que cada sesión lo lea a mano.
**Decisión:** Se consolidan `PRD.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `DECISIONS.md`, `CHANGELOG.md` y `CLAUDE.md` en la raíz. Se borra la carpeta `Claude md/`. Supera a D-001.
**Alternativas descartadas:** Mantener duplicados sincronizados a mano en las dos ubicaciones (fuente de desactualización garantizada — ya pasó con PRD/ARCHITECTURE/ROADMAP v1).
**Motivo:** La raíz es donde Claude Code carga `CLAUDE.md` automáticamente, y donde cualquiera del equipo espera encontrar la documentación de un repo sin tener que buscarla.

---

## D-010 — El seed real se acepta temporalmente en el repo público; el ejemplo anonimizado queda versionado

**Fecha:** 2026-07-30
**Contexto:** El commit `ea6f38e` subió `hya-controles-config.seed.json` (datos reales de los 22 clientes: nombre, dotación, consultor, complejidad, CCT) a la raíz de un repo público. Reescribir el historial para sacarlo (`git filter-repo` + force push) rompe los clones del equipo, y no hay credenciales ni datos de empleados en juego.
**Decisión:** Se acepta la exposición actual; el repo pasa a privado más adelante (decisión de negocio, fuera del alcance de esta entrada) y ahí el seed real se muda a SharePoint, quedando en el repo solo `config/hya-controles-config.example.json` con datos ficticios.
**Alternativas descartadas:** Reescribir el historial de `main` ahora (costo alto para un dato que no es secreto en sentido estricto); borrar el archivo del working tree sin más (no saca nada del historial, da falsa sensación de resuelto).
**Motivo:** El costo de una reescritura de historial no se justifica frente a un dato que no es secreto y que de todos modos se resuelve cuando el repo pase a privado.

**Reconfirmado el 2026-08-13 (Willy).** Se le volvió a plantear como el único ítem con riesgo hacia afuera del inventario de escalabilidad. Respuesta: ya lo revisó y no hay exposición que preocupe; el repo pasa a privado y la app se hostea en otro lado más adelante, y ahí el seed real se muda. **No hay acción pendiente en el repo** — la entrada deja de figurar como decisión abierta en `specs/plan-escalabilidad-fases.md`.

---

## D-011 — Migración de `clients` a `code` es aditiva, no un reemplazo de PK en un solo paso

**Fecha:** 2026-07-30
**Contexto:** `ARCHITECTURE.md` §2 (v2.0) describe pasar `clients` de `++id` a `&code` como clave primaria en un solo salto de schema (v3→v4), reescribiendo las FK de `groupers`, `fileProfiles`, `sessions`, `controlRuns` y `clientCatalogs`. Eso toca los 9 archivos que hoy usan `clientId` y no entrega funcionalidad nueva por sí solo.
**Decisión:** v4 agrega `code` como índice único (`&code`) junto a `++id`, que sigue siendo la PK. Las tablas nuevas (`controlConfigs`) usan `clientCode` desde el día uno; las tablas existentes siguen con `clientId` hasta que algo funcional lo exija. El cierre de la migración (FKs a `clientCode`, drop de `clientId`) queda como tajada opcional (T10 de `PLAN_v2.md`).
**Alternativas descartadas:** El big-bang que describe `ARCHITECTURE.md` §2 (alto riesgo, cero valor entregado en el camino).
**Motivo:** El resultado observable para el seed compartido es el mismo (clientes referenciados por `code`); repartir el riesgo en pasos reversibles vale más que cerrar el schema ideal de una sola vez.

---

## D-012 — Se saca el atributo `f1359`; catálogo de consultores propio; ejemplo anonimizado eliminado

**Fecha:** 2026-07-30
**Contexto:** Decisión de Guillermo, tres cambios relacionados. (1) `f1359` era el único atributo del modelo que no correspondía a ningún control real de los 10 existentes — quedó marcado como ambigüedad abierta en T4 (ver PR #59) y ahora se resuelve sacándolo del todo. (2) Los "consultores" solo existían como valor derivado de `clients[].consultant` o de `teams[].lead` — no había forma de declarar un consultor nuevo (ej. Florencia, Eileen, Laura) sin asignarlo antes a un cliente. (3) `config/hya-controles-config.example.json` (2 clientes ficticios de T0) ya no hace falta.
**Decisión:** Se borra `attributes.f1359` de todos los clientes del seed real y del modelo (formulario, autocompletado, `SEED_SCHEMA.md`). Se agrega `consultants: [{ name }]` como catálogo de nivel raíz del seed — mismo rol que `teams`, pero para nombres de consultores, con o sin cliente asignado todavía. Se agrega el equipo `EQ_TOYOTA` (sin `lead` asignado — `teams[].lead` ahora puede ser `null`). Se borra `config/hya-controles-config.example.json`; los tests que lo usaban arman su propio seed de prueba en memoria.
**Alternativas descartadas:** Dejar `f1359` "por las dudas" (generaba la misma pregunta sin respuesta en cada tajada que tocara scopes); mantener el ejemplo anonimizado "por si sirve" (sin ningún uso real siete tajadas después de creado, y los tests no lo necesitan como archivo commiteado).
**Motivo:** Los tres cambios reducen el modelo a lo que efectivamente se usa — un atributo sin control que lo consuma, un catálogo de consultores incompleto, y un archivo de ejemplo sin lectores reales.

---

## D-013 — Modo admin (T6): contraseña generada por el agente, no elegida por Guillermo

**Fecha:** 2026-07-30
**Contexto:** T6 pide una contraseña real para el hash SHA-256 de `#/admin` (D-005 ya definió que es barrera de acceso, no seguridad real). Se le preguntó a Guillermo si prefería decirla él o que se generara una, sin respuesta en el momento de implementar.
**Decisión:** Se generó una contraseña al azar (`KjZiorNwZ8hyfS`) y se hasheó en `js/ui/adminView.js` (`ADMIN_PASSWORD_HASH`). Queda documentada acá en texto plano a propósito — no protege nada sensible (D-005) y Guillermo la necesita para entrar la primera vez. Puede rotarla cuando quiera: cambiar el hash en `adminView.js` (`sha256("nueva contraseña")` en cualquier consola con Web Crypto).
**Alternativas descartadas:** Bloquear T6 hasta tener respuesta (la tajada no dependía de nada más para avanzar); dejar un valor por defecto obvio tipo "admin" (peor barrera de acceso accidental, que es la única función real que cumple).
**Motivo:** Auto Mode — con una decisión de bajo impacto y reversible (rotar la contraseña es cambiar una constante), conviene avanzar y avisar en vez de bloquear la tajada.

**Cierre 2026-08-12 (decisión de Willy).** El hash **sale del código fuente**. Ahora la contraseña se
cambia desde un panel en `#/admin` ("🔑 Cambiar contraseña") y su hash queda en
`appConfig.adminPasswordHash` (IndexedDB del navegador). La contraseña la elige Willy, nunca un agente, y
no vuelve a quedar escrita en un repo público. La del código queda como **contraseña de arranque**: sirve
sólo mientras ese navegador no tenga una propia guardada —así ningún navegador del equipo queda afuera— y
mientras se use, la pantalla lo avisa y ofrece cambiarla. Mínimo 12 caracteres.

**Lo que Willy pidió y no se puede hacer, con el motivo:** que la app le mande la contraseña por mail a
la casilla de Willy y la vaya rotando por apertura. Las dos cosas necesitan un servidor: uno que
guarde la credencial del correo (en una página estática iría en el mismo repo público donde ya estaba el
hash, o sea peor que el problema que resuelve) y uno que sepa cuál es la clave vigente en cada apertura —
un navegador no puede coordinar eso con otro. Sumar un servicio de mail de terceros tampoco entra: la app
no tiene dependencias de runtime más allá de los CDN de `index.html` (CLAUDE.md).

Si eso se quiere de verdad, el camino es el que ya está en el ROADMAP: mudar el hosting de GitHub Pages a
infraestructura de H&A, y ahí sí un endpoint mínimo puede mandar un código de un solo uso por mail. Es
trabajo de v4 (backend real), no algo que se pueda encajar en la app de hoy.

**Se descartó también** un script de línea de comandos (`tools/hash-admin-password.mjs`, escrito y borrado
el mismo día): calculaba el hash sin que la contraseña pasara por un chat, pero obligaba a Willy a abrir
una terminal para rotar una clave, que es exactamente la fricción que hizo que el tema quedara abierto seis
semanas. Un panel en la pantalla que ya está abierta no tiene ese problema.

**Límite que sigue en pie:** la contraseña guardada es **por navegador**. No viaja en el seed a propósito —
un seed es un archivo que se manda por SharePoint y se importa a mano, así que meter ahí el hash de acceso
lo reparte en un archivo que circula por mail, que es el mismo problema con más pasos. Cada navegador del
equipo la define una vez.

---

## D-014 — T9 ejecutado: agrupadores como control del registry, sin migrar el historial viejo

**Fecha:** 2026-07-31
**Contexto:** D-008 (2026-07-29) ya había decidido retirar `#/wizard/:clientId` en favor de un control del `CONTROL_REGISTRY`. Al implementarlo (T9 de `PLAN_v2.md`, spec en `specs/plan-v2-t9-t10.md`) aparecieron dos decisiones concretas no cubiertas por D-008: qué hacer con las corridas viejas ya guardadas por agrupadores, y cómo declarar en el registry un control cuyo segundo archivo (Resumen) puede venir en 2 formatos distintos.
**Decisión:**
1. Se retira `#/wizard/:clientId` y `#/results/:sessionId` enteros (borrados `js/ui/wizard.js` y `js/ui/resultsView.js`). Las tablas `sessions`/`sessionFiles`/`sessionResults` con corridas viejas quedan huérfanas en IndexedDB — sin pantalla que las muestre, sin migración a `controlRuns`. Confirmado por Guillermo el 2026-07-31.
2. El nuevo control `agrupadores` declara **2 additionalFiles opcionales** para el Resumen (`resumen_largo_excel` y `resumen_tabulado_horizontal`) en vez de un selector de tipo en runtime — el registry no tiene mecanismo para "un additionalFile con fileType elegible al vuelo". `controlsWizard.js` exige con un caso puntual en `canGoNext` que llegue al menos uno de los dos (mismo patrón que usan Brutos/GS Pers/NR para sus columnas del Tabulado).
3. La selección de agrupadores + umbrales del control vive en `controlConfigs` (`agrupadores_config`), mecanismo de T5 — mismo patrón que `rva_config` de Rendimiento vs Asiento.
**Alternativas descartadas:** Migrar `sessions` a `controlRuns` (más trabajo para un historial que, según Guillermo, no hace falta conservar accesible); replicar el selector de tipo de Resumen del wizard viejo dentro del registry (hubiera exigido extender el contrato de `additionalFiles`, que hoy asume un `fileType` fijo por entrada).
**Motivo:** Los tres puntos priorizan reusar la infraestructura ya construida en T5 (`controlConfigs`) y en el propio `controlsWizard.js` (casos puntuales por `controlId`, ya usado por `rend_vs_asiento`) antes que ampliar el contrato del registry para un caso que solo tiene este control.

---

## D-015 — Segmentación real de controles por cliente/sistema (los 10 de M4 quedan solo para Marval)

**Fecha:** 2026-07-31
**Contexto:** T4 (2026-07-29) construyó `scope`/`scopeMeta`/`appliesWhen` en las 11 entradas del registry, pero dejó los 11 en `scope: 'general'` — se ofrecían a cualquier cliente por igual. Guillermo pidió segmentación real: los 10 controles construidos contra reportes de M4 hoy sólo tienen sentido para Marval; un cliente nuevo no debería verlos. Además `ARCHITECTURE.md` §4 sólo define tres scopes (`general`/`convenio`/`cliente`) y no cubre "estándar del sistema de origen" (Meta4 vs Axton), que es justo lo que hacía falta para poder "promover" un control de Marval a general-de-Meta4 sin inventar nada nuevo.
**Decisión:**
1. Se agrega un cuarto scope, `'sistema'` (`scopeMeta.sourceSystems: ['meta4' | 'axton']`), documentado en `js/controls/scope.js` y `registry.js`. Ningún control lo usa todavía — es el mecanismo de "promoción" para cuando se confirme que un control de Marval aplica a cualquier cliente Meta4.
2. Los 10 controles de M4 pasan a `scope: 'cliente'`, `scopeMeta: { clients: ['MARVAL'] }` (constante `MARVAL_ONLY` en `registry.js`, para que "promover" uno sea cambiar una línea). `agrupadores` queda `scope: 'general'`.
3. La resolución de "¿este control se le ofrece a este cliente?" vive en un módulo nuevo (`js/controls/scope.js`), con precedencia **override de admin (`controlConfigs.status`) → scope/scopeMeta → `appliesWhen`**. El override de admin, que ya existía en el schema de T5 pero nadie leía, pasa a funcionar de verdad — es la vía de escape si una clasificación queda mal cargada.
4. Los controles que no aplican a un cliente se **ocultan del todo** (se retira la sección "Otros controles" que T4 había introducido colapsada). `controlsWizard.js`, `checklistView.js` y `#/admin` (columna "Aplica hoy") respetan la misma resolución.
**Alternativas descartadas:** Dejar los 10 controles en `scope: 'general'` con `appliesWhen` restringido por atributo (no hay un atributo de cliente que distinga "es Marval" de forma genérica — hubiera sido inventar un atributo ad-hoc para lo que ya es, literalmente, el `code` del cliente); mostrar los no aplicables colapsados en vez de ocultarlos (Guillermo prefirió ocultar; el override de admin ya cubre el caso de una regla mal cargada).
**Motivo:** El pedido es de negocio, no de código — "un cliente nuevo no debería ver la batería de Marval". El mecanismo de T4 ya estaba construido; faltaba clasificar de verdad y hacer que el override de admin, ya modelado desde T5, tuviera efecto real.

---

## D-016 — T10 ejecutado: cierre de la migración a `clientCode` (DB v6)

**Fecha:** 2026-07-31
**Contexto:** D-011 (2026-07-30) había dejado el cierre de la migración de `clientId` a `clientCode` como tajada opcional ("sólo si algo funcional lo pide"). Guillermo decidió hacerla igual, como deuda técnica preventiva, sin que hubiera un caso bloqueado hoy — `controlConfigs` (T5) ya convivía bien con `clientId` en el resto de las tablas.
**Decisión:**
1. Antes de escribir la migración se probó empíricamente (script descartable con `fake-indexeddb`) qué hace Dexie al cambiar la primary key de una tabla existente: tira `DexieError [UpgradeError]: Not yet support for changing primary key`. Esto **no está soportado**, a diferencia de agregar o quitar un índice secundario (probado también, funciona sin pérdida de datos).
2. Por eso `groupers`, `fileProfiles`, `sessions` y `controlRuns` (todas `++id`) migran agregando `clientCode` como índice nuevo y sacando `clientId` del índice — la primary key real (`++id`) no se toca, sólo cambia por qué campo se puede hacer `.where(...)`.
3. `clientCatalogs` es la excepción: su primary key hoy **es** `clientId` (no tiene `++id`). Por la limitación del punto 1, sigue siendo `clientId` la primary key real por dentro — se le agrega `clientCode` como índice secundario, y `getClientCatalog`/`saveClientCatalog`/`deleteClientCatalog` resuelven ese `clientId` internamente (vía `getClientByCode`) para que nada fuera de `db.js` tenga que saberlo.
4. Los 9 archivos que usaban `clientId` (`db.js` y las 8 pantallas que lo consumían) pasan a hablar en `clientCode` para estas 5 tablas. Las **rutas de la URL siguen usando el id numérico de siempre** (`#/controls/:clientId`, `#/client/:id/groupers`, etc.) — la conversión id→code pasa a ser interna, resuelta una vez por pantalla (`getClient(id)` seguido de `.code`), tal como preveía la spec.
**Alternativas descartadas:** Intentar cambiar la primary key de `clientCatalogs` de todos modos (Dexie lo rechaza en tiempo de upgrade — no es una opción, es una limitación de la librería); dejar `clientCatalogs` sin migrar nada (rompía la consistencia de "las 5 tablas hablan en `clientCode`" sin necesidad, ya que agregar el índice secundario alcanza).
**Motivo:** Repartir el riesgo real (cambiar primary keys) del riesgo aparente (agregar índices) — lo primero Dexie ni siquiera lo permite, lo segundo es una operación bien soportada y ya probada en este mismo repo (T2, T5). La spec completa queda en `specs/plan-v2-t9-t10.md`.

---

## D-017 — `.claude/skills/` y `.claude/settings.json` pasan a versionarse

**Fecha:** 2026-08-04
**Contexto:** Agregar un control nuevo toca 6 archivos en 4 capas (parser, `fileUpload.js`, `controlsWizard.js`, módulo del control, `registry.js`, test) más la cadena `test:unit` de `package.json`. Cuatro de esos puntos son cableado mecánico que no se deduce leyendo un solo archivo — el encabezado de `registry.js` documenta el contrato del registry pero no los 4 lugares de `fileUpload.js` ni el mapa `AUTO_DETECT` del wizard. En la práctica cada control nuevo se agregó copiando el anterior y descubriendo los olvidos por síntoma (la pill aparece pero el archivo no se puede subir, o se sube y no se auto-detectan las columnas). Además los patrones de UI que Willy fijó como criterio del proyecto (hero de diferencias, ocultar filas/columnas sin valor real — CLAUDE.md §11) vivían solo como pendientes anotados, sin un lugar que los exija al construir.
**Decisión:**
1. Se agrega `.claude/skills/nuevo-control/SKILL.md`: los 6 puntos de integración con referencias `archivo:línea` a la implementación de referencia (`nr.js`), los contratos de `run`/`summarize`/`renderResults`, los patrones de UI obligatorios, el mínimo de test exigido y una lista de errores concretos a no cometer (encabezada por "no consolidar por legajo", que da diferencias falsas en todo empleado con doble liquidación en el mes).
2. `.gitignore` pasa de `.claude/` a `.claude/*` con `!.claude/skills/` y `!.claude/settings.json`. La barra final impide re-incluir: con `.claude/` git no desciende al directorio y las negaciones no tienen efecto.
3. Se agrega `.claude/settings.json` con el allowlist de comandos del proyecto (los scripts de `package.json`, el runner `node --input-type=module`, `python3 -m http.server` para servir la app, y lecturas de git). Es el equivalente compartido de lo que cada uno iba aprobando a mano.
**Alternativas descartadas:** Dejar la guía como una sección más de `CLAUDE.md` (se lee siempre, en toda sesión, y agregar ~200 líneas de cableado de un control encarece cada conversación del repo — una skill se carga solo cuando el pedido la dispara); dejar la skill a nivel usuario y no versionarla (no la ve el resto del equipo, que es justo el punto); derivar el allowlist de los transcripts con el skill `fewer-permission-prompts` (los transcripts de Willy están en su máquina, no en el repo ni en el contenedor remoto — el allowlist se derivó de `package.json` y `.github/workflows/ci.yml`).
**Motivo:** El conocimiento de "cómo se agrega un control acá" estaba solo en la cabeza de quien lo hizo la vez anterior y en el diff del control previo. Escribirlo como skill lo pone donde se usa (al momento de construir, no al momento de leer docs) y lo versiona para el equipo.

---

## D-018 — CONTA admite subir varios archivos en Rendimiento vs Asiento

**Fecha:** 2026-08-05
**Contexto:** Todos los `additionalFiles` del wizard siguen el mismo patrón desde el bootstrap: un archivo por slot (`initFileUploadStep` en `js/ui/fileUpload.js`). Marval necesita juntar varios meses de Contabilidad Desglosada (CONTA) en una sola corrida de "Rendimiento vs Asiento", y no hay ningún control que necesite eso hoy con otro tipo de archivo.
**Decisión:**
1. `initFileUploadStep` bifurca al principio: si `fileType === 'conta_file'` delega en una función nueva, `initContaMultiUpload`, en vez de generalizar el patrón de un-archivo-por-slot para todos los tipos. El resto de los `additionalFiles` (incluido `cc_x_ee_file`, el otro archivo de este mismo control) no cambia.
2. `initContaMultiUpload` mantiene una lista de `entries` (`{ fileName, parsedRows, parseMetadata }`, uno por archivo subido) y expone una sola zona de drop que acepta selección/arrastre múltiple y sigue aceptando más archivos después de la primera carga; cada entry tiene su botón "✕ Quitar". El objeto que se le devuelve al wizard (`data.parsedRows`, `.parseMetadata`, `.fileName`) tiene la misma forma que el de un archivo único — el resto del pipeline (`runRendVsAsiento`, `saveControlRunFile`, etc.) no sabe que hubo más de un archivo.
3. `mergeContaFiles` (`js/parsers/contaExcel.js`) concatena las filas parseadas de todos los archivos y detecta filas idénticas entre archivos *distintos* comparando el `JSON.stringify` de la fila completa — incluye `ID_CONTA`, así que dos meses con el mismo empleado/concepto/importe recurrente no matchean (cada corrida contable de M4 tiene su propio `ID_CONTA`), pero subir el mismo archivo dos veces por error sí se detecta. Repeticiones dentro de un mismo archivo no cuentan como duplicado cruzado. El resultado es un aviso no bloqueante (`parseMetadata.duplicates`), nunca un error.
4. El guard existente en `controlsWizard.js` (`prev !== data`, para re-renderizar el editor de mapeo cuando cambia CONTA) sigue funcionando sin tocarlo: `initContaMultiUpload` reusa la misma referencia de `data` cuando sólo se está re-mostrando el estado ya cargado, y crea una referencia nueva únicamente cuando el usuario agrega o quita un archivo.
**Alternativas descartadas:** Generalizar `additionalFiles` en el registry para que cualquier archivo pueda declararse `multiple: true` (más flexible, pero hoy ningún otro control lo necesita y el mecanismo de mapeo de columnas de los archivos "no fijos" no está pensado para múltiples headers distintos a la vez — se puede migrar a esto después si aparece un segundo caso real); pedir que el usuario combine los meses en un solo Excel antes de subirlo (le devuelve a Marval un paso manual que la herramienta existe justamente para evitar).
**Motivo:** Resolver el caso real (CONTA de Marval en Rendimiento vs Asiento) sin generalizar un mecanismo que hoy sólo tiene un consumidor.

---

## D-019 — Paso 1 del wizard: de una fila de pills a lista filtrable con badge de origen

**Fecha:** 2026-08-05
**Contexto:** D-015 clasificó los 11 controles por origen (`general`/`sistema`/`convenio`/`cliente`), pero el Paso 1 del wizard (`controlsWizard.js` → `renderStepControls`) seguía mostrándolos como una sola fila de pills sin ninguna marca de a qué universo pertenece cada uno. Con Marval (10 de los 11 controles) ya era una pared; iba a empeorar a medida que se promuevan controles a `scope: 'sistema'` y se agreguen clientes. Guillermo pidió explorar el ordenamiento con mockups interactivos y eligió: lista densa con panel lateral (qué archivos va a pedir el Paso 2) + filtro de origen y buscador por encima.
**Decisión:**
1. `js/controls/scope.js` gana `controlOrigin(ctrl, client)`: devuelve `{ tier, label }` para la UI. `tier` sólo tiene dos valores visuales (`'general'` | `'scoped'`) — **deliberadamente no usa los colores del semáforo de resultados** (ok/warn/error); el texto (`label`, ej. "Meta4", "MARVAL") es lo que distingue el origen puntual, no el color. Queda separado de `scopeLabel` (el texto largo que ya usaba `#/admin`).
2. `renderStepControls` deja de agrupar por bloques con expansión (`buildControlBlocks`/`renderBlockHtml`/`data-group`) y pasa a una lista plana de filas (`.ctrl-row`, un `<button>` por fila — un control con modos como Brutos aporta una fila por modo, con el modo como badge en vez de un pill que hay que expandir). Arriba, chips de filtro por origen (sólo los que ese cliente efectivamente tiene) + buscador por nombre/descripción. Al lado, un panel (reusa `.wizard-onepane`/`.wizard-section-label` del rediseño de Paso 2) que responde en vivo "¿qué controles vas a ejecutar?" y "¿qué archivos te van a pedir?" — hoy esa pregunta sólo se contestaba llegando al Paso 2.
3. Container pasa de `#js-control-pills` a `#js-control-rows`; la clase de fila activa pasa de `pill--active` a `ctrl-row--active` (`tests/e2e/controlsWizardScope.spec.js` y `agrupadoresControl.spec.js` actualizados — el `data-ctrl="<id>"` de cada fila no cambió).
**Alternativas descartadas:** Filtros + grilla de tarjetas sin panel lateral (mockup "C" — resuelve mejor a 30+ controles, pero con 11 el filtro sobra y no contesta la pregunta de archivos); rutinas guardadas ("cierre mensual" en un click — mockup "D", anotado como feature a futuro en CLAUDE.md §11: resuelve una pregunta distinta, "qué corro este mes", no el apilamiento en sí, y requiere una entidad nueva en IndexedDB).
**Motivo:** El pedido de Guillermo. El origen deja de ser información invisible y pasa a ser filtro; el panel lateral acorta el ida y vuelta entre Paso 1 y Paso 2.

---

## D-020 — Los entregables que van a Finanzas no llevan información de HR

**Fecha:** 2026-08-05
**Contexto:** Al diseñar el reporte de Acreditaciones (D-021) se propusieron para la hoja `CONTROL` del .xlsx una columna con la cantidad de empleados por lista y un bloque de excepciones (los empleados que están en el listado de pago sin importe). Guillermo rechazó las dos: el archivo de acreditaciones lo recibe Finanzas/tesorería del cliente, y **en varios clientes Finanzas no tiene acceso a información de HR**. Hasta ahora todos los controles generaban archivos para el equipo de Payroll, así que la distinción no había aparecido.
**Decisión:**
1. Cuando el archivo que genera un control está destinado a Finanzas/tesorería del cliente (y no al equipo de Payroll), **no incluye información de HR**: dotación, conteos de empleados, altas/bajas, comparaciones de headcount entre períodos, excepciones por empleado, ni atributos del empleado (jornalizado/mensualizado, centro de costo, puesto). Va sólo lo necesario para ejecutar el pago: legajo, nombre, CUIT, CBU, banco, importe y fecha.
2. Eso **no** significa perder la información: se muestra en la pantalla de resultados de la app, que la ve el analista de H&A. En Acreditaciones ahí viven el conteo por lista, las alertas de integridad, el corte por banco y las filas sin asignar.
3. Los controles cuyo entregable es para Payroll (Brutos, GS Pers, NR, etc.) no cambian: siguen exportando lo que exportan.
4. La regla quedó escrita en `CLAUDE.md` §6.5 (se lee en toda sesión) y en el skill `nuevo-control` (se lee al construir el próximo control), no sólo acá.
**Alternativas descartadas:** Dejar la decisión a criterio de quien construye cada control (es justo el criterio que no se puede reconstruir mirando el código, y el costo de equivocarse es mandarle a Finanzas de un cliente información que no debería ver); dos exports por control, uno "interno" y uno "para el cliente" (duplica la superficie de export de cada control para un caso que hoy tiene un solo consumidor — se puede hacer si aparece un segundo).
**Motivo:** Pedido explícito de Guillermo, con el pedido adicional de dejarlo registrado como guardrail para los próximos controles.

---

## D-021 — Control Acreditaciones: primer control sobre un archivo de Axton

**Fecha:** 2026-08-05
**Contexto:** Los 11 controles existentes cruzan reportes de Meta4 (10 de ellos scopeados a Marval, D-015) y el adaptador Axton quedó fuera de alcance en PLAN_v2 §0.3. Guillermo pidió un control de Acreditaciones a partir del export `contacred` de Axton, arrancando por Plastic Omnium Pilar pero con la intención explícita de que aplique a todo el espectro Axton, porque ese archivo tiene el mismo formato en todas las cuentas de Axton. Se reconstruyeron las reglas contra dos archivos reales del mismo período: el export crudo y el reporte que el equipo armaba a mano.
**Decisión:**
1. El control entra directo como `scope: 'sistema'` con `sourceSystems: ['axton']` — lo ven los 8 clientes Axton — y no como `scope: 'cliente'` de POP. Es la primera entrada del registry que se ofrece a clientes Axton además de `agrupadores`, y **no abre el adaptador Axton**: es un control puntual sobre un archivo puntual, sin Tabulado (`tabRequired: false`).
2. Arranca con el modo "Generar Reporte" (`acreditaciones_reporte`), declarado con `group: { id: 'acreditaciones', mode: 'Generar Reporte' }` para que el modo "Controlar" (cruce contra el Tabulado, todavía sin definir) entre después como segunda entrada del mismo grupo sin renombrar nada.
3. `acreditaciones_file` va con `FIELD_DEFS: []`, como `conta_file` y `cc_x_ee_file`: el formato es fijo, el parser resuelve las columnas por nombre (tolerando acentos, mayúsculas y espacios duros) y tira un error en español nombrando las columnas que faltan si el archivo no es el esperado. No hay mapeo manual de columnas ni auto-detección en el wizard.
4. **La consolidación por legajo, que es obligatoria en todos los otros controles, acá no se aplica a propósito.** La unidad del reporte es la acreditación, no el empleado-mes: un legajo con anticipo + quincena + mensual tiene tres acreditaciones en tres listas distintas y sumarlas sería el bug, no lo contrario. El test lo cubre como regresión.
5. La agrupación de las hojas es por **(tipo de liquidación normalizado, fecha de acreditación)**, no por el número de `Listado` de Axton: los listados "rio" y "otros" del mismo pago se mergean, y un mismo listado con dos liquidaciones se parte en dos hojas. Los tipos se normalizan por patrón sobre el texto crudo, con fallback a la etiqueta limpia — nunca se descarta una acreditación por no reconocer su tipo.
6. Las filas sin fecha de acreditación heredan la de su liquidación **sólo si esa liquidación tiene una única fecha** en el archivo; si tiene varias van a una hoja `SIN ASIGNAR` con alerta. Deliberadamente no se replican las reclasificaciones de criterio del analista (en el archivo de referencia, un anticipo sin fecha había sido movido a mano a la hoja de 1era Quincena).
7. El cierre de la hoja `CONTROL` va con fórmulas de Excel, salvo el "Total archivo Axton", que es un literal leído del origen: si fuera una fórmula sobre nuestras propias hojas la diferencia daría cero siempre y no probaría nada.
   *(Nota del 24/12/2026: desde D-143 ese total sale de la fila de total del archivo, no de la suma de lo leído. Valen «Total General», «Total General (n legajos)»
   y «Total» a secas, si es uno solo y cierra la hoja.)*
**Alternativas descartadas:** Scopearlo a POP y promoverlo después (Guillermo confirmó el formato común de Axton en la misma conversación, así que el paso intermedio no aportaba); agrupar por número de `Listado` (no reproduce el archivo real: ni el merge de rio/otros ni el corte por liquidación dentro de un mismo listado); inferir la fecha de las filas huérfanas por proximidad o por el resto del mes (adivina un criterio que es del analista).
**Motivo:** El reporte se armaba a mano todos los meses. Las reglas reconstruidas reproducen el archivo de julio de POP al centavo (14 listas, cierre 0,00) — ver `specs/control-acreditaciones-axton.md`.

---

## D-022 — El reporte de Variaciones de OPmobility va como HTML standalone, fuera de la app de controles

**Fecha:** 2026-08-06
**Contexto:** El documento base validado por Gaby y Guille pide un HTML con exportación a PDF que compare el tabulado de OPmobility de dos períodos y muestre la variación por empleado de determinados conceptos. La batería de controles de la app (`index.html` + `CONTROL_REGISTRY`) cruza un reporte contra el Tabulado del período y guarda todo en IndexedDB por sesión; acá el cruce es Tabulado contra Tabulado de **dos períodos distintos**, el consumidor del entregable es un PDF para el cliente, y el pedido explícito es que el mes siguiente alcance con subir un solo archivo.
**Decisión:**
1. Entra como `reportes/opmobility-variaciones.html`, **un solo archivo standalone** que se abre con doble click: sin ES modules, sin SheetJS ni Dexie, sin build. El tabulado ya es HTML, así que se parsea con `DOMParser` — no hace falta ninguna librería.
2. **No** se agrega al `CONTROL_REGISTRY`. El modelo de sesión de la app (un período, un Tabulado, resultados en IndexedDB) no representa una comparación entre dos períodos, y forzarlo implicaría tocar el wizard, el schema y el scope por cliente para un entregable que es un PDF, no una pantalla de control.
3. Persistencia en **`localStorage` del período completo** (empleados y valores de los conceptos configurados, no el tabulado crudo), más export/import JSON para mover el histórico entre máquinas. El JSON tiene datos de empleados: se avisa al exportar, igual que con el export de sesión de la app.
4. Los conceptos se matchean **por código del `<th>`**, nunca por posición de columna: la cantidad de columnas del tabulado cambia entre meses. La fila `TOTAL GENERAL` (con `colspan=3`, corrida 2 columnas) se usa **sólo para validar sumas**, y la validación se muestra como aviso en pantalla.
5. Con período anterior en 0 el porcentaje se informa **`s/base`**, no 100%: un aumento desde cero no tiene variación porcentual y mostrar 100% invita a leerlo como "duplicó".
6. Los patrones de UI del proyecto que sí aplican se aplican: hero de empleados con y sin diferencia (§11.2), y el filtro de ocultar filas sin valor real (§11.1) **apagado por defecto**, porque el documento base pide explícitamente que el empleado sin dato en un mes se muestre en 0,00.
**Alternativas descartadas:** Meterlo como control de la app con `mode: 'Generar Reporte'` (el registry no modela dos períodos y el entregable no es un .xlsx para Payroll); generar el PDF con una librería (pdf.js no genera, y sumar jsPDF/html2pdf rompe la regla de cero dependencias del proyecto — la impresión del navegador con `@page { size: A4 landscape }` da el mismo resultado); guardar el tabulado crudo en lugar del período parseado (pesa ~1 MB por archivo y no cabe en `localStorage` a los pocos meses).
**Motivo:** Pedido del documento base (`specs/reporte-variaciones-opmobility.md`), reconstruido y verificado contra los dos tabulados reales de muestra.

---

## D-023 — Variaciones entra a la app: soporte de Tabulado HTML y comparación entre dos períodos

**Fecha:** 2026-08-06
**Contexto:** En D-022 el reporte de Variaciones de OPmobility quedó como HTML standalone, fuera del `CONTROL_REGISTRY`. Guillermo lo buscó en la pantalla de Controles de Plastic Omnium Florida y no estaba, y confirmó que ahí es donde tiene que estar. Además confirmó que el tabulado de OPmobility **es el mismo archivo** que se carga en el paso "Tabulado" de la app para ese cliente.
**Decisión:**
1. **Soporte de Tabulado HTML en el paso de Tabulado** (`js/parsers/tabuladoHtml.js`). Se verificó que hoy la app no puede leer ese archivo: SheetJS no lo reconoce como HTML, lo lee como texto plano y lo parte por las comas de los atributos `style=`, así que la primera "columna" termina siendo el `<span>` del encabezado. `parseTabuladoControl` y `detectHeaders` detectan el formato (`isHtmlTabulado`) y derivan a la rama HTML; el resto de la app no cambia. Para los clientes que traen un Excel real la rama vieja queda intacta, porque la detección mira el contenido.
2. El parser va con **expresiones regulares y no con DOMParser**, para que el mismo código corra en el navegador y en los tests de Node (que no tienen DOM).
3. `autoDetectTabMapping` pasa a aceptar **varios nombres por columna** (`EMPLEADO` o `LEGAJO`, etc.). Con eso el Tabulado de OPmobility se auto-detecta solo y el analista no tiene que mapear columnas a mano.
4. **Dos entradas del registry** (`variaciones_sueldos` y `variaciones_conceptos`) bajo el mismo `group` "Variación entre períodos", con `scope: 'cliente'` de `POF`: los códigos 899999/1000/2517/2519 son de la liquidación de este cliente. Se promueve a `'sistema'` cuando se confirme contra un segundo cliente (mismo camino que D-015).
5. **El período anterior lo resuelve el wizard, no el control.** Antes de llamar a `run()` busca el Tabulado de la corrida del mes anterior del cliente (`getRunFileFromPeriod`, sobre `controlRunFiles`, que ya guardaba las filas parseadas por período) y lo pasa por `mapping.variacionesPrev`. Si ese mes no se corrió, el control lo pide como archivo adicional **opcional** (`tab_prev_file`) y avisa. Así `run()` sigue siendo sincrónico y testeable, y el analista sube un solo archivo por mes en el caso normal.
6. **`null` vs `0` según el destino:** en pantalla, un empleado sin el concepto liquidado en un período muestra `—` (convención del proyecto: `null` es "sin dato"); en el PDF que va al cliente muestra `0,00`, como pide el documento base del reporte.
7. En pantalla, con el filtro en "solo con variación" el pie de tabla dice **"TOTAL de las filas mostradas"** y no "TOTAL GENERAL": el TOTAL GENERAL del reporte es sobre toda la dotación, y usar la misma etiqueta para la suma de un subconjunto invita a leer mal el número. El PDF siempre lleva el total de todos los empleados.
**Alternativas descartadas:** Ampliar el parser de `tab_control` sin detección de formato, tratando el archivo de POF como el caso normal (rompería a los 11 controles existentes de clientes con Excel real); hacer `run()` asíncrono para que el propio control lea IndexedDB (rompe el contrato del registry y hace los tests dependientes de la base); pedir siempre los dos tabulados (es una carga extra por mes que el dato ya guardado hace innecesaria).
**Motivo:** Pedido explícito de Guillermo, que corrige el alcance de D-022. El HTML standalone de `reportes/` queda como está: sirve para correr el reporte sin la app y sin cargar el histórico del cliente.

---

## D-024 — Aclaración de nombres: OPmobility es el nombre nuevo de Plastic Omnium; Pilar y Florida son clientes únicos

**Fecha:** 2026-08-06
**Contexto:** D-022/D-023 documentan el reporte de Variaciones usando indistintamente "OPmobility" y "Plastic Omnium Florida" para el mismo cliente (`POF`), sin dejar explícito en ningún lugar del repo que **OPmobility es el nombre comercial nuevo del grupo Plastic Omnium** — el tabulado que llega de este cliente ya trae "OPmobility" en su encabezado (`EA: OPmobility C-Power Argentina S.A.`), mientras que el resto de la documentación (`ARCHITECTURE.md`, `ROADMAP.md`, `PLAN_v2.md`, D-021) sigue nombrando "Plastic Omnium Pilar" para el cliente de Axton. Guillermo confirmó que **Pilar y Florida son dos sedes que el equipo trata como clientes únicos** (códigos distintos, complejidad y consultor distintos), y que el rebrand a OPmobility aplica al grupo completo, no sólo a Florida.
**Decisión:**
1. Queda anotado que **Plastic Omnium = OPmobility** (mismo grupo, nombre comercial actualizado) y que eso **no cambia** la separación en dos clientes del sistema: `POP` (Plastic Omnium Pilar, Axton, `contacred`) y `POF` (Plastic Omnium Florida, Meta4, tabulado HTML) siguen siendo clientes únicos e independientes en `hya-controles-config.seed.json`, cada uno con su propio scope, sus propios controles y su propio histórico. Nada del código ni de los controles cambia por esta entrada — es una aclaración de nomenclatura, no un cambio de dato ni de scope.
2. En textos nuevos sobre este cliente, usar "OPmobility C-Power Argentina S.A." (o "OPmobility Florida" si hace falta distinguirlo de Pilar) para el `POF`, y "OPmobility Pilar" o "Plastic Omnium Pilar" indistintamente para el `POP` — ambos nombres son válidos porque el tabulado/`contacred` de Pilar todavía puede traer el nombre viejo.
3. **No se tocan los campos `name` del seed** (`"Plastic Omnium Pilar"`, `"Plastic Omnium Florida"`) en esta entrada: son datos reales que ve todo el equipo en el selector de cliente de la app, y renombrarlos es un cambio de UI/negocio que se hace desde el modo admin cuando Guillermo lo pida explícitamente, no como consecuencia de una aclaración de documentación.
**Alternativas descartadas:** Renombrar ya los `name` del seed a "OPmobility Pilar" / "OPmobility Florida" (cambia lo que ve todo el equipo sin que se haya pedido; el pedido fue "revisá que esté anotado", no "renombrá los clientes").
**Motivo:** Pedido explícito de Guillermo — evitar que una sesión futura interprete "OPmobility" y "Plastic Omnium" como dos empresas distintas, o que confunda Pilar con Florida.

---

## D-025 — Acreditaciones: ancla de fecha por Listado, alertas unificadas por grupo, asignación manual

**Fecha:** 2026-08-06
**Contexto:** El export de agosto de Plastic Omnium Pilar mostró un caso que el archivo de julio no tenía: un Listado completo (18336, 13 empleados) sin **ninguna** fecha de acreditación conocida en todo el archivo. Con la regla de D-021 (heredar la fecha por el texto crudo de la liquidación, ambiguo cuando esa liquidación tiene varias fechas en el mes), esas 13 filas caían en `SIN ASIGNAR` — correctamente detectadas, pero como **13 alertas idénticas**, una por empleado, en vez de un solo problema a resolver. Guillermo pidió unificarlas y agregar una forma de asignar la fecha a mano y regenerar el reporte.
**Decisión:**
1. **Se cambia el ancla principal de "texto de la liquidación" a "Listado".** Un Listado es la unidad real del banco: si algún empleado de ese Listado tiene fecha, todos la comparten. `buildReport()` construye `datesByListado` (Map de Listado → fechas conocidas entre sus filas) y, para una fila sin fecha, primero intenta resolver por su Listado; sólo si la fila **no tiene Listado** cae al fallback anterior (fecha única por texto crudo de liquidación, sin distinguir Listado) — necesario para casos como el anticipo suelto de julio de POP (D-021), que no tiene Listado que lo ancle.
2. **Los grupos pendientes se agrupan por la misma clave que se usó para intentar resolverlos** — `L:<listado>` o `Q:<liquidación cruda>` — en vez de quedar como filas sueltas. `results.sinAsignar` pasa de ser un objeto único `{rows, total, count}` a un **array de grupos**, cada uno con su propio `count`/`total`. La alerta correspondiente (`tipo: 'sin_asignar'`) es una por grupo, no una por fila — dice "Listado 18336 — 13 empleados", no 13 líneas idénticas.
3. **Asignación manual con regeneración instantánea, sin volver a cargar el archivo.** `buildReport(rows, cfg, ...)` es una función pura de las filas ya tipadas + `cfg.dateOverrides` (Map de `anchorKey → 'YYYY-MM-DD'`) — no muta `rows`, así se puede volver a invocar con otro `dateOverrides` cuantas veces haga falta. `assignAcreditacionesDate(results, groupKey, isoDate)` y `unassignAcreditacionesDate(results, groupKey)` recomputan el reporte completo a partir de `results._rows`/`_cfg` (guardados en el resultado de `run()` con prefijo `_` para señalar que son estado interno, no parte del contrato público del control). La pantalla de resultados usa un patrón `draw(res)` que reconstruye todo el DOM y vuelve a llamarse a sí misma tras cada asignación/deshecho — el botón "Exportar" queda siempre atado al resultado más reciente.
4. **La asignación manual usa la misma regla de agrupación que las fechas del archivo:** si la fecha asignada coincide con el tipo+fecha de una lista ya existente, el grupo se mergea ahí (con su Listado sumado a la columna `Listado` de esa lista); si no, forma una lista nueva. No hay lógica especial para "fechas asignadas a mano" en el paso de agrupación — sólo en el paso de resolución de fecha, antes de agrupar.
5. **No se persiste entre sesiones.** Las fechas asignadas a mano son una corrección puntual de este run, no una configuración del cliente — un Listado/liquidación nueva aparece cada mes con un número distinto, así que no hay nada reusable de un período a otro. Si el analista cierra la pantalla sin exportar, se pierde (igual que cualquier ajuste manual sobre un run no persistido).
**Alternativas descartadas:** Mantener el ancla por texto de liquidación y sólo agrupar las alertas visualmente (no resuelve el problema real — seguiría fallando en resolver Listados con una sola fecha cuando el texto de la liquidación tiene varias en el mes, un caso más común que el que motivó esto); persistir los `dateOverrides` en `controlConfigs` por cliente (no tiene sentido: la clave `L:<listado>` es específica del archivo de este mes, nunca se repite).
**Motivo:** El pedido explícito de Guillermo. Verificado contra dos archivos reales: julio de POP sigue dando las mismas 14 listas y el mismo cierre en 0,00 (sin regresión), y agosto de POP pasa de 13 alertas sueltas a 1 grupo asignable, que al asignarle la fecha correcta mergea con la lista existente y el cierre sigue en 0,00.

---

## D-026 — Control Acumuladores Ganancias (Axton): entrada de N archivos sin tocar el contrato del registry, y solapas como patrón nuevo de pantalla

**Fecha:** 2026-08-06
**Contexto:** Guillermo pidió el control Acumuladores Ganancias de Axton (segundo control Axton después de Acreditaciones, D-021): genera, desde los crudos `repacumuladores`, el archivo mensual que hoy el analista arma a mano con dos tablas dinámicas encadenadas y un VLOOKUP por mes. Es lo primero del proyecto que necesita **una cantidad variable de archivos del mismo tipo** (un crudo por cada mes de la ventana del SAC teórico — 2 para RG 4030, hasta 8 para RG 4003), y Guillermo pidió que la pantalla de resultados siguiera el patrón visual del motor SIRADIG F572 de H&A: tira de KPIs, solapas y tablas paginadas — algo que el proyecto tampoco tenía todavía.

**Decisión:**
1. **No se extendió el contrato de `additionalFiles`.** La spec original planteaba un flag `multi: true` nuevo en el registry (`state.controlFiles[id][key]` pasando de objeto a array), pero D-018 ya había resuelto exactamente este problema para Contabilidad Desglosada (`initContaMultiUpload` en `js/ui/fileUpload.js`): un `fileType` especial acepta selección/arrastre múltiple, parsea cada archivo por separado y entrega al resto de la app un único `fileData` fusionado. Acumuladores reusa el mismo mecanismo (`initAcumuladoresMultiUpload`) en vez de tocar `canGoNext`/`executeControls`/`saveControlRunFile` en `controlsWizard.js` — el control sigue siendo, para el wizard, un `additionalFiles` de un solo slot como cualquier otro.
2. **Diferencia con CONTA: cada archivo lleva además un período propio (`'YYYY-MM'`).** El nombre del crudo (`repacumuladores.20260728.102501`) trae la fecha de *generación*, que no siempre cae en el mes de los datos. `initAcumuladoresMultiUpload` infiere el período del nombre como punto de partida y lo deja editable con un `<input type="month">` por archivo cargado — el analista lo corrige si no corresponde. Las filas de cada archivo salen tageadas con `_period`/`_fileName`; `acumuladoresGanancias.js` agrupa por `_period`, no por archivo — no le importa cuántos crudos hubo, sólo qué período tiene cada fila. Un archivo sin período asignado hace que `run()` devuelva `{ error }` en vez de ejecutar con datos ambiguos.
   *(Nota del 24/12/2026: desde D-143 también se separan por empresa. Dos crudos del mismo mes frenan, salvo que se declare que son de empresas distintas.)*
3. **El toggle RG 4003 / RG 4030 y el override de códigos de acumulador van en el bloque de configuración del control**, en el mismo lugar del Paso 2 donde ya viven los de Rendimiento vs Asiento, Agrupadores y Acreditaciones (`renderAcumuladoresConfigEditor`, cableado igual que `acreditacionesConfig`). No hay paso nuevo del wizard. El régimen sólo **valida** la ventana esperada contra los períodos subidos (avisa si falta o sobra un mes) — no recorta nada.
4. **Códigos de acumulador (1100–1150) hardcodeados como default, con override por cliente persistido** en `controlConfigs` (`acumuladores_config`, mismo mecanismo que `acreditaciones_config`) — todavía no se confirmó si otra cuenta Axton numera distinto, y el override cubre ese caso sin necesitar un segundo release.
5. **Nuevo componente reusable `js/ui/tabs.js`** (`initTabs`, patrón WAI-ARIA tabs — `role=tablist/tab/tabpanel`, navegación con flechas/Home/End, paneles perezosos y cacheados). Es la primera vez que el proyecto necesita solapas en una pantalla de resultados; hasta ahora el idioma para segmentar contenido era `<details open>` (`catXEmpleados.js`, `rendVsAsiento.js`). Se usa para las dos tablas del control (`MM-AAAA` y `DATOS`), y queda disponible para el resto de los controles.
6. **Patrones de `nuevo-control` que no aplican, documentados como excepción explícita en la spec**: hero de diferencias, semáforo y early-return verde no tienen sentido en un control de generación (no hay nada contra qué comparar, `status: 'info'` siempre salvo error). Sí aplican: ocultar filas/columnas sin valor real, paginación, buscador, export único al final (no uno por tabla) y `esc()` en todo lo interpolado.
7. **Un legajo sin movimiento en el mes de proceso desaparece de la tabla en pantalla** (con un KPI que cuenta cuántos quedaron afuera) **pero se incluye en el `.xlsx` en cero** — a diferencia del criterio general del proyecto ("mostrar sólo lo que tiene valor real"), acá el entregable es el archivo que reemplaza el armado manual y tiene que traer la nómina completa, aunque la pantalla se filtre para que se revise mejor.

**Alternativas descartadas:** Extender `additionalFiles` con `multi: true` como planteaba la spec original (funciona, pero duplica un mecanismo que D-018 ya resolvió para CONTA, tocando cuatro puntos de `controlsWizard.js` para un problema que ya tenía solución); un paso nuevo del wizard para la configuración RG 4003/4030 (más reutilizable a futuro, pero ningún otro control lo necesita hoy y el bloque dentro del Paso 2 ya es el patrón vigente); mostrar los legajos sin movimiento también en pantalla, en cero, para no romper la regla general de "ocultar sin valor real" (con ~308 legajos y sólo unos pocos sin movimiento, la tabla se llena de filas que no aportan nada al analista — el KPI de conteo ya avisa que existen).
**Motivo:** Pedido explícito de Guillermo (`ControlAcumuladoresGanancias.md`, `ReferenciaPatronSiradig.md`), con la reconciliación entre el patrón visual pedido (SIRADIG) y los patrones obligatorios de `CLAUDE.md` §11 resuelta como parte de esta decisión.

---

## D-027 — La Fase 1 de Acumuladores Ganancias reusa `js/ui/resultBlocks.js` en vez de duplicar CSS/markup propio

**Fecha:** 2026-08-07
**Contexto:** Con la spec de Fase 1 de Acumuladores Ganancias ya escrita (`specs/acumuladores-fase1-verificacion.md`) pero sin implementar, se mergeó PR #83: generaliza a los otros 9 controles el mismo lenguaje visual de veredicto + tiles + casos para revisar + chequeos de coherencia + planilla con sticky, sacándolo a un módulo compartido nuevo, `js/ui/resultBlocks.js` (construido *sobre* `js/ui/tabs.js` de D-026). PR #83 excluyó a propósito a Acumuladores Ganancias y a Variación entre períodos ("Willy los está encarando por otro lado"), así que no hay conflicto de código — pero la spec de Fase 1, tal como estaba escrita, iba a reconstruir a mano exactamente lo que `resultBlocks.js` ya resuelve.
**Decisión:**
1. La spec de Fase 1 se actualiza (antes de empezar a codear) para que el Panel de Verificación (Dirección A) use `renderVerdict`/`renderTiles`/`renderIssues`/`renderChecks` de `resultBlocks.js`, y la Planilla (Dirección C) use `enhanceGrid()` para el sticky, en vez de CSS `rb-*` propio duplicado.
2. **Se mantienen 3 tabs (Resumen · Fichas · Planilla), no 2 (Resumen/Detalle) como el resto de los controles** — Guillermo pidió explícitamente las tres direcciones como vistas separadas (panel de verificación, fichas expandibles por legajo, planilla). Se arma con `initTabs` directamente, no con `renderResumenDetalle()` (que asume exactamente 2 tabs). Es una desviación deliberada del patrón de PR #83, documentada en el propio módulo del control.
3. `diffCellHtml`/`mvArrow`/`fmtSigned` de `resultBlocks.js` no se usan: son para variación con signo entre dos valores (comparación), y Acumuladores es un control de generación sin ese concepto.
4. `resultBlocks.js`/`tabs.js` quedan marcados en la spec como "puede leer/importar, no modificar sin consultar" — son compartidos por los 9 controles de PR #83 más este; cualquier cambio ahí impacta producción ya desplegada.
**Alternativas descartadas:** Ignorar `resultBlocks.js` y seguir con la spec original tal cual estaba escrita (duplica CSS/lógica que ya existe, dos implementaciones del mismo patrón visual divergiendo con el tiempo); forzar Acumuladores al patrón de 2 tabs de los otros 9 controles (no representa el pedido real de Guillermo — B y C son dos formas genuinamente distintas de ver el detalle, no una sola tabla).
**Motivo:** Evitar mantener dos implementaciones del mismo patrón (una en `resultBlocks.js`, otra hecha a mano en `acumuladoresGanancias.js`) cuando la primera ya está en producción y validada por 9 controles.

---

## D-028 — Rediseño de la pantalla de Variación entre períodos: escalón, causas y matriz de transición

**Fecha:** 2026-08-07
**Contexto:** La pantalla de resultados de `variaciones_sueldos`/`variaciones_conceptos` (D-023) mostraba una tabla de variación en pesos y listo. Analizando los dos tabulados reales de OPmobility (2ª quincena marzo y abril 2025) salieron tres hallazgos que la tabla no mostraba: el premio de progreso (`2517`) no es un importe libre, se paga en **escalones fijos** (0/50%/70%/100% de una base); 14 de los 23 empleados que bajaron de escalón **no tienen ninguna licencia, ausencia, franco ni permiso cargado** que lo explique; y el reporte de Variación Sueldos (`899999`+`1000`) da **0,00 en los 71 empleados los dos meses**, porque `899999` es el valor de escala de la categoría (4 valores fijos en toda la planta), no un sueldo. Se explora el rediseño en tres direcciones visuales (`https://claude.ai/code/artifact/a69789a0-65e7-4b43-84af-b06a9c448491`), validadas por Guillermo.
**Decisión:**
1. **Dirección "Qué cambió y por qué" entra como pantalla principal** de `renderVariacionesResults` (antes solapa única): veredicto, tiles (dotación, Bruto del Tabulado, legajos que bajaron de escalón, sin causa visible), lista de "legajos para poder explicar" y matriz de transición de escalones (heatmap secuencial de un solo hue, `color-mix()` sobre `--color-primary`). La tabla completa que existía antes queda como **solapa "Detalle"** (dirección "Planilla comparativa"), con una columna de Escalón agregada cuando aplica — usa `initTabs` (`js/ui/tabs.js`), el mismo componente de Acumuladores Ganancias (D-026).
2. **Detección de escalón genérica, no hardcodeada al cliente.** `detectarEscala()` mira los valores no-cero de un concepto (un solo código, nunca la suma de Sueldos) juntando los dos períodos: si son pocos (≤6) y se repiten, es una escala; si no, es un importe libre y no se muestra escalón. Cada valor se ubica como % del escalón más alto (`escalonDe`). Un legajo presente ese período sin dato en el concepto liquidó 0% — pero un legajo ausente del Tabulado ese período (alta/baja) no tiene escalón, para no confundir "no le tocaba" con "perdió el premio".
3. **Causa de una baja de escalón = tiene algo cargado en conceptos de ausencia conocidos** (`CODIGOS_AUSENCIA`: licencias, ausencias, francos, permisos) en el período actual. Es una lista de códigos, no un cálculo genérico — si otro cliente usa otros códigos, se amplía la lista o se promueve a config por cliente cuando aparezca el segundo caso (mismo camino que D-015/D-024 para el scope).
4. **El titular del veredicto es siempre sobre lo que encontró el reporte, nunca sobre el Bruto total.** El Bruto del Tabulado se muestra como contexto (tile + subtítulo), pero no maneja el semáforo ni el texto principal: usarlo de titular en Variación Sueldos (que no tiene escalón ni variación propia) le atribuiría a ese reporte una caída que es de otros conceptos que no mira. El primer intento de esta pantalla cometió justo ese error y se corrigió antes de cerrar la tarea.
5. **Dirección "Ficha por legajo" (B) queda pendiente** — anotada en `ROADMAP.md` § Ideas sueltas. Resuelve "¿qué pasó con este legajo puntual?", que hoy ya se puede responder buscando en la solapa Detalle; no es la prioridad frente a las otras dos.
**Alternativas descartadas:** Config de escalones por cliente en vez de detección automática (es exactamente la clase de dato que no hay forma de mantener actualizado a mano si cambia una escala salarial; la detección se ajusta sola); mostrar el veredicto con el Bruto siempre (más simple, pero mezcla hallazgos de reportes distintos — ver punto 4); implementar la Dirección B ahora (el pedido explícito fue A como pantalla y C como solapa, dejando B para después).
**Motivo:** Pedido explícito de Guillermo, con las tres direcciones acordadas de antemano en la exploración visual. Cubierto por 12 asserts nuevos en `tests/variacionesControl.test.js` (detección de escala, `null` como escalón 0 sólo si el legajo está presente, causa por ausencia, variación de Bruto) — 69 asserts en total, sin tocar `run()`/`summarize()` de forma incompatible con los 57 asserts previos.

---

## D-029 — Acumuladores Ganancias, Fase 1: panel de verificación + fichas + planilla, chequeos de pantalla y gate de PIN

**Fecha:** 2026-08-07
**Contexto:** Implementación de `specs/acumuladores-fase1-verificacion.md` (D-027) sobre el control ya validado al centavo (D-026): agrega una capa de chequeos de pantalla y una pantalla de resultados de 3 solapas, sin tocar el `.xlsx` exportado ni la lógica de `run()` ya verificada.
**Decisión:**
1. **Chequeos nuevos, todos calculados de los propios datos subidos (nunca de una escala legal externa):** reconciliación aritmética (recalcula `DATOS.total` independientemente y lo compara contra el guardado — detecta un bug de parseo, no un error del cliente), CUIL faltante, "sin movimiento en el mes" (alerta siempre genérica, nunca intenta adivinar causa — cierra el caso del legajo sin movimiento tal como pidió Guillermo), "salto grande" vs. el mes anterior (requiere ≥2 archivos; umbral configurable, default 2x), y coherencia de topes de jubilación/obra social — **estos últimos quedan apagados (`null`) hasta que Guillermo cargue el monto vigente**, nunca se inventa un valor.
   *(Nota del 24/12/2026: la «reconciliación aritmética» pasó a comparar el TOTAL contra la suma de las filas del crudo, y el TOTAL se redondea una sola vez, al final; ver D-143.)*
2. **`js/ui/pinGate.js` nuevo, reusable:** un PIN único de la app en `localStorage`, documentado explícitamente en el propio componente como freno operativo, no autenticación real (sin backend, sin usuarios — cualquiera con devtools lo evita). Detrás del gate: topes de jubilación/obra social, multiplicador de "salto grande", on/off por chequeo. El régimen (RG4003/RG4030) y los códigos de acumulador siguen fuera del gate, como ya estaban (D-026) — no son un dato sensible de tocar "por error".
3. **Pantalla de 3 solapas (Resumen · Fichas · Planilla)** armada con `initTabs` directamente, reusando `renderVerdict`/`renderTiles`/`renderIssues`/`renderChecks`/`enhanceGrid` de `resultBlocks.js` (D-027) sin modificarlo. Fichas (Dirección B) es nueva: tarjetas expandibles por legajo (`<details>`) con buscador de texto libre, filtro (todos/con algo para revisar/sin movimiento) y orden (mayor bruto/mayor SAC teórico/legajo/nombre) — no usa `initSearchCombobox` porque filtra tarjetas, no filas de una tabla.
4. **Scatter de total anual gravado vs. impuesto retenido** (Resumen), SVG inline sin librería: la "línea de piso" es la mediana de impuesto/total de la propia ventana subida, nunca una escala AFIP externa. Los puntos muy por debajo de esa mediana se etiquetan "para revisar" en texto neutral, nunca "error" — mismo criterio que el caso del legajo fuera de patrón (spec §3).
5. **CUIL se resuelve en `consolidateFile()`** desde las filas `SUMA` (ya lo traía el parser, se descartaba) y viaja en `mes.rows`/`datos.rows` — sólo para mostrar, no se exporta al `.xlsx`.
**Alternativas descartadas:** Inferir el tope de jubilación/obra social de una tabla hardcodeada en el código (es exactamente el tipo de dato regulatorio que cambia y esta app no puede mantener actualizado sin depender de un release — CLAUDE.md lo prohíbe explícitamente); usar `initSearchCombobox` para las fichas (fue diseñado para filtrar filas de `<tr>`, no tarjetas `<details>`; una búsqueda simple por texto alcanza y es más clara acá).
**Motivo:** Cierre de la Fase 1 acordada con Guillermo el 2026-08-07. Cubierto por 13 asserts nuevos en `tests/acumuladoresGananciasControl.test.js` (47 en total) + verificación visual en navegador con Playwright sobre un dataset sintético (verdict/tiles/issues/checks/scatter en Resumen, filtro/búsqueda/orden/expansión en Fichas, sticky en Planilla, PIN: bloqueo/configuración/PIN incorrecto/PIN correcto).

---

## D-030 — Se saca el gate de PIN del editor de umbrales de Acumuladores Ganancias

**Fecha:** 2026-08-07
**Contexto:** Apenas mergeada la Fase 1 (D-029, PR #84), Guillermo revisó la pantalla real y objetó el gate de PIN sobre los umbrales de chequeos (topes de jubilación/obra social, multiplicador de "salto grande", on/off por chequeo): "esto no tiene mucho sentido, los valores deberían estar visibles para el que lo ejecute y si puedo modificarlo que lo haga, podemos confiar en los analistas".
**Decisión:**
1. Se saca `renderPinGatedSection` de `renderAcumuladoresConfigEditor` — la sección de umbrales pasa a ser un `<details>` común, visible y editable directo, con el mismo lenguaje visual que "Régimen y códigos de acumulador" (que ya vivía sin PIN al lado, D-026). Nada de lo que había atrás del gate era en sí mismo peligroso de tocar por error una vez visible: son campos con su propio texto explicativo ("dejar vacío = sin chequear", "esta app nunca inventa un valor").
2. **`js/ui/pinGate.js` NO se borra.** Queda en el repo sin uso por ahora — si otro control necesita un freno real más adelante (con más razón para ocultar algo, ej. un valor que si se toca sin querer rompe un cálculo en producción sin aviso visible), está disponible. No hay ningún otro control que lo use hoy.
3. La lección para la próxima vez: un freno de UI (PIN, confirmación, lo que sea) tiene que justificarse por el riesgo concreto de tocar ese campo por accidente, no aplicarse por default a "todo lo que suene a configuración sensible" — acá el campo ya se explicaba solo y el equipo de Payroll es de confianza para tocarlo directo.
**Alternativas descartadas:** Mantener el PIN pero mostrar los valores en modo lectura sin desbloquear (Guillermo pidió explícitamente que además de verse, se pueda editar sin fricción); borrar `pinGate.js` del repo (es un componente genérico, no específico de Acumuladores, y no cuesta nada dejarlo disponible sin usar).
**Motivo:** Pedido explícito de Guillermo el 2026-08-07, revisando la pantalla ya mergeada. Verificado en navegador: el `<details>` de umbrales se ve y edita igual que el de "Régimen y códigos", sin ningún gate; los 47 asserts de `tests/acumuladoresGananciasControl.test.js` siguen en verde (no testean el editor de UI, sólo `run()`/`summarize()`, que no cambiaron).

---

## D-031 — Acumuladores Ganancias: el tope previsional es uno solo sobre la base, y el scatter pasa a "piso real de tributación"

**Fecha:** 2026-08-07
**Contexto:** Revisando la Fase 1 ya mergeada, Guillermo marcó dos cosas: (a) "el tope es el mismo para Jubilación y Obra Social" — el modelo de D-029, con dos montos tope independientes, estaba mal planteado; y (b) preguntó cómo mostrar en la app el scatter del mockup de exploración (`direcciones.html`), que era bastante más informativo que el que se implementó. También preguntó cómo se calculan los valores de IG.
**Decisión:**
1. **Un solo tope, y aplica sobre la BASE, no sobre el monto retenido.** El tope previsional argentino es una base imponible máxima única; jubilación y obra social se diferencian por su alícuota, no por tener topes distintos. Se reemplaza `topeJubilacion`/`topeObraSocial` por `topeBaseImponible` (null por default, nunca inventado) más `alicuotaJubilacion` (11%) y `alicuotaObraSocial` (3%), ambas editables porque pueden variar por convenio. El techo de cada retención se deriva como `base × alícuota` y el editor lo muestra en vivo; el detalle del caso explicita de dónde sale ("11% de la base máxima X"). Los valores viejos, guardados en `controlConfigs`, se ignoran silenciosamente: el chequeo nunca llegó a usarse con un valor real (estuvo detrás del PIN desde que se mergeó hasta que se sacó, horas después).
2. **La app NO calcula el Impuesto a las Ganancias.** El "IMPUESTO" de la hoja DATOS y las "Retenciones efectuadas" del mes son el acumulador **1150 leído tal cual del crudo de Axton** — no hay escala del art. 94, ni deducciones, ni mínimo no imponible en ningún lado. Se documenta explícitamente en el comentario de `renderScatter` porque es justo la clase de cosa que a los seis meses alguien asume al revés. Calcular el impuesto es Fase 3.
3. **El scatter cambia de pregunta.** La versión de D-029 dibujaba una diagonal con la mediana de `impuesto/total`, que con un impuesto progresivo no significa gran cosa (el ratio varía enormemente por tramo). Se reemplaza por el modelo del mockup: una **vertical en el "piso real de tributación"** — el total anual más bajo entre los legajos a los que Axton efectivamente les retuvo — y tres grupos (Tributa · No tributa · Fuera de patrón). El piso es un valor **observado en estos datos**, no el mínimo no imponible legal; el texto al pie lo aclara para que nadie lo lea como si la app conociera la escala. Lo único afirmable sin la escala es la asimetría: a la derecha del piso y sobre el eje no debería haber casi nadie.
4. **`fueraDePatron` entra como chequeo propio** (on/off como el resto), así el hallazgo no vive sólo en el gráfico sino también en "Casos para revisar", que es desde donde trabaja el analista. Redacción neutral obligatoria: "puede tener deducciones que lo justifiquen (SIRADIG, cargas de familia) — la app no las ve", nunca "está mal" (spec §3, caso 1561).
5. **Un legajo sin fila 1150 cuenta como impuesto 0, no como "sin dato".** Si Axton no emitió fila de retención, no hubo retención. La versión anterior del scatter los excluía por `impuesto !== null` mientras el chequeo sí los tomaba — una inconsistencia que se detectó justamente al verificar en el navegador, no en los tests.
**Alternativas descartadas:** Mantener dos topes independientes pero documentando que "normalmente coinciden" (modela mal la realidad: el dato que existe es la base, no dos montos); hardcodear 11%/3% sin exponerlos (varían por convenio y el analista no tendría cómo corregirlo); dejar el scatter viejo y sumar el nuevo (dos gráficos de lo mismo compitiendo, y el viejo era el peor de los dos).
**Motivo:** Pedido explícito de Guillermo el 2026-08-07 sobre la Fase 1 ya en producción. Cubierto por 7 asserts nuevos (54 en total) + verificación en navegador con una población sintética de 42 legajos que reproduce los tres grupos del gráfico (15 tributan, 26 no, 1 fuera de patrón) y los techos derivados del editor.

---

## D-032 — Acumuladores Ganancias: piso de Ganancias 4ta categoría como segunda referencia del scatter (aproximado, caso base)

**Fecha:** 2026-08-07
**Contexto:** Sobre D-031 (piso real de tributación observado en los datos), Guillermo pidió: "Cargá los datos para Ganancias así sabemos cual es el piso y de un vistazo se confirma si está bien o no". A diferencia del tope previsional (D-031), el piso de Ganancias 4ta categoría no es un número único: depende de cargas de familia (soltero/casado/hijos), dato que Acumuladores no tiene ni va a tener en esta fase.
**Decisión:**
1. Se carga sólo el **caso más simple**: bruto mensual mínimo no imponible para un soltero sin cargas de familia, dato de las Deducciones Personales de AFIP (`pisoGananciasMensual`, null por default). El "piso anual aproximado" que se grafica es ese valor `× 12` — una aproximación gruesa (ignora la actualización semestral a mitad de año, el efecto del SAC en el cálculo real, etc.), documentada como tal en el código y en el texto de la pantalla.
2. **Verificación de la fuente:** búsquedas directas dieron cifras contradictorias entre sí (mezclaban valores anuales/mensuales de distintos semestres — $2.995.000, $3.502.511, $5.151.802,50 aparecían como si fueran comparables). Ante la duda, se paró y se preguntó a Guillermo en vez de adivinar cuál era la correcta (regla de CLAUDE.md: nunca inventar un dato regulatorio). Guillermo confirmó la fuente (`afip.gob.ar/.../deducciones-personales.asp`, bloqueada por el proxy de red del sandbox para fetch directo) y se contrastó el valor con una segunda fuente independiente (iprofesional + calcularsueldo, ambas coincidiendo en $3.502.511 bruto mensual, vigente agosto 2026) antes de cargarlo como default de referencia en la conversación — el campo en sí queda vacío en el código; el valor lo carga Guillermo en el editor.
3. **En el scatter, la segunda línea es visualmente distinta** de la del piso observado (punteada gris vs. sólida naranja) y con su rótulo propio, para que nunca se confundan como el mismo tipo de dato. El texto al pie compara ambos pisos automáticamente y avisa si están "bastante alejados" (>30% de diferencia) — sugiriendo revisar mapeo de acumuladores o configuración, nunca afirmando un error.
4. **No se toca `run()` de Ganancias en absoluto** — el piso vive sólo en la config y en el render del scatter; no es un chequeo con casos para revisar (a diferencia de `topes` o `fueraDePatron`), porque no hay una forma honesta de decir "este legajo puntual está mal" sin conocer su situación familiar. Es una referencia visual, no una afirmación por legajo.
**Alternativas descartadas:** Agregar un chequeo por legajo tipo "sub-tributa vs. el piso teórico" (sin cargas de familia, sería falsos positivos masivos — cualquier casado o con hijos tributa menos que el caso soltero); pedir que Guillermo cargue cónyuge/hijos por legajo para un cálculo real (es directamente la Fase 3, con escalas y SIRADIG, fuera de alcance de esta spec).
**Motivo:** Pedido explícito de Guillermo el 2026-08-07. Cubierto por 2 asserts nuevos (56 en total) + verificación en navegador con el valor real cargado (piso observado 42,9 M vs. piso AFIP aprox. 42,0 M, líneas distinguibles y sin superponerse).

---

## D-033 — Acumuladores Ganancias vuelve a su objetivo: el SAC teórico. Los chequeos de topes y Ganancias se repliegan (sin borrarse)

**Fecha:** 2026-08-07
**Contexto:** En tres iteraciones seguidas (D-029, D-031, D-032) el control fue sumando chequeos y visualizaciones alrededor del Impuesto a las Ganancias: coherencia de topes previsionales, gráfico "¿quién tributa?", piso de tributación observado, piso legal aproximado de AFIP. Guillermo frenó: *"creo que se está yendo el foco. El objetivo es armar el SAC teórico con el acumulador. Ese es el objetivo principal de este reporte. Todo lo otro que agregamos de topes y de Ganancias es demasiado complejo... si no, nos estamos yendo de tema y hay que tener un montón de consideraciones"*.
**Decisión:**
1. **El foco vuelve al SAC teórico**, que es lo único que este reporte existe para calcular. Los chequeos ahora son sobre eso: `sacNoCalculado` (el legajo no liquidó en ningún mes de la ventana, no hay doceava que acumular), `sacParcial` (armado con menos meses de los subidos — típicamente un alta posterior), `sacNegativo` (las deducciones de algún mes superaron al gravado) y `doceavaAtipica` (una doceava se sale de la línea de las otras del mismo legajo — retroactivo, liquidación extra). El veredicto, un tile nuevo ("Sin SAC teórico") y el primer chequeo de coherencia pasan a hablar de esto y no de "N legajos generados".
2. **`saltoGrande` (bruto mes contra mes) se reemplaza por `doceavaAtipica`.** Misma idea, pero medida sobre la doceava, que es el insumo real del SAC teórico, y comparando contra la mediana de los propios meses del legajo en vez de sólo contra el mes anterior. Un aviso por legajo como máximo.
3. **Los extras se repliegan detrás de `EXTRAS_GANANCIAS_HABILITADOS = false`**, no se borran: quedan el chequeo de topes, el de `fueraDePatron`, el gráfico de dispersión y sus dos bloques del editor, completos y en su lugar. Un solo flag los devuelve. Se eligió esto sobre borrarlos (se pierde trabajo válido y verificado) y sobre moverlos a otro archivo (más ruido de refactor que valor, para código que hoy no corre).
4. **Razón técnica de peso para replegar, no sólo de alcance:** el tope previsional de la cuota del SAC **no es el tope mensual** — la cuota del SAC tiene su propio tope, del 50% del mensual. O sea que el chequeo de topes, tal como quedó en D-031, estaba mal justo para el concepto que este reporte calcula. Antes de reactivarlo hay que resolver eso; queda anotado en el comentario del flag.
5. **Lo que se mantiene además del SAC teórico** es lo que habla de si el reporte salió bien o del crudo de origen: reconciliación aritmética, CUIL faltante y "sin movimiento en el mes". Son baratos, no arrastran consideraciones regulatorias y no compiten con el objetivo.
**Alternativas descartadas:** Borrar el código de los extras (se pierde una parte válida y ya verificada; el costo de dejarla apagada es cero); dejarlos visibles pero apagados por default (siguen ocupando la pantalla y sugiriendo que el control hace algo que no hace); arreglar el tope del SAC ahora y seguir (es justamente la clase de consideración que Guillermo pidió no acumular en este reporte).
**Motivo:** Pedido explícito de Guillermo el 2026-08-07. Cubierto por 58 asserts (los 4 casos nuevos del SAC teórico, que el más grave gana por legajo, y que los extras no aparecen con el flag apagado) + verificación en navegador con un dataset sintético que reproduce los cuatro casos.

---

## D-034 — Rediseño de la cabecera de resultados (1C): dos barras sticky, hero-gauge sin tocar

**Fecha:** 2026-08-07
**Contexto:** La pantalla de resultados (`controlsResults.js` para un run guardado, y el paso 3 del wizard para un run rápido) apilaba `app-header` (68px) + `page-actions` (título + `?`) + `wizard-steps` + header de card + banner de estado + veredicto: el contenido útil arrancaba a ~430px del borde superior. Willy mandó dos mockups (`Cabecera de resultados - opciones.dc.html`, `Resultados Acumuladores.dc.html`) y un handoff pidiendo reemplazar ese stack por dos barras sticky de 88px en total. Antes de codear surgieron dos dudas de alcance, resueltas con Willy vía un boceto comparativo (artifact) y una pregunta directa:
1. Qué hacer con el hero-gauge grande (arco + KPIs + lista de controles) en un run con varios controles, ya que el mock de referencia es de un run de un solo control (Acumuladores) y no lo muestra.
2. Si las secciones 2/3 de la spec (agrupar "casos para revisar" por legajo, severidad `minor`, filtro de Fichas por severidad) se aplican a los 10 controles ya en esta pasada o sólo al que trae el mock.
**Decisión:**
1. **Opción B — el hero-gauge se mantiene intacto**, debajo de la nueva barra de contexto. La barra sólo resume en una línea de prosa (`buildContextLine()` en `controlsResults.js` / lógica equivalente en `controlsWizard.js`); el gauge, los KPIs y el ranking de controles no se tocan. Se descartó condensar todo a prosa (Opción A) porque hubiera sido un cambio mucho más grande en `controlsResults.js` para una pantalla que hoy funciona bien, sin pedido explícito de sacarla.
2. **Cabecera nueva = 2 barras sticky, ambas montadas por `js/ui/resultsHeader.js`:** el `.app-header` global se comprime con una clase (`.app-header--compact`, `css/base.css`) — no se duplica ni se reemplaza, sigue siendo el único header de la app — y debajo se monta `.results-ctx-bar` (`css/components.css`): volver, status-dot + cliente·período + la línea de veredicto, y un popover "Detalles del run" que reemplaza los dos banners viejos (`renderRunStatusBanner` de `controlsResults.js` y `renderStatusBanner` de `controlsWizard.js`, ambos borrados). El mismo componente sirve para el run guardado y el run rápido del wizard (que **siempre** es "Ejecución rápida" — `executeControls` navega a `#/control-results/:id` apenas hay `runId`, así que `renderInlineResults` nunca necesitó los estados Borrador/Definitivo).
3. **El wizard necesitó separar dos "shells"** dentro de la misma pantalla: el shell de pasos (page-actions/wizard-steps/card/nav, sin tocar en pasos 0-2 pre-ejecución) y el shell de resultados (las 2 barras, sin nada de lo anterior). `render()` decide cuál montar según `state.step === 2 && !!state.lastRunResults`, guardado en `root.dataset.wizardView` para no remontar de más.
4. **Sección 2/3 de la spec (agrupar por legajo, `sev:'minor'`, filtro de Fichas) sólo se aplica ya a `acumuladoresGanancias.js`** — el único control con más de un issue por legajo hoy y el único con una vista de Fichas. La infraestructura (`renderIssues({ groupBy })`, `renderMinorObservations()` en `resultBlocks.js`) queda disponible para los otros 9, documentados control por control en `specs/resultblocks-migracion-controles.md` para la próxima pasada (candidatos con impacto real: `acreditaciones.js` y `agrupadores.js`, que arman un row por alerta/grouper en vez de por legajo).
5. **Planilla (`enhanceGrid`): ancho de la 1ª columna fija declarado (`col1Width`, default 74px), no medido en runtime.** Antes se medía con `requestAnimationFrame` después del layout; si el `<tbody>` se reconstruía (búsqueda, orden, resize) el valor quedaba viejo y se abría una franja entre las dos columnas fijas. `rendVsTabu.js`/`rendVsAsiento.js` (columna 1 = código de CC, más ancho que un legajo) pasan `col1Width: 100`.
**Alternativas descartadas:** Comprimir el `.app-header` global para toda la app (afectaría Home/wizard pasos 1-2/checklist/admin, explícitamente fuera de alcance de la spec); un solo shell en el wizard con `display:none` sobre las partes que no aplican (más simple de escribir, pero deja montado el `#js-wizard-nav` sticky de abajo compitiendo visualmente con el popover de la cabecera nueva); hardcodear las opciones del filtro de Fichas (la spec pide explícitamente que se deriven de los issues presentes).
**Motivo:** Handoff de Willy 2026-08-07 (mockups + spec en `specs/`), decisiones de alcance confirmadas por Willy antes de codear. Verificado con `npm run test:unit` (todos los tests existentes en verde, incluidos los 58 de `acumuladoresGananciasControl.test.js` sin cambios de comportamiento) — la verificación visual en navegador no se pudo completar en este sandbox por falta de acceso de red a los CDN de SheetJS/Dexie/fuentes desde el contexto del browser de Playwright (limitación del entorno, no del código); revisar visualmente antes de mergear a producción.

---

## D-035 — Variaciones: se suben siempre los dos Tabulados, y la columna de cada concepto la confirma el analista

**Estado:** el punto 3 (el gate cierra el paso hasta que todos los conceptos estén resueltos) fue refinado por D-036.

**Fecha:** 2026-08-10
**Contexto:** Guillermo revisó los dos controles de Variación de OPmobility / Plastic Florida (`POF`) contra dos tabulados reales (2ª quincena de marzo y de abril 2025) y encontró que no funcionaban como necesita. Cuatro problemas de fondo: (1) los códigos de concepto estaban fijos en `js/controls/variaciones.js`, así que si el cliente renumeraba o renombraba un concepto el reporte devolvía 0,00 y nadie lo podía corregir desde la pantalla; (2) el período anterior se adivinaba reusando el Tabulado de la corrida del mes anterior, sin que existiera una regla cerrada de qué quincena compara contra cuál; (3) la quincena y el tipo de liquidación se leían del archivo y se perdían; (4) `totalRow` se parseaba y no lo miraba nadie. Además aparecieron tres fallos silenciosos del parser al probar con los archivos reales.
**Decisión:**
1. **Los dos Tabulados se suben siempre.** `additionalFiles[0]` pasa de `optional: true` a obligatorio y se elimina el bloque `VARIACIONES_IDS` del wizard que llamaba a `previousPeriod()` + `getRunFileFromPeriod()`. El período y la quincena de cada archivo salen del propio archivo (`Periodo:` y `Tipo:` de su encabezado), **nunca** del selector de período de la app. Revierte el punto 5 de **D-023**: reusar la corrida anterior armaba comparaciones mal sin avisar.
2. **Orden por fecha, no por slot.** El control ordena los dos archivos por `(período, quincena)` y el más viejo queda siempre a la izquierda del reporte, sin importar en qué slot lo subió el analista (sale un aviso cuando estaban invertidos). Mismo período **y** misma quincena → error, no se ejecuta. Mismo período con una quincena sin declarar → se compara igual y se avisa.
3. **El código de concepto es precarga, no identificador.** Un panel nuevo (`js/ui/variacionesConceptMap.js`) confirma, por archivo, qué columna es cada concepto. Lo detectado en los dos archivos viene resuelto y plegado; sólo se abre lo que necesita una decisión, y el wizard no deja avanzar hasta que esté — sin default silencioso. "No se liquidó en este período" es una opción explícita: computa 0,00 y sale como aviso, pero como decisión del analista. `columnasPorCodigo` devuelve ahora **todas** las columnas de cada código (antes se quedaba con la primera y descartaba la segunda en silencio).
4. **Un solo archivo compartido.** `additionalFiles[].shared` hace que el wizard pida el Tabulado anterior una sola vez cuando los dos controles están seleccionados, y espeje el resultado en los dos. Los dos slots van lado a lado en 2 columnas, **siempre anterior → actual**, y el panel "Catálogo de Conceptos (opcional)" no se muestra para estos controles (sirve para matchear por catálogo; acá el mapeo es directo por archivo).
5. **Soporte de Tabulado en Excel real con preámbulo.** Si alguien abre el `.xls` y lo guarda desde Excel, los encabezados quedan en la fila 3 y `sheet_to_json` tomaba el texto del preámbulo como encabezados: el archivo entraba mapeando cualquier cosa, sin ningún error. `tabuladoControl.js` detecta la fila de encabezados y lee `Periodo` / `Tipo` / `EA:` / `TOTAL GENERAL` también por esa rama. En esa rama el offset de `TOTAL GENERAL` es 0 (Excel ya expandió el `colspan=3`), contra 2 en la rama HTML: el desfasaje se informa en `totalRowOffset` en vez de repetirse como número mágico. La rama de Excel de los otros 11 controles no cambia — el camino nuevo se activa sólo si la primera fila no parece de encabezados.
6. **Tres fallos silenciosos del parser, cerrados.** (a) `parseHtmlTabulado` usa la primera fila con `<th>` como encabezados y **valida que su ancho sea el de los datos**; antes aplanaba todos los `<th>` y cortaba, así que una fila de encabezado más angosta o más ancha corría los conceptos y el reporte salía con números mal sin tirar error. (b) El "cascarón" que genera Excel al guardar como *página web* (un `<frameset>` que apunta a una carpeta `.files` que no se sube) ahora corta con un error que lo explica, en vez de "0 encabezados". (c) El tipo de liquidación se conserva entero (`"2da Quincena c/ sobregiro"`), no sólo el dígito de la quincena.
7. **Validación contra `TOTAL GENERAL`.** Por concepto y por archivo se compara el total calculado contra el de la fila del archivo; diferencia > 0,05 sale como aviso con concepto, período, valor del archivo y valor calculado. **No bloquea la corrida y no va al PDF** — es la única señal de que los encabezados se desalinearon, porque en ese caso los números salen mal pero coherentes entre sí.
8. **Columna "Modificación" (S/N)** entre las dos columnas de período y "Variación $", en pantalla, Excel, CSV y PDF. Sale del PDF de referencia real del cliente que pasó Guillermo. El encabezado del PDF **no** se cambia al de ese documento: queda el de la app (isotipo H&A, razón social del tabulado, período comparado y tipo de liquidación).
9. **Filtros y orden en la pantalla de revisión:** filtro por sentido de la variación (suba / baja) además del de "solo con variación", y orden por cualquier columna clickeando el encabezado. Los nulls van siempre al final, en los dos sentidos.
10. **La configuración por cliente existe como dato, sin editor todavía.** `controlConfigs` con `controlId: 'variaciones_config'` guarda qué conceptos compara cada reporte y qué códigos cuentan como causa de ausencia (`CODIGOS_AUSENCIA` suma `1600` Lic. Examen y `1695` Suspensión, que faltaban y aparecen en el tabulado de abril). Sin config guardada se usa la semilla de `variaciones.js`, así que el resultado es idéntico al de hoy. La UI para agregar/sacar conceptos queda para una próxima fase (ver `ROADMAP.md`) — se decidió el modelo de datos ahora para no migrar nada después.
**Alternativas descartadas:** Seguir reusando la corrida anterior desde IndexedDB (requiere primero cerrar con el cliente qué quincena compara contra cuál, y que el histórico guarde la quincena y no sólo el mes — queda en `ROADMAP.md`); fundir los dos controles en uno solo con lista de conceptos libre (cambio de scope y de registry que nadie pidió); construir un componente propio de selector con búsqueda (`<input list>` + `<datalist>` nativo alcanza y no suma dependencias — `initSearchCombobox` de `tableTools.js` filtra filas de una tabla, no sirve como picker); adoptar el encabezado del PDF de referencia del cliente (Guillermo confirmó que se queda el de la app).
**Motivo:** Pedido de Guillermo en `correccionesvariacionesopmobility.md` más lo que salió de correr los parsers contra los dos tabulados reales, y las correcciones que dejó sobre el mockup de revisión.

---

## D-036 — Variaciones: el gate bloquea sólo si un concepto no se resolvió en NINGUNO de los dos archivos (refina D-035)

**Fecha:** 2026-08-11
**Contexto:** D-035 punto 3 cerró el paso de archivos hasta que todos los conceptos estuvieran resueltos ("sin default silencioso", regla de `CLAUDE.md`). Con Plastic Florida / OPmobility apareció el caso legítimo que ese gate no contemplaba: jornales y mensualizados son mutuamente excluyentes por diseño —un legajo liquida por uno o por el otro, nunca por los dos—, así que un concepto que sólo existe en uno de los archivos nunca iba a poder resolverse en los dos y el analista quedaba trabado sin salida. El fix de ese momento (`9540fbc`, PR #96) sacó el gate entero y lo dejó en "nada chequeado": alcanzaba con que los dos Tabulados cargaran. Eso reabrió, sin querer, justo lo que D-035 había cerrado — un concepto sin resolver en **los dos** archivos (mapeo roto, no el caso de diseño) dejaba al legajo afuera de la tabla, del export y del PDF, con el control reportando `success` en verde.
**Decisión:**
1. El gate bloquea si y sólo si un concepto no se resolvió en **ninguno** de los dos archivos: `sinResolverEnNinguno(grupos, estado)` en `js/ui/variacionesConceptMap.js`, que reemplaza al `pendientes()` de D-035.
2. Que un concepto falte de un solo lado es un **resultado válido**, no un error: computa 0,00 en el período donde no está y sale como aviso en la pantalla de resultados.
3. Con esto, la regla del default silencioso se lee así: lo que no puede pasar en silencio es que el control **no tenga forma de resolver** un dato. Que el dato no exista en un período es un hecho del archivo, y se informa.
**Alternativas descartadas:** Volver al gate de D-035 y pedirle al analista que marque "no se liquidó en este período" concepto por concepto (fricción mensual garantizada para un caso que en este cliente es la norma, no la excepción); dejar el gate relajado de `9540fbc` y compensar con un aviso en resultados (el aviso no impide que el PDF salga impreso en 0,00 y el semáforo en verde, que es exactamente el costo que la regla evita).
**Motivo:** Los dos extremos se probaron en producción en la misma semana y los dos fallaron por motivos opuestos. Los otros tres arreglos del mismo PR (columnas huérfanas, mapeo persistido por lado, PDF sin secciones fantasma) son consecuencias mecánicas de haber vuelto a mirar el gate: van al `CHANGELOG.md`, no acá. Cubierto por `tests/variacionesConceptMap.test.js`.

---

## D-037 — "Borrar cliente" pasa a ocultar; el borrado definitivo queda aparte y pide tipear el nombre

**Fecha:** 2026-08-11
**Contexto:** `deleteClient()` borraba el cliente y sus agrupadores, pero dejaba afuera de la cascada `controlRuns`, `controlRunFiles`, `controlRunResults` y `controlConfigs`. Como la identidad del cliente es `clients.code` (D-004) y ese `code` queda libre apenas se borra la fila de `clients`, un cliente nuevo dado de alta con el mismo nombre lo reusaba y **heredaba las corridas del borrado, con datos de empleados adentro**. Arreglar sólo la cascada dejaba un borrado irreversible y ahora completo a un click, en una pantalla que el equipo usa todos los días.
**Decisión:**
1. El "Borrar cliente" del día a día pasa a ser **ocultar** (`hideClient()` / `unhideClient()`, `js/db.js`): marca `active: false`, no borra nada, es reversible, y **reserva el `code`** — la fila de `clients` sigue existiendo, así que ningún cliente nuevo puede reusarlo por accidente. `getClients()` devuelve sólo activos; `getInactiveClients()` es nueva y alimenta el panel "Clientes ocultos".
2. `deleteClient()` queda como acción aparte, con la cascada completa sobre las tablas que faltaban, alcanzable **sólo** desde ese panel y con confirmación **por tipeo del nombre del cliente** (`showConfirm` gana `requireText`, `js/ui/toast.js`).
3. El costo de la fila oculta es el `code` reservado: para volver a usar ese código hay que borrar definitivamente primero. Es deliberado — es lo único que garantiza que "lo borré y lo volví a crear" no pueda mezclar los datos de dos clientes.
**Alternativas descartadas:** Arreglar sólo la cascada y dejar el botón como estaba (resuelve la privacidad, pero deja el borrado de todo el histórico de un cliente a un click, con una fricción que no es proporcional al daño); soft-delete sin borrado definitivo (cierra la puerta a un borrado legítimo — un cliente cargado por error, o una baja real en la que no se quiere conservar datos de empleados en el navegador).
**Motivo:** El bug de origen es de privacidad, y separar "sacarlo de la lista" de "borrar los datos" es lo que hace que la acción riesgosa cueste lo que tiene que costar. Cubierto por `tests/clientDeletion.test.js` (25 asserts: hide/unhide/delete, la cascada completa, y el reuso de `code` en los dos sentidos — con cliente oculto NO se reusa, después de borrar definitivamente SÍ).

---

## D-038 — Clave de legajo: un estándar por cliente, precargado por corrida y editable sin pisar el default

**Estado:** **implementada** el 2026-08-12 (`js/utils/legajo.js`, `tests/consolidate.test.js`).
**Fecha:** 2026-08-11, cerrada el 2026-08-12
**Contexto:** Hoy conviven tres criterios distintos para decidir si `"007"` y `"7"` son el mismo empleado: `norm()` (sólo `trim`) en `nr.js`, `brutos.js`, `gsPers.js`, `variaciones.js` y `rendVsAsiento.js`; `normId()` con `replace(/^0+/, '')` en `rendXEe.js`; y otro `normId()` con `parseInt` en `catXEmpleados.js`. Dos controles corridos sobre los mismos dos archivos pueden entonces contar dotaciones distintas, y cuál "acierta" depende de cómo emita los legajos el sistema del cliente — que es dato del cliente, no del control.
**Decisión:** La clave de legajo pasa a ser un **estándar por cliente**, guardado en `controlConfigs` (mismo mecanismo que `variaciones_config`, D-035), **precargado al ejecutar** y **editable para esa corrida sin pisar el default del cliente** — cuando un archivo puntual viene distinto, el analista lo corrige desde la pantalla y el estándar del cliente queda como estaba. Un único helper compartido reemplaza a los tres criterios actuales; entra junto con el `toNum` único y la extracción del módulo de consolidación.
**Alternativas descartadas:** Unificar los tres en el más permisivo (`parseInt`) sin configuración (colapsa legajos que algún cliente sí distingue: si el sistema de origen no rellena con ceros, `"0012"` y `"12"` pueden ser dos empleados); dejar los tres criterios y sólo documentar la diferencia (es la clase de divergencia que produce un número mal sin que nadie lo note — no falla, cuenta distinto).
**Motivo:** Decisión de Guillermo el 2026-08-11, tomada antes de implementar. Lo que hay que preservar hasta entonces no es el helper (eso se escribe solo) sino las tres propiedades del criterio: por cliente, precargado, y override por corrida que no pisa el default.

**Cierre 2026-08-12 (decisión de Willy).** `"007"` y `"7"` **son el mismo empleado**: el default global es
`sin_ceros`. Willy había marcado la letra (a) —sólo `trim`— y a la vez escrito "son el mismo empleado",
que es la (b); se le repreguntó con el dato de que en los tres archivos reales de Marval (04-2026) los
legajos son enteros sin ceros a la izquierda, así que para el cliente que corre hoy las dos opciones dan
idéntico resultado, y confirmó la (b). Es además lo que ya hacían `rendXEe` y `catXEmpleados`, así que
unifica hacia arriba en vez de degradar dos módulos que matcheaban bien.

Tres precisiones sobre lo implementado, respecto de lo que esta entrada había acordado en agosto:

1. **Vive en `clients.legajoKeyMode`, no en `controlConfigs`.** Willy pidió "que el controlConfigs tenga
   las opciones de elegir cómo se toma el legajo para cada cliente"; la tabla `controlConfigs` tiene clave
   `[clientCode+controlId]`, o sea que todo lo que se guarde ahí es config **de un control**. La clave de
   legajo es del **cliente** y tiene que alcanzar también a los controles que no tienen ninguna fila de
   config — meterla ahí obligaba a inventar un `controlId` fantasma que después aparece como control en
   las pantallas que listan `controlConfigs`. Guardada en el registro del cliente se edita desde `#/admin`,
   viaja en el seed (así la decisión se toma una vez para todo el equipo, no una vez por navegador) y el
   wizard la resuelve **una sola vez por corrida** en `mapping.legajoKeyMode`, que es lo que hace que
   valga para todos los controles y entregables de ese cliente sin tocar control por control.
2. **El override por corrida sin pisar el default queda pendiente.** Lo que entró es el estándar por
   cliente editable desde `#/admin`. El override efímero para el archivo que viene distinto un mes no se
   implementó — no había pantalla donde ponerlo sin agrandar el PR, y sin un caso real no está claro si el
   lugar es el Paso 1 o el Paso 2.
3. **El `parseInt` de `catXEmpleados` no se conservó como opción.** Además de ignorar los ceros a la
   izquierda, colapsaba `'12-B'` y `'12-C'` en el mismo `12`: un match falso, no un match más flexible.
   El modo `sin_ceros` sólo toca legajos enteramente numéricos.

---

## D-039 — Precedencia para resolver la columna de un concepto: lo confirmado por el analista, después el catálogo, después el fallback

**Fecha:** 2026-08-11
**Contexto:** Brutos, NR y GS Pers resuelven qué columna del Tabulado corresponde a cada concepto por tres caminos que nunca se enunciaron como un orden. Los dos primeros ya existen y son iguales en los tres controles. El tercero es exclusivo de Brutos: `sumTabColumn(rows, col, fallbackCode)` (`js/controls/brutos.js`) lee la columna por el código crudo cuando no hay columna mapeada, con `'1003'` y `'1017'` cableados en el módulo. Visto de afuera parece una inconsistencia a emparejar.
**Decisión:**
1. La precedencia es, y en este orden: **(1) lo que el analista confirmó** (guardado por cliente en `controlConfigs`) siempre gana; **(2) búsqueda por catálogo/código, matcheando por prefijo del encabezado**; **(3) recién ahí, un fallback hardcodeado en el módulo.**
2. El nivel (3) es último recurso, no default. Un código cableado es justo lo que D-035 saca del código fuente y lleva a `controlConfigs`: sirve como semilla para el cliente que todavía no configuró nada, nunca para ganarle a lo que el analista confirmó.
3. **Queda abierto** si NR y GS Pers deben tener fallback propio y con qué códigos. Se decide con Guillermo contra un Tabulado real, no por simetría con Brutos. Anotado en `ROADMAP.md`.
**Alternativas descartadas:** Poner el fallback arriba del catálogo "porque es más específico" (invierte la regla del proyecto — lo que el analista confirmó manda); sacarle el `fallbackCode` a Brutos ahora para que los tres controles queden iguales (hoy tapa tabulados que traen la columna sólo con el código; sacarlo sin un reemplazo configurado los rompe); copiar `fallbackCode` a NR y GS Pers eligiendo códigos por analogía (inventar un código de concepto de un cliente es exactamente el default silencioso que el proyecto prohíbe).
**Motivo:** Precedencia confirmada por Guillermo el 2026-08-11. Se anota porque la asimetría entre los tres controles se lee como bug y la corrección "obvia" (emparejarlos) es la equivocada.

**Actualización 2026-08-12:** el punto 3 sigue abierto por decisión de Guillermo — no se agrega fallback a NR ni a GS Pers mientras no haya un Tabulado real contra el cual confirmar los códigos. Hasta entonces los dos controles piden la columna explícitamente cuando no está mapeada, que es el comportamiento correcto: un dato que no se puede resolver se informa, no se completa con 0,00. Es el único ítem de la Fase 0 que queda abierto a propósito.

**Cierre del punto 3 — 2026-08-12 (segunda actualización del día).** Willy trajo el Tabulado real
(Marval 04-2026, 101 columnas) junto con el Reporte de NR y el de Gastos personales del mismo período, así
que los códigos ya no se infieren: se leyeron del archivo. Quedan como **semilla** en
`js/controls/tabCodes.js` (`TAB_CODE_SEEDS`), no en los módulos de control:

- **GS Pers:** `8802` (`8802-GTOS_PERSONAL`) y `8805` (`8805-DTO_COCHERA`).
- **NR:** 10 de los 18 conceptos — `3025`, `3903`, `3905`, `3913`, `3943`, `3945`, `3973`, `3974`, `1203`, `4897`.
- **Brutos:** `1003` y `1017` confirmados, los que ya estaban cableados.
- **Los 8 conceptos NR restantes** (`INDEM_ANT_FALLE`, `INDM_MATERNIDAD`, `GRAT_VAC`, `GRA_VACNOG_SAC`,
  `INDEM_FUER_MAY`, `INDEM_EMBARAZO`, `ASIG_PAS`, `INCREMENTO_ST`) **no aparecen en ese Tabulado**: no se
  liquidaron ese mes, así que no hay con qué confirmar su código y **siguen sin semilla a propósito**. Se
  piden explícitamente en el Paso 2, que es el comportamiento correcto (D-036). Confirmarlos necesita un
  Tabulado de un mes con indemnizaciones liquidadas.

Dos correcciones que salieron de mirar el archivo real, y que son el motivo de que esto no se pudiera
"emparejar por simetría" antes:

1. **El fallback que tenía Brutos era letra muerta.** `sumTabColumn(rows, col, '1003')` buscaba una columna
   llamada literalmente `'1003'`; Meta4 la exporta `'1003-SUELDO'`. Nunca se activó contra un archivo real.
   La resolución ahora es por **prefijo de código** (`buildColByCode`), que cubre los dos formatos.
2. **La búsqueda por nombre elegía mal en un caso concreto.** El Tabulado trae `'4899-COCHERA_IG'` y
   `'8805-DTO_COCHERA'`: matchear "COCHERA" por nombre puede enganchar el impuesto a las ganancias de la
   cochera en lugar del descuento. Por código no hay ambigüedad.

**Dónde vive la resolución:** en la auto-detección del Paso 2 del wizard, **después** del catálogo del
cliente y sólo para las claves que quedaron vacías. El catálogo es dato del cliente y los códigos son
semilla, así que esto no cambia nada de lo que ya resolvía bien — sólo completa lo que antes quedaba en
"— Sin asignar —". Verificado contra los archivos reales: **las 14 semillas resuelven solas**, y el control
de NR cruza los 527 legajos (5.270 celdas comparadas con dato en los dos lados, 550 con importe distinto de
cero) sin una sola diferencia; las 4.216 celdas de los 8 conceptos sin semilla quedan con dato de un solo
lado y **no se comparan**, que es exactamente lo que D-036 pide.

---

## D-040 — Qué selecciona "Seleccionar todos" lo declara el registry (`group.primary`), no se infiere del `mode`

**Fecha:** 2026-08-12
**Contexto:** El botón "Seleccionar todos" del Paso 1 del wizard filtraba por `u.ctrl.group.mode === 'Controlar'` (`js/ui/controlsWizard.js`). `group.mode` es el texto de la pill que separa variantes del mismo control en la UI, y el registry ya tiene cinco valores distintos: `'Controlar'`, `'Generar Reporte'`, `'Sueldos'` y `'Conceptos'`. Resultado: en POF, cuyos dos controles son `variaciones_sueldos` y `variaciones_conceptos` (modes `'Sueldos'`/`'Conceptos'`), el botón **no seleccionaba nada**; en los clientes de Axton entraba Acumuladores Ganancias (sin grupo) pero quedaba afuera Acreditaciones. La intención ("cuál de las variantes es *el* control") estaba codificada en un string pensado para mostrarse en pantalla.
**Decisión:**
1. El registry declara `group.primary: true` en la variante que el botón incluye. Son `brutos`, `gs_pers` y `nr` en modo `'Controlar'`, las dos de Variaciones (el grupo tiene **dos** primary, y está bien: son dos reportes distintos, no una variante del otro) y Acreditaciones, que es la única variante de su grupo.
2. El filtro pasa a ser `!ctrl.group || ctrl.group.primary`. Un control sin grupo no tiene variantes y entra siempre.
3. Las variantes "Generar Reporte" de Brutos, GS Pers y NR quedan **afuera**: son el entregable, y el control gemelo que las valida ya entra. Acreditaciones sí entra aunque su `mode` sea `'Generar Reporte'`, porque es el control, no una segunda forma de uno que ya está seleccionado.
**Alternativas descartadas:** Ampliar el filtro a todos los `mode` que hoy son controles reales (arregla los dos clientes rotos pero deja la intención atada a strings de UI: la pill se renombra y el botón cambia de comportamiento sin que nadie lo toque); seleccionar todo lo aplicable sin distinguir variantes (un click generaría entregables además de correr controles).
**Motivo:** Decisión de Guillermo el 2026-08-12, sobre el bug abierto #2 de la auditoría de escalabilidad. Cubierto por `tests/controlsRegistryScope.test.js`, que falla si alguien agrega un grupo nuevo sin declarar cuál es su variante principal.

---

## D-041 — Contrato de export como fuente única de la obligatoriedad de columnas; omisión declarada como resolución de la tensión con D-036

**Fecha:** 2026-08-12
**Contexto:** Willy pidió "que todo lo que se usa para una exportación sea mandatorio" después de que un badge de "sin asignar" no apareciera en un panel. Una auditoría de 214 campos de mapeo (8 buckets, verificación adversarial de cada hallazgo) encontró 102 campos en severidad alta — pero **15 de esos 102 ya tenían `required: true` y aun así se filtraban**: la obligatoriedad vivía en tres lugares que no se hablan entre sí (`FIELD_DEFS` de `js/ui/fileUpload.js`, que sí bloquea; `TAB_*_FIELDS` de `js/ui/controlsWizard.js`, donde el flag es puro CSS; y una lista de 4 claves cableada a mano en `canGoNext`, que por eso dejaba a los 18 conceptos de NR sin ningún gate). Marcar más campos `required: true` no alcanzaba — el mecanismo que lo hace cumplir estaba roto, no faltaban flags.
**Decisión:**
1. **Fuente única:** `js/exports/contracts.js` declara, para cada export, sus columnas y de qué clave de mapeo sale cada una (`EXPORT_CONTRACTS`). La obligatoriedad de una clave de mapeo (`necessityOfKey()`) se **deriva** recorriendo los contratos, en vez de tipearse en un flag por cada superficie que la valida.
2. **Tres niveles de necesidad**, no un booleano: `CLAVE` (sin esto el parser ni puede leer el archivo, no admite omisión), `OBLIGATORIA` (el destino la espera, pero admite que se declare ausente), `OPCIONAL` (D-036: si no está, se informa y no bloquea). El nivel intermedio es lo que un `required: true`/`false` no puede expresar.
3. **La tensión con D-036** ("un dato ausente es resultado válido") se resuelve con `OMITIDO`, un sentinel que el analista declara con un toggle "⊘" junto a la columna (mismo patrón que `NO_LIQUIDADO` de `variacionesConceptMap.js`, sin motivo de texto libre — la fricción de escribir por qué en cada uno de 18 campos pesa más que el valor de guardarlo). `OMITIDO` cuenta como "resuelto" para el gate, y como ausencia real (no como cero) para todo el código que ya hacía `columna ? … : null` — no hizo falta tocar los `run()` de los controles.
4. **Un campo `OBLIGATORIA` no bloquea hasta que exista la vía de escape en esa misma superficie.** Es la razón por la que el Paso 1 (fileUpload.js) y el Paso 2 (canGoNext + omisión) se separaron: activar el bloqueo de `OBLIGATORIA` sin la omisión declarada habría roto la carga de cualquier archivo de NR al que le falte uno de los 18 conceptos — y ningún cliente los tiene todos.
**Riesgo conocido, no resuelto:** el mapa de necesidad (`fieldNecessityMap()`) es plano por clave, no por `(fileType, clave)`. Hoy no hay colisión real entre contratos (verificado y blindado con un assert permanente en `tests/exportContracts.test.js`), pero un contrato futuro con la misma clave y otra necesidad se resolvería mal — se prestaría la necesidad más fuerte de un archivo no relacionado. Se decidió blindar con un test en vez de rediseñar el esquema a `(fileType, clave)`: el rediseño es más código para un riesgo que hoy es cero.
**Alternativas descartadas:** Marcar `required: true` en los campos que faltan sin tocar el mecanismo (no arregla nada — 15 de 102 ya lo tenían); un flag booleano único en vez de tres niveles (no puede expresar "obligatoria pero con salida" sin una segunda estructura aparte); omisión con motivo de texto libre obligatorio (más fricción, mismo riesgo de "firma sin verificación" que la versión sin motivo — ver el límite explícito más abajo).
**Límite conocido, no un descuido:** la omisión declarada es una firma, no una prueba — un analista puede declarar ausente una columna que el archivo sí trae. La mejora sobre el estado anterior es que queda asentado, visible en el panel y fuera del semáforo verde; no que sea imposible.
**Motivo:** Decisión de Willy el 2026-08-12, sobre la auditoría de campos-vs-export. Plan completo, con lo que falta y lo que este diseño no resuelve (D-038, `toNum`, el mis-mapeo que la mandatoriedad *empeora*), en `specs/contrato-export.md`.

---

## D-042 — Fundamentos de cálculo compartidos: un `toNum`, una clave de legajo, un módulo de consolidación

**Fecha:** 2026-08-12
**Contexto:** La Fase 1 del plan de escalabilidad estaba trabada desde el 2026-08-11 esperando dos
decisiones de Willy, y trababa a su vez al resto del plan. El problema de fondo era medible: **7 copias de
`toNum`**, **3 criterios distintos de clave de legajo** (D-038) y **4 copias del par
`groupRowsByLegajo`/`sumColumn`** con cuatro nombres distintos (`groupTabRowsByLegajo`/`sumTabColumn` en
Brutos y GS Pers, `groupRowsByLegajo`/`sumColumn` en NR y Variaciones). La consecuencia no era estética: el
bug de "consolidar por legajo en vez de pisar" se arregló **cuatro veces por separado** (Brutos `bba8958`,
NR `b2f8bef`, GS Pers el 2026-08-11, GS Pers modo Reporte el 2026-08-12), porque la copia número N siempre
se olvida.
**Decisión:**
1. **`toNum` único en `js/utils/currency.js`.** No se unificó "hacia el más común" ni se adoptó el parser
   es-AR de Variaciones a ciegas — las dos cosas rompían al revés, y es lo que hacía que la decisión no
   fuera mecánica. El criterio es **distinguir los dos casos de entrada**: un `number` (SheetJS ya parseó
   la celda del `.xlsx`) pasa sin tocar; un string se lee como es-AR. Cuando hay dos separadores, el
   **último** es el decimal (así `"1.234,56"` y `"1,234.56"` dan lo mismo sin adivinar locale); con un solo
   punto, es separador de miles sólo si forma grupos de tres exactos (`"1.234"` → 1234), y si no es decimal
   (`"1234.56"` → 1234.56, que las 6 copias naive leían como `null` y la de Variaciones como `123456`).
2. **Clave de legajo:** ver D-038, cerrada el mismo día. `js/utils/legajo.js`, default `sin_ceros`,
   configurable por cliente, resuelta una vez por corrida en `mapping.legajoKeyMode`.
3. **`js/controls/consolidate.js`** con `groupRowsByLegajo(rows, col, { keyFn })`, `sumColumn(group, col,
   { toNum })` y `lastRow(group)`. Los dos primeros **parametrizados**: el intento anterior de este plan
   proponía una versión sin parámetros, que rompía Variaciones. Las 4 copias se borraron.
4. **`js/controls/tabCodes.js`** con `buildColByCode` (estaba duplicado en `rendXEe` y `rendVsTabu`) y las
   semillas de código de concepto confirmadas contra un Tabulado real — ver D-039.
5. **Los dos lados de cada cruce se consolidan.** Brutos y GS Pers consolidaban el Tabulado pero recorrían
   el reporte fila por fila (`brutosRows.map`), lo que da una diferencia falsa en cuanto el reporte trae dos
   filas de un legajo. Verificado que el Reporte de NR real **sí** trae una fila por liquidación (un legajo
   con 9 pagas aparece 9 veces en los dos archivos), así que la asimetría era una bomba de tiempo, no un
   caso imposible. Los archivos de Brutos y GS Pers del período de muestra no traen legajos repetidos, así
   que el cambio no altera ningún resultado de hoy.
**Alternativas descartadas:** Emparejar copia por copia sin extraer (es lo que se hizo cuatro veces con el
bug de consolidación); extraer la consolidación antes de tener el `toNum` único (rompía Variaciones, por eso
el orden de las fases era obligatorio y no preferencia); dejar `norm()` como clave de legajo y sólo
documentar la diferencia entre módulos (la clase de divergencia que cuenta distinto sin fallar).
**Verificación:** `tests/consolidate.test.js` (69 asserts, en la cadena de `npm run test:unit`) + corrida
de NR, GS Pers y los tres modos "Generar Reporte" contra los archivos reales de Marval 04-2026 que trajo
Willy: 527 legajos consolidados de 543 filas de reporte, 0 diferencias, una fila por empleado en los tres
entregables, y el legajo de 9 liquidaciones sumando 30.000 en los dos lados.
**Lo que esto NO resuelve:** el `norm()` de limpieza de texto sigue copiado en cada módulo (4 líneas, sin
ambigüedad semántica — no es la clase de duplicación que produce bugs); el override de clave de legajo por
corrida (ver D-038, punto 2); y los 6 puntos de integración de un control nuevo, que esta entrada no baja
— lo que elimina es que uno de ellos sea "copiá el helper de consolidación de otro control".

---

## D-043 — Pasos 4a/5 del contrato de export: `writeContractSheet` y el falso verde de "0 diferencias"

**Fecha:** 2026-08-13
**Contexto:** D-041 dejó el Paso 5 como "el que mata el último falso verde conocido": si el archivo de
Brutos o de GS Pers nunca tuvo su columna mapeada (`salBaseColumn`, `aCuFutAumenColumn`,
`gtosPersonalesColumn`, `dtoCocheraColumn` — `OBLIGATORIA` en el contrato pero sin bloqueo en la carga del
archivo, ver la nota de alcance del Paso 2 en D-041), la pantalla de resultados leía "0 diferencias" como
"todo verificado". El mecanismo exacto: `relevantRows` (definido antes de esta entrada) cuenta un legajo
como "evaluable" si hay **algún valor real en cualquiera de los dos lados** — con el Tabulado aportando
sueldos reales y el archivo del reporte vacío por la columna sin mapear, `relevantRows` salía grande y
`diffRows` salía en 0 (nunca hay par para comparar), así que el tile "Sin diferencia" contaba esos legajos
como verificados sin haber comparado ni uno.
**Decisión:**
1. **`js/exports/contractSheet.js` (Paso 4a).** `writeContractSheet(wb, contract, rows)` es el único lugar
   que hace `ws.addRow` para un export con contrato — layout:'fijo' (D-041): las columnas de
   `contract.columns` salen siempre, en ese orden, con la celda vacía si `row[key]` es `null`.
   `contractColDefs(contract)` da la misma lista en la forma que ya usan la tabla de pantalla y el CSV.
   Brutos y GS Pers modo Reporte migrados — los `colDefs` que cada uno tenía **dos veces** (pantalla vs
   export, ya divergidos: el `width` sólo vivía en la copia del export) desaparecen. NR Reporte no lo
   necesitaba: ya emitía las 18 columnas siempre.
2. **`unitsEvaluated` (Paso 5).** `summarizeBrutos`/`summarizeGsPers` distinguen "evaluado" (los DOS lados
   tenían dato — `ctrlXxx !== null`) de "relevante" (algún valor real en cualquiera de los dos lados). El
   tile "Sin diferencia" pasa a contarse sobre `unitsEvaluated`, no sobre `relevantRows`. Con
   `unitsEvaluated === 0` (nada comparable en absoluto), `summary.status` pasa a `'error'`.
3. **`'error'` es el lever existente, no una categoría nueva.** `computeSemaforoStatus()` (semaforo.js) es
   compartida por las 4 pantallas (checklist, wizard, resultados, lista de clientes) y CLAUDE.md la trata
   como intocable a la ligera — no se le agregó un cuarto estado. El único lever sancionado para forzar un
   color sin pasar por el % de diferencia es `summary.status === 'error'`, que ya usan las 4 pantallas de
   la misma forma (verificado leyendo las 4 antes de decidir esto). Un control que evaluó CERO legajos de
   los que tenía es, por definición, un estado de error.
4. **Cobertura parcial no fuerza error completo.** Si un campo está mapeado y limpio y el otro no, sólo el
   insight del campo faltante avisa "sin datos para comparar" — el campo que sí verificó no queda tapado
   por un rojo desproporcionado. `status:'error'` sólo se fuerza cuando **ningún** campo del control tuvo
   ni un legajo evaluado.
**Alternativas descartadas:** Agregar un 4° estado a `computeSemaforoStatus` (ej. `'sin-evaluar'`) — más
riesgoso de tocar una función compartida por 4 pantallas para un caso que el mecanismo existente ya cubre;
cambiar el denominador del semáforo (`unitsTotal` → `unitsEvaluated`) en vez de usar el status — deja
`computeSemaforoStatus(0, 0)` devolviendo `'ok'` igual (`!unitsTotal` es la primera guarda de esa función),
así que no resuelve el caso "cero evaluados" sin tocar la función de todas formas; forzar `'error'` también
en cobertura parcial — tapa un campo limpio por otro sin mapear, desproporcionado.
**Verificación:** `tests/contractSheet.test.js` (fake mínimo de ExcelJS — no es una dependencia de npm, se
carga por CDN en el navegador); `tests/brutosControl.test.js` (nuevo — no existía ningún test de Brutos) y
`tests/gsPersControl.test.js` cubren `unitsEvaluated`/`status:'error'`/cobertura parcial;
`tests/e2e/brutosGsPersEvaluados.spec.js` en un navegador real, con capturas en claro y oscuro — confirmado
que falla si se revierte el fix del tile "Sin diferencia" (se probó explícitamente, no se asumió).
**Motivo:** Continuación directa de D-041 (Paso 5, "el que mata el último falso verde") — misma auditoría,
mismo pedido de Willy.

---

## D-044 — Cierre de la Fase 2: `css/components.css` tenía 6 tokens sin default en `:root`

**Fecha:** 2026-08-13
**Contexto:** El grep del 2026-08-12 (ver nota de Fase 2 en `specs/plan-escalabilidad-fases.md`) había
encontrado hex fuera de `tokens.css` en `css/components.css` y lo dejó sin tocar "a propósito" — sin
navegador real disponible en el entorno, tocar CSS que renderiza en toda la app no se podía verificar, y
asumía que los fallbacks `var(--token, #hex)` eran "posiblemente muertos igual que los de
`helpPopover.js`". Con Chromium disponible en el sandbox desde esta sesión, se pudo medir en vez de
asumir — y el supuesto estaba mal para el caso que más importaba.
**Hallazgo:** `--color-banner-text`, los 4 `--color-toast-*` y `--color-warning-bg-hover` sólo tenían
valor dentro de `@media (prefers-color-scheme: dark)`, `[data-theme="dark"]` y `[data-theme="light"]` —
nunca en un `:root` base, a diferencia de todo lo demás en `tokens.css` (que define el claro en `:root` y
recién después overridea el oscuro). En el estado por default del navegador (sin `data-theme`, sistema en
modo claro) ninguna de las tres reglas aplicaba: la variable quedaba indefinida, confirmado con
`getComputedStyle(:root).getPropertyValue(...)` devolviendo `''` en un navegador real. No se rompía nada
visible porque el fallback inline tapaba el hueco exacto en el que hacía falta — pero eran los únicos 6
fallbacks vivos de toda la lista que el grep había encontrado, no "posiblemente muertos".
**Decisión:**
1. Se agrega un `:root` base a `css/components.css` con los 6 valores en claro — mismo patrón que
   `tokens.css` usa para todo lo demás. Los 6 fallbacks inline, ahora sí muertos, se sacan.
2. `#009ABF`/`#B71C1C` (hover de `.btn--primary`/`.btn--danger`/`.pill--active`) y `#fff` (texto sobre
   `var(--celeste)` en `.ctrl-filter.is-active`/`.ctrl-row--active`/`.threshold-checkbox-static__box`/
   `.exec-step__dot`) se relocalizan a `--color-primary-hover`/`--color-danger-hover` (`tokens.css`) y
   `var(--color-white)`, con el **mismo valor exacto** — verificado en navegador real (captura antes/
   después, claro y oscuro, estado `:hover` incluido) que no cambia nada visualmente. No se les inventó un
   tono distinto por tema: eso es una decisión de diseño que nadie pidió, no una migración mecánica.
**Alternativas descartadas:** Sacar los 6 fallbacks sin agregar el `:root` (rompía el banner de privacidad
y los 4 toasts en el estado por default); inventar valores de hover distintos por tema para
`--color-primary-hover`/`--color-danger-hover` (ninguna de las dos bases —`--color-primary`/
`--color-danger`— sigue el mismo patrón entre sí: `--color-primary` es fijo en los dos temas,
`--color-danger` sí varía — diseñar un hover "correcto" para cada caso es un juicio de diseño, no algo que
se pueda derivar mecánicamente, y no hay un defecto confirmado que lo exija).
**Verificación:** `tests/e2e/tokenDefaults.spec.js`, confirmado que la primera aserción falla si se saca
el `:root` nuevo (se probó explícitamente: revertido, corrido, visto fallar, restaurado). Screenshots en
claro/oscuro para banner, toasts, botones (normal + `:hover`), pill, checkbox y exec-step.
**Motivo:** Continuación del plan de escalabilidad, Fase 2 — cierra el último ítem que quedaba abierto de
esa fase.

---

## D-045 — Paso 6 del contrato de export: un contrato es un PISO, nunca un techo (y la colisión de clave plana dejó de ser hipotética)

**Fecha:** 2026-08-12
**Contexto:** El Paso 6 (que los 7 controles restantes declaren su contrato) destapó dos cosas al
intentar escribirlo, ninguna de las dos prevista en D-041.

**1. Un bug vivo en `main`, no una deuda.** `blocksProgress()` decía
`if (necessity === OPCIONAL) return false` **antes** de mirar el flag legado, así que un contrato podía
*apagar* un `required: true` que ya existía. Y lo estaba haciendo: `puestoColumn` existe en dos
`FIELD_DEFS` con necesidades opuestas (`tab_control` opcional · `cat_empleados` **required**), el mapa de
necesidad es plano por clave y no por `(fileType, clave)`, y el contrato de `brutos_reporte` la declara
OPCIONAL desde el lado del Tabulado. Resultado: la **Columna de Puesto del Reporte de Categorías dejó de
bloquear**. Se podía subir el archivo sin ella, y EE x CATEG salteaba en silencio el chequeo de
discrepancias de Puesto (`if (cm.puestoColumn && tm.puestoColumn)`) y armaba la "Distribución por Puesto"
agrupando por una columna sin resolver. Es exactamente el default silencioso que el Paso 1 había cerrado
para esos mismos 6 campos (ver el comentario del panel de remapeo en `fileUpload.js`): el fix de entonces
lo reabrió para uno de ellos. Alcance medido: **1 campo hoy**, y el Paso 6 lo multiplicaba
(`costoTotalColumn` era el siguiente).

**2. El assert que D-041 dejó "por las dudas" se disparó.** D-041 documentó el mapa plano como
"fragilidad, hoy no hay colisión real (verificado)" y lo blindó con un assert de "ninguna clave pide
necesidades distintas en contratos distintos". Con los contratos del Paso 6 hay **dos** colisiones
legítimas: `puestoColumn` y `costoTotalColumn` (`rend_file` opcional · `costo_total_file` required). No
son un error a corregir en los contratos —la misma columna es opcional en un archivo y obligatoria en
otro— sino la señal de que el esquema plano no puede declararlas sin mentir de un lado.

**Decisión:**
1. **`blocksProgress()`: el contrato suma obligación, nunca la saca.** Sólo `CLAVE` bloquea por sí sola;
   todo lo demás cae al `required` del `FIELD_DEFS` de **su propio** fileType, que sí está scopeado. Es lo
   que el diseño siempre dijo (el test lo afirma desde el Paso 0: "el mapa derivado no le baja la necesidad
   a nada que hoy ya bloquea"); el código decía otra cosa. Con esto la colisión de clave plana deja de
   poder producir un gate incorrecto, aunque siga sin poder representarse.
2. **El assert de "no debilitar" se deriva de `FIELD_DEFS`, no de una lista a mano.** La versión anterior
   enumeraba 6 claves elegidas al escribirla y el caso que se escapó no estaba entre ellas. Ahora recorre
   los 15 fileTypes: toda clave con `required: true` tiene que seguir bloqueando. `FIELD_DEFS` se exportó
   de `js/ui/fileUpload.js` sólo para esto.
3. **El assert de colisión se hace preciso en vez de amplio.** Lo que puede dar un gate incorrecto es que
   una clave sea `CLAVE` en un contrato y no-`CLAVE` en otro — eso sigue prohibido. La divergencia
   OPCIONAL/OBLIGATORIA queda permitida y **contada**: el test afirma que son exactamente 2 y las nombra,
   así que si aparece una tercera hay que mirarla, no descubrirla en producción.
4. **Se declaran 5 de los 7 contratos**, y los contratos del Paso 6 declaran **semántica, no layout**
   (nada de `width`/`groups`/`headerRows`/`diffHighlight`). Sus writers todavía arman el `.xlsx` a mano:
   un `width` declarado que ningún writer lee es una segunda fuente de verdad que se desincroniza del
   archivo real sin que nada avise — justo lo que el contrato existe para evitar. Un assert lo hace
   cumplir en las dos direcciones (los migrados declaran layout, los no migrados no).
5. **`acreditaciones_reporte` es el primer `audience: 'finanzas'`**, y con eso **D-020 pasa de comentario a
   assert**: sus columnas tienen que estar en `FINANZAS_ALLOWED_KEYS` (legajo, nombre, CUIT, neto, fecha,
   banco, CBU) y no puede aparecer ninguna de conteo/dotación/alta/baja.

**Lo que queda afuera, a propósito:** `variaciones` y `acumuladores`. `ExportContract` modela **una** hoja
con nombre declarado, y esos dos generan un **conjunto** de hojas calculado en runtime (una por grupo de
conceptos configurado por cliente · una por período). Declararles un contrato de una hoja pondría en
`sheet` un nombre que nunca aparece en el archivo — una mentira en la fuente única, peor que no declararlos.
Ninguno de los dos usa claves de `FIELD_DEFS` (sus parsers dan filas de forma fija), así que no declararlos
no deja ningún gate sin derivar: es el único costo, y es cero.

**Verificación:** `tests/exportContracts.test.js` (970 asserts). El barrido nuevo se probó revirtiendo el
fix de `blocksProgress`: falla en `cat_empleados.puestoColumn`, se restaura, pasa. `npx playwright test`
completo para descartar un ciclo de módulos como el de D-041 (`contracts.js` ahora importa también
`COLS` de `rendVsTabu.js`).
**Motivo:** Paso 6 de `specs/contrato-export.md`.

---

## D-046 — El asiento de FINADIET entra a la app como control, no como HTML standalone en `reportes/`

**Fecha:** 2026-08-12
**Contexto:** El asiento contable de remuneraciones de FINADIET (lógica y tablas validadas con Gaby
Fukuhara sobre datos reales el 12/08/2026) se construyó primero como HTML standalone en
`reportes/finadiet-asiento-remuneraciones.html` (PR #111), citando el patrón de D-022 — el reporte de
Variaciones de OPmobility. Pero D-022 ya había sido corregida por **D-023**: ese standalone se trajo a la
app porque Willy fue a buscarlo a la pantalla de Controles del cliente y no estaba, "y ahí es donde tiene
que estar". Los dos motivos por los que D-022 descartó `mode: 'Generar Reporte'` tampoco aplican al asiento:
es **un** período con **un** archivo (no una comparación entre dos), y el entregable es un `.xlsx` para el
cliente, no un PDF. Desde D-022, además, el registry ganó exactamente la forma que este caso necesita —
`tabRequired: false` + un `additionalFiles` + un `.xlsx` de salida — y ya la usan dos controles
(`acreditaciones_reporte`, `acumuladores_ganancias`). FINADIET es cliente activo Meta4 del seed, así que
tiene pantalla de controles donde el control aparece solo.
**Decisión:**
1. **Entra al `CONTROL_REGISTRY` como `finadiet_asiento`** (`scope: 'cliente'` de FINADIET, `mode: 'Generar
   Reporte'`, `tabRequired: false`, un archivo adicional `asiento_conceptos_file`). Con eso queda en la
   pantalla del cliente, deja `controlRuns` para el checklist mensual y el semáforo, y va a poder contarse
   en el registro de cobertura mensual (ROADMAP 3.2) — nada de lo cual existe para un HTML suelto.
2. **Nada de código propio para lo que ya está construido.** El importe se lee con `toNum` (F1), las dos
   solapas planas se escriben con `writeContractSheet` sobre un contrato de export declarado (Paso 6 de
   `specs/contrato-export.md`), la tabla de detalle usa `wireTableTools` (F3) y los colores salen de
   `tokens.css` (F2). El standalone tenía su propio `esc`, su propio formateo de moneda, su propio armado
   de `aoa`/`!cols`/`numFmt` y **SheetJS entero embebido minificado** (902 KB en el repo, contra la regla
   de CLAUDE.md de que las librerías entran por CDN).
3. **La tabla de cuentas contables, los centros de costo y el orden de categorías son config del cliente**
   (`controlConfigs`, `finadiet_asiento_config`), editables desde el Paso 2 y distribuidas en el seed. En el
   código quedan sólo como **semilla** (D-035). En el standalone estaban cableadas en el HTML y el aviso en
   pantalla decía "avisale a Gaby/Lau para agregarlas al archivo": una cuenta nueva del cliente exigía un
   commit. La config guardada **reemplaza** a la semilla, no se mergea — si se mergeara, una cuenta que el
   analista borró del editor volvería sola y el editor dejaría de decir la verdad sobre qué tabla corre.
4. **Las columnas del archivo se resuelven por nombre de encabezado, no por posición.** El standalone leía
   `COL = { IMPORTE: 25, ... }` y `aoa.slice(3)` sin mirar nunca la fila de encabezados: una columna
   insertada por Meta4 corre todas las de la derecha y sale un asiento **coherente y mal**. Ahora la fila de
   encabezados se ubica por densidad, la auto-detección propone por alias, y lo que el analista confirma en
   el Paso 2 gana siempre (D-039); una requerida sin resolver bloquea con asterisco en vez de leer la
   columna de al lado.
5. **Cero lados clasificables devuelve `{ error }`, no un asiento vacío.** Un asiento sin líneas tiene
   Debe = Haber = 0 y "cierra": el standalone mostraba banner verde "El asiento cierra" si se le subía
   cualquier otro excel. Es el mismo falso verde que D-043 mató en Brutos/GS Pers, y se resuelve con el
   mismo lever ya sancionado: `summary.status === 'error'`.
6. **Una fila sin centro de costo pierde sólo su pata de Resultado, no la fila.** El prefijo de una cuenta
   de Resultado ES el código del centro, así que sin centro esa pata no se puede asentar; la pata
   Patrimonial lleva `100` sin importar el centro y entra igual. El standalone descartaba la fila completa
   (`if (!centro) return`), que le sacaba al asiento un importe que sí correspondía — y de forma
   inconsistente con el caso "centro desconocido", donde sí conservaba la pata patrimonial.
7. **Tolerancia 0,01, la del proyecto.** El standalone declaraba 0,005 en su spec y comparaba con `>= 0.5`
   en el código: 49 centavos de descuadre se informaban como "el asiento cierra".
8. **`audience: 'finanzas'` en los dos contratos** (D-020): el archivo lo recibe Contaduría del cliente, así
   que no lleva legajo, nombre ni atributos del empleado — un asiento se lee por cuenta y por concepto, y el
   empleado no aparece en ninguna de las tres solapas. D-045 (mergeada antes que esto) ya había convertido
   D-020 en un assert con `FINANZAS_ALLOWED_KEYS`, una allow-list modelada sobre Acreditaciones, que es un
   archivo de **pago**. Un asiento es el otro destino legítimo de Finanzas y pide columnas distintas, así que
   la lista pasa a declarar los dos usos —pagar (legajo, nombre, CUIT, CBU, banco, importe, fecha) y asentar
   (cuenta, concepto, código de concepto, debe, haber)— y el assert de "hay exactamente un contrato finanzas"
   se cambia por "hay al menos uno": ese número va a seguir creciendo y contarlo no prueba nada, mientras que
   la allow-list sí — una columna nueva en un export de Finanzas no pasa hasta que alguien la agregue a mano.
**Alternativas descartadas:** Dejarlo standalone y sólo arreglarle los bugs (queda afuera del checklist, del
semáforo y de la cobertura mensual, y con la tabla de cuentas cableada seguiría necesitando un commit por
cada cuenta nueva del cliente); mergear la config guardada sobre la semilla (una cuenta borrada del editor
resucita); mantener las posiciones de columna como fallback silencioso cuando el encabezado no se reconoce
(es exactamente el default silencioso que CLAUDE.md prohíbe — el Paso 2 ya es la vía de escape visible);
darle contrato de export también a la solapa ASIENTO (no es una tabla plana: tiene encabezado con mes y
fecha, filas de título por bloque y total al pie; forzarla sería más maquinaria que la que el caso pide,
mismo criterio con el que el Paso 4b quedó separado del 4a).
**Motivo:** Corrige el alcance del PR #111 antes de que entre. La lógica contable y las tablas de ese PR se
conservan enteras (son el trabajo validado con Gaby); lo que cambia es dónde vive y de dónde saca sus datos.

---

## D-047 — Migrar los writers del Paso 6: al writer le faltaban fila de TOTAL y filas atenuadas

**Fecha:** 2026-08-13
**Contexto:** D-045 declaró la semántica de los 5 contratos que le faltaban al Paso 6 (Rend vs Tabulado, Rend
vs Asiento, Rend x EE, EE x CATEG ×2 hojas, Acreditaciones) pero dejó sus writers armando el `.xlsx` a mano
— "Lo que falta para migrar los writers del Paso 6" en `specs/contrato-export.md` documentó por qué: al
writer (`js/exports/contractSheet.js`) le faltaban dos features que estos exports usan de verdad (fila de
TOTAL, filas atenuadas por dato) y dos que sólo usa una parte (fórmulas de Excel, multi-hoja) — migrar sin
las dos primeras hubiera sido una regresión visible en el entregable.
**Decisión:**
1. **`writeContractSheet`/`writeGroupedContractSheet` ganan `opts`.** `opts.totalRow` (mismo shape que una
   `row`, escrito al final con negrita + borde superior en las columnas numéricas + rojo si una columna
   `diffHighlight` supera 0.01); `opts.dimIf(row)` atenúa a gris una fila de datos completa (Rend x
   EE/Tabulado/Asiento: legajos o CC sin dato de un lado del cruce) — se aplica DESPUÉS del resto del estilo,
   así que el gris gana incluso sobre `diffHighlight`, igual que los 3 originales a mano; `opts.highlightIf`/
   `opts.highlightColor` (sólo en `writeContractSheet`) resalta la fila ENTERA con un color propio (EE x
   CATEG: naranja claro en Puesto/CC con diferencia, no sólo en la celda de la diferencia); `opts.headerLabel(col)`
   override del texto de un sub-encabezado individual (Rend vs Asiento: "Rend abr26" lleva el período de la
   corrida, que no es un dato del contrato).
2. **Las fórmulas de Excel no necesitaron ninguna feature nueva.** `row[c.key]` ya viajaba tal cual a la
   celda; un valor `{ formula, result }` (SUM(...), `=B2-C2`) lo escribe ExcelJS como fórmula sin que el
   writer tenga que saberlo. Lo único que hacía falta era desenvolver `.result` donde el writer necesita el
   NÚMERO (`diffHighlight`, la fila de TOTAL) — `numericValue()`, exportada porque el módulo que arma
   `opts.highlightIf` también lo necesita (EE x CATEG compara `row.diff` contra 0, y `row.diff` puede ser la
   fórmula).
3. **4 de los 5 migraron limpio; Acreditaciones se queda afuera, a propósito.** Rend vs Tabulado/Asiento (con
   `writeGroupedContractSheet`, headerRows:2, un grupo por categoría con sus colores — comparten `COLS` de
   `rendVsTabu.js`), Rend x EE (headerRows:1) y EE x CATEG ×2 hojas (con `writeContractSheet`) entraron sin
   forzar nada. Acreditaciones no: cada hoja de detalle lleva una fila de TÍTULO **antes** del encabezado
   (nombre de la lista + el total, para no bajar a buscarlo) — no es "encabezado + N filas iguales", y sumar
   un título opcional al writer para un solo consumidor es la abstracción que CLAUDE.md pide no forzar.
   Además el archivo es multi-hoja calculado en runtime (CONTROL + una por acreditación, mismo problema que
   `variaciones`/`acumuladores`, D-045) con fórmulas que cierran ENTRE hojas. Sigue con su `.xlsx` a mano;
   `tests/exportContracts.test.js` seguirá exigiendo que no declare layout mientras tanto.
4. **Un gris que no era el mismo gris.** Las 3 hojas de Rendimiento pintan "CC"/"Legajo" con `FFE0E0E0`, no
   con el `FFE8E8E8` genérico que ya usaba el writer para las columnas sin grupo (Brutos/GS Pers no tienen
   este problema: ahí SÍ coincide). Se resolvió con un grupo `meta` **sin `label`** — sigue sin generar merge
   de encabezado (misma rama que ya existía para "columna suelta"), pero aporta un `headerColor` propio en
   vez de caer al default. La fila de TOTAL usa esto para decidir si pinta fondo: sólo un grupo CON `label`
   (una categoría real) lo hace en `headerRows:2` — así "CC"/"Centro de Costo" quedan en negrita sin fondo en
   el TOTAL, igual que en los 3 originales a mano, mientras que en `headerRows:1` (Rend x EE) el TOTAL pinta
   la fila entera, coherente con que su encabezado también pinta todo.
5. **Una normalización cosmética, aceptada a propósito.** Dos diferencias sub-pixel entre los 3 originales de
   Rendimiento desaparecieron al pasar por el mismo writer: la fila de TOTAL de Rend vs Asiento no bolseaba
   su 2ª columna (vacía) y la de Rend vs Tabulado sí — ahora las dos lo hacen, invisible porque la celda está
   vacía; y el borde superior de la fila TOTAL de EE x CATEG usaba un gris ligeramente más oscuro
   (`FF888888`) que el borde genérico del writer (`FFB0B0B0`) — mismo criterio de "no es un bug, es la
   inconsistencia de tener 3 copias a mano" que ya aplicó el Paso 4b.
**Alternativas descartadas:** Forzar Acreditaciones al writer sumando "título opcional" + "multi-hoja" como
parámetros — dos features para un solo consumidor, exactamente lo que CLAUDE.md pide no hacer; darle a
`opts.dimIf` y `opts.highlightIf` un único mecanismo compartido — son visualmente opuestos (atenuar vs
resaltar) y ningún contrato necesita los dos a la vez, así que un solo hook con un modo termina siendo más
código para leer que dos hooks con un nombre cada uno.
**Verificación:** `tests/contractSheet.test.js` fija el layout de los 4 contratos ANTES de tocar sus módulos
— merges exactos, colores, fórmulas con y sin diferencia, fila de TOTAL con y sin fórmula, filas atenuadas
ganándole a `diffHighlight` — y se corrió sin cambios después de migrar `rendVsTabu.js`/`rendVsAsiento.js`/
`rendXEe.js`/`catXEmpleados.js` (mismo método que D-041/D-043). `tests/exportContracts.test.js`: los 4 entran
a `CON_WRITER`, `acreditaciones_reporte` se queda afuera. `npx playwright test` completo para descartar el
ciclo de módulos de D-041/D-045 (`rendVsTabu.js`/`rendXEe.js` ahora hacen `import()` dinámico de
`contracts.js`, que a su vez importa `COLS` de `rendVsTabu.js`).
**Motivo:** Paso 6 de `specs/contrato-export.md`, "Lo que falta para migrar los writers" — cierra el punto
7 pendiente de la Fase F4 del ROADMAP salvo por `fileTypes.js`.

---

## D-048 — Fase 4: registro declarativo de archivos y controles, y el fin del mapa de necesidad plano

**Fecha:** 2026-08-13
**Contexto:** Agregar un tipo de archivo tocaba **19 puntos** repartidos entre `js/ui/fileUpload.js` y
`js/ui/controlsWizard.js` (el plan decía ~12; contarlos uno por uno dio 19), y un control con
configuración propia sumaba **7 más**, todos en el wizard. Ninguno de los 26 tenía guard: olvidarse de
uno no rompe nada visible — el archivo sube igual y algo queda mal en silencio. El síntoma clásico era
una cadena de 11 `||` que armaba la línea de metadata: el tipo que no figuraba ahí caía al molde de
otro ("N legajos · N conceptos" en vez de "N registros") sin que nada avisara.

**Decisión:** la fase entró en **7 PRs mergeables por separado**, cada uno con cero cambio de
comportamiento visible y verificado contra la baseline:

1. **`js/ui/fileTypes.js`** — una ficha por tipo de archivo (`label`, `fields`, `parse`,
   `detectHeaders`, `autoDetect`, `meta`, `nameMapping`, `fixedFormat`, `flow`, `aliasOf`). Se llevó
   12 de los 19 puntos; `fileUpload.js` quedó 197 líneas más corto.
2. **Los dos flujos multi-archivo** (CONTA, Acumuladores) entran a la ficha con `flow`, en vez de dos
   `if (fileType === '…')` al principio de `initFileUploadStep`.
3. **El wizard deriva de la ficha:** `AUTO_DETECT` y sus 8 imports desaparecen; el hueco propio del
   Tabulado anterior y los dos redibujos del paso pasan a `fileSpec.slot` / `fileSpec.rerenderOnLoad`
   en el registry. Los dos redibujos eran el mismo caso escrito dos veces.
4. **Las 27 columnas del Paso 2** (`TAB_*_FIELDS` + el mapa de códigos) se mudan a
   `FILE_TYPES.tab_control.extraFieldGroups`.
5. **El mapa de necesidad se scopea a `(fileType, clave)`** — ver abajo.
6. **La config por control se declara en el registry** (`config: [{ key, stateKey, default, editor,
   mappingKey, … }]`), y el wizard deriva los cinco momentos de su ciclo de vida.
7. Skill, documentación y el barrido de ciclos como test permanente.

**Lo que cierra de fondo (el punto 5):** D-041 documentó `fieldNecessityMap()` como plano por clave y
lo blindó con un assert "por las dudas"; D-045 lo vio dispararse con **dos colisiones legítimas**
(`puestoColumn`: opcional en el Tabulado, `required` en el Reporte de Categorías · `costoTotalColumn`:
opcional en Rendimiento, `required` en el Reporte de Costo Total) y las dejó **contadas** porque el
esquema no podía representarlas. Ahora cada columna de contrato declara `fromFile`, el mapa se arma
por `${fileType}::${key}`, y `necessityOfKey(fileType, key)` / `blocksProgress(fileType, key,
legacyRequired)` cambian de firma. **El assert pasó de "las divergencias son exactamente 2" a "no hay
ninguna divergencia"** — con tres asserts nuevos que impiden conseguir ese cero borrando información:
las dos claves siguen viniendo de dos archivos distintos, y `costo_total_file.costoTotalColumn` sale
OBLIGATORIA mientras `rend_file.costoTotalColumn` sigue OPCIONAL, que es exactamente lo que el mapa
plano no podía expresar.

**Lo que la fase rescató de quedar implícito** (estaba en el código, sin nada que dijera que era a
propósito, y se habría perdido en el próximo refactor):
1. **`fixedFormat` no se deriva de `fields: []`.** Cuatro tipos no declaran columnas; sólo dos se
   parsean derecho. `acreditaciones_file` pasa igual por la pantalla de confirmación, que es lo único
   que le muestra al analista que subió el archivo correcto.
2. **El panel del Paso 2 y el gate de avance usan conjuntos distintos** de campos: el panel incluye
   los 5 compartidos, el gate no. Hoy da igual (los 5 son OPCIONAL), pero el día que uno suba a
   OBLIGATORIA importa.
3. **`readOnly` en la config:** Rend vs Asiento lee la agrupación de conceptos pero no la edita ni la
   guarda. Sin eso, correr sólo ese control persistiría una agrupación que su pantalla nunca mostró.
4. **Cuándo una config viaja como `null` y cuándo no viaja.** El asiento de FINADIET la manda siempre,
   incluso `null`, porque su `run()` distingue "nunca se configuró" de "configurado igual a la
   semilla" (D-035).

**Alternativas descartadas:** un PR monolítico (la fase es grande por tamaño, no por dificultad, y un
solo PR de ~1000 líneas sobre la pantalla de carga no se revisa); derivar `fixedFormat` de
`fields.length === 0` (le saca a Acreditaciones su pantalla de confirmación); poner el mapa de flujos
multi-archivo dentro de la ficha (cierra el ciclo `fileUpload → fileTypes → fileUpload`, y los ciclos
rompen sólo en el navegador, D-045); unificar los dos textos divergentes de la zona de drop de
Acumuladores (es una decisión de producto, no una migración mecánica — queda declarada y fijada por un
assert); scopear también `NO_TOCAR_TODAVIA` (subiría de necesidad a `puestoColumn` en algún archivo, y
Willy pidió dejarla como está).

**Verificación.** Cada paso, contra la baseline: `npm run test:unit` (31 archivos) y `npx playwright
test` con Chromium real, 12 passed / 12 failed, con la lista de fallos comparada **uno a uno** — los
12 son los que necesitan Dexie del CDN. Los pasos 4 y 6, además, por **equivalencia contra el código
anterior** sacado de git: las 8 combinaciones de controles seleccionados dan listas de campos
idénticas (panel y gate por separado, campo por campo con label y required), y el `mapping` que recibe
cada `run()` sale idéntico para los 16 controles en dos escenarios (cliente sin configurar y cliente
configurado). Tests nuevos: `tests/fileTypes.test.js` (531 asserts) y
`tests/controlConfigRegistry.test.js` (143), los dos en la cadena.

**El riesgo que este entorno no podía verificar, y cómo se cubrió.** Los ciclos de import rompen
**sólo en el navegador** (D-045): Node los tolera y los unitarios pasan igual. Y los 12 e2e que
levantan la app entera —los únicos que los agarrarían— no corren sin red al CDN. Se cubrió por dos
vías nuevas: `tests/e2e/moduleGraph.spec.js`, que importa `controlsWizard.js` (el grafo más grande de
la app) sirviendo Dexie desde `node_modules`, y `tests/moduleCycles.test.js`, un barrido estático de
los 69 módulos de `js/` — validado inyectando un ciclo real y confirmando que lo reporta con la ruta
exacta, porque un detector que siempre dice "todo bien" no prueba nada. Se sumó también
`tests/e2e/multiUpload.spec.js`: las dos pantallas multi-archivo eran la única superficie de carga sin
ninguna cobertura.

**Lo que esto NO resuelve, y queda reportado:** `tabIdCentroTrabColumn` y `tabIdCategoriaColumn` las
consume el contrato de `nr_reporte` y las completa sola la auto-detección, pero **no están en el panel
"Columnas del Tabulado"** — si la auto-detección se equivoca, el analista no tiene dónde corregirlas ni
cómo declararlas ausentes. Agregarlas cambia lo que se ve en pantalla, así que quedan listadas con su
porqué en `tests/exportContracts.test.js` y la decisión es de Willy. Tampoco se tocó: migrar el writer
que le falta al Paso 6 del contrato (`acreditaciones_reporte`), activar el bloqueo de `OBLIGATORIA` en
el formulario de carga, ni el override de clave de legajo por corrida (D-038 punto 2).

**Motivo:** Fase 4 de `specs/plan-escalabilidad-fases.md`, con la spec acordada punto por punto en
`specs/fase-4-registro-declarativo.md` antes de escribir código.

---

## D-049 — `tabIdCentroTrabColumn` / `tabIdCategoriaColumn` entran al panel del Paso 2

**Fecha:** 2026-08-13
**Contexto:** D-048 dejó reportado, para que lo decida Willy, que estas dos columnas las consume el
contrato de `nr_reporte` y las completa sola `autoDetectTabExtraConfig`, pero no estaban en el panel
"Columnas del Tabulado" — si la auto-detección se equivocaba, el analista no tenía dónde corregirlas
ni cómo declararlas ausentes. `tests/exportContracts.test.js` las llevaba en un `Set`
(`SIN_CAMPO_EN_LA_FICHA`) como excepción explícita al guard de que todo `from` de un contrato existe en
la ficha de su archivo.
**Decisión:** agregarlas como grupo propio de `FILE_TYPES.tab_control.extraFieldGroups`
(`js/ui/fileTypes.js`) — `nrIdent`, con `header: 'Identificación NR'`, en vez de meterlas en `shared`:
a diferencia de las 5 columnas compartidas (nombre, apellido, tres fechas), a estas sólo las lee
`nr_reporte` — ni Brutos ni GS Pers las tocan — así que van con `requiredBy: 'nr'` como `nrIndem` y
`nrOtros`, no con `requiredBy: null`. Las dos quedan `required: false` en la ficha, consistente con la
`NECESSITY.OPCIONAL` que ya tenían en el contrato — así que `pendingTabRequirements()` (el gate de
"no podés avanzar") sigue sin bloquear por ellas, exactamente como antes. Se sacó la excepción de
`tests/exportContracts.test.js`: ahora cruzan como cualquier otra columna contra la ficha.
**Alternativas descartadas:** dejarlas en `shared` (mezclaría en el subtítulo compartido dos columnas
que sólo NR usa, y el día que alguna suba a OBLIGATORIA el gate las aplicaría también a Brutos/GS Pers,
que es lo que la nota de `extraFieldGroups` en la ficha advierte que hay que evitar).
**Verificación.** `npm run test:unit` completo (los conteos de `tests/fileTypes.test.js` que dependían
del total de grupos/columnas de `tab_control` se actualizaron: 5→6 grupos, 27→29 columnas). Screenshot
manual del panel del Paso 2 con el Tabulado cargado: el subtítulo "Identificación NR" aparece entre
"Otros NR" y las 5 compartidas, con las dos columnas auto-detectadas contra un Tabulado de prueba.

---

## D-050 — Se unifica el texto de la zona de drop de Acumuladores con la etiqueta del tipo

**Fecha:** 2026-08-13
**Contexto:** D-048 encontró que la zona de drop de Acumuladores decía "Acumuladores (Axton)"
(`dropLabel` en la ficha) mientras la etiqueta del tipo (`label`, la que ven las demás pantallas) decía
"Acumuladores (export de Axton)" — divergencia anterior a la ficha, preservada a propósito en un paso
de cero cambio de comportamiento y fijada con un assert que avisaba el día que alguien la tocara
(`tests/fileTypes.test.js`). Quedó para que lo decidiera Willy.
**Decisión:** unificar en "Acumuladores (export de Axton)" — se sacó el `dropLabel` de la ficha
(`js/ui/fileTypes.js`) en vez de cambiar `label`, así que `dropLabelFor('acumuladores_file')` cae al
mismo fallback (`fileTypeLabel`) que ya usaba CONTA, sin necesidad de un override. `dropHint`
(" (uno por mes)") no cambia — no era parte de la divergencia.
**Alternativas descartadas:** quedarse con "Acumuladores (Axton)" cambiando `label` — hubiera tocado
la etiqueta que usan también el chip de "archivos que este control pide" (Paso 1) y cualquier otra
pantalla que lea `fileTypeLabel`, más superficie para un cambio que sólo pedía unificar la zona de
drop.
**Verificación.** `npm run test:unit` (los asserts que fijaban la divergencia en
`tests/fileTypes.test.js` pasan a afirmar que ya no diverge) y `npx playwright test
tests/e2e/multiUpload.spec.js` (2 passed) con el texto esperado actualizado.

---

## D-051 — `acreditaciones_reporte` va a mano **por diseño**: la excepción se declara, y se verifica contra su contrato

**Fecha:** 2026-08-13
**Contexto:** Último pendiente del Paso 6 de `specs/contrato-export.md`. D-047 migró 4 de los 5 writers y
dejó `acreditaciones_reporte` afuera con dos motivos: título antes del encabezado, y multi-hoja con
fórmulas entre hojas. Al ir a cerrarlo, el relevamiento celda por celda contra `writeContractSheet`
corrigió las dos mitades del planteo:

1. **Las fórmulas entre hojas no son un motivo.** Viven todas en la hoja CONTROL, que no tiene contrato
   ni lo va a tener (bloque de título, dos layouts según `splitByEmpresa`, filas de cierre). Dentro de
   una hoja de detalle la fórmula es `SUM(D3:D<n>)`, misma hoja, y desde D-047 eso viaja tal cual en
   `row[c.key]` sin que el writer tenga que saber nada.
2. **No faltan 2 capacidades, faltan 6**, cada una con este único consumidor: la fila de TÍTULO (celdas
   en las columnas 1/3/4 y un `'Total'` que no es la etiqueta de ninguna columna), el nombre de hoja en
   runtime, `numFmt` por columna como **string** (CUIT/CBU como texto — el CBU tiene 22 dígitos y ceros
   a la izquierda, como número Excel lo pasa a notación científica y se pierde; y Fecha con formato de
   fecha sobre un serial), la fila en blanco antes del TOTAL, el TOTAL sin borde superior, y
   `autoFilter`. Hoy `numFmt` sólo se puede **apagar** (`numFmt: false`), no fijar: sin esa capacidad la
   fecha saldría como `46142` — o sea que "migrar y aceptar diferencias cosméticas" no era una opción.

**Y el hallazgo que decidió la opción**, que no era ninguno de los dos anteriores: el contrato tenía **un
solo consumidor vivo**, el assert de D-020. Nada verificaba que el `.xlsx` emitiera esas 7 columnas y
sólo esas, así que `FINANZAS_ALLOWED_KEYS` probaba algo sobre la lista de columnas y **nada sobre el
archivo que se descarga**: una columna de fecha de alta o de dotación agregada a mano en el módulo salía
a Finanzas del cliente con los 1291 asserts en verde. El riesgo real no era el layout duplicado.

**Decisión (Willy, 2026-08-13):** el writer **no** gana las capacidades. `acreditaciones_reporte` queda
declarado como excepción permanente, y la excepción se paga con verificación:

1. **`CON_WRITER` y `SIN_WRITER_POR_DISENO` particionan `EXPORT_CONTRACTS`**, y viven en
   `js/exports/contracts.js` (no en el test: los leen dos tests, y el motivo de una excepción es una
   declaración sobre el export). Antes esto no era una partición — `CON_WRITER` vivía en el test y todo
   lo demás caía en un `else` con el mensaje "sin writer **todavía**", así que **un contrato nuevo que se
   olvidara del writer pasaba el test en silencio**, indistinguible de una excepción deliberada. Y
   "todavía" afirmaba una intención de migrar que en este caso no existe. El motivo es texto obligatorio
   (≥60 caracteres), para que la lista no se vuelva un opt-out cómodo.
2. **`tests/exportSinWriterConformidad.test.js`** arma el workbook de verdad —con el fake de ExcelJS, el
   mismo enfoque de `contractSheet.test.js`— y verifica que cada hoja de detalle emita exactamente las
   columnas del contrato, en orden, y que **ninguna fila escriba más allá de la última columna
   declarada**. Ese segundo assert es el que ataja lo que a D-020 se le escapaba. Está escrito para una
   población que crece: sumar una excepción exige su caso acá, y otro assert verifica que toda entrada de
   `SIN_WRITER_POR_DISENO` lo tenga.
3. **El encabezado sale del contrato** (`DETALLE_COLUMNS`), no de una copia a mano. Queda una línea
   limpia: el contrato declara la **semántica** (qué columnas y en qué orden), el módulo el **layout**
   (anchos, formatos, título) — que es la misma línea que ya usaban los contratos del Paso 6.
4. **`sheetNaming: 'runtime'`.** `sheet: 'Detalle de acreditación'` era un nombre que **nunca aparece en
   el archivo** (las hojas reales se llaman `01 A 02-07`, una por acreditación): exactamente la "mentira
   en la fuente única" que D-045 usó para dejar afuera a `variaciones`/`acumuladores`. Declararlo lo
   vuelve honesto, y un assert impide combinarlo con `CON_WRITER` (el writer usa `contract.sheet` literal).
5. **`buildAcreditacionesWorkbook()`** separada de `exportAcreditacionesToXlsx()` — puro movimiento de
   código — para poder inspeccionar las celdas sin DOM ni Blob. Completa la intención que el jsdoc del
   módulo ya declaraba ("así se puede verificar sin pasar por el DOM") y que la descarga contradecía.

**Alternativas descartadas:** sumarle las 6 capacidades al writer y migrar. Se descartó por tres razones,
en orden de peso: (a) 5 de las 6 tendrían un único consumidor, la abstracción que CLAUDE.md pide no
forzar; (b) hay que reescribir el archivo que recibe Finanzas del cliente y **no había ninguna cobertura
sobre sus bytes** para comparar contra qué; (c) **no compra la garantía**: la hoja CONTROL sigue a mano
bajo cualquier opción, así que "ningún export se escribe a mano" tampoco se cumple después del trabajo.
También se descartó la variante "migrar aceptando diferencias cosméticas" (precedente de D-047 punto 5):
acá una de las diferencias sería la fecha saliendo como número serial, que no es cosmética.

**Verificación.** El guardrail era que el archivo no cambiara: se comparó **celda por celda** el workbook
de `main` (con sólo el split mecánico aplicado, para poder llamarlo) contra el de esta rama, en los dos
escenarios de `splitByEmpresa`, volcando valor + font + fill + border + numFmt + alignment + anchos +
`views` + `autoFilter` + merges de las 5 hojas: **idénticos** (~49k caracteres de volcado). Y se confirmó
que la comparación no pasa por vacuidad cambiando el alto del encabezado de 18 a 20 y viéndola fallar en
la línea exacta. El test nuevo se validó con las dos regresiones que dice atajar: una 8ª columna en el
`addRow` de las filas de detalle (falla con "2 fila(s) escriben hasta 8 valores") y el encabezado vuelto
a cablear con una etiqueta cambiada (falla con el diff completo). `npm run test:unit`: 32 archivos, 0 ✗.
`tests/moduleCycles.test.js` en verde con el `import` estático nuevo de `contracts.js` en
`acreditaciones.js` — el gotcha de D-041/D-045, que acá no aplica porque `contracts.js` no importa
`acreditaciones.js`.

**Motivo:** cierra el Paso 6 de `specs/contrato-export.md`. Willy: *"esto nos va a seguir pasando"* — de
ahí que la excepción se diseñe como población que crece y no como caso especial: la forma de un
entregable la elige el destinatario, no el writer.

---

## D-052 — El gate de OBLIGATORIA llega a la carga de archivo: el toggle ⊘ primero, el bloqueo después

**Fecha:** 2026-08-13
**Contexto:** D-041 (punto 4) dejó la regla escrita: un campo `OBLIGATORIA` no bloquea hasta que exista
la vía de escape **en esa misma superficie** — bloquear sin la salida de "esto no lo trae" rompe la carga
de cualquier NR al que le falte uno de los 18 conceptos, y ningún cliente los tiene todos. El toggle ⊘
existía sólo en el panel del Paso 2 (`renderTabExtraConfig`), así que `blocksProgress()` dejaba caer
`OBLIGATORIA` al flag legado en la pantalla de carga, con el porqué en su docstring. D-048 lo listó como
pendiente ("no se tocó"). Spec confirmada por Willy punto por punto antes de codear:
`specs/obligatoria-gate-carga-archivo.md` (hoy el control de NR lo usa sólo Marval, así que la omisión
declarada por archivo cubre el caso real completo; la dirección de futuro —derivar los conceptos NR del
catálogo del cliente— quedó en `ROADMAP.md`, no acá).
**Decisión:**
1. **El toggle ⊘ entra a las dos superficies de `fileUpload.js`** —formulario de mapeo y panel de
   remapeo— con el mismo patrón visual del Paso 2, y **recién entonces** `blocksProgress()` pasa a
   devolver `true` para `OBLIGATORIA`. Los campos que cambian de comportamiento son exactamente 22
   (los 18 `nrKey` de NR, `salBase`/`aCuFutAumen` de Brutos, `gtos`/`dtoCochera` de GS Pers), y la lista
   no se cablea: `tests/uploadOmission.test.js` la deriva de `FIELD_DEFS` × `necessityOfKey()` y afirma
   que todo campo que bloquea-con-salida ofrece el toggle.
2. **El ⊘ sólo aparece donde corresponde** (`puedeOmitirse`): `OBLIGATORIA` por contrato y sin
   `required` legado. CLAVE no admite omisión, y un `required: true` sigue bloqueando duro — darle la
   salida le sacaría una obligación que ya existía (piso, nunca techo, D-045).
3. **`OMITIDO` viaja dentro de `mapping`** (`mapping[key] = OMITIDO`) y de ahí al perfil del cliente vía
   `saveFileProfile` — la omisión es una propiedad estable del cliente, igual que en el Paso 2, y se
   precompleta en la próxima corrida. Verificado antes de decidirlo: los parsers de NR/Brutos/GS Pers
   sólo leen `mapping.legajoColumn`, y aguas abajo `row[OMITIDO]` no existe en ninguna fila real, así
   que `sumColumn` da `null` (sin dato), no 0 — no se tocó ningún parser ni ningún `run()`.
4. **Defensa contra el perfil corrupto:** un `OMITIDO` colado en un campo que no ofrece ⊘ (una CLAVE,
   un required legado — la UI no lo escribe nunca) NO cuenta como resuelto en
   `pendingUploadRequirements()`. Si contara, el parser recibiría una "columna" que ninguna fila trae y
   seguiría de largo con 0 filas: el default silencioso exacto que el gate existe para cortar.
5. **La auto-detección respeta el ⊘ pero avisa** (decisión de Willy): nunca pisa una omisión declarada
   (misma regla que `shouldAutoFillTabValue` en el wizard), y si el archivo que se está subiendo trae
   una columna que matchea una clave omitida, un hint junto al campo lo dice — el cliente pudo haber
   empezado a liquidar ese concepto, y destildar el ⊘ es del analista.
**Alternativas descartadas:** activar el bloqueo sin llevar antes el toggle (rompe la carga de todo NR
real — es el escenario que D-041 punto 4 existe para impedir); omisión efímera por corrida en vez de
persistida (el Paso 2 ya persiste la suya, y "este cliente no tiene esta columna" es estable);
que la auto-detección pise el ⊘ cuando encuentra columna (rompe "es una decisión del analista");
extraer un componente de toggle compartido con el wizard (ata dos superficies con ciclos de import
que sólo rompen en el navegador, D-045/D-048 — el markup se imita, no se comparte).
**Verificación:** `tests/uploadOmission.test.js` (16 asserts, en la cadena) + los dos asserts de
`tests/exportContracts.test.js` que afirmaban el estado pre-activación, invertidos junto con el
mecanismo (como su propio comentario pedía); `tests/tabExtraOmission.test.js` pasa sin modificarse
(el wizard no se tocó). `tests/e2e/uploadOmission.spec.js` en Chromium real: subir un NR con 2 de los
18 conceptos → el submit bloquea nombrando la salida → ⊘ en los 18 → pasa; el remapeo dibuja la
omisión y destildar sin resolver vuelve a bloquear; la vuelta completa (perfil → precompletado → hint
de candidata) y capturas en claro y oscuro. Suite e2e completa: mismos 12 fallos que la baseline
(los que necesitan CDN, D-048), verificado corriendo la baseline con `git stash`.
**Límite conocido (heredado de D-041, no nuevo):** la omisión declarada es una firma, no una prueba —
un analista apurado puede declarar ausente una columna que el archivo sí trae. La mejora es que queda
asentada, visible y fuera del verde; no que sea imposible.

---

## D-053 — La muestra de valores de la columna elegida, y el aviso cuando su contenido no es lo que ahí va

**Fecha:** 2026-08-13
**Contexto:** Después de los PR #100-#129 quedó abierto un solo hallazgo del relevamiento de
escalabilidad, y no salía del inventario de bugs sino de la letra chica de `specs/contrato-export.md`
("lo que este diseño NO resuelve"): el **mis-mapeo**. Los 8 pasos del contrato de export lograron que una
columna **vacía** grite —gate, badge "⚠ sin asignar", toggle ⊘—, pero una columna **equivocada** sigue
pasando en verde: mapeada + obligatoria = satisfecha, aunque apunte al lugar errado. Y la mandatoriedad
lo *empeora*, porque un `required` queda satisfecho por el valor equivocado. Tres mecanismos verificados
en el código lo vuelven probable y no teórico: `autoDetectTabExtraConfig` recorre los encabezados por
fuera y las palabras clave por dentro (gana el primer encabezado que contenga cualquiera, no la palabra
más específica); las 3 copias de `fmtDate` convierten todo número entre 1 y 100.000 en una fecha
plausible; y el `type` que los contratos declaran no lo mira nadie.

Se le presentaron a Willy tres opciones y eligió el orden: **(1) muestra de valores → (2) aviso de tipo
→ (3) prioridad de la auto-detección**, esta última en otro PR. Spec previa acordada antes de codear:
`specs/muestra-y-aviso-de-columna.md`.

**Decisión:**

1. **La muestra va siempre visible**, dos valores reales debajo de cada columna elegida
   (`ej.: 15/03/2026 · 28/03/2026`). El caso más común es que el analista **no toque nada**, porque la app
   propone el mapeo sola: una muestra que aparece sólo al abrir el desplegable no la ve nadie. Se dibuja
   en las **dos** superficies donde se elige una columna (formulario de mapeo y panel de remapeo de
   `fileUpload.js`, y panel "Columnas del Tabulado" del Paso 2) y se rehace al cambiar de columna — si
   no, queda afirmando algo sobre la columna anterior, que es peor que no mostrar nada.
2. **El aviso avisa, no traba.** Un archivo raro del cliente no puede dejar al analista sin trabajar
   (D-036), y la salida declarada (⊘) es para "no viene", no para "está mal".
3. **Y queda anotado en la pantalla de resultados** de la corrida, para que el que revisa después vea que
   se corrió con una columna sospechosa. **Se recalcula, no se guarda**: sale de las filas y el mapeo que
   cada archivo de la corrida ya tiene guardados, así no hay una segunda copia que se desincronice del
   archivo con el que se corrió, y no cambia el esquema de la base.
4. **El criterio es conservador a propósito:** avisa sólo si **ninguno** de los valores mirados (hasta 20
   con dato) se parece al tipo esperado, y con menos de 2 valores no afirma nada. Un aviso que salta de
   más se ignora a la tercera vez y deja de proteger — el mismo riesgo de fatiga que `contrato-export.md`
   anota para las omisiones declaradas.
5. **`typeOfKey(fileType, key)` deriva el tipo esperado de los contratos**, hermana de `necessityOfKey()`
   y por el mismo motivo: ninguna pantalla tiene su propia lista de qué es qué. Y las 3 columnas que son
   fecha de verdad (`FECHA_ALTA`/`FECHA_BAJA`/`FEC_PAGO`) pasan a declarar `type: 'date'` en vez de
   `'txt'`. **`type` describía cómo se escribe el valor en el archivo final, no qué tiene que traer la
   columna de origen** — por eso estaban declaradas texto (pasan por `fmtDate` y salen como texto), y por
   eso el aviso no podía decir "acá va una fecha". Sin este alineamiento, la opción 2 no cubría el caso
   que la motivó.

**Alternativas descartadas:** mostrar la muestra sólo al abrir el desplegable o al pasar el mouse (no la
ve el que no toca nada, que es el caso común); trabar hasta confirmar (rompe D-036 y convierte el ⊘ en
"aceptar cualquier cosa"); guardar la lista de avisos con la corrida (una segunda copia que puede
desincronizarse del archivo, sin ganar nada: los datos para recalcularla ya están); sumar la copia número
29 de `esc` en el módulo nuevo o crear `js/utils/html.js` de paso (el escapador viaja como parámetro,
mismo patrón de `consolidate.js`, que es lo que D-042 aprendió a hacer bien); arreglar `fmtDate` en el
mismo PR (cambia el entregable de tres controles — queda anotado en `ROADMAP.md` con la decisión que
necesita).

**Motivo:** el mis-mapeo es el caso peor y el más silencioso —**da un número mal, no un vacío**, así que
ningún aviso de "columna sin asignar" lo agarra— y la única defensa que no depende de adivinar es que el
analista **vea** qué eligió. Por eso la muestra va primero y el aviso segundo: el aviso sólo puede
detectar lo que es distinguible por forma, y "un importe donde va otro importe" no lo es.

**Verificación:** `tests/columnHints.test.js` (55 asserts, en la cadena de `package.json`), con cada
propiedad crítica validada al revés — revertir `type: 'date'`, aflojar el criterio conservador a 1 valor,
o sacar el escapado hacen fallar asserts específicos (probado). `tests/exportContracts.test.js` sube a
1296 asserts con tres nuevos: los 3 `type: 'date'`, que ninguna clave declare dos tipos distintos, y que
`typeOfKey` devuelva `null` (no un default) para una clave que ningún contrato consume.
`tests/e2e/columnHints.spec.js` en Chromium real, 4 tests: la muestra aparece sin tocar nada y se rehace
al cambiar de columna, el ⊘ se la lleva, el panel del Paso 2 la muestra igual, y el aviso se lee en los
dos temas. **El `.xlsx` no cambia:** los 4 contratos con writer se escribieron celda por celda (valor,
fuente, relleno, bordes, `numFmt`, alineación, anchos, merges) con `type: 'date'` y con `'txt'` — salida
idéntica, y la comparación se validó cambiando un `type` que sí importa y viéndola diferir. Suite e2e
completa: los mismos 12 fallos que la baseline (los que necesitan CDN, D-048), verificado corriendo
`origin/main` en un worktree limpio.

**Límite conocido, escrito en la spec y en el módulo:** el aviso deja pasar lo que es indistinguible por
forma (un importe donde va otro importe; una fecha donde va un número, porque un serial de Excel *es* un
número). Eso lo ataja la muestra visible, no el aviso — y es la razón del orden. Y las columnas del
Paso 2 no se repiten en la pantalla de resultados porque la corrida no guarda ese mapeo (anotado en
`ROADMAP.md` como la decisión que falta).

---

## D-054 — Una sola barra superior de 54px con slots, y el body deja de scrollear

**Fecha:** 2026-08-13
**Contexto:** Segunda tarea del rediseño Fase 1 (`docs/rediseno/README.md` → "Orden sugerido", punto 2;
detalle por archivo en `CAMBIOS_TECNICOS.md` §3 y §5). Hasta acá la identidad y la navegación se
repartían en tres franjas apiladas que cada pantalla armaba por su cuenta: el `app-header` de 68px, el
bloque `page-actions` (volver + título + botones) que cada vista renderizaba dentro de su
`.page-content`, y la tira `wizard-steps` de 32px sólo en el wizard. Sumaban ~150px de alto en el Paso 2
y, como el que scrolleaba era el `body`, el botón "Siguiente" —que vivía en una barra sticky al pie de
la página— podía quedar fuera de vista o pisado. La pantalla de resultados resolvía lo mismo con un
tercer mecanismo, `setCompactHeader`, que achicaba el header global a 44px para hacerle lugar a su barra
de contexto.

**Decisión:**

1. **Una barra sola, siempre de la misma altura**, con huecos fijos: volver · Cliente · Período · pasos
   del wizard · hint · acción primaria · selector de tema. `#js-header-nav` se conserva como el slot de
   "volver" —los e2e y las vistas lo conocen por ese nombre—. `app-header--compact` se elimina: la barra
   ya no cambia de tamaño según la pantalla, así que nada tiene que acordarse de restaurarla.
2. **`setHeader({ back, context, steps, hint, primary })` define la barra ENTERA en cada llamada**: lo
   que no se pasa queda vacío. Las vistas la llaman al montar y no heredan restos de la pantalla
   anterior; el router además la vacía en cada cambio de ruta, así que una vista que tarde (o que falle)
   no deja el "volver" ni los pasos de la anterior colgados. **Sólo mueve DOM**: los handlers siguen
   siendo los de cada vista, que se pasan como `onClick`.
3. **El módulo vive en `js/ui/appHeader.js`, no en `js/main.js`**, aunque el handoff lo pedía ahí:
   `main.js` importa a todas las vistas, así que una vista importándolo de vuelta arma un ciclo, y un
   ciclo rompe la app en el navegador y en ningún otro lado (D-048, `tests/moduleCycles.test.js`).
   `main.js` lo re-exporta para que la API se pida desde un solo lugar.
4. **El `body` deja de scrollear** (regla 1 del rediseño): `.app-main` mide `calc(100vh - 54px)` y el
   contenido scrollea adentro. Es lo que garantiza que la barra y el botón de avance no se vayan de
   pantalla sin depender de un `sticky` por pantalla. Las filas 1 y 2 de esa grilla son para barras fijas
   de la pantalla (hoy, la de veredicto de resultados) y `.page-content` se ancla a la fila 3 aunque sea
   el único hijo: en una fila `auto` se estiraría con su contenido y el recorte se comería lo de abajo.
5. **La barra de resultados se parte en dos**: el volver y el "Cliente · Período" con su dot se van a los
   slots de arriba, y abajo queda la línea de veredicto con "Detalles del run". El semáforo lo sigue
   decidiendo quien llama (`computeSemaforoStatus`), la barra sólo lo pinta.

**Verificación:** las 5 pantallas recorridas en Chromium (home, Pasos 1/2/3 y resultados, más
agrupadores y checklist) en Sobrio y en Intenso: barra de 54px, `body` sin scroll, `.app-main` dentro del
viewport y la primaria a la vista en todas. Con el contenido más largo que la pantalla, scrollea la zona
y ni la barra ni "Siguiente" se mueven, y se llega al final del contenido. Suite e2e completa: los mismos
14 fallos que la baseline (los que necesitan CDN, D-048), verificado corriendo `main` con `git stash`.

**Lo que queda para las tareas siguientes del rediseño:** el selector de mes y el menú "Datos ▾" del home
(tarea 3), "← Anterior" al lado de la primaria en vez de en la barra al pie del wizard y el "Cancelar"
del Paso 3 (tareas 5 y 6), y el "⬇ Exportar" como primaria de resultados (tarea 7).


## D-055 — Paso 2: los archivos obligatorios abren la pantalla, y cada columna se pide con su nombre en criollo

**Fecha:** 2026-08-13
**Contexto:** Quinta tarea del rediseño Fase 1 (`docs/rediseno/README.md` → pantalla 4 y reglas 3 y 4;
`CAMBIOS_TECNICOS.md` §7, §8 y §9). El Paso 2 abría con el Catálogo de Conceptos —opcional, con default,
casi nunca se toca— en un `<details>` arriba de todo, y los archivos que la corrida sí necesita quedaban
abajo, cada uno con un `<h4>` propio. El panel "Columnas del Tabulado" pedía hasta 29 columnas con el
`label` de su ficha, que es el código del concepto: `'A_CTA_FUT_AUMEN — columna en Tabulado'`. El
analista que no lo tiene memorizado no puede decidir qué columna elegir sin ir a preguntar.

**Decisión:**

1. **Obligatorio arriba, opcional abajo.** Los casilleros de los archivos que la corrida necesita abren
   la pantalla en grilla de 2 columnas; el Catálogo de Conceptos y CC x Empleado bajan a un renglón
   dashed al final con su default dicho en palabras ("Usando el estándar (22 conceptos)", "Sin él, el
   centro de costo de cada empleado sale del asiento contable") y la carga detrás de un link.
   Excepción declarada: los dos formatos de Resumen de Agrupadores están marcados `optional` pero el
   gate exige uno de los dos (ver `canGoNext`), así que se quedan arriba —mandarlos a la zona de lo
   opcional diría que se pueden saltear— y ninguno lleva tag, porque ni "OBLIGATORIO" ni "OPCIONAL"
   serían ciertos. Lo aclara el checklist del panel: "Resumen (Largo o Tabulado)".
2. **Un casillero, cinco estados, el mismo tamaño** (`.dropzone`): vacío, arrastrando, procesando, aviso
   de sigla y cargado. Sin esto la pantalla saltaba en cada carga.
3. **La sigla en el nombre se chequea, y avisa sin trabar (D-036).** Cada ficha puede declarar `siglas`;
   si el nombre no trae ninguna, el casillero dice "No parece un X" y ofrece **Usarlo igual · Elegir
   otro**. Las dos salidas dejan al analista pudiendo seguir. `siglas` es **semilla, no identidad**
   (mismo criterio que `TAB_CODE_SEEDS`, D-035) y una ficha sin `siglas` no se chequea nunca: preferimos
   no avisar a avisar de más, porque un aviso que salta siempre se ignora a la tercera vez. El aviso
   viaja con el archivo (`siglaMismatch`) y se sigue viendo en el casillero cargado después de confirmar
   el mapeo — persistirlo en el run es la tarea 7 del rediseño.
4. **Nombre en criollo + código técnico + badge de origen + muestra, por campo** (regla 3). Los nombres
   viven en una **tabla** (`js/ui/fieldHelp.js`), no en una derivación: nada en el código sabe que
   `INDEM_ANT_DESP` es "Indemnización por antigüedad (despido)", y adivinarlo con reglas de texto daría
   nombres plausibles y equivocados. **Ninguna clave interna se renombra.** Cuatro claves quedan sin
   nombre criollo a propósito (`ASIG_PAS`, `REINT_GUARD`, `INCREMENTO_ST`, `GRA_VACNOG_SAC`): se
   muestran con su código, que es lo que se veía antes, hasta que Willy confirme qué nombran.
   `tests/fieldHelp.test.js` es el guard de que la tabla cubra las claves que el panel muestra y de que
   el código en mono sea el mismo que usa la auto-detección.
5. **La explicación de "qué pasa si esta columna falta" se genera de la necesidad del contrato**, no se
   escribe por campo: si se escribiera a mano podría decir algo distinto de lo que el gate hace de
   verdad. Cuando el campo está pendiente esa explicación baja a texto visible bajo el `<select>`; el
   resto del tiempo vive detrás del "?" (`helpPopover.js`, con su Escape y su click-afuera).
6. **El amarillo sólo para lo que hay que ir a resolver.** Una columna OPCIONAL vacía no se pinta ni
   lleva badge: el control corre igual. Marcarla como las que bloquean es el aviso que salta de más.
7. **El gate no cambia, cambia dónde se cuenta.** `canGoNext` sigue decidiendo. El hint de la barra pasa
   a ser compacto ("Falta: 1 archivo · 1 columna") y el detalle se lee en el checklist "Para ejecutar te
   falta" del panel lateral. Los dos salen de la MISMA lista (`step2Checklist`) para que no puedan decir
   cosas distintas.
8. **Los placeholders dicen qué hacer** (regla 5): "— Sin asignar —" / "— Seleccioná —" → "Elegí la
   columna del Tabulado…" (en la pantalla de carga, la columna del archivo que se está subiendo). El
   `value` sigue siendo `''`: para el gate y para el mapeo, "sin elegir" no cambió de significado.

**Verificación:** `tests/e2e/paso2Dropzone.spec.js` (9 casos) recorre el ciclo completo del casillero y
la grilla de campos en Chromium; el Paso 2 entero se recorrió a mano en el navegador (grilla de
casilleros, checklist del panel con "Falta: 4 archivos · 2 columnas" en la barra, renglones opcionales
abriéndose, columnas en claro y en oscuro). Suite e2e: los mismos 15 fallos que la baseline (los que
necesitan CDN, D-048), verificado corriendo `main` con `git stash`.

**Lo que queda:** el multi-archivo de Contabilidad Desglosada sigue con su pantalla propia sin
restylear (va con la tarea 8, que es la pantalla de Rendimiento vs Asiento), y los avisos de la corrida
todavía no viajan al run (tarea 7).

## D-056 — Paso 3: la corrida se muestra control por control, y termina en una runbar en vez de navegar sola

**Fecha:** 2026-08-13
**Contexto:** Sexta tarea del rediseño Fase 1 (`docs/rediseno/README.md` → pantalla 5;
`CAMBIOS_TECNICOS.md` §7, punto "Paso 3"). Hasta acá la ejecución mostraba una barra de progreso con un
checklist fijo de 3 renglones —"Leyendo N archivos Excel", "Cruzando N legajos", "Aplicando umbrales y
semáforos"— con anchos cableados (`EXEC_BAR_WIDTHS = ['6%','38%','70%','100%']`) y esperas de 220ms para
que se alcanzaran a ver. Esos renglones no eran los controles: con 4 controles seleccionados, el paso
"Cruzando legajos" abarcaba los 4 y no se sabía en cuál iba, ni cuál había terminado, ni cuánto tardó
cada uno. Al terminar, la pantalla navegaba sola a los resultados.

**Decisión:**

1. **Una tarjeta por control, con sus tres estados**: terminado (✓ verde, "N legajos cruzados ·
   terminado en 1,5 s" y una pill con el resultado), corriendo (spinner + borde celeste) y en cola
   (dashed, numerado). La unidad de la pantalla pasa a ser el control, que es la unidad en la que el
   analista piensa la corrida.
2. **La barra general mide controles terminados sobre el total, y nada más.** Es el único avance que el
   motor conoce: cada `run()` es sincrónico y adentro no reporta nada. Por eso **la tarjeta del control
   en curso no muestra porcentaje** —muestra una barra indeterminada—: un número que no sale del motor
   se lee igual que uno que sí, y el prototipo mostraba "62%" que ninguna función podría calcular.
   Mientras no terminó ninguno, la barra general también va indeterminada: quieta en 0% se lee como que
   no arrancó.
3. **Entre control y control se cede el hilo** (`setTimeout(0)`, no `requestAnimationFrame`: con la
   pestaña en segundo plano rAF no dispara y la corrida quedaría colgada). Sin eso el navegador no
   pinta el cambio de estado de las tarjetas y el clic en "Cancelar" no llegaría a procesarse hasta que
   terminara todo.
4. **"Cancelar" es la única acción mientras corre** (regla 2), y corta *entre* controles: al que ya está
   corriendo no se lo puede interrumpir a mitad de camino, y la barra lo dice ("Cancelando al terminar
   el control en curso…"). **Una corrida cancelada no guarda resultados**: el run ya creado se queda con
   sus archivos y una nota que dice que se canceló. Media corrida guardada como si fuera una corrida es
   la clase de número que después nadie revisa. También se saca el "← Anterior" del pie y las flechas
   ← →: el paso no puede cambiar abajo de un control que está corriendo.
5. **La corrida ya no navega sola: termina en la runbar** ("Corrida completa en 4,2 s" + el veredicto en
   una línea, con lo rojo primero y en color de error) con "Ver resultados →" como primaria y "↺
   Ejecutar de nuevo" al lado. Antes el `window.location.hash` se pisaba apenas terminaba el último
   control, así que cuánto tardó y qué salió en rojo pasaba de largo. Las tarjetas se reordenan
   errores-primero al terminar, con el mismo `EXEC_TIER_RANK` que ordena la cascada de resultados.
6. **El color de cada pill sale de `computeSemaforoStatus` sobre la unidad declarada**, no de
   `summary.status` (regla de CLAUDE.md): el mismo control tiene que salir del mismo color acá y en
   resultados.
7. **El panel lateral repite los archivos usados y los umbrales** con los que se está corriendo. Los
   umbrales salen de `thresholdsSectionHtml()`, la misma función que usa el panel del Paso 2, para que
   no puedan decir números distintos antes y durante la corrida.

**Lo que queda afuera:** la sección "N avisos" del panel (screenshot 15) necesita que los avisos de
archivo/columna viajen en el run — eso es la tarea 7 (agregado [ADITIVO] 2 de `CAMBIOS_TECNICOS.md`) y
todavía no existe el campo. Se prefirió no mostrar una sección vacía antes que inventar avisos.

## D-057 — Resultados: el veredicto vive en la barra única, y el Resumen es un hero con tarjetas

**Fecha:** 2026-08-14
**Contexto:** Séptima tarea del rediseño Fase 1 (`docs/rediseno/README.md` → pantalla 6 "Resultados —
Resumen", screenshots 10, 11 y 13; `CAMBIOS_TECNICOS.md` §10). La pantalla tenía dos franjas fijas
apiladas —la barra superior de 54px y su propia `.results-ctx-bar` de 46px con el veredicto y "Detalles
del run"— y abajo un hero de 380px de ancho con un medidor circular (`% de legajos OK`) más una fila por
control, y debajo otra vez las mismas fichas desplegables. El mismo control se nombraba tres veces en la
misma pantalla, y el número grande era un porcentaje que había que interpretar antes de saber si había
algo que revisar.

**Decisión:**

1. **La barra de contexto se funde con la barra única.** `mountResultsHeader()` (ex
   `renderResultsContextBar`) ya no renderiza un contenedor propio: cuelga el ● + "Cliente · Período" +
   el veredicto en una línea del slot de contexto, "Detalles del run" del de herramientas y el menú
   "⬇ Exportar ▾" del de la primaria. El veredicto se pinta con el color del tier (verde/ámbar/rojo) y
   el dot pulsa **sólo en verde**. Para que la primaria pueda ser un dropdown ya armado y no la
   descripción de un botón, `setHeader({ primary })` acepta también un `Node` — el mismo trato que ya
   tenía `context` para el selector de mes del inicio.
2. **Debajo queda una zona fija de solapas Resumen / Detalle** con, a la derecha, cuándo se ejecutó el
   run y en qué estado quedó. **El Detalle es exactamente el de hoy** (las fichas `.control-card`): su
   rediseño es otra tarea. Al llegar siempre abre en Resumen, incluso en rojo — "errores primero" es el
   orden de las tarjetas, no la solapa.
3. **El Resumen es un hero centrado + una tarjeta por control.** El medidor circular se fue: el número
   grande ahora es el título en palabras ("Sin diferencias" / "23 legajos con diferencia"), que nombra
   la unidad que el control verificó de verdad, con los KPIs abajo (30px/700 celeste, **en rojo los que
   hay que ir a mirar**: unidades con diferencia y Δ acumulada). Cada tarjeta lleva su dot, su meta en
   una línea y "Ver detalle →" / "Ver los 23 →", que cambia de solapa, abre la ficha de ese control y la
   trae a la vista. El control en rojo va primero y con borde de error.
4. **El porcentaje del hero se mide contra el control más grande, no contra la suma.** Brutos sobre 514
   legajos y GS Pers sobre 512 son los mismos empleados mirados dos veces, no 1026: con el denominador
   sumado, 23 diferencias daban 2,2% en el hero y 4,5% en la tarjeta del control, y el número chico es
   el que se lee como "no pasa nada". Es el mismo `unitsMax` que ya usaba la frase "514 legajos
   verificados en 2 controles".
5. **El color lo sigue decidiendo `computeSemaforoStatus`** (verde 0% · amarillo ≤2% · rojo >2%):
   `js/controls/semaforo.js` no se tocó, y la leyenda del umbral quedó al pie del hero para que el color
   se pueda explicar sin salir de la pantalla.
6. **La acción primaria es "⬇ Exportar ▾"**, con dos ítems y el recordatorio de privacidad al pie
   (CLAUDE.md §Privacidad). **Excel es el veredicto de la corrida —una fila por control—, no una hoja
   por control:** la hoja completa de cada control la arma cada control con su contrato de export
   (`js/exports/contracts.js`) y esa lógica vive adentro de `js/controls/**`, que esta tarea no toca.
   El detalle fila por fila se sigue exportando desde la tabla de cada control, en la solapa Detalle. El
   JSON sí lleva la corrida entera —con datos de empleados—, y por eso el aviso.
7. **`setCompactHeader` ya no existía**: se había ido con D-054 junto con `.app-header--compact`. Quedó
   sólo la nota en `base.css`, actualizada.

**Verificación:** `npm run test:unit` en verde (121 asserts). Los dos tests que fijaban el hero se
actualizaron al markup nuevo conservando cada regla, y se les sumó una sección que fija que **la tarjeta
de cada control nombra su propia unidad** aunque el hero mida otra. La pantalla se verificó en Chromium
en verde y en rojo, y en Sobrio / Intenso / Oscuro, sobre un fixture nuevo
(`tests/e2e/fixtures/resultsResumen.html`) con su spec (`tests/e2e/resultsResumen.spec.js`, 4 tests): no
hay dos franjas, el rojo va primero, el link cambia de solapa y el menú de export avisa lo que avisa. Los
e2e que levantan la app entera no corren en este entorno (los CDN de `index.html` están bloqueados,
D-048): quedan para CI.

---

## D-058 — Detalle: el TOTAL es el de lo que se está mirando, y los avisos viajan con la corrida

**Fecha:** 2026-08-14
**Contexto:** Octava tarea del rediseño Fase 1 (`docs/rediseno/README.md` → pantallas 7 "Resultados —
Detalle" y 8 "Detalles del run", screenshots 03, 17 y 19; `CAMBIOS_TECNICOS.md` §10 y aditivos 2, 3 y 4).
La solapa Detalle de cada control ya tenía todo lo que hace falta —filtro, buscador, paginación, export,
sticky de encabezado y de columnas— pero tres cosas mentían o se perdían:

- El filtro y el buscador **sólo escondían filas**: la fila de TOTAL seguía siendo la de todas. Con un
  legajo en pantalla abajo decía "TOTAL — 514 legajos" y un número que no cerraba con nada de lo visible.
- El encabezado de dos niveles tenía las dos filas en `top:0`: al scrollear, la de abajo tapaba a la de
  arriba. Y el tinte de cada grupo lo elegía cada control con un hex inline (celeste y lila en Brutos y
  GS Pers), o sea que el mismo concepto salía de distinto color según el control.
- Los dos avisos de "avisa, no traba" (D-036) **no quedaban en ningún lado**: el de la sigla del archivo
  se veía sólo al cargarlo, y el de columna se recalculaba en resultados pero nunca alcanzaba a las
  columnas del Paso 2, que no están en el mapeo que la corrida guarda (limitación anotada en ROADMAP).

**Decisión:**

1. **La fila de TOTAL muestra el total de la selección filtrada** (`initSelectionTotals` en
   `js/ui/tableTools.js`). Se recalcula leyendo la **tabla ya pintada**, no los datos del control: así
   vale para los 9 controles sin que ninguno pase nada nuevo. Sólo totaliza las columnas que la fila de
   TOTAL ya mostraba como número, y si alguna no se puede totalizar sale `—` en vez de un número
   inventado. La etiqueta lo dice: "TOTAL de la selección — 23 legajos". **La paginación no es un
   filtro:** con 50 de 514 filas a la vista el total sigue siendo el de las 514 (no cambió lo que se está
   mirando, cambió cuánto entra en pantalla).
2. **Los filtros cortos se ven como chips, pero el `<select>` sigue siendo el control.** `chipifySelect`
   deja el select en el DOM —visualmente oculto, no `hidden`— y le escribe `value` + `change`; los chips
   van `aria-hidden`. Así cada control lee su filtro exactamente como antes, el teclado y el lector de
   pantalla siguen teniendo **un** control (no dos que dicen lo mismo), y los e2e que ya seleccionaban
   por `selectOption` siguen pasando. Con más de 4 opciones no hay chips: 18 conceptos de NR en chips no
   son un filtro, son una pared.
3. **"Con diferencias" arranca activo — y se dice por qué.** El default ya lo decidía cada control (y se
   respeta: sigue siendo suyo); lo que faltaba era el cartel al lado ("Este filtro arrancó activo porque
   el control terminó con errores"), que desaparece al tocar otro chip. Sin eso, el analista cree que
   está viendo la tabla entera.
4. **El encabezado de dos niveles se pega escalonado y los grupos se tintan desde el sistema.**
   `enhanceGrid()` mide la 1ª fila (`--rb-thead-h1`, con `ResizeObserver` porque la ficha del control
   puede estar colapsada al montar), asigna el tinte alternado (celeste dim / navy dim) al grupo entero
   —encabezado, celdas y totales— y **borra el `background` inline** de esas celdas, que si no ganaría por
   especificidad. Ningún control cambió: el tinte dejó de ser una decisión de cada uno.
5. **Δ es un badge.** La diferencia sale como badge de error y el cero en discreto, y `null` —que **no es
   0**: falta un lado, no se pudo comparar— sale como badge warn ("sin comparar") en vez del `—` mudo de
   antes, que se leía igual que "dio cero". `diffCellHtml` acepta `absentLabel` para el control que sepa
   de qué lado falta ("ausente en Tab"); hoy ninguno lo pasa, y el texto genérico dice sólo lo que se sabe.
6. **Los avisos de la corrida se guardan con el run** (`warnings: string[]`, aditivo declarado sobre
   `js/db.js`). Se arman **al ejecutar** (`collectRunWarnings`, `js/ui/runWarnings.js`) con lo que el
   analista tenía en pantalla: es la única oportunidad de verlos completos, porque los de las columnas del
   Paso 2 no se pueden recalcular después. **Campo aditivo de verdad:** no se indexa (no hace falta subir
   la versión de Dexie), crear un run sin pasarlo sigue funcionando, y un run viejo —sin el campo— muestra
   la sección vacía. Se ven en "Detalles del run" y en el export (Excel y JSON). El cartel que ya se
   recalculaba en la pantalla de resultados **queda**: son dos caminos con el mismo criterio, y el
   recalculado sigue siendo el que no puede desincronizarse del archivo con el que se corrió.
7. **Sin avisos también se dice** ("Sin avisos en esta corrida"). Un bloque ausente no distingue "no hubo"
   de "no se miró" — el mismo criterio de D-036: que un dato no exista en un período es un resultado.
8. **`.ctrl-detail-grid__inner` pasa de `overflow:hidden` a `overflow:clip`.** Recorta igual mientras la
   ficha se abre, pero no crea un contenedor de scroll: con `hidden`, las solapas y la barra del Detalle
   se anclaban a esa caja (que nunca scrollea) y no se pegaban nunca.

**Lo que NO cambió:** los estados del run (⚡ rápida / 📝 borrador / ✅ definitivo) y su relación con el
checklist mensual; `js/controls/semaforo.js` y el color de cada control; `unitsTotal`/`unitsWithDiff`, que
se siguen contando en la unidad que declara `unit`; y ningún archivo de `js/controls/**` — todo el Detalle
nuevo sale de los módulos compartidos (`tableTools.js`, `resultBlocks.js`) y del CSS.

**Verificación:** `npm run test:unit` en verde (136 asserts; `tests/runWarnings.test.js` nuevo en la
cadena, incluido el barrido de ciclos de import). En Chromium real: `tests/e2e/detalleTabla.spec.js`
(fixture nuevo con el Detalle de Brutos) fija el total de la selección al buscar y al limpiar, los KPIs,
el filtro inicial con su cartel, los badges de Δ y de ausencia, y el encabezado de dos niveles con sus
tintes; `tests/e2e/resultsResumen.spec.js` suma los avisos en el popover, la sección vacía, y que la barra
del Detalle quede a la vista al scrollear la pantalla real (ficha del control incluida). Los e2e que
levantan la app entera no corren en este entorno (los CDN de `index.html` están bloqueados, D-048): quedan
para CI, y fallan igual sin estos cambios.

---

## D-059 — El tema se resuelve entero en tokens.css: nada de reglas por tema ni hex sueltos

**Fecha:** 2026-08-14
**Contexto:** Novena y última tarea del rediseño Fase 1 (`docs/rediseno/README.md` → "Orden sugerido",
punto 9: *"Pasada Intenso: verificar que todo responde al tema con solo variables"*), extendida a los
tres temas. Se recorrieron las 10 pantallas en Sobrio, Intenso y Oscuro en un navegador real (1366×768),
comparando Intenso contra los screenshots 04, 05, 06, 20 y 21 y midiendo el contraste de cada nodo de
texto visible contra su fondo efectivo. Ningún módulo de `js/` ramificaba por tema —eso estaba bien—,
pero sí había color decidido fuera de `css/tokens.css`, y ese color no seguía al tema.

**Decisión:** `css/tokens.css` es el único archivo donde un tema cambia algo. Las otras tres hojas y
todos los módulos de `js/` escriben `var(--token)` y nunca preguntan qué tema está activo.

1. **Los tokens del banner de privacidad y de los toasts se mudan a `tokens.css`.** Vivían en
   `components.css` con su propio juego de cuatro reglas por tema (`:root`, `@media (dark)`,
   `[data-theme="dark|oscuro"]`, `[data-theme="light|sobrio|intenso"]`): dos archivos decidiendo
   colores de tema, que es exactamente lo que hace que un componente quede fuera del sistema.
2. **Lo que se apoya en la barra tiene tokens de barra.** Los tonos `--ok-tx` / `--warn-tx` /
   `--error-tx` están calculados para superficies claras; sobre la barra ink de Intenso el veredicto de
   resultados quedaba en 2,9:1 (el screenshot 21 lo muestra en naranja claro). Se suman
   `--header-ok-fg` / `--header-warn-fg` / `--header-error-fg`, hermanos del `--header-hint-fg` que ya
   existía por la misma razón, y en Intenso toman los tonos del tema Oscuro.
3. **Los paneles flotantes de la barra vuelven a los valores de página.** El popover de "Detalles del
   run", los menús "Datos ▾"/"⬇ Exportar ▾" y el selector de tema cuelgan del DOM de la barra pero se
   dibujan sobre una superficie de página, y la regla `.app-header .btn--ghost { color:
   var(--header-fg-muted) }` de `base.css` los alcanzaba igual: en Intenso, **"📌 Marcar como
   definitivo" quedaba en #C7D5E4 sobre blanco — 1,5:1, invisible.** Se arregla redefiniendo los tokens
   de barra dentro del panel, no tocando la regla del componente ni agregando una excepción por tema.
4. **`--on-celeste`: el texto sobre un fondo celeste sólido lo decide el tema.** En Oscuro el celeste
   sube a `#1FBEE0` y el blanco encima cae a 2,2:1 (el contador del chip de filtro, con su
   `rgba(255,255,255,.75)` cableado, a 1,8:1). El token es blanco en los temas claros y un ink oscuro en
   Oscuro; el chip activo, el checkbox marcado, la burbuja del paso activo, el segmented y la matriz de
   Variaciones lo usan sin preguntar nada.
5. **El resto de los literales pasa a token:** anillo de foco (`--focus-ring`, que en Oscuro seguía
   siendo el celeste del tema claro), velo del modal (`--overlay-bg`, más opaco en Oscuro), pulso del
   semáforo (`--ok-pulse`), fondo del ícono de casillero cargado (`--ok-soft-bg`) y las muestras del
   selector de tema (`--swatch-*`, los únicos colores que a propósito **no** siguen al tema activo:
   cada una es la miniatura de un tema y tiene que verse igual desde los tres).
6. **El serif se pide por `--font-display`, nunca por `--serif`.** El KPI de las tarjetas de resultados
   estaba cableado a `--serif` y salía en DM Serif Display también en Sobrio y en Oscuro, donde el resto
   de los números va en la sans operativa. `--serif` sólo se referencia desde `tokens.css`.
7. **Se borran los ocho `--color-group-*`:** estaban declarados sólo en el bloque oscuro (o sea, sin
   valor en el estado por default del navegador, el bug que fija `tests/e2e/tokenDefaults.spec.js`) y no
   los usaba nadie.

**Escrito como assert:** `tests/themeSourceOfTruth.test.js` falla si una hoja que no sea `tokens.css`
declara una regla por tema, mira `prefers-color-scheme`, tiene un color literal o pide `var(--serif)`;
si un token de `tokens.css` no tiene su valor claro en `:root`; si un módulo de `js/` ramifica por tema;
o si aparece un hex cableado en `js/`. Excepción declarada y única: `js/controls/variaciones.js` arma un
documento HTML standalone para imprimir a PDF —el entregable que se le manda al cliente— que se abre en
una ventana propia, sin las hojas de la app y sin tema. En el navegador, `themePicker.spec.js` cubre que
los tokens resuelvan en los tres temas y que el texto sobre el celeste se dé vuelta en Oscuro, y
`resultsResumen.spec.js` cubre los dos casos de la barra ink de Intenso.

**Lo que NO se tocó, y por qué:** el celeste H&A `#00ACD4` con texto blanco da 2,7:1 y el primario
atenuado (`--primary-disabled`) 1,5:1. Los dos son idénticos en los tres temas y son lo que muestran los
screenshots de referencia: son decisiones de marca y de la regla 2 del rediseño ("la primaria no
desaparece, se atenúa"), no una deriva de tema. Tampoco se tocó `h1..h6 { color: var(--color-primary) }`
de `base.css`, que pinta los títulos de página en celeste donde los screenshots 18 y 20 los muestran en
ink: es igual en los tres temas y cambiarlo mueve todas las pantallas, así que es su propia tarea.

---

## D-060 — Una planilla más ancha que la pantalla: el ancho es del Detalle, y el total nunca se derrama

**Fecha:** 2026-08-14
**Contexto:** Willy mandó una captura de la solapa Planilla → DATOS de Acumuladores Ganancias: en la fila
de TOTAL se leía `0,0036.857.323,85` —dos importes distintos pegados, que se leen como un número que no
existe— y las últimas columnas de la derecha no se veían. Es la planilla más ancha de la app (13 columnas
sobre 308 legajos), pero el problema no es de ese control: son los mismos `enhanceGrid()` /
`wireTableTools()` en **19 lugares de 12 controles**, así que se arregla una vez y para todos.

Medido en un navegador real antes de tocar nada: la tabla pide **1699px** y el recuadro donde vive tiene
**1096px**. O sea ~580px de columnas —casi 5 de las 13— fuera de la vista, sin nada que lo avise: la
barra de scroll horizontal del sistema mide 2px y es transparente hasta que le pasás el mouse.

**Decisión — tres reglas, más una salida:**

1. **El Detalle usa el ancho de la ventana; el Resumen mantiene el tope de 1280px.**
   `.page-content--wide` (`css/base.css`) se aplica a la solapa Detalle de `controlsResults.js` y a la
   pantalla de resultados del wizard, que es sólo detalle. La app estaba topeada a `--max-width: 1280px`
   en todas las pantallas: en un monitor de 1920 tiraba 640px justo donde más falta hacen. El Resumen
   **no** se toca — es texto y tarjetas, y una línea de texto de 1800px no se lee.

2. **Ningún importe se dibuja en una caja más angosta que él.** Dos partes:
   - `white-space: nowrap` en las celdas de `.rb-grid`: la planilla ya scrollea, que sea más ancha es
     barato; que un número se lea mal, no.
   - **El ancho que necesita la fila de TOTAL se reserva** (`reserveTotalsWidth` en `resultBlocks.js`).
     Un total suma cientos de legajos, así que tiene dos o tres dígitos más que cualquier importe de la
     tabla (`36.857.323,85` por legajo → `28.777.461.315,60` de total). Cuando la planilla no entra a lo
     ancho, el navegador reparte mirando el encabezado y las filas de datos, le da a la columna lo que
     necesita **un** legajo, y el total —alineado a la derecha— se derrama **hacia la izquierda** sobre la
     columna de al lado. Ese derrame es el `0,0036.857.323,85` de la captura, y no lo delata ningún
     `scrollWidth`: el desborde a la izquierda no cuenta como overflow.
     No se puede pedir en CSS: `min-width: max-content` en una celda de tabla lo ignora el navegador
     (verificado), y un `min-width` fijo en px sería un número inventado. Así que se mide el texto que la
     fila de TOTAL ya tiene puesto —una medición por columna, una sola vez— y se reserva como piso.
     **El piso se escribe en la celda del ENCABEZADO**, no en la del pie: con la planilla apretada el
     navegador **no mira** las celdas del `<tfoot>` para repartir el ancho (un `min-width` en el pie no
     mueve nada — verificado), y el encabezado además es la fila que ningún control reconstruye al
     ordenar o filtrar. No hace falta recalcular al filtrar: el total de la selección es más corto que el
     general, así que el piso sigue alcanzando.

3. **Se avisa que la planilla sigue para el costado**, sin JS: sombra en los bordes que se apaga sola al
   llegar a la punta (cuatro fondos — las "tapas" viajan con el contenido, las sombras quedan fijas al
   recuadro) y barra de scroll declarada a 10px en vez de la overlay de 2px del sistema. El color sale
   del token nuevo `--scroll-shadow`, que en oscuro no puede ser el mismo negro translúcido.

   **Salida para las más anchas:** botón **"Ampliar"** (`enhanceWidthEscape`), que lleva la planilla a
   toda la pantalla y se cierra con el botón o con Escape. No es un modal: es la misma tabla, con su
   filtro y su orden intactos, así que al cerrar el analista vuelve exactamente a donde estaba. Aparece
   **sólo si de verdad falta ancho** — ofrecer una solución a un problema que el analista no tiene es
   ruido — y se re-evalúa con un `ResizeObserver`, porque la tabla puede montarse dentro de una ficha
   colapsada (ancho 0) o cambiar de ancho al abrirse otra solapa.

**El bug de la columna fija de la fila de TOTAL.** El sticky de las dos primeras columnas se declara por
posición (`:first-child` / `:nth-child(2)`) para sobrevivir a los controles que reconstruyen el `<tbody>`
al ordenar. En la fila de TOTAL eso miente: el rótulo ocupa las dos columnas fijas con `colspan="2"`, así
que `:nth-child(2)` no es la 2ª columna, **es el primer importe** — y quedaba clavado a 74px del borde,
montado encima de los importes que pasaban por debajo al scrollear. Se corrige por atributo
(`[colspan]:not([colspan="1"]):first-child + *` recibe `left: auto`), no en JS, para que siga valiendo
cuando `initSelectionTotals` reescriba la fila al filtrar. El rótulo sí se sigue fijando, pero midiendo
lo que ocupan las dos columnas juntas.

**De paso:** la fila de TOTAL de las planillas de Acumuladores decía `TOTAL` sin la unidad, y al filtrar
salía "TOTAL de la selección — **1 fila**" en vez de "1 legajo" (`selectionLabelHtml` saca la unidad del
rótulo original). Ahora dice `TOTAL — N legajos`, como los otros 8 controles.

**Escrito como assert:** `tests/e2e/planillaAncha.spec.js` sobre un fixture de 13 columnas y 308 legajos
—la única forma de verificar esto es en un navegador real, porque las tres reglas son de layout: cuánto
ancho da el navegador a cada columna, qué celda queda fija al scrollear, y si el contenido entra—. Cubre
que cada columna reserve el ancho de su total y que ningún total se derrame, que el botón "Ampliar"
aparezca sólo cuando falta ancho y vuelva con Escape, que el primer importe del pie **no** quede clavado,
y que el rótulo sí quede fijo y nombre la unidad al filtrar. Los tres primeros fallan si se saca el
arreglo (verificado).

**Lo que NO se hizo:** un modal de pantalla completa como default (opción descartada con Willy: te saca
del listado de controles y para comparar dos controles hay que abrir y cerrar), y elegir qué columnas
mirar. Con el ancho de la ventana entran casi todas las planillas; si alguna sigue molestando, ahí se
evalúa el selector de columnas.

## D-061 — Alta y Baja del reporte de variaciones salen de las fechas, no de que el legajo aparezca en un archivo

**Fecha:** 2026-08-14
**Contexto:** el control de Variación entre quincenas de POP (`specs/control-variacion-quincenas-pop.md`)
marca, por legajo, si hubo un alta o una baja entre las dos quincenas comparadas. El prototipo que llegó
con la ficha de traspaso lo resolvía **por presencia**: si el legajo está en el Tabulado de la quincena
actual y no en el de la anterior es un alta, y al revés una baja. La ficha lo declaraba como ASUMIDO y
pedía confirmarlo.

Verificado contra los archivos reales de julio 2026: hay un legajo que liquidó **sólo en la 1ª
quincena** y que **no tiene fecha de egreso** en ninguno de los dos Tabulados. Por presencia sale
`Baja = S`; el reporte real de Axton no lo marca ni alta ni baja (pone `-`). No se fue: no liquidó horas
en la 2ª quincena. O sea que el criterio por presencia le avisa a HR del cliente de una baja que no
existió — y el archivo lo recibe HR, no el analista, así que el error sale del estudio.

**Decisión (Willy, 2026-08-14):** Alta y Baja salen de las **fechas** del Tabulado. Alta = la fecha de
`Ingreso` cae dentro de la quincena actual; Baja = la de `Egreso` cae dentro de la quincena actual. La 1ª
quincena es del 1 al 15 y la 2ª del 16 al último día del mes, y el mes y la quincena salen de la columna
`liquidacion` del propio archivo.

Con eso, los legajos que liquidaron en una sola de las dos quincenas **se listan aparte** —"liquidó sólo
en la quincena anterior"— sin llamarlos ni alta ni baja. Es la información que el analista necesita para
ir a mirar, sin afirmar una baja que el archivo no dice.

**Las tres respuestas, y por qué la celda vacía no significa lo mismo en las dos columnas:**

| | Celda vacía | Columna ausente del archivo |
|---|---|---|
| **Alta** (`Ingreso`) | `—` — todo empleado tiene fecha de ingreso, así que una vacía es un dato que falta | `—` + aviso |
| **Baja** (`Egreso`) | `N` — en Axton un empleado activo no tiene fecha de egreso: vacío es "no se fue" | `—` + aviso |

Esa asimetría es lo que obligó a que el parser del Tabulado de Axton **omita la clave** de una columna
que el archivo no trae, en vez de emitirla vacía: con una clave vacía siempre, "no sé si hubo bajas" y
"no hubo bajas" se leen igual, y una de las dos miente. Es el mismo `null ≠ 0` de CLAUDE.md aplicado a
una marca S/N en vez de a un importe.

**Sin período legible no se calculan:** si no se pudo leer la quincena del Tabulado actual, las dos
columnas salen `—` con su aviso, en vez de evaluarse contra un mes inventado.

**Efecto medido:** contra el reporte real de Axton de la 2ª quincena de julio 2026, el criterio por
fechas baja de 2 campos con diferencia a 1 en ese legajo (el `Alta = N` ahora coincide con Axton; queda
la `Baja`, donde Axton pone `-` porque no evalúa a quien no liquidó en la quincena). El total de legajos
con alguna diferencia contra Axton sigue siendo 9 de 203.

**Lo que NO se hizo:** copiar el `-` de Axton para el legajo que no liquidó en la quincena actual. Sería
inventar una regla a partir de un solo caso observado para que el control coincida con el archivo que
está controlando, que es exactamente al revés de para qué existe el control. Queda como el ASUMIDO
abierto del §8 de la spec, junto con el criterio de exclusión de legajos de Axton.

**Escrito como assert:** `tests/popVariacionesControl.test.js` — el legajo que liquidó sólo en la
quincena anterior y sin fecha de egreso no es baja; el egreso y el ingreso dentro de la quincena sí
marcan; un ingreso de la 1ª quincena no es alta de la 2ª; y sin la columna de egreso la marca sale `—`.

---

## D-062 — La familia contable se posterga: el foco pasa a novedades

**Fecha:** 2026-08-17. **Decisión de:** Willy.

**Qué se decidió.** Los dos controles contables construidos —`finadiet_asiento` (I3) y
`rend_vs_asiento` (I4)— salen del lote de verificación y bajan de prioridad. El foco de
construcción y verificación pasa a la familia de **novedades y trazabilidad**.

**Por qué.** El asiento contable es muy customizado por cliente: el plan de cuentas, los centros de
costo y el formato del reporte de origen cambian caso por caso, y el propio proveedor está dando de
baja el reporte contable vigente de FINADIET. Generalizar un control así cuesta mucho y sirve para
pocos clientes. La familia de novedades es la que se repite igual en toda la cartera.

**Qué NO cambia.** Ninguno de los dos controles se borra ni se marca como roto. Siguen construidos y
disponibles para el cliente que los tiene configurado. Lo que se posterga es **verificarlos y
generalizarlos**.

**Consecuencia técnica no obvia.** Queda sin resolver la promoción de scope de los dos: `finadiet_asiento`
sigue `scope: 'cliente'` de FINADIET y `rend_vs_asiento` sigue `scope: 'cliente'` de MARVAL. La nota del
registry sobre promover a `sistema: meta4` cuando aparezca un 2º cliente sigue válida, sólo que ya no es
un pendiente activo.

**El archivo de entrada de I3 no está definido, y eso es lo primero al retomar.** El archivo de cierre que
sí existe en SharePoint (`Finadiet Ctrol Fin MM-AAAA.xlsx`, hoja `Conta_desgl.`) **no tiene el layout que
`finadietAsientoParser.js` pide**: trae una sola columna de cuenta (`CUENTA_CONTAB`) con marcador
`DEBE_HABER` por fila, no dos códigos, y **no trae columna de Centro de Costo**, que el parser declara
obligatoria. Mapear a ojo contra ese archivo produce exactamente el "número mal pero coherente" que nadie
detecta.

**Pista que quedó registrada y conviene no perder.** Esa misma hoja `Conta_desgl.` tiene el **mismo
layout** que el `conta_file` de MARVAL (`ID_EMPLEADO`, `FEC_PAGO`, `ID_CONCEPTO`, `NOMBRE_LARGO`,
`CUENTA_CONTAB`, `DEBE_HABER`, `DEBE`, `HABER`). Si se confirma, I3 e I4 podrían compartir parser en vez
de tener dos. Evaluarlo cuando se retome, no antes.

**Dónde vive el detalle.** Updates de los ítems **I3** e **I4** del tablero *Catálogo de Controles de
Payroll* (board `18426712423`, workspace Operaciones).

---

## D-063 — SAC teórico de Epiroc: la planilla manual no reconcilia, y hay tres definiciones antes de tocar código

**Fecha:** 2026-08-17. **Estado:** abierto — las tres preguntas las contesta Willy, ninguna se resuelve
programando.

**Contexto.** Epiroc reemplaza a POP como cliente de prueba de Acumuladores Ganancias: es el único Axton
con serie mensual completa (04 a 07/2026), mientras que de POP sólo hay extractos de un legajo. La
verificación es contra la columna **AG** (rotulada `IG_CMASIS_REMU`, comentada "SAC TEORICO") de
`EPIR Control IG Nuevo MM-2026.xlsx`, tab `IMPGAN`. Reconstruido el cálculo desde el crudo de 05/2026,
esa columna **no reconcilia** con `calcDoceava` (`js/controls/acumuladoresGanancias.js:496`).

**Las tres definiciones abiertas:**

1. **¿`1101` (No Remunerativo gravado por IIGG) entra en la doceava?** El repo lo suma. La planilla
   manual de Epiroc no.
2. **¿`1137` (Excluye del SAC teorico) se resta?** El repo lo resta. La planilla manual no. En un legajo
   con `1137` acumulado del orden de $1,1M la diferencia en el SAC teórico es de unos $92.000. El
   acumulador se llama literalmente "Excluye del SAC teorico" y el repo hace lo que el nombre dice, así
   que la sospecha inicial es sobre la planilla — pero es sospecha, no conclusión, y **no hay que
   "corregir" la fórmula al rótulo antes de confirmarlo**.
3. **¿`1103` (Bruto para Ganancias Prorrateado) entra en el juego de acumuladores, y en qué columna del
   entregable?** No está en los 10 códigos de `ACUMULADORES` — la spec se armó sobre el crudo de POP, que
   no lo trae. El crudo de Epiroc sí, y la planilla manual lo usa: es uno de los componentes de su
   `TOT_CON_IMP`. Con el default actual se ignora en silencio. El override por cliente de D-026 no
   alcanza: hay que decidir si va en el juego base.

**Ante la diferencia, no se ajusta el código a la planilla.** El intento de verificación arrancó tratando
el armado manual como fuente de verdad y salió al revés: el defecto estaba en la planilla. Primero se
confirma el criterio con quien lo define, después se decide qué lado se corrige. Es lo que originó el
método de D-064.

**Corolario para D-026 y para la referencia de la skill `relevamiento-controles`:** **"en Axton el
`repacumuladores` es igual para todos" vale para los encabezados, no para el juego de acumuladores
presentes.** El caso de `1103` es la prueba: mismo layout, distinto juego de códigos.

**Dónde vive el detalle.** Update del ítem **F3** del tablero *Catálogo de Controles de Payroll*
(board `18426712423`, workspace Operaciones).

---

## D-064 — Un control se verifica contra un armado manual de a un caso, no de a un veredicto agregado

**Fecha:** 2026-08-17. **Instrucción de:** Willy. **Aplica a:** todo control que se verifique contra un
armado manual (planilla del analista, mes ya cerrado, reporte del sistema del cliente).

**Qué se decidió.** No se trae un veredicto agregado. Se analiza **un** caso, se pasa completo, y se
espera la confirmación de Willy antes de generalizar al resto de la nómina. La forma exacta que tiene que
tener el caso —las cuatro partes y su orden— está en `CLAUDE.md` § "Cómo trabajar con Willy", que es lo
que se lee antes de verificar; acá queda el por qué.

**Por qué.** Un conteo agregado ("15 de 20 legajos coinciden") no permite decidir nada: no dice qué lado
está mal ni por qué. El caso individual sí, y además Willy lo audita en su propio archivo en dos minutos.
Es la misma lógica del "número mal pero coherente" de `CLAUDE.md`: un porcentaje de coincidencia alto es
justamente lo que hace pasar desapercibido un criterio equivocado.

**Caso que originó la regla.** El SAC teórico de Epiroc (D-063): la verificación arrancó tratando el
armado manual como fuente de verdad y el defecto estaba en la planilla. De ahí el corolario que ahora es
regla: **ante una diferencia contra un armado manual, primero se confirma el criterio con quien lo
define, después se decide qué lado se corrige. Nunca ajustar el código hasta que dé lo mismo que la
planilla.**

---

## D-065 — Pieza T (Lector de Tabulado): tres formatos en alcance, el lector no convierte unidades, y una cantidad ausente nunca se completa por inferencia

**Fecha:** 2026-08-18. **Instrucción de:** Willy, entrevista de captura registrada en el ítem "T — Lector
de tabulado" del tablero monday *Catálogo de Controles de Payroll* (board `18426712423`).

**Contexto.** Antes de construir el detector de formato (`js/parsers/tabFormatDetector.js`), había que
cerrar tres preguntas de alcance y de criterio que no se resuelven programando.

**1. Qué formatos entran y cuál queda afuera.** Entran los tres que hoy manda la cartera: Meta4
horizontal (hoja `tabulado_h` — Finadiet, POF), Axton completo con pares Cant/Imp (hoja
`Liquidaciones.AAAAMMDD.HHMMSS.n` — Epiroc, POP) y Axton reducido a sólo importes (misma hoja, subencabezado
sólo `Imp`, preámbulo `EA: …`, `TOTAL GENERAL` duplicado — SIASA; se acepta aunque venga posiblemente
retocado a mano antes de enviarse). **Queda afuera el Tabulado Vertical de Toyota/TASA — no por
incompatibilidad, sino porque todavía no se relevó.** El formato se decide siempre por la firma del
archivo, nunca por el cliente: un cliente puede migrar de sistema de un período a otro (POF exportaba la
familia `EA:` en 2025 — lo que documentan como "OPmobility" los comentarios de `tabuladoControl.js` y
`tabuladoHtml.js` — y hoy manda `tabulado_h`).

**2. El lector no convierte unidades (opción 1 de las presentadas).** Entrega las cantidades tal como
vienen en el archivo, con su código de concepto. **Se descartó que el lector normalice unidades por su
cuenta** (horas jornalizadas → días mensualizados o viceversa). La conversión, cuando hace falta, queda del
lado del control que consume esos datos, porque ahí es donde se sabe qué convenio rige al empleado (tabla
de parámetros D7). Si un cruce mezcla unidades sin convertir, avisa en vez de calcular con ellas mezcladas.
Corrige lo que documentaba la v1.0 del catálogo maestro (`normaliza unidades`, en
`.claude/skills/relevamiento-controles/references/catalogo-controles.md`), que quedó describiendo un plan
anterior a esta decisión.

**3. Una cantidad ausente (variante Axton sólo-Imp) nunca se completa por inferencia.** El lector avisa y
pide re-subir el export con cantidades. Si el analista sigue sin conseguirlas, la cantidad queda "no
visible" y el control que la necesitaba sale **INCIERTO**, no aprobado — nunca se infiere a partir del
importe o de una tarifa. Es la misma regla del "default silencioso es un bug" de `CLAUDE.md`: un número
inferido y coherente es peor que un hueco declarado, porque nadie lo vuelve a cuestionar.

**Verificado contra 6 archivos reales de 4 clientes (07/2026, no entran al repo):** el no-liquidado viene
con `0` explícito en Meta4 (no distinguible de "liquidado en cero") y con celda vacía en Axton (sí
distinguible); fila por liquidación en los dos sistemas; el CBU puede venir tipado como float; los códigos
de concepto no vienen ordenados; en SIASA conviven `999` y `1000`, ambos rotulados "Sueldo Basico" — de ahí
que los conceptos se matcheen siempre por código, nunca por nombre.

**Dónde vive el detalle.** `specs/lector-tabulado-formatos.md`.

---

## D-066 — Contabilidad Desglosada de COTY: por nombre de encabezado, sin excepciones sembradas, y la desglosada no es un entregable de Finanzas

**Fecha:** 2026-08-19 · **Contexto:** entrada al repo del control `conta_desglosada`, prototipado por el
equipo en Claude Chat y traído con su ficha de traspaso (`docs/traspaso-controles-equipo.md`).

**1. Las columnas del reporte se resuelven por nombre de encabezado, no por posición.** El prototipo leía
el "Totales de Concepto" por índice fijo (Legajo=0, Importe=25, Cuenta Debe=31, Cuenta Haber=32) y ya
había tenido que parchear la fecha de ingreso, que en un export cae en la columna 14 y en otro en la 15:
la resolvía **votando** entre cuatro columnas candidatas cuál tiene forma de fecha. El parser del repo
lee los encabezados —que el archivo trae siempre, en dos filas que se aplanan— y no necesita ninguna
ventana de candidatas. Además **valida que el encabezado aplanado mida lo mismo que las filas de datos**:
sin esa validación, una columna corrida cruza las cuentas contables (que están al final del reporte) y el
archivo cierra igual, que es exactamente la clase de error que nadie detecta. Mismo criterio que
`tabAxtonParser.js` ("nada se resuelve por posición").

**2. Las dos excepciones cableadas del prototipo NO se sembraron.** La ficha las traía marcadas como
supuestas, del instructivo y sin verificar: (`sac`, centro 60) → `710100143` y (`sindicato fuva a pagar`,
cualquier centro) → `215100120`. Contra el archivo real de 05/2026 **ninguna se dispara**: el SAC de COTY
liquida en los centros 656, 70 y 104 y el propio reporte de cuentas del cliente resuelve los tres, y
"Sindicato FUVA a pagar" no aparece ni en el Tabulado ni en el reporte de cuentas. Sembrarlas sería
inventar un código por analogía (D-039), con el agravante de que un código de cuenta equivocado produce un
asiento que cierra. La tabla de excepciones nace **vacía** y se edita en el Paso 2; lo que no se resuelve
sale listado como "sin código" en resultados, que es lo que hace que alguien lo resuelva.

**3. El importe vacío no se completa con 0 en silencio.** El prototipo trataba un importe no parseable
como `0` y su propia ficha lo marcaba como aviso ("si una fila tiene cuenta pero el importe vacío, cuenta
como cero y no avisa"). Acá la línea se emite con el importe vacío —la celda del `.xlsx` queda en blanco,
igual que antes— pero **se cuenta y se informa** en la pantalla de resultados. En el período verificado no
hay ninguna; la diferencia es qué pasa el día que haya.

**4. La desglosada es papel de trabajo del analista; el asiento es el entregable de Finanzas.** El asiento
va `audience: 'finanzas'` y no lleva legajo ni nada del empleado (un asiento se lee por cuenta contable);
la desglosada va `audience: 'payroll'` porque lleva legajo y fecha de ingreso, que es información de HR
(D-020). Con el asiento se agregaron a `FINANZAS_ALLOWED_KEYS` el centro de costo —imputación contable, no
atributo del empleado, y el asiento se lee agrupado por él— y las dos columnas de neto. **Queda por
confirmar con Willy** si la desglosada sale del estudio: si se le manda a Contaduría del cliente, la fecha
de ingreso tiene que salir.

**5. El neto a pagar se consolida con la clave de legajo del cliente.** Es el único punto del control donde
la unidad es el empleado y no la línea contable, y por eso va con `groupRowsByLegajo` y
`makeLegajoKey(mapping.legajoKeyMode)` (D-038/D-042): un cliente que rellena legajos con ceros («007» y
«7») emitiría dos líneas de neto para el mismo empleado y el asiento seguiría cerrando, mal. Los montos
siempre se suman; el centro de costo y la fecha de ingreso de esa línea se toman de la primera liquidación
del legajo, y si un legajo neteara en dos centros distintos el control lo avisa.

**Verificado contra los dos archivos reales de COTY del período 05/2026** (no entran al repo): reproduce
exactas las cinco anclas del prototipo — balance bruto 1.441.239.270,46, neteado 1.359.204.242,38, 273
filas de asiento, 12 cuentas patrimoniales y 0 líneas sin código.

**Dónde vive el detalle.** `specs/conta-desglosada-asiento.md`.

---

## D-067 — Control de Netos: se reconstruye el recibo teórico, y el armado manual se corrige en dos puntos

**Fecha:** 2026-08-19. **Instrucción de:** Willy, sobre la liquidación real de IFSA 05/2026 y la
planilla "Formula sueldos mayo 2026" con la que Meli calcula los brutos.

**Contexto.** El brief original (`specs/spec-control-netos.md` §3) planteaba comparar el neto liquidado
contra un **neto acordado pegado a mano**, y descontar de la diferencia una lista fija de conceptos
"perdonados" (feriados, vacaciones, adicionales). Al bajarlo a código, esa lista resultó no ser
necesaria y el neto acordado resultó no ser el número que la planilla usa.

**1. El neto contra el que se compara es un recibo teórico, no el neto pactado.** La columna que Meli
usa como objetivo del mes (`NETO ACORDADO final`) es la columna **W** de su planilla: el neto que
resulta de la estructura salarial vigente —básico de escala + AFA, antigüedad, presentismo, el acuerdo
no remunerativo y las retenciones—, no el neto que se pactó con el empleado. Para el legajo del acuerdo de categoría el
pactado es 1.740.000 y la comparación va contra 1.795.943,68. El control lo **calcula**, no lo pide:
todo lo que necesita está en el Tabulado, y `sueldo + AFA` es invariante entre meses porque el AFA
absorbe exactamente lo que sube el básico por paritaria (verificado: 1.135.835 + 156.344,95 en mayo
equivale a 1.117.925 + 174.254,95 de abril). Así el analista sube el Tabulado y la escala, y nada más.

**2. No hay lista de conceptos "perdonados".** Willy (2026-08-19): *"cualquiera puede explicar la
diferencia, si encontrás una diferencia con alguno tenés que marcarla"*. El control no decide de
antemano qué concepto justifica qué: convierte a neto **lo que efectivamente se liquidó por encima del
recibo teórico** y marca lo que sobra. Eso además elimina el coeficiente 1,0833 del armado manual (el
presentismo estimado de cada concepto extra): el presentismo real ya viene liquidado en su propio
concepto, así que se toma el número en vez de estimarlo.

**3. El armado manual no cerraba en 5 de 22 legajos, y las dos causas se corrigieron del lado del
modelo, no de la planilla** (aplicando D-064: primero se confirmó el criterio, después se decidió qué
lado se corregía).

- **El 2% extra del afiliado (4 legajos).** Al empleado con `678-AFILIADO_PORC = 2` se le retiene dos
  veces el 2% sobre la misma base: `8522-C_SINDIC_VOL` (que el modelo ya contemplaba dentro del 2,5%
  gremial) y `8520-RET_VOL` (que no). El residuo de esos 4 legajos era exactamente ese importe, con
  signo. Willy confirmó que **el control tiene que reconocerlo**: es un descuento fijo de ese empleado,
  no un error, así que entra en el recibo teórico y no en la lista de lo que se devuelve al neto.
- **El tope de la base imponible (1 legajo).** Los cuatro aportes del 17% (jubilación, ley 19.032, obra
  social, ANSSAL) se calculan hasta un tope; sindicato y FAECYS no lo tienen — verificado dividiendo
  cada aporte por su alícuota. Al legajo que superó el tope el plus vacacional lo llevó por encima: 71.879,63
  quedaron sin aportar, y 71.879,63 × 17% = **12.219,54** contra el residuo de 12.219,53 de la planilla.
  Willy pidió que el tope **se muestre siempre** y que el analista pueda cambiarlo y volver a ejecutar,
  así que es configuración editable del Paso 2 y no una constante. El control además detecta del propio
  archivo qué tope aplicó la liquidación y avisa si no coincide con el declarado.

**4. Qué se suma de vuelta al neto.** Anticipo (`8500`), ganancias (`5010`), retención alimentaria
(`8530`), retención judicial (`8540`), descuento de préstamo (`8820`) e impuesto adicional de obra
social (`6031`). Los descuentos **sindicales no**: forman parte del neto acordado. Confirmado por Willy
el 2026-08-19.

**5. El aporte de obra social sobre lo no remunerativo lo dice el código del concepto, no una regla.**
Era la pregunta que estaba esperando a Meli desde el brief original. El Tabulado la contesta solo: cada
concepto no remunerativo viene duplicado en dos códigos —`4566`/`4567`, `4568`/`4569`, `4612`/`4613`,
`4614`/`4615`, `4660`/`4661`, `4556`/`4558`— y el que **no** lleva sufijo `_NO`/`_NOS` se liquida
únicamente cuando la obra social del empleado es la que cobra ese 3%. Verificado en los 22 legajos: el
único con conceptos sin sufijo es el único con obra social `126205`.

**Alcance.** `scope: 'cliente'` de SPORTLINE. Las alícuotas, el tope, el acuerdo no remunerativo del mes
y los códigos de concepto son configuración del cliente (D-035/D-039) con semilla confirmada contra el
Tabulado real; nada de eso es identidad. El control se promueve a `scope: 'convenio'` (Comercio) cuando
un segundo cliente lo pida y se confirme que la mecánica del AFA es la misma.

**Lo que queda afuera y por qué.** El **calculador de AFA** —automatizar el "buscar objetivo" con el que
Meli llega al bruto— comparte toda esta fórmula pero corre en otro momento del circuito (sobre el
Tabulado de prueba, antes de liquidar; el control corre sobre el definitivo). Se construye aparte.

**6. La comparación con el mes anterior entra como casillero opcional, y por ahora sólo informa**
(Willy, 2026-08-19: *"agreguemos un placeholder para subir el mes anterior como opcional por ahora"*).
Si el analista sube el Tabulado del mes pasado, se le calcula el **mismo** recibo teórico y se muestra
cuánto se movió el neto de acuerdo de cada legajo. No marca diferencia ni pinta el semáforo: cumplir un
año de antigüedad mueve el neto de forma legítima —es lo que Willy justifica hoy a mano en la columna
"DIF ABRIL MAYO" de su planilla— y cuánto movimiento es normal todavía no está definido. Que el cálculo
sea el mismo de los dos lados no es un detalle de implementación: con dos fórmulas, la comparación entre
meses mediría la diferencia entre ellas y no entre las liquidaciones. Por eso el recibo teórico vive en
una función aparte (`reciboTeorico`) y no dentro del recorrido.

---

## D-068 — `.ctrl-detail-grid` sin `grid-template-columns`: la ficha de detalle se rompía con tablas anchas, y no era un bug del Control de Netos

**Fecha:** 2026-08-20. **Instrucción de:** Willy, probando en vivo el Control de Netos recién mergeado
(PR #165) contra el archivo real de mayo de IFSA con "Todos los legajos" seleccionado — no se veía la
pantalla completa ni el botón de exportar.

**Contexto.** `.ctrl-detail-grid` es el acordeón que abre y cierra la ficha de detalle de **cualquier**
control en la pantalla de resultados (`css/components.css`), no algo propio del Control de Netos.
Declaraba `display: grid; grid-template-rows: 0fr` para animar la apertura, pero nunca fijaba
`grid-template-columns`: la única columna implícita se medía por el contenido en vez de quedar acotada al
ancho de la ficha. Con una tabla de muchas columnas y `white-space: nowrap` en las celdas (la regla que
sostiene D-060, para que un importe nunca se corte a la mitad), el "grid" crecía más allá de la pantalla y
se llevaba puesta la barra de herramientas de abajo —el botón Exportar incluido— fuera del área visible,
sin scroll posible salvo el de toda la página. Se veía más seguido con "Todos los legajos" porque ahí es
más probable que aparezca la fila con el listado de conceptos más largo.

**Decisión.** Una línea, `grid-template-columns: minmax(0, 1fr)`, que fuerza el mínimo a 0 para que la
tabla scrollee dentro de su propio `.rb-grid-wrap` en vez de estirar la ficha. Se corrige en el componente
compartido y no con un ajuste puntual del Control de Netos —achicar o truncar la columna de conceptos, por
ejemplo— porque el mismo problema iba a reaparecer en el próximo control con una tabla ancha: ya le había
pasado antes a Acumuladores Ganancias por otra causa (D-060).

**Verificado en vivo con Playwright** contra el archivo real de IFSA 05/2026 con "Todos los legajos": el
exportador y el resto de la barra de herramientas quedan visibles en las cuatro vistas del filtro del
Control de Netos.

**Detalle.** `css/components.css`, entrada de `.ctrl-detail-grid`. Sin test automatizado nuevo: es el
mismo tipo de bug de layout que D-060 —se mide en un navegador real, no con un assert de DOM— y no se
sumó un e2e dedicado en este cambio.


---

## D-069 — El monto de diferencia lo pone el analista, se guarda por cliente y lo leen todos los controles

**Fecha:** 2026-08-19. **Instrucción de:** Willy — *"los montos de diferencia de cada control hoy se ven
pero no funcionan realmente para filtrar diferencias en ningún control. Tenés que corregirlo en la base y
que se pueda aplicar para cada control nuevo también"*.

**El problema.** El panel "Umbrales" del wizard mostraba `$ 1,00` y `0,1 %` **escritos a mano en el HTML**.
Ningún control los leía: cada uno traía su propio `0,01` cableado —unos 47 repartidos por
`js/controls/`— así que la pantalla prometía un filtro que no existía. Un analista que quería ignorar las
diferencias de menos de $ 100 no tenía forma de hacerlo, y lo que leía en pantalla no era lo que la app
estaba midiendo. El arreglo mínimo del 2026-08-19 (`ownThresholdNote`, que apagaba el bloque para el
Control de Netos) tapaba la contradicción visible sin resolverla.

**La decisión.** El monto de diferencia es **un atributo del cliente** (`clients.diffTolerance`), editable
desde el panel "Umbrales" del wizard y desde `#/admin`, y viaja en el seed junto con el resto de la
configuración del cliente. Lo leen los 19 controles.

Cómo se resuelve, en orden: (1) la tolerancia propia del control, si el registry declara `ownTolerance`;
(2) el monto del cliente; (3) `$ 0,01`, el redondeo de Excel, que además es el **piso**: por debajo del
centavo el filtro deja de significar algo, así que un `0` o un valor inválido suben al piso en vez de
apagar todos los avisos.

**Por qué un valor de corrida en un módulo y no un parámetro más.** Decidir "esto es una diferencia" pasa
en ~50 lugares de `js/controls/`: contadores del resumen, celdas pintadas, filtros de la tabla. Pasarlo por
parámetro obliga a cada control **nuevo** a acordarse de enchufarlo, y el que se olvida no falla: mide con
otro número y nadie se entera — que es exactamente cómo nació este bug. Con el monto en
`js/controls/tolerance.js`, los helpers que los controles ya usan (`diffStats` del semáforo, `diffCellHtml`
de la celda Δ, `isDiff`) salen midiendo bien solos, y un control nuevo lo hereda sin escribir una línea.
Lo fija **el borde de la app** y nunca un control: la corrida (`controlsWizard`) y el re-render de una
corrida guardada, siempre con `withTolerance()`, que restaura el valor anterior aunque el control explote
a mitad de camino.

**Una corrida guardada se relee con el monto con el que se corrió.** El wizard lo estampa en los
resultados de cada control (`results.diffTolerance`) y en el run. Cambiar el monto del cliente hoy no
reescribe lo que ya se revisó y se cerró; una corrida vieja, sin el campo, se lee al centavo — que es
exactamente con lo que se midió entonces. Las cuatro pantallas que pintan el semáforo del mismo control
(corrida, resultados, checklist y lista de clientes) pasan por `summarizeWithTolerance`: con una sola que
llamara a `summarize()` pelado, el mismo control saldría de distinto color según dónde se lo mire.

**Lo que el monto NO toca.** Sólo decide qué es diferencia **de cara al analista**. Quedan midiendo al
centavo, con constante propia y comentario:
- **"¿este concepto se liquidó?"**, que es otra pregunta que "¿difiere?" (`VALOR_REAL_EPS` en `nr.js`,
  `brutos.js`, `gsPers.js`, `acumuladoresGanancias.js`). Con el monto en $ 100, tratarlas igual haría
  desaparecer de la comparación al legajo con una cochera de $ 50 en vez de marcarlo.
- **Las tolerancias estructurales**: que un asiento cuadre DEBE contra HABER, que una suma calculada dé la
  fila `TOTAL GENERAL`, que el reporte de acreditaciones cierre contra su archivo de origen, o que un
  valor hora coincida con el que Axton informa redondeado. No son preferencia de nadie —son la forma del
  archivo— y subirlas a $ 100 taparía un archivo mal leído.

**El porcentaje y "los que están de un lado y no del otro" salieron del panel** (Willy, 2026-08-19). Sólo
funcionan en Cruce por Agrupadores, el único control que tiene los dos lados del cruce fila a fila y por
lo tanto un "sobre cuánto" claro para sacar el porcentaje; ahí se editan, en su propio panel, junto con su
monto. Ofrecerlos para los 19 era volver al problema que este cambio vino a cerrar.

**Los controles que no miden con este monto lo dicen en pantalla.** `ownTolerance: { note, from? }` en el
registry, en dos variantes: el que tiene el suyo editable (Control de Netos, Cruce por Agrupadores) declara
`from` y el panel muestra ese número; el que directamente no compara importes contra un umbral —Cat. x
Empleados compara campos de texto, Acreditaciones y los dos asientos cuadran al centavo, POP Variaciones
verifica una reconstrucción contra el redondeo de Axton, Acumuladores Ganancias son chequeos sobre un solo
lado— declara sólo `note`. Reemplaza a `ownThresholdNote`, que se borró.

**Detalle.** `js/controls/tolerance.js` (el módulo), `tests/tolerance.test.js` (la regla como assert,
incluido el barrido que falla si alguien vuelve a cablear un `0,01` suelto en `js/controls/`),
`tests/e2e/umbralDiferencia.spec.js` (el panel y la persistencia en el navegador). Cierra ROADMAP 3.10.

---

## D-070 — Familia de Novedades (Axton): la app genera el importador, el cruce informa lo no comparable sin bloquear, y las columnas sin código se listan siempre

**Fecha:** 2026-08-20. **Instrucción de:** Willy, tras el relevamiento del formato de novedades y de
liquidación de julio 2026 en los 7 clientes Axton (POP, Merz, Epiroc, SIASA, Geopagos, Red Bull, Coelsa)
— 14 barridos de SharePoint con agentes de recolección; ningún archivo de cliente entró al repo. El
detalle completo del relevamiento, cliente por cliente, está en `specs/familia-novedades-axton.md`.

**Contexto.** La novedad viaja en tres pasos: la planilla del cliente, la planilla depurada por el
analista, y el importador `F2_Consolidada` que se sube a Axton. Los dos saltos se controlan a mano o no
se controlan: hay BUSCARV manuales contra exports de Liquidaciones adentro de las planillas (POP 09/2025),
VLOOKUP contra el borrador del mes anterior que devuelven `#N/D` (Coelsa), y un mes real donde el cliente
informó un empleado que no llegó al importador, sin registro de por qué (SIASA Aguas y Gaseosas 07/2026).
El relevamiento confirmó además que el importador `F2_Consolidada` es el formato común de Axton en toda la
cartera — con lo cual el ítem B0 del catálogo maestro ("¿template único o negociado por cliente?") queda
contestado sin negociar nada: el template es el importador.

**Qué se decidió.**

1. **La app genera el importador, no controla la transcripción a posteriori.** El analista sube la
   planilla del cliente, la app arma el `F2` por unidad organizativa, el analista lo valida en pantalla y
   lo descarga. El error de transcripción (B2a del catálogo) desaparece por diseño en vez de detectarse
   después. Con el importador validado, el cruce contra la liquidación (B2b) compara ese archivo contra
   el Tabulado y el reporte "Totales de Concepto" del período.
2. **El cruce compara cantidad E importe cuando los dos lados los tienen.** Cuando no son comparables
   —una novedad en días u horas contra un Tabulado que sólo trae importes, o la cantidad ausente de la
   variante sólo-Imp— el control **no bloquea ni aprueba: informa claramente** el motivo. Todo lo extraño
   se marca. Consistente con D-065 (nada se convierte ni se infiere).
3. **Las columnas sin código se listan aparte, siempre.** Existen con datos cargados adentro (Coelsa trae
   una columna "Revisar que se aplique descuento por ayuda especial" con importes). Nada se ignora en
   silencio — es la misma regla del default silencioso de `CLAUDE.md`, aplicada a columnas enteras.

**Hallazgos que condicionan el diseño** (verificados contra archivos reales, detalle en la spec): el
bloque de identificación mide 3, 6, 8, 9 o 31 columnas según cliente y variante, así que el primer
concepto puede caer en D, E, F, G, I, J o AF — nunca asumir "columna J" ni "fila 2"; en SIASA y Coelsa el
bloque está corrido una fila; la fila de nombres en criollo puede no existir; la fecha de la fila 1 puede
ser la de la plantilla original y no la del período (POP: 09/08/2024 en archivos de 2026); hay códigos
duplicados en dos columnas (605705, 1530, 1600), códigos no numéricos (`SAL BAS`) y 17 códigos con rótulo
distinto entre dos archivos del mismo cliente y mes (Coelsa) — refuerza D-039: matchear siempre por
código; el valor del importador viene como `cantidad$importe` pegados en una celda y es formato normal,
no error; y el Tabulado **no trae todos los conceptos liquidados** (Red Bull: un concepto sumado en la
columna Exento sin columna propia, verificado por suma), por lo que N2 necesita también el totalizador.

**Alternativas descartadas:** controlar la transcripción planilla→importador como control aparte (B2a) —
lo disuelve el generador; negociar un template de novedades con cada cliente (B0) — el importador ya es
el template común; convertir unidades para comparar horas contra importes — D-065; bloquear la corrida
cuando algo no es comparable — esconde el resto del cruce que sí funciona.

**Motivo:** decisión explícita de Willy en la sesión del 2026-08-20, sobre las tres preguntas que dejó el
relevamiento. El roadmap por fases (N0a lector ExpNov, N0b parser Axton de Tabulado, N1 generador, N2
cruce), los pilotos (SIASA y Merz; POP para volumen) y lo que queda afuera están en
`specs/familia-novedades-axton.md`; los prompts de arranque de cada frente, en
`docs/prompts-familia-novedades.md`.

---

## D-071 — El importador de novedades que genera la app: layout deducido (a confirmar), una UO por corrida, y el cuadre cierra al centavo

**Fecha:** 2026-08-20. **Contexto:** implementación de N1, el generador de importador de la familia de
Novedades de Axton (D-070, `specs/familia-novedades-axton.md`). Cuatro decisiones que el código no explica
solo y que conviene no volver a discutir sin motivo — la primera está **abierta a confirmación de Willy**.

**1. El layout del `F2` generado se dedujo del relevamiento y falta confirmarlo contra un archivo real.** *(Reemplazado por D-176: se
confirmó contra seis F2 reales y lleva nueve columnas fijas.)*
Fila 1 la metadata de la unidad organizativa (o `Empresa` cuando la planilla declara empresa y no UO),
fila 2 el encabezado —`Legajo`, `Apellido y Nombres` y un código de concepto por columna—, datos desde la
fila 3, **sin fila de nombres en criollo**: los F2 de SIASA y de Merz, los dos pilotos, traen sólo códigos.
La celda va como texto (`1$159811,7958` interpretado por Excel se vuelve una moneda) y el legajo también
(los ceros a la izquierda se pierden como número), y el legajo se escribe **tal como lo trae la planilla**,
no normalizado: Axton lo espera como lo conoce el cliente. Lo que sostiene esto mientras no haya un F2
real: el **ida y vuelta** escrito como assert —el archivo que genera la app lo vuelve a leer el lector
ExpNov con los mismos valores— que prueba coherencia interna y no que Axton lo acepte. Si el sistema
espera otra cosa, el archivo se rechaza al subirlo y eso no se descubre leyendo código: es el primer ítem
de "Lo que N1 espera de un archivo real" en la spec.

**2. Una unidad organizativa por corrida.** El `F2` sale por UO y la planilla del cliente cubre una: así
están guardadas las de SIASA, una carpeta por UO, y con 4 UOs son 4 corridas. La UO sale de la fila 1 del
archivo o de lo que el analista carga en el Paso 2; si no la declara nadie, el importador se genera igual
y la pantalla lo avisa — no se inventa un número de UO. **Alternativa descartada:** partir una planilla en
varios F2 por una columna de UO. El lector no devuelve la UO por empleado y ninguna planilla relevada la
trae por fila: agrupar por una columna que hay que adivinar es exactamente el default silencioso que
`CLAUDE.md` prohíbe. Si aparece un cliente que manda las UOs juntas, se extiende el lector primero.

**3. El mapeo rótulo → código se guarda por rótulo, no por letra de columna.** El juego de conceptos
cambia mes a mes y se corre de columna (Epiroc pasó de 12 a 11 entre junio y julio, "se corre todo una
letra"): una config por posición queda apuntando al concepto de al lado al mes siguiente, sin que nada
avise. Y el catálogo de conceptos del cliente **sugiere** el código de una columna que sólo trae criollo,
con match **exacto** sobre el rótulo normalizado, pero no lo aplica: la confirmación es del analista
(D-039). Un match parcial —"COCHERA" contra `4899-COCHERA_IG` y `8805-DTO_COCHERA`— propone el concepto
equivocado con la misma cara de acierto que uno bueno.

**4. Los dos cuadres del control cierran al centavo, y no con el monto de diferencia del cliente
(D-069).** El control declara `ownTolerance`. Los dos lados de cada comparación son **el mismo dato del
mismo mes**: el archivo generado contra la planilla de la que salió, y el archivo generado contra el
importador que se armó a mano. Una diferencia de $ 0,50 ahí es un error de armado, no una diferencia de
criterio, y subir el umbral taparía justamente lo que el control existe para mostrar. Se suma que además
de importes se comparan **cantidades** (horas, días): medirlas con un monto en pesos escondería tres horas
de diferencia detrás de un umbral de $ 100.

**Dos cambios de contrato que entraron con esto:**

- **`parseMetadata.celdasSinCodigo`** en el lector ExpNov (N0a): el **contenido** de las columnas sin
  código, celda por celda, que antes sólo se contaba. Es lo que permite ofrecerle al analista resolver el
  código en pantalla y decir **quién** quedó afuera, no sólo cuántas celdas. Va aparte de `parsedRows` a
  propósito: `parsedRows` es lo que ya tiene concepto, y mezclarlos haría que un total de novedades
  incluya en silencio lo que todavía no se pudo asignar.
- **`mapping['<key>Meta']`** en `controlsWizard.js`: la metadata de cada `additionalFile` viaja al `run()`
  igual que sus filas, de forma genérica para cualquier control. Hay formatos donde lo que el parser **no
  pudo** asignar es parte del resultado; sin esto el control no tiene con qué informarlo y volvería a
  quedar ignorado en silencio.

---

## D-072 — El lector robusto del Tabulado de Axton vive aparte del parser estricto, y el totalizador se distingue por el campo `Reporte:`

**Fecha:** 2026-08-20. **Contexto:** construcción del cimiento N0b de la familia de Novedades
(`specs/familia-novedades-axton.md`), sobre el relevamiento de los 7 clientes Axton y las firmas de
Tabulado que dejó (D-070, § "El lado liquidación").

**El problema.** Ya existía `js/parsers/tabAxtonParser.js`, que lee el Tabulado de Axton en su forma
**estricta**: encabezados en la fila 1, subencabezados Cant/Imp en la fila 2 —obligatorios— y datos desde
la fila 3. Sirve para lo que se construyó (el control de Variación entre quincenas de POP, que recibe
exactamente ese layout) y no sirve para los otros seis clientes: cinco exportan **sin ninguna columna
Cant**, cuatro traen preámbulo de 1 o 2 filas antes de los encabezados, dos traen `TOTAL GENERAL`
duplicado, y uno trae filas con fórmulas agregadas a mano debajo del cierre.

**Qué se decidió — 1. Módulo nuevo, no ampliar el estricto en el mismo PR.** El lector robusto es
`js/parsers/tabAxtonReader.js` (`readTabAxton` + `layoutTabAxton`), y `tabAxtonParser.js` queda intacto.
Ampliar el estricto habría cambiado, de paso, el resultado de un control que ya corre en producción:
emite claves distintas (`cant_<codigo>` no existe en la variante sólo-Imp), no mete la fila `TOTAL GENERAL`
entre los empleados, y acepta filas que el otro descarta (un legajo `'12-B'`, que el estricto filtra con
`/^\d+$/`). **Deuda declarada:** que `tabAxtonParser.js` pase a delegar en el lector es un PR aparte, con
la verificación de que Variaciones sigue dando lo mismo. Lo que **no** se acepta es que las dos lógicas
sigan divergiendo: cualquier firma nueva se agrega al lector, no al parser estricto.

**2. La fila `TOTAL GENERAL` no viaja entre los empleados.** El parser estricto la emite en `parsedRows`
con `legajo: null`; el lector la deja en `parseMetadata.totalGeneral`. Es la misma razón por la que
`countUniqueLegajos` existe (D-042): una fila de totales metida entre los datos infla cualquier conteo que
no se acuerde de filtrarla, y acordarse es opcional. Con la fila afuera, `parsedRows.length` es la cantidad
de liquidaciones y nada más.

**3. El corte de las filas agregadas a mano es el ÚLTIMO `TOTAL GENERAL`, no el primero.** En la variante
duplicada la copia de arriba puede caer dentro del preámbulo (SIASA) o pegada debajo de los
subencabezados. Cortar en la primera copia descartaría la nómina entera como "fila agregada a mano" y el
archivo se leería sin un solo empleado — con un error que hablaría de otra cosa. Escrito como assert en
`tests/tabAxtonReader.test.js`.

**4. El campo `Reporte:` del preámbulo entra al detector de formato, con un cuarto formato: `axton_tot`.**
Los tres exports de Axton arrancan igual —preámbulo `EA: …`, columna `Legajo`— y lo único que los
distingue es ese campo: `Resumen de Liquidacion` y `Consulta de Liquidacion` son el Tabulado, `Totales de
Concepto` es el totalizador, que es otro archivo y tiene otro lector. Sin esa firma, el totalizador subido
en el casillero del Tabulado se clasificaba como `axton_imp` y moría más adelante con un error sobre
subencabezados que el archivo nunca tuvo. Ahora el lector corta diciendo qué archivo es y dónde va.
`classifyTabulado` devuelve además `reporte` en todos los casos; ningún control lo consume todavía.

**5. La validación de sumas contra `TOTAL GENERAL` es aviso, no corte.** El export puede venir retocado a
mano antes de enviarse y se acepta igual (D-065); si un concepto no cierra, el resto del archivo sigue
sirviendo. Lo que no puede pasar es que no se note: los conceptos que no cierran salen en
`totalesQueNoCierran` con los dos números y en un aviso. La tolerancia es de un centavo fijo y **no** es
la del cliente (`clients.diffTolerance`, D-069): esa mide una diferencia de negocio, ésta mide si leímos
bien el archivo.

**6. El totalizador se lee con un segundo export del mismo módulo, no con uno nuevo.**
`readTotalesConcepto` convive con `parseTotalesConcepto` en `js/parsers/totalesConceptoParser.js` y
comparte con él la lectura de la tabla (las dos ramas, HTML y .xlsx real). Se diferencian sólo en qué
columnas exigen y qué devuelven: la Contabilidad Desglosada exige las dos cuentas contables —ahí el
movimiento contable *es* el entregable— y el cruce no, porque el export que se baja para comparar
novedades puede venir sin ellas y sirve igual. Exigirlas rechazaría un archivo válido; duplicar el módulo
volvería a partir en dos la lectura de un mismo formato, que es el error que este repo ya pagó cuatro
veces.

**Alternativas descartadas:** hacer que `tabAxtonParser.js` delegue en el lector en este mismo PR — cambia
un control en producción sin verificarlo contra un archivo real; inferir la cantidad desde el importe en la
variante sólo-Imp — D-065; completar con `null` las claves `cant_<codigo>` que el archivo no trae — un
`null` se lee igual que "vino vacía" y una de las dos lecturas miente; cortar la corrida cuando una suma no
cierra contra el `TOTAL GENERAL` — esconde el resto del archivo, que sí sirve.

**Pendiente de verificación:** el lector todavía no se corrió contra un Tabulado real — los del
relevamiento no entraron al repo. Ahí puede aparecer alguna variante de firma no vista.

---

## D-073 — Novedades vs Liquidación (N2): el legajo sin nada comparado cuenta para el semáforo, el Tabulado entra como archivo adicional, y el totalizador es obligatorio

**Fecha:** 2026-08-20. **Contexto:** implementación de N2, el cruce contra la liquidación de la familia de
Novedades de Axton (D-070, `specs/familia-novedades-axton.md`). Tres decisiones de criterio que hicieron
falta para entregar el control funcionando y que el código no explica solo — las tres quedan **abiertas a
confirmación de Willy** cuando aparezca el primer archivo real (D-064).

**1. El legajo del que no se pudo comparar nada cuenta para el semáforo, igual que uno con diferencia.**
`unitsWithDiff` es la unión de los legajos con alguna diferencia, los que tienen algo sin contraparte, y
los que no tuvieron ni un solo par comparable (por ejemplo, todos sus conceptos cayeron en "no comparable"
o el legajo no aparece en ningún lado con algo comparable). **Alternativa descartada:** dejarlo fuera del
numerador porque "no hay diferencia detectada". Se descartó porque el semáforo saldría verde sobre un
legajo que en realidad nunca se miró — la misma lógica que ya usa D-070 para la banda "no comparable" (no
bloquea, pero tampoco aprueba), llevada al semáforo.

**Con una excepción, encontrada en la revisión del propio PR:** el legajo cuyas novedades son **todas**
conceptos que el analista declaró como "no llega a la liquidación" **no** entra al numerador. Ahí no hay
nada que comparar por decisión suya y no por un hueco del archivo, y sin la excepción una sola columna
informativa cargada para toda la nómina pintaba el control en rojo por lo que el propio analista había
declarado como esperado — justo lo contrario de lo que promete el panel del Paso 2. Escrito como assert.

**2. El Tabulado de Axton entra como archivo adicional (`tab_axton_cruce_file`), no por el casillero
estándar del Tabulado.** Ese casillero cablea el lector de Meta4 (`parseTabuladoControl`), y además el
`parseMetadata` del Tabulado principal no llega completo a `run()` — y este control necesita la metadata
entera: qué conceptos tienen columna propia, si el export trae cantidades. Como archivo adicional, el
wizard le pasa filas y metadata sin ningún caso especial. De la misma decisión salen dos fichas de tipo de
archivo hermanas de las que ya existían para otros usos: `tab_axton_cruce_file` usa el lector **tolerante**
(`readTabAxton`, D-072) en vez del estricto que usa Variación entre quincenas de POP, y
`totales_concepto_cruce_file` usa `readTotalesConcepto` en vez de `parseTotalesConcepto`, porque no exige
las cuentas contables que sí necesita la Contabilidad Desglosada. **Alternativa descartada:** ampliar el
casillero del Tabulado estándar para que acepte también el formato Axton — cambiaría, de paso, el
resultado de un control que ya corre en producción (mismo motivo de D-072).

**3. El reporte "Totales de Concepto" es obligatorio, no opcional.** Sin él, la banda "sin contraparte" no
tiene un motivo cierto: no se puede distinguir "el concepto no se liquidó" de "el Tabulado no lo muestra en
columna propia", que es justo la pregunta que el analista se hace en la banda que más le importa (hay
conceptos liquidados sin columna propia, verificado por suma en Red Bull, Epiroc y SIASA). El código ya
soporta que el día de mañana se declare opcional: las filas salen igual, con el motivo
`no_determinable_sin_totalizador`. **Alternativa descartada:** dejarlo opcional desde el vamos — la banda
"sin contraparte" perdería el motivo por el que existe en más de la mitad de los clientes Axton, que son
justamente los que no traen columna propia para todos los conceptos.

**Pendiente de verificación:** el control no se corrió todavía contra ningún archivo real — no hay exports
de cliente en el repo ni en el entorno de desarrollo. Hace falta un importador + un Tabulado + un Totales
de Concepto reales del mismo período de una UO de SIASA 07/2026, y con eso un caso completo de un legajo
(D-064) antes de generalizar cualquiera de las tres decisiones de arriba.

**Deuda que dejó la revisión de este PR, en otros módulos y por eso no arreglada acá:**

1. **`expNovParser.js` pierde una columna de concepto con código no numérico** cuando los códigos vienen en
   la fila de **abajo** del ancla (la variante donde la fila de criollo ES la del ancla): el estirado del
   bloque de identificación hacia la izquierda no corre, y la columna no aparece ni en `columnas` ni en
   `columnasSinCodigo` ni en `avisos`. Las celdas desaparecen y el control informa que no falta ninguna
   columna. Toca el contrato de N0a y cambia el resultado de N1, así que va en su propio PR con su test.
   *(Nota del 24/12/2026: resuelto en D-143.)*
2. **`novedadesImportador.js` (N1) y `acreditaciones.js` devuelven `status: 'warning'` en su rama de
   error**, donde los otros nueve controles devuelven `'error'`. Con `'warning'` la tarjeta sale neutra y
   la corrida se lee "N/N controles en verde" mientras el checklist pinta el mismo control en rojo. El test
   de N1 fija hoy ese `'warning'` en tres asserts, así que corregirlo es un PR aparte.

---

## D-074 — La pantalla de resultados es la misma en los 21 controles: tres solapas, cinco chips fijos, exportar siempre último

**Fecha:** 2026-08-20. **Contexto:** el handoff de diseño de la solapa Detalle del Control de Netos
(Sportline) propone una vista de fichas desplegables y una planilla con los rubros en bandas. Willy pidió
generalizarlo: *"quiero que todos tengan una vista similar y que sea productiva… quiero que todo lo que
construyamos salga con esto por defecto al igual que los botones, deben estar siempre en el mismo lugar"*.
La spec completa es `specs/vista-estandar-resultados.md`; los prompts de cada tanda,
`docs/prompts-vista-estandar.md`. **Nada implementado a esta fecha.**

El punto de partida medido: de los 17 módulos con pantalla, 12 usan la barra compartida y 5 armaron una
propia; el botón de exportar está en tres lugares distintos según el control; tres controles pintan las
bandas del encabezado con colores escritos a mano; y un solo control tiene fichas, de primera generación,
con los estilos adentro del módulo.

**1. Tres solapas con nombres fijos: `Resumen · Fichas · Planilla`.** Un control sin fichas muestra dos,
nunca un tercer nombre para lo mismo. Abre en **Fichas** si el control terminó con diferencias y en
**Planilla** si cerró (decisión de Willy). La preferencia del analista pisa el default pero se guarda **por
control y por estado del control** (`viewPref:<controlId>:conDif` / `:sinDif`): guardada sólo por control,
la primera vez que alguien cambia de solapa la regla de arriba deja de aplicar para siempre.

**La tercera solapa se llama "Planilla" y no "Totales por rubro", que es el rótulo del mockup.** Es la
palabra que el analista ya usa (y la que Acumuladores tiene hoy), y hay controles donde no hay importes que
totalizar —EE x CATEG cruza campos de texto—, donde el rótulo del mockup prometería algo que la solapa no
da. Willy puede revertirlo: es una palabra.

**2. Cinco chips de estado, las mismas palabras y el mismo orden en los 21 controles:** `Todos` ·
`Con diferencia` · `Dentro del margen` · `Al centavo` · `Sin comparar`. Se leen de peor a cerrado.
"Sin comparar" va **último y en ámbar** porque no es un grado de cierre, es el resto: nunca se lee como
aprobado (D-073), y en ámbar no se confunde con el verde de lo que cerró.

- **Un chip sin casos se muestra igual**, en gris, deshabilitado y con su 0, y el `title` distingue "ninguno
  en esta corrida" de "no aplica a este control" (el que cuadra al centavo por definición no tiene "Dentro
  del margen"). **Alternativa descartada:** ocultarlo. Se descartó porque mueve de lugar a los demás, que es
  exactamente lo que esta decisión viene a arreglar — el valor está en que la fila sea idéntica, y un 0 en
  gris además informa.
- **Qué se chipifica se declara, no se adivina.** Hoy `chipifySelect()` convierte a chips cualquier
  `<select>` de la izquierda de la barra con 2 a 4 opciones, o sea por accidente y por conteo. Pasa a
  chipificarse **sólo** el select de estado, marcado de forma explícita; cualquier otro filtro queda
  desplegable por diseño. Sin esto, el "límite de chips" es un número que hay que ir subiendo (el handoff
  pedía pasarlo de 4 a 6) y la fila deja de ser la misma en cada pantalla.

**3. Las marcas propias de cada control NO son chips: van en un desplegable `Marcas ▾`** a la derecha del
buscador. Son dos ejes distintos —el estado dice **cómo cerró** el caso, la marca dice **qué más le pasa**—
y mezclarlos hace que la fila de chips diga cosas distintas en cada pantalla, que es lo contrario de lo
pedido. **Alternativa descartada:** los seis chips del mockup de Netos (los cinco estados más "Fuera de
escala" y "Topearon aportes"). Esas dos son marcas, ya se muestran como pills en la ficha, y filtrar por
ellas es una necesidad secundaria. De paso resuelve NR sin tocarlo: su filtro de 18 conceptos ya es un
desplegable y ahí se queda — 18 chips no son un filtro, son una pared.

**4. El orden de la barra es fijo:** chips · buscador · `Marcas ▾` · *(espacio)* · `Orden ▾` (sólo en
Fichas) · KPI de la selección · **`⬇ Exportar ▾` último, siempre**. Ningún control inventa otro botón de
exportar ni le cambia el rótulo, y el exportar de la corrida entera sigue en la barra superior de la app,
sin duplicarse. Es la mitad literal del pedido de Willy: *"deben estar siempre en el mismo lugar"*.

**5. La ficha tiene dos bloques obligatorios y dos opcionales.** Obligatorios: la tira de conciliación
(la cascada en pastillas) y la conclusión (qué mirar, no un resumen del importe que ya se ve arriba).
Opcionales según lo que el control tenga: las dos tablas al lado —*cómo debería ser* / *cómo salió*— y la
tabla de detalle línea por línea. Así la forma es idéntica en las 21 pantallas y el contenido puede ser
distinto, que es lo que tiene que pasar: la ficha de Netos explica una cascada de aportes, la de
Acreditaciones no.

**6. Por qué el mapa dice que 10 controles llevan ficha y no 21.** La tarjeta es genérica y se construye una
vez, pero **adentro va contenido que el control tiene que calcular**. Donde el detalle son dos números y su
diferencia (Brutos, GS Pers, Rendimiento x EE, Variación Sueldos) la fila de la planilla ya dice todo y la
ficha sería un envoltorio vacío; donde son N conceptos, N agrupadores o N campos por unidad, la ficha es la
única forma de ver el caso completo. El mapa control por control, aprobado por Willy, está en el §8 de la
spec, con las tres unidades que no son el legajo: centro de costo (Rendimiento vs Tabulado), cuenta contable
(Asiento, Contabilidad Desglosada) y lista de acreditación (Acreditaciones, D-021 — y con D-020 vigente
sobre lo que puede llevar el archivo que va a Finanzas).

**7. Lo que esta decisión NO toca.** Ningún cálculo, ninguna diferencia y ningún conteo del semáforo:
`unitsTotal`/`unitsWithDiff` se siguen contando en la unidad que declara `unit` y el color sigue saliendo de
`computeSemaforoStatus()`. Cada tanda de migración anota los números que el control muestra antes y los
comprueba después; si uno se movió, es un bug de esa tanda, no un efecto de la vista nueva.
## D-075 — Control de Netos: las alícuotas y el acuerdo son del Tabulado y del convenio, no de una config única

**Fecha:** 2026-08-20. **Instrucción de:** Willy, después de correr el control contra los cuatro
Tabulados reales de 05/2026 (IFSA, RELEF, FGSA e Intelicar) y su planilla de armado manual "Formula
sueldos 05.2026 afa actualizado" (hoja "personal en convenio" para el AFA, hoja "ESCALA COM" para la
escala). Intelicar es Camioneros y queda fuera de este control (su recibo trae adicional de rama,
MOPRE y viáticos, que el modelo no contempla). Con los tres Tabulados de Comercio: 619 legajos
evaluados, 206 con diferencia sin explicar antes de estos cambios.

**1. Las alícuotas de retención se leen del Tabulado, empleado por empleado — la config queda como
respaldo, no como fuente.** El archivo trae una columna de porcentaje por cada aporte (610
jubilación, 612 ley 19.032, 616 obra social, 632 ANSSAL, 676 sindicato, 623 FAECYS, 669 CEC, 677
AMECYS, 678 retención del afiliado) y ahí está declarado quién aporta qué. Las alícuotas del Paso 2
sólo se usan cuando el archivo no trae esas columnas. Si la columna está y dice 0, manda el 0: "no
aporta" es un dato, no un hueco a completar con la config (Willy: *"si dice 0, va 0"*). Con esto
entran tres retenciones que el control no conocía: el 1% de AMECYS (código 8559, 7 legajos), el 1%
del CEC —que en este Tabulado se liquida bajo el código `8538-FAECYS_VAC`, cuyo nombre engaña— (52
legajos) y los empleados sin obra social. La retención del afiliado (el segundo 2% al sindicato) sale
del Tabulado por el mismo motivo y ya no tiene alícuota en la config (`cfg.tasas.afiliadoExtra` se
elimina): el archivo es el único lugar que dice **quién** está afiliado, así que un porcentaje suelto
en la config se lo cobraría a toda la nómina.
   - Alternativa descartada: seguir derivando el factor remunerativo sumando los `%` de la config
     (el diseño original de la spec, §6.1). Se descarta porque esa suma es igual para toda la nómina y
     no puede distinguir al afiliado del que no, ni al que no tiene obra social.
   - Nota técnica de soporte: las alícuotas y los años de antigüedad se leen con el **máximo** del
     grupo de liquidaciones del legajo, no con la suma (función `maxCodes`). El Tabulado trae una fila
     por liquidación (ver el gotcha de consolidación en `CLAUDE.md`) y el legajo con la mensual y la
     baja del mismo mes declara su 11% de jubilación en las dos filas: sumadas daban 22%. Afecta a 4
     legajos de Comercio en los archivos de 05/2026.

**2. `1684-ANTIC_INCENTIVO` no aporta nada — familia nueva, `noRemuSinAporte`.** Estaba en
`noRemuOtros` (no remunerativo común), y el control le cobraba el 2,5% gremial que la liquidación no
le cobra: ese 2,5% quedaba como diferencia sin explicar en 109 legajos. Willy confirmó el criterio el
2026-08-20: *"no aporta nada"*. `noRemuSinAporte` suma entero al neto, sin ningún descuento.
   - Caso verificado (spec, D-064): el legajo cajero con 18 años de antigüedad. Base sueldo + AFA
     1.119.857,62, anticipo de incentivo 44.704,94, residuo antes del cambio +1.117,63 — exactamente
     el 2,5% de ese concepto. En el empleado que además tiene la obra social que cobra sobre lo no
     remunerativo o el 2% del afiliado, la diferencia era ese mismo concepto por 5,5% o 4,5%.

**3. El acuerdo es del convenio — no de todos los que liquida el cliente.** Config nueva, `convenio`
(semilla `'Comercio'`), comparada contra la columna CONVENIO del Tabulado. Al empleado que no
pertenece a ese convenio el control lo sigue controlando —Willy pidió expresamente que se los siga
controlando a todos, no que se los excluya— pero le arma el recibo con su sueldo + AFA menos sus
propios aportes: sin acuerdo no remunerativo, sin antigüedad, sin presentismo y sin descuento
sindical (cuando la columna del porcentaje gremial no está para ese legajo, el respaldo es 0 y no el
2% de la config, porque ese 2% es del convenio que no le corresponde).
   - Alternativa descartada: la que había hasta este commit, calcularle a todos el acuerdo y los
     adicionales del convenio de Comercio. Le inflaba el recibo teórico a cualquier fuera de convenio
     —el ejemplo verificado es un legajo con 39 años de antigüedad, que la antigüedad sola ya lo sacaba
     con diferencia— y eran 50 de los 206 legajos sin explicar.
   - Si el Tabulado no trae la columna CONVENIO, no se adivina quién está fuera: se avisa en pantalla
     y se los trata a todos como del convenio, que es lo que hacía el control antes de este cambio.

**Resultado de la verificación.** Con los tres cambios, las diferencias sin explicar de los tres
Tabulados de Comercio bajaron de 206 a **17** legajos. Los 37 legajos de la planilla manual de Willy
cierran todos dentro de la tolerancia de $100, y en 32 de los 37 el neto teórico del control es
idéntico al centavo al de la planilla; los 5 que difieren son los 4 afiliados al sindicato y el que
paga AMECYS, donde el control contempla retenciones que la planilla de Willy no tiene — confirmado
que el control es el que está bien, porque esos 5 legajos cierran contra la liquidación real.

**Cuarto criterio: los puestos sin aportes son los del puesto, no los de la obra social en cero.**
De los 17 legajos que quedaban con diferencia, los 17 tenían la columna OBRA_SOCIAL en 0, y Willy
eligió el criterio "obra social en cero = sin aportes". Al ir a implementarlo apareció el dato que lo
desarma: en esos mismos archivos hay **18** empleados con la obra social en 0, y uno de ellos aporta
normal y cierra al centavo — la regla lo habría convertido en una diferencia del 17% de su base. El
archivo, en cambio, dice lo que hay que saber en otra columna: los 14 a los que la liquidación no les
retuvo nada tienen **PUESTO = "Director"**, todos, sin excepción. Así que el criterio implementado es
el puesto: `puestosSinAportes` (semilla `['Director']`, editable en el Paso 2, se compara contra la
columna PUESTO sin distinguir mayúsculas) exime de jubilación, ley 19.032, obra social y ANSSAL
**diga lo que diga la columna del porcentaje** — al director el Tabulado le declara el 11 / 3 / 2,55
/ 0,45 igual que a todos. Lo gremial se le sigue leyendo del archivo: si declara una cuota, es un
dato de ese empleado. Con esto las diferencias sin explicar bajaron de 17 a **3** sobre 619 legajos.

**Alternativa descartada:** eximir por obra social en cero, que es lo que se había ofrecido y elegido.
Se descartó porque tiene un contraejemplo en el mismo archivo. Es el caso de manual del gotcha de
CLAUDE.md: la regla se decidió mirando 17 filas y la fila 18 la refutaba.

**Quinto criterio: el jubilado que sigue trabajando se sospecha, y lo confirma el analista.** Los 3
legajos que quedaban —uno de fuera de convenio y dos de Comercio— tenían la liquidación con **sólo
jubilación** retenida (11%) y ni ley 19.032, ni obra social, ni ANSSAL, aunque el Tabulado les declara
las cuatro alícuotas. Willy confirmó que son jubilados que siguen trabajando: no pagan la ley 19.032
porque ya son beneficiarios y su obra social es la del PAMI. El problema es que **ninguna columna del
archivo lo dice**: los tres tienen un puesto común (administrativo, vendedor, maestranza) y sindicato
normal. Estimarlo por la edad que se deduce del CUIL —65 los hombres, 60 las mujeres— es numerología
y Willy lo descartó explícitamente.

La solución que pidió, y que quedó implementada: **el control sospecha y el analista confirma**.
`perfilJubilado()` detecta el perfil sobre un hecho del archivo —le retuvieron jubilación y nada más,
teniendo las otras tres alícuotas declaradas—, `detectarPerfilJubilado()` arma la lista que el panel
del Paso 2 pinta con un tilde por legajo (con nombre y puesto, para reconocerlo), y `cfg.jubilados`
—por casillero de Tabulado, porque las tres empresas numeran sus legajos por su cuenta— guarda lo
tildado. Recién tildado se le dejan de calcular esos tres aportes. **Sin tildar, el legajo sale con
diferencia y la pantalla dice el motivo y qué hacer.** La misma función detecta para la pantalla y
para la corrida: con la detección duplicada, el analista tilda una lista y el control mira otra.

**Alternativa descartada:** que el control mirara lo que la liquidación efectivamente retuvo y ajustara
el teórico a eso. Es lo más cómodo y cierra todo solo, pero un control que se corrige con el dato que
tiene que auditar deja de ser un control: una alícuota mal cargada en Meta4 pasaría inadvertida, que
es exactamente lo que este control existe para detectar. La sospecha se muestra; el criterio lo pone
una persona.

Con los tres tildes puestos, la corrida de 05/2026 sobre las tres empresas cierra **completa: 0
legajos con diferencia sobre 619**.

**Fuera de esta decisión, identificado y sin arreglar:** el KPI "Legajos cruzados" del hero de
resultados cuenta sólo los empleados del Tabulado principal (380 en esta corrida), mientras la
tarjeta del control informa 619 porque las otras dos empresas entran por los casilleros adicionales
del control. Es el mismo dato con dos poblaciones distintas en la misma pantalla; no se tocó en este
commit.

**Alcance.** Sigue siendo `scope: 'cliente'` de SPORTLINE (D-067). Verificado contra los tres
Tabulados de Comercio del grupo (IFSA, RELEF, FGSA); Intelicar no participa de este control.

## D-076 — Detalle de Netos: abre en Fichas (ficha por legajo) en vez de la planilla plana, y el bug de las columnas de unidades se corrige generalizando la detección

**Fecha:** 2026-08-20. **Origen:** handoff de diseño sobre la solapa Detalle del Control de Netos.
Con 116 de 380 legajos con diferencia en la corrida de referencia, la planilla de 12 columnas dejaba
todo el "por qué" de cada legajo en una sola línea de texto ("Conceptos del mes") y eso no se leía ni
se comparaba con cientos de legajos.

**0. Esta pantalla es la primera implementación de la vista estándar (D-074), y se hizo antes de que
existan sus piezas.** El handoff de diseño de Netos y la spec `specs/vista-estandar-resultados.md`
salieron el mismo día: la spec generaliza este mismo diseño a los 21 controles y asigna Netos a un
chat aparte **después de la tanda 1**, que es la que construye `js/ui/fichaList.js`. Esta
implementación se adelantó a esa tanda, así que la ficha NO sale de esa pieza —todavía no existe—:
el markup vive en el módulo y los estilos en `css/results.css`, siguiendo la anatomía del §4 de la
spec para que la tanda 1 los pueda levantar tal cual. Lo que sí quedó alineado con la spec, contra lo
que decía el mockup: la tercera solapa se llama **Planilla** y no "Totales por rubro"; los chips de
estado son **cinco** con las palabras exactas (Todos · Con diferencia · Dentro del margen · Al
centavo · Sin comparar) y el que no tiene casos se muestra apagado en vez de desaparecer; las marcas
del control van a un desplegable **`Marcas ▾`** y no a la fila de chips; y la solapa que abre
depende del estado del control (Fichas si hay diferencias, Planilla si cerró) con la preferencia
guardada por control **y por estado**. En `js/ui/tableTools.js`, los chips pasan a declararse con
`data-chips` en vez de decidirse por la cantidad de opciones —que era por accidente, lo que la spec
pide sacar—: se agregó la marca sin tocar a los 12 controles que hoy dependen del accidente, que es
trabajo de las tandas.

**1. El Detalle pasa de dos solapas (Resumen/Detalle) a tres (Resumen · Fichas · Planilla), y
abre en Fichas, no en Resumen.** Fichas es nueva: una tarjeta por legajo, cerrada con la identidad y
las marcas del caso, abierta con la tira de conciliación en cinco pasos y la cascada del residuo
concepto por concepto. Planilla reemplaza a la tabla plana de antes, ordenada en cuatro
bandas de encabezado (Identificación, Recibo teórico, Lo que se liquidó, Conciliación) con fila de
TOTAL que cierra por columna. Una preferencia guardada de la solapa vieja ('detalle', de cuando eran
dos) cae en Fichas y no en la primera de la lista nueva.
   - Alternativa descartada: mantener la planilla plana como vista de entrada y agregar el detalle
     por legajo como un modal o una columna adicional. Se descarta porque el "por qué" de un legajo son
     tres tablas (recibo teórico, liquidado, cascada de conceptos) y no entran en una celda ni se leen
     en una ventana aparte sin perder la lista completa al lado.

**2. El cuerpo de cada ficha se arma al abrirla, no antes.** Con cientos de legajos, pintar de
entrada las tres tablas de cada uno cuesta segundos de pantalla en blanco para algo que el analista
abre de a uno.
   - Alternativa descartada: pre-renderizar el cuerpo de todas las fichas al cargar la vista. Se
     descarta por el costo de pintar (segundos) para un contenido que la mayoría de las fichas nunca
     llega a abrir.

**3. Bug de paso, corregido generalizando en vez de parchear los dos casos encontrados: dos códigos
de UNIDADES estaban en la lista de importes del control** (`1064-UN_ADIC_MES`, `4450-U_DIAS_FERIADOS`).
El Tabulado trae, para varios conceptos, una columna con la cantidad y otra con el importe; el control
sumaba la cantidad como si fueran pesos — "2,00" de haberes en 263 legajos de 05/2026, exactamente el
"número mal pero coherente que no lo detecta nadie" de `CLAUDE.md`.
   - Alternativa descartada: sacar sólo esos dos códigos de la lista de importes (el fix puntual, que
     resuelve el caso encontrado). Se prefirió, además, que el control **detecte cualquier columna de
     unidades por su prefijo** (`UN_` o `U_` después del código) e ignore y avise si un código
     declarado como importe cae ahí — así un código nuevo que tenga el mismo problema no vuelve a
     colarse en silencio. Explicó los centavos de residuo que quedaban en 82 legajos.

**Lo que el handoff pedía y no quedó hecho, sin decisión tomada todavía — PENDIENTE: falta que Willy
defina si vale la pena.** Cada solapa debía exportar lo que se está viendo (Fichas → una hoja por
bloque con la conciliación y los conceptos de cada legajo; Planilla → la matriz con la fila
de TOTAL). Las dos solapas siguen compartiendo el export que ya existía, que baja la reconstrucción
completa de todos los legajos: sirve, pero no es lo que pedía el handoff.

**Verificación.** 113 asserts en `tests/controlNetosControl.test.js` (batería completa en verde) y
5 pruebas de navegador nuevas en `tests/e2e/controlNetosDetalle.spec.js` con su fixture
`tests/e2e/fixtures/netosDetalle.html`: el Detalle abre en Fichas, la ficha abre y muestra la cascada,
la ficha sin neto liquidado dice "sin comparar" y no un cero, las bandas de la Planilla quedan
alineadas con sus columnas, y los renglones invertidos (pie de tabla, fila de bandas) se leen en los
dos temas. Las dos vistas se revisaron a ojo en Chromium real, claro y oscuro.

**Fuera de esta decisión, de paso:** el scroll horizontal de todas las planillas de resultados pasa de
10 a 14 px con pista visible (antes era gris igual que el borde y pista transparente, no avisaba que
la tabla seguía a la derecha); los chips de filtro suben de 4 a 7 opciones (`MAX_CHIP_OPTIONS` en
`js/ui/tableTools.js`); y se agregan los tokens de tema `--invert-bg/--invert-fg/--invert-accent` y
`--solid-error-bg/--solid-error-fg` porque en los temas oscuros `--ink` es un color claro (se usa como
texto fuerte) y "fondo ink + texto blanco" dejaba renglones blanco sobre blanco.

---

## D-077 — Tanda 1 de la vista estándar: qué significa cada chip en un control que no cruza dos archivos

**Fecha:** 2026-08-20. **Contexto:** tanda 1 de `specs/vista-estandar-resultados.md` (D-074) — las piezas
compartidas del §7 más Acumuladores Ganancias como piloto (§9, punto 1). Willy no estaba disponible para las
dos decisiones de abajo: quedan tomadas y a la espera de que las confirme viéndolas en pantalla.

**1. Qué significa cada chip en un control que no cruza dos archivos.** Acumuladores Ganancias es de
generación (D-026), no de cruce: no hay un archivo de origen contra el que medir una diferencia. Los cinco
chips del estándar (D-074) se redefinen sobre lo único que el control sí verifica — la reconciliación del
TOTAL del crudo contra sus componentes, y el SAC teórico:

- **Con diferencia** = la reconciliación no cierra, o el SAC teórico dio negativo.
- **Al centavo** = cierra, y el SAC teórico salió con todos los meses de la ventana.
- **Sin comparar** = no hay ninguna doceava en la ventana, o el SAC teórico quedó armado con menos meses de
  los que la ventana pide.
- **Dentro del margen no aplica**: el control no usa el monto de diferencia del cliente (D-069) — la
  reconciliación cierra al centavo o no cierra, no hay una zona intermedia que tolerar. Sale en gris, con su
  0 y el `title` que lo explica, igual que un chip sin casos (D-074 §3).

*(Nota del 24/12/2026: desde D-143 esa verificación es el TOTAL contra la suma de las filas del crudo, el TOTAL se redondea una sola vez y
el legajo con un importe que no se pudo leer va en «Sin comparar».)*

Lo que no es un grado de cierre —sin movimiento en el mes, doceava atípica, no trae CUIL— pasa a
`Marcas ▾`, no al chip de estado.

**2. Un tipo de issue que nadie mapeó a un estado se lee como "Con diferencia".** Es el default de
`estadoDeFicha()`: un tipo de issue nuevo que todavía no se clasificó cuenta como que no cierra, no como que
está bien. Con el default al revés, un caso que nadie previó se leería en verde sin que nadie lo note — el
problema que la vista estándar vino a evitar.

**3. Lo que la pieza compartida se lleva del Detalle de Netos, que llegó primero.** D-076 implementó esta
misma vista a mano, antes de que existieran las piezas, "para que la tanda 1 los pueda levantar tal cual".
Esta tanda los levanta: la fila de bandas sobre `--invert-bg` con el rótulo en `--invert-accent` y el
separador en `--band-divider`, el chip sin casos como `.results-chip--vacio`, la marca `data-chips` para
declarar qué select se dibuja como chips, y los tokens `--scroll-track`, `--sh-ficha`/`--sh-ficha-hover` e
`--invert-*`. **No se inventó un segundo nombre para nada de eso**, que es lo que haría que las dos pantallas
se vean distintas. Lo que sí cambia respecto de D-076: el límite por cantidad de opciones desaparece —
`data-chips="1"` es la única forma de pedir chips, como el propio D-076 anticipó ("cuando las 21 pantallas
declaren su select de estado, el límite se va")—, y el rótulo de banda se ancla en el ancho real de las
columnas congeladas (`--rb-band-inset`, medido) en vez de a una distancia fija del borde.

**De paso.** `renderResumenDetalle()` deja de asumir exactamente 2 solapas — la razón por la que D-027 armaba
Acumuladores con `initTabs()` aparte, al margen de la pieza compartida. Ahora soporta las tres nativamente
(`resumen`/`fichas`/`planilla`) y decide cuál abre según `conDiferencias`, así que Acumuladores pasa a usarla
como el resto de los controles.

**Tres superposiciones que se arreglaron en la pieza, para las 19 planillas.** Las tres se ven sólo al
scrollear a la derecha, que es cuando el analista ya no tiene el encabezado de la izquierda para orientarse:
el rótulo de la banda se metía abajo de las columnas congeladas; el rótulo de la fila de TOTAL quedaba tapado
por el primer importe (se leía "TOTAL315.000,00jos"); y con una banda sobre las columnas congeladas, la
banda de al lado la tapaba. Además, las columnas congeladas del encabezado sólo se fijaban si el control las
declaraba con `rowspan="2"` — con la fila de bandas arriba viven en la segunda fila, y ahí se quedaban
sueltas.

**El scroll de 14 px estaba apagado desde siempre.** Chromium ignora los `::-webkit-scrollbar` cuando el
mismo elemento declara `scrollbar-width` o `scrollbar-color`, que es lo que pasaba: ni los 10 px de antes ni
los 14 px que declaró D-076 llegaban a dibujarse — quedaba la barra overlay de 2 px del sistema (medido en
navegador: una página mínima con la regla de 14 px mide lo mismo que una sin ninguna regla). Las propiedades
estándar pasan a vivir dentro de `@supports not selector(::-webkit-scrollbar)`, o sea sólo para el navegador
que las necesita. **Sin verificar en pantalla:** el navegador headless de este entorno fuerza su propia barra
de 2 px, así que el ancho real hay que mirarlo en una máquina de verdad.

**Pendiente.** Los puntos 1 y 2 esperan que Willy los vea en pantalla; si el chip "Dentro del margen" no le
sirve así en un control de generación, se ajusta sin tocar el resto del estándar.

**Detalle:** `js/controls/acumuladoresGanancias.js` (`ESTADO_POR_ISSUE`, `NO_APLICA_ACUM`, `estadoDeFicha`),
`js/ui/fichaList.js`, `js/ui/tableTools.js`, `js/ui/resultBlocks.js`, `js/ui/viewPreference.js`, D-026, D-060,
D-069, D-074, D-076.

---

## D-078 — Tanda 2 de la vista estándar: el lote Meta4/Marval pasa a la barra y la planilla estándar

**Fecha:** 2026-08-20. **Contexto:** tanda 2 de `specs/vista-estandar-resultados.md` (D-074, §9 punto 2):
Brutos, GS Pers y Control NR (Controlar y Generar Reporte de los tres), Rendimiento vs Tabulado,
Rendimiento x EE, Rendimiento vs Asiento y EE x CATEG — diez entradas del §8 — pasan a la barra y la
planilla del estándar. Cuando se escribió esta entrada ninguna llevaba ficha: se las dieron después las
tandas 4 (NR, D-086), 5 (Rendimiento vs Tabulado, D-087) y 6 (EE x CATEG, D-082). Integrada a `main` el
2026-08-21 (D-088); **sigue pendiente que Willy mire las diez pantallas en el navegador.**

**Se creó una pieza compartida nueva, `js/ui/planillaPanel.js` (`renderPlanillaPanel()`), en vez de
repetir el armado en cada uno de los diez controles.** Es el gemelo de `renderFichasPanel()` para la
solapa Planilla: el control declara sus columnas, en qué estado cerró cada fila y qué exporta, y hereda
la barra, el TOTAL y el cruce de filtros. **La tanda 3 corre en paralelo sobre los otros nueve controles
del lote Axton/general y puede haber llegado a la misma necesidad por su cuenta: si las dos ramas traen
una pieza, hay que unificarlas antes de mergear cualquiera de las dos.**

**Los tres controles que GENERAN un archivo** (Brutos, GS Pers y Control NR en su variante "Generar
Reporte") **muestran los cinco chips igual, en gris, en cero, con un `title` que explica por qué no
aplican** ("arma un archivo desde el Tabulado y no lo cruza contra nada"). La alternativa era no
mostrarlos, pero la fila de chips tiene que ser idéntica en las 21 pantallas (D-074, §3) — esconderlos
volvería a mover los demás elementos de la barra de lugar, que es lo que el estándar vino a evitar.

**No se cambió qué solapa abre en estos diez controles.** La spec (§2) dice que un control que cerró
abre en Planilla, pero en estos diez el veredicto (la tile que dice si hay diferencias) vive ADENTRO de
la solapa Resumen — en Acumuladores Ganancias vive afuera, en la barra propia que se jubiló en la tanda
1 —, así que abrir en Planilla dejaría ese veredicto escondido. Queda así hasta que cada control tenga su
ficha (tandas 4 a 8), que es donde el "por qué no cierra" pasa a vivir en la solapa Fichas.

**En un control que compara varias columnas a la vez (Brutos: 2; Control NR: 18; los tres de
Rendimiento: hasta 6), el estado de la fila es el peor de todas las columnas, y "Sin comparar" pesa más
que "Dentro del margen"**: una columna que no se pudo comparar preocupa más que una que cerró dentro del
margen, y nunca se lee como aprobada (D-073). Implementado en `estadoDeFila()` (`js/ui/tableTools.js`).

**En Control NR, la marca de cada uno de los 18 conceptos en `Marcas ▾` es "el legajo liquidó ese
concepto"** (tiene algún valor real), no "tiene diferencia en ese concepto": así se combina bien con los
cinco chips de estado, que ya dicen si hay diferencia.

**Las columnas de la planilla ya no cambian al cambiar de chip.** Antes, en varios de estos controles,
pasar del filtro "sólo con diferencia" al de "todos" hacía aparecer y desaparecer columnas completas; el
analista perdía la referencia de dónde estaba mirando. Ahora el chip sólo oculta filas.

**Rendimiento vs Asiento pierde el orden por columna** (clickear el encabezado de la planilla principal
para ordenar). El "Orden ▾" del estándar es propio de la solapa Fichas y de ninguna otra (§3), y esta era
la única de las diecinueve planillas que ordenaba por su cuenta. Vuelve cuando este control tenga su
ficha por centro de costo (tanda 5). La tabla chica de "qué cuenta y qué concepto alimenta cada
categoría" (el mapa de cuentas, aparte de la planilla) conserva su propio orden por columna: no es la
planilla del estándar.

**Rendimiento vs Asiento pierde el desglose que colgaba de la fila de TOTAL** (el desglose por celda,
centro de costo por centro de costo, sigue igual — sigue siendo un botón que abre conceptos y
empleados). La fila de TOTAL ahora la reescribe la pieza compartida cada vez que el analista filtra
("TOTAL de la selección — N centros de costo"), así que un desglose anclado ahí mostraría el detalle de
toda la corrida al lado de un total de, por ejemplo, tres centros de costo filtrados. Peor que no
tenerlo.

**En Rendimiento vs Tabulado y Rendimiento x EE, la lista de qué conceptos del Tabulado componen cada
columna salió del `<th>` de la banda (un `<details>` por categoría, adentro del propio encabezado) y pasó
a una leyenda desplegable arriba de la planilla.** El rótulo de banda del estándar es chico, en mayúsculas
y sobre fondo oscuro (§5): quince conceptos no entran ahí sin romper el encabezado. Es la misma
información, en un solo `<details>` en vez de uno por categoría.

**EE x CATEG: las tres tablas de diferencias que tenía (activos en Rep. Categ. que no están en el
Tabulado / en el Tabulado que no están en Rep. Categ. / campo que no coincide en un empleado que está en
los dos) se fundieron en UNA planilla, con una fila por caso y una columna "Qué pasa" que dice de cuál de
los tres se trata.** Era la única forma de tener una sola barra, un solo buscador y un solo
`⬇ Exportar ▾` en la pantalla — antes cada tabla tenía la suya. Esta planilla **no lleva bandas ni fila de
TOTAL**, a propósito: compara campos de texto (puesto, centro de costo) y presencia en cada archivo, no
importes, y una fila de TOTAL ahí sería un número inventado. Sus chips: "Con diferencia" = el campo no
coincide entre los dos archivos; "Sin comparar" = el empleado está en un solo archivo; "Al centavo" y
"Dentro del margen" no aplican y salen en gris con su `title` (no hay importes que tolerar). Las dos
distribuciones (por puesto y por centro de costo) siguen abajo de la planilla, sin cambios.

**El rótulo de la fila de TOTAL pasó de "TOTAL GENERAL" a "TOTAL — N centros de costo"** en Rendimiento
vs Tabulado y Rendimiento vs Asiento, los dos controles que decían lo primero: es el mismo texto que usan
las otras diecisiete planillas del estándar (la pieza compartida lo arma solo a partir de `unitLabel`).

**De paso, se corrigieron tres bugs en la pieza compartida que afectan a los 21 controles, no sólo a
estos diez** (aparecieron al migrar, verificados con datos inventados):

1. **Cada solapa se dibujaba con el monto de diferencia fijo de $ 0,01 y no con el monto del cliente.**
   El borde de la app envuelve el render de la pantalla en `withTolerance()` (D-069), pero una solapa se
   dibuja recién cuando el analista la clickea, ya fuera de ese envoltorio. Con un legajo de $ 40 de
   diferencia y el monto del cliente configurado en $ 100, la tile del Resumen decía "sin diferencia" y
   la celda de la Planilla, al lado, salía en rojo para el mismo legajo. Se arregló capturando el monto
   una vez, en `renderResumenDetalle()`, y pasándolo a cada solapa al dibujarla.
2. **Las dos primeras celdas de la fila de bandas no tomaban el fondo de banda** (venía de la tanda 1, así
   que también corrige Acumuladores Ganancias): "IDENTIFICACIÓN" salía en blanco sobre gris claro —
   invisible— y la banda de al lado en blanco sobre blanco. Las reglas CSS de las columnas congeladas
   pintan por posición y ganaban por especificidad a las de la fila de bandas.
3. **El rótulo de la fila de TOTAL se pisaba con una suma al filtrar**, en los controles con una sola
   columna de identificación (GS Pers es el caso que lo hizo visible): "TOTAL — 5 legajos" tiene un
   número adentro, y el heurístico que decide qué celda es un importe lo tomaba por uno y lo pisaba con
   la suma de esa columna. Se arregló declarando el rótulo con una clase propia en vez de adivinarlo por
   el texto.

**También desaparecieron los colores de banda escritos a mano**: `CYAN_HDR`/`LILAC_HDR` de Brutos y GS
Pers, y los `rgba(...)` de los tres controles de Rendimiento. El tinte de banda sale ahora de la pieza
compartida — desaparece el violeta que no era de la marca.

**Cómo se verificó.** 68 asserts en `tests/vistaEstandar.test.js` y 92 pruebas de navegador en
`tests/e2e/loteMeta4.spec.js`, con un fixture nuevo (`tests/e2e/fixtures/loteMeta4.html`/`.js`) que monta
el run y el render reales de los diez controles con datos inventados (jugadores de Banfield). Se
capturaron, de cada una de las diez pantallas, la cantidad de filas y el total de cada columna ANTES y
DESPUÉS de migrar, y ningún número se movió salvo tres, todos explicados: el "# Difs" de NR (por el bug
1 de arriba, ahora coincide con el Resumen), la fila de TOTAL de Rendimiento vs Asiento (pasó de estar
adentro del cuerpo de la tabla al pie, con los mismos importes verificados a mano) y EE x CATEG (tres
tablas fundidas en una). Se miraron las diez pantallas en Chromium real, en los tres temas, con
capturas. **Lo que NO se pudo hacer: correr un control de punta a punta en la app entera.** La app
arranca en este entorno con un parche local que apunta las dos librerías del CDN a `node_modules` (no se
commitea), pero no hay ningún archivo de cliente en el repo con el cual llegar a una pantalla de
resultados por el camino del analista — Tabulado, reporte, mapeo de columnas y ejecución. Así que la
verificación es con fixture: el mismo `run()` y el mismo `render()` de cada control, en un navegador de
verdad, con datos inventados.

**Pendiente.** Willy no vio ninguna de estas decisiones antes de tomarlas — el PR queda en borrador
hasta que mire las diez pantallas en el navegador. Si alguna no le cierra (el rótulo de "Qué pasa" en
EE x CATEG, que los chips de generación salgan en gris en vez de ocultarse, u otra), se ajusta sin tocar
el resto del estándar.

**Detalle:** `js/ui/planillaPanel.js` (nuevo), `js/ui/tableTools.js` (`estadoDeFila()`,
`contarEstados()`, `createMarcasFilter()`), `js/ui/resultBlocks.js` (`renderResumenDetalle()`, el
descriptor `diff`/`bands`), `js/controls/brutos.js`, `js/controls/gsPers.js`, `js/controls/nr.js`,
`js/controls/rendVsTabu.js`, `js/controls/rendXEe.js`, `js/controls/rendVsAsiento.js`,
`js/controls/catXEmpleados.js`, D-069, D-073, D-074, D-077.

---

## D-079 — `js/ui/planillaPanel.js` es una pieza compartida nueva, no una reescritura

**Fecha:** 2026-08-20. **Contexto:** tanda 3 de `specs/vista-estandar-resultados.md` (§9, punto 3) — la
barra estándar y la planilla en las nueve pantallas del lote Axton/general. Decisión tomada sin Willy
presente.

La solapa Fichas ya tenía su pieza (`js/ui/fichaList.js`, D-077). La solapa Planilla, para los controles
que NO llevan ficha, no tenía la suya: cada control repetía a mano las mismas ~35 líneas —contar los
estados, chipificar, cruzar el filtro con la búsqueda, redibujar la tabla— y ahí es donde las 21 pantallas
volvían a divergir entre sí.

`renderPlanillaPanel()` es el gemelo de `renderFichasPanel()`: la misma barra (los cinco chips, el
buscador, `Marcas ▾`, el KPI, `⬇ Exportar ▾` último) pero sobre `renderRubroGrid()` en vez de sobre una
lista de tarjetas. El control declara sus columnas y en qué estado cerró cada fila (`estadoDe`); la pieza
cuenta, filtra y redibuja.

**Por qué archivo nuevo y no una extensión de `fichaList.js` o de `resultBlocks.js`:** la tanda 2 (lote
Meta4/Marval, 10 entradas) corre en paralelo, en otra rama, sobre controles que hoy tampoco llevan ficha.
Tocar una pieza compartida existente desde dos ramas a la vez es el escenario que se quiso evitar
—pisarse los cambios sin que ninguna de las dos ramas lo note hasta el merge—, así que la tanda 3 abre un
archivo propio en vez de modificar uno que la tanda 2 también puede estar tocando.

**Resuelto al integrar (2026-08-21).** La tanda 2 había abierto un `js/ui/planillaPanel.js` propio, con
el mismo nombre y otra forma de filtrar: dos archivos nuevos que se creían a salvo justamente por ser
nuevos. Al mergear quedó **una sola pieza**, con la unión de lo que cada lote necesitaba y la arquitectura
de la tanda 2 (la tabla se dibuja una vez y los chips ocultan filas), que es la que sostiene que el chip y
el buscador se crucen. Los 19 controles de los dos lotes usan esa pieza. El detalle, y el único punto de
comportamiento que cambia para el lote Axton, están en D-088.

**Detalle:** `js/ui/planillaPanel.js`, `js/ui/fichaList.js`, `js/ui/resultBlocks.js`, `js/ui/tableTools.js`,
D-074, D-077.

---

## D-080 — Dos bugs en piezas compartidas, encontrados al migrar la tanda 3, que afectan a los 21 controles

**Fecha:** 2026-08-20. **Contexto:** tanda 3 de `specs/vista-estandar-resultados.md`. No son decisiones de
diseño sino arreglos que aparecieron al migrar nueve pantallas y que valen para las 21, migradas o no
—se documentan como decisión porque cambian el comportamiento de una pieza que ya estaba en producción.

**1. `js/ui/tableTools.js` — `initShowMorePagination()` contaba la página sobre el índice original de la
fila, no sobre las que pasan el filtro.** Con una tabla larga y un filtro activo (buscador o chip de
estado), una fila que estaba en la posición 300 del archivo quedaba fuera de la primera página aunque
fuera la única que hacía match — no aparecía, y el botón "Mostrar todas" además se ocultaba porque su
condición miraba el filtro y no la cantidad visible: no había forma de llegar a esa fila desde la
pantalla. Ahora cuenta como ya lo hacía `initListPagination()` para la lista de fichas: la página se
arma sobre lo que pasó el filtro. Test de regresión con un fixture de 120 filas en
`tests/e2e/vistaEstandarLote.spec.js`.

**2. `css/results.css` — el rótulo de la segunda banda salía celeste sobre blanco cuando la planilla
tiene sólo DOS bandas.** La regla que fija el fondo de la 2ª columna congelada (`components.css`) le
ganaba por especificidad a la regla del rótulo de banda oscuro. Con tres bandas o más no se notaba porque
la banda siguiente no coincide con esa columna; con dos (Identificación + una), sí. Primer caso visto:
Variación Sueldos.

**Detalle:** `js/ui/tableTools.js`, `css/results.css`, `js/ui/resultBlocks.js`, D-074, D-077.

---

## D-081 — Tanda 3: dos desvíos deliberados respecto de la spec de la vista estándar

**Fecha:** 2026-08-20. **Contexto:** tanda 3 de `specs/vista-estandar-resultados.md`. Decisiones tomadas
sin Willy presente, a la espera de que las vea en pantalla.

**1. `Marcas ▾` queda a la izquierda del buscador, no a la derecha como pide el §3.** El piloto de la
tanda 1 (Acumuladores, ya mergeado) lo puso a la izquierda; la tanda 3 copia esa posición para que las 21
pantallas terminen iguales entre sí, que es el objetivo real del frente — más que hacer que cada tanda
cumpla la letra de la spec por separado. Si Willy prefiere el orden que dice el §3, el cambio es en un
solo lugar por pieza: `js/ui/fichaList.js` y `js/ui/planillaPanel.js`.

**2. En Variación entre quincenas (POP), la columna de valor hora no lleva TOTAL al pie.** El §5 de la
spec pide "TOTAL en todas las columnas de importe". Se descarta para esta columna porque sumar el valor
hora de legajos distintos no da un número que signifique algo (no es una masa que se pueda acumular como
un importe) y el pie que tenía el reporte antes de esta migración tampoco lo totalizaba. Queda comentado
en el código (`js/controls/popVariaciones.js`) como la excepción a la regla del §5.

**Detalle:** `specs/vista-estandar-resultados.md` §3 y §5, `js/ui/fichaList.js`, `js/ui/planillaPanel.js`,
`js/controls/popVariaciones.js`, D-074, D-077.

---

## D-082 — Tanda 6 de la vista estándar: EE x CATEG lleva cuatro solapas, no tres, y el corte de "carga masiva" queda sin confirmar

**Fecha:** 2026-08-21. **Contexto:** tanda 6 de `specs/vista-estandar-resultados.md` (§9 punto 6):
la ficha por legajo y la matriz campo × legajo ("Por campo") de EE x CATEG. Se construyó sobre la rama de
la tanda 2 (D-078) —la que fundió las tres tablas de diferencias de este control en una sola planilla—, y
entró a `main` después de ella, en la integración del 2026-08-21. Willy no vio ninguna de las cuatro
decisiones de abajo antes de que se tomaran.

**1. Cuatro solapas y no tres.** El §2 dice que un control lleva `Resumen · Fichas · Planilla`, nunca un
cuarto nombre para lo mismo, y el §8 anotaba que la tercera solapa útil de este control iba a ser la
matriz. Pero la tanda 2 ya había puesto ahí una planilla real (los casos uno por uno, con buscador,
exportar y las dos distribuciones por puesto y por CC colgando abajo), y esa planilla sigue sirviendo.
Se sumó "Por campo" como **cuarta** solapa en vez de reemplazar la planilla de la tanda 2.
**Alternativa descartada:** poner la matriz en el lugar de la planilla — se descartó porque hubiera sido
rehacer trabajo ya hecho y bueno, y porque la planilla y la matriz contestan preguntas distintas (una
lista los casos, la otra dice si un campo es un problema de la nómina entera). Es la única excepción a
"tres solapas iguales en los 21", y queda acotada por el JSDoc de `extraTabs` en
`js/ui/resultBlocks.js`: no es una puerta para que cada control invente las suyas, sólo entra la vista
que la spec le reconoce por nombre a un control en el mapa del §8.

**2. El corte de "esto es una carga masiva y no un empleado": un campo que no coincide en al menos un
tercio de los legajos comparados y en por lo menos 3 legajos.** Los dos números están en
`MASIVO_PROPORCION` / `MASIVO_MIN_LEGAJOS`, juntos, en `js/controls/catXEmpleados.js`. **Es un criterio,
no una medición — PENDIENTE: falta que Willy lo confirme** con un caso real (D-064); del diff no se
deduce por qué un tercio y no otra proporción, más allá de que el mínimo de 3 evita que "1 de 2" se lea
como carga masiva en un cliente chico.

**3. Los rótulos de campo en criollo (Puesto / Centro de costo / Departamento) reemplazan a
PUESTO/CENTRO_COSTO/DEPTO en toda la pantalla** — ficha, matriz y, de paso, la columna "Campo" de la
planilla de la tanda 2 (único cambio en esa planilla; el resto no se tocó). Antes cada vista tenía su
propio nombre de campo; ahora las tres comparten un solo catálogo (`CAMPOS` en
`js/controls/catXEmpleados.js`).

**4. El orden de la tira de conciliación de la ficha es una cascada restando** (campos del cruce − sin
comparar → comparados − coinciden → no coinciden), la gramática del §4, y no el orden en que se
enumeraron los cuatro números al pedir el control.

**El legajo que está en un archivo y no en el otro** sale "sin comparar" y su número grande es "—",
nunca 0 — la misma regla de D-073, aplicada acá.

**Pendiente de verificación:** `test:unit` en verde entero y el e2e completo en verde (201 passed, 3
skipped), revisado en Chromium real en los tres temas con el fixture del lote Meta4 — pero **no se pudo
abrir la pantalla del control dentro de la app entera**, porque hace falta un archivo real de cliente
para llegar por el camino del analista. Sigue sin generalizarse contra un caso real (D-064).

**Detalle:** `js/controls/catXEmpleados.js`, `js/ui/fichaList.js`, `js/ui/resultBlocks.js`,
`js/ui/tableTools.js`, `tests/catXEmpleadosControl.test.js`, `tests/e2e/eeCategFichas.spec.js`, D-064,
D-073, D-074, D-078.

---

## D-083 — Acreditaciones: el aviso de grupo pendiente se ve arriba de las tres solapas, no dentro de Planilla

**Fecha:** 2026-08-21. **Contexto:** tanda 8 de `specs/vista-estandar-resultados.md` (ficha por lista de
acreditación). Decisión tomada sin Willy presente (no estaba disponible), a confirmar.

**Qué se cambió:** el aviso de "grupo sin fecha de acreditación" (con el campo y el botón "Asignar") y la
lista de fechas ya asignadas a mano en la corrida (con "Deshacer") pasaron a vivir arriba de las tres
solapas — `Resumen · Fichas · Planilla` —, antes de `renderResumenDetalle()`. Antes vivían adentro de la
solapa Planilla.

**Por qué:** un grupo pendiente bloquea el export del `.xlsx`, así que resolverlo no puede depender de en
qué solapa esté parado el analista. Con la vista estándar la pantalla abre en Fichas cuando hay
diferencias — que es justo cuando suele haber un grupo pendiente sin resolver —, así que el aviso quedaba
adentro de una solapa que el analista no tenía por qué visitar.

**Alternativa descartada:** dejar el aviso donde estaba y replicarlo (o un resumen de él) también en
Fichas. Se descartó por duplicar la misma información en dos lugares con el riesgo de que se
desincronicen; un único aviso arriba de las solapas evita eso.

**Pendiente:** que Willy vea el nuevo lugar del aviso en pantalla y confirme que no molesta arriba de
Resumen, donde antes no aparecía nada de esto.

**Detalle:** `js/controls/acreditaciones.js`, `specs/control-acreditaciones-axton.md` ("Salida — la
app"), `tests/e2e/acreditacionesFicha.spec.js`, D-020, D-021.

---

## D-084 — Ficha por cuenta contable: el desglose por concepto se acumula en la misma pasada del asiento, no en una tabla aparte

**Fecha:** 2026-08-21. **Contexto:** tanda 7 de `specs/vista-estandar-resultados.md` (§9, punto 7) — la
solapa Fichas de los dos controles cuya unidad es la CUENTA CONTABLE: Asiento de Remuneraciones (FINADIET)
y Contabilidad Desglosada + Asiento (COTY).

**La alternativa descartada:** una tabla aparte con el desglose por concepto, cruzada contra las líneas
del asiento por una clave armada de nuevo (código de cuenta + centro de costo, en cada lado). Se descarta
porque el agrupamiento del asiento puede cambiar de un lado (por ejemplo, si se ajusta cómo se arma la
clave de una cuenta patrimonial) sin que cambie del otro, y ese desalineamiento no lo detecta nadie: los
totales de la cuenta siguen cerrando igual, porque son otro cálculo. Un desglose que muestra los conceptos
de la cuenta equivocada sumando a un saldo que no es el suyo es peor que no tener desglose.

**Lo que se hizo:** el desglose se acumula **adentro** de la misma entrada de la línea contable
(`e.conceptos` en `finadietAsiento.js`, `g.conceptos` en `contaDesglosada.js`), en la misma pasada que
acumula el DEBE y el HABER de esa cuenta. Así el desglose no puede desalinearse del saldo que dice
explicar: es aritméticamente el mismo número, partido por concepto. La clave del desglose es el **código**
del concepto de liquidación, no su nombre (regla general del proyecto) — dos grafías del mismo código
(`'Vacaciones'` / `'VACACIONES'`) se suman como un solo concepto en vez de partirse en dos líneas.

**El residuo se calcula y se muestra igual**, aunque por construcción tenga que dar siempre cero: es el
único lugar de la pantalla donde se vería si algún día el desglose y el saldo se desalinean — y esa clase
de error no se nota mirando los totales, que siguen cerrando. Piezas nuevas y compartidas por los dos
controles: `js/controls/cuentaConceptos.js` (el acumulador) y `js/ui/fichaCuenta.js` (la conciliación, la
tira, la tabla de detalle y la línea de contexto).

**De paso, en el Asiento de Remuneraciones (FINADIET):** las cuentas y los centros de costo que quedaron
SIN CLASIFICAR entran como ficha propia, en "Sin comparar", con saldo `—` (no `0,00`, porque no tienen
saldo) y una conclusión que dice qué cargar en el Paso 2. La alternativa descartada es no mostrarlos en
Fichas y dejar que el analista los encuentre en el Resumen: se descarta porque así hay exactamente una
ficha por cada unidad que cuenta el semáforo (`unitsTotal`), y las que no cerraron son exactamente las que
cuenta `unitsWithDiff` — verificado como assert en `tests/fichasCuentaContable.test.js`.

**Dónde vive el detalle.** `js/controls/cuentaConceptos.js`, `js/ui/fichaCuenta.js`,
`js/controls/finadietAsiento.js`, `js/controls/contaDesglosada.js`, `tests/fichasCuentaContable.test.js`
(123 asserts).

---

## D-085 — Contabilidad Desglosada: una cuenta sin código es "Sin comparar", no "Con diferencia", en las dos solapas del control

**Fecha:** 2026-08-21. **Contexto:** tanda 7 de `specs/vista-estandar-resultados.md`, control
`conta_desglosada`. Corrige un criterio de clasificación que había quedado mal en la tanda 3
(D-079/D-080/D-081).

**Lo que estaba mal:** la solapa Planilla (y, al construirla en esta tanda, la solapa Fichas) clasificaba
una cuenta sin código de la Contabilidad Desglosada como "Con diferencia" (`estadoDe: f => (!cierraTodo ||
!f.nro ? 'conDif' : 'centavo')`). No hay ninguna diferencia de **importe** que justifique el rojo: la línea
suma al asiento igual, y de hecho el balance cierra. Lo que falta es el **otro archivo** — el nombre de esa
cuenta no está en el Reporte de Cuentas de Redefinición del cliente —, que es literalmente la definición
del chip "Sin comparar" (§3 de la spec de la vista estándar). Y en ámbar nunca se lee como aprobada
(D-073): sigue siendo algo que hay que resolver en el Paso 2 antes de mandar el asiento, sólo que con el
nombre correcto de lo que le pasa.

**Se corrige en las DOS solapas** porque las dos leen el mismo archivo y no pueden clasificar la misma
cuenta distinto: `vistaAsiento()` y `vistaDesglosada()` (Planilla) y `estadoDeCuentaConta()` (Fichas) usan
ahora el mismo criterio. Con esto sale de `NO_APLICA_CONTA` la entrada `sinComparar` que decía "las tres
tablas salen del mismo archivo, así que no hay un lado que pueda faltar": esa justificación era falsa para
el asiento, que sí necesita un segundo archivo (el Reporte de Cuentas).

**Lo que no cambia:** el semáforo global del control (`summarizeContaDesglosada`, `unitsTotal` /
`unitsWithDiff`) no se tocó — sigue contando una cuenta sin código dentro de `unitsWithDiff` cuando el
asiento no cierra. Lo que cambió es sólo la etiqueta con la que cada chip y cada ficha describen esa cuenta
en pantalla, no el cálculo del semáforo (CLAUDE.md: el color del semáforo nunca sale del estado por fila).

**Dónde vive el detalle.** `js/controls/contaDesglosada.js` (`estadoDeCuentaConta`, `vistaAsiento`,
`vistaDesglosada`, `NO_APLICA_CONTA`), `specs/conta-desglosada-asiento.md`, D-073, D-079.

---

## D-086 — Tanda 4 de la vista estándar: ficha de legajo × concepto en NR, Novedades vs Liquidación y Variación Conceptos

**Fecha:** 2026-08-21. **Contexto:** tanda 4 de `specs/vista-estandar-resultados.md` (§9), los tres
controles donde la unidad es el legajo y adentro hay varios conceptos. Usa `js/ui/fichaList.js`, la pieza
que salió de la tanda 1 (D-077); no se escribió ninguna ficha nueva. Willy no estaba disponible mientras se
hizo el trabajo (de madrugada): las seis decisiones de la sección 3 quedan tomadas y a la espera de que las
confirme viéndolas en pantalla.

**1. Qué va adentro de cada ficha.**

- **Control NR**: la tira es `Reporte NR → Tabulado → Diferencia comparada (invertida) → A revisar · N de
  M conceptos (residuo)`. El detalle trae un renglón por concepto que ese legajo liquidó, con su CÓDIGO,
  el Tabulado, el Reporte NR y la diferencia; verde suave lo que el Tabulado tiene de más, rojo suave lo
  que tiene de menos. Las marcas —en la tarjeta como pills (tope de 6, "+N más") y en `Marcas ▾`— son los
  conceptos que el legajo liquidó.
- **Novedades vs Liquidación**: la tira es `Pedido → Comparado · N de M → Liquidado (invertida) → Δ
  importe → Δ cantidad`. Las dos diferencias van separadas porque la cantidad no es plata y no se mide
  con el monto de diferencia del cliente. El detalle son ocho columnas (concepto con código, cómo cerró y
  por qué, las dos medidas de los dos lados y las dos diferencias), con las cuatro bandas del cruce juntas
  en una sola tabla. Marcas: sin contraparte, liquidado sin novedad, no se pudo comparar, nada comparado,
  comparado por una sola medida, esperado que no llega a la liquidación, sin liquidación en el mes, dato
  del totalizador.
- **Variación Conceptos**: la tira es `<período anterior> → <período actual> (invertida) → Variación · N
  conceptos (residuo)`. El detalle trae el concepto con código, el escalón (`100 % → 70 %`, sólo si el
  control detectó una escala), los dos períodos, la variación y el %. Marcas: bajó de escalón sin causa
  visible / con licencia cargada, subió de escalón, alta, baja, concepto nuevo, dejó de liquidar, con
  licencia o ausencia.

**2. La diferencia de un legajo se suma sólo sobre lo comparable, nunca como la resta de los dos
totales.** En NR, restar el total del Reporte NR menos el total del Tabulado cuenta como cero el lado que
falta: un legajo con un importe liquidado en un concepto que el Tabulado no informa salía con una
diferencia negativa por ese mismo importe, cuando lo que corresponde decir es "no se puede comparar". La
tira ahora suma sólo los conceptos donde los dos lados tienen dato (`Diferencia comparada`); los dos
totales de arriba de la tira siguen siendo cada uno el de su propio archivo —eso es lo que el analista
compara a simple vista—, y lo que quedó sin comparar se dice en la conclusión: el importe, de qué lado
está, y que no entra en la diferencia. Es la regla `null` no es `0` de `CLAUDE.md` aplicada a un total en
vez de a un valor suelto.

**3. Seis decisiones tomadas sin Willy, a confirmar:**

1. **El importe grande de la tarjeta ("A revisar").** En NR y en Novedades es la suma en valor absoluto
   de las diferencias que pasan el monto del cliente — el mismo número que totaliza el tile "Diferencia
   total" del Resumen —, no el neto. Un legajo con +12.000 en un concepto y −12.000 en otro tiene neto
   cero y dos conceptos mal, y ése es el caso que la ficha existe para mostrar. En Variación Conceptos el
   importe grande sí es el neto con signo, porque ahí la pregunta es "cuánto se movió", no "cuánto hay
   que revisar".
2. **El rojo del importe lo pinta el monto, no la severidad del caso.** Un legajo de Novedades cuya única
   diferencia son unas horas de más o de menos tiene $ 0,00 para revisar, y un 0,00 en rojo se lee como
   una contradicción: ese caso queda en ámbar.
3. **El orden de la tira en Variación Conceptos es anterior → actual → variación**, aunque el pedido
   original decía "el período anterior, la variación y el actual": la variación queda última porque es
   el residuo —lo que hay que mirar— y así la resta cierra a la vista, en el mismo orden que las otras dos
   fichas de esta tanda.
4. **Novedades: el legajo cuyas novedades son todas conceptos declarados "no llega a la liquidación" cae
   en "Sin comparar" (ámbar)**, aunque el semáforo lo deje afuera del numerador por la excepción de D-070.
   No es una contradicción entre la ficha y el semáforo: el chip de la ficha dice cómo cerró el caso, el
   semáforo dice si hay que revisarlo. La ficha lo aclara en el badge y en la conclusión para que no se
   lea como un error.
5. **Variación Conceptos: la barra de Fichas no lleva `⬇ Exportar ▾`.** En ese control el exportar y el
   🖨 Imprimir / PDF ya están arriba de las solapas y valen para las dos, así que sumar otro exportar en
   la barra de Fichas pondría dos botones de exportar en la misma pantalla — justo lo que el estándar
   viene a sacar (§3). Se resuelve solo cuando la barra de ese control se migre a la vista estándar
   (tanda 3, PR #182).
6. **La ficha de Novedades muestra el bruto y la unidad organizativa del legajo.** Es la pantalla del
   analista de Payroll, no un archivo que sale hacia Finanzas (D-020), así que no aplica la restricción
   de "sólo lo necesario para pagar".

**Nombres elegidos para no chocar con los PR abiertos.** Este PR sale de `main` mientras hay dos PR sin
mergear que tocan los mismos archivos: #181 (tanda 2, incluye `nr.js`) y #182 (tanda 3, incluye
`novedadesLiquidacion.js` y `variaciones.js`). Se evitó a propósito reusar los nombres que esos PR
introducen (`estadoDeFila`, `estadoDeNovedad`, `estadoDeVariacion`, `NO_APLICA_NOV_LIQ`,
`NO_APLICA_VARIACION`, `renderPlanillaPanel`); acá quedan `estadoDeFichaNr`,
`estadoDeNovedadFicha`/`estadoDeFichaNovLiq`, `estadoDeFichaVariacion`, `NO_APLICA_FICHA_NL` y
`NO_APLICA_FICHA_VAR`, para que un merge no deje dos declaraciones iguales.

**Pendiente.** Las seis decisiones de la sección 2 esperan que Willy las vea en pantalla; si alguna no le
sirve así, se ajusta sin tocar el resto de la ficha.

**Detalle:** `js/controls/nr.js` (`buildFichasNr`), `js/controls/novedadesLiquidacion.js`
(`buildFichasNovLiq`), `js/controls/variaciones.js` (`buildFichasConceptos`), `js/controls/tabCodes.js`
(`codeOfColumn`), `js/ui/fichaList.js`, `tests/fichasLegajoConcepto.test.js`,
`tests/e2e/fichasLegajoConcepto.spec.js`, D-070, D-073, D-074, D-077.

---

## D-087 — Tanda 5 de la vista estándar: qué números muestra la ficha de Agrupadores y por qué las dos tablas de Rendimiento vs Tabulado son distintas


**Fecha:** 2026-08-21. **Contexto:** tanda 5 de `specs/vista-estandar-resultados.md` (§4 y §8) — la
solapa Fichas de Cruce por Agrupadores y de Rendimiento vs Tabulado, los dos controles cuya unidad no
es "un legajo con sus conceptos". Willy no estaba disponible para las decisiones de abajo: quedan
tomadas y a la espera de que las confirme viéndolas en pantalla.

**1. Agrupadores: la ficha muestra dos diferencias distintas, y el importe grande es la TOTAL, no la
neta.** La **neta** es Nómina Maestra menos Archivo Resumen, la resta simple — puede compensar un
agrupador con +100 con otro en −100 y salir 0. La **total** es la suma, en valor absoluto, de la
diferencia de los agrupadores que superan el umbral — no compensa nada, porque dos agrupadores que no
cierran son dos discrepancias reales, no una que se cancela con la otra. El importe grande de la
ficha cerrada es la total, porque es exactamente lo que ese legajo le aporta al `diffTotalAmount` que
ya suma el semáforo: así el KPI de la barra ("Σ diferencia") y el número que ve el analista en la
ficha son el mismo número. Las dos se muestran en la tira, una al lado de la otra, para que se vea la
diferencia entre ambas y no sólo la que "ganó".
   - Alternativa descartada: mostrar sólo la neta, que es la resta más intuitiva de leer. Se
     descarta porque dejaría un legajo con dos agrupadores mal —uno para arriba y otro para abajo,
     compensados— con un importe grande de 0 o cercano a 0, escondiendo justo el caso que hay que
     revisar.

**2. Agrupadores: la ficha NO lleva las dos tablas de "cómo debería ser / cómo salió" del §4 de la
spec.** Se evaluó incluirlas como en el resto de las fichas con cascada, pero en este control los dos
lados de la comparación —Nómina Maestra y Archivo Resumen— ya son dos columnas del detalle por
agrupador, de abajo. Poner arriba dos tablas con esos mismos dos números, sumados en una sola fila
cada una, sería la misma tabla dos veces sin agregar nada que el detalle no diga ya.
   - Alternativa descartada: las dos tablas con un solo renglón (el total Nómina y el total Resumen).
     Se descarta por redundante — PENDIENTE: si a Willy le sirve tenerlas igual como ancla visual, se
     agregan.

**3. Rendimiento vs Tabulado: las dos tablas de arriba son asimétricas, a propósito.** A la izquierda,
el Tabulado abierto concepto por concepto con su código — es de ahí que sale cada peso, y es la única
fuente que se puede auditar así. A la derecha, el Reporte de Rendimiento por categoría — es todo lo
que ese archivo informa, no hay una versión más abierta. La comparación categoría por categoría, con
la diferencia al lado de cada una, se hace en la tabla de detalle de abajo y no arriba.
   - Alternativa descartada: armar la tabla de la derecha también por concepto, repitiendo el mismo
     total en las categorías que aplican. Se descarta porque el Reporte de Rendimiento no informa por
     concepto — se estaría mostrando un desglose que el archivo de origen no tiene.

**4. `runRendVsTabu()` guarda el Tabulado abierto por concepto y por centro de costo (`tByCode`).** No
es una cuenta nueva: es la misma suma que ya se calculaba, guardada antes de acumularse en la
categoría. La clave es `categoría|código` y no sólo el código, porque un mismo código de concepto
puede estar configurado en dos categorías distintas (D-039) y perder la categoría colisionaría dos
conceptos distintos en una sola clave. Una corrida vieja no trae este campo, y la tabla de la ficha lo
dice explícitamente en vez de completar con ceros — el default silencioso que `CLAUDE.md` prohíbe.
   - Por qué no estaba antes: nada lo consumía. La pantalla vieja del control mostraba las cinco
     categorías ya sumadas, y de los conceptos sólo la LISTA de qué columnas del Tabulado alimentan a
     cada una (la que hoy es la leyenda del encabezado) — nunca el importe de cada concepto en cada
     centro de costo. La ficha es lo primero que necesita ese número.

**5. Agrupadores: un legajo que está en un solo archivo no pinta ningún renglón en rojo, aunque el
cruce le marque `tieneDiff` en todos sus agrupadores.** `tieneDiff` en `runMatching()` es cómo el
cruce marca "no hay con qué comparar", no "hay una diferencia real" — y pintar esos renglones en rojo
se leería como que sí la hay. La regla es la misma de D-073: sin el otro lado, el estado es "Sin
comparar", nunca un grado de cierre. La ficha lo dice en el badge ("No está en el archivo Resumen" /
"No está en la Nómina Maestra") y en la conclusión, y el detalle deja esos renglones sin tono.

**Verificación.** 37 asserts en `tests/fichasAgrupadorCc.test.js` (sumado a `test:unit`) y 14 pruebas
de navegador en `tests/e2e/fichasAgrupadorCc.spec.js`, con dos fixtures nuevos — el mismo `run()` y
`render()` de cada control, con datos inventados. Entre los asserts, uno prueba en el propio código
que la suma de la diferencia de todas las fichas de un control da el mismo `diffTotalAmount` que el
semáforo, que es el bug que ya se pagó una vez con el denominador contado en la unidad equivocada
(D-074 §"unitsTotal"). Verificado en Chromium, tres temas. **No se corrió contra ningún archivo de
cliente real** — no hay uno en el repo con el que llegar a esta pantalla por el camino del analista.

**Detalle:** `js/controls/agrupadores.js` (`buildFichasAgrupadores`, `estadoDeLegajo`), `js/controls/rendVsTabu.js`
(`buildFichasRendVsTabu`, `estadoDeCentroDeCosto`, `tByCode`), `js/ui/fichaList.js`, `css/results.css`,
D-039, D-073, D-074, D-077.


---

## D-088 — Integrar siete tandas que corrieron en paralelo: una sola pieza para la Planilla, y qué quedó esperando a Willy

**Fecha:** 2026-08-21. **Contexto:** las tandas 2 a 8 de `specs/vista-estandar-resultados.md` las
escribieron siete sesiones que corrieron en paralelo de madrugada, sin verse entre ellas, cada una con
su PR en borrador y su CI en verde. Integrarlas fue un trabajo propio, con tres choques que ninguna de
las siete podía ver sola.

### 1. `js/ui/planillaPanel.js` existía DISTINTO en dos ramas

La tanda 2 y la tanda 3 crearon **las dos** un `js/ui/planillaPanel.js`, con el mismo nombre y la misma
intención —la solapa Planilla como pieza compartida—, cada una convencida de que un **archivo nuevo** no
se pisaba con nadie (D-079 lo dice explícitamente). Eran 353 líneas de diferencia, y no era sólo estilo:
las dos filtran distinto.

- **Tanda 2:** dibuja la tabla **una vez** y los chips **ocultan filas** (`tools.setFilter`).
- **Tanda 3:** **re-dibuja** la tabla con la selección adentro en cada cambio de filtro.

**Quedó una sola pieza, con la arquitectura de la tanda 2 y la unión de lo que cada lote necesitaba.**
El motivo no es prolijidad: `initSearchCombobox()` reescribe el `innerHTML` del buscador, así que con la
tabla re-dibujada **cada click en un chip le borraba al analista lo que había tipeado**. Dibujando una
vez, el chip y el buscador son dos ejes que se cruzan — que es justo lo que la tanda 2 había arreglado a
propósito en `wireTableTools` (D-078) y dejado escrito como test.

Lo que aportó cada lado a la pieza única:

| De la tanda 2 | De la tanda 3 |
|---|---|
| la tabla se dibuja una vez, los chips ocultan filas | `columns` como función de las filas (ocultar la columna sin valores) |
| `beforeTable` / `afterTable` (leyendas y notas alrededor de la tabla) | `footnote`, que sigue al filtro ("Mostrando 23 de 514…") |
| `bands: false`, `empty`, `stickyCols`, `col1Width` | `emptyText` cuando el filtro no deja ninguna fila |
| `reporteColumns()` y `NO_APLICA_REPORTE` (los tres "Generar Reporte") | `mag: true` → `.rb-magcell`, que es de donde el KPI cuenta |
| el `Marcas ▾` compartido de `tableTools.js` | `sortable` (sólo Variaciones, donde ya existía) |

`sortable` es el único que no entra tal cual: la tanda 3 lo hacía re-dibujando. Acá **reordena moviendo
las `<tr>` que ya están** y reordena `dataRows` en el mismo movimiento, para no cortarle el hilo al
buscador, a la paginación ni al TOTAL de la selección — y para que "los primeros 50" sean los del orden
nuevo.

**Lo que esto cambia en pantalla, y hay que confirmar:** en las **nueve pantallas del lote Axton**, hasta
esta integración un click en un chip borraba el texto del buscador; ahora el buscador sobrevive y el chip
filtra adentro de lo buscado. Es el comportamiento que la tanda 2 eligió a propósito para sus diez
pantallas y el que hace que las diecinueve se comporten igual, pero **no lo confirmó Willy**: si prefiere
que el chip limpie la búsqueda, se cambia en un solo lugar.

### 2. Funciones duplicadas, una por cada par

Ninguna es un criterio distinto: son la misma cuenta escrita dos veces porque las ramas no se veían.

| Duplicado | Quedó | Por qué |
|---|---|---|
| `buildPlanillaRows()` y `estadoDeLegajo()` de Agrupadores, **copiadas textualmente** de la tanda 3 por la tanda 5 | una sola | byte por byte idénticas; lo avisó el propio PR de la tanda 5 |
| `estadoDeLegajoNr()` (tanda 2, planilla) y `estadoDeFichaNr()` (tanda 4, ficha) | `estadoDeLegajoNr()`, y la usan las dos solapas | mismo orden de severidad y las dos se quedan sólo con los conceptos que ese legajo liquidó. Si contaran distinto, la misma pantalla se contradiría |
| `conceptosConValor()` (tanda 2) y `conceptosConValorNr()` (tanda 4) | `conceptosConValor()` | idénticas; así el `Marcas ▾` de las dos solapas ofrece lo mismo |
| `estadoDeCentroDeCosto()` (tanda 5) contra `estadoDeFila()` de `tableTools.js` (tanda 2) | `estadoDeFila()` | la tanda 5 ya había anotado que era esa función; la ficha y la fila del mismo CC no pueden caer en chips distintos |
| `marcasDropdown()` local (tanda 3, en `planillaPanel`; y el de `fichaList`) contra `createMarcasFilter()` (tanda 2, en `tableTools`) | `createMarcasFilter()` | un solo desplegable `Marcas ▾` para las 21 pantallas, con un solo `data-marca-filter` |
| el `Orden ▾` que se veía pero no ordenaba: **lo encontraron y arreglaron por separado las tandas 5 y 8** | el de la tanda 8 | el mismo arreglo con otros nombres de variable |
| `searchLabel` / `searchPlaceholder` en `fichaList.js`: lo agregaron **las tandas 5, 7 y 8** | el de la tanda 8 | la misma opción, con tres comentarios distintos |
| `componentCols` local (tanda 2, dos veces) contra `COMPONENT_COLS` de módulo (tanda 5) | `COMPONENT_COLS` | el mismo filtro derivado de `COLS` |

### 3. La numeración de DECISIONS estaba pisada

Siete ramas numeraron a partir de lo que veían en `main`, así que **D-078 lo usaban cuatro tandas y
D-081 tres**. Renumerado por orden de merge, sin tocar el contenido de ninguna entrada, y con las
referencias arregladas en el código, en las specs, en el CHANGELOG y en `docs/pruebas-pendientes.md`:

| Tanda | Numeraba | Quedó |
|---|---|---|
| 2 | D-078 | **D-078** (sin cambio) |
| 3 | D-078, D-079, D-080 | **D-079, D-080, D-081** |
| 6 | D-079 | **D-082** |
| 8 | D-081 | **D-083** |
| 7 | D-081, D-082 | **D-084, D-085** |
| 4 | D-078 | **D-086** |
| 5 | D-081 | **D-087** |

### Lo que git resolvió solo y estaba mal

Vale anotarlo porque no dio conflicto y no lo habría visto nadie: al mergear la tanda 5, el auto-merge
**se comió el `tByCode` de `runRendVsTabu()`** —el Tabulado abierto concepto por concepto— porque la
tanda 2 había reescrito ese tramo. La ficha por centro de costo quedaba con su tabla de conceptos vacía.
Lo agarró `tests/fichasAgrupadorCc.test.js`, que es exactamente para lo que sirve tener la regla escrita
como assert. Después de eso se verificó, rama por rama, que cada línea de código que cada una agregaba
esté en el árbol integrado o sea uno de los duplicados de arriba.

### Ningún número se movió

`unitsTotal` / `unitsWithDiff` se siguen contando en la unidad que declara cada control y el color sigue
saliendo de `computeSemaforoStatus()`. Los tests que se rompieron con un merge se entendieron antes de
tocarlos: los nueve casos fueron **selectores de e2e**, no cálculos — filas contadas sobre el DOM en vez
de sobre lo visible (la pieza unificada oculta en vez de rehacer), barras que ahora son dos porque el
control ganó su solapa Fichas, un atributo de desplegable que pasó a ser el compartido, y un tile del
Resumen que hay que ir a buscar a su solapa porque el control **ahora abre en Fichas** cuando terminó con
diferencias (§2) — eso último es lo que la tanda 2 había dejado pendiente "para cuando cada control tenga
su ficha", y la tanda 4 se lo dio a NR, Novedades y Variación Conceptos.

**Detalle:** `js/ui/planillaPanel.js`, `js/ui/fichaList.js`, `js/ui/tableTools.js`,
`js/controls/nr.js`, `js/controls/agrupadores.js`, `js/controls/rendVsTabu.js`,
`js/controls/variaciones.js`, `js/controls/novedadesLiquidacion.js`, D-074, D-077, D-078 a D-087.

---

## D-089 — Tanda 1 del tablero del Resumen: el contrato de `summary.resumen`, el rubro causante de Netos, y qué se decidió sin Willy

**2026-08-21.** Primera tanda de `specs/vista-estandar-resumen.md`: el hero del Resumen del run
(`buildHeroHtml()`) pasa a ser el tablero de `docs/handoff-resumen-netos.md` —3a para un run de un
control, 3b para uno de varios—, con Control de Netos como piloto publicando todos los campos. Las
tandas 2 a 6 cablean los otros 20 controles y no vuelven a tocar el tablero.

### El contrato: `summary.resumen`, y quién decide qué

El tablero se escribe UNA vez (`js/ui/controlsResults.js`) y cada `summarize` publica los cortes en
`summary.resumen`, armados por `js/controls/resumenStats.js`. La línea que divide las dos piezas es
la que importa: **`resumenStats` agrupa y suma; nunca decide quién tiene diferencia.** Eso ya lo
decidió el control con su tolerancia, y el helper recibe las filas ya elegidas (`rows`) más el
universo evaluado (`allRows`, sólo para el denominador de cada grupo). Si el helper volviera a
comparar contra una tolerancia, el tablero podría contar distinto que la tarjeta del checklist del
mismo run.

Tres detalles del contrato que no son obvios y ya se pagaron una vez cada uno en otro lugar del repo:

- **Un bloque que no aplica queda DECLARADO, no ausente.** `notApplicable: ['signed', 'cause', …]`
  distingue "este control no tiene lados" de "alguien se olvidó de cablear los lados". Es lo que
  hace que el candado de CI pueda reconocer como migrado a un control que no cruza nada (los tres
  "Generar Reporte", Acumuladores), y un nombre de bloque inventado corta con error en vez de
  ignorarse.
- **`unitKeys` son objetos, no strings.** `{ key, label, amount, group }`. Con la clave pelada,
  "los legajos que aparecen en varios controles" no podía mostrar nombre ni importe, y el corte por
  empresa cruzando controles tenía que sumar conteos de varios controles — que es contar cinco veces
  al mismo legajo. Con el grupo viajando en la clave, esa unión es exacta.
- **Nombre y empresa se escapan en el helper, una sola vez.** Vienen de un Excel de un tercero y el
  tablero los inserta tal cual. Con el escape repartido entre el helper y la pantalla, un `&` de un
  apellido salía como `&amp;amp;`. Está escrito como assert.

### El puente de Netos: cierra, y por eso el tercer paso va con signo

El handoff describe el tercer bloque del puente ("+ Sin explicar") como *"bruto, sumando los dos
signos"*, y a la vez pide que los cuatro pasos cierren exacto contra la fila TOTAL de la Planilla.
Las dos cosas juntas no se pueden: en el mock todos los residuos son positivos y la diferencia no
se ve. **Gana que cierre**: el paso 3 muestra la suma CON SIGNO (por legajo vale
`netoAjustado = netoTeorico + explicado + residuo`), y el bruto —los dos signos sumados— lo dice el
bloque "Para qué lado", que es donde significa algo. La nota del bloque pasó a "neto de los dos
signos". Un puente que no cierra hace que el analista descarte la pantalla entera.

Y entran **sólo los legajos comparables**: el legajo sin neto liquidado no se resta contra nada, se
informa aparte con su importe (`bridge.uncompared`). Es D-086 aplicado acá.

### El rubro causante de Netos: las marcas del control, no la cascada

El corte "Qué rubro la causa" es el único campo de esta tanda que pedía criterio nuevo, y se resolvió
por el lado conservador. **El residuo no se puede descomponer en rubros a partir de la cascada**: la
cascada es justamente lo EXPLICADO, así que decir "horas extras causa la diferencia" cuando las horas
extras son lo que el control ya explicó dice lo contrario de lo que pasó — y una frase de diagnóstico
equivocada es peor que ninguna. Lo que sí es una causa son las marcas que el propio control detecta y
que mueven el neto teórico, en este orden: **básico fuera de escala**, **tope de aportes sin
declarar** (sólo si el control corrió sin tope), **perfil de jubilado sin confirmar**. Todo lo demás
va entero a "Sin identificar", con su banda rayada.

La consecuencia hay que decirla: en un run donde no se movió ningún parámetro, casi todo cae en "Sin
identificar" y la card no se dibuja (con cero rubros atribuidos se reduciría a una sola fila, que es
el riesgo 1 del handoff). En un run donde sí se movió un parámetro —el caso que el handoff describe—
las marcas se prenden en masa, que es exactamente la señal. **Queda para que Willy lo mire en
pantalla**: si prefiere que el rubro salga del concepto que más se movió en el mes, es otra regla y la
tiene que firmar él.

### La escala de severidad: tres zonas, y el verde no tiene ancho

`computeSemaforoStatus()` sólo da 'ok' con CERO unidades con diferencia, así que el verde es un punto
y como zona no tiene ancho. El handoff lo dibuja igual con el ancho de un paso del umbral (en su mock,
verde y amarillo miden 5,7 % cada uno = 2 % sobre un eje de 35 %), así que se dibuja así: verde con el
ancho de un paso, amarillo de 0 al umbral, rojo todo lo que sigue, y el marcador descuenta el
corrimiento del verde para caer en la zona que le toca. **En ningún lugar del tablero hay un 2 %
escrito**: el corte, el color y la leyenda salen del umbral del cliente.

### Las conclusiones en caja: sólo las aritméticas

Se generan la concentración ("25 legajos (21,6 % de los casos) concentran el 83,8 % de la plata"), el
conteo de grupos arriba del corte, la cobertura del corte por causa y la comparación con el mes
anterior. **Las de diagnóstico no** ("no es una empresa sola, es el cálculo", "parece un parámetro que
no se aplicó"): son el punto 5 del §7 de la spec y las define Willy sobre casos reales.

### El pre-filtro del Detalle: se pide la intención, no el valor

"Ver los N →" desde un corte deja el Detalle filtrado. El valor del chip **no es el mismo en todos los
controles** —la vista estándar usa `conDif` (`js/ui/tableTools.js`) y Netos, que tiene su propio
select, usa `diferencia`—, así que el tablero pide la intención (`data-hero-prefilter="conDif"`) y
`applyDetailPrefilter` la resuelve contra las opciones que ese control realmente tiene. Con el valor
cableado, el pre-filtro funcionaba en un control y en los otros no hacía nada, en silencio. Dos
cuidados más: se busca sólo en el panel VISIBLE (`initTabs` deja los paneles ya renderizados en el DOM,
ocultos, y filtrar una tabla invisible es peor que no filtrar), y si el panel abierto no tiene filtro
de estado se activan las otras solapas hasta encontrarlo — la planilla de varios controles se renderiza
recién al activarla.

### El candado de CI

`tests/resumenContract.test.js` recorre el `CONTROL_REGISTRY` y falla si un `summarize` no publica
`resumen`. La lista de excepciones arranca con los 20 no migrados, con su tanda escrita, y **también
falla si una excepción ya no hace falta**: así se achica sola cuando una tanda migra su lote, sin que
nadie se acuerde de limpiarla. Cuando quede vacía protege a los controles futuros. La receta de
`.claude/skills/nuevo-control/` ganó el 6º punto de integración, que es el candado blando.

### Lo que cambió de copy, y lo que no cambió de números

**Ningún cálculo ni conteo se movió.** `unitsTotal`/`unitsWithDiff` se siguen contando en la unidad que
declara cada control, el color sigue saliendo de `computeSemaforoStatus()`, no se suman `unitsTotal`
entre controles (`groupSummariesByUnit`/`unitsMax` siguen mandando) y `touchedByRed` es una unión de
claves. Lo que cambió entero es el copy: el hero decía "116 legajos con diferencias" y el tablero dice
"No liberar la liquidación" con el número al lado. Por eso `tests/heroUnitNaming.test.js` se reescribió
—las siete reglas son las mismas, las frases son otras— y en un run de varios controles el conteo por
unidad vive en la tarjeta de cada control, que es donde no se pueden mezclar dos unidades.

Dos campos nuevos y opcionales en `summary`: `unitsUncompared` (el KPI "Sin comparar", que el handoff
pide y no existía) y `resumen`. Un control que no los publica no muestra ese KPI ni esos bloques.

**Detalle:** `js/controls/resumenStats.js`, `js/ui/controlsResults.js`, `css/results.css`,
`js/controls/controlNetos.js`, `tests/resumenStats.test.js`, `tests/resumenContract.test.js`,
`specs/vista-estandar-resumen.md`, `docs/handoff-resumen-netos.md`, D-020, D-060, D-069, D-074, D-086.

## D-090 — Tanda 2 del tablero del Resumen: la clave de unidad del centro de costo se unifica por nombre entre Rendimiento vs Tabulado y Rendimiento vs Asiento

**2026-08-22.** Tanda 2 de `specs/vista-estandar-resumen.md` (Cruce Meta4/Marval): brutos, gs_pers,
nr, rend_vs_tabu, rend_x_ee y rend_vs_asiento publican `summary.resumen`. La única decisión de esta
tanda que no tenía una alternativa obvia es la clave de unidad de los dos controles con unidad `'cc'`.

### El problema

El corte cruzado de 3b (§4/§8 de la spec) necesita que dos controles que miden el mismo centro de
costo armen la MISMA clave, igual que `makeLegajoKey(mapping.legajoKeyMode)` hace para legajo — pero
no hay equivalente para CC: cada control matchea contra su propia fuente con su propio criterio.
**Rendimiento vs Tabulado** matchea contra el Tabulado por código primero, nombre de respaldo,
puertas adentro. **Rendimiento vs Asiento** matchea contra la CONTA sólo por nombre puertas adentro
(no tiene código de CC propio del lado de la CONTA). Son dos motores de matching distintos y **eso no
cambia** con esta tanda — lo único nuevo es la clave que cada uno expone hacia AFUERA, para el corte
cruzado.

### La decisión

La clave externa (`unitKeys`, usada por `crossControl`) se arma igual en los dos controles:
`normCCName(ccName) || normCCCode(ccCode)` — nombre primero, código como respaldo si el nombre viene
vacío. `normCCName` ya existía en los dos módulos, sin cambios (saca acentos, minúsculas, espacios).
`normCCCode` (quita ceros a la izquierda) ya existía en `rendVsTabu.js`; esta tanda le agregó el
gemelo en `rendVsAsiento.js`, donde antes no hacía falta porque ese control nunca compara por código
puertas adentro.

Se eligió **nombre primero** porque es el único campo que las dos fuentes traen siempre parejo (la
CONTA de Rendimiento vs Asiento no tiene código de CC); usar código primero hubiera dejado sin clave
común a cualquier corrida donde ese control no lo tuviera. El costo es el que ya paga
`rendVsAsiento.js` puertas adentro: dos CC con el mismo nombre normalizado (typo, sucursal repetida)
matchean como uno solo en el corte cruzado. No se armó una tabla de equivalencias de CC porque no la
pidió nadie todavía y no hay con qué poblarla.

Test que fija el contrato: `tests/resumenCruceMeta4.test.js`, el assert "arman la MISMA clave" — arma
el mismo CC con tilde de un lado ("Administración") y sin tilde del otro ("Administracion") y verifica
que las dos claves coincidan.

### Limitación que queda (no es un bug de esta tanda)

`rendVsTabu.js` no guarda, hoy, la lista de centros de costo que están en el Tabulado y no aparecen en
el Rendimiento — sólo la inversa (`sinTabData`, CC del Rendimiento sin Tabulado). Su puente del
Resumen sólo puede informar "sin comparar" en esa única dirección. `rendVsAsiento.js` sí tiene las dos
direcciones (`ccsSoloEnConta` ya existía de antes) y su puente cubre las dos. No se agregó la lista
que falta: es una limitación preexistente del control, no algo que esta tanda tenía que resolver.

**Detalle:** `js/controls/rendVsTabu.js`, `js/controls/rendVsAsiento.js`, `tests/resumenCruceMeta4.test.js`,
`specs/vista-estandar-resumen.md` §4, D-086, D-089.
---

## D-091 — Tanda 3 del tablero del Resumen: Agrupadores deja abierto el signo (§7.6), Variación Conceptos no, y el puente de POP es de conteos

**Fecha:** 2026-08-22. **Contexto:** tanda 3 de `specs/vista-estandar-resumen.md` (§6): los cinco
controles del lote Axton/temporales (agrupadores, novedades_liquidacion, variaciones_sueldos,
variaciones_conceptos, pop_variaciones) publican `summary.resumen`. Willy no estaba disponible
mientras se hizo el trabajo: las decisiones de abajo quedan tomadas y a la espera de que las
confirme viéndolas en pantalla.

**1. `resumenStats.js`: el Map interno de la diferencia con signo ya no se apaga cuando 'signed' es
`notApplicable`.** Antes, `if (diff && aplica('signed'))` acoplaba el insumo compartido (`signedOf`)
a la aplicabilidad del bloque "Para qué lado": un control que declara 'signed' no aplicable
(Agrupadores, punto 2) se quedaba también sin importe real en `byCause`, `diffBuckets` y `topUnits`,
aunque esos bloques se declaren aplicables por separado. Ahora el Map se llena si el control da
`diff`, sin mirar `notApplicable`, y cada bloque sigue apagándose por su propio nombre
(`aplica('signed')`, `aplica('buckets')`, …). Para Netos (D-089), que ya declara 'signed' aplicable,
el comportamiento no cambia: es una corrección al contrato compartido de la tanda 1, no un cambio de
contrato. Test nuevo en `tests/resumenStats.test.js` ("signed no aplicable no apaga la magnitud de
los otros cortes").
   - Alternativa descartada: que cada control que necesite esto arme su propio Map de diferencias por
     fuera del helper. Se descarta porque reproduciría en varios controles la misma cuenta que
     `resumenStats` ya hace una vez — exactamente lo que la tanda 1 quiso evitar.

**2. Cruce por Agrupadores: 'signed' y 'topUnits' quedan `notApplicable` en el tablero del Resumen —
el mismo dilema que D-087 dejó abierto para la ficha, ahora acá.** La spec (§7.6) deja pendiente de
Willy si "de más/de menos" se lee por legajo con su diferencia NETA (un legajo compensado —un
agrupador de más, otro de menos— no aparecería en ningún lado) o por agrupador (el mismo legajo
aparecería en los dos lados); ninguna de las dos es "la cuenta", así que no se inventa una. `topUnits`
queda afuera por la misma razón: pinta el importe con el signo a la vista (rojo "de más", ámbar "de
menos") y la magnitud disponible —la diferencia TOTAL de cada legajo, D-087— no tiene ese signo sin
la misma decisión pendiente. `diffBuckets` y `byCause: agrupador` sí se cablean porque son magnitud
pura (cuánto, no de qué lado) y no dependen de esa decisión. Los conteos y las claves de
`resumenStats` van siempre por LEGAJO, nunca legajo × agrupador — la misma regla que ya evitó el
denominador inflado de este control (CLAUDE.md, "unitsTotal / unitsWithDiff").
   - Alternativa descartada: leer el signo por agrupador (cada fila legajo × agrupador con su propio
     signo) sólo para este bloque, aunque el resto del control cuente por legajo. Se descarta porque
     mezclaría dos unidades distintas adentro del mismo `resumen` de un control, y el mismo legajo
     aparecería en los dos lados de "Para qué lado" a la vez.

**3. Variación Conceptos: la variación NETA de la fila sí se decide —compensa entre conceptos— y no
queda pendiente como en Agrupadores.** Un legajo puede tener el concepto 2517 arriba y el 2519 abajo;
la diferencia que alimenta el resumen es la suma con signo de los dos. Es la misma cuenta que ya usa
la ficha de este control (D-086, "la variación queda última porque es el residuo") y no se vio una
segunda lectura en pugna con esa, a diferencia de Agrupadores. **Es una lectura tomada al escribir el
código, no algo que la spec haya resuelto explícitamente para este control.** PENDIENTE: confirmar
con un caso real de dos conceptos moviéndose en direcciones opuestas antes de asentarla como
definitiva.

**4. Novedades vs Liquidación: el puente de conteos (ya previsto en el mapa del §4, D-073) usa
etiquetas propias en `diffSigned`, no las genéricas "De más/De menos".** Como
`difImporte = novImporte − liqImporte`, un positivo significa que se pidió más de lo que se liquidó
("Liquidado de menos") y un negativo lo contrario ("Liquidado de más") — el genérico "De más/De
menos" leería el signo al revés de lo que pasó. El legajo del que no se pudo comparar nada (D-073)
entra igual al resumen, con causa `null`, y cae en `unidentifiedCause` en vez de un concepto
inventado.

**5. Variación entre quincenas (POP): sin el reporte de Axton no hay `resumen`; con Axton, el puente
es de CONTEOS y no de plata — desvío de lo que el mapa del §4 preveía (un puente temporal).**
Comparado contra Axton la diferencia es multi-campo (valor hora anterior/actual, MOD, MOD CBU, Alta,
Baja, Neto) y no hay un solo número con signo que diga de qué lado está un legajo sin inventar un
criterio; el valor hora, aunque lo hubiera, no se puede sumar entre legajos (D-081). Por eso el
puente cuenta legajos (Comparados → Con alguna diferencia → Coinciden) y
`signed`/`buckets`/`group`/`cause`/`top` quedan `notApplicable`.
   - Alternativa descartada, dejada escrita en el código (`resumenDelControl`, comentario "PENDIENTE
     DE WILLY"): un puente sobre la variación de NETO entre las dos quincenas, que sí es un número
     real. No se implementó porque mide algo DISTINTO del chequeo contra Axton que pinta el semáforo
     de este control — cerraría ese puente sin decir nada sobre si el legajo coincide con Axton.

**Verificación.** 33 asserts nuevos en `tests/resumenTanda3.test.js` (en la cadena de
`package.json`) + 3 en `tests/resumenStats.test.js`, con datos inventados y jugadores de Banfield.
Los cinco controles de esta tanda salen de `PENDIENTES` en `tests/resumenContract.test.js`. **No
verificado contra ningún archivo de cliente real** — no hay uno en el repo con el que llegar a estas
cinco pantallas.

**Detalle:** `js/controls/resumenStats.js`, `js/controls/agrupadores.js`,
`js/controls/novedadesLiquidacion.js`, `js/controls/variaciones.js`, `js/controls/popVariaciones.js`,
`tests/resumenStats.test.js`, `tests/resumenTanda3.test.js`, `tests/resumenContract.test.js`,
`specs/vista-estandar-resumen.md`, D-070, D-073, D-081, D-086, D-087, D-089.
## D-092 — Tanda 4 del tablero del Resumen: la tarjeta "En qué empresa" aprende a escalar por legajos, no sólo por plata

**2026-08-22.** Tanda 4 de `specs/vista-estandar-resumen.md` (§6 punto 4): brutos_reporte,
gs_pers_reporte, nr_reporte y novedades_importador publican `summary.resumen`. Los tres primeros
declaran sus siete bloques `notApplicable` (no cruzan dos archivos, D-077/D-078); novedades_importador
es el que sí tiene unidad (los legajos del archivo) y corte por grupo (la UO), y ahí aparece la
decisión.

`buildGroupCardHtml` —la tarjeta compartida "En qué empresa" que armó la tanda 1— sólo sabía escalar la
barra por plata: si `maxAmount <= 0` no dibujaba nada. La spec (§4) ya declaraba
`byGroup: UO` para novedades_importador, pero ese control no tiene magnitud en pesos: no compara dos
totales, así que no hay "de más" ni "de menos" que pesar.

**Se descartó no dibujar el corte para este control** —dejar que la spec dijera `byGroup: UO` pero que
en pantalla nunca apareciera nada, porque `maxAmount` siempre da cero—. Quedaba una tarjeta declarada
en el mapa que ningún run iba a mostrar jamás, y esa clase de brecha entre lo escrito y lo que se ve
es la que después alguien lee como "está implementado" sin estarlo.

**Se eligió** sumar un segundo modo a `buildGroupCardHtml`: si no hay plata (`maxAmount <= 0`) pero sí
hay unidades (`maxUnits > 0`), la barra se escala por cantidad de legajos y el importe no se muestra —
mostrar "$ 0,00" ahí sería un dato falso, no la ausencia del dato. Para todo control que sí tiene
plata el comportamiento es idéntico a antes: `porMonto = maxAmount > 0` decide el modo, no reemplaza
al anterior.

**Detalle:** `js/ui/controlsResults.js` (`buildGroupCardHtml`), `js/controls/novedadesImportador.js`
(`novedadesImportadorBridge`, `resumen.byGroup` con la clave `empresa`), D-077, D-078,
`specs/vista-estandar-resumen.md` §4 y §6.
---

## D-093 — Tanda 5 del tablero del Resumen: los dos contables reusan sus fichas; Acreditaciones sólo firma un signo donde no hay ambigüedad

**Fecha:** 2026-08-22. **Contexto:** tanda 5 de `specs/vista-estandar-resumen.md` §6 —
`finadiet_asiento`, `conta_desglosada` y `acreditaciones_reporte` publican `summary.resumen`. Los tres
comparten que su unidad no es el legajo (cuenta contable en los dos primeros, D-021 en el tercero), y
que "quién tiene diferencia" ya lo decidieron piezas existentes del propio control (`fichasDeAsiento`,
`fichasDeCuentas`, `estadoDeLista`) antes de que existiera el tablero del Resumen.

**Los dos contables reusan sus fichas, no vuelven a decidir.** `resumenDelAsiento`/`resumenDelConta`
llaman a `fichasDeAsiento(results)`/`fichasDeCuentas(results)` y filtran por `estado !== 'centavo'`:
son exactamente las mismas fichas y el mismo estado que ya pinta la solapa Fichas y que ya cuenta
`unitsWithDiff` en el `summarize`. La alternativa —recalcular "quién tiene diferencia" de nuevo en el
helper del Resumen— es la que el propio `resumenStats.js` prohíbe en su comentario de cabecera ("esta
pieza agrupa y suma; nunca decide"), y además abriría la puerta a que la solapa Fichas y el tablero
del Resumen cuenten distinto en el mismo run.

**`diffSigned` se lee `conciliacion.saldo`** (DEBE − HABER, firmado así desde `fichaCuenta.js`, D-084).
En el Asiento de Remuneraciones sólo tiene datos cuando el asiento **no** cierra: con el asiento
cerrado, las únicas unidades que cuentan como diferencia son las cuentas/centros sin clasificar, que no
tienen un importe cargado en el archivo (el bloque sale `null`, no en cero). `byCause` es el centro de
costo en el Asiento (sólo lo tienen las cuentas de Resultado) y el tipo Resultado/Patrimonial en la
Desglosada (`esPatrimonial(numero)`); en los dos, lo que no puede atribuirse —incluida la cuenta sin
código de D-085, que no tiene tipo asignable sin inventarlo— va a "Sin identificar", nunca a un rubro
puesto por default.

**Acreditaciones: `diffSigned`/`byCause`/`byGroup` no se le inventan a una lista.** La lista es un
agregado de varios empleados y no se arma por banco ni por importe, así que no tiene un signo, un banco
o una empresa propios de forma automática:
1. **El único signo con datos ciertos es el del grupo "SIN ASIGNAR"** — plata liquidada que todavía no
   se acreditó, siempre "de menos". Una lista con alertas de integridad (CBU inválido, duplicado,
   importe ≤ 0) no tiene un importe de diferencia bien definido: la alerta es de calidad de dato, no de
   cuadre, y firmarle un signo (por ejemplo, tratar un duplicado como "de más" por el importe repetido)
   asumiría cuál de las dos filas es la real, cosa que el control no decide. Se descarta.
2. **`byCause` (banco) y `byGroup.empresa`** se asignan sólo si son el **mismo valor para todas las
   filas** de la lista o del grupo pendiente; una lista mixta va a "Sin identificar" en vez de que se le
   pegue el banco de la primera fila que aparece, que sería inventar un dato sobre un agregado que no
   lo tiene.
3. El puente **Total liquidación → Diferencia → Total acreditado** deja afuera del "Total liquidación"
   lo que está en `sinAsignar` (D-086, la misma regla que Netos aplicó al legajo sin neto): así
   `Diferencia` es el mismo número que ya usa el chequeo de cierre del control (`summary.diferencia`) y
   el puente cierra exacto. Lo "SIN ASIGNAR" va en `bridge.uncompared`, con su importe, y no se resta
   contra nada.

**Nada de esto agrega una columna a ningún export**: los tres controles siguen escribiendo lo mismo
que escribían — verificado con el assert de D-020 (las 7 columnas del `.xlsx` de Acreditaciones) y sin
tocar `armarDesglosada`/`armarAsiento` de `contaDesglosada.js`, `armarAsiento` de `finadietAsiento.js`
ni `buildReport` de `acreditaciones.js` más que para agregar el campo `bridge` al lado de `summary`.
Ningún cálculo ni conteo del semáforo se movió en los tres.

**Alternativas descartadas:** firmarle a cada lista de Acreditaciones un signo derivado de sus alertas
(ver punto 1); repartir `byCause`/`byGroup` sobre la fila "predominante" de una lista mixta en vez de
"Sin identificar" (inventa una mayoría donde no se pidió ninguna); calcular `diffSigned`/`byCause` de
los dos contables sobre las líneas planas de la desglosada/el asiento en vez de sobre las fichas ya
armadas (duplica la decisión de "quién tiene diferencia" en dos lugares del mismo control).

**Motivo:** Pedido de Willy, con la lista de campos por control ya relevada en el §4 de la spec
(D-084/D-085 y D-020/D-021 declarados intocables). Las decisiones de Acreditaciones (puntos 1 y 2) no
estaban en la spec y las tomó quien implementó la tanda — quedan para que Willy las confirme viendo el
tablero, no para que se re-abran solas en la próxima tanda.

**Dónde vive el detalle.** `js/controls/finadietAsiento.js` (`resumenDelAsiento`, `bridgeDelAsiento`),
`js/controls/contaDesglosada.js` (`resumenDelConta`, `bridgeDelConta`), `js/controls/acreditaciones.js`
(`resumenDeAcreditaciones`, `bridgeDeAcreditaciones`, `bancoDeGrupo`, `empresaDeGrupo`),
`tests/resumenContract.test.js`, `specs/vista-estandar-resumen.md` §4 y §6, D-020, D-021, D-084, D-085,
D-086, D-089.
---

## D-094 — Tanda 6 de la vista estándar: los dos controles sin cruce de importes publican `summary.resumen`

**Fecha:** 2026-08-22. **Contexto:** tanda 6 de `specs/vista-estandar-resumen.md` (§6, punto 6): EE x
CATEG y Acumuladores Ganancias, los dos únicos controles que no cruzan importes entre archivos. No
tocan el tablero ni `resumenStats.js` — ya existían enteros desde la tanda 1 (D-089); esta tanda sólo
cablea `summarize` de cada control. Willy no estaba disponible para las dos decisiones de abajo:
quedan tomadas y a la espera de que las confirme viéndolas en pantalla.

**1. EE x CATEG: el puente es de conteos, y no repite el corte por campo.** Compara texto (puesto,
centro de costo, departamento), así que `diffSigned`/`diffBuckets` no aplican — no hay signo ni plata
que agrupar. El puente reusa la misma cascada que ya tiene la ficha de cada legajo (D-082):
**comparados → coinciden → difieren → sin comparar**, contada en legajos, no en campos. `byCause`
("qué rubro la causa") queda `notApplicable` a propósito: ese corte por campo ya lo contesta la
cuarta solapa "Por campo" de este control, y repetirlo en el tablero sería la misma cuenta dos veces
con dos nombres distintos. `byGroup`/`topUnits`/`unitKeys` también quedan `notApplicable` — no hay
empresa que agrupar ni una magnitud en pesos para rankear el top 5, y el corte cruzado de 3b
(`unitKeys`) no se cableó en esta tanda: es una extensión posible pero no la pidió esta pasada.

Una corrida guardada antes de la tanda 2 de `specs/vista-estandar-resultados.md` no trae
`matchedCount` ni `byField` (`tieneDetalleDeCampos()` ya distinguía este caso para la ficha y la
solapa "Por campo"): el puente del Resumen usa el mismo chequeo y no se dibuja para esas corridas en
vez de inventar el número.

**2. Acumuladores Ganancias: el puente reusa los mismos tres estados de la ficha, no un cruce de
totales nuevo.** Es un control de generación (D-026): no hay un archivo de origen contra el que medir
una diferencia, así que `unit`/`unitsTotal`/`unitsWithDiff` siguen en `null` (sin escala, como ya
declaraba D-077) y `diffSigned`/`diffBuckets`/`byGroup`/`byCause`/`topUnits`/`unitKeys` quedan
`notApplicable` enteros — no hay lados, ni empresa, ni rubro, ni unidad para rankear.

**Alternativa descartada:** armar el puente como un cruce de dos totales en pesos (el TOTAL del crudo
contra la suma de sus componentes, agregado sobre toda la corrida) — la forma que sí tienen los
controles de cruce. Se descartó porque **ya existe** el chequeo correcto y probado: `estadoDeFicha()`
(D-077/D-082) ya clasifica a cada legajo en exactamente los tres estados que la reconciliación y el
SAC teórico pueden dar — `centavo` (cierra), `sinComparar` (sin doceava o SAC parcial) y `conDif` (no
cierra o SAC negativo). Sumar un total en pesos aparte hubiera sido una segunda cuenta de lo mismo, con
el riesgo de que algún día no diera lo mismo que el chip de la ficha — la clase de bug que D-089 ya
nombra ("cuatro pantallas pintan el estado del mismo control"). El puente del Resumen cuenta legajos
en esos tres estados, reusando `buildFichas()`/`estadoDeFicha()` tal cual.

**3. La lista de excepciones de `tests/resumenContract.test.js` llega a cero, pero recién al
integrar.** Mientras esta tanda corría sola, la lista bajaba de 20 a 18: sólo la tanda 1 (Control de
Netos) estaba mergeada, y las tandas 2 a 5 corrían en paralelo en otros chats sin compartir módulos
(spec §6), así que esta tanda no las podía adelantar. **Al apilar las cinco tandas juntas la lista
queda efectivamente en cero: los 21 controles publican `summary.resumen`**, y el candado de CI pasa
de "estos 18 declaran su excepción" a proteger a los controles que vengan — un `summarize` nuevo que
no declare su `resumen` deja el PR en rojo, sin excepción posible.

**Detalle:** `js/controls/catXEmpleados.js` (`resumenDeCatXEmpleados`, `bridgeDeCatXEmpleados`),
`js/controls/acumuladoresGanancias.js` (`resumenDeAcumuladores`), `tests/resumenContract.test.js`,
D-026, D-077, D-082, D-089.

---

## D-095 — La desglosada de COTY es el entregable de Contaduría del cliente: legajo sin ceros, número de cuenta adentro y número de concepto de Meta4

**Fecha:** 2026-08-31
**Contexto:** COTY cambió de sistema (Meta4 → Axton) y, aprovechando el cambio, Contaduría del
cliente pidió tres cosas sobre la Contabilidad Desglosada que recibe: (1) el legajo **sin el cero al
principio**, como lo venía recibiendo del analista anterior; (2) el **número de cuenta junto al nombre
de cuenta**; (3) que se vea el **número de concepto que salía de Meta4**. Para lo tercero el cliente
mandó el "Reporte de conceptos AFIP": 96 filas con "Código AXTON", "Concepto" y "Código META4".

El pedido, además, contesta una pregunta que la spec del control arrastraba desde el 2026-08-19: **la
desglosada sale del estudio.** Hasta ahora estaba tratada como papel de trabajo del analista, y por eso
llevaba legajo y fecha de ingreso (§8 de `specs/conta-desglosada-asiento.md`, D-020).

**Decisión:**

**1. Las tres columnas van en la desglosada, y la "Desglosada con Código" deja de existir.** El
número de cuenta se escribe en la desglosada misma (columna `Nro Cuenta`, **antes** de `Cuenta`, en el
mismo orden en el que lo lee el asiento), así que el tercer archivo —que existía sólo para agregar esa
columna— sería el mismo archivo dos veces. De paso, el código pasa a escribirse **en la línea** de la
desglosada en vez de en una copia (`asiento.desglosadaConCodigo`), lo que ahorra 5.300 líneas
duplicadas por corrida guardada; una corrida vieja se sigue leyendo desde la copia, para que no se
descargue con la columna vacía.

**2. La fecha de ingreso se queda** (decisión de Willy, consultada explícitamente). Saber que el
archivo sale del estudio no cambia el archivo: es el mismo que el cliente venía recibiendo, y quien lo
recibe es Contaduría, no Finanzas. Por eso el contrato sigue siendo `audience: 'payroll'` y el filtro
de `FINANZAS_ALLOWED_KEYS` no aplica acá. El que va con `audience: 'finanzas'` sigue siendo el asiento,
que no lleva ni legajo (D-020).

**3. El legajo sin ceros es cómo se ESCRIBE, no con quién matchea.** Config nueva `legajoSinCeros`
(semilla `true`), y la escritura reusa `legajoKey()` en modo `sin_ceros` para no dejar un cuarto
criterio de "sin ceros" en el repo (D-038): un legajo con letras o guiones («12-B») sale tal cual.
Quién es el mismo empleado lo sigue decidiendo `mapping.legajoKeyMode`. **Si el cliente declara «007» y
«7» como empleados distintos y la opción está prendida, el control lo avisa** en vez de resolverlo
solo: en el archivo los dos saldrían como «7» y no se podrían distinguir.

**4. La equivalencia Axton → Meta4 es configuración sembrada, no un archivo más para subir.** Los 96
pares viven en `js/controls/meta4Codes.js` y entran a la config del control (`equivalenciasMeta4`),
editable en el Paso 2 como cualquier otra cosa del cliente (D-035). Un concepto que Axton liquide y no
esté en la tabla **sale con la celda vacía y avisado, con su código y su nombre**, nunca con un número
deducido por analogía (D-039). Y la falta de una equivalencia **no mueve el semáforo**: este control
mide que el asiento **cierre**, y un número de concepto que falta no descuadra un peso (D-036).

**5. La línea de "Neto a pagar" repite su número** en la columna de Meta4 (decisión de Willy). Ese
concepto no existe en la liquidación —lo inventa el asiento (9000)—, así que no tiene equivalencia que
buscar: una celda vacía en las ~130 líneas de neto se leería como una equivalencia que falta, y no
falta ninguna. Si el analista carga una equivalencia para ese código, gana la que cargó.

**Alternativas descartadas:**
- **Subir el "Reporte de conceptos AFIP" como tercer archivo del control**, en vez de sembrar la
  tabla: la equivalencia es una tabla fija del cambio de sistema, no un dato del período. Pedirla todos
  los meses sería fricción para un archivo que no cambia — y el que la quiera cambiar la edita en el
  Paso 2.
- **Matchear la equivalencia por nombre de concepto** (que el reporte del cliente también trae): se
  busca por **código**, como en todo el repo — el Tabulado trae `'4899-COCHERA_IG'` y
  `'8805-DTO_COCHERA'` y matchear por nombre agarra el equivocado.
- **Sacar la fecha de ingreso** por ser información de HR: se le preguntó a Willy y decidió dejarla.
- **Dejar los dos archivos** (desglosada y desglosada con código): con el número de cuenta adentro
  serían idénticos, y dos entregables iguales con nombres distintos es una fuente de "cuál mandé".
- **Deducir los 8 conceptos que el reporte del cliente no traduce**: no hay ninguno — el reporte cubre
  los 96 que el cliente usa. Si aparece uno nuevo, sale avisado y lo carga el analista.

**Motivo:** es un entregable que va al cliente y las tres cosas son de forma, no de cálculo: ningún
número de la desglosada ni del asiento cambia con este PR (los balances, las filas del asiento y el
semáforo dan exactamente lo mismo). Lo que cambia es cómo se lee el archivo del otro lado.

**Detalle:** `js/controls/contaDesglosada.js`, `js/controls/meta4Codes.js`,
`js/ui/contaDesglosadaConfigEditor.js`, `js/exports/contracts.js`,
`tests/contaDesglosadaControl.test.js`, `specs/conta-desglosada-asiento.md`, D-020, D-035, D-036,
D-038, D-039, D-042, D-066.

---

## D-096 — En el archivo de la desglosada, DEBE, HABER e Importe salen en 0,00 y no vacíos: excepción acotada a "`null` no es `0`"

**Fecha:** 2026-09-15. **Revisada:** 2026-09-16 (cae la excepción que dejaba una línea con los dos lados
vacíos — ver más abajo).

**Contexto (2026-09-15):** Contaduría del cliente (COTY) pidió, vía Mica, que en la Contabilidad
Desglosada el lado de DEBE o HABER que no lleva importe salga con `0,00` en vez de la celda vacía.
Quedó `PENDIENTE: falta el porqué` de Contaduría — no se había registrado si era para que cerrara una
fórmula del lado de ellos, un requisito de su sistema contable, u otra cosa.

**Decisión original (2026-09-15):** se agregó `lineasDelArchivoDesglosada(results)` en
`js/controls/contaDesglosada.js`, que mapea las líneas del cálculo (`lineasDeLaDesglosada`) **en el
borde del export**: donde antes un lado sin importe quedaba `null`, pasó a salir `0`. La usan los tres
formatos de la desglosada — `.xlsx`, CSV y "Copiar" — y **sólo** ellos: el Asiento Contable sigue con
la celda vacía, y la pantalla del control tampoco cambia, porque ninguna de las dos lee
`lineasDelArchivoDesglosada`.

Se planteó como excepción **acotada** al gotcha "`null` no es `0`" del `CLAUDE.md`, no como derogación:
cada línea de la desglosada lleva el importe de un solo lado **por construcción** (regla 1,
desdoblamiento, §2 de la spec), así que el lado que no lo lleva no es un dato que falte — es la mitad
de la línea que no correspondía escribir. `0,00` ahí no tapa nada, describe correctamente "de este
lado no va nada".

Como en ese momento no estaba el porqué de Contaduría, se dejó afuera la única línea donde el vacío
**sí** es falta de dato: la que vino sin importe en el origen, con los dos lados —DEBE y HABER— en
`null`. Sin saber para qué necesitaban el cero del otro lado, no había forma de pesar ese pedido
contra el costo de D-036 (una línea sin dato completada con cero no la detecta nadie), así que se
optó por conservarla vacía.

**Revisión (2026-09-16): cae la excepción.** Willy trajo el porqué que faltaba: el archivo de la
desglosada **no se importa a ningún sistema** — es sólo para control y quizás reportería. No es que
una celda vacía rompa una importación; es que Contaduría del cliente lo trabaja a mano, con fórmulas,
y ahí una celda vacía en el medio de un rango es justamente lo incómodo. Con ese motivo, el costo de
D-036 deja de pesar más que el pedido — nadie va a leer un `0,00` puesto ahí como "el dato existe y
vale cero", porque no hay ningún sistema aguas abajo que lo interprete: lo lee una persona, a mano.

Se completan entonces los dos lados de la línea sin importe, y de paso se suma una tercera columna que
antes no se tocaba: **Importe**. Las tres columnas de plata van **juntas** a partir de acá — una fila
con DEBE y HABER en cero pero Importe vacío se contradice sola. `lineasDelArchivoDesglosada` pasa a
completar `importe`, `debe` y `haber` **sin excepción**.

El precio, asumido a sabiendas: en el `.xlsx` ya no se distingue "no vino el dato" de "vale cero". La
señal que antes daba la celda vacía queda sólo en la pantalla de resultados — el control sigue
contando esas filas y avisándolas (`filasSinImporte`) — y en las líneas del control (`r.lineas`), que
siguen en `null`: el cero sigue siendo sólo del archivo.

**Alternativas descartadas:**
- **Escribir el cero en el cálculo** (`armarDesglosada`, donde nace cada línea) en vez de en el export:
  se descartó porque ahí adentro `debe`/`haber`/`importe` siguen siendo la fuente para la pantalla del
  control y para el Asiento (`lineasDeLaDesglosada` es la base de los dos), y los dos tienen que seguir
  distinguiendo "no hay importe de este lado" de "hay importe y vale cero" para lo que ya usan esos
  datos (semáforo, fichas). Meter el cero ahí lo hubiera propagado a los dos lugares que no lo pidieron.

**Motivo:** pedido explícito de Contaduría del cliente, vía Mica, con el porqué que trajo Willy el
2026-09-16: el archivo no se importa a ningún sistema, se trabaja a mano con fórmulas, y una celda
vacía en un rango es lo que complica esa forma de trabajo. Ya no queda pendiente.

**Detalle:** `js/controls/contaDesglosada.js` (`lineasDelArchivoDesglosada`),
`tests/contaDesglosadaControl.test.js` (sección 15), `specs/conta-desglosada-asiento.md` §4, D-036.

---

## D-097 — Rendimiento vs Tabulado muestra siempre las seis categorías en la planilla, aunque cierren

**Fecha:** 2026-09-30.

**Contexto:** la planilla de pantalla ocultaba las categorías componentes sin diferencia en ningún centro
de costo (criterio de "ocultar columnas sin valor real", el mismo que usa Control NR) y avisaba con una
nota. Una analista corrió Septiembre, vio diferencias en PRECIO y no encontró Provisiones ni Asig.
Estímulo en pantalla; estaban en el `.xlsx` y cerraban, y lo leyó como que el control no las detallaba.

**Decisión (Willy):** en la solapa Planilla se muestran siempre las seis categorías —PRECIO, ASIG.
ESTÍMULO, CARGAS SS, PROV. MES, PROV. CCSS MES y COSTO TOTAL—, cierren o no, igual que el `.xlsx`. Se
saca la nota de columnas ocultas. Vale **sólo** para este control: `nr`, `variaciones` y
`acumuladoresGanancias` siguen ocultando conceptos sin valores.

**Lo que no cambia, por decisión explícita:** el filtro de estado sigue arrancando en "Con diferencia";
los que cierran se ven con "Todos" o "Al centavo" (misma regla que el resto de las pantallas). No se
mostró todo por default.

**Alternativa descartada:** arrancar el filtro de estado de este control en "Todos" — Willy eligió
mantener la misma regla que el resto de las pantallas.

**Motivo:** que una categoría que cierra se vea cerrada y no ausente: la ausencia se lee como "no
controlado".

**Detalle:** `js/controls/rendVsTabu.js` (`renderRendVsTabuPlanilla`), commit `3bf68f5`. Entrada vieja de
CHANGELOG que describía el comportamiento anterior: "Rendimiento vs Tabulado oculta las columnas sin
ninguna diferencia" (no se reescribe; queda superada por ésta).

---

## D-098 — En los resultados, el botón de volver se convirtió en "Volver a la configuración" en vez de sumar un segundo botón

**Fecha:** 2026-09-30.

**Contexto:** desde la pantalla de resultados, "← Volver a los controles" y "Reconfigurar" llevaban al
inicio del wizard y el analista perdía los archivos cargados.

**Decisión (tomada al implementar; Willy pidió una de las dos opciones):** se cambió el comportamiento del botón que ya existía. Si la configuración de esa
corrida sigue en memoria (`js/ui/runSession.js`), el botón dice "← Volver a la configuración" y lleva al
Paso 2 (ruta `#/controls/:clientId/run/:runId`) con los mismos controles, archivos, período y notas;
"Reconfigurar" hace lo mismo. Si no está (se recargó la página), queda "← Volver a los controles" hacia el
inicio, como antes.

**Alternativa descartada:** sumar un segundo botón al lado del existente. No hacía falta: desde el Paso 2
el botón "Anterior" ya lleva a la elección de controles, así que el inicio sigue a un clic.

**Límite conocido:** la configuración se guarda sólo en memoria, no en IndexedDB (mismo criterio que la
caché del Tabulado): no sobrevive a recargar la página ni a cerrar la pestaña. "Ejecutar de nuevo" no se
tocó.

**Detalle:** `js/ui/runSession.js`, `js/ui/controlsResults.js`, `js/ui/controlsWizard.js`, `js/main.js`.
Commit `536e4e9`.

## D-099 — Saldo de vacaciones de COTY: se informa lo que provisiona Axton, sin recalcular; altas y bajas quedan abiertas

**Fecha:** 2026-09-30. **Decidió:** Willy.

**Contexto:** el `Saldo vac MM-AAAA.xlsx` de COTY se armaba a mano. Ahora lo genera el control
`saldo_vacaciones` desde los exports de Vacaciones y Liquidaciones de Axton (`specs/saldo-vacaciones-coty.md`).
Había que decidir de dónde salen el saldo y la provisión de cada legajo.

**Decisión:**
- **Saldo_vacaciones** = la cantidad del concepto 800172 que trae Axton, con 2 decimales. No se recalcula.
- **Prov_vac** = el importe del 800172 tal cual lo trae Axton.
- **Altas del mes:** se usa lo que trae Axton (p. ej. 3,75 días para un ingreso del 01/09 con 5 días por año).
  **PENDIENTE:** revisar contra el criterio de 1 día por cada 20 trabajados (LCT). No está verificado contra
  la configuración de Axton de COTY. La fila sale con la observación «Alta del mes: se tomó la provisión de
  Axton; criterio a revisar.».
- **Bajas: PENDIENTE de definir.** Hoy salen con alta, saldo y provisión vacíos (no figuran en el reporte de
  Vacaciones) y con días e importe del concepto 503310. La fecha de baja no viene en ninguno de los dos
  archivos, así que `Fecha_baja` sólo se completa con el Egreso de Vacaciones. Observación: «Baja: criterio a definir.».

**Alternativa descartada:** el criterio del armado anterior del equipo —parte entera de los días y provisión
recalculada como valor día × días enteros—. En 09-2026 daba 251.232.691,33 contra 262.764.464,21 que
provisionó Axton: unos 11,5 millones menos que lo que quedó asentado.

**Por qué esta y no la otra:** el cruce contra la Contabilidad desglosada 09-2026 muestra que Axton contabiliza
el concepto 898850 (cuenta 215100180) por 262.764.464,21, igual al importe del 800172, en 122 de 122 legajos; y
el 503310 por 17.653.187,52 en 3 de 3. La reversión (898855) de un legajo es igual a su provisión del mes
anterior: Axton provisiona el acumulado y revierte el del mes anterior. Un reporte que recalcula no cierra con lo
asentado.

**Deudas conocidas:** los códigos 800172 y 503310 son semilla en el módulo (`DEFAULT_SALDO_VAC_CONFIG`) y todavía
no tienen editor en el Paso 2 (D-035/D-039); la pantalla no pasó por mockup previo; falta que un usuario real
(Gaby o las analistas) lo use con un mes real — ése es el criterio de terminado.

**Aprendido:** el `.xls` de Vacaciones reenviado por mail llegó vacío (el filtro de seguridad lo reemplazó por un
texto de 85 bytes), y el conector de SharePoint no lee ese `.xls` (es HTML) ni entrega más de ~1.660 filas de un
`.xlsx`. Los archivos reales hay que subirlos a mano a la sesión.

**Detalle:** `js/controls/saldoVacaciones.js`, `js/parsers/saldoVacacionesParser.js`,
`tests/saldoVacacionesControl.test.js`, `specs/saldo-vacaciones-coty.md` §3, §6 y §7.


---

## D-100 — El asiento de COTY cruza la cuenta de Axton contra "Cuenta a Reemplazar"; el asiento sale con el nombre del plan del cliente y la desglosada se queda con el de Axton

**Fecha:** 2026-10-28. **Decidió:** Willy (el nombre en el asiento); el orden del cruce sale del arreglo del
bug, sin alternativa evaluada en el repo.

**Contexto:** con el asiento de COTY de 10/2026, 296 de las 318 filas del Asiento Contable salieron sin
número de cuenta. El control buscaba el nombre que escribe Axton en Cuenta Debe/Haber ("Sueldos y
Jornales", "Bonos") contra la columna "Nombre" del Reporte de Cuentas de Redefinición, que es la cuenta
definitiva del plan del cliente ("SUELDOS SUPPLY CHAIN", 710100264). El nombre de Axton está en otra columna:
"Cuenta a Reemplazar". Sólo cruzaban las patrimoniales (Axton ya las escribe con el nombre definitivo) y las de
resultado cuyo nombre coincidía por casualidad (Cargas Sociales, SAC y Vacaciones en tres centros). En 05/2026
no se vio: se liquidó en pocos centros y casi todos eran de los que coinciden (D-066).

**Decisión:**
- **El parser lee "Cuenta a Reemplazar"**, por encabezado y no por posición. Un reporte sin esa columna sigue
  funcionando como antes (cruce sólo por "Nombre") y la tarjeta del archivo avisa "sin columna Cuenta a
  Reemplazar".
- **Orden del cruce:** excepción del analista → "Cuenta a Reemplazar" → "Nombre". En los dos índices valen las
  mismas reglas de siempre (patrimonial, único código, nombre + centro de costo, centro vacío como comodín).
  "Nombre" queda de respaldo porque es lo que resuelve las patrimoniales y los reportes viejos.
- **El Asiento Contable sale con el nombre del plan del cliente** para las cuentas de resultado con código
  ("SUELDOS SUPPLY CHAIN", no "Sueldos y Jornales"). Sin código, o con excepción del analista, conserva el
  nombre de la liquidación.
- **La Contabilidad Desglosada mantiene el nombre de Axton** y sólo gana el número de cuenta.
- La marca de "cuenta del neto" de las fichas se decide por el nombre de la liquidación (el configurado por el
  analista) y se guarda como `esNeto` en la fila del asiento, porque el nombre de la fila ya no es el de Axton.
  Una corrida guardada antes no trae `esNeto` y se resuelve como antes.

**Alternativa descartada:** dejar el nombre de Axton también en el asiento y sólo sumar el número. Es lo que
hacía el control hasta 09/2026.

**Por qué el nombre del plan en el asiento:** el asiento lo contabiliza Contaduría del cliente, que trabaja
con su plan de cuentas; es lo que ya pasaba con las patrimoniales, y es como salieron todos los asientos
que el estudio entregó a COTY entre 09/2025 y 09/2026 (relevados en SharePoint). La desglosada no se tocó
porque el pedido fue sólo el asiento: sigue siendo el mismo archivo que el cliente venía recibiendo (D-095).

**Efecto, con los archivos reales de 10/2026:** 306 de 318 filas con número (antes 22). Los totales no se
movieron: DEBE = HABER = 2.116.051.635,23 y neteados 1.060.309.247,45. Cambian sólo número y nombre de cuenta.

**Abierto — quedan 12 filas sin número, por 53.058.124,91 al DEBE**, porque el Reporte de Cuentas de Axton no
trae la fila. No se completan por analogía: salen sin código y avisadas.
- Bono Anual (2503) y SAC s/Bono Anual (2504) en "Bonos", centros 104, 342, 701, 710, 735, 754, 764, 765, 770,
  781 y 782.
- SAC s/Preaviso (510012) en "Indemnizaciones", centro 771.
- Para los diez centros del grupo FS SH C+L, la planilla de nómina fy27 del cliente indica 710100252 BONUS LOCAL
  FS SH C+L (y así salió en 10/2024 para 710 y 735), pero esa cuenta no está en el reporte de Axton. El 104
  (Beauty Advisors) no tiene cuenta de bono en ningún archivo del cliente; el 771 no tiene cuenta para
  Indemnizaciones. **Falta definir quién da de alta esas filas en Axton** (se le preguntó al equipo). Mientras
  tanto se resuelven como excepciones en el Paso 2.

**Definido el mismo 2026-10-28.** Willy confirmó 710100252 para los diez centros de FS SH C+L, y Contabilidad
de COTY respondió por mail las otras dos (referencia guardada en Coty/CONTABILIDAD/OK Cuenta Bono BA e
Indemnizaciones 28-10-2026): el Bono Anual del 104 va a **645100111 Bonus local Beauty advisors**, y las
indemnizaciones se imputan a la **cuenta de sueldos** del centro ("yo luego me ocupo"); para el 771 es
710100325 SUELDOS FS SH C+L, la misma del ejemplo del cliente. Ninguna de las tres está en el Reporte de Cuentas
de Axton: hasta que se carguen ahí, van como excepción en el Paso 2. Queda por confirmar si el criterio de
indemnizaciones a sueldos vale sólo para centros sin cuenta de indemnización o para todos (el reporte manda las
del 104 y el 656 a 645100210).

**Tests:** `tests/contaDesglosadaControl.test.js` pasó de 114 a 134 asserts. Detalle en
`specs/conta-desglosada-asiento.md` §3.

---

## D-101 — Rendimiento vs Asiento (Marval): la Contabilidad se cruza con el Rendimiento por código de centro de costo, y Directores se reparte persona por persona con el listado de Marval

**Fecha:** 2026-10-28. **Decidió:** Willy ("vamos por código"; Directores: "subir el listado de Marval tal cual").

**Contexto:** desde 10-2026 la Contabilidad Desglosada de Marval parte los centros de costo en sub-centros con
código y nombre nuevos (`04.01` "Asesoramiento BAN", `05.05` "Contencioso PRE", `01.01` "Finanzas 002"…). El control
juntaba la Contabilidad con el Rendimiento por **nombre** de centro: Asesoramiento y Contencioso quedaban sin
asiento y los sub-centros salían sueltos como "sólo en CONTA" (16 en 10-2026). Además el Rendimiento renombró dos
columnas de provisión y el Paso 2 dejó de reconocerlas. Y Directores (centro 13) no es un área: cada director va a
una de cuatro áreas distintas del Rendimiento.

**Decisión:**
- **Se traduce por código de centro (`ID_CENTRO_COSTO`)**, con la tabla `ccCodeMap` de la config del control
  (`código → área del Rendimiento`), editable por cliente en el Paso 2 y con semilla de Marval (D-035: la semilla
  no es identidad; D-039: lo que confirmó el analista gana). El match es **por segmentos separados por punto**,
  sin ceros a la izquierda: `04` toma `04.01`…`04.08` y también `4`, pero `1` **no** toma `10`, `11`, `12` ni `13`.
  Gana la entrada más específica (`04.03` le gana a `04`). Lo que no matchea ningún código no se completa con nada:
  sigue por nombre y, si tampoco, sale como "sólo en CONTA".
- **Directores se reparte persona por persona.** El analista sube el listado de Marval ("Asignación de dimensiones
  y rendimiento", columnas `ID_EMPLEADO`, `ID_CC_CONTA`, `RENDIMIENTO`, en todas las hojas: Activos y Bajas) como
  CC x Empleado, y `ccPorPersona` (semilla: `13`) declara qué centros se reparten así. **El listado sólo pisa esos
  centros.** Si `ccPorPersona` queda vacío, el listado pisa todas las filas, como antes de este cambio.
- **Si un centro "por persona" no se puede repartir** (no se subió el listado, o el legajo no figura en él), las
  filas quedan con su nombre y salen "sólo en CONTA", y el resultado lleva un aviso que dice cuántos legajos de
  qué centro y qué hacer. Sin listado, Directores sale entero "sólo en CONTA" por 223.675.424,65 (10-2026).
- **Alias de columnas del Rendimiento:** "PROVISIÓN SAC MES" → provisión mes y "PROVISIÓN SAC CARGAS SOCIALES MES" →
  provisión cargas sociales (con y sin tilde). Los nombres viejos siguen funcionando.
- **Config guardada antes de este cambio:** si no trae las claves nuevas (`undefined`) toma la semilla; si las trae
  y están en `[]`, se respeta vacío. Sin esto, el cliente que ya había guardado su config nunca vería el cambio.
- **Lo traducido por código no pasa por los redirects por nombre** (ya es el nombre del Rendimiento), **ni lo que no
  se pudo repartir por persona** (un redirect lo escondería adentro de un área y el aviso diría algo falso). Las filas
  sin código se comportan exactamente como antes.

**Alternativas descartadas:**
- **Seguir por nombre, sumando un redirect por cada sub-centro nuevo.** Es lo que había: no escala con una
  Contabilidad que renumera y renombra, y no resuelve Directores.
- **Que el listado de CC x Empleado pise todas las filas**, que era el comportamiento de siempre. Con el listado
  completo de la empresa subido taparía diferencias reales: un legajo que la Contabilidad tiene en un área y el
  Rendimiento en otra dejaría de saltar.

**Por qué el listado de Marval tal cual para Directores** (Willy eligió entre tres opciones: subir el listado
tal cual, pedirle a Marval otro formato con los encabezados de siempre, o dejar Directores sin repartir hasta
noviembre): el analista sube el mismo archivo que ya manda Marval, sin rearmarlo, y como el listado sólo pisa
los centros declarados "por persona", un legajo mal asignado en otra área sigue saltando como diferencia en
vez de quedar tapado. Pedir otro formato dependía de que el archivo llegara bien armado cada mes.

**Abierto con Marval:**
- ~~**Centro `01` (Finanzas 002/003).**~~ **Cerrado el 2026-10-29:** Marval confirmó que van a **Servicios
  Legales**, como venían yendo (Araceli reenvió la tabla de dimensiones corregida: FIN 002 y FIN 003 pasaron de
  Administración a Servicios Legales, sin otro cambio). Es lo que ya hacía la semilla; no cambió código.
- **Noviembre:** Ana avisó que la distribución de Directores cambia; el listado se vuelve a pedir.

**Efecto, con los archivos reales de 10-2026** (config por defecto, columnas del Rendimiento reconocidas solas,
Contabilidad completa y el listado de Marval): 7 de 10 áreas cierran al centavo (Marcas, Patentes, Contencioso,
Asesoramiento, Sistemas, RRHH, Marketing). Quedan dos diferencias, ninguna es del control:
- **Servicios Legales −5.933.141,04 y Servicios Comunes +5.933.141,05:** un legajo que la Contabilidad tiene en
  Servicios Comunes y el Rendimiento en Servicios Legales. Consulta abierta con Marval. Salta justamente porque el
  listado ya no pisa a todos.
- **Administración +105.556,00, sólo en precio:** un legajo cuyo precio el Rendimiento cuenta menor que el asiento.
  Para revisar en Meta4.
- Sin centros "sólo en CONTA" y con 0 filas no categorizadas.

**Tests:** `tests/rendVsAsientoCcCode.test.js` (nuevo, en la cadena de `npm run test:unit`). Detalle en
`specs/rendimiento-vs-asiento-por-codigo.md`.

## D-102 — Rendimiento x EE suma RETIROS (9200 + 9205) como sexta columna, fuera de la agrupación compartida

**Fecha:** 2026-10-29 · **Decidió:** Willy delegó el criterio ("resolvelo vos") y se tomó con los archivos reales.

**Problema:** la gente de la empresa 03 de Marval no tiene sueldo ni cargas: su Tabulado sólo trae
9200-APOYO_FINAN, 9205-RETIRO, 7116-COSTO_OMINT, 7117-COSTO_OSDE, 8802-GTOS_PERSONAL y 9210-IMP_GCIAS_3A.
Ninguno está en la agrupación de Rendimiento, así que Rendimiento x EE sumaba 0,00 para los 73 legajos.

**Qué se verificó:** con el Tabulado de la 03 y el reporte de Costo Total por empleado de 10-2026 se probaron
todas las combinaciones de los seis conceptos (suma, resta, afuera). Sólo **9200 + 9205** reproduce al centavo
el Costo Total en los 73 legajos; ninguna otra pasa de 69. Coincide con lo que ya decía la ayuda de Rend vs
Tabulado ("RETIROS se calcula de conceptos 9200 + 9205 sólo para filas EMPRESA = 03") y con la columna RETIROS
propia del Reporte de Rendimiento.

**Decisión:** columna RETIROS propia en Rendimiento x EE, entre ASIG. ESTÍMULO y CARGAS SS, que entra en el
Costo Total calculado. Los códigos están fijos en el módulo (`RETIROS_CODES` en `rendXEe.js`). Si el analista
ya puso 9200 o 9205 en otra columna de la agrupación, ese código va sólo ahí y no se suma dos veces.

**Descartado:** meter 9200 y 9205 en PRECIO de la agrupación compartida. El total habría dado igual, pero la
planilla habría mostrado retiros como precio, y la agrupación la comparten Rend vs Tabulado (que compara su
COSTO TOTAL sin retiros) y Rend vs Asiento.

**Además:** si un Tabulado no resuelve ningún concepto de ninguna columna, el control lo avisa en Chequeos. Los
ceros silenciosos de la 03 son justo el "default silencioso" que CLAUDE.md prohíbe.

**Deuda:** RETIROS no se edita desde el editor de agrupación (que sólo ofrece los conceptos del Tabulado
principal). Falta confirmar con el Tabulado de la 01 que no traiga 9200/9205 con importe: si los trajera, esos
legajos sumarían RETIROS también.


## D-103 — Rendimiento vs Asiento: legajos que el Rendimiento pone en otra área se comparan en esa área

**Fecha:** 2026-10-29. **Decidió:** Willy (spec aprobada con las cinco respuestas de abajo).

**Contexto:** Marval pidió que un legajo de Marval se impute en el asiento a Servicios Comunes (código contable
`10`) aunque en el Rendimiento figure en Servicios Legales. El control comparaba sus filas de la Contabilidad en
Servicios Comunes, y cada mes saltaba en las dos áreas una diferencia que no es un error: el importe es el mismo,
sólo está en otra área. Con la regla de D-101 (el listado de CC x Empleado sólo pisa los centros "por persona") ese
legajo ya no lo tapa nadie, que es lo correcto para un legajo mal asignado, pero no para uno asignado distinto a
propósito.

**Decisión:**
- **Clave nueva de la config del control, `legajoAreas: [{ legajo, to, motivo }]`.** Las filas de la Contabilidad
  de ese legajo se llevan al área `to` del Rendimiento **antes de comparar**, vengan con el centro que vengan. Así
  su importe se sigue controlando contra el Rendimiento, en el área donde el Rendimiento lo cuenta. El legajo se
  compara con la clave del cliente (D-038): `007` y `7` son el mismo. Config guardada sin la clave → la semilla
  (vacía); con la clave, aunque sea `[]` → lo guardado (D-039, igual que `ccCodeMap`/`ccPorPersona`).
- **P1, de dónde sale el legajo.** La revisión pedía la lista cargada como semilla. **Decidió Willy (29/10/2026):
  la semilla queda vacía porque el repo es público y no puede llevar legajos de empleados de clientes; el analista
  carga el legajo una vez desde el Paso 2.** Queda guardado en la configuración del cliente, en su navegador.
  Alternativa descartada: pasar el repo a privado.
- **P2, Directores.** Si la fila es de un centro que se reparte persona por persona (`ccPorPersona`, el `13`),
  manda el listado de CC x Empleado y la regla por legajo no toca esa fila. En cualquier otro centro, la regla por
  legajo gana sobre la tabla por código y sobre el nombre, y lo movido no pasa por los redirects por nombre.
- **P3, Resumen.** Un aviso celeste, informativo (no es diferencia ni cuenta para el semáforo): "N legajo(s) se
  comparan en otra área por configuración", con legajo, nombre (de la Contabilidad), centro del asiento (nombre y
  código), área donde se compara, motivo, importe movido por categoría (las distintas de cero) y total.
- **P4, Planilla.** La Contabilidad se muestra ya movida. El área que recibe lleva la etiqueta "+ N legajo(s) de
  otra área" y la que pierde "− N legajo(s) movido(s)"; al pasar el mouse, legajo, nombre e importe movido. En el
  Excel, la hoja "Detalle por empleado" suma la columna "Movido por regla de legajo" ("Sí, desde <centro> (<código>)").
- **P5, regla sin uso.** Si un legajo de la lista no tiene filas en la Contabilidad del mes, o todas ya caen en el
  área destino, el Resumen lo avisa ("El legajo … está configurado pero este mes no hizo falta moverlo") con el
  motivo, para que alguien decida si se quita. Sin esto, una regla vieja quedaría cargada para siempre sin que
  nadie la mire.

**Alternativas descartadas:**
- **Ajustar el Rendimiento con los importes de la Contabilidad** de ese legajo. El legajo cerraría contra sí mismo
  y dejaría de controlarse: cualquier error en su importe pasaría sin saltar.
- **Una columna aparte de "ajuste"** en la planilla. Serían cinco columnas más (una por categoría) para un caso de
  una persona, en una tabla que ya es ancha.

**Decisiones de implementación (tomadas sin Willy, para revisar en pantalla):**
- Si un legajo de la lista sólo tiene filas en un centro "por persona", la regla tampoco se usó: sale en el aviso de
  regla sin uso con un tercer motivo ("sus filas son de un centro que se reparte persona por persona").
- Con `ccPorPersona` vacío (el listado pisa todas las filas, como antes de D-101), la regla por legajo le gana al
  listado: es la configuración más específica.
- Si el mismo legajo está dos veces en la lista, vale la primera.

**Efecto, con los archivos reales de 10-2026** (config por defecto, sin el listado de CC x Empleado, el legajo
cargado sólo para la prueba): Servicios Legales y Servicios Comunes pasan a cerrar al centavo en las cinco
categorías; el resto de las áreas no cambia.

**Tests:** `tests/rendVsAsientoLegajoArea.test.js` (nuevo, en la cadena de `npm run test:unit`).


## D-104 — GTN de GSMA: generador por cliente con el layout de Meta4 escrito como código, más la columna Recognition Award

**Fecha:** 2026-11-25. **Decidió:** Willy, con la analista de GSMA (Gaby) para la columna nueva. Spec: `specs/gtn-gsma-axton.md`.

**Contexto:** GSMA pasó su liquidación de Meta4 a Axton y sigue recibiendo el Excel "Gross to Net" (GTN) que armaba Meta4.
El prototipo que trajo Gaby (HTML standalone de Claude Chat) lo generaba a partir de una plantilla `.xlsx` embebida.

**Decisión:**
- Control propio `gtn_gsma`, **sólo para GSMA** (`scope: 'cliente'`): el layout, los Element Codes, los GL Accounts, el 13,3
  del sueldo en USD y la detracción son del informe de GSMA; ningún otro cliente lo pide.
- El layout del GTN de Meta4 11/2026 está **escrito como código** (`js/exports/gtnGsmaLayout.js`), con una columna
  insertada: **Recognition Award** a la derecha de Referral Bonus, con Element Code `D0159`, GL Account `200360` y moneda
  ARS (los de Bonus), dentro del Gross. Lo de Bonus hacia la derecha corre una columna.
- **Sin plantilla binaria en el repo.** Un `.xlsx` lo frena el chequeo de datos sensibles, y la plantilla del prototipo traía
  en sus propiedades el nombre de quien la creó.

**Descartado:** embeber la plantilla del prototipo en base64 (es lo que hacía el HTML): esquiva el chequeo en vez de
cumplirlo y arrastra el nombre del autor.

**Deuda declarada:** el 13,3 y la detracción de −2.040 son constantes del layout. Si la detracción sigue igual con Axton es una
pregunta abierta a Gaby (ver `ESTADO.md`).

**Agregado 2026-11-26 (Willy):** el GTN del mes anterior queda **obligatorio**. Se evaluó hacerlo opcional: las cuatro
columnas que Axton no trae (Employee Number, Cost Centre, Location Code, sueldo USD) saldrían vacías y en amarillo para
todos los empleados, y completarlas a mano todos los meses es donde se cuela un error en un informe que va al cliente.

## D-105 — GTN de GSMA: las asignaciones código de Axton → columna del GTN son configuración de GSMA; sólo se siembra lo confirmado y un concepto sin asignar frena

**Fecha:** 2026-11-25. **Decidió:** Willy ("no pueden quedar conceptos sin asignar"). Cita D-035 y D-039.

**Decisión:**
- Cada código del Tabulado de Axton va a una columna del GTN, o a "Fuera del GTN" a propósito. Es config de GSMA en
  `controlConfigs`, editable desde el Paso 2; los códigos se identifican por código, no por nombre.
- **Se siembran sólo las asignaciones confirmadas contra un archivo real** (18 columnas + 2 códigos fuera del GTN, las 20 vistas
  en el Tabulado 11/2026 y contra meses de Meta4). Las marcadas ASUMIDO en la ficha de traspaso —salen del Manual de Conceptos de
  la migración y nunca se vieron en un Tabulado de Axton— **no se siembran**: cuando aparecen salen "sin asignar". La sugerencia
  del Manual se muestra al lado y **no se aplica**.
- **Un concepto sin asignar frena:** no deja ejecutar ni generar el GTN. `run()` además devuelve error si le llega uno.
- **También frena una columna con forma de concepto sin `código - nombre`** (empieza con dígitos, o trae importes y no es
  una columna conocida del export): no se puede asignar, y generar igual dejaría su importe afuera con el semáforo en
  verde. Salario Familiar con importe no frena: avisa. (Regla agregada al corregir la auditoría del 2026-11-25;
  confirmada por Willy el 2026-11-26.)
- **Una asignación guardada a una columna que el layout ya no tiene queda sin asignar**, también en un código sembrado:
  volver a la semilla en silencio desharía una decisión del analista. (Misma corrección; confirmada por Willy el 2026-11-26.)

**Descartado:**
- Aplicar los ASUMIDO como en el prototipo: un código mal asignado suma importe en la columna equivocada y el neto igual
  cierra, así que no salta en ningún control.
- Dejar el concepto sin columna y generar igual con aviso (el prototipo lo marcaba en naranja): el GTN sale con plata afuera.

## D-106 — GTN de GSMA: el cruce con el GTN anterior es por nombre y no resuelve nada en silencio; se descartó la tabla legajo ↔ Employee Number

**Fecha:** 2026-11-25. **Decidió:** Willy.

**Contexto:** el GTN anterior trae Employee Number y nombre, pero no el legajo ni el CUIL de Axton.

**Decisión:** se cruza por nombre (todas las palabras del nombre del GTN están en el de Axton, sin tildes ni mayúsculas ni orden).
Sin candidato → empleado nuevo / "no vino"; más de un candidato, homónimos o dos filas que piden al mismo empleado → no se cruza
y se lista todo. Si el GTN trae una palabra de más, no cruza y se avisa; si ese parecido no es un par único (el GTN
contiene a dos empleados de Axton, o dos filas del GTN se parecen al mismo), las filas del GTN salen "no cruzó (varios
candidatos)" y el empleado de Axton como nuevo — nunca se resuelve por orden de aparición (este caso fino se
agregó al corregir la auditoría; confirmado por Willy el 2026-11-26). El cruce se muestra completo
en resultados.

**Descartado:** una tabla legajo de Axton ↔ Employee Number guardada como configuración. La config del cliente viaja en el seed,
que se commitea: metería identificadores de empleados en el repo. Queda como deuda si un caso real falla.

**Descartado también:** lo que hacía el prototipo con homónimos (descartar la segunda fila sin aviso).

## D-107 — GTN de GSMA: el semáforo mide sólo el neto y los avisos no cambian el color; 0,01 fijo como tolerancia estructural

**Fecha:** 2026-11-25. **Decidió:** Willy. Cita D-069.

**Decisión:** unidad `legajo`; con diferencia = Net Pay distinto de ER Net Paid (concepto 605203). El color sale de
`computeSemaforoStatus` como en el resto. Los avisos (empleado nuevo, nombre que no cruzó, Recognition Award o Business
Referrral con importe, ER Net Paid faltante, concepto que no cierra con el TOTAL GENERAL) se listan y no pintan el semáforo.
La tolerancia es **0,01 fija** (`GTN_NET_TOLERANCE`), declarada con `ownTolerance` en el registry: los dos lados salen del mismo
Tabulado, así que no es un criterio del analista y el "Monto de diferencia" del cliente no la mueve.

*(Nota del 24/12/2026: el ER Net Paid que falta (D-140) y el concepto que no cierra con el TOTAL GENERAL (D-145) ahora impiden el verde. Los
demás avisos siguen sin cambiar el color.)*

**Descartado:** semáforo amarillo con cualquier aviso (el prototipo): el color deja de decir si el neto cierra.

**Agregado 2026-11-26 (Willy):** si **ningún** empleado trae ER Net Paid, no se comparó ningún neto y el semáforo sale
**amarillo**, no verde: un control que no controló nada no sale aprobado. Lo declara el control con
`summary.semaforoFloor: 'warn'`, y las pantallas pintan el color con `semaforoTierOf(summary, umbral)` de
`js/controls/semaforo.js` (el mismo ternario que antes repetían cinco pantallas, más ese piso). Con al menos un empleado
comparado, el color sigue saliendo sólo del neto.

## D-108 — Registry: campos `blockers(state)` y `perRun` en la config

**Fecha:** 2026-11-25. **Decidió:** surge de D-105 y de pedir el tipo de cambio. **Por qué un campo del registry:** el
wizard no tenía ninguna forma declarativa de frenar por una decisión pendiente del Paso 2; la alternativa era un
`if (controlId === 'gtn_gsma')` en `controlsWizard.js`, que es exactamente lo que la Fase 4 sacó de ahí (la skill
`nuevo-control` prohíbe nombrar tipos o controles en el wizard). Con el campo, el próximo control que necesite frenar lo
declara y no toca el wizard.

- **`blockers(state)`** (opcional, por control): devuelve la lista de motivos que todavía impiden ejecutar
  (`{ kind: 'concepto' | 'dato', label, detail?, count }`). Con algún motivo "Siguiente →" queda deshabilitado, la barra dice
  "Falta: 1 concepto · 1 dato" y "Para ejecutar te falta" los lista. Es para lo que depende de una decisión del Paso 2 que el
  archivo solo no resuelve. La misma lista alimenta la barra y el panel, para que no digan cosas distintas. `run()` igual se
  defiende con `{ error }`.
- **`perRun: true`** en una config: es un dato de la corrida, **no se guarda ni se precarga**; arranca vacío cada vez (a
  diferencia de `readOnly`, tiene editor). Es el tipo de cambio de GSMA: precargado el mes siguiente sería un tipo de cambio
  viejo con cara de nuevo, coherente y equivocado. Hoy lo usa sólo `gtn_gsma`.

---

## D-109 — Rendimiento vs Asiento: el Reporte de Rendimiento admite varios archivos del mismo mes y se suma por CC

**Fecha:** 2026-11-27. **Decidió:** Willy (criterio); extiende D-018, que dejó escrito que la casilla multi-archivo se
generalizaba cuando apareciera un segundo caso. Este es ese caso.

**Contexto:** el Reporte de Rendimiento de un mes puede venir partido en varios archivos (uno por empresa o convenio), con
las mismas columnas en el mismo orden, y un mismo centro de costo puede aparecer en más de uno.

**Decisión:**
1. **La casilla multi es del slot, no sólo de la ficha.** `additionalFiles[].flow` en el registry pisa el `flow` de la ficha
   del tipo (`flowFor(fileType, slotFlow)`). El slot `rend` de Rendimiento vs Asiento declara `flow: 'multi'`;
   Rendimiento vs Tabulado sigue pidiendo **un** archivo, porque su cálculo arma un renglón por fila y no se tocó. El perfil
   de columnas guardado sigue siendo uno por tipo (`rend_file`), así que los dos controles comparten el mapeo.
   *(Nota del 24/12/2026: Rendimiento vs Tabulado ya no arma un renglón por fila: suma los del mismo centro. Sigue pidiendo un archivo; ver
   D-145.)*
2. **Una sola pantalla multi para todos los tipos** (`initMultiUpload`, reemplaza a `initContaMultiUpload`). Si el tipo tiene
   columnas que mapear, el formulario del Paso 2 sale una vez, con el primer archivo, y ese mapeo vale para todos. Los textos
   de la casilla salen de la ficha (`multiCopy`): la de Rendimiento no habla de meses ni de "filas con CC". Cómo se juntan los
   archivos también (`merge`): CONTA sigue sumando sus filas sin CC descartadas sobre el genérico `mergeParsedFiles`
   (`js/parsers/mergeFiles.js`), que concatena y avisa filas idénticas entre archivos distintos (aviso, no bloqueo).
3. **Un archivo con otras columnas se rechaza, no se suma.** Se comparan los encabezados contra los del primer archivo
   (`headersMismatch`: mismos títulos, mismo orden; no cuentan espacios de los costados ni columnas vacías al final). El
   rechazo se muestra en la casilla: qué archivo, contra cuál, en qué columna y qué se esperaba. Con el mapeo del primero, un
   archivo de otro formato leería otra columna o ninguna, y el importe saldría cambiado sin que nadie lo note. La
   comparación aplica sólo a los tipos con mapeo: CONTA sigue igual que antes (su lector valida sus columnas por nombre).
4. **`runRendVsAsiento` consolida el Rendimiento por CC antes de comparar** (`consolidateRendByCC`), con la misma clave con
   la que busca el CC en CONTA (`normCCName` del nombre). Cada categoría se suma respetando que `null` no es `0`: es `null`
   sólo si ninguna fila del CC trajo valor. Código y nombre: el primero no vacío. Las filas "total" se siguen salteando. Sin
   esto, un CC en dos archivos daba dos renglones comparados cada uno contra el total de CONTA: diferencias falsas en los dos.
   Con un archivo solo no cambia nada salvo el caso de dos filas con el mismo nombre de CC, que antes también se comparaban
   cada una contra el mismo total y ahora salen sumadas.

**Alternativas descartadas:** declarar `flow: 'multi'` en la ficha de `rend_file` (le cambiaba la casilla a Rendimiento vs
Tabulado, cuyo cálculo no suma por CC); pedir que el analista junte los archivos en uno antes de subirlos (el paso manual que
la herramienta existe para evitar).

**Sigla del nombre:** la carga de uno solo frena y pregunta cuando el nombre no trae la sigla (D-036); con varios eso sería un
diálogo por archivo, así que la casilla multi los carga igual, los lista en un aviso y marca `siglaMismatch` para que la
corrida lo informe. Aplica sólo a los tipos con mapeo de columnas: CONTA nunca tuvo ese aviso y sigue sin tenerlo.

---

## D-110 — Paquete Meta4: los parámetros por cliente viven en `controlConfigs` con la forma del json del script

**Fecha:** 2026-12-04. **Decidió:** criterio de Guille (spec del importador, anexo §5: lo que se aparta de la norma es
un parámetro del cliente, configurable en pantalla, que viaja en el seed y se marca en resultados); el dónde y el cómo,
el port de la v3 del script.

**Contexto:** la v3 de `correr_controles_v3.py` lee un `parametros_cliente.json` por cliente (`cliente`, `empresas`,
`_motivos`), con una capa por empresa de la base que pisa a la del cliente. La app necesita lo mismo para los controles
del paquete, editable por el analista y sin commits.

**Decisión:**
1. **Un solo registro por cliente** en `controlConfigs`, clave `[clientCode, 'm4p_parametros']`, con
   `params = { cliente, empresas, motivos }` (`js/controls/meta4Parametros.js`). No es un control del registry: es
   configuración compartida por los nueve controles del paquete, como `brutos_tab_config` lo es del Paso 2. Así viaja en
   el seed con el mecanismo que ya existe (`exportSeed`/`applySeed`, que no pisa una configuración local distinta).
2. **Los nombres de los parámetros son los del script**, a propósito: el mismo archivo de un cliente se lee en los dos
   lados (`resolverParametros` acepta `_motivos`) y una corrida se compara contra la otra
   (`scripts/correr-paquete-local.mjs --parametros`). Los que usa un control que la app no tiene (`sin_acreditacion`) se
   guardan y no se avisan como desconocidos.
3. **Se resuelven por legajo** (norma → cliente → la empresa del legajo en el mes), una vez por empresa y corrida en
   `armarPaquete`, con o sin empresas marcadas en la pantalla: con dos empresas en la misma corrida, lo de una no se
   aplica a la otra. Desconocido o de tipo
   inválido: aviso en la pantalla y se usa la norma; nunca frena la corrida pero tampoco pasa callado. Cada control usa
   `paquete.usarParam(nombre, lista, legajo, mes)`, que anota en `parametrosCliente` sólo lo distinto de la norma, con
   la capa de origen y las empresas a las que aplicó; el resumen lo muestra como "Específico del cliente", con el
   motivo y a qué aplica.
4. **Los legajos no van al seed** (`cuenta_sueldo_excepciones`, `PARAMS_SOLO_LOCALES`): se cargan por pantalla y quedan
   sólo en ese navegador. `exportSeed` los saca de todas las capas (`parametrosParaSeed`) y `applySeed` no los cuenta como
   diferencia local; el editor lo dice junto al parámetro. El resto de los valores
   de los clientes de la v3 quedó precargado en `hya-controles-config.seed.json`.

**Alternativas descartadas:** un registro por control (`[clientCode, 'm4p_bancarios']`, etc.): el mismo parámetro lo usan
dos controles (`neto_por_concepto` en 01 y 17) y habría que cargarlo dos veces; columnas nuevas en `clients`: obliga a
migrar el esquema por cada parámetro nuevo.

**Junto con esto:** `semaforoTierOf` acepta `summary.semaforoCeiling: 'warn'`, el techo simétrico del piso de D-107, para
el control que avisa sin frenar (16 Vencimientos, criterio de Guille del 04/12/2026). No tapa un `status: 'error'`.

## D-111 — Paquete Meta4: un paquete de otro cliente frena la corrida

**Fecha:** 2026-12-04. **Decidió:** Guille (P1 de `specs/paquete-meta4-que-corre.md`, opción sugerida).

**Contexto:** la pantalla Paquete Meta4 compara el cliente de `resumen.json` con el cliente elegido
(`clienteCoincide`, con la clave `meta4Clave` que carga el admin). Hasta ahora, si no coincidían, sólo avisaba y dejaba
correr. Desde D-110 cada control usa los parámetros del cliente elegido: correr un paquete ajeno aplica la configuración
de un cliente a los datos de otro y guarda la corrida en el cliente equivocado.

**Decisión:** si `clienteCoincide(resumen.cliente, cliente) === false`, la pantalla **frena**: las casillas y el botón de
correr quedan deshabilitados, y un aviso en rojo dice por qué y qué hacer (abrir el cliente correcto, o que el admin
cargue la clave del paquete en el cliente si es el mismo con otro nombre). Tampoco deja guardar el concepto del neto
desde ese paquete. Sin `resumen.json` no se puede saber de quién es: se sigue avisando como antes, sin frenar.

**Alternativas descartadas:** avisar y dejar seguir (lo de antes): el aviso se pasa por alto y la corrida queda guardada
en el cliente equivocado, con sus parámetros.


## D-112 — Paquete Meta4: los controles que leen archivos del período se piden en la pantalla y sin el archivo quedan en "necesita un dato"; ningún legajo comparable es rojo

**Fecha:** 2026-12-05. **Decidió:** Guille, el semáforo rojo cuando ningún legajo se pudo comparar (05/12/2026); lo demás, el
port de `correr_entregables_v3.py` (entregables-8 y -9) con la pantalla de `specs/paquete-meta4-que-corre.md`. Los
parámetros nuevos de planilla y del 08 y 12 se decidieron **sin Guille y están marcados "a revisar"**: spec del importador
§15.3 y 15.9.

**Contexto:** el 08, el 10, el 12 (base y planilla) y el 20 entran a la pantalla del paquete. Tres de ellos (10, 12 de la
planilla y 20) comparan el paquete contra un archivo que el paquete no trae (la planilla del cliente, el archivo del
banco), que hasta ahora ningún control pedía. Los de planilla y el 08 traen además criterios del script que hay que
poder cambiar por cliente.

**Decisión:**
1. **Los archivos del período se piden en la pantalla** (zona "Archivos del período", `ARCHIVOS_PERIODO`), y el control
   que declara `archivos` en sus necesidades queda en **"necesita un dato"** mientras falte alguno, no en "no puede".
   Con el archivo cargado pasa a listo y arranca tildado. Es lo que `paquete-meta4-que-corre.md` proponía para "lo que
   se puede completar en el momento". Si falta además una tabla del paquete, es "no puede": no se pide el archivo antes
   que la tabla. El cliente sin formato de planilla no corre, y el control lo dice.
2. **Los bytes de esos archivos no se guardan.** Se leen en el navegador y en la corrida quedan sólo los resultados
   (que llevan legajos e importes, como los demás controles). Con otro paquete se vuelven a cargar. PENDIENTE: falta el
   porqué de no guardarlos (el texto de la pantalla lo dice, ninguna fuente dice la razón).
3. **Ningún legajo comparable = semáforo rojo** (`sinComparables` → `semaforoFloor: 'error'`, D-107), en los cinco
   controles: es mejor que verde con cero diferencias, que es lo que daría un control que no pudo comparar a nadie. No
   es lo mismo que "no hay nada que medir" (D-036): el 12 base sin ausencias cargadas ni liquidadas en el mes sale
   informativo. Lo que no es de un legajo (`fueraDeLegajo`) sigue poniendo piso amarillo.
4. **Los parámetros de los módulos entran a `PARAM_DEFS`** (`Object.assign` desde `PARAMETROS_*`), con los nombres
   del script donde hay un par (en las planillas, con prefijo `planilla_` y el nombre del script en `criterio`). Se
   agregan dos tipos a `parametroValido` y al editor: **`opcion`** (uno de una lista, para `planilla_versiones`) y
   **`conceptos`** (lista de enteros, para `planilla_no_son_ausencia`); con los tipos que había, esos valores se
   habrían rechazado como inválidos. `sin_acreditacion` pasa de "se guarda y no se avisa" (D-110, punto 2) a un
   parámetro que lee el 20; `PARAMS_OTROS_CONTROLES` queda vacío. En las planillas el valor por cliente que trae el
   archivo de formatos es la semilla y lo cargado en pantalla gana. D-110 sigue vigente: no se reescribe.
5. **Las ventanas y los criterios del script se respetan**, y donde la app hace otra cosa está dicho en la spec
   (§15.6): en el 20 las pagas que explican un renglón se buscan desde dos meses antes del período (la app las buscaba
   en todos los meses del paquete; la auditoría del 05/12 lo halló y se corrigió); en el 12 base lo liquidado se mira
   con pago desde dos meses antes y los vínculos se deducen con el 90 % / 5 % / 5 pagas del script; en el 08, el 80 %.
   PENDIENTE: falta el porqué de esas ventanas en el script; la del 20 queda como pregunta para Guille (§15.9, 1).

**Alternativas descartadas:**
- Ventana de pagas del 20 sobre todos los meses del paquete (lo que tenía la app): daba explicaciones que el script no
  da y tomaba por "en la base" a un legajo con la última paga vieja. Se revirtió.
- Guardar la semilla de cada cliente de planilla en `PARAM_DEFS`: tiene un solo valor por defecto por parámetro y acá
  depende del cliente (y en COPETRO, del formato). Vive en `meta4PlanillasFormatos.js`.
- Lista de "confirmado por Guille" cableada en el módulo de planillas: se desincroniza del archivo de formatos. Se lee
  del texto `_criterio` / `_factor` del propio formato.
- Nombrar `no_son_ausencia` en las planillas sin prefijo: chocaba con el del 12 base, que ya tenía otro sentido. Quedan
  dos parámetros (pendiente de unificar, §15.8).


## D-113 — Paquete Meta4: las ausencias de la planilla se comparan sólo en el 12, las vacaciones cuentan como ausencia y las fechas no se comparan

**Fecha:** 2026-12-07. **Decidió:** Guille, con las respuestas del 06 y 07/12/2026 al port de `correr_entregables_v3.py`
versión entregables-11. Detalle en `specs/importador-paquete-meta4.md` §15.10. Cita a D-112 (punto 4): los valores por
defecto de planilla que ahí se decidieron "sin Guille, a revisar" se reemplazan por estos; D-112 no se reescribe y
sigue vigente en lo demás.

**Contexto:** hasta el 06/12 una ausencia de la planilla del cliente se comparaba dos veces, en el 10 y en el 12
(planilla), y la misma diferencia salía en los dos. Las vacaciones de la planilla no se miraban en el 12 y las fechas
de una ausencia se comparaban contra la vigencia cargada. Dos clientes traían lo que el formato no sabía leer: GSMA
(planilla con el número de empleado del cliente, que no es el legajo de Meta4, y columnas en dólares) y Piano
(columna Extra Salary, que salía como aviso todos los meses).

**Decisión:**
1. **Ausencias de la planilla sólo en el 12** (criterio nuevo `ausencias_en_planilla_novedades` = no, parámetro
   `planilla_ausencias_en_planilla_novedades`). El 10 no las cruza ni las cuenta como "cargado sin planilla" y su nota
   dice cuántas son. Lo que `no_son_ausencia` saca del 12 (COPETRO: 1091 y 4530, confirmado) sigue en el 10, para que
   nunca quede sin control. PENDIENTE: falta el porqué (Guille lo confirmó; el diff sólo muestra el efecto).
2. **Las vacaciones de la planilla cuentan como ausencia** (`ausencias_incluyen_vacaciones` = sí). Guille: "mejor que
   queden en ausentismos". La mitad Meta4 del 12 no cambia: las vacaciones cargadas contra liquidadas las mira el 05.
3. **Las fechas de una ausencia no se comparan**, para todos los clientes (`comparar_fechas_ausencia` = no). Guille:
   "lo importante es la cantidad"; las fechas van a la nota como dato. Salvedad que dejó Guille: si una base agranda el
   tope imponible para las vacaciones de 35 días, contaría según cuándo empiezan; depende de la configuración y de
   acuerdos con el cliente, y hoy no se conoce ningún caso.
4. **Columnas en dólares: se convierte con el tipo de cambio escrito en la misma planilla**, leído de la celda que
   declara el formato en cada corrida, con el rótulo de al lado verificado. Si no se puede leer, esas columnas no se
   comparan y sale un aviso con `[FALTA: ...]`. El número de un mes no se guarda en el repo: es un dato de la planilla.
5. **Columna informativa con `en_nota`** (Piano, Extra Salary): no se compara ni se avisa; la nota del 10 dice cuántos
   legajos traen dato. Guille (06/12): "dejalo como informativo".
6. **El legajo de Meta4 puede salir de una tabla del paquete** (`equivalencia_legajo.tabla`; GSMA: `legajo_sap`), que se
   lee en cada corrida. Si falta la tabla o la columna, la planilla no se lee y el aviso dice `[FALTA: ...]`. Tabla
   nueva `legajo_sap` en `PAQUETE_TABLAS`, extra (no obligatoria).
7. **Un concepto marcado como ausencia en una hoja y sin marcar en otra** (de la misma planilla) sale como aviso en el
   10: sus filas se reparten entre los dos controles y la diferencia puede no ser real. PENDIENTE: falta el porqué de
   avisar en vez de tratar el concepto entero de un lado (no hay decisión de Guille registrada; salió del port).

**Alternativas descartadas:**
- Comparar las ausencias en los dos controles (lo de antes): una misma diferencia sale dos veces. Queda como
  parámetro: con "sí" se vuelve a ese comportamiento.
- Dejar las vacaciones de la planilla en el 10 (lo de antes): con "no" en `planilla_ausencias_incluyen_vacaciones`
  vuelve.
- Comparar fechas, con "sí" en `planilla_comparar_fechas_ausencia` (lo de antes, salvo Piano).
- Un tipo de cambio escrito a mano en el formato: el número de un mes quedó afuera del repo a propósito y se lee de la
  planilla en cada corrida.

## D-114 — Paquete Meta4: el 12 de planilla sin ausencias en la planilla del mes sale "no aplica", no rojo

**Fecha:** 2026-12-07. **Decidió:** Guille, respondiendo la pregunta 3 de la spec del importador §15.9: "no aplica lo de
ausencias". Detalle en §15.11. Cita a D-112 (punto 3, "ningún legajo comparable = rojo") y a D-113 (las ausencias de la
planilla se comparan sólo en el 12): D-112 sigue vigente para todo lo demás; esta entrada le saca un caso.

**Contexto:** con D-113 las ausencias de la planilla se controlan únicamente en el 12. Un mes en que la planilla no trae
ninguna ausencia dejaba al 12 sin nada para comparar, y D-112 lo pintaba de rojo por `sinComparables`.

**Decisión:**
1. **Planilla sin ausencias** (y sin ausencia cargada en Meta4 sin fila en la planilla, y sin aviso de lectura): el 12 de
   planilla sale con `sinDato` "la planilla de este mes no trae ausencias: no aplica." Es el camino de "sin dato" de los
   otros controles (D-036: que un dato no exista en el período es un resultado válido y se informa).
2. **Planilla con ausencias, ninguna comparable:** sigue en rojo (D-112, punto 3). Lo que no puede pasar en silencio es
   que haya ausencias y el control no las haya podido mirar.
3. **El 10 no cambia:** "ningún legajo comparable" sigue en rojo. Queda como pregunta a Guille si corresponde lo mismo
   cuando la planilla no trae novedades de ninguna de las empresas de la corrida (ejemplo: Copetro empresa 03).
4. **Multiempresa:** Guille pidió comparar Copetro y cada multiempresa empresa por empresa, no con las tres juntas.
   Es criterio de verificación, no cambia el código del control.

PENDIENTE: falta el porqué (Guille eligió "no aplica"; el diff sólo muestra el efecto). El punto 2 es lo que queda del
criterio de D-112, no una razón dada por Guille para esta decisión.

**Alternativas descartadas:**
- Dejarlo en rojo (lo de D-112 punto 3, aplicado a un mes sin ausencias): era la otra opción que se le planteó a
  Guille; eligió "no aplica".
- Cambiar también el 10 en la misma pasada: no se hizo porque la respuesta fue sobre las ausencias; queda como pregunta.

## D-115 — Paquete Meta4: el 10 de planilla sin novedades de las empresas de la corrida sale "no aplica", no rojo

**Fecha:** 2026-12-08. **Decidió:** Guille, respondiendo la pregunta que D-114 (punto 3) y la spec §15.11 dejaron
abierta: "no aplica". Detalle en §15.12. Cita a D-114 (mismo criterio para el 12) y a D-112 (punto 3, "ningún legajo
comparable = rojo"): D-112 sigue vigente para todo lo demás.

**Contexto:** D-114 dejó al 10 igual. Una planilla que no trae novedades de ninguna de las empresas de la corrida
(Copetro empresa 03) dejaba al 10 sin nada para comparar y salía rojo por `sinComparables`.

**Decisión:**
1. **Planilla sin novedades de las empresas de la corrida**, sin novedad cargada en Meta4 sin fila en la planilla y sin
   aviso de lectura: el 10 sale con `sinDato` "la planilla de este mes no trae novedades de las empresas de esta
   corrida: no aplica." (camino de "sin dato", D-036).
2. **Con carga en Meta4 sin planilla, o con novedades en la planilla que no se pudieron comparar:** sigue en rojo
   (D-112, punto 3). Hay algo para mirar, o el control no pudo mirar lo que había.
3. **Multiempresa:** sin cambios respecto de D-114: se compara empresa por empresa.

PENDIENTE: falta el porqué (Guille eligió "no aplica"; el diff sólo muestra el efecto). El punto 2 es lo que queda del
criterio de D-112, no una razón dada por Guille para esta decisión.

**Alternativas descartadas:**
- Dejarlo en rojo (D-112 punto 3 aplicado a un mes sin novedades): era la otra opción que se le planteó a Guille.

## D-116 — Paquete Meta4: el concepto del total de aportes del 02 es un parámetro por cliente

**Fecha:** 2026-12-09. **Decidió:** Guille pidió buscar él mismo "qué conceptos de total del mes y de SAC usa AYSA" y
dejarlo pendiente si no aparecían; aparecieron en el paquete. Detalle en §15.13.

**Contexto:** el 02 lee la columna de 6005, 6018 y 6041 (semilla, D-035/D-039). AYSA graba esos totales en 6015, 6017 y
6040, así que el control no corría en ninguna de las dos vías (app y script).

**Decisión:**
1. Tres parámetros de la capa del cliente (`concepto_total_jub`, `concepto_total_ley`, `concepto_total_os`), vacíos por
   defecto. Es lo que el criterio de Guille del 04/12 pide para lo que se aparta de lo habitual: parámetro por cliente,
   editable en pantalla, marcado como específico.
2. Valen para el 02 (columna, necesidades y detección automática del ANSSAL). El 03 no los lee.

PENDIENTE: falta el porqué de elegir parámetro y no cambiar la semilla; la semilla sigue siendo el 6005, 6018 y 6041 por
las bases vistas. El script no tiene este parámetro todavía.

**Alternativas descartadas:**
- Cambiar la semilla a 6015/6017/6040: rompe a Campari y a las demás bases.

**Actualización 2026-12-09 (Guille):** los totales de AYSA (6015, 6017, 6040) no traen el aporte del SAC, que está en
6002, 6012 y 6034. Guille eligió que el parámetro sea una **lista de conceptos que se suman** (y no que el 02 de AYSA
compare sólo el mes): `concepto_total_jub` = 6015 + 6002, `concepto_total_ley` = 6017 + 6012, `concepto_total_os` =
6040 + 6034. Por qué: en junio y diciembre el esperado lleva el SAC; con el total del mes solo, el 02 daría diferencias
falsas. Si a un concepto de la lista le falta la columna, el 02 no corre y lo nombra.

**Corrección 2026-12-09 (revisión con el paquete real, spec §15.16):** a la obra social de AYSA le falta un concepto.
El ANSSAL sobre el SAC está en el 6044 y no entra en el 6040 ni en el 6034; con 6040 + 6034 el 02 marca a todos los
legajos en junio de 2026 y en diciembre de 2025, y con `concepto_total_os` = **6040 + 6034 + 6044** no marca a ninguno.
Jubilación y Ley 19.032 quedan como estaban. Lo decidido por Guille (que el parámetro sea una suma) no cambia: cambia
qué conceptos se cargan para AYSA. **Confirmado por Guille el 2026-12-09:** la obra social de AYSA es 6040 + 6034 +
6044. Se carga en la pantalla del cliente (AYSA no está en el seed).

## D-117 — Paquete Meta4: la baja del mes sin liquidación final no es un "pase a otra empresa" en la Dotación

**Fecha:** 2026-12-09. **Decidió:** el criterio lo tomé yo al ver la prueba con datos reales; falta que Guille lo confirme.
Detalle en §15.14.

**Contexto:** Meta4 cierra la fila de empresa del legajo el día de la baja, y el 07 trataba toda fila cerrada como pase.
Una baja sin liquidación final quedaba "explicada" y la cuenta cuadraba.

**Decisión:** un legajo con baja en el mes (`fases_alta`) y sin liquidación este mes es un caso propio a revisar, no un
pase; la cuenta del mes no cuadra mientras haya alguno. Es el cambio mínimo: no se toca el resto del criterio de pases.

PENDIENTE: falta el porqué de Guille y su OK a la regla completa propuesta (pase sólo con fila de otra empresa que empieza
al día siguiente en la historia de toda la base). El script sigue con el criterio anterior y diverge a propósito.

**Alternativas descartadas:**
- Dejar el criterio igual al script: esconde bajas reales.

## D-118 — «Sin controlar» es un estado propio del semáforo: ni rojo ni aprobado

**Fecha:** 2026-12-09. **Decidió:** Guille (decisión 1 de la revisión de uso de la pantalla del paquete, 09/12/2026). Lo
implementa el paso 5 del plan de uso.

**Contexto:** un control del paquete que no corrió («No corrió: …») o que corrió sin poder comparar a ningún legajo salía
en rojo, mezclado con los que tienen diferencias. El titular sumaba todo («No liberar, 7 controles en rojo bloquean el
cierre») y tres de esos siete no habían comparado nada. Si el rojo también sale cuando faltó un archivo, el equipo aprende
a no creerle al rojo.

**Decisión:** el rojo significa sólo «hay diferencias». Un control que no controló nada es un cuarto estado, «Sin
controlar» (tier `'unchecked'`, gris rayado), y no cuenta como aprobado: mientras quede alguno el veredicto no dice «Listo
para liberar» (la franja va en amarillo y el titular dice «Falta controlar»; con diferencias manda el color de las
diferencias y el sin controlar se nombra aparte). Lo declara el control con `summary.sinControlar: true`; el color sale de
`semaforoTierOf`, como siempre, y se ve igual en las cuatro pantallas que pintan el semáforo (resultados, wizard,
checklist y lista de clientes) y en el Excel de la corrida.

Qué declara `sinControlar`: los dos `summarize` del paquete (`summarizeM4p`, `summarizeM4pFiscal`) cuando el resultado trae
`error` («No corrió»), y `summarizeM4p` cuando el control corrió pero `sinComparables` y no marcó a ningún legajo. Un
hallazgo que frena solo (`pisoRojo`, la paga que no balancea del 22) o legajos marcados siguen en rojo: lo que el control
encontró manda sobre lo que no pudo mirar. Un control sin controlar no suma su universo a «legajos cruzados» ni a los
totales, no dibuja porcentaje ni historia, y el 19 (que cuenta parámetros) queda fuera como siempre.

**Lo que no cambia:** «Marcar como revisado» sigue dejando marcar aunque haya rojos o sin controlar (el «bloquea el
cierre» es sólo el texto del veredicto); las tarjetas siguen en el orden de siempre, con los sin controlar después de los
rojos (el reordenado por grupos es el paso 8). Los controles que no son del paquete y terminan en error siguen en rojo.

**Criterios que tomé yo (a confirmar con Guille):** (1) un control que no comparó a nadie pero dejó hallazgos fuera de la
cuenta de legajos (acreditaciones de un documento que no está en la base, pagas que no están en ningún archivo) sale «sin
controlar»: si esos hallazgos lo pintaran rojo, Contribuciones y Ausentismo nunca podrían salir sin controlar, porque
siempre los dejan cuando no comparan a nadie; los hallazgos igual se muestran en el titular y en el detalle. (2) Un control
que se cuelga al calcular («El control falló al calcular») también sale sin controlar.

**Alternativas descartadas:**
- Un rojo más suave o un amarillo para el sin controlar: sigue mezclando «hay diferencias» con «falta algo para mirar».
- Bloquear «Marcar como revisado»: Guille lo dejó para después.

## D-119 — Paquete Meta4: Variación de netos (01) marca por el neto sin retroactivos, anticipos cubiertos ni no habituales

**Fecha:** 09/12/2026 · **Decidió:** Guille (tarjeta del 09/12, y el criterio del 03/12 de aplicar el umbral a la
variación sin retroactivos ni no habituales).

**Qué:** el legajo se marca si el neto sin retroactivos, anticipos cubiertos ni no habituales varía más del umbral, o si
hay un anticipo descontado sin pagar. Si sólo el neto entero pasa el umbral (sube por el SAC, un retroactivo, un premio
nuevo o un anticipo cubierto), el legajo no se marca: queda en la tabla con sugerencia «explicado» y una línea
«Informativo» con las dos variaciones. Sin neto habitual el mes anterior manda el neto entero.

**Por qué:** en TIM junio 2026 el control marcaba 166 legajos y en 156 toda la suba era el aguinaldo. Marcarlos todos
tapaba los diez que había que mirar, y en junio y diciembre pasaba lo mismo en todos los clientes. Antes la app seguía al
script (manda el neto entero, con la pista «explicado» al lado, que igual cuenta).

**Lo que no cambia:** el umbral, el cálculo de lo no habitual (lo que no se cobró en alguno de los meses anteriores, por
mes de imputación; el SAC entra ahí) y el anticipo descontado sin pagar, que se marca siempre. El script sigue marcando por
el neto entero.

*(Nota del 24/12/2026: desde D-144 también se marca si los haberes habituales varían más del umbral, y al neto habitual se le devuelve lo que
lo no habitual sumó de aportes y Ganancias, comprobado en el legajo.)*


## D-120 — Tabulado de Axton: un .xls que es HTML sin `<html>` se lee como tabla, con las celdas como texto

**Fecha:** 10/12/2026 · **Decidió:** Claude, a partir del archivo real de GSMA de 11/2026 y una auditoría independiente (revisar con Guille).

**Qué:** `leerLibro()` (`js/utils/leerExcel.js`) lee con `raw: true` todo archivo HTML con una `<table>`
(también el que sí trae `<html>`). Si no trae `<html>` ni `<!doctype`, además lo envuelve en `<html><body>` y mete el
banner previo a la tabla como primera fila. Decodifica como UTF-8 si lo es y, si no, como Windows-1252. El .xlsx, el .xls
binario y el XML Spreadsheet 2003 se leen como siempre.

**Por qué:** sin `<html>` SheetJS no reconoce una página web y la lee como texto, así que el lector no encontraba la
columna Legajo. Con `raw: true` los importes quedan como texto y los pasa a número `toNum()`: sin eso SheetJS lee
«1.000,25» como 1,00025, y como el TOTAL GENERAL se distorsiona igual, el control cierra con números coherentes y mal.
Las fechas dd/mm/aaaa quedan como texto y `aIso` las lee como día/mes.

**La regla (pedido de Guille, 10/12):** vale para cada Excel, los existentes y los futuros. Los 27 lectores de `js/`
abren el archivo con `leerLibro()` y `tests/leerExcelUnico.test.js` falla si alguno vuelve a llamar a `XLSX.read` por su
cuenta. Si el archivo no es HTML, `leerLibro()` pasa las mismas opciones de siempre y no cambia nada.

**Dos caminos para el HTML:** `tabuladoControl`, `totalesConceptoParser`, `cuentasRedefinicionParser` y
`saldoVacacionesParser` ya leían el HTML con `tabuladoHtml.js` (se hizo para Plastic Omnium Florida) y lo siguen
haciendo; `leerLibro()` cubre al resto. Unificarlos es una limpieza aparte, no urgente.

**Lo que no cambia:** el corte del `.xls` web sin datos (marcos que apuntan a otra carpeta). El freno de columnas sin
Imp del GTN cuenta también los importes es-AR escritos como texto, que es como llegan desde HTML. El error de «no
encontré Legajo» nombra el rango y los encabezados de cada hoja y oculta toda fila con algún número o importe. Sin verificar: que el archivo que subió la analista es el mismo formato que el de
noviembre (se confirma cuando lo vuelva a subir) y el comportamiento con la versión de SheetJS del CDN (0.20.x): las
pruebas corrieron con la de `node_modules` (0.18.5).


## D-121 — Reporte Oxbow: la diferencia de Contribuciones que es el ART fijo sale "Explicada" (amarillo), no roja

**Fecha:** 10/12/2026 · **Decidió:** Willy, al aprobar el mockup.

**Qué:** en `js/controls/reporteOxbow.js`, si la diferencia de Contribuciones (reporte − preli) coincide, con hasta $ 1,00 de margen, con la
suma del ART fijo de uno o más períodos completos, el grupo sale "Explicada: ART fijo" en amarillo. El ART fijo es el
importe más repetido de las filas «Contributions ART Taxable Adjustment» (al menos 10 repeticiones y sin empate), sumado
por período. Se prueban todas las combinaciones de períodos (hasta 16) y se elige la de menos períodos. Si se aparta en más de
$ 1,00, el grupo sale como "No cierra", rojo. El margen de $ 1,00 es el mismo de cada grupo: lo decidió Willy el
11/12/2026 (antes era al centavo).

**Por qué:** en noviembre de 2026 el pie de Meta4 (el total de contribuciones de la preli) dejó de sumar el ART fijo de
la paga mensual y el reporte sí lo lleva. En los meses anteriores el pie sí lo sumaba. Por eso no se da por bueno en
verde: es un cambio de Meta4 a confirmar, y el amarillo obliga a que alguien lo mire.

**Descartado:** dejarlo en rojo, como en el validador original (el analista tenía que reconocer la diferencia de memoria);
y darlo por cerrado en verde (esconde un cambio de Meta4 sin confirmar).

**Abierto:** si la explicación debe limitarse a la paga mensual (hoy acepta cualquier conjunto de períodos completos,
incluidos períodos de una sola fila) PENDIENTE: falta la decisión de Willy (el residuo de centavos ya quedó resuelto con el margen de $ 1,00).

## D-122 — Reporte Oxbow: los totales de la preli se leen del PDF y se tipean sólo como respaldo

**Fecha:** 10/12/2026 · **Decidió:** Willy.

**Qué:** el Paso 2 pide el PDF de la preli y los tres totales (Haberes, Retenciones, Contribuciones) salen de ahí. Si el
PDF falla, se tipean. La hoja de totales es la última página que trae los cuatro rótulos (Total Haberes, Total
Descuentos, Total Netos, Total Contribuciones) y ninguna línea "Legajo:"; si la última página con los cuatro rótulos tiene
"Legajo:", se corta con error y no se toman los totales de un empleado. Los totales sólo se aceptan si Haberes −
Descuentos = Netos al centavo. Que el período del PDF sea distinto al de la corrida, que sea una quincena o que no se
pueda leer es una advertencia en el resultado y no frena (`js/parsers/preliPdfParser.js`,
`js/controls/reporteOxbow.js`).

**Descartado:** tipear siempre los tres totales, que era como los cargaba el validador.

**Por qué:** Willy lo pidió al revisar el mockup ("¿por qué no agregamos un lector de PDF para subir la preli?") y eligió
"PDF como primera opción y tipear por si falla". Tipear tres importes de nueve cifras es donde se cuela el error que el
control después da por bueno; el PDF es el mismo que el analista ya saca ("Liquidación TOTAL" o "TOTALES" del mes) y
el chequeo de netos impide tomar un número mal leído. Verificado con los PDF reales de septiembre y noviembre de 2026.

## D-123 — pdf.js entra como librería de runtime, cargada perezosa y con versión fija

**Fecha:** 10/12/2026 · **Decidió:** Willy, al elegir el lector de PDF (D-122); la forma de cargarla, Claude.

**Qué:** `js/utils/pdfjs.js` trae pdf.js (`pdfjs-dist` 4.10.38) de jsdelivr con `import()` recién al subir un PDF, igual
que ExcelJS al exportar; no está en `index.html`. La librería y el worker salen de la misma versión fija. En
`npm run servir:local` salen de `node_modules` (`scripts/servir-local.mjs`). Sin conexión, el cartel le dice al analista que
tipee los totales.

**Descartado:** sumarla como `<script>` fijo en `index.html` (la bajaría todo analista en cada apertura, aunque nunca use
el control) y escribir un lector de PDF propio (el texto de estos PDF viene comprimido y desordenado: no es un parser de
una tarde).

**Por qué:** no hay build step ni backend (CLAUDE.md), así que la única forma de leer un PDF en el navegador es una
librería por CDN; cargarla sólo cuando se sube un PDF repite el patrón que ya funciona con ExcelJS, y la versión fija
evita que un cambio de pdf.js rompa la lectura sin que nadie toque el repo.

## D-124 — Semáforo con unidad `grupo` y fichas de archivo con `extensions`

**Fecha:** 10/12/2026 · **Decidió:** Claude, al portar el validador (decisión técnica sin efecto en el criterio).

**Qué:** (1) `unit: 'grupo'` en `UNIT_NAMES` (`js/ui/controlsResults.js`) y `RUN_UNITS` (`js/ui/controlsWizard.js`): el
Reporte Oxbow cuenta los tres grupos del cierre, y fija el color con `semaforoFloor` (D-107). (2) Las fichas de
`js/ui/fileTypes.js` pueden declarar `extensions` (`['.csv']`); sin declarar valen `.xlsx` y `.xls`. De ahí salen el
`accept` del selector, el rechazo al soltar un archivo y los textos de `fileUpload.js`; para Excel los textos no cambian.
`reporte_oxbow_file` es la única ficha que no es Excel y se lee con su propio parser de texto, no con `leerLibro()`.

**Descartado:** contar legajos (el control no cruza por empleado: cierra tres totales) y un `if` en `fileUpload.js` por el
tipo de archivo del Oxbow (el componente de carga no nombra tipos de archivo).

**Por qué:** con legajos como unidad el denominador sería ~100 y un grupo que no cierra nunca cruzaría el umbral: el
semáforo mentiría en verde (CLAUDE.md, gotcha de `unitsTotal`). El reporte Oxbow es el primer archivo de la app que no es
Excel; `extensions` deja que la próxima ficha que no sea Excel se sume sin tocar el componente.

## D-125 — PAF de GSMA en PDF con jsPDF (excepción a "cero dependencias")

**Fecha:** 18/12/2026 · **Decidió:** Willy, al pedir el PAF de GSMA (pedido de Gaby del 17/12/2026); la forma de
cargarla, Claude.

**Qué:** el Payroll Authorisation Form de GSMA se baja como PDF de una página (`7_AAAA_MM_PAF.pdf`) armado con jsPDF
2.5.1. `js/utils/jspdf.js` la trae de jsdelivr recién al descargar el PAF, con versión fija y hash de integridad (SRI),
igual que ExcelJS y pdf.js (D-123). El mismo PAF va como hoja `Payroll Authorisation` dentro del GTN, con fórmulas.

**Descartado:** la impresión del navegador (`@page`), que es lo que se eligió para el reporte de OPmobility al descartar
jsPDF: deja el nombre del archivo y los márgenes en manos de quien imprime, y el PAF tiene que salir siempre igual y con
su nombre. También descartado: dibujar el PDF a mano sin librería (no es trabajo de una tarde).

**Por qué:** Willy eligió jsPDF el 18/12/2026 para que el PAF salga con un clic, igual al que se mandaba (el prototipo
de la analista ya lo usaba y su PDF de prueba es la referencia). Cargarla perezosa evita que la baje quien nunca usa el
control; el SRI evita que un archivo distinto en el CDN se ejecute.

## D-126 — FAL (6097) es una categoría propia de Rendimiento, también para las agrupaciones ya guardadas

**Fecha:** 23/12/2026 · **Decidió:** Willy pidió el concepto y los dos controles; el resto, Claude.

**Qué:** la agrupación compartida suma la categoría `fal` (6097). Entra en el Costo Total de Rendimiento vs Tabulado y
Rendimiento x EE; Rendimiento vs Asiento no la tiene (cruza contra la Contabilidad, no contra el Tabulado, y no se
pidió; desde D-129 la compara por total). Una agrupación guardada sin `fal` se completa con la semilla y el 6097 se saca de cualquier otro grupo: el
Reporte de Rendimiento lo informa en columna propia. Sin FAL de ningún lado (un mes anterior) no cambia el estado de
ningún centro de costo; con FAL en el Tabulado y sin columna en el reporte, se avisa y no queda en verde.

**Verificado con archivos reales de 12-2026:** el encabezado "FAL" se reconoce solo y el Costo Total por empleado también
lo incluye.

## D-127 — Rendimiento vs Tabulado compara RETIROS y suma el Tabulado de la otra empresa

**Fecha:** 23/12/2026 · **Decidió:** Willy; la forma de avisar cuando falta el archivo, Claude.

**Qué:** RETIROS (9200 + 9205) pasa a ser una categoría de Rendimiento vs Tabulado y entra en el Costo Total, con el mismo
casillero `tab2` que Rendimiento x EE (reemplaza lo que D-102 decía de este control). La agrupación editable sigue sin
RETIROS. Si el reporte trae retiros en un centro de costo, el Tabulado cargado no tiene ninguno y no entró el de la otra
empresa, RETIROS y COSTO TOTAL salen «sin comparar» y no como diferencia: falta un archivo (D-036).

**Verificado con archivos reales de 12-2026:** los centros de costo del Tabulado de la 03 son los del reporte y RETIROS
cierra al centavo en todos.

## D-128 — La agrupación por defecto de Rendimiento sigue la fórmula de la analista

**Fecha:** 23/12/2026 · **Decidió:** Willy, sobre la fórmula de la analista de Marval.

**Qué:** en CARGAS, 6110 y 6130 suman (son contribuciones; restaban) y se agregan 6165 y 6166 restando. En PRECIO se
agregan 4089 y 4899. El resto queda igual.

**Por qué:** con los archivos reales de 12-2026, la agrupación anterior no cerraba PRECIO ni CARGAS y ésta reproduce la
cuenta de la analista en todos los centros de costo. El Reporte de Rendimiento, sacándole dos errores que tiene ese mes,
da lo mismo.

**Qué no cambia:** una agrupación guardada gana siempre (D-039). El navegador que ya guardó la anterior la sigue usando
hasta que alguien apriete "Restaurar defaults" en el Paso 2.

## D-129 — En Rendimiento vs Asiento el FAL se compara por total

**Fecha:** 23/12/2026 · **Decidió:** Willy; la forma de avisar, Claude.

**Qué:** el total de la columna FAL del Rendimiento contra Debe − Haber de las filas con concepto 6097 **y** cuenta
1230013. Es semilla editable en el Paso 2 (`rvaConfig.fal`); una config guardada antes la toma sola.

**Por qué por total:** el asiento carga el FAL sin centro de costo. Y hacen falta la cuenta y el concepto juntos: la
contrapartida lleva el mismo concepto en la cuenta de aportes, y sumando las dos el neto da siempre cero.

**Cómo llega al control:** el lector de la Contabilidad descartaba toda fila sin centro de costo. Ahora las devuelve
sumadas por cuenta y concepto, sin legajo ni nombre, y el control sólo usa las del FAL: ninguna otra entra en un área.

**Qué se ve:** no entra en el COSTO TOTAL ni en la cuenta de centros con diferencia. Si no cierra, o si un solo lado lo
trae, el control no sale en verde. Si ninguno lo trae (un mes anterior), no se dice nada.

**Verificado:** en la Contabilidad real de 12-2026, el debe del 6097 en la 1230013 suma lo mismo que la columna FAL del
Rendimiento, al centavo, y sus filas vienen sin centro de costo (la suma la hizo la analista en su Excel). Con la Contabilidad real de 11-2026, que no trae FAL, el resultado es idéntico al de antes del cambio.

## D-130 — La Guía vive en la app, con pantallas dibujadas y no con videos ni capturas

**Fecha:** 24/12/2026 · **Pidió:** Willy, «un paso a paso tipo video» por control. **El formato lo eligió Claude;** Willy
todavía no lo vio funcionando.

**Qué:** la Guía es una ventana encima de la app. El paso a paso se arma solo con `help.how` y `additionalFiles` del
registry más una entrada por control en `js/guide/content/`, y lo dibuja `js/guide/screens.js`.

**Por qué no un MP4 ni capturas:** con 47 controles, un cambio de pantalla obliga a volver a grabar todo. Dibujada, se
toca una función. Y una captura de una corrida real no puede estar en un repo público.

**Por qué una ventana y no una pantalla con su dirección:** el analista la necesita con los archivos ya cargados en el
Paso 2, y cambiar de pantalla los pierde.

**Voz:** sólo voces instaladas en la PC (`localService`). Las «en línea» del navegador mandan el texto a un servidor, y la
app promete que nada sale de la máquina. Sin voz quedan los subtítulos.

**Qué obliga:** un control nuevo suma su entrada en el archivo de su familia; `tests/guide.test.js` falla si falta. Los
límites que cuenta cada guía son los del código de hoy: si se arregla uno, se saca de ahí.

## D-131 — Variación de netos marca desde el 10 %, y el porcentaje se puede cambiar por cliente

**Fecha:** 24/12/2026 · **Decidió:** Willy, al revisar el mockup de resultados: «Lo haría hasta el 10% o a definir por el
analista».

**Qué:** el umbral pasa de 20 % a 10 % y es el parámetro `umbral_neto_pct` de "Parámetros del cliente" (Paquete Meta4), con
la opción de uno distinto por empresa. Un valor propio sale en el resultado como "específico del cliente", con su motivo.

**Por qué como parámetro del cliente y no una casilla en cada corrida (lo eligió Claude):** queda escrito quién lo cambió y
por qué, y dos analistas que corren el mismo cliente con la misma configuración ven lo mismo.

**Qué obliga:** con 10 % se marcan más legajos que antes. Lo que no cambia es sobre qué se mide: el neto sin retroactivos,
anticipos cubiertos ni no habituales (D-119). Una corrida ya guardada conserva el resultado con el 20 %. El script de
Python sigue en 20 % hasta que se lo cambie: comparar la app contra el script va a dar diferencias por eso.

## D-132 — La barra de la planilla entra en un renglón, y el Exportar de arriba cambia de nombre

**Fecha:** 24/12/2026 · **Decidió:** Willy, al aprobar el bloque «La planilla que comparten todos» del mockup de resultados.
El detalle de cómo lograrlo lo eligió Claude.

**Qué:** cinco chips, marcas, buscador, cantidad de filas, Ampliar y Exportar van en un solo renglón a partir de 1.280 píxeles.
Para eso cede ancho el buscador, Ampliar queda sólo con el ícono (el nombre aparece al pasar el mouse), el aviso de filtro
activo baja a una línea chica y se saca el cartel «N con diferencias» donde ya está el chip «Con diferencia N».

**Qué no cambia:** los cinco chips con sus palabras y su orden (D-074), y que Exportar va último a la derecha.

**Dos Exportar en la misma pantalla:** bajan cosas distintas, así que se quedan los dos. El de la barra superior se llama
«Exportar corrida» (el veredicto, una fila por control) y el de la planilla sigue siendo «Exportar» (el detalle).

## D-133 — El aviso de privacidad es un renglón de la barra, y la app usa una sola tipografía

**Fecha:** 24/12/2026 · **Decidió:** Willy, al aprobar el bloque «Barra, aviso y tipografía» del mockup de pantallas.

**Qué:** el aviso es un renglón de la barra superior que no se puede cerrar («Los datos no salen de tu equipo»); al tocarlo se
abre el texto completo, sin cambios de redacción. Con poco lugar se acorta a «Datos en tu equipo», nunca se saca.

**Por qué:** es condición del negocio que esté, y el cartel anterior se cerraba una vez y no volvía hasta la próxima sesión. Un
renglón fijo está más presente y no le saca lugar al trabajo.

**Tipografía:** Plus Jakarta Sans en todo (`--font` apunta a `--font-tool`), que es la de herramientas internas de Payroll según
hya-brand §10. En el tema Intenso los títulos siguen con DM Serif Display. La letra de las tablas pasa de 13 a 12,5 píxeles
porque Plus Jakarta es más ancha. El PDF imprimible de Variaciones queda con Source Sans Pro: es un entregable, no la app.

**Íconos:** salen de `js/ui/icons.js`. Los controles siguen escribiendo sus ítems de exportar con el emoji adelante y
`labelConIcono()` lo cambia al dibujar, así un control nuevo no tiene que saber de íconos.

## D-134 — Las diferencias que se repiten se muestran como un motivo, y el motivo no afirma la causa

**Fecha:** 24/12/2026 · **Decidió:** Willy, al aprobar los bloques «Veredicto» y «Motivos» del mockup de resultados. Los cortes
de abajo son criterio de implementación y se pueden cambiar.

**Qué:** `js/controls/motivos.js` lee el resultado ya guardado de un control y junta las diferencias del mismo concepto que
tienen el mismo importe al centavo, el mismo porcentaje con dos decimales, un lado en cero, o el mismo problema informado por
el control. Lo que no se parece a nada queda en «Casos sueltos».

**Por qué:** veintiún legajos con el mismo porcentaje de más son un aumento aplicado de un solo lado. Mirarlos de a uno son
veintiún búsquedas para llegar a la misma respuesta.

**Cortes:** con importes hacen falta 3 casos, porque dos pueden coincidir por casualidad; con un problema que el control ya
nombra igual alcanzan 2. Se arma primero el grupo más grande, así un aumento no queda partido porque tres legajos tienen además
el mismo sueldo. Dos conceptos se juntan sólo si son exactamente los mismos legajos con el mismo porcentaje.

**Con muchos legajos, tres iguales no alcanzan.** Entre 1.000 legajos que varían cada uno lo suyo aparecen decenas de tríos con el
mismo porcentaje de pura casualidad. Un grupo se informa sólo si es más grande que lo que daría el azar con esa cantidad de casos
parecidos alrededor (`esCasualidad`). Si los importes
vienen redondeados a miles o a cientos, lo tiene en cuenta. Medido con 40 corridas al azar por tamaño: casi ningún motivo falso, y un
aumento de 15 legajos se vio siempre. Con pocas diferencias siguen alcanzando 3.

**La pista la declara cada control.** Un aumento explica un sueldo distinto; no explica un aporte ni unos días de vacaciones. Los
controles que no la declaran muestran el dato sin sugerir nada. Lo encontró la auditoría previa al merge, igual que el caso de un
legajo marcado por dos cosas a la vez (el CBU y el importe): son dos motivos, y la observación del control se ve siempre.

**Lo que no hace:** no decide quién tiene diferencia, no cambia conteos ni colores, y no dice la causa: «todos con 12,00 % más»
es el dato y «un aumento aplicado de un solo lado da exactamente esto» es la pista. Si sus casos no suman lo mismo que cuenta el
control, el bloque no aparece: mejor nada que otro número. `tests/helpers/motivosCoinciden.js` lo comprueba en los tests de cada
control, para que un cambio en cómo se marca una diferencia no lo apague sin que nadie se entere.

**Quedan afuera a propósito:** los que cuentan otra cosa que legajos o centros de costo (Acreditaciones, Reporte Oxbow, Parámetros con
vigencia), Novedades para el importador, el Cruce por Agrupadores (oculto) y los que sólo generan un reporte.

## D-135 — Los resultados van agrupados por lo que piden, y cada legajo se ve una sola vez

**Fecha:** 24/12/2026 · **Decidió:** Willy: los grupos y la tabla de legajos el 09/12, los cuadraditos el 24/12.

**Grupos:** con diferencias, sin controlar, sin diferencias y no comparan, en ese orden. Los dos últimos van plegados. Un control en
rojo que no marcó a nadie y no comparó nada es un control que no pudo correr: va con los «Sin controlar». Si comparó, va con las
diferencias aunque no nombre legajos (corregido el 25/12, D-184). Un amarillo sin
diferencias queda a la vista, porque avisa que algo no se miró.

**Legajos por control:** una fila por legajo y un cuadradito por control. Sólo tienen columna los controles que marcaron a
alguien; los demás se cuentan abajo. El cuadradito gris dice «No lo marcó» y no «Sin diferencia»: los controles informan a quién
marcaron, no a quién no pudieron comparar. Si un control no informa a quién marcó, se nombra.

## D-136 — Comparar con la corrida anterior: quién se corrigió, quién sigue y quién es nuevo

**Fecha:** 24/12/2026 · **Decidió:** Willy el bloque y sus tres números; los criterios de abajo, la sesión.

**Con cuál se compara:** la última corrida anterior del mismo cliente, el mismo período y la misma empresa (en el Paquete Meta4) que
tenga algún control en común. Se buscan hasta cinco corridas para atrás.

**«Corregido» es que hoy se comparó y cierra.** Que un legajo no se marque no alcanza: pudo no venir en el archivo, venir sin el dato,
pasar a egreso o faltar una columna. Esos salen como «ya no se marcan», con la aclaración. Para afirmarlo, el control tiene que guardar
la cuenta de todos los que miró (`DIFERENCIAS` en `js/controls/compararCorridas.js`): Brutos, GS Pers, NR, Rendimiento x EE, Control
de Netos, GTN y Variación de netos del paquete. En los demás, el que sale de la lista es siempre «ya no se marca».

**Con varios controles, cada legajo cae en un solo lugar.** Es nuevo si algún control lo marca y antes no lo marcaba, aunque ya saliera
en otro. Es corregido sólo si hoy no lo marca ninguno y no estaba marcado en uno que hoy no se pudo comparar.

**No se compara** si una de las dos falló o quedó sin controlar, si el control no informa a quién marcó, si cambió la quincena, la
empresa o la forma de leer el legajo, o si las dos nóminas comparten menos de la mitad de la gente. Si el mismo legajo aparece escrito
distinto en las dos (con ceros adelante) tampoco, porque saldría corregido y nuevo a la vez. Los controles que quedan afuera y pueden
tener algo para mirar se nombran, y la frase habla sólo por los que se pudieron comparar.

**Sin cubrir:** Novedades vs Liquidación no guarda la quincena, así que dos quincenas del mismo mes se comparan. No dice «corregido».

**No se guarda nada nuevo:** sale de las corridas que ya están en el navegador, vueltas a resumir con el monto con que se corrieron.

## D-137 — Paquete Meta4: lo que falta a la vista, lo completo plegado, y lo que no se cargó queda «sin controlar»

**Fecha:** 24/12/2026 · **Decidió:** Willy la pantalla (09/12 y 24/12); los detalles de abajo, la sesión.

**Qué queda afuera de la vista:** las tablas del paquete, los parámetros iguales a la regla general, el número de catálogo de cada
control y los controles listos, que van plegados con su cuenta. De cada control se dice sólo lo que le falta o su salvedad.

**Archivos sueltos:** se suman al paquete cargado y no lo reemplazan; sólo lo reemplaza otra carpeta con sus CSV. Un ZIP sólo puede
ser el de ARCA y se toma solo. Un Excel o un TXT puede ser la planilla o el del banco: se pregunta, no se adivina por el nombre.
Un CSV solo tampoco reemplaza el paquete: dejaría todo sin poder correr. Lo reemplaza una carpeta, o archivos que traigan el
resumen o el acumulado. Lo que no se usó o no se contestó queda nombrado, también al volver de los resultados.

**Lo que se guarda es qué destildó el analista**, no lo tildado: al cambiar el período y volver, los controles quedan como estaban.
Al control que esperaba un archivo y lo recibe se lo vuelve a tildar.

**El control tildado que sigue esperando algo entra a la corrida como «sin controlar»**, con el motivo. Sin eso, un mes sin el
archivo del banco se veía igual que uno controlado. Para dejarlo afuera hay que destildarlo. Los que no se pueden con el paquete no
entran: hay que pedirlo de nuevo, y la barra dice cuántos son.

**Falta del mockup:** la cuenta de los que no aplicaron en la última corrida, los otros controles del cliente en la misma pantalla y
el Excel de particularidades.

## D-138 — El mapa, el gráfico y el resumen para pegar: qué muestran y cuándo se callan

**Fecha:** 24/12/2026 · **Decidió:** Willy los tres bloques; los criterios de abajo, la sesión.

**Van plegados y siguen al motivo elegido.** Sirven para entender un motivo, no para encontrar la diferencia: a eso contesta el
bloque de arriba. Sin motivos no hay mapa ni gráfico.

**El mapa sale sólo si el control guardó a todos los que miró** (`js/controls/nomina.js`): las filas tienen que ser tantas como los
legajos que dice haber controlado. Varios guardan sólo lo que hay que revisar, y dibujar eso haría ver que casi todos tienen
diferencia.

**«Están juntos»** se mide por el lugar en la lista y no por el número de legajo: los casos ocupan un tramo de hasta una vez y media
su cantidad, y ese tramo es a lo sumo el 60 % de la nómina. Con menos de tres casos no se dice nada. Es una pista, no la causa.

**El gráfico es de un concepto por vez**, porque los días y los pesos no comparten eje, y sólo de los que tienen tres diferencias o más.

**El resumen se arma con conteos y nunca con el titular del control**, que a veces lleva un importe o un legajo.

## D-160 — Vistas por tipo de control: qué afirma cada una y cuándo no aparece

**Fecha:** 24/12/2026 · **Decidió:** Willy las vistas, y el corte de 10 % o el que defina el analista; los criterios de abajo, la
sesión. Una auditoría aparte corrió los controles con datos inventados para refutarlas y de ahí salieron varias reglas.

**Regla común:** la vista lee del resultado guardado y no recalcula ninguna diferencia. Si lo que dibuja no coincide con lo que el
control dijo, no aparece: el resto de la pantalla queda como estaba.

**La diferencia abierta por concepto** tiene que sumar el total. Lo que falte se llama «dentro del margen» sólo si ningún caso
quedó con un importe de un solo lado; ésos van en su propio renglón. En Control de Netos lo que no se explica va aparte.

**Los centros que se compensan** se nombran sólo si el par es único: con dos centros a los que les falta lo mismo no se elige uno.
Es una pista de imputación, no la causa.

**Las pruebas del asiento** buscan por cuenta y por concepto. En la contabilidad desglosada no se busca por concepto: su
contrapartida va dentro del neto y todos parecerían incompletos.

**La franja** marca a los mismos que el control con el corte de la corrida; si no (una corrida vieja, un corte distinto por
empresa), no se dibuja. Mover el corte no cambia la corrida (D-069): se guarda como parámetro del cliente para la próxima.

**El calendario** conoce los feriados de fecha fija (Ley 27.399) y no los trasladables, los puente, Carnaval ni Viernes Santo: lo
dice al pie. Una fecha que no existe queda nombrada abajo. Parámetros con vigencia no tiene calendario porque guarda la fecha
dentro de un texto. Contabilidad desglosada del Paquete y el reporte Oxbow no guardan sus líneas y no tienen las pruebas.

## D-161 — Recorrido de la novedad, ficha de entrega y recibo: qué afirma cada uno

**Fecha:** 24/12/2026 · **Decidió:** Willy las tres vistas; los criterios de abajo, la sesión. Una auditoría aparte corrió los
controles con datos inventados y varias reglas salieron de ahí.

**El recorrido** une por legajo y concepto lo que ya guardó cada control; si uno no corrió, se ve la parte que haya. Una novedad
que no se pudo ver no se da por perdida. Lo que no entra al dibujo (de otro mes, lo que no se pudo leer) se nombra abajo, y con eso
la pantalla no dice que no se perdió ninguna.

**La ficha de entrega** no dice que el archivo está bien: dice qué revisó la app y qué quedó para mirar. Una columna obligatoria
vacía es para mirar; una opcional sin asignar suele ser a propósito y sólo se nombra.

**El recibo de Control de Netos** compara lo que debería ser con lo que salió. Las retenciones de lo liquidado son lo que falta entre
los haberes y el neto, así que ahí cae cualquier concepto sin declarar en la configuración, y el texto lo dice. Se marca un renglón
sólo si su efecto en el neto da al centavo lo que falta (entró dos veces, no entró, o sin aportes) y es el único que lo da.

## D-162 — Modo admin: qué cuenta como «para mirar» y cómo se mide el efecto de un monto

**Fecha:** 24/12/2026 · **Decidió:** Willy las pantallas (mockup aprobado); los criterios de abajo, la sesión.

**Un panel sin guardar no es un error.** El control corre igual, con los valores de fábrica. Se nombra porque esos códigos salieron
de la liquidación que había a mano cuando se armó el control. El catálogo de conceptos no se cuenta: sin uno propio vale el estándar.

**Lo que cambió sin publicar** se compara contra la última configuración publicada que aplicó ese navegador (la base de D-150). Sin
base no se dice nada. Una fila guardada sin nada adentro no es un cambio, y un cliente oculto se avisa aparte: no va en el archivo,
pero tampoco se le borra a nadie.

**El efecto de un monto** vuelve a medir la corrida guardada, no la recalcula ni la modifica. Vale porque los controles que usan el
monto del cliente cuentan sus diferencias al mostrar el resultado; Novedades vs Liquidación las decide al correr y por eso se
nombra aparte. Un test frena si un control nuevo hace lo mismo y nadie lo anotó.

## D-163 — Inicio: en qué grupo cae un cliente y con qué botón sigue

**Fecha:** 24/12/2026 · **Decidió:** Willy la pantalla (mockup aprobado); los criterios de abajo, la sesión.

**Los grupos.** «Para empezar» es no tener ningún resultado en el mes. «Cerrados» es que la corrida que vale de todos los controles
corridos esté marcada como revisada, tenga o no diferencias: revisar es haberlas mirado. El resto está «En revisión». Los controles que
el cliente tiene y nadie eligió este mes no cuentan, porque la app no sabe cuáles tocaban.

**Un amarillo sin diferencias** es un control que no comparó nada (D-107): dice «sin comparar», nunca «dentro del umbral».

**El botón de un mes sin correr** repite lo de la última vez: Paquete Meta4 o elegir controles. Sin historial, va al paquete si todos
los controles del cliente salen de ahí.

**Los meses anteriores** se leen después de mostrar la lista, porque son los resultados de toda la cartera. Un mes sin corridas dice
«sin correr»: desde cuándo es cliente no está guardado y no se supone.

**Cliente parecido:** mismo nombre sin acentos, puntuación ni tipo de sociedad, o uno adentro del otro desde cinco letras. Avisa y
no frena, porque puede ser otra empresa del mismo grupo.

## D-164 — Asistente: qué controles vienen marcados y por qué el grupo no está en el registry

**Fecha:** 24/12/2026 · **Decidió:** Willy las pantallas (mockup aprobado); los criterios de abajo, la sesión.

**Vienen marcados** todos los controles elegidos en el último mes anterior al actual que tenga corridas del asistente, junten una o
varias. Los del Paquete Meta4 no cuentan: se corren en su pantalla. Si el último no fue el mes pasado, la pantalla dice cuál fue.

**El grupo de cada control** está en `js/controls/elegirControles.js` y no en el registry porque no cambia cómo corre: es dónde se lo
busca. Un control sin grupo aparece en «Otros» y un test lo frena. La frase de cada renglón es la de la Guía, para no escribirla dos veces.

**Abrir un resultado antes de que termine la corrida** muestra lo mismo que se va a guardar. Se guarda igual que antes, todo junto al
final: si se cancela, lo que se estaba mirando no queda.

**30/12/2026 · Willy:** vuelve el filtro por origen (General, sistema, convenio o cliente), que esta entrada había sacado sin decirlo. Convive con
los grupos: el grupo dice qué mira el control y el origen, de quién es. El texto sale de `origenDelControl` (`js/controls/scope.js`).

## D-166 — Estado mensual: qué controles aparecen y qué dice cada celda

**Fecha:** 24/12/2026 · **Decidió:** Willy la grilla (controles en renglones, meses en columnas, sólo los que el cliente usa, el
número y el color); los criterios de abajo, la sesión.

**«Los que usa»** son los que ese cliente corrió alguna vez, en cualquier año, borrador o definitivo. No los que se le ofrecen: un
cliente de Meta4 tendría veintiuno en blanco. Los ofrecidos que nadie corrió se nombran abajo, porque también es una respuesta.

**Un borrador no se pinta.** La grilla cuenta definitivos, como siempre. Donde hay sólo un borrador la celda lo dice con borde
punteado, sin color ni número: antes se veía igual que un mes sin correr.

**«Con diferencias»** en la frase de arriba y en el filtro no incluye al amarillo sin ninguna diferencia, que es un control que no pudo
comparar todo (D-107). En la grilla ese lleva un signo de exclamación.

**El año que se abre** es el de la última corrida guardada, no el del calendario: en enero se está mirando el que cerró.

## D-165 — Cargar todos los archivos juntos: qué decide la app y qué pregunta

**Fecha:** 24/12/2026 · **Decidió:** Willy la zona única, que la app reconozca cada archivo y que pregunte sólo lo que no pudo resolver; los
criterios de abajo, la sesión. Cuatro auditorías lo probaron en el navegador para refutarlo: cada una encontró caminos por los que un
control corría con otro archivo u otra columna sin que se viera, y de ahí sale casi todo lo que sigue.

**El criterio:** un archivo o una columna equivocada no da un error, da un número coherente. Ante la duda se pregunta.

**Qué archivo es.** Lo dice la sigla del nombre, y tiene que haber un solo lugar posible. No se decide por descarte ni por el contenido. Una
palabra común («costo», «sueldos») no alcanza, y una que dice que es otro reporte pesa más que la sigla («Rendimiento por empleado» no es el
de centros). Un lugar ocupado no se pisa: se pregunta.

**Qué columna es.** Se usa sin preguntar la que se llama igual que el concepto, o la que trae su código con un nombre parecido. La que sólo se
parece se muestra antes. En el Tabulado queda ofrecida y sin asignar.
- En el Rendimiento, la primera columna es el código de centro sólo si no tiene título o si su título habla de un centro.
- Una columna confirmada que ya no viene se pregunta siempre, con la nueva ofrecida. La excepción es el mismo código con otro nombre (D-039).

**Qué se guarda.** Lo que alguien eligió. Lo que la app reconoció sola se reconoce de nuevo cada mes; guardarlo lo haría pasar por una
decisión del analista, que siempre gana. Al contestar una columna de un reporte se guarda el formulario entero, con las que estaban
plegadas. Una opcional del Tabulado que se deja sin columna queda dicha y no se vuelve a ofrecer; se deshace con «⊘».

**El catálogo propio se lee primero** cuando viene en la misma tanda, porque dice cómo se llaman las columnas de los demás. Si hay que contestar
algo sobre él, los otros esperan. Cargarlo después no vuelve a leer lo que ya estaba.

**La pantalla y lo que corre no se separan.** Un archivo compartido por dos controles es uno solo, se destilde lo que se destilde.

*(Ampliada por D-171, después de probarla con archivos reales.)*

## D-139 — Modo revisión: qué es una decisión y contra qué se guarda

**Fecha:** 24/12/2026 · **Decidió:** Willy el modo, las cuatro respuestas, que los motivos vayan primero y que se sume al Excel; los
criterios de abajo, la sesión. Una auditoría aparte lo probó en el navegador para refutarlo y de ahí salieron varias reglas.

**Responder no cambia el control.** Una diferencia explicada sigue siendo una diferencia: el conteo, el color y el veredicto no se tocan.
*(Actualizada por D-167: tres avisos se pueden aceptar, aparte de este modo, y dejan de contar para el color.)*

**La respuesta se guarda contra la diferencia, no contra el motivo:** legajo, concepto, los dos importes y lo que dijo el control. Si
mañana la app agrupa distinto, lo respondido sigue valiendo; si el importe cambió, es otra diferencia y hay que mirarla.

**Nada queda afuera sin decirlo.** Un control que no junta motivos entra de a un legajo, o entero si no dice a quiénes marcó. Lo que
marcó y no es de un legajo (un archivo que no se pudo leer) también espera respuesta. Los que quedaron sin controlar se nombran al pie.

**«Dejar para después» no resuelve.** Con decisiones sin resolver la corrida se puede marcar como revisada, y se pregunta antes: Willy
lo confirmó el 24/12/2026, por ahora así. A quien no usó el modo no se le pregunta nada.

**El Excel de «Exportar corrida» lleva la hoja «Decisiones»**, con legajo y sin nombre (Willy, 24/12/2026). Si ese archivo va a un cliente, hay
que sacarla antes.

**Con la corrida marcada como revisada** las respuestas se ven y no se cambian. Dos pestañas no se pisan: la segunda avisa.

**Entre corridas sólo se recuerda,** y sólo dentro del mismo mes. Llevar una explicación de un mes a otro es parte de la plataforma del
equipo, que está en diseño.

## D-140 — El verde sólo sale si de verdad se comparó

**Fecha:** 24/12/2026 · **Decidió:** Guille, al aprobar las recomendaciones del informe de auditoría del código. Lo que
eligió Claude está aparte, abajo. Cita D-043, D-107, D-118, D-090, D-020 y D-036.

**El problema:** varios controles salían en verde, o decían «todos coinciden», sin haber comparado: el empleado que faltaba
en un archivo no se nombraba, una columna sin asignar se leía como vacía y un archivo de otra empresa daba cero diferencias.

**Las reglas:**
1. **El empleado o centro de costo que está en un solo archivo es una diferencia.** Cuenta para el color y se lista diciendo
   de qué lado falta. Del Tabulado sólo cuenta el que tiene importe en lo que el control mira: si no, sería toda la nómina.
2. **Lo que quedó sin comparar por otro motivo** (columna sin asignar, importe vacío o ilegible, categoría que no está en la
   escala) no es diferencia, pero impide el verde: amarillo si se comparó una parte, «Sin controlar» si no se comparó nada.
   No comparar nada manda sobre la regla 1: con el archivo de otra empresa el titular dice que nadie coincide y qué revisar,
   en vez de un rojo con toda la nómina.
3. **Un control que corrió y no pudo comparar nada sale «Sin controlar»**, aunque por dentro termine en error.
4. **El titular, el veredicto y los contadores dicen lo mismo que el color.** Nunca «todos coinciden» si algo quedó afuera:
   cuántos y por qué.
5. **Lo que el cliente no usa no es «sin comparar».** El concepto declarado ausente (⊘) en Brutos, GS Pers y NR no se
   controla, y la novedad marcada como «otra unidad» en Novedades vs Liquidación no cambia el color.

**El porcentaje de Brutos, GS Pers y NR** se mide sobre los empleados que tienen algún concepto del control en cualquiera de
los dos archivos, no sobre todas las filas. Con pocos empleados, uno solo alcanza para el rojo.

**Cómo queda en el código:** cada control declara cuánto comparó con `coverageFlags({ compared, uncompared })`
(`js/controls/semaforo.js`), que devuelve «Sin controlar», piso amarillo o nada. Como red de contención, `semaforoTierOf` da
«Sin controlar» si el control contó cero unidades, sin diferencias ni piso declarado. Brutos, GS Pers y NR comparten la
cuenta en `js/controls/cruceDosLados.js`. `tests/verdeSoloSiComparo.test.js` recorre el registry: un control nuevo tiene
que probarse ahí o decir por qué no.

**Qué cambia de decisiones anteriores:**
- **D-043:** «nada evaluado» en Brutos y GS Pers pasa de rojo a «Sin controlar». La cobertura parcial, que no cambiaba el
  color, ahora sale en amarillo.
- **D-107:** el GTN de GSMA sale en amarillo también si falta el ER Net Paid de algún empleado, no sólo si falta el de todos.
  Con ninguno comparable sigue en amarillo y no «Sin controlar», porque el GTN se genera igual. Los demás avisos siguen sin
  cambiar el color. *(Nota del 24/12/2026: el concepto que no cierra con el TOTAL GENERAL también lo cambia; ver D-145.)*
- **D-118:** «Sin controlar» deja de ser sólo del paquete Meta4. Los dos controles de Novedades lo usan también cuando
  frenan con un error; en los demás de afuera del paquete, frenar por un dato que falta sigue en rojo.
  *(Nota del 24/12/2026: ya no vale. «Falta un archivo» es «Sin controlar» en todos; ver D-145.)*
- **D-090:** queda resuelta su limitación. Rendimiento vs Tabulado lista los centros que están sólo en el Tabulado.

**Excepciones:**
- **Variación entre quincenas (POP):** el legajo que está en un solo archivo es «sin comparar», no diferencia. Axton deja
  legajos afuera de su reporte con un criterio que todavía no se conoce (§8 de su spec).
- **EE x CATEG:** el que está en un solo archivo cuenta como diferencia, y el chip sigue diciendo «Sin comparar» (D-082).
- **Rendimiento x EE con un solo Tabulado:** el legajo del reporte que falta ahí puede ser de la otra empresa: sin comparar.
  Lo mismo los RETIROS de Rendimiento vs Tabulado sin el archivo de la otra empresa (D-127).
- **Rendimiento vs Asiento:** el centro que se reparte persona por persona y no se pudo repartir impide el verde y no cuenta
  como diferencia: faltan sus legajos en el listado (D-101).
- **Conceptos sin cuenta contable** (Piano, FINADIET y Desglosada): se siguen excluyendo a propósito. Se listan en pantalla
  con filas e importe, no cambian el color y no van al Excel del asiento, que lo recibe Finanzas (D-020). La fila que sí tiene
  cuenta y no trae un importe legible impide el verde, porque el asiento cierra igual sin ella.

**Criterios que tomé yo (a confirmar con Guille):**
1. **Dotación, alta del mes sin liquidar:** se espera que cobre quien ingresó hasta el último pago del mes, sin pasar del
   último mes liquidado. El que ingresó después se informa y no se marca.
2. **Novedades, fila con datos y sin legajo:** baja a amarillo. El total al pie («Total», «Subtotal», «TOTAL GENERAL») se
   reconoce y sólo se informa.
3. **Netos, básico fuera de escala con el neto bien:** amarillo sólo si en alguna categoría la mitad o más de los legajos
   verificados está fuera de escala, que es la señal de una paritaria sin aplicar. El caso suelto se lista y se nombra sin
   cambiar el color, porque suele ser un proporcional por licencia, alta o baja: con un amarillo por cada uno, el control
   quedaría amarillo todos los meses y nadie lo miraría. No cuentan los fuera de convenio ni quien no liquidó nada.
4. **Empleado en los dos archivos con el importe vacío en uno** (Brutos, GS Pers, NR): sin comparar, no diferencia.

**Alternativas descartadas:** listar en amarillo al que falta en un archivo, sin contarlo como diferencia; medir el
porcentaje sobre toda la nómina, que esconde los casos cuando el concepto lo cobran pocos; y pedir amarillo sólo si lo que
quedó sin comparar supera el monto de diferencia del cliente.

**Consecuencia:** las corridas guardadas se vuelven a resumir con estas reglas, así que al reabrir una vieja puede cambiar de
color. Lo que esa corrida no guardó (por ejemplo, un centro que estaba sólo en el Tabulado) no se inventa.

**Qué no cubre:** lo que se lee mal sin que nadie se entere. En el Importador de Novedades un `#N/D` se toma como celda vacía
y un texto con números se convierte en número; las dos cosas pueden salir en verde.
*(Nota del 24/12/2026: resuelto en D-143. Las dos quedan afuera, con aviso.)*

## D-141 — Ningún resultado viejo, parcial o tapado se lee como el actual

**Fecha:** 24/12/2026 · Tanda 2 de la auditoría del código (la 1 es D-140). Willy aprobó el 24/12 las recomendaciones del
informe. El punto del borrador que no tapa un definitivo con diferencias salió al corregir y falta que lo confirme. Cita D-056, D-069, D-089, D-098 y D-118.
*(Actualizada por D-167: Willy lo confirmó el 24/12/2026.)*

**El problema:** el asistente podía mostrar el resultado de los archivos anteriores, o la corrida de un cliente en la pantalla
de otro. Un control que se rompía cortaba la corrida y dejaba guardada una vacía. Y el inicio miraba una sola corrida del mes:
correr después otro control ponía en verde un mes que tenía un rojo.

**Las reglas:**
1. **La corrida se guarda entera al final, o no se guarda.** La corrida, sus archivos y sus resultados van en una sola
   transacción. Si el navegador se queda sin espacio, o el cliente se borró en otra pestaña, no queda nada a medias y la pantalla
   dice qué hacer. La cancelada se guarda con sus archivos y su nota, sin resultados, como en D-056.
2. **Un control que se rompe no corta a los demás.** Se guarda `{ roto: true, error }` y sale «Sin controlar». Lo mismo un
   resultado viejo que esta versión ya no puede leer. Toda pantalla que lea resultados guardados usa `safeSummarize` y
   `safeRenderResults`: con una sola que no lo haga, un resultado ilegible de un mes impide abrir otro.
3. **El estado del mes sale del último resultado de cada control entre todas las corridas del mes**
   (`latestResultByControl`), no de una sola corrida:
   - Un «Sin controlar» más nuevo no tapa un rojo: no controló nada, así que no lo desmiente. A un verde o un amarillo sí lo
     reemplaza.
   - Un borrador que da mejor no tapa un definitivo con diferencias: el mes mejora al marcar la corrida nueva. Un borrador que
     da peor sí se muestra.
   - Una corrida sin ningún resultado no cuenta.
   - «Resultados», en el inicio, abre la corrida del peor control del mes; a igual color, la última. Nunca la de otro mes.
   - «Estado mensual» usa la misma regla sobre las definitivas, y sobre todas si se tilda «Incluir borradores».
   - La evolución mes a mes toma, de cada control, el definitivo; el borrador, sólo si no hay otro.
4. **Qué falta de una corrida se pregunta en un solo lugar** (`missingControls`): el control que se eligió y no tiene resultado
   guardado sale «Sin controlar», con su nombre, y la corrida no dice «Listo para liberar».
5. **Al salir del asistente se apagan sus flechas y su dibujo.** La corrida en curso termina y se guarda en su cliente. Si no se
   pudo guardar, el aviso aparece igual en la pantalla donde esté el analista.
6. **Se pueden borrar corridas en borrador**, desde «Detalles del run». Las definitivas primero vuelven a borrador.

**Además:** el resultado de una ejecución rápida se descarta al salir de él, así que para verlo de nuevo hay que correr. «Volver
a la configuración» trae el Tabulado de esa corrida y no el último cargado; pasadas las 2 horas en memoria lo pide de nuevo.

**Qué cambia de decisiones anteriores:**
- **D-089:** la evolución elegía una corrida por período; ahora elige por control.
- **D-098:** la configuración que se retoma incluye el Tabulado. Antes salía de la memoria del asistente y podía ser de otro mes.
- **D-118:** el control que se rompe sale «Sin controlar» también fuera del paquete. El que frena por un dato que falta sigue como
  dice D-140.

**Cómo queda en el código:** `js/controls/runCompleteness.js`, `js/controls/safeSummarize.js` y `saveCompleteControlRun` en
`js/db.js`. Tests: `tests/runCompleteness.test.js`, `tests/controlRunStorage.test.js`, `tests/e2e/corridaVigente.spec.js` y
`tests/e2e/corridaIncompleta.spec.js`.

**Límite conocido:** dos corridas del mismo control para empresas distintas del mismo mes cuentan como una sola: vale la última.
Si la primera quedó en rojo, en borrador, y la segunda, de otra empresa, da verde, el inicio no muestra ese rojo. Las dos siguen
guardadas.
*(Nota del 24/12/2026: resuelto para el paquete Meta4 en D-144, que guarda qué empresas miró. En el asistente sigue igual.)*

## D-142 — La configuración compartida no lleva datos de empleados, y la página sólo carga lo que está en su lista

**Fecha:** 24/12/2026 · Tanda 3 de la auditoría del código (la 1 es D-140; la 2, D-141). Willy aprobó el 24/12 las
recomendaciones del informe. Cita D-013, D-037, D-110, D-125 y D-150.

**Para qué:** la configuración que se exporta desde `#/admin` la recibe todo el equipo y se publica con la app. Lo que es de una
persona se queda en el navegador de quien lo cargó.

**Las reglas:**
1. **Cada configuración declara qué campos son de personas** (`personalFields` en el registry; `[]` si ninguno). Hoy son los
   legajos que el Rendimiento pone en otra área, los jubilados del Control de Netos y el mail de contacto del PAF. Los parámetros
   del paquete Meta4 que son legajos siguen en `PARAMS_SOLO_LOCALES`.
   - El export los saca. Si no queda nada más, esa configuración no sale.
   - El import conserva los del navegador, no los cuenta como diferencia y, si el archivo los trae, no los toma y lo avisa.
   - Si la configuración publicada se saca y quedan sólo esos campos, el resto vuelve a lo de fábrica.
2. **Los motivos se leen antes de exportar.** Son texto libre y viajan: la pantalla los muestra todos y pide confirmar.
3. **El export no pierde lo que ya estaba publicado:** los campos que la app no conoce, las notas y los clientes ocultos, con el
   `active` publicado. Ocultar sigue siendo de cada navegador: el que existe sólo ahí y está oculto no sale.
4. **Restaurar un respaldo primero lo revisa.** Tiene que ser de la versión 6 de la base o posterior, no más nuevo que la app
   abierta, y traer todas las tablas. Antes de reemplazar dice cuántos clientes y corridas trae y de qué fecha, y baja un respaldo
   de lo que hay. La contraseña de admin no viaja: queda la de cada navegador.
5. **Las librerías entran con versión exacta y huella** (SheetJS, Dexie, ExcelJS, jsPDF y pdf.js). Si una no llega o no es la esperada, el
   navegador no la usa y la pantalla lo dice.
6. **`index.html` lleva una política de seguridad.** Se ejecutan los archivos de la app y las librerías de la lista, y la página sólo
   se conecta con el sitio donde está publicada (`connect-src 'self'`). Los eventos se conectan desde el JS: el navegador no
   ejecuta un `onclick="…"` escrito en el HTML.
7. **El chequeo de datos lee de git y revisa commit por commit,** con su mensaje, al subir y en CI. Lo que no puede leer, frena.

**Qué cambia de decisiones anteriores:**
- **D-110:** el motivo de un parámetro que es de legajos tampoco viaja.
- **D-150, punto 6:** el export ahora lleva los clientes ocultos que ya estaban publicados.
- **D-013:** quien olvidó la contraseña de `#/admin` puede volver a la de arranque desde la entrada. Sigue siendo una traba para no
  entrar sin querer.

**A confirmar por Willy:** que el mail de contacto del PAF (GTN GSMA) se cargue en cada navegador y no viaje. No es de un empleado,
pero es de una persona. Mientras falte, el Resumen lo avisa.

**Cómo queda en el código:** `js/seed/camposPersonales.js`, `inspectDbBackup` en `js/db.js`, `js/ui/externos.js` y
`scripts/check-datos-sensibles.mjs`. `tests/controlConfigRegistry.test.js` exige `personalFields`; `tests/libreriasCdn.test.js` dice
qué actualizar al cambiar una librería; `tests/e2e/politicaSeguridad.spec.js` recorre la app con la política puesta.

## D-143 — Un importe que no se puede leer no vale cero, y el archivo de otro mes o de otra empresa se avisa

**Fecha:** 24/12/2026 · Tandas 4 y 5 de la auditoría del código (la 1 es D-140; la 2, D-141; la 3, D-142). Willy aprobó el
criterio. Cita D-021, D-026, D-036, D-073, D-077, D-120 y D-140.

**El problema:** cada lector leía los importes a su manera. Un menos al final, un `#N/D` o un texto con números terminaba en
cero, en vacío o en otro número, y el control podía salir en verde. Y nada avisaba si el archivo era el del mes pasado, el de
otra empresa o el mismo subido dos veces.

**Las reglas:**
1. **Un solo lector de importes** (`toNum` en `js/utils/currency.js`). Acepta el menos adelante, atrás o después de la moneda, y
   el punto o el espacio de miles. «500.-» y «1.234,-» son importes sin centavos. Lo que tiene letras, barras o guiones en el medio
   (una fecha, un sector) no es un importe.
   - El Neteo de Marval también lo usa, con una diferencia: «1.234», sin decimales, frena por ambiguo. Un `#N/D` en el Debe o el Haber
     también frena, y en la cuenta contable corta diciendo la hoja y la fila.
2. **El importe que no se puede leer queda sin dato.** No vale cero ni se adivina: se avisa cuántos son y en qué celdas, sin
   nombrar a la persona, y lo que depende de él queda sin comparar o vacío. Los errores de Excel (`#N/D`, `#REF!`) entran acá. La celda
   es la que se ve en el Excel, aunque la tabla no empiece en A1. El Tabulado de Axton también lo avisa.
3. **Con varias hojas con datos, se dice cuál se leyó** y si está oculta.
4. **El archivo de otro mes se avisa fuerte y se deja seguir**, porque hay casos legítimos (un retroactivo, una final que se paga
   al mes siguiente) y eso lo sabe el analista. El aviso queda arriba del resultado.
   - En Acreditaciones, Asiento Piano, Contabilidad Desglosada (COTY) y Novedades vs Liquidación también impide el verde. En Acreditaciones el mes se
     deduce de las fechas de pago, y por eso el aviso dice «parece».
   - El del Tabulado no cambia el color. Sale sólo si el archivo dice su período (el de Axton); el de Meta4 no lo dice.
5. **La empresa que dice el Tabulado se compara con el cliente** y con la que trajo en sus últimas seis corridas guardadas. Si no se
   parece a ninguna, avisa y deja seguir.
6. **El mismo archivo dos veces se detecta aunque tenga el mismo nombre.**
7. **Acumuladores Ganancias: dos crudos del mismo mes frenan**, salvo que el analista tilde «Es del mismo mes, pero de otra
   empresa». Ahí el mismo número son dos personas y cada empresa tiene su ventana de meses. Con dos o más «otra empresa» sin columna
   Empresa, se separan por archivo; si no se puede saber quién es quién entre un mes y otro, frena y los pide con esa columna. El mismo crudo dos veces frena siempre.
   - **El mismo crudo cargado en dos meses también frena.** Si no trae los acumulados o los meses son de años distintos, sólo avisa: puede
     ser cierto. Si nadie tuvo movimiento, no dice nada.
8. **Con dos columnas que pueden ser el mismo concepto, la app no elige:** deja el campo vacío para que lo elija el analista. Y si la
   columna guardada ya no está en el archivo, la busca de nuevo y, si no aparece, dice cuál era.
9. **Editor de Rendimiento vs Asiento:** antes de guardar nombra las líneas que no se entienden, porque no se guardan, y
   «Restaurar» pide confirmar. Una cuenta cargada en dos categorías se avisa: suma en una sola.

**Qué cambia de decisiones anteriores:**
- **D-021, punto 7:** el «Total archivo Axton» de Acreditaciones sale de la fila TOTAL GENERAL y no de la suma de lo leído. También valen
  «Total General (n legajos)» y «Total», si es uno solo y cierra la hoja. Sin esa fila no se afirma que cierra: el control sale en
  amarillo y la hoja CONTROL no lleva ni ese total ni la diferencia.
- **D-029, punto 1, y D-077:** la «reconciliación aritmética» de Acumuladores pasa a «Lectura del crudo contra la hoja DATOS»: el
  TOTAL contra la suma de las filas del crudo, hecha aparte. El crudo no trae un total propio, así que no dice si Axton calculó bien.
  El TOTAL se redondea una sola vez, al final; antes se redondeaba cada componente y podía irse un centavo.
- **D-026, punto 2:** los crudos se separan también por empresa.
- **D-073, deuda 1:** resuelta. La columna de concepto sin código numérico ya no se pierde.
- **D-140, «Qué no cubre»:** resuelto. El `#N/D` y el texto con números quedan afuera, con aviso.

*(Actualizada por D-167: el Tabulado de Axton con Cantidad e Importe por concepto, que esta tanda rechazaba, se lee y toma el importe.)*

**Qué no cubre:**
- El importe bien escrito y equivocado: la app no tiene contra qué dudar de él.
- El archivo que no dice de qué mes es: el Tabulado de Meta4, y el Totales de Concepto vuelto a guardar como `.xlsx` sin su
  encabezado. En Novedades vs Liquidación, si ningún archivo lo dice, el control lo informa.
- La corrida hecha desde el asistente no guarda de qué empresa es. El límite que dejó D-141 sigue ahí (ver D-144).

**Falta verificar con archivos reales:** todo. Se probó con archivos inventados. La lista por control está en
`docs/pruebas-pendientes.md`, §10 nonies. Lo primero: un Acreditaciones de Axton contra su TOTAL GENERAL, dos crudos de Acumuladores
del mismo mes de dos empresas, y un Totales de Concepto tal como sale de Axton.

**Cómo queda en el código:** `js/utils/currency.js`, `js/parsers/leerHoja.js`, `js/parsers/importesIlegibles.js`,
`js/controls/otroMes.js` y `js/ui/tabOrigin.js`. Tests: `tests/lecturaComun.test.js`, `tests/e2e/tabuladoDeOtroMes.spec.js` y los de
cada control.

## D-144 — Paquete Meta4: lo que no se sabe cómo guarda Meta4 se avisa, y un paquete incompleto no se controla

**Fecha:** 24/12/2026 · Tanda 6 de la auditoría del código. Willy aprobó las recomendaciones del informe. Lo que depende de cómo
guarda Meta4 el dato no se adivina: sale como aviso y queda para verificar con un paquete real. Cita D-118, D-119, D-140 y D-141.

**Al cargar el paquete:**
1. **Una tabla cortada no se controla.** Si la última fila está incompleta, o hay menos filas de las que dice `resumen.json`, sale en
   rojo «El paquete no llegó entero» y los controles que la usan no corren. La que siempre tiene datos y vino vacía cuenta como que
   no vino.
2. **Con dos carpetas juntas no se carga nada.** El error queda escrito, con el paquete que sigue cargado.
3. **La corrida guarda qué empresas miró.** El verde de una ya no tapa el rojo de otra en el inicio.

**En todos los que miran pagas y fechas:**
4. **Lo vigente se mira al cierre del mes controlado**, no al día en que se bajó el paquete: el dato bancario que cambió después, el
   alta posterior y el movimiento posterior no cuentan.
5. **La baja con reingreso no es un egreso** en 01, 07, 16 y 18.
6. **El mismo número de legajo en dos sociedades** en el mes se avisa e impide el verde: los datos se tomaron juntos, como de
   una sola persona. El 19 no lo avisa, porque no cuenta legajos. Tampoco se avisa el pase de una sociedad a otra sin superposición.

**Por control:**
- **01 Variación de netos:** marca también si los haberes habituales varían más del umbral aunque el neto no se mueva.
  - Para que un SAC no parezca una baja, se devuelve al neto habitual lo que lo no habitual subió de aportes y de Ganancias. Se comprueba
    en el propio legajo, contra el otro mes, con tope: 17 % de lo no habitual en aportes y 35 % en Ganancias. Lo que sobra es un
    descuento de verdad y cuenta.
  - Se estima sólo si el paquete no trae esas columnas o si el mes anterior se cobró en otra empresa.
  - La baja con reingreso en el mes se avisa y no cambia el color.
- **03 Aportes sobre SAC:** si los días vienen en más de una paga y suman más de 180, sale «A confirmar» y no se corrige la cuenta.
  *(Actualizada por D-167: si vienen iguales se cuentan una vez. El aviso queda para los distintos.)*
- **04 Sobregiros:** el sobregiro viejo que no se recuperó del todo sale con lo que falta y desde qué mes.
- **05 Vacaciones:** los días descontados con signos opuestos se avisan como posible anulación.
- **07 Dotación:** el cierre del mes anterior es la última fecha en que cobró más de la mitad, no el último pago suelto. Quien se fue y volvió
  y no se liquidó no es un pase: sale a revisar. Quien cobró este mes en la otra empresa sí es un pase.
- **12 Ausentismo:** la licencia que cruza de mes se compara en todos los meses que toca. Si el mes cierra solo pero en total se liquidó
  más que lo cargado, es un aviso amarillo y no una marca: puede ser que la cantidad se cargue por mes.
- **13 SIRADIG:** de varias importaciones del mismo legajo vale la última. **14:** el 103 importado tal cual se avisa y no cuenta.
- **16 Vencimientos:** sin filas de contratos no sale verde. *(Actualizada por D-167: el liquidador lo puede aceptar para ese cliente.)*
- **20 Acreditación:** el archivo del banco que parece de otro mes se compara igual, con aviso y sin verde. El TXT vuelto a guardar
  en otro formato no se lee, salvo el de Santander que sólo perdió los espacios del final. El `.xls` que por dentro es una página web se lee bien.
- **22 Desglosada:** el contabilizado sin ninguna paga se marca. Afuera queda sólo quien se comprueba que es de otra empresa.
  Las líneas del asiento sin legajo van aparte, con su Debe y su Haber, y no cambian el color.
- **10 y 12, planilla del cliente:** la hoja con una tabla que el formato no contempla, y la novedad sin legajo, se avisan e impiden el
  verde.

**Qué cambia de decisiones anteriores:**
- **D-119:** se suma la marca por haberes habituales, y el SAC normal deja de bajar el neto habitual. Los códigos de los totales de aportes, que
  sólo usaba el 02, los usa también el 01.
- **D-141:** su límite conocido queda resuelto para el paquete, no para el asistente.

**A confirmar por Willy,** porque son elección nuestra y no salen de la recomendación aprobada, de una norma ni de un archivo real:
- **20, los 10 días para sospechar del archivo del banco:** alcanzan para un fin de semana largo y no llegan a la otra quincena.
- **12, los 12 meses** a partir de los cuales una vigencia no se toma como licencia: entran las licencias largas y quedan afuera las
  novedades sin fin.

*(Actualizada por D-167: Willy confirmó el 17 % y el 35 % del 01. Los dos números de arriba siguen a confirmar.)*

**Qué no cubre:** los datos de dos personas con el mismo número siguen juntos, y el paquete sin `resumen.json` que se cortó justo
al final de una fila no se nota. El script de referencia está fuera del repo:
si no se actualiza, al compararlo con la app van a aparecer diferencias en estos casos.

**Falta verificar con un paquete real** (qué archivo y qué mirar, en `docs/pruebas-pendientes.md`, §10 decies). Actualizada por D-167:

| Qué | Pregunta | Hallazgo |
| --- | --- | --- |
| 06 Datos bancarios | ¿la fila que se cierra trae la fecha de fin, vacío o una fecha lejana? | PQA-2 |
| Todos | ¿qué clientes repiten el número de legajo entre sociedades? **Visto: ninguno de 14** | PQA-3 |
| 22 Desglosada | ¿un contabilizado sin paga es una paga anulada después? | PQA-4 |
| 16 Vencimientos | ¿qué bases no usan la tabla de contratos? | PQA-12 |
| 05 Vacaciones | ¿una anulación de días se guarda con el signo contrario? | PQA-13 |
| 12 Ausentismo | ¿la licencia que cruza de mes es una sola novedad con el total de días? **Visto: no, se carga una por mes** | PQB-3 |
| 03 Aportes sobre SAC | ¿la segunda paga con SAC repite los 180 días? **Visto: sí, en la liquidación final** | PQB-7 |
| 14 Cargas de familia | ¿con qué código guarda Meta4 al hijo de 18 a 24? | OTR-5 |

**Cómo queda en el código:** `js/parsers/meta4PaqueteParser.js`, `js/controls/meta4Paquete*.js`, `js/ui/meta4PaqueteView.js` y
`js/controls/runCompleteness.js`. Tests: `tests/meta4Paquete*.test.js`, `tests/runCompleteness.test.js` y
`tests/e2e/paqueteMeta4Uso.spec.js`.

## D-145 — Arreglos por control: una sola regla para decir «hay diferencia», y ningún empleado queda afuera sin nombrarlo

**Fecha:** 24/12/2026 · Tanda 7 y última de la auditoría del código. Willy aprobó las recomendaciones del informe. Lo que falta que
confirme está aparte, abajo. Cita D-020, D-069, D-107, D-109, D-140, D-143 y D-144.

**El problema:** cada pantalla y cada archivo decidía por su cuenta qué era una diferencia, así que el mismo control podía mostrar un
número en la pantalla y otro en el Excel. Y varios controles dejaban empleados, renglones o columnas afuera sin decirlo.

**Las reglas para todos:**
1. **Una sola regla para «hay diferencia».** Se compara en centavos, como se ve en pantalla, y una diferencia de justo el monto del
   control (el del cliente, o el propio si tiene uno) no es diferencia. El mismo monto rige en la pantalla, los chips, los filtros, el Resumen, el Excel, el CSV y el PDF.
2. **El Resumen cuenta empleados o centros, no conceptos.** Un empleado con tres conceptos distintos es uno.
3. **«Falta un archivo» es «Sin controlar»** en todos los controles, y no rojo. El veredicto dice cuántos se controlaron y cuántos no.
4. **El renglón repetido se suma y se avisa.** Vale para el centro en Rendimiento vs Tabulado, el empleado en Rendimiento x EE, la
   columna del mismo concepto en la Planilla de Perfumistas y en Saldo de vacaciones, y las liquidaciones de un empleado en
   Agrupadores y en el reporte suelto de OPmobility. En los dos de Rendimiento, si uno de los sumandos no se puede leer, la suma queda
   sin comparar.

**Por control:**
- **Acumuladores Ganancias:** quien estaba en un crudo anterior del mismo año y no está en el último sale nombrado, con lo que tenía
  acumulado, y el control queda en amarillo. No entra a la hoja DATOS: si tiene que ir, lo decide el analista.
- **Reporte Oxbow:** las columnas en otro orden y las filas sin legajo son error. El punto y coma como separador y la coma decimal son
  advertencia: el control los lee igual.
- **Planilla de Perfumistas:** la cuota devuelta sale en negativo y con el empleado nombrado. Si un total no cierra, el control no dice
  «lista para descargar».
- **Saldo de vacaciones:** en un mes sin bajas, la columna de días de baja puede faltar: se toma en cero y se avisa. Si hubo bajas,
  frena.
- **Reporte suelto de OPmobility:** no se genera si un total no cierra contra el TOTAL GENERAL.
- **GTN de GSMA:** el concepto que no cierra contra el TOTAL GENERAL impide el verde.
- **FINADIET:** se listan las filas que tienen la misma cuenta al Debe y al Haber. Es informativo: no cambia el color.
- **Variaciones (OPmobility):** si cambió la base del premio de un mes a otro, cada período se mide contra la suya. Si no se puede saber,
  no se muestran porcentajes. Un concepto marcado «no se liquidó» que trae importe, o una columna confirmada que no está en ninguno de
  los dos archivos, impide el verde.
- **Agrupadores (oculto):** usa la clave de legajo del cliente. Un agrupador sin ningún concepto en los archivos queda sin comparar.
- **EE x CATEG:** quien tuvo una baja y reingresó cuenta como activo.
- **Brutos, GS Pers y NR:** suman la columna «Falta en» al Excel y al CSV, y conservan los ceros de adelante del legajo.

**Qué cambia de decisiones anteriores:**
- **D-107:** «concepto que no cierra con el TOTAL GENERAL» pasa de aviso a amarillo.
- **D-109, punto 1:** Rendimiento vs Tabulado ya no arma un renglón por fila del reporte. Sigue pidiendo un solo archivo.
- **D-140:** «en los demás de afuera del paquete, frenar por un dato que falta sigue en rojo» ya no vale. La excepción es el Neteo de
  Marval, que frena en rojo si no puede leer un importe, si una dimensión no cumple la regla de centros o si el asiento no conserva su balance.

**A confirmar por Willy** *(actualizada por D-167: queda sólo el punto 3)*:
1. **Perfumistas:** que el sindicato acepte la devolución en negativo. *(Confirmado: va en negativo.)*
2. **Acumuladores Ganancias:** las bajas del año dejan el control en amarillo todos los meses que siguen. Si molesta, hay que decidir
   cómo separar la baja del que falta por error. *(Resuelto: el liquidador lo acepta y vale hasta fin de año.)*
3. **Perfumistas:** con qué signo trae los descuentos el Tabulado de COTY. El control da vuelta el signo y supone que vienen en negativo.
4. **Oxbow:** qué separador y qué decimal exige el portal. *(Confirmado: siguen como advertencia.)*

**Qué no cubre:** con unos 7.000 legajos o más, la Planilla tarda unos segundos en dibujarse. [FALTA: si algún cliente llega a esa
dotación]. *(Actualizada por D-167: Willy lo dio por bueno.)*

**Falta verificar con archivos reales:** todo. Qué subir y qué mirar en cada control, en `docs/pruebas-pendientes.md`, §10 undecies.

**Cómo queda en el código:** `js/controls/tolerance.js` (la regla de la diferencia), `js/controls/resumenStats.js` (el Resumen) y
`js/exports/contracts.js` («Falta en»). Tests: los de cada control.

## D-150 — La configuración publicada se ofrece sola en el inicio, y no pisa lo que ajustó el analista

**Fecha:** 2026-12-24. **Decidió:** la sesión, dentro de la primera tanda de mejoras funcionales propuesta a Willy; falta su
visto. Se puede deshacer sin tocar datos.

**Contexto:** la carga automática buscaba el seed en una dirección que no existe en el sitio publicado, así que cada analista
lo importaba a mano. Y al importar, una configuración local distinta nunca se pisaba: como la app no sabía si era un ajuste
del analista o el valor viejo del seed, una corrección no le llegaba a quien ya lo tenía, y la versión que mostraba era la
nueva.

**Decisión:**
1. El inicio compara la versión publicada (`hya-controles-config.seed.json`, D-010) con la del navegador y, si es más nueva,
   lo dice con un botón para aplicarla. **No se aplica sola**: qué parámetros usa un control no puede cambiar sin que el
   analista se entere.
2. Al aplicar un seed se guarda lo que trajo (`appConfig.seedBase`). En el siguiente, si el valor local es igual a esa base,
   nadie lo tocó y entra el nuevo. Si es distinto, lo cambió el analista: queda el suyo, y se avisa sólo si el seed trae otro.
3. Los **parámetros del paquete Meta4 se deciden uno por uno** (con todas sus capas y su motivo): un ajuste en uno no frena
   la corrección de otro. **Las demás configuraciones van enteras**, porque sus claves dependen unas de otras: mezclar dos
   agrupaciones de conceptos puede dejar el mismo código en dos listas y sumarlo dos veces. Los atributos del cliente van uno
   por uno, incluidos el modo de legajo y el monto de diferencia, que antes se pisaban sin avisar.
4. Quien importó antes de esto no tiene base. Si la versión publicada es la misma que ya tiene, se toma como base al abrir el
   inicio. Si abre la app cuando ya hay una más nueva, no se puede saber qué tocó: queda lo local y se avisa.
5. Un cliente oculto no se duplica al importar ni vuelve a aparecer (D-037).
6. Lo que el seed deja de traer de un cliente también se saca, si nadie lo tocó. Un cliente entero que no viene no es una
   baja: el export no lleva los ocultos, y ocultar es de cada navegador. Todo cambio se informa, y aplicar es todo o nada.
   *(Nota del 24/12/2026: desde D-142 el export lleva los ocultos que ya estaban publicados. Lo demás de este punto sigue igual.)*
7. Desde admin no se exporta si hay una configuración publicada que ese navegador no aplicó: saldría sin lo que se corrigió
   después, y ahora ese archivo se le ofrece a todos.

**Alternativas descartadas:** pisar siempre con lo publicado (borra ajustes del analista, contra D-110 y `PRD.md`);
aplicar sin avisar; preguntar control por control (nadie lee 20 preguntas).

**Es una solución de paso:** si se hace la plataforma con base de datos, la configuración vive ahí y esto se saca.

## D-151 — Antes de subir un cambio de cálculo se comparan las dos versiones sobre paquetes reales

**Fecha:** 2026-12-24. **Decidió:** la sesión, dentro de la primera tanda de mejoras funcionales propuesta a Willy; falta su
visto. Es una herramienta aparte: no cambia nada de lo que ve el analista.

**Contexto:** los tests corren con datos inventados. Un arreglo puede pasarlos todos y mover legajos en un cliente que nadie
miró, y hasta ahora eso se descubría corriendo a mano la versión vieja y la nueva.

**Decisión:**
1. `scripts/comparar-versiones.mjs` corre los controles del Paquete Meta4 con la versión publicada y con la de la carpeta,
   sobre los mismos paquetes. **Cada versión corre entera con lo suyo**: controles, lectores y seed. Usar los lectores nuevos
   para las dos escondería justo el error de lectura que se quiere ver.
2. Se compara **todo lo que devuelve el control**, no un resumen: el importe principal puede quedar igual y cambiar el motivo.
3. **Lo que no se probó se dice**: un control sin sus tablas o sin su archivo sale SIN PROBAR, no "sin cambios". Lo mismo un
   paquete que no se pudo leer. Y si las dos versiones son el mismo código, corta: compararía algo contra sí mismo.
4. No decide si el cambio está bien: muestra qué se movió. El criterio es de quien lo revisa.
5. Los legajos y los importes van sólo al Excel, que no se puede guardar adentro del repo. Por consola salen conteos.

**Alternativas descartadas:** correrlo en CI (los paquetes son datos de clientes y no pueden salir de la PC); reusar la salida
de `correr-paquete-local.mjs` (resume cada hallazgo en un texto y un importe, y ahí se pierden cambios); guardar resultados
de referencia en el repo (llevan datos de personas).

**Quedan afuera a propósito:** los controles que cruzan el Tabulado contra un reporte. Necesitan que alguien elija las
columnas de cada archivo, y eso hoy sólo se hace en pantalla. Tampoco se compara cómo se arman las columnas en pantalla y en el
archivo que se baja: un error que esté sólo ahí no se ve.

## D-152 — Los controles del Paquete Meta4 corren solos al terminar la extracción y dejan un Excel

**Fecha:** 2026-12-24. **Decidió:** Willy pidió el piloto (Sportline con Florencia, y Piano) y propuso una sola carpeta para las
corridas de todos. El resto es de la sesión.

**Contexto:** el portero deja el paquete en la carpeta y el analista tiene que abrir la app, soltarlo y correr. Lo que se marca se
conoce recién cuando alguien se acuerda de hacerlo.

**Decisión:**
1. `scripts/controles-automaticos.mjs` corre los mismos controles que la pantalla, con el mismo código y la configuración
   publicada. No hay una segunda versión del cálculo: comparte la lectura con el comparador (`scripts/abrirPaquete.mjs`).
2. **Es un borrador.** No guarda una corrida en la app ni la da por revisada: el analista la abre, decide y corre ahí la suya.
3. **Un cliente que no está escrito igual en la configuración no corre** (D-111). En la pantalla alcanza un nombre parecido porque
   hay una persona eligiendo; acá correría con los parámetros de otro sin que se note.
4. **La carpeta donde quedan las corridas se pasa al correrlo**, y el archivo lleva el nombre del cliente y el de la carpeta del
   paquete (mes, tipo y versión), así se entiende igual si es una para todos o una por cliente. Nunca pisa: numera. Quién ve a
   cada cliente está sin definir: en una carpeta común, cualquiera del equipo vería los importes de todos.
5. Lo que no se pudo controlar sale «Sin controlar» y con el motivo, y lo que quedó afuera de la carpeta se nombra.
6. La última línea de la consola lleva sólo conteos, porque el portero la copia en monday. Cuenta controles por color y no por
   legajos: hay hallazgos que no son de un legajo.

**Alternativas descartadas:** dejar el Excel adentro de cada paquete (hay que entrar cliente por cliente para ver qué corrió);
guardar el resultado en la app del analista (vive en el navegador de cada uno y el script no llega; lo resuelve la plataforma).

**Diferencias con la pantalla:** lo que un analista cargó sólo en su navegador no se usa: parámetros sin publicar, y los legajos
exceptuados de la cuenta sueldo (eso último se avisa en el Excel).

## D-167 — Respuestas a la auditoría: tres avisos se pueden aceptar, y dudas del paquete que se cerraron con archivos reales

**Fecha:** 24/12/2026 · **Decidió:** Willy, punto por punto sobre el informe de la auditoría. Lo que eligió la sesión está dicho. Cita
D-139, D-141 y D-143 a D-145.

**1. Aceptar un aviso.** Lo aceptado deja de contar para el color y queda a la vista, con fecha y nota. Es una excepción a «Responder no
cambia el control» (D-139), sólo para estos tres:

| Control | Aviso | Vale para | Willy |
| --- | --- | --- | --- |
| 07 Dotación | alta sin liquidar | ese mes | «Puede quedar marcada si el liquidador lo acepta, a veces la cuenta a acreditar se informa antes de la acreditación pero después de la aprobación de la liquidación» |
| 16 Vencimientos | cliente sin contratos cargados | ese cliente, de ahí en más | «Si el liquidador lo acepta se puede sacar esa condición» |
| Acumuladores Ganancias | estaba en un crudo anterior del año y no en el último | ese año | «Lo mismo que el 4» (punto 4 de su respuesta) |

- Las corridas nuevas lo heredan y las guardadas no cambian solas. «Volver a marcar» corta la herencia. Con la corrida revisada no se cambia.
- Sólo se hereda entre corridas de las mismas empresas: lo que se aceptó en una no lo miró nadie en la otra.
- Si cambia la fecha de alta, o el mes desde el que falta, es otro aviso. El respaldo lo lleva; la configuración exportada, no.
- **A confirmar por Willy:** hasta cuándo vale cada uno (mes, cliente, año). Lo elegimos nosotros.

**2. Tabulado de Axton con Cantidad e Importe** («Hacer que lo lea»). Se toma el importe. Manda el subtítulo «Cant» / «Imp» y no la posición.
Sin subtítulos, o si le faltan a un solo concepto, no se adivina: no se lee y dice qué hacer.

**3. 03 Aportes sobre SAC** (PQB-7, «Revisarlo vos»). En paquetes reales de seis clientes con SAC, las 12 liquidaciones finales con los días
en dos pagas traen el mismo valor en las dos (AYSA, FORD, PGI y PIANO). El valor repetido se cuenta una vez. En la semestral los días vienen
una sola vez. Antes y después con AYSA, PGI y PIANO, 14 meses cada uno: de 42 corridas cambian 2, dos marcas falsas de PGI que ahora
coinciden con Meta4. Valores distintos en dos pagas no aparecieron nunca: se suman, y si pasan de 180 se avisa.

**4. 12 Ausentismo** (PQB-3). Willy contestó primero «En una, no se vuelve a informar al segundo mes», y al mostrarle los datos aclaró:
«Hablaba de licencias prolongadas, capaz estoy equivocado». En 14 paquetes reales de noviembre de 2026 y uno de junio (11.675 novedades, 583 de
ausencia) la licencia prolongada está de dos formas: entera y con sus fechas en la tabla de ausentismos, y una novedad por mes, con los días de
ese mes, en la tabla de novedades. Este control compara las novedades, y ninguna cruza de mes. **Queda como estaba (D-144):** si una novedad
cruzara de mes y en total se liquidara más de lo cargado, sale como aviso en amarillo y no como diferencia, porque la cantidad puede ser la de cada
mes. Durante unas horas del 24/12 estuvo marcándose en rojo.

**5. Legajos repetidos entre sociedades** (PQA-3, «Revisalo vos, deberían ser los de pluriempleo»). En 14 clientes ningún legajo está en dos
sociedades y ninguno es de dos personas distintas, comparando por CUIL. Los que están en dos empresas son pases. El pluriempleo es al revés,
una persona con dos legajos, y aparece en cuatro clientes. El aviso no se dispara con ninguno y se deja. Límite: salvo AYSA, cada paquete trae una sola sociedad.

**6. Crudo de Acumuladores** (OTR-2, «Depende de la configuración al emitir el archivo»). Confirmado con Epiroc, abril a noviembre de 2026: un
egresado falta en una emisión y está en otra del mismo mes. En Axton el filtro «Asignaciones» viene en «Asignados». Que con «Todos» salgan
los egresados es una inferencia, sin probar.

**7. Confirmado sin cambios** («Ok»): el estado del mes con borrador y definitivo (D-141), el 17 % y el 35 % de Variación de netos (D-144), el
Neteo de Marval, la cuota devuelta en negativo de Perfumistas y la coma y el punto y coma de Oxbow (D-145). La Planilla lenta con miles de
legajos: «Está ok». El mismo día se aceleró igual.

**Qué no cubre:** la corrida automática (D-152) no toma lo aceptado. El script de
referencia, fuera del repo, sigue sumando los días del 03. **En el código:**
`js/controls/aceptados.js`, `js/ui/avisosAceptados.js` y `js/parsers/cantidadEImporte.js`.

## D-170 — Lo que enseñaron los archivos reales de meses cerrados

**Fecha:** 24/12/2026 · **Decidió:** la sesión, corriendo los controles con archivos reales de la cartera y rehaciendo cada cuenta aparte. Lo que
cambia un criterio no se tocó y quedó como pregunta (`docs/pruebas-pendientes.md` §10 terdecies).

**1. Netos: el concepto que el control no conoce se nombra y lo asigna el analista.** En Sportline 11/2026, un no remunerativo nuevo puso en rojo a
611 de 634 legajos y nada decía por qué. El control no propone el tratamiento, porque el Tabulado no dice si el concepto aporta. Qué es un importe
del recibo sale del orden de las columnas de Meta4; lo que no se puede ubicar así se lista aparte, sin afirmar nada. Se guarda por cliente en
`netosConfig.conceptosAsignados`. Descartado: sumar los códigos nuevos a la semilla, que sería decidir sin saber.

**2. Netos: las categorías se comparan sin el plural de cada palabra.** Si dos categorías de la escala quedan iguales y tienen distinto básico, no se
elige ninguna y se avisa.

**3. Novedades del paquete (09): se sigue la cadena sólo si no hay otro lugar donde mirar.** Si ni la novedad ni ninguno de los conceptos que la usan
se guarda en el acumulado, se busca en los que usan a esos. Con uno guardado se para ahí, y nunca se
llega a un total ni al neto. Sin `rl_columnas` no se sigue. Límite: por la cadena se puede llegar a otro concepto que se pagó por otro motivo, y la
observación dice por dónde se llegó para poder mirarlo. Descartado: seguir siempre, que llega a un concepto
general (un total, el básico) y tapa la novedad que no se pagó.

**4. Contribuciones (08): la ART de una paga puede llevar la base de otra anterior del mes** que no tuvo ART propia, por ningún concepto. Se acepta sólo si cierra, todo o
nada, y cada paga explica a una sola. La nota dice cuáles son. Amplía lo de los retroactivos del mismo día.

**5. Un Totales de Concepto con dos meses no se lee para armar un asiento** (Desglosada y Piano). Hay una columna Importe por mes y ninguna razón para elegir una.

**6. El mismo Tabulado en los dos casilleros de Variaciones es un error, y no «0 con variación» en verde.** Si los dos dicen de qué período son y no
coincide, se comparan: puede no haber cambiado nada. Sin período se avisa y el color no cambia.

**7. El nombre del centro es `CC_NOMBRE`; `NOMBRE` sólo si está pegada a `ID_CENTRO_COSTO` o si hay otra `NOMBRE` antes.** Meta4 baja la desglosada
con los dos títulos. Una `NOMBRE` suelta puede ser la del empleado y no se adivina. Lo comparten los dos lectores (`centerNameColumn`).

**8. Una fila sin legajo ni nombre que suma al centavo dos o más columnas, cada una con más de un valor, es un total al pie**, aunque no diga «Total». Si una sola no da, se avisa como antes.

**9. NR: los renglones idénticos se siguen sumando y se avisan.** En Marval 11/2025 el reporte de Meta4 los trajo repetidos y la analista los borró. Pueden
ser dos pagas iguales de verdad, así que no se descartan solos. Los que no tienen importe no se avisan.

**10. Una tabla cortada frena a todo control que la lee**, también si la lee sin declararla obligatoria u opcional (`tambienLee`). Completa D-144.

**Corrige a:** D-075 (el jubilado confirmado tampoco paga la obra social sobre lo no remunerativo), D-143 (el aviso de otra hoja con datos no cuenta el
asiento armado) y D-167 (el Tabulado con Cantidad e Importe vale también para el reporte suelto de OPmobility).

## D-169 — Planilla de Perfumistas: el signo de los descuentos lo dice el archivo

**Fecha:** 24/12/2026 · **Decidió:** la sesión, con los Tabulados reales de COTY de 10 y 11/2026. Cierra lo que D-145 había dejado a confirmar.

D-145 daba vuelta el signo de las cuotas suponiendo que el Tabulado trae los descuentos en negativo. **COTY los trae en positivo:** en los dos
meses no hay ninguna cuota negativa, y Bruto menos Retenciones más Exento da el Neto del TOTAL GENERAL. Los tests no lo vieron porque su archivo
inventado tenía el mismo supuesto.

**Regla:** el signo lo da la columna Retenciones de todo el archivo, que una devolución no da vuelta. Si no viene, el de la mayoría de los importes
de las cuotas. Nunca se mira importe por importe: una devolución pasaría por una cuota cobrada.

## D-168 — Control de Netos: el anticipo que se paga en el mismo Tabulado se resta del neto

**Fecha:** 24/12/2026 · **Decidió:** la sesión que no se cuente dos veces, y Willy qué pasa si no coincide. Completa el punto 4 de D-067.

El control suma al neto el anticipo descontado (`8500`), porque no es un descuento del sueldo del mes. Eso cierra con el Tabulado que trae sólo la
mensual. El Tabulado completo trae además la liquidación donde el anticipo se pagó (`3024`), con su propio neto: al consolidar por legajo, ese
pago ya está sumado, y devolver el `8500` lo contaba otra vez.

**Regla:** el anticipo queda afuera de la cuenta: se devuelve el descontado y se resta el pagado. Si vienen los dos y no coinciden, sólo hasta el
menor, y lo que sobra sale como diferencia, con su marca y su motivo. Si otra diferencia lo compensa y el neto cierra, sale un aviso con el
legajo; si hay además otra diferencia, se dice cuánto queda por otra causa.

**Que cuente como diferencia lo decidió Willy el mismo día:** «Sí, es una diferencia porque es una novedad informada por 100 y descontada por 80,
así que es más para novedades que para netos […] Si no están novedades, marcalo en el de netos». Queda en Netos porque ningún control compara las
novedades de Sportline: el de la planilla no tiene su formato y los del paquete leen sólo Meta4, sin mirar el pago contra el descuento por
legajo. Si algún día hay uno, pasa ahí.

**Verificado** con los Tabulados reales de Comercio de 05/2026, tope y jubilados cargados:

| Tabulados | Antes | Después |
| --- | --- | --- |
| Sólo la mensual (619 legajos) | 0 con diferencia | 0, idéntico campo por campo |
| Completos (631 legajos) | 226 | 12 |

En los 215 legajos con anticipo, lo pagado y lo descontado son iguales. En 214 la diferencia que salía era exactamente el anticipo; el restante es
además una baja. **Los 12 que quedan parecen bajas** (el Tabulado no lo dice, se deduce de los conceptos): los 12 cobran `3813-EGRESO_EXTRA_1` y SAC del
acuerdo, que el recibo teórico no contempla, y son los únicos. Siguen saliendo con diferencia.

**Consecuencias que fija la sesión:** el anticipo pagado y sin ningún descuento en el mes también sale como diferencia, por el importe entero. Un
anticipo descontado sin fila de pago no se marca: con el Tabulado que trae sólo la mensual es lo normal, y el control no sabe cuál de los dos es.
En 05/2026 no hay ningún caso de los dos.

---

## D-171 — Cargar todos los archivos juntos: lo que cambió al probarlo con archivos reales

**Fecha:** 24/12/2026 · **Decidió:** la sesión, sobre D-165. Willy pidió probar con los archivos reales y corregir lo que fallara. Se usaron los
de nueve clientes, con el nombre con el que los guarda el equipo. Dos auditorías buscaron después archivos mal ubicados sin preguntar.

**El criterio de D-165 no cambia:** ante la duda se pregunta. Lo que cambia es qué cuenta como duda.

- **El de ahora y el anterior.** Con dos Tabulados y esos dos lugares, el más viejo es el anterior. Vale sólo si los dos se llaman
  igual salvo la fecha, son de dos meses (o quincenas) seguidos y no hay un tercero: el «ajuste» de octubre o el Tabulado de otra empresa no son
  el mes pasado. Una fecha con día es de cuándo se bajó el archivo y no se usa.
- **Lo que ya se contestó.** Un nombre que la app no reconoce se pregunta una vez. Se guarda sin la fecha ni la versión, por cliente y en ese
  navegador: la configuración del cliente se exporta y se comparte, y el nombre de un archivo lo escribe una persona. Un número que no
  sea el mes con su año queda en el nombre, porque puede ser la empresa. Se vuelve a preguntar si vienen dos con el mismo nombre, si el lugar ya
  tiene un archivo o si está el lugar del mes anterior. El nombre que ya dice qué reporte es pesa más que lo guardado. Cuando un archivo va a su
  lugar por esto, un renglón lo dice y «No es ése» lo olvida.
- **Lo que nadie pidió.** Al soltar la carpeta del mes, la mayoría de los archivos son de otros controles. Si el nombre dice que es un reporte
  conocido que ningún control elegido pide, no se pregunta: se nombra en un renglón y se puede recuperar. Si nombra aunque sea a medias uno de los
  que se piden, se pregunta: el Tabulado de Axton se baja como `Liquidaciones.<fecha>`.
- **El mismo reporte en dos controles** se entrega a los dos. Una planilla que compara dos reportes («VS», «CRUCE») no se entrega sola a ninguno.
  Contestar por un lugar libre no toca el archivo que ya tiene otro control: ése va en un botón aparte, que dice que lo cambia o que se suma.
- **Las columnas del mismo reporte se contestan una vez**, sea en otro control, en otra empresa o en el mes anterior, siempre que el archivo
  traiga todas las que se confirmaron. Un formulario que alguien ya empezó a contestar no se completa solo. Corregir una columna corrige también
  a los que usaban la misma, y se avisa.
- **El mes que dicen las liquidaciones** (cuando falta el encabezado) vale si todas nombran el mismo. Si una no dice ninguno, no se elige.

**El mes de la corrida se ofrece, no se cambia solo.** El período sigue arrancando en el mes actual: elegirlo por el nombre de un archivo
guardaría una corrida en otro mes sin que nadie lo haya dicho.

**Alternativa descartada:** abrir cada archivo y decidir por el contenido. Dos reportes de Meta4 comparten títulos, y el Tabulado de una empresa
es igual al de otra.

---

## D-172 — Paquete Meta4 con más clientes reales: cuenta partida, archivo de banco de Bonafide y totales que copian otro concepto

**Fecha:** 24/12/2026 · **Decidió:** la sesión, al corregir lo que marcó mal con paquetes reales. A confirmar con Willy.

**1. Cuenta partida con más de una paga en el mes** (Acreditación bancaria). Antes se reconocía sólo si al empleado le quedaba una paga sin
pareja. Ahora cada paga busca los renglones que juntos dan su neto, si hay más renglones que pagas. Con más de una paga valen sólo los de una
misma acreditación (la misma fecha o, si el formato no la trae, el mismo archivo): si no, dos importes mal que se compensan saldrían en verde.

**2. Archivo de banco de 130 caracteres** (Bonafide). El banco no nos pasó el diseño: las posiciones se dedujeron de tres archivos reales, en los
que los 27 renglones coinciden con el CUIL, el CBU y el neto de Meta4. Se lee sólo si cada renglón tiene cada dato en su lugar y el CBU es del
banco que dice el renglón. Los archivos de honorarios del mismo largo vienen con otra forma: no se leen, y se avisa.

**3. Un total que copia otro concepto no se compara** (Contribuciones). Si la fórmula de un concepto de ART fija o seguro de vida sólo repite o
suma otros, liquidados en el mes y que el control ya mira, queda afuera con una nota. Si alguna parte de la fórmula no se pudo leer, se sigue
comparando. En Bonafide la ART variable no se recalcula, porque su base no se guarda en el acumulado: ya se avisaba y sigue en amarillo.

**4. Lo que la extracción deja siempre no se avisa** (corrida automática): siete nombres fijos en `scripts/abrirPaquete.mjs`. Cualquier otro
archivo o tabla que no se use se sigue avisando.

**Verificado** con los ocho paquetes, antes y después: cambian sólo Bonafide (noviembre y SAC de junio) y PGI. El Excel y la pantalla dan lo
mismo en los ocho. En la PC de Willy corrieron además, con la versión anterior a estos arreglos, ocho clientes con tablas grandes (Sportline,
Campari, Copetro, Finadiet, TIM, DLA, Carrier y Lowsedo): 16 de 21 controles cada uno, en menos de diez segundos. De esos no se comparó la pantalla.

**Queda para que lo defina Willy:** en DLA, Valores forzados marca a 171 legajos porque el sueldo cargado no es el que se paga: la fórmula de
Meta4 lo calcula desde la Compensación Total. Es un aviso de más; no se tocó porque cambia el criterio del control. *(Resuelto en D-174.)*

## D-173 — Variación de netos: el feriado y la suspensión se miran de las dos formas

**Fecha:** 24/12/2026 · **Decidió:** Willy que cuentan como habituales, en Axton y en Meta4; la sesión, cómo. Completa D-119 y D-144.

El control saca del neto lo que el legajo no cobró en alguno de los tres meses anteriores. Con el feriado y la suspensión eso marca de más: cuando
reemplazan horas, sacarlos deja un agujero en el sueldo. Como en 09/2026 no hubo feriado, pasa en octubre, noviembre y diciembre.

**Por qué no se cuentan siempre como habituales:** en varios clientes de Meta4 el feriado se paga además del sueldo entero, y contarlo siempre
marca legajos nuevos: en Finadiet 11/2026 pasa de 38 a 53.

**Regla:** si un legajo se marca y tiene un feriado o una suspensión no habitual, se vuelve a medir contándolo como habitual. Si así no varía más del
umbral, no se marca y el legajo lo dice. Nunca suma marcas. Se reconoce por el nombre del concepto; el feriado trabajado, el plus y los adicionales
quedan afuera. La suspensión son dos conceptos, las horas que se descuentan y lo que se paga por ellas (en POP, 1694 y 503818): se cuentan
juntos. Un descuento por suspensión sin su pago queda afuera, para que no tape un aumento.

**Verificado** con archivos reales, antes y después:

| Paquete | Antes | Después |
| --- | --- | --- |
| POP 10/2026 (302 legajos) | 202 | 90 |
| POP 11/2026 (303) | 69 | 26 |
| Copetro, julio a noviembre (5 meses) | 248 | 235 |
| Finadiet, julio a noviembre | 204 | 199 |
| Carrier, julio a noviembre | 402 | 401 |
| Sportline, PGI, Ford y Lowsedo, julio a noviembre | igual | igual |

Los demás clientes de Meta4 con paquete (Aysa, Bonafide, Campari, DLA, GSMA, TIM y TPA) no pagaron esos conceptos en los meses comparados.

**Lo que se resigna:** un feriado que se paga aparte puede tapar una baja del sueldo, hasta por lo que vale el feriado. Las 19 que salen en Meta4
variaban entre 10 y 17 %; 13 son de Copetro, con jornalizados: en la mayoría el jornal baja cuando sube el feriado. El script de Python no tiene esta regla.

## D-174 — Valores forzados: el valor cargado que Meta4 calcula con otros conceptos es un aviso, no una marca por legajo

**Fecha:** 24/12/2026 · **Decidió:** Willy (tarjeta: «Sí, un aviso por concepto, y publicalo»).

En DLA el control marcaba a 171 legajos porque el sueldo cargado no es el que se paga: la fórmula de Meta4 lo rehace desde la Compensación Total. El
rojo tapaba los 96 legajos que sí hay que mirar.

**Regla:** si el valor cargado de un concepto no coincide con lo liquidado en **ningún** legajo, sale un solo aviso con el concepto. No suma legajos
para revisar y el control no queda en verde. Cada legajo conserva su fila, con lo cargado y lo liquidado. Tienen que darse las tres condiciones; si
falta una, se marca por legajo como antes:

- **La fórmula vigente calcula el importe con otros conceptos y ningún camino paga el valor cargado.** No alcanza con que otro concepto decida si
  paga, ni vale si el valor cargado se proporciona por días o se paga cuando existe. Sin las fórmulas en el paquete, o si la fórmula no se entiende
  entera, se marca. La lee `js/controls/meta4FormulaPago.js`, renglón por renglón.
- **Son al menos tres legajos.** Con uno o dos, que ninguno coincida no dice nada. Un valor cargado en cero que no se pagó no cuenta como coincidencia.
- **Esos tres tienen el valor cargado desde antes del mes.** Los cargados en el mes se marcan siempre: puede ser un aumento que no llegó a la
  liquidación.

**Verificado** con lo comparado en las corridas de 11/2026 y las fórmulas reales: DLA baja de 267 a 96 legajos (el sueldo), Sportline de 12 a 4 (Viáticos y
Comida) y Carrier de 9 a 3 (Valor REM Ley 26341). Finadiet queda igual, porque son dos legajos.

**Auditado** dos veces por sesiones aparte. Las dos encontraron fórmulas que pagan lo cargado tomadas por calculadas, y la primera, que los legajos
desde el 41 no quedaban en el Excel. Por eso la lectura de la fórmula se rehízo como un recorrido y no con búsquedas de texto. El test prueba 20.000
fórmulas al azar: cuando dice «calculada», cambiar el valor cargado nunca cambia lo que se paga.

**Lo que se resigna:** si a todos los legajos les falta pagar un valor viejo y la fórmula lo calcula con otros conceptos, sale en un aviso y no en rojo.

---

## D-175 — Novedades de Axton: un archivo por unidad organizativa, todos en la misma corrida

**Fecha:** 24/12/2026 · **Decidió:** Willy, que los tome todos juntos; la sesión, cómo. Reemplaza «una UO por corrida» de D-070.

SIASA carga cuatro planillas y cuatro importadores por mes, uno por unidad organizativa, y un solo Tabulado con toda la gente. De a uno, el cruce contra
la liquidación marcaba como «liquidado sin novedad» a todos los de las otras tres unidades.

**Cómo queda**

- La planilla, el importador ya armado y el importador del período reciben varios archivos. Con uno solo, todo sigue igual.
- **El control es uno y los importadores son varios.** Axton los recibe por unidad: juntarlos en un archivo no sirve. Cada uno se arma con su planilla
  sola, así lleva sólo sus conceptos y su gente, y los totales de la corrida son la suma de esos archivos.
- **Cada cosa lleva de qué archivo salió.** La fila 4 y la columna R están en las cuatro planillas, y la misma letra es otro concepto en cada una.
- **El número de la unidad** no está en la planilla de SIASA. Se toma del importador ya armado que lleve el mismo nombre de unidad. Si hay dos con el
  mismo nombre y distinto número, queda sin número.
- **Un legajo en dos planillas** no se junta en una sola: sale en los dos importadores, con aviso y sin verde. Puede haber cambiado de unidad o estar
  cargado dos veces, y eso lo sabe el analista.
- **Un legajo que en el importador armado está en otra unidad** cuenta como diferencia aunque sus novedades coincidan.
- **Una planilla sin novedades** se informa y no cambia el color: puede ser una unidad sin novedades en el mes.
- La unidad que se escribe a mano en el Paso 2 vale para una planilla sola. Con varias, manda la que trae cada una.

**Descartado:** un importador único con todas las unidades (Axton no lo recibe así) y adivinar a qué unidad pertenece un legajo por el Tabulado.

**Verificado** con SIASA 11/2026: 1.465 novedades leídas, las mismas juntas que de a una; los cuatro números de unidad salen bien; en Novedades vs
Liquidación, 36 coinciden y 2 difieren de las dos formas, y las 213 «liquidado sin novedad» falsas desaparecen. Ese cruce se hizo sin el Totales de
Concepto, porque el que guarda el equipo es el resumen sin legajos.

**Lo que faltaba para que el generador le sirviera a SIASA** (la plata sin signo pesos, los ceros y los conceptos que no van) se resolvió en D-176.

---

## D-176 — Importador de Novedades: qué es plata, qué no va y qué hacer con los ceros lo dice el cliente, y lo enseña el importador ya armado

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con Willy avisado. Se puede deshacer por cliente desde el Paso 2.

En la planilla de SIASA la celda no dice qué es: 50000 puede ser plata, un 0 está en cada celda sin novedad, y conviven conceptos que se cargan en Axton
por otro lado. Con la regla «un número solo es una cantidad», el importador llevaba miles de horas donde había pesos.

**Cómo queda**

- **Se declara por concepto y por cliente:** como está escrito, importe, cantidad o no va. Sin declarar nada, todo sigue como antes.
- **El importe sin signo sale «1$importe».** El 1 lo pone la app: dos celdas de plata del mismo empleado salen «1$suma» y no «2$suma». Un cero sigue
  siendo un cero.
- **Los ceros se declaran aparte**, porque en otros clientes el cero es un dato: la plantilla de POP trae 29 y viajan.
- **La app no adivina, propone.** Compara la planilla con el importador que alguien ya armó y muestra lo que deduce. No aplica nada sin «Usar esto».
  Como queda guardado para los meses siguientes, una sola contradicción alcanza para no proponer, y el armado tiene que cubrir a esa gente: el de otra
  unidad no dice que un concepto no va.
- **Un número de 1.000 o más sin declarar se avisa** y no deja salir en verde. No hay horas, días ni porcentajes de ese tamaño en un mes.
- **Lo que no va se cuenta y se lista siempre**, también lo que no se pudo leer. Leído = entra + no va.
- **El archivo lleva las nueve columnas fijas** que tienen los cuatro de SIASA y los dos de POP que se miraron, la etiqueta «Fecha» en la fila 1, y el legajo
  y los códigos como número (el legajo con cero adelante o con letras va como texto). La app llena Legajo y Apellido y Nombres. Reemplaza el layout de D-071.

**Descartado:** deducir la plata sólo por el tamaño del número (un ajuste de 800 pesos y 800 horas se escriben igual) y aplicar la propuesta sola.

**Verificado** con SIASA 11/2026, aceptando la propuesta: 143 novedades coinciden con las cargadas a mano, ninguna difiere y ninguna sobra. Las 6 que
faltan son de un concepto que no está en la planilla. Antes coincidían 96, diferían 38 y sobraban 1.331. **Auditado** dos veces por sesiones aparte;
lo que encontraron está en los tests. Con 5.000 planillas al azar, aceptar todo lo propuesto nunca empeora la comparación.

**Sin confirmar:** que Axton acepte el archivo con siete de las nueve columnas fijas vacías. Uno de los de POP está guardado así, con el nombre «para import».

**Lo que se resigna:** la plata de menos de 1.000 sin signo y sin declarar viaja como cantidad y no se avisa.

---

## D-177 — Datos bancarios: sin CBU en un cliente que acredita por CUIL es un aviso, no un legajo para revisar

**Fecha:** 24/12/2026 · **Decidió:** Willy (tarjeta: «Sí, un solo aviso, y publicalo»).

En Carrier el control quedaba en rojo todos los meses por 47 legajos que él mismo explicaba: el banco acredita por CUIL (parámetro
`acredita_por_cuil`), así que les falta el CBU pero cobran. Tapaban a los que sí hay que mirar.

**Regla:** esos legajos no se cuentan para revisar. Sale un aviso con la cantidad y el control queda en amarillo como mínimo, porque el CBU hay que
cargarlo antes de migrar. Cada legajo sigue en la lista con su observación y la pista «Probablemente explicado». Si además cambió el dato de pago en
el mes, tiene el CBU mal o la forma de pago incorrecta, se marca como siempre.

Es una excepción a «todo hallazgo sale a revisar» (D3 de la spec del importador): acá lo explica un parámetro que alguien cargó para el cliente, no
una deducción del control.

**La cuenta sueldo por número (Lowsedo, TIM) queda como estaba.** Se probó juntarla también y la revisión lo refutó: ese parámetro tiene legajos
exceptuados, que se cargan en el navegador de cada analista y no viajan. En la corrida automática un exceptuado habría dejado de marcarse.

**Verificado** con lo que marcó la corrida de Carrier de 11/2026: baja de 50 a 3 legajos.

**Lo que se resigna:** si el parámetro está mal prendido, los que no pueden cobrar salen en el aviso y no en rojo.

---

## D-178 — Paquete de Axton: la misma pantalla que Meta4, y lo que falta se dice con los nombres de Axton

**Fecha:** 24/12/2026 · **Decidió:** la sesión, con el pedido de Willy de seguir solo. Falta que lo use un analista.

Los controles del paquete ya corrían con los reportes de Axton, pero sólo desde un script. Ahora hay pantalla.

- **No es una pantalla nueva**: es la del Paquete Meta4 con otro lector. Cada mejora de una vale para las dos.
- **Los controles siguen siendo «de Meta4» en el catálogo.** Con Axton se ofrecen sólo desde el paquete, que es donde se sabe leer sus reportes. Los
  que ningún reporte cubre se muestran igual, con lo que falta.
- **Un Tabulado sin fecha de pago entra**, con el último día del mes. Con POP 11/2026 los nueve controles marcan los mismos legajos con la fecha o
  sin ella. Lo que se resigna: no se ve si un recibo se pagó otro mes. Se avisa.
- **Un Totales de Concepto que no dice el mes** toma el del Tabulado que da el mismo neto al centavo. Si no hay exactamente uno, es un error.
- **El tope de aportes se escribe en la pantalla**, uno por mes, y vale para todos los clientes de esa computadora: ningún reporte lo trae y no se
  completa solo (Ley 24.241, art. 9). Sin él, Aportes con tope no corre.
- **La corrida de Axton no pisa la de Meta4** del mismo mes: Piano liquida diciembre en los dos sistemas. Vale el peor de los dos resultados. Necesita
  que la de Meta4 haya guardado su empresa; una sin empresas se toma como de todas, y la última reemplaza.

## D-179 — Aportes sobre SAC: los días que usa Meta4, lo ya tomado en el semestre y el SAC sin días

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con el pedido de Willy de probar junio 2026 y corregir lo que no necesite criterio suyo.

Salió de correr de enero a noviembre de 2026 con paquetes reales de 14 clientes. El control marcaba legajos que Meta4 había topeado bien.

- **En una final valen primero las unidades de egreso** (3811/3821), que es lo que usa la fórmula del SAC imponible (5820). Finadiet y Lowsedo dejan
  la columna de días en 1, y con ese día el tope daba casi cero. Las unidades vienen con cuatro decimales y hay semestres de 181 días: se acepta ese redondeo.
- **Lo ya tomado en pagas anteriores del semestre se descuenta del tope.** No se mezcla con lo de otra sociedad ni con lo de un ingreso anterior, y una
  devolución no lo agranda.
- **Un SAC sin días que Meta4 tomó entero es un aviso si no llega al tope de los días corridos** (desde el inicio del semestre o el alta, hasta la paga o
  la baja). No es verde: con una licencia sin goce el tope sería menor. Se sigue marcando el SAC sin días de junio y diciembre, el que pasa el tope, y
  aquél en que no se puede saber (sin fecha de alta, otra sociedad, ajuste de un ingreso anterior).
- **Si dos columnas traen días distintos y el tope cambia, se avisa** aunque la base de Meta4 salga de una de ellas.
- **Si antes de este mes ya se había tomado más que el tope del semestre, se avisa** aunque este mes Meta4 no tome nada.

**Queda abierto, lo define Willy:** Meta4 topea por lo que se PAGA en el semestre. Un ajuste de diciembre pagado en enero gasta el tope de enero a junio,
y en junio sale una diferencia (DLA, Ford, Campari). El control lo explica y lo deja para revisar, sin decir que es un error. Falta el criterio: ¿se
topea por el semestre en que se paga o por el semestre al que corresponde?

**Lo que se resigna:** una final con las unidades mal cargadas y la columna en 1 no se ve (la columna en 1 se toma como relleno). Tampoco un
reingreso con la final pagada después del alta nueva y todo en el mismo mes, ni un día de diferencia entre las unidades y la columna de días.

---

## D-180 — SAC, concepto que falta y aumento sin retroactivo: lo que no se puede saber no se marca ni se da por bueno

**Fecha:** 24/12/2026 · **Pidió:** Willy («Dale, hacelo»). Los criterios de abajo los eligió la sesión y falta que los confirme.

- **La base del SAC es la que guarda Meta4 (3600)**, no una rearmada desde los haberes: cada cliente decide qué suma, y rehacerla daba diferencias que
  no son de pago. A cambio, un haber que no suma a esa base no se ve, y la nota lo dice.
- **Una explicación vale sólo si reproduce el importe al peso.** Y «sin las vacaciones en la base» no alcanza si a otros del mismo mes se les pagó con
  ellas: en Sportline pasa en los dos sentidos, y darlo por explicado escondía pagos de menos.
- **La tolerancia de un día no se aplica con el semestre entero:** ahí no hay días que contar y tapaba diferencias de importe.
- **Un aumento está pagado si la paga es el valor nuevo o subió al menos la mitad.** La primera versión miraba sólo si la paga se había movido: marcaba
  19 aumentos ya pagados y daba por buenos los que cobraron menos. Lo que no se puede comparar va a las notas, con los legajos.
- **El CBU repetido va dentro de Datos bancarios** y no como control aparte, porque usa los mismos datos. No se marca a la misma persona con dos
  empleos en empresas distintas.

**Pendiente de Willy:** si Sportline lleva las vacaciones devengadas al SAC; en qué clientes se paga un mes entero de SAC a quien trabajó menos; y qué
conceptos van y vienen en cada cliente (guardias en DLA, por ejemplo).

---

## D-181 — Paquete de Axton: qué exento lleva obra social se carga por cliente

**Fecha:** 24/12/2026 · **Decidió:** Willy (tarjeta: «Sólo en POP»).

La suspensión de POP (503818) es un exento que lleva aporte de obra social y no de jubilación (LCT art. 223 bis; lo valida un profesional). Axton no
lo marca en ningún reporte. La lista valía para todos los clientes, por el nombre del concepto: era una suposición.

**Regla:** la lista va por cliente (`EXENTOS_CON_OBRA_SOCIAL` en `js/controls/axtonPaquete.js`) y se carga sólo lo confirmado. Hoy, POP con 503818.

**Lo que se resigna:** el cliente que tenga un concepto así sin cargar ve diferencias de obra social en Aportes con tope. Se prefiere eso a dar por
buena una base que nadie confirmó.

## D-182 — Contribuciones: un valor fijo pagado en partes, y el cambio general que no viene de un solo valor

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con el mismo pedido.

DLA pagó la ART fija de marzo con el valor de febrero y la diferencia después, imputada a marzo. Cada ajuste salía como error, y en abril salían más de
trescientos legajos uno por uno, porque ningún valor de marzo llegaba al 80 %.

- **Una paga que no coincide con el valor cargado está bien si todo lo imputado a ese mes suma el valor de ese mes.** No vale si el paquete no trae el mes
  imputado, ni si el legajo cobró el mes sin el concepto: ahí el ajuste no puede tapar que falta.
- **El seguro de vida del mes tiene que estar imputado al mes.** Un ajuste de otro mes no cuenta como el seguro de éste.
- **Si al menos el 80 % quedó en el valor cargado en Meta4, los grupos que vienen de otro valor salen en un aviso.** Un grupo es de dos legajos o más, llega
  al 10 % y viene de un valor que alguna vez estuvo cargado. El resto sale con su legajo.

**Lo que se resigna:** en el aviso agrupado no se nombra cada legajo.

## D-183 — Paquete de Axton: un recibo pagado en otro mes queda en el mes de su período

**Fecha:** 24/12/2026 · **Decidió:** Willy (tarjeta: «Al mes de su período»).

Axton filtra sus reportes por período y Meta4 lleva cada recibo al mes en que se pagó. Con los reportes de Axton manda el período, y la pantalla avisa
cuántos recibos se pagaron en otro mes.

**Verificado** con POP 11/2026 de las dos formas: por fecha de pago, Acreditación bancaria marca 12 legajos que por período cierran y Dotación suma dos.

**Lo que se resigna:** en un cliente que está pasando de un sistema a otro, un recibo así cae en meses distintos según con cuál se mire.

## D-184 — Segunda auditoría: un dato que no se puede leer no se compara, y lo que se ve es lo que se busca, se cuenta y se baja

**Fecha:** 25/12/2026 · **Decidió:** la sesión, sobre fallas reproducidas. Lo que cambia un criterio quedó como pregunta.

**Un importe ilegible de una sola de las liquidaciones deja sin comparar a ese dato.** Hasta acá se sumaba lo legible (D-143) y salía un parcial con
cara de dato, a veces en verde. Ahora queda «Sin comparar», dice qué celda es y el control no puede salir verde. Vale para Brutos, GS Pers, NR,
Rendimiento, Variaciones, Control de Netos, quincenas de POP y Novedades vs Liquidación.

**Los archivos:**
- El reporte que armó la app no entra como si fuera el del cliente: se reconoce por el autor que ella escribe y se pregunta.
- Un concepto marcado «no la trae» que vuelve con importe se dice en el Paso 2 y arriba del resultado.
- En un lugar que recibe varios archivos, «cambia» saca sólo el que se llama igual. Si ninguno se llama igual, el botón dice cuántos se van.
- «Volver a la configuración» trae los archivos y las columnas de esa corrida, no los de después.
- Con dos Tabulados de Axton del mismo mes no se usa ninguno: con uno solo se controlaría media nómina.

**La planilla:** un total no resta contra una columna vacía. Si la suma de «Diferencia» no da la resta de los totales, una nota dice por qué. Un CSV con
filtro puesto termina en `_filtrado`.

**El Paquete Meta4:** una tabla que la extracción anotó y no llegó frena a los controles que la usan. Un total de ART variable se descarta como copia de
otro concepto sólo si coincide al centavo en cada paga; donde no coincide, se marca a ese legajo.

**El respaldo** se arma por partes y pasa a formato 2, porque el anterior dejaba de bajarse con muchas corridas y perdía los importes del Importador de
Novedades. La app nueva abre los dos formatos; una copia vieja de la app no abre bien el nuevo.

**Lo que se resigna:** aparecen amarillos donde antes había verdes, y en Dotación cuenta como mirado también el que no cobró, así que el porcentaje baja.

## D-185 — Meses con SAC: el SAC tiene su propio tope, y lo que el archivo no trae no se marca ni se da por bueno

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr con archivos reales de junio de 2026 los controles que no son del Paquete Meta4.

**Control de Netos.** Se carga un solo dato, el tope del mes. El SAC se topea aparte con la mitad, por los días del semestre sobre 180 (D-033, punto 4).
- Los días salen de la columna de días del SAC. Si no está, en junio y diciembre, de la fecha de ingreso, con meses de 30 días. Si no hay ninguna, o es
  el SAC de una final, se toma el semestre entero y se avisa.
- Es SAC lo que dice el código de Meta4 o el título (SAC, AGUINALDO). El resto lo elige el analista en el Paso 2.
- El tope sugerido nunca es la suma de los dos: esa suma tapaba a unos, marcaba a otros y dejaba mal julio.
- Con Sportline 06/2026 pasa de 39 legajos con diferencia a 3, que son de perfil de jubilado sin confirmar.

**Aportes con tope, con reportes de Axton.** Sin los días del semestre el SAC se comparaba entero y salían marcados los sueldos altos. Ahora va con medio
tope. A quien entró o salió en el semestre se le cuentan los días por las fechas. Si no se pueden saber y cambian el resultado, queda «Sin comparar».
Con la columna de días, como en Meta4, no cambia nada.

**Acumuladores Ganancias.** Un crudo que trae sólo el acumulado queda «Sin controlar» y dice qué export falta: sin los valores del mes el SAC teórico
daba cero sin aviso.

**Variación entre quincenas.** A quien cobró en una sola no se le comparan MOD ni Baja. El valor hora se compara contra el único que tiene, porque Axton lo
escribe siempre como «actual».

**Lo que se resigna:** si una licencia achicó los días del SAC y el archivo no trae esos días, ese legajo puede salir con diferencia. Y si el analista dejó
afuera los descuentos del SAC y el haber que lo paga quedó como remunerativo común, el tope sugerido sigue siendo la suma.

La regla del tope (Ley 24.241, art. 9) la tiene que validar un profesional.

## D-186 — Paquete de Axton: Ganancias se controla con la configuración que usa Axton, y se avisa lo que esa configuración esconde

**Fecha:** 25/12/2026 · **Decidió:** Willy el alcance (tarjeta: «Acumulados primero»); la sesión, el resto.

El Control IG de Willy se suma por partes al Paquete de Axton. La primera compara, por legajo y renglón, lo que suman los conceptos liquidados contra
lo que Ganancias tomó.

- **A qué renglón va cada concepto lo dice el Reporte de conceptos ganancias de Axton**, no una tabla nuestra. Así vale para cualquier cliente.
- **Un concepto mal configurado da igual de los dos lados.** Por eso se avisa aparte el que llama la atención por su nombre o su grupo.
- **Lo que no se puede comparar no sale en verde:** un renglón sin conceptos, un recibo incompleto o un mes sin probar dejan el control en amarillo.
- **Dos formularios del mismo legajo en el Control de Ganancias no se suman.** En Piano 11/2026 el de la mensual ya incluye el ajuste.

**Lo que se resigna:** con un Reporte de conceptos viejo salen marcados todos los legajos que cobraron un concepto cambiado después. La fila lo dice.

## D-187 — Ganancias en Meta4: un solo control para los dos sistemas, y el aporte sobre el SAC se controla al cierre

**Fecha:** 25/12/2026 · **Decidió:** Willy, que los controles de Ganancias sean idénticos para el usuario de Meta4 y de Axton; la sesión, el resto.

- **Es el mismo control (`m4p_ganancias`), no uno por sistema.** Cambia la cuenta y lo que pide de cada carga (`necesidadesDe(control, sistema)`).
- **El aporte sobre el SAC no se marca en el mes en las bases que lo toman al final, y se controla en el último pago del año o de la baja.** Dar por buena
  la diferencia sin mirar el cierre tapaba casos reales: en un cliente, cinco bajas de diciembre a las que Ganancias nunca les tomó ese aporte.
- **Cuál de las dos formas usa la base sale de los datos del mes, no de una lista de clientes.**
- **Lo que se lee de la misma tabla en los dos lados se dice que no queda controlado.** En una base es toda la cuota sindical.

**Lo que se resigna:** una baja con la final pagada el mes siguiente sale marcada hasta que esté esa final. La fila lo aclara.

## D-188 — Ganancias se recalcula igual para Meta4 y para Axton, y sin el F.572 no cierra en verde

**Fecha:** 25/12/2026 · **Decidió:** Willy el alcance («que sean idénticos para el usuario de ambos sistemas»); la sesión, el resto.

Impuesto, Variaciones y SIRADIG del Control IG de Willy entran al Paquete de Axton.

- **Un solo cálculo.** Los controles leen una fila por legajo y pago con los nombres de columna de Meta4. Cada sistema arma esas filas; el control no
  sabe de dónde vienen.
- **La cuenta con las deducciones del propio sistema no alcanza para aprobar.** Sin el F.572 el control queda en amarillo.
- **Lo que falta no vale cero.** Un renglón que no vino deja al legajo sin comparar, con el motivo.
- **Dos Control de Ganancias del mismo legajo valen los dos sólo si uno arranca donde terminó el otro.** Sumarlos o elegir uno puede dar por buena
  una retención hecha dos veces.
- **La tabla del mes siguiente se acepta si la usa la mayoría**, y se avisa. Si la usa la minoría, se marca.
- **El SAC teórico de Axton ya viene neto de aportes** (203 formularios reales). El Control IG los restaba otra vez; acá no.

**Lo que se resigna:** un cliente que carga mal la tabla en la mayoría de los legajos sale en amarillo y no en rojo.

## D-189 — El tope del 35 % se mira por pago, y lo que Meta4 calcula sobre una base más chica es un aviso

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr los dos controles de D-188 con paquetes reales de cuatro clientes de Meta4. Un profesional tiene
que validar la lectura de la RG 4003.

- **El tope es del pago, no del mes** (RG 4003, art. 7), y su base es todo lo que se cobró en él: el sueldo, el aguinaldo y el bono enteros, y el reintegro
  por trabajo en casa. Por mes, y sin el bono, marcaba retenciones que estaban bien.
- **Meta4 calcula su tope sin el aguinaldo ni ese reintegro.** Retiene menos en el mes y lo recupera después: sale como aviso, sólo si lo retenido es justo
  el 35 % de esa base. Si no, sigue siendo una diferencia.
- **Antes de julio no se pide la tabla del segundo semestre, que no está publicada.** Una liquidación final va con el año entero del primer semestre, y el
  sueldo de junio que se paga en julio, con siete meses. Desde julio esas dos tablas ya no valen.
- **Contra los meses anteriores no se marca lo que cambió por la tabla de ARCA.** El mínimo y la deducción especial iguales a la tabla no se marcan, las cargas
  se miden contra el mínimo del mes, y el impuesto se promedia sólo con los meses del mismo semestre. Con el mismo sueldo todo el año marcaba a toda la nómina.
- **El primer pago del año de un cliente a mes vencido no es referencia para el impuesto:** trae dos meses de deducciones. Se dice en amarillo.
- **En lo acumulado del año, un pago es del año que dice su fecha de Ganancias.** A mes vencido, el de diciembre es de enero: sin él, lo que se retuvo y se
  descontó ahí parecía venir de otro empleo.
- **Un pago entero sin ninguna retención se controla igual si el sistema hizo la cuenta.** El Control IG lo saltea, y podía cerrar en verde.
- **Lo retenido en el año se compara con los meses anteriores aunque falte el F.572.** Si el sistema cuenta de más, es un aviso: puede ser de otro empleo. Si
  cuenta de menos, es una diferencia: vuelve a retener lo que ya retuvo, y la cuenta sola cerraba en verde. También entre dos liquidaciones del mismo mes, y, si los archivos
  no arrancan en enero, desde el primer pago que traen: lo anterior se dice que no se sabe.
- **Quien cobró algo gravado en un pago sin la cuenta de Ganancias se nombra siempre,** aunque además tenga la liquidación mensual.

**Lo que se resigna:** en Variaciones, una tabla equivocada para todos no se ve en las deducciones. La marca el impuesto recalculado.

## D-190 — Neteo del asiento: una fila con cuenta y sin concepto frena, no se descarta sola

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr los doce meses de Marval.

- **Toda línea de la desglosada de Meta4 trae su concepto** (20 archivos reales, ninguna excepción). La que tiene algo en la cuenta y no lo trae es un cálculo
  escrito debajo de la tabla. En junio, seis filas así salían como líneas del asiento.
- **No se saltean en silencio:** podrían ser un ajuste a mano. El control dice las filas, y se borran o se les completa el concepto.
- **El aviso de «el asiento no balancea» no alcanza:** si lo escrito a mano se compensa, no aparece.

**Lo que se resigna:** hay que tocar el Excel antes de seguir. Un cálculo a mano que tenga algo en la columna del concepto no se detecta.

---

## D-191 — Ganancias en Meta4: el Anssal aparte se suma, y se controla el pago que retiene

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr todo 2026 en siete clientes.

- **El Anssal que el recibo trae en un renglón propio (6039, 6043 o 6044) es parte de la obra social.** Vale el que se llama Anssal: con esos números otras bases
  tienen vales de comedor o el plan de salud. Al que lo tiene descontado sobre el SAC le corresponde con él: sin el Anssal, lo tomado no está completo.
- **En un cliente que paga dos veces por mes se controla el pago que retiene.** El otro se reconoce porque en todos los meses anteriores del archivo tampoco
  retuvo. No alcanza con que pase un mes: ahí puede ser un error. De ese pago se rehace la cuenta igual, y al que se fue se le mira la final salga donde salga.
- **El aporte sobre el SAC tomado por menos de lo que se descontó en el mes es una diferencia,** no el cierre del año. También el que quedó imputado a un año
  anterior: está guardado, y Ganancias de este año no lo dedujo.

**Alternativa descartada:** dejar de mirar los pagos sin retención de cualquier cliente. Taparía el mes en que a nadie se le retuvo por error.

**Lo que se resigna:** en enero alcanza con diciembre como antecedente, porque el archivo no trae más.

**A confirmar por Willy:** que en Copetro esté bien no retener ni devolver en el segundo pago. A la mayoría esa cuenta le da para devolver, y a unos pocos para
retener más; se arregla en el primer pago del mes siguiente. El control dice a cuántos.

---

## D-192 — Vacaciones en Meta4: los días del anticipo no se cuentan dos veces

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr todo 2026 en diez clientes.

- **El anticipo de vacaciones trae los días (3550) sin el importe (3553) ni el descuento (450).** La mensual vuelve a traer los mismos días, con el descuento. Se
  lo reconoce por lo que paga: un concepto que se llame anticipo de vacaciones o vacaciones adelantadas («Anticipo Vacaciones», «Lic. por Vacaciones Ad.»).
- **Se deja de contar sólo si otro pago posterior descuenta esos mismos días,** en el mismo mes o en el siguiente. Cada pago que descuenta explica un solo
  anticipo: si hay dos, el segundo se marca. Un anticipo anulado no se saca, porque ya se compensa con su anulación.
- **El resultado lo dice:** a cuántos legajos les pasó.

**Alternativa descartada:** tomar como copia cualquier pago con días y sin importe ni descuento. Tapaba el mes en que faltó el descuento, un anticipo liquidado dos
veces y un anticipo que nunca se descontó.

**Lo que se resigna:** si el anticipo se llama de otra manera, los días se siguen contando dos veces. Y unas vacaciones de un mes sin descontar, iguales en días a
otras del mes siguiente, se ven sólo al controlar el primero.

---

## D-193 — Aportes con tope: si la base no guarda el total, se suman sus partes

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr todo 2026 en AYSA, Ford y Plastic Florida.

- **Sin el 6005, 6018 y 6041, se suman el del mes, el del SAC y el de vacaciones:** 6000 + 6002 + 6003, 6010 + 6012 + 6013 y 6030 + 6034 + 6035. Si falta el del
  mes o el del SAC, no se suma a medias: el control pide el concepto. Lo que el cliente cargó como parámetro sigue ganando.
- **El 6015, 6017 y 6040 no sirven para esto.** Son lo que toma Ganancias: en una liquidación final ya traen el aporte sobre el SAC de todo el año, y sumarles el
  6002 lo cuenta dos veces. Corrige lo de AYSA del 09/12 (spec §15.15), que se había probado sólo con meses sin finales.
- **La base de obra social suma también el total «NR solo base O.S.»,** que no lleva la palabra «decreto» ni «con aporte».

**A confirmar por Willy:** el cambio en AYSA, porque el 09/12 había confirmado la suma anterior.

---

## D-194 — Ganancias en Meta4: los pagos del mes van en el orden de la fecha de pago para Ganancias

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr todo 2026 en diez clientes.

- **Dentro del mes, la cuenta sigue la fecha de pago para Ganancias y no la fecha de pago.** El SAC pagado el 18 puede haberse calculado antes que la quincena
  del 15. En los paquetes reales, 58 legajos-mes sólo se encadenan con la primera, y ninguno sólo con la segunda. Si a un pago le falta esa fecha, el mes de ese
  legajo va por fecha de pago: son dos escalas y no se mezclan. Con Axton no cambia nada.
- **El pago que no retiene (D-191) se reconoce por los meses anteriores del mismo año.** Diciembre del año anterior se mira sólo en enero: ahí se cierra el año y
  puede retener cualquiera de los dos. Y de dos pagos cercanos vale el que está a esa altura del mes: un SAC del 18 no es el pago del 20.
  La fecha para Ganancias de un pago es la de la mayoría, porque una final trae la suya.
- **El aporte sobre el SAC imputado a un año anterior no falta si la fila de este año del mismo pago lo tomó.** Se compara el importe justo; con otro, se marca.

**Lo que se resigna:** en enero, si el cliente retuvo distinto en diciembre, el segundo pago se marca.

---

## D-195 — Ganancias a mes vencido: el pago de diciembre es del año que viene, y se dice

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr todo 2026 en trece clientes.

- **Un pago que para Ganancias es del año que viene arranca la cuenta de nuevo.** Contra los meses anteriores no se compara nada de lo que sale de esa cuenta,
  sólo el bruto y los aportes. En el impuesto recalculado no se rehace, porque no están las tablas de ese año, salvo una cosa que no las necesita: si dedujo de
  mínimo no imponible más del doble de lo que toca por los meses que van, arrastró el año anterior y se marca. A una baja no, porque deduce el año entero.
- **Si en el mismo mes hay otro pago que todavía es de este año, se controla ése.** Si no le retuvo ni le devolvió a casi nadie, es que el cliente ajusta en la
  liquidación anual: se dice a quiénes le retuvieron de más o de menos, y no se marca. Al que sí le retuvieron en el mes se lo controla igual.
- **La base que guarda la cuota sindical acumulada sin la del mes** se reconoce como las otras maneras de guardar: por cuál cierran más filas. Pero hacen falta
  tres afiliados con un pago que sólo cierre así: con menos, puede ser un error de esas personas.
- **Un descuento que la base manda al total mensual de un aporte es de ese aporte,** aunque tenga número propio. Si el recibo trae el total ya sumado no se sabe
  si está adentro: va aparte sólo si así da justo lo que Ganancias tomó, y sale una nota.

**Lo que se resigna:** si un cliente se olvidó de retener en el último pago del año a toda la nómina, sale como aviso y no como diferencia.

---

## D-210 — Seis avisos de más con un cliente de casi 8.000 legajos

**Fecha:** 26/12/2026 · **Decidió:** la sesión, con una revisión aparte; no cambia ningún criterio de liquidación.

**El aporte sobre el SAC estimado.** Hay bases en las que a los fuera de convenio Meta4 les deduce ese aporte estimado, un poco cada mes (4989), y el real recién en la
liquidación anual. «Liquidado contra tomado» los marcaba en el mes del SAC. Ahora no, si el estimado alcanza y ninguna parte se tomó además con el recibo. En una final tiene que
estar el real. Que la base haya restado el estimado lo dice «el impuesto recalculado», no este control: la nota lo aclara y nombra a los legajos.

**Los días de descuento del SAC pagado aparte.** Esa paga y la mensual graban las dos los días de ausencia del mes (580), y se sumaban. Se cuentan una vez. Si no dicen lo mismo valen
los de la que trae más: una licencia cargada tarde puede venir en una sola. La primera versión tomaba siempre la mensual, y la revisión mostró un caso real que salía «de menos» y
era de más. Los que no coinciden se nombran aunque cierren.

**«Art 35» es un artículo del convenio.** Un porcentaje con «Art» y un número en el nombre no se toma como alícuota de la ART, salvo que el nombre diga contribución o lo use la fórmula de
una contribución o de la ART. La ART fija pagada en partes se suma por mes de imputación y se compara con lo cargado para el mismo concepto.

**Lo remunerativo que tiene su propio total.** Si las fórmulas de los aportes suman un total más y lo liquidado lo prueba, entra en la base de «Aportes con tope». El tope bajado por días de
suspensión o de ausencia se sigue marcando, y el texto dice a cuántos días lo bajó Meta4.

**Percepciones y reingresos en el impuesto recalculado.** Las percepciones declaradas en el F.572 se restan sólo si con eso la retención cierra justa. Lo retenido antes de una baja no se cuenta dos
veces si es el mismo importe que viene como de otro empleador.

**Lo que se resigna:** si Meta4 cuenta dos veces lo retenido antes de un reingreso, el control no lo ve; tampoco lo veía antes. Y si toda la nómina quedó con la ART fija anterior, no sale
como diferencia de nadie.

## D-213 — Contra qué F.572 se compara, y los aportes del otro empleo

**Fecha:** 26/12/2026 · **Decidió:** la sesión, con una revisión aparte; no cambia ningún criterio de liquidación.

**Un ZIP más viejo que lo importado.** El ZIP que se carga puede ser de antes de la última presentación. Comparar contra él marca deducciones que el sistema tomó bien. Si lo importado es posterior al ZIP
y anterior o igual al pago, la persona queda sin comparar en el impuesto recalculado, con las dos fechas. La cuenta propia del sistema se controla igual. Si lo importado es posterior al pago no se sabe cuál
usó: se compara y se dice. La fecha se busca por persona, porque puede estar en su otro legajo. En Meta4 sale de `siradig_retenciones`, que ya se leía, y en Axton de la Consulta Formulario 572: no hace falta ninguna tabla nueva.

**Cargas de familia.** El criterio del 06/12 era no comparar nada con presentaciones distintas. Sigue valiendo si las cargas cambiaron. Si son las mismas, compararlas es correcto, y no hacerlo escondía una diferencia real.

**Los aportes del otro empleo.** El XML de ARCA los trae en `segSocANSES`, `segSocCajas` y `obraSoc`. Lo que tomó Meta4 está en cuatro columnas del acumulado (jubilación, ley 19.032, obra social y su
adicional) y ya está adentro de los totales del año. Si falta alguna de las cuatro, o no vino la lista de columnas de la base, no se sabe cuánto tomó y se dice: una suma parcial daría una diferencia falsa.

## D-212 — El aguinaldo y los días de un segundo pago; la ART fija que quedó vieja para todos

**Fecha:** 26/12/2026 · **Decidió:** la sesión, con una revisión aparte; no cambia ningún criterio de liquidación.

**Los días que trae un segundo pago del mes.** Hay bases que, para el aguinaldo, no cuentan los días de descuento (580) que graba un segundo pago del mes. A veces está bien, porque son los mismos que ya trae
la mensual, y a veces faltó contarlos. El control prueba la cuenta sin esos días y, si da justo, dice cuáles son y de qué pago. **No la da por explicada.** Una primera versión sí lo hacía cuando el mes sumaba más
de 30 días o cuando los días eran los que van de la baja a fin de mes, y la revisión mostró que así pasaban por buenos aguinaldos mal pagados: con las cantidades solas no se sabe si dos pagos hablan de
la misma licencia. Queda a confirmar, y es diferencia si ninguna otra paga del mes trae días.

**La ART fija que nadie actualizó.** El control miraba quién cambió y quién quedó atrás. Si toda la nómina sigue con el valor del mes anterior no cambió nadie, y no salía nada aunque Meta4 tuviera cargado otro
(lo que se resignaba en D-210). Ahora sale un aviso, uno solo. Vale si lo que se liquidó es lo que la empresa del legajo tenía cargado en alguno de los doce meses de antes. **Lo que se resigna:** un cliente que
liquida siempre con el valor del mes anterior va a ver el aviso todos los meses en que cambie; el texto lo dice.

## D-211 — Reingresos que arrancan de cero, y otros cuatro avisos de más

**Fecha:** 26/12/2026 · **Decidió:** la sesión, con dos revisiones aparte; no cambia ningún criterio de liquidación.

**El que volvió a entrar.** Con una baja y un alta nueva en el año, hay bases que en el primer mes hacen la cuenta de Ganancias desde cero y recién después cargan lo anterior como de otro empleador. El
control ponía como diferencia todo lo retenido antes de la baja, que puede ser cientos de millones, y decía que se había vuelto a retener. No es así: tampoco contó lo que cobró, y el
impuesto que falta o sobra sale del año junto. Ahora se dice qué pasó, sin importe. Vale sólo si el acumulado no pasa de lo cobrado desde que volvió; si contó una parte de lo
anterior, sale la diferencia con importe, como antes.

**Dos liquidaciones con la misma fecha de Ganancias en el primer mes de los archivos.** Sin los meses anteriores no se sabe si se calculó primero la mensual o el bono, así que valen las dos lecturas. Si
los acumulados muestran que una ya cuenta lo que retuvo la otra, el orden se conoce y se controla. **Lo que se resigna:** si las dos parten del mismo acumulado y una se perdió de verdad, no se ve
con esos archivos; con los del año entero, sí.

**A mes vencido, por legajo.** Lo decide el primer mes de cada uno. Si tiene un mes solo, o en ése tuvo un pago de cada tipo, la mayoría de la empresa.

**Nombres de concepto.** «Precio …» y «Valor …» no son una ausencia aunque nombren una. El adicional por trabajar el fin de semana depende de si se trabajó, como un feriado. Los que dicen sólo «Bonif. fin de
semana» se siguen esperando: por el nombre no se sabe si son fijos.

---

## D-208 — Ganancias: el aporte sobre el SAC que un pago posterior vuelve a guardar

**Fecha:** 25/12/2026 · **Decidió:** la sesión; no cambia ningún criterio de liquidación.

Al cerrar el año o una baja, el control suma lo que Ganancias tomó de aportes sobre el SAC (4992 a 4994). Pero ése es un acumulado: un retroactivo imputado a la fecha de un pago anterior guarda
lo de aquel pago más lo suyo, y un ajuste posterior puede revertir lo tomado sin que se vea ahí. Sumarlo contaba el SAC dos veces.

Si esa suma no da, se mira el que graba lo tomado en cada pago (6015, 6017, 6040): en el año, menos el aporte del mes, tiene que dar el aporte sobre el SAC descontado. Si da, no se marca. Una
primera versión deducía la repetición de los propios 4992 a 4994, y la revisión mostró que así un doble de verdad no se veía.

## D-207 — Contribuciones y Ganancias: lo que marcaba a toda la nómina de un cliente

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con dos revisiones aparte; no cambia ningún criterio de liquidación.

**La base de la ART con «lo ya acumulado».** Hay fórmulas que suman un concepto y le restan lo que el legajo ya tenía de él en el mes («#4500 - leeacumnum(4500)»). Eso es lo de esa
paga, que es lo que guarda el acumulado. Se lee sólo si lo que se resta es entero y del mismo concepto; si no, la base no se sabe. Vale para todo lo que se recalcula con la fórmula.

**El porcentaje que cambió a mitad de camino.** Si la mensual salió con el porcentaje viejo y otra paga del mes trae la diferencia, está bien si todo lo imputado al mes da con lo cargado (dos
centavos). Un retroactivo de otro mes vale también con el porcentaje de ese mes, que es el que corresponde a lo devengado, salvo que a la paga del mes le falte la ART: no la tapa.

**La escala del porcentaje.** La fórmula del paquete es la del día en que se sacó. Si en la tabla de valores, después del mes que se mira, el de esa empresa o sociedad salta justo 10 o
100 veces de una vigencia a la siguiente (0,72 pasó a 7,23; 5 % de margen), el del mes se lleva a la escala de hoy, y una nota lo dice. La prueba es la tabla. La primera versión buscaba la escala que explicara los importes, y la revisión mostró que así una ART diez veces
mayor a toda la nómina salía bien.

**La corrida en la que nadie cobra.** Un ajuste de contribuciones deja una corrida sin neto, sin haberes gravados y sin retención, imputada a un pago ya hecho, con su cuenta de Ganancias a medias.
Impuesto y Variaciones no la miran, y una nota dice cuál y a cuántos. Tiene que ser así para toda la corrida, y a la persona le tiene que traer contribuciones de un pago que ya cobró. La liquidación
anual del 30/12 tampoco trae plata, pero no repite ningún pago, y una reliquidación que no retuvo ni devolvió no trae contribuciones: ésas se miran.

## D-206 — SAC, Ganancias y Sobregiros: cuatro lecturas que salieron de correr todo 2026

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con una revisión aparte; no cambia ningún criterio de liquidación.

**El ajuste del SAC tiene más de un número.** Además del 3633 y el 3643, hay bases que lo pagan con «Sac Ajuste» (3854, 3855, 3857). El 3855 es en otras la contingencia
del SAC, que no se paga: cuentan sólo si el nombre dice ajuste.

**Una contratación anterior sin SAC no suma días.** Pasa con una pasantía que sigue como contrato: las fases son seguidas y se unían. Se sacan los días de la anterior sólo si
se cumple todo: la fase nueva arranca la antigüedad de cero, y en los meses de antes cobró sin base de SAC y sin descuento de jubilación. Si le descontaban jubilación era un
empleado y lo que falta es la base: se sigue marcando. Una nota nombra a quiénes.

**El tope del 35 % va con el mes de pago.** En un pago con retroactivos, lo cobrado se junta en la imputación que retiene. Se tomaba la última según la fecha de Ganancias, y un
retroactivo puede tener una fecha posterior: el tope de la mensual daba cero. Primero se busca la imputación del mes de pago.

**Un ajuste por neto negativo guardado en negativo no se corrige solo.** Los sobregiros se suman con signo (criterio de Guille, 04/12/2026) y así un 8508 negativo resta. No se sabe
si es un reverso o un sobregiro cargado al revés: se sigue marcando, y el texto dice de qué mes es y que hay que mirar el recibo.

## D-204 — Contribuciones y Aportes sobre SAC: lo que cambia para un grupo no es de cada persona

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con una revisión aparte; no cambia ningún criterio de liquidación.

**Dos porcentajes en la misma base.** El cambio de un porcentaje salía una sola vez si el 80 % de los legajos tenía el mismo valor. Con dos zonas ninguna llega, y salía
persona por persona. Ahora se mira por grupo: si cambió igual el 80 % o más de los que tenían ese valor, y son al menos 5 personas y el 10 % de los legajos, es un aviso
con cada grupo y cuántos son. Cada legajo se compara con lo cargado para su propia empresa: los que tienen cargado otro valor salen aparte (con su legajo, o en
un aviso si son 5 o más), y también el que se quedó en el porcentaje viejo. Lo mismo vale cuando el cambio es para todos. Igual que antes, el aviso queda para revisar si lo cargado en Meta4 no lo confirma.

**El sindicato de una baja.** Un sindicato cerrado no vale para quien sigue trabajando. En una baja, Meta4 cierra el mismo día el sindicato y el convenio: si los dos están
cerrados a la fecha de pago y con la misma fecha, vale el último de cada uno.

**El SAC sobre acuerdos (4488).** Hay un cliente cuya fórmula del SAC imponible (5820) lo suma, salvo en la liquidación final. Si la fórmula lo suma, la base vale con él o sin él,
y una nota dice en cuántos legajos entró y en cuántos no. Si la fórmula no lo suma, no se acepta.

**Lo que se resigna:** una final que lo sumó sin corresponder, o una mensual que no lo sumó, ya no salen con su legajo; queda la cantidad en la nota.

## D-202 — Ganancias: el pago que la final salteó entero

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con una revisión aparte; no cambia ningún criterio de liquidación.

Hay liquidaciones finales en las que Meta4 no contó el pago anterior: faltan sus haberes, sus aportes y lo que retuvo. El control miraba sólo lo retenido, y concluía que
se había vuelto a retener. En los seis casos reales, cinco eran al revés: se había retenido de menos.

**Se reconoce por el efecto:** el bruto sin el SAC, los aportes y lo retenido salen los tres iguales que si el pago anterior no hubiera existido. Ahí se rehace la cuenta con
ese pago adentro y la diferencia es el error; si da lo mismo, no se marca nada. Por qué Meta4 lo saltea no se sabe con el paquete, y la pantalla no lo dice.

**Sólo donde el importe es seguro.** Sale como antes, con lo retenido que falta, si no es una final, si ese pago trajo SAC, si falta algo más que ese pago, si la retención
tampoco sale de la cuenta que hizo el sistema, y con Axton, donde la explicación puede ser un archivo viejo.

**Lo que se resigna:** la cuenta usa las deducciones que tomó la final; si el pago salteado también traía cuota sindical u otra deducción del recibo, no se suma.

## D-200 — Ganancias: a quién no le calcula Meta4, y de qué año es el pago de diciembre

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con la revisión de otra aparte; no cambia ningún criterio de liquidación.

**El centro de trabajo sin Ganancias.** Hay bases cuya fórmula del Bruto que toma Ganancias (4999) corta en cero para un centro de trabajo, el de Tierra del Fuego.
El control los marcaba a todos con «cobró y Ganancias no tomó nada»: 141 de 278 en un mes. El paquete no trae el centro de cada legajo, así que se reconocen por lo
que se ve, con tres condiciones juntas: la fórmula corta por centro, a la persona no se le tomó nada en ningún mes del paquete, y a la mitad o más de los que
cobraron en su empresa les pasa lo mismo. No se marcan ni cuentan como controlados (el porcentaje del semáforo es sobre los comparados), y una nota los lista a todos para que el analista confirme que son de ese centro. Lo que se pierde: si a uno
de otro centro de esa misma empresa Ganancias nunca le tomó nada, queda en la nota y no como alerta. La exención es del cliente y de la norma: el control no la valida.

**El año es el de la fecha de pago de Ganancias.** El control de lo tomado en el año por el aporte sobre el SAC sumaba por el mes del pago. A mes vencido, el pago del
25/12 es de enero para Ganancias, y la final del año siguiente toma también ese aporte. Ahora cada pago cuenta en el año de su fecha de pago de Ganancias
(`rl_fechas`); sin esa tabla vale la del pago, como antes, y la pantalla lo avisa.

**Novedades no liquidadas.** La fila dice cuándo se cargó o se modificó la novedad por última vez, si fue después de la fecha del último pago. No se concluye que llegó
tarde: la fecha del pago es nominal, y hay bases donde la mayoría de lo liquidado se modificó después de ella.

## D-199 — El porcentaje del mes anterior es el que había al cerrar ese mes

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con la revisión de otra aparte; no cambia ningún criterio de liquidación.

**Contribuciones.** El control mira cada pago por el mes al que se imputa. Un ajuste de noviembre pagado en diciembre sale con el porcentaje de diciembre, y
tomado como «el de noviembre» hace creer que ese legajo no cambió. Para los porcentajes, el valor del mes anterior es el de lo pagado hasta su cierre; el
ajuste sólo vale si no hay otra cosa. Los importes fijos siguen sumando sus partes. Lo pagado después del mes controlado no se mira: al cerrar no existía.
Lo que se pierde: un ajuste pagado con un porcentaje equivocado ya no aparece en la comparación entre meses.

**Parámetros con vigencia.** El paquete trae lo cargado por empresa sin decir de qué sociedad es, y por eso no se usaba. Alcanza para una sola cosa: no marcar
como faltante un parámetro que todos los que cobraron en ese tramo tienen cargado, con un solo valor, en su empresa. Se exige una sola sociedad con legajos en
el mes y que esas empresas no figuren en otra. No se controla el valor, y la pantalla lo dice.

## D-196 — Lo que retuvo el empleador anterior: adentro o aparte, según la base

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con la fórmula de Meta4 de catorce bases a la vista.

La fórmula del impuesto resta dos cosas: lo retenido en el año y lo que retuvo el empleador anterior (concepto 5015). La columna con lo retenido en el año
(5011) en nueve bases ya trae sumado al empleador anterior y en otras cinco no, y una de éstas lo suma sólo en la liquidación anual. **Se mira con cuál de las dos maneras cierran más filas,** como se hace para saber si
el acumulado incluye la corrida, y si va aparte se suma antes de hacer la cuenta, salvo
en el pago que ya cierra sin sumarlo. No se lee de la fórmula porque cada cliente la tiene escrita distinto.

Los nombres de columna que cambian de una base a otra se agregan a la lista de equivalencias cuando aparecen; no se buscan por parecido.

---

## D-197 — Paquete de Axton: lo que el archivo prueba se lee, y una cuenta sin comprobar no sale en verde

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr todo 2026 en los clientes de Axton (112 meses de 16 empresas) y después de dos auditorías.

- **Un Tabulado sin la fila «Cant» / «Imp» se lee sólo si el archivo prueba qué columna es el importe.** Los conceptos de cada recibo tienen que sumar el Bruto,
  el Exento y las Retenciones, y los tres dar el Neto. Que sumen no alcanza, porque las cantidades también suman la cantidad de sus totales: además los valores
  tienen que tener tamaño de importe. Se deja pasar un recibo que no cierra cada cien, o uno solo si otros cuatro cierran, y se dice en qué fila está.
- **El listado de acreditación se reconoce en sus diseños cortos** (legajo, nombre, CBU, fecha y neto), sólo con el Paquete de Axton. La misma planilla en un
  paquete de Meta4 puede ser del cliente, y ahí un importe en blanco sigue siendo un error.
- **Una paga en dos cuentas es un aviso con su legajo, y el control no sale en verde.** El Tabulado trae una sola cuenta por recibo, así que la otra no se puede
  comprobar. Pero si lo que fue a la otra cuenta es el neto entero de uno o más recibos del día, no es un reparto: se marca. En Meta4 no cambia nada, porque ahí
  están todas las cuentas del legajo.
- **El aguinaldo son siete códigos:** 2800, 2804, 2805, 2807, 2808, 2809 y 2810. Con los tres de antes, en diciembre Aportes con tope marcaba a casi toda la nómina.
- **Los anticipos van por código y no por nombre** (5077xx los pagados, 60570x los descontados). «Anticipo Sac Segundo Sem.» es el aguinaldo, y «Descuento Ant
  SAC DC» es un anticipo que no lo dice. El 605700 y el 605701 siguen por nombre: hay clientes que los usan para la cuota de un préstamo.
- **Aportes con tope corre en un mes que trae sólo el aguinaldo,** con los dos sistemas: la base es la del SAC.
- **El redondeo no es un concepto habitual** en Concepto que falta, con los dos sistemas.

**Lo que se resigna:** dos cuentas del mismo legajo en el Tabulado del mes valen para cualquiera de sus pagas; un cruce entre ellas no se ve.

**A confirmar por Willy:** si una paga con una parte en una cuenta sin comprobar alcanza con el aviso.

---

## D-198 — Novedades de Axton: qué pide cada celda, y lo que no entra en una celda no se inventa

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr 94 meses de 13 clientes y después de una auditoría.

- **`cantidad$importe` se compara multiplicado.** El importe es el de una unidad, y Axton lo corta en cuatro decimales sin redondear.
- **Un cero pedido sin nada liquidado coincide.** No si el legajo no tiene liquidación, si falta el Totales de Concepto o si otra celda del mismo concepto no se
  pudo leer.
- **La plata sin signo pesos se compara como plata** desde 1.000 (D-176), si es igual al importe liquidado y no a la cantidad. Si un concepto es plata para algún
  legajo y cantidad para ninguno, lo es para todos: el que no da es una diferencia. Antes salían «sin una medida en común» y el legajo no contaba.
- **El Importador no junta dos importes distintos.** `2$500` y `3$500` son `5$500`; `1$500` y `1$300` salían `2$800`, que Axton paga 1.600. Ahora no viajan, se
  listan para cargar en dos renglones y el legajo cuenta. Reemplaza la suma de importes de las columnas repetidas.
- **Una planilla sin códigos se acepta por nombre** y sale sin controlar. Si la que no los trae es el importador ya armado, no hay comparación y no hay verde;
  tampoco si lo que quedó sin comparar es uno de varios archivos o una columna sin código con datos.
- **Un comentario en «Observaciones» no marca al legajo.** La columna se lista y no deja salir en verde.

**Descartado:** escribir `1$800` (pierde la cantidad) y generar dos renglones del mismo legajo sin saber si Axton los suma.

**Lo que se resigna:** la plata de menos de 1.000 sin signo sigue sin compararse. Lo que Axton paga redondeado al peso difiere por centavos si el cliente no subió
su monto de diferencia.

**A confirmar por Willy:** si Axton suma dos renglones del mismo legajo y concepto.

## D-201 — Paquete de Axton: si le falta a casi todos, es el reporte y no la persona

**Fecha:** 25/12/2026 · **Decidió:** la sesión, al correr todo 2026.

El Tabulado de Axton trae las contribuciones, el banco y el CBU sólo si el diseño del reporte los incluye. En un cliente, ocho meses salían en rojo con toda la
nómina «sin seguro de vida obligatorio», y otro con toda «sin dato de pago». En diciembre pasaba lo mismo en tres clientes que todavía no tenían la mensual.

- **Con el paquete de Axton,** si al menos el 80 % de los liquidados no tiene el seguro de vida, o no tiene banco ni CBU, sale **un aviso** con la cuenta y qué
  reporte bajar. El control queda en amarillo, nunca en verde. Con menos del 80 % se marca legajo por legajo, como siempre.
  Lo mismo con una contribución fija que casi todos tenían el mes anterior. Si el seguro de vida no viene en ningún mes, también es un aviso.
- **En Meta4 no cambia:** ahí el dato sale de la base, y si falta en todos es que falta.

**Lo que se resigna:** si de verdad nadie tiene el seguro de vida, el control sale amarillo y no rojo. El aviso lo dice con el número de legajos.

## D-203 — Tabulado de Axton de sólo importes: los centavos del «Redondeo» no lo invalidan

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con un Tabulado real de diciembre.

Un Tabulado sin la fila «Cant» / «Imp» se lee sólo si los conceptos de cada recibo suman sus totales (D-197). Hay diseños que no traen el concepto «Redondeo», que
es exento: a todos los recibos les faltan centavos en el Exento y la app rechazaba el archivo entero.

- **En el Exento se acepta que a los conceptos les falte menos de un peso,** y sale un aviso con la cantidad de recibos. Que sobre, no. El Bruto y las Retenciones siguen con cinco centavos.
- El importe del redondeo no se inventa: el neto sale del total del recibo, y el detalle por concepto queda sin esos centavos.

**Lo que se resigna:** si lo que falta es otro concepto exento de centavos, el aviso igual lo atribuye al redondeo.

## D-205 — Acreditación bancaria: la paga que se depositó en partes, cuando otra del mes no se pagó

**Fecha:** 25/12/2026 · **Decidió:** la sesión, con los archivos del banco de una nómina real de diciembre.

Con tantos renglones del banco como pagas sin pareja, el control entiende que cada renglón es una paga con el importe mal. Falla cuando una paga se depositó en
dos partes (Axton junta en una fecha el aguinaldo y el anticipo de vacaciones, y se mandan en dos archivos) y otra del mes sigue sin pagar: también son dos y dos.

- **Con tantos renglones como pagas, o menos, se juntan si suman justo el neto de una, si al menos uno lleva su fecha y si los demás no son de otra paga del legajo**
  (ni la fecha de otra del mes o de los anteriores, ni el neto de una de los anteriores). La otra queda como paga sin acreditar.
- Si no suman justo, si ninguno lleva la fecha de la paga o si el archivo no trae fecha, sigue como antes: dos importes distintos.
- La paga sin acreditar se informa como siempre: con el legajo si a alguien más se le acreditó ese día, y en la fila «Paga del …» si falta el archivo entero.

**Lo que se resigna:** dos importes mal que además sumen justo el neto de una de las pagas se leen como una partida. La otra paga sale informada igual, pero si ese
día no se le acreditó a nadie, sale en la fila de la paga entera y no con el número del legajo.

## D-209 — Ganancias contra los meses anteriores avisa en amarillo y no frena el cierre

**Fecha:** 25/12/2026 · **Decidió:** Willy.

Con Piano 11/2026 en Meta4 marca 16 de 22 legajos: el control salía en rojo y contaba entre los que bloquean el cierre. Un cambio de un mes a otro no siempre es
un error, y un rojo que sale todos los meses deja de decir algo.

- **Su semáforo nunca pasa de amarillo,** en los dos sistemas, como Vencimientos. Los legajos marcados se cuentan y se muestran igual.
- **«El impuesto recalculado» no cambia:** si el impuesto está mal, o el sistema no cuenta todo lo que ya retuvo, sigue en rojo.

**Lo que se resigna:** un error que sólo se ve contra los meses anteriores (un renglón que desaparece y no mueve la cuenta) sale en amarillo y no frena el cierre.

## D-214 — Trece reglas de diseño para todas las pantallas

**Fecha:** 26/12/2026 · **Decidió:** Guille, sobre una muestra de 15 ideas (aprobó 13).

Las pantallas mostraban el mismo dato dos o tres veces, usaban más de veinte tamaños de letra y le decían de dos maneras a la misma cosa («run» y «corrida»). Valen para toda la app y
para lo que se sume:

1. **Nunca una ventana encima de otra.** Lo que hay que confirmar se confirma en la misma ventana.
2. **Nada se corre al cargar:** lo que tarda se espera, o tiene su lugar reservado.
3. **Toda la fila abre la ficha,** no sólo la flecha.
4. **El botón dice qué hace y sobre qué:** «Exportar tabla», «Cambiar archivo», «Ver los legajos».
5. **Cuatro tamaños de letra:** 12, 13, 20 y 28.
6. **Un solo interruptor para sí o no** (`.switch`).
7. **Un solo botón lleno por pantalla.**
8. **Cada dato, una vez por pantalla.** «Legajos cruzados» queda sólo cuando es otro número que el de la bajada.
9. **Un solo nombre por cosa:** corrida, tolerancia, revisada, sin explicar.
10. **Sin caja con borde adentro de otra.**
11. **La pantalla vacía dice qué se va a ver y trae el botón para empezar.**
12. **Sin mayúsculas sostenidas.**
13. **El rojo, sólo en el importe y en la causa.** El número de orden y la conclusión van neutros.

- Donde chocan con lo aprobado el 24/12, ganan éstas: el título del Resumen pasa de 36 a 28.
- El archivo JSON de la corrida no cambia: sigue diciendo «Definitivo» y «Borrador».

**Lo que se resigna:** quedan afuera el PDF de Variaciones, los dibujos de la Guía, las casillas para elegir varios y los parámetros de tres respuestas (como la norma, sí, no). Cuando un control no
tiene filas para mostrar, lo explica pero sin botón.

## D-215 — Un ZIP es lo que trae adentro, en todas las pantallas

**Fecha:** 26/12/2026 · **Decidió:** Guille («si subo un zip tiene que leer todo lo que está»).

La app trataba cualquier ZIP como el del F.572 de ARCA, sin mirarlo: el paquete de Meta4 comprimido quedaba con tilde verde en ese lugar, no corría ningún control y la pantalla no decía por qué.

- `abrirZips` (`js/utils/abrirZip.js`) reemplaza cada ZIP por sus archivos **antes** de repartirlos. Toda entrada de archivos nueva tiene que pasar por ahí (`conZipsAbiertos` en el asistente).
- **El del F.572 sigue entero:** los controles usan la fecha en que se bajó, que está en el ZIP. Se reconoce porque trae un `<presentacion>`, no por el nombre.
- **O entra todo o no entra nada** de cada ZIP: con un archivo de adentro roto, un paquete a medias se controlaría como si estuviera completo.
- Lo descomprime el navegador, sin librería nueva. SheetJS abre ZIP pero no el formato de OneDrive (ZIP64) y carga todo en memoria.
- **Límite conocido:** los XML del F.572 sueltos adentro de un ZIP de OneDrive pueden no leerse, y el control lo dice. El ZIP que baja de ARCA, aunque venga adentro de otro, se lee.
- **La barra para correr está siempre.** Cuando no se puede correr, el botón está apagado y al lado dice qué falta.

## D-216 — Dieciséis ideas de pantalla y marca

**Fecha:** 27/12/2026 · **Decidió:** Guille, sobre una muestra de 18 (descartó el fondo crema y el isotipo verde de Payroll).

Se suman a las trece de D-214. Las que son regla para lo que se agregue:

1. **Se vuelve y está como se dejó:** filtro, búsqueda, orden y solapa, mientras la app esté abierta (`js/ui/vistaRecordada.js`). No se guarda en disco.
2. **El estado lleva forma además de color:** ✓ ▲ ✕ –, y borde punteado para «sin correr».
3. **Todo lo que se toca va en `--accion`** (celeste oscuro `#007896` en los temas claros). El celeste H&A queda para el logo, la línea de la barra y los detalles: blanco sobre él no se lee.
4. **Con archivos cargados y sin correr, cerrar la pestaña avisa** (`js/ui/sinCorrer.js`). El texto lo pone el navegador.
5. **Un error se queda hasta que lo cierran y dice qué hacer.** El texto técnico no llega a la pantalla ni a la consola: puede traer un dato (`js/utils/mensajeError.js`).
6. **Con un filtro puesto, arriba dice cuántos se ven de cuántos,** con «Quitar filtros».
7. **El logo sale de la app** (`assets/marca/`), sin pedirle nada a la web de H&A.
8. **La foto del mar, sólo en la bienvenida.** El guion celeste, uno por pantalla, arriba del título principal. Los aros, sólo en pantallas vacías y en la tapa de la Guía, nunca detrás de una tabla.
9. **El Excel que lee una persona lleva el logo y una línea con control, cliente y mes** (`js/exports/membrete.js`). El que lee un sistema, el que va a Finanzas y el que copia el formato de un reporte, no.
10. **Al lado del importe de Control de Netos va el neto de los últimos seis meses,** si se corrieron en ese navegador. Un mes sin dato deja el lugar vacío, no un cero.
11. **Las fechas se escriben 27/12/2026** (`fechaCorta` y `fechaYHora` de `js/utils/dates.js`) **y los importes de una tabla van enteros,** nunca «1,2 M».
12. **La fila que se abre se pinta al pasar el mouse, y no se mueve.** (11 y 12: sumadas por Guille el mismo día, con hya-brand.)
13. **El botón de avanzar va sin flecha** («Ver detalle»); el de volver la conserva («← Volver»), porque ayuda a encontrar la salida.
14. **Sin cartel para lo obvio:** si el cambio ya se ve en la pantalla, no sale un cartel de éxito. Queda para lo que no se ve, como una descarga o algo copiado. (13 y 14: Guille, 28/12/2026.)

**Lo que se resigna:** el que arma una tabla dinámica o una fórmula sobre esos Excel encuentra los encabezados dos filas más abajo. La historia del neto no se ve en el celular y sólo está en Control de Netos.

## D-217 — Una respuesta para el control entero

**Fecha:** 27/12/2026 · **Decidió:** Guille («en una nómina de 500 empleados puede ser eterno… tiene que poder ser por bloque la decisión»). Amplía D-139.

- **Alcanza a lo que queda por ver de ese control,** motivos, casos sueltos y avisos que no son de un legajo. Lo ya respondido no se toca. Antes de elegir, dice cuántas decisiones y cuántos legajos son.
- **Se guarda una decisión por ítem,** igual que si se hubieran respondido de a uno: el Excel, el conteo y el recuerdo entre corridas no cambian. Una nota a medio escribir en otro caso del control queda en ese caso.
- **Dar un control por bueno no cambia su color ni su conteo** (D-139).
- **No pide confirmación:** «Deshacer» lo vuelve atrás entero, mientras no se cierre el modo revisión.
- **El título corto es sólo de pantalla:** lo guardado y el Excel llevan el texto completo, así que lo respondido antes sigue valiendo.

## D-218 — En el Excel de Rendimiento vs Asiento, el FAL es una columna de "Resumen"

**Fecha:** 28/12/2026 · **Decidió:** Guille; cómo se muestra lo que falta, Claude. Amplía D-129.

- **Va antes del COSTO TOTAL,** como en el reporte de Meta4, y la hoja "FAL" se saca.
- **Por centro sólo lo trae el Rendimiento.** CONTA y CTRL quedan vacíos en cada centro y llevan importe en el TOTAL GENERAL. No se reparte (pedido de Guille) y no se pone 0,00, que diría que hay dato.
- **Por qué no se abre:** la Contabilidad Desglosada trae centro de costo sólo en las cuentas de gasto. El FAL va a la 1230013, que es patrimonial (lo confirmó Marval el 11/12/2026). En el archivo de 11-2026, ninguna cuenta que empieza con 1 o con 2 trae centro y todas las 5208 sí; en las filas del FAL de 12-2026 que se vieron, el centro viene vacío.
- **El COSTO TOTAL no cambia:** sigue siendo la suma de las cinco categorías, y abajo de la tabla lo dice.
- **Una corrida guardada antes** lleva el total del FAL y no el de cada centro: abajo pide volver a correr.
- **La Planilla en pantalla lleva el mismo bloque** (Guille, 28/12). Con un filtro puesto, CONTA y CTRL del FAL van vacíos en el TOTAL: son de toda la corrida y no de los centros elegidos.

## D-219 — El Detalle va por etapa: pre nómina, nómina y post nómina

**Fecha:** 28/12/2026 · **Decidió:** Guille las etapas y sus temas («tiene muchísima información y no sabés en qué enfocarte»); el lugar de los controles que no nombró, Claude.

- **Se ve una etapa por vez.** Arranca en la primera que tiene diferencias, y cada botón dice cuántas le quedan. La que no se corrió se nombra igual.
- **Adentro va por tema** (`js/controls/etapas.js`). Lo que cerró queda plegado al final de su etapa.
- **La etapa es el tema, no cuándo se puede correr:** «Novedades cargadas contra liquidadas» y «Dotación» son de pre nómina y necesitan el mes liquidado.
- **Un control cerrado ocupa un renglón** y dice cuántos avisos tiene. El texto de los avisos se lee al abrirlo: hasta ahora estaba siempre a la vista.
- **Los avisos y las notas van una sola vez** (D-214, punto 8). En los controles del paquete se repetían en «Chequeos y notas», que se saca. Queda «La cuenta de la dotación», que no estaba en otro lado.
- **Un archivo que no se pudo leer es un aviso y no una nota:** no puede quedar plegado.
- **Un control nuevo tiene que tener su tema:** lo frena `tests/etapas.test.js`.

**Lo que se resigna:** los avisos ya no se leen sin abrir el control. El Resumen de la corrida sigue por estado (D-135) y el Paso 1 y el estado mensual, con sus grupos (D-164).

## D-220 — La Variación de netos muestra la liquidación del legajo, hacia abajo

**Fecha:** 28/12/2026 · **Decidió:** Guille («si no veo la liquidación no sé de qué me estás hablando», «hacia abajo y no hacia el costado»); cómo se arma, Claude. Amplía D-132 y D-160.

- **El cálculo no cambia.** Se guarda, además, cada concepto de los dos meses en los legajos con algo para explicar. Los renglones suman el neto y el neto que se compara; lo que ningún concepto explique sale como «Sin identificar». Hasta 5 pesos es redondeo: el neto se redondea en cada paga.
- **Los aportes y Ganancias de lo no habitual** (los que se le devuelven al neto) van como un renglón que está en las dos partes con el signo cambiado, para que cada concepto siga dando lo que dice el recibo.
- **La frase explica lo que el control miró:** el neto que se compara; el neto entero si el mes anterior no hay otro; los haberes habituales si lo marcaron ellos. Los aportes se nombran juntos. Un descuento que en algún mes fue una devolución va sin «más» ni «menos».
- **En el Detalle reemplaza a la planilla,** no se suma. La solapa se llama «Legajos» y conserva el identificador `planilla`, para que sigan andando los enlaces y lo que cada uno dejó elegido.
- **El párrafo del control no cambia:** de su texto depende lo que ya se respondió en la revisión (D-139).

## D-221 — El Detalle del paquete junta los casos iguales, y cada uno elige cómo verlo

**Fecha:** 28/12/2026 · **Decidió:** Guille, después de probar dos versiones con 500 empleados inventados; cómo se arma, Claude. Amplía D-134, D-139 y D-220.

- **Tres vistas:** por categoría, cuadro resumen y todo junto. Descartado por Guille: una respuesta única para el control entero dentro del Detalle, y la lista sola sin filtros. La lista volvió con búsqueda, filtros y orden, como una opción más.
- **Dos niveles:** la vista de arranque es del cliente (`vistaResultados`, viaja en la configuración publicada) y cada analista la cambia en su navegador, porque la app no tiene usuarios. El límite del rojo es siempre el del cliente: el mismo resultado no puede verse de otro color según quién lo mire.
- **El rojo de una categoría es más del 5 % de los legajos evaluados** (Guille). El color del control no cambia: sigue con su límite de siempre (D-107).
- **El texto del control no se toca.** `js/controls/enCriollo.js` lo reconoce y lo dice corto; el original queda en «Cómo lo calculó el control». Cambiarlo haría perder lo ya respondido (D-139). Un texto marcado que ninguna regla reconoce frena los tests de ese control (`tests/helpers/legajosAlerta.js`); si llega igual a la pantalla, sale entero y se agrupa sin importes ni fechas.
- **Responder una categoría no pisa lo que se respondió de a uno.** Un motivo con respuestas distintas, dadas legajo por legajo, cuenta como decidido y se exporta con un renglón por respuesta.
- **El nombre** sale de los reportes de Axton. El paquete de Meta4 no lo trae y no se completa.

## D-222 — Una corrida se abre en «Controles»: una línea por control, y adentro sus casos para responder juntos

**Fecha:** 28/12/2026 · **Decidió:** Guille, entre cinco formas ya armadas; cómo se arma, Claude. Amplía D-139, D-219 y D-221.

- **Por qué:** con D-221 publicado, la pantalla seguía teniendo demasiado junto. Guille eligió la forma de DataOK como estándar: una línea por control, los que tienen casos arriba y los que dieron bien abajo. «Somos liquidadores, gente que desconfía por naturaleza»: lo que dio bien también se abre.
- **Las otras formas quedan** en «Resumen» y «Detalle», sin cambios. La respuesta es una sola: `js/controls/decisiones.js`. Ninguna solapa tiene la suya.
- **Qué hay que responder lo manda la cola del modo revisión,** no las filas. `tests/helpers/motivosCoinciden.js` comprueba, en todas las corridas que arman los tests de cada control, que el tablero muestre esas diferencias, ni una más ni una menos.
- **Se responde lo que se ve:** al filtrar, lo que sale de la lista deja de estar elegido. Si se respondió todo lo filtrado, vuelve la lista entera.
- **Los totales** salen sólo si el control guardó a todos los que miró. Uno de una parte se lee igual que el entero.
- **Lo que dio bien se ve de a uno sólo si el control lo guarda** (lo completa D-223). Los que un control mira y dan bien van en `miradas`, aparte de `filas`, para que su planilla y su CSV no cambien.
- **Dos respuestas a la vista,** «Está bien» y «Lo corrijo». «Preguntar al cliente» y «Para después» siguen en el modo revisión, y acá se muestran si alguien las usó. Lo dejado para después cuenta como sin resolver.
- **La ejecución rápida** no tiene esta solapa: no se guarda, así que no hay dónde dejar una respuesta.

## D-223 — Todo control del paquete guarda a quién miró y dio bien, con su cuenta

**Fecha:** 28/12/2026 · **Pidió:** Guille («necesitamos estar seguros de que lo que me estás mostrando está OK»); cómo se arma, Claude. Completa D-222.

- **Qué guarda:** `miradas`, una por legajo que no se marcó ni tiene un aviso. Lleva las columnas del control si las tiene, `dice` (qué se le miró, en una frase) y `cuenta` (lo que se comparó, un renglón por cosa, con los títulos en `columnasMiradas`). No se recalcula nada para la pantalla: es lo que el control ya tenía al decidir.
- **Va aparte de `filas`** porque de ahí salen la planilla, el CSV, el semáforo y las claves de lo respondido: nada de eso cambia.
- **Nadie puede quedar sin decir.** `tests/helpers/motivosCoinciden.js` comprueba, en todas las corridas que arman los tests, que los que dieron bien estén todos en la lista y que ninguno esté a la vez para resolver. Un control nuevo que mire a alguien y no lo guarde, falla ahí.
- **Dar bien no es lo mismo que no haberse podido comparar:** el que sólo tiene un aviso, o le faltó un dato, se cuenta aparte.

## D-224 — En Axton, un control corre con el dato que haya y dice qué no pudo mirar

**Fecha:** 28/12/2026 · **Pidió:** Guille («me dice esto sobre el zip que bajé, revisalo»); cómo se resuelve, Claude. Completa D-178.

- **Por qué:** con Geopagos 12/2026 la pantalla decía «21 no se pueden con estos reportes». Once no dependían de los archivos y otros dos sí se podían correr con lo que ya estaba subido.
- **Datos bancarios:** si el Tabulado del mes no trae banco ni CBU, la cuenta sale del Listado de Acreditación de ese período. Acreditación bancaria no usa esas cuentas: compararía el listado contra sí mismo.
- **Cambio de cuenta:** es nueva la que no estaba en la última vez que cobró. Un legajo sin ningún cobro anterior no se marca.
- **Aportes con tope sin el Reporte de Legajos:** a todos se les pone el tope del SAC del semestre entero. Puede no ver un tope de más en quien entró o salió en el semestre, y lo dice. No se deduce quién es pasante.
- **Vacaciones:** si el 2250 del cliente se llama «plus», no corre. El número es el mismo en todos los clientes y el concepto no.
- **Dos grupos en la pantalla:** lo que se arregla con otro archivo va aparte de lo que la app todavía no lee (`TODAVIA_NO_AXTON`). Un control nuevo que no se pueda correr tiene que caer en uno de los dos.

## D-225 — En Axton, lo cargado se compara contra el mismo concepto del recibo

**Fecha:** 28/12/2026 · **Pidió:** Guille («aprendé a leerlos entonces»); cómo se compara, Claude. Completa D-178 y D-224.

- **Por qué es otra cuenta que en Meta4:** en Meta4 la novedad y lo que se paga son conceptos distintos, unidos por una fórmula que viene en el paquete. En Axton llevan el mismo número. Se compara directo y se ve también el valor, no sólo si se liquidó.
- **Coincide si lo cargado está en un recibo o en la suma del mes,** en cantidad o en importe. Así pasa el que cobra por quincena.
- **Un concepto que no coincide en ningún legajo, con tres o más,** no son tantos errores: el sistema lo calcula con otros datos. Sale un aviso del concepto. Con uno o dos legajos no alcanza para decirlo y se marca cada uno.
- **Los conceptos 800 y tres cifras son virtuales:** no salen en el recibo. No se comparan y se nombran en las notas.
- **Si el Tabulado deja conceptos afuera** y no vino el Totales, lo que no está en el Tabulado queda sin comparar. No se marca como no liquidado.
- **El Reporte de Conceptos no tiene mes:** trae lo que está fijo el día que se baja. Se dice en las notas.
- **La cuenta de sueldos a pagar no se escribe en la configuración:** es la que recibe los haberes por el haber y las retenciones por el debe. La app la nombra en las notas para que se pueda desmentir.
- **Ausentismo y Ausencias de la planilla siguen esperando** el Reporte de Licencias: no hay ninguno para mirar y no se adivina qué trae. Aumento sin retroactivo tampoco corre: ningún reporte leído dice el valor anterior ni desde cuándo cambió.
- **La planilla de novedades de cada cliente** es otra cosa: cada una tiene su forma y no entra sola. Falta decidir cómo se le enseña una nueva a la app.

## D-226 — Un total incompleto y una variación lo dicen en su propio rótulo

**Fecha:** 29/12/2026 · **De dónde sale:** dos reglas de la guía de marca (hya-brand 0.9.12, §10.6). Empezó en Acreditación bancaria y Variación de netos; el mismo día Guille aprobó llevarlo a los demás controles.

- **Un total que salió sin alguno de los archivos lo dice en el rótulo,** no en la tarjeta de al lado: el número se copia solo y el aviso queda atrás. El texto viaja en el resultado (`totalSin`) y lo usan la tarjeta y «Controles».
- **Toda variación nombra el mes con que se compara** (`contraMesAnterior`). Si una corrida no guardó cuál fue, dice «el mes anterior»: no se deduce.
- **En Ganancias contra los meses anteriores dice «el último mes con dato»:** cada renglón se compara con el suyo, y nombrar un mes en el título sería falso para los otros.
- **Lo que se descarga de Variación entre quincenas (POP) no cambia:** es un formato fijo que recibe el cliente.
- **Una hoja de un Excel que no se leyó no cambia el rótulo:** puede ser un resumen y no acreditaciones. Sigue como aviso.

## D-227 — En Axton, lo retenido con Ganancias forzada es lo del recibo

**Fecha:** 29/12/2026 · **Pidió:** Guille; cómo se compara, Claude. Completa D-188 y corrige D-178.

- **Qué es el 609996:** la retención de Ganancias cargada a mano, que se liquida en lugar de la que calcula Axton (609995). Se llama igual en los cuatro grupos de archivos de 2026 donde aparece.
- **Por qué manda el recibo:** el Control de Ganancias sigue mostrando lo que Axton calculó. Con Piano se comprobó que lo que diciembre cuenta como ya retenido es lo forzado en noviembre, al centavo, en los 20 legajos del archivo.
- **En el mes controlado se marca la diferencia** entre lo forzado y lo calculado, y no se la llama error: forzar suele ser a propósito.
- **Cada recibo forzado va con el formulario de su liquidación.** Si no se encuentra, no se toca ningún formulario y se avisa: no puede tapar una diferencia de la otra liquidación.
- **Sin 609996 sigue mandando el formulario,** aunque el recibo diga otra cosa: puede ser un archivo bajado antes del último recálculo, y eso ya se avisa.

## D-228 — En «Controles», el orden es el momento de la nómina y no el color

**Fecha:** 29/12/2026 · **Pidió:** Guille, probando con Piano 11/2026; el orden dentro de cada etapa, Claude. Completa D-222.

- **Por qué:** los rojos iban primero, así que uno de post nómina quedaba arriba de uno de pre nómina. El equipo trabaja en el orden del mes.
- **Una sola lista por grupo,** sin subtítulos por etapa: «Para resolver» sigue mostrando todos juntos. Dentro de una etapa, los rojos van antes que los amarillos.
- **La barrita de cada filtro cuenta los que dieron bien,** el mismo número que «Dieron bien». Uno resuelto a mano no suma: ése está en «Ya resueltos». El que sólo genera un reporte no cuenta para el total de la barra, porque no da ni bien ni mal.
- **El «Resumen» no cambia:** ahí lo que pide algo sigue primero.

## D-229 — En los paquetes, lo ya cargado va al costado y el medio es para lo que falta

**Fecha:** 29/12/2026 · **Pidió:** Guille; los detalles, Claude. Completa D-137 y D-215.

- **Columna a la derecha y no plegado:** Guille eligió ver lo cargado sin que ocupe el camino. El tope de aportes de Axton está en el medio mientras falta y pasa al costado cuando se guarda.
- **Los parámetros llevan casilla y no interruptor.** Es una excepción pedida por Guille a la regla de D-214 (un solo control para sí o no): son más de veinte y tienen que entrar de un vistazo. Se guarda sólo lo distinto de lo habitual, así que destildar uno lo devuelve a la norma. El nivel empresa aparece si la base tiene más de una.
- **En la pantalla quedan los nombres y lo que falta; la explicación va atrás del «?»** (Guille, 29/12/2026: «mucho menos texto» y «mucho más profesional»). Al lado del nombre de un control sólo puede ir qué archivo o dato falta, o que una parte no aplica. Qué mira, qué no puede mirar con esos datos y la guía salen al pasar el mouse.
- **El valor y el motivo de un parámetro se abren encima de la página,** no debajo de la casilla: así ningún renglón cambia de alto y las casillas quedan alineadas. Guardados, se ve sólo el valor.
- **Los parámetros van por categoría y a todo el ancho** (`CATEGORIAS_DE_PARAMETROS`), debajo de los controles: dos columnas, tres en un monitor grande. Uno nuevo sin categoría no se vería: lo frena `tests/controlConfigRegistry.test.js`.
- **Un recuadro por tema, con los renglones en las mismas columnas** (marca, texto y acción), según hya-brand §10. Los botones siguen con la forma de toda la app y no en píldora: cambiarlos es para todas las pantallas juntas.
- **«No aplica» se demuestra con lo liquidado, no con el nombre del cliente:** ningún mes del paquete tiene un aporte sindical con importe. Con uno solo, la falta de las tablas de convenio es un faltante y se dice. «Fuera de convenio» es la explicación probable, no un dato que traiga el paquete.
- **Cuál es el ZIP del mes anterior lo dice el ZIP,** por la fecha en que se bajó de ARCA: el último bajado al menos diez días antes que el más nuevo. Si no se puede saber, la pantalla lo dice.
- **Un cambio en el F.572 es un aviso.** Lo que declara un empleado cambia todos los meses y no es un error de la liquidación. Si la presentación anterior no está en los ZIP, se cuenta en las notas y no se inventa el cambio.
- **La corrida se guarda entera al final,** aunque los controles se vayan mostrando de a uno: media corrida guardada taparía la anterior. Si hay un resultado abierto cuando termina, la app no cambia de pantalla sola.
- **La barra cuenta controles terminados.** Adentro de un control no hay avance para mostrar.

## D-230 — Un caso de Variación de netos se decide con el resumen; la cuenta es para quien quiera ver más

**Fecha:** 29/12/2026 · **Pidió:** Guille, probando con Piano 11/2026; cómo se arma el resumen, Claude. Completa D-220 y D-222.

- **Por qué:** quien revisa quiere saber en un renglón por qué cobró distinto: le subieron el básico, tuvo un bono, cobró retroactivos. «Lo que se compara» y «lo que no» son palabras del control y no de quien liquida.
- **Fijos o habituales es exactamente lo que el control compara,** y no una clasificación nueva. Variables es lo que el control ya dejaba afuera por no habitual: por eso una hora extra que se cobra todos los meses queda en Fijos o habituales. Pasarla a Variables cambiaría a quién se marca.
- **El resumen nombra conceptos y no subtotales.** Más es que este mes suma más que el anterior; menos, al revés. Un descuento que creció va en menos, igual que en la cuenta. Los subtotales y los porcentajes quedan en la cuenta.
- **Los aportes no se nombran** (Guille, 29/12): siguen al sueldo. Se nombran sólo si cambiaron más que la cuarta parte de lo que cambiaron los haberes, porque ahí son la causa y callarlos dejaría un «cobró menos» sin explicar.
- **Ganancias va en su propio renglón,** con la del recibo entero: repartida entre las partes, un bono parecía bajar los Fijos.
- **Se nombran hasta tres conceptos por parte,** los que juntos explican casi todo. No se nombran dos que se anulan al centavo, como las vacaciones y su descuento, ni la parte que pesa menos del 1 % de la que más pesa. Todo sigue en la cuenta.
- **Los aportes y Ganancias de lo variable** se siguen pasando de una parte a la otra, como ya hacía el control. En la cuenta, los aportes van en un renglón por parte, y Ganancias se ve como está en el recibo.
- **Todos guardan su liquidación, también los que dieron bien.** Antes sólo los que variaban.
- **El nombre, el convenio, la categoría y el cargo** los baja `extraer_paquete.py` desde el 29/12/2026 (`empleados`, `convenios`, `categorias`, `hist_puestos`, `puestos`). Se muestra lo que valía en el mes controlado, y un código sin nombre no se muestra. Ningún control calcula con eso.

## D-231 — Poco texto en pantalla (regla provisoria, a validar)

**Fecha:** 29/12/2026 · **Pidió:** Guille, mirando las capturas de Variación de netos y del paquete de Meta4. **Provisoria:** la valida él cuando la use.

- **Por qué:** mucho texto en la pantalla cansa a quien revisa, y lo que importa se pierde.
- **La regla:** se muestran conceptos e importes, no frases. La explicación va detrás del «?», al lado del nombre del control, y se abre al pasar el mouse. El texto que queda es corto y profesional.
- **Lo que no se esconde:** un dato que falta, un error y lo que la persona tiene que hacer.
- **Dónde está aplicada:** en «Controles», el encabezado de todos los controles y los casos de Variación de netos. Los textos de los casos de los demás controles esperan que Guille valide la regla.

## D-232 — Lo que sube y lo que baja se distinguen con celeste y ocre, no con verde y rojo

**Fecha:** 29/12/2026 · **Pidió y eligió:** Guille, con las dos versiones a la vista. Vale para Variación de netos.

- **Por qué no verde y rojo:** en la app el verde es «dio bien» y el rojo «hay que mirarlo». Un bono nuevo en verde se leería como aprobado, y es justo lo que hay que controlar.
- **Dónde va:** en los conceptos del resumen, en la columna Diferencia de la cuenta y en la variación del neto. El signo queda siempre, para que no dependa del color.
- **De dónde salen:** `--sube` y `--baja` en `css/tokens.css`.

## D-233 — Un aviso dice cuál es y qué hacer, en un solo lugar de cada pantalla

**Fecha:** 30/12/2026 · **Pidió:** Guille, con Piano 11/2026: «en ningún lado dice cuál es el aviso». Eligió el formato con una pantalla de muestra. Lleva D-231 a las demás pantallas.

- **El aviso tiene partes y no es una frase:** título, tabla si hace falta, qué hacer y, si el texto se acortó, el detalle completo. Lo arma el control (`detalleFuera`) y lo dibuja `js/ui/avisosDelControl.js`, igual en «Controles» y en «Detalle». Un control que todavía no lo arma muestra el título corto y su texto completo.
- **Las hojas de la planilla que no se leen siguen avisando todos los meses** (Guille, 29/12), con el nombre de cada una. No se agregaron a la lista de hojas de detalle de Piano: el control sigue en amarillo hasta que alguien responda.
- **Una línea por control,** la misma en «Controles», «Resumen» y «Detalle» (`lineaDelControl`). Lo que explica va en el «?».
- **Un filtro puesto se nota por «Viendo N de M · Quitar filtros»,** y no con una frase aparte.
- **La solapa «Resumen» de adentro de cada control del paquete se sacó:** repetía la tarjeta y las filas. Queda en Dotación.
- **No cambia ningún cálculo, color ni conteo.**

## D-234 — Un control sin nada para comparar en el mes no es un caso para resolver

**Fecha:** 30/12/2026 · **Decidió:** Guille («Es buena tu observación, hacelo»; «Aplícalo a todas las pantallas»).

- **Grupo propio, «Sin movimientos en el mes».** No lleva color, no deja un caso para responder y no cuenta como aprobado ni como sin controlar. Cambia lo que pedía D-107 sólo para estos casos: antes salían en amarillo.
- **Lo declara el control** (`sinMovimientos` en su resultado) y sólo si lo comprobó: Aportes sobre SAC, SAC, Ausentismo, Sobregiros, Vacaciones, Aumento sin retroactivo, SIRADIG, Cargas de familia y las dos planillas del cliente. `sinMovimientosDe` (`js/controls/semaforo.js`) lo frena si corrió sin una tabla o si quedó algo sin leer.
- **No entran:** nadie cobró SAC en junio o diciembre, el neto en cero para todos, el asiento sin la cuenta de sueldos a pagar, la desglosada vacía ni Parámetros con vigencia. Ahí el cero es para mirar.

## D-235 — Los resultados son una sola pantalla: primero si se puede liberar, después la lista

**Fecha:** 30/12/2026 · **Pidió:** Guille («es mucha info en una misma pantalla y la info repetida entre las 3 pestañas me hace ruido»). **Eligió** una sola pantalla entre tres opciones; se había recomendado dejar dos solapas.

- **Cada dato, una sola vez.** Se fueron «Resumen» y «Detalle»: lo de la corrida va arriba (`js/ui/veredicto.js`) y lo de un control va adentro de ese control, con sus gráficos plegados en «Planilla completa» (`js/ui/analisisDelControl.js`).
- **La franja azul oscura se queda** (Guille: «gráficamente era simple de entender, hay que mantenerla») y ahora cada cuadro es un control: dice cuánto falta y se entra tocándolo. Los cuadros van en el orden de la lista y no cambian de lugar al responder.
- **Responder no es corregir.** «Lo corrijo» es una tarea en el sistema: queda en amarillo y la corrida dice «No liberar todavía» hasta que se corrige y se vuelve a ejecutar. Con todo en «Está bien» manda quien liquida y la pantalla dice «Listo para liberar», aunque el control haya salido en rojo. El color que guarda la corrida, el del inicio y el del estado mensual siguen siendo los del control.
- **La cuenta dice «respondidos» y no «resueltos»,** porque incluye lo que falta corregir.
- **Aceptar un aviso va plegado debajo de la tabla:** el mismo legajo se veía dos veces, como aviso y como caso. Se abre solo cuando el control no tiene otra cosa para resolver.
- **Se dejó de mostrar:** la escala contra el umbral, las tarjetas por control con su mini gráfico, la barrita de cada filtro (D-228) y el corte por empresa que juntaba todos los controles; el de cada control sigue en el suyo.
- **Conocido:** el cuadro no dice qué control es; se lee al pasar el mouse o al tocarlo. Con 27 controles los nombres no entran.

## D-236 — Una planilla estándar de novedades: la arma Claude, la comprueba la app

**Fecha:** 30/12/2026 · **Pidió:** Guille («¿no se pueden leer todas las pestañas?», «pasar estos archivos por Claude en mi máquina y de ahí armar una planilla estándar de novedades»). Aprobó el ejemplo de Piano 11/2026 («me sirve, avancemos con esa»).

- **Por qué.** El formato de cada cliente sabe leer las hojas que alguien configuró. En Piano, el sueldo nuevo y el retroactivo están en otra hoja: la app no los miraba y no lo decía. Leer una planilla libre pide criterio, y la app no usa IA.
- **Quién hace qué.** Claude, en la máquina de Guille, pasa la planilla del cliente a un formato fijo, con la hoja y la celda de donde salió cada dato. La app lee ese formato y no le cree: si se sube al lado la planilla del cliente, comprueba que cada dato sea el de la celda que cita y que no quede ningún número de una persona sin pasar o sin explicar. Sin la del cliente compara igual, y avisa que no se comprobó.
- **Con las dos cargadas no se suma dos veces.** Las novedades salen de la estándar; la del cliente sirve para comprobar y para el pedido en texto libre. El formato del cliente queda para cuando se sube sola.
- **Una sola planilla para los dos sistemas,** con el concepto y el valor de cada uno en su columna. Se descartó una por sistema: el dato del cliente es el mismo y serían dos para mantener iguales.
- **Sueldos y retroactivos entran al control.** El sueldo se compara contra el vigente en Meta4 ese día; el retroactivo, que Meta4 calcula solo, contra lo liquidado con esa imputación. La diferencia de hasta $1 es redondeo: Meta4 guarda el sueldo sin centavos. Se mira que el sueldo esté cargado, no que se haya liquidado.
- **Lo que va a la ficha** (un cambio de puesto) no se compara: sale como aviso, para mirarlo a mano.
- **Decir que un número es un total no alcanza** si está en la fila de una persona: hay que nombrar la celda. Es lo que evita que una columna mal entendida pase como explicada.
- **Descartado:** la pantalla para reconocer pestañas a mano. Le pasaba al analista, todos los meses, el trabajo que hace Claude una vez.
- **Conocido:** en el paquete de Axton la estándar todavía no se lee, y los importadores tampoco salen de ahí.

## D-237 — EE x CATEG cruza a todos los empleados del reporte, también a las bajas

**Fecha:** 30/12/2026 · **Pidió:** el equipo de Payroll, por Marval 12/2026 («debe cruzar a todos, las bajas también»). Lo aprobó Guille.

- **Por qué.** El control suponía que el reporte de Categorías traía toda la nómina y sacaba a las bajas de los dos lados. El reporte trae a los liquidados del mes: con 532 personas y 7 bajas, el control mostraba 525 y parecía que faltaba gente. Además, a una baja no se le comparaba el puesto ni el centro de costo.
- **Verificado con los archivos reales de 04 y 05/2026:** las 12 y las 10 bajas del reporte están todas en el Tabulado. Los totales pasan de 515 a 527 y de 523 a 533, iguales de los dos lados, sin ninguna diferencia nueva.
- **Una baja que no está en el Tabulado es un caso,** con su fecha: puede faltar la liquidación final o esa paga en el archivo que se bajó.
- **El reingreso** (el mismo legajo de baja y activo) cuenta una vez y vale la fila activa.
- **FEC_PAGO no se usa.** El reporte trae la fecha de la última paga de cada uno, que puede no ser la mensual: el cruce es por legajo.
- **Una corrida guardada antes** sigue mostrando sus números de entonces y dice que las bajas no se contaron.

## D-238 — Un caso muestra qué dio el mismo legajo en los otros controles, sin salir de él

**Fecha:** 30/12/2026 · **Pidió:** Guille, con una variación de netos que venía de Ganancias: para ver qué había declarado el empleado tenía que volver, buscar el control en la lista y buscar otra vez el legajo.

- **Se abre ahí mismo.** Al pie del caso van los demás controles de la corrida donde está el legajo, por tema y con su estado. Se abre uno por vez. Ir al control es optativo, y arriba queda cómo volver al caso.
- **Van todos, también los que dieron bien:** para entender un caso, lo que sirve casi siempre es un número que está bien.
- **El legajo se busca con la clave del cliente** (D-038). Si los dos controles dicen la empresa, tiene que ser la misma; si uno no la dice, se muestran los dos.
- **SIRADIG guarda lo declarado de cada uno** (`declarado` en su resultado). Guardaba sólo las diferencias, y del que coincidía no se podía leer nada.
- **Sin el ZIP del F.572 lo dice en el caso:** esa declaración no viene en el paquete.
- **Varios renglones del mismo legajo van en una tabla,** con el legajo en el título y la causa una vez si es la misma (30/12, Guille: «no dice de quién es ni tiene lógica»). Qué columnas lleva está en `junto` de `VER`; si no, las de la lista del control. El detalle del cálculo queda en el control.
- **El buscador mira el nombre y el tema,** porque ningún control dice «IG» en su nombre. Al escribir busca en todas las etapas.

## D-239 — Saldo de vacaciones de COTY: el detalle de los días gozados no es un legajo repetido

**Fecha:** 30/12/2026 · **Pidió:** Guille, por COTY 12/2026: el control frenaba con «el legajo aparece 2 veces».

- **Por qué.** Cuando alguien goza días, el reporte de Vacaciones de Axton agrega debajo de su fila una más por cada goce, con las fechas y los días. Diciembre fue el primer mes con goces desde que el reporte sale de Axton: 10 legajos.
- **Qué se hace.** Los datos salen de la fila del legajo y el detalle no se suma, porque «Gozados» ya lo incluye. Dos filas con días que corresponden siguen frenando, y también un detalle sin su legajo o con otro Ingreso o Egreso.
- **Gozados de otro mes.** «Gozados» puede traer días de más de un mes. Si no coincide con el detalle del mes, sale igual y se avisa.
- **El saldo no descuenta los días gozados.** Lo decidió Guille el 30/12/2026: se informan la cantidad y el importe del 800172 tal cual (D-099), que en 12/2026 son los del año completo también para quien gozó días. El asiento lleva otro número, el 898850, que es el 800172 menos los días gozados (2250). Está en revisión si se arma como en enero, con Meta4.

## D-240 — Un legajo con error no frena el reporte, y una corrida sin controlar no lleva tilde verde

**Fecha:** 30/12/2026 · **Pidió:** Guille: «no cruzó nada con el error anterior en vez de al menos cruzar el resto de empleados y encima traer 0 errores».

- **Error de un legajo.** Repetido en Vacaciones, detalle de goces sin su fila, Ingreso o Egreso distinto entre sus filas, o fecha ilegible. Sale con «Error: … Completar a mano.» en Observaciones y sin los datos de Vacaciones; con una fecha ilegible, sólo sin esa fecha. No se elige una de las dos filas. La provisión y el saldo quedan, porque vienen de Liquidaciones.
- **Error del archivo.** No cierra con el TOTAL GENERAL, no tiene período, le falta una columna o trae un número ilegible. Sigue sin generar nada: ahí no se sabe qué falta.
- **Que se vea.** Con un legajo con error, el control queda en amarillo (`semaforoFloor`) y lo dice en la corrida, en la lista de resultados y en su resumen.
- **La corrida.** Si algún control quedó sin controlar, la barra va con ▲. Si quedaron todos, dice «No se pudo controlar nada». La tarjeta muestra el motivo en lugar de «Sin comparar». Es de la pantalla, así que vale para todo control que quede «sin controlar». Un reporte que no se pudo generar y no se declara así sigue con ✓.

## D-241 — Los cambios de puesto, categoría y convenio se controlan contra la ficha

**Fecha:** 30/12/2026 · **Pidió:** Guille, por el aviso «Cambios que no se pagan y la app no compara»: propuso comparar contra la ficha del mes anterior.

- **Dos cruces, porque uno solo no alcanza.** En la primera versión de Piano 11/2026 los cuatro puestos pedidos seguían como en octubre: contra el mes anterior no cambió nada y no hay nada que avisar. Lo que falta cargar se ve sólo contra lo que pidió el cliente; lo que cambió sin que nadie lo pidiera, contra lo de antes.
- **Contra lo que pidió el cliente,** en la planilla de novedades. Se compara el nombre, sin mirar mayúsculas ni acentos, contra lo que rige el último día del mes. La fecha desde la que rige se informa y no se marca: en Piano los cargaron desde el mes anterior, igual que el retroactivo del aumento.
- **Contra lo de antes,** en Dotación, sin alerta: un cambio de puesto es normal. En Meta4 sale de las historias del paquete y no hace falta subir el del mes anterior. En Axton no hay historia: va el Tabulado de un mes contra el del otro.
- **Lo que nadie pidió se marca sólo si la planilla informa ese dato** y el cambio rige desde este mes.
- **Si el paquete no trae qué tenía antes,** dice sólo lo de ahora. Pasa con lo que rige desde el primer día del mes anterior: la extracción corta ahí.
- **Área y centro de costo quedan sin comparar** y lo dice: el paquete no los trae.

## D-242 — Saldo de vacaciones de COTY: la 3553_Vacaciones lleva el 898850 de quien gozó días

**Fecha:** 30/12/2026 · **Pidió:** Guille, por quien arma el reporte en COTY.

- **Qué lleva.** Sólo los legajos con días gozados en el mes: el importe del 898850, la provisión de los días que les quedan. Los demás van en 0, y las bajas también, como estaba.
- **De dónde sale.** El 898850 no viene en Liquidaciones. Se calcula como 800172 menos 2250, que en 12/2026 da igual al 898850 de los Totales de Concepto en todos los legajos.
- **Cambia frente a Meta4.** En los meses de 2026 liquidados en Meta4, esa columna llevaba el importe de los días gozados. Se planteó y se eligió el 898850.
- **El saldo y la provisión no cambian:** 800172 tal cual (D-239).
- **Lo que no se completa solo.** Si hay días gozados en el mes y no vino el 2250, corta. Si lo gozado supera a la provisión, el 800172 no traía los días antes de descontarlos: la columna sale vacía y el legajo, con error. Puede pasar en enero, cuando se gozan días del año anterior.

## D-243 — La planilla estándar controla los datos escritos como texto y dice de qué archivo sale cada uno

**Fecha:** 30/12/2026 · **Pidió:** Guille, después de revisar las novedades de 11/2026 de 22 clientes («dale arrancá», por los tres primeros huecos).

- **Por qué.** La comprobación miraba sólo celdas con números. Axton pide cantidad e importe juntos («1$500») y varios clientes escriben SI, X o una frase: nada de eso se marcaba si faltaba. Además, 14 de los 22 mandan varios archivos con pestañas del mismo nombre, y no se sabía contra cuál comprobar.
- **Qué cuenta como dato.** Una marca (SI, X) o un texto con un número adentro, también en letras. Una fecha, un título o un total, no. En la fila de una persona y en una columna de novedades, cualquier texto que no sea «NO», «N/A» o un guion: «quitar» también es un pedido.
- **De una frase no se da nada por seguro.** Que el número esté en «agregar 1 día, total 25» no dice cuál de los dos vale: se comprueba y va a un aviso con el texto al lado. Lo mismo «1.500», que puede ser mil quinientos o uno y medio, y «2$500». «1$500» y «16 hs» pasan directo. Con el signo suelto («-$500») o en otra moneda también se pregunta: un descuento no puede pasar como pago.
- **«Archivo de origen» es opcional al leer,** así una estándar anterior sigue sirviendo. Con la misma hoja en dos archivos, si falta se avisa.
- **La versión reemplazada se declara, no se deduce.** Una V2 puede reemplazar a la V1 entera, sumarse, o corregir sólo lo que repite. Es el caso de Finadiet 11/2026: la V2 trae 41 novedades y la V1, 749, con una sola en las dos. Descartar la V1 entera perdería 748; se declara sólo la celda corregida. Va en «Control de origen» con el archivo y el motivo, sin hoja ni columna, y siempre sale como aviso: lo decidió Claude y lo confirma una persona.
- **Conocido:** una frase sin números en una columna de comentarios no se ve. Los pedidos por mail, PDF o Word siguen afuera, y el paquete de Axton todavía no lee la estándar.

## D-244 — Ganancias contra los meses anteriores: el caso es el empleado, no el renglón

**Fecha:** 30/12/2026 · **Pidió:** Guille: «no me muestres 63 problemas, tenés que agrupar por empleado o darme la opción de agrupar por empleado o por categoría de problema» y «tenés que darme toda la info para poder decidir».

- **Una fila por legajo.** Un solo hecho (un bono, una segunda liquidación) mueve cinco o seis renglones a la vez, y cada uno era un caso. Con Piano 11/2026 pasa de 63 a 16, la misma cantidad de legajos que ya contaba el semáforo. A quién se marca no cambia.
- **Una respuesta por legajo,** que se guarda en cada renglón: así siguen valiendo las respuestas que ya estaban, y lo que se responde en la lista y en la planilla es lo mismo. Si quedaron algunos sin responder, la fila lo dice.
- **El problema del grupo es la causa más concreta** que propone el control: primero un concepto, el F.572 o las cargas de familia, y al final la cantidad de liquidaciones. Una segunda liquidación con impuesto en cero no explica nada, y tapaba a la que sí. Las demás causas se leen adentro.
- **El control guarda `detalle` de los legajos marcados** (`gananciasVariaciones.js`): renglones, liquidaciones de los dos meses y conceptos del bruto. Se guarda porque el paquete no queda en la corrida. Una corrida anterior no lo trae y la pantalla pide volver a ejecutarla.
- **Verificado con el paquete real:** en los 16 legajos, las liquidaciones suman lo mismo que los renglones de bruto y de impuesto retenido, y los conceptos explican la diferencia del bruto.
- **«Por legajo» en la planilla es una vista** (`VISTAS` de `formaDeVer.js`) y vale para todos los controles del paquete. El selector «Se responde» se quitó de la planilla y de Clientes; a quien tenía «legajo por legajo» le abre esa vista.
- **Los demás controles siguen con un caso por renglón.** En Novedades, por ejemplo, cada concepto se corrige aparte. Llevarlo a otro control es sumar `porLegajo` en `VER`, y lo decide Guille.

## D-245 — Un parámetro sin valor que nadie usó es un aviso y no cuenta

**Fecha:** 30/12/2026 · **Pidió:** Guille: «donde afecta esto no dice, ni a que legajos ni qué es lo que hace como para avisarlo». El criterio lo eligió por tarjeta.

- **Parámetros con vigencia dice qué concepto usa cada parámetro, para qué y a qué legajos les cambia la cuenta** (`js/controls/impactoParametro.js`). Sale de las fórmulas vigentes y de lo liquidado en esas fechas, sin ninguna lista de conceptos.
- **Si a nadie le cambió la cuenta, es un aviso.** Es el mismo criterio de las fechas en las que no se pagó nada (04/12). Con Piano 11/2026, el tope del seguro de retiro y el tipo de cambio pasan de «para resolver» a «Avisos». Dos valores para las mismas fechas se marca siempre.
- **«A nadie» se dice sólo si la fórmula se entiende entera:** tope (`limmax`), división o multiplicación por un importe que se puede seguir hasta un concepto guardado. Si no, sigue contando y dice «Hasta N legajos» o «No se sabe». Lo mismo si hubo importes ilegibles o si el paquete no trae las fórmulas.
- **Auditado aparte,** rehaciendo la cuenta desde los archivos en tres casos reales. Los contraejemplos de fórmulas que encontró están en `tests/impactoParametro.test.js`.
- **Cada parámetro se responde por separado.** Antes el control no decía a quién había marcado y salía una fila «Todos», que sumaba un caso de más. Lo respondido ahí hay que responderlo de nuevo.
- **Conocido:** el paquete trae sólo las fórmulas vigentes, no las anteriores. Una fórmula que busca un concepto por un número variable no se reconoce como lectura.

## D-246 — Ganancias contra los meses anteriores: la baja sale de la ficha

**Fecha:** 30/12/2026 · **Origen:** revisión de Piano 11/2026. Un empleado con baja en enero salía como «sin baja».

- **Por qué pasaba.** Cada liquidación guarda la fecha de baja que había al liquidar. Si la última se hizo antes de cargarla, queda vacía para siempre.
- **Manda la ficha** (`fases_alta`); sin ella, la de la liquidación. Con un reingreso vale el último ingreso: si no tiene baja, se nombra.
- **Con el paquete real cambia sólo ese aviso:** los demás controles y los legajos marcados dan igual.

## D-247 — La planilla estándar, probada con una muestra de cada cliente

**Fecha:** 31/12/2026 · **Pidió:** Guille («que vaya probando si funciona crear las novedades standard usando una muestra de lo que envía cada cliente [...] que vaya corrigiendo»). Se armaron 49 planillas de 24 clientes, de 10, 11 y 12/2026.

- **Un cliente que está sólo en Axton también se comprueba.** Con lo de Meta4 vacío y lo de Axton completo, la fila se compara contra la celda del cliente y un aviso dice que no se comparó contra lo cargado. Antes se descartaban todas. Sigue siendo una falta si lo de Meta4 dice `[FALTA]`, o si Control de origen manda esa columna a un concepto de Meta4.
- **Una falta da un aviso, no tres.** La fila sin concepto, legajo o fecha se comprueba igual contra su celda: así no sale además como dato sin pasar y columna sin explicar.
- **El código del concepto en la fila de los títulos no es un dato.** Varias planillas traen 1050 o 2519 como título.
- **Lo que se perdía sin aviso:** un número sin persona en una columna de novedades, la misma novedad dos veces, un legajo con dos nombres y una columna con #REF!. Son avisos para mirar, no errores. Un #N/A no se marca fuera de la fila de una persona: es una búsqueda que no encontró nada.
- **El pie que suma la columna no se marca, y calla sólo lo que suma.** Una fila con un nombre escrito nunca es un pie, aunque su número sea justo la suma: puede ser un alta sin legajo.
- **La celda de otro legajo se avisa.** Dos filas cruzadas daban «comprobado», porque sólo se miraba el número. No se avisa si el legajo está en otra parte de la misma fila (una tabla al costado, una nota).
- **Por debajo de 1 se compara con más decimales.** 22,5 % se daba por bueno contra 22 %.
- **Conocido:** lo que viene en PDF o en una imagen sigue afuera. Contra lo cargado en Axton no se compara todavía.
