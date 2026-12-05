**Estado:** propuesta, sin código. Anexo de `specs/importador-paquete-meta4.md` (la spec principal, que cubre los controles 01 a 07). Escrito el 2026-12-04 leyendo el script general, el extractor ampliado y los resultados agregados de la noche del 03/12; no se corrió nada contra un paquete real. Las seis preguntas de §5 tienen respuesta de Guille del mismo día.

# Importador del paquete Meta4 — anexo: controles 08 a 22

Este anexo hace para los controles 08 a 22 lo mismo que la spec principal hizo para los siete primeros: qué
mira cada uno, qué lee, qué le falta al paquete, cómo le fue en la noche de pruebas, qué pieza de la app
reusa y en qué fase entra. No repite lo que ya dice la spec principal (pantalla, reconocimiento por nombre y
forma, privacidad, verificación de a un caso): todo eso vale igual acá.

## 0. De dónde sale cada cosa y cómo leer este anexo

- **Qué lee cada control de script** (08, 13, 14, 16, 17, 18, 19) sale de leer las funciones `c08_…` a
  `c19_…` de `correr_controles.py` y los métodos de la clase `Datos` que usan.
- **Los de entregables** (09, 10, 11, 12, 15, 20, 21, 22) no tienen función en el script: la noche los
  corrieron agentes leyendo archivos de SharePoint. Lo que dice este anexo sobre ellos sale de las fichas
  de ADP (`controles-adp/fichas-controles-adp.md`), del `catalogo` y los `por_que` del visor y de las notas
  de TIM. Su lógica no está escrita en ningún lado como código: hay que escribirla.
- **"Le falta al paquete"** se compara contra el extractor **ampliado**
  (`extracciones-controles/extraer_paquete.py`, versión del 04/12): 27 tablas más `rl_columnas.csv`, la
  sociedad en cada fila del acumulado largo, y `--meses N` (de 2 a 24, por defecto 2). Cuando un control
  necesita más de 2 meses de acumulado se dice explícitamente. Hoy el extractor todavía **no** trae
  `formulas_vigentes` ni `empresas_de_la_base`.
- **"Cómo le fue en la noche"** sale del visor del 04/12 (13 corridas: una por cliente y empresa). Se
  cuenta así: **evaluables** son las corridas en que el control corrió y alguien clasificó el resultado
  (`funciono`, `ruido` o `fallo`). Quedan fuera las corridas *sin clasificar* (tres corridas de un mismo
  cliente multiempresa que no pasaron por el paso de revisión), *sin script*, *no aplica* (el cliente no
  tiene el dato) y *no corrió* (faltó el archivo). Se dan aparte cuando importan.
- **Fases.** La spec principal ordena la construcción en §8 y deja como paso 6 "08 a 22, fuera de este
  alcance". Este anexo abre ese paso 6 en cuatro, con la misma lógica: primero lo que el paquete ya cubre y
  funcionó limpio; al final lo que falló o depende de criterio.

| Fase | Qué entra | Por qué en ese orden |
|---|---|---|
| **6A** | 08 (capa seguro de vida), 16, 17, 18 | Solo leen el paquete de hoy, con 2 meses alcanza, y funcionaron limpio o casi |
| **6B** | 15, 20, 22 | Funcionaron en todas las corridas evaluables, pero además del paquete piden un archivo del período que la app todavía no sabe leer |
| **6C** | 09, 13, 14, 19 | Dieron ruido o falla por defectos conocidos, con el cambio ya identificado, o les falta una tabla al paquete |
| **6D** | 10, 11, 12, 21 y 08 (capa recálculo) | Lógica sin escribir, formato de archivo libre por cliente o una decisión de criterio pendiente |

---

## 1. Controles de script

### 08 · Contribuciones patronales

> **Estado (2026-12-05): hecho** como `m4p_contribuciones` (spec principal §15). Es lo que pidió Guille en la respuesta 1 de §5: recalcula ART fija y variable, seguro de vida obligatorio y aportes sindicales contra lo cargado en Meta4, y avisa lo que cambió respecto del mes anterior. La versión del script que se portó (entregables-8) ya no se limita al 7015, como dice la ficha de abajo. Queda en 08b, sin fecha, el resto de las contribuciones. Comparado con el script con datos reales (13 clientes/empresas de noviembre y 6 corridas de octubre): mismos legajos e importes; **la parte sindical contra `val_convenio` / `val_sindicato` reales no se verificó**. Tablas nuevas en el lector: `val_convenio`, `hist_convenios`, `val_sindicato`, `hist_sindicato`.

**Qué mira y cómo decide.** La ficha de ADP recalcula cada contribución patronal por empleado (jubilación,
INSSJP, FNE, obra social, ART fija y variable, seguro de vida, etc.) y la compara con la liquidada. **El
script no hace eso**: solo verifica que cada legajo liquidado en el mes tenga el seguro de vida obligatorio
(concepto 7015) distinto de cero. El recálculo completo de Piano se dejó afuera a propósito porque sus
reglas (reparto del 18 %, detracción, ART fija, valor del seguro) son de ese cliente.

Por eso este anexo lo parte en dos capas:

- **08a · Seguro de vida obligatorio** (lo que hace el script).
- **08b · Recálculo de contribuciones** (lo que pide la ficha; lo hicieron agentes en algunas corridas).

**Qué lee (08a).** `acumulado_largo` del mes controlado (helpers `liquidados`, `suma`), `conceptos` (para
saber en qué columna graba el 7015) y `rl_columnas`. Ancla `seg_vida` = 7015, y el control exige que el
nombre del concepto diga "vida": si el número existe pero es otra cosa, sale *no aplica*. Una sola vuelta
de meses: el mes.

**Qué lee (08b).** Remuneración por legajo, situación de revista y modalidad (`hist_tp_empl`,
`situa_revis`, `mod_contrat`), alícuotas por tipo de empleador y por legajo, ART (fija por empresa y
porcentaje), valor del seguro, y las contribuciones liquidadas del acumulado. Las notas de TIM dicen que
hubo que leer "porcentajes por legajo", la ART sobre todos los no remunerativos y que los retroactivos no
llevan contribución propia.

**Qué le falta al paquete.** 08a: nada. 08b: [FALTA: en qué tabla de Meta4 están las alícuotas de
contribuciones por legajo o por tipo de empleador, y la ART fija y variable; el LEEME de los SQL lo deja
como tabla sin identificar]. `val_empresa` y `val_sociedad` pueden tener parte (ART fija de empresa), pero
no está confirmado qué concepto es cuál.

**La noche.** Funcionó en 8 de 8 evaluables, sin ruido ni fallas; *no aplica* en 2 (un cliente no liquida
seguro de vida obligatorio; en otro el 7015 es un plan de salud y el control, bien, no lo tomó); 3 sin
clasificar. Ojo con leer ese 8 de 8: en 5 corridas lo único que se verificó fue el seguro de vida, y los
propios revisores escribieron que un error en las contribuciones no lo detectaría. En las otras 3 un agente
recalculó las contribuciones aparte y cerraron.

**Qué reusa.** 08a es nuevo y trivial. Para 08b, el patrón más cercano es `control_netos` (SPORTLINE), que
recalcula retenciones con alícuotas editables en un panel del Paso 2: el mismo panel serviría para que el
analista vea y corrija las alícuotas que la app tomó de la base.

**Fase.** 08a en **6A**, pendiente: con la respuesta 1 de §5 pasa a recalcular ART, seguro de vida y sindicatos, y
necesita los parámetros por cliente. 08b en **6D** (falta la tabla y hay una pregunta de alcance, §5).

### 13 · SIRADIG: deducciones declaradas contra computadas

> **Estado (2026-12-05): reemplazado.** Por decisión de Guille el 13 sigue el criterio del Control IG: compara el ZIP del F.572 de ARCA contra lo importado en Meta4, no contra las columnas `JUR_*`. Lo que sigue es la propuesta original; lo vigente está en la spec principal §13.2.

**Qué mira y cómo decide.** Toma la última presentación de SIRADIG del año de cada legajo y compara cada
importe declarado con las columnas de deducciones del acumulado (las que empiezan con `JUR_`) del mes. Marca
lo declarado que no aparece cargado y lo cargado que no figura en la presentación. Si la presentación se
procesó después de la fecha de pago, no compara y avisa. Los topes no se recalculan.

**Qué lee.** `siradig_deducciones` (la fila con `FEC_PROCESO` más nueva por legajo; ignora `CUIL`, `ANIO`,
fechas, `SECUENCIA` y las columnas `CANT_*`), `acumulado_largo` del mes con imputación del mes (si no hay,
todas las del mes) y solo columnas `JUR_*`, `rl_columnas` (si la base no tiene ninguna `JUR_*`, no corre) y
la última fecha de pago del legajo en el mes. Una vuelta de meses: el mes.

**Qué le falta al paquete.** Para la versión del script, nada (el paquete trae `siradig_deducciones` de año
mayor o igual al controlado; el script pide el año exacto, así que la app tiene que filtrar por año). Para
la versión corregida, el período fiscal de Ganancias de cada paga: las notas de TIM dicen que se lee de la
base ("fecha SICORE") y no del mes de pago. [FALTA: tabla y columna de Meta4 donde está esa fecha por
paga.]

**La noche.** Funcionó en 5 de 9 evaluables; ruido en 3, falló en 1; 1 *no aplica*, 3 sin clasificar.
Motivo dominante: compara contra las columnas equivocadas o en otra unidad — servicio doméstico y
honorarios médicos viven en otras columnas; honorarios médicos se declaran al 40 % deducible y se cargan
por el total facturado; el SIRADIG repite el mismo importe en tres campos de seguros. En una corrida además
sumaba los dos pagos del mes cuando esas columnas ya vienen **acumuladas** al día.

**Ojo con la consolidación.** La regla del repo es sumar por legajo todas las liquidaciones del mes. Para
las columnas `JUR_*` eso es justamente el error que encontró la noche: si la columna es un acumulado anual,
sumar dos pagos la cuenta dos veces. Para este control la unidad sigue siendo el legajo, pero el valor del
mes es **el de la última paga**, no la suma. Esto tiene que quedar escrito como test.

**Qué reusa.** Nada de lógica. La pantalla de resultados puede seguir el patrón visual del motor SIRADIG
que ya usa `acumuladores_ganancias` (`specs/referencia-patron-siradig.md`): una fila por legajo, una columna
por tipo de deducción, declarado / computado / diferencia.

**Fase.** **6C**: los cambios están identificados (contar una vez el importe repetido de seguros, comparar
honorarios contra el 40 %, buscar doméstico y honorarios en sus columnas, no sumar pagas de columnas
acumuladas), pero falta la fecha del período fiscal y la pregunta de §5.

### 14 · Cargas de familia

> **Estado (2026-12-05): reemplazado.** El 14 sigue el criterio del Control IG: familiar por familiar contra el F.572 de ARCA y el importe con la tabla acumulada de ARCA, sin zona patagónica (no existe desde 2024). Lo vigente está en la spec principal §13.3.

**Qué mira y cómo decide.** Para cada familiar declarado en la última presentación de SIRADIG calcula la
deducción esperada: valor mensual vigente de la carga × meses declarados hasta el mes de pago × porcentaje.
La compara con la deducción por cónyuge e hijos computada en el mes. Marca también deducción computada sin
familiares declarados. Solo sabe calcular cónyuge (`C`) e hijo (`H`); cualquier otro parentesco lo marca
como "sin regla".

**Qué lee.** `siradig_familiares` (`ID_EMPLEADO`, `FEC_PROCESO`, `PARENTESCO`, `PORCENTAJE`, `MES_DESDE`,
`MES_HASTA`), `acumulado_largo` del mes con imputación del mes y la **sociedad** de cada legajo, anclas
`ded_cony` = 5055/5054 y `ded_hijos` = 5057/5056, y de `val_sociedad` los parámetros `valor_conyuge` (655,
nombre con "conyuge") y `valor_hijo` (657, nombre con "hijo") vigentes en cada mes, por sociedad. Una vuelta
de meses: el mes (los meses anteriores salen de los parámetros, no del acumulado).

**Qué le falta al paquete.** Para la versión del script, nada: la sociedad en el acumulado, que era lo que
faltaba, ya la trae el extractor ampliado. Para la versión corregida: el mismo período fiscal de Ganancias
del control 13 [FALTA: tabla y columna]; y el factor 1,22 de zona patagónica, que la ficha propone tomar de
un atributo de zona del legajo [FALTA: en qué tabla de Meta4 está]. [FALTA: confirmar si las columnas de
deducción por cónyuge e hijos son acumuladas al día como las `JUR_*`; si lo son, vale lo mismo que en 13:
tomar la última paga, no sumar.]

**La noche.** Funcionó en 4 de 8 evaluables; ruido en 3, falló en 1; 1 *no aplica*, 4 sin clasificar.
Motivo dominante: cuenta los meses de la deducción por mes de liquidación, y Meta4 calcula Ganancias con el
período fiscal de la fecha de pago real (los que cobran el 1° del mes siguiente quedan con un mes más). Con
el período fiscal de la base cerraron al centavo. Además: en la liquidación final Ganancias se calcula por el
año entero, y el control esperaba lo acumulado al mes; y no sabe calcular el hijo con discapacidad.

**Qué reusa.** Nada de lógica; misma pantalla que 13.

**Fase.** **6C**, junto con 13: comparten el período fiscal y la pregunta de §5.

### 16 · Vencimientos de contratos y de período de prueba

**Qué mira y cómo decide.** Para cada legajo liquidado mira su último contrato: si tiene fecha de fin de
contrato o de fin de período de prueba anterior o igual al cierre del mes, alerta. Si no tiene fecha de fin
de prueba cargada, la calcula como alta vigente + 6 meses y alerta si cae este mes o el próximo.

**Qué lee.** `hist_contratos` (`FEC_INI_CONTRATO` para elegir el último, `FEC_FIN_CONTRATO`,
`FEC_FIN_PER_PRUEBA`), `fases_alta` (alta vigente) y `acumulado_largo` del mes solo para saber quién se
liquidó. Constante `MESES_PRUEBA` = 6.

**Qué le falta al paquete.** Nada. La modalidad del legajo (para no avisar prueba a pasantes) ya viene en
`hist_tp_empl` + `mod_contrat` del extractor ampliado.

**La noche.** Funcionó en 7 de 9 evaluables; ruido en 2, sin fallas; 3 sin clasificar, 1 sin script.
Motivo del ruido: avisa fin de prueba a pasantes, que no lo tienen; y marca períodos de prueba que
terminaron hace meses (el control alerta toda fecha cargada anterior al cierre, no solo las del mes). Una
corrida, en cambio, consideró correcto que marcara un período de prueba vencido en julio que seguía cargado
en noviembre ("dato sin actualizar, no falsa alarma"): las dos lecturas chocan y es la pregunta de §5.

**Qué reusa.** Nuevo y simple. La regla de "6 meses desde el alta" ya está anotada como abierta en la spec
principal (§11); ADP usaba 3 meses y plazos de la Ley 26.940 por situación de revista.

**Fase.** **6A**. **Construido** (`m4p_vencimientos`): el script más la exclusión de pasantes; el período de prueba
vencido antes del mes y todavía cargado sale como aviso, que no cuenta para el semáforo (respuesta 3 de §5). El
fin de contrato vencido sigue siendo alerta: la pregunta era sólo sobre el período de prueba.

### 17 · Netos imposibles

**Qué mira y cómo decide.** Por legajo y mes: neto negativo (alerta fuerte), neto en cero teniendo haberes,
o neto mayor que los haberes (suele ser devolución de Ganancias).

**Qué lee.** `acumulado_largo` del mes, ancla `neto` = 9000, `totales` (el total que se llama exactamente
"Haberes"), `normas` (qué concepto **es** ese total, por `ID_TOTAL`), `conceptos` y `rl_columnas`. Si no
hay neto con columna o no hay total "Haberes" con concepto, no corre. Una vuelta de meses: el mes.

**Qué le falta al paquete.** Nada desde que el extractor ampliado trae `normas`.

**La noche.** Funcionó en 9 de 10 evaluables; ruido en 1 (por el cliente, no por el control), sin fallas;
3 sin clasificar. Motivo del único ruido: en ese cliente el neto se graba en otro concepto y la columna del
9000 está en cero, así que marcó a todos.

**Qué reusa.** Nuevo y trivial. El caso del ruido se resuelve con la regla de siempre (D-035, D-039): el 9000
es semilla, y el analista puede confirmar en el Paso 2 qué concepto es el neto de su cliente. Ese mismo dato
lo usan 01, 13, 15, 20 y 22, así que se confirma una vez por cliente.

**Fase.** **6A**. **Construido** (`m4p_netos_imposibles`), igual que el script.

### 18 · Acumuladores negativos

**Qué mira y cómo decide.** Por legajo, suma cada columna de totales o de acumulados en todas las
imputaciones del mes y marca las que dan negativo (con tolerancia de un centavo). Suma las imputaciones a
propósito: un retroactivo negativo es una corrección, no un error.

**Qué lee.** `acumulado_largo` del mes; `normas` (conceptos que son un total, por `ID_TOTAL`) y `conceptos`
(los que se llaman "acumulado…"), cruzados con `rl_columnas`. Una vuelta de meses: el mes.

**Qué le falta al paquete.** Nada desde que trae `normas`.

**La noche.** Funcionó en 8 de 9 evaluables; ruido en 1, sin fallas; 3 sin clasificar, 1 sin script.
Motivo del ruido: columnas que pueden quedar negativas por diseño del cliente (en otras corridas los
revisores encontraron casos así, como un plan de salud a cargo de la empresa, y quedaron fuera porque no son
totales).

**Qué reusa.** Nuevo y trivial. Las columnas negativas por diseño van como **configuración del cliente**
(una lista de exclusiones visible en el Paso 2), no como excepción escondida en el código: es lo que en el
script eran las "particularidades".

**Fase.** **6A**. **Construido** (`m4p_negativos`), igual que el script. La lista de columnas negativas por diseño
del cliente todavía no está: va como parámetro del cliente (spec principal §5) cuando aparezca el primer caso.

### 19 · Parámetros con vigencia

**Qué mira y cómo decide.** Agrupa los parámetros de la sociedad (topes, mínimos, valores de Ganancias) por
sociedad y concepto, y marca: dos filas con la misma vigencia y distinto valor, vigencias superpuestas con
distinto valor, huecos entre vigencias y falta de valor vigente al cierre del mes. Si el parámetro se carga
con vigencia de un día (la fecha de pago), solo pide que haya valor en cada fecha de pago del mes. La
sociedad 99 se informa aparte.

**Qué lee.** `val_sociedad` entero (el paquete trae lo que siguió vivo en los últimos 13 meses) y
`acumulado_largo` para saber qué sociedades tienen legajos liquidados y en qué fechas pagó cada una. Una
vuelta de meses: el mes (las fechas de pago del mes controlado).

**Qué le falta al paquete.** Para la versión del script, nada. Para la versión corregida:
`formulas_vigentes` (para pedir valor solo a los parámetros que usa alguna fórmula vigente; el extractor
**todavía no la trae**), y [FALTA: cómo se distingue en el acumulado una paga de anticipo de una paga que
calcula aportes — probablemente por `tp_pago`, pero no está confirmado qué códigos son anticipo; las notas
de TIM dicen que vacaciones también tuvo que excluir las pagas de anticipo].

**La noche.** Funcionó en 3 de 10 evaluables; ruido en 7, sin fallas; 3 sin clasificar. Motivo dominante:
pide valor en pagas de anticipo que no calculan aportes, a parámetros que ninguna fórmula usa o que solo se
leen en diciembre, y a la sociedad modelo sin empleados; los huecos reales que encuentra casi nunca
afectaron una liquidación del mes. En el medio encontró defectos reales de carga (un parámetro de ART fijo
del mes que faltaba y dejó la contribución sin la cuota fija).

**Qué reusa.** Nuevo. Su unidad no es el legajo sino el parámetro (sociedad + concepto): el script ya cuenta
así. Ver "Decisiones que tomé".

**Fase.** **6C**: necesita `formulas_vigentes`, saber qué paga es anticipo y la pregunta de §5.

---

## 2. Controles de entregables

### 09 · Novedades cargadas contra liquidadas

**Qué mira y cómo decide.** Cada novedad cargada para el mes tiene que aparecer liquidada, en la paga, con
su valor o cantidad. La ficha de ADP agrega una segunda condición: que la fórmula de la novedad no sea
distinta de la fórmula original del concepto ("ítem forzado").

**Qué lee.** Todo del paquete, ningún archivo del período: `val_incidencia` (las novedades), `conceptos`,
`acumulado_largo` del mes, y el **mapeo novedad → conceptos** que arma `armar_listados()` del script:
qué conceptos usan la novedad en su fórmula, más si se liquidaron en los últimos 13 meses
(`iacum_conceptos_13m` + acumulado largo). La noche mostró que ese mapeo es lo que hace funcionar el
control: comparando por nombre de concepto acertaba 5 de 16, con el mapeo 16 de 16 (un bono se liquida
junto con su SAC).

**Qué le falta al paquete.**
- `formulas_vigentes` (`M4SYS_HIST_NORMAS` + `M4SYS_SYSLONG`, fórmulas vigentes): sin ella no hay mapeo. El
  extractor todavía no la trae.
- `val_incidencia` se baja con "empieza o termina desde el mes anterior": una novedad **sin fecha de fin**
  que empezó antes no entra (comparar con nulo da falso). Hay que sumar "o sin fecha de fin" al filtro. El
  script tiene el mismo hueco.
- [FALTA: dónde guarda Meta4 la cantidad liquidada de un concepto de novedad, si no es un concepto propio
  del acumulado; y qué marca en Meta4 una fórmula forzada en la novedad.]
- Con 2 meses alcanza para el control del mes. Si se quiere que "se liquidó en los últimos 13 meses"
  cubra los conceptos que solo están en el acumulado largo (y no en `i_acumulado`, que en el cliente de
  prueba traía 21 conceptos), hay que pedir el paquete con `--meses 13` o más.

**La noche.** Funcionó en 3 de 3 evaluables (corrido por agentes); sin script en las otras 10.

**Qué reusa.** `novedades_liquidacion` (Axton) hace la misma idea —importador de novedades contra Tabulado y
Totales de Concepto— con otra fuente. Se reusa la forma de los resultados (novedad / concepto / cargado /
liquidado / diferencia) y la unidad legajo; la lectura es nueva.

**Fase.** **6C**: depende de que el portero sume `formulas_vigentes` y corrija el filtro de `val_incidencia`.

### 10 · Planilla de novedades del cliente contra lo liquidado

> **Estado (2026-12-05): hecho** como `m4p_planilla_novedades` (spec principal §15), con la planilla en la zona "Archivos del período". Ojo con la diferencia respecto de la ficha: la app compara la planilla contra lo **cargado** en Meta4 (`val_incidencia`), no contra lo liquidado; lo cargado contra lo liquidado es el 09. Lee la planilla con el formato escrito para el cliente (FINADIET, COPETRO, CAMPARI, PIANO); sin formato no corre. Versión entregables-9 (legajo que ya era baja = "no aplica"). **No se verificó con una planilla real**: sólo tests con planillas inventadas.

**Qué mira y cómo decide.** Lo que el cliente informó en su planilla de novedades del mes tiene que ser lo
que se liquidó, por empleado y concepto. Marca diferencias de cantidad o importe, empleados liquidados que no
están en la planilla y conceptos informados que no se liquidaron.

**Qué lee.** Un archivo del período: **la planilla de novedades del cliente** (Excel, formato propio de cada
cliente). Del paquete: `acumulado_largo` del mes (separando el retroactivo por fecha de imputación) y el
mapeo novedad → conceptos de 09. Alternativa al acumulado: el Tabulado del mes, que la app ya lee
(`tab_control`).

**Archivo y lector.** La app tiene `novedades_axton_file` (planilla de novedades de clientes Axton) y su
lector, pero las planillas de los clientes Meta4 son de formato libre. Hace falta un lector nuevo, o uno por
cliente con su mapeo de columnas guardado (D-039). [FALTA: una planilla de muestra de cada cliente Meta4
para saber cuántos formatos distintos hay.]

**Qué le falta al paquete.** Lo mismo que 09 si se usa el mapeo. Nada más.

**La noche.** Funcionó en 3 de 3 evaluables (agentes); sin script en 10. Lo que aprendieron: hay que pasar
horas a días según el cliente, separar el retroactivo, y las unidades del mes anterior se regraban en las
filas de retroactivo.

**Qué reusa.** `novedades_liquidacion` y `novedades_importador` (lectura de planilla del cliente, Axton):
mismo patrón, lector nuevo.

**Fase.** **6D**: formato libre por cliente.

### 11 · Valores forzados y novedades permanentes

**Qué mira y cómo decide.** Junta tres fichas de ADP (8, 9 y 10): novedades con fórmula distinta de la del
concepto, novedades manuales, y novedades permanentes que se siguen liquidando. En la noche se corrió como:
el valor cargado a mano en la fase de alta vigente (típicamente el sueldo) tiene que coincidir con lo
liquidado en **cada paga**, y se listan valores cargados que no se usan.

**Qué lee.** Del paquete: `val_fase_alta` (solo la fase de alta vigente, según TIM), `val_incidencia`,
`conceptos`, `acumulado_largo`. Ningún archivo del período.

**Ojo con la consolidación.** El primer intento de la noche sumó las dos pagas del mes y marcó sueldos al
doble; por paga coincidían todos. El valor forzado se compara **por paga**, no contra la suma del mes.

**Qué le falta al paquete.** `formulas_vigentes` para la parte de fórmula forzada. Para "valor que no se
usa" con historia de 13 meses, `--meses 13` o más (mismo motivo que 09). [FALTA: qué es en Meta4 una
novedad "manual" (en ADP era la novedad sin mes asignado) y cómo se marca una novedad "permanente" (en ADP,
cuotas totales 999).]

**La noche.** Funcionó en 3 de 3 evaluables (agentes); sin script en 10.

**Qué reusa.** Nuevo.

**Fase.** **6D**: tres listados con equivalentes en Meta4 todavía sin identificar.

### 12 · Ausentismo

> **Estado (2026-12-05): hechas las dos lecturas.** `m4p_ausentismo` (12a, cargado contra liquidado, sólo con el paquete) y `m4p_planilla_ausencias` (12b, lo que informó el cliente, con la planilla en "Archivos del período"); spec principal §15. Guille había dicho (§5, respuesta 5) que el control es el 12b y que el 12a queda para después; se construyeron los dos. El 12a se comparó con el script con datos reales (mismos legajos e importes); **el 12b no se verificó con una planilla real**.

**Qué mira y cómo decide.** Hay dos lecturas, y la noche corrió una distinta de la ficha:

- **12a, la ficha de ADP:** los días de cada ausencia cargada en el módulo de ausentismo (los que caen en el
  mes, tope 30) contra la cantidad liquidada del concepto de esa causal. Marca ausencia sin liquidar,
  liquidación sin ausencia cargada y ausencia que arranca después del cierre.
- **12b, lo que se corrió:** lo que el cliente informó en su planilla contra lo cargado en la base, día por
  día. La corrida que funcionó encontraba lo informado que no estaba cargado, pero no al revés.

**Qué lee.** 12a: `ausentismos` y `tipos_ausentismo` del paquete, más la relación causal → concepto y las
cantidades liquidadas. 12b: la planilla del cliente (la misma de 10, o un reporte de ausentismo aparte) y
`ausentismos`.

**Qué le falta al paquete.** [FALTA: tabla de Meta4 que une cada tipo de ausentismo con el concepto que lo
liquida; el LEEME de los SQL la deja sin identificar.] [FALTA: dónde está la cantidad de días liquidada de
ese concepto.] La ventana de `ausentismos` (las que terminan desde el mes anterior o siguen abiertas)
alcanza.

**La noche.** Funcionó en 1 de 1 evaluable (agentes); 1 *no aplica* (sin ausencias en el mes); sin script
en 11. En TIM, el cruce planilla → base empezó en 58,6 % y llegó a 100 % al cruzar día por día.

**Qué reusa.** Nuevo. Para 12b, el lector de planilla de 10.

**Fase.** **6D**: falta una tabla y la pregunta de §5 sobre cuál de las dos lecturas es "el" control.

### 15 · SICORE

**Qué mira y cómo decide.** La retención de Ganancias de cada empleado en la liquidación tiene que coincidir
con la del archivo de SICORE del mes. Cada SICORE lleva las retenciones **con fecha de retención en su
mes**, así que el de noviembre puede cerrar contra la paga de octubre si esa se pagó en noviembre. El
catálogo suma un chequeo de agente de retención y ficha principal "cuando las tablas lo permiten" (ficha 16
de ADP).

**Qué lee.** Archivo del período: **el TXT de SICORE**. Del paquete: `acumulado_largo` (ancla `ganancias` =
5010, por fecha de pago), `empleados` (el CUIL, que es la clave del TXT; una corrida no pudo cruzar por CUIL
porque la bajada del script no lo traía — el paquete sí lo trae) y `fases_alta`.

**Archivo y lector.** La app no tiene tipo de archivo ni lector de SICORE: hace falta uno nuevo
(`sicore_file`). [FALTA: un TXT de SICORE de muestra para fijar el formato de cada campo antes de escribir
el lector; validar ancho de fila y total como pide el repo.]

**Qué le falta al paquete.** Con 2 meses alcanza (cubre la paga del mes anterior). Para el chequeo de agente
de retención: [FALTA: qué columnas de `siradig_retenciones` o `siradig_adicional` traen el CUIT del agente
y la marca de ficha principal (el paquete las baja enteras, pero no se revisó qué traen), y de qué tabla sale
el CUIT de la empresa]. Depende también del período fiscal de 13 y 14 cuando la paga cae en otro mes.

**La noche.** Funcionó en 8 de 8 evaluables, sin ruido ni fallas; 1 *no aplica* (la empresa no retuvo),
1 *no corrió* (no estaba el SICORE en la carpeta), 3 sin script. El chequeo de agente de retención no se
pudo evaluar con las tablas que había.

**Qué reusa.** Nuevo. La pantalla puede ser la estándar de cruce por legajo (base / archivo / diferencia).

**Fase.** **6B**.

### 20 · Acreditación bancaria

> **Estado (2026-12-05): hecho** como `m4p_acreditacion` (spec principal §15), con el archivo del banco en "Archivos del período". Lee PAY 1023, Santander 650, BBVA 250, Provincia 100, Credicoop 173, CUIL + tabulación y un Excel por encabezados. No entró el banco del maestro contra la entidad del CBU (ya lo hace el 06) y la tolerancia en pesos enteros es de 1 peso, no de 0,50 como dice §6. Comparado con el script con TXT reales de Campari, DLA (Santander 650) y un Santander armado y adulterado: igual, tras corregir la ventana de pagas (dos meses antes del período). **No verificado con datos reales:** PAY 1023, BBVA, Provincia, Credicoop, el Excel y la cuenta en dólares.

**Qué mira y cómo decide.** El archivo de acreditación tiene que tener el mismo legajo, CBU e importe que la
liquidación: neto por legajo y paga contra importe acreditado, y CBU del archivo contra el del maestro. La
noche sumó dos cosas útiles: el banco del maestro contra la entidad que dice el CBU (primeros dígitos), y
cuentas partidas (un legajo que cobra en dos CBU) que se suman por legajo antes de comparar.

**Qué lee.** Archivo del período: **el archivo de acreditación** (TXT del banco o el Excel que arma H&A).
Del paquete: `acumulado_largo` (neto, ancla 9000, por paga), `datos_pago` (CBU, banco, forma de pago),
`empleados` (CUIL, si el archivo del banco no trae legajo).

**Archivo y lector.** La app tiene `acreditaciones_file`, pero es el export de Axton: no lee un TXT de banco
ni el Excel de un cliente Meta4. Hace falta un lector nuevo por formato de banco. [FALTA: qué bancos y
formatos usan los clientes Meta4; una muestra de cada uno.] La normalización de CBU ya existe en la app
(`normCbu` en los lectores de Axton); el dígito verificador lo calcula `cbu_valido()` del script (control
06) y conviene llevarlo a un único lugar para 06 y 20.

**Qué le falta al paquete.** Con 2 meses alcanza (la paga del mes se puede acreditar el 1° del siguiente).
Para el cruce banco contra entidad: [FALTA: catálogo de bancos de Meta4 que traduzca `ID_BANCO` al código de
entidad del BCRA].

**La noche.** Funcionó en 8 de 8 evaluables, sin ruido ni fallas; 2 *no corrió* (no había archivo: en un
cliente H&A ya no lo arma), 3 sin script. Detalle útil: un archivo que va en pesos enteros da hasta 0,50 de
diferencia por empleado.

**Qué reusa.** `acreditaciones_reporte` (Axton): el puente Total liquidación → Diferencia → Total acreditado
del Resumen. **El resultado es para el analista y se queda en pantalla**: si alguna vez sale un archivo para
Finanzas, lleva solo lo necesario para pagar (D-020).

**Fase.** **6B**.

### 21 · Recibos

**Qué mira y cómo decide.** Tiene que haber un recibo por cada liquidación (legajo y paga), sin duplicados y
con el mismo neto. La noche encontró así un legajo sin el recibo de su segunda paga del mes.

**Qué lee.** Archivo del período: **los recibos** (en la noche, PDF; en un cliente solo estaba el informe de
carga de recibos de la plataforma, que da la cantidad pero no los importes). Del paquete: `acumulado_largo`
(neto por legajo **y paga**).

**Archivo y lector.** La app no lee PDF hoy y no tiene dependencia para hacerlo; sumarla es una decisión
(el repo no agrega dependencias sin motivo, §5). Alternativa sin PDF: el informe de carga de recibos, que
alcanza para contar pero no para comparar importes. [FALTA: formato del informe de carga de recibos y de qué
plataforma sale.]

**Ojo con la unidad.** Acá la unidad es la liquidación (recibo), no el empleado-mes: no se consolida por
legajo, como pasa con `acreditaciones.js` (D-021).

**Qué le falta al paquete.** Nada.

**La noche.** Funcionó en 8 de 8 evaluables, sin ruido ni fallas; 2 *no corrió* (uno sin recibos en la
carpeta, otro con el informe de carga solo), 3 sin script.

**Qué reusa.** Nuevo.

**Fase.** **6D**: depende de cómo se lean los recibos.

### 22 · Asiento y contabilidad desglosada

**Qué mira y cómo decide.** Que el asiento contable y la contabilidad desglosada coincidan cuenta por
cuenta, que cada uno esté balanceado (debe = haber, con centavos de redondeo) y que la cuenta de sueldos a
pagar coincida con el neto de la base legajo por legajo.

**Qué lee.** Del paquete: `contab_desg` (la desglosada del mes, por legajo, concepto, cuenta y centro de
costo) y `acumulado_largo` (neto). Archivo del período: **el asiento** que se le entrega al cliente.

**Archivo y lector.** La app ya lee la desglosada de Meta4 en Excel (`conta_file`, `conta_neteo_file`), pero
con el paquete no hace falta: viene en `contab_desg`. El asiento como archivo de entrada no tiene lector: la
app **arma** asientos (`neteo_asiento_marval`, `finadiet_asiento`, `conta_desglosada`) pero no lee uno.
[FALTA: formato del asiento que sube el analista en los clientes Meta4.]

**Qué le falta al paquete.** Las notas de TIM dicen que en un cliente la tabla de contabilidad tenía otro
esquema; el extractor pide columnas fijas, así que en esa base la consulta va a fallar entera. Conviene que
el portero baje `contab_desg` con las columnas que existan (como hace el script con `datos_pago`). Con 2
meses alcanza.

**La noche.** Funcionó en 4 de 4 evaluables, sin ruido ni fallas; 4 *no aplica* (clientes sin contabilidad
de nómina), 2 *no corrió* (sin archivo), 3 sin script.

**Qué reusa.** `rend_vs_asiento` (cruce contra la desglosada), `neteo_asiento_marval` (asiento armado desde
la desglosada de Meta4: sirve como "asiento esperado"). Una vez definido el formato, la comparación por
cuenta es la parte fácil.

**Fase.** **6B**, con la salvedad del lector del asiento.

---

## 3. Resumen de los 22

"Le falta" es contra el extractor ampliado del 04/12. Para 01 a 07 el detalle está en la spec principal
(§2 y §8); los números de la noche se cuentan igual que en §0.

| # | Control | Capa | Lee del paquete | Archivo del período | Le falta al paquete | Noche (evaluables) | Fase |
|---|---|---|---|---|---|---|---|
| 01 | Variación de netos | script | acumulado, conceptos, totales, normas, fases_alta | — | Nada para la versión simple; `--meses 5` para la de habitualidad (spec principal D6) | 7 de 9; ruido 1, falló 1 | 3 (principal) |
| 02 | Aportes del mes | script | acumulado, conceptos, totales, normas, val_sociedad, hist_tp_empl, situa_revis, mod_contrat | — | Nada (ya lo suma el extractor ampliado) | 8 de 10; ruido 2 | 4 (principal) |
| 03 | Aportes sobre SAC | script | acumulado (con sociedad), conceptos, val_sociedad | — | Nada | 2 de 4; ruido 2; no corrió 2 | 4 (principal) |
| 04 | Sobregiros | script | acumulado 14 meses | — | `--meses 14` | 0 evaluables (no aplica en las 13) | 5 (principal) |
| 05 | Vacaciones | script | acumulado, conceptos | — | Nada | 3 de 3 | 2 (principal) |
| 06 | Datos bancarios | script | datos_pago, formas_pago, acumulado | — | Nada | 7 de 10; falló 3 | 5 (principal) |
| 07 | Dotación | script | hist_empresas, fases_alta, acumulado | — | Nada | 10 de 10 | 2 (principal) |
| 08a | Contribuciones: seguro de vida | script | acumulado, conceptos, rl_columnas | — | Nada | 8 de 8 (solo verifica el seguro) | 6A |
| 08b | Contribuciones: recálculo | — | acumulado, hist_tp_empl, situa_revis, mod_contrat, val_empresa | — | Alícuotas por legajo y ART [FALTA tabla] | 3 recálculos de agentes, cerraron | 6D |
| 09 | Novedades cargadas vs liquidadas | entregables | val_incidencia, conceptos, acumulado, iacum_conceptos_13m | — | `formulas_vigentes`; filtro de `val_incidencia` sin fecha de fin; `--meses 13` para la historia | 3 de 3 | 6C |
| 10 | Planilla del cliente vs liquidado | entregables | acumulado (o Tabulado) | Planilla de novedades (formato libre) | Lo mismo que 09 | 3 de 3 | 6D |
| 11 | Forzados y permanentes | entregables | val_fase_alta, val_incidencia, conceptos, acumulado | — | `formulas_vigentes`; `--meses 13` | 3 de 3 | 6D |
| 12 | Ausentismo | entregables | ausentismos, tipos_ausentismo, acumulado | Planilla o reporte de ausentismo (12b) | Causal → concepto [FALTA tabla] | 1 de 1 | 6D |
| 13 | SIRADIG deducciones | script | siradig_deducciones, acumulado (`JUR_*`), rl_columnas | — | Período fiscal de Ganancias [FALTA tabla] | 5 de 9; ruido 3, falló 1 | 6C |
| 14 | Cargas de familia | script | siradig_familiares, acumulado (con sociedad), val_sociedad | — | Período fiscal [FALTA]; zona patagónica [FALTA] | 4 de 8; ruido 3, falló 1 | 6C |
| 15 | SICORE | entregables | acumulado, empleados, fases_alta | TXT de SICORE (lector nuevo) | Agente de retención [FALTA columnas] | 8 de 8 | 6B |
| 16 | Vencimientos | script | hist_contratos, fases_alta, acumulado, hist_tp_empl, mod_contrat | — | Nada | 7 de 9; ruido 2 | 6A |
| 17 | Netos imposibles | script | acumulado, conceptos, totales, normas | — | Nada | 9 de 10; ruido 1 (del cliente) | 6A |
| 18 | Acumuladores negativos | script | acumulado, conceptos, normas, rl_columnas | — | Nada | 8 de 9; ruido 1 | 6A |
| 19 | Parámetros con vigencia | script | val_sociedad, acumulado | — | `formulas_vigentes`; qué paga es anticipo [FALTA] | 3 de 10; ruido 7 | 6C |
| 20 | Acreditación | entregables | acumulado, datos_pago, empleados | Archivo del banco o Excel (lector nuevo por banco) | Catálogo de bancos [FALTA] | 8 de 8 | 6B |
| 21 | Recibos | entregables | acumulado (por paga) | Recibos PDF o informe de carga | Nada | 8 de 8 | 6D |
| 22 | Asiento y desglosada | entregables | contab_desg, acumulado | Asiento (lector nuevo) | `contab_desg` robusta a otro esquema | 4 de 4 | 6B |

Conteo de fases del anexo: **6A** 4 controles (08a, 16, 17, 18) · **6B** 3 (15, 20, 22) · **6C** 4 (09, 13,
14, 19) · **6D** 5 (08b, 10, 11, 12, 21).

## 4. Lo que el paquete tiene que sumar para cubrir los 22

Contra el extractor ampliado del 04/12. Lo que ya se sabe cómo bajar va primero; lo que es una tabla de
Meta4 todavía sin identificar va como [FALTA] y es una pregunta para `meta4-consulta`, no para Guille.

| Qué | Para | Estado |
|---|---|---|
| `formulas_vigentes` (fórmulas vigentes de cada concepto: `M4SYS_HIST_NORMAS` + `M4SYS_SYSLONG`, igual que el script) | 09, 11, 19 | Se sabe bajar: está en el script |
| `empresas_de_la_base` | aviso de base multiempresa (spec principal §2) | Se sabe bajar: está en el script |
| `val_incidencia` con las novedades sin fecha de fin (sumar "o `FEC_FIN` vacía" al filtro) | 09, 11 | Cambio de una condición |
| `contab_desg` con las columnas que existan en cada base | 22 | Mismo mecanismo que `datos_pago` en el script |
| Pedir con `--meses 13` o más cuando se quieran 09 y 11 con historia larga; `--meses 14` para 04; `--meses 5` para 01 con habitualidad | 01, 04, 09, 11 | Ya soportado por el extractor |
| Período fiscal de Ganancias por paga ("fecha SICORE") | 13, 14, 15 | [FALTA: tabla y columna] |
| Qué tipo de paga es anticipo (catálogo de `tp_pago`) | 19 (y 05, según TIM) | [FALTA: tabla o códigos] |
| Causal de ausentismo → concepto que la liquida | 12a | [FALTA: tabla] |
| Cantidad liquidada de un concepto de novedad, si no es un concepto propio | 09, 12a | [FALTA: dónde está] |
| Alícuotas de contribuciones por legajo / tipo de empleador y ART | 08b | [FALTA: tabla] |
| Catálogo de bancos (`ID_BANCO` → entidad BCRA) | 20 | [FALTA: tabla] |
| CUIT de la empresa agente de retención y columnas de agente / ficha principal en `siradig_*` | 15 (chequeo extra) | [FALTA: revisar qué traen las tablas ya bajadas] |
| Atributo de zona patagónica del legajo | 14 | [FALTA: tabla] |

Del lado de la app, cada tabla nueva se declara en `PAQUETE_TABLAS` (`js/parsers/meta4PaqueteParser.js`,
hoy en curso) con las columnas que tiene que traer, y el test que compara lo que declara cada control contra
lo que baja el portero (spec principal §5) cubre también estas.

## 5. Preguntas de criterio para Guille (contestadas el 2026-12-04)

Solo las que cambian el resultado según quién decida. Están escritas como "qué ve el analista".

1. **Contribuciones (08).** ¿Alcanza con avisar a quién le falta el seguro de vida obligatorio, o el control
   tiene que recalcular cada contribución? Con lo primero, una contribución mal calculada pasa sin aviso; con
   lo segundo, hay que conseguir las alícuotas por legajo y cada cliente tiene reglas propias.
2. **Período fiscal de Ganancias (13, 14, 15).** Cuando la paga del mes se acredita el 1° del mes siguiente,
   ¿se controla Ganancias con el mes de liquidación o con el de la fecha de pago? Con el mes de liquidación
   salen alertas en todos los que cobran el 1°; con la fecha de pago cierran al centavo (es lo que hace
   Meta4). Ya figura como criterio abierto en las notas de TIM.
3. **Vencimientos (16).** Un período de prueba que venció hace meses y sigue cargado como "en prueba": ¿se
   avisa todos los meses, se avisa una sola vez, o no se avisa? Dos corridas de la noche lo leyeron al revés:
   una lo contó como dato sin actualizar (bien avisado) y otra como falsa alarma.
4. **Parámetros (19).** Un parámetro con un hueco de vigencia en el que no cayó ninguna paga, o que ninguna
   fórmula del mes usa: ¿se avisa o no? Si no se avisa, desaparece casi todo el ruido de la noche, pero
   también defectos de carga reales que hoy no pegan y mañana pueden pegar.
5. **Ausentismo (12).** ¿Qué es "el" control de ausentismo: lo cargado en Meta4 contra lo liquidado (la
   ficha de ADP) o lo que informó el cliente contra lo cargado (lo que se corrió la noche)? Marcan cosas
   distintas: el primero encuentra ausencias cargadas que no se descontaron; el segundo, ausencias
   informadas que nadie cargó.
6. **Recibos (21).** ¿Vale la pena que la app lea los PDF de los recibos (hay que sumarle un lector que hoy
   no tiene), o alcanza con el informe de carga de recibos? Con el informe solo se puede decir "hay un recibo
   por liquidación", no "el neto del recibo es el liquidado".

### Respuestas de Guille (2026-12-04)

1. **Contribuciones (08):** lo ideal es recalcularlas; por ahora el control se centra en **ART, seguro
   colectivo de vida obligatorio y contribuciones sindicales**, cada una donde corresponda. El 08a deja de
   ser "a quién le falta el seguro" y pasa a recalcular esas tres. Las alícuotas que no salen de la norma
   (ART por cliente, aporte de cada sindicato) entran como parámetro del cliente en pantalla, con el criterio
   de la spec principal §5. El resto de las contribuciones queda en 08b, sin fecha.
2. **Período fiscal de Ganancias (13, 14, 15):** se controla con el mes de la **fecha de pago**.
3. **Vencimientos (16):** el período de prueba vencido y todavía cargado **se avisa sin frenar**: sale como
   aviso, no como alerta, y no empuja el semáforo a rojo.
4. **Parámetros (19):** el hueco de vigencia sin paga y el parámetro que ninguna fórmula usa **se avisan**.
5. **Ausentismo (12):** el control es **lo que informó el cliente contra lo cargado y liquidado** (12b). El
   12a (cargado contra liquidado sin archivo del cliente) queda después.
6. **Recibos (21):** por ahora, **el informe de carga de recibos**. La lectura de los PDF queda fuera.

## 6. Decisiones que tomé

- **Cómo cuento "evaluables".** Solo las corridas clasificadas como funcionó, ruido o falló. Las tres
  corridas sin clasificar de un mismo cliente multiempresa quedan fuera aunque el control haya corrido, para
  no contar como "funcionó" algo que nadie revisó.
- **El 08 se parte en dos capas** (seguro de vida y recálculo), porque el nombre del control promete lo
  segundo y el script hace lo primero; si no se separa, el 8 de 8 de la noche se lee como que las
  contribuciones están controladas.
- **El 12 se parte en 12a y 12b** por el mismo motivo; cuál va primero queda como pregunta 5.
- **Pasantes fuera del aviso de período de prueba (16).** Lo tomo como hecho y no como criterio: una
  pasantía no tiene período de prueba. Se apoya en la modalidad de `hist_tp_empl` + `mod_contrat`.
- **Los arreglos del 13 se toman como diseño** (contar una vez el importe repetido en seguros, honorarios
  médicos contra el 40 %, doméstico y honorarios en sus columnas, no sumar pagas de columnas acumuladas):
  son los `cambio_sugerido` del paso de revisión y no dependen del cliente. Igual se verifican con un caso
  antes de dar el control por bueno.
- **Liquidación final en el 14:** espera los meses del año entero, como calcula Ganancias en una final. Es
  el `cambio_sugerido` de la noche; lo tomo como regla.
- **Excepción a "sumar por legajo"** en tres controles, cada una por lo que encontró la noche: 13 toma la
  última paga de columnas acumuladas al día; 11 compara por paga; 21 cuenta por liquidación (como D-021).
  Cada una tiene que quedar escrita como test, igual que la regla general.
- **Unidad del 19:** el parámetro (sociedad + concepto), no el legajo, porque es lo que el script cuenta y
  lo que tiene sentido medir. Es una unidad nueva para la app (hoy hay `legajo`, `cc`, `lista`); propongo
  `parametro`.
- **Tolerancia del 20:** cuando el archivo del banco va en pesos enteros, la diferencia de hasta 0,50 por
  empleado no se marca; en cualquier otro caso, la de siempre (un centavo).
- **Nombres de fase 6A a 6D** para seguir el paso 6 de §8 de la spec principal sin renumerarla.
- **`sicore_file`** como nombre del tipo de archivo nuevo del 15, siguiendo el estilo de `fileTypes.js`.
- **Requisitos de 04, 16, 17 y 18 más estrictos que el script** (los marcó la auditoría del port, 04/12):
  sin pagos del mes controlado, 16, 17 y 18 dicen "no corrió" en vez de "no aplica", porque un paquete sin
  el mes es el paquete equivocado; el 18 exige `normas` y el 04 exige `conceptos`, porque sin esas tablas no
  se distingue "el cliente no lo tiene" de "no vino en el paquete". El 16 no exige `fases_alta`: sin ella
  controla las fechas cargadas y avisa que no calcula la prueba sin fecha, como el script.
- **16: una fecha cargada que no se puede leer** se marca como "fecha ilegible" y no se calcula la prueba
  encima (el script cortaba con error).
