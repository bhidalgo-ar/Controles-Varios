// meta4PlanillasFormatos.js — Cómo se lee la planilla de novedades de cada cliente
//
// Son DATOS, no lógica: los usa `meta4PaquetePlanillas.js` (controles 10 y 12
// cliente del paquete Meta4). Es el mismo contenido, con la misma estructura y
// los mismos nombres, que `planillas_novedades.json` del script de Python
// (`correr_entregables_v3.py`, carpeta de Migraciones), versión entregables-11
// (e-11, 07/12/2026): así el formato de un cliente se puede comparar entre los
// dos lados. Única diferencia a propósito: de un `como_se_dedujo` se sacó el
// valor del tipo de cambio de un mes, que es un dato de la planilla del cliente.
// Y una clave que sólo usa la app: `hojas_ignoradas`.
//
// Un cliente nuevo = agregar su bloque acá, con su `como_se_dedujo` en cada
// mapeo hecho a mano. Deuda anotada: más adelante, un editor en pantalla.
//
// Lo que NO puede haber acá: datos de personas. Sólo códigos de concepto,
// letras de columna, títulos de hoja y cantidades de casos ("los 5 con el
// concepto cargado"). Un legajo, un nombre o un importe real no entra.
//
// Los `criterios` de cada cliente son la semilla de los parámetros por cliente
// (`PARAMETROS_PLANILLAS`): valen mientras el analista no cargue otra cosa en
// la pantalla de parámetros. El texto que acompaña a cada uno (`_criterio`)
// dice si lo confirmó Guille (respuestas del 05, 06 y 07/12/2026) o si se
// decidió sin él:
// los no confirmados salen marcados "a revisar".

export const FORMATOS_PLANILLAS = {
  _que_es: 'Cómo se lee la planilla de novedades de cada cliente (controles 10 y 12 de correr_entregables_v3.py). Un cliente nuevo se suma acá, sin tocar el código. Si una planilla no coincide con ningún formato de su cliente, el control avisa \'no reconozco esta planilla\' y no la lee: nunca adivina.',
  _como_se_escribe: [
    'La clave de cada cliente es su código como sale en el resultado (PIANO, FINADIET, COPETRO, CAMPARI). Cada cliente tiene una lista de \'formatos\'; un archivo es de un formato si su nombre coincide con \'archivo\' (opcional) y tiene todas las \'hojas\' que no son \'opcional\'.',
    'Los textos de \'archivo\', \'hoja\', \'encabezados\' y \'encabezado\' son patrones (expresiones regulares) que se comparan sin tildes, en minúsculas y con los espacios juntos.',
    'tipo \'ancho\': una fila por empleado y una columna por concepto. \'fila_codigos\' es la fila donde la planilla trae el código de Meta4 de cada columna. Si la planilla no trae códigos, \'columnas\' dice qué concepto es cada columna (con \'encabezado\' para verificar que la columna no se movió, \'factor\' si lo cargado es lo de la planilla por una cuenta, y \'como_se_dedujo\').',
    'tipo \'largo\', planilla de una sola persona (la planilla de una baja): en lugar de \'col_legajo\' lleva \'celda_legajo\' (\'D1\'), la celda donde está escrito el legajo una sola vez; cada fila es un concepto (\'col_codigo\') con su valor (\'col_valor\'). La tabla termina en la primera fila sin código y sin valor: lo que haya más abajo no se lee y la nota dice cuántas filas son. Esa hoja cubre sólo las novedades de ese legajo: no hace que se marque \'cargado sin planilla\' en los demás legajos.',
    'Legajo con baja en Meta4 antes del inicio del período (confirmado por Guille el 05/12/2026): vale para todos los clientes y para cualquier fila, sin escribir nada acá. Si la novedad de la planilla no está cargada, el hallazgo sale con sugerido \'explicado\' y dice \'no aplica a esta liquidación: el legajo es baja del <fecha>\'. Si el legajo está activo, o la baja es dentro del mes, sigue \'a_revisar\'.',
    'tipo \'largo\': una fila por novedad, con \'col_legajo\', \'col_codigo\' y \'col_valor\'. \'concepto_fijo\' si toda la hoja es de un solo concepto. \'col_fecha\' es la fecha de imputación de la fila (si es de otro mes, la novedad se busca en ese mes). \'catalogo\' es la lista de conceptos que trae la misma plantilla: son los conceptos que la planilla cubre. \'solo_fechas\': las filas no suman, sólo dicen desde (\'col_desde\') y hasta (\'col_hasta\').',
    '\'fila_encabezados\' es la fila de los títulos; los datos empiezan en la siguiente (o en \'fila_datos\'). \'encabezados\' son los títulos que tienen que estar para dar la hoja por reconocida: \'C\' es la columna C de la fila de encabezados y \'O12\' es esa celda.',
    'Una fila es de datos si la celda de \'col_legajo\' es un número de legajo. Los subtotales se reconocen con \'filas_no_datos\' (columna y patrón). El legajo se compara sin ceros a la izquierda.',
    '\'columnas_informativas\': columnas con título que no son novedades de carga (nombre, comentarios, desgloses de otra columna); llevan el porqué. Una columna con título, sin concepto y que no está acá sale en la nota, y si tiene datos sale como hallazgo. Una columna SIN título y sin concepto que tiene números en filas de datos también sale en la nota y como hallazgo: si es un desglose o un total, se declara acá con su porqué. Una columna informativa también se puede escribir como {\'que_es\': ..., \'encabezado\': patrón del título para verificar que la columna no se movió, \'en_nota\': texto, \'como_se_dedujo\': ...}: con \'en_nota\' la columna sigue sin compararse y sin salir como aviso, y la nota del control 10 dice cuántos legajos traen dato en ella, seguido de ese texto.',
    '\'columnas_ausencia\' (ancho) y \'conceptos_ausencia\' (largo): lo que la planilla informa como ausencia. Se compara en Ausentismo (control 12, la parte que mira la planilla del cliente) y, desde el 07/12/2026, sólo ahí: el control 10 (Planilla de novedades del cliente) no lo cruza (criterio \'ausencias_en_planilla_novedades\').',
    '\'tipo_de_cambio\' (hoja de tipo \'ancho\'): cuando la planilla trae columnas en dólares que en Meta4 se cargan en pesos, dónde está escrito el tipo de cambio en la misma hoja: {\'celda\': \'J16\', \'rotulo\': celda del texto que lo acompaña, \'patron\': cómo tiene que decir ese texto, para comprobar que no se movió}. La columna en dólares lleva \'factor\': \'tipo_de_cambio\': el valor esperado en pesos es lo de la planilla por ese tipo de cambio, que se lee de la celda en cada corrida (nunca se escribe acá como número fijo). El resumen del control 10 dice el tipo de cambio usado y de qué celda salió. Si la celda está vacía, no es un número mayor que cero o el rótulo no es el esperado, esas columnas no se comparan y sale un aviso.',
    '\'valores_texto\': qué hacer con una celda que no es un número. \'marca\' = hay novedad (se compara contra \'hay carga\', sin valor); \'nada\' = no hay novedad. Cualquier otro texto sale como aviso.',
    '\'rango_columnas\' (\'B:D\'): cuando en una hoja hay dos tablas lado a lado, cada una se describe como una hoja aparte con su rango.',
    '\'equivalencia_legajo\': cuando la planilla trae el número de empleado del cliente y no el legajo de Meta4, de qué hoja y columnas de la misma planilla sale la equivalencia (\'hoja\', \'col_clave\', \'col_legajo\', \'fila_desde\'). Si la equivalencia no está en la planilla sino en Meta4, se escribe {\'tabla\': nombre del csv de los datos de la corrida sin \'.csv\', \'col_clave\': columna con el número del cliente, \'col_legajo\': columna con el legajo de Meta4, \'origen_meta4\': tabla y campo de Meta4}: se lee en cada corrida, nunca se copia a mano. Si la tabla o la columna no vinieron en los datos, la planilla no se lee y el control dice qué columna falta.',
    '\'mes\': dónde dice la planilla de qué mes es, para compararlo con el período de la corrida (si no coincide o no se puede leer, sale como hallazgo). Dentro de una hoja: {\'donde\': \'nombre_hoja\'} (la hoja se llama NOVIEMBRE) o {\'donde\': \'celda\', \'celda\': \'B2\'}, con \'patron\' y \'rotulo\' opcionales para verificar el rótulo que acompaña al mes (\'rotulo\' es la celda del rótulo; sin \'rotulo\', el patrón se busca en la misma celda). A nivel del formato: {\'donde\': \'nombre_archivo\'}. El mes se lee de una fecha, de un nombre de mes (\'Noviembre 2026\', \'Nov26\') o de números con año (\'2026_11\', \'11-2026\'). Si el formato no declara \'mes\', la nota dice que no se comparó: nunca se adivina.',
    '\'hojas_ignoradas\' (al lado de \'hojas\'; sólo la usa la app): hojas del libro que no se leen a propósito, cada una con su \'porque\'. Cualquier otra hoja con una tabla que ningún patrón tomó sale como aviso, porque puede ser una hoja de novedades a la que le cambiaron el nombre.',
    '\'criterios\': decisiones de criterio que se pueden cambiar sin tocar el código. Se escriben en tres lugares y gana el más específico: dentro de un formato ("criterios" al lado de "hojas"), dentro del cliente ("criterios" al lado de "formatos") o en "criterios_generales" (para todos los clientes). Lo que no está escrito en ningún lado toma el valor de "criterios_generales". Cada criterio lleva al lado, con un guion bajo adelante, la explicación de qué hace. \'ausencias_incluyen_vacaciones\', \'comparar_fechas_ausencia\' y \'ausencias_en_planilla_novedades\' se leen del cliente o de los generales (no por formato). Un criterio con un nombre o un valor que el script no conoce frena la lectura de la planilla y lo avisa: no se ignora.',
  ],
  criterios_generales: {
    _que_es: 'Valor de cada criterio para todos los clientes, salvo que el cliente o el formato diga otra cosa en su propio "criterios". Cada uno dice al final de su explicación si lo confirmó Guille (respuestas del 05/12/2026 y del 07/12/2026) o si se decidió sin él y hay que revisarlo.',
    versiones: 'se_suman',
    _versiones: 'Qué pasa cuando hay dos planillas del mismo formato y la misma novedad (mismo legajo, mismo concepto, mismo mes de imputación) está en las dos. "se_suman": se suman las dos (sirve cuando las planillas se complementan: quincenas, mensual). "la_ultima_reemplaza": vale sólo la de la planilla más nueva y la otra queda anotada en la nota y en el texto del hallazgo. Más nueva = la que tiene el número de versión más alto en el nombre del archivo (V2 le gana a V1; un archivo sin número cuenta como el original); a igual número, la que está dentro de una carpeta MODIF. Si con eso no se puede saber cuál es más nueva, se suman y sale un aviso. Confirmado por Guille el 05/12 para Finadiet (la V2 reemplaza a la V1). El valor general "se_suman" para los demás clientes se decidió sin Guille: revisar.',
    leer_debajo_del_total: true,
    _leer_debajo_del_total: 'Hojas con una fila por empleado: qué pasa con las filas con legajo que están debajo de la última fila de total de la hoja. true: se leen y se controlan igual, y el hallazgo dice \'fila debajo del total de la planilla\'. false: no se leen, y la nota de la hoja dice cuántas son y en qué filas están. Confirmado por Guille el 05/12: se controlan, y si el legajo ya era baja antes del período el hallazgo sale \'explicado\' con el texto \'no aplica a esta liquidación: el legajo es baja del <fecha>\' (eso vale para cualquier fila, no sólo debajo del total).',
    ausencias_incluyen_vacaciones: true,
    _ausencias_incluyen_vacaciones: 'Control 12 (Ausentismo), la parte que mira la planilla del cliente. true: las vacaciones que la planilla informa (lo que el formato marca como ausencia y cuyo nombre en Meta4 dice \'vacac\') se cuentan en Ausentismo como una ausencia más. false: no se cuentan en el 12 y se comparan en el 10. La parte de Meta4 del mismo control no cambia con este criterio: sigue dejando las vacaciones para el control 05 (Vacaciones pagas vs descontadas). Confirmado por Guille el 07/12 ("mejor que queden en ausentismos").',
    comparar_fechas_ausencia: false,
    _comparar_fechas_ausencia: 'Control 12, cuando la planilla trae el desde y el hasta de una ausencia. false: se compara sólo la cantidad de días y las fechas de la planilla van a la nota como dato. true: las fechas se comparan además contra la vigencia cargada en Meta4 y contra la tabla de ausentismos. Vale false para todos los clientes. Confirmado por Guille el 07/12 ("lo importante es la cantidad"). Salvedad de Guille: si una base agranda el tope imponible para las vacaciones de 35 días, contaría según cuándo empiezan; depende de la configuración y de acuerdos con el cliente; hoy no se conoce ningún caso.',
    no_son_ausencia: [],
    _no_son_ausencia: 'Códigos de concepto que la planilla trae en columnas marcadas como ausencia y que no son una ausencia del empleado. Salen del 12 y se siguen comparando en el 10 (nunca quedan sin control). El valor general es la lista vacía; lo que cada cliente saca está en su formato (Copetro: confirmado por Guille el 07/12).',
    ausencias_en_planilla_novedades: false,
    _ausencias_en_planilla_novedades: 'Dónde se comparan las ausencias que informa la planilla (lo que el formato marca como ausencia; con \'ausencias_incluyen_vacaciones\' en true, también las vacaciones). false: sólo en Ausentismo (control 12); el control 10 (Planilla de novedades del cliente) no las cruza ni las cuenta como \'cargado sin planilla\', y su nota dice cuántas ausencias de la planilla se controlan en Ausentismo. true: como antes del 07/12, se comparan en los dos controles y una misma diferencia sale dos veces. Lo que \'no_son_ausencia\' saca de Ausentismo sigue siempre en el 10. Confirmado por Guille el 07/12.',
  },
  FINADIET: {
    criterios: {
      versiones: 'la_ultima_reemplaza',
      _versiones: 'La plantilla V2 (carpeta MODIF) es una modificación de la V1, no un complemento: cuando una novedad (mismo legajo, concepto y mes de imputación) está en las dos, vale la de la V2 y la de la V1 no se cuenta. Con "se_suman" se vuelven a sumar las dos. Confirmado por Guille el 05/12 ("capaz para la v2 enviaron una novedad que ajustaba ese valor").',
    },
    formatos: [
      {
        nombre: 'Plantilla de novedades incidencia (largo, con código de Meta4)',
        archivo: 'plantilla novedades incidencia',
        hojas: [
          {
            hoja: '^novedades$',
            tipo: 'largo',
            fila_encabezados: 76,
            encabezados: { C: '^legajo$', H: '^codigo de concepto$', K: '^valor$', M: '^fecha de imputacion$' },
            col_legajo: 'C',
            col_codigo: 'H',
            col_valor: 'K',
            col_fecha: 'M',
            mes: {
              donde: 'celda',
              celda: 'B2',
              rotulo: 'A2',
              patron: '^mes de liquidacion',
              como_se_dedujo: 'Noviembre de 2026, plantilla V1 y complemento V2: A2 dice \'Mes de liquidación:\' y B2 trae la fecha 01/11/2026.',
            },
            catalogo: { fila_titulo: 4, col_codigo: 'A', titulo: '^id conceptos' },
            conceptos_ausencia: [
              430,
              435,
              440,
              445,
              465,
              478,
              479,
              480,
              500,
              520,
              525,
              528,
              531,
              532,
              540,
              3550,
              4110,
              4115,
              4149,
              4150,
              4154,
              4156,
              4161,
              4164,
              4166,
              4550,
            ],
            _conceptos_ausencia: 'Elegidos por el nombre en la lista de conceptos de la plantilla (días u horas de examen, fallecimiento, nacimiento, matrimonio, mudanza, ausencias, suspensión, enfermedad, accidente, donación de sangre, licencia gremial, vacaciones, permisos con descuento, impuntualidad, falta con aviso). Revisar con Guille.',
          },
        ],
      },
      {
        nombre: 'Novedades de una baja (una sola persona: legajo en D1, concepto e importe por fila)',
        archivo: '^novedades ',
        como_se_dedujo: 'Noviembre de 2026, carpeta Novedades/2026/11/Bajas, un solo archivo de muestra (la baja del 15/11): Hoja1 trae en A1 \'CONCEPTO\', en B1 \'IMPORTE\', en D1 el legajo, en E1 el motivo y en F1 la fecha de la baja; de la fila 2 en adelante, código de Meta4 en A e importe en B (7 conceptos). Después de una fila en blanco la misma tabla está repetida en otro orden (legajo en A, código en F, valor en I): no se lee, para no contar dos veces. Sumada por pedido de Guille del 05/12.',
        hojas: [
          {
            hoja: '^hoja1$',
            tipo: 'largo',
            fila_encabezados: 1,
            encabezados: { A: '^concepto$', B: '^importe$' },
            celda_legajo: 'D1',
            col_codigo: 'A',
            col_valor: 'B',
            unidad: '',
            mes: {
              donde: 'celda',
              celda: 'F1',
              como_se_dedujo: 'F1 es la fecha de la baja (15/11/2026 en la muestra): la planilla es del mes de esa fecha.',
            },
          },
        ],
      },
      {
        nombre: 'Anticipo de comisiones (ancho, una columna, sin código: mapeada con prueba)',
        archivo: '^ant\\.? ?comisiones',
        _mes: 'No se declara \'mes\': la hoja no dice el mes y el nombre del archivo lo trae como \'11-26\' (año de dos dígitos), que el script no lee como mes. La nota del control dice que el mes de esta planilla no se comparó con el período.',
        hojas: [
          {
            hoja: '^hoja1$',
            tipo: 'ancho',
            fila_encabezados: 1,
            encabezados: { A: '^legajo$', C: '^adelanto com' },
            col_legajo: 'A',
            columnas: {
              C: {
                concepto: 2999,
                encabezado: '^adelanto com',
                como_se_dedujo: 'La hoja no trae código. Probado con noviembre de 2026 (carpeta Novedades/2026/11/Comisiones): los 151 legajos con importe en la columna tienen cargado en val_incidencia el 2999 (Anticipo Comisiones) con el mismo valor exacto y vigencia del 10/11/2026, que es la fecha de pago del anticipo; 151 de 151, y ningún otro concepto cargado coincide. Sumada el 05/12 con esa evidencia. Confirmado por Guille el 07/12: el anticipo de comisiones queda en el control 10 (Planilla de novedades del cliente).',
              },
            },
            columnas_informativas: { B: 'nombre' },
            unidad: 'pesos',
          },
        ],
      },
    ],
  },
  COPETRO: {
    formatos: [
      {
        nombre: 'Novedades de jornalizados por quincena (ancho, códigos en la fila 1)',
        archivo: 'novedades',
        mes: {
          donde: 'nombre_archivo',
          como_se_dedujo: 'La hoja no dice el mes en ninguna celda fija; el archivo se llama \'NOVEDADES JORNALIZ 1 Q Noviembre 2026\' y \'... 2 Q Noviembre 2026\'.',
        },
        criterios: {
          no_son_ausencia: [1091, 4530],
          _no_son_ausencia: '1091 Franco Compensatorio y 4530 HS. CAÍDAS no son ausencias del empleado (descanso compensatorio y horas caídas por la empresa): salen del 12 y se siguen comparando en el 10. Para volver a contarlos como ausencia, dejar la lista vacía: []. Confirmado por Guille el 07/12.',
        },
        hojas: [
          {
            hoja: '^novedades quincena$',
            tipo: 'ancho',
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { B: '^legajo$' },
            col_legajo: 'B',
            filas_no_datos: [{ columna: 'C', patron: '^total' }],
            columnas_informativas: {
              C: 'nombre',
              F: 'desglose (A) del total de horas extras al 50 % de la columna E',
              W: 'desglose (B) del total de horas extras al 50 % de la columna E',
              Z: 'comentarios',
            },
            columnas_ausencia: ['N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U'],
            unidad: 'horas',
            unidades: { Y: 'pesos' },
          },
        ],
      },
      {
        nombre: 'Novedades mensuales de planta (ancho, códigos en la fila 3)',
        archivo: 'novedades',
        criterios: {
          no_son_ausencia: [1091, 4530],
          _no_son_ausencia: '1091 Franco Compensatorio y 4530 HS. CAÍDAS no son ausencias del empleado (descanso compensatorio y horas caídas por la empresa): salen del 12 y se siguen comparando en el 10. Para volver a contarlos como ausencia, dejar la lista vacía: []. Confirmado por Guille el 07/12.',
        },
        hojas: [
          {
            hoja: '^overtime & leave$',
            tipo: 'ancho',
            mes: {
              donde: 'celda',
              celda: 'A2',
              patron: '^horas del mes',
              como_se_dedujo: 'Noviembre de 2026: A2 dice \'HORAS DEL MES Noviembre 2026 (16/10/2026 AL 15/11/2026)\'. Se toma el mes escrito con nombre, no las fechas del paréntesis.',
            },
            fila_codigos: 3,
            fila_encabezados: 4,
            encabezados: { A: '^legajo$' },
            col_legajo: 'A',
            columnas_informativas: { B: 'nombre', R: 'comentarios' },
            columnas_ausencia: ['K', 'L', 'M', 'N', 'O'],
          },
        ],
      },
      {
        nombre: 'Planilla de novedades mensual confidencial (hojas Ausentismos y Conceptos)',
        archivo: 'novedades',
        hojas: [
          {
            hoja: '^ausentismos$',
            tipo: 'ancho',
            mes: {
              donde: 'celda',
              celda: 'B3',
              patron: '^proceso',
              como_se_dedujo: 'Noviembre de 2026: B3 dice \'Proceso: 2026_11_M\' (y F4/F5, fecha de inicio y de fin, son 01/11 y 30/11).',
            },
            fila_codigos: 6,
            fila_encabezados: 9,
            encabezados: { B: '^legajo$' },
            col_legajo: 'B',
            filas_no_datos: [{ columna: 'C', patron: '^total' }],
            columnas_informativas: { C: 'nombre' },
            columnas_ausencia: ['D', 'E', 'F', 'G', 'H', 'I', 'J'],
            unidad: 'días',
          },
          {
            hoja: '^conceptos$',
            tipo: 'ancho',
            fila_codigos: 8,
            fila_encabezados: 9,
            encabezados: { B: '^legajo$' },
            col_legajo: 'B',
            filas_no_datos: [{ columna: 'C', patron: '^total' }],
            columnas_informativas: { C: 'nombre' },
          },
        ],
      },
    ],
  },
  CAMPARI: {
    criterios: {
      leer_debajo_del_total: true,
      _leer_debajo_del_total: 'La hoja del mes trae empleados debajo de las filas de total (en noviembre de 2026, tres legajos que ya estaban de baja). Se siguen leyendo y controlando, y el hallazgo dice \'fila debajo del total de la planilla\'. Como los tres son baja de antes del período, sale con sugerido \'explicado\' y el texto \'no aplica a esta liquidación: el legajo es baja del <fecha>\'; un legajo activo debajo del total seguiría \'a_revisar\'. Con false esas filas no se leen y la nota dice cuáles son. Confirmado por Guille el 05/12.',
    },
    formatos: [
      {
        nombre: 'Novedades del mes, efectivos (ancho, códigos en la fila 1)',
        archivo: 'novedades',
        hojas: [
          {
            hoja: '^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)$',
            tipo: 'ancho',
            mes: {
              donde: 'nombre_hoja',
              como_se_dedujo: 'La hoja principal lleva el nombre del mes (NOVIEMBRE en la planilla de noviembre de 2026). No dice el año.',
            },
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { B: '^leg' },
            col_legajo: 'B',
            valores_texto: { SI: 'marca', NO: 'nada', X: 'nada' },
            _valores_texto: 'Columnas 311 y 312 (asistencia y puntualidad perfecta): en noviembre de 2026 los 37 y 34 legajos con SI son exactamente los que tienen el concepto cargado con valor 1; ninguno de los que tienen X o NO lo tiene cargado.',
            columnas_informativas: {
              A: 'número de empleado del cliente (CID)',
              C: 'centro de costo',
              E: 'ID del cliente',
              F: 'nombre',
              G: 'código de vendor',
              AM: 'observaciones',
            },
            columnas_ausencia: ['H', 'J', 'K', 'M'],
          },
          {
            hoja: '^descuento be[bv]idas$',
            opcional: true,
            tipo: 'ancho',
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { A: '^leg' },
            col_legajo: 'A',
            columnas_informativas: { B: 'nombre' },
          },
          {
            hoja: '^bono productividad$',
            opcional: true,
            tipo: 'ancho',
            fila_codigos: 1,
            fila_encabezados: 2,
            encabezados: { C: '^leg' },
            col_legajo: 'C',
            columnas_informativas: { A: 'número de empleado del cliente (CID)', B: 'nombre' },
          },
          {
            hoja: '^vacaciones$',
            opcional: true,
            tipo: 'ancho',
            rango_columnas: 'B:D',
            fila_encabezados: 3,
            encabezados: { B: '^leg' },
            col_legajo: 'B',
            columnas: {
              D: {
                concepto: 3550,
                encabezado: '^dias a gozar$',
                como_se_dedujo: 'La hoja no trae código. Probado con noviembre de 2026: las 25 filas coinciden legajo por legajo y valor por valor con el concepto 3550 (Unidades vacaciones para pago) cargado en el mes, y son los 25 legajos que lo tienen cargado. Ningún otro concepto coincide.',
              },
            },
            columnas_informativas: { C: 'nombre' },
            columnas_ausencia: ['D'],
            unidad: 'días',
          },
          {
            hoja: '^vacaciones$',
            opcional: true,
            tipo: 'ancho',
            rango_columnas: 'G:J',
            fila_encabezados: 3,
            encabezados: { G: '^legajo$' },
            col_legajo: 'G',
            columnas: {
              J: {
                concepto: 8005,
                encabezado: '^descuento$',
                como_se_dedujo: 'La hoja no trae código. Probado con noviembre de 2026: las 6 filas coinciden legajo por legajo y valor por valor con el concepto 8005 cargado en el mes, y son los 6 legajos que lo tienen cargado. Ningún otro concepto coincide.',
              },
            },
            columnas_informativas: { H: 'nombre', I: 'días solicitados (los días ya están en la tabla de la izquierda)' },
            unidad: 'pesos',
          },
          {
            hoja: '^varios$',
            opcional: true,
            tipo: 'ancho',
            rango_columnas: 'M:R',
            fila_codigos: 12,
            fila_encabezados: 13,
            encabezados: { O12: '^8500$', O13: '^descuento$' },
            _encabezados: 'Bloque suelto de la hoja Varios: el código 8500 está escrito arriba de la columna O y el legajo en la columna M, sin título. Si el bloque cambia de lugar, la hoja no se reconoce y se avisa.',
            col_legajo: 'M',
            columnas: {
              N: {
                concepto: 1999,
                como_se_dedujo: 'La columna no tiene título ni código (por eso no lleva \'encabezado\' para verificar). Probado con noviembre de 2026: las 6 filas del bloque (14 a 19, Commitment Bonus) coinciden legajo por legajo y valor por valor con el concepto 1999 cargado en el mes, y son los 6 legajos que lo tienen cargado. Ningún otro concepto coincide 6 de 6. Es el monto bruto que nombra el texto de la columna B de la misma fila; la columna O (8500) es el 70 % de esta.',
              },
            },
            columnas_informativas: {
              P: 'sin título: parte del bono sin SAC (en noviembre de 2026, P + Q = R en las 6 filas; no coincide con ningún concepto cargado)',
              Q: 'sin título: SAC sobre la columna P (Q = P / 12 en las 6 filas; no coincide con ningún concepto cargado)',
              R: 'sin título: total P + Q, igual a la columna N en las 6 filas (el mismo 1999; si se leyera también, se sumaría dos veces)',
            },
          },
        ],
      },
    ],
  },
  GSMA: {
    formatos: [
      {
        nombre: 'GSMA AR inputs (ancho, sin códigos, con el Employee ID del cliente)',
        archivo: 'inputs',
        hojas_ignoradas: [
          { hoja: '^hoja1$', porque: 'La carga que arma el analista (legajo de Meta4, código 4013 y valor): repite los importes de teletrabajo de la Input Sheet, no trae novedades propias.' },
        ],
        _estado: 'Armado el 06/12/2026 por pedido de Guille; el 07/12/2026 se sumaron las columnas en dólares (K y L) con el tipo de cambio de la misma planilla. Probado en una carpeta de prueba con una tabla de equivalencia DE PRUEBA (no es dato de Meta4). Con los datos reales de hoy no corre: falta la columna ID_LEGAJO_SAP en fases_alta.csv (ver _GSMA_pendiente).',
        hojas: [
          {
            hoja: '^input sheet$',
            tipo: 'ancho',
            mes: {
              donde: 'celda',
              celda: 'A2',
              como_se_dedujo: 'Noviembre de 2026: A1 dice \'Argentina\' y A2 trae la fecha 01/11/2026 (el primer día del mes de la planilla).',
            },
            fila_encabezados: 3,
            encabezados: { A: '^employee id$', E: '^teletrabajo' },
            col_legajo: 'A',
            equivalencia_legajo: {
              tabla: 'legajo_sap',
              col_clave: 'ID_LEGAJO_SAP',
              col_legajo: 'ID_EMPLEADO',
              origen_meta4: 'M4T_EMPLEADOS.EMISION_ST',
              de_donde: 'El Employee ID de la planilla (6 dígitos) no es el legajo de Meta4 (4 dígitos). En GSMA no está en M4T_FASES_ALTA.ID_LEGAJO_SAP (como en Piano) sino en M4T_EMPLEADOS.EMISION_ST. El portero lo baja como legajo_sap.csv (columnas ID_EMPLEADO, ID_SOCIEDAD, FEC_ALTA_EMPLEADO, ID_LEGAJO_SAP; el origen por cliente está en clientes-extraccion.json, \'legajo_cliente\'). Comprobado el 07/12/2026 con el paquete GSMA 2026-11 Mensual v4: los 11 Employee ID de la planilla de noviembre tienen legajo. Se lee de legajo_sap.csv en cada corrida.',
            },
            tipo_de_cambio: {
              celda: 'J16',
              rotulo: 'I16',
              patron: '^uss$',
              como_se_dedujo: 'Noviembre de 2026 (mirado el 07/12/2026): J16 trae el número del tipo de cambio, I16 dice \'uss\' y las dos celdas de al lado son las fórmulas K16 = K8 × J16 y L16 = L4 × J16, es decir los dólares de las columnas K y L pasados a pesos. La fila 16 no tiene Employee ID. El número no se escribe acá: se lee de J16 en cada corrida. Si un mes la celda cambia de lugar, el rótulo de I16 deja de coincidir, las columnas en dólares no se comparan y sale un aviso. Confirmado por Guille el 07/12/2026: se compara con el tipo de cambio que trae la misma planilla.',
            },
            columnas: {
              K: {
                concepto: 1062,
                encabezado: '^director allowance \\(usd\\)$',
                factor: 'tipo_de_cambio',
                como_se_dedujo: 'La hoja no trae código y la columna viene en dólares. Noviembre de 2026: lo cargado en el 1062 (2 legajos) es el importe en dólares por el tipo de cambio de J16. Confirmado por Guille el 07/12/2026 (K Director Allowance → 1062, convertido con el tipo de cambio de la planilla). Falta la prueba legajo por legajo con la equivalencia real: revisar cuando llegue la columna.',
              },
              L: {
                concepto: 3000,
                encabezado: '^commission \\(in usd\\)$',
                factor: 'tipo_de_cambio',
                como_se_dedujo: 'La hoja no trae código y la columna viene en dólares. Noviembre de 2026: lo cargado en el 3000 (1 legajo) es el importe en dólares por el tipo de cambio de J16. Confirmado por Guille el 07/12/2026 (L Commission → 3000, convertido con el tipo de cambio de la planilla). Falta la prueba legajo por legajo con la equivalencia real: revisar cuando llegue la columna.',
              },
              E: {
                concepto: 4013,
                encabezado: '^teletrabajo',
                como_se_dedujo: 'La hoja no trae código. Noviembre de 2026: los 11 importes de la columna son, como conjunto, los 11 valores del 4013 cargados en val_incidencia en el mes (11 legajos, vigencia del 25/11/2026), y la Hoja1 del mismo libro (la carga armada por el analista: legajo de Meta4, código 4013 y valor) trae esos 11 importes en el mismo orden de filas que la Input Sheet. El otro concepto cargado en los 11 (8450) tiene otros importes. Falta la prueba legajo por legajo, que necesita la equivalencia real: revisar cuando llegue la columna.',
              },
            },
            columnas_informativas: { B: 'nombre', C: 'centro de costo', D: 'comentarios (texto libre)' },
            _sin_mapear: 'K Director Allowance (USD) y L Commission (in USD) ya se comparan desde el 07/12/2026 (ver \'tipo_de_cambio\' y \'columnas\'). Las demás columnas con título (F a J, M a S, U, V, y las fechas y días de vacaciones y enfermedad W a AB) no traen datos en noviembre de 2026: sin concepto; si un mes traen datos, salen como aviso. Ojo: F, I, M, N y V también dicen USD en el título; no están mapeadas (sin datos no se pudo probar contra qué concepto van) y no se convierten.',
            unidad: 'pesos',
          },
        ],
      },
    ],
  },
  PIANO: {
    criterios: {
      comparar_fechas_ausencia: false,
      _comparar_fechas_ausencia: 'Meta4 guarda la novedad con vigencia de un solo día (la fecha de la novedad, no el período de la ausencia), así que comparar el desde y el hasta de la planilla daría un hallazgo todos los meses. Se compara la cantidad de días y las fechas de la planilla van a la nota como dato. Con true se vuelven a comparar las fechas. Desde el 07/12 es también el valor general para todos los clientes (confirmado por Guille: "lo importante es la cantidad"); se deja escrito acá por el motivo propio de Piano.',
    },
    formatos: [
      {
        nombre: 'Novedades Piano (ancho, sin códigos: columnas mapeadas a mano con prueba)',
        archivo: 'novedades',
        mes: {
          donde: 'nombre_archivo',
          como_se_dedujo: 'Las hojas NOVEDADES y VACACIONES no dicen el mes en una celda fija; el archivo se llama \'novedades piano november 2026\'.',
        },
        hojas_ignoradas: [
          { hoja: '^feriados$', porque: 'El detalle de los feriados trabajados: trae los mismos días que la columna L de la hoja NOVEDADES.' },
          { hoja: '^bono$', porque: 'La cuenta del bono con el SAC (el 3119): el importe sale de la columna H de la hoja NOVEDADES.' },
        ],
        hojas: [
          {
            hoja: '^novedades$',
            tipo: 'ancho',
            fila_encabezados: 1,
            encabezados: { A: '^employee number$' },
            col_legajo: 'A',
            equivalencia_legajo: {
              hoja: '^salarios$',
              col_clave: 'A',
              col_legajo: 'R',
              fila_desde: 2,
              de_donde: 'El número de empleado del cliente (Employee Number) no es el legajo de Meta4. La equivalencia está anotada en la misma planilla: hoja SALARIOS, columna A (Employee Number) y columna R (sin título, legajo de Meta4 de 4 dígitos). En noviembre de 2026 trae los 21 empleados de la hoja NOVEDADES y los 21 legajos están en empleados.csv.',
            },
            columnas: {
              M: {
                concepto: 2149,
                encabezado: '^bono transporte$',
                como_se_dedujo: 'Noviembre de 2026: los 5 legajos con importe en la columna son los 5 que tienen cargado el 2149 (precio Bono Transporte) en el mes, con el mismo valor. Ningún otro concepto coincide.',
              },
              I: {
                concepto: 3139,
                encabezado: '^on call',
                como_se_dedujo: 'Noviembre de 2026: el único legajo con importe en la columna es el único con el 3139 (Precio Bono discrecional) cargado en el mes, con el mismo valor. Es un solo caso: volver a mirar cuando haya más.',
              },
              N: {
                concepto: 3550,
                encabezado: '^vacaciones$',
                como_se_dedujo: 'Noviembre de 2026: el único legajo con días en la columna es el único con el 3550 (Unidades vacaciones para pago) cargado en el mes, con el mismo valor. Es un solo caso: volver a mirar cuando haya más.',
              },
              L: {
                concepto: 4450,
                encabezado: '^feriado trabajado \\(hs\\)$',
                factor: '1/8',
                _factor: 'Cuenta específica del cliente, deducida de los datos (no sale de una regla escrita): queda, y la nota del control 10 la marca así. Confirmado por Guille el 05/12 ("hay que aplicar esa regla para ese cliente").',
                como_se_dedujo: 'Noviembre de 2026: los 4 legajos con horas en la columna son los 4 con el 4450 (Número de días Feriados) cargado en el mes, y en los 4 lo cargado es las horas dividido 8 (16 horas = 2 días, 8 horas = 1 día). La hoja FERIADOS de la misma planilla trae esos mismos días. No es valor por valor: es horas / 8.',
              },
              H: {
                concepto: 3119,
                encabezado: '^bono$',
                factor: '13/12',
                _factor: 'Cuenta específica del cliente, deducida de los datos (no sale de una regla escrita): queda, y la nota del control 10 la marca así. Confirmado por Guille el 05/12 ("hay que aplicar esa regla para ese cliente").',
                como_se_dedujo: 'Noviembre de 2026: los 5 legajos con importe en la columna son los 5 con el 3119 (Precio Bono especial) cargado en el mes, y en los 5 lo cargado es el importe más el SAC (importe por 13/12). La hoja BONO de la misma planilla hace esa cuenta y la rotula \'conc 3119\'. No es valor por valor: un bono que no lleve SAC adicional va a salir como diferencia.',
              },
            },
            columnas_informativas: {
              B: 'nombre',
              C: 'departamento',
              D: 'fecha de alta (no es una novedad de val_incidencia)',
              E: 'fecha de baja (no es una novedad de val_incidencia)',
              O: 'fechas de las vacaciones en texto (las fechas se leen de la hoja VACACIONES)',
              Q: 'cambio de puesto (texto)',
              R: 'marca de ajuste de salario (texto \'si\': el sueldo no se carga por val_incidencia)',
              S: {
                que_es: 'retroactivo de octubre del aumento de sueldo: no es una novedad de val_incidencia',
                encabezado: '^extra salary$',
                en_nota: 'retroactivo de octubre del aumento de sueldo, no se compara (confirmado por Guille el 06/12/2026)',
                como_se_dedujo: 'Noviembre de 2026: (1) en la misma planilla, la columna S es igual a la columna O \'Retro Oct amount\' de la hoja SALARIOS en los 13 legajos; (2) en Meta4 los 13 tienen el sueldo (1002 Precio Sueldo) cargado en val_fase_alta con vigencia desde el 01/10/2026 y una paga de noviembre con imputación octubre donde el 1003 Sueldo básico es exactamente el importe de la columna S, 13 de 13, y ningún legajo sin Extra Salary tiene esa paga; (3) ninguna carga de val_incidencia coincide (ni exacto ni por 13/12, 12/13, 1/12 o 1/13). Confirmado por Guille el 06/12/2026 ("dejalo como informativo"): no sale como aviso ni como hallazgo; la nota del control 10 dice cuántos legajos la traen.',
              },
            },
            _sin_mapear: 'Quedan sin concepto porque no se pudo probar con los datos: F Adicional Fijo, G Bono Extraordinario (neto), J Horas extras 50%, K Horas extras 100% y P Leave of Absence (sin datos en noviembre de 2026). Si un mes traen datos, salen como aviso: no se les inventa un concepto.',
            _extra_salary: 'S Extra Salary es columna informativa desde el 06/12/2026 (confirmado por Guille: "dejalo como informativo"); el porqué y la evidencia están en \'columnas_informativas\'. Buscado el 05/12/2026: el manual de procedimientos de Piano (v6) dice que los ajustes se liquidan por \'Retroactividad manual\'; ningún documento nombra \'Extra Salary\'; las planillas de agosto, septiembre y octubre de 2026 no traen la columna. Este control compara contra lo CARGADO en val_incidencia y el retroactivo no se carga ahí: por eso no se compara. Controlarlo contra lo liquidado en la paga retroactiva sería otro control: no está pedido.',
            columnas_ausencia: ['N', 'P'],
          },
          {
            hoja: '^vacaciones$',
            opcional: true,
            tipo: 'largo',
            solo_fechas: true,
            ausencia: true,
            concepto_fijo: 3550,
            fila_encabezados: 1,
            encabezados: { A: '^employee number$', E: '^fecha inicio$', F: '^fecha final' },
            col_legajo: 'A',
            col_valor: 'C',
            col_desde: 'E',
            col_hasta: 'F',
            unidad: 'días',
            equivalencia_legajo: { hoja: '^salarios$', col_clave: 'A', col_legajo: 'R', fila_desde: 2 },
          },
        ],
      },
    ],
  },
};
