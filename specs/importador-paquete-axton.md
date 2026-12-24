# Importador del paquete de Axton

**Estado:** lector construido y probado el 2026-12-24 fuera de la app, con los reportes reales de POP de 10 y 11/2026. **Ninguna pantalla lo usa todavía.** Corre con `scripts/correr-paquete-local.mjs --sistema axton`. Falta: que Guille confirme las cuatro definiciones de §7, los reportes que nadie bajó (§6) y probarlo con Piano.

**Qué es:** el equipo baja a mano los reportes de Axton, los deja en una carpeta y la app corre con eso los mismos controles que hoy corren con el paquete de Meta4. No se automatiza la bajada (decisión de Guille, 24/12).

**Qué no es:** no hay controles nuevos ni una copia de los 21 para Axton. Los reportes se pasan a la forma de las tablas de Meta4 y los controles corren sin enterarse.

## 1. Qué archivos entran

Cada archivo se reconoce por sus encabezados, nunca por el nombre.

| Reporte de Axton | Se reconoce por | Para qué |
| --- | --- | --- |
| Totales de Concepto, Listado Tabular | Legajo, Grupo, Nro, Concepto | qué se liquidó, concepto por concepto |
| Tabulado (Resumen de Liquidación), con la columna F.R.P. | Legajo, Neto y columnas "1000 - …" | qué recibos se pagaron, cuándo, el neto, el CBU |
| Reporte de Legajos | Legajo y F. Ingreso, sin concepto | altas, bajas, modalidad, fin de prueba |
| Listado de Acreditación | Legajo, CBU, Fecha Acreditacion | contra qué se compara el neto |

Dos Totales o dos Tabulados del mismo mes son un error: no se suman ni se elige uno. Dos Reportes de Legajos sí se juntan, porque el de altas y bajas es el mismo reporte con otro diseño. Un archivo que no es ninguno de los cuatro sale como error con los encabezados que trae.

## 2. Cómo se arma el mes

- **El recibo es legajo más liquidación.** Los dos reportes escriben la liquidación distinto ("Liquidación: Mensual - Mensuales 11-2026 - (c)" y "Mensual Noviembre 2026 (Mensuales 11-2026) - (c)"); `leerLiquidacion` los lleva a la misma clave. En POP coinciden todos: 565 recibos en octubre y 583 en noviembre.
- **Sólo cuenta lo que está en el Tabulado.** El Totales trae también la liquidación de provisiones, que no se paga. Lo que no está en el Tabulado queda afuera con un aviso, y si tiene haberes el aviso dice REVISAR.
- **Cada recibo se prueba:** remunerativo más exento menos retenciones tiene que dar el Neto del Tabulado. El que no cierra se dice con su legajo. En POP cierran todos los de los dos meses.
- **Un Tabulado sin F.R.P. no entra**, porque sin fecha de pago no se arma el mes.

**Un mes con el Tabulado solo** sirve para el neto y los haberes, no para el detalle: el diseño del Tabulado puede dejar conceptos afuera. En el de POP faltan la suspensión (1694) y el recupero de sobregiro (600011). Los totales del recibo están bien igual. Se avisa mes por mes qué grupo quedó incompleto.

## 3. Equivalencias

Son semilla (D-035), en `EQUIVALENCIAS_AXTON`: salen de los nueve clientes mirados.

| Lo que buscan los controles | En Axton |
| --- | --- |
| Neto a cobrar | Neto del Tabulado |
| Jubilación, ley 19.032, obra social | 605110, 605120, 605130 |
| Ganancias | 609995 |
| SAC pagado e imponible | 2800, 2804, 2805 |
| Días de vacaciones pagos y descontados | la cantidad de 2250 y 2251 |
| Sobregiro y su recupero | 599997; 600001 y 600011 |
| Alícuota de cada contribución | la cantidad de 880011 a 880018 y 880022 |
| Suspensión con aporte de obra social | 503818 |

La suspensión por falta de trabajo (LCT art. 223 bis) no lleva jubilación y sí obra social. Axton no lo marca en ningún reporte, así que el código está en una lista (`EXENTOS_CON_OBRA_SOCIAL`). Si falta uno se nota: Aportes con tope marca la diferencia. Sin él marcaba a 171 legajos de POP; con él, a 5.

## 4. Lo que se deduce y se avisa

- **Forma de cobro:** el Tabulado no la trae. Se toma a todos como transferencia.
- **Cambio de CBU:** se compara con el recibo anterior. La fecha es la del primer pago con la cuenta nueva.
- **Neto en blanco en el Listado de Acreditación:** es como Axton escribe un recibo que da cero. Se saltea con aviso. Sólo en ese reporte; en cualquier otro Excel un importe en blanco sigue siendo un error.

## 5. Qué corrió con POP 11/2026

| Control | Resultado |
| --- | --- |
| Acreditación bancaria | verde: todas las pagas están en el listado. El listado sale de Axton, no del banco |
| Aportes con tope | 5 de 305. Con el tope del mes cargado a mano |
| Variación de netos | 69 de 303 (en 10/2026, 202 de 302): ver abajo |
| Vacaciones | verde, 9 legajos |
| Datos bancarios | verde; en 10/2026, un cambio de CBU |
| Dotación | 1 de 305 |
| Netos imposibles | 2 de 305 |
| Acumuladores negativos | verde, mirando sólo los totales del recibo |
| Contribuciones | dos cambios que alcanzan a todos: ART fijo y alícuota de ART. No recalcula contra un valor cargado |

Parámetros con vigencia también corre, pero sólo ve el tope que se cargó a mano: no prueba nada.

**Variación de netos marca de más cuando hay feriados o suspensiones.** El feriado y la suspensión reemplazan horas normales, y el control los saca como "no habituales" si no estuvieron en los tres meses anteriores. Lo que queda parece una baja. Contándolos como habituales, 10/2026 pasa de 202 a 91 y 11/2026 de 69 a 61. Es una simulación: el control no se tocó, porque es el mismo de los clientes de Meta4.

**Un diseño de tope que hay que confirmar.** Axton baja el tope de aportes en proporción a los días no trabajados. Lo hace en el mes de ingreso, y en 10/2026 también con un legajo que estuvo de licencia paga por enfermedad y accidente. El control espera el tope entero en los dos casos.

## 6. Qué no corrió y qué hace falta

| Control | Falta |
| --- | --- |
| Sobregiros | doce Totales de Concepto; el Tabulado no trae el recupero |
| Aportes sobre SAC | los días del semestre; en noviembre además no hay SAC |
| Vencimientos | la columna "F. vto. per. prueba" en el Reporte de Legajos |
| SIRADIG y Cargas de familia | la carga de Axton y el ZIP de ARCA |
| Novedades, Ausentismo y las dos de Planilla | Consulta de novedades y Reporte de Licencias: no hay ninguno bajado |
| Valores forzados | Reporte de Conceptos |
| Contabilidad desglosada | el asiento de POP no separa Debe y Haber |

El tope de aportes tampoco sale de un reporte: por ahora se carga con `--topes`.

## 7. Qué tiene que confirmar Guille

1. **A qué mes va un recibo pagado fuera de su período.** Hoy queda en el período, que es como filtra Axton. `--mes pago` lo lleva al mes de la fecha, como en Meta4. En POP cambia poco: en 11/2026 pasa de 69 a 70 en Variación de netos y suma dos en Dotación.
2. **Si el feriado y la suspensión son habituales** en Variación de netos, y si vale también para Meta4.
3. **Si el tope en proporción por licencia paga está bien.**
4. **Si 503818 es la suspensión con obra social** en todos los clientes de Axton o sólo en POP.

## 8. Dónde está

- `js/parsers/axtonPaqueteParser.js` reconoce y lee los archivos.
- `js/controls/axtonPaquete.js` arma las tablas.
- `tests/axtonPaquete.test.js` es el contrato, con datos inventados.
- Para correrlo: `node scripts/correr-paquete-local.mjs <carpeta> POP 2026-11 --sistema axton --topes <topes.json> --salida <fuera del repo>`.
