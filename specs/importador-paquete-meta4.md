# Importador conjunto del paquete Meta4 y controles 01 a 07 en la app

**Estado:** construido y mergeado el 2026-12-04 (PR 225) con las decisiones de §10: 01 (versión de los scripts), 05, 06 y 07 en `js/controls/meta4Paquete.js`, la pantalla `#/paquete-meta4/:clientId` (menú ⋯ del cliente Meta4 → 📦 Paquete Meta4) y `tests/meta4PaqueteControl.test.js`. Después se sumó el 04 (sobregiros) junto con los de la fase 6A del anexo. Falta la verificación de un caso real contra el script (§9) y los controles 02 y 03 (el 02 espera las correcciones del script que pidió Guille el 04/12). Los controles 08 a 22 están en `specs/importador-paquete-meta4-anexo-controles.md`.
de la pantalla (§3) antes de construir, como pide la skill `nuevo-control`. Todo lo que dice este
documento sobre qué lee cada control sale de **leer** `correr_controles.py` y `extraer_paquete.py`; no se
corrió nada de esto contra un paquete real, así que la tabla de §2 es una lectura, no una prueba.

**Qué es:** una pantalla nueva donde el analista suelta de una vez el paquete que deja el portero de
extracciones (una carpeta con un CSV por tabla de Meta4) y la app hace tres cosas: reconoce qué trae, dice
qué controles puede correr con eso y qué le falta a los que no, y corre los que puede. Los resultados salen
con las pantallas de siempre (Resumen, Planilla, Fichas) y el Excel de siempre.

**Qué no es:** la app no se conecta a Meta4 ni corre SQL ni Python. La extracción sigue siendo un paso
aparte que deja archivos; la app solo lee archivos (restricción del proyecto). Tampoco reemplaza el
asistente de tres pasos: convive con él.

**Alcance de la primera versión:** controles 01 a 07 del script general (variación de netos, aportes del
mes, aportes sobre SAC, sobregiros, vacaciones, datos bancarios, dotación). El reconocimiento se diseña ya
para los 22, pero solo se construyen estos siete.

---

## 1. De dónde sale la lógica: lo que ya está probado

El script general de las pruebas de noviembre es
`Herramientas-Tecnicas/scripts/controles-adp/correr_controles.py` (Migraciones, PC de Guille). Corrió esa
noche en 10 clientes Meta4. Los SQL `01` a `07` de la carpeta del proyecto en su versión original nunca
se corrieron; las versiones corregidas corrieron en Piano y el script general las reemplazó.

El script tiene dos mitades, y eso es lo que hace posible llevarlo a la app:

1. **`bajar()`** consulta la base y deja CSV en una carpeta. Esta mitad **no** pasa a la app: es lo que hoy
   hace el portero con `extraer_paquete.py`.
2. **`Datos` + `c01_netos` … `c19_parametros`** leen esa carpeta de CSV y calculan. Esta mitad no toca la
   base. Es la que se reescribe en JS.

O sea: el paquete del portero y la carpeta que lee `Datos` son la misma idea. Hoy no son el mismo
contenido (§2), y cerrar esa distancia es el primer trabajo.

La salida del script es `resultado.json` (esquema v2, ver `ESQUEMA-resultado.md`): por control, un estado,
una cantidad de legajos evaluados, y una lista de hallazgos con el legajo y un texto. Ese contrato se
parece mucho al `summary` de la app y se mapea en §6.

## 2. Lo que el paquete trae hoy contra lo que cada control lee

El paquete de hoy (`extraer_paquete.py`): un CSV por tabla, separado por `;`, más `resumen.json`. Ventana:
el mes pedido y el anterior. El acumulado largo trae una fila por legajo, pago, imputación y columna con
valor distinto de cero.

| Control | Lee | Le falta al paquete de hoy |
|---|---|---|
| **07 Dotación** | hist_empresas, fases_alta, acumulado (2 meses) | nada |
| **05 Vacaciones** | acumulado (2 meses), conceptos | nada |
| **03 Aportes sobre SAC** | acumulado, conceptos, val_sociedad | la sociedad de cada legajo (el acumulado del paquete no trae `ID_SOCIEDAD`; el tope es por sociedad). Solo tiene sentido en mes de SAC |
| **06 Datos bancarios** | datos_pago, formas_pago, acumulado (neto) | `formas_pago` (nombres de las formas de pago; el paquete tiene el código pero no el nombre, y el control exige CBU según si el nombre dice "transferencia") |
| **01 Variación de netos** (versión del script general) | acumulado, conceptos, totales, normas, fases_alta | `normas` (el bitmap que dice qué conceptos suman a "Haberes"); y **5 meses** de acumulado, no 2: el control mira los 3 meses anteriores al mes anterior para saber qué es "no habitual". Ojo: hay otra versión de 01 (D6) que solo necesita 2 meses |
| **02 Aportes del mes** | acumulado, conceptos, totales, normas, val_sociedad, hist_tp_empl, situación de revista, modalidad de contrato | `normas`, `hist_tp_empl`, `situa_revis`, `mod_contrat` y la sociedad de cada legajo |
| **04 Sobregiros** | acumulado (13 meses antes más el mes) | 12 meses más de acumulado, o el resumen mensual por concepto que ya arma el script (`iacum_conceptos_13m`) |

Otras dos cosas que el script usa y el paquete no tiene:

- **`rl_columnas`**: la lista de columnas que existen en el acumulado, incluso las que están todas en cero.
  El paquete solo trae valores distintos de cero, así que no puede distinguir "esta base no tiene la
  columna de ese concepto" de "la tiene y este mes está en cero". El script informa distinto cada caso
  (`no_corrio` o `na`). Hay que sumarla.
- **`empresas_de_la_base`**: para avisar si la base tiene más de una empresa. El `resumen.json` ya dice la
  empresa pedida, así que alcanza con eso mientras el portero siempre filtre.

Y al revés: el paquete trae tablas que 01 a 07 no usan (ausentismos, siradig, contab_desg, val_empresa,
val_contrato, empleados). Son para los controles que vienen después; no estorban.

**Conclusión de §2:** con el paquete de hoy solo corren 05 y 07 enteros, y 03 si se suma la sociedad al
acumulado. Para 01, 02, 04 y 06 el portero tiene que bajar más. Esto no es un problema de la app: es la
primera decisión (D1, §10).

## 3. La pantalla

Una entrada propia desde el inicio, `#/paquete-meta4`, no los tres pasos del asistente actual. El
asistente te hace elegir el control primero y después subir archivos; acá es al revés: se sube y recién
ahí se sabe qué corre. Reusa clientes, semáforo, resultados, fichas y exportación.

Flujo, lo que ve el analista:

1. **Soltar la carpeta del paquete** (o los archivos sueltos) en una sola zona. Si trae `resumen.json`, la
   app lee de ahí el cliente, el período y la empresa, y los muestra para que el analista los confirme.
   Si no lo trae, los pide.
2. **Reconocimiento.** Una lista de las tablas esperadas con tilde, falta o aviso ("`normas` no está", "el
   acumulado trae solo 2 meses y el control 01 necesita 5"). Si el `resumen.json` trae errores del portero
   ("una tabla no se pudo bajar") se muestran arriba y se ofrece seguir con lo que hay: nunca se corre en
   silencio con una tabla que faltó.
3. **Qué puedo correr.** Los siete controles con uno de tres estados: *listo*, *le falta X* (con el
   motivo en castellano y qué le pido al portero) o *no aplica a este cliente*. El analista tilda cuáles
   correr; vienen tildados los que están listos.
4. **Ejecutar** y ver los resultados con las pantallas estándar.

Además de los archivos del paquete, el analista puede sumar los archivos del período que ya maneja la app
(el Tabulado, por ejemplo); eso queda para la fase de los controles de entregables (§8), no para 01 a 07.

## 4. Cómo reconoce qué es cada archivo

- **Por nombre**, igual que las `siglas` de `fileTypes.js`: `acumulado_largo.csv`, `hist_empresas.csv`,
  etc. Es una semilla: si el nombre no coincide, la app avisa y deja usar el archivo igual, nunca bloquea
  (mismo criterio que D-036/D-055).
- **Por forma**, que es lo que no se puede saltear: cada tabla declara los encabezados que tiene que traer.
  Si falta una columna que un control necesita, la app corta con un mensaje que dice qué esperaba y qué
  encontró, no completa con ceros. (Regla del repo: un default silencioso es un bug.)
- **Una carpeta de otro cliente o de otro período no se mezcla:** si el `resumen.json` dice un cliente y
  el analista eligió otro, la app frena y pregunta.

El formato del paquete es CSV con `;`. La app hoy solo lee `.xlsx`/`.xls`, así que hace falta un lector de
CSV nuevo (propio, sin dependencias nuevas). Es una ficha nueva de `fileTypes.js` y un parser nuevo.

## 5. Cómo entran los controles al registro

- Un tipo de archivo nuevo, `meta4_paquete`, con flujo propio (una carpeta, no un archivo), declarado en
  `fileTypes.js` como pide el repo.
- Cada control declara qué necesita: tablas, meses hacia atrás y qué conceptos ancla. Con eso la pantalla
  arma el "qué puedo correr" sola, sin lógica aparte por control. Las dos listas (lo que declara el control
  y lo que el portero baja) se comparan en un test, para que no se desalineen sin que nadie lo vea.
- `scope: 'sistema'` con `sourceSystems: ['meta4']`: lo ve cualquier cliente Meta4. Estos controles
  nacieron probados en 10 clientes, no en uno, así que no entran como `scope: 'cliente'`.
- Los conceptos ancla (neto 9000, jubilación 6005, tope 606, etc.) son **semilla**, no identidad (D-035,
  D-039): primero lo que el analista confirmó para ese cliente en el Paso 2, después el catálogo, después
  la semilla. El script de hoy los tiene escritos como constantes y lee la columna de cada uno desde
  `conceptos`; eso se conserva. Las "particularidades por cliente" que hoy viven en un archivo del script
  pasan a ser configuración del cliente en el seed.
- **Lo que se aparta de la normativa es un parámetro del cliente, visible en pantalla y marcado en los
  resultados** (Guille, 2026-12-04). Si un cliente liquida distinto de lo que dice la norma (por ejemplo,
  topes de aportes que no se prorratean en el mes de ingreso o de baja), el control no lo cablea ni lo
  ignora: el admin lo prende por cliente desde la pantalla, viaja en el seed, y cada fila que el parámetro
  explica sale en resultados con la marca "específico del cliente", para que se vea que no es la regla
  general. Lo que es la norma o una opción que cualquier cliente puede tener (sumar la otra columna de
  TPA, la opción ANSSAL en obra social) va en el control para todos, sin parámetro. Aplica primero al 02.

## 6. Resultados

- Unidad: `legajo` en los siete (el script cuenta legajos evaluados). El denominador del semáforo es
  legajos evaluados, no filas del acumulado.
- El color sale de `semaforoTierOf`, nunca del estado crudo, como en el resto de la app.
- Los criterios del script quedan como constantes visibles y editables, no enterradas en el código: umbral
  de netos 20 %, meses para decidir qué es "habitual" 3 (y se sacan los anticipos), tolerancia de aportes
  1 peso. Los dos primeros son lectura del script que Guille aceptó por defecto, no una decisión suya.
- **Consolidar por legajo, siempre:** el acumulado largo trae una fila por pago e imputación. Se suma por
  legajo con `groupRowsByLegajo`/`sumColumn` y la clave `makeLegajoKey`, igual que en los demás controles.
  Una liquidación final pagada después de la baja tiene que seguir entrando (el bug que encontró el auditor
  en Carrier). `null` no es `0`: una columna sin dato no se cuenta como cero.
- El script deja **todo hallazgo como "a revisar"** y es una etapa aparte (orquestador + auditor) la que lo
  reclasifica en real, explicado o falsa alarma. La app no tiene esa etapa. Ver D3 en §10.

## 7. Privacidad y tamaño

- El paquete tiene legajos e importes reales. Se lee en memoria y no se guarda en IndexedDB: vive mientras
  la pestaña esté abierta, igual que la sesión de la última corrida (`runSession.js`). Lo que sí se
  guarda es el resultado de la corrida, como hoy, con el aviso de que lleva datos personales.
- **El tamaño es la incógnita.** El acumulado largo de 2 meses de un cliente chico es chico; el de 14
  meses de un cliente grande, no se sabe. Antes de decidir si hace falta leer en segundo plano
  (para que la pantalla no se cuelgue) hay que medirlo: el portero ya deja filas y segundos por tabla en
  `resumen.json`. Ver D4 en §10.

## 8. Orden de construcción

1. **Paquete completo (portero).** Sumar al paquete lo de §2: `normas`, `hist_tp_empl`, `situa_revis`,
   `mod_contrat`, `formas_pago`, la sociedad en el acumulado, `rl_columnas` y la ventana de meses. Es un
   cambio en Migraciones, no en el repo, y se prueba bajando Piano noviembre otra vez.
2. **Lector del paquete + reconocimiento + 07 y 05.** Son los dos que ya corren con el paquete de hoy y no
   dependen de nada más. Con eso se prueba toda la pantalla de punta a punta con un control simple.
3. **01 Variación de netos** (el que más rinde, pero necesita `normas` y 5 meses).
4. **03 y 02** (aportes: necesitan sociedad, tope y situación de revista).
5. **06 y 04** (formas de pago; 13 meses).
6. Después, fuera de este alcance: 08 a 19 y los de entregables (09 a 12, 15, 20 a 22), que además de
   las tablas necesitan archivos que la app ya sabe leer (Tabulado, acreditaciones, asiento).

## 9. Cómo se verifica

Cada control se verifica **un caso a la vez**, como pide el repo: se corre la versión de la app y el script
de Python sobre el **mismo paquete**, se toma **un** legajo, se pasan los datos crudos, se reproducen dos
o tres valores y se descompone la diferencia, si la hay. Recién con el OK de Guille se extrapola al resto
de la nómina. Acá el script de Python hace de referencia porque ya fue auditado y corrió en 10 clientes,
pero **una diferencia no se resuelve ajustando la app hasta que dé igual**: se confirma el criterio y
después se decide qué lado se corrige.

Los tests del repo usan paquetes **inventados** (legajos 1 y 2, nombres de la lista de Banfield, CSV
chicos). Un paquete real no entra al repo ni como fixture.

## 10. Decisiones abiertas para Guille

> **Supuestos provisorios (04/12/2026, Guille fuera de línea).** Mientras no conteste, la primera versión
> del código toma la recomendación de cada punto: D1 un solo paquete (la app igual mira qué meses trae y
> avisa si no le alcanzan); D2 el analista elige el cliente y la app avisa si el `resumen.json` dice otro;
> D3 todo hallazgo sale "a revisar"; D4 sin medir, la lectura va en la pantalla principal; D5 solo Meta4;
> D6 el 01 simple. Cada uno se cambia sin rehacer la pantalla.
>
> **Decidido el 04/12/2026 (Guille):** D1, el portero baja siempre 14 meses (`--meses 14`); D4, el cliente
> grande para medir es Finadiet (medido: ver D4); D6, el 01 es el de los scripts, con habitualidad (el
> código ya lo implementa). D2, D3 y D5 con la recomendación (Guille, mismo día; D5 sólo Meta4 por ahora,
> la meta es llevarlo a Axton después).

- **D1. ¿El paquete crece o hay dos paquetes?** *Decidido: un solo paquete de 14 meses.* Recomendaba **un solo paquete "Controles"** con todo lo de
  §2 y 14 meses de acumulado: el analista pide una vez y la app decide qué corre. La alternativa (un
  paquete liviano de 2 meses y otro pesado de 14) obliga al analista a saber cuál pedir. El costo del
  paquete único es el tiempo de bajada en una base lenta, que todavía no se midió con un cliente grande.
  Conviene medirlo antes de cerrar esto.
- **D2. ¿Cómo se llama el cliente?** *Decidido: la recomendación. En la app, el cliente tiene el campo
  "Clave en la extracción de Meta4" (modo admin, viaja en el seed) para los casos en que el paquete lo
  nombra distinto; si coincide, la pantalla no avisa.* El portero usa las claves de `m4.py` (`PIANO`, `TPA`…) y la app usa
  el código de cliente de su catálogo. Recomiendo que el `resumen.json` lleve el código de la app (hoy
  lleva la clave de `m4.py`) y que `#/admin` tenga el mapeo para los casos que difieren (TPA es la base
  TOYA, por ejemplo). Si no, el analista confirma el cliente a mano cada vez.
- **D3. ¿Quién clasifica los hallazgos?** *Decidido: todo "a revisar", con la sugerencia al lado.* Hoy los reclasifica una etapa con auditor. En la app propongo
  mostrar **todo como "a revisar"**, con la sugerencia del script al lado (explicado, probable falsa
  alarma) y que el analista pueda marcar cada uno. No propongo automatizar la clasificación: es lo que el
  script no sabe hacer solo.
- **D4. ¿Qué cliente grande se usa para medir tamaño y tiempo?** *Decidido: Finadiet. Medido el 04/12/2026 con 14 meses: el acumulado largo trae 1.215.437 filas y pesa 126 MB (la bajada tardó 141 s, casi toda en esa tabla). Resuelto sin segundo plano: el acumulado se lee por partes y se guarda ya sumado por legajo, pago e imputación, y las tablas que la app no usa no se leen. Con un archivo inventado de 140 MB la pantalla queda lista en unos 2,6 s y nunca pasa más de una décima de segundo sin redibujar.* Sin esa medición no se puede decidir si
  la lectura va en segundo plano.
- **D5. ¿La pantalla nueva es solo para Meta4?** *Decidido: por ahora sí; el objetivo es hacerlo después
  con Axton.* Propongo que sí: el paquete es de Meta4 y los Axton
  entran por Tabulado. Si más adelante se arma un paquete Axton, se reusa el reconocimiento y cambian las
  tablas.

- **D6. ¿Cuál es el 01?** *Decidido: el de los scripts (con habitualidad). El retroactivo queda adentro del
  neto del mes y en una columna aparte, y además se mide el neto habitual: el control marca si cualquiera
  de los dos supera el umbral, como `c01_netos`.* Hay dos definiciones y cada una pide un paquete distinto.
  *Simple* (SQL borrador de ADP, el que se está probando contra noviembre): compara el neto del legajo
  contra el mes anterior, con los retroactivos sumados al neto del mes y mostrados en una columna aparte
  (decisión de Guille registrada en el LEEME de esa carpeta). Alcanzan 2 meses y no hace falta `normas`.
  *Con habitualidad* (script general): saca del cálculo los retroactivos, los anticipos y los haberes que
  no cobró en alguno de los 3 meses previos, y mide sobre lo que queda. Pide 5 meses y `normas`. Las dos
  se contradicen en el retroactivo: una lo suma y la otra lo saca. Recomiendo arrancar con la simple, que
  el paquete de hoy ya alcanza, y dejar la de habitualidad como segunda capa de 01 si la simple da
  demasiadas falsas alarmas en los clientes. Es una decisión de criterio de Guille.

## 11. Lo que queda sin resolver

- Si los tres criterios que Guille aceptó por defecto esa noche ("no habitual" = faltó en alguno de los 3
  meses anteriores y se sacan los anticipos; parámetros controlados por sociedad con la 99 aparte; período
  de prueba sin fecha = 6 meses) quedan como están o los cambia: son lectura del script, no decisión de él.
  Solo el primero toca a 01; los otros dos son de controles posteriores (19 y 16).
- Control 04 contra la consulta con el laboralista sobre el arrastre de neto negativo: pendiente fuera de
  este repo.
