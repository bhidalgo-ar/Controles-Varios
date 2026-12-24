// axton.js — La Guía de los controles que leen archivos de Axton. Forma de cada entrada: ../content.js.

export const GUIDE_AXTON = {
  acreditaciones_reporte: {
    crosses: {
      sentence: 'Ordena el archivo de Acreditaciones de Axton en una lista por cada pago al banco, y controla que las listas sumen lo mismo que el archivo.',
      a: { name: 'Acreditaciones', detail: 'Axton (contacred), una fila por legajo y liquidación' },
      b: null,
      key: 'Tipo de liquidación y fecha',
      compares: ['Total contra el archivo', 'Listados sin fecha', 'Filas sin importe', 'Importes en cero o negativos', 'Acreditaciones repetidas', 'CBU vacío o incompleto', 'CBU compartido entre legajos'],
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
      reading: 'La lista de mensuales tiene un CBU para corregir. La liquidación final vino sin fecha de acreditación y espera que se la pongas. Las tres suman 14 millones, igual que el archivo de Axton.',
    },
    onDiff: [
      'Si dice que el reporte no cierra contra el archivo de Axton, no mandes ninguna lista: esa diferencia va primero.',
      'Si hay grupos sin fecha, asignala en el recuadro de arriba del resultado. El grupo se suma a la lista de ese tipo y esa fecha, o arma una nueva.',
      'Abrí la ficha de cada lista marcada: dice en qué legajo está la alerta. El CBU o el importe se corrige en Axton y se vuelve a bajar el archivo.',
      'Antes de mandar el Excel, fijate que no tenga la hoja SIN ASIGNAR: la app lo descarga igual aunque queden grupos sin fecha.',
    ],
    limits: [
      'No cruza contra el Tabulado: dice que la plata está bien repartida, no que el neto de cada uno sea el correcto.',
      'La fecha que falta se completa sola únicamente cuando el resto del mismo listado tiene una sola fecha.',
      'Las alertas y la cantidad de empleados se ven en la pantalla. El Excel no las lleva, porque lo recibe Finanzas.',
      'Subí el archivo como .xlsx. En el .xls de Axton, un importe con punto de miles se puede leer mal, y el total cierra igual.',
    ],
  },

  acumuladores_ganancias: {
    crosses: {
      sentence: 'Junta los acumuladores de Axton de cada mes, calcula el SAC teórico de cada legajo y arma el archivo mensual de Ganancias.',
      a: { name: 'Acumuladores', detail: 'Axton (repacumuladores), un archivo por mes de la ventana' },
      b: null,
      key: 'Legajo',
      compares: ['SAC teórico calculado', 'SAC teórico negativo', 'Meses que faltan', 'Doceava fuera de línea', 'Suma del TOTAL del año', 'Sin movimiento en el mes', 'CUIL faltante'],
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
      'SAC teórico armado con menos meses: si es un alta o una licencia está bien. Si no, falta subir el archivo de algún mes.',
      'Doceava fuera de línea: buscá un retroactivo o una liquidación extra en ese mes y confirmá que el SAC teórico no quede inflado.',
    ],
    limits: [
      'El período de cada archivo se propone por la fecha en que se bajó, que puede no ser el mes de los datos. Un mes mal puesto cambia el cálculo.',
      'Dos archivos con el mismo período se suman. Si subiste dos veces el mismo mes, la doceava sale al doble.',
      'No calcula el impuesto ni controla topes: muestra las retenciones tal como vienen de Axton.',
      'Subí los archivos como .xlsx. En el .xls de Axton, un importe con punto de miles se puede leer mal o quedar vacío.',
    ],
  },

  novedades_importador: {
    crosses: {
      sentence: 'Convierte la planilla de novedades del cliente en el importador de Axton y muestra qué entra y qué queda afuera.',
      a: { name: 'Planilla de novedades', detail: 'Del cliente, una fila por empleado y una columna por concepto' },
      b: { name: 'Importador F2 ya armado (opcional)', detail: 'El que se armó a mano, para comparar' },
      key: 'Legajo y código de concepto',
      compares: ['Cantidad', 'Importe', 'Novedades que faltan de un lado', 'Columnas sin código', 'Filas sin legajo', 'Valores que no son un número'],
      output: 'Importador F2_Consolidada en Excel, listo para subir a Axton',
    },
    screens: ['files', 'config', 'files', 'result', 'export'],
    config: {
      panel: 'Conceptos y unidad organizativa del importador',
      fields: ['Nº de unidad organizativa', 'Nombre de la unidad organizativa', 'Código de concepto', 'No va al importador'],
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
      'Empezá por «Qué quedó afuera». Si es una columna sin código, volvé al Paso 2, ponele el código o marcala como que no va, y ejecutá de nuevo.',
      'Un valor que no se pudo leer o una fila sin legajo se corrige en la planilla: el resultado dice la columna y la fila.',
      'Si una novedad está en la planilla y no en el importador armado, confirmá si la sacaron a propósito. Si no, falta cargarla.',
      'Si dice que el importador no cuadra contra la planilla, no lo subas a Axton.',
    ],
    limits: [
      'No mira si la novedad se liquidó: para eso está Novedades vs Liquidación.',
      'Sin el importador ya armado no compara nada: genera el archivo y ningún legajo sale como coincidente.',
      'El período es el que elegiste en la app. La fecha escrita en la planilla puede ser la de una plantilla vieja.',
      'Si un empleado viene en dos filas, sus novedades se suman. Una novedad cargada dos veces por error sale al doble.',
    ],
  },

  novedades_liquidacion: {
    crosses: {
      sentence: 'Compara lo que se pidió liquidar con lo que se liquidó, legajo por legajo y concepto por concepto.',
      a: { name: 'Importador de novedades', detail: 'El mismo que se subió a Axton en el período' },
      b: { name: 'Tabulado y Totales de Concepto', detail: 'Axton, todas las liquidaciones del mes sumadas por legajo' },
      key: 'Legajo y código de concepto',
      compares: ['Cantidad', 'Importe', 'Pedido y no liquidado', 'Liquidado sin novedad', 'Mismo período en los archivos'],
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
      'Pedido y no liquidado: fijate si el legajo tuvo liquidación en el mes y si la novedad se importó en Axton.',
      'Liquidado sin novedad: puede ser una carga hecha directo en Axton. Confirmá quién la pidió.',
      'Si un concepto entero no se puede comparar, mirá si viene en otra unidad o si es informativo y marcalo en el Paso 2.',
    ],
    limits: [
      'Sólo mira los conceptos que trae el importador. Un concepto liquidado que nadie pidió para ningún legajo no aparece.',
      'Si una novedad del cliente nunca llegó al importador, acá no se ve: eso lo muestra el Importador de Novedades.',
      'No convierte horas en días. Si el Tabulado viene sólo con importes, usa las cantidades de Totales de Concepto si las trae; si no, quedan sin comparar.',
      'Si los archivos son de meses distintos, avisa en los chequeos del Resumen y corre igual. Mirá ese renglón antes que las diferencias.',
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
        { cells: ['PALACIO RODRIGO', 'sin dato', '4.800', 'sin dato', '1 dif'], state: 'diff' },
        { cells: ['SILVA SANTIAGO', '4.500', '4.500', '0', 'no está en Axton'], state: 'warn' },
      ],
      reading: 'El valor hora de Erviti subió 500, un diez por ciento, y coincide con Axton. Palacio no tuvo horas en la quincena anterior: queda sin dato, y Axton informa otro valor. Silva no está en el reporte de Axton.',
    },
    onDiff: [
      'Mirá primero los chequeos del Resumen: que los dos Tabulados estén en orden y que las horas cierren contra el total del archivo.',
      'En las diferencias contra Axton, el Resumen dice qué campo no coincide y muestra los dos valores.',
      'Si difiere un legajo sin horas en una quincena, es esperable: Axton pone el valor hora de la ficha y el Tabulado no lo trae.',
      'Si la diferencia está en muchos legajos, revisá el código del concepto de horas normales en el Paso 2.',
    ],
    limits: [
      'Sin el reporte de variaciones de Axton no controla nada: arma el archivo y los legajos salen en «Sin comparar».',
      'Alta y baja salen de las fechas de ingreso y egreso. Un legajo que está en una sola quincena se avisa, pero no se marca como alta ni baja.',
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
      'Filas sin cuenta: revisá en Planilla, solapa Excluidas, que sean cantidades o bases y no un concepto que tenía que imputarse.',
      'Si el Debe y el Haber no dan igual, no lo mandes y consultá: puede haber importes ilegibles o filas cortadas en el archivo.',
    ],
    limits: [
      'Que cierre no prueba que las cuentas estén bien: cada importe va al Debe y al Haber, y la cuenta la define Axton.',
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
    screens: ['download', 'files', 'config', 'config', 'export'],
    stepFiles: { 0: ['Tabulado de Axton del mes'] },
    config: {
      panel: 'Asignación de conceptos: Axton → GTN',
      fields: ['Tipo de cambio del mes (ARS por USD)', 'Columna del GTN de cada concepto', 'Fuera del GTN', 'Mail de contacto de activpayroll'],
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
      'El color dice sólo si el neto cierra. Un empleado sin Employee Number no lo cambia: leé los avisos antes de mandar el archivo.',
      'Las contribuciones del empleador no entran en el control del neto. Un código que va a la columna equivocada dentro de las contribuciones no marca diferencia.',
      'El cruce con el GTN anterior es por nombre, porque ese archivo no trae el número de Axton. Si hay dudas entre dos personas, no elige.',
      'El .xls de Axton se sube directo. Si la app avisa que no trae los datos, abrilo en Excel y guardalo como .xlsx.',
    ],
  },
};
