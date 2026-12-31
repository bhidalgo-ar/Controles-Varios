# Importador conjunto del paquete Meta4 y controles 01 a 07 en la app

**Estado:** construido y mergeado el 2026-12-04 (PR 225) con las decisiones de §10; el mismo día se pasó a la lógica de la versión 3 del script (`correr_controles_v3.py`) y se sumó el 02 (aportes con tope) y los parámetros por cliente: ver **§12**. Hoy la pantalla corre **21 controles**: 01, 02, 04, 05, 06, 07, 16, 17 y 18 en `js/controls/meta4Paquete.js`; 03, 13, 14 y 19 en `meta4PaqueteFiscal.js` (§13; el 13 y el 14 leen el ZIP del F.572 de ARCA con el criterio del Control IG desde el 2026-12-05); 09, 11 y 22 en `meta4PaqueteEntregables.js` (§14); 08, 10, 12 (base y planilla) y 20 en sus propios módulos, con la zona "Archivos del período" (§15, 2026-12-05). Todavía no están el 15 (SICORE) y el 21 (recibos). La pantalla es `#/paquete-meta4/:clientId` (menú ⋯ del cliente Meta4 → 📦 Paquete Meta4). **Falta la comparación contra el script sobre paquetes reales** (§9, con `scripts/correr-paquete-local.mjs`): hecha en parte (§13.6, §14.5 y la auditoría del 05/12 en §15.6); lo que sigue sin verificar con datos reales está listado en §15.6. Los controles 08 a 22 están en `specs/importador-paquete-meta4-anexo-controles.md` (propuesta del 04/12, con un apunte de estado en las fichas hechas). Desde el 2026-12-04 la pantalla pone cada control en cuatro estados (listo, listo con menos, necesita un dato, no puede), muestra los parámetros que usa, pide el concepto del neto ahí mismo y frena un paquete de otro cliente: ver `specs/paquete-meta4-que-corre.md`. **Desde el 2026-12-07 las planillas del 10 y del 12 (planilla) siguen el script e-11 y las respuestas de Guille del 06 y 07/12: ver §15.10** (cambian los valores por defecto de vacaciones y de fechas de ausencia, las ausencias de la planilla se comparan sólo en el 12, GSMA tiene formato); verificadas con las planillas reales de Finadiet y Piano, Copetro y Campari sin comparar. **Ese mismo día, §15.11: el 12 de planilla sin ausencias sale "no aplica" y Copetro se comparó empresa por empresa.** **El 08/12, §15.12: el 10 sin novedades de las empresas de la corrida también sale "no aplica", y la app se probó contra el script en tandas de tres clientes.**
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
(el Tabulado, por ejemplo); eso queda para la fase de los controles de entregables (§8), no para 01 a 07. Desde el 2026-12-05 la pantalla tiene esa zona ("Archivos del período", §15.2): la planilla del cliente y el archivo del banco.

## 4. Cómo reconoce qué es cada archivo

- **Por nombre**, igual que las `siglas` de `fileTypes.js`: `acumulado_largo.csv`, `hist_empresas.csv`,
  etc. Es una semilla: si el nombre no coincide, la app avisa y deja usar el archivo igual, nunca bloquea
  (mismo criterio que D-036/D-055).
- **Por forma**, que es lo que no se puede saltear: cada tabla declara los encabezados que tiene que traer.
  Si falta una columna que un control necesita, la app corta con un mensaje que dice qué esperaba y qué
  encontró, no completa con ceros. (Regla del repo: un default silencioso es un bug.)
- **Una carpeta de otro cliente o de otro período no se mezcla:** si el `resumen.json` dice un cliente y
  el analista eligió otro, la app frena y pregunta.
- **[24/12/2026, D-144]** Dos carpetas juntas no se cargan. Una tabla con la última fila incompleta, o con menos filas que las
  de `resumen.json`, sale en rojo y los controles que la usan no corren. La que siempre tiene datos y vino vacía cuenta como que no vino.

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
  de netos 10 % (parámetro `umbral_neto_pct`, D-131; hasta el 24/12/2026 era 20 %), meses para decidir qué es "habitual" 3 (y se sacan los anticipos), tolerancia de aportes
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
| 01 Variación de netos | "No habitual" mirado en los 3 meses antes del mes anterior, por mes de pago; el anticipo descontado se devolvía entero; los egresos entraban. | Los egresos con liquidación final del mes quedan fuera (salen en la planilla, sin alerta). La ventana de habitualidad son los 3 meses antes del **controlado**, por **mes de imputación** (el pago atrasado cuenta como cobro de su mes); un ajuste de menos del 10 % no cuenta como cobro y se avisa en el hallazgo. El mes anterior se busca en todas las empresas de la base (pases entre empresas). El anticipo descontado se neutraliza sólo hasta lo pagado (en el mes y antes, sin descontar); un anticipo descontado sin pagar de más de 1 peso se marca siempre como probablemente real. Sigue midiendo el neto (umbral 20 %; 10 % desde D-131) y suma como **contexto** la variación de los haberes habituales sin horas extras, vacaciones ni enfermedad (por nombre del concepto). Necesita 4 meses (antes 5). **[cambió el 24/12/2026: los haberes habituales también marcan si varían más del umbral; lo que el SAC subió de aportes y Ganancias se le devuelve al neto habitual, comprobado en el propio legajo y con tope (se estima sólo si faltan esas columnas o si el mes anterior se cobró en otra empresa); la baja con reingreso en el mes no queda fuera; ver D-144]** |
| 02 Aportes con tope | No estaba. | Nuevo, ver 12.2. |
| 04 Sobregiros | 13 meses, signos fijos. | 12 meses (Guille, salvo un plan de recupero pactado más largo: `[FALTA: dónde guarda Meta4 el plan]`). El signo del recupero sale de la base (positivo o negativo según la suma). Si se recuperó de más, busca en lo que trae el paquete el sobregiro anterior que lo cierra: si se recuperó en 12 meses o menos, está explicado y no sale. El sobregiro del mes todavía sin recuperar sale como probablemente explicado. **[cambió el 24/12/2026: no cuenta lo posterior al mes, y si el sobregiro viejo es mayor que lo recuperado sale «Queda deuda» con lo que falta; ver D-144]** |
| 05 Vacaciones | Todo junto. | Compara sólo en los **tipos de pago** donde la base descuenta días (el 450 tiene valor); lo pagado en otros (jornalizados) sale como no comparable y no cuenta para el semáforo. Para esto el acumulado guarda el tipo de pago en la clave de cada paga. **[cambió el 24/12/2026: días descontados con signos opuestos en pagas distintas se avisan como posible anulación y el control no sale en verde; ver D-144]** |
| 06 Datos bancarios | CBU de 22 dígitos y forma de pago. | Un CBU de puros ceros es vacío; un CBU válido cargado en el número de cuenta se acepta. Con CBU y sin banco en el maestro se marca. Los cambios del dato de pago del mes no cuentan la primera carga de quien ingresó en el mes. El banco del maestro contra la entidad del CBU **no se cruza** salvo que el cliente lo pida (parámetro). Lo demás que cada cliente hace distinto va por parámetro (12.3). **[cambió el 24/12/2026: vale el dato vigente al cierre del mes, aunque después se haya cerrado; ver D-144]** **[24/12/2026: sin CBU que el banco acredita por CUIL, un aviso y no un legajo por cada uno; ver D-177]** |
| 07 Dotación | Empresa a la fecha de pago. | Con la base entera, la empresa de cada legajo es la vigente al último día del **mes de imputación** del pago. Alta del mes = ingreso después del cierre de la liquidación del mes anterior. Si el portero bajó una sola empresa, corre con el criterio anterior y lo dice. **[cambió el 24/12/2026: ese cierre es la última fecha en que cobró más de la mitad de los que no egresaron, la baja con reingreso no es un egreso, y quien reingresó y no se liquidó sale a revisar en vez de como pase; ver D-144]** |
| 16 Vencimientos | Fin de contrato vencido o del mes, prueba del mes; prueba vencida y cargada como aviso. | Fechas cargadas: sólo lo que vence **este mes o el próximo**, y no el fin de contrato que coincide con la baja. Por la modalidad vigente: prueba de más de 6 meses desde el alta (LCT art. 92 bis), plazo fijo sin fecha de fin, prueba sin fecha de fin. La prueba calculada (alta + 6 meses) sólo para indeterminados, prueba y sin modalidad. Fuera: egresos del mes y pasantías. **Avisa sin frenar:** el semáforo nunca pasa de amarillo (`semaforoCeiling: 'warn'` en el resumen, `js/controls/semaforo.js`). La "prueba vencida y cargada" (terminó antes del mes y sigue en el contrato) sale como **aviso**: se muestra pero no cuenta para el semáforo (Guille, anexo §5.3; la v3 la había sacado). Si el legajo sigue en modalidad de prueba, ya lo marca "prueba de más de 6 meses". **[cambió el 24/12/2026: con la tabla de contratos sin filas no sale en verde; si tampoco hay altas, «Sin controlar»; ver D-144. El amarillo se puede aceptar para ese cliente; ver D-167]** |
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
  (el editor lo dice junto al parámetro); al exportar el seed se saca de todas las capas, junto con su motivo, y al
  importar un seed tenerla cargada no cuenta como ajuste local distinto (D-110, D-142). Los motivos de los demás
  parámetros sí viajan: se muestran antes de exportar para revisarlos.
- **Los de esta versión** (`js/controls/meta4Parametros.js`, mismos nombres que el script):

| Parámetro | Norma | Control | Qué hace |
| --- | --- | --- | --- |
| `tope_proporcional_ingreso_baja` | no | 02 | Tope proporcional a los días (mes de 30) en el mes de ingreso o de baja. |
| `obra_social_en_dos_columnas` | automático | 02 | Suma el aporte ANSSAL a la obra social: sí, no, o lo decide el control con los datos del mes. |
| `cbu_en_numero_de_cuenta` | no | 06 | El CBU viene dentro del número de cuenta de 26 caracteres. |
| `acredita_por_cuil` | no | 06 | Una transferencia sin CBU es "falta cargar para migrar", no un error de pago: sale en un aviso (D-177). |
| `cuenta_sueldo_por_numero` | no | 06 | Sin CBU pero con banco y número de cuenta: probablemente explicado. Cuenta para revisar, porque puede haber exceptuados (D-177). |
| `cuenta_sueldo_excepciones` | ninguno | 06 | Legajos que la cuenta sueldo por número no explica. |
| `banco_maestro_es_pagador` | no | 06 | Cruza el banco del maestro con los 3 primeros dígitos del CBU. |
| `neto_por_concepto` | vacío (el 9000) | 01, 17 | El neto se paga por otro concepto. |
| `umbral_neto_pct` | 10 | 01 | Desde qué variación del neto habitual, en %, se marca al legajo. Sólo en la app: el script tiene el 20 fijo. |
| `columnas_negativas_por_diseno` | ninguna | 18 | Columnas que pueden quedar negativas. |
| `ausencias_en_liquidacion` | no | 18 | Los conceptos de días no trabajados, ausencia o inasistencia cuentan como ausencia para el presentismo. |

  `sin_acreditacion` (control 20) se guardaba sin usarse; desde el 2026-12-05 lo usa el 20 (§15.3).

- **Precargados en el seed del repo** (`hya-controles-config.seed.json`, `configVersion` 3), copiados de los
  `parametros_cliente.json` de la carpeta de Migraciones con motivos sin datos de personas: CAMPARI, FINADIET y DLA
  `tope_proporcional_ingreso_baja` (cliente); DLA y COPETRO empresas 01 y 02 `banco_maestro_es_pagador`; CARRIER
  empresa BA `cbu_en_numero_de_cuenta`, empresa TF `acredita_por_cuil` y `ausencias_en_liquidacion`; GSMA empresa GS
  `neto_por_concepto` 8450 (y `sin_acreditacion`); LOWSEDO empresas 01, 02 y 03 `cuenta_sueldo_por_numero`, empresa
  01 `banco_maestro_es_pagador`; TIM `cuenta_sueldo_por_numero` y `banco_maestro_es_pagador` (cliente). Al
  aplicar un seed, cada parámetro se decide por separado: entra el nuevo si nadie lo tocó, y si el analista lo cambió
  queda el suyo (D-150).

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
| `hist_empresas`: ID_SOCIEDAD | Siempre. | 07 (y el corte por empresa): separar un mismo número de legajo en dos sociedades. | No se separa, y lo dice. **[24/12/2026: el corte por empresa no los separa. Si un número está en dos sociedades en el mes, sus datos se toman juntos: se avisa y no sale en verde, en todos menos el 19. El pase sin superposición no se avisa; ver D-144. En 14 clientes reales no apareció ninguno; ver D-167]** |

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

El 03 y el 19 están portados de `correr_controles_v3.py` (`c03_sac`, `c19_parametros` y sus auxiliares) a
`js/controls/meta4PaqueteFiscal.js`. **El 13 y el 14 ya no siguen al script: desde el 05/12/2026 siguen el criterio
del Control IG de H&A** (decisión de Guille en la tarjeta: "Sí, copiar el control IG"). Leen el ZIP del F.572 que el
empleador baja de ARCA (`resultadosXML.zip`) y lo comparan contra lo importado en Meta4: ver §13.2 y §13.3. Los
cuatro entran a la pantalla del paquete igual que los demás: aparecen con su número, su estado (listo, listo con
menos, necesita un dato, no puede) y lo que no van a mirar. Ninguno usa parámetros del cliente, así que no se sumó
nada a `meta4Parametros.js` ni al seed.

| Control | Id | Unidad | Tablas que necesita | Tablas que mejoran el resultado |
| --- | --- | --- | --- | --- |
| 03 Aportes sobre SAC | `m4p_aportes_sac` | legajo | `acumulado_largo`, `conceptos`, `val_sociedad` (con la sociedad en el acumulado) | `fases_alta`, `formulas_vigentes` |
| 13 SIRADIG: deducciones | `m4p_siradig` | legajo | `siradig_deducciones`, `empleados` y el ZIP del F.572 (archivo del período) | `siradig_retenciones`, `fases_alta`; el ZIP del mes anterior, para decir qué cambió (D-229) |
| 14 Cargas de familia | `m4p_cargas_familia` | legajo | `acumulado_largo`, `conceptos`, `siradig_familiares`, `empleados` y el ZIP del F.572 (archivo del período) | `rl_fechas`, `fases_alta` |
| 19 Parámetros con vigencia | `m4p_parametros_vigencia` | parámetro (sociedad + concepto) | `acumulado_largo`, `val_sociedad` (con la sociedad en el acumulado) | `formulas_vigentes`, `conceptos`, `val_empresa`, `hist_empresas`, `rl_fechas` |

El lector del paquete reconoce ocho tablas más: `siradig_deducciones`, `siradig_familiares`, `siradig_retenciones`
(otros empleos, desde el 05/12), `siradig_anterior`, `siradig_familiares_anterior` (ya no la usa ningún control),
`rl_fechas`, `val_empresa` y `sociedades`. El 13 y el 14 usan además `empleados` (legajo y CUIL, §15).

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
  **[cambió el 24/12/2026: si los días vienen en más de una paga del mes y suman más de 180, el legajo sale «A confirmar» y el
  control no sale en verde. La cuenta no se corrige; ver D-144]** **[24/12/2026, D-167: si vienen iguales se cuentan una vez. El aviso queda para
  los distintos]**
  **[25/12/2026, D-179: las unidades de egreso van primero, el otro semestre sólo vale si el propio no trae nada, lo ya tomado en el semestre se
  descuenta del tope y un SAC sin días que entra en el tope es un aviso; ver §15.23]**
- **Contra qué se compara:** si la base tiene el SAC imponible (5820), contra ese importe. Si no, contra los aportes
  de las columnas de SAC (4992 jubilación 11 %, 4993 ley 19.032 3 %, 4994 obra social 3 %). Tolerancia: un peso.
- **Si en el mes nadie cobró SAC** el control dice que no hay nada que medir; no sale en verde.
- **Si la sociedad no tiene tope vigente** (no está o tiene dos valores) el control no corre, igual que en el
  script. Si el tope viene vacío tampoco corre; ahí el script lo toma como cero y marca a todos. Es distinto del 02 de la app, que sigue con las demás sociedades.

### 13.2 El 13 — SIRADIG: el F.572 de ARCA contra lo importado

Es el Control 1 del Control IG. Compara lo que cada empleado declaró en el F.572 —el ZIP que se baja de ARCA— con
lo que quedó importado en Meta4 (`siradig_deducciones`). **Mide la importación, no lo que Ganancias tomó:** no mira
las columnas de la liquidación ni recalcula topes.

**El ZIP** es un archivo del período (§15.2): se suelta en "Archivos del período", tal cual se baja, sin
descomprimir. Se pueden cargar varios (los clientes que bajan uno por mes cargan los del año). Sin el ZIP el control
queda en **"necesita un dato"**. Lo lee `js/parsers/siradigXmlParser.js`:

- Un XML por empleado. Con `<agenteRetencion>`, o con el nombre terminado en `_b.xml`, es **sección B**: el empleado
  eligió a otro empleador como agente de retención y no hay deducciones que tomar. El resto es sección A.
- **Una presentación por empleado:** juntando todos los ZIP, por CUIL queda la de número de presentación más alto. Si
  empatan una A y una B, la A. Dos presentaciones distintas del mismo empleado se avisan; el mismo XML en dos ZIP no.
- Sólo las presentaciones del año controlado; las de otro año se cuentan y se dicen.
- La fecha en que se bajó el ZIP es la fecha interna de sus archivos.
- Un importe que no viene es vacío, no cero. Del familiar se guarda el documento, la fecha de nacimiento y lo
  declarado; el nombre no. Tampoco el nombre del empleado.

**Quién es quién.** La identidad es el CUIL: la tabla `empleados` del paquete dice el CUIL de cada legajo. La empresa
de un legajo sale de `hist_empresas` (con empresas elegidas en la pantalla entran sólo los legajos que estuvieron en
ellas), **no** del `ID_EMPRESA` de las tablas del SIRADIG. De lo importado se toman sólo las filas del año
controlado.

**La presentación.** Se compara la fecha de la presentación del XML con la importada (`FEC_ULT_PRES`) y con la fecha
en que se importó (`FEC_PROCESO`):

| Qué pasa | Caso | Qué se hace con los rubros |
| --- | --- | --- |
| Es la misma presentación | — | se comparan |
| El empleado presentó después de la importación | "Posterior a la importación: reimportar" | se comparan |
| La importación es posterior y quedó una presentación más vieja | "Importó una presentación vieja" | se comparan |
| Meta4 tiene una presentación más nueva y el ZIP se bajó antes de la importación | "El ZIP es más viejo que la importación" | **sin comparar** |
| Meta4 tiene una presentación más nueva (sin saber cuándo se bajó el ZIP, o se bajó después) | "Meta4 tiene una presentación más nueva que el ZIP" | **sin comparar** |
| La presentación importada es más vieja que la de la importación anterior (`siradig_anterior`) | "La importación retrocedió respecto de la anterior" | — |

"Sin comparar" se muestra como hallazgo, nunca como coincidencia: hay que conseguir la bajada que se usó. No cuenta
como legajo para revisar y deja el control en amarillo (Guille, 06/12/2026).

**[cambió el 24/12/2026: con varias importaciones del mismo legajo vale la de `FEC_PROCESO` más nueva. Dos con la misma fecha y
distintos importes quedan sin comparar; ver D-144]**

**Los rubros.** Total del año de cada tipo de deducción de ARCA contra la suma de sus columnas en Meta4, con **un
peso de tolerancia** (es una copia, no una medición con margen). La tabla está en `js/controls/siradigArca.js`:

| Tipo de ARCA | Columna de Meta4 | Tipo de ARCA | Columna de Meta4 |
| --- | --- | --- | --- |
| 1 Cuotas médico-asistenciales | `CUOTMED` | 21 Indumentaria y equipamiento | `INDUMEN` |
| 2 Seguro por muerte | `SEGVIDA` | 22 Alquiler, inquilinos 40 % | `ALQUILER` |
| 3 Donaciones | `DONAC` | 23 Seguros mixtos | `SEGMIX` |
| 4 Intereses hipotecarios | `HIPOT` | 24 Seguro de retiro privado | `SEGRETPRIV` |
| 5 Sepelio | `SEPEL` | 25 Fondos comunes de retiro | `FONDCOMINV` |
| 7 Gastos médicos | `HONOR` | 32 Gastos de educación | `GTOSEDU` |
| 8 Personal doméstico | `PERDOM` | 33 Alquiler, inquilinos 10 % | `ALQINQUI` |
| 9 Aportes a SGR | `SOCGAR` | 34 Alquiler, propietarios | `ALQPROP` |
| 10 Vehículos de corredores | `AMORT` | 99 Otras deducciones | `ANSES` + `CAJAS` + `OTRAS` |
| 11 Gastos de representación | `VIATICOS` | | |

- Una diferencia con la misma fecha de presentación de los dos lados sale como "Posible rectificación del mismo
  día"; con fechas distintas, "Importe distinto".
- Un tipo de ARCA que no está en la tabla, y un importe en una columna de Meta4 sin rubro medido (`ACTORES`,
  `CAJ_COMP_PREV`, `FOND_COMP_PREV`, `BENEF`, `BENEF_NO`, `IMPCYDSINCBU`), salen sin comparar.
- **Los tipos 11 y 25, y los motivos 4, 5, 6 y 9 del tipo 99, no se deducen en 2026:** se avisa, y lo importado se
  compara igual. El aviso no cuenta para el semáforo. Un año sin esa lista lo dice.
- **Otros empleos** (ganancia bruta, SAC y retención de Ganancias): lo declarado contra `siradig_retenciones`. Si el
  paquete no trae la tabla, quien declaró otros empleos sale marcado "sin comparar" (como en el Control IG): el 13
  no sale en verde sin haberlos medido.

**Quién está de un solo lado.**

| Caso | Sale como |
| --- | --- |
| Presentó, está activo y Meta4 no tiene nada importado | marcado: "No quedó importado" |
| Presentó, tiene baja al cierre del mes y no quedó importado | aviso |
| Está importado en Meta4 y no figura en ningún ZIP | marcado: "Sin presentación en el ZIP" |
| Eligió otro agente (sección B) y Meta4 le tiene deducciones importadas | marcado |
| Eligió otro agente y no tiene deducciones importadas | aviso |
| El ZIP trae un CUIL que no es de ningún legajo | **fuera de la cuenta de legajos**; el control sale en rojo |

Quien no tiene formulario de ningún lado no entra al control. "Activo" es no tener baja registrada al cierre del
período (`fases_alta`); sin esa tabla todos cuentan como activos.

**Cuenta y semáforo.** La unidad es el legajo: evaluados son los que tienen formulario de algún lado. Marcados, los
que tienen una diferencia o un caso de un solo lado. El color sale del porcentaje de legajos marcados, como en el
resto de la app (Guille, 06/12/2026). Un legajo que sólo tiene algo sin comparar se muestra, no cuenta como marcado
y deja el control en amarillo; en el 14 vale lo mismo. El CUIL que Meta4 no conoce no tiene legajo que contar: se informa aparte y
pinta rojo por sí solo. Un archivo que no se pudo leer impide el verde.

### 13.3 El 14 — Cargas de familia

Sigue el control de cargas de familia del Control IG, en dos partes. Usa el mismo ZIP y la misma elección de
presentación que el 13.

**(a) Familiar por familiar.** Lo declarado en el F.572 contra lo importado en `siradig_familiares`: parentesco,
mes desde, mes hasta y porcentaje.

- El familiar se busca por su documento si el paquete lo trae (columna `CUIL_F`); si no, por la fecha de nacimiento
  (`FEC_NAC`); si no hay ninguna de las dos, por lo declarado.
- Meta4 guarda el parentesco con una letra (`C`, `H`, `HI`) y ARCA con un código; se comparan por categoría.
- Casos: "Carga no importada", "Carga en Meta4 que no está en el XML", "Carga distinta".
  **[cambió el 24/12/2026: el 103 importado con el mismo número y los mismos datos sale como aviso y no cuenta para el
  semáforo; ver D-144]**
- **"Quedó el número de ARCA, no la letra":** la carga coincide pero Meta4 guardó el código de ARCA. Se marca,
  porque Meta4 no la va a computar.
- Si Meta4 tiene una presentación más nueva que el ZIP (§13.2), las cargas quedan sin comparar.

**(b) El importe.** Lo que corresponde por lo declarado, contra la deducción computada en la última paga del mes
(es acumulada del año: no se suman las pagas). Cónyuge: conceptos 5055/5054. Hijos: 5057/5056 más "otras cargas"
(5059/5058), como hace el Control IG. **Un peso de tolerancia.**

- **Parentesco, por el código de ARCA:** 1 y 51 cónyuge; 3 y 30 hijo; 31 y 32 hijo incapacitado para el trabajo.
  El 103 (hijo de 18 a 24 años) no es carga: no suma importe. Un código que no está en la tabla es desconocido:
  el importe no se calcula y el legajo se marca.
- **Tabla de ARCA del año** (`CARGAS_POR_ANIO` en `js/controls/siradigArca.js`): los importes acumulados que
  publica ARCA para el art. 30. Importe de una carga = acumulado al mes hasta, menos el acumulado al mes anterior
  al mes desde, por su porcentaje. Para 2026, a noviembre: cónyuge 4.788.200,27; hijo 2.414.706,87; hijo
  incapacitado 4.829.413,73. **Un año sin tabla no se calcula:** `[FALTA: tabla ARCA del año]`, el control lo dice y
  no sale en verde. Ya no se usan los parámetros 655 y 657 de la sociedad.
- **Meses:** hasta el mes de la fecha de pago de Ganancias de la paga (`FECHA_PAGO_IG_ST`, en `rl_fechas`). Sin esa
  tabla se usa el mes del pago y se avisa.
- **Liquidación final:** si la fecha de baja cae en el mes fiscal o en el mes del pago, y no es anterior al alta,
  se usa la tabla anual por los meses declarados sobre doce (2026: cónyuge 5.669.323,06; hijo 2.859.060,31; hijo
  incapacitado 5.718.120,60).
- Deducción computada a quien no está en el ZIP, o a quien eligió otro agente: se marca.
- **No hay zona patagónica.** El incremento del 22 % no existe desde el período fiscal 2024 (Ley 27.743): ARCA
  publica una sola tabla nacional.

La unidad es el legajo: entran los que declararon cargas, los que las tienen importadas y los que tienen deducción
computada en el mes.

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
  pide ni se cuenta. El que empieza después del mes tampoco, y una nota dice desde cuándo.
- **Un hueco en el que no cayó ninguna paga** y **un parámetro que ninguna fórmula usa** se muestran como aviso y
  no cuentan para el semáforo.
- **Avisa sin frenar:** el semáforo del 19 nunca pasa de amarillo, como el 16.
- Una fila con el `VALOR` vacío cuenta para saber si hay vigencia, pero no para comparar valores.
- **A quién afecta (D-245, 30/12):** con las fórmulas vigentes, cada fila marcada guarda `impacto` (concepto que lo lee, qué hace y legajos).
  Sin valor y con un «a nadie» seguro, sale como aviso «Nadie lo usó» y no cuenta. Sin fórmulas, se marca como antes.

### 13.5 Lo que el paquete no trae hoy

- **`siradig_anterior`** (la importación anterior del SIRADIG): no vino en ningún paquete. Si viene, el 13 mira si la
  presentación importada retrocedió; si no viene, no se reclama (D-229). Qué cambió de un mes a otro sale de los dos ZIP. `siradig_familiares_anterior` ya no se usa.
- **El documento del familiar** (`CUIL_F`) en `siradig_familiares`: la columna `CUIL` que baja el portero es la del
  empleado. El 14 empareja por la fecha de nacimiento.
- **`sociedades`** (los nombres): el 19 no puede decir si una sociedad sin legajos es la de cierre anual o un modelo.
- **`val_empresa` sin `ID_SOCIEDAD` ni `ID_TIPO_APLICACION`:** el 19 controla sólo los parámetros por sociedad y lo
  dice. Lo cargado por empresa lo usa para no marcar un hueco que está cubierto ahí (D-199).
- **`rl_fechas` y `formulas_vigentes`** no vienen en los paquetes viejos: el 14 cuenta los meses hasta el mes del
  pago y el 19 controla todos los parámetros.
- **`empleados`** (legajo y CUIL) no viene en los paquetes anteriores al 05/12/2026: sin ella el 13 y el 14 no
  corren y piden el paquete de nuevo.

### 13.6 Comparación con el script

Corrido con `scripts/correr-paquete-local.mjs` sobre los paquetes de PIANO de noviembre de 2026 (mensual) y junio de
2026 (SAC), contra el resultado del script v3 de los mismos meses. En los cuatro controles y en los dos meses la app
marca el mismo conjunto que el script, con los mismos textos.

| Control | Noviembre (mensual) | Junio (SAC) |
| --- | --- | --- |
| 03 | Nadie cobró SAC: "nada que medir" en los dos | Mismos legajos evaluados, ninguno marcado |
| 13 | Ya no se compara con el script: ver abajo | — |
| 14 | Ya no se compara con el script: ver abajo | — |
| 19 | Los mismos dos parámetros marcados y las mismas notas | Los mismos dos parámetros marcados |

Lo que se muestra distinto, sin cambiar qué se marca:

- El 19 cuenta sociedad + concepto; el script cuenta conceptos.

**El 13 y el 14 contra el Control IG (05/12/2026).** Se corrieron sobre el paquete de PIANO de noviembre de 2026 con
tres ZIP reales del F.572 (el de noviembre y, para ejercitar el ZIP viejo, los de octubre y junio), y sobre las
mismas entradas se corrieron las funciones del Control IG (`correr` del Control 1 y `cargasDesdeXml` del Control 4):

| ZIP | 13: legajos marcados (app = Control IG) | 14: legajos marcados (app = Control IG) | Importe de cargas |
| --- | --- | --- | --- |
| Noviembre | ninguno de 6, el mismo conjunto | ninguno de 4, el mismo conjunto | igual en los 4 |
| Octubre | 4 de 6, el mismo conjunto (ZIP más viejo que la importación) | 3 de 4, el mismo conjunto | igual en los 4 |
| Junio | 5 de 6, el mismo conjunto | 4 de 4, el mismo conjunto | igual en los 3 comparables |

Lo que se muestra distinto, sin cambiar qué se marca:

- El Control 1 del Control IG junta deducciones y cargas en una pantalla; acá las deducciones van en el 13 y las
  cargas en el 14.
- El semáforo sale del porcentaje de legajos marcados, como en el resto de la app (decisión de Guille del
  06/12/2026). "Sin comparar" es amarillo, como en el Control IG; ahí cualquier diferencia es rojo.
- Para correr el Control IG sobre el paquete hubo que darle el documento del familiar, que el paquete no trae: se
  tomó del propio XML por la fecha de nacimiento.

### 13.7 Decisiones del port

- El 03 sin tope no corre (como el script), a diferencia del 02 de la app.
- En el 19, una fila con el valor vacío cuenta para la vigencia pero no para comparar valores: dos filas del mismo
  período, una con 3 y otra vacía, no se marcan (el script las marca como 0 contra 3). La nota nombra sociedad y
  concepto de esas filas para que se revisen.
- En el 19, los huecos sin efecto y los parámetros sin uso salen como filas de aviso, además de la nota.
- Unidad nueva en la pantalla de resultados: "parámetro".

Del 13 y el 14 con el criterio del Control IG (05/12/2026):

- **Sin el ZIP, "necesita un dato"** y no "listo con menos": sin el F.572 no hay contra qué comparar.
- **Se sacó la lógica anterior:** la comparación contra las columnas `JUR_*` de la liquidación por importe, los
  valores 655 y 657 de la sociedad, la tolerancia de un centavo, las reglas de seguros repetidos, servicio doméstico
  topeado y honorarios al 40 %, y la importación anterior de familiares. El Control IG no hace nada de eso en estos
  dos controles. De la importación anterior queda sólo el chequeo de retroceso del 13, que el Control IG sí hace.
- **Lo que no se puede comparar sale marcado** (legajo para revisar), no como aviso: no cuenta como coincidencia.
- **Avisos que no cuentan para el semáforo:** otro agente sin deducciones importadas, no importado con baja, rubro
  que no se deduce en el año, dos presentaciones en los ZIP, otra importación en otra empresa.
- **El CUIL que Meta4 no conoce pinta rojo** aunque no haya legajos marcados (en el Control IG es aviso grave).
- **Un CUIL con más de un legajo:** se compara contra el que tiene la importación más nueva.
- **Dos importaciones del mismo legajo con distinto `ID_EMPRESA` en la tabla del SIRADIG:** se compara contra la de
  la empresa elegida en la pantalla si es una sola; si no, contra la más reciente. La otra se avisa.
- **La fecha de bajada del ZIP** se lee como hora local (el Control IG la pasa a UTC, y cerca de la medianoche puede
  correrla un día).
- **En el 14, un parentesco desconocido deja al legajo sin importe** (el Control IG calcula el resto de las cargas
  y lo deja como faltante).
- **En el 14, sin fecha de pago de Ganancias se usa el mes del pago y se avisa** (criterio de Guille del
  04/12/2026); el Control IG no calcula.
- **Lo computado suma los conceptos sobre remunerativo y sobre no remunerativo** (5055 + 5054, 5057 + 5056,
  5059 + 5058), como ya hacía la app; el Control IG lee una sola columna de cada uno.

Diferencias con el Control IG que quedan a propósito, y que cambian el resultado en algunos casos:

- **Los ZIP de empresas distintas se juntan.** El Control IG separa los ZIP por empresa y elige la presentación de
  cada empleado dentro de su empresa. La app junta todo lo cargado y elige por CUIL. Por eso la ayuda del casillero
  dice que no se mezclen ZIP de empresas distintas: a un cedido que presentó en las dos le quedaría una sola.
- **La liquidación final va siempre con la tabla anual.** En el Control IG es una opción por empresa (tabla anual o
  la del mes), con una excepción para el pase dentro del grupo. La app no tiene esa opción.
- **La paga de referencia del 14** es la última del mes que tiene valor en las columnas de cargas, prefiriendo las
  imputadas al mes controlado. El Control IG toma la última corrida del mes.
- **El año de la fecha de pago de Ganancias.** Si es posterior al año controlado, la app cuenta doce meses; y para
  reconocer una liquidación final por el mes fiscal exige que la baja sea del mismo año. El Control IG mira sólo el
  mes de cada fecha.
- **El color.** En la app sale del umbral del semáforo: una diferencia en cien legajos es amarillo. En el Control IG
  cualquier diferencia es rojo.

Preguntas que eran abiertas, contestadas por Guille el 06/12/2026:

1. **El hijo de 18 a 24 años (código 103)** declarado y no importado: se marca "Carga no importada" ("es un
   error"). No suma importe.
2. **El documento del familiar:** por ahora alcanza con la fecha de nacimiento; no se le pide al portero. ARCA ya
   limita la carga cuando el hijo cumple la edad o deja de ser declarable.
3. **El color:** el de la app (umbral del semáforo). "Sin comparar" va en amarillo: se muestra como hallazgo, no
   cuenta como legajo para revisar y deja el control sin verde.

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
- Si ni la novedad ni ninguno de ésos se guarda en el acumulado (PGI: indicador → precio de la guardia → guardia
  pasiva), se sigue a los que usan a ésos hasta uno que se guarde, y la observación dice por dónde se llegó. Con uno
  guardado no se sigue: taparía una novedad sin liquidar (D-170).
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
- También es un aviso por concepto el valor que no coincide con lo liquidado en **ningún** legajo, si la fórmula
  vigente lo calcula con otros conceptos y sin el valor cargado, y son al menos tres legajos cargados desde antes
  del mes. Cada legajo conserva su fila, sin marca; los cargados en el mes se marcan (D-174, no está en el script).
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
  **[cambió el 24/12/2026: el legajo contabilizado sin ninguna paga en el paquete sale para revisar. Afuera queda sólo quien se
  comprueba que es de otra empresa. Las líneas sin legajo se cuentan aparte y no cambian el color; ver D-144]**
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
  **[24/12/2026: al 22 se le suma el contabilizado sin paga; ver §14.1 y D-144]**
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

## 15. Controles 08, 10, 12 y 20 (05/12/2026)

Los cinco ids salen de `correr_entregables_v3.py`: 08, 12 (base) y 20 se portaron de la versión "entregables-8";
10 y 12 (planilla) se portaron de la 8 y se actualizaron el mismo día a la "entregables-9" (el diff e-8 → e-9
del script sólo toca la lectura de la planilla y el cruce con ella, no el 08, el 12 base ni el 20). Con éstos la
pantalla del paquete tiene **21 controles**; todavía no están el 15 (SICORE) y el 21 (recibos).

| Control | Id | Módulo | Unidad |
|---|---|---|---|
| 08 Contribuciones: ART, seguro de vida y sindicales | `m4p_contribuciones` | `meta4PaqueteContribuciones.js` | legajo |
| 12 Ausentismo cargado contra liquidado (mitad base) | `m4p_ausentismo` | `meta4PaqueteAusentismo.js` | legajo |
| 10 Planilla de novedades del cliente contra lo cargado | `m4p_planilla_novedades` | `meta4PaquetePlanillas.js` | legajo |
| 12 Ausencias de la planilla del cliente (mitad planilla) | `m4p_planilla_ausencias` | `meta4PaquetePlanillas.js` | legajo |
| 20 Acreditación bancaria | `m4p_acreditacion` | `meta4PaqueteAcreditacion.js` | legajo (comparación por paga) |

Ninguno importa a `meta4Paquete.js`: ese archivo los envuelve (`deOtroArchivo`, necesidades, títulos, columnas,
resumen) y les presta la pantalla de resultados. Datos del formato de planillas por cliente:
`js/controls/meta4PlanillasFormatos.js` (copia de `planillas_novedades.json` del script). Tests: uno por módulo
más `tests/meta4PaqueteArchivosPeriodo.test.js` (el cableado: estados, archivos, semáforo, parámetros); todos
en la cadena de `npm run test:unit`.

### 15.1 Qué hace cada uno

**08 Contribuciones** (`c08_contribuciones`). Respuesta 1 de Guille (anexo §5): por ahora ART, seguro de vida
obligatorio y sindicales; el resto de las contribuciones queda en 08b. Cuatro miradas sobre las pagas del mes,
siempre por paga (legajo, fecha de pago, imputación):
- *Cambios.* Porcentajes y fijos de contribuciones que la base guarda en cada paga, reconocidos por el nombre.
  Avisa el valor general que cambia de un mes al otro (una vez, sin legajo; "explicado" si es lo cargado en Meta4
  para el mes); el legajo que cambia el suyo; el legajo nuevo que entra con uno distinto del que tiene al menos el
  80 %; el fijo que tenía el mes anterior y no tiene. El que ya venía distinto y sigue igual va a una nota.
- *Contra lo cargado en Meta4* (`val_empresa` y `val_sociedad`; la empresa gana). ART fija y seguro de vida:
  importe de la paga contra el valor vigente a la fecha de pago, al centavo. ART variable: por la fórmula de cada
  concepto (`formulas_vigentes`: base y divisor). Sin fórmula: sobre la remuneración imponible para
  contribuciones (base supuesta), con la escala deducida de las pagas y un peso de tolerancia; sólo en esta
  rama, la fila lleva la pista "se cierra si a la base se le suma X".
- *Sindical.* Conceptos liquidados cuya fórmula es "base por valor dividido divisor", "valor fijo", el porcentaje
  por una variable, la cuenta directa en el acaba o el porcentaje escrito como número, contra el valor del
  convenio vigente del legajo (`val_convenio`, `hist_convenios`) o el de su sindicato (`val_sindicato`,
  `hist_sindicato`). Cambio del valor de un convenio de un mes al otro. Cuota solidaria: fórmula "si #R = 1
  entonces valor = 0" liquidada con la excepción vigente = para revisar; el importe no se recalcula.
- *Seguro de vida obligatorio:* legajo liquidado sin el concepto en el mes ("probablemente real"). También si el
  concepto se llama «Seguro Obligatorio» a secas (AYSA).
- *Sin ninguna ART:* una nota cuenta a los legajos sin ART fija ni variable cuya sociedad tiene valores cargados. No
  cambia el color: falta confirmar si es a propósito.
Una fila por **hallazgo**, no por comparación (lo comparado y cerrado va contado en las notas). Partes que
informa: `cambios`, `art_fija`, `seguro_vida`, `art_variable`, `sindical`, `seguro_vida_falta`, cada una
"corrió", "corrió con menos", "no aplica" o "no corrió".

**12 mitad base, ausentismo cargado contra liquidado** (entregables-8). Toma las novedades de ausencia
cargadas en Meta4 (`val_incidencia`) con vigencia que toca el mes y compara la cantidad (días u horas), por
legajo y novedad, contra lo que la liquidación tomó de ese concepto en las pagas imputadas al mes, con cualquier
fecha de pago. Una novedad es "de ausencia" por el nombre del concepto (enfermedad, faltas, licencias, accidente,
permiso, examen, mudanza, maternidad, suspensión, duelo...); vacaciones queda afuera (la mira el 05), igual que
indemnizaciones y subsidios. Marca cuatro cosas:
- ausencia cargada que la liquidación no tomó ("probablemente real"), o cargada a un legajo sin pagas del mes;
- ausencia liquidada sin novedad cargada: "probablemente explicada" si el legajo tiene en `ausentismos` una
  licencia del mismo tipo (una palabra de 5 letras o más del tipo está en el nombre del concepto);
- cantidad cargada distinta de la liquidada (tolerancia un centavo);
  **[cambió el 24/12/2026: si la ausencia cruza de mes se compara en todos los meses que toca. Si cierra es «probablemente
  explicado». Si el mes cierra y en total se liquidó más que lo cargado, es un aviso; ver D-144 y D-167. En los paquetes reales mirados
  ninguna novedad cruza de mes: la licencia prolongada se carga en una por mes]**
- ausencia liquidada sin el importe con que se liquida siempre.
*Con qué se liquida cada novedad* se deduce de la historia del acumulado: conceptos que aparecen en el 90 % o
más de las pagas con la novedad y en el 5 % o menos de las demás, con al menos 5 pagas con la novedad. De ésos se
exige sólo el de importe; un contador de días u horas no alcanza. Con menos de 5 pagas la nota dice "historia
insuficiente" y no se exige nada. Las novedades que se liquidan siempre juntas cuentan como una: la principal es
la que más filas tiene en toda la tabla de novedades; las demás no se comparan y la nota las nombra.

**10 Planilla de novedades** (`c10_planilla`). Compara lo que el cliente mandó en su planilla contra lo
**cargado** en Meta4 (`val_incidencia`), por legajo y concepto: suma de la planilla contra suma de las novedades
con vigencia que toca el mes (el criterio del 09). Lo cargado contra lo liquidado sigue siendo el 09. Marca: en la
planilla y no cargado (aclara si el legajo ya era baja); cargado con otro valor; cargado sin estar en la planilla
(sólo en conceptos que la planilla cubre); cargado con el pedido en texto libre (el libro nombra al legajo y al
código en otra parte: "probablemente explicado", con hoja y fila); novedad con fecha de imputación de otro mes que
no está cargada a esa fecha; legajo de la planilla que no está en Meta4. Una celda que sólo marca la novedad
(SI) se compara contra "hay carga".
- **Legajo que ya era baja** (respuesta 2 de Guille del 05/12, regla para todos los clientes): si todas las fases
  de alta del legajo tienen baja anterior al día 1 del mes, la novedad no cargada sale "probablemente explicado:
  no aplica a esta liquidación, el legajo es baja del DD/MM/AAAA" (sigue contando como legajo con alerta). Si hay
  algo cargado con otro valor, queda para revisar y el texto dice la baja. Activo, baja dentro del mes, reingreso
  con una fase abierta, fecha de baja ilegible o paquete sin `fases_alta`: para revisar como siempre.
- **Cómo se lee la planilla.** Sólo con el formato escrito para el cliente en `meta4PlanillasFormatos.js`.
  FINADIET (tres: la plantilla general, "novedades de una baja" —una sola persona, el legajo en una celda fija— y
  "anticipo de comisiones", columna sin código mapeada al 2999), COPETRO (ancho; quincenas, mensual de planta,
  confidencial), CAMPARI (varias hojas, SI/NO/X) y PIANO (sin códigos: columnas mapeadas a mano, número de
  empleado → legajo desde la hoja SALARIOS, bono × 13/12 y feriado en horas / 8). GSMA sigue sin formato
  (`[FALTA: de dónde sale la equivalencia entre el Employee ID del cliente y el legajo de Meta4]`)
  **[cambió el 07/12/2026: GSMA tiene formato, ver 15.10]**. Un cliente
  nuevo es un bloque nuevo en el archivo; deuda: editor en pantalla.
- **Lo que no se adivina nunca:** cliente sin formato → no corre; archivo que no coincide con ningún formato →
  aviso, no se lee; encabezado o columna que cambió → "se esperaba X y se encontró Y"; columna con datos y sin
  concepto, texto que el formato no contempla, legajo ilegible, empleado sin equivalencia, mes de la planilla
  distinto del de la corrida → aviso.
  **[24/12/2026: también una hoja con una tabla que el formato no contempla, salvo las de `hojas_ignoradas`, y una fila con
  novedad y sin legajo; ver D-144]**

**12 mitad planilla** (`c12_planilla`). El mismo cruce que el 10, sólo sobre las columnas o conceptos que el
formato marca como ausencia, y además compara el desde y el hasta cuando la planilla los trae (contra la
vigencia cargada y contra `ausentismos`). Sin vacaciones salvo que el parámetro las incluya.
**[cambió el 07/12/2026: con los valores por defecto las vacaciones de la planilla sí se miran acá, las fechas no se comparan y el 10 ya no cruza estas ausencias; ver 15.10]** El detalle de los
avisos de lectura no se repite: hay una fila que remite al 10.

**20 Acreditación bancaria** (`leer_acreditaciones` y `c20_acreditacion`). Primer control del paquete que
compara contra el archivo que se le manda al banco (uno o varios: quincenas, varios bancos).
- Reconoce el banco **por la forma** (largo del renglón y cómo empieza), no por el nombre: PAY 1023 (Piano),
  Santander 650, BBVA 250, Provincia 100, Credicoop 173, y CUIL + importe separados por tabulación (Campari, sin
  CBU). Un Excel se lee por encabezados (legajo o CUIL, importe; CBU opcional). El mismo archivo subido dos veces
  se cuenta una.
- Un archivo no reconocido o ilegible no se ignora: dice qué se esperaba y qué se encontró. Si ninguno se pudo
  leer, el control no corre; si alguno sí, corre y cada archivo sin controlar sale como alerta sin legajo.
  **[24/12/2026: tampoco se lee un TXT con un renglón de otro largo o vuelto a guardar en otra codificación, salvo el de Santander que sólo
  perdió los espacios del final. Si la fecha del
  archivo (Santander, BBVA) parece de otro mes, compara igual, avisa y no sale en verde; ver D-144]**
- Controla cada archivo contra su registro de control del final (cantidad y total); uno que debería traerlo y no
  lo trae puede estar cortado: se avisa.
- Asigna cada renglón a un legajo por CUIL (tabla `empleados`) y, si no, por el legajo del renglón (sin ceros
  adelante, como el script, sea cual sea la clave del cliente).
  **[cambió el 24/12/2026: si el CUIL tiene varios legajos vale el del renglón, y si no lo trae, el que tenga una paga con ese
  neto; ver D-144]**
- Empareja, por legajo, cada renglón con una paga (neto por fecha de pago, mayor que cero): uno a uno por
  importe; una paga y dos o más renglones que la suman es una cuenta partida; tantos renglones como pagas son
  importes distintos (hallazgo con la diferencia). Lo que sobra se busca en pagas de otros meses ("¿pago repetido
  o de otro mes?"; cada paga explica un solo renglón). **Esa búsqueda, y el legajo "que está en la base", miran
  sólo las pagas desde dos meses antes del período, igual que el script.**
  **[cambió el 25/12/2026: con tantos renglones como pagas (o menos), antes de tomarlos como importes distintos se prueba si son
  las partes de una sola, por fecha y suma justa; ver D-205]**
- CBU del renglón, sólo en las posiciones que trae el archivo, contra los vigentes del legajo a la fecha de pago
  (`datos_pago`). Acreditado en la cuenta en dólares (forma de pago con `$`) es un hallazgo. El CBU nunca se
  muestra entero: últimos 4 dígitos y en qué posiciones difiere.
- Neto del mes sin acreditación: por legajo si la paga está en algún archivo; una sola fila si la paga entera no
  está en ninguno. Las pagas de una empresa con `sin_acreditacion` no se esperan en los archivos.
- Tolerancia: un centavo por acreditación, un peso en PAY 1023 (manda pesos enteros). Es del formato, no del
  cliente. El resultado queda en pantalla: no se genera ningún archivo para Finanzas (D-020).

### 15.2 La zona "Archivos del período"

> **Desde el 24/12/2026 (D-137)** los archivos también se sueltan en la zona de arriba, junto con la carpeta, y cada control que
> espera uno tiene su botón. El control que espera un archivo arranca tildado: si se corre sin él, entra como «sin controlar».

La pantalla del paquete tiene una zona nueva con un casillero por tipo de archivo que no viene en el paquete:
la **planilla del cliente** (Excel; se pueden soltar varias: quincenas, V1 y V2, la planilla de una baja), el
**archivo del banco** (TXT o Excel; uno por quincena o por banco) y, desde el 05/12/2026, el **ZIP del F.572 de
ARCA** que usan el 13 y el 14 (§13.2; uno o varios, declarado en `ARCHIVOS_FISCAL` de `meta4PaqueteFiscal.js`). `ARCHIVOS_PERIODO` en `meta4Paquete.js` los
declara; cada control dice cuáles pide en `NECESIDADES[id].archivos`.
- **Sin el archivo, el control queda en "necesita un dato"** (el cuarto estado, el mismo del concepto del neto),
  con la línea "Falta cargar en «Archivos del período»: …". Al cargarlo pasa a listo y arranca tildado. Si
  además falta una tabla del paquete, es "no puede": no se pide el archivo antes que la tabla.
- Los archivos se leen en el navegador y **los bytes no se guardan**: en la corrida sólo quedan los resultados,
  que llevan legajos e importes como los de cualquier control. Con otro paquete hay que volver a cargarlos (son
  de un paquete y de un período). Uno con el mismo nombre reemplaza al anterior.
- `evaluarNecesidades(controlId, carga, paquete, period, archivos)` devuelve además `faltanArchivos`; `mapping`
  lleva `archivos` y `clientCode` (cada cliente tiene su formato de planilla).
- `scripts/correr-paquete-local.mjs` acepta `--planilla`, `--acreditacion`, `--siradig` (archivo o carpeta) y `--solo`.
  Sin esos archivos, 10, 12 de planilla y 20 salen "no corrió".

### 15.3 Parámetros

| Parámetro | Control | Tipo | Valor general |
|---|---|---|---|
| `sindical_convenio_antes_que_sindicato` | 08 | bool | no: el valor sindical sale primero del sindicato del legajo y después de su convenio (deducido de una base, decidido el 05/12 sin Guille: a revisar) |
| `no_son_ausencia` | 12 base | `columnas` (texto) | vacío: números de concepto que por el nombre parecen ausencia y no lo son (a revisar) |
| `ausencias_en_liquidacion` | 12 base (ya existía; antes sólo el 18) | bool | no; en "sí", una ausencia liquidada sin novedad cargada sigue saliendo, sugerida "explicado" y marcada específica del cliente |
| `planilla_versiones` | 10 y 12 planilla | **`opcion`** | `se_suman`; FINADIET `la_ultima_reemplaza` (confirmado por Guille el 05/12) |
| `planilla_leer_debajo_del_total` | 10 y 12 planilla | bool | sí (confirmado por Guille el 05/12) |
| `planilla_ausencias_incluyen_vacaciones` | 12 planilla | bool | no (a revisar) **[desde el 07/12/2026: sí, confirmado por Guille; ver 15.10]** |
| `planilla_comparar_fechas_ausencia` | 12 planilla | bool | sí; PIANO no (a revisar) **[desde el 07/12/2026: no para todos los clientes, confirmado por Guille; ver 15.10]** |
| `planilla_no_son_ausencia` | 12 planilla | **`conceptos`** (lista de enteros) | vacío; COPETRO `[1091, 4530]` (a revisar) **[desde el 07/12/2026 COPETRO está confirmado y el parámetro también lo lee el 10; ver 15.10]** |
| `sin_acreditacion` | 20 | bool | no; empresa GS de GSMA en sí (seed). **Ahora lo usa el 20**; hasta el 04/12 se guardaba y no se leía |
| `neto_por_concepto` | 20 (se suma a 01, 06, 17 y 22) | concepto | el 9000; por empresa del legajo |

- Los módulos 08, 12 y planillas definen sus parámetros junto al cálculo (`PARAMETROS_*`) y `meta4Parametros.js`
  los suma a `PARAM_DEFS` con `Object.assign`: la pantalla, el seed y la resolución los tratan como a los demás.
  `parametroValido` y el editor conocen dos tipos nuevos: **`opcion`** (una de `opciones`, se elige en una lista) y
  **`conceptos`** (números de concepto separados por coma). `PARAMS_OTROS_CONTROLES` quedó vacío.
- Los cinco `planilla_*` (seis desde el 07/12/2026: se sumó `planilla_ausencias_en_planilla_novedades`, ver 15.10) llevan el prefijo porque `no_son_ausencia` ya era del 12 base con otro sentido; el
  nombre del script queda en `criterio`. Son **parámetros distintos**: uno para la mitad base y otro para la
  planilla (ver 15.8).
- Para las planillas, el valor por cliente que trae el archivo de formatos es la **semilla**; lo que se cargue en
  la pantalla gana sobre todo, incluso sobre el criterio de un formato puntual. Mientras nadie cargue nada, vale
  la semilla del cliente y no el valor general. Si el texto del criterio dice "Confirmado por Guille", sale sin
  la marca "a revisar".
- Se leen en la capa del cliente, no por empresa del legajo (deciden cómo se lee el archivo, antes de saber de
  quién es cada fila), salvo `sindical_convenio_antes_que_sindicato` y `neto_por_concepto`, que sí van por la
  empresa del legajo.
- No son parámetro, quedan como criterio del control: el 80 %, las tolerancias, el reconocimiento por nombre y la
  escala de la ART (08); el 90 % / 5 % / 5 pagas (12); las cuentas de PIANO (parte del formato).

### 15.4 Estados y unidades

- Unidad: **legajo** en los cinco (`unitsTotal` = legajos mirados, `unitsWithDiff` = legajos con hallazgo). En el
  20 la comparación es por paga (legajo + fecha de pago): dos quincenas son dos acreditaciones, una excepción de
  la misma familia que el 11 (D-021); lo que se suma por legajo es la cuenta partida.
- Lo que no es de un legajo va en `fueraDeLegajo`: se dice en el titular y en las notas, y el control no sale
  verde (piso amarillo). Ejemplos: 08, un cambio general sin confirmar, pagas sin valor vigente, pagas sin
  convenio, una parte que se liquida y no se pudo recalcular por falta de tabla; 10 y 12, avisos de lectura,
  filas debajo del total no leídas, legajos sin empresa; 20, archivos sin controlar, cola que no coincide,
  archivo sin cola, renglones de alguien que no está en la base, pagas enteras sin archivo.
- **Ningún legajo se pudo comparar → rojo** (criterio de Guille del 05/12; `sinComparables`, que `summarizeM4p`
  traduce a `semaforoFloor: 'error'`). Es distinto de "no hay nada que medir": el 12 base sin ausencias cargadas
  ni liquidadas en el mes sale informativo (`sinDato`), no rojo (D-036). `sinComparables` sale cuando había
  ausencias y ninguna se pudo comparar. **[Desde el 07/12/2026 el 12 de planilla sin ausencias en la planilla sale `sinDato` "no aplica", no rojo: 15.11. Lo mismo el 10 sin novedades de las empresas de la corrida desde el 08/12: 15.12.]**
- "No aplica" contra "no corrió" en el 08: no se liquida en el mes → sin efecto; se liquida y falta la tabla → no
  corrió y va a `fueraDeLegajo`.
- **No corren** (el resultado dice "No corrió: …"): 20 sin archivos, sin ninguno legible o con archivos por CUIL
  sin la tabla `empleados`; 10 y 12 de planilla sin planilla o de un cliente sin formato.
- Requisitos y optativos ("listo con menos"):
  - 08: obligatorio `acumulado_largo` con pagos del mes y `conceptos`; optativos `val_sociedad`/`val_empresa`,
    `formulas_vigentes`, `val_convenio` + `hist_convenios`, `val_sindicato` + `hist_sindicato`, `hist_empresas`
    y el mes anterior. Cada parte dice qué no miró.
  - 12 base: `acumulado_largo`, `conceptos`, `val_incidencia`; optativos `ausentismos` y `tipos_ausentismo`.
  - 10 y 12 planilla: `conceptos`, `val_incidencia` (no miran el acumulado) y el archivo `planilla`; optativos
    `fases_alta` y, en el 12, `ausentismos`.
  - 20: `acumulado_largo`, `conceptos`, el neto (se pide en pantalla como en el 01) y el archivo `acreditacion`;
    optativos `datos_pago` (sin ella sólo se compara el importe) y `empleados`.
- El lector del paquete declara seis tablas nuevas, todas `extra`: `val_convenio`, `hist_convenios`,
  `val_sindicato`, `hist_sindicato`, `empleados` y `tipos_ausentismo`.

### 15.5 Lo que el paquete no trae

- 08: `[FALTA: alícuota del contrato de ART por cliente]`. Se compara contra lo cargado en Meta4; no se valida que
  lo cargado sea lo del contrato, ni el valor del convenio colectivo. La afiliación no se evalúa. Un paquete
  anterior al 08/12 sin tablas de convenio: la parte sindical no corre y se dice. No se recalculan fórmulas con
  condiciones (4989, 8533/8534 importe, 8536, 8522 según cliente): quedan nombradas en la nota.
- 12: la tabla de Meta4 que une tipo de ausentismo con concepto no existe: el cruce es por palabra del nombre.
  Sin `tipos_ausentismo` ningún ausentismo explica lo liquidado sin carga. La planilla de ausentismo del cliente
  es la otra mitad (15.1, planilla).
- 10 y 12 planilla: la planilla es un archivo del período. No se lee la planilla de bajas del cliente (nota fija
  `[FALTA: la planilla de bajas del cliente no se lee]`; sólo FINADIET tiene formato para la de una baja).
  Sin `fases_alta` no se sabe si el legajo ya era baja; sin `ausentismos` las fechas del 12 se comparan sólo
  contra la vigencia; con empresa elegida y sin historia de empresas se cruza contra todos y se dice.
- 20: `empleados` (legajo ↔ CUIL) para los archivos sin legajo (Piano, Provincia, Credicoop, Campari). Sin
  `datos_pago` sólo se controla el importe. Un cliente con el CBU dentro del número de cuenta
  (`cbu_en_numero_de_cuenta`) sale "sin CBU en Meta4: no se pudo comparar" (el 06 sí lo resuelve). Falta el diseño
  de registro de otros bancos y una muestra real del Excel de acreditación.

### 15.6 Comparación con el script

**Auditoría del 05/12/2026 contra el script con datos reales.** Un auditor con contexto limpio corrió la app
(`scripts/correr-paquete-local.mjs`) y el script sobre las mismas carpetas.

| Control | Qué se comparó | Resultado |
|---|---|---|
| 08 y 12 base | 13 clientes/empresas de noviembre 2026 y 6 corridas de octubre; además 11 alteraciones del acumulado y de las tablas | Mismo conjunto de legajos y mismos importes |
| 20 | TXT reales de Campari (CUIL + TAB, dos meses) y de DLA (Santander 650); un Santander armado y adulterado | Igual al script, con **una diferencia hallada y corregida** (abajo) |

Diferencias declaradas (la app dice más o distinto, el conjunto de legajos es el mismo):
- 08: un cambio general explicado por lo cargado en Meta4 sale como **aviso**, no como hallazgo.
- 08: una parte que se liquida y no se pudo recalcular por falta de tabla **impide el verde**.
- 12 base, Carrier BA: sale **sin sugerencia** cuando el concepto no se guarda en el acumulado
  (la app no puede saber si la liquidación lo tomó; el script diría "cargó X y no se tomó").
- La app muestra más filas y más texto de contexto que el script (ver 15.7).

**La diferencia que se halló en el 20 (corregida).** La app buscaba las pagas que explican un renglón en **todos**
los meses del paquete; el script sólo desde **dos meses antes del período**. La consecuencia: un renglón que el
script deja sin explicar la app lo explicaba con una paga vieja, y un legajo cuya última paga es de hace más de
dos meses la app lo daba por "en la base". Ahora es igual al script (`MESES_ATRAS = 2` en
`meta4PaqueteAcreditacion.js`; test nuevo en `tests/meta4PaqueteAcreditacion.test.js`).

**No verificado con datos reales** (sólo tests con datos inventados):
- La **parte sindical** del 08 contra `val_convenio` / `val_sindicato` reales, y `val_empresa`.
- 20: formatos **PAY 1023** (Piano), **BBVA 250**, **Provincia 100** y **Credicoop 173**; el **Excel de
  acreditación** (el lector por encabezados no se probó contra un archivo real) y la **cuenta en dólares**.
- **Todo el cruce de las planillas del 10 y del 12** (**el 07/12/2026 se verificó con las planillas reales de Finadiet y Piano: ver 15.10**): no había una planilla real accesible. Los resultados de
  referencia del script (FINADIET 787/788, CAMPARI 702/710, COPETRO y PIANO todo igual; para e-9, los "no
  aplica" de CAMPARI y FINADIET, el 151 de 151 de las comisiones y la baja de FINADIET) quedan por reproducir con
  el paquete y las planillas de noviembre. No se verificó en una planilla real que el nombre del archivo de la
  baja empiece con "novedades " ni el de comisiones con "ant. comisiones": son los patrones del json.
- Los paquetes v4 de Piano no estuvieron accesibles para el auditor.

Antes de la auditoría, los implementadores habían corrido 26 escenarios inventados del 08 contra `c08_contribuciones`
del `.py` (26 de 26 con los mismos hallazgos y los mismos legajos evaluados; las piezas del v3 que el script
importa se sustituyeron por equivalentes inferidos). Eso no reemplaza la auditoría: son datos inventados.

Diferencias conocidas que no cambian el conjunto de legajos:
- **El acumulado de la app está sumado por columna, no por número de concepto** (pendiente ya anotado en 14.7):
  dos conceptos que graban en la misma columna leen el mismo importe; un concepto cuya columna no está en
  `rl_columnas` o no está en el catálogo no se ve. Afecta al 08, al 12 base y al 20 (neto por columna).
- 08: con dos filas de empresa vigentes a la vez el script toma la primera del archivo y la app la de inicio más
  viejo; sin `ID_SOCIEDAD` en `hist_empresas` se usa la del acumulado. El esperado se redondea al centavo par
  como `quantize` de Python; se compara a 6 decimales.
- 12 base: la historia de 14 meses la arma con las pagas que pasaron el corte por empresa (el script, con todas);
  "tiene valor en la paga" se evalúa sobre la suma de la paga y no fila por fila, lo que puede mover un vínculo
  justo en el borde del 90 % / 5 %.
- 10 y 12 planilla: `Decimal` de 4 decimales contra `Number` redondeado a 4 (valores) y 6 (sumas); tolerancia
  0,01 en los dos. Los regex del formato se evalúan con `RegExp` de JS (un patrón con sintaxis propia de Python no
  andaría). No hay carpetas: cada archivo soltado que no se reconoce es un aviso, y el desempate por carpeta
  `MODIF` sólo funciona si llega la ruta. Las fechas de la planilla se leen del número de serie y del formato de
  la celda, sin `cellDates`: SheetJS arma la fecha en hora local o en UTC según la versión, y en GMT-3 un 01/11
  podía leerse como 31/10.
- 20: importes del archivo en centavos enteros; el neto del paquete se compara con 6 decimales. La empresa del
  legajo al cierre sale de la última fila de la historia que empezó antes o ese día (el script usa
  `_empresa_a_fecha`). El orden entre dos legajos que sin ceros dan lo mismo es arbitrario en Python; acá gana el
  primero del acumulado.

### 15.7 Decisiones del port

Comunes:
- **Una fila por hallazgo en el 08** (el 09, 11 y 22 listan también lo que cierra; en el 08 serían miles de
  filas). **Una fila por legajo y novedad en el 12 base** (dos hallazgos del mismo par van en la misma fila) y el
  12 lista también los pares que cierran. El 10 y el 12 planilla listan los pares iguales (`alerta: false`); los
  "en cero" van a la nota. El 20 lista una fila por paga del mes.
- **Un valor ilegible no se toma como cero** ni se saltea callado: se cuenta y va a una nota o a una fila para
  revisar (el script los saltea o corta con error). Valor vacío = 0 y fecha vacía = sin límite, como el script.
- **Una paga sin fecha de imputación se toma como imputada al mes en que se pagó** (como el 09 y el 11).
- **Un legajo con hallazgo siempre cuenta como evaluado** (08), para que "para revisar" nunca pase "evaluados".

08:
- Lo que impide el verde además de los hallazgos del script: una parte que se liquida y no se pudo recalcular por
  falta de tabla. Los conceptos sindicales que el script declara "no son alertas" (fórmula no evaluable) quedan sólo
  en la nota: si empujaran, el control sería amarillo todos los meses en esos clientes.
- Una paga entera sin valor vigente, o sin convenio, o un cambio general sin confirmar, van además a `fueraDeLegajo`;
  los "explicado" son aviso y no empujan.
- Si no se reconoce por nombre ningún porcentaje ni fijo, el control corta ahí, como el script, y no mira tablas ni
  sindical. La app devuelve `sinComparables` (rojo); el script cierra con 0 evaluados.
- Un cambio del valor de un convenio visto en dos conceptos liquidados sale una vez. Los valores vacíos o ilegibles
  de `val_empresa` / `val_sociedad` se cuentan en una nota (el script los saltea). Una nota "Qué parte corrió".
- Aviso que queda en resultados: un legajo en un sindicato "sin sindicato" (código 0) con el porcentaje en cero
  puede dar una diferencia que no es tal.

12 base:
- `meses: 1`: el script lee toda la historia pero no exige ninguna cantidad (con poca historia dice "historia
  insuficiente"). Exigir 14 meses dejaría sin control a un cliente nuevo. Sí se exige que el acumulado tenga pagos
  del mes controlado, como los demás.
- **Lo liquidado se mira en pagas imputadas al mes con pago desde dos meses antes** (límite del script, sin tope
  hacia adelante): una ausencia del mes liquidada en una paga más vieja no se ve.
- **Concepto que no se guarda en el acumulado:** el legajo sale igual para revisar, sin sugerencia y con "no se
  puede saber si la liquidación lo tomó", y no cuenta como comparado.
- **Legajos de otra empresa** (corte por empresa): una ausencia cargada a un legajo sin pagas imputadas al mes que
  al cierre es de otra empresa queda afuera y se cuenta en una nota (el script no filtra).
- **Sin los nombres de los tipos de ausentismo** el hallazgo dice "no se puede saber si es de ese tipo".
- **`ausencias_en_liquidacion` en "sí"** baja a "explicado" la sugerencia de una ausencia liquidada sin novedad; el
  script no usa ese parámetro en el 12 (pregunta abierta). `no_son_ausencia` es parámetro nuevo porque el
  reconocimiento por nombre se equivoca según el cliente.
- Conceptos que comparten columna con la novedad no cuentan como "otro concepto que se liquida con ella"; una nota
  lo dice. No se porta la llamada a la mitad planilla (`c12_planilla`): es del otro módulo y el 12 base siempre deja
  la nota `[FALTA: lo que informó el cliente…]`.

10 y 12 planilla:
- **La semilla por cliente vive en el archivo de formatos, no en `PARAM_DEFS`** (que tiene un solo default por
  parámetro; acá depende del cliente y, en COPETRO, del formato). Lo "confirmado por Guille" se lee del texto del
  archivo de formatos; la alternativa, una lista cableada en el módulo, se desincroniza del json.
- **`caso` propio para el "no aplica"** (legajo ya era baja), para distinguirlo en la columna y en el CSV sin
  leer la observación; **sigue contando como legajo con alerta**: Guille dijo "se controlan y se avisa", no se
  esconde (pregunta abierta).
- `sinComparables` = ningún legajo de la planilla, conocido en Meta4, llegó a compararse (cuentan las novedades de
  otro mes); un "cargado sin planilla" solo no cuenta como comparado.
- Corte por empresa: hay empresas elegidas y el paquete trae historia de empresas (`hist_empresas_base`, si no
  `hist_empresas`); la empresa a fin de mes se calcula como el script. Con empresa elegida y sin historia: nota
  `[FALTA: la historia de empresas…]` y se cruza contra todos.
- La planilla se compara sin ceros a la izquierda (como el script) y después se traduce a la clave del cliente
  (`p.keyFn`). Duplicados: el script compara md5, la app los bytes. Archivo vacío o Excel roto: aviso y sigue.
- El aviso de equivalencia nombra el número de empleado del cliente y la fila (lo necesita el analista para
  encontrarlo): es dato en pantalla, no queda en el repo.
- Fechas de baja en DD/MM/AAAA en los textos nuevos; el resto del módulo sigue en AAAA-MM-DD.
- 12: un legajo sin empresa con fila de fechas se saltea (el script lo procesaba y podía dar un hallazgo de un
  legajo que no se cruzó).

20:
- **Unidad de comparación = la paga, no el legajo-mes** (como el script); el semáforo cuenta legajos.
- **Excel:** el script no lee Excel y no hay muestra real; el lector es conservador, **por encabezados** (nada por
  posición) y las filas con importe y sin legajo ni CUIL (totales) no se leen y se avisa cuántas.
  **[cambió el 24/12/2026: lee también el `.xls` que es una página web, suma varias hojas sin repetir las que son copia y avisa
  las que no pudo leer; ver D-144]**
- **Banco del maestro contra la entidad del CBU: no se implementó.** `c20_acreditacion` no lo hace (es del 06, con
  `banco_maestro_es_pagador`); duplicarlo daría el mismo hallazgo dos veces. El anexo (§2, 20) lo nombra.
- `neto_por_concepto` por empresa del legajo (el script usa sólo la capa del cliente; con una capa da lo mismo).
- Paga entera sin archivo: una fila sin legajo (cuántos legajos y cuánto), no una por legajo; esos legajos igual
  cuentan como evaluados (como el script; pregunta abierta). Archivo vacío: aviso (el script lo saltea callado).
- Decodificación: un byte = un carácter (latin-1), como el script. La tolerancia del registro de control es 1
  centavo en el total.
- El texto del legajo sin pagas dice "no tiene pagas desde dos meses antes del período", como el script.

### 15.8 Pendientes conocidos

- **Verificar con un paquete real y con planillas reales** lo que figura "no verificado" en 15.6: es lo primero
  que falta, y para las planillas sin eso no hay forma de saber si el cruce marca lo mismo que el script. Con el
  formato de un caso de CLAUDE.md (datos crudos, cruce de control, cálculo por las dos vías, descomposición), de un
  legajo por vez.
- **Dos parámetros para lo mismo.** `no_son_ausencia` (12 base, texto) y `planilla_no_son_ausencia` (12 planilla,
  lista de números) son la misma pregunta del script ("¿este concepto es una ausencia?") y hoy se cargan por
  separado. Unificar si Guille confirma que el criterio es uno solo.
- Falta el editor en pantalla de los formatos de planilla; GSMA sin formato (**ya tiene, 07/12/2026: 15.10**); la planilla de bajas del cliente no
  se lee; el Extra Salary de PIANO es el retroactivo de octubre y para controlarlo habría que compararlo contra la
  paga retroactiva y no contra lo cargado.
- El anticipo de comisiones de FINADIET (2999) lo sumó el script "sin que Guille lo haya pedido" (**confirmado por Guille el 07/12/2026**, ver 15.10): falta confirmar el
  mapeo y qué hacer con el mes (el nombre trae "11-26" y hoy no se compara con el período, y se dice).
- El 20 con el CBU dentro del número de cuenta, y el Excel del 20: ver preguntas.

### 15.9 Preguntas abiertas para Guille

Qué va a pasar en pantalla según lo que conteste:

1. **Ventana de meses del 20.** Hoy una acreditación se explica sólo con pagas desde dos meses antes del período
   (la del script). Un renglón que corresponde a una paga más vieja sale sin explicar. ¿Dejamos esa ventana?
2. **08 sin `formulas_vigentes`.** Con aportes sindicales liquidados sale amarillo; con la ART variable sobre una
   base supuesta ("corrió con menos") puede salir verde. ¿Verde o amarillo en los dos casos?
3. **12 de planilla sin ausencias en el mes** (o sólo vacaciones): hoy sale rojo por la regla "ningún legajo
   comparable". ¿Un mes sin ausencias tiene que salir rojo o es un resultado válido?
   **Respondida por Guille el 07/12/2026: "no aplica"** (ver 15.11, D-114). Ya no sale rojo.
4. **Novedad de un legajo que ya era baja** ("no aplica a esta liquidación"): hoy sigue contando como legajo para
   mirar, con la pista "explicado". Con CAMPARI son tres legajos todos los meses. ¿Tiene que empujar el semáforo?
5. **Aporte sindical:** ¿manda el sindicato o el convenio? Hoy el sindicato; al revés se prende el parámetro por
   cliente, y si es al revés para todos hay que cambiar el valor por defecto.
6. **Conceptos sindicales con fórmula con condiciones**, que el control no puede recalcular: hoy quedan en una nota
   y el control puede salir verde. ¿Así, o amarillo hasta que alguien los mire? Lo mismo para el paquete viejo
   sin tablas de convenio (hoy amarillo: ¿amarillo o rojo?).
7. **Cliente sin ningún porcentaje reconocido en el 08:** hoy corta y sale rojo. ¿Debería seguir con las otras
   partes?
8. **`ausencias_en_liquidacion` en el 12:** con "sí", la ausencia liquidada sin novedad sigue saliendo, "explicado".
   ¿Que no aparezca, o que el parámetro no influya acá?
9. **Ausencia cargada en un concepto que no deja rastro en la liquidación:** hoy sale para revisar con "no se
   puede saber si se liquidó". ¿Preferís que no salga y quede en una nota?
10. **Texto libre en el 10** ("cargado, con el pedido en texto libre") cuenta como legajo para revisar. ¿Debe
    contar para el semáforo? ¿Y la nota "la planilla de bajas no se lee": se saca si el analista subió esa
    planilla?
11. **Excel del 20:** ¿qué encabezados trae el que arma H&A (o el reporte "Acreditación" de Campari)? Sin una
    muestra no se puede confiar en el lector. Y quien cobra en efectivo o cheque sale hoy como "neto sin
    acreditación" a revisar: ¿lo explica la forma de pago?
12. **Parámetros de planilla por empresa:** ¿hace falta cargarlos distintos por empresa de la base? Hoy se leen
    de la capa del cliente.

### 15.10 Planillas del 10 y del 12 alineadas con el script e-11 (07/12/2026)

Las dos planillas (`m4p_planilla_novedades` y `m4p_planilla_ausencias`, `meta4PaquetePlanillas.js` y
`meta4PlanillasFormatos.js`) se alinearon con `correr_entregables_v3.py` versión **entregables-11** (07/12/2026),
con las respuestas de Guille del 06 y 07/12. Lo escrito arriba (15.1 a 15.9) describe la versión e-9 y **no se
reescribió**: donde esto lo contradice, manda esta subsección. Decisión: D-113.

**Valores por defecto que cambian** (todos confirmados por Guille, salen sin la marca "a revisar"):

| Parámetro | Antes (e-9, 05/12) | Ahora (07/12) |
|---|---|---|
| `planilla_ausencias_incluyen_vacaciones` | no | **sí**. La mitad Meta4 del 12 no cambia: las vacaciones de Meta4 las mira el 05 |
| `planilla_comparar_fechas_ausencia` | sí (PIANO no) | **no para todos los clientes**: se compara la cantidad y las fechas de la planilla van a la nota |
| `planilla_no_son_ausencia` | COPETRO `[1091, 4530]`, a revisar | igual valor, **confirmado**; ahora lo leen el 10 y el 12 |
| `planilla_ausencias_en_planilla_novedades` (**nuevo**, criterio `ausencias_en_planilla_novedades`) | no existía: las ausencias se comparaban en los dos controles | **no**: se comparan sólo en el 12. Con "sí" vuelve lo de antes y una misma diferencia sale dos veces |

Con eso los parámetros de la app pasan de **18 a 19** (seis `planilla_*`). El valor nuevo se lee del cliente o del
general, no del formato (como los otros dos de ausencias). El `comparar_fechas_ausencia: false` de PIANO queda
escrito en su formato por su motivo propio (Meta4 guarda la novedad con vigencia de un día).

**Qué hace distinto cada control:**
- **10.** Las ausencias de la planilla (lo que el formato marca como ausencia, vacaciones incluidas con el valor por
  defecto) no se cruzan ni se cuentan como "cargado sin planilla". La nota dice cuántas ausencias de la planilla se
  controlan en el 12 y cuántas novedades cargadas de esos conceptos sin fila en la planilla también las mira el 12.
  Lo que `no_son_ausencia` saca del 12 sigue en el 10. Si las vacaciones no cuentan como ausencia (parámetro en no),
  siguen en el 10 y la nota lo dice. El anticipo de comisiones de FINADIET (2999) queda confirmado en el 10.
- **10, concepto "mixto" (nuevo).** Un concepto que en una hoja de la planilla viene marcado como ausencia y en otra
  sin marcar sale como aviso sin legajo y entra a `fueraDeLegajo`: las filas marcadas se comparan en el 12 y las
  demás en el 10, cada una contra todo lo cargado del concepto, y la diferencia puede no ser real. Conteo en
  `conteos.conceptosMixtos`.
- **12 planilla.** Las vacaciones de la planilla cuentan como una ausencia más (nota con cuántas novedades). Las
  fechas no se comparan: van a la nota como dato. La nota dice que las ausencias se comparan sólo acá. La parte de
  Meta4 del 12 no se tocó.
- Los parámetros usados que muestra el 10 suman `ausencias_en_planilla_novedades`, `ausencias_incluyen_vacaciones`
  y `no_son_ausencia`. En el 10 salen `conteos.ausenciasAparte` y `conteos.cargadosAparte`. La fecha de la confirmación
  ("confirmado por Guille el DD/MM/AAAA") ahora se lee del propio texto del formato, no está fija en 05/12.

**Lo que se agrega al formato de planillas:**
- **Columna en dólares** (`factor: 'tipo_de_cambio'` en la columna, y `tipo_de_cambio` en la hoja con `celda`,
  `rotulo` y `patron`). Lo esperado en pesos es dólares × el tipo de cambio **escrito en la misma planilla**, leído
  de su celda en cada corrida, con el rótulo de al lado verificado (si el rótulo no es el esperado, o la celda no es un
  número mayor que cero, no se usa). Si no se puede leer: esas columnas **no se comparan**, sale un aviso que las
  nombra, dice por qué y cuántas celdas con dato tienen, con `[FALTA: el tipo de cambio en esa celda de la
  planilla]`. Nunca se usa un número fijo. Una columna cuyo título no coincide con el esperado frena la lectura. Estas
  columnas no salen entre las "cuentas específicas del cliente"; la nota del 10 dice el tipo de cambio usado y de qué
  celda salió.
- **Columna informativa con `en_nota`.** No se compara ni sale como aviso ni como hallazgo; la nota del 10 dice
  cuántos legajos (no celdas) traen dato y el texto del formato. Sin datos en la columna, no se nombra. Se usa en
  PIANO para **Extra Salary** (retroactivo de octubre del aumento de sueldo; confirmado por Guille el 06/12: "dejalo
  como informativo"). Antes salía como aviso.
- **Equivalencia de legajo desde una tabla del paquete** (`equivalencia_legajo.tabla` con `col_clave`, `col_legajo`
  y `origen_meta4`, alternativa a `hoja`). Se lee en cada corrida, no se copia a mano. Si falta la tabla o la columna
  la planilla no se lee y el aviso dice `[FALTA: ...]` con qué columna. Si la columna vino vacía, también se dice.
  Un número de empleado sin legajo sale como aviso con la fila; dos legajos para el mismo número, como aviso, y se
  toma el último.
- **Tabla nueva `legajo_sap` en `PAQUETE_TABLAS`**, como **extra** (`ID_EMPLEADO`, `ID_LEGAJO_SAP`; opcionales
  `ID_SOCIEDAD`, `FEC_ALTA_EMPLEADO`): no es obligatoria; si no vino, la pantalla la muestra "no vino".
  La usa el formato de GSMA.
- **Formato de GSMA** (`GSMA AR inputs`, hoja `Input Sheet`, encabezado en la fila 3): el Employee ID del cliente
  se pasa a legajo de Meta4 con `legajo_sap` (en GSMA el ID está en `M4T_EMPLEADOS.EMISION_ST`, y no en
  `M4T_FASES_ALTA` como en PIANO). Columnas: teletrabajo (4013), Director Allowance en dólares (1062) y Commission en
  dólares (3000), las dos últimas con el tipo de cambio de la celda declarada en el formato (el número de un mes no
  quedó escrito en el repo). Las demás columnas con título no traen datos en noviembre: si un mes traen, salen como
  aviso. Las columnas en dólares y el 4013 quedan **sin prueba legajo por legajo** hasta que llegue la equivalencia real.
  GSMA ya no es un cliente sin formato; el control dice los clientes con formato: CAMPARI, COPETRO, FINADIET, GSMA, PIANO.

**Verificación (07/12/2026), contra el script e-11 con las planillas reales de noviembre.** Mismos conteos y mismos
hallazgos del lado cliente:
- **Finadiet:** 886 novedades en 885 pares, 61 ausencias iguales y 1 carga sin planilla.
- **Piano:** 15 y 1 iguales.
- **Copetro y Campari: sin comparar.** El script usado lee 0 planillas si no se le indica la empresa, y Campari no
  tiene paquete. Siguen sin verificar con planilla real.
- GSMA: sin planilla real comparada contra el script; el formato se probó con una tabla de equivalencia **de
  prueba** (no es dato de Meta4). PENDIENTE: el `_estado` del formato dice que con los datos reales de hoy no
  corre por falta de la columna `ID_LEGAJO_SAP` en `fases_alta.csv` y remite a un `_GSMA_pendiente` que ya no
  existe, mientras el `de_donde` de la equivalencia dice que se comprobó el 07/12 con el paquete GSMA 2026-11
  Mensual v4 (11 de 11 Employee ID con legajo). Falta aclarar cuál vale y si el portero ya baja `legajo_sap.csv`.
- Tests: `tests/meta4PaquetePlanillas.test.js` 183 ok.

**Lo que no se pudo documentar por falta de decisión o de dato:**
- PENDIENTE: falta el porqué del criterio `ausencias_en_planilla_novedades` = no (Guille lo confirmó; el diff sólo
  muestra el efecto, que una misma diferencia no salga dos veces).
- La pregunta 3 de 15.9 (12 de planilla sin ausencias en el mes) sigue abierta: el cambio no la toca. **[Contestada el mismo 07/12: ver 15.11.]**

### 15.11 El 12 de planilla sin ausencias sale "no aplica"; Copetro y Aportes (02) comparados con el script (07/12/2026)

Respuestas de Guille del 07/12/2026 a las preguntas que quedaron abiertas en 15.9 (pregunta 3) y 15.10. Decisión: D-114.
Donde esto contradice 15.4 (regla "ningún legajo comparable es rojo") o la pregunta 3 de 15.9, manda esta subsección.

**Qué cambia en pantalla (12, planilla; `calcularPlanilla12` en `meta4PaquetePlanillas.js`).** Si la planilla del mes no
trae ninguna ausencia (`conteos.ausencias` en 0), no hay una ausencia cargada en Meta4 sin fila en la planilla y no hay
avisos de lectura, el control sale con `sinDato`: "la planilla de este mes no trae ausencias: no aplica." Es el mismo
camino que el "sin dato" de los otros controles (informativo, no rojo, D-036). Antes salía rojo por `sinComparables`.
Si la planilla **sí** trae ausencias y ninguna se pudo comparar contra lo cargado, sigue en rojo con la nota "Ninguna
ausencia de la planilla se pudo comparar". El texto de ayuda del registro (`m4p_planilla_ausencias`) dice las dos cosas.
Cubierto en `tests/meta4PaquetePlanillas.test.js`: planilla sin ausencias (con las vacaciones fuera por parámetro y el
anticipo de comisiones de Finadiet) da "no aplica"; planilla con ausencias sin comparables sigue en rojo.

**Lo que no cambia.** El 10 (Planilla de novedades): "ningún legajo comparable" sigue en rojo. PENDIENTE: pregunta a
Guille: ¿lo mismo para el 10 cuando la planilla no trae novedades de ninguna de las empresas de la corrida (por
ejemplo Copetro empresa 03)? Hoy sale rojo. **[Respondida por Guille el 08/12/2026: "no aplica". Ver 15.12 y D-115; ya no sale rojo.]**

**Multiempresa.** Guille (07/12): los clientes multiempresa se comparan empresa por empresa, no con todas juntas. Vale
para Copetro y para cada multiempresa que se compare de ahora en más.

**Verificación contra el script (07/12/2026).**
- **Copetro, planillas del 10 y del 12, empresa por empresa (01, 02 y 03):** mismos conteos y mismos hallazgos que el
  script en las tres. Cierra el "Copetro sin comparar" de 15.6 y 15.10. Campari sigue sin paquete; GSMA sin planilla
  real comparada.
- **Aportes (02):** igual que el script en Piano (11, v4), Finadiet (v3), GSMA (v4) y Copetro. El script ya tenía
  desde el 04/12 los tres criterios (tope proporcional en el mes de ingreso o de baja, como parámetro de Campari; ANSSAL
  sumado automáticamente a la obra social) y el 02 de la app los porta desde el PR 228. **Sin probar con paquete real:**
  Campari y TPA, que son los clientes de esos dos criterios.
- Es una comparación de conteos y hallazgos, no el caso de un legajo con las cuatro partes de CLAUDE.md: sigue
  pendiente para lo que lo requiera (15.8).

### 15.12 El 10 sin novedades de las empresas de la corrida sale "no aplica"; criterios confirmados y pruebas en tandas (08/12/2026)

Respuestas de Guille del 08/12/2026. Decisión: D-115 (cita D-114). Donde esto contradice 15.4 o la pregunta del 10 de
15.11, manda esta subsección.

**Qué cambia en pantalla (10, planilla de novedades; `calcularPlanilla10` en `meta4PaquetePlanillas.js`).** Si la
planilla del mes no trae ninguna novedad de las empresas de la corrida (`conteos.novedades` en 0), no hay una novedad
cargada en Meta4 sin fila en la planilla y no hay avisos de lectura, el control sale con `sinDato`: "la planilla de este
mes no trae novedades de las empresas de esta corrida: no aplica." Caso: Copetro empresa 03. Antes salía rojo por
`sinComparables`. Si hay carga en Meta4 sin planilla, o la planilla trae novedades que no se pudieron comparar, sigue en
rojo con la nota "Ningún legajo de la planilla se pudo comparar". Cubierto en `tests/meta4PaquetePlanillas.test.js`
(planilla vacía sin carga: "no aplica"; planilla vacía con carga en Meta4: rojo); 186 asserts en verde en planillas.

**Criterios del 05/12 que Guille confirmó el 08/12.** El 1091 y el 4530 de Copetro no son ausencia (salen del 12 y se
comparan en el 10; 15.10 ya los daba por confirmados). Campari lee debajo del total (`leer_debajo_del_total`). El
control 21 (recibos) queda para el final: no se hace por ahora.

**Pruebas del 08/12 de la app contra el script, en tandas de tres clientes, sin planillas.** Aportes (02),
Contribuciones (08) y Ausentismo base (12) con AYSA 11-2026 v2 (empresas 09 y 1009), Piano 12-2026 v1, Piano 06-2026
SAC v1, GSMA 11 v2 y Piano 11 v3: mismos legajos que el script, salvo dos casos explicados.
- **AYSA, ART fija del 08:** el script toma la sociedad con más filas de la tabla porque el paquete viejo no trae
  `ID_SOCIEDAD` en `hist_empresas`, y marca 9 legajos; la app toma la sociedad de cada legajo del acumulado y los da
  iguales. Con un paquete nuevo de AYSA deberían coincidir: pedirlo al portero.
- **Piano 11 v3:** el script no lee ese formato viejo (0 legajos) y la app sí.

Es una comparación de legajos marcados, no el caso de un legajo con las cuatro partes de CLAUDE.md. Sigue sin
verificar con datos reales lo de 15.6 y 15.11 (formatos de banco, Excel y cuenta en dólares del 20, planillas de
Campari y GSMA, Campari y TPA en el 02).

### 15.13 Tanda del 09/12 con paquetes directos y concepto del total de aportes por cliente (09/12/2026)

Guille pidió no esperar al portero: AYSA (empresas 09 y 1009), Campari y TPA 11-2026 Mensual se bajaron corriendo
`extraer_paquete.py` directo contra las bases, con los mismos parámetros del portero (`--meses 14`). La app (main 81e14fd)
y el script (`correr_controles_v3.py`, entregables-11) se compararon sobre esos paquetes y sobre los otros seis
(Finadiet, GSMA, Copetro por empresa, Piano 11 v4, Piano 12 y Piano 06 SAC), 13 controles por paquete: 01 a 07, 09, 11,
16 a 18 y 22. **[Corregido el 09/12/2026, 15.16: esta lista nombraba también el 08 y el 12 base, que no entraron en esta
tanda; se compararon aparte, el 07 y el 08/12 (15.11, 15.12) y el 09/12 sobre AYSA, Campari y TPA.]**
- **Resultado:** mismos legajos con hallazgo y mismo estado en todos los pares, salvo un caso explicado. En el 06, un legajo
  que cambió de empresa sólo lo marca el script cuando se lo corre con las tres empresas juntas sobre un paquete ya bajado
  (mezcla las capas de parámetros); la app resuelve la capa por la empresa del legajo, y con una empresa por corrida no pasa.
- **Sólo conteo o redacción:** el script cuenta como unidad con alerta los hallazgos generales (ART 6050 sin valor
  vigente) que la app muestra como aviso; el 09 cuenta novedades en el script y legajos en la app; el importe que
  informan el 02 y el 17 en el script depende del caso y el que muestra el runner de la app es el neto o la diferencia
  total (la pantalla muestra todas las columnas). No hay una decisión escrita sobre cuál es el importe estándar.
- **Sin ejercitar a escala:** el 04 (sobregiros) no tiene movimiento en ninguno de los paquetes.
- **AYSA no corría el 02:** su total de aportes del mes + SAC no está en el 6005, 6018 y 6041 sino en el 6015
  (TOT_JUBILACION), 6017 (TOT_LEY_19032) y 6040 (TOT_OBRA_SOC). Evidencia: TOT_JUBILACION y TOT_LEY_19032 son idénticos a
  TOT_M_JUB y TOT_M_LEY_19032 en los 166 pagos del acumulado, y TOT_OBRA_SOC es obra social más ANSSAL en 162 de 166, igual
  que el 6041 de Campari. Con esos tres el 02 de AYSA da 12 legajos y 0 hallazgos en el script y en la app.
- **Parámetros nuevos (22 en total):** `concepto_total_jub`, `concepto_total_ley` y `concepto_total_os` (tipo concepto,
  capa del cliente, sólo el 02 **[desde el 24/12/2026, también el 01; ver D-144]**). Vacíos: 6005, 6018 y 6041. Reemplazan al ancla en la lectura de la columna, en la
  evaluación de necesidades y en la detección automática del ANSSAL. AYSA se carga por pantalla (no está en el seed).
  El script no tiene el parámetro: para AYSA hay que pasarle los conceptos aparte.
- **Reservas:** las fórmulas de 6015, 6017 y 6040 suman aportes de otras sociedades en caso de pluriempleo (en noviembre no
  apareció). El 03 (aportes sobre SAC) usa sus propias anclas y no lee estos parámetros.
- Cubierto en `tests/meta4PaqueteV3.test.js` (148 asserts): sin parámetro el 02 no corre y nombra el 6005; con el parámetro
  da lo mismo que con los números de siempre.

### 15.14 Dotación (07): la baja del mes sin liquidación final ya no se esconde como "pase" (09/12/2026)

Tanda 3 del 09/12 (casos borde con AYSA, Campari y TPA, 631 corridas de los 21 controles sin que ninguno se caiga).
- **El defecto:** el 07 daba por "pase a otra empresa" a todo legajo liquidado el mes anterior y no este mes cuya fila de
  empresa se cerró entre los dos meses. Meta4 cierra esa fila el día de la baja (276 de 318 bajas en una base, 17 de 18
  en otra), así que una baja del mes sin liquidación final salía "explicado, pase a otra empresa" y la cuenta cuadraba.
  El script de referencia hace lo mismo (`correr_controles_v3.py` 2410 a 2423), y la app copiaba el criterio.
- **Lo que hace la app ahora:** un legajo con baja en el mes (según `fases_alta`) que no se liquidó este mes sale como
  "Baja del mes sin liquidación final", a revisar y sin sugerencia; no cuenta como pase y la cuenta del mes deja de cuadrar
  (el detalle dice cuántas bajas del mes quedaron sin liquidar). El pase real (fila nueva en otra empresa, sin baja) sigue
  explicado. El texto del que no cobró y no tiene baja ni pase dice "sin baja el mes anterior ni este".
- **Qué no se hizo:** la regla completa que propuso la prueba (pase sólo si otra fila de empresa empieza al día siguiente
  en la historia de toda la base; sin esa historia, nunca explicado; en base de una sola empresa, no evaluarlo) queda
  para cuando Guille la confirme. El script sigue con el criterio anterior.
- **Otras diferencias de la tanda, sin cambio de código:** el 20 (acreditación) cuenta unidades por legajo en la app y
  por hallazgo en el script (3 contra 5 con las mismas cinco observaciones); la app muestra como hallazgo el archivo del
  banco no reconocido. El 19 (parámetros con vigencia): el script se cae con `KeyError 'ID_SOCIEDAD'` cuando `val_empresa`
  viene sin esa columna, la app corre y avisa. Una paga anterior al alta de un legajo la descarta la app (corte por
  empresa a la fecha de pago) y la cuenta el script con datos ya bajados.
- **AYSA, total de aportes del 02:** 6015, 6017 y 6040 no incluyen el aporte sobre el SAC (6015 = 6000 + 4992; el aporte
  del SAC está en 6002, 6012 y 6034). En noviembre no cambia; en junio y diciembre el 02 compararía un esperado con SAC
  contra un real sin él. Pendiente de Guille: que el parámetro acepte una suma (recomendado) o que el 02 compare sólo el mes.
- **[24/12/2026, ver D-144]** Quien tuvo una baja, reingresó y no se liquidó sale a revisar y no como pase. Con una baja en el mes, sólo es
  pase si cobró este mes en la otra empresa.
- Cubierto en `tests/meta4PaqueteV3.test.js` (152 asserts).

### 15.15 El total de aportes del 02 por cliente es una suma de conceptos (09/12/2026)

Respuesta de Guille a la reserva de §15.14: los parámetros `concepto_total_*` son listas de conceptos que se suman
(tipo `conceptos`), no un concepto solo. Para AYSA: 6015 + 6002 (jubilación), 6017 + 6012 (Ley 19.032) y 6040 + 6034
(obra social), porque sus totales del mes no traen el aporte sobre el SAC y el esperado del 02 sí lo lleva. Vacío, el 02
usa 6005, 6018 y 6041 como siempre. Si a un concepto de la lista le falta la columna, el 02 no corre y nombra ese
concepto. La detección automática del ANSSAL mira las fórmulas de todos los conceptos de la lista. Cubierto en
`tests/meta4PaqueteV3.test.js` (156 asserts). Sin probar todavía con un paquete real de junio o diciembre de AYSA.
**[Corregido el 25/12/2026, D-193: no usar 6015, 6017 ni 6040, que en una final ya traen el aporte sobre el SAC. Sin parámetro, el control suma 6000 + 6002 + 6003, 6010 + 6012 + 6013 y 6030 + 6034 + 6035.]** **[Probado el 09/12/2026 con los meses de SAC del paquete de noviembre: a la obra social le falta el 6044. Ver 15.16.]** **[Desde el 24/12/2026 los usa
también el 01, para medir lo que un SAC subió de aportes; ver D-144.]**

### 15.16 Revisión independiente del ciclo del 08 y 09/12 (09/12/2026)

Segunda lectura de los PR 241 a 245: el código, los tests y los nueve paquetes reales de 15.13, corridos de nuevo. Donde
esto contradice 15.13 o 15.15, manda esta subsección.
- **Recuento propio de la tanda de 15.13** (13 controles por 9 paquetes, 117 pares): 250 legajos con hallazgo en los
  dos lados, 1 sólo en el script (el del 06 de Copetro, ya explicado) y ninguno sólo en la app; mismo estado en los 117
  pares, misma sugerencia y misma cantidad de hallazgos por legajo en los 250.
- **Sin regresiones:** la app de `main` después del PR 245, corrida sobre los nueve paquetes (14 corridas contando
  Copetro y AYSA empresa por empresa, 21 controles cada una), da lo mismo que la de antes del ciclo (81e14fd). Lo único
  que cambia es el texto del 07 ("sin baja el mes anterior ni este").
- **Dotación (07), mes a mes:** nueve empresas (Finadiet, GSMA, las tres de Copetro, Piano, AYSA, Campari y TPA), cada
  una con los 13 meses que se pueden comparar contra el anterior en su acumulado de 14: 117 meses. La cuenta cuadra en
  116; el que no cuadra es una final pagada el mes siguiente a la baja, que ya salía así. No apareció ninguna "baja del
  mes sin liquidación final" ni ningún pase: el cambio de 15.14 no agrega avisos falsos, y el caso que corrige sigue
  probado sólo con un caso armado (una paga quitada a mano), no con uno real.
- **[Reemplazado el 25/12/2026 por D-193.]** **AYSA, obra social del 02 (corrige 15.15):** con 6040 + 6034 el control marca a todos los legajos en los dos meses
  con SAC que trae el paquete (13 de 13 en junio de 2026 y 10 de 10 en diciembre de 2025), siempre en obra social y
  siempre por el ANSSAL sobre el SAC. AYSA lo graba aparte, en el 6044 (ANSSAL s/SAC): la fórmula del 6034 aplica el
  porcentaje de obra social ya sin el ANSSAL. Con **6040 + 6034 + 6044** da 0 de 13 y 0 de 10, y noviembre sigue en 0
  de 12. Jubilación y Ley 19.032 cierran con 6015 + 6002 y 6017 + 6012. Guille lo confirmó el 09/12/2026; falta
  cargarlo así en la pantalla de AYSA.
- **Defecto corregido en el 10 y en el 12 de planilla:** si el control no contaba nada y habían quedado filas con
  novedades debajo del total sin leer (cliente con "no se leen" cargado), los dos decían "la planilla no trae
  novedades: no aplica". Ahora "no aplica" exige además que no haya quedado nada fuera de la cuenta; ese caso sale rojo
  (D-115, punto 2: el control no pudo mirar lo que había) y dice cuántas filas no leyó. Alcanza con una fila sin leer,
  sea de novedades o de ausencias y sea de la empresa de la corrida o de otra: sin leerla no se sabe. Es criterio
  tomado en la revisión; si Guille prefiere "no aplica" con el aviso, se cambia en una línea.
- **Panel de detalle (`renderM4p`):** con cero filas decía "nada para revisar" en verde aunque la tarjeta saliera
  amarilla o roja por algo fuera de la cuenta de legajos o por no tener nada comparable. Ahora dice qué quedó.
- **Defecto corregido en el 02:** los `concepto_total_*` no salían en el resultado como "Específico del cliente", que
  es lo que D-110 pide para todo parámetro. Ahora salen, con los conceptos cargados.
- **Límite conocido:** los `concepto_total_*` se leen sólo de la capa del cliente (la columna se resuelve una vez por
  corrida). Cargados en una empresa de la base no tienen efecto: hay que cargarlos para todo el cliente.
- Cubierto en `tests/meta4PaquetePlanillas.test.js` (189 asserts) y `tests/meta4PaqueteV3.test.js` (158 asserts).

### 15.17 Contribuciones (08): ART variable repartida en mes y SAC, y fórmulas con base condicional (09/12/2026)

Guille corrió en la app el paquete de TIM de junio 2026 y Contribuciones marcó 170 de 171 legajos, con dos filas espejo
por legajo ("Aporte Patronal A.R.T. (6093)" y "ART variable", diferencia de igual importe y signo contrario). La app y el
script daban lo mismo: el defecto es de los dos.
- **Caso (legajo de la captura, paga 2026-06-25, una sola paga con el SAC adentro):** 6093 = 225.432,70; 6094 ART SAC
  = 112.716,35; 8852 Total ART Variable = 338.149,05; 6090 = 3,12 %; 5811 remuneración imponible = 7.225.407,00; 5821 SAC
  imponible = 3.612.703,50; 5500 total devengos = 10.838.110,50. Cruce: 3,12 % de 5811 = 225.432,70 (el 6093); 3,12 % de
  5821 = 112.716,35 (el 6094); la suma es el 8852. La app comparaba el 6093 contra 3,12 % de 5500 − 1042 = 338.149,05 y el
  8852 contra 3,12 % de 5811 = 225.432,70. La diferencia de ±112.716,35 es exactamente el 6094.
- **Causas:** (1) la fórmula del 6093 asigna la base dos veces ("si #920 <> 0 entonces base = #5500-#1042 si no base =
  #5814 + #5550 + HAB_C_AP_MES_R9.TOT_NOREM_R9"); la lectura de fórmulas sólo reconocía la primera rama (la segunda tiene
  un término que no es concepto) y la tomaba como la base. El 920 es el indicador de autónomo y vale 0 en todo TIM. (2) El
  8852 entraba como ART variable por el nombre, aunque su fórmula es la suma de 6093 + 6094 + 6095.
- **Corrección:** una fórmula con más de una asignación a la base no se controla por fórmula (no se adivina la rama): el
  concepto pasa a la base supuesta (remuneración imponible), que en TIM cierra al centavo. Un concepto cuya fórmula es sólo
  la suma de otros conceptos ("valor = @a + @b") es un total y no se compara como ART variable. Con el paquete real queda la
  diferencia de un legajo con no remunerativo en la base (5639), a revisar con pista.
- **Sin cambiar:** el script tiene el mismo defecto. Cubierto en `tests/meta4PaqueteContribuciones.test.js` (80 asserts;
  el caso nuevo falla sin la corrección).
- **Regresión de esa corrección y reemplazo (mismo día):** la verificación contra los paquetes reales mostró que descartar
  toda fórmula con más de una asignación a la base rompía dos casos. Sportline (noviembre, 4 empresas): el 6093 tiene la base
  general y otra para el convenio 0045 ("base = #5811+#4500+… " y "si #221 = "0045" entonces base = #5811+#4503+#4600");
  la app pasaba a la base supuesta y marcaba 639 legajos en vez de 2. TIM: la cuota FAECYS (8527) completa la base en dos
  líneas ("base = #5800+#4125+#3857" y "base = base + #3500+#3501"); antes daba falsos positivos (se leía sólo la primera) y
  con la corrección dejaba de controlarse. **Ahora** la base de una fórmula se lee como un conjunto de ramas: una asignación
  fuera de un "si" reemplaza a las anteriores, una dentro de un "si" o de su "si no" suma una rama (el paquete no dice qué
  condición cumple cada legajo), y "base = base + …" completa la que venía. Una paga es igual si cierra con alguna rama; si
  no cierra con ninguna, se informa contra la más cercana. Si una rama tiene términos que no son conceptos (TIM 6093: la
  segunda rama usa HAB_C_AP…TOT_NOREM) y la paga no cierra con las otras, no se recalcula y se cuenta en la nota y en el
  estado de la parte («con menos»): no se afirma una diferencia que puede ser de la rama que no se calcula. Más de 6 ramas:
  la fórmula no se lee. Criterio decidido sin Guille (aceptar cualquier rama puede dejar pasar una paga calculada con la
  rama de otro convenio): revisar.


### 15.18 Variación de netos (01) en meses de SAC (09/12/2026)

Con el paquete de TIM de junio 2026 la Variación de netos marcaba 166 legajos y en 156 la suba era sólo el aguinaldo: la
regla marcaba si variaba el neto entero **o** el neto sin retroactivos, anticipos cubiertos ni no habituales. Guille eligió
no marcarlo y sólo informarlo (D-119): ahora manda la variación sin retroactivos, anticipos cubiertos ni no habituales (el
SAC es no habitual), y el neto entero sólo cuando el mes anterior no tiene neto habitual. El legajo que sube sólo por el SAC,
un retroactivo, un premio nuevo o un anticipo cubierto queda en la tabla con sugerencia «explicado» y una línea
«Informativo» con las dos variaciones; no cuenta en el semáforo. El anticipo descontado sin pagar se sigue marcando
siempre. El script sigue con la regla anterior. Cubierto en `tests/meta4PaqueteControl.test.js`.
**[cambió el 24/12/2026: al neto habitual se le devuelve lo que el SAC subió de aportes y Ganancias, y también se marca si los haberes
habituales varían más del umbral; ver D-144]** **[y el feriado y la suspensión se miran de las dos formas; ver D-173]**


### 15.19 Contribuciones (08): retroactivos pagados con el mes (09/12/2026, tanda 5)

La tanda 5 (main contra la versión anterior a los arreglos del día, 18 paquetes) dejó dos falsos positivos de la app,
los dos por retroactivos:
- **ART variable sobre un retroactivo pagado el mismo día (PGI noviembre):** Meta4 calcula la ART una vez por fecha de
  pago. El retroactivo de octubre (2.159.398,15 en la remuneración imponible) se pagó el 25/11 con imputación octubre y sin
  ART propia, y la ART de la paga de noviembre se calculó sobre las dos bases: (23.953.383,15 + 2.159.398,15) × 2,3 % =
  600.593,97, igual a lo liquidado. La app comparaba sólo con la base de noviembre (550.927,81, diferencia 49.666,16 = 2,3 %
  del retroactivo). **Ahora**, si una paga no cierra, se le suma la base de las otras pagas del legajo con la misma fecha de
  pago, otra imputación y sin el concepto; si así cierra, es igual y se cuenta en la nota. Vale para la base supuesta y para
  la fórmula. **Desde el 24/12/2026** se prueba también con las pagas anteriores del mes sin ART propia (PGI julio), todo o
  nada, y cada paga explica a una sola (D-170).
- **Valor fijo que la fórmula liquida como "valor menos lo ya pagado" (TIM noviembre, INACAP 6155):** la fórmula es
  `acum = …CONT_CTO6155`, `valor = #6154`, `acaba(valor - acum)`. El precio de octubre se cargó en noviembre y la paga del
  20/11 con imputación octubre liquidó sólo la diferencia (6.043,37 − 5.919,51 = 123,86). La app (y el script) comparaban
  cada paga contra el precio a la fecha de pago (6.167,24): 65 legajos marcados. **Ahora**, para esas fórmulas, se suma lo
  pagado con la misma imputación hasta la paga y se compara contra el valor vigente en la fecha de imputación, con el
  convenio de esa fecha. Por convenio y por sindicato.
- **Sin cambiar:** el script tiene los dos defectos. En Datos bancarios (06), Lowsedo marca un legajo porque el paquete
  trae dos filas de pago para el mismo legajo con y sin ceros a la izquierda (una vacía, cargada después) y la clave de
  legajo por defecto las junta: se resuelve con la clave del cliente (`legajoKeyMode`), a decidir con Guille. Cubierto en
  `tests/meta4PaqueteContribuciones.test.js` (93 asserts; los dos casos nuevos fallan sin la corrección).

### 15.20 Dotación (07): el alta del mes que no cobró (24/12/2026)

El 07 sacaba las altas de los liquidados, así que un ingreso que faltó liquidar no aparecía en ningún lado (D-140).
- **«Alta sin liquidar este mes», a revisar:** el legajo con alta según `fases_alta` y ningún pago en el mes. Entra quien
  ingresó después de lo que cubrió la liquidación del mes anterior y hasta lo que cubrió la de este mes: el último pago a
  legajos sin baja, sin pasar del último mes imputado. Suma en las altas de la cuenta, que deja de cuadrar.
- **«Alta posterior a la liquidación del mes», informativo:** ingresó después de esa fecha y se espera que cobre el mes que
  viene. No cuenta para el color.
- **No se marca** quien cobró algo en el mes en otra empresa de la base. Con corte por empresa, el alta de otra empresa
  tampoco, y la que no tiene empresa en la historia sale sólo en las notas.
- El liquidador puede aceptar el alta sin liquidar: deja de contar para el color de ese mes (D-167).
- **A confirmar con Guille:** la fecha hasta la que se espera que un alta cobre. No se corrió con paquetes reales ni se comparó
  con el script. Cubierto en `tests/meta4PaqueteV3.test.js`.

### 15.21 Ocho paquetes reales con planillas y archivos de banco (24/12/2026)

AYSA, Bonafide (noviembre y SAC de junio), Ford, GSMA, PGI y Piano (noviembre y SAC de junio), corridos con `scripts/controles-automaticos.mjs`.
Se verificaron por primera vez con archivos reales los formatos **PAY 1023** (Piano) y **BBVA 250** (PGI), y se agregó el de 130 caracteres de
Bonafide. Siguen sin archivo real Provincia, Credicoop, el Excel y la cuenta en dólares. Reglas nuevas del 08 y del 20: D-172.

### 15.22 Tres controles nuevos y el CBU o CUIL repetido (24/12/2026)

`js/controls/meta4PaqueteHaberes.js`, D-180. La pantalla pasa de 21 a 24 controles.

**23 · SAC liquidado contra recalculado** (`m4p_sac`). Mejor remuneración mensual del semestre / 360 × días (LCT, art. 121 a 123; la validación legal
es de un profesional), contra todo el SAC del semestre pagado hasta el mes. La remuneración es la base del SAC que guarda Meta4 (concepto 3600), con
los retroactivos en el mes al que se imputaron: si a esa base le falta un concepto, el control no lo ve. Los días salen de las fases de alta con
meses de 30, menos el concepto 580. Con liquidación final y reingreso, cada tramo va con su mejor mes.

- **A quién mira:** quien cobró SAC en el mes; quien se fue y cobró; en junio y diciembre, todos; quien cobró un retroactivo de un semestre cerrado;
  y en enero y julio, a todos, sólo para ver si quedó pendiente el ajuste del semestre que cerró.
- **Las explicaciones se prueban rehaciendo la cuenta:** mínimo de un mes, antigüedad reconocida, falta el ajuste, sin las vacaciones en la base,
  otro mes que no es el mejor, todo lo remunerativo, sin descontar los días. Sin ninguna, «Probablemente real».
- **«Sin las vacaciones en la base»** se da por explicado sólo si a nadie del mes se le pagó con eso adentro.
- **Un día de diferencia** se tolera sólo a quien no tiene el semestre entero, y se cuenta en las notas.
- Quien cobró haberes con aporte y no tiene base de SAC en el semestre (pasantes) queda nombrado en las notas.
- **El ajuste del SAC** se reconoce por el número (3633, 3643, 3854, 3855, 3857) y el nombre: los tres últimos, sólo si dice ajuste (D-206).
- **Una contratación anterior sin SAC** (pasantía) no suma días si la nueva arranca la antigüedad de cero y antes cobró sin base de SAC ni descuento de jubilación (D-206).

**24 · Concepto que falta** (`m4p_concepto_falta`). Haberes que el legajo cobró en cada uno de los tres meses anteriores y este mes no. Afuera, por el
nombre, lo que va y viene (extras, vacaciones, licencias, feriados, SAC, anticipos de sueldo, retroactivos, descuentos). Si le falta a la mitad o más
de los que lo cobraban, sale un aviso por concepto. Guardias, nocturno, comisiones y premios salen sin sugerencia. Parámetro del cliente:
`conceptos_que_pueden_faltar`.

**25 · Aumento sin retroactivo** (`m4p_aumento_sin_retro`). Valores cargados en la fase de alta con vigencia en el mes o en los tres anteriores. Está
pagado si lo liquidado para ese mes es el valor nuevo o subió al menos la mitad del aumento; no está pagado si no se movió. Si bajó o subió menos, si
el paquete no trae el valor anterior o si no hay paga, no se sabe: va a las notas con los legajos.

**06 · Datos bancarios** suma el mismo CBU en legajos de distinto CUIL, y el mismo CUIL con dos legajos en la misma empresa. Mira a quien cobró contra
todos los datos de pago vigentes. La misma persona en dos empresas no se marca. El CBU nunca se muestra entero. Para el CUIL hace falta `empleados`.

**Con archivos reales** (junio y noviembre de 2026 en 13 clientes, más julio y agosto en los que tuvieron ajustes):

| Control | Qué se vio |
| --- | --- |
| SAC | en junio, 2.441 legajos: siete clientes cierran completos, cinco tienen de 1 a 4 casos y Sportline 45 de 642, por qué entra en la base |
| SAC, ajuste pendiente | en julio, Sportline 10 y DLA 10, Carrier 1 y TIM 1 |
| Concepto que falta | de 0 a 18 legajos por cliente y mes |
| Aumento sin retroactivo | DLA 95 en noviembre y 79 en junio; ninguno en el resto |
| CBU repetido | un caso, en Carrier |

Dos auditorías aparte rehicieron las cuentas desde los archivos: 4.274 SAC y 174 aumentos, todos iguales después de corregir lo que encontraron.
**Límites conocidos, sin caso real:** un ajuste de SAC sin semestre en el nombre pagado en julio junto con una liquidación final del segundo semestre
va al primero; y con baja y reingreso en el mismo mes, si el primer tramo tiene menos días que los de descuento, se pierden días.

### 15.23 De enero a noviembre de 2026 en 14 clientes: Aportes sobre SAC y Contribuciones (25/12/2026)

Los paquetes de noviembre traen los pagos desde octubre de 2025, así que sirven para correr meses anteriores (menos Novedades, Contabilidad desglosada,
Ausentismo, Valores forzados, Datos bancarios y Sobregiros, que leen tablas del mes). DLA y TIM dieron lo mismo con su paquete propio de junio. Ningún
control se cayó. Lo que marcaba de más se corrigió en D-179 (03) y D-182 (08). Las dos correcciones se auditaron tres veces contra la versión anterior.
- **No es falla:** Variación de netos en junio (horas extras, premios, comisiones, altas con el mes incompleto).
- **Artefacto de correr un mes viejo:** la ART variable de Lowsedo de enero a marzo (el porcentaje cambió de escala en abril y la fórmula es la de noviembre). Resuelto en D-207.
- **Sin corregir, ya pasaba:** la misma ART fija pagada dos veces en dos pagas distintas, cada una con el valor bien, no se marca.

### 15.24 Contribuciones y Aportes sobre SAC con dos zonas y varias finales (25/12/2026)

Diciembre de un cliente de 437 legajos, con finales y dos juegos de porcentajes patronales. Contribuciones pasa de 423 marcados a 11 y Aportes sobre SAC de 101 a 5
(D-204). Los 11 que quedan: ART fija de la final con el valor del mes anterior (5), ART variable distinta de su fórmula (5) y un porcentaje que no siguió a su grupo (1).
Los 5 de Aportes sobre SAC son el tope gastado por un ajuste del semestre anterior, que ya era un criterio abierto.

### 15.25 Un cliente de 650 legajos marcado entero (25/12/2026)

Contribuciones y Ganancias marcaban a toda la nómina de un cliente nuevo para la app (D-207). La fórmula de su ART variable suma conceptos y les resta lo ya acumulado en el mes; el
porcentaje cambió en julio y la diferencia se pagó en otra corrida; y cuatro corridas del año ajustan sólo contribuciones, sin pagarle a nadie.
Contribuciones pasa de más de 600 marcados por mes (julio aparte) a entre 0 y 22; Variaciones de abril, de 583 a 61. De paso, Lowsedo en diciembre pasa de 12 a 0 y DLA en abril de 19 a 4.

### 15.26 Un cliente de casi 8.000 legajos (26/12/2026)

Los criterios están en D-210. Verificado con octubre a diciembre de 2026 de ese cliente (un recorte de 107 legajos) y con 176 meses de los otros 17. La revisión metió errores a propósito en el
recorte (aporte real y estimado juntos, estimado cien veces menor, días de más pagados, ART fija en cero): se marcan todos menos el estimado que la base no restó, que lo ve «el impuesto recalculado» cuando puede
comparar.

| Control | Antes | Ahora, en los 176 meses |
| --- | --- | --- |
| Contribuciones | 1.663 | 1.649: 12 decían que no había ART fija cargada y sí había, 2 eran la ART fija de dos meses |
| Ganancias, liquidado contra tomado | 1.001 | 975: 13 legajos con el aporte sobre el SAC estimado |
| SAC, Aportes con tope, el impuesto recalculado | 230, 402 y 1.107 | igual |

**Sin verificar:** si el tope tiene que bajar por los días de suspensión o de ausencia es criterio de H&A, y por eso se sigue marcando.

### 15.27 Los primeros nueve meses del mismo cliente (26/12/2026)

Los criterios están en D-211. Verificado con recortes de nueve meses de ese cliente (sin enero, abril ni mayo, todavía) y con los 176 meses de los otros 17, que no cambian en ninguno de los controles tocados.

| Control | Qué marcaba de más |
| --- | --- |
| Ausentismo | Casi toda la nómina de enero a marzo, por «Precio día de ausencia». En el recorte de marzo, de 136 marcados a 9 |
| Ganancias, el impuesto recalculado | Los reingresos cuya cuenta arranca de cero, con todo lo retenido antes como diferencia; y en septiembre, nueve legajos con un bono pagado dos días después de la mensual de abril |
| Concepto habitual que falta | El adicional por trabajar el fin de semana, en junio, julio y octubre |

La revisión armó a propósito un pago que no se contó, un reingreso con una parte contada y un enero con pagos de los dos tipos: los tres se marcan bien.

**Sin verificar:** si en los reingresos corresponde cargar el período anterior desde el primer mes es criterio de H&A.

### 15.28 El año entero del mismo cliente (26/12/2026)

Los doce meses, 92.400 legajos por mes sumados, corridos dos veces con el mismo resultado. La revisión de los hallazgos contra los datos crudos encontró dos cosas para corregir en la app (D-212):

| Control | Qué pasaba |
| --- | --- |
| SAC | Diez diferencias sin motivo entre marzo, junio y noviembre eran los días de descuento que trae un segundo pago del mes. En cinco de ellas el aguinaldo estaba bien o casi |
| Contribuciones | En octubre toda la nómina salió con la ART fija de septiembre y no había ningún aviso |

En los otros 16 clientes (164 meses) los dos controles dan igual que antes.

**Sin verificar:** si los días de un segundo pago van o no, en cada caso, lo dice la licencia y lo mira una persona.

## 16. Ganancias: lo liquidado contra lo tomado (25/12/2026)

Control `m4p_ganancias`, el mismo que con Axton (`importador-paquete-axton.md` §6 bis): mismas columnas, misma pantalla y otra cuenta (D-187). Vive en
`js/controls/meta4Ganancias.js`; `calcularGananciasDelPaquete` elige la de cada sistema. Es la parte «Acumulados» del Control IG de Guille.

**No hay que extraer nada nuevo.** Usa `i_acumulado`, `acumulado_largo`, `conceptos`, `totales`, `normas` y `fases_alta`, que el portero ya baja. Mejora con `rl_fechas` y `formulas_vigentes`.

| | De dónde sale |
| --- | --- |
| Lo liquidado | los conceptos del recibo (`i_acumulado`, sin las unidades), sólo de pagos que están en el acumulado largo |
| A qué renglón va cada concepto | los totales a los que suma según su norma del mes, buscados por el nombre del total («Conceptos Tributables»; «Total Mensual Otras Deducciones», «Sindical» o «Ded Sindicales») |
| Los aportes | el concepto del recibo (6005, 6018, 6041) o, si el pago no lo trae, sus componentes. Nunca los dos. En la obra social se suma además el Anssal que el recibo trae en un renglón propio (6039, 6043 o 6044, si se llama así) |
| Lo tomado | las columnas que graban 4999, 6015, 6017, 6070, 6040 y 5010 |

Renglones: Bruto, Jubilación y ley 19.032, Cuota sindical, Obra social y Retención de Ganancias. Tolera hasta un peso de redondeo.

**El aporte sobre el SAC.** Hay bases que lo toman con el recibo (Piano) y bases que lo toman junto, el de todo el año, en la última liquidación o en la
final (GSMA, Bonafide, PGI). En las segundas, la diferencia del mes no se marca. En el último pago del año o de la baja se controla que lo tomado en el año
(4992 a 4994) sea lo descontado (6002, 6012, 6034 y, si la base lo llama Anssal, 6043 o 6044), sin contar lo que quedó imputado a un año anterior. Si el paquete no trae enero, sólo se ve si lo tomó. El año se da
por cerrado cuando el paquete llega al siguiente o cuando en diciembre ya se le tomó a la mitad o más de los que siguen. Cada pago es del año de su fecha de pago
de Ganancias (`FECHA_PAGO_IG_ST` de `rl_fechas`): a mes vencido, el del 25/12 es del siguiente (D-200).

**A quién no le calcula Meta4 (D-200).** Si la fórmula del 4999 corta en cero para un centro de trabajo (`si @223 = "TF" entonces acaba(0)`), no se marca al que no
tiene nada tomado en ningún mes del paquete, siempre que a la mitad o más de los que cobraron en su empresa les pase lo mismo. Salen todos en una nota y no entran
en los totales de control ni en el porcentaje del semáforo.

**Qué más marca:** el que cobró y Ganancias no le tomó nada, y al revés; el que cobró algo que entra en cuotas y no tiene ninguna cuota tomada en el mes.

**Qué avisa en amarillo, sin contarlo como legajo:** un haber que no entra a Ganancias ni está exento; un pago sin conceptos para la mitad o más de los que
lo cobraron; conceptos de un pago que a ese legajo le falta en el acumulado; un renglón que la base no guarda; un diciembre sin el pago que cierra el año.

**Qué no controla, y lo dice en las notas:** el SAC pagado, que Meta4 reparte en el año; de cuánto es la cuota; y lo que no sale en el recibo y se lee del
acumulado (en PGI, toda la cuota sindical).

**Verificación.** Piano, GSMA, Bonafide y PGI, de 10/2025 a 11/2026 (56 meses de cliente): los renglones cierran en todos y quedan marcados cinco legajos,
todos en PGI 12/2025, por el aporte sobre el SAC que Ganancias no tomó antes de la baja. Con el paquete cortado en el mes que se controla da lo mismo, salvo
un legajo de PGI 10/2025 con un concepto que aparece por primera vez. Se auditó dos veces, metiendo errores a propósito en los datos reales.

**Segunda vuelta, todo 2026 (D-191).** AYSA (12 meses), Ford (3), TPA (6), Copetro (11), Lowsedo (6), Piano y Bonafide (12). AYSA, Ford y TPA marcaban a casi
todos por el Anssal y ahora cierran, menos: un legajo en AYSA en septiembre, octubre y diciembre (el aporte del SAC al irse) y 31 de 49 en TPA en junio, cuando se
liquidó a la vez algo de junio de 2025 y parte del aporte sobre el SAC quedó con esa fecha o no se tomó. Lowsedo marca 2 o 3 por mes.

**Tercera vuelta (D-200).** Carrier, enero a abril de 2026: de 137 a 160 legajos marcados por mes a 0, 0, 0 y 4, con el Bruto y la retención iguales al centavo de
enero a marzo. Otros 15 clientes, 152 meses antes y después: sólo cambia el aporte sobre el SAC del año, en Finadiet (4 legajos), Ford (5), Plastic Florida (5)
y TPA (2). A unos la final no les tomó, o les tomó de menos, el aporte de diciembre o de junio; a otros se lo tomó dos veces.

**Campari no deduce la cuota sindical.** Marca a los 43 a 47 legajos que la tienen, todos los meses. No es el control: la fórmula del 6070 en esa base corta en cero
salvo para un tipo de empleado, y lo descontado queda sólo en el 7530. Falta que Willy diga si es a propósito.

**Límites conocidos, sin caso real:** una base que imprima el 6041 completo y además el Anssal marcaría a todos; la baja con la final pagada el mes siguiente se marca hasta que esté esa final (la fila lo dice); al legajo sin fila en
`fases_alta` no se le controla la final; y dos legajos que sean los únicos de un pago sin acumulado se toman como liquidación borrada.

## 17. Ganancias: el impuesto recalculado y contra los meses anteriores (25/12/2026)

Controles `m4p_ganancias_impuesto` y `m4p_ganancias_variaciones`, los mismos que con Axton (`importador-paquete-axton.md` §6 ter): una sola cuenta para los dos
sistemas (D-188). `js/controls/meta4GananciasFilas.js` arma con las tablas del paquete las filas que esa cuenta lee. **No hay que extraer nada nuevo:** usan
`acumulado_largo`, `i_acumulado`, `conceptos`, `totales`, `normas` y `rl_fechas`, y mejoran con `fases_alta`, `rl_columnas` y `empleados` (el CUIL, para el F.572).

**Las filas.** Una por legajo, pago e imputación, con los renglones del acumulado largo. Lo que cambia según la base:

| | Qué se hace |
| --- | --- |
| Un renglón que la base no tiene | si es una deducción vale cero, porque no la usa; si es de la cuenta, no se sabe. Sin `rl_columnas` no se distingue y no se sabe ninguno |
| Una columna con otro nombre | personal doméstico, educación (tres nombres), préstamo hipotecario y alquiler: vale la primera que exista |
| Pagos a cuenta | `IG_DEB_CRED_BAN`: si hay, el legajo queda sin comparar |
| El bono en cuotas | en GSMA la cuota viene en cada pago; en Bonafide y PGI, sólo en el pago del bono, y después se suma a un acumulado. El mes del bono todavía no se sabe cuál es y la cuota va también al acumulado. Queda siempre la cuota del mes y el acumulado con ella adentro |
| Lo acumulado, con o sin la corrida | Piano y GSMA la incluyen en el bruto y los aportes, y Bonafide y PGI no; en lo retenido, sólo Piano. Lo decide la cuenta: la manera con la que cierran más legajos |
| La base del tope del 35 % | lo que suma a gravados, a aguinaldo o a lo que entra en cuotas, más el reintegro por trabajo en casa (se reconoce por el nombre). Con dos imputaciones en un pago va toda en la del mes. Si falta uno de esos totales, la norma de un haber o los conceptos del pago, no se sabe |
| Prepaga, seguro de vida y sepelio del recibo | el 7545 (sólo si la base tiene el total «IG Total diferencia plan de salud») y lo que suma a «Seguro Vida» y «Seguro Sepelio», acumulado en el año. Si falta el total, un recibo o el principio del año, no se sabe; salvo para quien ingresó después. Piano y GSMA no tienen el 7545 sino el 7110: si nadie lo tuvo, ni otro concepto de prepaga en el recibo, es cero; si alguien lo tuvo, no se sabe |
| Dos pagos por mes y retención en uno | Copetro hace la cuenta el 15 y el 20 y retiene sólo el 15. Se controla el que retiene (D-191); del otro, la cuenta sola |
| El orden de los pagos del mes | el de la fecha de pago para Ganancias, no el de la fecha de pago (D-194) |
| El pago de diciembre a mes vencido | es de enero del año que viene: no se compara con las tablas de este año, y se marca si dedujo el mínimo del año entero. Si en el mes hay otro que es de este año, se controla ése (D-195) |
| La final que salteó el pago anterior | si el bruto, los aportes y lo retenido acumulados salen iguales que sin ese pago, se rehace la cuenta con él adentro: seis finales de un cliente, cinco con retención de menos (D-202) |
| La cuota sindical acumulada | en TIM le falta la del mes, y el control la suma (D-195) |
| La indumentaria y el seguro mixto | `IG_INDUMENTARIA` o `IG_INDUMEN`; `IG_SEGURO_MIXTO` o `IG_SEGURO_MIXT` (D-196) |
| Lo retenido por otro empleador | `IMP_ANT_EMP`. Si la base no tiene la columna, no se sabe |
| El año | el de la fecha de pago de Ganancias: a mes vencido entra el pago de diciembre, que es de enero. El año está completo si hubo una corrida con la cuenta en cada mes de pago desde enero (a mes vencido, desde diciembre), o desde el que ingresó: uno especial no alcanza |

**Lo que se corrigió en la cuenta común al probarla** está en D-189: el tope por pago, el tope propio de Meta4, las tablas antes de julio, y el cambio de tabla en
las variaciones.

**Verificación.** Piano, GSMA, Bonafide y PGI, enero a noviembre de 2026, sin el F.572. Se auditó metiendo errores a propósito en esos datos:

| | El impuesto recalculado | Contra los meses anteriores |
| --- | --- | --- |
| Piano | 0 marcados | 11 a 16 de 22 |
| GSMA | enero 10 de 10 y julio 11 de 11, con la tabla del semestre anterior; abril 1, retuvo más del 35 % | 2 a 8 de 11, y los 11 en marzo, cuando pagó el bono |
| Bonafide | junio 1: un seguro de vida que no entró en la cuenta y se corrige en julio | 0 a 6 de 9 |
| PGI | 0 marcados | 3 a 13 de 11 a 20 |
| Copetro (D-191) | marzo 20 de 118 (el pago del bono no devolvió, se compensa en abril), julio 47 con la tabla del semestre anterior, junio, agosto y diciembre 1; el resto, 0 | sin revisar |
| Campari | de 1 a 2 por mes, y 7 en abril y 6 en junio (sobre todo, más del 35 %) | sin revisar |
| Coty, enero a julio | julio 2, bajas con la tabla del primer semestre; el resto, 0 | sin revisar |
| Plastic Florida (D-194) | enero 38 (el pago del 20 no retiene y no hay un mes anterior con qué compararlo), julio 19 con la tabla del semestre anterior; el resto, de 1 a 3 | sin revisar |
| Finadiet (D-196) | 0 o 1 de 370 por mes | — |
| TIM (D-195) | junio 39: los ajustes de aportes figuran como tomados y no se dedujeron; diciembre 1; el resto, 0 o 1. La base guarda los conceptos del recibo sólo de los últimos siete meses: de enero a mayo no se mira el tope ni lo liquidado contra lo tomado | diciembre 15 de 170 |
| Bonafide, diciembre (D-195) | 9 de 9: dedujo el mínimo del año anterior | 3 de 9 |
| AYSA, Ford, TPA, Lowsedo | Ford 2 y Lowsedo 1, desde febrero; AYSA y TPA, 0 | sin revisar |

**Sin verificar:** el F.572 real contra Meta4 (sólo con un ZIP inventado; en Bonafide a un legajo se le toma más prepaga que el 5 % de su ganancia neta), una base que se llame distinto en los renglones de la cuenta (el control lo dice y no
corre), la liquidación anual, y diciembre de 2025, que no tiene tablas cargadas.

## 18. Planilla estándar de novedades (30/12/2026, D-236)

**Estado:** en la app para el 10 y el 12 de la planilla. Lee `js/controls/planillaEstandar.js`; los tests son `tests/planillaEstandar.test.js`.

Un `.xlsx` con dos hojas, con los encabezados en la fila 1 y sin logo ni filas de más. Se reconoce por los encabezados de «Novedades», no por el nombre del archivo.

**Novedades**, una fila por persona y novedad:

| Columna | Qué lleva |
|---|---|
| Legajo · N° de empleado · Nombre | El legajo es el del sistema. |
| Novedad | Si empieza con Vacaciones, Licencia o Ausencia va al control de ausencias. |
| Dato del cliente · Unidad | El número tal como está en la celda del cliente, y si son pesos, horas o días. |
| Desde · Hasta · Detalle | dd/mm/aaaa. En un sueldo, desde cuándo rige; en un retroactivo, el mes que se paga. En «Ficha», el Detalle lleva «nuevo (antes: anterior)». |
| Pestaña de origen · Celda | De dónde salió. La app abre esa celda y compara. |
| Archivo de origen | Opcional. Obligatorio en la práctica con más de una planilla del cliente: si la pestaña se repite y falta, se avisa (D-243). |
| Dónde va en Meta4 | «Novedad» (se carga), «Sueldo» (fase de alta), «Lo calcula Meta4» (retroactivo) o «Ficha» (no se paga: va contra la ficha del legajo, abajo). |
| Concepto Meta4 · Valor para Meta4 | El concepto es un número; el valor, ya con la cuenta de carga. |
| Concepto Axton · Valor para Axton | Con lo de Meta4 vacío, la novedad va sólo en Axton: se comprueba contra la celda del cliente y no contra lo cargado (D-247). |

**Control de origen**, una fila por columna del cliente que tenga números: Pestaña, Columna, Título, Novedad, Concepto Meta4, Números, Usados, Qué es lo que no se usó y Celdas de personas sin usar. Esta última nombra, una por una, las celdas en la fila de una persona que no son una novedad. También lleva «Archivo de origen».

**Datos escritos como texto (D-243).** Una marca (SI, X, VERDADERO) o un texto con un número, también en letras («un día»), cuenta igual que un número: en una columna sin novedades hay que explicarla; en una de novedades hay que pasarlo o nombrar la celda. No cuentan una fecha o un CUIL solos, un cero con unidad, los títulos ni las filas de totales. En una columna sin novedades, una frase sin ningún número («quitar») no se ve: ahí la explicación de la columna es lo único que hay. La fila de los títulos se reconoce porque coincide con «Título» de Control de origen, que va tal como está en la planilla; ante la duda se marca de más.

| Dice la celda | Dato de la estándar | Cómo sale |
|---|---|---|
| 1$500 · 16 hs · SI | 500 · 16 · 1 | Comprobado |
| 2$500 · agregar 1 día, total 25 · 1.500 | cualquiera de sus números | Comprobado, y aviso «Datos sacados de un texto» |
| -$500 · 500 usd · (500) | 500 | Comprobado, y el mismo aviso |
| 1$500 | 700 | «No dice lo mismo» |

**Varias planillas del cliente (D-243).** Cada dato se comprueba contra su archivo, por nombre. La extensión y el «(1)» del navegador no importan, salvo que haya otro archivo con el que confundirlo. Un archivo que no se usa va en Control de origen con «Archivo de origen» y «Qué es lo que no se usó», sin pestaña ni columna: no se controla y sale en un aviso. Un archivo citado y no subido, también.

Una fila a la que le falta un dato no se adivina: no se compara y sale como aviso. Igual se comprueba contra su celda, así no sale además como dato sin pasar (D-247). Si falta una columna, el archivo no se lee y dice cuál.

**Lo que se avisa desde D-247:** una novedad que cita la celda de otro legajo, un número sin persona en una columna de novedades (el pie que suma la columna no cuenta), la misma novedad dos veces, un legajo con dos nombres y una celda con #REF!. «Celdas de personas sin usar» acepta un rango, `D14:D20`. Un dato menor que 1 se compara con más decimales: 22,5 % no es 22 %.

**Cambios de ficha (D-241).** `js/controls/cambiosDeFicha.js`; tests en `tests/cambiosDeFicha.test.js` y `tests/planillaEstandar.test.js`. El nombre de la novedad dice de qué dato habla: puesto o cargo (`hist_puestos`, `puestos`), categoría (`hist_categor`, `categorias`) o convenio (`hist_convenios`, `convenios`).

| Qué encuentra en Meta4 al último día del mes | Cómo sale |
|---|---|
| El nombre que pidió el cliente | Bien, con la fecha desde la que rige |
| El anterior, o nada | «En la planilla y no cargado», con el que sigue |
| Otro que empezó a regir este mes o el anterior | «Cargado con otro valor» |
| Un cambio del mes que la planilla no trae | «Cargado sin estar en la planilla» |
| El paquete no trae la tabla, o es otro dato (área, centro de costo) | Aviso «Cambios de ficha sin comparar» |

En Dotación van los cambios que rigen desde el primer día del mes anterior, sin alerta. Si la historia trae la fecha de carga, no se repite lo que ya estaba cargado al cierre del mes anterior. `hist_puestos` no la trae: un cambio de puesto puede salir dos meses seguidos.

Con Piano 11/2026 v5, bajado el 30/12: los 4 cambios pedidos dan bien y no sale ninguno de más. En Axton, un cliente de 305 legajos: 5 de categoría y 3 de puesto de octubre a noviembre.

**Corrido con Piano 11/2026, antes de D-241.** Sola la del cliente: 15 novedades iguales. Con la estándar: 62 iguales, todos los datos comprobados y 4 cambios de puesto para mirar a mano. Con el paquete que tiene errores puestos a propósito marca un bono de más, otro con otro valor y un sueldo cambiado, que antes no se veía. Con la estándar alterada marca el bono borrado, el dato cambiado y la columna sin explicar.

