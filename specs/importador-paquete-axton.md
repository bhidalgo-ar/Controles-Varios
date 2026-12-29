# Importador del paquete de Axton

**Estado:** en la app desde el 2026-12-24, en la pantalla «Paquete de Axton» (D-178). Probado en el navegador con los reportes reales de POP 11/2026 y de Piano 09/2026. Falta: que lo use un analista, que Guille confirme las definiciones abiertas de §7 y los reportes que nadie bajó (§6).

**Qué es:** el equipo baja a mano los reportes de Axton, los deja en una carpeta y la app corre con eso los mismos controles que hoy corren con el paquete de Meta4. No se automatiza la bajada (decisión de Guille, 24/12).

**Qué no es:** una copia de los controles para Axton. El único propio es «Ganancias: lo liquidado contra lo tomado» (§6 bis). Los reportes se pasan a la forma de las tablas de Meta4 y los controles corren sin enterarse.

## 1. Qué archivos entran

Cada archivo se reconoce por sus encabezados, nunca por el nombre.

| Reporte de Axton | Se reconoce por | Para qué |
| --- | --- | --- |
| Totales de Concepto, Listado Tabular | Legajo, Grupo, Nro, Concepto | qué se liquidó, concepto por concepto |
| Tabulado (Resumen de Liquidación), mejor con la columna F.R.P. | Legajo, Neto y columnas "1000 - …" | qué recibos se pagaron, cuándo, el neto, el CBU |
| Reporte de Legajos | Legajo y F. Ingreso, sin concepto | altas, bajas, modalidad, fin de prueba |
| Listado de Acreditación, en cualquiera de sus diseños | Legajo, CBU y Fecha Acreditacion, Neto a Acreditar, o Apellido y Nombre con Neto | contra qué se compara el neto |
| Reporte de conceptos ganancias | Numero, Concepto y Tipo Ing/Ded, sin legajo | a qué renglón de Ganancias va cada concepto (uno por cliente) |
| Reporte de Acumuladores | Legajo, Nro, Acumulador, Operacion y Valor | qué tomó Ganancias en el mes |
| Control de Ganancias (4ta. categoría) | su título | lo mismo, si no está el de Acumuladores; y el impuesto recalculado y las variaciones (§6 ter), un archivo por mes |
| Consulta de novedades, Reporte de Conceptos y Asiento de Sueldos | §6 quater | qué se cargó, qué está fijo y qué se contabilizó |
| Consulta Formulario 572 | Legajo, Cuil, Año y los códigos de renglón («2B2», «2F19») | qué tiene cargado Axton del SIRADIG |
| ZIP del F.572 de ARCA | es un ZIP con los XML | qué declaró cada empleado |

Dos Totales o dos Tabulados del mismo mes son un error: no se suman ni se elige uno. Dos Reportes de Legajos sí se juntan, porque el de altas y bajas es el mismo reporte con otro diseño. Un archivo que no es ninguno de éstos sale como error con los encabezados que trae.

**De qué mes es cada uno.** El Tabulado lo dice en la liquidación y el Totales en el encabezado del importe. Un Totales que no lo dice (Piano) toma el mes del único Tabulado que da el mismo neto al centavo, con aviso; si no hay uno, es un error. El Listado de Acreditación toma el de la mayoría de sus renglones, y no se cruza si no es del mes controlado ni del siguiente.

## 2. Cómo se arma el mes

- **El recibo es legajo más liquidación.** Los dos reportes escriben la liquidación distinto ("Liquidación: Mensual - Mensuales 11-2026 - (c)" y "Mensual Noviembre 2026 (Mensuales 11-2026) - (c)"); `leerLiquidacion` los lleva a la misma clave. La letra del final es el estado y no entra: en Piano 09/2026 un legajo salía (c) en uno y (v) en el otro. En POP coinciden todos: 565 recibos en octubre y 583 en noviembre.
- **Sólo cuenta lo que está en el Tabulado.** El Totales trae también la liquidación de provisiones, que no se paga. Lo que no está en el Tabulado queda afuera con un aviso, y si tiene haberes el aviso dice REVISAR.
- **Cada recibo se prueba:** remunerativo más exento menos retenciones tiene que dar el Neto del Tabulado. El que no cierra se dice con su legajo. Se prueban también Bruto, Exento y Retenciones por separado. Un recibo pagado en otro mes queda en su período, que es como filtra Axton. En POP cierran todos los de los dos meses.
- **Un Tabulado sin la columna F.R.P.** entra con todos sus recibos pagados el último día del mes, con aviso. Se probó sacándosela a los de POP 11/2026: los nueve controles marcan los mismos legajos. Si la columna está y le falta a un recibo, ése queda afuera. Uno sin Bruto, Exento, Retenciones o Neto no entra: sin esos totales no se puede probar el recibo.

**Un mes con el Tabulado solo** sirve para el neto y los haberes, no para el detalle: el diseño del Tabulado puede dejar conceptos afuera. En el de POP faltan la suspensión (1694) y el recupero de sobregiro (600011). Los totales del recibo cierran igual en los diez meses. Se avisa mes por mes qué grupo quedó incompleto.

Lo que falta **no se deduce**. Se probó tomarlo como el único concepto conocido de ese grupo que no está en el diseño, y en 08/2026 le asignaba a vacaciones no gozadas algo que cobraron 207 recibos. Por eso Sobregiros no corre si un mes vino sólo con el Tabulado, y Variación de netos avisa qué conceptos quedaron sin historia.

## 3. Equivalencias

Son semilla (D-035), en `EQUIVALENCIAS_AXTON`: salen de los nueve clientes mirados.

| Lo que buscan los controles | En Axton |
| --- | --- |
| Neto a cobrar | Neto del Tabulado |
| Jubilación, ley 19.032, obra social | 605110, 605120, 605130 |
| Ganancias | 609995 y 609996, la retención cargada a mano (D-227) |
| SAC pagado e imponible | 2800, 2804, 2805, 2807, 2808, 2809, 2810 |
| Anticipos (Variación de netos) | pagados 507700, 507701, 507704, 507705, 507708 y 507709; descontados 605704, 605705, 605708 y 605709; el resto, por nombre (D-197) |
| Días de vacaciones pagos y descontados | la cantidad de 2250 y 2251 |
| Sobregiro y su recupero | 599997; 600001 y 600011 |
| Alícuota de cada contribución | la cantidad de 880011 a 880015 y 880022. No se suma: con dos recibos el mismo día va una vez |
| Suspensión con aporte de obra social | 503818, sólo en POP (D-181) |

La suspensión por falta de trabajo (LCT art. 223 bis) no lleva jubilación y sí obra social. Axton no lo marca en ningún reporte, así que el código está en una lista por cliente (`EXENTOS_CON_OBRA_SOCIAL`). Si falta uno se nota: Aportes con tope marca la diferencia. Sin él marcaba a 171 legajos de POP; con él, a 5.

## 4. Lo que se deduce y se avisa

- **Forma de cobro:** el Tabulado no la trae. Se toma a todos como transferencia. Si el Tabulado tampoco trae el CBU, la cuenta, el banco y la forma de cobro salen del Listado de Acreditación (D-224).
- **SAC:** un concepto que por el nombre es SAC y no está en la lista de equivalencias entra al tope del mes, con un aviso. En POP pasa con 1520 y 2495.
- **Cambio de CBU:** se compara con el recibo anterior. La fecha es la del primer pago con la cuenta nueva. Cuando la cuenta sale del Listado de Acreditación, se compara con el listado del último mes en que cobró; sin un listado anterior, avisa que no ve los cambios (D-224).
- **Sin el Reporte de Legajos,** Aportes con tope toma el semestre entero para el tope del SAC de todos, con aviso (D-224).
- **Neto en blanco en el Listado de Acreditación:** es como Axton escribe un recibo que da cero. Se saltea con aviso. Sólo en ese reporte; en cualquier otro Excel un importe en blanco sigue siendo un error.
- **Paga en dos cuentas:** el Tabulado trae una sola por recibo. La otra queda como aviso con su legajo y el control no sale en verde; si es el neto entero de uno o más recibos del día, se marca (D-197).
- **Tabulado sin la fila «Cant» / «Imp»:** se lee si los conceptos de cada recibo suman sus totales y tienen tamaño de importe; dice qué filas no cierran y qué columnas quedaron sin concepto (D-197).
- **Lo que le falta a casi todos es del reporte:** sin seguro de vida, o sin banco ni CBU, en el 80 % o más de los liquidados sale un aviso y no una alerta por legajo (D-201).
- **Listado de acreditación en grilla:** con los encabezados pegados (ApellidoYNombre, NetoAcreditar, CBanCBU, PrdNombre) se lee igual que el otro. El mes sale de PrdNombre; si el equipo sacó esa columna, el control avisa que no puede comprobarlo.
- **Tabulado de sólo importes sin el concepto «Redondeo»:** al Exento le puede faltar menos de un peso (D-203). Para entrar al paquete tiene que traer además la columna de la liquidación, que dice el mes.

## 5. Qué corrió con POP 11/2026

| Control | Resultado |
| --- | --- |
| Acreditación bancaria | verde: todas las pagas están en el listado, con el mismo CBU. Prueba lo que se mandó a pagar, no que se haya pagado: el listado sale de Axton y ningún renglón figura como procesado |
| Aportes con tope | 5 de 305 (en 10/2026, 4 de 304), después de sacar a los pasantes que dice el Reporte de Legajos. Con el tope del mes cargado a mano |
| Variación de netos | 26 de 303 (en 10/2026, 90 de 302): ver abajo |
| Vacaciones | verde, 9 legajos |
| Datos bancarios | verde; en 10/2026, un cambio de CBU |
| Dotación | 1 de 305 |
| Netos imposibles | 2 de 305 |
| Acumuladores negativos | verde, mirando sólo los totales del recibo |
| Datos bancarios, CBU o CUIL repetido (24/12) | ninguno en 201 legajos, en las dos quincenas |
| Contribuciones | dos cambios que alcanzan a todos: ART fijo y alícuota de ART. No recalcula contra un valor cargado |

Parámetros con vigencia no se ofrece: lo único que vería es el tope que se cargó a mano.

**El feriado y la suspensión en Variación de netos.** Reemplazan horas normales, y el control los sacaba como "no habituales" si faltaron en uno de los tres meses anteriores. En septiembre no hubo feriado, así que octubre, noviembre y diciembre lo toman como no habitual. Desde D-173 se mira de las dos formas, y sólo se marca lo que varía en ambas: 10/2026 pasó de 202 a 90 y 11/2026 de 69 a 26, sin marcas nuevas. Vale también para Meta4.

Otra parte es falta de datos: la suspensión (1694) no está en el Tabulado, así que ningún mes anterior la muestra. Se arregla con el Totales de Concepto de los tres meses anteriores, no con un cambio en el control.

**El tope que baja Axton.** En POP, Axton baja el tope de aportes en proporción a los días en el mes de ingreso o de egreso, en la ausencia injustificada (1915) y en la licencia por accidente (1500 y 1510). No lo baja por enfermedad, paternidad, fallecimiento, vacaciones ni suspensión. Lo de accidente se vio en un solo legajo. El control espera el tope entero en todos los casos.

## 6. Qué no corrió y qué hace falta

| Control | Falta |
| --- | --- |
| Sobregiros | el Totales de Concepto de los doce meses; el Tabulado no trae el recupero |
| Aportes sobre SAC | los días del semestre; en noviembre además no hay SAC |
| Vencimientos | la columna "F. vto. per. prueba" en el Reporte de Legajos |
| Cargas de familia | los familiares de cada empleado: ningún reporte leído los trae. El importe sí se comprueba en «Ganancias: el impuesto recalculado» |
| Ausentismo y Ausencias de la planilla | Reporte de Licencias: no hay ninguno para mirar |
| Novedades de la planilla | la planilla de cada cliente con los números de concepto de Axton |
| Vacaciones | las cantidades en el Tabulado, con la fila «Cant» / «Imp». Y que el 2250 sea los días pagos: en Geopagos es un plus, y ahí no corre |
| Concepto que falta | el Totales de Concepto del mes y de los tres anteriores; con eso corre |
| SAC liquidado contra recalculado | la base del SAC de cada mes: ningún reporte leído la trae |
| Aumento sin retroactivo | el valor anterior y desde cuándo cambió: el Reporte de Conceptos no los trae |

El tope de aportes tampoco sale de un reporte: se escribe en la pantalla, uno por mes (en el script, con `--topes`).

Con Piano 09/2026 (22 recibos, los 22 cierran) corren Netos imposibles, Acumuladores negativos, Contribuciones y Acreditación bancaria. Esta última marca 19 de 22: el listado que hay bajado es de una vuelta del paralelo distinta a la del Tabulado, no es una falla del control.

### La pantalla

Es la misma del Paquete Meta4 (`meta4PaqueteView.js` con `sistema: 'axton'`), en `#/paquete-axton/:clientId`. Se entra por el menú ⋯ del cliente; en uno de Meta4 que está migrando, por el enlace de arriba en «Paquete Meta4».

- Los archivos se suman de a tandas y se pueden quitar de a uno. «Ver qué se leyó» muestra mes por mes el archivo, los recibos y el neto, para cotejar contra Axton.
- El período arranca en el último mes con Tabulado y sigue a los archivos que se suman, hasta que el analista elige otro.
- Los reportes de POP y de Piano no dicen de qué empresa son, así que la app no puede frenar un cliente equivocado como hace con Meta4: lo dice y hay que mirarlo.
- Lo que falta se dice con el nombre del reporte de Axton y el mes («falta el Tabulado de 08/2026»). Los textos del resultado también nombran a Axton: `resultadoEnAxton` los traduce, sin tocar números ni códigos sueltos.
- De los parámetros del cliente valen sólo los que significan lo mismo en los dos sistemas (`PARAMETROS_EN_AXTON`). Los demás nombran conceptos o empresas de Meta4.
- La corrida queda como de «Axton»: en un cliente que liquida el mismo mes en los dos sistemas no reemplaza a la de Meta4, siempre que ésa haya guardado de qué empresa era.

## 6 bis. Ganancias: lo liquidado contra lo tomado

Control `m4p_ganancias` (D-186). También corre con el paquete de Meta4, con otra cuenta: `importador-paquete-meta4.md` §16. Es la parte «Acumulados» del Control IG de Guille. Impuesto, Variaciones y SIRADIG están en §6 ter.

**Qué compara.** Por legajo y renglón, lo que suman los conceptos liquidados del mes contra lo que Ganancias tomó. Lo liquidado sale del Totales de Concepto con el Tabulado del mes. Lo tomado, del Reporte de Acumuladores (las filas sin «SUMA» son las del mes) o, si no vino, de la columna «Actual» del Control de Ganancias.

**A qué renglón va cada concepto** lo dice el Reporte de conceptos ganancias:

| En el reporte | Va a |
| --- | --- |
| «Ac1100 o Ac1101» | remunerativo a 1100, exento a 1101 |
| «Ac1108 o AC1109» | SAC, las dos cuotas juntas |
| otro Ac | ese |
| Ganancias «Si» sin tipo | por el grupo: 1100, 1101 o, si es retención, 1121 |
| «Excluye SAC T.» en «Si» | además, a 1137 |

**Qué marca.** El legajo con un renglón distinto, con el concepto que explica la diferencia si es uno solo. No marca la obra social que pasó a medicina prepaga (1123) por el mismo importe.

**Qué avisa en amarillo, sin contarlo como legajo:**

- el concepto que no está en el reporte, la retención de ley en otro renglón, el SAC que no va a SAC, el remunerativo que no entra;
- lo que Ganancias tomó en un renglón al que no va ningún concepto;
- los recibos donde el Totales no suma lo que dice el Tabulado. Si son la mitad o más, el control no corre;
- que no se haya podido probar el mes. El Reporte de Acumuladores no lo dice: se mira en cuántos legajos coincide la jubilación. Menos de la mitad no corre; menos del 90 %, o menos de tres legajos, avisa.

**Qué frena el archivo:** un importe ilegible o vacío, un Control de Ganancias con dos meses, y un concepto repetido con marcas distintas.

**Con archivos reales de 11/2026.** De los tres había un solo Reporte de conceptos, el de SIASA de marzo: los marcados no son todavía errores de liquidación.

| Cliente | Legajos | Marcados | Por qué |
| --- | --- | --- | --- |
| POP | 305 | 55 | 33 por la suspensión (1694), que no está en ese reporte; 20 por la 1005; 2 para mirar. Jubilación igual en 285 de 285 |
| SIASA | 93 | 70 | 64 por el 600050 y 6 por el 520399, cambiados después de marzo |
| Piano, con el Control de Ganancias | 22 | 18 | la retención del Totales no es la del formulario; 5 además por el 2498. El Tabulado se armó desde el Totales |

**Sin verificar:** los conceptos con «Prorratea» en «Si» (Axton podría tomar sólo una parte en el mes) y un Control de Ganancias de un cliente con quincenas.

**Falta bajar:** el Reporte de conceptos ganancias de POP y de Piano (Conceptos, Reporte general, tipo «Datos ganancias») y el Tabulado de Piano 11/2026.

## 6 ter. Ganancias: impuesto recalculado, meses anteriores y SIRADIG

Las otras tres partes del Control IG (D-188). Los dos primeros controles leen la tabla `ganancias_tig` (una fila por legajo y pago, con los nombres de columna de Meta4) y no saben de qué sistema viene: la pantalla y los textos son los mismos en Meta4 y en Axton. La llenan `axtonGananciasTig.js` y, con Meta4, `meta4GananciasFilas.js` (`importador-paquete-meta4.md` §17).

**Ganancias: el impuesto recalculado (`m4p_ganancias_impuesto`).** Pide el Control de Ganancias del mes; con el ZIP del F.572 compara además lo declarado. Rehace la cuenta dos veces, con las deducciones que tomó el sistema y con las del F.572, con las tablas 2026 de ARCA (Ley 27.743; topes y retención, RG 4003: los valida un profesional). Marca en qué paso se separa: ganancia sujeta, impuesto determinado, retención del mes o tope del 35 %.

- Con Ganancias forzada (609996 en el recibo), lo retenido es lo del recibo y no lo que calculó el formulario: cuenta para los meses siguientes y se compara contra la cuenta de Axton (D-227).
- Sin el F.572 no cierra en verde: las deducciones salen del mismo sistema que se controla.
- Lo que no se puede comprobar queda «sin comparar» con el motivo, y no se cuenta como diferencia: falta un renglón, no se hizo la cuenta, dos legajos con un CUIL, pagos a cuenta, ajustes.
- Sale como aviso para mirar: la final o el pago posterior a la baja con las tablas del mes, la deducción que cambia sin mover el impuesto, y lo retenido de otro empleo que nadie declaró.
- **Dos Control de Ganancias del mismo legajo en el mes** valen los dos sólo si uno arranca donde terminó el otro. Si no, ese mes queda sin comparar.
- **Lo que el sistema cuenta como ya retenido** se mira contra el formulario del mes anterior: lo que tenía retenido más lo que retuvo. Si cuenta menos, es una diferencia, porque lo vuelve a retener; si cuenta más, un aviso. Sin el mes anterior no se puede mirar, se dice y no cierra en verde.
- **Cliente a mes vencido:** si la mayoría de los formularios usa la tabla del mes siguiente, se controlan con ésa y se avisa.

**Ganancias: contra los meses anteriores (`m4p_ganancias_variaciones`).** Pide el Control de Ganancias de al menos un mes anterior del mismo año. Marca lo que cambia más que el umbral contra el último mes o contra el promedio, y sugiere la causa. Que algo se marque no quiere decir que esté mal: avisa en amarillo y no frena el cierre (D-209). De lo acumulado compara lo que creció en el mes, así que hacen falta dos meses anteriores. En amarillo dice a quién o qué no comparó: aguinaldo, SAC presunto recalculado, deducciones anuales, dos legajos.

**SIRADIG (`m4p_siradig`).** El mismo control de Meta4, con la Consulta Formulario 572 en lugar de sus tablas. No dice si se importó antes o después de cada presentación, ni cuántos familiares hay cargados, porque Axton no lo trae. Lo que no tiene rubro equivalente se muestra sin comparar.

**Con archivos reales, 2026:**

| Archivos | Impuesto (sin F.572) | Contra los meses anteriores |
| --- | --- | --- |
| Piano 09, 10 y 11 | 17, 22 y 22 legajos, 0 diferencias | noviembre: 14 de 22 |
| Florida 10 y 11 (mensual y quincenas) | 27 y 115 legajos, 0 diferencias | noviembre: 22 de los 27 que se pueden comparar |

Esos ceros son con cada mes solo. Con los meses juntos, noviembre no cuenta todo lo retenido hasta octubre en 16 de los 22 legajos de Piano y en 1 de los 27 de Florida que están en los dos meses. Falta saber si los archivos de octubre se bajaron antes del último recálculo.

**Con F.572 reales (26/12/2026), Florida mensual 10 y 11.** La Consulta Formulario 572, el Control de Ganancias y los XML de ARCA del mismo mes, 15 empleados. SIRADIG: las 100 y 105 deducciones declaradas son iguales al centavo en ARCA y en Axton. Impuesto recalculado: 4 y 6 legajos comparados contra su F.572, sin diferencias. Con el ZIP de octubre y la consulta de noviembre, SIRADIG señala a los 4 que presentaron de nuevo y el impuesto deja sin comparar a los 2 que tienen cuenta.

**Contra qué F.572 se compara (D-213).** Si el sistema tiene importado uno más nuevo que el del ZIP y anterior al pago, el impuesto no se compara con el ZIP y pide bajarlo de nuevo.

**Sin verificar:** dos liquidaciones reales del mismo legajo en un mes, una final, diciembre, junio y julio, otro empleo declarado, un cliente a mes vencido, «Prorratea» (1103 y 1104) y las deducciones declaradas para meses futuros en una final con tablas anuales.

**Dónde están:** la Consulta Formulario 572 la guarda el equipo como `form572.*.xlsx` en la carpeta Ganancias de cada cliente de Axton.

## 6 quater. Lo cargado y lo contabilizado (D-225)

Lectores en `js/parsers/axtonCargadoParser.js` y controles en `js/controls/axtonCargado.js`. Los tres comparan contra lo liquidado del mes, recibo por recibo: el Totales de Concepto o, si no vino, el Tabulado.

| Control | Reporte | Cómo se reconoce | De qué mes es |
| --- | --- | --- | --- |
| Novedades cargadas contra liquidadas | Consulta de novedades | Legajo, Cod, Cantidad, Importe, Proc. y Tipo Liquidación | la liquidación donde entró («Mensual 202611»); si no la dice, la fecha de devengado |
| Valores forzados y permanentes | Reporte de Conceptos | Numero, Entidad, ConNro y Tabla | no lo dice: es lo que está fijo el día que se baja |
| Contabilidad desglosada | Asiento de Sueldos con el legajo, el número de concepto y el grupo | Cuenta, Nro, Grupo e Importe con signo | el renglón «Periodo» de arriba |

- **Novedades:** se suman los renglones repetidos del mismo legajo y concepto. Las de otro mes y las que están en cero no entran, y se dice.
- **Conceptos fijos:** sólo los del legajo (Tabla = Legajo) vigentes en el mes. Los de una categoría o un convenio no se miran.
- **Asiento:** positivo es debe y negativo es haber. Tiene que balancear con un peso de tolerancia, y lo que queda a pagar a cada legajo tiene que ser su neto con un centavo. Un asiento con sólo la parte patronal son provisiones: no se compara.
- **Dos archivos del mismo mes** se suman si no repiten renglones. Si repiten, no se usa ninguno.

Corridos el 28/12/2026 con archivos reales:

| Archivo | Resultado |
| --- | --- |
| Novedades de SIASA 09/2024 | 151 novedades: 3 sin liquidar, las mismas que Axton tiene como no procesadas |
| Novedades de CASA 02/2025 | 20 novedades, todas liquidadas |
| Conceptos fijos de CASA, contra 02/2025 | 29 en 27 legajos, 2 para revisar. El reporte era de dos meses antes |
| Asiento de POP 11/2026 | 14.162 renglones: balancea, y los 305 netos coinciden |

## 7. Qué tiene que confirmar Guille

1. **[Contestado el 24/12/2026]** Un recibo pagado fuera de su período queda en su período, que es como filtra Axton (D-183); Meta4 lo lleva al mes de la fecha. Se probó de las dos formas con POP 11/2026. Por fecha sumaba uno en Variación de netos (medido antes de D-173), suma dos en Dotación y Acreditación bancaria marca 12 legajos que por período cierran.
2. **[Contestado el 24/12/2026]** El feriado y la suspensión son habituales en Variación de netos, también en Meta4 (D-173).
3. **Si Axton tiene que bajar el tope por accidente.** Es un criterio previsional (Ley 24.241, art. 9): lo valida un profesional.
4. **[Contestado el 24/12/2026]** El 503818 lleva obra social sólo en POP (D-181).
5. **Qué quiere decir "Procesado en Movimiento" en cero** en el Listado de Acreditación: en POP están todos así.
6. **Seguros y honorarios médicos tomados durante el año.** Por la RG 4003 van en la liquidación anual o final. Si el sistema los toma antes, hoy sale un aviso y no una diferencia; el Control IG los marcaba.

## 8. Dónde está

- `js/parsers/axtonPaqueteParser.js` reconoce y lee los archivos.
- `js/parsers/axtonGananciasParser.js` lee los tres reportes de Ganancias y `js/controls/axtonGanancias.js` los controla; contrato en `tests/axtonGanancias.test.js`.
- `js/controls/gananciasImpuesto.js`, `gananciasVariaciones.js` y `gananciasTablas.js` (tablas de ARCA) son comunes a los dos sistemas; `js/controls/axtonGananciasTig.js` y `js/parsers/axtonFormulario572.js`, la lectura de Axton. Contrato en `tests/gananciasRecalculo.test.js`.
- `js/controls/axtonPaquete.js` arma las tablas, dice qué puede correr y traduce los textos.
- `js/ui/meta4PaqueteView.js` es la pantalla.
- `tests/axtonPaquete.test.js` es el contrato, con datos inventados; `tests/e2e/paqueteAxton.spec.js`, el de la pantalla.
- Para correrlo: `node scripts/correr-paquete-local.mjs <carpeta> POP 2026-11 --sistema axton --topes <topes.json> --salida <fuera del repo>`.
