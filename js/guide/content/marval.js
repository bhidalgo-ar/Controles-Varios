// marval.js — La Guía de los controles de Marval. Forma de cada entrada: ../content.js.

export const GUIDE_MARVAL = {
  rend_vs_tabu: {
    crosses: {
      sentence: 'Compara el Reporte de Rendimiento contra el Tabulado, centro de costo por centro de costo.',
      a: { name: 'Reporte de Rendimiento', detail: 'Meta4, un renglón por centro de costo' },
      b: { name: 'Tabulado', detail: 'Meta4, los conceptos sumados por centro de costo' },
      key: 'Centro de costo',
      compares: ['Precio', 'Asig. estímulo', 'Retiros', 'Cargas SS', 'Prov. mes', 'Prov. CCSS mes', 'FAL', 'Costo total'],
      output: null,
    },
    screens: ['download', 'files', 'files', 'run'],
    config: null,
    example: {
      title: 'Un centro de costo que no cierra',
      columns: ['Centro de costo', 'Rubro', 'Rendimiento', 'Tabulado', 'Diferencia'],
      rows: [
        { cells: ['Administración', 'Precio', '1.500.000', '1.500.000', '0'], state: 'ok' },
        { cells: ['Ventas', 'Cargas SS', '420.000', '455.000', '35.000'], state: 'diff' },
        { cells: ['Directores', 'Retiros', '800.000', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'En Ventas el Tabulado suma 35.000 más de cargas que el reporte. En Directores no hay contra qué comparar los retiros: falta el Tabulado de la otra empresa.',
    },
    onDiff: [
      'Abrí la ficha del centro de costo: muestra qué rubro no cierra y con qué conceptos se armó.',
      'Si la misma diferencia se repite en todos los centros, mirá la agrupación de conceptos del Paso 2 antes que los datos.',
      'Si dos centros difieren por el mismo importe y con signo contrario, buscá en el Tabulado el legajo que cambió de centro de costo en el mes.',
    ],
    limits: [
      'Compara centros de costo, no personas: dos errores que se compensan adentro del mismo centro y rubro no se ven. Si un centro viene repetido en el reporte, suma sus renglones y lo avisa.',
      'Sin el Tabulado de la otra empresa, en los centros con retiros quedan sin comparar los retiros y también el costo total.',
      'Un centro con importe que está en un solo archivo cuenta como diferencia. Antes de darlo por faltante, fijate si no figura en el otro con otro código y otro nombre.',
      'Si al reporte le falta indicar una columna, o la celda vino vacía, ese rubro y el costo total quedan sin comparar en los centros donde el Tabulado trae importe. El control no sale en verde.',
    ],
  },

  cat_x_empleados: {
    crosses: {
      sentence: 'Compara los empleados activos del Reporte de Categorías contra los del Tabulado, y mira si coinciden el puesto, el centro de costo y el departamento.',
      a: { name: 'Empleados por Categoría', detail: 'Meta4, activos y bajas, un renglón por empleado' },
      b: { name: 'Tabulado', detail: 'Meta4, quién liquidó en el mes y con qué puesto y centro' },
      key: 'Legajo',
      compares: ['Activos que no liquidaron', 'Liquidados que no figuran', 'Puesto', 'Centro de costo', 'Departamento', 'Cantidad por puesto', 'Cantidad por centro de costo'],
      output: null,
    },
    screens: ['download', 'files', 'run'],
    config: null,
    example: {
      title: 'Los tres casos que marca',
      columns: ['Empleado', 'Qué pasa', 'Campo', 'Valor en Rep. Categ.', 'Valor en Tabulado'],
      rows: [
        { cells: ['ERVITI WALTER', 'Un campo no coincide', 'Centro de costo', 'Ventas', 'Administración'], state: 'diff' },
        { cells: ['URZI AGUSTIN', 'No está en el Tabulado', '-', '-', '-'], state: 'warn' },
        { cells: ['CVITANICH DARIO', 'No está en Rep. Categ. activos', '-', '-', '-'], state: 'warn' },
      ],
      reading: 'Erviti está en los dos archivos, pero con otro centro de costo en cada uno. Urzi figura activo y no liquidó. Cvitanich liquidó y el reporte no lo trae, ni activo ni de baja.',
    },
    onDiff: [
      'Empezá por la solapa «Por campo»: si un campo falla en buena parte de la nómina, el problema es cómo salió el archivo y no cada empleado.',
      'Si alguien no está en el Tabulado, mirá su fecha de alta: puede haber entrado después del cierre. Si no, falta su liquidación.',
      'Si alguien liquidó y no está en el reporte, volvé a bajarlo sin filtros. Si sigue sin aparecer, revisá su alta en el sistema.',
      'Si falta mucha gente de un lado, confirmá que los dos archivos sean del mismo período antes de revisar uno por uno.',
    ],
    limits: [
      'Los textos tienen que ser iguales letra por letra: «Ventas» y «VENTAS» salen como diferencia.',
      'Cualquier fecha en F. BAJA cuenta como baja, aunque sea futura, salvo que el mismo legajo tenga otra fila activa: es un reingreso. Una baja que todavía liquida no se marca ni entra en la diferencia neta: el Resumen dice cuántas son.',
      'Si un legajo tiene varias liquidaciones en el mes, compara el puesto, el centro y el departamento de la última. En las cantidades por puesto y por centro, si cambió, cuenta en los dos.',
      'El que está en un solo archivo lleva el chip «Sin comparar», pero cuenta como diferencia. Si una columna del Tabulado quedó sin asignar, ese campo no se compara para nadie y el control no sale en verde.',
      'El Excel trae las cantidades por puesto y por centro de costo y, donde no coinciden, los empleados que están de un solo lado, con legajo y nombre. No trae la lista de casos de la Planilla.',
    ],
  },

  brutos: {
    crosses: {
      sentence: 'Compara el sueldo básico y el a cuenta de futuros aumentos del Reporte de Brutos contra el Tabulado, legajo por legajo.',
      a: { name: 'Reporte de Brutos', detail: 'Meta4, SAL_BASE y A_CTA_FUT_AUMEN por legajo' },
      b: { name: 'Tabulado', detail: 'Meta4, las dos columnas que elegís en el Paso 2' },
      key: 'Legajo',
      compares: ['SAL_BASE', 'A_CTA_FUT_AUMEN'],
      output: null,
    },
    screens: ['download', 'files', 'config', 'run'],
    config: {
      panel: '¿Qué columna del Tabulado corresponde a cada campo?',
      fields: ['Sueldo básico', 'A cuenta de futuros aumentos'],
    },
    example: {
      title: 'Un básico que no coincide',
      columns: ['Empleado', 'Concepto', 'Brutos', 'Tab', 'CTRL'],
      rows: [
        { cells: ['SANGUINETTI JAVIER', 'SAL_BASE', '1.200.000', '1.200.000', '0'], state: 'ok' },
        { cells: ['FALCIONI JULIO CESAR', 'SAL_BASE', '900.000', '950.000', '+50.000'], state: 'diff' },
        { cells: ['DATOLO JESUS', 'A_CTA_FUT_AUMEN', '100.000', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'A Falcioni el Tabulado le liquidó 50.000 más de básico que lo que informa el reporte. El a cuenta de Datolo está en el reporte y no en el Tabulado: sin los dos importes no hay resta.',
    },
    onDiff: [
      'Mirá el signo de CTRL, que es Tabulado menos Brutos: en más, el Tabulado liquidó de más contra el reporte. En menos, liquidó de menos.',
      'Si difieren o quedan sin comparar casi todos, revisá primero qué columna está elegida en el Paso 2.',
      'Si es un caso suelto, buscá el legajo en el Tabulado y sumá todas sus liquidaciones del mes: ese total es el que se compara.',
      'Si alguien falta en un archivo, confirmá primero que los dos sean del mismo mes y estén completos. La columna «Falta en» de la Planilla dice en cuál no está.',
    ],
    limits: [
      'El empleado que está en un solo archivo cuenta como diferencia, aunque no haya una resta que mostrar. Del Tabulado se toma sólo al que tiene importe en alguno de los dos conceptos.',
      '«Sin comparar» es el que está en los dos archivos y en uno tiene el importe vacío. No cuenta como diferencia, pero el control no sale en verde. Si su otro concepto difiere, buscalo en «Con diferencia».',
      'El porcentaje del color se mide sobre los empleados que tienen alguno de los dos conceptos, en cualquiera de los archivos. El que no tiene ninguno no se cuenta ni se muestra.',
    ],
  },

  brutos_reporte: {
    crosses: {
      sentence: 'Arma el Reporte de Brutos con los datos del Tabulado: un renglón por legajo, con los importes del mes sumados.',
      a: { name: 'Tabulado', detail: 'Meta4, un renglón por cada liquidación' },
      b: null,
      key: 'Legajo',
      compares: ['SAL_BASE', 'A_CTA_FUT_AUMEN', 'Nombre y apellido', 'Alta, baja y fecha de pago', 'Puesto'],
      output: 'El Reporte de Brutos en Excel, siempre con las mismas 11 columnas',
    },
    screens: ['config', 'run', 'export'],
    config: {
      panel: '¿Qué columna del Tabulado corresponde a cada campo?',
      fields: ['Sueldo básico', 'A cuenta de futuros aumentos', 'Fecha de alta', 'Fecha de baja'],
    },
    example: {
      title: 'Cómo sale el reporte',
      columns: ['ID_EMPLEADO', 'APELLIDO_1', 'SAL_BASE', 'A_CTA_FUT_AUMEN', 'N_PUESTO'],
      rows: [
        { cells: ['4', 'SANGUINETTI', '1.200.000', '100.000', 'Analista'], state: 'ok' },
        { cells: ['9', 'SILVA', '1.500.000', '150.000', 'Supervisor'], state: 'ok' },
        { cells: ['12', 'LUCCHETTI', '900.000', 'vacío', 'Administrativo'], state: 'warn' },
      ],
      reading: 'Cada legajo sale una sola vez. A Lucchetti el Tabulado no le trae importe a cuenta de futuros aumentos: la celda queda vacía, que no es lo mismo que cero.',
    },
    onDiff: [
      'Si una columna entera sale vacía, volvé al Paso 2 y elegí de qué columna del Tabulado sale.',
      'Fijate en el Resumen cuántas columnas quedaron mapeadas, de las 11, antes de descargar.',
      'Si a un legajo le ves un importe alto, buscá en el Tabulado cuántas liquidaciones tiene: el reporte las suma.',
    ],
    limits: [
      'No compara nada: si el Tabulado está mal, el reporte sale igual de mal. Para verificar está el modo Controlar.',
      'FECHA_INI y FECHA_FIN son el primer y el último día de lunes a viernes del período. No tiene en cuenta los feriados.',
      'El nombre, las fechas y el puesto salen de la última liquidación del mes.',
    ],
  },

  gs_pers: {
    crosses: {
      sentence: 'Compara los gastos personales y el descuento de cochera del reporte de Meta4 contra el Tabulado, legajo por legajo.',
      a: { name: 'Reporte de GS Pers', detail: 'Meta4, gastos personales y cochera por legajo' },
      b: { name: 'Tabulado', detail: 'Meta4, las dos columnas que elegís en el Paso 2' },
      key: 'Legajo',
      compares: ['GTOS_PERSONALES', 'DTO_COCHERA'],
      output: null,
    },
    screens: ['download', 'files', 'config', 'run'],
    config: {
      panel: '¿Qué columna del Tabulado corresponde a cada campo?',
      fields: ['Gastos personales', 'Descuento de cochera'],
    },
    example: {
      title: 'Una cochera que no coincide',
      columns: ['Legajo', 'Concepto', 'GS Pers', 'Tab', 'CTRL'],
      rows: [
        { cells: ['5', 'GTOS_PERSONALES', '80.000', '80.000', '0'], state: 'ok' },
        { cells: ['11', 'DTO_COCHERA', '60.000', '45.000', '-15.000'], state: 'diff' },
        { cells: ['23', 'GTOS_PERSONALES', '30.000', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'En el segundo renglón el Tabulado descontó 15.000 menos de cochera que lo que dice el reporte. En el tercero el gasto está en el reporte y el Tabulado no trae importe.',
    },
    onDiff: [
      'Mirá el signo de CTRL, que es Tabulado menos GS Pers: en más, el Tabulado tiene un importe mayor que el reporte. En menos, uno menor.',
      'Si la cochera falla en casi todos, revisá la columna del Paso 2: COCHERA_IG y DTO_COCHERA conviven en el Tabulado y son conceptos distintos.',
      'Si es un caso suelto, sumá todas las liquidaciones del mes de ese legajo en el Tabulado: se compara contra ese total.',
      'Si alguien falta en un archivo, confirmá primero que los dos sean del mismo mes y estén completos. La columna «Falta en» de la Planilla dice en cuál no está.',
    ],
    limits: [
      'El empleado que está en un solo archivo cuenta como diferencia, aunque no haya una resta que mostrar. Del Tabulado se toma sólo al que tiene importe en alguno de los dos conceptos.',
      '«Sin comparar» es el que está en los dos archivos y en uno tiene el importe vacío. No cuenta como diferencia, pero el control no sale en verde. Si su otro concepto difiere, buscalo en «Con diferencia».',
      'El porcentaje del color se mide sobre los empleados que tienen gastos o cochera, no sobre toda la nómina. Si son pocos, uno solo alcanza para el rojo.',
      'Muestra el número de legajo, sin el nombre.',
    ],
  },

  gs_pers_reporte: {
    crosses: {
      sentence: 'Arma el Reporte de Gastos Personales y Cochera con los datos del Tabulado: un renglón por legajo, con los importes del mes sumados.',
      a: { name: 'Tabulado', detail: 'Meta4, un renglón por cada liquidación' },
      b: null,
      key: 'Legajo',
      compares: ['GTOS_PERSONALES', 'DTO_COCHERA', 'Nombre y apellido', 'Fecha de alta y de pago', 'Centro de costo'],
      output: 'El Reporte de GS Pers en Excel, siempre con las mismas 11 columnas',
    },
    screens: ['config', 'run', 'export'],
    config: {
      panel: '¿Qué columna del Tabulado corresponde a cada campo?',
      fields: ['Gastos personales', 'Descuento de cochera', 'Fecha de alta', 'Fecha de pago'],
    },
    example: {
      title: 'Cómo sale el reporte',
      columns: ['ID_EMPLEADO', 'APELLIDO_1', 'GTOS_PERSONALES', 'DTO_COCHERA', 'N_CENTRO_COSTO'],
      rows: [
        { cells: ['5', 'ERVITI', '80.000', '60.000', 'Ventas'], state: 'ok' },
        { cells: ['11', 'CVITANICH', '35.000', 'vacío', 'Sistemas'], state: 'ok' },
        { cells: ['16', 'CARRANZA', 'vacío', 'vacío', 'Administración'], state: 'warn' },
      ],
      reading: 'Cvitanich no tiene cochera y su celda queda vacía. Carranza no tiene ninguno de los dos descuentos y sale igual: el reporte trae a todos los legajos del Tabulado.',
    },
    onDiff: [
      'Si una columna entera sale vacía, volvé al Paso 2 y elegí de qué columna del Tabulado sale.',
      'Antes de descargar confirmá que la cochera salga de DTO_COCHERA y no de COCHERA_IG: el Tabulado puede traer las dos.',
      'Si el destinatario quiere sólo a los que tienen descuento, filtrá el Excel después de bajarlo.',
    ],
    limits: [
      'No compara nada: si el Tabulado está mal, el reporte sale igual de mal. Para verificar está el modo Controlar.',
      'FECHA_INI y FECHA_FIN son el primer y el último día de lunes a viernes del período. No tiene en cuenta los feriados.',
      'El nombre, las fechas y el centro de costo salen de la última liquidación del mes.',
    ],
  },

  nr: {
    crosses: {
      sentence: 'Compara los 19 conceptos no remunerativos del Reporte de NR contra el Tabulado, legajo por legajo y concepto por concepto.',
      a: { name: 'Reporte de NR', detail: 'Meta4, una columna por concepto no remunerativo' },
      b: { name: 'Tabulado', detail: 'Meta4, la columna que elegís para cada concepto' },
      key: 'Legajo',
      compares: ['Preaviso y su SAC', 'Antigüedad', 'Integración y su SAC', 'Vacaciones no gozadas y su SAC', 'Maternidad y embarazo', 'Home office', 'Gratificación extraordinaria', 'Y el resto de los 19 conceptos'],
      output: null,
    },
    screens: ['download', 'files', 'config', 'run'],
    config: {
      panel: '¿Qué columna del Tabulado corresponde a cada campo?',
      fields: ['Indemnización por preaviso', 'Vacaciones no gozadas', 'Reintegro de home office', 'Ajuste de no remunerativos'],
    },
    example: {
      title: 'Una baja con un concepto distinto',
      columns: ['Legajo', 'Concepto', 'NR', 'Tab', 'CTRL'],
      rows: [
        { cells: ['8', 'INDEM_PREAVISO', '2.000.000', '2.000.000', '0'], state: 'ok' },
        { cells: ['8', 'VAC_NO_GOZADAS', '600.000', '540.000', '-60.000'], state: 'diff' },
        { cells: ['14', 'REIN_HOME_OFICE', '40.000', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'La baja tiene bien el preaviso, y en vacaciones no gozadas el Tabulado liquidó 60.000 menos que el reporte. El home office del último está sólo en el reporte y no se pudo comparar.',
    },
    onDiff: [
      'Abrí la ficha del legajo: muestra sus conceptos con los dos importes, y arriba el que más difiere.',
      'Filtrá por «Sin comparar»: están en los dos archivos, con algún concepto vacío en uno. Los que además tienen una diferencia quedan en «Con diferencia»: abrí su ficha. Primero revisá en el Paso 2 que la columna sea la correcta.',
      'Si el concepto está bien elegido, sumá las liquidaciones del mes de ese legajo en el Tabulado. El control ya las suma, así que la diferencia es de importe.',
      'Si un legajo está en un solo archivo, confirmá que los dos archivos sean del mismo mes y de la misma empresa.',
    ],
    limits: [
      'Un concepto con el importe vacío en uno de los archivos queda sin comparar: no cuenta como diferencia, pero el control no sale en verde.',
      'El legajo que está en un solo archivo, con algún concepto liquidado, cuenta como diferencia. El porcentaje se mide sobre los que cobraron algún no remunerativo: con pocos, uno solo alcanza para el rojo.',
      'Para ejecutar, cada concepto necesita su columna. El que tu Tabulado no trae se marca con ⊘: no se controla y no cambia el color.',
      '«Diferencia total» suma las diferencias sin signo: una de más y otra de menos no se compensan. No incluye a los que están en un solo archivo.',
    ],
  },

  nr_reporte: {
    crosses: {
      sentence: 'Arma el Reporte de No Remunerativos con los datos del Tabulado: un renglón por legajo y una columna para cada uno de los 19 conceptos.',
      a: { name: 'Tabulado', detail: 'Meta4, un renglón por cada liquidación' },
      b: null,
      key: 'Legajo',
      compares: ['13 conceptos indemnizatorios', 'Otros 6 no remunerativos', 'Nombre y apellido', 'Alta, baja y fecha de pago', 'Centro de trabajo y categoría'],
      output: 'El Reporte de NR en Excel, con los 19 conceptos y sólo los legajos que tienen alguno',
    },
    screens: ['config', 'run', 'export'],
    config: {
      panel: '¿Qué columna del Tabulado corresponde a cada campo?',
      fields: ['Indemnización por preaviso', 'Vacaciones no gozadas', 'Reintegro de home office', 'ID de categoría'],
    },
    example: {
      title: 'Una baja con dos liquidaciones en el mes',
      columns: ['ID_EMPLEADO', 'APELLIDO_1', 'INDEM_PREAVISO', 'VAC_NO_GOZADAS', 'REIN_HOME_OFICE'],
      rows: [
        { cells: ['8', 'PALACIO', '2.000.000', '600.000', '40.000'], state: 'warn' },
        { cells: ['14', 'URZI', 'vacío', 'vacío', '40.000'], state: 'ok' },
        { cells: ['22', 'ALBELLA', 'vacío', '500.000', 'vacío'], state: 'ok' },
      ],
      reading: 'Palacio cobró el home office en la mensual y la indemnización en la baja: sale en un solo renglón con todo junto. Las celdas vacías son conceptos que ese legajo no tiene.',
    },
    onDiff: [
      'Mirá en el Resumen cuántos conceptos tienen valor: si falta uno que sabés que se pagó, revisá su columna en el Paso 2.',
      'Si falta un legajo, fijate en el Tabulado: sin importe en ninguno de los 19 conceptos no entra al reporte.',
      'Si un importe te parece alto, contá las liquidaciones de ese legajo en el Tabulado: el reporte las suma.',
    ],
    limits: [
      'No compara nada: si el Tabulado está mal, el reporte sale igual de mal. Para verificar está el modo Controlar.',
      'Para ejecutar, cada concepto necesita su columna. El que tu Tabulado no trae se marca con ⊘ y sale vacío.',
      'La pantalla oculta los conceptos sin valores en el período. El Excel trae los 19 igual.',
    ],
  },

  rend_vs_asiento: {
    crosses: {
      sentence: 'Compara el Reporte de Rendimiento contra la Contabilidad Desglosada, centro de costo por centro de costo.',
      a: { name: 'Reporte de Rendimiento', detail: 'Meta4, uno o varios del mismo mes, sumados por centro' },
      b: { name: 'Contabilidad Desglosada', detail: 'Debe menos Haber, clasificado por cuenta y por concepto' },
      key: 'Centro de costo',
      compares: ['Precio', 'Asig. estímulo', 'Cargas SS', 'Prov. mes', 'Prov. CCSS mes', 'Costo total', 'FAL, por total'],
      output: null,
    },
    screens: ['download', 'download', 'files', 'run'],
    config: {
      panel: 'Clasificación por cuenta contable',
      fields: ['Precio, Cargas SS, Prov. mes y Prov. CCSS mes', 'FAL (se compara por total)', 'Centros que se reparten persona por persona', 'Legajos que el Rendimiento pone en otra área'],
    },
    example: {
      title: 'Un centro de costo que no cierra con el asiento',
      columns: ['Centro de Costo', 'Rubro', 'Rend', 'CONTA', 'CTRL'],
      rows: [
        { cells: ['Administración', 'CARGAS SS', '500.000', '500.000', '0'], state: 'ok' },
        { cells: ['Ventas', 'PRECIO', '2.000.000', '1.850.000', '-150.000'], state: 'diff' },
        { cells: ['Depósito', 'PROV. MES', '300.000', 'falta en CONTA', 'sin resta'], state: 'diff' },
      ],
      reading: 'En Ventas el asiento tiene 150.000 menos de precio que el Rendimiento. Depósito no aparece en la Contabilidad: no hay resta, pero cuenta como diferencia igual.',
    },
    onDiff: [
      'En la Planilla hacé clic en el importe de CONTA: se abre por concepto y, adentro, por empleado.',
      'Si dos centros difieren por lo mismo y con signo contrario, hay alguien en un área distinta en cada archivo. Si está bien así, cargalo en «Legajos que el Rendimiento pone en otra área», en el Paso 2.',
      'Si un centro sale sólo en CONTA, indicá en el Paso 2 a qué área corresponde, por código o por nombre. Si es de los que se reparten persona por persona, eso no alcanza: cargá el CC x Empleado con sus legajos.',
      'Si avisa «filas CONTA no categorizadas», hay cuentas sin rubro: agregá el código en el Paso 2 si va en alguno.',
    ],
    limits: [
      'El FAL se compara por total y no por centro: el asiento lo carga sin centro de costo. Las demás filas sin centro quedan afuera.',
      'Los retiros no se comparan acá: están en Rendimiento vs Tabulado. El costo total no incluye retiros ni FAL, así que puede no coincidir con el que trae el reporte.',
      'Un centro con importe que está en un solo archivo cuenta como diferencia y está en la Planilla con los demás. El que se reparte persona por persona y no se pudo repartir no cuenta, pero el control no sale en verde.',
      'Si al Rendimiento le falta indicar una columna que la Contabilidad trae, o un importe no se puede leer, ese rubro y el costo total quedan sin comparar en esos centros, y el control tampoco sale en verde.',
      'El listado CC x Empleado mueve sólo a la gente de los centros que se reparten persona por persona. Si esa lista está vacía, mueve a todos los que trae.',
    ],
  },

  neteo_asiento_marval: {
    crosses: {
      sentence: 'Arma el asiento del mes y deja en una sola línea el Debe y el Haber de la misma cuenta, dimensión y centro de costo.',
      a: { name: 'Contabilidad Desglosada', detail: 'Meta4, el detalle con Debe y Haber del período' },
      b: null,
      key: 'Cuenta, dimensión y centro de costo',
      compares: ['Importes que no se pueden leer', 'Regla de centros de costo', 'Descuadre que viene de Meta4', 'Que netear no cambie el saldo', 'Líneas que quedan en cero'],
      output: 'El asiento neteado en Excel, con el total general al pie',
    },
    screens: ['download', 'config', 'result', 'export'],
    config: {
      panel: 'Neteo del asiento · cuentas de pasivo y centro compartido',
      fields: ['Las cuentas de pasivo empiezan con', 'Centro de costo compartido'],
    },
    example: {
      title: 'Qué se junta y qué queda abierto',
      columns: ['Nombre de cuenta', 'Debe antes', 'Haber antes', 'Suma de DEBE', 'Suma de HABER'],
      rows: [
        { cells: ['Sueldos', '1.000.000', '200.000', '800.000', '0'], state: 'ok' },
        { cells: ['Cargas sociales', '300.000', '0', '300.000', '0'], state: 'ok' },
        { cells: ['Sueldos a pagar', '100.000', '1.200.000', '100.000', '0'], state: 'warn' },
        { cells: ['Sueldos a pagar', '100.000', '1.200.000', '0', '1.200.000'], state: 'warn' },
      ],
      reading: 'Sueldos tenía importe de los dos lados y queda en una línea de 800.000 al Debe. Sueldos a pagar es una cuenta de pasivo: no se netea y conserva una línea al Debe y otra al Haber.',
    },
    onDiff: [
      'Si frena por centros de costo, el Resumen lista cada dimensión con sus centros. Corregilo en Meta4 y volvé a bajar la desglosada.',
      'Si frena por importes que no se pudieron leer, revisá esas celdas de Debe o Haber y cargalo de nuevo. Frena con un #N/D y con «1.234», que puede ser mil o uno con decimales.',
      'Si avisa que el detalle viene descuadrado, la diferencia ya estaba en Meta4. Revisala antes de mandar el asiento.',
      'Si quedaron líneas en cero, confirmá si Marval las quiere en el asiento.',
    ],
    limits: [
      'Las cuentas de pasivo y las líneas sin dimensión no se netean: quedan con una línea por cada lado que tiene importe.',
      'El pasivo se reconoce por cómo empieza el número de cuenta. Si ese dato está mal en el Paso 2, netea cuentas que no debía.',
      'Un descuadre entre Debe y Haber no frena la descarga ni se corrige: pasa igual al asiento.',
      'Los importes con más de dos decimales se redondean al centavo, y el Resumen avisa cuántas filas son.',
    ],
  },

  rend_x_ee: {
    crosses: {
      sentence: 'Compara el costo total de cada empleado que informa Meta4 contra el que sale de sumar los conceptos del Tabulado.',
      a: { name: 'Reporte de Costo Total', detail: 'Meta4, un renglón por empleado con su costo total' },
      b: { name: 'Tabulado', detail: 'Meta4, siete rubros de costo sumados por legajo' },
      key: 'Legajo',
      compares: ['Costo total', 'Legajos que no están en Tabulado', 'Legajos que están sólo en Tabulado'],
      output: null,
    },
    screens: ['download', 'files', 'files', 'config', 'run'],
    config: {
      panel: 'Agrupación de conceptos',
      fields: ['Precio', 'Cargas SS', 'Prov. mes', 'FAL'],
    },
    example: {
      title: 'Un empleado con otro costo total',
      columns: ['Legajo', 'Nombre', 'COSTO TOTAL (Reporte)', 'COSTO TOTAL (Calculado)', 'Dif'],
      rows: [
        { cells: ['12', 'LUCCHETTI CRISTIAN', '2.500.000', '2.500.000', '0'], state: 'ok' },
        { cells: ['9', 'SILVA SANTIAGO', '3.000.000', '2.880.000', '+120.000'], state: 'diff' },
        { cells: ['31', 'vacío', '1.800.000', 'sin dato', 'sin comparar'], state: 'warn' },
      ],
      reading: 'A Silva el reporte le informa 120.000 más de costo que lo que suma el Tabulado. El último no está en el Tabulado que se cargó: puede ser de la otra empresa.',
    },
    onDiff: [
      'Mirá el signo de Dif, que es Reporte menos Calculado: en más, al Tabulado le falta sumar algo. En menos, está sumando de más.',
      'Si difieren casi todos, revisá en el Paso 2 la agrupación de conceptos: puede faltar uno o estar con el signo cambiado.',
      'Si es un caso suelto, mirá en la Planilla los siete rubros de ese legajo. El reporte trae sólo el total, así que el rubro lo tenés que ubicar vos.',
      'Si hay muchos sin datos en el Tabulado, cargá el Tabulado de la otra empresa y volvé a ejecutar.',
    ],
    limits: [
      'Compara un solo importe, el costo total: no dice en qué rubro está la diferencia, y dos errores que se compensan no se ven.',
      'Si un legajo viene repetido en el reporte, suma sus renglones antes de comparar y avisa cuántos son. Si uno no se puede leer, queda sin comparar.',
      'La agrupación de conceptos es la misma de Rendimiento vs Tabulado: si la cambiás acá, cambia allá. Los retiros se suman siempre y no figuran en ese panel.',
      'El legajo que está en un solo archivo cuenta como diferencia. La excepción: si cargaste un solo Tabulado, el que falta ahí queda «sin comparar», porque puede ser de la otra empresa.',
      'Un costo total vacío o que no se puede leer queda sin comparar. Con cualquiera de esos casos, el control no sale en verde.',
    ],
  },
};
