# CHANGELOG — Controles Nómina

> Formato: [Conventional Commits](https://www.conventionalcommits.org/). Mensajes en español.
> Cada entrada: versión · fecha · tipo · descripción.

---

## [Unreleased] — MVP en desarrollo

### fix(ganancias): la fecha del ZIP del F.572 se leía mal los días 29, 30 y 31 — 2026-12-31

Un ZIP bajado el 20/11 y leído un 31 figuraba como bajado el 20/12, y la app no avisaba que era anterior a la importación. La fecha ahora sale del ZIP.

### feat(paquete-meta4): la planilla estándar sirve para clientes sólo de Axton y avisa lo que se escapaba — 2026-12-31

Sale de probarla con una muestra de 24 clientes (D-247).

- **Clientes sólo de Axton:** cada novedad se comprueba contra la planilla del cliente. Todavía no contra lo cargado en Axton, y se avisa.
- **Avisos nuevos:** una novedad que cita la celda de otro legajo, un número sin persona, la misma novedad dos veces, un legajo con dos nombres y una columna con #REF!.
- **Menos avisos de más:** a una fila sin concepto le corresponde uno solo, y el código del concepto en el título no cuenta como dato.
- **Porcentajes:** 22,5 % ya no pasa por 22 %.

### fix(ganancias): quien ya tiene la baja cargada no sale como «sin baja» — 2026-12-30

- **«Ganancias: contra los meses anteriores» toma la baja de la ficha** (D-246). Antes miraba sólo la que quedó en la última liquidación, y si se
  había cargado después avisaba que faltaba. Quien no tiene baja se sigue nombrando.

### feat(parametros): dónde impacta cada parámetro y a qué legajos — 2026-12-30

En «Parámetros con vigencia» (D-245). Hay que volver a ejecutar la corrida para verlo.

- **Cada parámetro dice qué concepto lo usa, para qué y a quién afecta,** con los legajos y sus nombres al abrirlo.
- **Si le faltó valor y nadie lo usó, va en «Avisos» y no cuenta.**
- **Cada parámetro tiene su casilla y su respuesta.** Ya no sale la fila «Todos», que sumaba un caso de más.

### feat(paquete-meta4): la planilla estándar controla los datos escritos como texto y varios archivos — 2026-12-30

- **Datos escritos como texto:** «1$500», «SI» o «agregar 1 día» que la planilla estándar no pasó ahora se marcan (D-243). Antes no se veían.
  Si el dato salió de una frase, pide que una persona lo confirme.
- **Varias planillas del cliente:** la columna «Archivo de origen» dice de cuál sale cada dato. Avisa si falta completarla o si no se subió una.
- **Versiones:** la que otra reemplaza se declara con su motivo y ya no da faltantes falsos. Sale en un aviso para confirmarlo.
- **Una estándar armada antes** se lee igual.

### feat(ganancias): los casos van por empleado, con lo que causó la diferencia — 2026-12-30

En «Ganancias: contra los meses anteriores», con el paquete de Meta4 y el de Axton. No cambia a quién marca (D-244).

- **Un legajo es un caso,** con todos sus renglones adentro, y se responde una sola vez. Antes cada renglón era un caso.
- **«Agrupar por»:** Empleado o Problema. Por problema se puede elegir y responder el grupo entero.
- **El legajo abierto muestra de dónde sale el cambio:** los renglones que no se movieron, cada liquidación de los dos meses y los conceptos del
  bruto que cambiaron. Hay que volver a ejecutar la corrida para verlo; si falta, la pantalla lo dice.
- **Planilla completa, en todos los controles del paquete:** «Por legajo» es una vista más y muestra los legajos. Reemplaza al segundo selector
  («La categoría / Legajo por legajo»), que no cambiaba lo que se veía.

### fix(ui): «En otros controles» dice de quién es y junta los renglones — 2026-12-30

Ningún control cambia lo que marca (D-238).

- **El legajo va en el título** de lo que se abre, y la pantalla baja sola hasta ahí.
- **Varios renglones del mismo legajo van en una sola tabla:** uno por concepto, con la diferencia, y la causa una sola vez si es la misma. Antes
  era una tabla por renglón. «Ir al control» muestra la lista, sin abrir todos los renglones.
- **Con un solo caso, la barra «Elegir…»** ya no queda pegada arriba tapando la cuenta.

### feat(saldo-vacaciones): la 3553_Vacaciones de COTY lleva el 898850 de quien gozó días — 2026-12-30

- **Sólo para quien gozó días en el mes:** la provisión de los días que le quedan (D-242). Antes salía en 0 para todos. El saldo y la provisión no cambian.
- **Avisa** si los días gozados no coinciden entre los dos archivos, y **no genera** si hubo días gozados y Liquidaciones no trae el 2250.

### feat(paquete-meta4): los cambios de puesto, categoría y convenio se controlan — 2026-12-30

- **Planilla de novedades contra lo cargado:** cada cambio que pidió el cliente en la planilla estándar se compara contra la ficha de Meta4 (D-241).
  Marca el que falta cargar, el que se cargó con otro nombre y el que nadie pidió. Antes salían en un aviso para mirar a mano.
- **Dotación:** dice quién cambió contra el mes anterior, de qué a qué y desde cuándo. Se informa, no se marca. También en Axton, con el Tabulado de los dos meses.
- **Con un paquete bajado antes del 29/12** los cambios quedan sin comparar y la app pide uno nuevo.

### fix(saldo-vacaciones): un legajo con error ya no frena a los demás — 2026-12-30

- **El reporte sale igual** cuando un legajo no se puede leer: repetido, con otro Ingreso o Egreso, o con una fecha ilegible (D-240). Su fila va sin
  el dato que no se pudo leer y con el motivo en Observaciones.
- **El error se ve:** el control queda en amarillo y dice cuántos legajos hay que completar a mano.
- **Una corrida que no pudo controlar nada** ya no muestra la tilde verde ni «Corrida completa». La tarjeta dice por qué.
- **Sigue sin generar** si el archivo está mal entero: no cierra con su TOTAL GENERAL, falta el período o una columna, o trae un número ilegible.

### feat(ui): el filtro por sistema, cliente o general vuelve al Paso 1 — 2026-12-30

- **«Ver: Todos, General, Axton, Coty»,** con cuántos controles tiene cada uno. Se había quitado al rediseñar la pantalla (#291). Sale sólo si el
  cliente tiene controles de más de un origen.
- **Con un origen elegido, «Todos»** marca los que se ven y no toca los ya marcados.

### fix(ui): los botones de elegir recuperan su estilo — 2026-12-30

- **«Todos», «Ninguno», los años, el filtro de clientes y las columnas sugeridas** salían como botones del navegador desde la pantalla única de
  resultados (#378), que borró la regla que compartían siete pantallas. Un test frena que vuelva a pasar.

### fix(saldo-vacaciones): un empleado que gozó días ya no frena el reporte de COTY — 2026-12-30

- **El detalle de cada goce** que Axton agrega debajo del legajo ya no se toma como un legajo repetido (D-239). Sale una fila por persona.
- **El saldo es el de Axton,** sin descontar los días gozados.
- **Avisa** si los días gozados no coinciden con el detalle del mes.
- **Un legajo repetido de verdad** sigue frenando.

### feat(ui): buscar un control por nombre y ver el legajo en los otros controles — 2026-12-30

Ningún control cambia lo que marca (D-238).

- **«Buscar un control»** arriba de la lista de resultados. Busca también entre los que dieron bien, y por tema: «IG» trae los de Ganancias.
- **«En otros controles»,** al pie de un caso abierto: qué dio ese legajo en el resto de la corrida, por tema. Se toca uno y su cuenta se abre ahí
  mismo. «Ir al control» lleva con el legajo puesto, y arriba queda el botón para volver al caso.
- **SIRADIG guarda lo que declaró cada empleado,** renglón por renglón, también si coincide. Antes decía sólo «Coincide». Las corridas anteriores hay
  que volver a ejecutarlas para verlo.

### feat(ee-x-categ): las bajas del mes también se cruzan — 2026-12-30

- **Los totales son los empleados liquidados,** con las bajas adentro. Antes el control las dejaba afuera de los dos lados y el total no coincidía con
  la cantidad de personas del mes (D-237).
- **A las bajas se les compara todo:** que estén en los dos archivos, el puesto, el centro de costo y el departamento.
- **El titular dice cuántas son.** Una baja del reporte que no está en el Tabulado sale como caso, con su fecha.

### feat(paquete-meta4): la planilla estándar de novedades — 2026-12-30

Con la planilla del cliente sola, nada cambia. Con la estándar, el control mira también lo que el formato del cliente no leía (D-236).

- **Se sube junto con la del cliente,** en el mismo lugar, y se reconoce sola. Sirve para cualquier cliente, tenga o no un formato cargado.
- **Sueldos nuevos y retroactivos** se comparan contra Meta4. En Piano 11/2026 el control pasa de 15 a 62 novedades.
- **La app comprueba la estándar contra la del cliente:** dice cuántos datos son los de la celda que citan, y marca con su celda lo que no coincide, lo
  que falta y las columnas que nadie explicó.
- **Los cambios de puesto** salen como aviso, porque la app no los compara.

### feat(ui): los resultados son una sola pantalla — 2026-12-30

Ningún control cambia lo que marca ni la cantidad de casos (D-235).

- **Sin las solapas «Controles», «Resumen» y «Detalle».** Arriba, si se puede liberar y cuánto falta. Abajo, la lista, por control o por legajo. El
  detalle de cada control está adentro del control.
- **La franja azul tiene un cuadro por control,** en el orden de la lista, con lo que falta resolver en cada uno. Se toca y abre ese control.
- **«Lo corrijo» queda en amarillo** en la franja, en la lista y al lado del cliente, con «Falta corregir 1 caso», hasta que se corrige y se vuelve a
  ejecutar. Antes quedaba en verde y decía que todo estaba resuelto.
- **Los avisos que se pueden aceptar** van debajo de la tabla del control, plegados. El legajo se resuelve en la tabla.
- **«Volver a marcar» un aviso aceptado** deja la pantalla en ese control.
- **El texto para Teams** se copia desde «Exportar», y las líneas que separan un legajo de otro se ven más.
- **Ya no están** la escala contra el umbral, las tarjetas con el mini gráfico de cada control ni la barrita de cuántos dieron bien en cada filtro. Los
  gráficos de un control siguen en su «Planilla completa», plegados.

### feat(ui): los controles sin nada para comparar en el mes van en su propio grupo — 2026-12-30

Ningún control cambia lo que marca. Baja la cuenta de casos: Piano 11/2026 pasa de 81 casos en 14 controles a 77 en 10 (D-234).

- **Grupo «Sin movimientos en el mes»** en «Controles», «Resumen» y «Detalle»: por ejemplo, el control de SAC en un mes en que nadie lo cobró. Antes
  salía en «Para resolver», con un caso para responder.
- **También se dice así** en la corrida en vivo, el estado mensual, el resumen para pegar y el Excel de la corrida.
- **Sigue en «Para resolver»** si al paquete le faltó una tabla o quedó algo sin leer, y si nadie cobró SAC en junio o diciembre.
- **Las corridas anteriores** quedan como estaban: hay que volver a ejecutarlas.

### feat(ui): menos texto en todas las pantallas, y cada aviso dice cuál es — 2026-12-30

Ningún control cambia lo que marca ni la cantidad de casos (D-233).

- **Los avisos se nombran:** antes decía «1 aviso»; ahora «3 hojas de la planilla sin leer», con una tabla de cada hoja y sus filas, qué hacer y los
  botones «Está bien» y «Lo corrijo». Es igual en «Controles» y en «Detalle».
- **Cada control, en una línea:** cuántos legajos dieron bien o cuántos hay para mirar, y sus avisos. Qué compara, la guía y cómo se calculó van en el «?».
- **«Detalle»:** el nombre entra entero en el celular. Los legajos que dieron bien quedan plegados, y ya no hay una solapa «Resumen» adentro de cada
  control del paquete, salvo en Dotación, que tiene la cuenta de altas y bajas.
- **«Resumen»:** las tarjetas ya no repiten el nombre del control ni explican el color. El recorrido de cada novedad son tres números.
- **Elegir controles:** el nombre de cada uno, con la explicación y la guía en el «?». Si la búsqueda lo encontró por la explicación, se muestra.
- **Estado mensual e Inicio:** referencias más cortas; un borrador con muchos controles dice cuántos son.
- **Barras de filtros:** ya no sale la frase que explicaba por qué el filtro venía puesto; queda «Viendo 3 de 21 legajos» y «Quitar filtros».
- **Las corridas anteriores** muestran los nombres de las hojas en el texto. La tabla sale al volver a ejecutarlas.

### feat(ui): Variación de netos dice cuánto más o menos cobró y por qué, sin abrir la cuenta — 2026-12-29

Ningún legajo cambia de marcado a no marcado, ni al revés (D-230, D-231 y D-232).

- **El resumen:** cada caso dice cuánto más o menos cobró y qué conceptos cambiaron, con su importe en más o en menos, de lo que más pesa a lo
  que menos. Está al lado de «Está bien» y «Lo corrijo».
- **Lo que sube va en celeste y lo que baja en ocre,** en el resumen, en la Diferencia de la cuenta y en la variación del neto.
- **Los aportes no se nombran en el resumen,** porque siguen al sueldo. Aparecen sólo si cambiaron por su cuenta.
- **La cuenta** va en Fijos o habituales, Variables, Retroactivos y Anticipos, con el porcentaje en cada renglón y en cada subtotal. Los aportes van
  en un solo renglón por parte. Antes decía «lo que se compara» y «lo que no».
- **Las columnas de «Controles»** muestran el neto entero de los dos meses. Antes mostraban la parte que compara el control.
- **Menos texto:** qué compara cada control está en el «?» al lado de su nombre, que se abre al pasar el mouse. La frase que repetía los números de las
  pestañas ya no sale.
- **Quién es cada legajo:** el nombre y, debajo, convenio, categoría, cargo y antigüedad, en todos los controles del paquete y en el buscador. Meta4 los trae en
  los paquetes que se bajen desde hoy; con uno anterior sale la antigüedad y la pantalla dice qué hacer. En Axton, lo que traiga el Tabulado.
- **El ancho:** «Controles» usa toda la pantalla y, si entra, la cuenta va en dos columnas.
- **Las corridas anteriores** muestran el resumen, sin el nombre ni los datos. Los legajos que dieron bien, sólo si se vuelven a ejecutar.

### feat(ui): los paquetes, con lo cargado al costado, los parámetros a la vista y una barra mientras corren — 2026-12-29

Paquete Meta4 y Paquete de Axton (D-229). Ningún control cambia lo que marca.

- **«Archivos cargados», a la derecha:** el paquete, los archivos, el período y las empresas. En el medio queda lo que falta y qué va a correr. En
  el celular va arriba.
- **Parámetros del cliente:** todos a la vista y por categoría, cada uno con su casilla y un «?» con la explicación. Se guardan al tocarlos. El
  valor y el motivo se cargan en un recuadro que se abre encima, sin mover las casillas.
- **Menos texto:** de cada control se ve el nombre y, si corresponde, qué falta. La explicación sale al pasar el mouse por el «?». Los nombres de
  los parámetros y los avisos se reescribieron, y el botón dice «Ejecutar», como en el resto de la app.
- **Mientras corre:** una barra con cuántos van y cada control con su resultado apenas termina. Se puede abrir uno sin esperar a los demás.
- **Contribuciones, sin convenio:** si en todo el paquete no hay un aporte sindical liquidado, dice que esa parte no aplica. Antes reclamaba
  las tablas de convenio. Si hay alguno y faltan las tablas, lo sigue diciendo.
- **SIRADIG:** ya no reclama la importación anterior, que nunca vino en un paquete. Se puede sumar el ZIP del F.572 del mes anterior, y
  entonces dice qué cambió cada empleado. Sale como aviso y no cuenta como diferencia.

### feat(ui): «Controles» va en el orden del mes, y cada filtro dice cuántos dieron bien — 2026-12-29

Ningún resultado ni importe cambia (D-228).

- **El orden:** en «Para resolver», y en los demás grupos, primero van los de pre nómina, después los de nómina y al final los de post nómina. Es una
  sola lista, sin subtítulos. Antes iban primero todos los rojos. «Siguiente» respeta el mismo orden.
- **Los filtros:** debajo de Todos, Pre nómina, Nómina y Post nómina hay una barrita con cuántos de esos controles dieron bien.
- **Un control que no tenía a nadie para mirar** y dejó un aviso general ya no dice «0 legajos bien».

### fix(ui): el aviso de paquete incompleto dice cómo bajar la carpeta entera — 2026-12-29

SharePoint muestra los primeros 30 archivos de una carpeta y carga el resto al bajar por la lista: si se eligen todos antes, se descargan 30.
Le pasó a Guille con un paquete de 35. La app avisaba qué tablas faltaban, pero mandaba a copiar la carpeta de
nuevo, y así volvía a salir igual.

- El aviso dice que en SharePoint hay que tocar «Descargar» sin elegir ningún archivo. Lo mismo dicen dos preguntas de la ayuda.
- Ningún control cambia de resultado.

### fix(axton): la retención de Ganancias cargada a mano (609996) cuenta como Ganancias — 2026-12-29

La app sólo tomaba como Ganancias el 609995. Cuando el equipo fuerza el impuesto con el 609996, dos controles marcaban de más (D-227).

- **Variación de netos:** el 609996 es Ganancias. En Piano 12/2026 baja de 8 a 3 legajos marcados.
- **Ganancias, el impuesto recalculado:** lo que se retuvo en un mes forzado es lo del recibo, y no lo que calculó Axton. En el mes que se
  controla dice cuánto se cargó a mano y cuánto había calculado Axton, si no es lo mismo.
- Si no se sabe a qué Control de Ganancias corresponde lo forzado, no se cuenta y lo avisa con el legajo.
- **Cuando no hay nada forzado, los resultados no cambian.** Las corridas anteriores hay que volver a ejecutarlas.

### fix(ui): los totales incompletos y las variaciones lo dicen en el rótulo, en todos los controles — 2026-12-29

Sólo cambian rótulos: ningún importe ni legajo marcado (D-226).

- **Variación Sueldos y Variación Conceptos:** «Variación» y «Variación %» dicen contra qué período, en la pantalla, el Excel, el CSV, lo que
  se copia y el PDF.
- **Variación entre quincenas (POP):** lo mismo, sólo en la pantalla. Lo que se descarga tiene un formato fijo y sale igual que antes.
- **Ganancias, contra los meses anteriores:** «Variación contra el último mes con dato», que no es el mismo para todos los renglones.
- **Control de Netos:** «Neto movido contra Junio 2026», en la pantalla y en lo que se descarga. El mes sale del Tabulado anterior; si no lo
  dice, queda «el mes anterior».
- **Cargas de familia:** el total de lo que corresponde dice si no se pudo leer algún archivo del F.572.
- **Planilla de novedades y Ausencias de la planilla:** la cantidad dice qué planilla no se pudo leer.
- **Los títulos largos van en dos renglones,** y en el celular la suma de arriba ya no se sale de la pantalla.

### fix(ui): el total acreditado dice qué archivo le falta, y la variación del neto contra qué mes es — 2026-12-29

Sólo cambian rótulos: ningún importe ni legajo marcado (D-226).

- **Acreditación bancaria:** si un archivo del banco no se pudo leer, la tarjeta deja de decir «Total acreditado» y dice «Total sin el
  archivo …», con su nombre. Con más de uno, cuántos. Lo mismo el total acreditado de «Controles».
- **Variación de netos:** «Variación» pasa a «Variación contra Noviembre 2026» en «Controles», en el Detalle, en el CSV, en lo que se
  copia y en el Excel de la corrida automática.
- **Las corridas anteriores** muestran el mes en la variación. El total acreditado, sólo si se vuelven a ejecutar.

### feat(axton): tres controles más, con las novedades, los conceptos fijos y el asiento — 2026-12-28

La app lee tres reportes de Axton que antes no reconocía (D-225).

- **Novedades cargadas contra liquidadas,** con la Consulta de novedades: marca la que se cargó y no salió en ningún recibo, y la que salió
  con otra cantidad u otro importe. Si Axton la tiene como no procesada, lo dice.
- **Valores forzados y permanentes,** con el Reporte de Conceptos: compara lo que está fijo en cada legajo contra lo que se le liquidó.
- **Contabilidad desglosada,** con el Asiento de Sueldos que trae el detalle por concepto: que el debe y el haber den igual, y que lo que
  quedó a pagar a cada uno sea su neto. Cuando no lo es, dice qué concepto falta o sobra en el asiento.
- **Un concepto que no coincide en nadie** sale una sola vez, como aviso: el sistema lo calcula con otros datos.
- **Si se sube el asiento sin el detalle por concepto,** la app lo reconoce y dice cómo bajarlo.
- **En «Controles»,** un nombre largo baja debajo del nombre y no del número. Si un legajo tiene más de un renglón, se aclara.

### feat(axton): Datos bancarios y Aportes con tope corren con menos archivos — 2026-12-28

Salió de correr el paquete de Geopagos 12/2026, que decía «21 no se pueden» sin separar por qué (D-224).

- **Datos bancarios** toma las cuentas del Listado de Acreditación cuando el Tabulado no trae el CBU. Si está el listado del mes
  anterior, dice quién cobra en una cuenta nueva. También marca al que tiene neto a cobrar y no está en el listado.
- **Aportes con tope** corre sin el Reporte de Legajos. Como no sabe quién entró o salió, le pone a todos el tope del SAC del semestre
  entero, y lo dice.
- **Vacaciones** explica por qué no puede: el Tabulado trae sólo importes, o el concepto 2250 de ese cliente es otra cosa.
- **En la pantalla,** lo que falta se separa en dos: «No alcanza con lo que subiste» dice qué archivo sumar; «Todavía no corren con
  Axton» no depende de lo que se suba.
- **En «Controles»,** el cuadradito de cada fila queda en línea con «Elegir todos», en la computadora y en el celular.

### feat(ui): la cuenta de los que dieron bien, legajo por legajo — 2026-12-28

Ningún legajo marcado ni importe cambia, ni la planilla ni el CSV (D-223).

- **En «Dieron bien»** cada legajo dice qué se le miró, y al tocarlo se abre su cuenta: en Concepto que falta, sus conceptos de todos los
  meses con los dos importes; en Contribuciones, cada porcentaje y fijo con el del mes anterior; en Ganancias, cada renglón con lo
  liquidado y lo tomado, o la cuenta del impuesto paso por paso.
- **Dónde:** Contribuciones, Concepto que falta, Acumuladores negativos, Sobregiros, Vencimientos, Dotación, Parámetros con vigencia y los tres de
  Ganancias. En los demás controles del paquete ya se veía.
- **El que no se pudo comparar,** o sólo tiene un aviso, ya no se cuenta como que dio bien.
- **Las corridas anteriores** hay que volver a ejecutarlas: la pantalla lo dice.

### feat(ui): los resultados se abren en «Controles», una línea por control — 2026-12-28

Ningún legajo marcado ni importe cambia (D-222).

- **Lo primero que se ve:** cuántos casos faltan resolver y una línea por control. Arriba los que tienen casos, abajo los que dieron
  bien, con lo que se comparó. Se separan en pre nómina, nómina y post nómina.
- **Adentro de un control:** qué compara, cuántos miró, los dos totales si es en pesos, y una fila por caso con lo que debería, lo que
  está y la diferencia. Al tocar el legajo se abre su cuenta. Los que dieron bien están en su pestaña.
- **Varios de una vez:** se filtra por concepto, por qué pasó o del legajo tal al tal, se eligen todos o algunos (con Mayúsculas, un
  tramo) y se responden juntos «Está bien» o «Lo corrijo». Se puede deshacer.
- **Al final,** «Lo que vas a corregir» junta los casos de todos los controles, para copiar.
- **«Resumen» y «Detalle» siguen iguales,** en su solapa. La respuesta es la misma en los tres lugares.
- **Netos imposibles** guarda también a los que dieron bien. Las corridas anteriores hay que volver a ejecutarlas para verlos.
- **Acreditación bancaria:** dos pagos de distinto importe del mismo legajo, en el mismo renglón de dos archivos, se responden por
  separado. Antes responder uno respondía los dos.
- **Barra de arriba:** en una notebook o con el zoom agrandado, «Detalles de la corrida» ya no tapa el mes.

### fix(axton): Acreditación lee el listado que trae dos títulos en la misma hoja — 2026-12-28

- **Qué pasaba:** Axton pega en la misma hoja el listado en dólares y, abajo, el de pesos, cada uno con su título y sus encabezados.
  Acreditación bancaria tomaba el segundo título como una persona con un importe ilegible y no leía el archivo.
- **Ahora:** se saltean ese título y esos encabezados, y se leen los dos listados. Un renglón con legajo, CUIL o CBU nunca se
  saltea: si su importe no se puede leer, se sigue diciendo.
- **Sin cambio:** los importes en dólares se comparan contra el neto en pesos, así que salen para revisar.

### feat(ui): los casos iguales juntos, y cada uno elige cómo verlos — 2026-12-28

Todos los controles del paquete de Meta4 y de Axton menos Variación de netos, que ya muestra la liquidación. Ningún legajo marcado ni
importe cambia (D-221).

- **Detalle:** en vez de una planilla con una observación larga por renglón, los legajos con el mismo problema van juntos, con qué
  pasó y qué hacer en dos renglones. Al tocar un legajo se abre su cuenta abajo.
- **Tres vistas:** por categoría, cuadro resumen y todo junto, ésta con búsqueda, filtros y orden.
- **Responder** por categoría o legajo por legajo. Es la misma respuesta de «Revisar de a un caso».
- **Colores** según a cuántos legajos toca cada categoría: rojo si pasa el 5 %.
- **Cada cliente** arranca con la vista que se elija en el modo admin, que viaja en la configuración publicada. **Cada analista** la
  cambia para sí en su navegador.
- **Axton:** el nombre va al lado del legajo. El paquete de Meta4 no lo trae.
- **CSV y Excel:** siguen con todas las columnas.

### fix(ui): en Clientes, los botones ya no tapan el estado del mes — 2026-12-28

Ningún cálculo cambia.

- **Lista de clientes:** el estado del mes se lee entero al lado de «Seguir revisando» y «Subir el paquete». En una ventana angosta los botones van en dos renglones.
- **Título de la pantalla:** la ayuda «?» y la versión de la configuración quedan a la altura del título, también al elegir controles.

### feat(netos): cada legajo con su liquidación de los dos meses, hacia abajo — 2026-12-28

Variación de netos (paquete de Meta4 y de Axton). Ningún legajo marcado ni importe cambia (D-220).

- **Detalle:** la planilla que se corría al costado pasa a ser una lista de legajos. Al abrir uno está su liquidación concepto por
  concepto, este mes y el anterior, con el que movió el neto resaltado; abajo va lo que no se compara (SAC, anticipos, retroactivos).
- **Revisar de a un caso y motivos:** la misma liquidación en vez del párrafo, que queda plegado en «Cómo lo calculó el control».
- **Gráfico:** más alto, y llega hasta donde está casi toda la nómina. El que se va más lejos queda en el borde con su porcentaje.
- **CSV y Excel:** siguen con todas las columnas.
- Una corrida guardada antes se ve en la planilla de siempre y pide volver a ejecutar.

### feat(ui): el Detalle por etapa y con menos texto — 2026-12-28

Ningún cálculo cambia (D-219).

- **Detalle:** un botón por etapa (pre nómina, nómina, post nómina) y los controles por tema. Lo que cerró va plegado.
- **Cada control, un renglón:** los avisos se cuentan y se leen al abrirlo. Las notas van plegadas en «Cómo se calculó».
- **Controles del paquete:** se saca «Chequeos y notas», que repetía lo mismo.

### feat(rendimiento): el bloque FAL también en la Planilla — 2026-12-28

Rendimiento vs Asiento. Ningún cálculo cambia (D-218).

- **Planilla:** bloque FAL antes del COSTO TOTAL, igual que en el Excel. CONTA y CTRL salen sólo en la fila de TOTAL, y con un
  filtro puesto van vacíos, porque son de toda la corrida. El renglón de arriba queda. Un mes sin FAL no lleva el bloque.
- **CSV y copiar tabla:** suman «FAL (Rend)».

### feat(rendimiento): el FAL, una columna más de la hoja "Resumen" del Excel — 2026-12-28

Rendimiento vs Asiento. Ningún cálculo cambia (D-218).

- **Excel:** el FAL va en "Resumen", antes del COSTO TOTAL, y se saca la hoja "FAL". Cada centro lleva su FAL del
  Rendimiento; CONTA y CTRL van sólo en el TOTAL GENERAL, porque la Contabilidad lo trae sin centro de costo.
- **Abajo de la tabla** dice eso, que el COSTO TOTAL no incluye el FAL ni los retiros y, si no se pudo comparar, por qué.

### feat(ui): botones de avanzar sin flecha y dos carteles menos — 2026-12-28

Ningún cálculo cambia (D-216, puntos 13 y 14).

- **Botones:** «Siguiente», «Ver detalle» y los demás de avanzar van sin flecha. «← Volver» la conserva.
- **Carteles:** no sale más uno al marcar una corrida como revisada ni al cambiar «Diferencia a partir de»: el cambio ya se ve. Si no se pudo guardar, el aviso sale igual.

### feat(ui): las fechas de una sola forma y las filas que se abren se pintan — 2026-12-27

Ningún cálculo cambia (D-216, puntos 11 y 12).

- **Fechas:** todas como 27/12/2026. Antes convivían «27 de dic de 2026» y «2026-12-01».
- **Filas:** la que se abre se pinta al pasar el mouse; las de elegir controles ya no se mueven.

### feat(ui): un control entero se responde de una vez, y arreglos en el celular — 2026-12-27

Ningún cálculo cambia (D-217).

- **Modo revisión:** «Responder todo el control» da la misma respuesta y la misma nota a todo lo que queda de ese control. No pisa lo ya respondido y «Deshacer» lo vuelve atrás entero.
- **Modo revisión:** un aviso largo se titula corto, y el texto completo queda plegado abajo.
- **Inicio:** «Subir el paquete» está siempre a la vista en la fila del cliente, no sólo en el menú ⋯.
- **Celular:** la barra de arriba ocupa dos renglones, los casos se leen como fichas sin correr la tabla, y el legajo ya no tapa la planilla.
- **fix:** de la planilla ampliada no se podía salir: la barra de arriba tapaba el botón. Con pocas filas ya no deja un hueco.
- **fix:** en Variación de netos los porcentajes del gráfico se encimaban en el celular.

### feat(ui): dieciséis ideas de pantalla y marca — 2026-12-27

Ningún cálculo cambia (D-216).

- **Resultados:** al volver, el filtro, la búsqueda y la solapa están como quedaron. Con un filtro puesto, arriba dice cuántos se ven de cuántos.
- **Control de Netos:** al lado del importe, el neto de los últimos seis meses.
- **Errores:** se quedan hasta que los cerrás y dicen qué hacer. Cerrar la pestaña con archivos cargados y sin correr avisa.
- **Excel de los controles:** el logo y una línea con control, cliente y mes, dos filas arriba. No cambian los que lee un sistema, los de Finanzas ni los que copian un reporte.
- **Estados:** llevan forma además de color. **Botones y enlaces** en el celeste oscuro, grises más legibles y el tema Oscuro con tonos de mar.
- **Bienvenida** nueva, con la foto del mar y un botón para cargar la cartera. El logo ya no se pide a la web de H&A.
- **fix:** los botones «Deshacer» y «Cerrar» del modo revisión salían blancos en Oscuro.
- **fix:** la tarjeta de un control podía mostrar una oración cortada («2 de 3 . Para revisar: 1 legajo .»).

### feat(carga): un ZIP entra con todo lo que trae — 2026-12-26

Ningún cálculo cambia: es cómo se suben los archivos (D-215).

- **Todas las pantallas que reciben archivos** abren el ZIP y siguen con lo de adentro, también si hay un ZIP adentro de otro. Se leen los que arman Windows, la Mac y OneDrive. Uno dañado o con contraseña se dice por su nombre y no entra nada de él.
- **ZIP del F.572:** sólo queda como tal el que trae formularios. Antes cualquier ZIP aparecía tildado como si fuera el de ARCA.
- **Paquete Meta4 y Paquete de Axton:** la barra con el botón para correr está desde el principio y dice qué falta.
- **Paquete de Axton:** si lo que se sube es el paquete de Meta4, lo dice, y un botón lleva a Paquete Meta4 con todo lo cargado. Un Excel que no es de Axton se pregunta si es la planilla del cliente, como en Paquete Meta4.

### feat(ui): trece reglas de diseño en todas las pantallas — 2026-12-26

Ningún cálculo cambia: es cómo se ve y cómo se dice (D-214).

- **Resultados:** el Resumen ya no repite el total, los que tienen diferencia ni el porcentaje. En «Por dónde empezar», toda la fila abre la ficha. El rojo queda en el importe y en la causa.
- **Botones:** uno solo lleno por pantalla, y cada uno dice sobre qué actúa («Exportar tabla», «Cambiar archivo», «Ejecutar controles de nuevo»).
- **Nombres:** «run» pasa a «corrida», «monto de diferencia» a «tolerancia» y «definitiva» a «revisada». El JSON exportado sigue igual.
- **Letra:** cuatro tamaños y sin mayúsculas sostenidas.
- **Clientes ocultos:** el borrado se confirma en la misma ventana, sin abrir otra encima.
- **Pantallas vacías:** dicen qué se va a ver y traen el botón para empezar.

### fix(ganancias): lo que apareció con F.572 reales de ARCA — 2026-12-26

Corridos con los F.572 reales de Bonafide (Meta4) y de Plastic Florida (Axton), octubre y noviembre (D-213).

- **Ganancias, el impuesto recalculado:** quien declaró otro empleo quedaba siempre sin comparar, porque ARCA informa la jubilación en dos campos que no se leían. Ahora se compara, y con Meta4 también los aportes que tomó del otro empleo.
- **Ganancias, el impuesto recalculado:** si el sistema ya tenía importado un F.572 más nuevo que el del ZIP, no marca diferencias contra el viejo: queda sin comparar y pide bajar de nuevo el ZIP. Si no se sabe cuál usó, compara y lo dice.
- **Cargas de familia:** con otra presentación importada, si las cargas son las mismas se comparan igual; si cambiaron, no compara el importe contra el ZIP viejo.

### fix(paquete-meta4): el aguinaldo dice qué días no se contaron, y avisa si la ART fija quedó vieja para todos — 2026-12-26

Salió de revisar todo 2026 del cliente de casi 8.000 legajos. Con 164 meses reales de otros 16 clientes, los dos controles dan lo mismo que antes (D-212).

- **SAC liquidado contra recalculado:** cuando la diferencia son los días de descuento de aguinaldo que trae un segundo pago del mes, lo dice, con los días y la fecha de ese pago. Antes salía «de más» o «de
  menos» sin motivo. Si la otra paga del mes también trae días, queda a confirmar: pueden ser los mismos.
- **Contribuciones:** si toda la nómina se liquidó con la ART fija del mes anterior y Meta4 ya tiene cargado otro valor para el mes, sale un aviso. Antes no salía nada, porque a nadie le había cambiado.
- **Contribuciones:** a quien no tiene valor cargado en Meta4 ya no se lo toma como si coincidiera.

### fix(paquete-meta4): cinco correcciones más con los primeros nueve meses del mismo cliente — 2026-12-26

Con 176 meses reales de otros 17 clientes, los cuatro controles dan lo mismo que antes (D-211).

- **Ganancias, el impuesto recalculado:** si alguien se fue, volvió a entrar y Meta4 hizo la cuenta como si fuera nuevo, lo dice así, en vez de poner como diferencia todo lo retenido antes de la baja.
- **Ganancias, el impuesto recalculado:** cuando los archivos arrancan en un mes con la mensual y un bono de la misma fecha de Ganancias, no marca como no contado lo que ya estaba adentro.
- **Ganancias:** si el año está completo se mira por legajo, porque hay empresas que le pagan a mes vencido a un grupo solo.
- **Ausentismo:** «Precio día de ausencia» lo tienen todos y no es una ausencia. Marcaba a casi toda la nómina.
- **Concepto habitual que falta:** el adicional por trabajar el fin de semana no se espera todos los meses.

### fix(paquete-meta4): seis avisos de más que aparecieron con un cliente de casi 8.000 legajos — 2026-12-26

Con 176 meses reales de otros 17 clientes, Contribuciones baja de 1.663 avisos a 1.649 y Ganancias de 1.001 a 975; el resto da igual (D-210).

- **Ganancias, liquidado contra tomado:** no marca a los fuera de convenio a los que Meta4 les deduce estimado el aporte sobre el SAC. Una nota los nombra.
- **Ganancias, el impuesto recalculado:** resta las percepciones declaradas en el F.572 cuando con eso la retención cierra justa, y en un reingreso no cuenta dos veces lo ya retenido.
- **SAC liquidado contra recalculado:** si el aguinaldo se pagó aparte, los días de descuento del mes se cuentan una sola vez. Si las dos pagas no dicen los mismos días, avisa.
- **Contribuciones:** «Art 35» o «Art 34» en el nombre de un porcentaje es un artículo del convenio y no la ART. La ART fija pagada en partes se suma antes de comparar.
- **Aportes con tope:** suma los conceptos remunerativos que tienen un total propio, y dice cuándo Meta4 bajó el tope por días no trabajados.

### fix(ganancias): contra los meses anteriores avisa en amarillo y no frena el cierre — 2026-12-25

**Ganancias: contra los meses anteriores**, con el paquete de Meta4 y con el de Axton (D-209). Los legajos marcados se ven igual, con su causa posible, pero el
control ya no queda en rojo ni cuenta entre los que bloquean el cierre. El impuesto mal calculado lo sigue marcando en rojo «el impuesto recalculado».

### fix(acreditación): una paga depositada en dos partes no sale como dos importes mal — 2026-12-25

**Acreditación bancaria** (D-205), con el paquete de Meta4 y con el de Axton. Si a un empleado le depositan una paga en dos archivos (el aguinaldo por un lado y el
anticipo de vacaciones por el otro) y otra paga del mes todavía no se pagó, la app decía que las dos estaban mal: «Acreditado X contra neto Y». Ahora junta las
partes y marca sólo la que falta. En una nómina real de diciembre, de 138 avisos de importe distinto quedan 22, todos de pagas acreditadas en parte.

### fix(paquete-meta4): el aporte sobre el SAC contado dos veces en Ganancias — 2026-12-25

- **Ganancias, liquidado contra tomado:** al cerrar el año, el aporte sobre el SAC se contaba dos veces si había un retroactivo imputado a la fecha del SAC o un ajuste posterior (D-208).
  Con 176 meses reales, un cliente pasa de 26 legajos marcados a 5 en diciembre y de 21 a 10 en julio; en otro sale una de las dos marcas de una baja. El resto da igual.

### fix(paquete-meta4): la ART variable con lo ya acumulado y las corridas que sólo ajustan contribuciones — 2026-12-25

Apareció en un cliente de 650 legajos, que salía marcado entero todos los meses (D-207). Con 176 meses
reales de 17 clientes, los avisos de Contribuciones bajan de 8.774 a 1.663 y los de Ganancias (Impuesto y Variaciones) de 40.919 a 38.576.

- **Contribuciones:** lee las fórmulas que restan lo que el legajo ya tenía acumulado en el mes. Antes usaba una base supuesta y marcaba a todos.
- **Contribuciones:** si el porcentaje de la ART cambió y la diferencia se pagó en otra paga del mes, no se marca. Un retroactivo vale con el porcentaje del mes al que se imputó.
- **Contribuciones:** si después del mes la tabla de valores pasó a otra escala (0,72 a 7,23), el porcentaje se lleva a la de la fórmula de hoy y se avisa.
- **Ganancias (Impuesto y Variaciones):** una corrida que no le paga a nadie y sólo ajusta contribuciones de un pago ya hecho no se toma como la última del mes, y se avisa.

### fix(paquete-meta4): el ajuste de SAC con otro número, la pasantía que sigue como contrato y el tope del 35 % con retroactivos — 2026-12-25

Alertas de más que aparecieron al correr todo 2026 (D-206). En los 164 meses de 16 clientes probados, SAC baja de 191 marcados a 127 y Ganancias saca 4.

- **SAC liquidado contra recalculado:** el ajuste pagado con el concepto «Sac Ajuste» (3854, 3855 o 3857) cuenta como SAC del semestre. El mismo número con otro nombre, no.
- **SAC liquidado contra recalculado:** a quien pasó de una contratación que no lleva SAC ni jubilación (una pasantía) a otra que sí, los días se le cuentan desde la nueva, y una nota lo dice.
- **Ganancias: el impuesto recalculado:** en un pago con retroactivos, el tope del 35 % se calcula sobre lo cobrado en el pago aunque Ganancias ordene el retroactivo después.
- **Sobregiros:** si el ajuste por neto negativo está guardado en negativo, el texto dice de qué mes es y que el saldo puede ser otro.

### fix(paquete-meta4): Contribuciones con dos zonas, la cuota sindical de las bajas y el SAC sobre acuerdos — 2026-12-25

Apareció en diciembre de un cliente de 437 legajos (D-204). Contribuciones baja de 423 marcados a 11, y Aportes sobre SAC de 101 a 5.

- **Contribuciones:** si en la base conviven dos porcentajes y los dos cambian, sale un solo aviso con cada grupo. Con legajo quedan el que cambió a otro valor, el que se quedó en el anterior y el que tiene cargado uno distinto. Un grupo de menos de 5 personas sigue saliendo con cada legajo. Los que tienen cargado otro valor en su empresa salen con su legajo o, si son 5 o más, en un aviso propio.
- **Contribuciones, cuota sindical:** en una baja que se paga después del egreso vale el último sindicato que tuvo, si se cerró el mismo día que el convenio.
- **Aportes sobre SAC:** si la fórmula del cliente suma el SAC sobre acuerdos no remunerativos a la base, el control acepta la base con él o sin él, y dice en cuántos legajos entró y en cuántos no.

### fix(axton): dos formatos que la app rechazaba, el listado de acreditación en grilla y el Tabulado sin «Redondeo» — 2026-12-25

- **Listado de acreditación en grilla:** el que sale con los encabezados pegados (NetoAcreditar, CBanCBU, PrdNombre) se reconoce y se lee en el Paquete de Axton.
  Es el que guardan varios equipos como «Control de acreditación». Si no dice de qué mes es, se avisa. Probado con 29 archivos: cierran los 25 que traen un total.
- **SIRADIG:** lo aportado a una caja profesional o provincial ya no sale como falta de importar. Axton lo guarda en «Aportes voluntarios afjp» (2F5).
- **Tabulado de sólo importes:** se acepta aunque al Exento de cada recibo le falten centavos, que son el concepto «Redondeo» que ese diseño no trae, y lo
  avisa (D-203). El Paquete de Axton le sigue pidiendo la columna de la liquidación, para saber de qué mes es.

### fix(paquete-meta4): la final que salteó el sueldo del mes se explica con el importe correcto — 2026-12-25

**Ganancias: el impuesto recalculado** (D-202). Cuando una liquidación final se calcula como si el pago anterior no existiera, la app miraba sólo lo
retenido y casi siempre decía «lo que no contó lo volvió a retener». Faltaban también los haberes de ese pago, y lo común es lo contrario: se retuvo de menos. Ahora rehace la cuenta con el pago adentro y dice cuánto
quedó retenido de más o de menos.

### fix(paquete-meta4): Ganancias en Tierra del Fuego y el aguinaldo de diciembre a mes vencido — 2026-12-25

Apareció en un cliente de unos 270 legajos, de enero a abril de 2026 (D-200). Ganancias marcaba entre 137 y 160 legajos por mes; ahora, de 0 a 4.

- **El centro de trabajo al que Meta4 no le calcula Ganancias** (Tierra del Fuego) ya no sale marcado persona por persona: es una nota con la lista, para confirmar.
- **Cuota sindical:** se compara también en la base que llama «Total Mensual Ded Sindicales» a su total. Antes marcaba a todos los afiliados.
- **Aporte sobre el SAC del año:** cada pago cuenta en el año de su fecha de pago de Ganancias. A mes vencido, el de diciembre es del año siguiente. Aparecen casos
  que antes no se veían: el aporte de diciembre que la final no tomó, o que tomó dos veces.
- **Novedades:** la que no se liquidó dice cuándo se cargó o se modificó por última vez, si fue después de la fecha del último pago.

### fix(axton): alarmas que eran del reporte y no de la nómina, y cuatro archivos que la app rechazaba — 2026-12-25

- **Contribuciones y Datos bancarios con el paquete de Axton:** si a casi toda la nómina le falta el seguro de vida, o el banco y el CBU, es que el reporte no los
  trae: sale un aviso y no una alerta por legajo (D-201). Sacó 11 rojos falsos en los 112 meses de 2026.
- **Contabilidad Desglosada y Asiento Piano** leen el «Totales de Concepto» con el mes en el título («Importe 10/2026»).
- **Acumuladores Ganancias** encuentra la hoja del crudo aunque haya una tabla dinámica adelante, y dice qué hacer si llega la página web de Excel sin los datos.
- **Variación entre quincenas (POP):** acepta el reporte de Axton sin la columna Neto, que sale amarillo porque el Neto no se miró, y avisa si
  trae los dos períodos al revés.

### fix(paquete-meta4): un porcentaje de contribuciones que cambia para todos sale una vez, y lo cargado por empresa no falta — 2026-12-25

Apareció en otro cliente con los doce meses de 2026 (D-199):

- **Contribuciones:** cuando el porcentaje cambia para todos y además se pagan ajustes del mes anterior, el control creía que parte de la gente ya tenía el
  nuevo y marcaba uno por uno a los demás. En ese cliente eran 206 legajos en diciembre; ahora sale una vez, para confirmar.
- **Contribuciones, un mes viejo con un paquete más nuevo:** no mira los ajustes que se pagaron después de cerrar el mes.
- **Parámetros con vigencia:** el que dejó de cargarse por sociedad y pasó a cargarse por empresa ya no sale como «sin valor»: es un aviso que no cuenta.

### fix(paquete-axton): lo que apareció al correr todo 2026 en los clientes de Axton — 2026-12-25

- **Tabulado sin la fila «Cant» / «Imp»:** se lee si los totales de cada recibo prueban qué columna es el importe, y dice qué filas no cierran (D-197). Entran 24
  archivos de Geopagos, Poincenot y Merz que antes se rechazaban.
- **Listado de acreditación:** se leen también los diseños cortos. Una paga en dos cuentas ya no se marca como cuenta ajena: queda como aviso, con el legajo, y el
  control no sale en verde. Si lo que fue a la otra cuenta es un recibo entero, se marca (D-197).
- **Aguinaldo:** el SAC del segundo semestre y sus ajustes van con el tope del SAC. Aportes con tope corre también en un mes que trae sólo el aguinaldo.
- **Variación de netos:** los anticipos se reconocen por código, y el aguinaldo que se llama «Anticipo Sac» no es uno.
- **Concepto que falta:** no mira el redondeo. En «Por dónde empezar», los avisos ya no tapan lo que hay que revisar.
- **Novedades de Axton:** la plata sin signo pesos que no coincide ahora sale como diferencia; dos importes distintos del mismo empleado y concepto no se suman
  mal, se listan para cargar en dos renglones; y un importador ya armado sin códigos no deja salir en verde (D-198).

### fix(paquete-meta4): Ganancias lee la indumentaria, el seguro mixto y lo del empleador anterior en todas las bases — 2026-12-25

Apareció en un cliente de 370 legajos con los doce meses de 2026 (D-196). Ganancias, el impuesto recalculado, marcaba entre 41 y 127 por mes; ahora, 0 o 1.

- **Dos deducciones que esa base guarda con otro nombre,** la indumentaria y el seguro mixto, no se leían y la cuenta no llegaba a la del sistema.
- **Lo que retuvo el empleador anterior:** unas bases lo suman a lo retenido en el año y otras lo guardan aparte. El control lo reconoce, y ya no dice que
  Meta4 no contó todo lo retenido antes. En otro cliente esto marcaba a la misma persona de agosto a diciembre.

### fix(paquete-meta4): Ganancias en diciembre a mes vencido, y los ajustes de aportes y la cuota sindical — 2026-12-25

Más de lo que apareció al correr todo 2026 con el paquete de Meta4 (D-195):

- **Ganancias, el impuesto recalculado:** en un cliente que paga a mes vencido, el pago de diciembre es de enero para Ganancias. Si dedujo el mínimo no
  imponible del año anterior entero, ahora se marca: el impuesto sale de menos, o en cero. Pasó en un cliente real, con toda la nómina, y no se avisaba.
- **También en diciembre:** si además hubo un pago que todavía es de este año (el aguinaldo), se controla ése. Antes quedaba toda la nómina sin comparar.
- **Ganancias, contra los meses anteriores:** la cuenta que arranca en enero ya no se compara contra la de noviembre. En diciembre marcaba a casi todos.
- **Ganancias, lo liquidado contra lo tomado:** un ajuste de jubilación, ley 19.032 u obra social con número propio cuenta como parte del aporte.
- **Una base que guarda la cuota sindical acumulada sin la del mes:** el control la suma. Marcaba a los afiliados todos los meses.
- **El tope del 35 %** se mira también en la base que llama con otras palabras a lo que se paga en cuotas.

### fix(paquete-meta4): vacaciones con anticipo, aportes en AYSA y Ford, y el orden de los pagos en Ganancias — 2026-12-25

Más de lo que apareció al correr todo 2026 con el paquete de Meta4:

- **Vacaciones, 3550 contra 450:** el pago del anticipo trae los mismos días que la mensual y el control los contaba dos veces (D-192). En un cliente marcaba
  72 legajos en enero; quedan 8. Dos anticipos de los mismos días se marcan.
- **Aportes con tope:** corre en AYSA y Ford, que no guardan el total de cada aporte: suma sus partes y lo dice. También suma a la base de obra social los no
  remunerativos que van sólo ahí, aunque la base los llame distinto (D-193).
- **Ganancias, el impuesto recalculado:** dentro del mes los pagos se encadenan por la fecha de pago para Ganancias, y un diciembre distinto no borra lo que el
  cliente hizo todo el año (D-194).
- **Ganancias, lo liquidado contra lo tomado:** si el aporte sobre el SAC guardado con fecha de un año anterior lo tomó la fila de este año, no se marca; y si
  a uno no se lo tomó y al resto sí, lo dice con esas palabras (D-194).
- **Ganancias en Coty:** el total del SAC se llama en singular y no se encontraba; a unos 55 legajos por mes no se les miraba el tope del 35 %.

### fix(paquete-meta4): Ganancias en AYSA, Ford, TPA y Copetro, que marcaba a casi todos — 2026-12-25

Al correr todo 2026 con el paquete de Meta4, los dos controles de Ganancias daban rojo en cuatro clientes sin que hubiera un error (D-191):

- **Lo liquidado contra lo tomado:** hay clientes que descuentan el Anssal en un renglón aparte del recibo. El control no lo sumaba a la obra social y marcaba a
  toda la nómina, todos los meses.
- **El impuesto recalculado:** en un cliente que paga dos veces por mes y retiene en uno solo, miraba el pago que no retiene. Ahora controla el que retiene, y
  del otro mira la cuenta.
- **También se corrigió:** los gastos de educación, que en Copetro se guardan con otro nombre, y el mes en que se paga un bono que entra en cuotas.
- **Lo que ahora sí se ve:** el aporte sobre el SAC que Ganancias tomó en parte, y el que quedó guardado con fecha de un año anterior y no se dedujo.

### fix(controles): lo que falló al correr 2026 mes por mes con archivos reales — 2026-12-25

- **Neteo del asiento:** un cálculo escrito a mano debajo de la tabla entraba al asiento como si fuera una línea. Ahora frena y dice qué filas son (D-190).
- **Control de Netos:** avisa si el Tabulado no trae la obra social (sin ella daban diferencia unos 230 legajos por mes, sin decir por qué) y si a un legajo
  le trae las alícuotas al doble.
- **Reporte Oxbow:** lee los totales de la preli en PDF apaisado.
- **Rendimiento vs Asiento:** encuentra la contabilidad desglosada aunque el libro traiga otra hoja adelante.
- **Variación Sueldos y Conceptos:** compara un Tabulado de Meta4 contra uno de Axton, el mes en que el cliente cambia de sistema, y usa la columna de
  legajo que se confirmó para cada archivo.

### feat(paquete-meta4): Ganancias recalculado y contra los meses anteriores, también con Meta4 — 2026-12-25

Los dos controles que ya corrían con Axton corren con el paquete de Meta4, con la misma pantalla y sin extraer nada nuevo (D-189). Con esto las cuatro partes
del Control IG están en los dos sistemas. Al probarlos con cuatro clientes cambiaron, para los dos:

- **El tope del 35 %** se mira en cada pago y sobre todo lo que se cobró en él. Si el sistema topó sobre menos, es un aviso.
- **Julio y las bajas del primer semestre** ya no salen marcadas por no usar una tabla que todavía no estaba publicada.
- **Contra los meses anteriores** ya no marca lo que se mueve sólo porque ARCA cambió la tabla en julio.

### feat(paquete-axton): Ganancias recalculado, contra los meses anteriores, y SIRADIG — 2026-12-25

Tres controles más en el Paquete de Axton, del Control IG de Guille (D-188).

- **Ganancias: el impuesto recalculado.** Rehace la cuenta de cada legajo con las tablas de ARCA y dice en qué paso se separa. Pide el Control de
  Ganancias del mes. Con el ZIP del F.572 compara además lo que declaró cada uno; sin él, no cierra en verde.
- **Ganancias: contra los meses anteriores.** Marca lo que cambió de un mes a otro, con la causa posible. Pide el Control de Ganancias de cada mes.
- **SIRADIG.** El mismo control de Meta4, con la Consulta Formulario 572 de Axton y el ZIP de ARCA.

Lo que no se puede comparar sale en amarillo, con el legajo y el motivo.

### feat(paquete-meta4): Ganancias, lo liquidado contra lo tomado, también con Meta4 — 2026-12-25

El control que ya corría con Axton corre con el paquete de Meta4, con la misma pantalla y sin extraer nada nuevo (D-187). Compara bruto, aportes, cuota
sindical, obra social y retención; en el último pago del año o de la baja, que Ganancias haya tomado el aporte sobre el SAC; y en lo que entra en cuotas,
que haya tomado la del mes. El SAC pagado no se compara: Meta4 no guarda lo que tomó en cada mes.

### feat(paquete-axton): Ganancias, lo liquidado contra lo tomado — 2026-12-25

Control nuevo en el Paquete de Axton, tomado del Control IG de Guille (D-186). Por legajo y renglón, compara lo que suman los conceptos del mes
contra lo que tomó Ganancias, y nombra el concepto que explica la diferencia. Avisa además los conceptos que entran mal o no están en el reporte.
Pide tres cosas: Totales de Concepto con su Tabulado, Reporte de conceptos ganancias, y Reporte de Acumuladores o Control de Ganancias.

El aviso de reportes de empresas distintas ya no salta cuando es la misma escrita de otra forma.

### fix(controles): lo que mostraron los archivos reales de junio, un mes con SAC — 2026-12-25

- **Control de Netos:** el SAC tiene su propio tope, la mitad del mensual. **Si en junio guardaste la suma de los dos, cambiala por el tope del mes.** La
  ficha y el Excel muestran el tope de cada parte. Un mes sin SAC da igual que antes (D-185).
- **Control de Netos:** una celda que no se lee y no se usa para ese legajo ya no lo deja sin comparar.
- **Aportes con tope:** con reportes de Axton el SAC también se topea. Los sueldos altos ya no salen marcados de más en junio y diciembre.
- **Acumuladores Ganancias:** un crudo sólo con el acumulado queda sin controlar y dice qué export falta.
- **Novedades vs Liquidación:** rechaza la Contabilidad Desglosada cargada como Totales de Concepto, que duplicaba las cantidades.
- **Acreditaciones:** el anticipo de SAC tiene su propio tipo, y ya no sale como «Anticipos de sueldo».
- **Variación entre quincenas:** quien cobró en una sola ya no sale marcado por un valor hora cruzado.
- **Reporte Oxbow:** con la fecha como número de Excel, también avisa si no coincide con el período.
- **Rendimiento vs Tabulado:** el puente del Resumen suma lo comparado de los centros incompletos.

### fix(app): segunda auditoría del código — 2026-12-25

Sesenta y dos fallas corregidas, once graves, y otras diecisiete que aparecieron al revisar los arreglos (D-184).

- **Importes que no se leen.** Un «S/D» en una de las dos liquidaciones ya no se saltea ni cuenta como cero: el dato queda «Sin comparar», dice qué
  celda es y el control no sale verde.
- **Archivos.** El reporte que armó la propia app no entra sin preguntar. Avisa si los archivos son de meses distintos y si vuelve un concepto marcado
  «no la trae». Corregir un mes de la Contabilidad no saca los otros. Volver a una corrida trae sus archivos y sus columnas.
- **Resultados.** Buscar un legajo no muestra otro. El total no resta contra una columna vacía. Un control en rojo que comparó no figura como «Sin
  controlar». El CSV respeta el filtro y lo dice en el nombre. La tercera corrida del mes conserva lo respondido en las anteriores.
- **Paquete Meta4.** Avisa si falta una tabla que la extracción bajó. Acreditación empareja mirando la fecha y el legajo antes que el CUIL.
  Contribuciones marca al legajo cuyo total de ART variable no coincide con el concepto que repite.
- **Respaldo y configuración.** El respaldo se puede bajar aunque haya muchas corridas y no pierde los importes de Novedades. Guardar en el modo admin
  sin cambiar nada ya no frena la configuración publicada.
- **Más rápido.** Con 7.000 legajos, NR pasa de 1,2 a 0,7 segundos y la planilla del Control de Netos de 1,4 a 0,4.

### fix(paquete-meta4): Aportes sobre SAC no marca finales, ajustes ni redondeos que Meta4 topeó bien — 2026-12-25

En una final valen primero las unidades de egreso, que es lo que usa Meta4: hay clientes que dejan la columna de días en 1 y el tope daba casi cero.
Lo ya tomado en el semestre se descuenta del tope, y un SAC sin días que no llega al tope de los días corridos es un aviso (D-179). Cuando la
diferencia se explica por un ajuste de otro semestre, lo dice y queda para revisar. Avisa si la paga trae días que se contradicen.

### fix(paquete-meta4): Contribuciones entiende la ART y el seguro de vida pagados en dos partes — 2026-12-25

Un ajuste que completa el valor cargado para el mes al que se imputa ya no sale como diferencia, y ese mes no queda valiendo sólo el ajuste. Si casi
todos pasan al valor cargado en Meta4 viniendo de dos valores, sale un aviso y no uno por legajo (D-182).

### feat(paquete-meta4): SAC recalculado, concepto que falta, aumento sin retroactivo y CBU o CUIL repetido — 2026-12-24

Tres controles nuevos en el Paquete Meta4, que pasa de 21 a 24, y uno que se sumó a Datos bancarios (D-180):

- **SAC liquidado contra recalculado:** rehace el aguinaldo con la mejor remuneración del semestre y los días, y dice qué explicación coincide. Marca
  la baja sin SAC en cualquier mes y, en enero y julio, el ajuste que quedó pendiente.
- **Concepto que falta:** lo que alguien cobró los tres meses anteriores y este mes no.
- **Aumento sin retroactivo:** aumentos cargados desde un mes ya pagado, sin la diferencia liquidada.
- **Datos bancarios:** el mismo CBU en dos personas, o el mismo CUIL dos veces en la misma empresa.

Con los reportes de Axton corren Concepto que falta y Datos bancarios; los otros dos dicen qué reporte falta.

### fix(inicio): el mes elegido en el inicio es el de la corrida, y al volver se ve el mes que se corrió — 2026-12-25

El asistente arrancaba siempre en el mes de hoy, aunque el inicio mostrara otro. Y al volver después de correr un mes cerrado, la lista mostraba
el mes en curso: el cliente recién corrido figuraba «Sin correr». Ahora las dos pantallas y los paquetes comparten el mes. Al abrir la app de
nuevo se arranca en el mes actual.

### feat(novedades): el importador aprende del que ya se armó a mano qué es plata, qué no va y qué hacer con los ceros — 2026-12-25

La planilla de SIASA trae la plata sin signo pesos, un cero en cada celda sin novedad y conceptos que no van al importador. El archivo que
armaba la app no servía para subir (D-176).

- **Qué hacer con cada concepto**, en el Paso 2: como está escrito, importe, cantidad o no va. Y un tilde para la planilla donde un cero no es una
  novedad. Queda guardado por cliente.
- **Si cargás el importador ya armado, la app propone todo eso sola** y se acepta con «Usar esto», entero o por partes. Con SIASA 11/2026
  pasa de 96 a 143 novedades iguales a las cargadas a mano, sobre 149. Las otras 6 no están en la planilla.
- **Avisa si un número de 1.000 o más viaja como cantidad**, y no sale en verde hasta que se diga qué es.
- **El archivo lleva las mismas columnas fijas que el que baja de Axton.** Lo que no va se cuenta y se lista en el resultado.

### feat(novedades): los dos controles de Novedades de Axton toman todos los importadores juntos — 2026-12-24

SIASA carga una planilla y un importador por unidad organizativa. Ahora se sueltan todos juntos en el mismo lugar (D-175).

- **Importador de Novedades.** Sale un importador por planilla, con su botón y su número de unidad: si la planilla no lo trae, se toma del importador
  ya armado de la misma unidad. Lo que quedó afuera dice de qué archivo es. Avisa si un legajo está en dos planillas o si en el importador armado
  está en otra unidad.
- **Novedades vs Liquidación.** Con los importadores de a uno, los empleados de las otras unidades salían como «liquidado sin novedad». Con los archivos
  de SIASA 11/2026 eran 213 en las cuatro corridas; juntos, ninguno.

### fix(paquete-meta4): Datos bancarios junta en un aviso a los que cobran por CUIL y no tienen CBU — 2026-12-24

En los clientes donde el banco acredita por CUIL, a quien le falta el CBU ya no se lo cuenta para revisar: sale **un aviso** con la cantidad y cada
legajo queda en la lista (D-177). El control no queda en verde. En Carrier 11/2026 baja de 50 a 3 legajos.

### fix(scripts): el comparador de versiones avisa cuando una carpeta está vacía — 2026-12-24

Una carpeta de cliente sin archivos se salteaba en silencio y parecía probada. Ahora sale en «No se pudieron comparar».

### fix(paquete-meta4): Valores forzados no marca a cada legajo cuando Meta4 calcula el concepto con otros — 2026-12-24

Si el valor cargado no coincide con lo liquidado en ningún legajo y la fórmula de Meta4 calcula ese concepto con otros, sale **un aviso por concepto**
en lugar de una marca por legajo (D-174). El control queda en amarillo como mínimo, nunca en verde. En DLA 11/2026 baja de 267 a 96 legajos para
revisar, en Sportline de 12 a 4 y en Carrier de 9 a 3.

### fix(paquete-meta4): Variación de netos no marca al legajo cuando el cambio lo explica un feriado o una suspensión — 2026-12-24

El feriado y la suspensión pueden reemplazar horas del sueldo, y sacarlos por no habituales marcaba de más. Si contándolos como habituales el
legajo no varía, no se marca y se dice en el legajo. En POP 10/2026 baja de 202 a 90 y en 11/2026 de 69 a 26; en siete clientes de Meta4, de julio a
noviembre, dejan de marcarse 19 y no se suma ninguno (D-173).

### fix(paquete-axton): el 503818 lleva obra social sólo en POP — 2026-12-24

Aportes con tope sumaba la suspensión (503818) a la base de obra social en cualquier cliente de Axton. Queda sólo para POP, donde está confirmado
(D-181). En otro cliente que lo use con obra social, el control marca la diferencia.

### feat(paquete-axton): pantalla «Paquete de Axton» — 2026-12-24

En un cliente de Axton, el menú ⋯ trae «Paquete de Axton»: se sueltan los reportes bajados a mano y corren los controles del paquete que se puedan
con eso. La pantalla dice de cada mes qué se leyó y cuánto da el neto, y de cada control que no corre, qué reporte le falta. El tope de aportes se
escribe ahí, uno por mes. En un cliente de Meta4 que está pasando a Axton se llega por un enlace en «Paquete Meta4» (D-178).

El lector acepta además los archivos de Piano: el Tabulado sin fecha de pago (toma el último día del mes), el Totales de Concepto que no dice el mes
(lo saca del Tabulado con el mismo neto) y el listado con «Neto a Acreditar». Los tres casos se avisan.

### feat(paquete-axton): lector de los reportes de Axton para los controles del paquete — 2026-12-24

Los reportes que se bajan a mano de Axton (Totales de Concepto, Tabulado, Reporte de Legajos y Listado de Acreditación) se pasan a la forma del
paquete de Meta4 y corren los mismos controles. **Todavía no hay pantalla**: corre con `scripts/correr-paquete-local.mjs --sistema axton`.
Con POP 11/2026 corren nueve con resultado útil. Ver `specs/importador-paquete-axton.md`.

En la app cambian cuatro cosas chicas. **Acreditación bancaria** acepta el listado de Axton cuando un recibo da cero, que viene con el neto en
blanco, usa la fecha de cada renglón y aclara que ese listado no es del banco.
Novedades vs Liquidación corta si el Totales de Concepto trae dos columnas «Importe», una por mes: antes tomaba la primera. El Totales de Concepto se lee también con el mes en el encabezado («Importe 11/2026»). El Tabulado de Axton lee la fecha de pago (F.R.P.).

### fix(paquete-meta4): lo que falló al correr los controles con más clientes reales — 2026-12-24

Los controles que corren solos se probaron con ocho paquetes reales de seis clientes, con sus planillas y archivos de banco (D-172).

- **Acreditación bancaria.** Un empleado con dos pagas en el mes, cada una cobrada en dos cuentas, ya no sale marcado. Se lee el archivo de
  banco de Bonafide (renglones de 130 caracteres), que salía como «formato no reconocido»; como el de Credicoop, no trae el total al final, y
  una nota dice que no se puede saber si está completo.
- **Contribuciones.** En Bonafide el «Total ART Fijo» copia la ART variable en Meta4, y el control lo sumaba a la ART fija: marcaba a toda la
  nómina. Ya no se compara, y una nota dice cuál es y qué copia.
- **Corrida automática.** El Excel ya no avisa en cada corrida los archivos que la extracción deja siempre y ningún control usa.

### fix(resultados): el Detalle, mirado con archivos reales en la compu y en el celular — 2026-12-24

- **Legajos largos.** En la Planilla, un legajo de siete cifras salía cortado («10002…») y no se distinguía del siguiente. La columna toma ahora el
  ancho del legajo más largo.
- **Planilla en el celular.** Quedaban fijos el legajo y el nombre, y no quedaba lugar para los importes. Queda fijo sólo el legajo.
- **Fichas en el celular.** El importe baja a su propio renglón: al lado, dejaba el nombre en una palabra por línea. La barra de filtros ya no se
  sale de la pantalla.
- **Barra de arriba en el celular.** El veredicto se muestra entero o no se muestra (se veía un «1…»), y los botones ya no quedan pegados al borde.
- **Variación de sueldos y conceptos, Acumuladores Ganancias:** los textos en singular cuando es un solo legajo.
- **Reporte Oxbow.** Con la diferencia de Contribuciones explicada por el ART fijo, el Resumen decía «Quedó sin comparar», y no era eso. Además un
  grupo que cierra ya no muestra «-0,00».
- **Fichas de los asientos y de Acumuladores Ganancias:** la conclusión mandaba a «la tabla de abajo», que está arriba.

### fix(asistente): cargar todo junto, corregido con los archivos reales de nueve clientes — 2026-12-24

Se soltaron juntos los archivos del mes de cada cliente, con el nombre con el que los guarda el equipo, y se corrió hasta el resultado (D-171).

- **Menos preguntas.** La app reconoce más nombres. El Tabulado de este mes y el del anterior (o las dos quincenas) se ordenan solos cuando el
  nombre dice la fecha. Lo que contestás sobre un nombre queda para el mes que viene, en ese navegador. Los archivos que no pide ningún control
  elegido ya no se preguntan uno por uno: quedan nombrados en un renglón. Cuando un archivo va a su lugar por lo que contestaste otra vez, lo
  dice, y «No es ése» lo deshace. «No usar ninguno de estos» contesta todas juntas.
- **Un mismo reporte para dos controles** se entrega a los dos y sus columnas se contestan una sola vez. Si después corregís una columna, se
  corrige también en el otro.
- **El mes del archivo.** Los Tabulados que se guardan sin el encabezado dicen el mes en la columna de la liquidación: ahora se lee de ahí. Si los
  archivos son de otro mes que el de la corrida, el paso Ejecutar lo dice y ofrece pasarla a ese mes con un botón.
- **Variación de sueldos y conceptos.** Un concepto que no está en ninguno de los dos Tabulados decía «no bloquea» y no dejaba seguir. Ahora dice
  qué hay que hacer.
- **Legajos cruzados** cuenta los Tabulados de todas las empresas. En Marval 12/2026 decía 73 y son 605.
- **Asiento Piano.** Si cierra, ya no muestra de dónde sale un descuadre que no existe.
- **Pantallas.** El resumen del paso Ejecutar se veía desarmado en columnas. En «No comparan» el titular pisaba el nombre del control. En el
  celular, el porcentaje se salía de la tarjeta, la barra de arriba ocupaba media pantalla y el pie quedaba cortado.

### fix(controles): lo que apareció al correr los controles con meses cerrados reales — 2026-12-24

Se corrieron con archivos reales casi todos los controles (la lista está en `docs/pruebas-pendientes.md` §10 terdecies). Los cálculos dieron bien en
casi todos. Lo que estaba mal, o avisaba de más o de menos, se corrigió (D-170). **Un archivo ya corrido puede dar distinto al volver a correrlo.**

**Daban un resultado equivocado**
- **Contabilidad Desglosada y Asiento Piano:** con un Totales de Concepto de dos meses tomaban el primero sin decirlo. Ahora no lo leen y piden
  bajarlo de a un período.
- **Variación entre quincenas (POP):** si las dos quincenas son de meses distintos, el reporte de Axton trae los títulos con el mes y el control leía
  invertidas la actual y la anterior. Salían diferencias que no existían.
- **Reporte suelto de OPmobility:** con el Tabulado de Cantidad e Importe sumaba cantidades como si fueran pesos. Además deja de ofrecer el
  `.xlsx`, que no sabe leer.
- **Novedades cargadas contra liquidadas (Paquete Meta4):** marcaba como no pagada una guardia pasiva que se pagó en un concepto al que la novedad
  llega a través de otro.
- **Contribuciones (Paquete Meta4):** marcaba la ART variable de quien cobró dos veces en el mes y tiene la ART de las dos en la segunda paga. El
  seguro de vida de AYSA no se controlaba porque se llama «Seguro Obligatorio».
- **Control de Netos:** al jubilado confirmado le descontaba una obra social que no se le retiene.

**No se podían leer, o no reconocían una columna**
- **Neteo del asiento y Rendimiento vs Asiento (Marval):** el nombre del centro de costo se acepta como `CC_NOMBRE` o como `NOMBRE`.
- **NR (Marval):** la app reconoce sola la columna `ASIG1_2010` del reporte.

**Avisaban de más**
- **Control de Netos:** «Cajeros B» en la escala y «CAJERO B» en el Tabulado son la misma categoría. Sportline 05/2026 vuelve a salir en verde.
- **Importador de Novedades y Novedades vs Liquidación:** la fila de sumas al pie sin la palabra «Total» ya no se toma como un empleado sin legajo.
- **Rendimiento vs Asiento:** la hoja con el asiento armado que trae el archivo real ya no se avisa como «otra hoja con datos».
- **Variación entre quincenas (POP):** no avisa más porque la columna se llame «Netos».

**No avisaban**
- **Control de Netos:** un concepto con importe que el control no conoce se nombra, con cuántos legajos y cuánto suma, y **en el Paso 2 se dice cómo
  se trata**. Queda guardado para los meses que siguen.
- **Variación Sueldos y Variación Conceptos:** el mismo archivo en los dos casilleros es un error. Si un Tabulado no dice de qué mes es, se avisa.
  Un importe ilegible se nombra, y el total se controla también en los `.xlsx`.
- **Novedades vs Liquidación:** si uno de los archivos no tiene ningún legajo del importador, dice que parece de otra empresa.
- **NR:** los renglones idénticos en todas las columnas se siguen sumando y ahora se avisan. Un concepto marcado «⊘» que tiene importe se nombra.
- **Neteo del asiento:** cuando frena por un importe ilegible, dice en qué fila está.
- **Acreditación bancaria (Paquete Meta4):** avisa si el archivo de Piano es de otro mes.
- **Paquete Meta4:** una tabla cortada frena a todos los controles que la leen. Contribuciones cuenta a quienes no tienen ninguna ART, sin cambiar
  el color.

### fix(perfumistas): las cuotas salen en positivo — 2026-12-24

En **Planilla Sindicato Perfumistas** (COTY), desde esta mañana todas las cuotas salían en negativo y cada afiliado figuraba con una «cuota
devuelta», con el titular «lista para descargar». **Una planilla bajada el 24/12 hay que generarla de nuevo.** El Tabulado de COTY trae los
descuentos en positivo, y el control suponía lo contrario. Ahora el signo lo dice el archivo, y una cuota devuelta sigue saliendo en negativo y con
el empleado nombrado (D-169). Con los Tabulados reales de 10 y 11/2026, los importes son los del archivo.

Si el Tabulado trae un importe que no se puede leer, el titular dice «No la subas todavía» y nombra la celda. Antes decía «lista para descargar».

### feat(control-netos): el anticipo pagado y descontado por importes distintos es una diferencia — 2026-12-24

En **Control de Netos**, si a un legajo se le pagó un anticipo de 100 y se le descontaron 80, los 20 salen como diferencia, con la marca «Anticipo
pagado y descontado por importes distintos». Hasta ahora era un aviso. También sale el anticipo pagado que no se descontó en el mes. Hace falta el
Tabulado que trae la fila del pago (D-168). Los Tabulados de Sportline 05/2026 dan lo mismo que antes: ninguno tiene un caso.

### fix(controles): tres fallas vistas al probar con archivos reales — 2026-12-24

- **Control de Netos, anticipos.** Con un Tabulado que trae también la fila del pago del anticipo, el control lo contaba dos veces y marcaba a
  todos los que habían pedido uno. Ahora lo cuenta una sola vez (D-168). Con los Tabulados de 05/2026 completos pasa de 226 a 12 legajos con
  diferencia, sobre 631. Los 12 cobran conceptos de egreso que este control no contempla. Si el
  anticipo pagado y el descontado no coinciden, sale un aviso con el legajo. Con los Tabulados que traen sólo la
  mensual no cambia nada: 0 de 619. **Una corrida vieja con esos archivos puede dar distinto al volver a correrla.**
- **Control de Netos, jubilados.** Si se cargaba primero el Tabulado principal, el jubilado de la segunda o la tercera empresa no aparecía para
  tildar. Ahora aparece en cualquier orden, y también el nombre de cada empresa.
- **Rendimiento x EE.** La app reconoce `rendimiento_x_emple`, que es como lo baja Meta4, y lo pone sola en Reporte de Costo Total. Por eso
  tampoco pregunta más por `rendimiento_ccosto`.

### fix(paquete-meta4): la licencia que cruza de mes vuelve a ser un aviso — 2026-12-24

En **Ausentismo**, una novedad que cruza de mes con más liquidado que cargado había pasado a marcarse como diferencia (PR 300). Vuelve a salir como
aviso en amarillo: en los paquetes reales la licencia prolongada se carga en una novedad por mes, así que la cantidad puede ser la de cada mes
(D-167). Ningún cliente mirado tiene un caso.

### fix(asistente): lo ya aceptado se ve igual apenas termina la corrida — 2026-12-24

La tarjeta de la corrida terminada y la ejecución rápida mostraban en amarillo un aviso que ya se había aceptado en otra corrida (D-167). Ahora
toman lo aceptado, como el resto de las pantallas. Se sigue guardando lo que calculó el control.

En Paquete Meta4, escribir el período con el teclado ya no se corta en la primera cifra del mes («12» quedaba en enero), y en la planilla de
Variación de netos los porcentajes van alineados con los importes. Tests: `avisoAceptadoEnLaCorrida.spec.js` y `paqueteMeta4Uso.spec.js`.

### feat(controles): se puede aceptar un aviso, y el Tabulado de Axton con Cantidad e Importe se lee — 2026-12-24

Lo que contestó Willy sobre el informe de la auditoría (D-167). **Un archivo ya corrido puede dar distinto al volver a correrlo.**

- **Aceptar un aviso:** en tres controles, el liquidador puede dar por bueno un aviso, con una nota. Deja de contar para el color y queda a
  la vista con la fecha. Se puede volver a marcar. Las corridas nuevas lo heredan; las ya guardadas no cambian solas.
  - **Dotación:** el alta sin liquidar. Vale por ese mes.
  - **Vencimientos:** el cliente que no tiene contratos cargados. Vale para ese cliente de ahí en más.
  - **Acumuladores Ganancias:** quien estaba en un crudo anterior del año y no está en el último. Vale hasta fin de año.
- **Tabulado de Axton con Cantidad e Importe por concepto:** antes se rechazaba; ahora se lee y toma el importe, en `.xls` y en `.xlsx`. Si
  abajo de los títulos no dice cuál es cuál, no se lee y explica qué hacer. El concepto que trae sólo cantidad no se ofrece, y se avisa.
- **Aportes sobre SAC:** si los días del semestre vienen iguales en dos pagas del mes, se cuentan una vez. Antes se sumaban y el tope quedaba
  más alto. Si vienen distintos se suman, y si pasan de 180 se avisa como antes.

Tests: `tests/aceptados.test.js`, `tests/lecturaComun.test.js`, `tests/meta4PaqueteFiscal.test.js`, `tests/meta4PaqueteAusentismo.test.js` y
`tests/e2e/aceptarAvisos.spec.js`, con datos inventados. Aportes sobre SAC se probó además con paquetes reales de tres clientes. Falta
probar el resto con archivos reales: `docs/pruebas-pendientes.md` §10 nonies a §10 duodecies.

### perf(planilla): abre rápido con miles de legajos — 2026-12-24

La Planilla de Brutos con 7.000 legajos inventados abre en 0,3 segundos y antes tardaba 2,1 en la misma máquina. Se acomodan sólo las filas de la
primera página y las demás aparecen al buscar, filtrar o tocar «Mostrar todas». Los totales siguen contando a todos.

Además, el aviso «Todavía no hay controles asignados» del Paso 1 se lee corrido y no partido en columnas.

### feat(asistente): todos los archivos juntos, y sólo se pregunta lo que la app no reconoció — 2026-12-24

Decimoquinto paso del rediseño (D-165).
- **Una sola zona para soltar todo.** Cada archivo va a su renglón por el nombre. Lo que el nombre no dice, o dice de dos reportes a la vez,
  se pregunta con un botón por opción. Cada renglón sigue teniendo su lugar para cargarlo a mano.
- **Las columnas reconocidas ya no se confirman una por una.** Se pregunta la que falta, la que sólo se parece, la que se usaba otro mes y
  no viene, y la que trae otra cosa. Las demás se ven y se cambian desplegando el renglón.
- **Lo que la app reconoce sola no queda guardado como confirmado.** Se vuelve a reconocer cada mes.
- **No se puede avanzar con un archivo a medio leer** o con una pregunta sin contestar, y el costado dice cuál.
- **Destildar un control ya no suelta sus archivos.** Tampoco ir y volver de paso mientras se está leyendo.
- «Cambiar» un archivo saca el anterior en el momento: si el nuevo no se puede leer, el control no corre con el viejo.
- En los renglones de varios archivos, el que no entró queda dicho en el renglón y no en un aviso que se va solo.

### feat(guia): pedir ayuda en la Ticketera sin salir de la app — 2026-12-24

La Guía suma «Pedir ayuda». Arma el texto del pedido con el cliente, el mes y el control que estabas mirando; vos completás qué
esperabas y qué salió. Un botón lo copia y abre el formulario de la Ticketera de Soporte, donde se pega. La app no manda nada sola y
no pone legajos ni importes.

### feat(paquete-meta4): los controles corren solos al terminar la extracción y dejan un Excel — 2026-12-24

Todavía no lo ve el analista: falta engancharlo en la PC donde está el portero (D-152).

- `node scripts/controles-automaticos.mjs "<carpeta del paquete>" "<carpeta de las corridas>"` corre los 21 controles del Paquete
  Meta4 con la configuración publicada, igual que la pantalla, y deja un Excel por corrida: «SPORTLINE 2026-11 Mensual v1.xlsx».
- El Excel trae un resumen por control, la lista de legajos para revisar (cada uno una vez, con todo lo que se le marcó) y el
  detalle de cada control. Lo que necesita un archivo del cliente, del banco o de ARCA sale «Sin controlar», con lo que falta.
- La carpeta se elige al correrlo: puede ser una para todos los clientes o una por cliente.

### fix(controles): una sola regla para decir «hay diferencia», y nadie queda afuera sin nombrarlo — 2026-12-24

Séptima y última tanda de correcciones de la auditoría del código (D-145). **Un archivo ya corrido puede dar distinto al volver a
correrlo.**

**Si tenés una macro sobre el Excel de Brutos, GS Pers o NR:** suma la columna «Falta en», que corre de lugar a las que siguen. Las macros
que buscan por posición hay que ajustarlas.

**En todos los controles:**
- **La diferencia de justo tu monto no se marca,** y ese monto rige igual en la pantalla, los filtros, el Resumen, el Excel, el CSV y el PDF.
  Antes el Excel podía pintar en rojo lo que la pantalla daba por bueno.
- **Si falta un archivo, sale «Sin controlar»** y no en rojo. El veredicto dice cuántos se controlaron y cuántos no.
- **El Resumen cuenta empleados o centros.** Antes, uno con tres conceptos distintos contaba tres veces.
- **El CSV sale con coma decimal.** Los legajos con ceros adelante los conservan en Brutos, GS Pers y NR.
- **Buscador:** encuentra a un empleado aunque el filtro lo esconda, y el que coincide exacto sale primero. Con un filtro puesto, la
  diferencia del TOTAL es la resta de los dos totales que se ven.
- **Agrupadores:** el doble clic en «Crear» ya no crea dos.

**Control por control:**
- **Acumuladores Ganancias:** quien estaba en un crudo anterior del año y no está en el último sale nombrado, con lo que tenía acumulado, y
  el control queda en amarillo. No va a la hoja DATOS.
- **Rendimiento vs Tabulado y Rendimiento x EE:** el centro o el empleado repetido en el reporte se suma y se avisa.
- **Reporte Oxbow:** las columnas en otro orden o una fila sin legajo son error. El punto y coma y la coma decimal, advertencia.
- **Planilla de Perfumistas:** dos columnas del mismo concepto se suman. La cuota devuelta sale en negativo, con el empleado nombrado. Si un
  total no cierra, ya no dice «lista para descargar».
- **Saldo de vacaciones:** un mes sin bajas ya no frena por la columna de días de baja. Un código partido en varias columnas se suma.
- **Reporte suelto de OPmobility:** suma las liquidaciones de cada empleado y no se genera si un total no cierra.
- **GTN de GSMA:** el concepto que no cierra contra el TOTAL GENERAL deja el control en amarillo. La Planilla ya no sale corrida.
- **FINADIET:** lista las filas que tienen la misma cuenta al Debe y al Haber.
- **Variaciones:** si cambió la base del premio, cada período se mide contra la suya y se avisa; si no se puede saber, no muestra
  porcentajes. Queda en amarillo si un concepto marcado «no se liquidó» trae importe, o si una columna confirmada no está en ninguno de los dos archivos.
- **EE x CATEG:** quien tuvo una baja y reingresó cuenta como activo.

Tests: los de cada control, con datos inventados. Falta
probarlo con archivos reales: `docs/pruebas-pendientes.md` §10 undecies.

### fix(paquete-meta4): el paquete incompleto no se controla, y lo que no se sabe cómo guarda Meta4 se avisa — 2026-12-24

Sexta tanda de correcciones de la auditoría del código (D-144). **Un paquete ya corrido puede dar distinto al volver a correrlo.**

**Al cargar el paquete:**
- **Una tabla cortada o vacía se dice en rojo** («El paquete no llegó entero») y los controles que la usan no corren. Antes corrían con
  lo que había y podían salir en verde.
- **Dos carpetas juntas** no se cargan. Un error de carga queda escrito, con el paquete que sigue puesto.
- **El mismo número en dos sociedades** se avisa e impide el verde, porque sus datos se tomaron juntos. No se avisa en Parámetros, que no cuenta
  legajos, ni cuando es un pase de una sociedad a la otra.
- **Corrido empresa por empresa,** el inicio ya no tapa el rojo de una con el verde de otra.

**Control por control:**
- **Variación de netos:** el aguinaldo normal ya no hace parecer que el neto habitual bajó. Marca también si los haberes habituales
  varían más del umbral aunque el neto no se mueva. Lo que el aguinaldo subió de aportes y Ganancias se comprueba en cada legajo; un
  descuento nuevo se sigue viendo. La baja con reingreso en el mes ya no queda afuera, y se avisa.
- **Datos bancarios:** mira el dato vigente al cierre del mes. Antes, quien cambió de cuenta después salía sin dato de pago.
- **Dotación:** un anticipo o una final sueltos a fin de mes ya no corren la fecha desde la que se cuentan las altas. Quien se fue, volvió y
  no se liquidó sale a revisar, y no como pase.
- **Vacaciones:** los días descontados y devueltos en otra paga se avisan como posible anulación.
- **Sobregiros:** el viejo que no se terminó de recuperar dice «Queda deuda», cuánto falta y desde qué mes. Lo posterior al mes no cuenta.
- **Vencimientos:** sin contratos para mirar no sale en verde.
- **Aportes sobre SAC:** los días del semestre repetidos en dos pagas salen «A confirmar».
- **SIRADIG y Cargas de familia:** con varias importaciones vale la última. El hijo de 18 a 24 importado igual que en ARCA ya no se marca.
- **Contabilidad desglosada:** el contabilizado sin ninguna paga sale para revisar. Antes se contaba como de otra empresa. Las
  líneas del asiento sin legajo se cuentan aparte.
- **Ausentismo:** la licencia que cruza de mes se compara en todos los meses que toca. Si el mes cierra pero en total se liquidó más
  que lo cargado, avisa en amarillo.
- **Planilla del cliente:** avisa la hoja con datos que no se leyó y la novedad sin legajo.
- **Acreditación bancaria:** avisa si el archivo del banco parece de otro mes, y lee bien el Excel que en realidad es una página web
  y el TXT de Santander que perdió los espacios del final.

Tests: `tests/meta4Paquete*.test.js` y `tests/e2e/paqueteMeta4Uso.spec.js`, con datos inventados. Falta probarlo con paquetes reales:
`docs/pruebas-pendientes.md` §10 decies.

### fix(archivos): se avisa el archivo de otro mes, de otra empresa o subido dos veces — 2026-12-24

Quinta tanda de correcciones de la auditoría del código (D-143).
- **Tabulado de Axton:** si dice ser de otro mes, o de una empresa que no parece la del cliente, avisa en el Paso 2, al ejecutar y arriba
  del resultado. Se puede seguir y no cambia el color. El Tabulado de Meta4 no trae ese dato.
- **Acreditaciones, Asiento Piano, Desglosada (COTY) y Novedades vs Liquidación:** con un archivo de otro mes no salen en verde. En
  Acreditaciones el mes se deduce de las fechas de pago, y el aviso dice que «parece» de otro mes.
- **El mismo archivo dos veces** se detecta aunque tenga el mismo nombre.
- **Acumuladores Ganancias:** dos archivos del mismo mes no dejan correr; antes se sumaban y la doceava salía al doble. Si son de
  empresas distintas, se tilda «Es del mismo mes, pero de otra empresa» y el resultado suma la columna Empresa. El
  mismo crudo cargado en dos meses distintos tampoco deja correr.
- **Una columna guardada que el archivo ya no trae** se vuelve a buscar. Si no aparece, el campo queda vacío y dice cuál era.
- **Dos columnas que pueden ser el mismo concepto:** la app no elige, te lo pregunta.
- **Rendimiento vs Asiento, clasificación por cuenta:** antes de guardar nombra las líneas que no entendió, «Restaurar» pide confirmar y
  una cuenta en dos categorías se avisa.
- Tests: `tests/e2e/tabuladoDeOtroMes.spec.js`, `tests/contaMerge.test.js` y `tests/staleTabConfig.test.js`, con datos inventados. Falta
  probarlo con archivos reales: `docs/pruebas-pendientes.md` §10 nonies.

### fix(lectura): un importe que no se puede leer queda sin dato y se avisa, en vez de valer cero — 2026-12-24

Cuarta tanda de correcciones de la auditoría del código (D-143). **Un archivo ya corrido puede dar distinto al volver a correrlo.**
- **En todos los controles:** el importe con el menos al final («1.234,56-») o sin centavos («500.-») se lee bien. Un `#N/D`, una fecha o un texto con números no
  se convierte: el aviso dice cuántos son y en qué celdas. Si el libro tiene varias hojas con datos, dice cuál se leyó y si está oculta.
- **Neteo del asiento de Marval:** un `#N/D` en el Debe o el Haber ya no pasa como vacío: frena. En la cuenta contable, dice en qué fila está.
  Un importe como «1.234», sin decimales, sigue frenando por ambiguo.
- **Acreditaciones:** cierra contra la fila de total de Axton («Total General» o «Total»), no contra la suma de lo leído. Sin esa fila sale en
  amarillo. El `.xls`
  tal como baja de Axton se lee bien.
- **Acumuladores Ganancias:** con un importe ilegible, el concepto y el SAC teórico salen vacíos en el Excel y el legajo queda «Sin
  comparar». También lee el `.xls` de Axton.
- **Importador de Novedades:** «5 HS 100%» ya no entra como 5100, y el `#N/D` ya no se toma como vacío: quedan afuera, con su celda. Dos
  columnas con el mismo código se suman y se avisa. Ya no se pierde una columna de concepto sin código numérico.
- **Rendimiento vs Asiento:** un importe ilegible deja ese rubro y el costo total sin comparar en ese centro.
- **Asiento Piano y Desglosada (COTY):** el Totales de Concepto vuelto a guardar como `.xlsx` se lee bien.
- **Tabulado:** acepta legajos con letras y avisa las filas que no son ni un legajo ni un total. El de Axton avisa también los importes
  ilegibles, con su celda. El de Axton con cantidad e importe por
  concepto se rechaza con un error donde sólo se esperaban importes.
- Tests: `tests/lecturaComun.test.js` y los de cada control, con datos inventados. Falta probarlo con archivos reales:
  `docs/pruebas-pendientes.md` §10 nonies.

### feat(resultados): modo revisión, una diferencia por vez y lo decidido queda guardado — 2026-12-24

Decimocuarto paso del rediseño (D-139).
- **«Empezar a revisar»** en el veredicto abre las diferencias de a una, con cuatro respuestas: corregir en el sistema, está bien, preguntar
  al cliente o dejar para después. Se responde con el mouse o con las teclas 1 a 4; la Z deshace.
- Un motivo que se repite es una sola respuesta para todos sus legajos. Cada caso suelto es otra.
- Lo respondido, con su nota, se guarda con la corrida: podés cerrar y seguir después. Al correr de nuevo el mes, si aparece la
  misma diferencia se muestra qué habías respondido, sin darlo por respondido.
- El Excel de la corrida suma la hoja «Decisiones», sin nombres de empleados.
- Si quedan decisiones sin resolver, «Marcar como revisado» pregunta antes.
- **De paso:** al ir a un bloque de los resultados ya no se corre la barra de arriba.

### feat(estado-mensual): el año entero de un cliente sin desplazarse — 2026-12-24

Decimotercer paso del rediseño (D-166).
- Los controles van en renglones y los doce meses en columnas. Aparecen los que ese cliente corrió alguna vez; los demás se nombran abajo.
- El número de cada celda es cuántos no cerraron y el color es el de siempre, con el mismo umbral. Un toque abre esa corrida.
- Un mes que tiene sólo un borrador se ve con borde punteado: hay algo corrido y falta marcarlo como revisado.
- Una frase dice cómo cerró el último mes y cuál fue el peor del año. Se puede dejar sólo los controles que tuvieron diferencias.

### fix(datos): la configuración compartida no lleva datos de empleados, y las librerías quedan con versión fija — 2026-12-24

Tercera tanda de correcciones de la auditoría del código (D-142).

**Para el analista:**
- **«Datos ▾» → Restaurar** dice cuántos clientes y corridas trae el respaldo y de qué fecha, y compara con lo que hay en el
  navegador. Antes de reemplazar baja solo un respaldo de lo actual, así se puede volver atrás. Un archivo incompleto, de una
  versión vieja o de una más nueva que la app abierta no se restaura, y dice por qué.
- **«Datos ▾» → Respaldo** avisa, antes de bajarlo, que lleva los datos de los empleados de todos los clientes.
- **Al aplicar una configuración compartida** quedan como estaban los legajos y mails que cargaste vos: los legajos de otra área de
  Rendimiento vs Asiento, los jubilados del Control de Netos y el mail de contacto del PAF de GSMA. Se cargan en cada navegador.
- **Si no carga una librería,** el aviso queda fijo arriba y dice qué hacer.

**Para quien administra la configuración:**
- **Exportar desde `#/admin`** muestra los motivos escritos a mano para revisarlos antes de bajar el archivo, que sale sin
  legajos ni mails.
- El archivo conserva las notas, los datos que la app no usa (complejidad, fecha de migración) y los clientes ocultos que ya
  estaban publicados. Que alguien oculte un cliente en su navegador no se lo oculta al resto.
- **Contraseña olvidada:** la entrada de `#/admin` permite volver a la de arranque. No viaja en el respaldo. Si la página no está
  abierta con https, lo dice.
- Si un archivo trae una dotación que no es un número, queda vacía y se avisa.

**Por dentro:** las librerías entran con versión exacta y `index.html` lleva una política de seguridad. El chequeo de datos revisa cada
commit que se sube, y frena también documentos, comprimidos, DNI y respaldos de la app. `npm run servir:local` ya sirve ExcelJS sin
interceptarlo. Tests: `tests/libreriasCdn.test.js` y `tests/e2e/politicaSeguridad.spec.js`, con datos inventados. Falta probarlo en
una PC de la oficina: `docs/pruebas-pendientes.md` §10 octies.

### feat(asistente): los controles del mes pasado ya vienen marcados y cada resultado se abre apenas termina — 2026-12-24

Duodécimo paso del rediseño (D-164).
- **Paso 1:** vienen marcados los controles que corriste la última vez y dice de qué mes son. Con un toque marcás todos o ninguno.
- Los controles están agrupados por lo que miran, en un renglón cada uno, con una frase sin nombres de columnas.
- **Al ejecutar:** cada control se puede abrir apenas termina, sin esperar a los demás. Lo que abriste sigue abierto cuando termina la corrida.

### feat(inicio): con quién seguís, los últimos seis meses y un solo botón por cliente — 2026-12-24

Undécimo paso del rediseño (D-163).
- Cada fila del inicio dice con palabras cómo está el mes («2 controles con diferencias, 1 sin controlar») y tiene un botón con lo que
  sigue: empezar, seguir revisando o ver los resultados. Lo demás está en «⋯».
- Seis cuadraditos por cliente dicen cómo cerraron los últimos meses. Se completan solos después de que aparece la lista.
- Arriba se filtra por «Para empezar», «En revisión» y «Cerrados», con cuántos hay de cada uno, y se busca por nombre.
- Al crear un cliente se ve con qué código queda y avisa si ya hay uno que se llama casi igual, también entre los ocultos. El sistema
  de liquidación está a la vista. Se cierra con Escape.
- «Detalles del run»: los botones ya no se salen del recuadro.

### feat(admin): toda la cartera en una tabla, qué cambió sin publicar y qué pasa si subís el monto — 2026-12-24

Décimo paso del rediseño (D-162).
- El modo admin abre con una tabla de todos los clientes: cuántos controles ve cada uno, cuántos paneles tienen configuración propia y
  qué queda para mirar. Se toca un cliente y se edita debajo, como antes.
- Arriba dice qué cambió desde la última configuración publicada, con nombre: clientes nuevos, datos y controles. El botón que baja
  el archivo para el equipo está ahí mismo.
- Al escribir el monto de diferencia de un cliente se ve qué habría marcado la última corrida con ese número, y avisa si varios de los
  que dejarían de verse tienen la misma diferencia. No guarda nada hasta apretar «Guardar cliente».
- Clasificación por cuenta contable: las listas largas de códigos se leen enteras.

### fix(corridas): lo que se ve es de esta corrida, de este cliente y de este mes — 2026-12-24

Segunda tanda de correcciones de la auditoría del código (D-141). **En el inicio, un mes ya corrido puede cambiar de color.**
- **Inicio:** el color del mes junta el último resultado de cada control, aunque se hayan corrido en días distintos. Antes miraba
  una sola corrida: correr después otro control podía tapar un rojo. Repetir en borrador un control que quedó definitivo con
  diferencias no mejora el mes hasta marcar la corrida nueva; si da peor, se ve enseguida.
- **Botón «Resultados»:** abre la corrida que explica el color del mes que estás mirando. Antes abría la última del cliente,
  aunque fuera de otro mes. Si el mes no tiene corridas, queda apagado.
- **«Estado mensual»:** tienen columna todos los controles que se le ofrecen al cliente, también los que arman un archivo y los de
  Variaciones. «Generar Reporte» de Brutos, GS Pers y NR aparece sólo si hay una corrida para mostrar.
- **Un control que se rompe ya no corta la corrida:** queda «Sin controlar», dice qué hacer, y los demás se guardan.
- **Si a una corrida le falta el resultado de algún control elegido**, lo nombra arriba y no dice «Listo para liberar».
- **La corrida se guarda entera o no se guarda.** Si el navegador se queda sin espacio, dice cómo hacer lugar. Antes podía quedar
  una corrida vacía tapando la anterior.
- **Se puede borrar una corrida en borrador**, desde «Detalles del run». Una definitiva primero se vuelve a borrador.
- **Ejecución rápida:** si volvés a cambiar un archivo, hay que correr de nuevo. Antes «Siguiente» mostraba el resultado de los
  archivos anteriores.
- **Cambiar de cliente con una corrida en curso:** termina y se guarda en su cliente, sin aparecer en la pantalla del otro. Las
  flechas del teclado del cliente anterior ya no mueven los pasos del nuevo.
- **«Volver a la configuración»** trae el Tabulado con que se corrió. Antes podía traer el último cargado, de otro mes.
- **Un resultado guardado por una versión vieja que ya no se puede leer** no impide abrir los demás: sale «Sin controlar».
- **Evolución mes a mes:** de cada control toma el resultado definitivo de cada mes, aunque estén en corridas distintas.
- **«Exportar corrida»** dice «Definitivo» si la marcaste antes de exportar. Antes decía el estado de cuando abriste la pantalla.
- **Un Tabulado cargado justo antes de que venciera el anterior** ya no se borra al minuto.
- Al guardar, la app le pide al navegador que no borre los datos por su cuenta cuando le falta lugar. Alguno puede preguntarlo.
- La Guía suma cómo borrar una corrida y qué hacer si el navegador se queda sin espacio.
- Tests: `tests/runCompleteness.test.js`, `tests/controlRunStorage.test.js`, `tests/e2e/corridaVigente.spec.js` y
  `tests/e2e/corridaIncompleta.spec.js`, con datos inventados. Falta probarlo con archivos reales: `docs/pruebas-pendientes.md`
  §10 septies.

### feat(resultados): el recorrido de cada novedad, la ficha antes de mandar un archivo y el recibo de dos columnas — 2026-12-24

Noveno paso del rediseño (D-161). Con esto están todas las vistas por tipo de control que Willy aprobó.
- Novedades: un cuadradito por novedad en cada paso (la pidió el cliente, se cargó, se liquidó), uniendo los controles de la misma
  corrida. Debajo, las que se perdieron en cada paso, con sus legajos. En Axton, del importador a la liquidación.
- Los controles que arman un archivo dicen, antes de mandarlo, qué quedó para mirar: legajos sin fecha de alta, columnas vacías,
  totales de control y los avisos del propio control.
- Control de Netos: la ficha es un solo recibo con «Debería ser», «Salió» y «Diferencia». Si un renglón explica al centavo lo que
  falta, lo marca y dice por qué.
- Control de Netos: la ficha ya no dice que no se cargó el Tabulado del mes anterior cuando el legajo no estaba en él, ni manda a
  mirar sólo las retenciones cuando puede faltar declarar un concepto.

### feat(resultados): una vista para lo que cada control tiene de distinto — 2026-12-24

Octavo paso del rediseño (D-160).
- Cruces por concepto y Control de Netos: «De dónde sale la diferencia» se abre por concepto, a su propia escala.
- Rendimiento por centro de costo: la grilla de centros con diferencia, con los pares que se compensan. Una celda sin un lado dice
  «sin comparar».
- Asientos que no cierran: las tres pruebas de la calculadora (el importe exacto, la mitad, dos dígitos cambiados).
- Variación de netos: la nómina en una franja y el corte para probarlo ahí mismo. Se puede guardar para el cliente.
- Dotación: la cuenta de un mes al otro, paso por paso.
- Vencimientos y acreditaciones: el calendario del mes, con fines de semana y feriados de fecha fija.
- El mapa de la nómina ya no aparece en Dotación, que guarda sólo los movimientos, ni cuenta los egresos en Variación de netos.

### feat(resultados): dónde caen las diferencias, qué forma tienen, y un resumen para pegar — 2026-12-24

Séptimo paso del rediseño (D-138).
- Al pie de «Por qué hay diferencias», plegado: el mapa de la nómina (un cuadradito por legajo) y el gráfico de cada diferencia
  según el importe del que sale. Los dos siguen al motivo elegido; el mapa dice si sus legajos caen juntos o repartidos.
- Al final del tablero, «Resumen para pegar en Teams o en un mail»: cómo dio cada control, qué cambió contra la corrida anterior y
  si está en revisión. Sin legajos, nombres ni importes. La app no lo manda a ningún lado.

### feat(paquete-meta4): la pantalla del paquete, corta y con el botón a la vista — 2026-12-24

Sexto paso del rediseño (D-137).
- Una sola zona para soltar todo lo del mes: la carpeta, la planilla del cliente, el archivo del banco y el ZIP de ARCA, juntos o
  de a uno. Si la app no sabe qué es un archivo, pregunta. Soltar un archivo suelto ya no reemplaza el paquete.
- El paquete se resume en un renglón; las tablas quedan detrás de «Ver qué trae».
- Los controles van en cuatro grupos: te piden algo, corren con una salvedad, listos y no se pueden. Lo completo va plegado, y
  cada control que espera un archivo tiene su botón «Elegir archivo».
- La barra de correr queda siempre abajo y dice cuántos corren, cuántos esperan algo y cuántos no se pueden.
- Un control tildado que sigue esperando un archivo entra a la corrida como «sin controlar». Antes no aparecía en ningún lado.
- Tildar un control ya no vuelve la pantalla arriba.

### fix(controles): el verde sólo sale si de verdad se comparó — 2026-12-24

Primera tanda de correcciones de la auditoría del código (D-140). **Al reabrir una corrida vieja puede cambiar de color.**
- **Quien está en un solo archivo cuenta como diferencia** y se lista diciendo de qué lado falta. Antes, el empleado que
  liquidó y no estaba en el reporte no aparecía en ningún lado. Vale para Brutos, GS Pers, NR, los tres de Rendimiento y EE x
  CATEG, que ya lo contaba.
- **Si algo quedó sin comparar, no sale verde:** amarillo si se comparó una parte y «Sin controlar» si no se comparó nada,
  con el motivo en el titular. Con el archivo de otra empresa dice que nadie coincide y qué revisar.
- **Brutos, GS Pers y NR:** el porcentaje se mide sobre los empleados que tienen el concepto: puede dar rojo donde antes daba
  amarillo. La Planilla suma la columna «Falta en». Una corrida vieja de NR ya no impide abrir la pantalla.
- **EE x CATEG:** dice qué campo no se comparó por falta de columna. Las bajas que todavía liquidan no entran en la diferencia
  neta. La fecha de alta ya no sale un día antes.
- **Control de Netos:** amarillo si la mitad o más de una categoría tiene el básico fuera de la escala (señal de paritaria sin
  aplicar), si hay básicos sin verificar, un legajo sin neto o una empresa que no se pudo leer. Un básico suelto fuera de
  escala se informa sin cambiar el color: suele ser un sueldo proporcional. Cada Tabulado usa su propia columna de legajo, y el
  mes anterior se compara sólo contra la primera empresa.
- **Variación entre quincenas (POP):** los legajos que están en un solo archivo quedan sin comparar e impiden el verde.
- **Rendimiento vs Tabulado y vs Asiento:** avisan qué columna del reporte falta indicar, y ahí el costo total tampoco se
  compara. Informan si el COSTO TOTAL del reporte no es la suma de sus columnas. En vs Asiento, los centros que están sólo en
  la Contabilidad pasan a la misma Planilla. En vs Tabulado ya no se pierden importes de un centro que viene a veces con
  código y a veces sólo con nombre, y avisa si hay liquidado sin centro de costo. En vs Asiento, el Excel lista y suma los
  mismos centros que la pantalla.
- **Rendimiento x EE:** un Costo Total vacío o ilegible impide el verde. Con un solo Tabulado, el legajo del reporte que falta
  ahí queda sin comparar, porque puede ser de la otra empresa.
- **Novedades (importador y vs Liquidación):** un valor ilegible, una fila sin legajo o una columna sin código impiden el
  verde. Un total al pie de la planilla se reconoce y no molesta.
- **Asientos de Piano, FINADIET y Desglosada:** una fila con cuenta y sin importe legible impide el verde, porque el asiento
  cierra igual sin ella; en FINADIET, también un importe de Resultado sin centro de costo. Los conceptos sin cuenta se listan
  en pantalla con su importe, sin cambiar el color. El archivo del asiento no cambia.
- **GTN GSMA:** amarillo con un solo empleado sin ER Net Paid; antes, sólo si faltaba el de todos.
- **Dotación (Paquete Meta4):** marca el alta del mes que no cobró, y la cuenta del mes deja de cuadrar.
- **Paso 2:** si una columna guardada de Brutos, GS Pers o NR ya no está en el Tabulado, la nombra y no deja avanzar hasta
  elegir otra o marcar «⊘». Un espacio de más en el título ya no hace leer la columna vacía, y un archivo donde ninguna fila
  trae legajo corta con un error.
- **Carga de archivos:** los avisos del lector se leen enteros; antes decía sólo «1 aviso(s)».
- La Guía y las dudas frecuentes dicen lo que pasa ahora.
- Tests: `tests/verdeSoloSiComparo.test.js` (falla si un control nuevo no se prueba ahí), `tests/nrControl.test.js` y
  `tests/filasPorTitulo.test.js`. Falta probarlo con archivos reales: `docs/pruebas-pendientes.md` §10 sexies.

### feat(resultados): qué se arregló desde la última corrida — 2026-12-24

Quinto paso del rediseño (D-136). Aparece al correr de nuevo el mismo cliente y período.
- Una barra y una frase dicen cuántos se corrigieron, cuántos siguen y cuántos son nuevos. Los nuevos van primero: puede ser algo
  que se rompió al corregir. Tocando un legajo se lo ve en el Detalle.
- «Corregido» se dice sólo si la cuenta se volvió a hacer y cierra. El que no vino en el archivo o no se pudo comparar sale como
  «ya no se marca». Hoy lo pueden comprobar Brutos, GS Pers, NR, Rendimiento x EE, Control de Netos, GTN y Variación de netos.
- Un mapa con un cuadradito por legajo muestra la corrida anterior o ésta. Con varios controles se puede abrir control por control.
- Si entre las dos cambió el monto mínimo o los parámetros del cliente, se avisa.
- El color anterior de cada control ahora se toma de la misma empresa: antes, en una base con varias, se podía comparar con otra.

### feat(herramientas): comparar dos versiones de los controles antes de subir un cambio — 2026-12-24

D-151. `scripts/comparar-versiones.mjs` corre los controles del Paquete Meta4 con la versión publicada y con la nueva
sobre los mismos paquetes, y arma un Excel con lo que cambió: legajos que se marcan ahora, los que dejaron de marcarse y qué
dato es distinto. Lo que ningún paquete llegó a probar sale como SIN PROBAR. No cambia nada de la app.

### feat(resultados): controles por estado y cada legajo con sus controles — 2026-12-24

Cuarto paso del rediseño (D-135). Se ve cuando la corrida tiene más de un control.
- Las tarjetas van en grupos: con diferencias, sin controlar, sin diferencias y no comparan. Los dos últimos quedan plegados en
  una línea, así con 21 controles se ve primero lo que hay que mirar.
- «Legajos por control» muestra cada legajo una sola vez, con un cuadradito por control. Reemplaza a la lista que sólo decía en
  cuántos controles salía y mostraba importes en 0,00.
- Al tocar un legajo se abre un panel con lo que marcó cada control y su motivo, y de ahí se va al Detalle.

### feat(config): la configuración publicada llega sola a cada analista — 2026-12-24

D-150. Antes, si se corregía un parámetro de un cliente, a quien ya había importado la cartera no le llegaba nunca y la app
igual decía tener la versión nueva.
- El inicio avisa cuando hay una configuración nueva (o la cartera, la primera vez) y se aplica con un botón.
- Entra todo lo que el analista no tocó, y se dice qué cambió. Lo que ajustó queda, y si lo publicado trae otro valor se
  nombra en qué control. Al lado de la versión se ve cuántos controles tienen un ajuste propio.
- Desde admin no se puede exportar si falta aplicar la última configuración publicada.
- Importar ya no pisa el monto de diferencia que puso el analista ni duplica los clientes ocultos.

### feat(resultados): por qué hay diferencias, agrupado en motivos — 2026-12-24

Tercer paso del rediseño (D-134). Vale para los 33 controles que cruzan legajos, centros de costo o casos con nombre.
- Debajo del veredicto, «Por qué hay diferencias» junta lo que se repite: los que tienen el mismo porcentaje, el mismo importe,
  un lado en cero o el mismo problema. Cada motivo muestra cuántos legajos explica, y al tocarlo se ven con el total.
- El veredicto dice «18 de 80 legajos con diferencia, pero son 3 motivos y 2 casos sueltos» y suma el botón «Ver los motivos».
- Al tocar un legajo se abre la Planilla del control con ese legajo buscado.
- Con varios controles corridos, los motivos están adentro de la tarjeta de cada uno, en Detalle.
- No cambia qué legajos se marcan, los totales ni los colores.

### feat(ui): una barra más liviana, una sola tipografía e íconos de línea — 2026-12-24

Segundo paso del rediseño (D-133). Vale para todas las pantallas.
- El aviso de privacidad pasa a un renglón de la barra: está siempre a la vista y al tocarlo se abre el texto completo. Antes
  ocupaba 64 píxeles hasta que alguien lo cerraba, y cerrado desaparecía por el resto de la sesión.
- Toda la app usa Plus Jakarta Sans. Antes se mezclaba con Source Sans Pro en la misma pantalla.
- Adentro de un cliente, la barra muestra el nombre del cliente y el período en vez de «Controles Nómina». En los pasos del
  asistente, el nombre ya no queda tapado por los pasos.
- Los emojis de los menús, avisos y cargas de archivo son íconos de línea (`js/ui/icons.js`). El inicio, el estado mensual y el
  asistente todavía tienen algunos: se cambian cuando se rediseñe cada pantalla.

### feat(resultados): planilla con el total alineado y una sola barra — 2026-12-24

Primer paso del rediseño aprobado por Willy (D-132). Vale para todas las planillas de resultados.
- Cada total cae justo debajo de su columna (estaba corrido 12 píxeles) y la fila de TOTAL tiene fondo propio.
- Chips, buscador, cantidad de filas, Ampliar y Exportar entran en un renglón. El aviso «Este filtro arrancó activo…» pasa a
  una línea chica debajo.
- El Exportar de arriba de todo se llama ahora «Exportar corrida», para no confundirlo con el de la planilla.
- La barrita que compara el tamaño de las diferencias se ve mejor.
- El encabezado y el total quedan opacos al bajar: ya no se leen los importes a través.
- Con dotaciones muy grandes (más de 125.000 celdas de diferencia) la planilla ya no sale en blanco.

### feat(paquete-meta4): Variación de netos marca desde el 10 %, ajustable por cliente — 2026-12-24

Decisión de Willy al revisar el mockup de resultados (D-131). Antes marcaba desde el 20 %. El porcentaje se cambia en
"Parámetros del cliente", para todo el cliente o por empresa, y sale en el resultado cuando no es el de siempre. Las
corridas ya guardadas no cambian. El script de Python sigue en 20 %.

### feat(guia): paso a paso animado de cada control y dudas frecuentes, dentro de la app — 2026-12-24

Pedido de Willy: «un paso a paso tipo video de cómo ejecutar cada control y una guía para ayudar al equipo». Botón
**«▶ Guía»** en la barra de arriba, al lado de cada control (Paso 1 y Paquete Meta4) y adentro de la tarjeta de resultados.
- Se abre encima de la pantalla, sin perder los archivos cargados. Los 47 controles visibles tienen su paso a paso con
  play, pausa, subtítulos y voz (la de Windows, si hay una en español instalada), un ejemplo con números inventados, qué
  hacer si marca algo y qué **no** mira ese control. Más 29 dudas frecuentes y un buscador.
- Las pantallas son dibujos, no capturas (D-130): si cambia la app se tocan en `js/guide/screens.js` y sirve para todos.
- Se corrigieron los textos viejos de `description` y `help` del registry que ya no decían lo que hace el código (18 → 19
  conceptos de NR, «no aplica» → amarillo, el orden de los pasos del paquete, entre otros) y el popover «?».
- El contenido lo revisaron seis auditores contra el código. No lo usó todavía ningún analista.
- Tests: `tests/guide.test.js` (falla si un control nuevo no tiene su guía) y `tests/e2e/guia.spec.js`.

### fix(rend-vs-asiento): el FAL se ve también en la Planilla — 2026-12-23

La diferencia del FAL estaba sólo en la solapa Resumen, y la app reabre la última solapa usada: quien trabaja en la
Planilla no la veía en pantalla y la encontraba recién en el Excel. Ahora sale también arriba de la tabla de la Planilla,
con los dos totales. El cruce se corrió en la app con la Contabilidad real de 12-2026 y dio 0,00.

### feat(rend-vs-asiento): el FAL se compara por total, y se corrige la agrupación por defecto de Rendimiento — 2026-12-23

Pregunta de la analista de Marval: Rendimiento vs Asiento daba sin diferencias y no miraba la columna FAL.
- **FAL por total** (D-129): la columna FAL del Rendimiento contra Debe − Haber del concepto 6097 en la cuenta 1230013.
  La cuenta y el concepto se cambian en el Paso 2. Si un solo lado lo trae, avisa en vez de restar contra cero; con
  diferencia o sin comparar, no sale en verde. El Excel suma la hoja "FAL". El lector de la Contabilidad ya no pierde las
  filas sin centro de costo: las deja sumadas por cuenta y concepto.
- **Agrupación por defecto** (D-128), en Rendimiento vs Tabulado y Rendimiento x EE: 6110 y 6130 pasan a sumar en Cargas,
  6165 y 6166 restan, y 4089 y 4899 entran en Precio. Una agrupación ya guardada no cambia: hay que apretar "Restaurar
  defaults" en el Paso 2.
- Verificado con los archivos reales de 12-2026.

### feat(rend-vs-tabu): RETIROS por centro de costo, con el Tabulado de la otra empresa — 2026-12-23

Rendimiento vs Tabulado compara la columna **RETIROS** del reporte (9200 + 9205), igual que Rendimiento x EE (D-127).
- Casillero opcional "Tabulado — la otra empresa (01 o 03)". Con los dos controles en la misma corrida se sube una vez.
- Sin ese Tabulado, los centros de costo con retiros quedan sin comparar (RETIROS y COSTO TOTAL), con aviso.

### feat(rendimiento): columna FAL (concepto 6097) en Rendimiento vs Tabulado y Rendimiento x EE — 2026-12-23

Pedido de Willy. Los dos controles suman el concepto 6097 del Tabulado en una columna **FAL**, entre PROV. CCSS MES y
COSTO TOTAL, y entra en el Costo Total (D-126).
- Por centro de costo se compara contra la columna "FAL" del Reporte de Rendimiento. Un perfil de columnas ya guardado la
  toma solo. Si el Tabulado trae FAL y el reporte no tiene indicada la columna, se avisa y no queda en verde.
- Una agrupación de conceptos guardada o copiada antes se completa con el 6097.
- La descripción de Rendimiento vs Tabulado decía que comparaba RETIROS y no lo hace: corregida. Falta que el equipo
  confirme si hay que sumarlo.

### feat(gtn-gsma): Payroll Authorisation Form (PAF) en el GTN y en PDF — 2026-12-18

Pedido de Gaby a Willy (17/12/2026). El PAF que se armaba a mano todos los meses sale del GTN GSMA:
- Hoja nueva `Payroll Authorisation` dentro del GTN, con el formato del PAF de Meta4 y fórmulas contra la hoja GSMA
  (Net Pay de la fila de totales, tipo de cambio de BB4, aportes y contribuciones más la detracción, Income Tax más la
  columna sin título). Funding Date y Due Date quedan en blanco. Las fórmulas siguen la cantidad de empleados.
- El mail de contacto de activpayroll del encabezado no está en el código (repo público): se carga en la config de GSMA, en
  el Paso 2, y el Resumen avisa si falta.
- Export nuevo "PAF para firmar (.pdf)": `7_AAAA_MM_PAF.pdf`, una página A4, armado con jsPDF (D-125).
- En el Resumen, la sección "Payroll Authorisation Form (PAF)" con cada línea, su importe y la celda de donde sale.
- El cuadro AW1:BB10, la hoja y el PDF usan la misma cuenta. Verificado contra el PAF de prueba de 12/2026: mismo texto
  e importes. Falta la prueba con el Tabulado real de 12/2026. Tests: `tests/gtnGsmaControl.test.js` (16 nuevos).

### feat(planilla-perfumistas): planilla del Sindicato de Perfumistas para COTY, desde el Tabulado de Axton — 2026-12-15

Pedido de Willy (ticket TKT-05031). Tarjeta nueva de COTY en "Generar Reporte": el analista sube el Tabulado General de
Axton del mes y la app arma la planilla que se sube al portal del Sindicato de Perfumistas, que hasta ahora se copiaba a
mano.
- Toma sólo las filas del convenio 157/91 Perfumistas y suma por legajo (un empleado con dos liquidaciones sale una vez).
  Entran las bajas y los legajos con bruto 0. Cuotas y contribución salen en positivo; un concepto que no vino vale 0 y
  se dice.
- Avisos que no frenan la descarga: S.A.C. con cuota sindical pero sin el 600004, un concepto 28xx de aguinaldo fuera de
  la columna S.A.C., y legajos sin categoría, ingreso o CUIL (la celda queda vacía, no se completa con otro dato).
- Resumen con los totales de control de la planilla contra el Tabulado filtrado, y la planilla en la vista estándar.
- El archivo es un `.xls` (Excel 97-2003) igual al que acepta el portal: hojas Datos y Ayuda, encabezado amarillo en
  negrita. Lo escribe la app con un armador propio de BIFF8 (`js/exports/xlsBiff8.js`), porque SheetJS no escribe estilos.
- Verificado con el Tabulado real de 11-2026 (51 legajos, totales iguales a la planilla armada con el script). Tests:
  `tests/planillaPerfumistasControl.test.js` y `tests/e2e/planillaPerfumistas.spec.js`, con datos inventados.

### fix(reporte-oxbow): la explicación por ART fijo tolera hasta $ 1,00, como cada grupo — 2026-12-11

Pedido de Willy. Antes la diferencia de Contribuciones tenía que coincidir al centavo con el ART fijo; un residuo de
redondeo la dejaba en rojo. Ahora se aparta hasta $ 1,00 y sigue saliendo "Explicada" en amarillo. D-121.

### feat(reporte-oxbow): control "Reporte Oxbow — Controlar" para COPETRO, el validador HTML suelto adentro de la app — 2026-12-10

Porta a la app el "Validador Reporte Oxbow" (HTML suelto) que usaba el equipo. Sólo lo ve COPETRO, sin Tabulado. El
analista sube el CSV del reporte Oxbow (el crudo de Meta4 o el archivo final) y la app lo compara contra los tres totales
de la preliquidación de Meta4, abierto por grupo según la columna Party: Haberes, Retenciones y Contribuciones. Fiscal
Credit y OSDE Plan Difference se apartan solos del cierre y se muestran aparte. Además revisa el formato del CSV (20
columnas, UTF-8, fechas, períodos, Debit contra Credit, conceptos sin nombre en inglés y ceros a la izquierda). Un grupo
cierra con hasta $ 1,00 de diferencia, como el validador original.
- Los totales de la preli se leen del PDF de la preli ("Liquidación TOTAL" o "TOTALES"): se sube en el Paso 2 y los tres
  campos se completan solos. Si el PDF no se puede leer, el error dice qué se esperaba y qué se encontró, y los totales se
  tipean. Si el PDF es de otro mes que la corrida, o de una quincena, sale una advertencia y no frena. D-122.
- Si la diferencia de Contribuciones coincide al centavo con el ART fijo de uno o más períodos completos, el grupo sale
  "Explicada: ART fijo" en amarillo y no en rojo. D-121.
- El semáforo cuenta los tres grupos del cierre ("grupos del cierre" en el resumen). D-124.
- La zona de carga del Paso 2 para este archivo acepta `.csv` y los textos dicen "archivo .csv" en vez de "Excel (.xlsx)"; para
  el resto de los archivos los textos son los mismos de siempre. D-124.
- El lector de PDF (pdf.js) se descarga recién al subir un PDF; sin conexión el cartel dice que tipees los totales. D-123.

### refactor(excel): todo Excel se abre con `leerLibro()`, y un test frena el `XLSX.read` suelto — 2026-12-10

Pedido de Guille: lo del .xls HTML de Axton tiene que valer para todos los archivos, los de hoy y los que se sumen. Los 27
lectores de `js/` (Tabulado, Totales de Concepto, Brutos, NR, CONTA, Acreditaciones, planillas del paquete Meta4, etc.)
pasan por `js/utils/leerExcel.js`; un .xlsx o .xls binario se lee con las mismas opciones de antes. `tests/leerExcelUnico.test.js`
falla si un archivo nuevo llama a `XLSX.read` por su cuenta. Regla en CLAUDE.md y en la skill `nuevo-control`. D-120.

### fix(tabulado-axton): el .xls de Axton que es HTML sin `<html>` se lee como tabla, y el error de "no encontré Legajo" dice qué encontró — 2026-12-10

D-120. GSMA no cargaba el Tabulado de noviembre: «No encontré la fila de encabezados… Hojas del archivo: "Sheet1"», con la
columna Legajo a la vista. El export de Axton venía como HTML sin `<html>` ni `<body>` (un banner y una `<table>`) y
SheetJS lo leía como texto plano, con "Legajo" pegado a las etiquetas. Ahora `leerLibro()` lo envuelve y lo lee como
tabla; el banner pasa a fila 1 (de ahí salen reporte y período) y las celdas quedan como texto, porque SheetJS leía
«1.000,25» como 1,00025 (también en el HTML que sí trae `<html>`, donde pasaba hace tiempo). Cuando igual no aparece "Legajo", el error nombra el rango de cada hoja y los encabezados de sus
primeras filas (una fila de datos no se muestra). Lo usan todos los controles que leen el Tabulado de Axton (N2, GTN GSMA).

### fix(paquete-meta4): Contribuciones entiende los retroactivos pagados con el mes (ART e INACAP) — 2026-12-09

Detalle en la spec del importador §15.19. Dos falsos positivos de la tanda 5:
- ART variable: la base de un retroactivo pagado el mismo día, con otra imputación y sin ART propia, se suma a la base de
  la paga que liquida la ART (PGI noviembre).
- Valor fijo con fórmula "valor menos lo ya pagado" (INACAP de TIM): se compara lo pagado con la imputación de la paga
  contra el valor vigente en el mes imputado, no cada paga contra el valor a la fecha de pago (65 legajos de TIM
  noviembre).

### fix(paquete-meta4): Variación de netos no marca al legajo que sube sólo por el SAC, un retroactivo o un no habitual — 2026-12-09

Decisión de Guille (D-119, spec del importador §15.18). Manda la variación sin retroactivos, anticipos cubiertos ni no
habituales; si sólo pasa el umbral el neto entero, el legajo queda informado como «explicado» y no se marca. Caso TIM junio
2026: 166 legajos marcados, 156 por el aguinaldo.

### fix(paquete-meta4): Contribuciones lee las ramas de la base de una fórmula en vez de descartarla — 2026-12-09

Detalle en la spec del importador §15.17. La corrección anterior (descartar toda fórmula con más de una asignación a la
base) arreglaba la ART de TIM pero marcaba 639 legajos de Sportline (base general y otra por convenio) y dejaba sin
controlar la cuota FAECYS de TIM (base que se completa en dos líneas).
- La base se lee como ramas: la asignación dentro de un "si" suma una rama, la de afuera reemplaza, y "base = base + …"
  completa la que venía. Una paga es igual si cierra con alguna; si no, se informa contra la más cercana.
- Si una rama usa términos que no son conceptos y la paga no cierra con las otras, no se recalcula: se cuenta en la nota
  y la parte queda «con menos».

### fix(paquete-meta4): Contribuciones no lee como base única una fórmula con base condicional, ni compara el total de la ART variable — 2026-12-09

Detalle en la spec del importador §15.17. Caso TIM junio 2026: 170 de 171 legajos marcados con dos filas espejo por
legajo (ART del mes contra la base con SAC, y el total de ART variable contra la base del mes).
- Una fórmula que asigna la base más de una vez ("si … entonces base = … si no base = …") ya no se controla por fórmula:
  el concepto pasa a la base supuesta (remuneración imponible).
- Un concepto cuya fórmula es sólo la suma de otros ("valor = @6093 + @6094 + @6095", el 8852 Total ART Variable) no
  se compara como ART variable.

### feat(paquete-meta4): la tarjeta de cada control, en un renglón, con la explicación plegada (paso 10 del plan de uso) — 2026-12-09

- En la solapa Detalle, la tarjeta de un control del paquete muestra el nombre, cuántos legajos hay para revisar y el
  botón de diferencias. Los criterios, las listas de conceptos y las particularidades del cliente van plegados en
  «Cómo se calculó». Con el paquete de un cliente real cada tarjeta traía siete u ocho párrafos y la pantalla no se podía
  leer.
- Los avisos (lo que corrió con menos, lo que quedó fuera de la cuenta de legajos) siguen a la vista, de a un renglón; el
  texto entero está al pasar el mouse y adentro de «Cómo se calculó».
- El titular de la tarjeta ya no repite el nombre del control ni un aviso que sale debajo. El resumen del control no
  cambia: el Excel y el veredicto siguen leyendo el titular completo.
- Al abrir las diferencias de un control del paquete se ve primero la Planilla (la tabla), salvo que el analista haya
  elegido otra solapa antes.
- Los controles que no son del paquete no cambian. Módulo nuevo `js/ui/controlCardText.js` y prueba
  `tests/controlCardText.test.js`.

### feat(paquete-meta4): etiquetas de estado más grandes y con contraste (paso 7 del plan de uso) — 2026-12-09

- Las etiquetas (`.badge`) usan el tono oscuro de cada color sobre su fondo claro, en lugar del color pleno: el contraste
  pasaba de 2,4 a 3,7 y ahora es de 4,6 o más, en modo claro y en oscuro. Miden 12 px (antes 11).
- La etiqueta de estado de cada control de la pantalla del paquete mide 13 px y lleva un símbolo («!» te pide algo, «✓»
  listo, «–» no puede), para que se entienda sin depender del color. Los cuatro cuadros de arriba (Listos, Listos con
  menos, Necesitan un dato, No pueden) usan los mismos pares.
- Tokens nuevos: `--info-bg` / `--info-tx` para la etiqueta celeste y `--error-badge-tx` para el texto de la etiqueta roja
  (`--error-tx` en modo claro daba 4,3 sobre su fondo y no se toca: lo usan otras pantallas).
- Nueva prueba automática `tests/badgeContrast.test.js`: lee los valores reales de `css/tokens.css`, mide cada par de
  etiqueta en claro y oscuro sobre el fondo de página y el de tarjeta, y falla si alguno baja de 4,5.

### feat(paquete-meta4): los textos de carga y resultados, en idioma del analista (paso 6 del plan de uso) — 2026-12-09

- Salen de la tabla «lo que dice hoy / lo que diría» que se aprobó en el mockup: los 21 controles del paquete ya no llevan
  «(paquete Meta4)» en el nombre; una tabla que no vino dice «No vino en este paquete. Si lo necesitás, pedilo de nuevo en
  monday.»; lo que corre con menos dice «Corre con una salvedad: …» sin hablar del portero; el «No corrió: …» pasa a «Sin
  controlar: …» y el motivo de los dos casos de la tabla (falta el total de haberes / los totales) se dice como el analista.
- La tarjeta ya no repite en cada control «Hallazgos "a revisar": la sugerencia del control va al lado de cada uno». Los
  parámetros del cliente sólo muestran lo que el cliente hace distinto de la regla general; el editor dice «Regla general:
  …» en vez de la clave interna y «norma», y las notas internas («A revisar: se decidió sin …») quedan fuera de la pantalla.
  La marca de la corrida se llama «Marcar como revisado» en todos lados.
- Sin cambios de cálculo. Quedan sin reescribir los otros motivos de «Sin controlar» y la lista «Qué trae» (esa se pliega en
  el paso 12), que no estaban en la tabla aprobada.

### feat(paquete-meta4): «sin controlar» es un estado propio, ni rojo ni aprobado (paso 5 del plan de uso, D-118) — 2026-12-09

- Un control del paquete que no corrió («No corrió: …») o que corrió sin poder comparar a ningún legajo ya no sale en rojo:
  sale «Sin controlar», en gris rayado, en resultados, en la lista de clientes, en el checklist, en la corrida del
  asistente y en el Excel de la corrida. El rojo queda para «hay diferencias».
- El veredicto no dice «Listo para liberar» mientras quede alguno: con diferencias sigue «No liberar» y nombra aparte
  «N sin controlar»; si sólo quedan sin controlar, la franja va en amarillo y el titular dice «Falta controlar». Un control
  sin controlar no cuenta como verde, no suma sus legajos a los totales y no dibuja porcentaje ni historia.
- Lo que el control encontró manda sobre lo que no pudo mirar: legajos marcados o una paga que no balancea siguen en rojo.
- «Marcar como revisado» no cambia. Las tarjetas siguen en el orden de siempre (con los sin controlar después de los rojos).
- Nuevo `semaforo.js`: `summary.sinControlar` → tier `'unchecked'`. Test nuevo `tests/sinControlar.test.js` y prueba de
  pantalla del paso 5. Auditado por un segundo modelo contra el código y en el navegador.

### feat(paquete-meta4): «legajos con diferencia» cuenta cada legajo una sola vez (paso 4 del plan de uso) — 2026-12-09

- El número de arriba de los resultados sumaba control por control: un legajo marcado en tres controles contaba tres veces.
  Ahora cada control del paquete publica quiénes son los legajos que cuenta como «para revisar» (`legajosAlerta`, mismo
  conteo que `conteos.alertas`) y la pantalla cuenta la unión: personas distintas. Si algún amarillo suma legajos que ningún
  rojo tiene, se muestran los dos números («con diferencia» y «tocados por algún rojo»). También aparece, como en los
  controles de Marval, la tarjeta «Legajos que aparecen en varios controles».
- Un control que no cuenta por legajo (el 19, Parámetros con vigencia, cuenta parámetros) queda fuera de ese número y se
  nombra al lado. Si un control con diferencias no dijera quiénes son, la pantalla sigue sumando como antes pero lo dice en el rótulo («con diferencia, sumados por control»), para que nadie lea ese número como personas distintas.
- Las claves se publican sólo si coinciden con el conteo del propio control. Los tests de los 21 controles pasan cada
  corrida por esa regla (`tests/helpers/legajosAlerta.js`); nueva `tests/legajosDistintos.test.js` en la cadena.
- Helper compartido: `legajosDeFilas` (`js/controls/consolidate.js`) y `resumenPorLegajo` (`js/controls/resumenStats.js`).

### feat(paquete-meta4): desde los resultados se vuelve al paquete, con la carpeta y los archivos puestos (paso 3 del plan de uso) — 2026-12-09

- En la corrida de un paquete, «← Volver al paquete» (arriba), «Reconfigurar» y «Ejecutar de nuevo» (en «Detalles del run»)
  ya no llevan al asistente de controles sueltos, que no tiene los controles del paquete: llevan a la pantalla del paquete.
- La pantalla vuelve con lo que se había cargado (carpeta, archivos del período, período, empresas y controles tildados) y
  lo dice en un cartel; se puede sumar el archivo que faltaba y correr de nuevo sin soltar nada. «Ejecutar de nuevo» corre
  otra vez solo. Dura mientras la pestaña siga abierta: está sólo en memoria (`js/ui/paqueteSession.js`), no se guarda en
  disco ni en el navegador, igual que la configuración del asistente. Si se recarga la pestaña, la pantalla abre vacía.
- Las corridas de controles sueltos no cambian.

### fix(paquete-meta4): el chequeo previo de Netos imposibles y Acumuladores negativos mira lo mismo que el control (paso 2 del plan de uso) — 2026-12-09

- Antes la pantalla daba por «listos» a Netos imposibles (17) y a Acumuladores negativos (18) y, al correr, salía «No
  corrió»: el 17 necesita el total «Haberes» con su concepto y su columna en el acumulado, y el 18 necesita columnas de
  totales o de acumulados. Ahora el chequeo previo lo comprueba con la misma función que usa el control y, si falta,
  el control sale «no puede» con ese motivo y avisa que hay que pedir el paquete de nuevo.
- Con un paquete completo no cambia nada. Tests: faltante de haberes, de concepto del total y de totales, y que el motivo
  de la pantalla es el mismo texto que el del control. La carpeta de prueba del 17 ahora trae el concepto que es el total.

### feat(paquete-meta4): la pantalla del paquete nombra los archivos que no usó (paso 1 del plan de uso) — 2026-12-09

- Un archivo suelto dentro de la carpeta que no es del paquete (un PDF, una nota, una planilla) ya no se descarta sin
  decir nada: debajo de «Qué trae» aparece «No usé estos archivos» con el nombre de cada uno y qué hacer si hacía falta.
  Los CSV del paquete que esta versión no usa siguen avisándose en «Qué trae».
- Sin cambios en ningún cálculo. Primer e2e de la pantalla (`tests/e2e/paqueteMeta4Uso.spec.js`) con un paquete
  inventado (`tests/e2e/helpers/paqueteBanfield.js`).

### docs(paquete-meta4): obra social de AYSA en el 02 confirmada — 2026-12-09

- Guille confirmó que la obra social de AYSA en Aportes con tope es 6040 + 6034 + 6044 (D-116, spec §15.16). Deja de
  estar pendiente en ESTADO; queda cargarla en la pantalla del cliente. Sin cambios de código.

### fix(paquete-meta4): revisión del ciclo del 08 y 09/12 — "no aplica" de las planillas, parámetros del 02 a la vista y obra social de AYSA — 2026-12-09

Detalle en la spec del importador §15.16 y en D-116 (corrección).
- **Planilla de novedades (10) y de ausencias (12):** ya no dicen "no aplica" cuando el control no contó nada pero
  quedaron filas con novedades debajo del total sin leer (cliente con "no se leen" cargado). Ese caso sale rojo y dice
  cuántas filas no leyó; vale para cualquier fila sin leer, también si es de otra empresa de la base.
- **Panel de detalle de los controles del paquete:** sin legajos marcados pero con algo fuera de la cuenta de legajos, o
  sin nada comparable, ya no dice "nada para revisar" en verde; dice qué quedó para mirar, igual que la tarjeta.
- **Aportes con tope (02):** los conceptos del total que cargó el cliente (`concepto_total_*`) salen en el resultado
  como "Específico del cliente", igual que el resto de los parámetros (D-110).
- **AYSA:** la obra social del 02 es 6040 + 6034 + 6044. Con 6040 + 6034 faltaba el ANSSAL sobre el SAC y el control
  marcaba a todos los legajos en junio y diciembre (probado con los meses de SAC del paquete real). Cambia el texto de
  ayuda del parámetro; el cálculo no se tocó.
- **Docs:** la tanda del 09/12 fue de 13 controles (01 a 07, 09, 11, 16 a 18 y 22); la spec nombraba además el 08 y el
  12 base. ESTADO al día con el PR 245 y con lo que ya se comparó.

### feat(paquete-meta4): el total de aportes del 02 por cliente es una suma de conceptos — 2026-12-09

Detalle en D-116 (actualización) y en la spec del importador §15.15.
- **Aportes con tope (02):** `concepto_total_jub`, `concepto_total_ley` y `concepto_total_os` pasan a ser listas de
  conceptos que se suman. AYSA: 6015 + 6002, 6017 + 6012 y 6040 + 6034, para que en junio y diciembre el aporte del SAC
  entre en lo liquidado. Decisión de Guille.

### fix(paquete-meta4): Dotación (07) no esconde la baja del mes sin liquidación final como "pase a otra empresa" — 2026-12-09

Detalle en la spec del importador §15.14 y en D-117.
- **Dotación (07):** un legajo con baja en el mes que no se liquidó este mes sale como "Baja del mes sin liquidación
  final", a revisar; antes salía "explicado, pase a otra empresa" y la cuenta cuadraba. El pase real sigue explicado.

### feat(paquete-meta4): el total de aportes del 02 (jubilación, Ley 19.032, obra social) se elige por cliente — 2026-12-09

Detalle en la spec del importador §15.13 y en D-116.
- **Aportes con tope (02):** tres parámetros por cliente, `concepto_total_jub`, `concepto_total_ley` y `concepto_total_os`,
  reemplazan al 6005, 6018 y 6041 cuando la base graba el total del mes + SAC en otros conceptos (AYSA: 6015, 6017 y
  6040). Antes el 02 de AYSA salía "no corre" por no encontrar esos conceptos. Vacíos, todo igual que antes.
- **Pruebas:** AYSA, Campari y TPA 11-2026 y los otros seis paquetes, app contra script, 13 controles: mismos legajos con
  hallazgo salvo un caso explicado (§15.13).

### fix(paquete-meta4): la planilla de novedades (10) dice "no aplica" cuando la planilla del mes no trae novedades de las empresas de la corrida — 2026-12-08

Respuesta de Guille del 08/12. Detalle en la spec del importador §15.12 y en D-115 (cita a D-114).
- **Planilla de novedades (10):** si la planilla del mes no trae ninguna novedad de las empresas de la corrida (ni hay
  una novedad cargada en Meta4 sin planilla, ni un aviso de lectura), el control ya no sale en rojo: dice "la planilla de
  este mes no trae novedades de las empresas de esta corrida: no aplica." Caso: Copetro empresa 03. Si hay carga en
  Meta4 sin planilla, o la planilla trae novedades que no se pudieron comparar, sigue en rojo.
- **Criterios confirmados el 08/12:** el 1091 y el 4530 de Copetro no son ausencia; Campari lee debajo del total. Los
  recibos (21) quedan para el final.
- **Pruebas del 08/12, app contra script en tandas de tres clientes, sin planillas:** Aportes (02), Contribuciones (08) y
  Ausentismo base (12) con AYSA 11-2026 (empresas 09 y 1009), Piano 12-2026, Piano 06-2026 SAC, GSMA 11 y Piano 11 dan
  los mismos legajos que el script, con dos diferencias explicadas. (a) AYSA, ART fija del 08: el script marca 9
  legajos porque el paquete viejo no trae `ID_SOCIEDAD` en `hist_empresas` y usa la sociedad con más filas; la app toma
  la sociedad de cada legajo y los da iguales. Con un paquete nuevo de AYSA deberían coincidir (falta pedirlo al
  portero). (b) Piano 11 v3: el script no lee ese formato viejo (0 legajos) y la app sí.

### fix(paquete-meta4): el control de ausencias de la planilla (12) dice "no aplica" cuando la planilla del mes no trae ausencias — 2026-12-07

Respuesta de Guille del 07/12. Detalle en la spec del importador §15.11 y en D-114.
- **Ausencias de la planilla (12):** si la planilla del mes no trae ninguna ausencia (y no hay una ausencia cargada sin
  planilla ni un aviso de lectura), el control ya no sale en rojo: dice "la planilla de este mes no trae ausencias: no
  aplica." Si la planilla trae ausencias y ninguna se pudo comparar contra lo cargado en Meta4, sigue en rojo. El texto
  de ayuda del control dice las dos cosas.
- **Planilla de novedades (10):** sin cambios. Si ningún legajo se puede comparar, sigue en rojo. Queda como pregunta a
  Guille si corresponde "no aplica" cuando la planilla no trae novedades de ninguna de las empresas de la corrida
  (por ejemplo Copetro empresa 03).
- **Verificado el 07/12 contra el script con planillas reales:** Copetro comparado empresa por empresa (01, 02 y 03),
  el 10 y el 12 de planilla dan los mismos conteos y hallazgos que el script en las tres. Aportes (02) igual que el
  script en Piano, Finadiet, GSMA y Copetro; Campari y TPA siguen sin paquete real para probar el tope proporcional en
  ingreso y baja y la suma de ANSSAL a la obra social.

### feat(paquete-meta4): las planillas del 10 y del 12 siguen el script e-11, con GSMA y tipo de cambio — 2026-12-07

Respuestas de Guille del 06 y 07/12. Detalle en la spec del importador §15.10 y en D-113.
- **Ausencias de la planilla:** se comparan sólo en el control 12 (planilla). El 10 (Planilla de novedades) ya no las
  cruza ni las cuenta como "cargado sin planilla", y su nota dice cuántas ausencias de la planilla se controlan en el 12.
  Antes la misma diferencia salía en los dos controles. Parámetro nuevo por cliente: "Comparar las ausencias de la
  planilla también en el control de la planilla de novedades" (por defecto no; en sí vuelve a salir en los dos).
- **Vacaciones en el 12 (planilla):** ahora cuentan como una ausencia más (antes no se miraban ahí y se comparaban en
  el 10). El control de Ausentismo en su parte de Meta4 no cambia: las vacaciones cargadas contra liquidadas las mira
  Vacaciones pagas contra descontadas (05).
- **Fechas de las ausencias:** ya no se comparan en ningún cliente (antes sí, salvo Piano). Se compara la cantidad y el
  desde y hasta de la planilla van a la nota como dato.
- **Conceptos que no son ausencia (Copetro):** el 1091 y el 4530 siguen saliendo del 12 y comparándose en el 10;
  quedó confirmado. El anticipo de comisiones de Finadiet (2999) también quedó confirmado en el 10.
- **Un concepto marcado como ausencia en una hoja de la planilla y sin marcar en otra** sale en el 10 como aviso: la
  diferencia de ese concepto puede no ser real.
- **GSMA tiene formato de planilla.** El Employee ID del cliente se pasa al legajo de Meta4 con la tabla `legajo_sap`
  del paquete (tabla nueva, opcional: si no vino, la pantalla de paquete la muestra "no vino"). Si falta la tabla o la
  columna, la planilla no se lee y el aviso dice `[FALTA: ...]`. Las columnas en dólares (Director Allowance, 1062, y
  Commission, 3000) se comparan convirtiendo con el tipo de cambio que trae la misma planilla, leído de su celda en
  cada corrida; si no se puede leer, esas columnas no se comparan y sale un aviso con cuántas celdas con dato tienen.
- **Columnas informativas (Piano, Extra Salary):** dejan de salir como aviso; la nota del 10 dice con cuántos legajos
  traen dato.
- **Parámetros del cliente:** pasan de 18 a 19. Los valores por defecto de vacaciones (ahora sí) y de fechas (ahora
  no) cambiaron: un cliente que los tenga cargados en pantalla conserva lo que cargó.
- **Verificado el 07/12 contra el script e-11** con las planillas reales de noviembre: Finadiet (886 novedades en 885
  pares, 61 ausencias iguales, 1 carga sin planilla) y Piano (15 y 1 iguales), mismos conteos y mismos hallazgos del
  lado cliente. Copetro y Campari sin comparar (el script usado lee 0 planillas sin indicarle la empresa; Campari no
  tiene paquete). GSMA sin planilla real contra el script. Tests de planillas: 183 ok.

### fix(paquete-meta4): "sin comparar" del 13 y el 14 en amarillo — 2026-12-06

- Respuestas de Guille a las tres preguntas del 13 y el 14. Un legajo que sólo tiene algo "sin comparar" (Meta4 tiene
  otra presentación que el ZIP, o falta la tabla para comparar) se sigue mostrando como hallazgo, pero ya no cuenta
  como legajo para revisar: deja el control en amarillo y no lo puede llevar a rojo. El color sigue saliendo del
  umbral de la app. El hijo de 18 a 24 años declarado y no importado se sigue marcando (ahora con test), y el
  familiar se sigue buscando por fecha de nacimiento.

### feat(paquete-meta4): el 13 y el 14 leen el F.572 de ARCA, con el criterio del Control IG — 2026-12-05

- **Antes:** el 13 (SIRADIG: deducciones) buscaba cada importe declarado en las columnas de deducciones de la
  liquidación, y el 14 (Cargas de familia) calculaba la deducción con los valores cargados en la sociedad. Ninguno
  miraba lo que el empleado presentó en ARCA: comparaban Meta4 contra Meta4. El 14 además sugería "si es zona
  patagónica corresponde 1,22", que no existe desde 2024.
- **Ahora** (decisión de Guille: "Sí, copiar el control IG"):
  - **Archivo nuevo en "Archivos del período":** el ZIP del F.572 que se baja de ARCA (`resultadosXML.zip`), tal
    cual, uno o varios. Sin él, el 13 y el 14 quedan en "necesita un dato". De cada empleado queda la presentación
    de número más alto.
  - **13:** compara lo declarado en ARCA con lo importado en Meta4. Dice si hay que reimportar (el empleado presentó
    después), si se importó una presentación vieja o si el ZIP es más viejo que la importación (ahí no compara y lo
    marca). Cada rubro va total del año contra total del año, con un peso de tolerancia, y también los otros
    empleos. Marca a quien presentó y no quedó importado, a quien está importado y no figura en el ZIP, y el CUIL
    del ZIP que no es de ningún legajo (queda fuera de la cuenta de legajos y pinta rojo). Avisa los rubros que no
    se deducen en 2026 (tipos 11 y 25).
  - **14:** compara familiar por familiar lo declarado (parentesco, meses, porcentaje) con lo importado, y el
    importe que corresponde con la tabla de ARCA 2026 contra la deducción por cónyuge y por hijos computada, con un
    peso de tolerancia. El parentesco se toma del código de ARCA. En una liquidación final usa la tabla anual. Un
    año sin tabla no se calcula y se dice. Se sacó la zona patagónica.
- El empleado se identifica por CUIL (tabla `empleados` del paquete); la empresa del legajo sale de la historia de
  empresas.
- Verificado con el paquete de PIANO de noviembre y tres ZIP reales contra las funciones del Control IG: mismo
  conjunto de legajos marcados en el 13 y en el 14, y el mismo importe de cargas (spec §13.6).
- Archivos: `js/parsers/siradigXmlParser.js` y `js/controls/siradigArca.js` (nuevos), `js/controls/meta4PaqueteFiscal.js`,
  `js/controls/meta4Paquete.js`, `js/parsers/meta4PaqueteParser.js` (tabla `siradig_retenciones`),
  `js/controls/registry.js`, `scripts/correr-paquete-local.mjs` (`--siradig`), `tests/meta4PaqueteFiscal.test.js`,
  `specs/importador-paquete-meta4.md` §13.
- Sin la tabla de otros empleos (`siradig_retenciones`), quien los declaró sale "sin comparar". Los ZIP de empresas
  distintas no se mezclan: la app junta todo lo cargado y elige por CUIL (la ayuda del casillero lo avisa).
- **Pendiente:** tres preguntas para Guille (spec §13.7): el hijo de 18 a 24 años, el documento del familiar y el
  color (una sola diferencia, y "sin comparar").

### feat(paquete-meta4): controles 08, 10, 12 y 20, y la zona "Archivos del período" — 2026-12-05

- **Antes:** Contribuciones (08), Planilla de novedades (10), Ausentismo (12) y Acreditación bancaria (20) sólo corrían
  con el script de Python; en la pantalla figuraban en la lista de "todavía no". La pantalla no tenía dónde soltar un
  archivo que no viniera en el paquete, y el parámetro `sin_acreditacion` se guardaba sin que nada lo leyera.
- **Ahora:** la pantalla del paquete corre **21 controles**. Los cuatro aparecen con su estado y lo que no van a mirar
  (el 12 son dos: ausentismo cargado contra liquidado, y ausencias de la planilla del cliente):
  - **08 Contribuciones:** compara la ART fija y variable y el seguro de vida contra lo cargado en Meta4, recalcula los
    aportes sindicales contra el convenio o el sindicato de cada legajo, y avisa lo que cambió respecto del mes
    anterior y el legajo sin seguro de vida. Si el paquete no trae una tabla, esa parte dice "no corrió" y el control
    no sale verde.
  - **12 Ausentismo:** la ausencia cargada que la liquidación no tomó, lo liquidado por ausencia que nadie cargó, la
    cantidad distinta y la ausencia sin su importe. Un mes sin ausencias cargadas ni liquidadas sale informativo, no rojo.
  - **10 y 12 de la planilla:** lo que el cliente mandó en su planilla contra lo cargado en Meta4. Se lee con el formato
    de cada cliente (FINADIET, COPETRO, CAMPARI, PIANO); un cliente sin formato no corre. La novedad de un legajo que ya
    era baja antes del mes sale "probablemente explicado: no aplica a esta liquidación".
  - **20 Acreditación bancaria:** el archivo del banco contra el neto y el CBU de cada legajo (PAY 1023, Santander 650,
    BBVA 250, Provincia 100, Credicoop 173, CUIL + tabulación, y un Excel por encabezados). Suma las cuentas partidas,
    marca el neto sin acreditación, el pago repetido o de otro mes y la cuenta en dólares. El CBU sólo se muestra con
    los últimos 4 dígitos.
- **Zona nueva "Archivos del período":** la planilla del cliente (puede ser más de una) y el archivo del banco se sueltan
  ahí. Sin ellos, el 10, el 12 de la planilla y el 20 quedan en "necesita un dato" y la pantalla dice cuál falta; al
  cargarlo arrancan tildados. Los archivos se leen en el navegador y no se guardan: en la corrida quedan los resultados.
- **El semáforo sale rojo cuando ningún legajo se pudo comparar**, en vez de verde con cero diferencias.
- **Parámetros nuevos** (editables en la pantalla del paquete): `sindical_convenio_antes_que_sindicato` (08),
  `no_son_ausencia` (12) y cinco `planilla_*` (versiones de la planilla, filas debajo del total, vacaciones, fechas de
  ausencia y conceptos que no son ausencia). `sin_acreditacion` ahora lo usa el 20 (la empresa GS de GSMA no espera su
  neto en el archivo del banco), `neto_por_concepto` también vale para el 20 y `ausencias_en_liquidacion` para el 12.
  El editor tiene dos tipos nuevos: una opción de una lista y una lista de números de concepto.
- El lector del paquete reconoce seis tablas más: `val_convenio`, `hist_convenios`, `val_sindicato`, `hist_sindicato`,
  `empleados` y `tipos_ausentismo`. Un paquete anterior al 08/12 sin las de convenio corre el 08 sin la parte sindical y lo dice.
- `scripts/correr-paquete-local.mjs` acepta `--planilla`, `--acreditacion` y `--solo`.
- Auditoría del 05/12 contra el script con datos reales: el 08 y el 12 de la base marcan los mismos legajos con los
  mismos importes en 13 clientes/empresas de noviembre y 6 corridas de octubre; el 20, igual con archivos reales de
  Campari y DLA. Se halló y corrigió una diferencia en el 20: buscaba las pagas que explican un renglón en todos los meses
  del paquete y el script sólo desde dos meses antes del período. **Sin verificar con datos reales:** la parte sindical
  del 08, los formatos PAY 1023, BBVA, Provincia y Credicoop, el Excel y la cuenta en dólares del 20, y todo el cruce de
  las planillas del 10 y el 12. Spec: `specs/importador-paquete-meta4.md` §15, D-112.

### fix(paquete-meta4): semáforo del 22 y aviso del 11 con el criterio de Guille — 2026-12-05
- 22: una paga de la contabilidad desglosada que no balancea pinta rojo aunque ningún legajo tenga diferencia. `semaforoTierOf` acepta `semaforoFloor: 'error'`.
- 11: el aviso de un valor cargado que no se usa dice desde cuándo está cargado cada valor, con los más viejos primero; sigue en amarillo como mínimo y el analista decide.

### feat(paquete-meta4): controles 03, 13, 14 y 19 — 2026-12-05

- **Antes:** la pantalla del paquete corría nueve controles; Aportes sobre SAC, SIRADIG, Cargas de familia y
  Parámetros con vigencia sólo existían en el script.
- **Ahora:** los cuatro aparecen en la pantalla con su estado y lo que no van a mirar:
  - **03 Aportes sobre SAC:** base del aguinaldo para aportes, con el tope proporcional a los días del semestre.
  - **13 SIRADIG: deducciones:** lo declarado contra lo cargado en la liquidación. Los topes no se recalculan.
  - **14 Cargas de familia:** recalcula la deducción por cónyuge e hijos y la compara con la computada.
  - **19 Parámetros con vigencia:** valores que faltan en una paga, o dos valores a la vez. Avisa sin frenar: nunca
    sale en rojo. Cuenta parámetros, no legajos.
- El 13 y el 14 toman la última paga del mes en vez de sumar: las deducciones de Ganancias vienen acumuladas del año.
- El lector del paquete reconoce siete tablas más (`siradig_deducciones`, `siradig_familiares`, `siradig_anterior`,
  `siradig_familiares_anterior`, `rl_fechas`, `val_empresa`, `sociedades`).
- Ninguno usa parámetros del cliente. `scripts/correr-paquete-local.mjs` corre también estos cuatro.
- Comparados contra el script con PIANO en dos meses: marcan lo mismo. Spec: `specs/importador-paquete-meta4.md` §13.

### feat(paquete-meta4): controles 09, 11 y 22 en la pantalla del paquete — 2026-12-05

- **Antes:** novedades cargadas contra liquidadas (09), valores forzados (11) y contabilidad desglosada (22) sólo
  corrían con el script de Python; en la pantalla figuraban en la lista de "todavía no".
- **Ahora:** los tres corren desde "Paquete Meta4" con la misma lógica del script (`correr_entregables_v3.py`):
  - **09:** cada novedad cargada para el mes se busca en los conceptos que la usan en su fórmula vigente. Sin
    `formulas_vigentes` en el paquete no corre y lo dice.
  - **11:** el valor cargado en la fase de alta se compara contra cada paga del mes, sin retroactivos, nunca contra
    la suma. El valor que no se usa sale como un aviso por concepto.
  - **22:** debe = haber por fecha de pago, y la línea del neto contra el neto liquidado por legajo y pago (con el
    parámetro `neto_por_concepto`). La paga que no está en la desglosada es un aviso. Todavía no lee el asiento del
    cliente, y lo dice.
- El paquete ahora lee `val_incidencia`, `val_fase_alta` y `contab_desg`. Sin parámetros nuevos.
- **Correcciones de la auditoría:** el 09 y el 11 leen también los conceptos sin columna, que el paquete trae por
  número de concepto (antes esas filas se descartaban al leer); en el 11 un valor cargado vacío o ilegible sale con su
  legajo para revisar; en el 09 lo que no entra queda contado en una nota; las tolerancias del 11 y del 22 comparan
  como el script, sin redondear antes cada lado.
- Comparado contra el script en Piano (11-2026 y 06-2026): mismos resultados. Spec: `specs/importador-paquete-meta4.md` §14.

### feat(paquete-meta4): la pantalla reconoce el paquete, dice qué corre y pide lo que falta — 2026-12-04

- **Antes:** cada control del paquete salía "listo" o "no puede correr". El que corría sin una tabla que no es
  imprescindible también decía "listo", y la diferencia aparecía recién en las notas del resultado. Un paquete de otro
  cliente sólo se avisaba.
- **Ahora:** cada control sale en uno de cuatro estados —**listo**, **listo con menos** (corre y dice qué no va a mirar),
  **necesita un dato** (el concepto del neto del 01 y el 17, que se completa ahí mismo y se guarda como el parámetro del
  cliente `neto_por_concepto`, con motivo obligatorio) y **no puede** (con el motivo y, si falta una tabla, una columna o
  meses, "pedí el paquete de nuevo en monday con una versión nueva")—, con los parámetros del cliente que usa, su valor y
  de dónde sale (norma, cliente o empresa). Los listos y los listos con menos arrancan tildados.
- Arriba se identifica el paquete: cliente (coincide o no), período, tipo y versión del nombre de la carpeta
  ("2026-11 Mensual v2", "2026-11 1Q v1") y meses del acumulado; el período a controlar se completa con el del paquete.
- **Un paquete de otro cliente frena:** no deja correr ningún control, porque usaría los parámetros de este cliente sobre
  datos de otro (D-111).
- El resultado de un control que corrió con menos repite lo que no miró ("Corrió con menos: …").
- Lo que la pantalla avisa antes de correr sale de la misma condición con la que cada control escribe su nota: en el 02
  se corrige la nota (sin la situación de revista tampoco se reconocen los jubilados; sin las modalidades, la 27 igual
  es pasantía).
- **Fix:** el 06 Datos bancarios toma el neto igual que el 01 y el 17: con `neto_por_concepto` cargado, el neto de cada
  legajo sale de ese concepto (antes quedaba vacío aunque la pantalla lo diera por listo).
- Al final, plegados, los controles del catálogo que la app todavía no tiene. Spec: `specs/paquete-meta4-que-corre.md`.

### docs(paquete-meta4): norma de pasantes y jubilados del 02 confirmada — 2026-12-04

- Guille confirmó la norma que el 02 ya aplicaba: pasantías sin aportes y jubilados que trabajan sólo con
  jubilación. Se saca la marca "a validar por un analista" del texto que ve el analista y de la spec.

### fix(paquete-meta4): vuelve el aviso de "prueba vencida y cargada" en el 16 — 2026-12-04

- **Antes:** con la v3, el 16 dejó de avisar el período de prueba que terminó antes del mes y sigue cargado.
- **Ahora:** sale como aviso (se ve en la planilla y en "Por dónde empezar") y no cuenta para el semáforo, como
  definió Guille en el anexo §5.3. Si el legajo sigue en modalidad de prueba, lo marca "prueba de más de 6 meses".

### feat(paquete-meta4): controles del paquete con la lógica de la v3 del script, control 02 y parámetros por cliente — 2026-12-04

- **Antes:** los ocho controles del paquete Meta4 (01, 04, 05, 06, 07, 16, 17 y 18) tenían la lógica de la versión
  anterior del script de controles ADP, y lo que un cliente liquida distinto de la norma salía como hallazgo.
- **Ahora:** siguen la v3 (`correr_controles_v3.py`, criterios de Guille del 04/12/2026): el 01 deja fuera los egresos
  del mes, mira la habitualidad en los 3 meses antes del controlado por mes de imputación, busca el mes anterior en todas
  las empresas de la base, marca siempre un anticipo descontado sin pagar y muestra como contexto los haberes habituales
  sin horas extras, vacaciones ni enfermedad; el 04 mira 12 meses y busca el sobregiro que explica un recupero de más; el
  05 compara sólo en los tipos de pago donde se descuentan días; el 06 acepta el CBU en el número de cuenta y no cuenta la
  primera carga de un ingreso como cambio; el 07 toma la empresa al último día del mes de imputación; el 16 avisa sólo lo
  que vence este mes o el próximo y **nunca sale en rojo**; el 17 tolera 1 peso; el 18 no marca licencias, retenciones por
  devolución de Ganancias ni presentismo con ausencias. Se suma el **02 Aportes con tope** (tope por sociedad, SAC topeado
  por días, obra social con no remunerativos, pasantes y jubilados con su norma).
- **Parámetros del cliente** en la pantalla Paquete Meta4: lo que el cliente hace distinto (tope proporcional, CBU en el
  número de cuenta, acreditación por CUIL, cuenta sueldo por número, cruce del banco, neto por otro concepto, columnas
  negativas por diseño, ausencias en la liquidación…) se carga con su motivo, viaja en el seed y sale en resultados como
  "específico del cliente", con a qué empresa aplica. Los de una empresa valen para los legajos de esa empresa, con o sin
  empresas marcadas en la pantalla. Precargados en el seed los de Campari, Carrier, Copetro, DLA, Finadiet, GSMA, Lowsedo
  y TIM (D-110). Las excepciones de cuenta sueldo son legajos: quedan sólo en el navegador de quien las carga y no salen
  en el seed exportado.
- El 02 no toma nunca un tope vacío como cero: esa sociedad no se controla y lo dice. El 06 sin la columna del banco o del
  número de cuenta no marca lo que no puede ver y lo dice.
- Lee las tablas que el portero sumó para la v3: fórmulas vigentes, condiciones SICOSS, bancos, fecha y usuario de
  modificación del dato de pago, sociedad en la historia de empresas, la historia completa de sobregiros (el 04 busca el
  sobregiro que cierra un recupero de más sin límite de 14 meses) y, cuando el portero corta por empresa, el neto y la
  historia de empresas de toda la base (el 01 busca ahí el mes anterior cobrado en otra empresa; el 07 toma la empresa al
  último día del mes de imputación). Con un paquete anterior que no las trae, cada control corre como antes y lo dice.
- `scripts/correr-paquete-local.mjs` corre los 9 controles sobre una carpeta del portero para comparar contra el script.
- Tests: `tests/meta4PaqueteControl.test.js` (ajustado) y `tests/meta4PaqueteV3.test.js` (nuevo, en la cadena). Spec:
  `specs/importador-paquete-meta4.md` §12.

### feat(piano): control "Asiento Piano" desde el Totales de Concepto de Axton — 2026-12-04

- **Ahora:** el cliente Piano (y ningún otro, sea Meta4 o Axton en su alta) tiene el control **Asiento Piano**
  ("Generar Reporte"). Con el "Totales de Concepto" del mes, bajado con "Liquidación: Todas", arma el asiento de
  sueldos con el layout que Piano recibe (`asiento_piano_MM-AAAA.xlsx`) y controla que cierre. La función y el
  departamento salen de las tablas de Sector Interno y Calificación Profesional, que se suben una vez en el Paso 2
  y quedan en la configuración de Piano; un cartel fijo pide reemplazarlas si en Axton se creó uno nuevo.
- Viene del prototipo HTML del equipo: da el mismo asiento, al centavo, con el export real de noviembre 2026.
- Tests: `tests/pianoAsientoControl.test.js` (en la cadena). Spec: `specs/asiento-piano.md`.

### feat(rend-vs-asiento): el casillero de CC x Empleado avisa antes de ejecutar si hace falta — 2026-11-30

- **Antes:** en **Rendimiento vs Asiento** el casillero de CC x Empleado decía "opcional" siempre. Con un centro que se
  reparte persona por persona (Directores, centro 13) y sin el listado, el analista se enteraba recién en los resultados:
  el centro salía entero como "sólo en CONTA" y sus importes como diferencia en las áreas.
- **Ahora:** mientras haya centros en "Centros que se reparten persona por persona" y el listado no esté cargado, el
  casillero lo dice en el Paso 2, en tono de aviso: qué centro lo necesita, qué pasa sin él, y que alcanza con un
  listado que traiga sólo los legajos de ese centro (el listado no toca a nadie más, D-101). Si el analista vacía esa
  lista, vuelve la frase de siempre. **Avisa, no traba la corrida**, y no cambia ningún cálculo.
- Tests: `tests/rendVsAsientoCcCode.test.js` (el texto y el cableado) y `tests/e2e/avisoCcXEmpleado.spec.js` (el renglón).

### feat(rend-vs-asiento): aviso de dimensión financiera con legajo que no tiene 3 dígitos — 2026-11-27

- **Ahora:** el Resumen de **Rendimiento vs Asiento** avisa cada dimensión (`ID_CONTA` de la Contabilidad Desglosada)
  cuyo legajo —el 7mo tramo— no tiene exactamente 3 dígitos, con los legajos y las filas que la usan. Pedido de Willy:
  avisa, no frena. Las dimensiones vacías, "Null" o con `SIN_ASIGNAR` no tienen legajo y no se miran. No cambia la
  comparación de importes ni el semáforo. Test: `tests/rendVsAsientoDimension.test.js` (en la cadena).

### feat(rend-vs-asiento): el Reporte de Rendimiento acepta varios archivos del mismo mes — 2026-11-27

- **Antes:** la casilla del Reporte de Rendimiento en **Rendimiento vs Asiento** aceptaba un solo archivo. Cuando el mes venía
  partido (un reporte por empresa o convenio) había que juntarlos a mano en un Excel.
- **Ahora:** se pueden soltar varios juntos, sumar otro con "+ Sumar" y quitar cada uno con ✕, igual que la Contabilidad
  Desglosada. Las columnas se eligen una vez y valen para todos. Si un archivo trae otras columnas no se suma y la casilla
  dice cuál, en qué columna y qué se esperaba. Si dos archivos traen filas idénticas, se avisa sin bloquear.
- **El cruce suma cada centro de costo de todos los archivos** antes de compararlo contra la Contabilidad: un CC que está en
  dos reportes sale en un solo renglón, con la suma. Una categoría que ningún archivo trae sigue saliendo vacía, no en 0.
- Rendimiento vs Tabulado sigue pidiendo un solo archivo. Ver D-109.

### feat(neteo-asiento-marval): Neteo del asiento de Marval desde la Contabilidad Desglosada — 2026-11-26

- **Antes:** el asiento de Marval se armaba con una tabla dinámica sobre la Contabilidad Desglosada y el neteo
  que pidió Marval (una sola línea cuando una cuenta tiene Debe y Haber con la misma dimensión) corría en un
  script de Python fuera de la app.
- **Ahora:** hay un control nuevo, **Neteo del asiento — Generar Reporte**, que sólo ve Marval. Se carga la
  desglosada de Meta4 y sale el asiento neteado en las siete columnas de siempre con la fila "Total general".
  Las cuentas de pasivo y las líneas sin dimensión quedan abiertas. El dígito de pasivo ("2") y el centro
  compartido ("13") se editan en el Paso 2.
- **Frena** si un Debe o Haber trae un texto que no es importe (o un número ambiguo como "1.234"), si una
  dimensión con legajo usa dos centros o una sin legajo usa varios sin el compartido, y si netear cambiara la
  diferencia Debe − Haber. El descuadre que ya trae el detalle y los importes con más de 2 decimales se
  informan y no frenan.
- Verificado contra los archivos reales de 11-2026: de 2.370 a 1.337 líneas, el mismo asiento que el script de
  referencia (mismas líneas y mismo orden). Ver `specs/neteo-asiento-marval.md`.

### feat(gtn-gsma): GTN de GSMA armado desde el Tabulado de Axton — 2026-11-25

- **Antes:** el Excel "Gross to Net" (GTN) que GSMA recibe todos los meses lo armaba Meta4. Con la liquidación en
  Axton no había forma de generarlo desde la app.
- **Ahora:** hay un control nuevo, **GTN GSMA — Generar Reporte**, que sólo ve el cliente GSMA. En el Paso 2 se
  cargan el Tabulado de Axton del mes (Resumen de Liquidacion), el GTN del mes anterior (el .xls de Meta4 o el
  .xlsx que bajó la app) y se escribe el tipo de cambio. En resultados se baja "GTN para GSMA (.xlsx)": mismo
  layout y mismas fórmulas que el de Meta4, con el cuadro de autorización y la detracción, más la columna nueva
  **Recognition Award** (Element Code D0159, GL Account 200360) a la derecha de Referral Bonus.
- **Tabla de asignaciones** en el Paso 2 y en resultados: cada código de Axton va a una columna del GTN o queda
  "Fuera del GTN". Se ve por código o agrupada por columna, con filtros. Los códigos confirmados contra archivos
  reales vienen cargados; los que sólo figuran en el Manual de Conceptos salen "sin asignar", con la sugerencia
  del Manual al lado sin aplicar. **Un concepto sin asignar no deja ejecutar**: "Siguiente →" queda
  deshabilitado y la barra y "Para ejecutar te falta" dicen qué falta (D-105, D-108).
- **El tipo de cambio arranca vacío cada mes**: no se guarda entre corridas (D-108).
- **El semáforo mide una sola cosa:** que Net Pay cierre con ER Net Paid en cada empleado, al centavo. Los
  avisos (empleado nuevo sin Employee Number, nombre que no cruzó con el GTN anterior, premios con importe, ER
  Net Paid faltante) se listan pero no cambian el color (D-107).
- **El cruce con el GTN anterior es por nombre** y no resuelve nada en silencio: lo que no cruza o cruza con más
  de uno se lista, no se adivina (D-106).
- Si el Tabulado se sube como el .xls que exporta Axton (una página web sin datos), el control lo dice y pide
  guardarlo como .xlsx.
- Verificado con el Tabulado de Axton 11/2026 y el GTN de Meta4 10/2026: 11 empleados, Gross 143.597.186,80,
  Net 96.479.096,94 = ER Net Paid. Contra el GTN de Meta4 de 11/2026 las únicas diferencias de importe son de
  Axton vs Meta4: Variable Pay +27,75, Social Security 20,4% +5,99, Health Insurance 6% +1,89, Accident +0,46.
  Detalle: `specs/gtn-gsma-axton.md`, D-104 a D-108.

### feat(rend-vs-asiento): legajos que el Rendimiento pone en otra área — 2026-10-29

- **Antes:** un legajo que Marval imputa en el asiento a Servicios Comunes pero que el Rendimiento cuenta en
  Servicios Legales hacía saltar cada mes una diferencia en las dos áreas, aunque no fuera un error.
- **Ahora:** el Paso 2 tiene la sección "Legajos que el Rendimiento pone en otra área" (legajo, área del
  Rendimiento elegida de una lista, motivo). Las filas de la Contabilidad de esos legajos se comparan en el área
  elegida, salvo en Directores, donde manda el listado de CC x Empleado. El Resumen avisa en celeste qué legajos se
  movieron y por cuánto en cada categoría, y también los que este mes no hizo falta mover. En la Planilla, el
  nombre del área lleva "+ N legajo(s) de otra área" / "− N legajo(s) movido(s)" con el detalle al pasar el
  mouse, y el Excel marca cada fila movida con su centro original (D-103).
- La lista arranca vacía: el repo es público y no lleva legajos de clientes. El analista carga el legajo una vez.

### fix(rend-x-ee): columna RETIROS para la empresa 03 de Marval, y aviso cuando un Tabulado no trae ningún concepto — 2026-10-29

- **Antes:** con el Tabulado de la empresa 03 de 10-2026 cargado en el casillero de la otra empresa, los 73
  legajos de la 03 salían con 0,00 en todas las columnas y el Costo Total entero como diferencia
  (710.482.759,03 en total). El control encontraba a cada persona pero ningún concepto: la 03 sólo trae
  9200-APOYO_FINAN, 9205-RETIRO, 7116, 7117, 8802 y 9210, y ninguno está en la agrupación de Rendimiento.
- **Ahora:** Rendimiento x EE tiene una columna **RETIROS** (9200 + 9205) entre ASIG. ESTÍMULO y CARGAS SS,
  como el Reporte de Rendimiento, y entra en el Costo Total calculado. Con los archivos reales de 10-2026, los
  73 legajos de la 03 cierran al centavo. También en el .xlsx.
- **Aviso:** si un Tabulado no trae ningún concepto de la agrupación, Resultados lo dice en Chequeos en vez de
  mostrar ceros (D-102).

### feat(rend-vs-asiento): Marval 10-2026 — centros por código, provisiones SAC y Directores persona por persona — 2026-10-28

- **Antes:** con la Contabilidad de 10-2026 de Marval, Asesoramiento y Contencioso quedaban sin asiento y 16
  sub-centros ("Asesoramiento BAN", "Contencioso PRE", "Finanzas 002"…) salían sueltos como "sólo en CONTA",
  porque el control juntaba por nombre de centro y la Contabilidad pasó a nombres y códigos nuevos. En el Paso 2
  las columnas de provisión del Rendimiento quedaban "⚠ sin asignar": el Rendimiento las renombró. Y Directores
  salía entero como un área aparte, aunque cada director va a un área distinta del Rendimiento.
- **Ahora, por código de centro:** el Paso 2 tiene un campo nuevo, "Centro de costo de la Contabilidad → área
  del Rendimiento (por código)", una línea por código (`04 → Asesoramiento`). El código toma sus sub-centros
  (`04` junta el 04.01, el 04.02…) pero `1` no toma `10`; si un sub-centro va a otra área, se escribe aparte y
  gana el más específico. Viene sembrado para Marval y se cambia sin tocar código. El detalle de cada importe
  muestra el centro con el que vino de la Contabilidad. Resultados lista la tabla aplicada.
- **Directores, persona por persona:** otro campo nuevo, "Centros que se reparten persona por persona" (viene
  con `13`). CC x Empleado acepta ahora el listado de Marval tal cual lo manda (`ID_EMPLEADO`, `ID_CC_CONTA`,
  `RENDIMIENTO`, en todas las hojas: Activos y Bajas). **El listado sólo mueve a los centros declarados "por
  persona"**: antes, con un listado cargado, cambiaba el centro de todos los empleados que traía. Si ese campo
  se deja vacío, el listado vuelve a mover a todos, como antes.
- **Aviso cuando no se pudo repartir:** si hay empleados de un centro "por persona" y no se subió el listado,
  o no figuran en él, salen "sólo en CONTA" **y** Resultados trae un aviso ("N legajos del centro 13 no se
  pudieron repartir persona por persona", con qué hacer) y un chip arriba. Los redirects por nombre no los
  esconden dentro de un área.
- **Columnas del Rendimiento:** el Paso 2 reconoce "PROVISIÓN SAC MES" y "PROVISIÓN SAC CARGAS SOCIALES MES"
  (con o sin tilde). Los nombres viejos siguen andando. **Ojo:** si el cliente ya tenía guardado el mapeo de
  columnas del Rendimiento, el reconocimiento automático no corre: hay que elegir a mano esas dos columnas la
  primera vez.
- **Config ya guardada:** un cliente que había guardado la configuración del control antes de este cambio toma
  la tabla y los centros "por persona" sembrados. Si los dejó vacíos a propósito, se respeta vacío.
- **Con los archivos reales de 10-2026:** 7 de 10 áreas cierran al centavo. Quedan Servicios Legales
  −5.933.141,04 y Servicios Comunes +5.933.141,05 (un legajo que la Contabilidad tiene en Servicios Comunes y el
  Rendimiento en Servicios Legales; consulta abierta con Marval) y Administración +105.556,00, sólo en precio (un
  legajo cuyo precio el Rendimiento cuenta menor que el asiento; para revisar en Meta4). Sin el listado,
  Directores sale "sólo en CONTA" por 223.675.424,65 y aparece el aviso.
- Los centros FIN 002/003 (código `01`) van a Servicios Legales: Marval lo confirmó el 2026-10-29 y es lo
  que ya hace la semilla. Ana avisó que en noviembre cambia la distribución de Directores.
- Decisión: D-101. Spec: `specs/rendimiento-vs-asiento-por-codigo.md`. Tests: `tests/rendVsAsientoCcCode.test.js`
  (nuevo, en la cadena de `npm run test:unit`).

### fix(conta-desglosada): el Asiento Contable de COTY salía casi sin número de cuenta — 2026-10-28

- **Antes:** con el asiento de 10/2026, 296 de las 318 filas salían sin número de cuenta y listadas como
  "sin código". El control buscaba el nombre que escribe Axton ("Sueldos y Jornales", "Bonos") en la
  columna "Nombre" del Reporte de Cuentas de Redefinición, que es la cuenta definitiva del cliente. Sólo
  cruzaban las patrimoniales y las de resultado cuyo nombre coincidía por casualidad. En 05/2026 no se
  vio porque se liquidó en pocos centros.
- **Ahora:** el control lee también la columna "Cuenta a Reemplazar" del reporte, que es el nombre de
  Axton, y cruza primero por ahí; si no cruza, cae a "Nombre" como antes. Un reporte sin esa columna se
  comporta como antes, y la tarjeta del archivo en el Paso 2 avisa "sin columna Cuenta a Reemplazar".
- **El nombre de la cuenta en el Asiento Contable cambia:** las cuentas de resultado con número salen con
  el nombre del plan del cliente ("SUELDOS SUPPLY CHAIN" en vez de "Sueldos y Jornales"). La Contabilidad
  Desglosada no cambia de nombre: sigue con el de Axton y sólo gana el número (D-100).
- **Con los archivos de 10/2026:** 306 de 318 filas con número (antes 22). Los totales no se movieron:
  DEBE = HABER = 2.116.051.635,23 y neteados 1.060.309.247,45.
- **Quedan 12 filas sin número, por 53.058.124,91 al DEBE**, porque el reporte de Axton no trae la
  fila: Bono Anual (2503) y SAC s/Bono Anual (2504) en "Bonos" en 11 centros, y SAC s/Preaviso (510012) en
  "Indemnizaciones" en el 771. No se inventan: salen sin código y avisadas, y se resuelven con una
  excepción en el Paso 2. Falta definir quién las da de alta en Axton.
- Tests: `tests/contaDesglosadaControl.test.js` pasa de 114 a 134 asserts.

### docs(traspaso): los tres prompts del traspaso de controles del equipo, rehechos — 2026-10-27

- **Prompt A (arranque):** suma que en el Tabulado de Meta4 el no liquidado viene en 0; el monto de
  diferencia deja de ser un 0,01 fijo; los conceptos tampoco se ubican por posición de columna; la
  verificación contra una planilla va de a un caso (D-064); la ficha pide qué formato de Tabulado es.
- **Prompt B (control ya armado):** se pega entero, sin ir a buscar la ficha al A; pide el HTML si no
  está en el chat, y pregunta cinco comportamientos del prototipo en vez de dos.
- **Prompt C (en el repo):** al día con la skill `nuevo-control` (6 puntos y el mockup), y cierra el
  círculo: spec, `ESTADO.md`, `pruebas-pendientes.md` y el `id` para el catálogo en monday.
- **CUIL y CUIT según corresponda:** el dato del empleado es CUIL (lo que va a Finanzas y lo que no va
  en la ficha). `CLAUDE.md` corregido en ese punto y en el índice de "Dónde está el resto".

### fix(saldo-vacaciones): la columna 3553_Vacaciones de una baja sale en $0 — 2026-10-01

- **Antes:** la 3553 de una baja traía el importe de vacaciones no gozadas (503310).
- **Ahora:** si el empleado es baja, la 3553 va en 0. Los días de la baja siguen en
  `Vac_Proporcionales_(Baja)`, y el importe del 503310 se sigue controlando contra el TOTAL GENERAL en
  pantalla. Pedido de quien usa el reporte. Con los archivos de 09-2026 cambian sólo esas tres celdas.

### feat(saldo-vacaciones): reporte nuevo "Saldo de vacaciones" para COTY, armado desde los exports de Vacaciones y Liquidaciones de Axton — 2026-09-30

- **Qué ve el analista.** En el checklist de COTY aparece un control nuevo, "Saldo de vacaciones" (22º del
  registry, modo "Generar Reporte"). Se suben dos archivos de Axton tal cual se bajan —el reporte de
  Vacaciones y el de Liquidaciones por concepto— y la app arma el `Saldo vac MM-AAAA.xlsx` que hasta ahora
  se armaba a mano: una fila por legajo, sin fórmulas y sin fila de total. No lleva Tabulado.
- **Acepta los dos formatos que Axton entrega:** `.xls` que por dentro es una tabla HTML y `.xlsx` real
  (Liquidaciones de septiembre vino así). El período sale del texto de la columna `liquidacion`
  (`Provisiones 09-2026`); si no hay período o hay más de uno, corta con un error en pantalla.
- **Columnas del Excel:** Legajo (sin ceros), NOMBRE, FECHA_ALTA, Fecha_baja, Saldo_vacaciones, Prov_vac,
  VAC_A_DIC, Vac_Liq_en_el_MES, Vac_Proporcionales_(Baja), 3553_Vacaciones y Observaciones. Saldo_vacaciones
  es la cantidad del concepto 800172 con 2 decimales y Prov_vac su importe, los dos tal cual los trae
  Axton (D-099). Segunda hoja `Notas` con los archivos de origen y el mapeo aplicado, sin nombres.
- **Qué corta antes de armar el archivo:** encabezados que no son los esperados (dice cuáles esperaba y
  cuáles encontró), un legajo repetido en Vacaciones, una fecha que no es `dd/mm/aaaa`, y que la suma de
  las filas de Liquidaciones no dé el `TOTAL GENERAL` del propio archivo para 800172 y 503310.
- **Observaciones que marca:** altas del mes (se tomó la provisión de Axton, criterio a revisar), bajas
  ("criterio a definir", con qué le falta) y legajos sin provisión en Liquidaciones.
- **Verificado con los archivos reales de 09-2026:** el reporte reproduce el Excel aprobado celda por
  celda (1.397 celdas) salvo 3 nombres con espacio duro, que la app normaliza a espacio común. Contra la
  Contabilidad desglosada 09-2026: el concepto 898850 (cuenta 215100180) suma 262.764.464,21 y coincide
  en 122 de 122 legajos; el 503310 suma 17.653.187,52 y coincide en 3 de 3. Totales del mes: 800172 =
  1.500,00 días / 262.764.464,21; 503310 = 32,63 / 17.653.187,52.
- **Lo que queda abierto, dicho en la propia pantalla y en el Excel:** cómo se calculan las altas del mes y
  las bajas (D-099); los códigos 800172 y 503310 son semilla sin editor en el Paso 2; la pantalla no pasó
  por mockup y no la vio un usuario real con un mes real.
- **Sin cambios para el resto:** ningún otro control ni archivo de salida se movió. `tests/saldoVacacionesControl.test.js`
  entró a la cadena de `test:unit` y el conteo del registry pasó de 21 a 22.

### fix(rendimiento): el código de CC del Reporte se puede elegir en el Paso 2, y los resultados vuelven a la configuración — 2026-09-30

- **Código de CC:** el Reporte de Rendimiento (lo usan Rendimiento vs Tabulado, Rendimiento vs Asiento y
  Rendimiento x EE) trae el código de centro de costo en la primera columna, sin título. El Paso 2 no la
  ofrecía (el título vacío se leía como "sin elegir") y el código quedaba en "⚠ sin asignar"; en los
  resultados no aparecía el ID del CC. Ahora esa columna se ofrece como "(sin título — columna 1)" y el
  código sale en cada CC. Verificado con el Reporte real de abril 2026: los 10 CC salen con código.
  Funciona tanto si la celda del título no existe como si existe vacía.
- **Si el cliente ya tenía perfil guardado** con esa columna vacía, ve "⚠ sin asignar" una vez: elige
  "(sin título — columna 1)" y queda guardado.
- **Botón de la pantalla de resultados:** antes "← Volver a los controles" y "Reconfigurar" llevaban al
  inicio del wizard y se perdían los archivos cargados. Ahora, si la configuración de esa corrida sigue en
  memoria, el botón dice "← Volver a la configuración" y lleva al Paso 2 con los mismos controles,
  archivos, período y notas; "Reconfigurar" hace lo mismo. Esa configuración vive sólo en memoria (no en
  IndexedDB): si se recarga la página, el botón vuelve a decir "← Volver a los controles" e ir al inicio.
- **No cambia:** "Ejecutar de nuevo" sigue yendo al inicio del wizard. Ningún cálculo ni semáforo. Ver D-098.

### fix(rend-vs-tabu): la planilla de pantalla muestra siempre las seis categorías — 2026-09-30

- **Antes:** en la solapa Planilla de Rendimiento vs Tabulado se ocultaban las categorías que no tenían
  diferencia en ningún centro de costo, con la nota "Se ocultan N columnas sin ninguna diferencia". Una
  analista corrió Septiembre, vio diferencias en PRECIO y no encontró Provisiones ni Asig. Estímulo:
  estaban en el Excel y cerraban, pero ella lo leyó como que el control no las detallaba.
- **Ahora:** se ven siempre PRECIO, ASIG. ESTÍMULO, CARGAS SS, PROV. MES, PROV. CCSS MES y COSTO TOTAL,
  cierren o no, igual que en el `.xlsx`. La nota de columnas ocultas ya no aparece.
- **No cambia:** el filtro de estado sigue arrancando en "Con diferencia"; los centros de costo que
  cierran se ven con "Todos" o "Al centavo", como en el resto de las pantallas. Tampoco cambia el
  semáforo ni ningún cálculo. Los otros controles que ocultan conceptos sin valores (NR, Variaciones,
  Acumuladores de Ganancias) quedan como estaban. Ver D-097.

### feat(conta): también la línea sin importe sale con Importe, DEBE y HABER en 0,00 en el archivo de la Contabilidad Desglosada — 2026-09-16

- **Cae la excepción del cambio de ayer (D-096).** Hasta ahora, en el `.xlsx`, el CSV y el "Copiar" de
  la Contabilidad Desglosada (COTY) quedaba una sola celda vacía: la línea que había venido **sin
  importe** en el "Totales de Concepto" de Axton conservaba DEBE y HABER en blanco. El resto de las
  líneas ya salía con `0,00` en el lado que no lleva plata. Ahora esa línea también sale con sus tres
  importes —**Importe, DEBE y HABER**— en `0,00`, igual que todas las demás.
- **Por qué cambia:** Willy trajo el porqué del pedido de Contaduría que ayer había quedado
  `PENDIENTE`. El archivo de la desglosada **no se importa a ningún sistema** — lo trabaja Contaduría
  del cliente a mano, con fórmulas, y una celda vacía en el medio de un rango es justamente lo
  incómodo. No es un problema de que rompa una importación.
- **Las tres columnas de plata van juntas.** Se agregó `importe` a la columna que ya completaba `debe`
  y `haber`: una fila con DEBE y HABER en cero pero Importe vacío se contradecía sola.
- **El precio, asumido a sabiendas:** en el `.xlsx` ya no se distingue "no vino el dato" de "vale
  cero". La señal que antes daba la celda vacía queda sólo en la pantalla de resultados — el control
  sigue contando esas filas y avisándolas (`filasSinImporte`) — y en las líneas del control, que
  siguen en `null`: el cero sigue siendo sólo del archivo.
- **No cambia nada más:** el Asiento Contable se descarga igual que antes, y la pantalla del control
  tampoco cambia — ninguna de las dos lee `lineasDelArchivoDesglosada`. La fila de TOTAL sigue sin
  total de la columna Importe, a propósito: sumarla contaría dos veces cada movimiento, porque cada
  fila del origen se desdobla en dos líneas.
- Verificado en la app real con `npm run servir:local` (se bajó el `.xlsx` y se miraron las celdas):
  en las filas de datos no queda ninguna celda de importe vacía.
- `tests/contaDesglosadaControl.test.js` sección 15 actualizada, `npm run test:unit` completo en
  verde.
- Ver **D-096** (revisada) y `specs/conta-desglosada-asiento.md` §4.

### feat(tooling): servir la app sin internet, para verificar cambios en el navegador real desde una sesión remota — 2026-09-15

- **No cambia nada de lo que ve el analista.** Es una herramienta de desarrollo: `npm run servir:local`
  sirve la app tomando SheetJS, Dexie y ExcelJS de `node_modules` en vez de los CDN, para poder abrirla
  en un navegador (Chromium ya instalado en el contenedor) cuando el entorno no tiene salida a internet
  — hasta ahora, cualquier verificación que necesitara la pantalla real quedaba sin hacer hasta que la
  corriera Willy a mano. Con `APP_ROOT` apuntando a un `git worktree` de un commit anterior se levanta la
  versión de antes en otro puerto, para comparar el archivo de antes contra el de después en el mismo
  fixture.
- **Con esto se verificó el cambio del `0,00` de la Contabilidad Desglosada (PR #202, D-096)**: en el mismo
  fixture, antes de esa corrección salían 14 celdas de DEBE/HABER vacías y 0 en cero; después, 0 vacías
  y 14 en cero. El Asiento Contable salió byte a byte idéntico en las dos versiones. Y en una fila a la
  que se le sacó el importe, la única celda que queda vacía es la de esa fila. Es verificación con datos
  de fixture inventados; el archivo real de COTY sigue sin abrirse (`docs/pruebas-pendientes.md` §2).
- `exceljs` entra como devDependency — la app la sigue cargando por CDN en producción, esto es sólo para
  el servidor local.
- Detalle: `scripts/servir-local.mjs`, `CLAUDE.md` (sección "Tests y CI").

### feat(conta): DEBE y HABER con 0,00 en el archivo de la Contabilidad Desglosada — 2026-09-15

- **Qué cambia para el analista, en el `.xlsx`, el CSV y el "Copiar" de la Contabilidad Desglosada
  (COTY):** el lado de DEBE o HABER que una línea no lleva salía con la celda **vacía**; ahora sale con
  **`0,00`**. Lo pidió Contaduría del cliente vía Mica. `PENDIENTE: falta el porqué` — no quedó
  registrado para qué lo necesitan del otro lado.
- **Vale sólo para la salida de la Contabilidad Desglosada.** El Asiento Contable se descarga igual que
  antes, con la celda vacía en el lado sin importe, y la pantalla del control tampoco cambia.
- **La única línea que se queda con los dos lados vacíos** es la que vino sin importe en el origen — ahí
  el vacío sí significa que falta el dato, y completarla con `0,00` la volvería indistinguible de una
  línea que no mueve plata (D-036).
- El cero se escribe en el borde del export (`lineasDelArchivoDesglosada`), no en el cálculo: es una
  excepción acotada al gotcha "`null` no es `0`" del `CLAUDE.md`, porque en la desglosada cada línea
  lleva importe de un solo lado por construcción y el lado vacío nunca significa "no hay dato". Ver
  **D-096**.
- Verificado: `tests/contaDesglosadaControl.test.js` sección 15, `npm run test:unit` completo en verde
  (113 asserts en este archivo).
- Ver `specs/conta-desglosada-asiento.md` §4.

### feat(nr): la planilla del Control NR muestra los dos lados por concepto, el .xlsx cierra con TOTAL y se suma AJUSTE_NR — 2026-09-03

- **Qué cambia para el analista, en la solapa «Planilla» del Control NR:** antes cada concepto era **una
  columna** con la diferencia Tab − NR y para ver los dos lados había que abrir el `.xlsx` exportado o la
  ficha del legajo. Ahora **cada concepto es su propia banda**, rotulada `<código> · <LABEL>`, con las
  **tres columnas** de siempre: **NR** (lo que informa el reporte), **Tab** (la columna del Tabulado) y
  **CTRL** (Tab − NR) — el mismo molde que el Control de Brutos. El CSV y el «Copiar» traen las mismas
  tres columnas por concepto.
- **El `.xlsx` del modo Controlar cierra con una fila de TOTAL en negrita** debajo del último legajo: el
  total de cada fuente sale como `SUM()` sobre su propia columna, y el del CTRL como la **resta de esos
  dos totales**, apuntando a las celdas de esa misma fila — se puede rehacer la cuenta entera desde el
  Excel, igual que ya pasaba con la resta de cada legajo. Un concepto que no se liquidó de un lado deja
  la celda del total **vacía, no en cero**. Sin filas de legajos no se escribe fila de TOTAL. La
  pantalla ya tenía su propia fila de TOTAL (la arma `rubroGridHtml`); ahora las columnas nuevas también
  totalizan, y la de diferencia con la misma regla que el `.xlsx`: Σ Tab − Σ Reporte, no la suma de la
  columna de diferencias.
- **Concepto nuevo: `4418-AJUSTE_NR`**, el 19º de `NR_CONCEPTS`. Va al final de la lista a propósito: el
  orden de `NR_CONCEPTS` es el orden de columnas del `.xlsx` del modo "Generar Reporte", y meterlo en el
  medio hubiera corrido de lugar las 18 columnas que Meta4 ya emite en un orden fijo (el layout pasa de
  J-AA a J-AB). El código `4418` lo trajo Willy al pedir el concepto, no sale de una analogía con otro
  código (D-039) — sigue pendiente confirmarlo contra un Tabulado real.
- **De paso, en la fila de TOTAL de cualquier planilla filtrada** (las 19 pantallas que comparten
  `initSelectionTotals`), una columna sin ningún dato en la selección ahora cierra en **«—»** y no en
  «0,00»: con un concepto por columna eso era la mayoría de la fila del total en cuanto se filtraba un
  legajo.
- Verificado: `npm run test:unit` completo en verde (los conteos de conceptos ahora se derivan de
  `NR_CONCEPTS.length` en vez de un `18` cableado en `tests/tabExtraOmission.test.js`,
  `tests/uploadOmission.test.js` y `tests/exportContracts.test.js`; `tests/contractSheet.test.js` pasó a
  esperar tres bloques de 19 columnas — 59 en total, C1:U1/V1:AN1/AO1:BG1; `tests/nrExportFormulas.test.js`
  suma la cobertura de la fila de TOTAL y de `AJUSTE_NR`) y todos los e2e de fixture. En CI, el e2e
  arrancó en rojo por un conteo cableado más: `tests/e2e/uploadOmission.spec.js` esperaba 18 toggles ⊘ en
  el formulario de NR y ahora son 19 — ese spec pasó a preguntarle el número a `NR_CONCEPTS`, importado
  **dentro del navegador** (en Node no hay `document` y `nr.js` arrastra `exportMenu.js`, que se engancha
  a él al cargar). Los ~17 e2e que abren la app real no corren en el entorno de desarrollo remoto (CDN sin
  salida); lo prueba CI.
- Ver `specs/contrato-export.md` (nota 2026-09-03) y `specs/vista-estandar-resultados.md` §8.

### feat(nr): el .xlsx del Control NR muestra los dos lados y el CTRL como fórmula — 2026-09-03

- **Qué cambia para el analista:** el .xlsx del "Control NR" (modo Controlar) traía Legajo, `# Difs` y
  las 18 diferencias como número plano — el cruce que hacía la app no se podía rehacer desde el Excel.
  Ahora salen **56 columnas** en tres bloques de 18, con un banner mergeado por bloque: **"Reporte de
  NR"**, **"Tabulado"** y **"CTRL (Tab − Reporte)"**, igual que ya se ve en el Control de Brutos.
- **El bloque CTRL va como fórmula**, no como valor ya calculado: cada celda es
  `=<celda del Tabulado>-<celda del Reporte>` de esa misma fila, así que abrir el Excel deja ver de
  dónde sale cada resta. Si falta uno de los dos lados no hay fórmula: la celda del CTRL queda vacía,
  no en 0,00 (`null` ≠ `0`).
- El número de columna de cada fórmula sale del contrato (`colLetter()` + `findIndex`), no está
  cableado a mano — agregar una columna al principio del contrato no rompe a qué celda apunta cada
  resta.
- El modo "Generar Reporte" de NR no cambió.
- Nuevo: `colLetter()` en `js/exports/contractSheet.js`; `nrControlarRows()` exportada en
  `js/controls/nr.js` (antes era una función interna sin nombre). `tests/nrExportFormulas.test.js`
  (nuevo, en la cadena de `test:unit`) fija a qué celdas apunta cada resta y el orden Tabulado −
  Reporte; los merges del layout nuevo se actualizaron en `tests/contractSheet.test.js`.

### feat(conta): la desglosada de COTY sale como la pide Contaduría del cliente — legajo sin ceros, número de cuenta y número de concepto de Meta4 — 2026-08-31

- **Qué cambia para el analista:** la Contabilidad Desglosada de COTY ahora sale con **12 columnas** en
  vez de 10 y es **un solo archivo** (antes eran dos: la desglosada y la "Desglosada con Código"). Las
  tres cosas que pidió Contaduría del cliente en la reunión de agosto están las tres adentro:
  - el **legajo sin los ceros de la izquierda** («007» sale «7»), que es como lo venía recibiendo;
  - el **número de cuenta al lado del nombre de cuenta** (columna nueva `Nro Cuenta`, antes de
    `Cuenta`, en el mismo orden en el que lo lee el asiento);
  - el **número de concepto de Meta4**, el sistema anterior del cliente (columna nueva `Nro Meta4`,
    después de `Nro`).
- **De dónde sale el número de Meta4:** de la equivalencia código de Axton → código de Meta4 que
  mandó el cliente ("Reporte de conceptos AFIP"), **96 conceptos**, sembrada en
  `js/controls/meta4Codes.js` y editable desde el Paso 2 como cualquier otra configuración del cliente
  (D-035). Un concepto que Axton liquide y no esté en la tabla **sale con la celda vacía y avisado en
  resultados, con su código y su nombre** — el número no se deduce por parecido (D-039). La línea de
  "Neto a pagar", que no existe en la liquidación porque la inventa el asiento, repite su propio número.
- **El legajo sin ceros cambia sólo cómo se ESCRIBE el archivo**, no con quién matchea: quién es el
  mismo empleado lo sigue decidiendo la clave de legajo del cliente (D-038/D-042). Y si el cliente
  declara «007» y «7» como empleados **distintos**, escribirlos sin ceros los volvería
  indistinguibles: eso no se decide solo, se avisa en resultados.
- **La "Desglosada con Código" deja de generarse.** Existía porque la desglosada no llevaba el número
  de cuenta; ahora lo lleva, así que era el mismo archivo dos veces. De paso, el código pasa a
  escribirse en la línea de la desglosada en vez de en una copia: **5.300 líneas menos** por corrida
  guardada. Una corrida vieja se sigue descargando con su columna de cuenta completa.
- **Willy confirmó que la fecha de ingreso se queda** en el archivo, aunque ahora se sepa que la
  desglosada sale del estudio: es el mismo archivo que el cliente venía recibiendo. Con eso se cierra
  el pendiente que arrastraba la spec desde el 2026-08-19.
- 108 asserts en `tests/contaDesglosadaControl.test.js` (26 nuevos) y `npm run test:unit` completo en
  **5.299 asserts, 0 ✗**. E2E de las pantallas del lote Axton y de las fichas por cuenta: 62 tests en
  verde con fixture, y la pantalla revisada en navegador en tema claro y oscuro. Ver **D-095**.

### fix(tests): un e2e que fallaba la mitad de las veces, y el signo de la tanda 5 pasa a estar asserteado — 2026-08-24

- **`tests/e2e/fichasLegajoConcepto.spec.js` flakeaba desde antes de todo el frente del Resumen.**
  Contaba las filas del detalle con `expect(await filas.count())` —una foto sin reintento— justo
  después de abrir la ficha, pero el cuerpo de la ficha se dibuja *al abrirla* (lo asserta el test
  anterior en el mismo archivo), así que la foto salía antes de que existiera la grilla y contaba
  cero. Medido en tres versiones, 9 corridas cada una: **6 fallas en `d9cfe9d` (antes de las tandas),
  5 con las tandas mergeadas, 4 en la rama de docs** — nunca estuvo sano; el reintento de CI lo venía
  tapando. Las dos afirmaciones pasan a la forma que espera. **702 corridas seguidas en verde.**
- **Un caso peor en el mismo archivo:** el test de "el legajo del que no se comparó nada no queda
  aprobado" (D-073) contaba fichas justo después de clickear un chip que re-filtra la lista, y su
  assert es una **ausencia** (`ninguna en verde`). Con la lista todavía sin dibujar, ese test **pasaba
  en vacío**, sin haber mirado ninguna ficha. Ahora espera la lista nueva antes de afirmar.
- **`tests/e2e/loteMeta4.spec.js`** tenía el mismo `count()` crudo tras abrir la Planilla (su helper
  espera la barra, que puede dibujarse antes que la grilla). Endurecido igual, por la misma razón.
  Los otros seis `count()` crudos de la suite ya tienen un assert que espera antes y quedan como
  están.
- **El signo de la tanda 5 pasa a estar asserteado**, en los tests que ya tenía cada control: en
  Asiento de Remuneraciones y Contabilidad Desglosada, el saldo de cada cuenta cae del lado que le
  toca y **el caso espejo intercambia los importes** —lo que prueba que el signo se lee del saldo y
  no está cableado—, y con el asiento cerrado `diffSigned` sale `null` y no en cero. En
  Acreditaciones, donde el signo no puede invertirse por construcción, lo que se fija es que a una
  lista con alerta de integridad **no** se le invente un importe de diferencia. 10 asserts nuevos.
- **`CLAUDE.md` gana tres trampas del entorno remoto** que costaron trabajo en esta sesión: que el
  e2e necesita `PLAYWRIGHT_CHROMIUM_PATH` para arrancar el navegador (sin eso una corrida puede
  terminar sin ejercitar nada — y se reportó una vez como "e2e en verde" sin que fuera cierto); que
  aun con eso los ~17 tests que abren la app real fallan siempre acá porque `index.html` trae Dexie y
  SheetJS por CDN; y la regla del `count()` crudo.
- `npm run test:unit`: **4.456 asserts, 0 ✗**. `npm run check:datos`: limpio.

### chore(resumen): las cinco tandas paralelas del tablero del Resumen se integran en una sola rama — 2026-08-24

- **No cambia nada de lo que ve el analista**: es el trabajo de apilar las tandas 2, 3, 4, 5 y 6 —que
  salieron cada una en su chat, en paralelo, todas partiendo del mismo commit de `main`— en una rama
  única sobre `main`. Con las cinco juntas, **los 21 controles publican `summary.resumen`** y el
  candado de `tests/resumenContract.test.js` se queda sin excepciones.
- **Las cinco tandas habían reservado el mismo número de decisión, D-090.** Al apilarlas se
  renumeraron en orden de tanda: tanda 2 = **D-090**, tanda 3 = **D-091**, tanda 4 = **D-092**,
  tanda 5 = **D-093**, tanda 6 = **D-094**. Se actualizaron todas las referencias cruzadas
  (DECISIONS, CHANGELOG, ESTADO, las specs y `docs/prompts-vista-estandar-resumen.md`).
- **Un solo roce de código**, en los tres módulos que traen dos variantes en el mismo archivo
  (`brutos.js`, `gsPers.js`, `nr.js`): la tanda 2 los tocó por la variante "Controlar" y la tanda 4
  por la de "Generar Reporte", y las dos importaban de `resumenStats.js` — se unificó en un import
  (`resumenStats` + `RESUMEN_BLOCKS`). Es exactamente la lección de D-088, anotada ahora en el §6 de
  la spec.
- Ningún cálculo, conteo ni umbral se movió al integrar. `npm run test:unit` pasa completo:
  **4.446 asserts en 50 archivos, 0 ✗**, con `resumenCruceMeta4.test.js` y `resumenTanda3.test.js`
  sumados a la cadena de `package.json`.
- **Queda por hacer, y no lo puede hacer CI:** que Willy mire el tablero en el navegador. Detalle de
  qué mirar y en qué orden, en `ESTADO.md`. (El signo de los tres controles de la tanda 5, que esta
  entrada dejaba anotado como deuda, quedó cubierto con asserts el 2026-08-24 — ver la entrada de
  esa fecha.)

### feat(resumen): EE x CATEG y Acumuladores Ganancias publican el resumen del tablero — 2026-08-22

- **Tanda 6 de `specs/vista-estandar-resumen.md`**: los dos únicos controles que no cruzan importes
  entre archivos ahora alimentan el tablero del Resumen (D-094). No se tocó el tablero ni el helper
  compartido — ya existían enteros desde la tanda 1 (D-089) — sólo el `summarize` de cada control.
- **EE x CATEG**: el puente del Resumen es de conteos —comparados → coinciden → difieren → sin
  comparar—, la misma cascada que ya usa la ficha de cada legajo. Sin signo ni plata (compara texto:
  puesto, centro de costo, departamento), y el corte por campo no se repite en el tablero: ya lo
  contesta la cuarta solapa "Por campo" de este control.
- **Acumuladores Ganancias**: el puente cuenta legajos en los mismos tres estados que ya define
  `estadoDeFicha()` para el chip de cada ficha (D-077/D-082) — cierra al centavo, sin comparar, con
  diferencia —, sin inventar un cruce de totales en pesos aparte. Sin escala (control de generación,
  D-026): sin unidad de cruce no hay semáforo que dibujar, y el veredicto sigue hablando de la
  reconciliación, como ya declaraba D-077.
- **Ningún conteo cambia.** `unitsWithDiff`/`unitsTotal` de los dos controles quedan exactamente
  igual; lo único nuevo es el sub-objeto `summary.resumen`.
- **La lista de excepciones de `tests/resumenContract.test.js` queda en cero** — los dos migrados
  salen y, con las tandas 2 a 5 apiladas en la misma rama, no queda ningún control sin `resumen`:
  **21 de 21**. El candado pasa de contar excepciones a proteger a los controles que vengan. Cuando
  esta tanda corría sola la lista bajaba de 20 a 18; el detalle está en D-094 punto 3.
### feat(resumen): Asiento de Remuneraciones, Contabilidad Desglosada y Acreditaciones entran al tablero del Resumen — 2026-08-22

- **Tanda 5 de `specs/vista-estandar-resumen.md`** (D-093). Estos tres controles ya tenían el tablero
  disponible desde la tanda 1 (D-089) pero no publicaban los datos que lo llenan, así que su Resumen
  seguía en blanco más allá del veredicto. Ahora, cuando el analista corre uno solo o los mezcla con
  otros controles en el mismo run, ve el puente de la plata, para qué lado está la diferencia y el
  corte por causa, igual que ya lo ve en Control de Netos.
- **Asiento de Remuneraciones (FINADIET) y Contabilidad Desglosada + Asiento (COTY).** El puente es
  DEBE → HABER → descuadre. Cuando el asiento no cierra, el corte "Para qué lado" muestra qué cuentas
  empujan hacia el Debe y cuáles hacia el Haber, y el corte por causa agrupa por centro de costo (en el
  Asiento) o por tipo Resultado/Patrimonial (en la Desglosada) — la cuenta sin código de D-085 sigue
  sin tipo asignable, así que va a "Sin identificar" en vez de a un rubro inventado.
- **Acreditaciones.** El puente es Total liquidación → Diferencia → Total acreditado, con lo que
  todavía está "SIN ASIGNAR" mostrado aparte, sin restarse contra nada. El corte por banco y el de
  empresa sólo se pintan cuando todos los empleados de una lista comparten el mismo valor — una lista
  con varios bancos no se le atribuye a uno solo. El archivo que recibe Finanzas no ganó ninguna
  columna (D-020 sigue en verde).
- Ningún cálculo ni conteo del semáforo se movió en los tres controles: son campos nuevos y opcionales
  (`resumen`, agregado al `summarize`; `bridge`, agregado al `run()`), no ediciones de lo que ya
  calculaban. `tests/resumenContract.test.js` ya no los lista como pendientes.
### feat(resumen): Brutos, GS Pers, NR e Importador de Novedades entran al tablero del Resumen — 2026-08-22

- **Es la tanda 4 de `specs/vista-estandar-resumen.md`** (D-092), sobre el tablero que puso la tanda 1
  (D-089). Antes, el Resumen de un run de Brutos, GS Pers o NR en modo "Generar Reporte" —o de
  Importador de Novedades— quedaba afuera del rediseño: no mostraba el tablero, sólo el aviso genérico
  de "esta corrida sólo incluye controles de generación de reporte".
- **Ahora el veredicto habla del archivo.** En Brutos, GS Pers y NR, el Resumen dice cuántos registros
  se generaron y si el archivo está listo para descargar, o qué falta para que lo esté (por ejemplo,
  que el Tabulado no tiene las columnas configuradas para ese reporte, o que ningún empleado tiene
  valores NR en el período) — la misma información que ya mostraba la solapa Detalle, ahora también en
  el Resumen. En un run de un solo control, el veredicto grande de arriba reproduce ese mismo texto en
  vez de la frase fija que usaba antes para cualquier control sin cruce.
- **Importador de Novedades suma el puente y el corte por empresa** que le faltaban al tablero: qué
  novedades se leyeron de la planilla, cuántas quedan afuera del importador F2 (con el motivo: columna
  sin código, valor no parseable, fila sin legajo) y cuántas entran; y una tarjeta con la Unidad
  Organizativa del archivo. Para que esa tarjeta se dibuje sin un importe que pesar, la tarjeta
  compartida "En qué empresa" aprendió a escalar su barra por cantidad de legajos cuando el control no
  maneja montos (D-092) — el comportamiento con plata, en el resto de los controles, no cambia.
- Verificado con la suite completa de tests unitarios y los 12 casos de `tests/e2e/resultsResumen.spec.js`.
### feat(resumen): el tablero del Resumen llega a Agrupadores, Novedades vs Liquidación, las dos Variaciones y POP — 2026-08-22

- **Es la tanda 3 de `specs/vista-estandar-resumen.md`** (D-091), sobre el tablero que construyó la
  tanda 1 (D-089). Estos cinco controles ya mostraban el veredicto y la escala de severidad; ahora
  también muestran el puente de la plata, para qué lado está la diferencia, los cortes (tamaño,
  rubro causante) y el top 5, igual que Control de Netos.
- **Cruce por Agrupadores**: el puente separa Nómina Maestra → Archivo Resumen → **diferencia neta**
  (puede compensar un agrupador con otro) de la **diferencia total** (la misma que ya suma el
  semáforo). El corte por rubro agrupa por agrupador. **El bloque "Para qué lado" no se muestra
  todavía** — falta que Willy diga si el signo se lee por legajo o por agrupador (D-091).
- **Novedades vs Liquidación**: el puente cuenta pares legajo × concepto (Pedido → Diferencia
  comparada → Liquidado) con las cuatro bandas del cruce como proporción, y "Para qué lado" dice
  "Liquidado de más" / "Liquidado de menos" en vez del genérico "De más/De menos" — para no leer el
  signo al revés de lo que pasó.
- **Variación Sueldos y Variación Conceptos**: el puente es temporal (Período anterior → Variación →
  Período actual) y el signo se lee "Subieron" / "Bajaron". En Variación Sueldos, donde Jornales y
  Mensuales van sumados en una sola columna, el corte por rubro ahora sabe distinguir cuál de los dos
  se movió.
- **Variación entre quincenas (POP)**: sin el reporte de Axton cargado no hay tablero (no hay nada
  que cruzar, igual que los controles que sólo generan un archivo). Con Axton cargado, el puente
  cuenta legajos (Comparados → Con alguna diferencia → Coinciden) — no hay un solo número en pesos
  que resuma una comparación de valor hora, MOD, altas, bajas y neto sin inventar un criterio.
- **Ningún cálculo ni conteo del semáforo se movió** en los cinco controles; lo que se agrega es sólo
  el tablero. De paso se corrigió un enganche en el helper compartido (`resumenStats.js`): un control
  que declara que no puede mostrar el signo ya no perdía, de yapa, el importe de los otros cortes
  (rubro causante, tamaño de la diferencia, top 5) — afecta a cualquier control que use ese caso, no
  sólo a los cinco de esta tanda.
- 33 asserts nuevos en `tests/resumenTanda3.test.js` (en la cadena) + 3 en `tests/resumenStats.test.js`,
  con datos inventados y jugadores de Banfield. **No verificado en el navegador ni contra ningún
  archivo de cliente real.**
- **Decisiones que esperan a Willy en pantalla**, todo en D-091: el signo de Agrupadores (§7.6), y si
  la variación neta de Variación Conceptos —que compensa entre dos conceptos que se mueven en
  direcciones opuestas— es el criterio correcto.
### feat(resumen): el checklist de Marval arma su primer tablero real (Cruce Meta4) — 2026-08-22

- **Tanda 2 de `specs/vista-estandar-resumen.md`** (D-090), sobre el tablero que construyó la tanda 1
  (2026-08-21, Control de Netos de piloto). Los seis controles del Cruce Meta4/Marval —Brutos, GS
  Pers, Control NR, Rendimiento vs Tabulado, Rendimiento vs Asiento y Rendimiento x EE— publican
  `summary.resumen`.
- **Lo que cambia para el analista.** El tablero del Resumen ya existía desde la tanda 1, pero para
  estos seis controles se mostraba "en blanco" (los bloques ricos se omitían por falta de datos). Con
  esta tanda, un run del checklist de Marval que corre los seis controles juntos arma su primer
  tablero 3b real: el puente de cada control, para qué lado, los cortes por rubro causante y el top 5
  aparecen con datos, y la grilla de 3b puede cruzar los seis por primera vez.
- **El corte por causa de cada control**: Brutos y GS Pers separan sus dos conceptos (SAL_BASE /
  A_CTA_FUT_AUMEN; GTOS_PERSONALES / DTO_COCHERA), NR arranca por las 2 bandas (Indemnizatorios /
  Otros NR) y no por los 18 conceptos, Rendimiento vs Tabulado y Rendimiento vs Asiento —donde la
  unidad es el centro de costo, no el legajo— abren en las 5 categorías de Rendimiento, y Rendimiento
  x EE no tiene corte por causa (un solo importe, Costo Total).
- **El corte cruzado por centro de costo ya funciona**: Rendimiento vs Tabulado y Rendimiento vs
  Asiento arman la misma clave para el mismo centro de costo aunque uno lo escriba con tilde y el
  otro sin tilde, así el corte que cruza los dos controles en 3b los puede unir (D-090).
- **Ningún cálculo ni conteo existente se movió** en los seis controles — sólo se agregaron los
  campos que el tablero necesita (`resumen`, `bridge`, `legajoKeyMode`). Los tests previos de cada
  control siguen en verde.
- **Limitación que queda, no resuelta por esta tanda**: Rendimiento vs Tabulado no tiene la lista de
  centros de costo que están en el Tabulado y no en el Rendimiento (sólo la inversa), así que su
  puente sólo informa "sin comparar" en una dirección. Rendimiento vs Asiento sí tiene las dos y su
  puente cubre las dos.
- `tests/resumenCruceMeta4.test.js` (nuevo, en la cadena), datos inventados y jugadores de Banfield.
  Corrida completa de `test:unit`, 0 ✗.
- No se pudo verificar el tablero en el navegador desde este entorno (CDN de xlsx.js/Dexie
  bloqueado) — queda pendiente que Willy lo mire en los tres temas.

### feat(resumen): el hero del Resumen del run pasa a ser un tablero — 2026-08-21

- **Es la tanda 1 de `specs/vista-estandar-resumen.md`** (D-089), sobre el handoff hi-fi de
  `docs/handoff-resumen-netos.md` (pantallas 3a y 3b). Control de Netos es el piloto; las tandas 2 a 6
  cablean los otros 20 controles y no vuelven a tocar el tablero.
- **Lo que el analista ve en lugar del hero.** Antes: un círculo con `!`, "116 legajos con
  diferencias", una bajada y cuatro KPIs que repetían el mismo dato — y el único texto sobre gravedad
  ("verde 0 % · amarillo ≤2 % · rojo >2 %") como nota al pie en 11 px. Ahora la pantalla contesta tres
  preguntas en orden:
  1. **¿Se libera?** El veredicto es una acción en palabras —"No liberar la liquidación" / "Liberar con
     reparos" / "Listo para liberar"—, con la escala de severidad dibujada contra el umbral REAL del
     semáforo y el múltiplo ("el corte de rojo es 2 % de los legajos: este run está 15 veces arriba").
     Los cuatro KPIs ahora suman **Sin comparar** y **Tolerancia**, que eran la primera pregunta del
     analista y no estaban.
  2. **¿Cuánta plata es?** El puente Neto teórico → + Explicado por el mes → + Sin explicar → Neto
     liquidado, con la barra que pone la cifra en escala ("lo sin explicar es el 1,63 % del neto
     teórico del mes"), y "Para qué lado" con el neto y el bruto al pie.
  3. **¿Qué reviso primero?** Tres cortes —por tamaño de la diferencia, por empresa y por rubro
     causante—, la evolución mes a mes del control con el umbral punteado, y los 5 legajos que
     concentran la plata, cada uno con su link a la ficha.
- **Un run de varios controles se ve distinto (3b).** El veredicto se comprime, aparece la tira de
  semáforos, una tarjeta por control con su % y su sparkline, **los verdes agrupados en una sola card**
  ("4 controles en verde · no hay nada que revisar acá" — con 9 controles son 6 cards en vez de 9), y
  dos cortes que sólo existen cruzando controles: dónde se concentra por empresa y los legajos que
  aparecen en varios controles ("un legajo en 4 controles suele ser un dato mal cargado, no cuatro
  errores distintos").
- **"Ver los N →" ahora llega al Detalle con el filtro puesto**, y "ficha →" abre la ficha de ese
  legajo. Antes el link llevaba a una tabla de 380 filas y había que volver a buscar los 19 que uno
  venía a ver. Un cartel dice por qué el filtro arrancó activo.
- **El corte por causa nunca se muestra completo sin serlo.** Lo que el motor no puede atribuir sale
  con su banda rayada de "Sin identificar" y su conteo ("el motor le pone rubro a 70 de 116 legajos"),
  y si no puede atribuir ninguno la card no se dibuja.
- **Ningún cálculo ni conteo se movió.** Los números del semáforo se cuentan igual, en la unidad que
  declara cada control, y el color sigue saliendo de `computeSemaforoStatus()` — no hay ningún 2 %
  escrito en el tablero. Lo que cambió entero es el copy, así que `tests/heroUnitNaming.test.js` se
  reescribió: las siete reglas son las mismas (un run por centro de costo no dice "legajos", dos
  controles sobre la misma nómina no son 760 legajos), las frases son otras.
- **Para que salga por defecto en todo control nuevo:** la receta de `.claude/skills/nuevo-control/`
  ganó el 6º punto de integración (declarar `summary.resumen` vía `resumenStats`), y
  `tests/resumenContract.test.js` recorre el registry y **deja el PR en rojo** si un `summarize` no lo
  publica. La lista de 20 excepciones se achica sola: el test también falla si una excepción ya no
  hace falta.
- 101 asserts nuevos (`tests/resumenStats.test.js` + `tests/resumenContract.test.js`, en la cadena) y
  5 e2e nuevos, con datos inventados y jugadores de Banfield. Verificado en navegador en los tres
  temas contra el handoff, bloque por bloque.
- **Dos decisiones que esperan a Willy en pantalla:** el ancho (arrancó respetando el tope de 1280 px
  de D-060, con las tres columnas de cortes a 1fr; el diseño está armado a 1352) y si la historia
  compara contra la corrida definitiva de cada período (arrancó con definitiva, como asume el
  handoff). Y una tercera, de criterio: de dónde sale el rubro causante de Netos (hoy, las marcas que
  el propio control detecta). Todo en D-089.

### fix(paso2): el reporte de cuentas dejaba de parecer necesario y el asiento salía sin armar — 2026-08-21

- **El síntoma:** se corre Contabilidad Desglosada + Asiento, y la pantalla termina en la desglosada — el asiento no aparece por ningún lado. No estaba roto: **el asiento no se arma si no se carga el "Reporte de Cuentas de Redefinición" del cliente**, que es de donde sale el código de cada cuenta.
- **La causa:** ese archivo es opcional, así que en el Paso 2 va en el renglón chico del final, y ahí decía la frase genérica de cualquier opcional: *"El control corre igual sin este archivo"*. Para este control eso es falso — sin él falta la mitad del entregable. Ahora dice qué se pierde: **"Sin él sale la Contabilidad Desglosada, pero NO el Asiento Contable: el código de cada cuenta sale de acá."**
- **La tarjeta de la última pantalla antes de los resultados nombra la unidad del control.** Decía "273 **unidades** cruzados" en los dos controles que miden cuentas contables (la Contabilidad Desglosada y el asiento de FINADIET); ahora dice "273 cuentas contables cruzadas". Era una segunda tabla de nombres que se había quedado atrás de la de la pantalla de resultados — y al ponerlas frente a frente apareció otra: a los listados de Acreditaciones una pantalla los llamaba "listas" y la otra "listados". Quedaron las dos igual, con un assert que falla si vuelven a separarse.
- **Nada del cálculo cambia**: los mismos tres archivos, las mismas columnas y los mismos totales. Verificado de punta a punta en un navegador con los dos archivos reales de COTY de 05/2026 —cargar los dos archivos, ejecutar y llegar a los resultados— con el asiento de 273 líneas y sus tres solapas en su lugar.

### feat(ee-categ): ficha por legajo y matriz campo × legajo ("Por campo") — 2026-08-21

- **Es la tanda 6 de `specs/vista-estandar-resultados.md`** (D-082, §9 punto 6), en la rama
  `feat/vista-estandar-ee-categ` (PR #184), construida sobre la tanda 2 (D-078). Integrada a `main` el
  2026-08-21 junto con las otras siete tandas paralelas (D-088).
- **EE x CATEG suma la solapa Fichas.** Hasta ahora el detalle era una fila por campo que no coincidía,
  así que un legajo con tres campos mal aparecía tres veces y no se lo podía ver entero. Ahora es una
  tarjeta por legajo: cerrada muestra legajo, nombre y cuántos campos no coinciden; abierta trae la tira
  de conciliación —acá no es una cascada de importes sino el conteo de campos del cruce: sin comparar →
  comparados → coinciden → no coinciden—, un renglón por campo con el valor de cada lado marcando el que
  difiere, y una conclusión que dice si el problema parece de ese empleado o de una carga masiva.
- **Cuarta solapa "Por campo": la matriz campo × legajo.** Filas = Puesto, Centro de costo, Departamento,
  con en cuántos legajos no coincide cada uno, el % sobre los comparados, cuántos coinciden, cuántos
  quedaron sin comparar, y un badge ("Parece una carga masiva" / "Casos puntuales" / "Coincide en todos" /
  "No se pudo comparar"). Ordenada de peor a mejor. Sin fila de TOTAL: sumar "legajos comparados" de tres
  campos daría 300 sobre 100 empleados.
- **El legajo que está en un archivo y no en el otro** sale como "sin comparar" en la ficha y en la
  matriz, y su número grande es "—", nunca 0 (D-073). Ningún conteo del semáforo cambió: la unidad sigue
  siendo el legajo.
- **La planilla de la tanda 2 (las tres tablas de diferencias fundidas en una, con columna "Qué pasa") no
  se tocó.** Cambio cosmético: la columna "Campo" dice "Centro de costo" en vez de "CENTRO_COSTO", porque
  ahora ese rótulo se comparte con la ficha y la matriz.
- **Una corrida guardada antes de este cambio no rompe la pantalla.** Las corridas se guardan en la base
  y se vuelven a dibujar tal cual; las viejas sólo tienen los campos que NO coincidían, y con eso no se
  puede armar la ficha ni la matriz sin inventar los que sí coincidían. Ahí esas dos solapas no se
  ofrecen y el Resumen dice que hay que volver a correr el control con los mismos archivos.
- Piezas compartidas, chicas y genéricas: el número grande de la ficha (`js/ui/fichaList.js`) acepta un
  conteo además de un importe; el KPI de la selección (`js/ui/tableTools.js`) acepta `amountDecimals: 0`;
  `renderResumenDetalle()` (`js/ui/resultBlocks.js`) acepta `extraTabs` para la solapa que la spec le
  reconoce por nombre a un control en el mapa del §8.
- `js/controls/catXEmpleados.js`, `js/ui/fichaList.js`, `js/ui/resultBlocks.js`, `js/ui/tableTools.js`.
  `tests/catXEmpleadosControl.test.js` pasa de 8 a 35 asserts; `tests/vistaEstandar.test.js` suma 2;
  nuevo e2e `tests/e2e/eeCategFichas.spec.js` (12 tests); se adapta `tests/e2e/loteMeta4.spec.js` (de la
  tanda 2) para buscar la solapa Planilla por nombre y no por posición, y para mirar sólo el panel de la
  solapa activa; el fixture `tests/e2e/fixtures/loteMeta4.js` suma un campo con carga masiva (el puesto no
  coincide en 3 de 5 legajos) para que las cuatro lecturas se vean en pantalla. `test:unit` verde entero,
  e2e completo verde (201 passed, 3 skipped), revisado en Chromium en los tres temas con el fixture del
  lote Meta4. **No se pudo llegar a la pantalla del control dentro de la app entera**: hace falta un
  archivo real de cliente.
- **Tres decisiones tomadas sin Willy presente, a confirmar** (D-082): cuatro solapas y no tres para este
  control; el corte de "carga masiva" (un tercio de los legajos comparados y al menos 3); y los rótulos de
  campo en criollo (Puesto / Centro de costo / Departamento) reemplazando a PUESTO/CENTRO_COSTO/DEPTO en
  toda la pantalla.
- Ver `specs/vista-estandar-resultados.md` (§2, §7, §8 y §9 al día), **D-082**.

### feat(ui): barra estándar y planilla con bandas en las diez pantallas del lote Meta4/Marval — 2026-08-20

- **Es la tanda 2 de `specs/vista-estandar-resultados.md`** (D-078, §9 punto 2): Brutos, GS Pers y
  Control NR (Controlar y Generar Reporte de los tres), Rendimiento vs Tabulado, Rendimiento x EE,
  Rendimiento vs Asiento y EE x CATEG pasan a la barra y la planilla estándar. Ningún cálculo cambió: en
  las diez pantallas se compararon los números de antes y después, fila por fila y columna por columna.
- **La solapa que antes se llamaba "Detalle" pasa a llamarse "Planilla" en las diez.** Arriba lleva la
  misma barra que Acumuladores Ganancias — los cinco chips de estado en el mismo orden, el buscador,
  `Marcas ▾` donde el control tiene un segundo eje, los KPIs y el `⬇ Exportar ▾` siempre último a la
  derecha — y la tabla se arma con rubros agrupados en bandas y la base de cálculo abajo de cada título,
  para que la planilla se explique sola.
- **En Brutos y GS Pers (Controlar y Generar Reporte) y en Control NR (Controlar y Generar Reporte)**, el
  encabezado deja de pintarse con colores escritos a mano — desaparece un violeta que no era de la marca
  — y pasa al tinte de banda compartido. En Control NR, los 18 conceptos siguen siendo un desplegable,
  ahora `Marcas ▾`, y cada marca dice "el legajo liquidó ese concepto" (no "tiene diferencia ahí").
- **Rendimiento vs Tabulado y Rendimiento x EE**: la lista de qué conceptos del Tabulado componen cada
  columna sale del encabezado (donde con quince conceptos no entraba) y pasa a una leyenda desplegable
  arriba de la planilla, con la misma información.
- **Rendimiento vs Asiento** pierde el orden por columna de su planilla principal (clickear el
  encabezado) — vuelve cuando el control tenga su ficha por centro de costo — y el desglose que colgaba
  de la fila de TOTAL (el desglose por celda, centro de costo por centro de costo, sigue igual). El
  rótulo de esa fila pasa de "TOTAL GENERAL" a "TOTAL — N centros de costo", como en el resto de las
  planillas.
- **EE x CATEG**: las tres tablas de diferencias que tenía (falta en el Tabulado / falta en Rep. Categ. /
  campo que no coincide) se fusionan en una sola planilla, con una fila por caso y una columna "Qué
  pasa". Sin bandas y sin fila de TOTAL — compara campos de texto, no importes. Las dos distribuciones
  (por puesto y por centro de costo) siguen abajo, sin cambios.
- **Tres bugs que aparecieron al migrar, arreglados en la pieza compartida y que afectan a los 21
  controles, no sólo a estos diez:** una solapa se dibujaba con el monto de diferencia fijo de $ 0,01 en
  vez del monto que configuró el cliente, así que el mismo legajo podía figurar "sin diferencia" en el
  Resumen y en rojo en la Planilla; las dos primeras celdas de la fila de bandas no tomaban el color de
  fondo de la banda (se veían en blanco, invisibles); y en los controles con una sola columna de
  identificación (GS Pers), el rótulo de la fila de TOTAL se pisaba con una suma apenas el analista
  filtraba.
- Pieza nueva: `js/ui/planillaPanel.js` (`renderPlanillaPanel()`), el gemelo de la ficha para la solapa
  Planilla — un control declara sus columnas, en qué estado cerró cada fila y qué exporta, y hereda la
  barra, el TOTAL y el cruce de filtros.
- `js/ui/planillaPanel.js` (nuevo), `js/ui/tableTools.js`, `js/ui/resultBlocks.js`, `css/results.css`,
  `js/controls/brutos.js`, `js/controls/gsPers.js`, `js/controls/nr.js`, `js/controls/rendVsTabu.js`,
  `js/controls/rendXEe.js`, `js/controls/rendVsAsiento.js`, `js/controls/catXEmpleados.js`. 68 asserts en
  `tests/vistaEstandar.test.js` y 92 pruebas de navegador nuevas en `tests/e2e/loteMeta4.spec.js` con su
  fixture (`tests/e2e/fixtures/loteMeta4.html`/`.js`), datos inventados (jugadores de Banfield).
  Verificado en Chromium, tres temas, con fixture — el mismo `run()` y el mismo `render()` de cada
  control con datos inventados. **No se corrió ningún control de punta a punta en la app entera**: no hay
  archivos de cliente en el repo con los cuales llegar a una pantalla de resultados por el camino del
  analista. Los tres e2e que apuntaban a la solapa "Detalle" vieja se actualizaron
  (`detalleTabla.spec.js`, `gridHeaderContrast.spec.js`, `resultsResumen.spec.js`).
- Integrada a `main` el 2026-08-21 junto con las otras siete tandas paralelas (D-088); sigue pendiente
  que Willy mire las diez pantallas en el navegador. Ver `specs/vista-estandar-resultados.md` (§8 y §9
  al día), **D-078**.

### feat(acreditaciones): solapa Fichas, una tarjeta por lista de acreditación — 2026-08-21

- **Es la tanda 8 de `specs/vista-estandar-resultados.md`** (§9, punto 8): "Acreditaciones — Generar
  Reporte" gana la solapa Fichas. La tarjeta es por **lista** de acreditación, no por legajo — la unidad
  de este control es la acreditación y no el empleado-mes (D-021), y sigue siendo la única excepción
  conocida a la regla de consolidar por legajo. Ningún conteo del semáforo cambia: la unidad sigue siendo
  `'lista'` y `unitsTotal`/`unitsWithDiff` siguen contando listas formadas + grupos pendientes.
- **Cerrada:** el número de lista en el avatar, `código — liquidación` como nombre (por ejemplo
  "1Q — 1era Quincena"), la empresa en el tag, y en la línea de contexto la fecha de acreditación,
  cuántas acreditaciones tiene la lista, qué listados del archivo entraron y qué hoja del `.xlsx` es. Si
  el reporte no cierra contra el archivo de Axton, la lista sale en rojo con el badge "El reporte no
  cierra" — el mismo criterio con el que ya se pintaba la Planilla: si el cuadre global no da, el reporte
  entero es sospechoso y todas las listas salen marcadas, no sólo la que tiene la alerta.
- **Abierta:** la tira va del listado de pago (cuántas acreditaciones trae) a lo que sale por el banco,
  descontando las que quedaron sin importe y separando lo que queda para revisar; el desglose por banco
  (lo que mira tesorería antes de mandar la lista); si hay alertas, una segunda tabla con cuántas hay de
  cada tipo y el detalle fila por fila con el legajo y por qué quedó marcada; y una conclusión que es una
  instrucción ("antes de mandarla al banco, resolvé…"), no un resumen del importe que ya se ve arriba.
- **Todo lo de HR queda en la pantalla, no en el archivo (D-020), y ahora está escrito como assert**: el
  conteo de acreditaciones, el desglose por banco, las alertas y el legajo marcado se ven en la ficha; el
  `.xlsx` que recibe Finanzas sigue con sus 7 columnas de pago y ninguna más — el test lo compara contra
  `EXPORT_CONTRACTS.acreditaciones_reporte.columns`.
- **El aviso de "grupo sin fecha de acreditación" y la lista de fechas asignadas a mano se movieron arriba
  de las tres solapas** (antes vivían adentro de la Planilla). Bloquean el export, y con la vista estándar
  la pantalla abre en Fichas justo cuando hay un grupo pendiente — adentro de la Planilla quedaban
  invisibles en ese momento. Decisión tomada sin Willy presente, a confirmar (D-083).
- **Bug arreglado en la pieza compartida `js/ui/fichaList.js`:** `renderFichasPanel()` le leía `.value` al
  `<div>` que envuelve al `<select>` del "Orden ▾" en vez de al `<select>`, así que el desplegable se veía
  pero nunca ordenaba nada — en ninguna pantalla que ya usara la pieza. Afectaba también a Acumuladores
  Ganancias (el control piloto de la tanda 1).
- **Y el buscador de la solapa Fichas ahora puede decir qué se busca en cada control.** Antes dejaba
  siempre "Buscá por legajo o nombre…", que es el texto correcto en los 7 controles cuya unidad es el
  legajo y engaña en los 3 donde es el centro de costo, la cuenta contable o la lista: pedía un dato que
  la ficha no tiene. `renderFichasPanel()` acepta `searchLabel` y `searchPlaceholder` —el mismo
  pass-through que ya tenía la Planilla—, y en Acreditaciones las dos solapas buscan por número de lista,
  liquidación, fecha o listado.
- `js/controls/acreditaciones.js`, `js/ui/fichaList.js`, `scripts/check-datos-sensibles.mjs` (allowlist del
  fixture nuevo). `tests/acreditacionesControl.test.js` gana 35 asserts para la función pura
  `buildAcreditacionesFichas(res)`. `tests/e2e/acreditacionesFicha.spec.js` (nuevo, 12 pruebas) sobre el
  fixture `tests/e2e/fixtures/acreditacionesFicha.html`; datos inventados, jugadores de Banfield.
  `tests/e2e/vistaEstandar.spec.js` (Acumuladores) vuelve a pasar después del arreglo del "Orden ▾".
  Verificado en navegador en los tres temas.
- Ver `specs/vista-estandar-resultados.md` (§8 y §9 al día), `specs/control-acreditaciones-axton.md`,
  D-020, D-021, D-074, **D-083**.

### fix(ui): reabrir una corrida vieja del asiento no marca todas sus cuentas en rojo — 2026-08-21

- La pantalla de resultados se vuelve a dibujar sobre lo que quedó guardado en el navegador, así que
  **abrir el asiento del mes pasado** pasa por la ficha por cuenta nueva. Esas corridas se guardaron antes
  de que existiera el desglose por concepto, y la ficha las leía como "los conceptos no suman al saldo":
  todas las cuentas en rojo diciendo algo falso, y el analista teniendo que decidir si le cree a la
  pantalla o al archivo que ya mandó.
- Ahora la conciliación distingue **las tres cosas** que antes eran dos: el desglose suma, el desglose **no**
  suma, o **la corrida no lo guardó** (`null`, que no es `0` ni `false` — la regla de siempre). En ese
  último caso la ficha muestra los dos lados y el saldo en vez de inventar un "Suman al DEBE 0,00", no
  dibuja la tabla de detalle, y la conclusión dice que hay que volver a ejecutar el control para verlo.
- De paso, dos cosas que se veían en pantalla: la concordancia de singular y plural ("sus 1 concepto suman
  exacto") y una marca que repetía abajo de la tarjeta lo que ya decía el badge de al lado del nombre.
- `js/ui/fichaCuenta.js`, `js/controls/finadietAsiento.js`, `js/controls/contaDesglosada.js`,
  `tests/fichasCuentaContable.test.js`.

### feat(ui): ficha por cuenta contable en el Asiento de Remuneraciones y en la Contabilidad Desglosada — 2026-08-21

- **Es la tanda 7 de `specs/vista-estandar-resultados.md`** (§9, punto 7): los dos controles cuya unidad
  no es el empleado sino la **cuenta contable** —Asiento de Remuneraciones (FINADIET) y Contabilidad
  Desglosada + Asiento (COTY)— ganan su solapa Fichas. Antes, ver qué conceptos de liquidación componen el
  saldo de una cuenta exigía bajar el `.xlsx` y filtrar a mano.
- **Ficha cerrada:** número y nombre de la cuenta, su DEBE, su HABER y si cuadra, sin abrirla. **Ficha
  abierta:** una tira que va de "cuántos conceptos la componen" a "cuánto suman al DEBE / al HABER / al
  saldo / lo que queda sin explicar", más una tabla con una fila por concepto —con su **código**— y el
  efecto de cada uno sobre el saldo.
- **El saldo se llama distinto en cada archivo y la ficha respeta esa palabra:** en FINADIET es "SALDO", en
  la Contabilidad Desglosada con asiento armado es "NETO" (así lo rotula cada `.xlsx`); la cuenta detrás es
  la misma (DEBE − HABER).
- **Los dos controles cuadran al centavo contra sí mismos, no contra un umbral:** el chip "Dentro del
  margen" sale igual, en gris con su 0, con el motivo en el `title`.
- **En FINADIET, las cuentas y los centros de costo sin clasificar entran como ficha propia**, en "Sin
  comparar", con saldo `—` (nunca `0,00`) y una conclusión que dice qué cargar en el Paso 2 — antes sólo se
  veían en el Resumen.
- **Se corrige un criterio que había quedado mal en la tanda 3 (D-085):** en la Contabilidad Desglosada,
  una cuenta sin código pasa de leerse "Con diferencia" a leerse "Sin comparar", en las dos solapas del
  control (Fichas y Planilla) — no hay ninguna diferencia de importe, lo que falta es el Reporte de
  Cuentas de Redefinición del cliente.
- **Dos huecos corregidos de paso:** el buscador de la solapa Fichas (pieza de la tanda 1) siempre decía
  "Buscá por legajo o nombre…", aunque la pantalla fuera por cuenta contable; ahora cada control puede
  poner su propio texto (`searchLabel` / `searchPlaceholder` en `js/ui/fichaList.js`). Y en la Planilla de
  la Desglosada, las marcas "Sólo el DEBE" / "Sólo el HABER" (tanda 3) comparaban contra `'D'` / `'H'`
  cuando la columna trae `'DEBE'` / `'HABER'`: las dos salían siempre en gris con `(0)`.
- **Ningún número que calcula el control cambió** (lo que cambia es cómo se lee en pantalla una cuenta sin
  código, ver el punto de D-085). Se corrió el módulo de la tanda 3 y el de esta tanda sobre
  la misma entrada sintética y los balances, las líneas del asiento, las cuentas patrimoniales y el
  semáforo completo dieron idénticos en los dos controles; lo único que se agregó es el campo `conceptos`
  en cada línea del asiento.
- **Nada de esto agrega un dato del empleado a ningún archivo exportado.** La ficha es pantalla; los tres
  `.xlsx` y el CSV de la Desglosada salen con las mismas columnas que ya tenían. Sigue pendiente que Willy
  confirme si la Contabilidad Desglosada sale del estudio (D-066 §4/§8) — esta tanda no lo resolvió.
- Piezas nuevas y compartidas por los dos controles: `js/controls/cuentaConceptos.js` (el desglose por
  concepto, con clave por código) y `js/ui/fichaCuenta.js` (la conciliación de la cuenta, la tira, la
  tabla de detalle y la línea de contexto).
- `js/controls/finadietAsiento.js`, `js/controls/contaDesglosada.js`, `js/ui/fichaList.js`.
  `tests/fichasCuentaContable.test.js` (123 asserts, sumado a `test:unit`) + `tests/e2e/fichasCuenta.spec.js`
  (20 tests, tres temas). Datos inventados, jugadores de Banfield.
- Ver `specs/vista-estandar-resultados.md` (§8 y §9 al día), `specs/finadiet-asiento-remuneraciones.md`,
  `specs/conta-desglosada-asiento.md`, **D-084, D-085**.

### feat(ui): barra estándar y planilla con bandas en el lote Axton/general — 2026-08-20

- **Es la tanda 3 de `specs/vista-estandar-resultados.md`** (§9, punto 3): nueve pantallas pasan a la vista
  estándar — Cruce por Agrupadores, Variación Sueldos, Variación Conceptos, Variación entre quincenas
  (POP), Acreditaciones, Importador de Novedades, Novedades vs Liquidación, Asiento de Remuneraciones
  (FINADIET) y Contabilidad Desglosada. **La tanda 2 (lote Meta4/Marval, 10 pantallas) corre en paralelo,
  en otra rama, y no está en esta entrada.** Ningún cálculo ni conteo cambia en ninguna de las nueve.
- **Se jubilan las tres barras propias** de Agrupadores, Variación Sueldos y Variación Conceptos, y el
  botón suelto "🖨 Imprimir / PDF" de Variaciones, que ahora es un ítem más del `⬇ Exportar ▾`.
- **Cruce por Agrupadores** pasa de una tabla por agrupador —una fila por legajo en cada una, ~1000 filas
  para ~100 empleados, con un corte "por rendimiento" en 100 filas— a **una sola planilla**, una fila por
  legajo con una banda por agrupador. El estado de cada fila lo sigue decidiendo `tieneDiff` del panel
  del Paso 2, con su mismo monto, porcentaje y marcado de faltantes — los chips no leen el monto del
  cliente acá (D-069).
- **Novedades vs Liquidación** pasa de cuatro tablas —una por banda del cruce— a **una planilla**: las
  cuatro bandas ahora se leen en los cinco chips de estado (difiere → Con diferencia; coincide → Al
  centavo o Dentro del margen; no comparable y sin contraparte → Sin comparar), y lo que el estado no
  distingue quedó en `Marcas ▾`.
- **Importador de Novedades, Asiento de Remuneraciones y Contabilidad Desglosada** cambian su desplegable
  de "Vista"/"Solapa"/"Archivo" por sub-solapas anidadas dentro de Planilla, cada una con su propia barra
  estándar completa — el mismo patrón que ya usaba Acumuladores para sus dos hojas.
- **Los dos asientos** (Remuneraciones y Contabilidad Desglosada) agrupan las columnas de importe en las
  bandas DEBE y HABER; como cuadran al centavo contra sí mismos, el chip "Dentro del margen" sale
  deshabilitado con el motivo en su `title`, no oculto.
- **Variación entre quincenas (POP):** el valor hora no lleva TOTAL al pie —sumar el valor hora de
  legajos distintos no da un número que signifique algo, y el pie que había antes tampoco lo hacía—; es
  la única columna de importe de las nueve pantallas sin TOTAL, y la spec pide TOTAL en todas (D-081).
- **Pieza compartida:** `js/ui/planillaPanel.js`, el gemelo de `renderFichasPanel()` para los
  controles que no llevan ficha — el control declara sus columnas y en qué estado cerró cada fila, nada
  más. La tanda 3 la había escrito como archivo nuevo para no pisarse con la tanda 2, que hizo lo mismo
  con el mismo nombre; **al integrar quedó una sola pieza para los 19 controles de los dos lotes**
  (D-079, D-088).
- **Dos arreglos en piezas compartidas que valen para los 21 controles, no sólo estos nueve** (D-080):
  `js/ui/tableTools.js` contaba la paginación sobre el índice original de la fila y no sobre las que
  pasan el filtro — buscar un legajo que estaba en la fila 300 no mostraba nada, y el botón "Mostrar
  todas" además se ocultaba, sin salida; y `css/results.css` pintaba el rótulo de la segunda banda en
  celeste sobre blanco cuando la planilla tiene sólo dos bandas (se ve en Variación Sueldos, la primera).
- **Un desvío deliberado respecto de la spec:** `Marcas ▾` queda a la izquierda del buscador, copiando al
  piloto de la tanda 1 (Acumuladores) en vez del §3 de la spec, que lo pide a la derecha — para que las
  21 pantallas queden iguales entre sí, que es el objetivo real (D-081).
- `js/ui/planillaPanel.js` (nuevo), `js/ui/tableTools.js`, `css/results.css`,
  `js/controls/agrupadores.js`, `js/controls/variaciones.js`, `js/controls/popVariaciones.js`,
  `js/controls/acreditaciones.js`, `js/controls/novedadesImportador.js`,
  `js/controls/novedadesLiquidacion.js`, `js/controls/finadietAsiento.js`,
  `js/controls/contaDesglosada.js`. `tests/vistaEstandarLote.test.js` (sumado a `test:unit`) + recorrido
  de las nueve pantallas en `tests/e2e/vistaEstandarLote.spec.js`, tres temas. Datos inventados,
  jugadores de Banfield.
- Ver `specs/vista-estandar-resultados.md` (§7, §8 y §9 al día), D-074, D-077, **D-079, D-080 y D-081**.

### feat(ui): tanda 4 de la vista estándar — ficha de legajo × concepto en Control NR, Novedades vs Liquidación y Variación Conceptos — 2026-08-21

- Los tres controles donde la unidad es el legajo y adentro hay varios conceptos suman la solapa
  **Fichas** (§4 y §9 de `specs/vista-estandar-resultados.md`), reusando `js/ui/fichaList.js` de la
  tanda 1 (D-077): no se escribió ninguna ficha nueva, sólo el contenido que cada control le pasa.
  Variación Sueldos no lleva ficha porque su fila ya dice anterior/actual/variación.
- **Control NR**: cada tarjeta abre con el total del Reporte NR contra el total del Tabulado, la
  diferencia de lo que sí se pudo comparar y cuántos de los conceptos liquidados por ese legajo
  quedaron a revisar; adentro, un renglón por concepto con su código, los dos lados y la diferencia
  (verde suave lo que el Tabulado tiene de más, rojo suave lo que tiene de menos). Las marcas de la
  tarjeta y del `Marcas ▾` son los conceptos que ese legajo liquidó.
- **Novedades vs Liquidación**: la tarjeta separa la diferencia de importe de la diferencia de
  cantidad, porque una cantidad liquidada de más o de menos no se mide en la misma unidad que la
  plata. Adentro, una tabla de ocho columnas junta las cuatro bandas del cruce (coincide, difiere,
  no comparable, sin contraparte) en un solo lugar, con el motivo de cada una.
- **Variación Conceptos**: la tarjeta muestra el período anterior, el actual y la variación (en ese
  orden — ver DECISIONS), y adentro el detalle trae el escalón de la escala cuando el control lo
  detectó (`100 % → 70 %`).
- **Bug de criterio corregido al mirar la pantalla en Control NR**: la diferencia por legajo se
  calculaba como la resta de los dos totales, y eso cuenta el lado que falta como si valiera cero —
  un legajo con un importe en un concepto que el Tabulado no informa salía con una diferencia
  negativa por ese mismo importe, cuando lo real es "no se puede comparar". Ahora la tira suma sólo
  los conceptos comparables (`Diferencia comparada`); los dos totales de arriba siguen siendo los de
  cada archivo, y lo que quedó sin comparar se dice en la conclusión, con el importe y de qué lado
  está.
- `js/controls/tabCodes.js` — `codeOfColumn(header)` nuevo: dado un encabezado de columna ya
  resuelto, devuelve el código de concepto que declara (`'4899-COCHERA_IG'` → `'4899'`). Es la
  vuelta de `buildColByCode()` y es lo que permite que la ficha nombre un concepto por su código y
  no por su nombre, que el cliente puede renombrar.
- `js/ui/fichaList.js` — el pie de la tabla de detalle acepta `foot.key` para caer en la columna que
  el control declare como cierre, no siempre en la última (Variación Conceptos tiene una columna de
  % después de la variación).
- `css/results.css` — el detalle de la ficha scrollea adentro de su propio recuadro
  (`.ficha-detail { overflow-x: auto }`): en Novedades son ocho columnas.
- Los tres controles pasan `conDiferencias` a `renderResumenDetalle` para abrir en Fichas cuando la
  corrida terminó con diferencias, como el resto de la vista estándar.
- `tests/fichasLegajoConcepto.test.js` (nuevo, 109 asserts) y `tests/e2e/fichasLegajoConcepto.spec.js`
  (nuevo, 25 tests, con los fixtures `nrFichas.html` y `variacionesConceptosFichas.html`) — sumados a
  la cadena de `test:unit` / e2e. `tests/e2e/novedadesLiquidacion.spec.js` se actualizó para abrir la
  solapa Resumen antes de mirarla, porque ahora ese control puede abrir en Fichas. Verificado en
  Chromium real con fixtures (el entorno remoto bloquea el CDN de Excel/Dexie), los cinco estados y
  los tres temas de cada pantalla.
- Ver `specs/vista-estandar-resultados.md` §4, §8 y §9, y **D-086** en `DECISIONS.md` — seis decisiones
  de esa entrada están tomadas sin Willy presente y esperan su confirmación. Al integrar, la entrada
  pasó de D-078 a D-086: las tandas 2 y 3 ya se habían llevado esos números.

### feat(ui): Cruce por Agrupadores y Rendimiento vs Tabulado ganan la solapa Fichas — 2026-08-21

- **Es la tanda 5 de `specs/vista-estandar-resultados.md`** (§4 y §8, D-087): los dos controles cuya
  unidad no es "un legajo con sus conceptos" ganan la ficha. Ningún cálculo ni conteo cambió: el
  semáforo sigue contando en la unidad que declara cada control, y la suma de la diferencia de todas
  las fichas da exactamente el `diffTotalAmount` que ya publicaba — está escrito como assert.
- **Cruce por Agrupadores — una ficha por LEGAJO, con sus agrupadores adentro.** Es el que más gana:
  el cruce evalúa el mismo legajo una vez por agrupador, así que hoy la planilla tiene una fila por
  legajo × agrupador —~1000 filas para ~100 empleados— y un empleado no se puede leer entero. Cerrada,
  la ficha muestra el legajo y su diferencia **total** (la suma en valor absoluto de los agrupadores
  que superan el umbral — el mismo número que ya suma el semáforo). Abierta: la tira Nómina Maestra →
  Archivo Resumen → diferencia **neta** (la resta simple, que puede compensar un agrupador con otro) →
  diferencia total, y un renglón por agrupador con Nómina/Resumen/diferencia. `Marcas ▾` son los
  agrupadores en los que no cierra. El legajo que está en un solo archivo cae en "Sin comparar" — no
  hay nada que comparar, así que ningún renglón se pinta en rojo aunque el cruce marque diferencia en
  todos sus agrupadores (D-073).
- **Rendimiento vs Tabulado — una ficha por CENTRO DE COSTO**, la unidad que el control declara: el
  nombre del CC va en la línea de identidad, donde en los demás controles va el nombre del empleado.
  Abierta: a la izquierda el Tabulado abierto concepto por concepto con su código (de ahí sale cada
  peso); a la derecha el Reporte de Rendimiento, que sólo informa las cinco categorías ya sumadas. La
  comparación categoría por categoría con la diferencia al lado está en la tabla de detalle, no
  arriba. `Marcas ▾` son las cinco categorías. Un concepto configurado cuya columna no está en el
  Tabulado sale en `—`, nunca en 0,00.
- El control guarda ahora el Tabulado abierto por concepto y por centro de costo (`tByCode`, clave
  `categoría|código` porque un mismo código puede estar configurado en dos categorías) — es la misma
  suma que antes se perdía al acumularse en la categoría, no una cuenta nueva. Una corrida vieja no lo
  trae, y la ficha lo dice en vez de completar con ceros.
- **Tres arreglos chicos en piezas compartidas, heredados por los 21 controles:** el `Orden ▾` de
  cualquier ficha no ordenaba nada — leía `.value` de un `<div>` que no lo tiene; el título de una
  columna de importes del detalle de la ficha salía alineado a la izquierda sobre números alineados a
  la derecha; y `renderFichasPanel()` ahora acepta el rótulo y el placeholder del buscador, para que
  un control por centro de costo no le diga al analista que busque por legajo o nombre.
- `js/controls/agrupadores.js`, `js/controls/rendVsTabu.js`, `js/ui/fichaList.js`, `css/results.css`.
  37 asserts en `tests/fichasAgrupadorCc.test.js` (sumado a `test:unit`) y 14 pruebas de navegador en
  `tests/e2e/fichasAgrupadorCc.spec.js`, con dos fixtures nuevos. Verificado en Chromium en los tres
  temas, con el mismo `run()` y `render()` de cada control y datos inventados (jugadores de Banfield).
  **No se corrió ningún control de punta a punta en la app entera**: no hay archivos de cliente en el
  repo con los que llegar a esta pantalla por el camino del analista. Esta tanda se escribió antes de
  que las tandas 2 y 3 entraran a `main`, así que su tercera solapa se llamaba "Detalle"; al integrar
  quedó la "Planilla" de esas dos tandas, y las funciones que esta tanda había copiado de la tanda 3
  (`buildPlanillaRows`, `estadoDeLegajo`) o reescrito por su cuenta (`estadoDeCentroDeCosto`, que es
  el `estadoDeFila()` compartido) quedaron en una sola cada una (D-088).
- Ver `specs/vista-estandar-resultados.md` (§8 y §9 al día), D-073, **D-087**. Integrada a `main` el
  2026-08-21 junto con las otras siete tandas paralelas (D-088); sigue pendiente que Willy mire las dos
  pantallas en el navegador.

### feat(ui): arranca la vista estándar — piezas compartidas + Acumuladores Ganancias migrado de punta a punta — 2026-08-20

- **Es la tanda 1 de `specs/vista-estandar-resultados.md`** (D-074): las piezas compartidas que faltaban más el primer control migrado, para poder verlo funcionando en el navegador. Ningún cálculo ni conteo de Acumuladores Ganancias cambió — `summarize` no se tocó.
- **Acumuladores Ganancias pasa a las tres solapas del estándar.** Antes tenía una barra propia con selects sueltos y el exportar afuera de las solapas (sin exportar desde Fichas); ahora lleva la barra compartida —los cinco chips de estado, buscador, `Marcas ▾`, `Orden ▾`, el KPI de la selección y `⬇ Exportar ▾` último— arriba de Fichas y arriba de la Planilla, que son las dos solapas donde hay algo que filtrar y exportar. La ficha vieja —con los estilos escritos adentro del propio módulo— se borró; la nueva explica la cascada del SAC teórico paso a paso (gravado del mes → deducciones → base → doceava → SAC teórico) y de dónde sale el residuo cuando la reconciliación del TOTAL no cierra.
- **En este control, "Dentro del margen" no aplica** y el chip sale en gris con su 0: Acumuladores no cruza dos archivos, así que no usa el monto de diferencia del cliente — la reconciliación cierra al centavo o no cierra, sin una zona intermedia (D-077).
- **El scroll horizontal de las tablas anchas ahora se ve.** Estaba declarado a 10 px desde antes, pero el navegador lo dibujaba a 2 px igual: dos propiedades CSS (`scrollbar-width`/`scrollbar-color`) apagaban sin que nadie lo notara el pulgar dibujado a mano. Pasa a 14 px, con pista visible y pulgar con contraste — pendiente de que Willy lo mire en pantalla, porque el navegador headless de este entorno no lo deja verificar.
- **El rótulo de una banda ("Salario Base", "Gravado del mes"…) ya no desaparece al scrollear a la derecha**, en ninguna planilla con bandas: se queda pegado al borde de las columnas congeladas en vez de esconderse debajo. De paso se corrigieron dos superposiciones más de la misma familia: el rótulo de la fila de TOTAL que quedaba tapado por el primer importe, y la banda "Identificación" que quedaba tapada por la banda de al lado.
- **Cinco selects de otros controles (Brutos, GS Pers, Control de Netos, NR, Novedades vs Liquidación) se marcan explícitamente para seguir mostrándose como chips.** Los que se mostraban como chips por accidente en otros tres controles (los desplegables de "Vista"/"Solapa" del Importador de Novedades, el Asiento de FINADIET y la Contabilidad Desglosada) vuelven a ser desplegables — nada de esto cambia lo que esos controles calculan.
- **Dos decisiones tomadas sin Willy presente, a confirmar** (D-077): qué significa cada chip en un control de generación como Acumuladores, y que un tipo de aviso nuevo sin clasificar se lea como "Con diferencia" y no al revés.
- **La pieza compartida levanta lo que el Detalle de Netos había hecho a mano** (D-076): la fila de bandas sobre fondo oscuro, el chip apagado, la marca `data-chips` y sus tokens. No se inventó un segundo nombre para nada de eso — es lo que haría que las dos pantallas se vean distintas.
- `js/ui/fichaList.js` (nuevo), `js/ui/tableTools.js`, `js/ui/resultBlocks.js`, `js/ui/viewPreference.js`, `css/tokens.css`, `css/components.css`, `css/results.css`. 48 asserts nuevos en `tests/vistaEstandar.test.js` (sumado a `test:unit`) + 9 pruebas de navegador en `tests/e2e/vistaEstandar.spec.js`, y `tests/viewPreference.test.js` gana los casos por estado del control. Verificado en Chromium, en los tres temas, en las tres solapas. Datos inventados, jugadores de Banfield.
- Ver `specs/vista-estandar-resultados.md` (§7 y §9 al día), D-074, D-076, **D-077**.
### docs: auditoría de lo que quedó sin probar, agrupado por control, y la skill que la mantiene — 2026-08-20

- **`docs/pruebas-pendientes.md`.** Repaso de los 15 PRs mergeados entre el 2026-08-18 y el 2026-08-20 buscando lo que **ninguna persona probó todavía con un archivo real**. Agrupado por control o reporte —no por PR, porque el analista abre una pantalla y no una rama— y ordenado por riesgo: primero lo que puede dar un número mal y coherente, después el archivo que sale de la app y nadie abrió, después el control completo que no vio un archivo real.
- **Los tres primeros.** (1) **Control de Netos**: los tres arreglos del PR #166 —rótulo de la tolerancia en pesos, columna Nombre, Empresa configurable y el filtro de 4 categorías que además corregía que "con diferencias" ignorara la tolerancia— están mergeados y Willy no los vio; el cuarto punto (el acuerdo no remunerativo que varía por categoría) sigue sin tocarse a propósito. (2) **Contabilidad Desglosada de COTY**: el cálculo reproduce las cinco anclas del prototipo, pero **nadie abrió nunca los tres `.xlsx` que descarga la app** — un importe que sale como texto no lo agarra ningún test. (3) **Novedades N1 y N2**: dos controles completos en el registry; N1 con el layout del importador **deducido** de un relevamiento, N2 sin haber visto un archivo real de ningún cliente.
- **Cada ítem trae qué mirar, cómo se ve si está bien y qué pasa si está mal**, con los números ancla de las corridas anteriores (los 19 + 3 + 0 = 22 de IFSA con tolerancia $100, el balance bruto y neteado de COTY) para que la prueba sea confirmar un número y no explorar una pantalla. Aparte quedan **las decisiones de criterio** —las tres del SAC teórico, el mecanismo del acuerdo no remunerativo, si la Contabilidad Desglosada sale del estudio— con la aclaración de que el código no se toca antes de la respuesta (D-063, D-064).
- **Y una sección de lo que NO deja nada para probar**, con nombre y todo: los datos de prueba de Banfield, el gate de mockup, la vista estándar de resultados (decidida, sin una línea de código), el runbook del orquestador, los agentes nuevos. Es lo que evita revisar cinco PRs de documentación buscando una pantalla que no cambió.
- **Skill `pruebas-pendientes`** (`.claude/skills/`): los dos modos —auditar y cerrar un ítem—, de dónde sale la información y en qué orden (`ESTADO.md` primero), las cuatro cajas en las que cae cada pendiente (espera un archivo / espera una pantalla / espera un criterio de Willy / no deja nada para probar), el criterio de riesgo y la regla de cerrar con el número y no con un "funcionó".
- La sección "Pruebas pendientes de tu lado, por cliente" de `ROADMAP.md` queda marcada como superada, pero se conserva: el corte por cliente sigue sirviendo para saber a quién pedirle qué archivo. `ESTADO.md` apunta al documento nuevo y su bloque del Control de Netos deja de decir que los arreglos están sin commitear.

### docs: la pantalla de resultados se estandariza — tres solapas, cinco chips y exportar siempre en el mismo lugar — 2026-08-20

- **Qué se decidió:** que las 21 pantallas de resultados se vean iguales. Tres solapas con nombres fijos (`Resumen · Fichas · Planilla`), cinco chips de estado con las mismas palabras y en el mismo orden en todos los controles (`Todos · Con diferencia · Dentro del margen · Al centavo · Sin comparar`), y el `⬇ Exportar ▾` siempre último a la derecha de la barra. Sale del handoff de diseño de la solapa Detalle del Control de Netos (Sportline) y se generaliza. **Nada implementado todavía: esta entrada es la decisión y el plan.**
- **Tres cambios contra el mockup, justificados en D-074:** la tercera solapa se llama "Planilla" y no "Totales por rubro" (es la palabra que el analista ya usa, y hay controles sin importes que totalizar); los chips son cinco y no seis; y las marcas propias de cada control —"Fuera de escala", "Topearon aportes"— van a un desplegable `Marcas ▾` y no a la fila de chips, porque el estado dice **cómo cerró** el caso y la marca dice **qué más le pasa**, y mezclar los dos ejes hace que la fila diga cosas distintas en cada pantalla.
- **La solapa que abre** depende del resultado: Fichas si el control terminó con diferencias, Planilla si cerró. La preferencia del analista se guarda por control **y por estado del control**, así la regla no muere la primera vez que alguien cambia de solapa a mano.
- **El mapa control por control quedó aprobado:** la barra estándar va a los 21 controles, la planilla con bandas a 19 y la ficha con cascada a 10. Con tres unidades que no son el legajo — centro de costo (Rendimiento vs Tabulado), cuenta contable (Asiento, Contabilidad Desglosada) y lista de acreditación (Acreditaciones) — y dos controles donde la ficha sería un envoltorio vacío porque la fila de la planilla ya dice todo. EE x CATEG es el caso aparte: cruza campos de texto, así que no lleva totales sino una matriz campo × legajo que contesta si el problema es de un empleado o de una carga masiva.
- **Buena parte ya estaba construida y no se rehace:** la paleta y la tipografía del handoff son las de `css/tokens.css`, modo oscuro incluido; el encabezado de dos filas con bandas pegadas y tinte por grupo ya lo hace `enhanceGrid()`; y la barra con chips, buscador accesible, paginación, TOTAL de la selección y menú de exportar ya son compartidas y las usa la mayoría de los controles. Faltan ocho piezas, entre ellas la ficha como pieza (`js/ui/fichaList.js`) y el descriptor de columnas con banda y sublabel.
- **Deudas que se pagan de paso:** Brutos, GS Pers y Rendimiento vs Asiento dejan de pintar las bandas con colores escritos a mano (desaparece un violeta que no es de la marca), el scroll horizontal de las tablas anchas pasa de 10 a 14 px y se ve, y el rótulo de la banda deja de esconderse abajo de las columnas congeladas al scrollear a la derecha.
- **Ningún cálculo, ninguna diferencia y ningún conteo del semáforo cambian** con esta estandarización. Cada tanda de migración anota los números del control antes y los comprueba después.
- `specs/vista-estandar-resultados.md` (la referencia, con el mapa en el §8), `docs/prompts-vista-estandar.md` (los ocho prompts con modelo y esfuerzo por chat), **D-074**, y el frente nuevo en `ESTADO.md`.
### feat: Control de Netos — la solapa Detalle abre en Fichas, una tarjeta por legajo con la cascada del residuo — 2026-08-20

- **Qué cambia para el analista:** la solapa Detalle era una planilla de 12 columnas donde todo el "por qué" de cada legajo entraba en una sola línea de texto ("Conceptos del mes"). Con 116 legajos con diferencia sobre 380 en la corrida de referencia, no se podía leer por qué un neto no cerraba. Ahora Detalle tiene **tres solapas — Resumen · Fichas · Planilla —** con los nombres y el orden de la vista estándar de toda la app (D-074), y **abre en Fichas si el control terminó con diferencias** —lo primero que se ve es por qué falla— **y en Planilla si cerró**, donde lo que sirve es comparar y totalizar. La preferencia del analista pisa ese default pero se guarda por control **y por estado**: con una sola clave, la primera vez que alguien cambia de solapa esa regla dejaría de aplicar para siempre.
- **Fichas** (nueva, la de entrada): una tarjeta por legajo. Cerrada muestra legajo, nombre, empresa, categoría, antigüedad, obra social y las marcas del caso (vacaciones en el mes, básico fuera de escala, topeó aportes, perfil de jubilado sin confirmar, fuera de convenio, sin aportes por su puesto, cuántos conceptos del mes tiene, sin mes anterior cargado) más el importe sin explicar. Abierta muestra la tira de conciliación en cinco pasos (neto teórico → explicado por el mes → neto esperado → neto liquidado ajustado → sin explicar), el recibo teórico y lo liquidado en dos tablas lado a lado —con los descuentos que se devuelven al neto uno por uno, con su código—, la tabla "Conceptos del mes y su efecto en el neto" (importe, alícuota, efecto real) y una conclusión que dice cuánto queda arriba de la tolerancia y qué mirar. El cuerpo de cada ficha se arma recién al abrirla.
- **Planilla** reemplaza a la tabla plana de antes: los mismos rubros ordenados en cuatro bandas de encabezado —Identificación, Recibo teórico, Lo que se liquidó, Conciliación—, 14 columnas, cada rubro con su base de cálculo abajo del título (1003 + 1017, 1 % por año, 8,33 %, etc.), legajo y empleado congelados, y una fila de TOTAL que cierra **por columna** y no sólo en el neto — permite comparar el total de antigüedad del mes contra el del mes pasado. El rótulo de cada banda queda visible al scrollear a la derecha.
- **Los chips de filtro son los cinco de la vista estándar**, con esas palabras y en ese orden: Todos · Con diferencia · Dentro del margen · Al centavo · Sin comparar. El estado que no tiene casos **se muestra igual**, apagado y con su 0 —sacarlo movería los demás de lugar, que es justo lo que la fila de chips viene a evitar—. Lo que le pasa ADEMÁS al legajo (básico fuera de escala, topeó aportes, vacaciones en el mes, perfil de jubilado sin confirmar, fuera del convenio, sin mes anterior cargado) no es un estado: va al desplegable **`Marcas ▾`** al lado del buscador, que es el segundo eje del filtro.
- **Bug encontrado de paso:** dos códigos de UNIDADES estaban en la lista de importes del control (`1064-UN_ADIC_MES` y `4450-U_DIAS_FERIADOS`). El Tabulado trae, para varios conceptos, una columna con la cantidad y otra con el importe; el control sumaba la cantidad como si fueran pesos — "2,00" de haberes en 263 legajos de 05/2026. Ahora esos códigos salieron de la lista y, además, el control **ignora y avisa** si un código declarado como importe cae en una columna que el archivo marca como de unidades (prefijo `UN_` o `U_` después del código). Explicó los centavos de residuo que quedaban en 82 legajos.
- **El scroll horizontal de todas las planillas de resultados** pasa de 10 a 14 px, con pista visible y contraste — antes la pista era transparente y el thumb del mismo gris que el borde, y no avisaba que la tabla seguía unos 300 px a la derecha.
- Tokens de tema nuevos: `--scroll-track`, `--invert-bg`/`--invert-fg`/`--invert-accent` y `--solid-error-bg`/`--solid-error-fg` (en los cuatro bloques de tema) — hacían falta porque en los temas oscuros `--ink` es un color claro y "fondo ink + texto blanco" dejaba el pie de tabla y la fila de bandas blanco sobre blanco.
- **Lo que no se hizo:** el handoff pedía que cada solapa exporte lo que se está viendo (Fichas → una hoja por bloque con la conciliación y los conceptos de cada legajo; Planilla → la matriz con la fila de TOTAL). Las dos solapas siguen compartiendo el export general que ya existía, que baja la reconstrucción completa de todos los legajos: sirve, pero no es lo que pedía el handoff.
- **Esta pantalla es la primera implementación de la vista estándar (D-074), hecha antes de que existan sus piezas compartidas.** La spec pide que la ficha salga de `js/ui/fichaList.js`, que lo construye la tanda 1; hasta que exista, el markup y los estilos viven acá y en `css/results.css` siguiendo la anatomía del §4 para que esa tanda los pueda levantar tal cual. Lo que sí quedó alineado: los nombres de las solapas, la solapa que abre según el estado, los cinco chips, el `Marcas ▾` y el orden de la barra.
- `js/controls/controlNetos.js`, `js/ui/tableTools.js` (los chips ahora se declaran con `data-chips` en vez de decidirse por la cantidad de opciones, que era por accidente), `css/components.css`, `css/results.css`, `css/tokens.css`. Un detalle de infraestructura menor de paso: `playwright.config.js` ahora arranca el Chromium del sandbox con `--headless=new` cuando está seteada `PLAYWRIGHT_CHROMIUM_PATH` (ese binario ya no tiene el modo headless viejo que Playwright le pedía); en CI la variable no está seteada y no cambia nada.
- Verificado con 113 asserts en `tests/controlNetosControl.test.js` (batería completa en verde) y 5 pruebas de navegador nuevas en `tests/e2e/controlNetosDetalle.spec.js` con su fixture `tests/e2e/fixtures/netosDetalle.html`; las dos vistas se revisaron a ojo en Chromium real, en tema claro y oscuro. Ver **D-076** y `specs/spec-control-netos.md`.

### fix: Control de Netos — las alícuotas salen del Tabulado por legajo, el anticipo de incentivo no aporta y el acuerdo es del convenio — 2026-08-20

- **Qué cambia para el analista:** se corrió el control contra los tres Tabulados reales de Comercio de 05/2026 (IFSA, RELEF y FGSA — Intelicar es Camioneros y no entra a este control) y contra la planilla de armado manual de Willy. Antes: 619 legajos evaluados, 206 con diferencia sin explicar. Después de estos cambios: **0**, con los tres jubilados confirmados. Los 37 legajos de la planilla manual cierran todos dentro de la tolerancia de $100.
- **Las alícuotas de retención ahora se leen del propio Tabulado, empleado por empleado** (jubilación, ley 19.032, obra social, ANSSAL, sindicato, FAECYS, CEC, AMECYS y la retención del afiliado). Las que se configuran en el Paso 2 quedan como respaldo, sólo para el archivo que no traiga esas columnas — y si la columna dice 0, el control usa ese 0 en vez de ir a buscar el valor de config. Con esto el control ya detecta el 1% de AMECYS, el 1% del CEC (que este Tabulado liquida con un código cuyo nombre dice FAECYS y no lo es) y a los empleados sin obra social, que antes no se distinguían.
- **El anticipo de incentivo (concepto `1684`) deja de pagar el descuento gremial que no le corresponde.** Pasa a una categoría de no remunerativos que no aportan nada, y suma entero al neto. Antes, tratado como un no remunerativo común, el control le restaba un 2,5% que la liquidación nunca le retiene — eso solo explicaba 109 de los 206 legajos con diferencia.
- **El acuerdo del convenio ya no se le aplica a todo el mundo.** Hay un campo nuevo en la configuración del cliente, "Convenio del acuerdo", que se compara contra la columna CONVENIO del Tabulado. Al empleado que no pertenece a ese convenio se lo sigue controlando —no se lo saca de la lista— pero su recibo teórico se arma con su sueldo y sus propios aportes, sin el acuerdo no remunerativo, sin antigüedad, sin presentismo y sin descuento sindical. Si el Tabulado no trae la columna CONVENIO, la pantalla avisa y sigue tratando a todos como del convenio, como hacía antes.
- **Las alícuotas y los años de antigüedad ya no se suman entre las liquidaciones del mismo legajo.** El Tabulado trae una fila por liquidación, y el empleado con la mensual y la baja del mismo mes declara su 11% de jubilación en las dos filas: sumadas daban 22%. No cambiaba la diferencia final —el desglose de los conceptos del mes lo compensaba— pero sí el neto teórico que se muestra en pantalla. En los archivos de 05/2026 hay cuatro empleados de Comercio en esa situación.
- La pantalla de detalle suma una columna "Convenio"; el archivo exportado suma "Convenio", "Aplica el acuerdo" y de dónde salió cada alícuota (Tabulado o Paso 2); y los chequeos de la pantalla de resultados informan a cuántos empleados se les aplicó el acuerdo y de dónde salieron las alícuotas.
- **A los directores no se les calculan aportes.** Hay otro campo nuevo en la configuración, "Puestos sin aportes" (viene con "Director"), que se compara contra la columna PUESTO: a esos empleados no se les descuenta jubilación, ley 19.032, obra social ni ANSSAL, porque no están en relación de dependencia y la liquidación no les retiene nada — aunque el Tabulado igual les declare las alícuotas. Lo gremial, si el archivo declara alguna cuota, se les sigue calculando. Con esto las diferencias sin explicar bajan de 17 a **3** sobre 619 legajos.
- **Los jubilados que siguen trabajando se sospechan y se confirman con un tilde.** El Tabulado no trae ninguna columna que diga que un empleado está jubilado, y deducirlo de la edad que sale del CUIL sería adivinar. Lo que el archivo sí deja ver es el perfil: le retuvieron **sólo jubilación** teniendo las cuatro alícuotas declaradas. El control lo detecta, lo ofrece en el panel del Paso 2 con un tilde por legajo —con nombre y puesto, para que el analista lo reconozca— y sólo cuando está tildado deja de calcularle ley 19.032, obra social y ANSSAL. Sin tildar, el legajo sale con diferencia y la pantalla dice por qué y qué hacer. El tilde se guarda por cliente y por casillero de Tabulado, así el mes que viene ya está puesto.
- Con los tres tildes puestos, la corrida de 05/2026 sobre las tres empresas cierra **completa: 0 legajos con diferencia sobre 619**. Y el "Legajos cruzados" del hero de resultados cuenta sólo los empleados del Tabulado principal (380) mientras la tarjeta del control informa 619 — mismo dato, dos poblaciones distintas, identificado y sin arreglar.
- `js/controls/controlNetos.js`, `js/ui/controlNetosConfigEditor.js`. Ver **D-075** y `specs/spec-control-netos.md`.

### feat: la app cruza el importador de novedades de Axton contra la liquidación (N2) — 2026-08-20

- **Qué hace:** cierra el circuito que abrió N1. El analista carga el importador de novedades del período —el mismo que se subió a Axton, idealmente el que generó y validó N1—, el Tabulado de Axton del mismo período y el reporte "Totales de Concepto" del mismo período, y la app compara, legajo por legajo y concepto por concepto, la cantidad y el importe cuando los dos lados los traen.
- **Cada par cae en una de cuatro bandas.** Coincide. Difiere. **No comparable** —por ejemplo la novedad viene en horas y el Tabulado no trae cantidades, o la liquidación no informa la cantidad para ese concepto—, que sale listada con el motivo y **no bloquea el control ni lo aprueba**. Y **sin contraparte**, donde el reporte de Totales de Concepto es lo que permite distinguir "se pidió liquidar y no se liquidó" de "se liquidó y el Tabulado no lo muestra en columna propia" (hay conceptos así, relevados en Red Bull, Epiroc y SIASA).
- **El reporte de Totales de Concepto es obligatorio.** Sin él, "sin contraparte" no tiene un motivo cierto: no se puede saber si el concepto no se liquidó o si simplemente el Tabulado no lo muestra en columna propia. El código ya soporta que algún día se declare opcional —las filas salen igual, con el motivo "no se puede determinar sin el totalizador"— pero hoy se pide siempre.
- **Dos conceptos se marcan por cliente, en el Paso 2:** los que están en otra unidad (una novedad en horas contra una liquidación en días no se convierte, D-065: sale como no comparable) y los que por diseño nunca llegan a la liquidación del mes (informativos, provisiones del cliente) — sin esto último saldrían todos los meses como "sin contraparte" y el analista se acostumbraría a ignorar la banda que más importa.
- **El legajo del que no se pudo comparar nada no queda aprobado.** Entra al numerador del semáforo aunque no tenga ninguna diferencia — no tener con qué comparar no es lo mismo que estar bien.
- **Consolida los tres archivos por legajo con la misma clave** (`makeLegajoKey`, D-038/D-042): el Tabulado trae una fila por liquidación y el totalizador una fila por legajo × concepto × liquidación, y si se pisara en vez de sumar saldrían diferencias falsas en todo empleado con más de una paga en el mes. También suma todas las columnas cuando el Tabulado repite un concepto en dos (`imp_1000` + `imp_1000__2`), y matchea el código de concepto siempre por código, nunca por el nombre en criollo (cambia entre archivos del mismo cliente y mes).
- **El Tabulado de Axton no entra por el casillero habitual del Tabulado:** ese casillero cablea el lector de Meta4 y su metadata no llega completa a donde el control la necesita. Entran tres archivos adicionales, ninguno opcional salvo lo dicho: el importador, el Tabulado (leído con el lector tolerante de D-072) y el Totales de Concepto (leído sin exigir las cuentas contables, a diferencia del que usa la Contabilidad Desglosada).
- `js/controls/novedadesLiquidacion.js`, `js/ui/novedadesLiquidacionConfigEditor.js`, tres fichas de tipo de archivo nuevas (`f2_cruce_file`, `tab_axton_cruce_file`, `totales_concepto_cruce_file`), entrada `novedades_liquidacion` en el registry (21º control, 14ª clave de `controlConfigs`). Ningún parser nuevo: reusa los lectores de N0a/N0b. 91 asserts en `tests/novedadesLiquidacionControl.test.js` y 9 pruebas de navegador en `tests/e2e/novedadesLiquidacion.spec.js`, en los tres temas. Datos inventados.
- **El control no vio todavía ningún archivo real** — no hay exports de cliente en el repo ni en el entorno de desarrollo. Falta que Willy aporte un importador + un Tabulado + un Totales de Concepto reales del mismo período de una UO de SIASA 07/2026, y con eso armar el primer caso completo de un legajo (D-064) antes de generalizar. Ver **D-073** y `specs/familia-novedades-axton.md`.

### feat: la app arma el importador de novedades de Axton desde la planilla del cliente (N1) — 2026-08-20

- **Qué hace:** el analista sube la planilla de novedades del cliente, elige el período, y la app arma el **importador `F2_Consolidada`** listo para subir a Axton — con el formato de celda `cantidad$importe` que espera el sistema. Se descarga desde la pantalla de resultados. Antes eso se transcribía a mano de una planilla a otra; el error de transcripción ahora no existe, no es que se detecte después.
- **Antes de descargar, se ve qué va a entrar y qué no.** La pantalla muestra los legajos, los conceptos y el total de cada concepto que van al importador, la planilla completa tal como va a salir (con la celda `1$159811,7958` escrita como se va a escribir), y aparte **qué quedó afuera y por qué**: una columna con datos y sin código de concepto, una fila con datos y sin legajo, un valor que no es un número. Nada se descarta en silencio.
- **Una columna que sólo trae el nombre del concepto no entra adivinando.** Se resuelve en el Paso 2: el panel lista las columnas sin código y el analista escribe el código, o marca la columna como "no va al importador" (la de Observaciones de Merz, las notas del analista). Si el cliente tiene su catálogo de conceptos cargado en la app, el panel **sugiere** el código —un botón "¿1100?"— pero la sugerencia no entra hasta que se la confirma: hay 17 códigos con nombre distinto entre dos archivos del mismo cliente y del mismo mes, así que el nombre no alcanza. Lo confirmado queda guardado para el cliente y sirve el mes que viene, aunque la columna se corra de lugar.
- **El mismo empleado en dos filas se suma, no se pisa** — con el criterio de legajo del cliente (`007` y `7` son el mismo empleado o no, según cómo esté configurado). La pantalla dice cuántos legajos venían repetidos. Y una **celda vacía no viaja al importador**: vacía es "no tiene esa novedad", no es un cero.
- **Si el importador ya se armó a mano, se puede cargar y la app dice qué difiere.** Es un casillero opcional. Compara novedad por novedad y separa en cuatro: coincide, difiere, **está en la planilla del cliente y no en el importador** (el caso de SIASA Aguas y Gaseosas 07/2026, donde un empleado no llegó al importador y no quedó registro de por qué), y está en el importador y no en la planilla (lo agregó el analista). Cierra al centavo: son dos versiones del mismo mes, así que una diferencia de $ 0,50 es un error de armado y no una diferencia de criterio — el monto del panel "Umbrales" no la tapa.
- **La unidad organizativa** sale de la propia planilla cuando la trae; cuando no (Epiroc, Merz y Geopagos declaran Empresa y no UO), se carga en el Paso 2. Si no la carga nadie, el importador se genera igual y la pantalla lo avisa: no se inventa un número de UO.
- **El archivo generado lo recibe el analista, no Finanzas:** lleva legajo y nombre, y ni CUIL ni CBU (D-020).
- Cimiento que se extendió de paso: el lector de la planilla (N0a) ahora guarda también **el contenido** de las columnas sin código —antes sólo contaba cuántas celdas tenían— que es lo que permite ofrecer resolverlas sin volver a abrir el archivo, y trae su propia vista previa de carga (la hoja y la fila correctas, no la fila 1 de la primera hoja del libro).
- `js/controls/novedadesImportador.js`, `js/ui/novedadesImportadorConfigEditor.js`, ficha `novedades_axton_file` + `f2_armado_file`, entrada `novedades_importador` en el registry (20º control). 72 asserts en `tests/novedadesImportadorControl.test.js` —incluido el ida y vuelta: el importador que genera la app lo vuelve a leer el propio lector, con los mismos valores— y 6 pruebas de navegador en `tests/e2e/novedadesImportador.spec.js`, en los tres temas. Datos inventados.
- **Falta la verificación contra archivos reales** (D-064): el layout del F2 que genera la app —fila 1 con la unidad organizativa, fila 2 los códigos, datos desde la 3, sin fila de nombres en criollo— sale del relevamiento de los F2 de SIASA y Merz, y hay que confirmarlo contra uno real; y falta reproducir un caso completo de SIASA 07/2026. Ver **D-070** y `specs/familia-novedades-axton.md`.

### docs: los datos de prueba ahora son jugadores de Banfield — 2026-08-20

- **Qué cambia para el que mira un test o un mockup:** donde antes decía `PEREZ JUAN` o `GOMEZ ANA` ahora dice `SANGUINETTI JAVIER` o `FALCIONI JULIO`. Todo lo que se prueba —tests, fixtures de e2e, mockups, capturas y ejemplos en una spec— usa nombres de jugadores de Banfield, con legajos y montos inventados como hasta ahora. Ningún control cambia de comportamiento: son los nombres de los empleados de mentira.
- **Por qué:** que el dato de prueba se distinga de un dato real de un solo vistazo. Un `PEREZ JUAN` puede ser un empleado de verdad; `SANGUINETTI JAVIER` no.
- **La lista está cerrada y verificada** (récord de partidos, máximos goleadores, campeones del Apertura 2009 y los que llegaron a la Selección) y quedó escrita en `CLAUDE.md`, con el motivo al lado de cada nombre. Si hace falta uno que no está, hay que verificar que el jugador haya jugado en Banfield antes de escribirlo — no vale de memoria.
- Migrados los 30 archivos de `tests/` (incluidos los fixtures HTML de los e2e) y el ejemplo de un comentario en `js/controls/brutos.js`; actualizadas la skill `nuevo-control`, el agente `inspector-archivo` y la spec del control de tasa de provisiones, que citaban los nombres viejos. `npm run test:unit` en verde y los e2e de los specs tocados también.

### feat: la app ya sabe leer el Tabulado de Axton de los 7 clientes, y el reporte "Totales de Concepto" (N0b) — 2026-08-20

- **Qué hace:** el segundo cimiento de la familia de Novedades. Hasta hoy la app sabía leer el Tabulado de Axton de **un** cliente (el de POP, para Variación entre quincenas) porque leía el archivo asumiendo que los encabezados están en la fila 1 y que cada concepto trae siempre sus dos columnas, cantidad e importe. El relevamiento mostró que eso pasa en dos de los siete clientes. Ahora el lector se ubica por la **fila que dice "Legajo"** y de ahí resuelve todo: no hay ninguna posición fija.
- **Se banca los siete formatos que manda la cartera:** el archivo que arranca directo con los encabezados (POP, Epiroc, Geopagos) y el que trae una o dos filas de encabezado arriba (Merz, SIASA, Red Bull, Coelsa); el que trae cantidad e importe de cada concepto (POP, Epiroc) y el que trae **sólo importes** (los otros cinco); el `TOTAL GENERAL` una vez al cierre o **repetido arriba y abajo**; y los encabezados con espacio duro, que es lo que hacía que "Centro de Costo" no se encontrara.
- **Las cantidades que el archivo no trae quedan como huecos declarados, nunca como ceros.** Cuando el export viene sólo con importes, el lector lo dice en pantalla y pide el export con cantidades: no las deduce del importe. El control que las necesite va a salir **INCIERTO**, no aprobado — un número inventado y coherente es peor que un dato faltante, porque nadie lo vuelve a cuestionar.
- **Un empleado con tres liquidaciones en el mes se suma, no se pisa.** El Tabulado trae una fila por liquidación —en POP un mismo legajo aparece hasta tres veces— y el lector las entrega tal cual, para que el cruce las sume. Es el error que ya se arregló cuatro veces en este repo y ahora está escrito como prueba automática: si alguien vuelve a pisar en vez de sumar, el test falla.
- **Las filas que el analista agrega a mano abajo del `TOTAL GENERAL` no entran como datos.** Se cuentan y salen avisadas. Sin eso, un total calculado al pie se leía como un empleado más y sumaba importes que no existen.
- **Nada se ignora en silencio:** avisa cuando una columna trae importes y no se puede saber de qué concepto es, cuando el mismo código aparece en dos columnas (las dos se leen, por separado), cuando una fila con datos no tiene legajo, cuando falta el `TOTAL GENERAL` para validar, y **cuando la suma de una columna no coincide con el `TOTAL GENERAL` del propio archivo** — con los dos números, para que se vea de cuánto es la diferencia. Eso último no frena la lectura: el export puede venir retocado a mano y el resto sigue sirviendo.
- **Y se subir el reporte "Totales de Concepto" equivocado ya no confunde:** los tres exports de Axton empiezan igual y sólo se distinguen por un campo del encabezado. Si el analista sube el totalizador en el casillero del Tabulado, la app le dice exactamente qué archivo es y dónde va, en vez de tirar un error sobre columnas que ese archivo nunca tuvo.
- **También se lee el "Totales de Concepto" como fuente complementaria del cruce**, porque **el Tabulado no muestra todos los conceptos liquidados**: en Red Bull hay un concepto de $200.000,94 sumado dentro de la columna Exento sin columna propia, en Epiroc dos códigos y en SIASA siete aparecen sólo en el totalizador. Sin esto, el cruce no puede distinguir "no se liquidó" de "el Tabulado no lo muestra". Avisa además cuando un mismo código agrupa varios conceptos reales (en SIASA el `605130` son diez obras sociales).
- **Ningún control existente cambia y todavía no hay pantalla:** es la pieza que va a consumir el control de Novedades vs Liquidación (N2). El lector del Tabulado de POP quedó tal cual está, a propósito, para no cambiarle el resultado a un control que ya corre; que pase a usar el lector nuevo es un cambio aparte.
- **De paso, un test inestable que no era de este cambio:** el e2e del gate de OBLIGATORIA leía el resultado del mapeo confirmado esperando a que el nombre del archivo apareciera en pantalla. Pero al confirmar, la pantalla de "parseando" ya muestra ese nombre **antes** de que termine de guardarse el perfil del archivo, así que el test seguía de largo y leía un resultado que todavía no existía. Pasaba siempre porque el archivo de prueba son 3 filas y falló la primera vez que el runner de CI se puso lento. Ahora espera lo que de verdad necesita. Reproducido a mano simulando la escritura lenta —el test viejo falla igual que en CI, el nuevo pasa— y sin tocar una línea de la app.
- `js/parsers/tabAxtonReader.js` (nuevo), `readTotalesConcepto` en `js/parsers/totalesConceptoParser.js`, y el campo `Reporte:` sumado a `js/parsers/tabFormatDetector.js` con el cuarto formato `axton_tot`. 83 asserts en `tests/tabAxtonReader.test.js` y 8 nuevos en `tests/tabFormatDetector.test.js`, con datos inventados: un export de cliente no entra al repo ni como fixture. Ver **D-072**, D-065 y `specs/familia-novedades-axton.md`.

### feat: la app ya sabe leer la planilla de novedades de Axton (N0a, cimiento de la familia de Novedades) — 2026-08-20

- **Qué hace:** dado el archivo de novedades / importador de Axton (la hoja `…ExpNov…`), la app lo lee y devuelve, novedad por novedad, **qué legajo, qué código de concepto, qué cantidad y qué importe**. Es el cimiento del generador de importador (N1) y del cruce contra la liquidación (N2): todavía no hay pantalla, todavía no hay control — es la pieza que los dos van a usar para leer el archivo.
- **No asume nada de dónde están las cosas.** El relevamiento mostró que entre los 7 clientes no hay dos archivos iguales: el bloque de datos del empleado mide de 3 a 31 columnas (o sea que el primer concepto puede caer en la columna D, E, F, G, I, J o AF), a veces está todo corrido una fila para abajo, y a veces arriba de la fila de códigos hay totales en vez de nombres. El lector se ubica por la fila que dice **"Legajo" y "Apellido y Nombres"**, y de ahí para la derecha busca los códigos. Si no encuentra esa fila, no adivina: corta y dice qué esperaba y qué encontró.
- **Separa el valor pegado.** El importador escribe la novedad como `1$159811,7958` —cantidad y pesos en la misma celda— y eso sale partido en dos, con todos los decimales. Un valor suelto se lee como cantidad. Nada se convierte: días son días y horas son horas.
- **Una celda vacía no es un cero.** Vacía significa "este empleado no tiene esa novedad" y no viaja; un cero escrito sí viaja, porque es un dato.
- **Nada se pierde en silencio:** las columnas sin código se listan aparte con su nombre y cuántos empleados tienen algo cargado ahí (en Coelsa hay una con importes adentro); avisa cuando un código aparece en dos columnas distintas, cuando el código no es un número (`SAL BAS` en Geopagos), cuando una fila con datos no tiene legajo (los totales al pie), cuando un valor no se puede leer, y qué hojas del archivo no se leyeron (incluidas las ocultas).
- **El período no sale del archivo.** La fecha de la fila 1 puede ser la de la plantilla original (hay archivos de 2026 que dicen 09/08/2024): se guarda como dato del archivo, con aviso, y el período lo declara el analista al cargarlo.
- `js/parsers/expNovParser.js` + 68 asserts en `tests/expNovParser.test.js`, con un caso por cada rareza verificada en los archivos reales (datos inventados: un export de cliente no entra al repo). Ningún control existente cambia. Ver **D-070** y `specs/familia-novedades-axton.md`.

### docs: Familia de Novedades (Axton) — relevamiento de los 7 clientes, decisiones de diseño y roadmap de construcción — 2026-08-20

- **Se relevó el formato real de novedades y de liquidación de julio 2026 en los 7 clientes Axton** (POP, Merz, Epiroc, SIASA, Geopagos, Red Bull, Coelsa) con 14 barridos de SharePoint. Ningún archivo de cliente entró al repo; lo que entró es la **firma** de cada formato: dónde están los códigos, cuántas columnas de identificación hay (3 a 31, según cliente), qué se corre de fila, qué viene sin código y qué trae el Tabulado de cada uno (preámbulo de 0/1/2 filas, con o sin cantidades, con o sin fila por liquidación, `TOTAL GENERAL` simple o duplicado).
- **La novedad viaja en tres pasos** —planilla del cliente → planilla depurada por el analista → importador `F2_Consolidada` que se sube a Axton— y SIASA guarda las tres capas en carpetas, por sus 4 convenios: es el piloto natural. Ya apareció un caso real esperando al control: en Aguas y Gaseosas 07/2026 la planilla del cliente trae un empleado que no llegó al importador.
- **Willy cerró las tres decisiones de diseño (D-070):** la app **genera** el importador (el analista lo valida en pantalla antes de descargar — el error de transcripción desaparece por diseño); el cruce contra la liquidación compara **cantidad e importe** cuando ambos existen y lo no comparable **informa sin bloquear**; y las columnas sin código **se listan aparte, siempre** — nada se ignora en silencio.
- **B0 del catálogo maestro quedó contestado sin negociar nada con los clientes:** el template común de novedades de Axton es el propio importador, que ya existe en los 7.
- Spec completa con el roadmap por fases (N0a lector ExpNov · N0b parser Axton de Tabulado · N1 generador · N2 cruce), lo que falta de información y lo que queda afuera: `specs/familia-novedades-axton.md`. Prompts de arranque de los 4 chats de construcción, con modelo, esfuerzo y orden: `docs/prompts-familia-novedades.md`.

### fix: el monto de diferencia del panel "Umbrales" ahora filtra de verdad, en todos los controles — 2026-08-19

- **Lo que pasaba:** el panel "Umbrales" del wizard mostraba "$ 1,00" y "0,1 %", pero eran **números escritos a mano que ningún control leía**. No se podían editar y no filtraban nada: adentro, cada control tenía cableado su propio margen de un centavo. Un analista que quería ignorar las diferencias de menos de $ 100 no tenía cómo, y lo que veía en pantalla no era con lo que la app estaba midiendo.
- **Lo que hace ahora:** el campo **"Diferencia a partir de"** se escribe en ese mismo panel, se guarda para el cliente y vale para **todos** los controles de la corrida. Una diferencia menor a ese monto no se marca, no se cuenta y no pinta el semáforo. Se edita también desde `#/admin` y viaja en el seed, como el resto de la configuración del cliente.
- **Las corridas viejas no cambian solas.** Cada corrida se guarda con el monto que usó: si mañana lo subís a $ 500, la corrida que revisaste y cerraste la semana pasada se sigue viendo con los mismos números. Las corridas anteriores a este cambio se leen al centavo, que es exactamente con lo que se midieron.
- **Un monto en cero o mal escrito no apaga los avisos:** vuelve al piso de $ 0,01 y el campo lo muestra corregido. Por debajo del centavo el filtro no significa nada — los decimales de una planilla nunca dan igualdad exacta.
- **Dos controles miden con el suyo y el panel lo dice, con el número:** el Control de Netos (su tolerancia por legajo) y Cruce por Agrupadores (su monto, su porcentaje y el marcado de legajos que están de un lado y no del otro, los tres juntos en su propio panel).
- **El porcentaje y el "marcar legajos presentes en un archivo y ausentes en el otro" salieron del panel general.** Sólo funcionan de verdad en Cruce por Agrupadores —el único control con los dos lados del cruce fila a fila, y por lo tanto con un "sobre cuánto" claro para sacar el porcentaje— y ahí se siguen editando. Prometerlos para los 19 controles era repetir el problema que este cambio vino a cerrar.
- **Seis controles avisan en pantalla que este monto no los toca**, porque no comparan importes contra un umbral: Cat. x Empleados compara campos de texto; Acreditaciones, Contabilidad Desglosada y el Asiento de FINADIET cuadran al centavo (es plata que el banco acredita o un asiento que cierra o no cierra); POP Variaciones verifica su propia reconstrucción contra cómo redondea el archivo de Axton; Acumuladores Ganancias son chequeos sobre un solo lado.
- **También se corrigió en la base para que no vuelva a pasar:** el monto vive en un módulo compartido (`js/controls/tolerance.js`) y los helpers que todos los controles ya usan salen midiendo bien solos, así que **un control nuevo lo hereda sin escribir una línea**. Un test barre `js/controls/` y falla si alguien vuelve a cablear un margen suelto. Ver **D-069**; cierra el ítem 3.10 del ROADMAP.
- 67 asserts nuevos en `tests/tolerance.test.js` y 2 pruebas de navegador en `tests/e2e/umbralDiferencia.spec.js` (el campo se guarda en el cliente y sigue ahí en la próxima corrida).

### fix: Control de Netos — cuatro puntos que reportó Willy probándolo en vivo (PR #165), tres resueltos — 2026-08-20

- **Willy probó el control recién mergeado contra el archivo real de mayo de IFSA y encontró cuatro problemas.** Tres quedan resueltos acá; el cuarto sigue sin tocar.
- **La tolerancia no decía en qué unidad estaba.** El campo del Paso 2 pasó de "Tolerancia por legajo" a "Tolerancia por legajo, en pesos ($)".
- **El detalle del run no mostraba con quién se estaba tratando.** Nueva columna "Nombre", que sale de la columna que el analista mapeó como Apellido y Nombre en el Paso 1, para cada Tabulado que subió. Si no la mapeó, la celda queda vacía — no es un error.
- **La columna "Empresa" decía "Tabulado 1/2/3"**, un rótulo que no identifica a nadie. Ahora tiene un nombre configurable: en el panel del Paso 2 hay un campo de texto por cada Tabulado cargado (ej. "IFSA"); si no se carga, cae a "Empresa 1/2/3".
- **El filtro del detalle pasa de 2 a 4 opciones:** "Todos los legajos" / "Coinciden al centavo" (diferencia de $0,01 o menos) / "Dentro del margen" (entre $0,01 y la tolerancia que configuró el analista) / "Diferencia mayor al margen". De rebote corrigió un bug que no se había diagnosticado antes: la celda de diferencia y el contador "N con diferencias" de la barra de KPIs usaban siempre el margen visual de $0,01 en vez de la tolerancia configurada — con tolerancia $100 igual aparecía "3 con diferencias" en pantalla.
- **El cuarto punto queda sin tocar.** "El acuerdo no remunerativo del mes" hoy es un número fijo que carga el analista, pero Willy avisó que varía por categoría —a veces se paga un fijo para todos y un porcentaje por categoría—. `PENDIENTE: falta que Willy aclare el mecanismo exacto` (qué códigos de concepto varían por categoría, de dónde sale el porcentaje, cómo se combina con lo fijo) antes de tocar `noRemuAcuerdo`.
- **Fix aparte, de un componente compartido por todos los controles:** el acordeón de detalle (`.ctrl-detail-grid`, `css/components.css`) no acotaba el ancho de su columna al de la ficha; con una tabla de muchas columnas (Netos con 12, sumando Nombre) el "grid" crecía más allá de la pantalla y se llevaba puesta la barra de herramientas de abajo, exportador incluido, sin scroll posible. Una línea de CSS lo corrige para cualquier control con tabla ancha, no sólo éste. Ver **D-068**.
- **Verificado en vivo con Playwright** contra el archivo real de mayo de IFSA (22 legajos) y el de la escala, con la tolerancia real de Willy ($100): la corrida da 0 con diferencias, el filtro separa 19 exacto / 3 margen / 0 diferencia = 22 todos, y Nombre, Empresa "IFSA" y el exportador se ven en las cuatro vistas. 8 asserts nuevos en `tests/controlNetosControl.test.js`.

### feat: control de Contabilidad Desglosada + Asiento (COTY · Axton) — 2026-08-19

- **Qué hace el analista ahora:** sube el reporte "Totales de Concepto" que baja de Axton (el `.xls` de 23 MB) y, si lo tiene, el "Reporte de Cuentas de Redefinición" del cliente. La app le devuelve tres archivos —**Contabilidad Desglosada** (10 columnas, una línea por cada lado del movimiento), **Asiento Contable** (agrupado por cuenta y centro de costo, con el neteo de cada línea) y **Desglosada con Código** (la desglosada completa con el código de cada cuenta, para auditar el asiento línea por línea)— y le dice en pantalla si el asiento **cierra**.
- **El reporte de cuentas del cliente es opcional:** sin él la desglosada se genera igual y el asiento no se arma. Eso sale escrito en los resultados, no se arma un asiento con códigos inventados.
- **Las 6 reglas de la desglosada** quedan tal como las verificó el equipo: dos líneas por movimiento (DEBE con la cuenta de "Cuenta Debe", HABER con la de "Cuenta Haber"); el lado que dice "Nada al asiento" no genera línea; la fila cuyas dos cuentas son la misma se descarta entera; la cuenta de sueldos a pagar no se lista concepto por concepto sino que se netea por empleado en una sola línea de "Neto a pagar"; y un importe negativo cambia de lado con el monto en positivo, conservando el signo en la columna Importe.
- **Un legajo con dos liquidaciones suma, no pisa.** En COTY conviven la mensual y la de provisiones: las líneas de detalle salen las dos, y la línea de neto es **una** con la suma de las dos. Y «007» y «7» son el mismo empleado o no según lo que tenga configurado el cliente, no según un criterio del control.
- **Las columnas del archivo se buscan por su nombre, no por su posición** (**D-066**). El prototipo leía por número de columna y ya había tenido que parchear la fecha de ingreso, que en un export viene en la 14 y en otro en la 15. Además, si el encabezado no mide lo mismo que las filas, el control **corta** en vez de generar un archivo cruzado: las cuentas contables están al final del reporte y una columna corrida las mezcla sin que el balance deje de cerrar.
- **Las dos excepciones de código que traía el prototipo no se cargaron** (**D-066**). Estaban marcadas como supuestas y contra el archivo real no se usan nunca: el SAC de COTY liquida en los centros 656, 70 y 104 y el propio reporte de cuentas los resuelve, y "Sindicato FUVA a pagar" no aparece en ningún lado. Poner un código de cuenta por analogía produce un asiento que cierra y está mal. La tabla de excepciones arranca **vacía** y se carga desde el Paso 2; lo que no se puede resolver sale listado como "sin código", con cuántas líneas y por cuánto.
- **Lo que no tiene importe no cuenta como cero en silencio** (**D-066**): la celda sale en blanco, igual que antes, pero ahora el control avisa cuántas líneas están así.
- **Configurable desde la pantalla, sin tocar código:** cuál es la cuenta del neto, con qué número y nombre sale la línea de neto, y la tabla de excepciones. Panel "Contabilidad Desglosada" del Paso 2.
- **Lo que va a Contaduría del cliente no lleva nada del empleado** (**D-020**): el Asiento Contable no tiene legajo ni fecha de ingreso. La desglosada sí los lleva porque es papel de trabajo del analista — **si esa planilla se le manda al cliente, avisar: la fecha de ingreso tiene que salir**.
- **Verificado contra los dos archivos reales de COTY de 05/2026** (no entran al repo): reproduce **exactas** las cinco anclas del prototipo — balance bruto 1.441.239.270,46, neteado 1.359.204.242,38, 273 filas de asiento, 12 cuentas patrimoniales y 0 líneas sin código. La pantalla se probó en el navegador en los tres temas, sin errores. **La descarga de los .xlsx no se pudo probar en el entorno de desarrollo** (ExcelJS viene por CDN y la red del entorno lo bloquea): conviene abrir los tres archivos la primera vez.
- Se ofrece sólo a **Coty** por ahora (D-015): el Paso 1 ya es genérico de Axton, lo que ata al cliente es su plan de cuentas. 74 asserts nuevos en `tests/contaDesglosadaControl.test.js`; detalle completo en `specs/conta-desglosada-asiento.md`.
- Tercer control que entra al repo por el camino de `docs/traspaso-controles-equipo.md`.

### feat: Control de Netos de Sportline (IFSA · FGRP · RLF) — 2026-08-19

- **Reemplaza el control que Meli hace a mano en Excel todos los meses.** Subís el Tabulado definitivo de cada empresa del grupo y la planilla de la escala salarial de Comercio, y el control te dice **legajo por legajo si el neto liquidado es el que tenía que salir**. Rearma el recibo que debería haber salido —sueldo + a cuenta de futuros aumentos, antigüedad, presentismo, el acuerdo no remunerativo del mes y las retenciones— y lo compara contra lo liquidado; lo que sobra lo desarma en los conceptos del mes que lo explican (feriados, vacaciones, adicionales). Lo que queda sin explicar por encima de **$1** es lo que hay que revisar.
- **Encontró y explicó los 5 legajos que no cerraban en la planilla de mayo** (**D-067**). Dos causas, las dos ahora contempladas: al **afiliado al sindicato** se le retiene dos veces el 2% sobre la misma base —una como cuota sindical y otra como retención voluntaria— y la segunda no estaba en el cálculo manual (4 legajos, la diferencia era exactamente ese importe); y al legajo que **supera el tope de aportes** el excedente no le aporta el 17%, así que le queda el neto más alto que el teórico (1 legajo, 71.879,63 sin aportar × 17% = 12.219,54 contra los 12.219,53 de la planilla).
- **El tope de aportes se muestra siempre y lo podés cambiar.** Sale en la pantalla de resultados con cuántos legajos lo superaron; se edita en el panel del Paso 2 y volvés a ejecutar. Además el control **lo detecta del propio archivo** —el aporte de quien topeó lo delata— y avisa si no coincide con el que cargaste. Nunca lo aplica por su cuenta: el número oficial lo pone el analista.
- **Un solo dato hay que cargar a mano cada mes**: el acuerdo no remunerativo de paritaria (en mayo, 120.000). Sin él **el control no corre** y lo pide con un mensaje que dice por qué: asumirlo en cero daría un neto teórico bajo para toda la nómina sin que nada avise.
- **También verifica el básico contra la escala del convenio.** Se prueba contra todas las columnas de mes de la planilla y se informa con cuál coincidió — así, si un legajo matchea con un mes distinto al del resto, eso mismo es el hallazgo. No hay que elegir "la columna del mes" a mano.
- **Las tres empresas en una sola corrida**, con un casillero por Tabulado. Los dos últimos son opcionales, y si subís menos de tres el control **te dice cuántas miró**: "sin diferencias" no puede leerse como "revisé a todos".
- **Nada del cliente queda cableado**: las ocho alícuotas de retención, el tope, el acuerdo del mes y los códigos de concepto se editan desde el Paso 2 (**D-035**/**D-039**). Los códigos que trae vienen confirmados contra el Tabulado real de IFSA de 05/2026.
- Verificado contra ese archivo real: **los 22 legajos cierran**, incluidos los 5 que la planilla manual no explicaba. Queda uno a −1,62 (redondeo acumulado de Meta4 en el adicional del mes), por encima de la tolerancia de $1. 37 asserts nuevos en `tests/controlNetosControl.test.js`.
- **Podés cargar también el Tabulado del mes anterior** (opcional): el control calcula el mismo recibo teórico sobre ese mes y te muestra cuánto se movió el neto de acuerdo de cada legajo. **Por ahora se informa y no marca diferencia** — cumplir un año de antigüedad mueve el neto de forma legítima, y falta definir cuánto movimiento es normal. Es lo que detecta un a cuenta de futuros aumentos mal ajustado después de una paritaria.
- **Probado en el navegador con los archivos reales**, sirviendo las librerías desde npm porque la red de este entorno bloquea los CDN. La corrida completa da **22 legajos cruzados, 1 con diferencia de $1,62** (el 12695, redondeo de Meta4), el panel del Paso 2 propone el tope que el archivo delata y los cinco casilleros de archivo se rotulan distinto. Revisado en tema claro y oscuro.
- **El bloque "Umbrales" del panel lateral queda apagado en este control.** Lo levantó Willy: ese bloque muestra "$ 1,00 · 0,1 %" **escritos a mano, que ningún control lee** —cada uno trae su tolerancia cableada— así que prometía algo que no cumple, y al lado de la tolerancia real del Control de Netos quedaban dos cifras distintas sin decir cuál mandaba. Ahora se ve en gris con la leyenda "No se usan en esta corrida" y dónde se edita la que sí manda. Que los umbrales sean de verdad globales y editables quedó anotado en el ROADMAP (3.10), con la aclaración de que **no es lo mismo que el umbral del semáforo** (el 2 % de legajos con diferencia que pinta la tarjeta de rojo), que sí funciona.
- **Tres cosas se arreglaron por haberlo abierto**, y ninguna la habrían encontrado los tests: el panel proponía un tope de 21.729.536 donde el real es 4.303.618,99 (leía los importes del archivo con un parser propio en vez del `toNum()` del repo, que distingue el número de SheetJS del string es-AR); el mismo error hacía que un tope escrito como `4303618.99` entrara como 430.361.899; y la tarjeta del control mostraba "undefined undefined" porque los insights iban como texto y la pantalla los pinta como `{type, label, value}`. Las tres quedaron con su assert.

### feat: detector de formato del Tabulado (pieza T, lote 2) — 2026-08-18

- **Sin cambio visible todavía para el analista en ningún control**: es la pieza base, y por ahora ningún control la llama. Lo que sí queda visible ya mismo es que el Paso 2 reconoce dos encabezados más al auto-detectar la columna de legajo y la de nombre: `ID_EMPLEADO` (legajo) y `APPELIDO Y NOMBRE`, el typo literal —doble P— que trae el export Meta4 de Finadiet y de POF.
- **Lo que se construyó por dentro** (**D-065**): antes de leer un Tabulado, se identifica de qué formato es mirando sólo la firma del archivo —nombre de hoja, preámbulo, subencabezados—, nunca el cliente: Meta4 horizontal (`tabulado_h` — Finadiet, POF), Axton completo con cantidad e importe (`Liquidaciones.AAAAMMDD.HHMMSS.n` — Epiroc, POP) o Axton reducido a sólo importes (misma hoja, sin columna de cantidad — SIASA). Un archivo sin firma reconocida, cifrado con contraseña, o HTML sin el preámbulo `EA:` corta con un aviso que dice qué se buscó y qué se encontró, en vez de intentar leerlo igual. Queda afuera del alcance, sin relevar todavía, el Tabulado Vertical de Toyota/TASA.
- **El lector no convierte horas ni días** (**D-065**): entrega las cantidades tal como vienen en el archivo, con su código; convertir queda del lado del control que las use. Si a un cliente le falta la columna de cantidad (la variante de sólo importes) y no la puede re-subir, esa cantidad queda "no visible" y el control que la necesitaba sale **incierto**, nunca aprobado por default.
- También queda armada —sin pantalla todavía que la muestre— la comparación de dos Tabulados para saber qué columnas entraron y cuáles salieron entre uno y otro.

### docs: la familia contable se posterga, Epiroc pasa a ser el cliente de prueba de Ganancias, y se escribe cómo se verifica contra un armado manual — 2026-08-17

- **Ningún cambio de código.** Es documentación de tres decisiones de Willy del 2026-08-17.
- **La familia contable sale del foco** (**D-062**): el asiento de FINADIET y Rend vs Asiento dejan de estar en el lote de verificación y bajan de prioridad (la 3.9 pasa de prio 2 a 5). Los dos controles siguen construidos y disponibles para el cliente que los tiene configurado — lo que se posterga es verificarlos y generalizarlos. Queda anotado que el archivo de cierre de FINADIET que hay en SharePoint **no tiene el layout que pide el parser**, así que al retomar la primera pregunta es cuál es el archivo de entrada real.
- **Epiroc reemplaza a POP como cliente de prueba de Acumuladores Ganancias** (**D-063**): es el único Axton con serie mensual completa. Y la verificación no arranca hasta que estén contestadas tres preguntas que no se resuelven programando —si `1101` entra en la doceava, si `1137` se resta y si `1103` va en el juego base de acumuladores—, porque la columna de SAC teórico de la planilla del cliente no reconcilia con el cálculo del repo. **La fórmula no se ajusta a la planilla antes de confirmar el criterio.**
- **Cómo se verifica contra un armado manual, escrito como regla** (**D-064**, y la parte operativa en `CLAUDE.md`): un caso, con sus crudos, el cruce de control, el cálculo por las dos vías y la diferencia descompuesta — y recién con eso confirmado se generaliza. Un conteo agregado ("15 de 20 coinciden") no permite decidir nada.

### feat: control de Variación entre quincenas de Plastic Omnium Pilar (POP · Axton) — 2026-08-14

- **Primer control que cruza dos Tabulados de Axton entre sí.** Se suben el Tabulado de la quincena anterior y el de la actual (pueden ser de meses distintos) y sale el reporte de variaciones que hoy se saca de Axton: **valor hora de cada legajo** —importe dividido cantidad del concepto de horas normales, sumando todas las liquidaciones del legajo antes de dividir—, cuánto varió en pesos y en porcentaje, si le cambió el CBU, altas, bajas y neto. El período y la quincena de cada archivo salen del **propio archivo**, no del selector de la app. Se descarga como Excel de 11 columnas y lo recibe HR del cliente.
- **Además controla el reporte de Axton, si lo tenés.** Cargando el Excel de variaciones que exporta Axton para la quincena actual, el control compara campo a campo contra lo generado y te dice **legajo por legajo dónde difiere** (valor hora de las dos quincenas, MOD, MOD CBU, Alta, Baja y Neto). Es un archivo **opcional**: sin él el control genera el reporte y no compara nada. **Puesto y MOD Puesto no se controlan** — ese dato no está en ninguna columna del Tabulado, sale de otro módulo de Axton, así que no se inventa.
- **Alta y Baja salen de las fechas de ingreso y egreso, no de que el legajo aparezca en un archivo y no en el otro.** El prototipo lo hacía por presencia y contra los archivos reales eso marcaba **una baja que no existió**: un legajo que liquidó sólo en la 1ª quincena, sin ninguna fecha de egreso cargada (no se fue — no liquidó horas). Ahora los legajos que aparecen en una sola quincena se listan aparte, sin llamarlos ni alta ni baja. Ver **D-061**.
- **Lo que no hay, no sale en cero.** El legajo que no liquidó el concepto de horas normales en una quincena sale con «—» y en la lista de avisos, nunca con 0,00. Lo mismo el MOD CBU cuando falta el CBU de un lado. Y donde Axton completa el neto con 0 y el Tabulado no trae valor, el control lo marca como diferencia («0,00 vs —») **a propósito**.
- **El código del concepto se cambia desde la pantalla.** Panel «Concepto del valor hora» en el Paso 2: viene con 1010 (confirmado contra los Tabulados reales de POP), y al lado te dice si ese código encuentra su columna **en cada uno de los dos archivos cargados**. Si el cliente renumera el concepto, se arregla ahí y no con un cambio de código.
- **Se verifica solo contra el archivo:** el total de horas y de importes del concepto se compara contra la fila TOTAL GENERAL de cada Tabulado y sale como chequeo en la pantalla. Si los dos archivos están al revés, o son de la misma quincena, **avisa y deja seguir**.
- Verificado contra los archivos reales de POP de julio 2026: los totales del concepto cierran **exactos** contra los dos archivos (13.818 hs / 122.716.888,64 en la 1ª quincena y 13.344 hs / 118.643.934,14 en la 2ª) y el control contra el reporte real de Axton da **203 legajos comparados, 194 coinciden y 9 con diferencias**, todas explicadas en `specs/control-variacion-quincenas-pop.md` §7. Cuatro de esas nueve son los legajos donde Axton muestra el valor hora de la ficha del empleado, que el Tabulado no trae: **queda pendiente pedirle al analista un archivo con ese dato**.
- Lo prototipó Willy en Claude Chat y llegó con su ficha de traspaso (`docs/traspaso-controles-equipo.md`): segundo control que entra al repo por ese camino. 55 asserts nuevos en `tests/popVariacionesControl.test.js`.

### fix: las planillas de los controles usan el ancho de la pantalla, y los totales dejan de pegarse — 2026-08-14

- **Salió de una captura de Willy** en Acumuladores Ganancias → Planilla → DATOS: la fila de TOTAL mostraba `0,0036.857.323,85` —dos importes distintos pegados, que juntos se leen como un número que no existe— y las últimas columnas de la derecha no se veían. No era de ese control: es la misma tabla en **19 lugares de 12 controles**, así que se arregló una vez y para todos. Ningún cálculo, ningún archivo que se descarga y ningún semáforo cambian: es lo que se ve en pantalla.
- **El Detalle ahora usa todo el ancho de la ventana.** La app estaba topeada a 1280px en todas las pantallas: la planilla de Acumuladores pide 1699px y sólo tenía 1096px, o sea que casi 5 de sus 13 columnas quedaban afuera de la vista — y en un monitor de 1920 se desperdiciaban 640px. El **Resumen no cambia**: sigue con el ancho de antes, porque es texto y tarjetas y una línea de texto de punta a punta no se lee.
- **Los importes de la fila de TOTAL ya no se pisan.** Un total suma cientos de legajos, así que tiene dos o tres dígitos más que cualquier importe de la tabla; cuando la planilla no entraba a lo ancho, el navegador le daba a la columna el lugar que necesita **un** legajo y el total se derramaba sobre la columna de al lado. Ahora cada columna reserva de entrada el lugar que su total necesita.
- **Se avisa que la planilla sigue para el costado.** Antes no había ninguna señal: la barrita de scroll del sistema mide 2px y es transparente hasta que le pasás el mouse por encima. Ahora hay una sombra en el borde que se apaga sola cuando llegás a la punta, y la barra de scroll se ve siempre.
- **Botón "Ampliar"** para las planillas que ni con el ancho completo entran: agranda la tabla a toda la pantalla y se sale con el botón o con Escape. **No te saca de donde estás** —es la misma tabla, con el filtro y el orden que le pusiste— y aparece **sólo si de verdad falta ancho**.
- **Un bug de la columna fija en la fila de TOTAL.** La app deja clavadas "Legajo" y "Apellido y Nombre" para que no pierdas de vista de quién es cada número; en la fila de TOTAL el rótulo ocupa esas dos columnas juntas y la app clavaba, por error, el primer importe: al scrollear quedaba quieto encima de los que pasaban por debajo.
- **De paso:** al filtrar un legajo en las planillas de Acumuladores, abajo decía "TOTAL de la selección — 1 fila". Ahora dice "1 legajo", como en los otros 8 controles.
- Decisiones y las mediciones que las respaldan, en **D-060**. Verificado en un navegador real en los dos temas, con `tests/e2e/planillaAncha.spec.js` de guardia.

### docs: qué falta probar de cada cliente, y cómo traer los controles que armó el equipo — 2026-08-14

- **`ROADMAP.md` — "Pruebas pendientes de tu lado, por cliente".** Repaso de todo lo que quedó esperando un archivo o una confirmación, separado por cliente porque cada ítem se destraba con uno distinto: FINADIET (el asiento contra el excel real, comparado por Gaby contra un mes cerrado — el de riesgo más alto), Marval (los 8 códigos de NR), Plastic Omnium Pilar (Acumuladores end-to-end en el navegador), OPmobility Florida (el concepto de los mensuales, y la regla de quincenas a cerrar con el cliente), Sportline (las dos confirmaciones de Meli que traban el Control de Netos) y la eval manual de Tasa de Provisiones. Más las tres decisiones que esperan criterio de Willy y no son pruebas. **El rediseño visual no dejó ninguna prueba pendiente**: las 10 pantallas se recorrieron en los tres temas y lo que no corre en el sandbox lo cubre CI.
- **Dos controles que estaban escritos y no figuraban en ninguna lista de "qué viene"** entran al ROADMAP: **Tasa de Provisiones** (3.10 — spec cerrada y confirmada el 2026-08-05, ve un defecto que ningún cruce puede ver porque el error está en los dos lados y la diferencia da cero) y **Acreditaciones modo "Controlar"** (3.11 — declarado pendiente en su spec desde el 2026-08-05, sin diseño todavía).
- **`docs/traspaso-controles-equipo.md` (nuevo).** El equipo prototipa controles en Claude Chat como HTML standalone y eso queda como está — es lo que permite ver el control corriendo contra un archivo real el mismo día. Lo que cambia es que el prototipo sale con una **ficha de traspaso**: las diez cosas que hay que saber para reconstruirlo acá (encabezados exactos, qué se compara contra qué y con qué signo, códigos de concepto y cuáles son asumidos, la unidad del resultado, quién recibe el archivo, contra qué archivo real se verificó). Tres prompts listos para pegar: uno de arranque, uno para los controles ya armados y uno para nuestro lado. Sin datos de empleados en la ficha, que se guarda en el repo.
- **Skill `nuevo-control` actualizada** después del rediseño (PRs #140-#150), donde quedó desalineada en cuatro puntos: la barra y la tabla de la pantalla Detalle ahora salen de `createResultsToolbar()` + `wireTableTools()` (ningún control usa ya el encadenado a mano que decía el skill), la fila de TOTAL se recalcula sola con el filtro si está en un `<tfoot>`, un filtro de hasta 4 opciones se dibuja como chips sin dejar de ser un `<select>`, y **ya no se puede escribir un color en `js/`** — lo que el skill recomendaba explícitamente para los tintes por grupo hoy hace fallar a `tests/themeSourceOfTruth.test.js`. Se agregan además el punto de integración condicional que faltaba (una columna nueva del Tabulado necesita su nombre en criollo en `js/ui/fieldHelp.js`, con test que falla si no está), dónde vive el editor de config de un control (`js/ui/`, no `js/controls/`) y que la verificación en el navegador es en los tres temas.

### fix: los tres temas se resuelven en un solo archivo, y se arreglan tres cosas que no se leían — 2026-08-14

- **Última tarea del rediseño** (`docs/rediseno/README.md` → "Orden sugerido", punto 9). Es sólo la piel: no cambia ningún control, ningún cálculo, ningún archivo que se descarga ni cómo se navega.
- **Se recorrieron las 10 pantallas en los tres temas** (Sobrio, Intenso y Oscuro) en un navegador real, comparando Intenso contra los screenshots de referencia y midiendo, en cada pantalla, si el texto se lee arriba de su fondo.
- **En Intenso, "📌 Marcar como definitivo" era invisible.** En el cartelito de "Detalles del run", el botón salía casi del mismo color que el fondo blanco del cartel: estaba tomando el color pensado para la barra azul oscura de arriba. Ahora se lee igual que en los otros temas.
- **En Intenso, el veredicto de arriba a la derecha costaba leerse.** La línea que dice "1 de 2 controles en rojo — 23 de 514 legajos con diferencia" salía en un rojo oscuro arriba de la barra azul oscura. Ahora sale en el naranja claro que muestra el diseño de referencia.
- **En Oscuro, lo blanco arriba del celeste se veía lavado.** El chip de filtro elegido, el tilde del control marcado, la burbuja del paso actual y el botón de orden elegido tenían letra blanca sobre un celeste que en modo oscuro es más claro. Ahora esa letra se da vuelta a oscura y se lee.
- **El número grande de las tarjetas de resultados dejó de salir en la tipografía con serifas** en Sobrio y en Oscuro: esa tipografía es sólo de Intenso, como el resto de los títulos.
- **Por dentro:** todo el color de la app se decide en un solo archivo (`css/tokens.css`). Quedaban colores fijos repartidos en las otras hojas de estilo —el anillo que marca el campo donde estás escribiendo, el velo gris detrás de las ventanitas, el destello del semáforo en verde— que por eso no seguían al tema elegido. Hay un test que ahora falla si vuelve a aparecer uno. Decisiones en D-059.

### feat: el total de abajo es el de lo que estás mirando, y los avisos quedan guardados con la corrida — 2026-08-14

- **Octava tarea del rediseño** (`docs/rediseno/README.md` → pantallas 7 "Resultados — Detalle" y 8 "Detalles del run"). Cambia cómo se ve y qué se guarda de la corrida; no cambia ningún control, ningún cálculo ni el semáforo.
- **El TOTAL de abajo dejó de mentir.** Antes, al filtrar o buscar un legajo, la tabla mostraba una fila y abajo seguía diciendo "TOTAL — 514 legajos" con la suma de todos. Ahora el total es **el de lo que quedó en pantalla** y lo dice: "TOTAL de la selección — 23 legajos". Ojo con una distinción a propósito: mostrar 50 filas de 514 con "Mostrar todas" **no** achica el total — no cambiaste lo que estás mirando, sólo cuánto entra en la pantalla.
- **Los filtros son botones, no un desplegable.** "Sólo con diferencia (23)" y "Todos los evaluados (514)" quedan a la vista, con su número, y el que está activo se ve. **Cuando el control terminó con diferencias, arranca en "sólo con diferencia" —como hasta ahora— y al lado dice por qué**, para que no parezca que estás viendo toda la tabla. Al lado, a la derecha, cuántas filas hay y cuántas tienen diferencia.
- **La barra de arriba de la tabla (filtros, buscador, exportar) queda pegada** mientras scrolleás: con 500 legajos ya no hay que volver arriba para cambiar el filtro o bajarse el Excel.
- **El encabezado de dos filas ya no se tapa a sí mismo** al scrollear, y los dos grupos de columnas ("Salario Base" / "A Cta Fut Aumen") salen del mismo par de colores en todos los controles — antes cada control elegía el suyo.
- **La diferencia se ve como una pastilla roja**, el cero en gris discreto, y lo que **no se pudo comparar** (el legajo que está en un archivo y no en el otro) sale en amarillo diciendo "sin comparar" — antes era un guioncito que se leía igual que "dio cero".
- **Los avisos con los que corriste quedan guardados con la corrida.** Los dos que hasta ahora se veían y se perdían: el archivo cuyo nombre no traía la sigla ("lo usaste bajo tu criterio") y la columna cuyo contenido no parecía lo que ahí va. Se ven en **"Detalles del run"** y salen en el **export** (en el Excel abajo del resumen y en el JSON), así el que abre la corrida un mes después sabe con qué se corrió. **Incluye los avisos de las columnas del Paso 2**, que antes no se podían recuperar. Si no hubo avisos, también lo dice. **Las corridas viejas se siguen abriendo igual**: muestran la sección vacía.
- **Sin cambios**: los tres estados del run (⚡ rápida / 📝 borrador / ✅ definitivo) y el estado mensual, el semáforo y cómo se cuentan los legajos con diferencia.
- **Verificado en Chromium** (`tests/e2e/detalleTabla.spec.js` nuevo + `resultsResumen.spec.js`): el total baja al buscar un legajo y vuelve al limpiar, el filtro arranca donde tiene que arrancar, los avisos aparecen en el popover y la barra queda a la vista al scrollear. `npm run test:unit` en verde, con `tests/runWarnings.test.js` nuevo. Decisiones en D-058.

### feat: una sola barra arriba, y la pantalla deja de scrollear entera — 2026-08-13

- **Segunda tarea del rediseño** (`docs/rediseno/README.md` → "Orden sugerido", punto 2). Sigue siendo sólo la piel: no cambia ningún control, ningún cálculo, ningún archivo que se descarga ni cómo se navega.
- **Las tres franjas de arriba pasan a ser una.** Antes había el logo con el nombre de la app, abajo el bloque de cada pantalla (volver + título + botones) y, en el wizard, la tira de los tres pasos: ~150px antes de que empezara lo que el analista viene a hacer. Ahora es **una sola barra de 54px** con todo lo de siempre en el mismo lugar en todas las pantallas: volver · **Cliente · Período** · los tres pasos · el aviso de qué falta · el botón principal · el selector de tema.
- **El botón de avance ya no se pierde de vista.** La página entera dejó de scrollear: ahora scrollea sólo la zona de contenido, y la barra de arriba —con "Siguiente" adentro— queda fija. Antes, en el Paso 2 con muchos archivos, el botón vivía en una barra al pie que podía quedar tapada o fuera de pantalla.
- **Cuando "Siguiente" todavía no se puede tocar, no desaparece:** queda atenuado y **al lado dice qué falta** ("Completá los archivos y columnas requeridas", o el nombre de la columna que falta). Es el mismo mensaje de siempre y la misma condición para habilitarlo — sólo cambió de lugar, del pie de la página al lado del botón.
- **Los pasos se ven todo el tiempo**, en chico y dentro de la barra: el que ya pasó con un tilde verde, el actual en celeste, el que viene en gris.
- **En resultados**, el volver y el "Cliente · Período" con su semáforo se subieron a la barra; abajo queda la línea de veredicto ("1 de 1 control en verde — sin diferencias") con "Detalles del run". El color del semáforo se sigue calculando igual.
- **`#/admin` vuelve a tener salida:** el "← Inicio" de la barra reemplaza al link que se había ido con el pie de página.
- **Verificado en el navegador**, las 5 pantallas (inicio, Pasos 1/2/3 y resultados, más agrupadores y el estado mensual) en los temas Sobrio e Intenso: nada queda tapado, nada se sale de la pantalla y el botón principal está siempre a la vista. Decisiones en D-054.

### feat: la app tiene tres temas y el botón 🌙 pasa a ser un selector — 2026-08-13

- **Primera tarea del rediseño** (`docs/rediseno/README.md` → "Orden sugerido", punto 1). Es sólo la piel: no cambia ningún control, ningún cálculo ni ninguna pantalla.
- **Tres temas, elegidos desde el mismo lugar donde estaba la luna:** **Sobrio** (el claro de siempre, el default), **Intenso** (la misma pantalla con la barra superior azul oscuro y las tarjetas con sombra en vez de línea fina) y **Oscuro** (el modo oscuro que ya existía, intacto). El menú se abre desde la barra, se cierra con Escape o clickeando afuera, y el elegido queda tildado.
- **El que ya tenía elegido claro u oscuro no pierde nada:** la preferencia guardada en el navegador se traduce sola (claro → Sobrio, oscuro → Oscuro) la primera vez que abre. Se sigue aplicando antes de dibujar la pantalla, así que no parpadea al cargar.
- **Intenso sale sólo de variables de color**, no de reglas nuevas por pantalla: cuando el rediseño avance, cada pantalla nueva va a responder al tema sin trabajo extra. Entran también los tres valores que van a usar las pantallas siguientes (la acción principal atenuada cuando falta algo, el borde del encabezado de las tablas y la sombra de los menús flotantes).
- **Se fue el pie de página institucional** (oficinas, contacto, legales): es una herramienta interna y la identidad H&A la lleva la barra de arriba. **El aviso de privacidad queda igual.** Ojo: el único link a `#/admin` vivía ahí — la pantalla sigue funcionando escribiendo la dirección, y el link vuelve cuando se rediseñe el home.
- **`tests/e2e/themePicker.spec.js`**: los tres temas se aplican y se guardan, la preferencia vieja se migra, la barra de Intenso cambia de color siguiendo el token, no hay pie de página y el aviso de privacidad sigue visible.

### feat: se ve qué trae la columna elegida, y avisa si no es lo que ahí va — 2026-08-13

- **El agujero que quedaba después del contrato de export.** Los 8 pasos de `specs/contrato-export.md` lograron que una columna **vacía** grite (gate, badge "⚠ sin asignar", toggle ⊘). Una columna **equivocada** seguía pasando en verde: mapeada + obligatoria = satisfecha, aunque apunte al lugar errado — y la mandatoriedad lo *empeora*, porque un `required` queda satisfecho por el valor equivocado. Es el caso peor y el más silencioso: **da un número mal, no un vacío**.
- **Debajo de cada columna elegida, 2 valores reales del archivo** (`ej.: 15/03/2026 · 28/03/2026`), **siempre visibles**, en las dos pantallas donde se elige una columna: el formulario de mapeo al subir el archivo (y su panel de remapeo) y el panel "Columnas del Tabulado" del Paso 2. Siempre visibles porque el caso más común es que el analista **no toque nada** —la app propone el mapeo sola—, y una muestra que aparece sólo al abrir el desplegable no la ve nadie. Se rehacen al cambiar de columna y se van al declararla ausente con ⊘.
- **Un aviso amarillo cuando el contenido no se parece a lo que ahí va** ("los valores de esta columna no parecen fechas"). **Avisa, no traba**: un archivo raro del cliente no puede dejar al analista sin trabajar (D-036), y el ⊘ es para "no viene", no para "está mal". **Conservador a propósito** —salta sólo si ninguno de los valores mirados se parece, y con menos de 2 valores no afirma nada—: un aviso que salta de más se ignora a la tercera vez y deja de proteger.
- **Y queda anotado en la pantalla de resultados de la corrida**, para que el que revisa después vea que se corrió con una columna sospechosa. **Se recalcula, no se guarda**: sale de las filas y el mapeo que cada archivo de la corrida ya tiene guardados, así no hay una segunda copia que se desincronice del archivo con el que se corrió, y no cambia el esquema de la base.
- **`typeOfKey()` deriva el tipo esperado de los contratos**, hermana de `necessityOfKey()`: ninguna pantalla tiene su propia lista de qué es qué. Y **las 3 columnas que son fecha de verdad pasan a declararse como fecha** — `type` describía cómo se escribe el valor en el archivo final, no qué tiene que traer la columna de origen, y por eso `FECHA_ALTA`/`FECHA_BAJA`/`FEC_PAGO` estaban declaradas texto: sin alinear eso, el aviso no podía decir "acá va una fecha". **Ningún `.xlsx` cambia**: los 4 contratos con writer se compararon celda por celda (valor, fuente, relleno, bordes, formato, alineación, anchos, merges) contra el estado anterior — idénticos, y la comparación se validó cambiando un tipo que sí importa y viéndola diferir.
- **Un solo cableado para las tres superficies.** `wireColumnHints()` vive en `fileUpload.js` (que ya le exporta `matchLevel`/`matchBadge` al wizard por el mismo motivo) y el panel del Paso 2 la importa, con el mismo contrato de markup. La spec preveía uno por pantalla; escribirlo mostró que era el mismo tres veces.
- **`tests/columnHints.test.js`** (55 asserts, en la cadena de `package.json`), con las propiedades críticas validadas al revés: revertir el tipo fecha, aflojar el criterio conservador o sacar el escapado hacen fallar asserts concretos. **`tests/e2e/columnHints.spec.js`** en Chromium real: la muestra aparece sin tocar nada, se rehace al cambiar de columna, el ⊘ se la lleva, el panel del Paso 2 la muestra igual, y el aviso se lee en los dos temas. Spec previa (guardrails, scope y condición de salida acordados antes de codear) en `specs/muestra-y-aviso-de-columna.md`; decisiones en D-053.
- **Dos cosas anotadas para después, con su motivo:** `fmtDate` convierte cualquier número entre 1 y 100.000 en una fecha creíble en tres controles (cambiarlo cambia el entregable, así que necesita una decisión de Willy); y la corrida no guarda con qué columnas del **Paso 2** corrió, así que el aviso de esas columnas se ve en pantalla pero no se repite en resultados. Las dos en `ROADMAP.md`.

### docs: los documentos de estado se alinean con el código después de los PR #100-#129 — 2026-08-13

- **Sin cambios de código.** Revisión del estado real contra el código (no contra los documentos) después del PR #130, con la batería de tests en verde: 33 archivos, 0 fallas. Aparecieron **tres cosas marcadas como pendientes que ya estaban hechas**, que es el peor error que puede tener un documento de estado: la próxima sesión rehace lo hecho, o confía en que algo está cerrado sin mirar.
- **La Fase 4 estaba cerrada y el `ROADMAP.md` decía "en curso".** Se cerró el 2026-08-13 en 7 PRs (#119-#125). Con ella, el ítem "`fileTypes.js` con un mapa único" también: **la lista vieja que vivía en la pantalla de carga (`FIELD_DEFS`) no quedó viva** — ya no existe en `js/ui/fileUpload.js`, y un assert de `tests/fileTypes.test.js` falla si alguien la reescribe o si ese archivo vuelve a nombrar un tipo de archivo. El ROADMAP pedía "el `fileTypes.js` original" como trabajo pendiente cuando no queda nada de eso.
- **El Paso 7 del contrato de export figuraba como parcial** ("falta D-041 y el skill"): D-041 está escrita en `DECISIONS.md` y el skill `nuevo-control` ya deriva la obligatoriedad del contrato en vez de mandar a marcar `required` a mano. Cerrado, con los 5 hotspots de la auditoría tachados y su cierre documentado uno por uno.
- **Los dos ítems que la Fase 4 dejó "reportado y NO arreglado, para decidir" ya se arreglaron** (PR #126/D-049 y PR #129/D-050), y **las dos decisiones no técnicas que el plan listaba como abiertas están cerradas**: D-013 desde el 2026-08-12 (el hash de la contraseña de `#/admin` salió del código fuente) y D-010 reconfirmada por Willy el 2026-08-13 (el seed pasa a privado con el repo; sin acción pendiente).
- **Lo que sí quedó abierto, ahora escrito con su motivo y su orden**, en `ROADMAP.md` → "Estado al 2026-08-13": probar el asiento de FINADIET contra el archivo real del cliente, el **mis-mapeo**, los 8 conceptos de NR sin semilla (verificado: siguen siendo exactamente esos 8), y lo que espera un caso real y no un olvido. Axton queda destrabado por la Fase 4 pero a futuro por decisión de Willy.
- **El mis-mapeo dejó de ser una nota al pie.** Era la única cosa abierta de todo el relevamiento y vivía en el "lo que este diseño NO resuelve" de una spec. Sus tres mecanismos se re-verificaron en el código —la auto-detección que recorre encabezados por fuera y palabras clave por dentro, así que gana el primer encabezado del archivo que contenga cualquiera en vez de la palabra más específica; las tres copias de `fmtDate` que convierten cualquier número entre 1 y 100.000 en una fecha plausible; y el `type` que los contratos declaran y nadie mira— y quedaron escritas tres opciones de arreglo con recomendación, en `specs/auditoria-escalabilidad-2026-08.md`. Una columna **vacía** hoy grita; una columna **equivocada** sigue pasando en verde.
- **Se cerró el PR #95**, abierto en borrador desde el 2026-08-10: proponía `textFormatters.js` + `dataAggregation.js`, lo mismo que el PR #107 resolvió mejor con `currency.js`/`legajo.js`/`consolidate.js`. Su propia descripción documentaba que su `toNum` hacía valer **0** a una celda vacía, así que mergearlo por inercia reintroducía el default silencioso que prohíbe `CLAUDE.md`.

### refactor: el contrato de export cierra su último writer a mano — declarado, no pendiente — 2026-08-13

- **Cierra el Paso 6 de `specs/contrato-export.md`.** `acreditaciones_reporte` era el único de los 5 contratos del Paso 6 que seguía armando su `.xlsx` sin pasar por `writeContractSheet`. Decisión de Willy: el writer **no** gana las capacidades que le faltan; la excepción se declara como permanente y se paga con verificación. **El archivo que recibe Finanzas del cliente no cambia** — se verificó celda por celda contra `main`.
- **El relevamiento corrigió el planteo heredado de D-047.** Las fórmulas **entre** hojas no eran un motivo (viven todas en la hoja CONTROL, que no tiene contrato ni lo va a tener; dentro de una hoja de detalle la fórmula es de la misma hoja y ya viajaba sola). Y no faltaban 2 capacidades sino **6**, cada una con este único consumidor: fila de TÍTULO antes del encabezado, nombre de hoja en runtime, `numFmt` por columna como **string**, fila en blanco antes del TOTAL, TOTAL sin borde superior y `autoFilter`. Hoy `numFmt` sólo se puede *apagar*, no fijar: sin eso la fecha sale como `46142`, así que "migrar aceptando diferencias cosméticas" (precedente de D-047 punto 5) tampoco era una opción.
- **El hallazgo que decidió la opción, y que no era ninguno de los dos anteriores:** el contrato tenía **un solo consumidor vivo**, el assert de D-020. Nada verificaba que el `.xlsx` emitiera esas 7 columnas y sólo esas, así que `FINANZAS_ALLOWED_KEYS` probaba algo sobre la lista de columnas y **nada sobre el archivo que se descarga** — una columna de dotación o de fecha de alta agregada a mano en el módulo salía a Finanzas del cliente con el test en verde. El riesgo real no era el layout duplicado.
- **`CON_WRITER` y `SIN_WRITER_POR_DISENO` particionan los contratos**, en `js/exports/contracts.js` y no en el test. Antes no era una partición: `CON_WRITER` vivía en el test y todo lo demás caía en un `else` con el mensaje "sin writer **todavía**" — **un contrato nuevo que se olvidara del writer pasaba en silencio**, indistinguible de una excepción deliberada. El motivo de cada excepción es texto obligatorio (≥60 caracteres) para que la lista no se vuelva un opt-out cómodo.
- **`tests/exportSinWriterConformidad.test.js`** (en la cadena de `package.json`): arma el workbook de verdad con el fake de ExcelJS y verifica que cada hoja de detalle emita exactamente las columnas del contrato, en orden, y que **ninguna fila escriba más allá de la última columna declarada** — el assert que ataja lo que a D-020 se le escapaba. Está escrito para una población que crece ("esto nos va a seguir pasando"): sumar una excepción exige su caso, y otro assert verifica que lo tenga.
- **Dos cosas que dejaron de estar duplicadas o de mentir.** El encabezado de las hojas de detalle sale del contrato y no de una copia a mano (el contrato declara la **semántica**, el módulo el **layout**). Y `sheet: 'Detalle de acreditación'` era un nombre que **nunca aparece en el archivo** —las hojas reales se llaman `01 A 02-07`, una por acreditación—: ahora lo declara `sheetNaming: 'runtime'`, con un assert que impide combinarlo con `CON_WRITER`.
- **Verificación del guardrail:** el workbook de `main` y el de la rama, comparados celda por celda (valor, fuente, relleno, bordes, `numFmt`, alineación, anchos, paneles congelados, autofiltro y merges de las 5 hojas, en los dos escenarios de `splitByEmpresa`) — **idénticos**; y la comparación se validó cambiando el alto del encabezado y viéndola fallar. El test nuevo se validó con las dos regresiones que dice atajar. Ver D-051.

### refactor: Fase 4 — registro declarativo de archivos y controles — 2026-08-13

- **Agregar un tipo de archivo tocaba 19 puntos** entre `js/ui/fileUpload.js` y `js/ui/controlsWizard.js` (el plan estimaba ~12; contarlos uno por uno dio 19), y un control con configuración propia sumaba **7 más**. Ninguno de los 26 tenía guard: olvidarse de uno no rompe nada visible — el archivo sube igual y algo queda mal en silencio. El caso testigo era una cadena de 11 `||` que armaba la línea de metadata: el tipo que no figuraba caía al molde de otro ("N legajos · N conceptos" en vez de "N registros") sin que nada avisara.
- **`js/ui/fileTypes.js`: una ficha por tipo de archivo** — etiqueta, columnas a mapear, parser, detector de encabezados, auto-detección, línea de metadata y flujo de carga. `fileUpload.js` quedó 197 líneas más corto y **no menciona ningún tipo de archivo por nombre**, con un assert que lo hace cumplir. `AUTO_DETECT` y sus 8 imports desaparecieron del wizard. El hueco propio del Tabulado anterior y los dos redibujos del paso pasaron a `fileSpec.slot` / `fileSpec.rerenderOnLoad` en el registry — los dos redibujos eran el mismo caso escrito dos veces.
- **El mapa de necesidad quedó scopeado a `(archivo, clave)`.** Era plano por clave; D-045 había encontrado dos colisiones legítimas (`puestoColumn`: opcional en el Tabulado, `required` en el Reporte de Categorías · `costoTotalColumn`: opcional en Rendimiento, `required` en el de Costo Total) y las dejó **contadas** porque el esquema no podía representarlas. Cada columna de contrato declara ahora `fromFile`. **El assert pasó de "las divergencias son exactamente 2" a "no hay ninguna"**, con tres asserts más que impiden llegar a ese cero borrando información.
- **La config de cada control se declara en el registry.** Estaba cableada en 7 lugares del wizard —import, carga, state, constante de ids, editor, guardado y `mapping`— sin nada que ligara los siete: olvidarse del `mapping` daba un control corriendo con su default sin que nada avisara, y el resultado sale coherente y equivocado. Ahora una declaración cubre los cinco momentos del ciclo de vida.
- **Cuatro cosas que estaban implícitas y ahora son asserts:** `fixedFormat` no se deriva de `fields: []` (Acreditaciones no tiene columnas que mapear y aun así pasa por la pantalla de confirmación); el panel del Paso 2 y el gate de avance usan conjuntos distintos de campos; Rend vs Asiento **lee** la agrupación de conceptos pero no la guarda; y el asiento de FINADIET recibe su config incluso como `null`, porque su `run()` distingue "nunca se configuró" de "configurado igual a la semilla" (D-035).
- **El agujero de verificación de este entorno, cubierto.** Los ciclos de import rompen sólo en el navegador (D-045) y los 12 e2e que los agarrarían necesitan Dexie del CDN. Entraron `tests/moduleCycles.test.js` (barrido estático de los 69 módulos, validado inyectando un ciclo real y confirmando que lo reporta con la ruta exacta), `tests/e2e/moduleGraph.spec.js` (importa `controlsWizard.js` sirviendo Dexie desde `node_modules`) y `tests/e2e/multiUpload.spec.js` — las dos pantallas multi-archivo eran la única superficie de carga sin ninguna cobertura.
- **7 PRs mergeables por separado, cero cambio de comportamiento visible.** Los pasos 4 y 6 se verificaron además por equivalencia contra el código anterior sacado de git: las 8 combinaciones de controles seleccionados dan listas de campos idénticas, y el `mapping` que recibe cada `run()` sale idéntico para los 16 controles en dos escenarios. Tests nuevos: `fileTypes` (531 asserts), `controlConfigRegistry` (143), `moduleCycles` (4). El skill `nuevo-control` pasó de 6 puntos de integración a 5. Ver D-048 y `specs/fase-4-registro-declarativo.md`.
- **Los dos pendientes de la fase, resueltos.** `tabIdCentroTrabColumn` y `tabIdCategoriaColumn` ahora tienen su grupo propio ("Identificación NR") en el panel "Columnas del Tabulado", así que si la auto-detección se equivoca el analista las puede corregir o declarar ausentes (D-049). Y la zona de drop de Acumuladores dejó de decir "Acumuladores (Axton)" — se unificó con la etiqueta del tipo, "Acumuladores (export de Axton)" (D-050).

### feat: Asiento de Remuneraciones de FINADIET, como control de la app — 2026-08-12

- Control nuevo `finadiet_asiento` (16º del registry): arma el asiento contable de remuneraciones del mes desde el excel "FINADIET CONCEPTOS" de Meta4 y lo entrega como `.xlsx` de 3 solapas para Contaduría del cliente. Cuentas de Resultado con el prefijo de su centro de costo, cuentas Patrimoniales consolidadas por categoría entre todos los centros, y el control de que el asiento cierre (Debe = Haber). `scope: 'cliente'` de FINADIET, `tabRequired: false` — misma forma que Acreditaciones y Acumuladores.
- **Reemplaza el enfoque del PR #111**, que lo traía como HTML standalone en `reportes/` citando D-022 — una decisión que **D-023 ya había revertido** para el reporte anterior que salió por ese camino ("lo busqué en la pantalla de Controles del cliente y no estaba"). La lógica contable y las tablas validadas con Gaby se conservan enteras; cambia dónde vive y de dónde saca sus datos. Ver D-046 para los 8 puntos.
- **La tabla de cuentas contables y los centros de costo son config del cliente**, no código (D-035): viven en `controlConfigs` (`finadiet_asiento_config`), se editan en el Paso 2 pegando la tabla desde Excel, y viajan en el seed. Una cuenta nueva del cliente se agrega desde la pantalla — en el standalone exigía un commit ("avisale a Gaby/Lau para agregarlas al archivo"). Las 38 cuentas, 17 centros y 7 categorías del cliente quedan como semilla.
- **Cuatro bugs del standalone que no entran a la app:** (1) las columnas se leían por posición (`IMPORTE: 25`, `aoa.slice(3)`) sin mirar nunca los encabezados — una columna insertada por Meta4 daba un asiento coherente y mal; ahora se resuelven por nombre, con el mapeo del Paso 2 ganando siempre (D-039). (2) Un archivo del que no se clasifica nada mostraba banner verde "El asiento cierra" (Debe = Haber = 0) — el mismo falso verde de D-043, ahora `status: 'error'`. (3) Una fila sin centro de costo se descartaba **entera**, perdiendo su pata Patrimonial, que no necesita centro; ahora sólo se pierde la pata de Resultado y se avisa. (4) La tolerancia de cierre era `>= 0.5` (la spec del PR decía 0,005): 49 centavos de descuadre se informaban como "cierra". Ahora es 0,01, la del proyecto.
- **Nada de código propio para lo ya construido:** `toNum` para el importe (`parseFloat('1.234,56')` daba 1.234), `writeContractSheet` para las dos solapas planas — dos contratos nuevos, `finadiet_asiento_cc` y `finadiet_asiento_gral`, que cierran el Paso 6 del contrato de export para este control —, `wireTableTools` en la tabla de detalle y tokens de `tokens.css`. Y sin SheetJS embebido: el standalone metía la librería minificada en el repo (902 KB), contra la regla de que las librerías entran por CDN.
- **`audience: 'finanzas'` y D-020:** el archivo lo recibe Contaduría del cliente, así que no lleva legajo, nombre ni atributos del empleado. La allow-list `FINANZAS_ALLOWED_KEYS` que llegó con D-045 estaba modelada sobre Acreditaciones (un archivo de pago); ahora declara los dos destinos legítimos — pagar (legajo, nombre, CUIT, CBU, banco, importe, fecha) y **asentar** (cuenta, concepto, código de concepto, debe, haber) — y el assert de "hay exactamente un contrato finanzas" pasa a "al menos uno", porque ese número va a seguir creciendo y contarlo no prueba nada.
- `tests/finadietAsientoControl.test.js` (85 asserts, en la cadena de `package.json`): consolidación por cuenta+centro, centro con otra grafía (`Administración` = `ADMINISTRACION`), patrimoniales consolidadas entre centros, los tres casos de "no se pudo clasificar", el falso verde, la config que reemplaza a la semilla, y el parser de punta a punta con importes en texto es-AR. Spec en `specs/finadiet-asiento-remuneraciones.md`.

### fix: dos conceptos podían quedar mapeados a la MISMA columna (número mal, no vacío) — 2026-08-12

- Hallazgo de la auditoría de campos-vs-export, reproducido antes de tocar nada. `buildParserMapping` (`js/parsers/conceptMatcher.js`) no llevaba registro de qué encabezado ya había asignado, así que **dos conceptos podían apuntar a la misma columna**. Su hermana `matchHeadersToCatalog` sí tenía ese `Set`; ésta no.
- El caso real: `INDEM_INTEG` es el único de los 18 conceptos NR con `alias: []`, así que su único token de búsqueda es el código crudo. Como `'sacindeminteg'.includes('indeminteg')` es `true`, el paso "contains" le entregaba la columna de `SAC_INDEM_INTEG` cuando el archivo traía esa y no `INDEM_INTEG` — y el control comparaba INDEM_INTEG contra la columna equivocada.
- **Es la peor forma del problema**, y la razón por la que volver los campos obligatorios no alcanza: no produce un vacío que un aviso de "columna sin asignar" pueda detectar, produce **un número mal**. Un `required` queda satisfecho por el valor equivocado.
- Resuelto con dos pasadas por fuerza de match: un `exact`/`alias` de otro concepto le gana a un `contains` de este. En el caso del bug, `SAC_INDEM_INTEG` queda en su clave y `INDEM_INTEG` sin mapear — que es el resultado honesto. Nuevo `tests/conceptMatcher.test.js` (14 asserts, en la cadena de `package.json`); 3 fallan si se revierte el fix.

### fix: GS Pers modo Reporte no consolidaba por legajo (4ª aparición del mismo bug) — 2026-08-12

- Encontrado por la auditoría de campos-vs-export. `runGsPersReporte` (`js/controls/gsPers.js`) hacía `tabRows.filter().map()` — **una fila de salida por liquidación** — mientras sus dos hermanos (`runBrutosReporte`, `runNrReporte`) y su propio gemelo `runGsPers` (modo Controlar) sí agrupan por legajo. Los dos helpers (`groupTabRowsByLegajo`, `sumTabColumn`) ya existían en el mismo archivo; sólo este modo no los usaba.
- Consecuencia: el `.xlsx` generado —un entregable que replica un reporte de Meta4, y Meta4 informa el total del mes por empleado— sacaba **dos filas para todo legajo con doble paga**, con los importes partidos entre ellas.
- Es la **cuarta** vez que se arregla el mismo bug: Brutos (`bba8958`), NR (`b2f8bef`), GS Pers modo Controlar (2026-08-11) y ahora GS Pers modo Reporte. Los asserts nuevos están en `tests/gsPersControl.test.js` y **fallan los 5 si se revierte el fix**.

### fix: el panel "Ver / ajustar mapeo de columnas" avisa qué columna quedó sin asignar — 2026-08-12

- Reportado por Willy mirando Brutos en producción: en el panel colapsable **"Ver / ajustar mapeo de columnas"** (el del archivo ya cargado, `renderAlreadyLoaded` en `js/ui/fileUpload.js`), una columna opcional en «— Sin asignar —» se veía **exactamente igual** que una mapeada — sin badge ni borde. En su caso era `Columna de CUIL` en el Tabulado, pero aplica a los 6 campos opcionales de `tab_control` y a los de todos los demás tipos.
- Ese panel nunca había usado los helpers de match: pintaba el `<label>` pelado. Ahora reusa `matchSelectStyle`/`matchBadge` —los mismos del panel "Columnas del Tabulado" del Paso 2, así que hereda los tokens y anda bien en dark mode.
- **Sólo se marca el estado "sin asignar"**, no los verdes. Ahí el mapeo ya está confirmado, así que un `✓ auto` / `↺ sesión anterior` estaría informando el origen del pre-completado *del momento de la carga* — un dato viejo que puede mentir. Lo que sigue siendo cierto es que la columna quedó vacía.
- Ojo con `nr_file`: tiene 18 campos opcionales, así que un archivo de NR que no traiga todos los conceptos va a mostrar un badge por cada uno que falte. Es el mismo comportamiento que ya tenía el panel del Paso 2 para esos mismos 18 conceptos; si en la práctica resulta ruidoso, se acota ahí.
- **Y además valida.** La auditoría mostró que avisar no alcanzaba: este panel armaba `newMapping` sólo con los selects no vacíos y llamaba directo a `parseFile` + `saveFileProfile`, **sin mirar `f.required`** — se podía vaciar una columna obligatoria, reprocesar, y quedaba persistida en el perfil del cliente para la próxima corrida. Los `throw` de los parsers tapaban sólo las columnas identificatorias (legajo, empleado, CC, F. BAJA); quedaban **seis campos `required: true` vaciables sin ningún aviso**: `puestoColumn`, `idCenColumn`, `centroCostoColumn` y `departamentoColumn` de Cat. Empleados, `precioColumn` de Rendimiento y `costoTotalColumn`. Ahora corre el mismo gate que el formulario de carga inicial.

### refactor: arranque de la Fase 2 (capa visual) + Paso 0 de la Fase 4 — 2026-08-12

- **`Promise.all` posicional de `controlsWizard.js` (Paso 0 de Fase 4).** Un array de 11 promesas
  destructurado por orden no tenía ningún guard entre la lista y los nombres — desalinear una entrada
  metía la config de un control en el `state` de otro sin ningún error. `promiseAllByKey()` (local a
  `controlsWizard.js`) resuelve el mismo `Promise.all` pero por clave: el resultado se lee por nombre,
  así que un error de alineación ya no es posible.
- **El badge "⚠ sin asignar" ilegible en dark mode** (bug abierto #3 de la Fase 0) se cerró de una: la
  copia local de `matchLevel`/`fieldStyle`/`fieldBadge` en `fileUpload.js` ya usaba tokens bien; la
  única consumidora real (el panel "Columnas del Tabulado" de Brutos/GS Pers/NR) llamaba a la versión
  exportada, que tenía `#EAB308`/`#B45309` cableados. Se borró la copia local y los dos hex pasaron a
  `var(--color-warning)`/`var(--color-warning-bg)`. De paso, 4 fallbacks `var(--token, #hex)` muertos
  (el token siempre está definido) en `helpPopover.js` y `rendVsAsiento.js` perdieron el hex.
- **`createResultsToolbar()`** en `js/ui/tableTools.js` — el toolbar de resultados (filtro opcional +
  buscador + exportar) estaba escrito a mano en 15 lugares y ya no era idéntico entre sí. Migrados los
  **9 sitios que son el mismo molde**: `brutos.js` (2), `gsPers.js` (2), `nr.js` (2), `rendVsTabu.js`
  (1), `rendXEe.js` (1), `acreditaciones.js` (1). Los otros 6 (`acreditaciones.js` el de alertas,
  los 3 de `acumuladoresGanancias.js`, los 2 de `variaciones.js`) tienen formas genuinamente distintas
  —export-only, sin buscador, selects bespoke— y se dejaron así: forzarlos a la misma forma hubiera
  sido más abstracción de la que hacía falta.
- Verificado con un test de estructura DOM ad-hoc (no queda en el repo, era sólo para confirmar el
  refactor) que `createResultsToolbar()` produce exactamente el mismo árbol que el código a mano que
  reemplaza, en los tres casos (sin filtro, con un filtro, con un `filterGroup` custom).
- **Fuera de esta pasada, a propósito:** el CSS de impresión de `imprimirVariaciones()` sigue con hex
  cableado — es un documento HTML separado sin acceso a las custom properties de la app, pensado para
  quedar fijo en modo claro (un entregable en papel). `css/components.css` también queda sin tocar:
  tiene hex fuera de `tokens.css`, pero es CSS que renderiza en toda la app y este entorno no tiene
  navegador real para verificarlo — se retoma cuando se pueda mirar en los dos temas.
- **574 asserts, 0 fallos** en `npm run test:unit` (sin tests nuevos — es un refactor de estructura, no
  de comportamiento; la cobertura existente de cada control no cambió).

### fix: cierre de la Fase 0 de la auditoría de escalabilidad — 2026-08-12

- **Rend vs Tabulado daba `NaN` y el control se pintaba en VERDE.** Es el único hallazgo de severidad alta que quedaba. El guard de la resta usaba `!== null` sobre un valor que llega por optional chaining, así que un centro de costo del Rendimiento sin contraparte en el Tabulado entregaba `undefined` y evaluaba `undefined - r` → `NaN`. El veredicto imprimía "Diferencia total de NaN" y, como `Math.abs(NaN) > 0.01` es `false`, el tile salía verde: un control roto diciendo que todo cerraba. La tabla de Detalle lo disimulaba porque filtra con `Number.isFinite`. Resuelto con `diffOrNull()` en `js/utils/currency.js` —guard `Number.isFinite` de los dos lados— usado por rendVsTabu y su gemelo rendVsAsiento. Nuevo `tests/rendVsTabuControl.test.js`: 4 de sus asserts fallan si se revierte el guard.
- **"Seleccionar todos" no seleccionaba nada en POF ni Acreditaciones.** Filtraba por `group.mode === 'Controlar'`, que es el texto de la pill de la UI, cuando el registry ya tiene cinco modes: los dos controles de POF (`'Sueldos'`/`'Conceptos'`) y Acreditaciones (`'Generar Reporte'`) quedaban afuera y el botón no hacía nada para esos clientes. La intención pasa a declararse en el registry con `group.primary`; las variantes "Generar Reporte" de Brutos/GS Pers/NR siguen afuera a propósito (son el entregable, no el control). Ver D-040 — con asserts en `tests/controlsRegistryScope.test.js` que fallan si un grupo nuevo no declara su variante principal.
- **Reintentar tras un error de parseo perdía la auto-detección.** La rama `catch` de `js/ui/fileUpload.js` reimplementaba el handler `onConfirm` un nivel más adentro y la copia no reenviaba `autoDetected` —los campos que decían "✓ auto" pasaban a "↺ sesión anterior", informando un perfil guardado que no existe— ni `autoDetect`, así que cancelar y volver a subir el mismo archivo obligaba a mapear las columnas a mano. Un `showMappingForm()` nombrado reemplaza a las dos copias; de paso, el segundo error ya no expulsa al analista al drop zone.
- **El mapeo de conceptos de Variaciones no se guardaba, aunque el comentario decía que sí.** Vivía sólo en el `state` del wizard, que se arma de cero en cada entrada: salir y volver lo perdía, y el analista reconfirmaba concepto por concepto, en los dos Tabulados, todos los meses. Ahora va a `controlConfigs` bajo `variaciones_concept_map`, se precarga con el resto de las configs y viaja en el export/import del seed (D-035). El test hace el round-trip por IndexedDB y verifica que los dos lados (anterior/actual) no se aplanen.
- **Divergencias entre copias del mismo molde**, cerradas extrayendo en vez de emparejando: `dateSuffix`/`periodSuffix` salieron de los 9 controles a `js/utils/dates.js` —y de paso `dateSuffix` pasa a hora **local**, porque en UTC un export a las 22:00 de Argentina salía fechado al día siguiente—; las 9 copias de `fmt`/`fmtNum` pasan a importar `formatAmount` de `js/utils/currency.js`, que ya tenía el guard de `undefined` que a 8 de ellas les faltaba (les rompía el render entero ante una clave ausente). Además: `escHtml` de `main.js` ahora escapa la comilla doble; `normCCName` de rendVsTabu normaliza acentos como su gemelo ("Administración" contra "Administracion", que en ese control es el camino de matching principal cuando el cliente no mapea el código de CC); Brutos deja de pre-escapar el nombre que `renderIssues` ya escapaba (se veía "PEREZ &amp;amp; GOMEZ"); y su guard de "sin columnas configuradas" pasa de `<= 1` —código inalcanzable, el array tiene 3 entradas incondicionales— a `<= 3`, el umbral que gsPers ya tenía bien.
- Quedan 2 hallazgos abiertos **a propósito**: el badge "⚠ sin asignar" ilegible en dark mode se lo lleva la Fase 2, que rehace esa capa entera; y el fallback de columna para NR/GS Pers espera un Tabulado real contra el cual confirmar los códigos — hasta entonces los dos controles piden la columna explícitamente, que es el comportamiento correcto (D-039).
- **574 asserts, 0 fallos** en `npm run test:unit`. Nuevo `tests/rendVsTabuControl.test.js` (13 asserts, agregado a la cadena de `package.json`); ampliados `tests/controlsRegistryScope.test.js` y `tests/variacionesConceptMap.test.js`.

### fix: Fase 0 de la auditoría de escalabilidad + "Borrar cliente" pasa a Ocultar — 2026-08-11

- **GS Pers (modo Controlar) no consolidaba por legajo** — pisaba en vez de sumar, así que todo empleado con más de una liquidación en el mes daba una diferencia falsa. Es la tercera vez que se arregla el mismo bug (Brutos en `bba8958`, NR en `b2f8bef`). La regla queda ahora escrita donde sí sobrevive: el assert de regresión de `tests/gsPersControl.test.js` ("NO reproduce el bug viejo: tabValGtos !== 400, ctrlGtos !== -200").
- **`loadExcelJS()` no devolvía la librería en ninguna de sus dos ramas** — rompía el export a Excel de Variaciones, el único de los call sites que usa el valor de retorno. Los demás no cambian de comportamiento.
- **EE x CATEG**: el botón "Exportar .xlsx" llamaba a `downloadXlsx`, que ya no existe (un refactor viejo migró a `downloadWorkbook` en todos lados menos ese call site); y el resumen comparaba empleados contra **filas** del Tabulado (una por liquidación, no por empleado), lo que daba un "−1" permanente ante un legajo con doble liquidación aunque los dos archivos coincidieran en dotación real.
- **Semáforo con un solo criterio.** El checklist mensual usaba `summary.status` crudo (que da `warning` con una sola diferencia, sin mirar el porcentaje) mientras resultados, wizard y lista de clientes ya usaban `computeSemaforoStatus`: el mismo control salía de distinto color según la pantalla. Las 4 pantallas usan ahora el mismo criterio, y `clientsList.js` deja de leer un umbral hardcodeado en vez de la config del cliente.
- **Agrupadores**: `unitsTotal` sumaba legajo × agrupador (100 legajos × 10 agrupadores = 1000) mientras el control declara `unit: 'legajo'` — las métricas del semáforo se cuentan por la unidad declarada, no por fila de cálculo, y con el denominador inflado el umbral nunca se cruzaba. `diffTotalAmount` se calculaba sobre el top-10 ya recortado por `insights.js`. Y `worstCase.label` comparaba `grouperId` (string) contra `g.id` (number, el autoincrement de Dexie), así que mostraba el id crudo ("1 — leg. 2") en vez del nombre del agrupador.
- **"Borrar cliente" pasa a Ocultar.** `deleteClient()` no borraba `controlRuns`/`controlRunFiles`/`controlRunResults`/`controlConfigs`, y como el `code` queda libre al borrar la fila de `clients`, un cliente nuevo con el mismo nombre podía heredar corridas del borrado, con datos de empleados adentro. El botón de todos los días pasa a `hideClient()` (reversible, reserva el `code`); el borrado definitivo, con la cascada completa, vive en el panel "Clientes ocultos" y pide tipear el nombre del cliente (`showConfirm` gana `requireText`). `getClients()` devuelve sólo activos, `getInactiveClients()` es nueva.
- Tests nuevos: `tests/gsPersControl.test.js`, `tests/catXEmpleadosControl.test.js`, `tests/clientDeletion.test.js`. Ampliado `tests/agrupadoresControl.test.js`. `tests/e2e/backup.spec.js` adaptado al flujo nuevo (ocultar → panel → borrar definitivamente). **544 asserts, 0 fallos** en `npm run test:unit`.
- Ver D-037 en `DECISIONS.md`. Quedan 7 hallazgos de la auditoría sin arreglar — ver `specs/auditoria-escalabilidad-2026-08.md`.

### fix: Variaciones — el gate bloquea sólo lo que no se puede resolver, y cuatro agujeros que dejó abiertos — 2026-08-11

- **El gate del wizard se angosta**: bloquea sólo si un concepto no se resolvió en **ninguno** de los dos Tabulados (`sinResolverEnNinguno` en `js/ui/variacionesConceptMap.js`, reemplaza al `pendientes()` que había quedado sin uso). Que un concepto falte de un solo lado es legítimo por diseño — jornales y mensualizados son excluyentes. El fix anterior (`9540fbc`) había relajado el gate de "todo decidido" a "nada chequeado", y con eso un concepto sin resolver en los dos archivos dejaba al legajo afuera de la tabla, del export y del PDF con el control en verde.
- **Columnas confirmadas que ya no existen en el archivo se reportan como "huérfanas"** en vez de usarse a ciegas: `resolverColumnasDeEntradas` verifica la columna guardada contra el archivo de esta corrida.
- **El mapeo guardado se persiste por lado** (`{ anterior, actual }`): antes se aplanaba en un solo dict y la columna del período actual pisaba la del anterior apenas diferían.
- **El PDF omite las secciones sin ningún dato real** (`gruposParaImprimir`, extraída para poder testearla) y avisa cuántas quedaron afuera — antes un concepto no resuelto salía impreso entero en 0,00.
- `renderStepFiles` redibuja la nav al final, después de recalcular el estado que mira `canGoNext`: el botón "Siguiente" podía quedar deshabilitado con el valor previo tras cargar el segundo Tabulado.
- El pie del standalone `reportes/opmobility-variaciones.html` queda sincronizado con el de la app (`e4b24f1` se lo había sacado sólo a la app).
- Tests nuevos en `tests/variacionesControl.test.js` (huérfanas, filtro del PDF) y `tests/variacionesConceptMap.test.js` (gate, mapeo por lado).
- Ver D-036 en `DECISIONS.md`.

### feat: Variaciones (POF) — dos tabulados obligatorios, conceptos confirmados por el analista y columna Modificación — 2026-08-10

- **Se suben siempre los dos Tabulados.** El archivo del período anterior pasa a obligatorio y se elimina el reuso del Tabulado de la corrida del mes anterior (`previousPeriod` + `getRunFileFromPeriod` en `js/ui/controlsWizard.js`). El período y la quincena de cada archivo salen del propio archivo, no del selector de período de la app. Con los dos controles seleccionados el archivo se pide **una sola vez** (`additionalFiles[].shared`).
- **Orden por fecha, no por slot** — el más viejo queda siempre a la izquierda del reporte, con aviso si se subieron invertidos. Mismo período y misma quincena → error; mismo período con distinta quincena → se ejecuta y las etiquetas distinguen 1ª de 2ª.
- **Panel "Conceptos a comparar"** (`js/ui/variacionesConceptMap.js`, nuevo): el código de concepto pasa a ser precarga y el analista confirma qué columna es cada concepto en cada archivo. Lo detectado viene resuelto y plegado, sólo se abre lo que necesita decisión, y el wizard no deja avanzar hasta que esté. "No se liquidó en este período" es una opción explícita. Selector con búsqueda sobre los encabezados del archivo (`<input list>` + `<datalist>`, sin dependencias nuevas).
- **La quincena y el tipo de liquidación se ven** — "2ª quincena de marzo 2025 vs 2ª quincena de abril 2025", con el tipo (`2da Quincena c/ sobregiro`) en segundo plano. Comparar tipos distintos entre archivos sale como aviso. `periodToLabel` no se toca.
- **Validación contra la fila `TOTAL GENERAL`** de cada archivo, por concepto: diferencia > 0,05 sale como aviso con el valor del archivo y el calculado. No bloquea la corrida y no va al PDF.
- **Columna "Modificación" (S/N)** en pantalla, Excel, CSV y PDF, entre las columnas de período y "Variación $" (sale del PDF de referencia del cliente).
- **Filtros y orden en la pantalla de revisión:** filtro por sentido de la variación (suba/baja) y orden por cualquier columna clickeando el encabezado.
- **Soporte de Tabulado en Excel real con preámbulo** (`js/parsers/tabuladoControl.js`): si el archivo se abre y se guarda desde Excel, los encabezados quedan en la fila 3 — antes entraba mapeando el texto del preámbulo como encabezados, sin ningún error. La rama de Excel de los otros controles no cambia.
- **Tres fallos silenciosos del parser, cerrados** (`js/parsers/tabuladoHtml.js`): se valida que la fila de encabezados tenga el ancho de los datos (antes los conceptos se corrían y el reporte salía mal sin avisar); el "cascarón" de un Excel guardado como *página web* corta con un error que lo explica; el tipo de liquidación se conserva entero. `totalRowOffset` reemplaza el desfasaje del `colspan=3` como número mágico.
- `CODIGOS_AUSENCIA` suma `1600` (Lic. Examen) y `1695` (Suspensión), que faltaban. La config por cliente (`controlConfigs` / `variaciones_config`) queda cableada como dato; el editor para agregar/sacar conceptos va en una próxima fase (ver `ROADMAP.md`).
- `tests/variacionesControl.test.js` pasa de 69 a 107 asserts. `tests/rendVsAsientoDrill.test.js` queda documentado como test manual: necesita archivos reales de cliente que no se versionan.
- Ver D-035 en `DECISIONS.md`.

### feat: cabecera de resultados 1C — dos barras sticky, casos agrupados por legajo, planilla sin franja — 2026-08-07

- **Cabecera nueva en toda la pantalla de resultados** (run guardado y run rápido del wizard): reemplaza el stack de `app-header` (68px) + `page-actions` + `wizard-steps` + header de card + banner de estado por dos barras sticky de 88px en total — `js/ui/resultsHeader.js` (nuevo). El hero-gauge (arco + KPIs + controles) no se toca, sigue debajo tal cual estaba.
- Los banners viejos "Ejecución rápida / Borrador / Definitivo" (duplicados en `controlsResults.js` y `controlsWizard.js`) se unifican en un solo popover ("Detalles del run").
- `js/ui/resultBlocks.js` — `renderIssues()` agrupa por legajo (`groupBy`, default `'who'`; sin cambio visible en los controles que ya traían un row por legajo). Nuevo `renderMinorObservations()` para issues `sev:'minor'` (calidad de dato, no diferencia a revisar) en un `<details>` colapsado aparte.
- `acumuladoresGanancias.js` — el issue de CUIL faltante pasa de `sev:'lo'` a `sev:'minor'`; el filtro de Fichas deriva sus opciones de los issues presentes (ya no hardcodeadas).
- `enhanceGrid()` — el ancho de la 1ª columna fija de la planilla pasa a ser declarado (`col1Width`), no medido con `requestAnimationFrame`: evita la franja que se abría entre columnas fijas al reconstruirse el `<tbody>` (búsqueda, orden, resize).
- `specs/resultblocks-migracion-controles.md` — hoja de ruta control por control para la próxima tanda (`acreditaciones.js`/`agrupadores.js` son los candidatos con impacto real).
- Ver D-034 en `DECISIONS.md`.

### refactor: Acumuladores Ganancias vuelve al foco del SAC teórico — 2026-08-07

- Los chequeos pasan a ser sobre el SAC teórico, que es lo que este reporte existe para calcular: **no se pudo calcular** (no liquidó en ningún mes de la ventana), **parcial** (armado con menos meses de los subidos), **negativo** (las deducciones superaron al gravado) y **doceava atípica** (un mes que se sale de la línea de los otros del mismo legajo). El veredicto, un tile nuevo y el primer chequeo de coherencia hablan de esto.
- `saltoGrande` (bruto mes contra mes) se reemplaza por `doceavaAtipica`, medida sobre la doceava — el insumo real del SAC teórico — y contra la mediana de los propios meses del legajo.
- **Los chequeos de tope previsional y el gráfico de tributación de Ganancias se repliegan** detrás de `EXTRAS_GANANCIAS_HABILITADOS = false`: el código queda entero, un solo flag lo devuelve. Se iban del objetivo del reporte y arrastraban consideraciones que no puede sostener — la más clara, que la cuota del SAC tiene su propio tope (50% del mensual), con lo cual el chequeo de topes estaba mal justo para lo único que este reporte calcula.
- Se mantienen reconciliación aritmética, CUIL faltante y "sin movimiento en el mes" — hablan de si el reporte salió bien, no de Ganancias.
- `tests/acumuladoresGananciasControl.test.js` — 58 asserts.
- Ver D-033 en `DECISIONS.md`.

### feat: Acumuladores Ganancias — piso de Ganancias como referencia en el scatter — 2026-08-07

- Nuevo campo de config `pisoGananciasMensual` (bruto mensual, soltero sin cargas — el caso más simple, AFIP, dejar vacío por default) que agrega una segunda línea de referencia al scatter "¿Quién tributa?": el "Piso AFIP aprox." (`pisoGananciasMensual × 12`) al lado del "Piso real de tributación" (observado en los datos). Permite comparar de un vistazo si están cerca o muy alejados.
- El piso de Ganancias **no es un valor único como el previsional** — depende de cargas de familia (soltero/casado/hijos), que Acumuladores no tiene. Se documenta explícitamente como aproximación del caso base, no como cálculo real, y se recuerda que las Deducciones Personales de AFIP se actualizan cada semestre (enero y julio).
- `tests/acumuladoresGananciasControl.test.js` — 56 asserts (2 nuevos): pass-through de `pisoGananciasAnualAprox` (null por default, ×12 cuando se configura).
- Ver D-032 en `DECISIONS.md`.

### feat: Acumuladores Ganancias — tope previsional único y scatter "¿quién tributa?" — 2026-08-07

- **Tope previsional: uno solo, sobre la base.** `topeJubilacion`/`topeObraSocial` (dos montos independientes) se reemplazan por `topeBaseImponible` + `alicuotaJubilacion` (11%) / `alicuotaObraSocial` (3%), editables. Jubilación y obra social comparten la misma base imponible máxima y se diferencian por alícuota: el techo de cada retención sale de `base × alícuota`. El editor muestra en vivo los techos derivados. La base sigue vacía por default — nunca se inventa el valor regulatorio.
- **Scatter rediseñado al modelo del mockup.** La línea deja de ser la mediana diagonal de impuesto/total (estadísticamente poco útil con un impuesto progresivo) y pasa a ser el **piso real de tributación**: una vertical en el total anual más bajo al que efectivamente se le retuvo. Tres grupos: Tributa · No tributa · **Fuera de patrón** (sin impuesto pero por encima del piso), con leyenda, ejes rotulados y tooltip por legajo.
- **Chequeo nuevo `fueraDePatron`**, que además lleva esos casos a "Casos para revisar" con redacción neutral (puede haber deducciones — SIRADIG, cargas de familia — que la app no ve). Un legajo sin fila 1150 cuenta como impuesto 0, no como "sin dato", igual en el gráfico y en el chequeo.
- `tests/acumuladoresGananciasControl.test.js` — 54 asserts (7 nuevos): techo derivado por alícuota, alícuota editable, base alta sin casos, `fueraDePatron` detectado/descartado y sin piso.
- Ver D-031 en `DECISIONS.md`.

### fix: Acumuladores Ganancias — se saca el gate de PIN del editor de umbrales — 2026-08-07

- `js/controls/acumuladoresGanancias.js` — la sección de umbrales de chequeos (topes de jubilación/obra social, multiplicador de "salto grande", on/off por chequeo) ya no está detrás de un PIN: queda como un `<details>` visible y editable directo, igual que "Régimen y códigos de acumulador". Pedido explícito de Guillermo tras revisar la pantalla mergeada — el equipo de Payroll es de confianza para tocar estos valores sin fricción.
- `js/ui/pinGate.js` queda en el repo sin uso (no se borra) por si otro control lo necesita a futuro.
- Ver D-030 en `DECISIONS.md`.

### feat: Acumuladores Ganancias — Fase 1: panel de verificación, fichas por legajo y gate de PIN — 2026-08-07

- `js/controls/acumuladoresGanancias.js` — chequeos de pantalla (nunca tocan el `.xlsx` exportado): reconciliación aritmética de `DATOS.total`, CUIL faltante, "sin movimiento en el mes" (alerta siempre genérica — cierra el caso del legajo sin movimiento, sin adivinar causa), "salto grande" de bruto vs. el mes anterior (requiere ≥2 archivos, umbral configurable), y coherencia de topes de jubilación/obra social (apagados hasta que se configure el valor vigente — nunca inventado).
- Pantalla de resultados con 3 solapas (Resumen · Fichas · Planilla), reusando `js/ui/resultBlocks.js` (D-027): veredicto + tiles + casos para revisar + chequeos de coherencia + scatter de total anual gravado vs. impuesto retenido (Resumen), fichas expandibles por legajo con buscador/filtro/orden (Fichas), tabla existente con sticky vía `enhanceGrid()` (Planilla).
- `js/ui/pinGate.js` nuevo — freno operativo por PIN (client-side, `localStorage`, documentado como no-seguridad-real) que protege el editor de topes/umbrales de los chequeos.
- `tests/acumuladoresGananciasControl.test.js` — 13 asserts nuevos (47 en total) cubriendo cada chequeo nuevo.
- Verificado en navegador con Playwright sobre un dataset sintético (nunca datos de POP): las 3 solapas, el filtro/búsqueda/orden de fichas, el sticky de la planilla y el gate de PIN (bloqueo, primera configuración, PIN incorrecto, PIN correcto).
- Ver D-029 en `DECISIONS.md`. Fase 2 (padrón de convenio) y Fase 3 (súper control de Ganancias) quedan explícitamente afuera.

### feat: Variación entre períodos — escalón, causas de ausencia y matriz de transición — 2026-08-07

- `js/controls/variaciones.js` — rediseño de la pantalla de resultados sobre los hallazgos reales de los tabulados de OPmobility: el premio de progreso (`2517`) se paga en escalones fijos (0/50%/70%/100%), no en importe libre, y 14 de 23 empleados que bajaron de escalón no tienen ninguna licencia/ausencia/franco/permiso cargado que lo explique.
  - `detectarEscala()` / `escalonDe()` — detección genérica (no hardcodeada) de si un concepto se paga en un puñado de valores fijos que se repiten, mirando los dos períodos juntos. Un legajo presente sin dato en el concepto es escalón 0%; un legajo ausente del Tabulado ese período (alta/baja) no tiene escalón.
  - `CODIGOS_AUSENCIA` + `sumaAusencias()` — conceptos de licencia/ausencia/franco/permiso conocidos, para distinguir una baja de escalón que se explica sola de una que hay que preguntar.
  - `resolverColumnaBruto()` — variación del Bruto total del Tabulado, mostrada como contexto (nunca como titular del veredicto: el titular es siempre sobre el hallazgo propio del reporte).
  - Pantalla con dos solapas (`initTabs`): **"Qué cambió y por qué"** (veredicto, tiles, legajos para poder explicar, matriz de transición de escalones) como pantalla principal, y **"Detalle"** (la tabla completa, con columna de Escalón agregada) como solapa secundaria.
- `tests/variacionesControl.test.js` — 12 asserts nuevos (69 en total): detección de escala real (0/50%/70%/100% simulado con 0/5.000/7.000/10.000), causa por ausencia, `null` como escalón 0 sólo si el legajo está presente ese período, variación de Bruto.
- Verificado en el navegador con los dos tabulados reales: coincide al legajo con el análisis manual (23 bajaron de escalón, 14 sin causa, matriz 40/8/9/4 en la fila 100%→*), y el reporte de Variación Sueldos muestra correctamente "0 variación" en vez de mezclar el hallazgo con la caída del Bruto (que es de otros conceptos).
- Explorado visualmente primero en tres direcciones de diseño antes de codear: `https://claude.ai/code/artifact/a69789a0-65e7-4b43-84af-b06a9c448491`. La tercera dirección ("ficha por legajo") queda pendiente — ver `ROADMAP.md`.
- Ver D-028 en `DECISIONS.md`.

### feat: rediseño de la pantalla de resultados en los 9 controles restantes — 2026-08-07

- `js/ui/resultBlocks.js` — módulo nuevo con los bloques que hoy repetía cada control a mano (`style.cssText` armado por control): veredicto (ícono + titular en prosa + cifras), tiles (label/valor/subtexto), casos para revisar (severidad + qué + por qué + valor con signo), chequeos de coherencia (chips que se ven discretos si dan bien), y `renderResumenDetalle()` que envuelve `initTabs` en las dos solapas fijas de todo control: **Resumen** (veredicto + tiles + casos) arriba de **Detalle** (la tabla completa, sin cambios en qué filas o columnas exporta). Sacado del patrón validado en NR/Acumuladores Ganancias y de dos exploraciones de diseño revisadas con Guillermo.
- `js/ui/resultBlocks.js` también trae la "planilla con superpoderes": `enhanceGrid()` (sticky de header/footer/primeras 1-2 columnas vía clases CSS posicionales — sobrevive a que un control reconstruya el `<tbody>` al ordenar, como `rendVsAsiento.js`) y `diffCellHtml()`/`mvArrow()`/`fmtSigned()` (la diferencia nunca se codifica sólo por color: siempre lleva flecha ▲▼ y signo, con una barra de magnitud opcional en la celda).
- Aplicado a los 9 controles que faltaban (Variación entre períodos y Acumuladores Ganancias quedan para otra tanda): `nr.js`, `brutos.js`, `gsPers.js` (Controlar + Generar Reporte los tres), `catXEmpleados.js`, `rendVsTabu.js`, `rendXEe.js`, `rendVsAsiento.js`, `agrupadores.js`, `acreditaciones.js`.
- De paso, dos controles que nunca habían tenido resumen arriba de la tabla (pendiente §11.2 de `CLAUDE.md`) lo tienen ahora: **GS Pers** y **Brutos** — los dos además pasan a filtrar por defecto los legajos sin valor real (§11.1) y sacan la columna "Legajo" duplicada que traía la tabla.
- **Rendimiento vs Tabulado** oculta las columnas sin ninguna diferencia (mismo criterio que ya usaba Control NR); **EE x CATEG** hace lo mismo con las filas de las distribuciones por Puesto/CC que coinciden 1:1 (con un toggle para volver a verlas todas).
- CSS nuevo en `css/components.css` bajo el prefijo `rb-` (result blocks) — mismos tokens de `tokens.css` que ya usa el veredicto agregado de toda la corrida (`hero-*` en `controlsResults.js`), pero a nivel de un control individual.
- Verificado con `npm run test:unit` (sin cambios de contrato en `run()`/`summarize()`, sólo en `renderResults()`) y con un harness de DOM real (jsdom, no comiteado) que ejercita las 12 rutas de render (Resumen + Detalle) de los 9 controles con datos sintéticos — sin excepciones ni fugas de `undefined`/`NaN`/`[object Object]` en el HTML. La verificación visual en navegador contra archivos reales queda pendiente para la próxima sesión con Willy: este entorno no tiene salida de red hacia los CDN de Dexie/SheetJS que la app necesita para bootstrapear.

### feat: Control Acumuladores Ganancias (Axton) — 2026-08-06

- `js/parsers/acumuladoresParser.js` — parser del export `repacumuladores` de Axton (formato fijo: fila 1 encabezados, datos desde la 2). Resuelve columnas por nombre tolerando acentos y espacios duros; matchea acumuladores por `Nro` (columna numérica), no por el texto (el origen mezcla acentuación entre cuentas).
- `js/controls/acumuladoresGanancias.js` — el control: consolida por legajo las filas `Operacion` vacía (valores del mes propio, sumando las liquidaciones del legajo — 204 de 308 legajos de POP tienen dos), calcula la doceava parte del mes (excluye SAC 1ra cuota y Retenciones) y el SAC teórico como suma de las doceavas de todos los meses subidos. Arma la hoja `MM-AAAA` (mes de proceso + SAC teórico acumulado) y la hoja `DATOS` (acumulado del año, **sólo del crudo más nuevo** — no se suman los crudos entre sí), con `TOTAL` sin "Excluye del SAC teórico". Control de generación: `status: 'info'`, sin semáforo ni hero de diferencias.
- `js/ui/fileUpload.js` — `initAcumuladoresMultiUpload()`: un crudo por cada mes de la ventana del SAC teórico (2 para RG 4030, hasta 8 para RG 4003), reusando el mecanismo de `initContaMultiUpload` (D-018) en vez de tocar el contrato del registry. Cada archivo lleva además un período editable (`<input type="month">`), inferido de la fecha de generación del nombre del archivo y corregible a mano.
- `js/ui/tabs.js` — componente nuevo y reusable de solapas accesibles (`initTabs`, patrón WAI-ARIA tabs), primera vez que el proyecto necesita este patrón en una pantalla de resultados. Usado para las tablas `MM-AAAA` / `DATOS`, al estilo del motor SIRADIG F572 de H&A que pidió Guillermo como referencia visual.
- Pantalla de resultados: tira de KPIs (legajos, sin movimiento en el mes, SAC teórico total, meses en ventana + régimen), banda de alertas de la validación de ventana, solapas por tabla, buscador y paginación por tabla, fila de totales, y un único menú de export al final que arma el `.xlsx` con ambas hojas.
- `js/controls/registry.js` — entrada `acumuladores_ganancias`, segundo control `scope: 'sistema'` de `sourceSystems: ['axton']` (después de Acreditaciones, D-021).
- `tests/acumuladoresGananciasControl.test.js` — cubre la consolidación por legajo (regresión de doble liquidación), la doceava parte, el SAC teórico acumulado, que `DATOS` sale sólo del crudo más nuevo, la distinción `null`/`0`, la validación de ventana RG 4003/RG 4030 y el override de códigos de acumulador. Sumado a `test:unit`. `tests/controlsRegistryScope.test.js` y `tests/controlsScope.test.js` actualizados (15 controles; un cliente Axton ve ahora 3).
- Ver `specs/control-acumuladores-ganancias.md`, `specs/referencia-patron-siradig.md` y D-026 en `DECISIONS.md`.

### docs: aclarar que OPmobility es el nombre nuevo de Plastic Omnium — 2026-08-06

- `DECISIONS.md` D-024 — deja explícito que **OPmobility es el nombre comercial nuevo del grupo Plastic Omnium**, no una empresa distinta, y que eso no cambia nada del sistema: Pilar (`POP`, Axton) y Florida (`POF`, Meta4) siguen siendo dos clientes únicos e independientes, cada uno con su scope y su histórico. Sin cambios de código ni de datos — los `name` del seed no se tocan hasta que Guillermo pida el rename explícitamente.
- `specs/reporte-variaciones-opmobility.md` — nota aclaratoria al tope: este documento es sólo sobre Florida (`POF`); Pilar tiene su propio control (Acreditaciones, `specs/control-acreditaciones-axton.md`).

### feat: Variación entre períodos como control de la app (POF) + soporte de Tabulado HTML — 2026-08-06

- `js/parsers/tabuladoHtml.js` — parser del Tabulado que llega como `.xls` pero es HTML (export del sistema de liquidación de OPmobility / Plastic Omnium Florida). Hasta ahora la app **no podía leer ese archivo**: SheetJS no lo reconoce como HTML y lo parte por las comas de los `style=`. Deduce el ancho real de las filas, corta los encabezados en ese ancho (descarta la segunda fila de `<th>` con "Imp"), devuelve la fila `TOTAL GENERAL` aparte (tiene `colspan=3`, va corrida 2 columnas) y saca del encabezado la razón social, el período y la quincena. Va con regex y no con DOMParser para que corra igual en Node.
- `js/parsers/tabuladoControl.js` — `detectHeaders` y `parseTabuladoControl` detectan el formato por contenido (`isHtmlTabulado`) y derivan a la rama HTML; la rama de Excel queda intacta. `autoDetectTabMapping` acepta varios nombres por columna (`EMPLEADO` o `LEGAJO`, …), así el Tabulado de OPmobility se auto-detecta sin mapeo manual.
- `js/controls/variaciones.js` — los controles **Variación Sueldos** (899999 + 1000 sumados) y **Variación Conceptos** (2517 y 2519, uno por sección). Consolidan por legajo, ocultan filas y conceptos sin valor real, hero de empleados con y sin variación, avisos de conceptos no liquidados y de cambio de dotación, export a .xlsx/CSV/portapapeles y botón "Imprimir / PDF" con el entregable A4 horizontal.
- `js/ui/controlsWizard.js` + `js/db.js` (`getRunFileFromPeriod`) — el período anterior se resuelve reusando el Tabulado ya cargado en la corrida del mes anterior del cliente; si ese mes no se corrió, se pide como archivo adicional opcional (`tab_prev_file`). `run()` sigue siendo sincrónico.
- `js/controls/registry.js` — entradas `variaciones_sueldos` y `variaciones_conceptos`, `scope: 'cliente'` de `POF`, agrupadas bajo "Variación entre períodos". POF pasa de 1 control a 3.
- `tests/variacionesControl.test.js` — 57 asserts: parser HTML (ancho, headers, TOTAL GENERAL, metadata), auto-detección de columnas, comparación entre períodos, suma de 899999+1000, **consolidación de un legajo con dos liquidaciones**, altas y bajas del mes, concepto no liquidado y las ramas de error. Sumado a `test:unit`.
- Verificado en el navegador con los dos tabulados reales (2ª quincena de marzo y abril 2025, 71 empleados): los totales cierran al centavo contra la fila `TOTAL GENERAL` del tabulado y las columnas se auto-detectan solas.
- Ver `specs/reporte-variaciones-opmobility.md` y D-023 en `DECISIONS.md`.

### feat: reporte de Variación de Conceptos Liquidados de OPmobility — 2026-08-06

- `reportes/opmobility-variaciones.html` — HTML standalone (se abre con doble click, sin ES modules ni CDNs obligatorios) que compara el tabulado de OPmobility C-Power Argentina S.A. entre dos períodos y muestra la variación por empleado, con exportación a PDF A4 horizontal. Dos reportes: **Variación Sueldos** (`899999` + `1000` sumados en una columna) y **Variación Conceptos** (`2517` y `2519`, cada uno en su sección y en página nueva).
- Parser del tabulado (`.xls` que en realidad es HTML del sistema de payroll): decodifica Windows-1252, saca período, quincena y razón social del propio encabezado del archivo, y matchea los conceptos **por código del `<th>`** — nunca por posición, porque la cantidad de columnas cambia entre meses (83 en marzo 2025, 84 en abril). La fila `TOTAL GENERAL` (corrida 2 columnas por el `colspan=3`) se usa sólo para validar sumas, y la validación sale como aviso en pantalla.
- Persistencia entre períodos: al generar el reporte los dos períodos quedan guardados en `localStorage`, así el mes siguiente alcanza con subir el tabulado nuevo. Export/import JSON del histórico, con aviso de datos confidenciales al exportar.
- Pantalla con los patrones del proyecto: aviso de privacidad antes de cualquier input, hero de empleados con y sin variación, tira de contexto con los totales por concepto, avisos de conceptos no liquidados / totales que no cierran / cambio de dotación, y el filtro de ocultar filas sin valor real (apagado por defecto).
- Verificado contra los dos tabulados reales de muestra (2ª quincena de marzo y de abril 2025, 71 empleados): los totales cierran al centavo contra la fila `TOTAL GENERAL` del tabulado.
- Ver `specs/reporte-variaciones-opmobility.md` y D-022 en `DECISIONS.md`.

### fix: Acreditaciones — ancla de fecha por Listado, alertas unificadas y asignación manual — 2026-08-06

- `js/controls/acreditaciones.js` — la herencia de fecha de acreditación ahora ancla primero por Listado (la unidad real del banco) y sólo cae al texto de la liquidación cuando la fila no tiene Listado. Corrige el caso en que un Listado entero (todos sus empleados) queda sin fecha resoluble en el archivo: antes generaba una alerta idéntica por cada empleado, ahora es **un solo grupo pendiente**.
- Nuevo: `assignAcreditacionesDate()` / `unassignAcreditacionesDate()` — el analista asigna a mano la fecha de un grupo pendiente desde la propia pantalla de resultados (campo de fecha + botón "Asignar" por grupo) y el reporte (pantalla y .xlsx) se regenera al instante, sin recargar el archivo ni volver al wizard. El grupo se mergea con la lista existente de su mismo tipo+fecha si hay una, o forma una lista nueva. Las asignaciones quedan listadas con un botón "Deshacer".
- `results.sinAsignar` pasa de un objeto único a un array de grupos (`{ key, listado, liqRaw, tipo, rows, count, total }`) — cambio de forma interno del control, sin impacto en el registry ni en otros módulos.
- `tests/acreditacionesControl.test.js` — cubre el nuevo ancla por Listado, el fallback por liquidación cruda cuando no hay Listado, la unificación de alertas por grupo, la asignación manual (merge con lista existente / lista nueva / deshacer / encadenar asignaciones sin duplicar datos) y que julio de POP sigue dando el mismo resultado (regresión).
- Ver `specs/control-acreditaciones-axton.md` y D-025 en `DECISIONS.md`.

### feat: Control Acreditaciones (Axton) — modo "Generar Reporte" — 2026-08-05

- `js/parsers/acreditacionesParser.js` — parser del export `contacred` de Axton (formato fijo, igual en todas las cuentas de Axton): encuentra la fila de encabezados (la 1 es un separador), resuelve las columnas por nombre tolerando acentos y espacios duros, normaliza el CBU (viene con un espacio duro adelante) y descarta la fila de `TOTAL GENERAL`.
- `js/controls/acreditaciones.js` — el control: agrupa las acreditaciones del mes por (tipo de liquidación × fecha de acreditación) mergeando los listados del mismo pago, normaliza los tipos por patrón con fallback al texto crudo de Axton, hereda la fecha de las filas huérfanas sólo cuando es unívoca (el resto va a `SIN ASIGNAR`), y exporta el .xlsx: hoja `CONTROL` con el cierre en fórmulas contra el total del archivo de origen, más una hoja por lista (`07 1Q 16-07`) con CUIT y CBU como texto. Corte por empresa configurable.
- Pantalla de resultados con los patrones del proyecto: hero de listas con y sin alertas, tarjeta de cierre, filtro por tipo, paginación, buscador y menú de export; el conteo de empleados por lista, las alertas de integridad (sin importe, duplicado, CBU inválido o compartido, importe ≤ 0) y el corte por banco se muestran **sólo acá** y no en el .xlsx — ver D-020.
- `js/controls/registry.js` — entrada `acreditaciones_reporte`, primer control con `scope: 'sistema'` para `sourceSystems: ['axton']` (lo ven los 8 clientes Axton). `js/ui/fileUpload.js` y `js/ui/controlsWizard.js` cablean el tipo de archivo y el toggle de corte por empresa.
- `tests/acreditacionesControl.test.js` — 51 asserts: normalización de tipos, qué filas entran, merge y corte de listados, herencia de fecha, `SIN ASIGNAR`, cierre contra el origen, las cinco alertas, corte por empresa y las ramas de error. Sumado a `test:unit`.
- `CLAUDE.md` §6.5 — guardrail nuevo: los entregables que van a Finanzas no llevan información de HR.
- Ver `specs/control-acreditaciones-axton.md` y D-020 / D-021 en `DECISIONS.md`.

### feat: Rendimiento vs Asiento admite varios archivos de Contabilidad — 2026-08-05

- `js/parsers/contaExcel.js` — `mergeContaFiles()`: concatena las filas parseadas de varios archivos de Contabilidad Desglosada (CONTA) y avisa (sin bloquear) si dos archivos distintos comparten filas idénticas — pensado para acumular varios meses en una sola corrida.
- `js/ui/fileUpload.js` — `initContaMultiUpload()`: el paso de carga de CONTA pasa a aceptar selección/arrastre múltiple, con lista de archivos cargados y opción de quitar cualquiera antes de ejecutar. Es el único `additionalFile` con este comportamiento; el resto sigue siendo un archivo por slot.
- `tests/contaMerge.test.js` — cubre el merge de meses distintos (sin falsos positivos de duplicado por `ID_CONTA`), la detección de un archivo subido dos veces, y que las repeticiones dentro de un mismo archivo no se marcan como duplicado cruzado. Sumado a `test:unit` en `package.json`.
- Ver D-018 en `DECISIONS.md`.

### docs: agregar README.md — 2026-08-04

- `README.md` — guía práctica de uso del repo: cómo levantar la app localmente (static server, por qué no funciona con doble click), flujo de uso básico, tabla de controles disponibles hoy (`CONTROL_REGISTRY`), modo admin, privacidad, cómo correr los tests (`npm run test:unit` / `test:e2e`) y estructura real del repo. Referenciado desde `CLAUDE.md` §3, §9 y §10 pero no existía hasta ahora.

### chore: skill `nuevo-control` + allowlist de permisos versionados — 2026-08-04

- `.claude/skills/nuevo-control/SKILL.md` — guía operativa para agregar un control nuevo (o una variante "Generar Reporte" de uno existente): los 6 puntos de integración con referencias `archivo:línea` a `nr.js`, contratos de `run`/`summarize`/`renderResults`, patrones de UI obligatorios (hero de diferencias, ocultar filas/columnas sin valor real), mínimo de test exigido y errores frecuentes.
- `.claude/settings.json` — allowlist de comandos del proyecto (scripts de `package.json`, runner de tests, `python3 -m http.server`, lecturas de git), derivado de `package.json` y `.github/workflows/ci.yml`.
- `.gitignore` — `.claude/` pasa a `.claude/*` con excepciones para `skills/` y `settings.json`, para que ambos se compartan con el equipo. Ver D-017.

### feat: bootstrap del proyecto (bloque 1.1) — 2026-05-18

- `index.html` — shell de la app con header H&A (logo + wordmark + fallback CSS offline), banner de privacidad obligatorio, área de contenido principal y footer corporativo con las 3 sedes y datos de contacto.
- `css/tokens.css` — variables CSS de diseño: paleta H&A (`#00ACD4`, `#8C837B`), tipografía Source Sans Pro, escala de espaciado, bordes, sombras, z-index.
- `css/base.css` — reset, estilos generales, estructura del header y footer, clases utilitarias (text-muted, text-primary, container, page-content).
- `css/components.css` — sistema completo de componentes UI: botones (primary/secondary/ghost/danger), pills de agrupadores, badges, cards, tablas de datos con paginación, wizard de pasos, formularios, file upload, spinner, toast, modal, empty state, alert, welcome screen.
- `js/main.js` — bootstrap: inicialización de la app, verificación de CDNs (SheetJS + Dexie), setup del banner de privacidad, router básico, helper `showToast()` exportable, pantalla de bienvenida con estado del MVP.
- `DECISIONS.md` — creado. Log de decisiones técnicas (D-001 a D-003).

---

*Próximo: bloque 1.2 — DB layer con Dexie + schemas + helpers CRUD.*
