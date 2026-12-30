// axton.js — La Guía de los controles que leen archivos de Axton. Forma de cada entrada: ../content.js.

export const GUIDE_AXTON = {
  acreditaciones_reporte: {
    crosses: {
      sentence: 'Ordena el archivo de Acreditaciones de Axton en una lista por cada pago al banco y marca lo que hay que revisar antes de pagar.',
      a: { name: 'Acreditaciones', detail: 'Axton (contacred), una fila por legajo y liquidación' },
      b: null,
      key: 'Tipo de liquidación y fecha',
      compares: ['Listas contra el TOTAL GENERAL', 'Listados sin fecha', 'Filas sin importe', 'Importes en cero o negativos', 'Acreditaciones repetidas', 'CBU vacío o incompleto', 'CBU compartido entre legajos'],
      output: 'Excel para Finanzas: una hoja por lista más la hoja CONTROL con los totales',
    },
    screens: ['download', 'files', 'config', 'export'],
    config: { panel: 'Opciones del reporte', fields: ['Separar las listas por empresa'] },
    example: {
      title: 'Las listas del mes y lo que falta resolver',
      columns: ['Lista', 'Liquidación', 'Fecha de acreditación', 'Total', 'Alertas'],
      rows: [
        { cells: ['1', 'Anticipos de sueldo', '14/08/2026', '500.000', '0'], state: 'ok' },
        { cells: ['2', 'Mensual', '31/08/2026', '12.000.000', 'CBU inválido: 1'], state: 'diff' },
        { cells: ['SIN ASIGNAR', 'Liquidación Final', 'sin fecha', '1.500.000', 'Sin asignar'], state: 'warn' },
      ],
      reading: 'La lista de mensuales tiene un CBU para corregir. La liquidación final vino sin fecha de acreditación y espera que se la pongas. Las tres suman 14 millones, igual que el TOTAL GENERAL de Axton.',
    },
    onDiff: [
      'Si dice que no cierra contra el TOTAL GENERAL de Axton, no mandes ninguna lista: volvé a bajar el archivo. Si dice que no se pudo cerrar, al archivo le falta esa fila («Total General» o «Total») o no se puede leer: comparalo a mano.',
      'Si hay grupos sin fecha, asignala en el recuadro de arriba del resultado y bajá el Excel en ese momento: la fecha no queda guardada con la corrida. El grupo va a la lista de ese tipo y fecha, o arma una nueva.',
      'Abrí la ficha de cada lista marcada: dice en qué legajo está la alerta. El CBU o el importe se corrige en Axton y se vuelve a bajar el archivo.',
      'Antes de mandar el Excel, fijate que no tenga la hoja SIN ASIGNAR: la app lo descarga igual aunque queden grupos sin fecha.',
    ],
    limits: [
      'No cruza contra el Tabulado: dice que la plata está bien repartida, no que el neto de cada uno sea el correcto.',
      'La fecha que falta se completa sola si las filas del mismo listado tienen una sola fecha. Si la fila no trae número de listado, toma la fecha de su mismo tipo de liquidación, si es una sola: revisala.',
      'Las alertas y la cantidad de empleados se ven en la pantalla. El Excel no las lleva, porque lo recibe Finanzas.',
      'Un importe que no se puede leer entra marcado y no suma. Si el archivo parece de otro mes, por el texto de la liquidación o por las fechas, avisa. En los dos casos arma el Excel igual y no sale en verde.',
    ],
  },

  acumuladores_ganancias: {
    crosses: {
      sentence: 'Junta los acumuladores de Axton de cada mes, calcula el SAC teórico de los legajos del último mes y arma el archivo mensual de Ganancias.',
      a: { name: 'Acumuladores', detail: 'Axton (repacumuladores), uno por mes, con los valores del mes pegados' },
      b: null,
      key: 'Legajo',
      compares: ['SAC teórico calculado', 'SAC teórico negativo', 'Meses que faltan', 'Doceava atípica', 'DATOS contra el archivo crudo', 'Sin movimiento en el mes', 'CUIL faltante', 'Legajos que faltan en el último'],
      output: 'Excel con dos hojas: la del mes de proceso y DATOS, con el acumulado del año',
    },
    screens: ['config', 'download', 'files', 'export'],
    config: {
      panel: 'Régimen y códigos de acumulador',
      fields: ['RG 4030 (semestral)', 'RG 4003 (año calendario)', 'Códigos de acumulador (avanzado)'],
    },
    example: {
      title: 'De dónde sale el SAC teórico',
      columns: ['Empleado', 'Doceava de julio', 'Doceava de agosto', 'SAC teórico'],
      rows: [
        { cells: ['ERVITI WALTER', '80.000', '80.000', '160.000'], state: 'ok' },
        { cells: ['PALACIO RODRIGO', 'sin dato', '90.000', '90.000'], state: 'warn' },
        { cells: ['SILVA SANTIAGO', '10.000', '-40.000', '-30.000'], state: 'diff' },
      ],
      reading: 'El SAC teórico es la suma de las doceavas. Palacio no liquidó en julio, así que quedó con un solo mes. A Silva le dio negativo: en agosto las deducciones superaron a lo gravado.',
    },
    onDiff: [
      'Si avisa que faltan o sobran meses, revisá primero el régimen elegido y el período que le quedó a cada archivo.',
      'SAC teórico negativo: abrí la ficha, mirá qué mes tiene la doceava en negativo y revisá las deducciones de ese mes en Axton.',
      'SAC teórico armado con menos meses: el archivo de ese mes está subido, pero el legajo no trae valores ahí. Si no es un alta o una licencia, revisalo en Axton. Si lo que falta es un archivo, lo dice el aviso de arriba.',
      'Doceava atípica: compará ese mes con los otros y buscá un retroactivo o una liquidación extra. Con sólo dos meses la app señala siempre el más bajo, así que el importe raro puede estar en el otro.',
    ],
    limits: [
      'El período de cada archivo se propone por la fecha en que se bajó, que puede no ser el mes de los datos. Si ya lo tiene otro archivo, queda vacío. Un mes mal puesto cambia el cálculo.',
      'No corre si faltan los valores del mes, con dos archivos del mismo mes, ni con uno en dos meses. Si son de empresas distintas, tildá en uno «Es del mismo mes, pero de otra empresa»: el mismo legajo en las dos cuenta como dos personas.',
      'No calcula el impuesto ni controla topes. Al Excel van sólo los legajos del último mes. Quien estaba en un mes anterior del año y no en el último sale nombrado con sus acumulados y deja el control en amarillo, aunque sea una baja.',
      'Compara el TOTAL de DATOS contra las filas del archivo: dice si la app leyó bien, no si Axton calculó bien. Con un importe que no se puede leer, el concepto y el SAC teórico salen vacíos y el legajo queda «Sin comparar».',
      'Que un egresado esté en el archivo depende de cómo se emitió en Axton. Si falta y está bien, tocá «Aceptar» en «Avisos que podés aceptar»: deja de contar para el color hasta fin de año.',
    ],
  },

  novedades_importador: {
    crosses: {
      sentence: 'Convierte la planilla de novedades del cliente en el importador de Axton y muestra qué entra y qué queda afuera.',
      a: { name: 'Planilla de novedades', detail: 'Del cliente. Si hay una por unidad organizativa, van todas juntas' },
      b: { name: 'Importador F2 ya armado (opcional)', detail: 'El que se armó a mano, para comparar' },
      key: 'Legajo y código de concepto',
      compares: ['Cantidad', 'Importe', 'Novedades que faltan de un lado', 'Columnas sin código', 'Filas sin legajo', 'Valores que no son un número'],
      output: 'Importador F2_Consolidada en Excel, listo para subir a Axton: uno por unidad organizativa',
    },
    screens: ['files', 'config', 'files', 'result', 'export'],
    config: {
      panel: 'Conceptos y unidad organizativa del importador',
      fields: ['Nº y nombre de la unidad organizativa', 'Código de concepto', 'No va al importador', 'Qué hacer con cada concepto'],
    },
    example: {
      title: 'Contra el importador que ya estaba armado',
      columns: ['Empleado', 'Concepto', 'Generado', 'Importador armado', 'Δ importe'],
      rows: [
        { cells: ['LUCCHETTI CRISTIAN', 'Premio', '50.000', '50.000', '0'], state: 'ok' },
        { cells: ['ERVITI WALTER', 'Premio', '80.000', '60.000', '+20.000'], state: 'diff' },
        { cells: ['URZI AGUSTIN', 'Adicional', '30.000', 'no está', 'falta de un lado'], state: 'warn' },
      ],
      reading: 'La diferencia es lo que arma la app menos lo que ya estaba armado. A Erviti le cargaron 20.000 de menos a mano. El adicional de Urzi está en la planilla del cliente y no llegó al importador.',
    },
    onDiff: [
      'Empezá por «Qué quedó afuera del importador», en «Planilla completa». Si es una columna sin código, volvé al Paso 2 y ponele el código o marcala como que no va. Con el importador ya armado cargado, la app te lo propone.',
      'Un valor que no se pudo leer o una fila sin legajo se corrige en la planilla: el resultado dice la columna y la fila. Un total al pie se reconoce solo y no molesta.',
      'Si una novedad está en la planilla y no en el importador armado, confirmá si la sacaron a propósito. Si no, falta cargarla.',
      'Si dice que el importador no cuadra contra la planilla, no lo subas a Axton.',
    ],
    limits: [
      'No mira si la novedad se liquidó. Un número solo viaja como cantidad: si es plata, marcalo como importe en el Paso 2. Desde 1.000 te avisa; por debajo, no.',
      'Sin el importador ya armado no compara nada. Genera el archivo y, si nada quedó afuera, el control sale en verde: ese verde no dice que la carga esté bien.',
      'Si algo quedó afuera, no sale en verde. Lo que no es un número claro no se convierte: un #N/D, «5 HS 100%» o «USD 500» quedan afuera y se listan para que los cargues a mano.',
      'El período es el que elegiste en la app. La fecha escrita en la planilla puede ser la de una plantilla vieja.',
      'Un empleado en dos filas suma sus novedades: una cargada dos veces sale al doble. Dos importes distintos del mismo concepto no viajan y se listan. Dos columnas con el mismo código, o un legajo en dos planillas, no salen en verde.',
    ],
  },

  novedades_liquidacion: {
    crosses: {
      sentence: 'Compara lo que se pidió liquidar con lo que se liquidó, legajo por legajo y concepto por concepto.',
      a: { name: 'Importador de novedades', detail: 'El que se subió a Axton. Si hay uno por unidad organizativa, van todos juntos' },
      b: { name: 'Tabulado y Totales de Concepto', detail: 'Axton, todas las liquidaciones del mes sumadas por legajo' },
      key: 'Legajo y código de concepto',
      compares: ['Cantidad', 'Importe', 'Pedido y no liquidado', 'Liquidado sin novedad', 'Período de Tabulado y Totales'],
      output: null,
    },
    screens: ['files', 'files', 'files', 'config', 'result'],
    config: {
      panel: 'Conceptos que no se comparan',
      fields: ['Otra unidad: no comparar', 'No llega a la liquidación'],
    },
    example: {
      title: 'Lo pedido contra lo liquidado',
      columns: ['Empleado', 'Concepto', 'Novedad', 'Liquidación', 'Δ importe'],
      rows: [
        { cells: ['SILVA SANTIAGO', 'Premio', '50.000', '50.000', '0'], state: 'ok' },
        { cells: ['URZI AGUSTIN', 'Premio', '80.000', '60.000', '+20.000'], state: 'diff' },
        { cells: ['DATOLO JESUS', 'Adicional', '30.000', 'no se liquidó', 'no se comparó'], state: 'warn' },
        { cells: ['CARRANZA JULIAN', 'Horas extra', '10 horas', 'sin cantidad', 'no se comparó'], state: 'warn' },
      ],
      reading: 'La diferencia es novedad menos liquidación: a Urzi le liquidaron 20.000 menos de lo pedido. El adicional de Datolo se pidió y no se liquidó. Las horas de Carranza no se pudieron comparar.',
    },
    onDiff: [
      'Empezá por «Con diferencia»: la ficha muestra lo pedido, lo liquidado y de qué archivo salió. Con signo más se liquidó de menos; con signo menos, de más.',
      'Pedido y no liquidado: está en «Sin comparar». Fijate si el legajo tuvo liquidación en el mes y si la novedad se importó en Axton.',
      'Liquidado sin novedad: puede ser una carga hecha directo en Axton. Confirmá quién la pidió. Si son todos los de una unidad organizativa, falta cargar su importador.',
      'Si un concepto entero no se puede comparar, mirá si viene en otra unidad o si es informativo y marcalo en el Paso 2.',
    ],
    limits: [
      'Sólo mira los conceptos que trae el importador. Un concepto liquidado que nadie pidió para ningún legajo no aparece.',
      'Si una novedad del cliente nunca llegó al importador, acá no se ve: eso lo muestra el Importador de Novedades.',
      'Lo que quedó sin comparar no deja salir en verde: un valor ilegible, una fila sin legajo, una columna sin código o una medida que no está en los dos lados. Lo que marcaste en el Paso 2 no cambia el color.',
      'No convierte horas en días. Si el Tabulado viene sólo con importes, usa las cantidades de Totales de Concepto si las trae; si no, quedan sin comparar.',
      'Si el Tabulado o el Totales son de otro mes, o no tienen ningún legajo del importador, avisa, corre igual y no sale en verde. El importador no dice de qué mes es: fijate vos.',
    ],
  },

  pop_variaciones: {
    crosses: {
      sentence: 'Compara el valor hora de cada legajo entre dos quincenas y arma el reporte de variaciones para Recursos Humanos del cliente.',
      a: { name: 'Tabulado de la quincena anterior', detail: 'Axton, con cantidad e importe por concepto' },
      b: { name: 'Tabulado de la quincena actual', detail: 'Axton, el mismo reporte de la quincena siguiente' },
      key: 'Legajo',
      compares: ['Valor hora', 'Cambio de CBU', 'Altas', 'Bajas', 'Neto contra el reporte de Axton', 'Horas contra el TOTAL GENERAL'],
      output: 'Reporte de variaciones en Excel, una fila por legajo',
    },
    screens: ['download', 'files', 'config', 'files', 'export'],
    config: { panel: 'Concepto del valor hora', fields: ['Código del concepto de horas normales'] },
    example: {
      title: 'La variación, controlada contra Axton',
      columns: ['Empleado', 'VH anterior', 'VH actual', 'Variación', 'vs Axton'],
      rows: [
        { cells: ['ERVITI WALTER', '5.000', '5.500', '+500', 'ok'], state: 'ok' },
        { cells: ['PALACIO RODRIGO', 'sin dato', '4.800', 'sin dato', '2 difs'], state: 'diff' },
        { cells: ['SILVA SANTIAGO', '4.500', '4.500', '0', 'no está en Axton'], state: 'warn' },
      ],
      reading: 'El valor hora de Erviti subió 500, un diez por ciento, y coincide con Axton. Palacio no tuvo horas en la quincena anterior: queda sin dato, y difieren el valor hora y el MOD. Silva no está en el reporte de Axton.',
    },
    onDiff: [
      'Mirá primero los chequeos del Resumen: que los dos Tabulados estén en orden y que las horas cierren contra el total del archivo.',
      'Las diferencias contra Axton están en el Resumen, con el campo y los dos valores, sólo para los primeros 12 legajos. Del resto, la Planilla dice cuántos campos difieren: comparalos a mano.',
      'Si difiere sólo el valor hora o el MOD de un legajo sin horas en una quincena, puede ser que Axton use el valor hora de la ficha. Confirmalo en Axton. Si difiere el neto o el CBU, revisalo igual.',
      'Si la diferencia está en muchos legajos, revisá el código del concepto de horas normales en el Paso 2.',
    ],
    limits: [
      'Sin el reporte de variaciones de Axton no controla nada: arma el archivo y los legajos salen en «Sin comparar».',
      'Con el reporte de Axton, el legajo que está en un solo archivo queda «sin comparar»: no cuenta como diferencia, pero no sale en verde. Al que liquidó en una sola quincena se le compara ese valor hora, pero no el MOD ni la Baja.',
      'Alta y baja salen de las fechas de ingreso y egreso, no de en qué archivo está el legajo. Si está en una sola quincena se avisa, y se marca alta o baja sólo si la fecha cae en la quincena actual.',
      'El puesto no se genera ni se controla, porque no viene en el Tabulado. Los mensualizados sin horas normales salen sin valor hora.',
      'Los Tabulados tienen que ser .xlsx: el .xls que baja Axton no sirve en este control.',
    ],
  },

  piano_asiento: {
    crosses: {
      sentence: 'Arma el asiento de sueldos de Piano desde el Totales de Concepto y controla que el Debe y el Haber cierren.',
      a: { name: 'Totales de Concepto', detail: 'Axton, con los códigos de cuenta y todas las liquidaciones' },
      b: null,
      key: 'Cuenta, centro, función y depto.',
      compares: ['Debe contra Haber', 'Líneas sin función', 'Líneas sin departamento', 'Movimientos sin centro de costo', 'Filas sin cuenta contable', 'Cuentas con más de un nombre'],
      output: 'Asiento Piano en Excel, sin legajos ni nombres. Aparte, un respaldo para el equipo',
    },
    exportAs: 'Asiento Piano (.xlsx)',
    screens: ['download', 'config', 'result', 'export'],
    config: {
      panel: 'Tablas de Piano · Sector Interno y Calificación Profesional',
      fields: ['Sector Interno: da la función', 'Calificación Profesional: da el depto.'],
    },
    example: {
      title: 'Cierra, pero todavía no está para mandar',
      columns: ['Cuenta', 'Función', 'Departamento', 'Debe', 'Haber'],
      rows: [
        { cells: ['Sueldos', '05 Ventas', '02 Vendedor', '1.000.000', '0'], state: 'ok' },
        { cells: ['Horas extra', 's/código Logística', '03 Operario', '200.000', '0'], state: 'warn' },
        { cells: ['Sueldos a pagar', '00 Desconocido', 'vacío', '0', '1.200.000'], state: 'ok' },
      ],
      reading: 'El Debe y el Haber suman un millón doscientos mil, así que el asiento cierra. Pero el sector Logística no está en la tabla de Piano, y esa línea sale sin código de función.',
    },
    onDiff: [
      'Línea sin función o departamento: bajá de Axton la tabla que corresponda, reemplazala en «Tablas de Piano» y ejecutá de nuevo.',
      'Movimiento sin centro de costo: corregilo en Axton y volvé a bajar el Totales de Concepto.',
      'Filas sin importe: tienen sus dos cuentas y no entraron. El asiento cierra igual, pero está incompleto. Están en Planilla, solapa Excluidas: corregí el importe en el Totales, o confirmá que es cero.',
      'Si el Debe y el Haber no dan igual, no lo mandes y consultá: es un error de la app, no del archivo.',
    ],
    limits: [
      'Que cierre no prueba que las cuentas estén bien. Si el archivo es de otro mes, avisa y no sale en verde. Guardado de nuevo como .xlsx puede perder el período, y ahí no se compara: fijate en el Paso 2.',
      'Las filas sin cuenta no van al asiento y no cambian el color, porque casi siempre son cantidades o bases. El Resumen las lista por concepto: ahí se ve un concepto nuevo a medio configurar en Axton.',
      'Las cuentas que empiezan con 1, 2 o 3 llevan función 00 Desconocido y departamento vacío. Es la regla de Piano, no un faltante.',
      'Si bajaste el reporte sin «Liquidación: Todas», las provisiones no entran y el asiento cierra igual. En el Resumen mirá qué liquidaciones se incluyeron.',
    ],
  },

  gtn_gsma: {
    crosses: {
      sentence: 'Arma el informe Gross to Net de GSMA desde el Tabulado de Axton y controla el neto de cada empleado.',
      a: { name: 'Tabulado de Axton del mes', detail: 'Resumen de Liquidacion, con todos los conceptos' },
      b: { name: 'GTN del mes anterior', detail: 'De ahí salen Employee Number, centro de costo y sueldo en USD' },
      key: 'Nombre del empleado',
      compares: ['Net Pay contra ER Net Paid', 'Conceptos contra TOTAL GENERAL', 'Conceptos sin asignar', 'Empleados nuevos', 'Empleados que no vinieron', 'Nombres que no cruzaron', 'Premios con importe'],
      output: 'GTN en Excel con la hoja del PAF, y el PAF en PDF para firmar',
    },
    exportAs: 'GTN para GSMA (.xlsx)',
    stepConfig: { 2: { panel: 'Archivos', fields: ['Tipo de cambio del mes (ARS por USD)'] } },
    screens: ['download', 'files', 'config', 'config', 'export'],
    stepFiles: { 0: ['Tabulado de Axton del mes'] },
    config: {
      panel: 'Asignación de conceptos: Axton → GTN',
      fields: ['Columna del GTN de cada concepto', 'Fuera del GTN', 'Mail de contacto de activpayroll'],
    },
    example: {
      title: 'El neto de cada empleado',
      columns: ['Empleado', 'Gross Pay', 'Deducciones', 'ER Net Paid', 'Diferencia'],
      rows: [
        { cells: ['SANGUINETTI JAVIER', '2.000.000', '400.000', '1.600.000', '0'], state: 'ok' },
        { cells: ['ALBELLA GUSTAVO', '1.500.000', '250.000', '1.200.000', '+50.000'], state: 'diff' },
        { cells: ['FALCIONI JULIO CESAR', '1.800.000', '360.000', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'El neto es lo bruto menos las deducciones. A Albella le da 1.250.000 y Axton pagó 1.200.000: sobran 50.000. A Falcioni le falta el neto pagado en el Tabulado y no se pudo comparar.',
    },
    onDiff: [
      'Si el neto no cierra, abrí la ficha del empleado: lista cada código de Axton y a qué columna fue. Buscá uno en la columna equivocada o fuera del GTN.',
      'Si un concepto no suma igual que el TOTAL GENERAL, volvé a bajar el Tabulado antes de mandar nada.',
      'Empleado nuevo o que no cruzó: completá en el Excel el Employee Number, el centro de costo, la locación y el sueldo en USD. Quedan en amarillo.',
      'Si alguien del mes anterior no vino, confirmá que sea una baja: no se incluye en el GTN nuevo.',
    ],
    limits: [
      'El color mira el neto. Un empleado sin ER Net Paid, o un concepto que no cierra contra el TOTAL GENERAL, lo ponen en amarillo. Los demás avisos, como un Employee Number que falta, no lo cambian: leelos antes de mandar el archivo.',
      'No detecta un código en la columna equivocada si sigue siendo un haber, una deducción o una contribución: el neto da igual. Revisá en el Resumen «Cómo se armó cada columna del GTN».',
      'El cruce con el GTN anterior es por nombre, porque ese archivo no trae el número de Axton. Si hay dudas entre dos personas, no elige.',
      'El .xls de Axton se sube directo. Si la app avisa que no trae los datos, abrilo en Excel y guardalo como .xlsx.',
    ],
  },
};
