# Importador conjunto del paquete Meta4 y controles 01 a 07 en la app

**Estado:** construido y mergeado el 2026-12-04 (PR 225) con las decisiones de §10; el mismo día se pasó a la lógica de la versión 3 del script (`correr_controles_v3.py`) y se sumó el 02 (aportes con tope) y los parámetros por cliente: ver **§12**. En la app: 01, 02, 04, 05, 06, 07, 16, 17 y 18 en `js/controls/meta4Paquete.js`, la pantalla `#/paquete-meta4/:clientId` (menú ⋯ del cliente Meta4 → 📦 Paquete Meta4), `tests/meta4PaqueteControl.test.js` y `tests/meta4PaqueteV3.test.js`. Falta la comparación contra el script sobre paquetes reales (§9, con `scripts/correr-paquete-local.mjs`) y el 03. Los controles 08 a 22 están en `specs/importador-paquete-meta4-anexo-controles.md`. Desde el 2026-12-04 la pantalla pone cada control en cuatro estados (listo, listo con menos, necesita un dato, no puede), muestra los parámetros que usa, pide el concepto del neto ahí mismo y frena un paquete de otro cliente: ver `specs/paquete-meta4-que-corre.md`.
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

## 12. Versión 3 del script (04/12/2026)

La app tenía portada la versión anterior del script (`correr_controles.py`). Guille corrió la v3 sobre 13
clientes-empresa con noviembre 2026, pasó por dos auditores y dejó sus criterios del 04/12 en
`CAMBIOS-v3.md` y en la §8 de `RESULTADO-v3.md` (carpeta de Migraciones, fuera de este repo). Esta sección
dice qué cambió en la app. La referencia sigue siendo la v3: donde la app hace otra cosa, está dicho acá.

### 12.1 Qué cambió por control

| Control | Antes (versión anterior) | Ahora (v3) |
| --- | --- | --- |
| 01 Variación de netos | "No habitual" mirado en los 3 meses antes del mes anterior, por mes de pago; el anticipo descontado se devolvía entero; los egresos entraban. | Los egresos con liquidación final del mes quedan fuera (salen en la planilla, sin alerta). La ventana de habitualidad son los 3 meses antes del **controlado**, por **mes de imputación** (el pago atrasado cuenta como cobro de su mes); un ajuste de menos del 10 % no cuenta como cobro y se avisa en el hallazgo. El mes anterior se busca en todas las empresas de la base (pases entre empresas). El anticipo descontado se neutraliza sólo hasta lo pagado (en el mes y antes, sin descontar); un anticipo descontado sin pagar de más de 1 peso se marca siempre como probablemente real. Sigue midiendo el neto (umbral 20 %) y suma como **contexto** la variación de los haberes habituales sin horas extras, vacaciones ni enfermedad (por nombre del concepto). Necesita 4 meses (antes 5). |
| 02 Aportes con tope | No estaba. | Nuevo, ver 12.2. |
| 04 Sobregiros | 13 meses, signos fijos. | 12 meses (Guille, salvo un plan de recupero pactado más largo: `[FALTA: dónde guarda Meta4 el plan]`). El signo del recupero sale de la base (positivo o negativo según la suma). Si se recuperó de más, busca en lo que trae el paquete el sobregiro anterior que lo cierra: si se recuperó en 12 meses o menos, está explicado y no sale. El sobregiro del mes todavía sin recuperar sale como probablemente explicado. |
| 05 Vacaciones | Todo junto. | Compara sólo en los **tipos de pago** donde la base descuenta días (el 450 tiene valor); lo pagado en otros (jornalizados) sale como no comparable y no cuenta para el semáforo. Para esto el acumulado guarda el tipo de pago en la clave de cada paga. |
| 06 Datos bancarios | CBU de 22 dígitos y forma de pago. | Un CBU de puros ceros es vacío; un CBU válido cargado en el número de cuenta se acepta. Con CBU y sin banco en el maestro se marca. Los cambios del dato de pago del mes no cuentan la primera carga de quien ingresó en el mes. El banco del maestro contra la entidad del CBU **no se cruza** salvo que el cliente lo pida (parámetro). Lo demás que cada cliente hace distinto va por parámetro (12.3). |
| 07 Dotación | Empresa a la fecha de pago. | Con la base entera, la empresa de cada legajo es la vigente al último día del **mes de imputación** del pago. Alta del mes = ingreso después del cierre de la liquidación del mes anterior. Si el portero bajó una sola empresa, corre con el criterio anterior y lo dice. |
| 16 Vencimientos | Fin de contrato vencido o del mes, prueba del mes; prueba vencida y cargada como aviso. | Fechas cargadas: sólo lo que vence **este mes o el próximo**, y no el fin de contrato que coincide con la baja. Por la modalidad vigente: prueba de más de 6 meses desde el alta (LCT art. 92 bis), plazo fijo sin fecha de fin, prueba sin fecha de fin. La prueba calculada (alta + 6 meses) sólo para indeterminados, prueba y sin modalidad. Fuera: egresos del mes y pasantías. **Avisa sin frenar:** el semáforo nunca pasa de amarillo (`semaforoCeiling: 'warn'` en el resumen, `js/controls/semaforo.js`). La "prueba vencida y cargada" (terminó antes del mes y sigue en el contrato) sale como **aviso**: se muestra pero no cuenta para el semáforo (Guille, anexo §5.3; la v3 la había sacado). Si el legajo sigue en modalidad de prueba, ya lo marca "prueba de más de 6 meses". |
| 17 Netos imposibles | Tolerancia de 1 centavo. | Tolerancia de **1 peso**. El neto puede ser el de otro concepto (parámetro). |
| 18 Acumuladores negativos | Marcaba todo total o acumulado negativo. | No marca: los totales de licencias, las retenciones cuando Ganancias devuelve en el mes lo suficiente, el presentismo de quien egresó o tuvo ausencias entre el mes anterior y éste (tabla de ausentismos) y las columnas que el cliente declara negativas por diseño (parámetro). |

### 12.2 El 02 (aportes con tope)

Por legajo, lo remunerativo pagado en el mes (el total "haberes con aporte", retroactivos incluidos) con el tope
de aportes de la sociedad vigente a la fecha de pago (concepto 606 de `val_sociedad`, que tiene que llamarse
"tope"), contra lo retenido: jubilación 11 % (6005), ley 19.032 3 % (6018), obra social 3 % (6041). El total de
cada aporte trae adentro el del SAC; lo esperado es alícuota × tope(remuneración) + alícuota × base del SAC
(5820, topeada a tope × días del semestre / 360). La obra social suma a su base las sumas no remunerativas con
aporte de obra social (totales de decretos o "no remunerativos con aportes"). Tolerancia de 1 peso. Pasantes
(modalidad 27 o que se llame pasantía) y jubilados (condición SICOSS) se comparan contra su norma; la norma de
esos regímenes es la del script, confirmada por Guille el 04/12/2026. Si el tope cargado es menor
que el de un año antes, no corre y pide revisar el tope. Una baja del mes sale a revisar sin sugerencia.

### 12.3 Parámetros por cliente

Criterio de Guille (§5 del anexo): lo que es la norma va en el control para todos; lo que un cliente liquida
distinto es un **parámetro del cliente**, que sale en resultados como "específico del cliente", con su motivo.

- **Dónde viven:** en la configuración del cliente (`controlConfigs`, clave `[código del cliente, 'm4p_parametros']`),
  con la misma forma que `parametros_cliente.json` del script: `{ cliente: {...}, empresas: { <ID_EMPRESA>: {...} }, motivos: {...} }`
  (acepta también `_motivos`). La capa de una empresa pisa a la del cliente para esa empresa. Viaja en el seed (D-110).
- **Cómo se editan:** pantalla Paquete Meta4 → "Parámetros del cliente" (`js/ui/meta4ParametrosEditor.js`): se
  elige el nivel (todo el cliente o una empresa de la base), y por parámetro el valor y el motivo. Vacío = como la
  norma. Un valor inválido no se guarda y lo dice; uno sin motivo se guarda y se avisa.
- **En la corrida:** se resuelven **por legajo**: norma → cliente → la empresa del legajo en el mes (la de su
  último pago), aunque no haya ninguna empresa marcada en la pantalla; un legajo sin fila en la historia de
  empresas toma sólo la capa del cliente. Un parámetro desconocido o de tipo inválido se avisa en la pantalla y se
  usa el de la norma. Cada control anota los que usó distintos de la norma en `parametrosCliente`, con las empresas
  a las que aplicó, y el resumen los muestra como "Específico del cliente: … (aplica a …). Motivo: …".
- **`cuenta_sueldo_excepciones` no viaja en el seed:** son legajos. Queda sólo en el navegador de quien la cargó
  (el editor lo dice junto al parámetro); al exportar el seed se saca de todas las capas, y al importar un seed
  tenerla cargada no cuenta como ajuste local distinto (D-110).
- **Los de esta versión** (`js/controls/meta4Parametros.js`, mismos nombres que el script):

| Parámetro | Norma | Control | Qué hace |
| --- | --- | --- | --- |
| `tope_proporcional_ingreso_baja` | no | 02 | Tope proporcional a los días (mes de 30) en el mes de ingreso o de baja. |
| `obra_social_en_dos_columnas` | automático | 02 | Suma el aporte ANSSAL a la obra social: sí, no, o lo decide el control con los datos del mes. |
| `cbu_en_numero_de_cuenta` | no | 06 | El CBU viene dentro del número de cuenta de 26 caracteres. |
| `acredita_por_cuil` | no | 06 | Una transferencia sin CBU es "falta cargar para migrar", no un error de pago. |
| `cuenta_sueldo_por_numero` | no | 06 | Sin CBU pero con banco y número de cuenta: probablemente explicado. |
| `cuenta_sueldo_excepciones` | ninguno | 06 | Legajos que la cuenta sueldo por número no explica. |
| `banco_maestro_es_pagador` | no | 06 | Cruza el banco del maestro con los 3 primeros dígitos del CBU. |
| `neto_por_concepto` | vacío (el 9000) | 01, 17 | El neto se paga por otro concepto. |
| `columnas_negativas_por_diseno` | ninguna | 18 | Columnas que pueden quedar negativas. |
| `ausencias_en_liquidacion` | no | 18 | Los conceptos de días no trabajados, ausencia o inasistencia cuentan como ausencia para el presentismo. |

  `sin_acreditacion` (control 20) se guarda tal cual si viene en el archivo del cliente, pero la app no lo usa todavía.

- **Precargados en el seed del repo** (`hya-controles-config.seed.json`, `configVersion` 3), copiados de los
  `parametros_cliente.json` de la carpeta de Migraciones con motivos sin datos de personas: CAMPARI, FINADIET y DLA
  `tope_proporcional_ingreso_baja` (cliente); DLA y COPETRO empresas 01 y 02 `banco_maestro_es_pagador`; CARRIER
  empresa BA `cbu_en_numero_de_cuenta`, empresa TF `acredita_por_cuil` y `ausencias_en_liquidacion`; GSMA empresa GS
  `neto_por_concepto` 8450 (y `sin_acreditacion`); LOWSEDO empresas 01, 02 y 03 `cuenta_sueldo_por_numero`, empresa
  01 `banco_maestro_es_pagador`; TIM `cuenta_sueldo_por_numero` y `banco_maestro_es_pagador` (cliente). El seed
  aplica la configuración sólo donde el analista no tiene una propia (si ya la tiene, se marca como override).

**Valores a cargar por pantalla** (no van al repo porque son legajos):

| Cliente | Empresa | Parámetro | Valor | Motivo |
| --- | --- | --- | --- | --- |
| LOWSEDO | 01 | `cuenta_sueldo_excepciones` | `[FALTA: los legajos están en parametros_cliente.json de Lowsedo, carpeta de Migraciones]` | Neto repartido en dos bancos en la acreditación; la segunda cuenta no está en Meta4 y ningún dato de pago los distingue (Guille, 04/12/2026). |

### 12.4 Lo que el paquete trae desde la v3 del portero, y lo que pasa con un paquete viejo

El portero (`extraer_paquete.py`, versión del 04/12/2026) ya baja todo lo que la v3 leía con `--completar`.
Esas tablas están en `PAQUETE_TABLAS` con `extra: true`: un paquete anterior no las trae, y entonces el
control corre con el criterio anterior y lo dice en sus notas. Una tabla nueva que llega sin sus columnas no
se usa (la pantalla muestra "le faltan …") y el control sigue igual que sin ella. Las columnas se leen sin
distinguir mayúsculas; las opcionales que leen los controles están en `opcionales` de cada tabla.

| Tabla (columnas) | Cuándo viene | Control | Sin ella |
| --- | --- | --- | --- |
| `netos_base` (legajo, sociedad, fec_pago, fec_imputacion, importe, id_concepto) | Sólo si el portero cortó por empresa en una base compartida. Neto de toda la base, mes y anterior: el 9000 y, si el cliente tiene `neto_por_concepto`, ese concepto. | 01: el mes anterior cobrado en otra empresa (las filas que no están en el acumulado del corte, del concepto del neto del legajo y de su sociedad). 07: pagos de quien cobró antes de que empezara su fila. | El 01 busca el mes anterior sólo en la empresa del corte; el 07 no ve esos pagos. Lo dicen. |
| `hist_empresas_base` (ID_SOCIEDAD, ID_EMPLEADO, FEC_ALTA_EMPLEADO, FEC_INICIO, FEC_FIN, ID_EMPRESA) | Sólo con corte por empresa: `M4T_HIST_EMPRESAS` entera. | 07: empresa del legajo al último día del mes de imputación. 01: la empresa de los pagos de `netos_base`. | El 07 corre con el criterio anterior (empresa del corte, a la fecha de pago); el 01 dice "sin empresa". Lo dicen. |
| `sobregiros_historia` (legajo, sociedad, fec_pago, fec_imputacion, tp_pago, tp_imput, tabla, columna, id_concepto, importe o valor) | Siempre. Historia completa de 8508 y 8505, sin tope de fecha, ya cortada por empresa. | 04: el sobregiro que cierra un recupero de más, sin límite de 14 meses (como la v3). Se reconoce por la columna; un mismo número de legajo en otra sociedad no cuenta. | Busca sólo en los 14 meses del acumulado y lo dice. |
| `formulas_vigentes` (ID_CONCEPTO, LONG_INFO) | Siempre. | 02: SAC sobre acuerdos (fórmula del 6034) y si el total de obra social ya incluye el ANSSAL. | No suma el SAC sobre acuerdos y el ANSSAL lo decide por los datos del mes. Lo dice. |
| `cod_condici` (ID_COD_CONDICI, N_COD_CONDICI) | Siempre. | 02: reconocer jubilados. | El jubilado se compara contra la norma general. Lo dice. |
| `bancos` (ID_BANCO, N_BANCO) | Siempre. | 06: nombre del banco en el texto. | "sin nombre: el paquete no trae la tabla de bancos". |
| `datos_pago`: FEC_ULT_ACTUALIZAC, ID_USUARIO, ID_BANCO, NUM_CUENTA | Siempre. | 06: cambios del dato de pago del mes; banco del maestro; CBU en el número de cuenta. | Sin la fecha no se ven los cambios de CBU; sin banco o cuenta, ese chequeo no corre. Lo dice. |
| `hist_empresas`: ID_SOCIEDAD | Siempre. | 07 (y el corte por empresa): separar un mismo número de legajo en dos sociedades. | No se separa, y lo dice. |

Lo que sigue sin venir: el plan de recupero pactado del 04 (`[FALTA]` en la v3 también). 05, 16, 17 y 18 no
necesitan nada más (`tp_pago` y `ausentismos` ya vienen).

### 12.5 Comparar contra el script

`scripts/correr-paquete-local.mjs` (fuera de la cadena de tests) corre los controles del paquete sobre una carpeta del
portero con el mismo lector y el mismo `armarPaquete` de la app:

    node scripts/correr-paquete-local.mjs <carpeta> <CLIENTE> <AAAA-MM> --salida <archivo fuera del repo> \
         [--parametros parametros_cliente.json] [--empresa ID_EMPRESA] [--clave-legajo modo]

Escribe un JSON con, por control: estado, semáforo, unidades evaluadas y con alerta, notas, parámetros del
cliente usados y los hallazgos (legajo, sugerencia, texto, importe). Sin `--parametros` usa los del cliente en
el seed del repo. Se niega a escribir dentro del repo; por consola sólo salen conteos.

### 12.6 Decisiones del port y preguntas

- **El 01 sigue mostrando las filas sin alerta y los egresos** en la planilla (la v3 sólo lista hallazgos): el
  analista ve contra qué se comparó. No cambia el semáforo.
- **El 07 conserva el texto de "final tardía"** (la liquidación final de una baja del mes anterior pagada este
  mes sale como probablemente explicada); la cuenta sigue sin cuadrar igual que en la v3.
- **El 16 conserva la marca de "fecha ilegible"** cuando una fecha cargada no se puede leer.
- **El 02 sin tope:** si la sociedad de un legajo no tiene tope vigente (no está, tiene dos valores o el `VALOR`
  viene vacío o ilegible), esa sociedad no se controla: sus legajos quedan fuera del conteo, la nota lo dice y el
  semáforo no sale verde. Nunca se toma el tope como 0. Si no queda ninguna sociedad con tope, el 02 no corre.
  (La v3 frena el control entero; acá se sigue con las demás sociedades.)
- **El 06 sin `ID_BANCO` o `NUM_CUENTA`** en `datos_pago` (no son columnas obligatorias): sin banco no se marca
  "sin banco en el maestro" ni se cruza el banco con el CBU; sin número de cuenta no se lee un CBU cargado ahí. Las
  dos cosas salen en las notas.
- **Decidido:** la "prueba vencida y cargada" vuelve como aviso que no cuenta para el semáforo (Guille, anexo §5.3:
  "se avisa sin frenar, no es bloqueante"). La v3 del script la había sacado: acá la app se aparta del script.
- **Decidido:** la norma del 02 para pasantías (sin aportes de jubilación, ley 19.032 ni obra social) y para jubilados
  que trabajan (sólo jubilación 11 %) queda confirmada (Guille, 04/12/2026). El script la tenía "a validar por un analista".

---

## 13. Controles 03, 13, 14 y 19

Portados de `correr_controles_v3.py` (`c03_sac`, `c13_siradig`, `c14_familia`, `c19_parametros` y sus auxiliares) a
`js/controls/meta4PaqueteFiscal.js`. Entran a la pantalla del paquete igual que los otros nueve: aparecen con su
número, su estado (listo, listo con menos, no puede) y lo que no van a mirar. Ninguno usa parámetros del cliente
—en el script tampoco—, así que no se sumó nada a `meta4Parametros.js` ni al seed.

| Control | Id | Unidad | Tablas que necesita | Tablas que mejoran el resultado |
| --- | --- | --- | --- | --- |
| 03 Aportes sobre SAC | `m4p_aportes_sac` | legajo | `acumulado_largo`, `conceptos`, `val_sociedad` (con la sociedad en el acumulado) | `fases_alta`, `formulas_vigentes` |
| 13 SIRADIG: deducciones | `m4p_siradig` | legajo | `acumulado_largo`, `siradig_deducciones` | `siradig_anterior`, `conceptos` |
| 14 Cargas de familia | `m4p_cargas_familia` | legajo | `acumulado_largo`, `conceptos`, `val_sociedad`, `siradig_familiares` (con la sociedad en el acumulado) | `rl_fechas`, `siradig_familiares_anterior`, `fases_alta` |
| 19 Parámetros con vigencia | `m4p_parametros_vigencia` | parámetro (sociedad + concepto) | `acumulado_largo`, `val_sociedad` (con la sociedad en el acumulado) | `formulas_vigentes`, `conceptos`, `val_empresa`, `hist_empresas`, `rl_fechas` |

El lector del paquete reconoce siete tablas más: `siradig_deducciones`, `siradig_familiares`, `siradig_anterior`,
`siradig_familiares_anterior`, `rl_fechas`, `val_empresa` y `sociedades`.

### 13.1 El 03 — Aportes sobre SAC

Para cada legajo que cobró SAC en el mes (sumando todas sus pagas del mes):

- **SAC pagado:** la columna del concepto 5845. Si la base no lo tiene, los conceptos de SAC que suma la fórmula del
  SAC imponible (5820), que sólo se pueden leer si el paquete trae `formulas_vigentes`.
- **Base esperada:** el menor entre el SAC pagado y `tope × días del semestre / 360`. El tope es el concepto 606 de
  la sociedad, vigente en el mes.
- **Días del semestre**, en este orden: la columna de días del semestre (3614 o 3624); en una liquidación final, las
  unidades de egreso (3811/3821) por 180; los días de egreso (3814/3824); y si no hay ninguna, los días desde el
  inicio del semestre (o el alta) hasta la baja, con un máximo de 180. Primero se busca el semestre del mes y
  después el otro, por un SAC pagado fuera de fecha.
- **Contra qué se compara:** si la base tiene el SAC imponible (5820), contra ese importe. Si no, contra los aportes
  de las columnas de SAC (4992 jubilación 11 %, 4993 ley 19.032 3 %, 4994 obra social 3 %). Tolerancia: un peso.
- **Si en el mes nadie cobró SAC** el control dice que no hay nada que medir; no sale en verde.
- **Si la sociedad no tiene tope vigente** (no está o tiene dos valores) el control no corre, igual que en el
  script. Si el tope viene vacío tampoco corre; ahí el script lo toma como cero y marca a todos. Es distinto del 02 de la app, que sigue con las demás sociedades.

### 13.2 El 13 — SIRADIG: deducciones

Compara lo que cada legajo declaró en su última presentación SIRADIG del año con las deducciones cargadas en la
liquidación (las columnas `JUR_*` del acumulado).

- **No se suman las pagas del mes:** las deducciones vienen acumuladas del año y se repiten en cada paga. Se toma la
  última paga del mes que tiene esas columnas.
- **Qué importación se usa:** la más nueva (`FEC_PROCESO`) de cada legajo, del año controlado. Si se procesó
  después del pago, sólo se compara cuando la presentación del empleado (`FEC_ULT_PRES`) es anterior al pago, o
  cuando la importación anterior (`siradig_anterior`) se había procesado antes. Si ninguna cierra, el legajo sale
  como "no se puede comparar" y se dice por qué.
- **Seguros** (vida, mixto, retiro): SIRADIG repite el mismo importe en varios campos; se comparan como grupo.
- **Servicio doméstico:** contra sus columnas propias; la calculada puede venir con el tope de la ganancia no
  imponible acumulada (concepto 5040), y eso se reconoce si el paquete trae `conceptos`.
- **Honorarios médicos:** igual, o el 40 % deducible de lo que guarda Meta4.
- **El resto:** se busca una columna `JUR_*` con el mismo importe (un centavo de tolerancia).
- Marca lo declarado que no está cargado y lo cargado que no figura en la presentación, incluido el legajo con
  deducciones cargadas y sin presentación.
- **Los topes de lo computado no se recalculan.**
- Si nadie presentó SIRADIG en el año, o el acumulado no tiene columnas `JUR_*`, el control dice que no hay contra
  qué comparar; no sale en verde.

### 13.3 El 14 — Cargas de familia

Para cada legajo con familiares declarados en SIRADIG: valor mensual vigente × meses declarados × porcentaje, contra
la deducción por cónyuge (5055/5054) y por hijos (5057/5056) computada en la última paga del mes.

- **Parentescos que conoce:** cónyuge (`C`), hijo (`H`) e hijo incapacitado para el trabajo (`HI`, al doble). Otros
  parentescos no se calculan.
- **Valor mensual:** los conceptos 655 (cónyuge) y 657 (hijo) de la sociedad, el vigente de cada mes.
- **Meses:** de `MES_DESDE` a `MES_HASTA`, cortado en el mes de la fecha de pago de Ganancias de la paga (sale de
  `rl_fechas`; sin esa tabla se usa el mes del pago y se avisa). En una liquidación final, el año entero con el
  valor vigente a esa fecha.
- **Mes o porcentaje vacío:** no se toma como cero; el legajo sale como "no se pudo calcular".
- **Dos valores distintos vigentes el mismo mes:** no se elige uno; no se calcula y se dice.
- Marca también la deducción computada en un legajo sin familiares declarados.
- La regla de qué importación se usa es la misma del 13, con `siradig_familiares_anterior`.

### 13.4 El 19 — Parámetros con vigencia

Agrupa los parámetros de la sociedad (`val_sociedad`) por sociedad y concepto y marca:

- dos filas con el mismo período y distinto valor;
- vigencias superpuestas con distinto valor;
- falta de valor en una paga que lo lee.

Reglas:

- **Sólo las sociedades que tienen legajos en el paquete.** Las demás se informan aparte.
- **Sólo los parámetros que usa alguna fórmula vigente,** si el paquete trae `formulas_vigentes`. Una fórmula usa un
  parámetro si lo nombra con `#` o `@` más el número, o lo lee con `VAL_x.VALOR(…)`; los comentarios no cuentan y un
  número que contiene a otro tampoco. Sin las fórmulas se controlan todos y se avisa.
- **Se pide valor** en las pagas que calculan aportes (y en su fecha de pago de Ganancias, si vino `rl_fechas`) y
  en las pagas donde se calculó una fórmula que lee el parámetro. Una paga de anticipo no pide.
- **Un parámetro cargado con vigencia de un día** (la fecha de pago) pide valor en cada fecha de pago del mes, sólo
  si el mes anterior lo tenía. Si no, es de un pago puntual y no se pide.
- **El que se carga sólo en diciembre** no se pide el resto del año. **El que se dejó de cargar hace tiempo** no se
  pide ni se cuenta.
- **Un hueco en el que no cayó ninguna paga** y **un parámetro que ninguna fórmula usa** se muestran como aviso y
  no cuentan para el semáforo.
- **Avisa sin frenar:** el semáforo del 19 nunca pasa de amarillo, como el 16.
- Una fila con el `VALOR` vacío cuenta para saber si hay vigencia, pero no para comparar valores.

### 13.5 Lo que el paquete no trae hoy

- **`siradig_anterior` y `siradig_familiares_anterior`** (la importación anterior del SIRADIG): el 13 y el 14 salen
  siempre "listo con menos". A quien le reimportaron el SIRADIG después del pago sólo se lo compara si la
  presentación es anterior al pago.
- **`sociedades`** (los nombres): el 19 no puede decir si una sociedad sin legajos es la de cierre anual o un modelo.
- **`val_empresa` sin `ID_SOCIEDAD` ni `ID_TIPO_APLICACION`:** el 19 mira sólo los parámetros por sociedad, no lo
  cargado por empresa, y lo dice.
- **`rl_fechas` y `formulas_vigentes`** no vienen en los paquetes viejos: el 14 cuenta los meses hasta el mes del
  pago y el 19 controla todos los parámetros.
- **Zona patagónica** (deducciones al 1,22): `[FALTA: el paquete no trae el dato de zona del legajo]`. El 14 no la
  aplica; el script tampoco.

### 13.6 Comparación con el script

Corrido con `scripts/correr-paquete-local.mjs` sobre los paquetes de PIANO de noviembre de 2026 (mensual) y junio de
2026 (SAC), contra el resultado del script v3 de los mismos meses. En los cuatro controles y en los dos meses la app
marca el mismo conjunto que el script, con los mismos textos.

| Control | Noviembre (mensual) | Junio (SAC) |
| --- | --- | --- |
| 03 | Nadie cobró SAC: "nada que medir" en los dos | Mismos legajos evaluados, ninguno marcado |
| 13 | Mismos evaluados, ninguno marcado | Todos "no se puede comparar", los mismos en los dos |
| 14 | Ninguno marcado | Los mismos marcados |
| 19 | Los mismos dos parámetros marcados y las mismas notas | Los mismos dos parámetros marcados |

Lo que se muestra distinto, sin cambiar qué se marca:

- El 14 cuenta legajos; el script cuenta familiares.
- El 19 cuenta sociedad + concepto; el script cuenta conceptos.
- En el 13, los evaluados son los que tienen presentación más los marcados sin presentación.
- El semáforo del 13 y el 14 sale del porcentaje de legajos marcados, como en el resto de la app; el script sólo
  avisa.

### 13.7 Decisiones del port

- El 03 sin tope no corre (como el script), a diferencia del 02 de la app.
- En el 14, un mes o porcentaje vacío sale como "no se pudo calcular" en vez de tomarse como cero.
- En el 19, una fila con el valor vacío cuenta para la vigencia pero no para comparar valores: dos filas del mismo
  período, una con 3 y otra vacía, no se marcan (el script las marca como 0 contra 3). La nota nombra sociedad y
  concepto de esas filas para que se revisen.
- En el 19, los huecos sin efecto y los parámetros sin uso salen como filas de aviso, además de la nota.
- El hallazgo de quien no tiene importación previa al pago dice "el paquete no trae la importación anterior" en
  lugar de la instrucción del script, que no aplica en la app.
- Unidad nueva en la pantalla de resultados: "parámetro".

---

## 14. Controles 09, 11 y 22 (05/12/2026)

Los tres salen de `correr_entregables_v3.py` (versión "entregables-6"), la capa del script que corre sobre el
mismo paquete del portero. Viven en `js/controls/meta4PaqueteEntregables.js`, que no importa a
`meta4Paquete.js`: ese archivo los envuelve (paquete presente, necesidades, notas de contexto) y les presta el
resumen y la pantalla de resultados de los demás controles del paquete. Ids: `m4p_novedades`, `m4p_forzados`
y `m4p_desglosada`.

El importe de un concepto se busca por su columna del acumulado (la del catálogo `conceptos` del paquete),
porque la app guarda el acumulado sumado por columna. El script lo busca por número de concepto, y eso **no es
lo mismo** para los conceptos que no tienen columna: el portero los baja de la tabla del acumulado por concepto
(`M4T_ACUMULADO_RC`) como filas con la columna vacía y el número de concepto. El lector las guarda aparte, por
legajo, pago, imputación y concepto (`porConcepto`; `entradasRc` y `conceptosRc` en el paquete), y el 09 y el 11
las suman a lo que haya por columna, igual que el script. Los 9 controles que suman por columna no las ven, y
"legajos liquidados" sigue saliendo de las columnas; el 09 y el 11 cuentan además como "con paga" al legajo que
sólo tiene filas por concepto.

### 14.1 Qué hace cada uno

**09 Novedades cargadas contra liquidadas** (`c09_novedades`).
- Toma de `val_incidencia` las novedades con vigencia que toca el mes y valor distinto de cero, sumadas por
  legajo y novedad.
- La novedad se busca en **los conceptos que la usan en su fórmula vigente** (toda referencia `#1234` o `@1234`
  en `formulas_vigentes`, sin comentarios ni datos del sistema `##` / `@@`) y en ella misma, sumando todas las
  pagas del mes del legajo, retroactivos incluidos. Si ninguno tiene importe: "cargada y no liquidada",
  probablemente real.
- La novedad que ningún concepto usa y que no graba en el acumulado no se puede evaluar: se lista en las notas.
- La novedad cargada a un legajo sin ninguna paga en el mes sale aparte, un hallazgo por legajo.
- **Sin `formulas_vigentes` no corre** y lo dice (la pantalla lo deja en "no puede": hay que pedir el paquete
  de nuevo). El script hace lo mismo.
- Tablas: `acumulado_largo`, `conceptos`, `val_incidencia`, `formulas_vigentes`. Sin parámetros.

**11 Valores forzados y permanentes** (`c11_forzados`).
- Toma de `val_fase_alta` los valores cargados a mano vigentes en el mes, de la fase de alta vigente del legajo
  (la de alta más nueva que no terminó antes del mes, según `fases_alta`).
- Compara **por paga**: mira las pagas del mes en las que el valor está vigente, sin retroactivos, y alcanza con
  que una tenga ese importe en el concepto (un centavo de tolerancia). **Nunca contra la suma del mes**: con dos
  quincenas la suma da el doble. Es la excepción escrita a "sumar por legajo" (anexo §6), y está como test.
- Si ninguna de esas pagas tiene importe en el concepto, el valor no se usa: sale como **un aviso por
  concepto**, con los legajos adentro, y no como una alerta por legajo. No cuenta en los legajos para revisar,
  pero el control no queda verde.
- Lo que no se compara queda contado en las notas: no vigente en el mes, legajo sin paga, fase de alta vieja,
  concepto sin columna en el acumulado, sin paga dentro de la vigencia, valor vacío o ilegible.
- Tablas: `acumulado_largo`, `conceptos`, `val_fase_alta`. Opcional: `fases_alta` (sin ella compara también
  los valores de fases de alta viejas, y sale "listo con menos"). Sin parámetros.

**22 Contabilidad desglosada** (`c22_desglosada`).
- Sobre las líneas de `contab_desg` con pago en el mes: **debe = haber por fecha de pago**, con 1 peso de
  tolerancia (la base guarda 4 decimales).
- **La línea del neto** (haber − debe del concepto del neto) **contra el neto liquidado, por legajo y fecha de
  pago**, al centavo. El neto es el 9000 o el concepto del parámetro `neto_por_concepto` de la empresa del
  legajo. Un neto liquidado sin línea de neto también se marca.
- Una paga del mes con neto liquidado que **no está en la desglosada es un aviso** por paga.
- Sin líneas con pago en el mes: "no hay nada que medir" (el cliente no tiene contabilidad de nómina en Meta4).
- Si la desglosada no tiene ninguna línea del neto, controla sólo el balance, lo dice con `[FALTA]` y no sale
  verde.
- **Falta el lector del asiento** que se le entrega al cliente (formato propio de cada cliente): se controla
  sólo la desglosada de la base, y el resultado lo dice siempre.
- Tablas: `acumulado_largo`, `conceptos`, `contab_desg`. Si el concepto del neto no tiene columna en el
  acumulado, la pantalla lo pide ("necesita un dato"), igual que en el 01 y el 17.

### 14.2 Parámetros

Ninguno nuevo. El 22 usa `neto_por_concepto`, que ya existía (01, 06 y 17) y ahora declara también al 22.
En el script el parámetro vale para toda la corrida; acá se resuelve por la empresa de cada legajo, como en el
resto de la app. El seed no cambia.

### 14.3 Estados y unidades

- Los tres cuentan **legajos** (evaluados y para revisar). Lo que no es de un legajo —el concepto con un valor
  que no se usa, la paga que no balancea, la paga sin desglosada— va en `fueraDeLegajo`: se dice en el titular
  y en las notas, y pone piso de amarillo al semáforo. Los conteos propios (novedades, valores, pagas) van en
  fichas del resumen.
- El script cuenta distinto en el 09 (novedades) y, cuando no hay línea del neto, en el 22 (fechas de pago).
- Ninguno lleva techo de aviso: ni el anexo ni `CAMBIOS-v3.md` dicen que alguno "avisa sin frenar".
- **Criterio de Guille del 05/12/2026:** en el 22, una paga de la desglosada que no balancea pinta el semáforo de
  rojo aunque ningún legajo tenga diferencia (`semaforoFloor: 'error'`). En el 11, el valor cargado que no se usa
  queda en amarillo como mínimo; el aviso dice desde cuándo está cargado cada valor (los más viejos primero) y el
  analista define si es un problema. En el 13 y el 14, cuando ningún legajo se puede comparar el semáforo sale rojo:
  ya pasaba, porque esos legajos cuentan como para revisar.

### 14.4 Lo que el paquete no trae

- 09: el portero baja las novedades que empiezan o terminan desde el mes anterior. Una novedad sin fecha de fin
  que empezó antes no vendría, pero el 04/12 se midieron las 19 bases y no hay ninguna: los valores permanentes
  están en la fase de alta, que mira el 11. `[FALTA: dónde guarda Meta4 la cantidad liquidada de una novedad y
  qué marca una fórmula forzada]`: hoy se controla que la novedad se liquidó, no por cuánto. Un paquete de antes
  de la ampliación no trae `formulas_vigentes` y el 09 no corre.
- 11: `[FALTA: qué es en Meta4 una novedad "manual" y cómo se marca una "permanente"]`, y la parte de fórmula
  forzada. Hoy se controla sólo el valor cargado en la fase de alta.
- 22: `[FALTA: formato del asiento que se entrega al cliente]`. En una base con otro esquema de contabilidad el
  portero no baja `contab_desg` y el control queda en "no puede".

### 14.5 Comparación con el script en Piano

Con `scripts/correr-paquete-local.mjs` (ahora corre todos los controles del paquete y escribe también los conteos propios de
cada uno) sobre los dos paquetes del portero, contra el script corrido sobre esas mismas carpetas:

| Paquete | 09 | 11 | 22 |
|---|---|---|---|
| 2026-11 Mensual v4 (ampliado) | Igual: mismas novedades evaluadas y mismos legajos, ninguna sin liquidar | Igual: mismos valores comparables, todos iguales, y el mismo conteo de lo que no entra | Igual: una fecha de pago que balancea, mismos legajos cruzados, ninguno con diferencia |
| 2026-06 SAC v1 (anterior a la ampliación) | Igual: no corre, falta `formulas_vigentes` | Igual | Igual |

Como el cliente no tiene hallazgos en ninguno de los dos meses, se comparó además sobre cuatro copias del paquete
de noviembre alteradas a propósito (novedades apuntadas a otros conceptos, un legajo inexistente, valores
cargados cambiados, líneas del neto tocadas o sacadas, una paga agregada): en las cuatro, la app y el script
marcaron el mismo conjunto de legajos, conceptos y pagas en los tres controles. Esas copias son privadas y
quedaron fuera del repo.

### 14.6 Decisiones del port

- **Unidad legajo en los tres** (el script cuenta novedades en el 09). Es la unidad que ya usan los controles
  del paquete y la que hace que el semáforo mida "cuántos legajos tienen un problema".
- **El 11 y el 22 muestran también las filas sin alerta** en la planilla (el script sólo lista hallazgos), para
  que el analista vea contra qué se comparó; el 09 muestra todas las novedades evaluadas.
- **Un valor vacío o ilegible no se toma como cero.** En el 11, un `VALOR` vacío o ilegible sale como una fila
  con su legajo ("valor cargado vacío o ilegible"), cuenta como legajo para revisar y el control no queda verde
  (el script compara el vacío como cero y se corta con el ilegible). En el 22, el debe o el haber vacío de una línea sí es cero (así viene una línea
  de debe); uno ilegible queda afuera, se dice y el control no sale verde. En el 09 un valor vacío no es una
  novedad con valor; uno ilegible se avisa.
- **Con corte por empresa** (base con varias empresas): el 09 no marca "sin paga" al legajo que al cierre del
  mes es de otra empresa; el 22 toma sólo las líneas de los legajos de la empresa elegida a la fecha del pago. El
  script no corta (recibe los datos ya cortados).
- **Sin pagos del mes en el acumulado, ninguno corre** (como el resto de los controles del paquete): un paquete
  sin el mes es el paquete equivocado.
- **El 22 exige la columna del neto** en el acumulado y, si falta, la pide; el script seguiría y marcaría todos
  los netos como diferencia.
- **Tolerancias como el script:** un centavo en el valor del 11 y en el neto del 22, un peso en el balance del
  22, comparando la diferencia sin redondear antes cada lado (0,07 contra 0,06 es igual; un neto con 0,014 de
  diferencia se marca; 1,004 entre debe y haber no balancea). Los importes se redondean a centavos sólo para
  mostrarlos. En el 11 "sin importe" es cero exacto, no menos de medio centavo.
- **09: lo que no entra queda contado en una nota** (vigencia fuera del mes, valor cero o vacío, concepto o
  valor ilegible); la novedad con la fecha de inicio vacía o ilegible tiene además su propia nota.
- **11: el concepto que no se guarda en el acumulado** (ni en una columna ni por número de concepto) no es
  comparable, y la nota lo nombra.
- El script acepta además `mapeo_novedad_conceptos.csv` y `val_fase_alta_vigente_*.csv`, que arma su mitad de
  bajada y el portero no trae: la app no los lee.

### 14.7 Pendientes conocidos (auditoría del 05/12/2026)

- **Columnas con el mismo nombre en dos tablas del acumulado.** El acumulado se guarda sumado por nombre de
  columna, sin la tabla: si dos tablas tienen una columna que se llama igual, se suman. Es el diseño del lector
  desde antes de estos controles y vale para los 12; no se tocó acá.
- **Avisos que no son de un legajo y el filtro de diferencias.** Las filas de aviso sin legajo (el concepto con
  un valor que no se usa en el 11, la paga sin desglosada en el 22) no cuentan como diferencia, así que en la
  planilla no aparecen con el filtro "con diferencias" puesto. Están en el resumen ("Por dónde empezar"), en el
  titular y en la planilla sin filtro.
