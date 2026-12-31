# Pruebas pendientes de tu lado — auditoría al 2026-08-21

> **Qué es esto.** Todo lo que se construyó y mergeó y que **ninguna persona probó todavía con un
> archivo real**. Agrupado por control o reporte, no por PR: lo que importa es qué pantalla abrís y
> con qué archivo, no en qué rama se escribió.
>
> Reemplaza a la sección "Pruebas pendientes de tu lado, por cliente" de `ROADMAP.md` (que quedó al
> 2026-08-17 y no cubre los 15 PRs que entraron después). Se regenera con la skill
> `pruebas-pendientes`.
>
> **Revisión del 2026-08-21 (segunda pasada).** La vista estándar de resultados dejó de estar contada
> por tanda de trabajo y pasó a estar contada **por pantalla**: §6 bis tiene una entrada por control,
> ordenadas de la que puede darte un número mal y coherente a la que se ve sola, cada una con qué
> mirar, cómo se ve si está bien, qué pasa si está mal y el número contra el cual confirmarlo. Se
> sumaron §6 ter (los cuatro bugs de criterio que aparecieron mirando la pantalla) y §6 quater (las
> decisiones que las tandas tomaron sin vos, con la alternativa descartada al lado).
>
> **Qué significa "verificado" acá.** Que el cálculo se comprobó contra un archivo real y/o contra un
> armado manual, y que las cuentas dan. **No** significa que vos hayas visto la pantalla: la app se
> abrió con Playwright, y hay cosas —las descargas de Excel, sobre todo— que en el entorno remoto
> directamente no se pueden ejercitar porque la red bloquea los CDN de las librerías.

## Lo primero, en orden de riesgo

**Los resultados, en una sola pantalla (28/12 y 30/12, D-222 y D-235).** Es lo que se abre al terminar una corrida. Probado con Geopagos 12/2026 y con datos inventados; falta con tu mes.

- **La cuenta:** «Faltan resolver N casos» baja con cada respuesta. Si todo está bien, llega a «Todos los casos están resueltos»; si marcaste algo «Lo corrijo», a «Falta corregir N casos», en amarillo.
- **La franja azul:** ¿alcanza con los cuadros para saber cuánto falta? Tocá uno: tiene que abrir ese control. ¿Hace falta el nombre a la vista?
- **Lo que se sacó:** la escala contra el umbral, las tarjetas con el mini gráfico y las solapas «Resumen» y «Detalle». ¿Extrañás algo?
- **El orden:** en cada grupo van pre nómina, nómina y post nómina, y los cuadros de la franja van en el mismo orden (29/12, D-228 y D-235).
- **Variación de netos:** ¿alcanza el resumen para tocar «Está bien» sin abrir la cuenta? ¿Sobra o falta algún concepto? ¿Se extrañan los aportes? ¿Ayudan el celeste y el ocre a ver qué subió y qué bajó? Abrí dos o tres y compará contra el recibo: cada concepto tiene que dar igual, y los aportes van sumados en un renglón (29/12, D-230).
- **Avisos (30/12, D-233):** volvé a ejecutar un mes con la planilla del cliente. ¿Se entiende cuál es cada aviso y qué hacer sin abrir otra cosa? ¿Se extraña algo?
- **Planilla estándar de novedades (30/12, D-236):** subí la estándar junto con la del cliente. ¿Se entiende «datos comprobados contra la planilla del cliente»? Abrí un sueldo y un retroactivo de «Dieron bien» y compará con el Excel y con Meta4. Con un cliente que manda varias planillas o versiones: ¿los avisos dicen bien qué archivo falta o cuál se reemplazó? (D-243). Las dos plantillas de Finadiet 11/2026 ya se comprobaron sin pantalla: 789 de 789 datos. Falta compararlas contra Meta4. Con un cliente sólo de Axton: ¿se entiende que se comprobó contra la planilla y no contra lo cargado? ¿Los avisos de números sin persona, novedades repetidas y dos nombres sirven o molestan? (D-247).
- **Cambios de puesto, categoría y convenio (30/12, D-241):** con un paquete bajado desde el 29/12 y la planilla estándar, abrí uno de «Dieron bien» y mirá en Meta4 que sea ése y desde esa fecha. En Dotación, ¿está quien cambió y nadie más?
- **Sin movimientos en el mes (30/12, D-234):** volvé a ejecutar el mes. ¿Los controles de ese grupo son los que de verdad no tuvieron nada ese mes?
- **Poco texto:** ¿alcanza con el «?» al lado del nombre del control para saber qué compara? Si la regla sirve, se lleva a los demás controles (29/12, D-231).
- **Quién es cada legajo:** pedí un paquete nuevo de Meta4 y fijate que cada uno traiga nombre, convenio, categoría y cargo, y que sean los del mes (29/12, D-230).
- **Los totales** de cada control tienen que coincidir con los de tu liquidación. Si no hay totales, es que ese control no guardó a todos los que miró.
- **Varios juntos:** filtrá un concepto o «del legajo … al …», elegí todos, respondé y mirá en «Respondidos» que sean ésos y ninguno más. «Deshacer» los devuelve.
- **Lo que dio bien:** en cada control abrí un par de legajos de «Dieron bien» y compará la cuenta con el recibo (D-223). En Ganancias está paso por paso.

**Paquetes, con lo cargado a la derecha (29/12, D-229).** Probado con Piano 11/2026 y datos inventados.

- **F.572 de dos meses:** cargá el ZIP de este mes y el del anterior. En SIRADIG, abrí dos o tres empleados con «Cambió su F.572» y compará con ARCA. Es lo único que no se probó con archivos reales.
- **Parámetros del cliente:** tildá uno, salí de la pantalla y volvé: tiene que seguir tildado.
- **La explicación de cada control** sale al pasar el mouse por el «?». Si algo que necesitás para decidir quedó escondido ahí, decilo.

**Pantallas y Excel con la marca (27/12, D-216).** Probado con datos inventados; falta con un mes real.

- **Excel de un control** (Netos, Brutos, NR…): abrilo en Excel de escritorio. Arriba tienen que estar el logo y la línea con control, cliente y mes, y los
  totales tienen que seguir sumando. Si tu planilla o una tabla dinámica se apoya en ese archivo, los encabezados bajaron dos filas.
- **Control de Netos:** con dos o más meses corridos en el mismo navegador, las barras tienen que coincidir con el neto de cada mes (pasá el mouse por encima).
- **Volver:** filtrá, buscá un legajo, andá al inicio y volvé con la flecha del navegador.

**Rendimiento de Marval, 12-2026 (23/12).** El cálculo ya se corrió con los archivos reales; falta verlo en pantalla.

- Rendimiento vs Tabulado y Rendimiento x EE, con el Tabulado de la 01 y el de la 03 en el casillero de la otra empresa y
  los rendimientos corregidos: todo sin diferencias. **Antes de correr, apretá "↺ Restaurar defaults"** en la agrupación de
  conceptos: si tu navegador ya guardó la anterior, Precio y Cargas no cierran.
- Rendimiento vs Asiento: el FAL ya se corrió con la Contabilidad real y dio 0,00 (visto en el Excel). Falta verlo en
  pantalla: sale en el Resumen y arriba de la tabla de la Planilla.
- El Excel de Rendimiento vs Asiento, bajado de nuevo: el FAL es una columna más de la hoja "Resumen", antes del COSTO
  TOTAL, y ya no hay hoja "FAL" (D-218). Si la corrida es anterior, correla otra vez para ver el FAL de cada centro.
- La Planilla en pantalla lleva el mismo bloque FAL. CONTA y CTRL salen en la fila de TOTAL con «Todos» puesto; con otro
  filtro van vacíos.

Si sólo tenés tiempo para tres cosas, son estas, y en este orden:

1. **Control de Netos (Sportline)** — el cálculo cierra completo (0 con diferencia sobre 619 legajos),
   pero hay **tres cosas mergeadas que nunca viste**: tus tres arreglos, el Detalle rediseñado en fichas
   y un bug de unidades que afectaba a 263 legajos. Más el tilde de jubilado, que nadie vio funcionando
   en pantalla. §1
2. **Contabilidad Desglosada + Asiento (COTY)** — el cálculo cierra al centavo contra el prototipo, y
   desde el 2026-09-15 ya se pudo abrir el `.xlsx` en un navegador real (fixture inventado, con
   `npm run servir:local`) y confirmar el cambio del `0,00` de DEBE/HABER. Pero **nadie abrió todavía
   los Excel con el archivo real de COTY**, que sigue siendo el riesgo más silencioso de la lista: un
   archivo que sale mal formateado no lo detecta ningún test. Y ahí hay algo más para mirar: las
   **tres columnas que pidió Contaduría del cliente** (legajo sin ceros, número de cuenta y número de
   concepto de Meta4), que se probaron con datos inventados y no todavía con el archivo real. §2
3. **Novedades N1 + N2 (SIASA / Merz)** — dos controles nuevos, completos y en el registry, que
   **no vieron un solo archivo real**. El layout del importador está deducido de un relevamiento, no
   confirmado. §4 y §5

Y una cuarta que no necesita ningún archivo y se destraba con sólo mirar la pantalla: **las 21
pantallas de la vista estándar de resultados ya están integradas a `main`**, las ocho tandas completas
(D-088). Lo único que falta es que las mires una por una: **§6 bis** las tiene control por control,
ordenadas por qué tan callado es el error de cada una, y arranca con las cinco cosas que se miran una
sola vez y quedan probadas para las 19 planillas. Aparte, **§6 ter** son los cuatro bugs de criterio
que aparecieron mirando la pantalla y cómo confirmar que quedaron arreglados, y **§6 quater** las
decisiones que las tandas tomaron solas, con la alternativa descartada al lado, para que las confirmes
o las mandes atrás.

---

## 1 · Control de Netos (Sportline / IFSA)

**Qué es.** Rearma el recibo teórico de cada legajo desde el Tabulado y verifica que el neto liquidado
coincida.

**Cómo llegó hasta acá.** El cálculo **cierra completo**: contra los tres Tabulados reales de Comercio,
**0 legajos con diferencia sobre 619**. Ese resultado salió de los cinco criterios que confirmaste el
2026-08-20 (las alícuotas se leen del Tabulado empleado por empleado, el anticipo de incentivo no
aporta, el acuerdo es del convenio, los puestos sin aportes son los del puesto y no los de obra social
en cero, y el jubilado que sigue trabajando se sospecha y lo confirma el analista): las diferencias sin
explicar bajaron de 206 a 17 y de ahí a 0.

**Lo que está mergeado y no viste, que ahora son tres cosas y no una:**

- **Los tres arreglos que pediste en vivo** — rótulo de la tolerancia en pesos, columna Nombre, rótulo
  de Empresa configurable, y el filtro de 4 categorías (que de paso corregía que "con diferencias"
  ignorara tu tolerancia y midiera siempre con $0,01).
- **El Detalle rediseñado.** Pasó de planilla plana a las tres solapas del estándar, abre en Fichas si
  hay diferencias y en Planilla si cerró, con una tarjeta por legajo y la cascada del residuo concepto
  por concepto.
- **Un bug de fondo corregido de paso:** dos códigos que son de UNIDADES se estaban sumando como pesos.
  Afectaba a **263 legajos** de 05/2026.

### Qué mirar

| Qué | Cómo se ve si está bien | Si está mal |
|---|---|---|
| El rótulo de la tolerancia | Dice el monto **en pesos**, no "0,01" ni un porcentaje | Volvés a no saber contra qué se está midiendo |
| La columna **Nombre** y el rótulo de **Empresa** | El nombre al lado del legajo, y la empresa que configuraste | Vas a otro archivo a ver quién es cada uno, o sale otra empresa del grupo |
| El **filtro de 4 categorías** | Los cuatro números **suman el total de legajos** | Si "con diferencia" te muestra un caso que está dentro de tu tolerancia, el filtro quedó midiendo con $0,01 — ése era el bug de fondo |
| La corrida de los tres Tabulados de Comercio | **0 con diferencia sobre 619** | Cualquier número distinto de 0 es algo que cambió después de la verificación |
| **El tilde de jubilado** | El analista lo marca y el legajo deja de exigir la ley 19.032. Tienen que aparecer los de las tres empresas, en cualquier orden de carga | Corrido el 24/12 en una pantalla de celular simulada y cierra. Falta que lo vea un analista |
| **Los Tabulados completos**, con la fila del pago del anticipo (D-168) | 12 con diferencia sobre 631, los 12 con conceptos de egreso. Un anticipo pagado por 100 y descontado por 80 sale con 20 de diferencia y su marca | Si salen más, hay anticipos contados dos veces |
| El KPI "Legajos cruzados" del hero | Debería decir lo mismo que la tarjeta | **Hoy no coinciden y se sabe:** el hero cuenta 380 y la tarjeta informa 619. Está identificado y sin arreglar — no te asustes, pero confirmá que es sólo el número del hero |

**Cómo probarlo.** Cliente Sportline → Control de Netos → los Tabulados reales + el archivo de la
escala → correr. Pasá por las cuatro vistas (Resumen, Fichas, Planilla, exportado) y confirmá que el
nombre, la empresa y los números aparecen igual en todas. **Miralo también en tema oscuro.**

### Lo que espera una decisión tuya

- **El acuerdo no remunerativo que varía por categoría** (a veces fijo + porcentaje) sigue pedido desde
  el 2026-08-19 y **sin tocar a propósito**. Ojo: el criterio de que el acuerdo es *del convenio* ya
  quedó resuelto y aplicado; lo que falta es el mecanismo del monto cuando cambia por categoría. Es lo
  único de este control que puede dar un número mal y coherente.
- **¿Cada solapa tiene que exportar lo que se está viendo?** El handoff lo pedía —Fichas una hoja por
  legajo con su conciliación, Planilla la matriz con el TOTAL— y hoy las dos comparten el export que ya
  existía, que baja la reconstrucción completa. Sirve, pero no es lo que pedía el handoff. **Falta que
  digas si vale la pena.**
- La tolerancia de la comparación con el mes anterior, y el **calculador de AFA** (comparte la fórmula
  pero corre antes de liquidar — es otro control, no un ajuste de éste).

**Deuda técnica que no te traba:** esta pantalla fue la primera implementación de la vista estándar y se
hizo *antes* de que existiera la pieza compartida, así que su ficha y su planilla son propias y hay que
migrarlas. Cuando pase, la pantalla tiene que seguir viéndose igual.

**Detalle:** `specs/spec-control-netos.md`, D-067, D-068, D-075, D-076.

## 2 · Contabilidad Desglosada + Asiento (COTY, Axton)

**Qué es.** Convierte el "Totales de Concepto" de Axton en la desglosada DEBE/HABER y en el asiento
agrupado por cuenta, y controla que cierre. Desde el 2026-08-31 son **dos** archivos y no tres: la
"Desglosada con Código" dejó de existir porque la desglosada ahora lleva el número de cuenta adentro.

**Cómo llegó hasta acá.** Verificado contra los dos archivos reales de COTY de 05/2026: reproduce
**exactas** las cinco anclas del prototipo. La pantalla se recorrió en los tres temas.

### Lo que hay que probar

**2026-09-15 — dejó de ser cierto que la descarga no se puede ejercitar acá.** `npm run servir:local`
sirve la app con ExcelJS de `node_modules`, así que ahora se puede bajar el `.xlsx` desde el navegador
real en el entorno remoto. Con eso ya se verificó, con un fixture inventado, el cambio del `0,00` de
DEBE/HABER (PR #202): 14 celdas antes vacías ahora en `0,00`, y el Asiento Contable idéntico byte a
byte entre las dos versiones.

**2026-09-16 — se cerró el pendiente del porqué de Contaduría, y con eso cae la excepción de la fila
sin importe (D-096 revisada).** Ya no queda ninguna celda de importe vacía en el archivo: `Importe`,
DEBE y HABER de esa línea también salen en `0,00`. Verificado en la app real con `npm run
servir:local` bajando el `.xlsx` y mirando las celdas de datos. Lo que sigue pendiente es abrir los
`.xlsx` **con el archivo real de COTY**, que es lo único que puede confirmar el prototipo, el formato
de número/fecha que espera el Excel del contador y los 96 pares de Meta4.

**Abrir los dos `.xlsx` que descarga la app y compararlos con los del prototipo, con el archivo real.**
Los cinco números que tienen que aparecer, y que ya se sabe que el cálculo produce bien:

- balance bruto **1.441.239.270,46**
- balance neteado **1.359.204.242,38**
- **273** filas de asiento
- **12** cuentas patrimoniales
- **0** líneas sin código

**Qué mirar en los archivos**, más allá de los números: que los importes salgan como número y no como
texto (si salen como texto, no podés sumarlos en Excel y no se ve a simple vista), que la coma
decimal sea la que espera tu Excel, que los encabezados estén en la primera fila, y que los dos
archivos tengan el nombre que el contador espera.

### Lo nuevo: las tres cosas que pidió Contaduría del cliente (2026-08-31, D-095)

Están las tres en la desglosada, se probaron con datos inventados y en la pantalla del navegador, y
**ninguna se corrió todavía contra el "Totales de Concepto" real de COTY**. Qué mirar en el archivo:

| Qué pidió Contaduría | Cómo tiene que verse | Qué mirar si está mal |
| --- | --- | --- |
| El legajo **sin el cero del principio** | La columna Legajo dice «7» donde el reporte de Axton dice «007» | Un legajo con letras o guiones («12-B») sale tal cual **a propósito**: ahí el cero puede ser parte del número. Si querés que salgan con los ceros, se apaga desde el Paso 2 |
| El **número de cuenta** junto al nombre | Columna `Nro Cuenta` **antes** de `Cuenta`, igual que en el asiento | Una celda que diga "sin código" es una cuenta que no está en el Reporte de Cuentas del cliente: sale listada en la pantalla, no se inventa |
| El **número de concepto de Meta4** | Columna `Nro Meta4` después de `Nro` | **Es lo más probable que aparezca:** un concepto que COTY liquide y no esté en los 96 pares del reporte que mandó el cliente sale con la celda **vacía**, y la pantalla lo lista con su código y su nombre. Cargalo en el Paso 2 (código de Axton ⇥ código de Meta4) y volvé a ejecutar |

La línea de **"Neto a pagar"** repite su propio número (9000) en la columna de Meta4: ese concepto no
existe en la liquidación, lo inventa el asiento, así que no tiene equivalencia que buscar.

**Lo que ya está decidido y no te vuelve a preguntar:** la **fecha de ingreso se queda** en el archivo,
aunque ahora se sepa que la desglosada la recibe Contaduría del cliente — es el mismo archivo que el
cliente venía recibiendo (D-095).

**Detalle:** `specs/conta-desglosada-asiento.md`, D-066, D-095.

---

## 2 bis · Saldo de vacaciones (COTY, Axton) — nuevo al 2026-09-30

**Qué es.** Arma el `Saldo vac MM-AAAA.xlsx` desde el reporte de Vacaciones y el de Liquidaciones de Axton
(D-099). Con los archivos reales de 09-2026 reproduce el Excel aprobado y cruza contra la desglosada; **lo
que nadie hizo es usarlo con un mes real ni mirar la pantalla** (se armó sin mockup).

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Correrlo con los dos archivos de un mes nuevo (Gaby o las analistas) | El `.xlsx` baja con una fila por legajo y los totales de 800172 y 503310 coinciden con el `TOTAL GENERAL` de Liquidaciones | Si corta con un error de encabezados o de período, el export de Axton cambió de forma |
| Las filas marcadas «Alta del mes» | La provisión es la de Axton | Decidir si corresponde 1 día cada 20 trabajados (D-099, pendiente) |
| Las filas marcadas «Baja» | Salen con saldo y provisión vacíos, y los días del 503310 (la 3553 en 0) | Decidir qué saldo y provisión llevan (D-099, pendiente); la fecha de baja no viene en los archivos |
| Un mes con días gozados (12-2026) | Genera, con una fila por legajo; el saldo no descuenta los días gozados (D-239) y la 3553 lleva el 898850 sólo en quien gozó (D-242) | Si sale con legajos con error, el export cambió de forma |
| Un archivo con un legajo mal cargado | Genera el resto; el control queda en amarillo y dice cuál completar a mano (D-240) | Si no genera nada, es un error del archivo entero: lo dice en pantalla |
| Los códigos 800172 y 503310 | Se toman solos | Si COTY los renumera no hay editor en el Paso 2: hoy se cambia en el código |

Los archivos reales hay que subirlos a mano a la sesión: el mail los deja vacíos y SharePoint no los entrega.

## 2 ter · GTN GSMA desde el Tabulado de Axton — nuevo al 2026-11-25

**Qué es.** Un control nuevo, sólo del cliente GSMA, que arma el Excel Gross to Net que armaba Meta4 (D-104 a D-108). Se
verificó con archivos reales de 11/2026 contra el GTN de Meta4; **nadie lo abrió todavía en pantalla ni lo usó una analista**.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Abrir el control con el cliente GSMA y cargar el Tabulado de Axton 11/2026 (`Payroll / Empresas / Axton - Migraciones / 12 - GSMA / Paralelo Noviembre / GSMA AXTON tabulado 11-2026.xlsx`) y el GTN de Meta4 10/2026 (`Payroll / Empresas / GSMA / Liquidaciones / 2026 / 10 / 5 2026 10 GSMA Argentina GTN.xls`), tipo de cambio 1570 | El tipo de cambio arranca vacío; sin él, "Siguiente" queda deshabilitado y la barra dice qué falta. Resultados: 11 empleados, Gross 143.597.186,80, Net 96.479.096,94 = ER Net Paid, semáforo verde | Otro conteo o un neto que no cierra: pasar el caso |
| Bajar el GTN y compararlo contra el de Meta4 11/2026 | Misma estructura y fórmulas, con Recognition Award como única columna nueva. Diferencias sólo de importe: Variable Pay +27,75, SS 20,4% +5,99, HI 6% +1,89, Accident +0,46 | Cualquier otra diferencia, o celdas que Meta4 trae con un espacio y el generado deja vacías (ya conocido, ver abajo) |
| La tabla de asignaciones (Paso 2 y resultados), vista por código y agrupada por columna, con los filtros | Los 20 códigos del Tabulado aparecen asignados o "Fuera del GTN"; el subtotal por columna es coherente con el GTN | Un código en la columna equivocada |
| Probar que frena: agregar un concepto sin asignar | "Siguiente" deshabilitado, la barra dice "Falta: 1 concepto", el panel lateral lo lista; al asignarlo se habilita sin recargar | Si deja ejecutar con un concepto sin asignar, es un bug |
| Mirarlo en los tres temas | Legible en sobrio, intenso y oscuro | Texto o chips ilegibles |

**Lo que espera una decisión externa.** La detracción fija de −2.040: ¿sigue igual con Axton? (pregunta a Gaby). Las diferencias
de contribuciones de Axton vs Meta4 las confirma Gaby.

**Detalle:** D-104 a D-108, `specs/gtn-gsma-axton.md`.

---

## 3 · Monto de diferencia (el panel "Umbrales") — afecta a los 19 controles

**Qué es.** El número que escribís en "Umbrales" y que significa "de acá para abajo no me interesa".
Hasta hace poco era un $1,00 decorativo que **ningún control leía**. Ahora lo leen los 19.

**Cómo llegó hasta acá.** Se edita en el wizard y en `#/admin`, se guarda por cliente, viaja en el
seed, y cada corrida guarda con qué monto se midió (así una corrida vieja no cambia de resultado
sola). 67 asserts + 2 pruebas de navegador, verificado en claro y oscuro.

### Lo que hay que probar

1. **Correrlo con un archivo real y decidir el monto por cliente.** Es la parte que sólo vos podés
   hacer: ¿$1? ¿$100? ¿distinto para Marval que para Sportline? Probá con dos montos bien distintos
   sobre el mismo archivo y mirá cuántas diferencias quedan de cada lado — ése es el número que estás
   eligiendo.
2. **Confirmá que una corrida vieja no se movió.** Abrí una corrida anterior al cambio y mirá que dé
   lo mismo que daba. Si cambió, el monto se está aplicando hacia atrás y eso rompe la historia.
3. **Ojo con el semáforo.** Al subir el monto, controles que estaban en amarillo se van a poner
   verdes. Eso es correcto, pero conviene que lo veas pasar una vez para que no te sorprenda después.

### Abierto a definir

**Cruce por Agrupadores** conserva hoy su propio panel (su monto, su porcentaje y su marcado de
faltantes). Cuando salga de oculto hay que decidir si pasa a usar el monto del cliente como los
demás, o se queda con el suyo.

**Detalle:** D-069, `tests/tolerance.test.js`.

---

## 4 · Novedades N1 — la app genera el importador (SIASA, Merz y los 7 Axton)

**Qué es.** Tomás la planilla de novedades que manda el cliente y la app arma el `F2_Consolidada`
que se importa a Axton, consolidando por legajo. Antes de dejarte descargar te muestra qué entra
—legajos, conceptos, totales— y qué quedó afuera con el motivo.

**Cómo llegó hasta acá.** Corrido por Claude con las planillas y los importadores de SIASA 11/2026: 143 de las 149
novedades cargadas a mano salen iguales y las otras 6 no están en la planilla (D-176). El archivo lleva las mismas
columnas que los que bajan de Axton. **Nadie subió todavía a Axton uno hecho por la app.**

### Lo que hay que probar — y es lo más importante de esta sección

**Generar con la app el importador de una unidad de SIASA y subirlo a Axton.** Y comparar un caso con el que se armó a
mano: no de a un total, **de a un legajo**, con el criterio de D-064. Qué mirar, en este orden:

1. **Que Axton lo acepte.** Siete de las nueve columnas fijas (Sueldo, fechas, Cliente…) van vacías. Si lo rechaza, mandame
   el mensaje de error.
2. **Un legajo completo**, línea por línea con el código de cada concepto, generado por la app vs. el
   armado a mano. Si hay diferencia, descomponerla por concepto — una diferencia que no se puede
   descomponer no está entendida.
3. **Las columnas que sólo traen nombre en criollo.** Se resuelven en el Paso 2 y el mapeo se guarda
   por rótulo. Confirmá que la app propuso el código correcto para cada una, y que la que no supo
   resolver te la **pidió** en vez de saltearla.
4. **Lo que quedó afuera y por qué.** Cada exclusión tiene que tener un motivo que entiendas. Si dice
   "sin código" y el concepto sí existe, es un problema de catálogo, no del control.

### Con varias unidades organizativas (D-175, 24/12)

Las cuatro planillas y los cuatro importadores de SIASA 11/2026 se sueltan juntos y cada uno va a su lugar. Falta que lo haga un analista:

| Qué hacer | Qué tiene que pasar | Está mal si |
|---|---|---|
| Soltar las cuatro planillas y los cuatro importadores juntos, elegir Importador de Novedades | Cuatro botones de descarga, uno por unidad, con su número | Falta una unidad, o un legajo aparece en el archivo de otra |
| Exportar, Excel | Bajan los cuatro archivos. El navegador puede pedir permiso para bajar varios | Baja uno solo y no dice nada |
| Soltar los cuatro importadores y el Tabulado, elegir Novedades vs Liquidación | Los empleados de las cuatro unidades se cruzan. Pide el Totales de Concepto con legajos | Una unidad entera sale «liquidado sin novedad» |

### Qué es plata, qué no va y los ceros (D-176, 25/12)

| Qué hacer | Qué tiene que pasar | Está mal si |
|---|---|---|
| Con las planillas y los importadores de SIASA cargados, abrir «Conceptos y unidad organizativa del importador» en el Paso 2 | Un recuadro dice qué conceptos son plata, cuáles no van, que «Horas nocturnas» es el 1210 y que los ceros no van | No aparece nada, o propone algo que no es así |
| Leer la lista de los que no van, y apretar «Usar esto» | La tabla de abajo queda con lo elegido, y al mes siguiente sigue | Hay que volver a cargarlo |
| Ejecutar | Las diferencias contra el importador armado son sólo las que se cargaron aparte de la planilla | Difieren importes, o faltan novedades |
| Con otro cliente que no sea SIASA, sin tocar nada | El importador sale igual que antes | Cambió alguna novedad |

### Un caso que ya está esperando

En SIASA Aguas y Gaseosas 07/2026 hay **un legajo que está en la planilla que mandó el cliente y no
llegó al importador**. Nadie sabe si eso fue a propósito (la analista lo excluyó) o si es una
pérdida. **Preguntale a la analista.** Es el primer caso de verificación real de esta familia y sirve
para los dos controles.

**Detalle:** `specs/familia-novedades-axton.md` § "Lo que N1 espera de un archivo real", D-070, D-071.

---

## 5 · Novedades N2 — importador contra la liquidación

**Qué es.** Cruza el importador (idealmente el que generó y validaste con N1) contra el Tabulado de
Axton y el reporte "Totales de Concepto", legajo por legajo y concepto por concepto. Clasifica cada
comparación en cuatro bandas: coincide, difiere, no comparable (informado, con su motivo) y sin
contraparte.

**Cómo llegó hasta acá.** 91 asserts + 9 pruebas de navegador, datos inventados. **No vio ningún
archivo real, de ningún cliente, nunca.** Es el control más nuevo y el menos probado de la app.

### Lo que hay que probar

**Hacen falta tres archivos del mismo período y de la misma UO** —importador + Tabulado + Totales de
Concepto de SIASA 07/2026—, y con eso armar **un caso completo de un legajo** antes de mirar el resto
de la nómina. Sin los tres del mismo mes el cruce no significa nada.

Ojo con dos cosas del armado:

- **El Tabulado de este control no entra por el casillero de siempre.** Va como archivo adicional,
  porque el casillero estándar cablea el lector de Meta4 y acá el archivo es de Axton. Si lo subís en
  el lugar equivocado te va a decir qué archivo esperaba.
- **El "Totales de Concepto" es obligatorio**, y no es un capricho: es lo único que distingue "este
  concepto no se liquidó" de "se liquidó pero el Tabulado no lo muestra en columna propia". Sin él,
  todo lo que falte parece un error.

### Qué mirar en el resultado

| Banda | Qué significa | Qué revisar |
|---|---|---|
| Coincide | Cantidad e importe iguales en los dos lados | Que sean *muchos*. Si coincide poco, algo se está comparando mal, no está todo mal liquidado |
| Difiere | Los dos lados tienen dato y no da igual | Acá está el valor del control. Descomponer por concepto |
| No comparable | Falta un dato de un lado, o la unidad no se puede comparar | Que el motivo se entienda. Informa y **no** bloquea, a propósito |
| Sin contraparte | El legajo o el concepto está en un lado y no en el otro | El caso más peligroso: puede ser una novedad que no se liquidó |

**Importante para leer el semáforo:** el legajo del que **no se pudo comparar nada** cuenta como "a
revisar", no como aprobado. No tener con qué comparar no es lo mismo que estar bien (D-073).

### Tres criterios tuyos, sin confirmar

Están escritos en **D-073** y el control ya funciona con una decisión tomada, pero es tu decisión la
que vale. Vienen con la config nueva por cliente: dos listas de conceptos, los que están en **otra
unidad** y los que **no llegan a la liquidación**. Esas dos listas hoy están vacías para todos los
clientes: **hasta que las cargues, esos conceptos van a salir como "no comparable"**.

**Detalle:** `specs/familia-novedades-axton.md`, D-070, D-072, D-073.

---

## 6 · Los dos lectores nuevos de archivos de Axton (N0a y N0b)

**Qué es.** Dos piezas que no tienen pantalla: el lector de la familia de planillas de novedades
(ExpNov) y el lector del Tabulado de Axton de los 7 clientes, más el del "Totales de Concepto".

**Cómo llegó hasta acá.** 73 + 83 asserts contra fixtures inventados que copian todas las rarezas
relevadas en los archivos reales: el preámbulo de 0, 1 o 2 filas, los conceptos con cantidad e
importe o sólo importe, el `TOTAL GENERAL` una vez o repetido, las filas que el analista agrega a
mano al pie, los espacios duros de los encabezados. **Ningún archivo real pasó por ellos.**

**Cómo se prueban:** no tienen pantalla propia, así que **se prueban solos cuando pruebes N1 y N2**.
Lo que conviene mirar cuando eso pase:

- Que **valide las sumas contra el `TOTAL GENERAL` del propio archivo** y, si no cierra, te muestre
  los dos números. Ese aviso es la red de seguridad de todo lo que viene después.
- Que las **filas que alguien agregó a mano al pie** salgan avisadas y **no** entren como datos.
- Que una cantidad que el archivo no trae quede como hueco y el control salga INCIERTO, nunca cero.

**Deuda técnica que conviene saber que existe:** hoy conviven **dos lecturas del mismo Tabulado de
Axton** — el lector nuevo tolerante y el lector estricto que usa Variaciones de POP. Está pendiente
que el estricto pase a delegar en el nuevo, con la verificación de que Variaciones sigue dando lo
mismo. Mientras conviven, cualquier formato nuevo se agrega al nuevo, no al estricto.

**Detalle:** D-072, `specs/lector-tabulado-formatos.md`.

---

## 6 bis · Vista estándar de resultados — las 21 pantallas, una por una

**Ya está todo integrado a `main`** (las ocho tandas, D-077 a D-088). **No hace falta ningún archivo
nuevo:** con abrir cada pantalla de una corrida que ya tenés alcanza. Es el ítem de la lista que más
rápido se destraba y el único donde la prueba es mirar.

**Cómo llegó hasta acá.** Ningún cálculo ni conteo del semáforo se movió en ninguna de las 21. De cada
pantalla se anotaron, antes y después de migrar, la cantidad de filas y el total de cada columna, y se
compararon uno por uno. Se miraron en un navegador de verdad, en los tres temas. **Pero siempre con datos
inventados:** en el repo no hay ningún archivo de cliente con el que llegar a una pantalla de resultados
por el camino del analista, así que **la primera vez que estas pantallas ven un Tabulado real vas a ser
vos.**

**La lista de abajo está ordenada por qué tan silencioso es el error**, no por tanda ni por tamaño:
arranca por lo que puede darte un número mal y coherente —que no lo detecta nadie— y termina en lo
visual, que se ve solo. Una entrada por control, con qué mirar, cómo se ve si está bien, qué pasa si está
mal, y el número contra el cual confirmarlo.

**La regla general de los números ancla.** Salvo las excepciones que cada entrada dice explícitamente,
**los totales y los conteos tienen que dar exactamente los mismos números que tu última corrida de ese
control**. Si un total se movió, la migración se comió una fila o una columna. Las únicas excepciones
previstas son tres, y todas hacen **bajar** un número, nunca subir: la cantidad de celdas en rojo y el
"# Difs" de NR (que antes se medían siempre con $ 0,01 y ahora con el monto que configuraste), y la
diferencia por legajo de NR (que antes restaba totales).

### Lo que se prueba una vez y vale para las 19 planillas

Cinco cosas viven en la pieza compartida, así que se miran en **cualquier** pantalla y quedan probadas
para todas. Si algo de esto quedó raro, quedó raro en las 19:

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **La barra de arriba de cada tabla** | Siempre el mismo orden en las 21: los cinco chips (Todos · Con diferencia · Dentro del margen · Al centavo · Sin comparar), el buscador, `Marcas ▾`, y el `⬇ Exportar ▾` **último**. La suma de los cuatro últimos chips da el primero | Un caso que no aparece con ningún chip es un caso que nadie va a encontrar |
| **El buscador y el chip se cruzan** | Tipeás algo, clickeás un chip, y **el texto sigue ahí**: el chip filtra adentro de lo buscado | Antes, en nueve pantallas, el chip te borraba lo tipeado. Es la decisión D-088 de la sección siguiente |
| **La barra de scroll horizontal** de una planilla ancha | Gruesa (14 px) y con pista visible. **Esto el entorno de desarrollo no lo puede verificar: hay que mirarlo en pantalla** | Estaba declarada a 10 px y el navegador la dibujaba a 2 px igual, porque dos reglas de CSS la apagaban |
| **El rótulo de una banda al scrollear a la derecha** | Se queda pegado al borde de las columnas congeladas y se lee siempre. "IDENTIFICACIÓN" en blanco sobre oscuro, nunca blanco sobre blanco | Un rótulo que se esconde o que sale celeste sobre blanco (el caso que apareció primero fue Variación Sueldos, la única planilla con sólo dos bandas) |
| **El renglón de abajo** | Dice `TOTAL — N legajos` (o `N centros de costo`, `N cuentas`), y pasa a `TOTAL de la selección` cuando filtrás | Un total que no cierra con lo que estás mirando |

---

### 1 · Control NR (Marval) — es el que puede mentir más callado

**Qué cambió.** Ganó la solapa Fichas (una tarjeta por legajo, con un renglón por concepto liquidado y su
código) y, al construirla, **cambió el criterio de la diferencia por legajo**: antes se calculaba restando
los dos totales, lo que cuenta como cero el lado que falta. Antes la fila decía sólo "# Difs: 3" y para
saber cuáles había que bajar el `.xlsx`.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Los dos totales de arriba de la tira, en una ficha | Cada uno es el total de **su** archivo (Reporte NR / Tabulado), tal como los venís comparando a ojo | — |
| **La diferencia de la ficha** | Suma sólo los conceptos que tienen dato en los dos lados, y lo que quedó afuera se dice en la conclusión: el importe y de qué lado está | Un legajo con un concepto liquidado que el Tabulado no informa salía con una diferencia negativa por ese importe entero, cuando lo que corresponde decir es "no se puede comparar" |
| El número grande de la tarjeta | Dice **"A revisar"** y es la suma en valor absoluto de las diferencias que pasan tu monto — **no el neto** | Un legajo con +12.000 en un concepto y −12.000 en otro tiene neto cero y dos conceptos mal: con el neto, ese caso desaparecía |
| `Marcas ▾` | Los 18 conceptos, y cada marca significa "el legajo liquidó ese concepto" (no "tiene diferencia ahí") | — |

**Números ancla.** Los dos totales del control, iguales a tu última corrida. La columna **"# Difs" puede
bajar y nunca subir** (ahora mide con tu monto, antes con $ 0,01). Y la diferencia total del Resumen tiene
que dar **la suma de los "A revisar" de todas las fichas**: son el mismo número por construcción.

---

### 2 · Cruce por Agrupadores — dos números que se parecen y no son el mismo

**Qué cambió.** Pasó de una tabla por agrupador (~1000 filas para ~100 empleados, donde no se podía ver a
un empleado entero) a **una sola planilla, una fila por legajo con una banda por agrupador**, más la ficha
por legajo con sus agrupadores adentro.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **Los dos números de la tira de la ficha** | La **neta** (Nómina Maestra − Resumen, que puede compensar un agrupador con otro y dar 0) y la **total** (la suma en valor absoluto de los que pasan el umbral). El número grande es **la total** | Con la neta arriba, un legajo con un agrupador +100 y otro −100 sale en 0 y desaparece justo el caso a revisar |
| El KPI "Σ diferencia" de la barra | Da **exactamente** la suma de los números grandes de todas las fichas | Si no cierra, el semáforo y la ficha están contando cosas distintas — es el error que este control ya pagó una vez, contando legajo × agrupador en el denominador |
| Un legajo que está en **un solo archivo** | Sin ningún renglón en rojo, chip ámbar "Sin comparar", y el badge dice de qué archivo falta | Los renglones en rojo se leerían como "hay una diferencia real", cuando lo que pasa es que no hay con qué comparar |
| **El estado de cada fila de la planilla** | Se mide con el monto y el % del panel propio de Agrupadores, **no** con el de "Umbrales" | Es lo único que todavía no se unificó: si esperabas que respetara el monto del cliente, todavía no lo hace |

**Número ancla.** La suma de los números grandes de las fichas = el "Σ diferencia" de la barra = el total
que ya publicaba el semáforo antes de esta tanda. Hay un test que lo fija, pero el que cuenta es el de tu
corrida.

---

### 3 · Contabilidad Desglosada + Asiento (COTY) — el cálculo cierra, la etiqueta cambió

**Qué cambió.** Ganó la solapa Fichas **por cuenta contable** (no por legajo): cerrada, número y nombre de
la cuenta, DEBE, HABER y si cuadra; abierta, la tabla concepto por concepto con su código hasta el saldo.
Y **una cuenta sin código pasa de leerse "Con diferencia" a leerse "Sin comparar"**, en las dos solapas.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Los cinco números del control | Balance bruto **1.441.239.270,46**, neteado **1.359.204.242,38**, **273** filas, **12** cuentas patrimoniales, **0** sin código | Cualquiera que se mueva: ningún cálculo se tocó en esta tanda |
| **El residuo de cada ficha** | **Siempre cero.** Por construcción el desglose es el mismo saldo partido por concepto | Un residuo distinto de cero es la única señal de que el desglose y el saldo se desalinearon — y eso no se nota mirando los totales, que siguen cerrando |
| Una cuenta **sin código** | Chip ámbar "Sin comparar", con la conclusión de que falta el Reporte de Cuentas de Redefinición del cliente | En rojo "Con diferencia" se leía como un problema de importes, cuando el balance cierra y lo que falta es el otro archivo |
| Una **corrida vieja** reabierta (guardada antes de que existiera el desglose) | Dice que la corrida no guardó el desglose | Antes leía eso mismo como "los conceptos no suman al saldo" y te marcaba todas las cuentas en rojo |
| **Los `.xlsx` que descarga la app, con el archivo real de COTY** | Sigue pendiente de antes (§2): con fixture ya se abrieron con `npm run servir:local`, falta con el archivo real | Un Excel con importes como texto se ve bien en pantalla y no se puede sumar. Ningún test lo agarra |

---

### 4 · Asiento de Remuneraciones (FINADIET) — cada ficha tiene que ser una unidad del semáforo

**Qué cambió.** Ganó la misma ficha por cuenta contable, y **las cuentas y centros de costo sin
clasificar entran como ficha propia** — antes sólo se veían en el Resumen.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **Cuántas fichas hay** | Exactamente una por cada unidad que cuenta el semáforo; y las que no cerraron son exactamente las que el semáforo cuenta como a revisar | Si sobran o faltan, el semáforo y la pantalla están mirando universos distintos |
| Una cuenta o centro **sin clasificar** | Saldo **"—", nunca "0,00"**, chip "Sin comparar", y la conclusión dice qué cargar en el Paso 2 | Un 0,00 ahí se lee como "esta cuenta está en cero", que es lo contrario de "esta cuenta no se pudo clasificar" |
| La palabra del saldo | Dice **"SALDO"**, como el archivo de FINADIET (en la Desglosada dice "NETO") — la cuenta detrás es la misma, DEBE − HABER | — |

**Nota.** Este control sigue **postergado** por relación esfuerzo/valor y su archivo de entrada real
todavía no está definido (§ de `ESTADO.md`): la ficha es sobre lo ya construido, no reabre el frente.

---

### 5 · Novedades vs Liquidación (SIASA / Merz) — dos diferencias que no se suman entre sí

**Qué cambió.** Las cuatro bandas del cruce (coincide, difiere, no comparable, sin contraparte) se leen
ahora en los cinco chips de estado, y ganó la ficha: **un legajo por tarjeta con las cuatro bandas juntas
en una sola tabla**, en vez de cuatro tablas donde un legajo con varias novedades se repetía una vez por
cada una.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Las dos diferencias de la tira | **Δ importe y Δ cantidad separadas.** La cantidad no es plata y no se mide con tu monto | Sumar horas con pesos en un solo número no significa nada |
| El número grande | Dice "A revisar" y es la suma en valor absoluto de las diferencias que pasan tu monto, no el neto | Ídem NR: dos conceptos compensados esconden el caso |
| Un legajo cuya **única** diferencia son horas | El número grande queda en **ámbar, no en rojo** — un $ 0,00 en rojo se lee como una contradicción | — |
| El legajo cuyas novedades son todas conceptos "no llega a la liquidación" | Chip **ámbar "Sin comparar"**, con el badge y la conclusión explicándolo; el semáforo lo deja afuera del numerador a propósito | Si sale en rojo se lee como un error de carga cuando es un concepto declarado |
| Lo que muestra la ficha del legajo | **Bruto y unidad organizativa incluidos**: es la pantalla del analista de Payroll, no un archivo que sale hacia Finanzas | — |

**Ojo:** este control **todavía no vio ningún archivo real** (§5 de este documento). Cuando lo pruebes,
la ficha y el cruce se prueban de una.

---

### 6 · Rendimiento vs Tabulado — la unidad es el centro de costo, no el legajo

**Qué cambió.** Ganó la solapa Fichas, **una por centro de costo**. A la izquierda, el Tabulado abierto
concepto por concepto con su código; a la derecha, el Reporte de Rendimiento por categoría. Y la lista de
qué conceptos alimentan cada columna salió del encabezado y pasó a una leyenda desplegable arriba de la
planilla.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **Las dos tablas de arriba de la ficha** | **Distintas a propósito:** el Tabulado se puede abrir por concepto, el Reporte de Rendimiento sólo informa las categorías ya sumadas | Armar la de la derecha por concepto sería mostrar un desglose que el archivo de origen no tiene |
| Una **corrida vieja** reabierta | La tabla del Tabulado por concepto dice explícitamente que esa corrida no guardó el dato | Si completara con ceros, sería el default silencioso que el proyecto prohíbe |
| La comparación categoría por categoría | Está en la tabla de detalle de abajo, con la diferencia al lado de cada una | — |
| El rótulo de la fila de TOTAL | `TOTAL — N centros de costo` (antes decía "TOTAL GENERAL") | — |
| **Las seis categorías en la planilla** (2026-09-30, D-097) | Se ven siempre PRECIO, ASIG. ESTÍMULO, CARGAS SS, PROV. MES, PROV. CCSS MES y COSTO TOTAL, aunque cierren; ya no hay nota "Se ocultan N columnas". El filtro de estado sigue arrancando en "Con diferencia" | Falta alguna de las seis, o aparece la nota de columnas ocultas |
| **El código de CC en el Reporte de Rendimiento** (2026-09-30) | En el Paso 2, el selector de código de CC ofrece "(sin título — columna 1)"; elegida, cada CC sale con su código en los resultados. Probado con el Reporte real de abril 2026 (10 CC con código). Vale también para Rendimiento vs Asiento y Rendimiento x EE | Si sigue "⚠ sin asignar" o el CC sale sin ID, el cliente tiene el perfil viejo: elegí la columna una vez y se guarda |
| **Volver a la configuración desde los resultados** (2026-09-30, D-098) | Tras ejecutar, el botón dice "← Volver a la configuración" y lleva al Paso 2 con los mismos controles, archivos, período y notas; "Reconfigurar" hace lo mismo. Si recargás la página dice "← Volver a los controles" y va al inicio | Si tras ejecutar dice "Volver a los controles" o el Paso 2 aparece sin archivos, la configuración no quedó en memoria |

**Número ancla.** Los totales por categoría de tu última corrida, iguales; y la suma de las diferencias de
todas las fichas = la que publica el semáforo.

---

### 7 · EE x CATEG — el corte de "carga masiva" es un criterio inventado

**Qué cambió.** Las tres tablas de diferencias se fundieron en **una planilla** con una fila por caso y una
columna "Qué pasa"; ganó **Fichas** (una tarjeta por legajo: un legajo con tres campos mal aparecía tres
veces y ahora aparece una) y una **cuarta solapa, "Por campo"** (una fila por campo, la peor arriba, con en
cuántos legajos no coincide). Y los campos se llaman en criollo: Puesto, Centro de costo, Departamento.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Los conteos del Resumen | **Exactamente los mismos:** activos, en Tabulado, sin Tabulado, sin Rep. Categ. y discrepancias de campo | Si alguno se movió, la migración se comió un caso |
| Una tarjeta de un legajo con dos campos mal | Aparece **una** vez y dice "2 campos no coinciden", con un renglón por campo (rojo el que no coincide, verde el que sí) | Si aparece dos veces volvió el problema que esto vino a resolver; un campo que falta en el renglón es un campo que nadie va a revisar |
| **La conclusión de la ficha** | Dice si el problema parece de ese empleado o de una carga masiva, con el número: "«Puesto» no coincide en 3 de 5 legajos comparados" | Si te dice "carga masiva" para algo que sabés que es de un empleado (o al revés), es el corte sin confirmar de la sección de decisiones |
| El legajo que está en **un solo archivo** | Número grande **"—", nunca 0**, y chip ámbar "Sin comparar" | Un 0 ahí se lee como "está todo bien", que es lo contrario de lo que pasa |
| La planilla | Igual que antes, con las dos distribuciones abajo; **sin bandas ni fila de TOTAL a propósito** (compara textos, no importes) | Un TOTAL ahí sería un número inventado |

**Números ancla.** Los conteos del Resumen, iguales. La cantidad de fichas = discrepancias de campo + sin
Tabulado + sin Rep. Categ. Y el "No coinciden" de "Por campo", sumado a lo largo de los campos, da la
cantidad de filas de campo que tiene la Planilla.

---

### 8 · Variación Conceptos — acá el número grande sí es el neto

**Qué cambió.** Ganó la ficha por legajo: la tira muestra **período anterior → actual → variación**, y
adentro el escalón de la escala cuando el control lo detecta (por ejemplo `100 % → 70 %`, que dice algo que
"bajó $ 16.805,40" no dice).

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| El número grande de la tarjeta | Es el **neto con signo** — a diferencia de NR y Novedades, acá la pregunta es "cuánto se movió", no "cuánto hay que revisar" | Si mostrara el valor absoluto, perderías la dirección del movimiento |
| El orden de la tira | anterior → actual → **variación última**, porque es el residuo y así la resta cierra a la vista | El pedido original decía anterior → variación → actual: si lo preferís así, está en la sección de decisiones |
| El escalón | Sólo aparece cuando el control detectó una escala, con los dos porcentajes | — |
| La barra de Fichas | **No lleva `⬇ Exportar ▾`**: el exportar y el 🖨 Imprimir / PDF ya están arriba de las solapas y valen para las dos | Dos botones de exportar en la misma pantalla es justo lo que el estándar vino a sacar |

---

### 9 · Acreditaciones — Generar Reporte — la unidad es la lista, no el empleado

**Qué cambió.** Ganó la solapa Fichas, **una tarjeta por lista de acreditación** (un legajo con anticipo +
quincena + mensual está en tres listas: sumarlo por legajo sería el bug que este control evita a
propósito). Y el aviso de "grupo sin fecha de acreditación" se movió **arriba de las tres solapas**.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| La tarjeta cerrada | Número de lista, `código — liquidación` ("1Q — 1era Quincena"), empresa, fecha, cuántas acreditaciones y qué hoja del `.xlsx` es | — |
| Una lista que **no cierra** contra el archivo de Axton | Sale marcada **la lista entera**, no sólo la acreditación puntual con la alerta | Una lista que no cierra y se ve verde salvo una fila se manda al banco igual |
| **El aviso de grupo sin fecha** | Arriba de las tres solapas, con el campo y "Asignar"; y la lista de fechas asignadas a mano con "Deshacer" | Antes vivía adentro de Planilla, y como el control ahora abre en Fichas cuando hay un grupo pendiente, el aviso quedaba invisible justo cuando más importa |
| **El `.xlsx` que va a Finanzas** | Sigue con sus 7 columnas de pago y **ninguna más**: nada de lo que muestra la ficha entra ahí | Finanzas no tiene acceso a los datos de HR; que se filtren por el archivo es el peor error de este control |

---

### 10 · Acumuladores Ganancias (Epiroc) — el piloto del estándar

**Qué cambió.** Migrado de punta a punta: la barra propia con selects sueltos se jubiló, y la ficha vieja
se reemplazó por una que explica **la cascada del SAC teórico paso a paso** (gravado del mes → deducciones
→ base → doceava → SAC teórico) y de dónde sale el residuo cuando el TOTAL no coincide con lo leído del crudo (D-143).

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Los cinco chips | Los mismos cinco, pero **redefinidos**: este control genera, no cruza, así que miden que el TOTAL sea la suma de lo leído del crudo y que el SAC teórico salga completo. Un importe que no se puede leer deja al legajo en «Sin comparar». **"Dentro del margen" sale en gris con su 0** | No hay una zona intermedia que tolerar: si apareciera con casos, estaría midiendo otra cosa |
| Un aviso que el control **no clasificó** | Se lee como **"Con diferencia"** | Con el default al revés, un caso que nadie previó saldría en verde sin que nadie lo note |
| El `Orden ▾` de Fichas | **Ordena de verdad.** Se veía y no ordenaba nada | Ver la sección de bugs |

**Recordá que este control sigue trabado por otra cosa** (§9): `calcDoceava` no reconcilia contra la
planilla de Epiroc y hay tres preguntas de criterio sin contestar. La ficha nueva no lo destraba.

---

### 11 · Brutos — Controlar y Generar Reporte

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Los totales de las dos columnas | Los mismos de tu última corrida | Un total movido es una fila o columna perdida |
| **Lo que sale en rojo** | Sólo lo que supera **tu** monto de diferencia | Antes la tabla medía siempre con $ 0,01: con el monto en $ 100, un legajo de $ 40 salía rojo en la tabla y "sin diferencia" en el resumen de al lado |
| El estado de una fila que compara dos columnas | Es el **peor** de las dos, y "Sin comparar" pesa más que "Dentro del margen" | Una columna que no se pudo comparar nunca se lee como aprobada |
| **Generar Reporte** | Los cinco chips salen en gris y en cero, con un cartel que explica que ese control arma un archivo y no cruza nada | — |
| Los colores de banda | Salen de la paleta de la marca: **desapareció el violeta escrito a mano** | — |

---

### 12 · GS Pers — Controlar y Generar Reporte

Lo mismo que Brutos, más una cosa propia:

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| El rótulo de la fila de TOTAL al filtrar | Dice `TOTAL — N legajos` y **se queda ahí** | Este es el control donde se vio: el "5" de "TOTAL — 5 legajos" se tomaba por un importe y el rótulo se pisaba con la suma de la columna |
| Los totales y los chips | Ídem Brutos | — |

---

### 13 · Rendimiento vs Asiento — perdió dos cosas que quizá usabas

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **El orden por columna** de la planilla principal | **Ya no está** (clickear el encabezado). Era la única planilla que ordenaba por su cuenta; el `Orden ▾` del estándar es de la solapa Fichas | Si lo usabas, decilo: está en la sección de decisiones |
| **El desglose de la fila de TOTAL** | **Ya no está.** El desglose por celda (click en un importe de CONTA → conceptos y empleados) sigue igual | La fila de TOTAL ahora se reescribe al filtrar, así que un desglose anclado ahí mostraría toda la corrida al lado de un total de tres centros filtrados |
| La tabla chica del mapa de cuentas | **Conserva** su orden por columna: no es la planilla del estándar | — |
| El rótulo de la fila de TOTAL | `TOTAL — N centros de costo` (antes "TOTAL GENERAL"), con los mismos importes | — |

---

### 14 · Rendimiento x EE

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| Los totales de las hasta 6 columnas | Los mismos de tu última corrida | — |
| La lista de qué conceptos alimentan cada columna | En una **leyenda desplegable arriba** de la planilla, no adentro del encabezado | Quince conceptos no entran en un rótulo de banda sin romper el encabezado |
| Rojo y chips | Ídem Brutos: se mide con tu monto | — |

---

### 15 · Variación Sueldos

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **El rótulo de la segunda banda** | Blanco sobre fondo oscuro. Es la única planilla con **dos** bandas y es donde se vio el problema | Salía celeste sobre blanco: ilegible |
| Los totales y la fila anterior / actual / variación | Los mismos de antes | — |
| La barra | La estándar: se jubiló la barra propia que tenía | — |

---

### 16 · Variación entre quincenas (POP)

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **La columna de valor hora** | Es la única columna de importe **sin fila de TOTAL**, a propósito: sumar el valor hora de legajos distintos no da un número que signifique algo | Si esperabas un TOTAL ahí, es un desvío deliberado — está en la sección de decisiones |
| El botón suelto "Imprimir / PDF" | Se jubiló: ahora vive en el menú de exportar | — |
| Los totales del resto | Los mismos de antes | — |

---

### 17 · Importador de Novedades (N1)

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| **El desplegable de "Vista"** | Ya no es un desplegable: son **sub-solapas dentro de Planilla** (el importador, los totales por concepto, lo que quedó afuera, el cruce contra el importador ya armado), cada una con su barra completa | — |
| Los cinco chips | En gris y en cero: este control arma un archivo | — |
| Lo que entra y lo que queda afuera | Antes de descargar sigue mostrando legajos, conceptos y totales, y lo que quedó afuera con su motivo | — |

**Ojo:** este control tampoco vio un archivo real (§4). El layout del importador está deducido de un
relevamiento.

---

### 18 · Control de Netos (Sportline) — está en el §1

Fue la primera implementación de la vista estándar y se hizo antes de la tanda 1, así que su ficha y su
planilla todavía son propias y no las piezas compartidas. Qué mirar está en el **§1** de este documento,
que es además el ítem más urgente de la lista.

---

## 6 ter · Los cuatro bugs de criterio que las tandas encontraron mirando la pantalla

No son bugs que buscara nadie: aparecieron al migrar pantalla por pantalla, y los cuatro daban un número
**mal pero coherente** — que es la clase de error que no detecta ningún test y ninguna persona apurada.
Están arreglados; lo que falta es confirmar en tu corrida que quedaron arreglados **de verdad**.

### 1 · Cada solapa se dibujaba con $ 0,01 y no con tu monto de diferencia

**Qué pasaba.** El monto que configuraste en "Umbrales" se aplicaba al dibujar la pantalla, pero una
solapa se dibuja recién cuando la clickeás, ya afuera de ese momento — y ahí volvía al $ 0,01 de fábrica.
Con el monto en $ 100, un legajo de $ 40 salía **en rojo en la Planilla** y **"sin diferencia" en el tile
del Resumen**, en la misma pantalla, para el mismo legajo.

**Cómo confirmarlo, en dos minutos y sin ningún archivo nuevo.** Poné el monto del cliente en un número
redondo y grande (por ejemplo $ 100), abrí un control que tenga diferencias chicas y **compará el tile del
Resumen contra las celdas rojas de la Planilla**: los dos tienen que contar lo mismo. Después bajá el monto
a $ 0,01 y las celdas rojas tienen que **aumentar**, nunca al revés.

**Número ancla.** La cantidad de casos del chip "Con diferencia" = la cantidad de legajos que el tile del
Resumen dice que hay que revisar, con cualquier monto que pongas. Y el "# Difs" de NR = lo que dice el
Resumen (antes no coincidían, y ése fue el síntoma).

### 2 · La diferencia de NR se calculaba restando los dos totales

**Qué pasaba.** Restar el total del Reporte NR menos el total del Tabulado cuenta **como cero el lado que
falta**. Un legajo con un importe liquidado en un concepto que el Tabulado no informa salía con una
diferencia negativa por ese importe entero, cuando lo que corresponde decir es "esto no se puede
comparar".

**Cómo confirmarlo.** Buscá en la solapa Fichas un legajo cuyo chip diga **"Sin comparar"** o que en la
conclusión mencione un concepto sin contraparte. Abrilo y mirá tres cosas: (a) los dos totales de arriba
siguen siendo cada uno el de su archivo; (b) la diferencia **no** es la resta de esos dos; (c) la
conclusión dice el importe que quedó sin comparar y **de qué lado está**.

**Número ancla.** La diferencia de la ficha tiene que dar la **suma de los renglones que tienen los dos
lados con dato** — se puede verificar a mano con la calculadora sobre la tabla de conceptos de esa misma
tarjeta. Y a nivel control, la diferencia total puede **bajar** respecto de tu corrida vieja, nunca subir.

### 3 · El `Orden ▾` se veía y no ordenaba nada

**Qué pasaba.** El desplegable estaba en la barra de la solapa Fichas y elegir una opción no cambiaba el
orden de las tarjetas. Lo encontraron y arreglaron por separado dos tandas distintas; quedó uno solo.
Afectaba a Acumuladores Ganancias y a todas las fichas que vinieron después.

**Cómo confirmarlo.** En cualquier solapa Fichas: mirá el legajo (o la cuenta, o el centro de costo) de la
**primera tarjeta**, cambiá el `Orden ▾`, y tiene que **cambiar la primera tarjeta**. Y con paginación:
después de ordenar, los "primeros 50" tienen que ser los del orden nuevo, no los del original.

**Número ancla.** Ordenando por mayor diferencia, el número grande de la primera tarjeta tiene que ser el
más alto de todo el control — y ése es un número que ya conocés del tile del Resumen.

### 4 · El buscador no llegaba a una fila lejana

**Qué pasaba.** La paginación armaba la página con el **número de fila original** en vez de con las filas
que pasaron el filtro. Una fila que estaba en la posición 300 del archivo quedaba fuera de la primera
página **aunque fuera la única que hacía match** con lo que buscaste — y el botón "Mostrar todas" además
se escondía, porque miraba el filtro y no la cantidad visible. O sea: **no había forma de llegar a esa
fila desde la pantalla.**

**Cómo confirmarlo.** En una planilla larga (500 legajos o más), buscá algo que sepas que está **al final
del archivo** — un legajo de los últimos, un centro de costo que aparece recién abajo. Tiene que aparecer
en la primera pantalla de resultados, sin tocar nada más.

**Número ancla.** El pie de la planilla ("Mostrando 23 de 514…") tiene que decir un número **igual a la
cantidad de filas que ves**, no menos. Si dice 23 y ves 0, es este bug.

---

## 6 quater · Las decisiones que las tandas tomaron solas y cambian lo que ves en pantalla

Las tandas 2 a 8 se escribieron de madrugada, en paralelo, sin que estuvieras disponible. Todas estas
decisiones **ya están funcionando en la pantalla** y ninguna cambia lo que un control calcula: cambian lo
que muestran, cómo lo rotulan o dónde lo ponen. **Cada una se revierte donde dice, y ninguna se generaliza
hasta que la confirmes.** Marcadas con ★ las dos que más conviene que mires primero.

| Qué decidió | Alternativa descartada | Dónde la ves | Se revierte | D- |
|---|---|---|---|---|
| ★ **El número grande de la tarjeta es "A revisar"** —la suma en valor absoluto de las diferencias que pasan tu monto— **y no el neto** | El neto, que es la resta más intuitiva de leer. Se descartó porque un legajo con +12.000 en un concepto y −12.000 en otro tiene neto cero y **dos conceptos mal**: es exactamente el caso que la ficha existe para mostrar | Fichas de **Control NR** y **Novedades vs Liquidación**. En **Variación Conceptos** el número grande **sí** es el neto con signo, porque ahí la pregunta es "cuánto se movió" | En un lugar por control | D-086 |
| ★ **El corte de "esto es una carga masiva y no un empleado": el campo no coincide en al menos un tercio de los legajos comparados y en por lo menos 3** | Ninguna: **es un criterio inventado, no medido.** El mínimo de 3 está para que "1 de 2" no se lea como carga masiva en un cliente chico; del tercio no hay nada que lo justifique más que el ojo | La conclusión de cada ficha de **EE x CATEG** y el rótulo "Parece una carga masiva" | Son **dos números juntos en un solo lugar**. Con un caso real vas a ver enseguida si está alto o bajo | D-082 |
| **El número grande de la ficha de Agrupadores es la diferencia TOTAL** (la suma en valor absoluto de los agrupadores que pasan el umbral, la que aporta al semáforo), con la **neta** al lado en la tira | Mostrar sólo la neta. Se descartó porque un legajo con dos agrupadores compensados saldría en 0 y esconde el caso a revisar | Fichas de **Cruce por Agrupadores** | En un lugar | D-087 |
| **Un click en un chip ya no te borra lo que tipeaste en el buscador**: el chip filtra adentro de lo buscado | Que el chip limpie la búsqueda, que es como se comportaban las nueve pantallas del lote Axton hasta la integración. Quedó el comportamiento de las otras diez para que las 19 se comporten igual | Las 19 planillas, y se nota sobre todo en **Agrupadores, Variaciones, Acreditaciones, los dos asientos y el Importador** | En un solo lugar | D-088 |
| **EE x CATEG tiene CUATRO solapas y no tres** — se sumó "Por campo" al final | Poner la matriz en el lugar de la Planilla. Se descartó porque la planilla de casos uno por uno ya estaba hecha y sirve, y las dos contestan preguntas distintas (una lista los casos, la otra dice si el campo es un problema de la nómina entera) | **EE x CATEG**. Es la única excepción a las tres solapas iguales en los 21 | La matriz se mete arriba de la Planilla, en la misma solapa | D-082 |
| **`Marcas ▾` quedó a la IZQUIERDA del buscador**, no a la derecha como pide la spec | El orden de la spec. Se copió la posición del piloto para que las 21 pantallas terminen iguales entre sí, que es el objetivo real | Las 21 pantallas | En un lugar por pieza | D-081 |
| **Los tres "Generar Reporte" (Brutos, GS Pers, NR) muestran los cinco chips en gris y en cero**, con un cartel que explica que arman un archivo y no cruzan nada | No mostrarlos. Se descartó porque esconderlos vuelve a mover los demás elementos de la barra de lugar, que es lo que el estándar vino a evitar | Los tres modos "Generar Reporte", y el **Importador de Novedades** | — | D-078 |
| **Rendimiento vs Asiento perdió el orden por columna** (clickear el encabezado) **y el desglose que colgaba de la fila de TOTAL** | Conservarlos. El orden por columna es de la solapa Fichas en el estándar, y un desglose anclado al TOTAL mostraría toda la corrida al lado de un total filtrado | **Rendimiento vs Asiento**. El desglose por celda sigue igual | El orden vuelve con la ficha del control | D-078 |
| **Una cuenta sin código se lee "Sin comparar" (ámbar) y no "Con diferencia" (rojo)** | Dejarla en rojo. No hay ninguna diferencia de importe: el balance cierra, lo que falta es el Reporte de Cuentas de Redefinición del cliente | Las dos solapas de la **Contabilidad Desglosada** | En una línea | D-085 |
| **El aviso de "grupo sin fecha de acreditación" se ve arriba de las tres solapas** | Dejarlo dentro de Planilla y replicarlo en Fichas. Se descartó por duplicar la misma información en dos lugares que se pueden desincronizar | **Acreditaciones**. Un grupo pendiente bloquea el export, así que resolverlo no puede depender de en qué solapa estés | — | D-083 |
| **En un control que genera en vez de cruzar, los chips se redefinen sobre lo que ese control sí verifica, y "Dentro del margen" sale en gris con su 0** | Que "Dentro del margen" cuente algo. No hay zona intermedia que tolerar cuando no hay dos archivos que comparar | **Acumuladores Ganancias** | — | D-077 |
| **Un aviso que el control no clasificó se lee "Con diferencia"** y no "está bien" | El default al revés. Con ése, un caso que nadie previó saldría en verde sin que nadie lo note | **Acumuladores Ganancias** | — | D-077 |
| **El orden de la tira es anterior → actual → variación**, con la variación última | El orden del pedido original (anterior → variación → actual). La variación queda última porque es el residuo y así la resta cierra a la vista, igual que en las otras dos fichas de esa tanda | **Variación Conceptos** | — | D-086 |
| **La ficha de Agrupadores no lleva las dos tablas de "cómo debería ser / cómo salió"** | Incluirlas con un renglón cada una. Se descartó por redundante: los dos lados ya son dos columnas del detalle por agrupador de abajo. **Si te sirven igual como ancla visual, se agregan** | **Cruce por Agrupadores** | — | D-087 |
| **Las dos tablas de la ficha de Rendimiento vs Tabulado son asimétricas** — el Tabulado por concepto, el Reporte por categoría | Armar la de la derecha también por concepto, repitiendo totales. Se descartó porque el Reporte de Rendimiento no informa por concepto: sería mostrar un desglose que el archivo no tiene | **Rendimiento vs Tabulado** | — | D-087 |
| **El valor hora es la única columna de importe sin fila de TOTAL** | Ponerle TOTAL. Sumar el valor hora de legajos distintos no da un número que signifique algo | **Variación entre quincenas (POP)** | — | D-081 |
| **Las cuentas y centros sin clasificar entran como ficha propia**, en "Sin comparar" y con saldo "—" | Dejarlos sólo en el Resumen. Así hay exactamente una ficha por cada unidad que cuenta el semáforo | **Asiento de Remuneraciones (FINADIET)** | — | D-084 |
| **La ficha de Novedades muestra el bruto y la unidad organizativa** del legajo | Aplicarle la restricción de "sólo lo necesario para pagar". No corresponde: es la pantalla del analista de Payroll, no un archivo que sale hacia Finanzas | **Novedades vs Liquidación** | — | D-086 |
| **El legajo cuyas novedades son todas conceptos "no llega a la liquidación" cae en ámbar**, aunque el semáforo lo deje afuera del numerador | Rojo. El chip dice cómo cerró el caso, el semáforo dice si hay que revisarlo — no es una contradicción, y la ficha lo aclara | **Novedades vs Liquidación** | — | D-086 |
| **La barra de Fichas de Variación Conceptos no lleva `⬇ Exportar ▾`** | Sumarlo. Ese control ya tiene el exportar y el 🖨 Imprimir / PDF arriba de las solapas: serían dos botones de exportar en la misma pantalla | **Variación Conceptos** | — | D-086 |
| **Los campos se llaman en criollo** (Puesto, Centro de costo, Departamento) y la columna nueva de la planilla se llama **"Qué pasa"** | PUESTO / CENTRO_COSTO / DEPTO, como venían | **EE x CATEG**, en las cuatro solapas | — | D-078, D-082 |

---

## 7 · Detector de formato del Tabulado (pieza T)

**Qué es.** Reconocer, por la firma del archivo, si un Tabulado es Meta4 horizontal, Axton completo,
Axton sólo-importe, o si en realidad es el reporte "Totales de Concepto" y no un Tabulado.

**Punto.** Construido y testeado. **Ningún control lo llama todavía**, así que no hay casi nada que
probar. La única cosa observable hoy, y es una prueba de treinta segundos:

**Subí el "Totales de Concepto" en el casillero del Tabulado.** Antes eso pasaba y daba resultados
raros. Ahora tiene que **cortar explicando qué archivo es y qué esperaba**. Vale la pena verlo una
vez, porque es exactamente el error que un analista apurado comete.

**Detalle:** `specs/lector-tabulado-formatos.md`, D-065.

---

## 8 · Variación entre quincenas / entre períodos (POP y OPmobility Florida)

### Lo nuevo sin probar: el PDF

Se le sacó la leyenda de marca H&A al PDF y ahora **imprime directo** (sin el paso intermedio).
Prueba corta: generá el reporte, dale imprimir, y mirá la vista previa. Que no quede la leyenda, que
no se corte una columna al borde de la hoja, y que la orientación sea la que sirve.

### Lo que sigue pendiente de antes

- **POP:** el control cierra contra el reporte real de Axton de julio 2026 (203 legajos comparados,
  194 coinciden, 9 con diferencias, todas explicadas). Cuatro de esas nueve son legajos donde Axton
  muestra el valor hora de la ficha del empleado, **dato que el Tabulado no trae**: hay que pedirle al
  analista un archivo que lo tenga. Hasta entonces esas cuatro no se pueden cerrar.
- **OPmobility Florida:** el concepto de los mensuales está programado y **nunca corrió con datos**,
  porque en los dos Tabulados de muestra los 71 empleados liquidan por otro concepto. Necesitás un
  Tabulado que **tenga** mensuales. Riesgo bajo: la lógica suma sola cuando el concepto exista.
- **OPmobility Florida:** cerrar **con el cliente** qué quincena se compara contra cuál. No es un
  archivo, es una respuesta. Es lo que traba el "subir un solo archivo por mes". Hoy la app compara
  los dos que subís y el reporte dice exactamente qué comparó — que es lo correcto mientras la regla
  no esté cerrada.
- Le faltan pantallas: el editor de conceptos y de ausencias, y reusar la corrida anterior.

**Detalle:** `specs/control-variacion-quincenas-pop.md` §7, `specs/reporte-variaciones-opmobility.md`.

---

## 9 · Acumuladores Ganancias (Epiroc) — trabado, y no por falta de archivo

**Qué es.** Verificar el SAC teórico calculado por la app contra la columna "SAC TEORICO" de la
planilla manual de Epiroc.

**Punto.** **No reconcilia**, y eso ya está reconstruido desde el crudo de 05/2026. Antes de tocar
una línea hay **tres preguntas de criterio que sólo vos podés contestar**:

1. ¿El concepto `1101` entra en la doceava?
2. ¿El `1137` se resta?
3. ¿El `1103` va en el juego base de acumuladores?

**No se toca la fórmula antes de que las contestes**, y con razón: ante una diferencia, el armado
manual **no** es la fuente de verdad (D-064). Ajustar el código hasta que dé lo mismo que la planilla
es exactamente cómo se entierra un error de criterio.

Epiroc reemplazó a POP como cliente de prueba porque es el único Axton con serie mensual completa
(04 a 07/2026).

**Detalle:** D-063, D-064.

---

## 10 · NR (Marval) — 8 conceptos sin código confirmado

8 de los 18 conceptos de NR no tienen código sembrado porque **no se liquidaron en el mes de
muestra**. Se piden a mano en el Paso 2 y el toggle ⊘ los saltea. No se inventan por analogía.

**Se destraba con:** un Tabulado de un mes **con indemnizaciones liquidadas**. Riesgo bajo mientras
tanto.

**Detalle:** D-039.

---

## 10 bis · Rendimiento vs Asiento (Marval) — nuevo al 2026-10-28

**Qué es.** El control ahora junta la Contabilidad con el Rendimiento por código de centro de costo, reparte
Directores persona por persona con el listado de Marval y reconoce las columnas de provisión SAC renombradas
(D-101). Se verificó con los archivos reales de 10-2026 contra el código; **nadie lo abrió todavía en pantalla**.

| Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|
| El Paso 2 del Rendimiento, **si el cliente ya tenía el mapeo guardado** | Las dos columnas de provisión ("PROVISIÓN SAC MES" y "PROVISIÓN SAC CARGAS SOCIALES MES") se vuelven a reconocer solas. Si alguna no, el campo queda vacío y dice qué columna era (desde el 2026-12-24, D-143) | Si siguen "⚠ sin asignar" aun eligiéndolas, avisar |
| Los dos campos nuevos del Paso 2: tabla por código y centros "por persona" | Aparecen cargados (`01`, `3`, `04`, `05`, `6`… y `13`); editar una línea y volver a correr cambia el resultado | Si un cliente con config vieja los ve vacíos, la semilla no se aplicó |
| Correr 10-2026 con la Contabilidad completa y el listado de Marval en CC x Empleado | Cierran al centavo Marcas, Patentes, Contencioso, Asesoramiento, Sistemas, RRHH y Marketing; ningún centro "sólo en CONTA"; 0 filas no categorizadas | Un área que no cierra o un centro sin asiento: pasar el caso |
| Servicios Legales y Servicios Comunes | −5.933.141,04 y +5.933.141,05: un legajo que la Contabilidad tiene en Servicios Comunes y el Rendimiento en Servicios Legales | Es una diferencia real, no del control; consulta abierta con Marval |
| Administración | +105.556,00, sólo en la columna de precio: un legajo cuyo precio el Rendimiento cuenta menor que el asiento | Para revisar en Meta4 |
| Correr **sin** el listado de CC x Empleado | Directores sale "sólo en CONTA" por 223.675.424,65 y Resultados trae el aviso "no se pudieron repartir persona por persona", con el chip de arriba | Si sale en silencio, el aviso no se está dibujando |
| El listado de Marval como archivo | Se lee con las hojas Activos y Bajas; con un archivo de otra forma, el error dice qué encabezados esperaba | Si no lo reconoce, mandar los encabezados de la fila 1 |
| "Legajos que el Rendimiento pone en otra área" en el Paso 2 (D-103) | Arranca vacía; con "+ Agregar legajo" se carga el legajo, se elige el área de la lista (las del Rendimiento cargado) y al lado aparece el nombre leído de la Contabilidad. Al correr, Servicios Legales y Servicios Comunes cierran, el Resumen trae el aviso celeste con lo movido y la Planilla la etiqueta "+ 1 legajo de otra área" / "− 1 legajo movido" | Si el área no se puede elegir, cargar primero el Rendimiento; si sigue saltando la diferencia, pasar el caso |

**Lo que espera una decisión externa.** Los centros FIN 002/003 (código `01`) ya no: Marval confirmó el
2026-10-29 que van a Servicios Legales, que es lo que hace la semilla. En noviembre la distribución de Directores cambia (aviso de Ana): hay que pedir el listado
nuevo.

**Detalle:** D-101, D-103, `specs/rendimiento-vs-asiento-por-codigo.md`.

---

## 10 ter · La Guía («▶ Guía») — nueva al 2026-12-24

No necesita archivos de cliente. En una PC con Windows:

- [ ] Abrila en un control que conozcas y dale play: que la voz se entienda y que los pasos sean los que hacés de verdad.
- [ ] Con los archivos ya cargados en el Paso 2, abrila y cerrala: los archivos tienen que seguir ahí.
- [ ] Buscá una duda con tus palabras y fijate si aparece.
- [ ] Que un analista corra un control que nunca corrió, siguiéndola.

**Pedir ayuda (24/12).** En la Guía, abierta desde un resultado: «Pedir ayuda» trae el cliente, el mes y el control. El botón copia el
texto y abre el formulario de la Ticketera (pide entrar a monday). Falta cargar un pedido de verdad y ver qué contesta Claude.

## 10 quater · Rediseño de resultados — desde el 2026-12-24

- [ ] Abrí la Planilla de un control que uses siempre: cada total tiene que caer debajo de su columna y la barra tiene que
      entrar en un renglón. En una pantalla chica puede partirse en dos.
- [ ] Con una planilla ancha, tocá el botón de las flechas (al lado de Exportar): se amplía a toda la pantalla y vuelve con Escape.
- [ ] En la barra de arriba, tocá «Los datos no salen de tu equipo»: se abre el aviso completo y se cierra con la cruz.
- [ ] Mirá si la letra nueva te resulta cómoda en una planilla larga, en tu monitor.
- [ ] Corré un control que sepas que marca legajos y mirá «Por qué hay diferencias»: ¿los motivos que junta son los que vos
      dirías? Elegí uno y fijate que los legajos y el total cierren con la Planilla.
- [ ] Con varios controles en la misma corrida: ¿lo primero que ves es lo que hay que mirar? «Sin diferencias» va plegado.
- [ ] En «Legajos por control», tocá un legajo que salga en dos o más: el panel dice qué marcó cada control. ¿Te evita investigarlo dos veces?
- [ ] En «Por qué hay diferencias», tocá un legajo: se tiene que abrir la Planilla con ese legajo buscado.
- [ ] Corregí algo y volvé a correr el mismo control: «Qué se arregló desde la última corrida» tiene que nombrar a los que tocaste
      en «corregidos». Si sacaste a alguien del archivo, tiene que salir en «ya no se marca».
- [ ] En Paquete Meta4, soltá la carpeta y la planilla del cliente juntas: tiene que preguntar qué es la planilla y, al contestar, sacar el control de «Pendientes de datos».
- [ ] Corré sin el archivo del banco: Acreditación bancaria tiene que salir «sin controlar» en los resultados, con el motivo.
- [ ] Al pie de «Por qué hay diferencias», abrí «Dónde caen y qué forma tienen» en un control con muchos casos: ¿el mapa y el
      gráfico te hicieron ver algo que la lista no? Tocá un punto: tiene que buscar ese legajo.
- [ ] En «Exportar», copiá el resumen para Teams y pegalo. ¿Lo mandarías así?
- [ ] En Variación de netos del Paquete Meta4, con el corte en 10 %: fijate si marca legajos que no hace falta mirar.
      Movelo en el resultado hasta que marque los que vos mirarías y guardalo: la próxima corrida tiene que usar ese.
- [ ] Volvé a correr Variación de netos y abrí un legajo marcado: ¿con la liquidación de los dos meses se entiende qué pasó sin ir a
      buscar el recibo? Compará uno contra su recibo: cada concepto tiene que dar igual (D-220).
- [ ] Volvé a correr un mes de Axton o de Meta4 y entrá a la «Planilla completa» de cualquier control: ¿se entiende qué pasó y qué hacer sin abrir la cuenta?
      Probá las tres vistas y respondé una categoría entera; en «Revisar» tiene que figurar respondida (D-221).
- [ ] En el modo admin, elegí la vista de arranque de un cliente y publicá la configuración: a otro analista le tiene que abrir así, y el que ya
      eligió la suya la conserva (D-221).
- [ ] En Rendimiento vs Tabulado, si dos centros de costo se compensan: ¿era una mala imputación?
- [ ] En un asiento que no cierre, mirá «Por qué no cierra»: ¿alguna de las tres pruebas dio con la causa?
- [ ] En Vencimientos o en Acreditaciones, tocá un día del calendario y comparalo con la Planilla.
- [ ] Con la planilla del cliente y el paquete en la misma corrida: ¿«Novedades leídas» nombra las que faltó cargar o liquidar?
- [ ] En un reporte que mandes todos los meses (Brutos, un asiento), leé «Antes de mandarlo»: ¿avisa lo que vos revisás a mano?
- [ ] En Control de Netos, abrí la ficha de un legajo con diferencia y comparala con el recibo real, renglón por renglón.
- [ ] En el modo admin, mirá la columna «Para mirar» de tus clientes: ¿lo que nombra es lo que falta configurar de verdad?
- [ ] En el inicio, mirá si cada cliente cae en el grupo que esperás (para empezar, en revisión, cerrado) y si el botón de la fila es lo que ibas a hacer.
- [ ] Poné el inicio en un mes cerrado y corré un control: el Paso 3 tiene que arrancar en ese mes, y al volver el cliente tiene que verse corrido.
- [ ] En una PC con varios meses corridos, contá cuánto tardan en pintarse los cuadraditos de los seis meses.
- [ ] En el Paso 1 de un cliente que ya corriste, mirá si los controles que vienen marcados son los que ibas a elegir, y si cada uno está en el
      grupo donde lo buscarías.
- [ ] Corré varios controles juntos y abrí el primero que termine: mirá que no se te mueva mientras terminan los demás.
- [ ] En una corrida real con diferencias, tocá «Empezar a revisar» y respondé con las teclas 1 a 4: la cuenta tiene que llegar al total del
      veredicto. Cerrá, volvé a entrar y fijate que siga donde estaba. En el Excel de «Exportar corrida» tiene que estar la hoja «Decisiones».
- [ ] En un cliente que corras todos los meses, soltá todos los archivos juntos con el nombre con el que bajan: ¿cuántos fueron solos a su
      renglón? Si uno no se reconoce, anotá cómo se llama: se agrega a los nombres que la app conoce.
- [ ] Al mes siguiente, soltá los archivos del mismo cliente: los que contestaste a mano la vez pasada tienen que ir solos a su renglón.
- [ ] En esa misma carga, desplegá las columnas de cada renglón y mirá que sean las que vos hubieras elegido. Es la prueba más importante: ahora
      no hace falta confirmarlas.
- [ ] En el Rendimiento, fijate si te pregunta el código de centro. Si la primera columna es el código y pregunta igual, anotá su título.
- [ ] Escribí otro monto de diferencia en un cliente con corridas: ¿lo que dice que habría marcado coincide con volver a ejecutarla?
- [ ] Desde el celular, abrí la Planilla de un control y corré la tabla hacia el costado: el legajo queda fijo y los importes se leen. Abrí una
      ficha: el nombre va en un renglón y el importe en el de abajo.

> El 2026-12-24 se probó con archivos reales de nueve clientes: se soltaron todos juntos, se corrieron los controles y se miró el Detalle en la
> compu y en el celular. Lo que falló está corregido (D-171). Sigue valiendo que lo use un analista con sus propios archivos.

## 10 quinquies · Configuración que llega sola y comparador de versiones — nuevo al 2026-12-24

**La configuración (D-150).** Se ve recién cuando se publica una configuración nueva; hoy la publicada es la 3.

1. En un navegador que nunca abrió la app, el inicio ofrece cargar la cartera con un botón. Al apretarlo aparecen los clientes.
2. En el tuyo, que ya la tiene, el inicio no avisa nada. Si al lado de la versión dice «N controles con ajuste propio», pasá el
   mouse: nombra en cuáles cambiaste algo respecto de lo publicado.
3. Cuando publiques la 4: el inicio la ofrece, y al aplicarla dice qué cambió y qué ajuste tuyo quedó.

**El comparador (D-151).** No está en la app: lo corre Claude Code en la PC donde están los paquetes, antes de subir un cambio de
cálculo. Falta la primera corrida con paquetes reales, en Windows. Cómo se corre: `README.md`, «Comparar dos versiones».

**Los controles que corren solos (D-152).** Piloto con Sportline (Florencia) y Piano. Enganchados en la PC de Willy el 24/12: falta
una extracción real. Cuando salga el primer Excel:

1. Está en la carpeta de las corridas, con cliente, mes, tipo y versión en el nombre.
2. Corré el mismo paquete en la app: los mismos controles en el mismo color y los mismos legajos marcados. Si algo difiere, está mal.
3. Que Florencia diga si con la hoja «Legajos para revisar» le alcanza para empezar, o si igual tiene que abrir la app.
4. La planilla (Piano, GSMA) y el archivo del banco (Piano, PGI, Bonafide) adentro del paquete ya se probaron con archivos reales (D-172).
   Falta el ZIP de ARCA.
5. DLA, Sportline y Carrier: en Valores forzados, un aviso por concepto en lugar de una marca por legajo (D-174). Confirmar con un legajo que
   Meta4 calcula ese concepto con otros.
6. AYSA, Ford, PGI y TPA no están en la configuración: sus controles no corren hasta darlos de alta.

## 10 sexies · El verde sólo si de verdad se comparó (D-140) — nuevo al 2026-12-24

**Qué cambió.** Quien está en un solo archivo cuenta como diferencia; lo que quedó sin comparar impide el verde; si no se
comparó nada, sale «Sin controlar». Qué se corrió ya con archivos reales: §10 terdecies.

**Cómo probarlo.** Corré cada control con un mes ya cerrado y compará contra la corrida guardada de ese mes. Todo cambio de
color tiene que poder explicarse con el titular.

| Control | Qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|---|
| **Los que cruzan contra el Tabulado** | Subir a propósito el reporte de otra empresa | «Sin controlar», y el titular dice que nadie coincide y qué revisar | Verde, o rojo con toda la nómina |
| **Brutos** | Los empleados que faltan en un archivo | La columna «Falta en» de la Planilla dice en cuál no están, y es cierto en los dos archivos | Aparece gente que no corresponde al reporte: decinos quiénes son, puede faltar una regla |
| **GS Pers** | El color de un mes normal | El porcentaje se mide sobre los que tienen gastos o cochera. Con pocos, uno solo da rojo | Un rojo todos los meses por casos que no hace falta mirar: hay que revisar el umbral del cliente |
| **NR** | Un mes con pocas bajas, y reabrir una corrida vieja | Ídem GS Pers. La corrida vieja abre | La pantalla no abre, o un concepto marcado con «⊘» cambia el color |
| **EE x CATEG** | Los totales en un mes con bajas (D-237) | Dan la cantidad de personas liquidadas, con las bajas adentro, y el titular dice cuántas son. En Marval 12/2026, 532 | El total da de menos, o una baja que cobró sale como caso |
| **Control de Netos** | Un legajo con licencia en el mes, y las tres empresas juntas | Si cobró el básico proporcional se lista como «Básico fuera de escala» y el control sigue verde. Amarillo sólo si es la mitad o más de una categoría | Amarillo todos los meses por categorías de uno o dos empleados: es el criterio 3 a confirmar en D-140 |
| **Control de Netos** | Las categorías «sin verificar» | Son categorías que de verdad no están en la escala que subiste | La categoría está en la escala y dice que no |
| **Variación entre quincenas (POP)** | Con el reporte de Axton cargado, los legajos «sin comparar» | Son los que Axton deja afuera de su reporte. El control queda en amarillo | Aparecen legajos que están en los dos archivos |
| **Rendimiento vs Tabulado** | Los centros «Falta en el Rendimiento» y el chequeo del COSTO TOTAL | Con 12-2026 y las dos empresas, ninguno de más, y sigue sin diferencias | Un centro que está en los dos aparece como faltante: pasar el código y el nombre de cada lado |
| **Rendimiento vs Asiento** | Correr con y sin el listado de CC x Empleado | Sin el listado, Directores dice «Sin repartir por persona» y el control no sale en verde | Directores cuenta como diferencia |
| **Rendimiento x EE** | Correr con uno y con los dos Tabulados | Con uno, los de la otra empresa salen «Sin comparar» y queda en amarillo. Con los dos, el que falta es diferencia | Con los dos Tabulados siguen saliendo muchos faltantes |
| **Importador de Novedades** | Una planilla con un total al pie | Dice «es un total al pie» y no cambia el color | Queda en amarillo por esa fila: pasanos cómo está escrita |
| **Novedades vs Liquidación** | Los conceptos que liquidan en otra unidad | Marcados en el Paso 2, no cambian el color. Sin marcar, amarillo | Una novedad no liquidada no sale como diferencia |
| **Asiento Piano y FINADIET** | La lista de conceptos sin cuenta, en el Resumen | Son cantidades o bases. No cambian el color y no están en el Excel | Hay un concepto que tendría que ir al asiento: falta cargarle la cuenta |
| **Desglosada (COTY)** | La misma lista, con el mes real | Ídem. En 05/2026 eran muchas filas: fijate si la lista por concepto se puede leer | Es tan larga que nadie la va a mirar: decinos |
| **GTN GSMA** | Un mes con todos los ER Net Paid | Verde si el neto y los conceptos contra el TOTAL GENERAL cierran. Con un ER Net Paid que falte, amarillo | Amarillo sin nombrar a quién le falta |
| **Dotación (Paquete Meta4)** | Un mes con ingresos después del pago | El que ingresó antes del último pago y no cobró sale «Alta sin liquidar este mes». El que ingresó después, «Alta posterior a la liquidación del mes», sin marcar | Marca a alguien que se liquida el mes que viene por costumbre del cliente: se puede aceptar (§10 duodecies). Es el criterio 1 a confirmar en D-140 |
| **Paso 2 (Brutos, GS Pers, NR)** | Un Tabulado donde cambió el título de una columna ya elegida | «Para ejecutar te falta» la nombra y no deja avanzar hasta elegir otra o tocar «⊘» | Deja avanzar, o pide una columna que está en el archivo |

**Detalle:** D-140.

## 10 septies · Lo que se ve es de esta corrida, de este cliente y de este mes (D-141) — nuevo al 2026-12-24

**Qué cambió.** El asistente no muestra resultados de archivos anteriores, el inicio junta el último resultado de cada control
del mes, la corrida se guarda entera o no se guarda, y se pueden borrar borradores. Se probó con datos inventados: **falta hacerlo
con archivos reales**.

**Cómo probarlo.** Un cliente con dos controles que uses siempre y sus archivos del mes. Conviene bajar un respaldo antes de
probar el borrado.

| Pantalla | Qué hacer | Cómo se ve si está bien | Si está mal |
|---|---|---|---|
| **Asistente, ejecución rápida** | Corré, tocá «Reconfigurar» en «Detalles del run», cambiá un archivo y tocá «Siguiente» | Vuelve a pedir «Ejecutar», y el resultado es el del archivo nuevo | Muestra el resultado anterior sin correr |
| **Asistente, «Volver a la configuración»** | Corré un mes. Entrá de nuevo al cliente, cargá el Tabulado de otro mes, volvé a esa corrida (con «Atrás» del navegador) y tocá el botón | Están el Tabulado y los archivos de esa corrida | Está el Tabulado del otro mes |
| **Asistente, cambiar de cliente** | Con varios controles corriendo, andá a otro cliente | La pantalla es la del segundo. La corrida aparece terminada en el primero | Se ve algo del primero en el segundo, o la corrida no está |
| **Inicio, dos corridas del mismo mes** | Corré un control que dé rojo y después, en otra corrida, uno distinto que dé verde | El mes sigue en rojo y dice cuántos controles tienen diferencias. «Seguir revisando» abre la que está en rojo | El mes pasa a verde, o «Resultados» abre la otra |
| **Inicio, repetir uno definitivo** | Marcá como revisado un control con diferencias, corregí el archivo y corrélo de nuevo | El mes mejora recién cuando marcás la corrida nueva | Mejora antes de marcarla, o no mejora después |
| **Inicio, meses ya corridos** | Recorré los meses anteriores con las flechas | Todo color que no era el que recordabas se explica con lo que abre el botón de la fila | Un color que no se explica: pasanos el cliente y el mes |
| **«Estado mensual»** (D-166) | Abrilo en un cliente con varios meses corridos | Cada control que usa está en un renglón, el número coincide con el de esa corrida y un toque la abre | Falta un control que ese cliente corre, o el número es otro |
| **Resultados, borrar una corrida** | Borrá un borrador de prueba y mirá el inicio y «Estado mensual» | Esa corrida no está y las demás siguen igual. En una definitiva, el botón está apagado | Falta otra corrida |

**Sin resolver en el asistente:** si corrés el mismo control para dos empresas del mismo cliente y mes, el inicio muestra sólo la última.
Fijate si te pasa: hay que mirar las dos corridas por separado. En el Paquete Meta4 ya no pasa (D-144).

**Detalle:** D-141.

## 10 octies · Respaldo, configuración compartida y librerías (D-142) — nuevo al 2026-12-24

**Qué cambió.** Restaurar un respaldo dice qué trae y guarda antes lo que hay, la configuración que se exporta no lleva legajos ni
mails, y la página sólo carga las librerías de su lista. Se probó con datos inventados: **falta abrirla en la red de la oficina**.

**Cómo probarlo.** No necesita archivos de cliente nuevos: alcanza con un cliente que ya tenga corridas. Empezá por la primera fila.

| Pantalla | Qué hacer | Cómo se ve si está bien | Si está mal |
|---|---|---|---|
| **Inicio, en la red de la oficina** | Abrí la app y recargá la página | Abre como siempre, con el logo, y se puede subir un Excel | Un aviso fijo arriba dice qué librería no cargó: pasanos el texto y desde qué PC |
| **Bajar un Excel** | En cualquier resultado, exportá la planilla | Baja y abre bien | Un error al exportar, o no pasa nada |
| **PDF** | En GTN GSMA bajá «PAF para firmar (.pdf)», y en Reporte Oxbow subí el PDF de la preli | El PAF baja, y los tres totales de la preli se completan solos | No baja, o dice que no pudo leer el PDF |
| **Imprimir** | En Variación Sueldos, «Exportar ▾» → «Imprimir / PDF» | La ventana de impresión se abre con el formato de siempre | Sale sin formato o no se abre |
| **«Datos ▾», Respaldo** | Bajá uno | Primero avisa que lleva datos de empleados de todos los clientes | Baja sin avisar |
| **«Datos ▾», Restaurar** | Restaurá el que bajaste recién | Dice cuántos clientes y corridas trae y de qué fecha, baja otro respaldo de lo actual y, al recargar, está todo | Los números no son los tuyos, o falta una corrida |
| **`#/admin`, exportar** | Exportá la configuración | Muestra los motivos escritos a mano con su cliente. Ninguno nombra a una persona | Falta un motivo, o alguno hay que corregirlo |
| **El archivo exportado** | Abrilo con el Bloc de notas y buscá un legajo que tengas cargado en el Control de Netos o en Rendimiento vs Asiento | No está. Los clientes que ocultaste y ya estaban publicados, sí | Está el legajo, o falta un cliente: no lo publiques y decinos |

**A confirmar:** el mail de contacto del PAF de GSMA se carga en cada navegador y no viaja en la configuración compartida. ¿Va así?

**Detalle:** D-142.

## 10 nonies · Importes que no se leen, y archivos repetidos o de otro mes (D-143) — nuevo al 2026-12-24

**Qué cambió.** Un importe que no se puede leer queda sin dato y se avisa. El archivo de otro mes o de otra empresa se avisa y deja
seguir. El mismo archivo dos veces se detecta. Qué se corrió ya con archivos reales: §10 terdecies.

**Cómo probarlo.** Primero, cada control con los archivos de un mes ya cerrado, sin tocarlos: no tienen que aparecer avisos nuevos.
Después, los casos de la tabla. Si vas a escribir algo en un archivo, hacelo en una copia.

| Control | Qué archivo subir y qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|---|
| **Todos** | Los archivos reales del mes, tal como bajan del sistema | Ningún aviso de importes que no se pueden leer, o sólo en celdas que de verdad tienen otra cosa | Avisa por importes que están bien: pasanos cómo está escrita la celda |
| **Los que usan el Tabulado de Axton** | El del mes pasado | Avisa en el Paso 2, al ejecutar y arriba del resultado. Deja seguir | No dice nada, o avisa con el del mes correcto |
| **Los que usan el Tabulado de Axton** | El de otro cliente, y después el propio | Con el de otro dice de qué empresa es. Con el propio, nada | Avisa con el propio: pasanos la razón social del archivo y el nombre del cliente en la app |
| **Acreditaciones** | El `.xls` tal como baja de Axton, sin convertirlo | «Total archivo Axton», en la hoja CONTROL, es el TOTAL GENERAL del archivo, y la diferencia da 0 | No es ese número, o dice que no se pudo cerrar y la fila está |
| **Acreditaciones** | Un mes con finales o reintegros pagados al mes siguiente | No avisa que «parece» de otro mes | Avisa: pasanos cómo dice la columna Liquidacion |
| **Acumuladores Ganancias** | Dos crudos del mismo mes, de dos empresas | Frena. Al tildar «Es del mismo mes, pero de otra empresa», corre y el resultado tiene la columna Empresa | Suma a dos personas distintas, o no aparece la casilla |
| **Acumuladores Ganancias** | El mismo crudo dos veces | Frena y dice cuáles son iguales | Corre |
| **Acumuladores Ganancias** | El mismo crudo en dos meses distintos del año | Frena y dice en qué meses está. Si el archivo no trae los acumulados, sólo avisa | Corre sin decir nada, o frena con dos crudos distintos |
| **Acumuladores Ganancias** | Tres empresas en el mismo mes, con crudos sin columna Empresa | Las separa por archivo («Otra empresa 1», «Otra empresa 2») o frena y pide los crudos con la columna | Mezcla a dos personas con el mismo número |
| **Acumuladores Ganancias** | El `.xls` tal como baja de Axton | Los mismos valores que con el `.xlsx` | Cambia un importe o falta gente |
| **Importador de Novedades** | Una planilla real con `#N/D` o cantidades escritas con texto | Están en «Qué quedó afuera del importador», con la columna y la fila | Alguno entró, o quedó afuera un número común |
| **Importador de Novedades** | Una planilla con dos columnas del mismo código | Suma las dos, lo avisa y no sale en verde | Toma una sola, o no avisa |
| **Novedades vs Liquidación** | El Totales de Concepto de otro mes | Amarillo o rojo, con el cartel «Hay un archivo de otro mes» | Verde |
| **Asiento Piano y Desglosada (COTY)** | El Totales de Concepto de otro mes, tal como baja de Axton | El cartel «El archivo es de otro mes» arriba, y no sale en verde | Verde. Si lo volviste a guardar como `.xlsx`, puede no traer el período: fijate en el Paso 2 |
| **Asiento Piano y Desglosada (COTY)** | El mismo Totales, guardado como `.xlsx` | El mismo asiento, al centavo | Los importes salen mil veces más grandes o más chicos |
| **Rendimiento vs Asiento** | Una copia de la Contabilidad con «S/D» en un importe | Ese rubro y el costo total quedan sin comparar en ese centro, y el aviso dice la celda | Da una diferencia, o sale en verde |
| **Rendimiento vs Asiento, «Clasificación por cuenta contable»** | Escribí una línea sin la flecha y tocá «Guardar». Después, «Restaurar» | Nombra la línea que no se va a guardar. «Restaurar» pide confirmar | La línea desaparece sin aviso |
| **Los que tienen columnas guardadas** | Un archivo al que le cambió el título de una columna | La encuentra sola, o deja el campo vacío y dice cuál era | Elige otra sin decirlo |
| **Tabulado de Axton** (D-167) | El real con Cantidad e Importe por concepto, el `.xls` tal como baja y el mismo guardado como `.xlsx`, en un control que cruza contra el Tabulado | Cada concepto aparece una vez, con el importe, y el total coincide con el TOTAL GENERAL. Los dos archivos dan lo mismo | Los días aparecen como pesos, o lo rechaza: pasanos qué dice la fila de abajo de los títulos |
| **Tabulado de Axton** (D-167) | Una copia sin la fila «Cant» / «Imp» | No lo lee, y dice que lo bajes de nuevo sin borrarla o con una sola columna de importe | Lo lee igual |
| **Tabulado en Excel** | Uno con una columna suelta sin título que tiene números | Corre y avisa que esa columna no se cuenta | Lo rechaza, o no dice nada |
| **Neteo del asiento (Marval)** | La desglosada del mes. Después, una copia con `#N/D` en un Debe | La del mes da el mismo asiento que antes. La copia frena y no se puede descargar | La del mes frena: pasanos cómo está escrito el importe. O la copia pasa |

**Detalle:** D-143.

## 10 decies · Paquete Meta4 (D-144) — nuevo al 2026-12-24

**Qué cambió.** Un paquete incompleto no se controla, y varios controles cambiaron cómo leen un caso particular. Con paquetes reales se
miraron sólo PQA-3, PQB-3 y PQB-7 (D-167). **Varios dependen de cómo guarda Meta4 el dato, y eso sólo lo contesta un paquete real:** son los
que tienen código.

**Cómo probarlo.** Un paquete ya controlado, corrido de nuevo: todo legajo que aparezca o desaparezca tiene que explicarse con esta tabla.
Para comparar las dos versiones de una vez, el comparador de `README.md` («Comparar dos versiones»). Con cada caso, primero uno solo y completo.

| Control | Qué paquete subir y qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|---|
| **Carga del paquete** | Uno real, tal como lo baja el portero | Ningún cartel rojo | «El paquete no llegó entero» con uno completo: pasanos qué tabla nombra |
| **Carga del paquete** | Una copia con `acumulado_largo.csv` cortado a la mitad | El cartel rojo nombra la tabla, y los controles que la usan no corren | Corren igual |
| **Carga del paquete** | Dos carpetas juntas | No carga nada y lo dice | Mezcla los dos |
| **Inicio** | El mismo mes, corrido en dos empresas por separado, una con diferencias | El mes sigue en rojo | Lo tapa la segunda |
| **01 Variación de netos** | Junio o diciembre | Quien sólo cobró el SAC no se marca. La observación dice cuánto se le devolvió al neto habitual | Marca a muchos por el SAC. O marca por haberes habituales a gente que está bien: pasanos un caso |
| **01 Variación de netos** | Junio o diciembre, un legajo con SAC y además un descuento nuevo (un embargo, un préstamo) | El descuento nuevo se marca si pasa el umbral | No aparece: el SAC lo está tapando |
| **Legajos repetidos (PQA-3)**, en todos menos el 19 | **Mirado en 14 clientes: no hay ninguno**, y quien tiene pluriempleo tiene dos legajos. Falta un paquete con varias sociedades juntas: hoy sólo AYSA | No avisa. Si avisa, son dos personas distintas | Es la misma persona, o es un pase: decinos qué cliente |
| **03 Aportes sobre SAC (PQB-7)** | **Visto con paquetes reales: la final en dos pagas repite los días, y se cuentan una vez.** Queda por ver un mes con días distintos en dos pagas, que no apareció nunca | Con días iguales, la fuente dice «se cuenta una vez». Con días distintos que pasan de 180, «A confirmar» | «A confirmar» con días iguales, o una marca donde Meta4 aplicó bien el tope |
| **03 Aportes sobre SAC (D-179)** | Un paquete con finales, y uno con un ajuste de SAC de un semestre anterior | Las finales con el tope bien no se marcan. El ajuste sin días que entra en el tope es un aviso y el control queda en amarillo. Si la diferencia sale de un ajuste de otro semestre, lo dice | Marca finales bien topeadas, o queda en verde con un SAC sin días |
| **08 Contribuciones (D-182)** | Un mes en que la ART fija de un mes anterior se completó con un ajuste | El ajuste no se marca, y la nota dice cuántas pagas vinieron en partes | Marca el ajuste contra el valor del mes |
| **04 Sobregiros** | Un legajo con un sobregiro de hace más de un año | Si dice «Queda deuda», el importe es lo que falta | El importe no coincide con la cuenta a mano |
| **05 Vacaciones (PQA-13)** | Un legajo con vacaciones anuladas o corregidas | Avisa «puede ser una anulación». Confirmá en Meta4 si lo es | No avisa, o es otra cosa |
| **06 Datos bancarios (PQA-2)** | Un paquete bajado después del cierre, con alguien que cambió de cuenta | No sale «Sin dato de pago vigente» | Sale, o marca a casi toda la nómina: decinos qué fecha de fin traen las filas |
| **07 Dotación** | Un mes anterior con un anticipo o una final a fin de mes | Las altas del mes son las que conocés | Falta o sobra alguna |
| **07 Dotación** | Un mes con alguien que tuvo una baja y volvió a ingresar | Si no se liquidó, sale a revisar y lo explica. Quien cobró en la otra empresa sale como pase | Sale como pase sin haber cobrado, o como egreso |
| **12 Ausentismo (PQB-3)** | Una licencia que cruza de mes cargada en una sola novedad. **En 15 paquetes reales no hay ninguna:** la licencia prolongada se carga en una por mes | Si entre los dos meses se liquidó lo cargado, «probablemente explicado». Si se liquidó más, un aviso en amarillo | La marca como diferencia |
| **13 SIRADIG** | Un legajo importado más de una vez en el año | Compara contra la última importación | Compara contra una vieja |
| **14 Cargas de familia (OTR-5)** | Un empleado con un hijo de 18 a 24 declarado | Sale como aviso. Mirá con qué código quedó en Meta4 | Lo marca estando igual en los dos lados |
| **16 Vencimientos (PQA-12)** | Un cliente que no carga contratos | Amarillo o «Sin controlar», y dice que no hay contratos. El amarillo se puede aceptar (§10 duodecies) | Dice que no hay contratos y el cliente los carga |
| **22 Contabilidad desglosada (PQA-4)** | Un mes con una paga anulada | El contabilizado sin paga sale para revisar | Marca gente que es de otra empresa de la base |
| **22 Contabilidad desglosada** | Un asiento con líneas sin legajo | Una nota dice cuántas son, con su Debe y su Haber. No cambian el color | Dejan el control en amarillo o en rojo, o no se nombran |
| **10 y 12, planilla del cliente** | La planilla real del mes | Los avisos nombran sólo hojas que de verdad no se leyeron | Avisa todos los meses por la misma hoja: decinos cuál, para declararla en el formato |
| **20 Acreditación** | El archivo del banco del mes, y después el del mes anterior | Con el del mes no avisa. Con el anterior dice que puede ser de otro mes | Avisa con el correcto |
| **20 Acreditación** | El Excel del banco, si el cliente usa uno | La cantidad y el total leídos son los del archivo | Falta una hoja o suma un total |
| **20 Acreditación** | Un TXT de Santander abierto y vuelto a guardar, que perdió los espacios del final | Se lee igual, con la misma cantidad y el mismo total | Lo rechaza, o cambia un importe |

**Detalle:** D-144, `specs/importador-paquete-meta4.md` §12 a §15.

## 10 quaterdecies · Tres controles nuevos del Paquete Meta4 y el CBU repetido (D-180) — nuevo al 2026-12-24

Se corrieron con junio y noviembre de 2026 en 13 clientes desde la línea de comandos, y en pantalla con TIM y DLA. Falta que los mire un analista.

| Qué probar | Qué tiene que pasar |
| --- | --- |
| **SAC liquidado contra recalculado**, diciembre de 2026 de cualquier cliente | la observación trae la cuenta: rehacela con un recibo |
| **SAC**, en enero | sale quien quedó con el ajuste del segundo semestre pendiente |
| **Concepto que falta** | si marca una guardia o un nocturno, cargalo en el parámetro «Conceptos que no se cobran todos los meses» y no aparece más |
| **Aumento sin retroactivo**, diciembre de DLA | los 95 de noviembre tienen que desaparecer si se pagó el retroactivo |
| **Datos bancarios** de Carrier | un CBU en dos personas |

## 10 undecies · Arreglos por control (D-145) — nuevo al 2026-12-24

**Qué cambió.** Una sola regla dice qué es una diferencia, en la pantalla y en los archivos. Los renglones repetidos se suman y se avisa, y
ningún empleado queda afuera sin nombrarlo. Qué se corrió ya con archivos reales: §10 terdecies.

**Cómo probarlo.** Cada control con los archivos de un mes ya cerrado. Lo que cambie respecto de la corrida anterior tiene que explicarse
con esta tabla. Si vas a tocar un archivo, hacelo en una copia.

| Control | Qué subir y qué mirar | Cómo se ve si está bien | Si está mal |
|---|---|---|---|
| **Todos** | Un mes con diferencias: compará la pantalla con el Excel y con el CSV | Marcan a los mismos empleados. El que difiere justo en tu monto no se marca | El Excel pinta a alguien que la pantalla da por bueno, o al revés |
| **Todos** | Corré sin uno de los archivos | «Sin controlar», y dice cuál falta | Rojo |
| **Brutos, GS Pers y NR** | El Excel y el CSV | Está la columna «Falta en», y los legajos conservan los ceros de adelante | Falta la columna, o un legajo pierde los ceros |
| **Brutos, GS Pers y NR** | Con «Con diferencia» puesto, buscá a un empleado que cierra | Aparece igual. Al limpiar la búsqueda vuelve el filtro | La tabla queda vacía |
| **Acumuladores Ganancias** | Los crudos del año, con una baja en el medio | La baja sale nombrada con sus acumulados, en amarillo, y no está en la hoja DATOS. Se puede aceptar (§10 duodecies) | No aparece, o nombra a alguien que está en el último crudo |
| **Acumuladores Ganancias (OTR-2)** | El crudo de un mes con egresados, emitido dos veces en Axton: con el filtro «Asignaciones» en «Asignados», como viene, y en «Todos» | Con «Todos» están los egresados. Es lo que suponemos: falta probarlo | Faltan en los dos: decinos con qué filtros lo emitiste |
| **Rendimiento vs Tabulado** | Un reporte con el mismo centro en dos renglones | Un solo renglón con la suma, y una nota que lo dice | Dos diferencias que se compensan |
| **Rendimiento x EE** | Un reporte con un empleado en dos renglones | Se compara la suma y dice cuántos son | Sale con diferencia en cada renglón |
| **Reporte Oxbow** | El archivo tal como se sube al portal | Sin errores. El punto y coma y la coma decimal son sólo una advertencia (confirmado por Willy) | Un error de orden de columnas con un archivo que el portal acepta |
| **Planilla de Perfumistas** | Un mes con una cuota devuelta | Sale en negativo y con el empleado nombrado (confirmado por Willy) | Sale en positivo |
| **Planilla de Perfumistas** | **Verificado el 24/12 con los Tabulados reales de 10 y 11/2026:** los descuentos vienen en positivo (D-169). Falta comparar con la planilla que se subió al portal | Cuotas en positivo y totales que cierran | Una cuota en negativo de alguien a quien no se le devolvió nada |
| **Saldo de vacaciones** | Un mes sin bajas | No frena. La hoja Notas dice que la columna no vino en el mes | Pide la columna y no deja seguir |
| **Reporte suelto de OPmobility** | Un Tabulado con alguien que tiene dos liquidaciones | Una sola fila con la suma, y dice cuántos son | Dos filas de la misma persona |
| **GTN GSMA** | El Tabulado del mes | Verde si todo cierra. La Planilla tiene cada importe debajo de su título | Amarillo por un concepto que sí cierra: decinos cuál |
| **FINADIET** | Un mes normal | La lista de filas con la misma cuenta al Debe y al Haber es la que esperás | Nombra una fila con cuentas distintas |
| **Variaciones (OPmobility)** | Un mes en que cambió la base del premio contra el anterior | Avisa de cuánto a cuánto pasó, y los porcentajes son los de cada mes | Todos aparecen con otro escalón. O dice que cambió y no es cierto |
| **Variaciones (OPmobility)** | Un mes en que se liquida un concepto marcado «no se liquidó» | Amarillo, y lo nombra | Verde |
| **EE x CATEG** | Un mes con alguien que reingresó | Cuenta como activo, una sola vez | Falta o cuenta dos veces |

**Confirmado con archivos reales (24/12):** el Tabulado de COTY trae los descuentos en positivo (D-169). Lo demás lo contestó Willy el 24/12 (D-167).

**Detalle:** D-145.

## 10 duodecies · Aceptar un aviso (D-167) — nuevo al 2026-12-24

**Qué cambió.** En Dotación, Vencimientos y Acumuladores Ganancias el liquidador puede dar por bueno un aviso, y deja de contar para el
color. Se probó con datos inventados: **falta hacerlo con una corrida real**.

**Cómo probarlo.** Abrí un resultado con alguno de estos avisos. El bloque «Avisos que podés aceptar» está en el Resumen y en el Detalle.

| Control | Qué hacer | Cómo se ve si está bien | Si está mal |
|---|---|---|---|
| **Dotación** | En un mes con un alta sin liquidar que sabés por qué, escribí una nota y tocá «Aceptar» | Sale del color y del conteo, la cuenta de la dotación cierra y el aviso queda con fecha y nota | Sigue en rojo sin otro hallazgo, o el aviso desaparece |
| **Dotación** | Corré de nuevo ese mes, y después el siguiente | En el mismo mes ya viene aceptado. En el siguiente no | Lo pide otra vez, o tapa un alta del mes nuevo |
| **Vencimientos** | Aceptá el aviso de un cliente que no carga contratos y corré el mes siguiente | Verde si no vence ninguna prueba, y sigue diciendo que no hay contratos | Vuelve el amarillo, o tapa un vencimiento |
| **Acumuladores Ganancias** | Aceptá una baja del año y corré el mes siguiente | Ya viene aceptada. Quien falte por primera vez sale en amarillo | Hay que aceptarla de nuevo, o tapa a otro |
| **Los tres** | Tocá «Volver a marcar» | Vuelve el color de antes, y la próxima corrida no lo hereda | Queda como estaba |
| **Los tres** | Marcá la corrida como revisada | Lo aceptado se ve y no se puede cambiar | Deja cambiarlo |
| **Los tres** | Mirá una corrida guardada antes de aceptar | Sigue con su color | Cambió sola |

**A confirmar:** cuánto dura cada uno. Dotación vale por el mes, Vencimientos para ese cliente de ahí en más y Acumuladores hasta fin de año.

**Detalle:** D-167.

## 10 terdecies · Qué se corrió con archivos reales de meses cerrados (D-170) — 2026-12-24

**Cómo se probó.** Cada control se corrió con los lectores de la app, fuera de la pantalla, y la cuenta se rehízo aparte desde el archivo crudo, contra su
total general. **Falta que un analista lo corra en pantalla.** Los resultados con números quedaron fuera del repo.

| Control | Con qué | Resultado |
|---|---|---|
| **Rendimiento vs Tabulado y x EE** | Marval 12/2026, las dos empresas | Bien, sin diferencias |
| **Brutos, GS Pers y NR** | Marval 05/2026 y 11/2025 | Bien. NR 11/2025 tiene renglones repetidos en el reporte de Meta4: ver pregunta 1 |
| **Rendimiento vs Asiento** | Marval 11/2026 y 12/2025 | Bien. En 11/2026 quedan centavos: ver pregunta 2 |
| **Neteo del asiento** | Marval 11/2026 y 05/2026 | Bien: mismas líneas y mismos totales que el asiento corregido por el equipo |
| **Acreditaciones, Tabulado con Cantidad e Importe** | POP y Epiroc 11/2026 | Bien, contra el TOTAL GENERAL |
| **Variación entre quincenas** | POP 10 y 11/2026 | Bien, con los arreglos de D-170 |
| **Importador y Novedades vs Liquidación** | POP y Epiroc 11/2026 | Bien |
| **Acumuladores Ganancias** | Epiroc 07 a 11/2026 | Igual al crudo. No coincide con el SAC teórico de Axton: ver pregunta 4 |
| **Asiento Piano** | Piano 11/2026 | Bien. El asiento enviado difiere en las líneas de provisiones: parece que se reprocesaron después |
| **Saldo de vacaciones y Planilla de Perfumistas** | COTY 10 y 11/2026 | Bien. Perfumistas, con el arreglo de D-169 |
| **Control de Netos** | Sportline 05 y 11/2026 | 05: 0 con diferencia. 11: casi todos, por conceptos nuevos sin asignar: ver pregunta 3 |
| **Variación Sueldos y Conceptos, reporte suelto** | OPmobility 10 y 11/2026 | Bien. El reporte suelto se probó con un `.xls` armado, no con el que baja de Axton |
| **GTN GSMA** | GSMA 11/2026 | Bien, con el Tabulado copiado en una planilla del equipo |
| **Reporte Oxbow** | Copetro 11/2026 | Bien |
| **Paquete Meta4** | Piano, AYSA y PGI 11/2026, y los meses de atrás del mismo paquete | 18 de los 21 controles, bien. Sobregiros no tuvo ningún caso |

**Lo que falta, y el archivo que lo destraba.** El conector no baja `.xls`, `.zip` ni archivos de más de 10 MB: hay que subirlos a mano.

| Control | Archivo |
|---|---|
| **FINADIET** | El Excel de conceptos y el asiento de 11/2026 |
| **Contabilidad Desglosada (COTY)** | El Totales de Concepto de 11/2026, tal como baja. Se probó con uno rearmado desde la desglosada del equipo |
| **Planilla de Perfumistas** | La planilla que se subió al portal del sindicato |
| **EE x CATEG** | El reporte de categorías por centro de costo de 04/2026 o 05/2026 |
| **Rendimiento vs Asiento** | La Contabilidad de Marval de 12/2026 |
| **GTN GSMA** | El Tabulado de 11/2026 y el GTN de 10/2026, originales |
| **OPmobility, reporte suelto** | Un Tabulado `.xls` tal como baja |
| **Control de Netos** | La escala de Comercio de 11/2026 sin contraseña |
| **SIRADIG y Cargas de familia** | El ZIP del F.572 |
| **Acreditación bancaria** | Archivos de bancos que no sean el de Piano |

**Preguntas de criterio.** Mientras no se contesten, la app hace lo que dice la última columna.

| # | Pregunta | Hoy |
|---|---|---|
| 1 | NR: dos renglones idénticos en el reporte de Meta4, ¿se cuentan una vez o se suman? | Se suman y se avisa |
| 2 | Rendimiento vs Asiento: ¿con $ 1 de tolerancia? ¿El SAC pagado en diciembre entra en provisiones? | $ 0,01, y entra |
| 3 | Netos (Sportline): ¿cómo se trata cada concepto nuevo de 11/2026? ¿El anticipo descontado sin pago en el Tabulado se marca? ¿La cuarta empresa va afuera? | Se listan para asignar. No se marca. Va afuera |
| 4 | Acumuladores (Epiroc): ¿se suma el 1103 y se toma el mes por el salto del acumulado? Con eso cierran casi todos contra Axton | No |
| 5 | Asiento Piano: un concepto con una sola de las dos cuentas, ¿amarillo? | Verde, y se lista |
| 6 | Saldo de vacaciones: ¿las bajas llevan los días no gozados, como las pone el equipo? | Quedan vacías, con observación |
| 7 | Paquete Meta4: ¿la sociedad sin ART de AYSA y los directores sin aportes son a propósito? | La ART, una nota. Los aportes, una diferencia |
| 8 | Paquete Meta4: las hojas auxiliares de la planilla de Piano, ¿se ignoran? | Amarillo por hojas sin leer |
| 9 | Variaciones: si un Tabulado no dice de qué mes es, ¿amarillo? | Verde con aviso |
| 10 | GTN GSMA: sin la fila TOTAL GENERAL, ¿amarillo? ¿El crédito fiscal de IVA va fuera del GTN? | Verde con aviso. Lo pregunta la primera vez |

**Detalle:** D-169, D-170.

## 10 quindecies · Segunda auditoría (D-184) — nuevo al 2026-12-25

| Probá | Está bien si | Está mal si |
| --- | --- | --- |
| Escribir «S/D» en un importe del Tabulado de un legajo con dos liquidaciones y correr Brutos | Ese dato sale «Sin comparar», dice la celda y el control queda en amarillo | Verde, o un importe parcial |
| Soltar en «Brutos» el Excel que bajó «Generar Reporte» de Brutos | Pregunta antes de usarlo | Entra solo |
| Cargar la Contabilidad de tres meses y volver a soltar uno corregido con el mismo nombre | Cambia ése y quedan los otros dos | Quedan menos de tres |
| Correr un mes, corregir una columna y entrar a «Volver a la configuración» de la corrida vieja | Están los archivos y las columnas con que se corrió | La columna nueva |
| Buscar un legajo en el Detalle con un filtro puesto | Aparece ese legajo, o dice que el filtro no lo muestra | Aparece otro |
| Con una búsqueda puesta en Contabilidad Desglosada, bajar el CSV | El nombre termina en `_filtrado` | Se llama igual que el completo |
| Bajar el respaldo y abrirlo en otra compu con la app actualizada | Están todas las corridas, con los importes de Novedades | Falta algo |

**Preguntas de criterio, sin apuro:**

1. Un legajo que está en un solo lado y cuyo único importe no se puede leer cuenta como diferencia. ¿Está bien, o es «Sin comparar»?
2. «Generar Reporte» con un importe ilegible: hoy gris en Brutos, GS Pers y NR, amarillo en Perfumistas. ¿Los igualamos en amarillo?
3. Un concepto marcado «no la trae» que vuelve con importe: ¿el control puede salir verde? Hoy avisa y no cambia el color.
4. Archivos de meses distintos: ¿frena la corrida o alcanza con el aviso?
5. Contribuciones: si el total de ART fija o del seguro de vida no da lo que repite, ¿se marca al legajo? Hoy es una nota sin color.
6. Una diferencia ya revisada y un borrador nuevo que da bien: ¿el mes vuelve a «En revisión»?

## 10 sexdecies · Un mes con SAC: junio de 2026 (D-185) — 2026-12-25

Mismo método que §10 terdecies: la cuenta se rehízo aparte desde el archivo crudo. Los resultados con números quedaron fuera del repo.

| Control | Con qué | Resultado |
|---|---|---|
| **Brutos, NR y Neteo del asiento** | Marval, empresa 01 | Bien, sin diferencias |
| **Rendimiento vs Asiento** | Marval, con un Rendimiento rearmado | La contabilidad cierra contra el Tabulado, provisión y reversión del SAC incluidas. Falta el reporte real |
| **Control de Netos** | Sportline, tres Tabulados; escala de mayo | Con el arreglo quedan 3, por perfil de jubilado sin confirmar |
| **Variación Sueldos y Conceptos** | OPmobility, SIASA y POP mensuales | Bien: el SAC en filas aparte no infla nada |
| **Variación entre quincenas** | POP | Bien, con el arreglo: 3 y 4 legajos |
| **Importador y Novedades vs Liquidación** | POP, SIASA y Merz | Bien. Hay diferencias reales entre lo pedido y lo liquidado |
| **Acumuladores Ganancias** | POP 03 a 06 y Epiroc 04 a 06 | Igual al crudo |
| **Acreditaciones** | POP, con el listado rearmado | Bien, con el arreglo del anticipo de SAC. Falta el listado real |
| **Aportes con tope (Paquete de Axton)** | POP | Con el arreglo salen los 47 marcados de más. Quedan 208 por un solo concepto: ver pregunta 1 |
| **Reporte Oxbow** | Copetro | Rojo correcto: un descuento cargado como retención |
| **Asiento Piano y Contabilidad Desglosada** | Piano y COTY, con el reporte rearmado | La cuenta de la app está bien. Falta el reporte real |

**Probá en pantalla:** Control de Netos de junio con el tope del mes cargado. El Paso 2 tiene que sugerir ese tope y no la suma con el del SAC, y la ficha
muestra los dos topes al pie.

**Faltan:** el listado de acreditación de Axton de junio; el Totales de Concepto con detalle por legajo; el Rendimiento de Marval; la escala de junio
de Sportline sin contraseña; el Excel de conceptos con cuentas de FINADIET; el Tabulado con la columna Ingreso de Epiroc, SIASA, Merz y Geopagos.

**Preguntas de criterio, sin apuro:**

1. POP, 502032: el recibo le descuenta obra social y la app no lo tiene en su lista. ¿Se carga en el cliente, como el 503818 (D-181)?
2. Sportline: ¿están bien asignados los 18 conceptos nuevos de junio? Sin asignarlos, todo el mes sale en rojo.
3. Un haber «SAC sobre vacaciones», ¿lleva el tope del SAC o el del mes? Hoy, el del SAC.
4. Acumuladores: ¿el 1109 entra en la doceava y el 1108 no, a propósito? ¿El TOTAL de la hoja DATOS incluye el SAC?
5. Copetro: ¿el portal aceptó el CSV de junio con las fechas como número y 21 columnas? Si lo aceptó, no deberían ser error.
6. Piano: el SAC pagado va a la cuenta «Bono» y la reversión a «SAC». ¿Es así?

## 10 septdecies · Todo 2026 con archivos reales (D-190) — 2026-12-25

Los controles que no salen del paquete, corridos mes por mes con lo que hay en SharePoint. Los resultados con números quedaron fuera del repo.

- **Marval:** Brutos, GS Pers y NR (Generar Reporte), bien en diez meses. Junio no vale: el Tabulado se exportó con los importes corridos respecto de los
  títulos, y **la app no lo detecta**. Septiembre no tiene Tabulado. El Neteo frena en febrero (centros), junio y julio (filas escritas a mano).
- **Sportline:** Control de Netos, los doce meses. Falta la escala sin contraseña y confirmar cómo se asignan los conceptos nuevos.
- **Copetro:** Reporte Oxbow, enero a noviembre. Falta el CSV de diciembre.
- **OPmobility:** Variaciones de septiembre a noviembre. Los Tabulados de Meta4 no traen los conceptos de jornales y mensuales de Axton: hay que elegirlos en el Paso 2.

**Probá en pantalla:** en el Neteo, un libro con algo escrito debajo de la tabla tiene que frenar y decir la fila.

## 10 quaterdecies · Paquete de Axton (D-178) — nuevo al 2026-12-24

**Qué es.** Los controles del paquete, con los reportes que se bajan a mano de Axton. Menú ⋯ del cliente, «Paquete de Axton»; en Piano, el enlace
de arriba en «Paquete Meta4».

| Probá | Está bien si | Está mal si |
| --- | --- | --- |
| Soltar la carpeta con los reportes de POP 11/2026 | Tarda unos quince segundos, dice cuál va leyendo, y en «Ver qué se leyó» el neto de cada mes es el de Axton | Un mes no aparece, o el neto no coincide |
| Escribir el tope de aportes del mes y tocar «Guardar» | Aportes con tope pasa a «Corren» y el tope queda cargado la próxima vez | Lo pide de nuevo |
| Correr | Nueve controles; los números de la spec, §5 | Otro número con los mismos archivos |
| Leer los controles que no corren | Dice qué reporte de Axton falta y de qué mes | Habla de Meta4 o de una tabla |
| Soltar un mes sin la columna F.R.P. | Corre y avisa que tomó el último día del mes | No avisa |
| Un mes con un empleado que cobra en dos cuentas, con su listado de acreditación (D-197) | Sale amarillo, con el legajo y «confirmá en la ficha de Axton» | Sale verde, o lo marca en rojo como cuenta ajena |
| Diciembre con sólo el aguinaldo liquidado (D-197) | Aportes con tope corre | Dice que no hay base |
| Un mes con un Tabulado sin las contribuciones ni el banco (D-201) | Contribuciones y Datos bancarios salen amarillos, con un aviso cada uno | Salen rojos con toda la nómina, o verdes |
| Un «Control de acreditación» en grilla (columnas NetoAcreditar y CBanCBU) en el Paquete de Axton | Entra como Listado de Acreditación, con su mes, y Acreditación corre | Dice que no reconoce el archivo |
| Un «Detalle Acreditación» con el listado en dólares arriba del de pesos, en la misma hoja | Acreditación lee los dos, y lo pagado en dólares sale para revisar | Dice que no pudo leer el archivo |
| Un mes con el Tabulado sin CBU y el Listado de Acreditación de ese mes y del anterior (D-224) | Datos bancarios corre, y nombra a quien cobra en una cuenta nueva | Dice que falta el CBU, o marca a toda la nómina |
| El mismo mes, sin el Reporte de Legajos, con el tope cargado (D-224) | Aportes con tope corre y avisa que no sabe quién entró o salió | Pide el Reporte de Legajos |
| La Consulta de novedades del mes, junto con el Tabulado y el Totales de Concepto (D-225) | Corre Novedades cargadas contra liquidadas, y las que marca son las que faltan en el recibo o salieron con otra cantidad | Marca una que está bien, o marca a todos por el mismo concepto |
| El Reporte de Conceptos bajado después de liquidar (D-225) | Corre Valores forzados y permanentes; el sueldo fijo de cada uno coincide con el del recibo | Marca a quien no le cambió nada |
| El Asiento de Sueldos con el legajo, el número de concepto y el grupo (D-225) | Contabilidad desglosada corre, el debe y el haber dan igual, y la cuenta de sueldos a pagar que nombra es la del cliente | Nombra otra cuenta, o marca a toda la nómina |
| El Asiento de Sueldos bajado sólo por cuenta (D-225) | Dice que lo bajes con el detalle por concepto | Dice que no reconoce el archivo |
| En el Importador de novedades, un empleado con `1$500` y `1$300` del mismo concepto en dos columnas (D-198) | No va en el archivo y sale «para cargar en dos renglones» | Escribe `2$800` |

**Ganancias: lo liquidado contra lo tomado (D-186), nuevo al 2026-12-25.** Hace falta bajar el Reporte de conceptos ganancias del cliente.

| Probá | Está bien si | Está mal si |
| --- | --- | --- |
| POP 11/2026 con su propio Reporte de conceptos | 305 legajos; ya no salen los 33 de la suspensión y quedan pocos para mirar | Siguen los 33 |
| Uno de los marcados, contra Axton | El importe tomado es el del acumulador del mes | Es otro |
| Soltar el Reporte de Acumuladores de otro mes | No corre, o avisa que no pudo confirmar el mes | Sale en verde sin decir nada |

**Lo mismo en el Paquete Meta4 (D-187), nuevo al 2026-12-25.** Con la carpeta que ya deja el portero, sin pedir nada más.

| Probá | Está bien si | Está mal si |
| --- | --- | --- |
| Piano, GSMA o Bonafide 11/2026 | Corre, sin legajos marcados, y las notas dan los totales de los dos lados | Pide un archivo o marca a todos |
| PGI 12/2025 | Marca cinco bajas de diciembre por el aporte sobre el SAC (para Guille, error de liquidación), y lista el 3316 para revisar | Marca a los que siguen |
| Uno de esos cinco, contra Meta4 | El aporte sobre el SAC está descontado y no figura en el acumulado de Ganancias | Figura tomado en otro pago |

**Ganancias recalculado, contra los meses anteriores, y SIRADIG (D-188), nuevo al 2026-12-25.** Con los F.572 reales de Florida 10 y 11/2026 y de Bonafide 10/2026 ya se corrió (D-213).

| Probá | Está bien si | Está mal si |
| --- | --- | --- |
| El Control de Ganancias de Piano 11/2026 solo, sin el ZIP | El impuesto recalculado mira 22 legajos, sin diferencias, en amarillo porque faltan el F.572 y los meses anteriores | Marca alguno, o sale en verde |
| Sumarle los de 09 y 10/2026 | Marca 16 por lo retenido antes. Bajando de nuevo octubre ya cerrado, no tendría que marcar | Siguen con octubre cerrado |
| Piano 11 y 12/2026, con el Tabulado y el Totales de los dos meses (D-227) | Lo retenido en noviembre no marca a nadie. Se nombran los legajos forzados en diciembre con otro importe que el calculado | Marca a casi todos por lo retenido antes |
| Florida mensual 11/2026: el Control de Ganancias, la Consulta Formulario 572 y el ZIP de ese mes | SIRADIG en verde con 15 empleados; el impuesto compara 6 contra su F.572, sin diferencias | Marca a alguno |
| Lo mismo con el ZIP de octubre | SIRADIG señala a 4 y el impuesto deja a 2 sin comparar, y piden bajar de nuevo el ZIP | Marca diferencias de deducciones |
| Lo mismo con el ZIP del F.572 | Los que marca tienen en ARCA otra deducción que en Axton | El importe declarado no es el del formulario |
| Contra los meses anteriores, Piano 11/2026 | 14 de 22 marcados, con la causa posible, en amarillo | Una causa que no es, o sale en rojo |
| SIRADIG con la Consulta Formulario 572 y el ZIP | Sólo marca lo que en Axton está distinto de ARCA | Marca a todos |

**Los mismos dos en el Paquete Meta4 (D-189), nuevo al 2026-12-25.** Con la carpeta que ya deja el portero. El ZIP del F.572 se suelta ahí mismo.

| Probá | Está bien si | Está mal si |
| --- | --- | --- |
| El impuesto recalculado, Piano 11/2026 sin el ZIP | 22 legajos, sin diferencias, en amarillo porque falta el F.572 | Marca alguno, o sale en verde |
| Lo mismo con GSMA y pidiendo 07/2026 | Marca a los 11: usó siete meses de la tabla del primer semestre | Sale sin diferencias |
| Con el ZIP del F.572 del cliente | Los que marca tienen en ARCA otra deducción que en Meta4 | El importe declarado no es el del formulario |
| Contra los meses anteriores, Piano 11/2026 | 16 de 22 marcados, con la causa posible, en amarillo | Una causa que no es, o sale en rojo |

**Lo que espera una decisión.** Spec `importador-paquete-axton.md` §7.

### Todo 2026 con los clientes de Axton (D-197, D-198, D-201, D-203 y D-205) — 2026-12-25

Corridos 113 meses de 15 empresas con lo que el equipo guardó en SharePoint. Los resultados con números quedaron fuera del repo.

**Espera tu criterio:**

- Si las sumas exentas de los acuerdos llevan obra social (Plastic Pilar, Plastic Florida y Credencial). Lo valida un profesional.
- Si «Aportes con tope» reduce el tope a los días trabajados, como hace Axton.
- Si «Variación de netos» deja afuera el ajuste anual de Ganancias (609999).
- Si una paga depositada en dos cuentas alcanza con el aviso amarillo.
- Si Red Bull lleva un tope de obra social para el sueldo y otro para el aguinaldo.
- Si Axton suma dos renglones del mismo legajo y concepto en un importador.

**Probá en pantalla:** Acreditación bancaria, con un legajo que cobró su neto en dos depósitos del mismo mes: tiene que salir como cuenta partida, no como dos
importes mal.

## 11 · Lo que NO deja nada para probar (para que no lo busques)

Varios de los PRs recientes son documentación o andamiaje interno. **Ninguno cambia lo que ves en la
app**, así que no hay nada que abrir:

- **Los datos de prueba pasaron a ser jugadores de Banfield** — cambia sólo lo que dicen los tests y
  los dos ejemplos de nombre de la app. Si ves "SANGUINETTI JAVIER" en un placeholder, es esto.
- **El gate de mockup antes de construir un control** — regla de proceso para las próximas veces.
- **La vista estándar de resultados** — las ocho tandas ya están integradas a `main` (§6 bis). No
  queda ninguna sin código: lo único pendiente es que la mires pantalla por pantalla. Que se hicieron
  en ocho tandas y en qué orden ya no hace falta saberlo para probarlas.
- **El runbook del orquestador y los prompts por tanda** — cómo se van a repartir los ocho chats.
- **Los agentes nuevos** (documentalista, inspector-archivo) y el chequeo de datos sensibles antes de
  commitear — herramientas de trabajo, no app.
- **Asiento de FINADIET** — postergado por decisión tuya (D-062). Sigue construido y disponible. Al
  retomar, la primera pregunta es cuál es el archivo de entrada real: el de cierre que hay en
  SharePoint no tiene el layout que pide el parser.
- **Tasa de Provisiones** — todavía **no está implementado**. Su eval manual (que marque exactamente
  los dos legajos del análisis previo y ninguno más) es parte de su condición de salida, no una deuda.

---

## Antes de empezar: cómo levantar la app

En tu máquina es directo, se sirve estática y las librerías vienen por CDN. **En una sesión remota
de Claude no**: la red bloquea `unpkg.com` y `cdn.sheetjs.com`, y por eso hay cosas —las descargas de
Excel, sobre todo— que sólo se pueden probar del lado tuyo. Si alguna vez ves la app arrancar en
blanco en un entorno raro, es eso y no un bug.

## Cómo registrar lo que probaste

Cada ítem que cierres, decilo con el resultado, no sólo con un "OK": qué archivo usaste, qué
período, y el número que te dio. Con eso el ítem sale de esta lista y, si el número no era el
esperado, queda el rastro de contra qué se comparó. La skill `pruebas-pendientes` regenera este
documento y mueve lo cerrado.

## Tres decisiones tuyas que arrastramos y no son pruebas

1. **Las fechas inventadas** (en GS Pers, NR y Categorías x Empleados): qué mostrar cuando un número
   no es una fecha creíble — vacío, el número crudo, o un aviso en la fila. El rango correcto ya está
   programado y probado; falta sólo tu criterio.
2. **Dónde viven los códigos de concepto por defecto de Tasa de Provisiones**: en el módulo (como
   hace hoy Rendimiento vs Asiento) o vacíos y cargados por cliente vía el seed. La segunda es más
   consistente con tu instrucción de privacidad pero obliga al analista a cargarlos la primera vez.
3. **Los títulos de página salen en celeste** y los screenshots del rediseño los muestran en ink. Es
   igual en los tres temas, así que no es una deriva de tema; cambiarlo mueve todas las pantallas.
