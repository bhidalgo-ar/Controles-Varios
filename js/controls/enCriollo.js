// enCriollo.js — Qué pasó y qué hacer, en dos renglones, para cada tipo de caso que marca un control del paquete.
//
// El control sigue escribiendo su observación completa (`obs`): de ese texto dependen los motivos y lo ya respondido en la
// revisión (D-139). Acá no se calcula nada: se reconoce el tipo de caso y se dice corto. Un texto nuevo sin regla sale
// como lo escribió el control, y tests/enCriollo.test.js lo frena.
import { casoDeTexto } from './motivos.js';

const N = '(-?[\\d.]+,\\d+)';
const r = (s) => new RegExp(s.replace(/#/g, N));

const VACACIONES = 'Abrí la novedad de vacaciones y contá los días. Si cruzan de mes, pueden descontarse el mes que viene: anotalo.';
const CBU = 'Confirmá la cuenta con el empleado antes de mandar la acreditación.';
const LICENCIA = 'Compará los días de la licencia con los del recibo y corregí el que esté mal.';
const F572 = 'Bajá de nuevo el F.572 de ARCA, importalo y volvé a correr.';
const CONFIRMAR_VALOR = 'Confirmá cuál es el valor vigente. Si cambió, actualizá lo cargado en el sistema; si no, corregí la liquidación.';
const PLAN = 'Confirmá si hay un plan de recupero acordado.';
const ACUM = 'Fijate en el recibo qué concepto lo dejó en negativo y si corresponde.';
const SAC_MES = 'Confirmá qué remuneración tiene que tomar este cliente. Si está bien así, respondé «Está bien, explicado».';
const DIAS = 'Mirá las fechas de la licencia: si son los mismos días de la otra paga, está bien. Si son otros, falta descontarlos.';
const GAN_CONF = 'Fijate si el concepto se cambió después de liquidar. Si está mal configurado, corregilo antes del próximo pago.';
const GAN_ANIO = 'Si todavía le falta un pago en el año, volvé a mirarlo ahí. Si no, hay que corregir la deducción.';
const SE_CALCULA = 'El sistema lo calcula con otros datos y no toma lo cargado. Confirmalo con un legajo.';
const FALTA_TOTALES = 'El Tabulado no trae la columna. Sumá el Totales de Concepto del mes y volvé a correr.';
const PLANILLA = 'Cargá lo que falta en Meta4, o confirmá con el cliente que no va.';

/** [reconoce, qué pasó, qué hacer]. Vale la primera que coincide; `$1` es lo que reconoció. */
const REGLAS = {
  m4p_aportes: [
    [/ningún aporte liquidado/, 'Cobró con aportes y no se le retuvo ninguno', 'Revisá la modalidad y la condición del legajo. Si es un régimen sin aportes, respondé «Está bien, explicado».'],
    [/bajó el tope a (\d+) de 30 días/, 'Se usó un tope de $1 días en lugar del mes entero', 'Confirmá si corresponde por un ingreso o un egreso en el mes.'],
    [/cierra si el tope del SAC es de (\d+) días/, 'El aporte del SAC cierra con $1 días del semestre', 'Mirá si tuvo días sin goce o si la fecha de ingreso está mal.'],
    [/Baja en el mes/, 'Es una liquidación final y los aportes no dan', 'Calculá los aportes de la final a mano.'],
    [/distinto de lo esperado/, (f) => { const ds = Object.values(f.dif || {}).filter(d => Math.abs(d) > 1); return ds.some(d => d > 0) && ds.some(d => d < 0) ? 'Los aportes retenidos no son los que corresponden' : `Se retuvo de ${(ds[0] ?? f.difTotal) < 0 ? 'menos' : 'más'}`; }, 'Mirá abajo cuál no da. Revisá si se aplicó el tope y el porcentaje.'],
  ],
  m4p_vacaciones: [
    [/puede ser una anulación/, 'Días de vacaciones descontados y devueltos', 'Confirmá si fue una anulación. Si lo fue, está bien.'],
    [/distintos/, (f) => (f.saldo > 0 ? `Se pagaron ${Math.abs(f.saldo)} días más de los que se descontaron` : `Se descontaron ${Math.abs(f.saldo)} días más de los que se pagaron`), VACACIONES],
  ],
  m4p_negativos: [
    [/^Presentismo/, 'Presentismo en negativo sin ausencias ni egreso', 'Fijate si falta cargar la ausencia o si se descontó de más.'],
    [/^Negativo/, 'El acumulado del mes quedó en negativo', ACUM],
  ],
  m4p_concepto_falta: [
    [/En su lugar puede estar (.+?) \(/, 'Lo cobraba siempre y este mes no: cobró $1', 'Confirmá si un concepto reemplazó al otro.'],
    [/tiene ausencias/, 'Lo cobraba siempre y este mes no: tuvo ausencias', 'Confirmá si por esas ausencias lo pierde.'],
    [/concepto variable/, 'Lo cobraba siempre y este mes no: es variable', 'Confirmá si este mes le correspondía.'],
    [/Lo cobró/, 'Lo cobraba siempre y este mes no', 'Fijate si se dio de baja a propósito o si falta liquidarlo.'],
  ],
  m4p_bancarios: [
    [/^El mismo CBU está en (el legajo \S+?|los legajos [\d, ]+\d)(?=,| \().*otro CUIL/, 'Comparte el CBU con $1, y son personas distintas', 'Confirmá la cuenta con los dos antes de pagar.'],
    [/^El mismo CBU está en (el legajo \S+?|los legajos [\d, ]+\d)(?=,| \()/, 'Comparte el CBU con $1', 'Confirmá si es la misma persona. Si no lo es, confirmá la cuenta con cada uno antes de pagar.'],
    [/^El mismo CUIL cobró.*\((.+?)\)/, 'La misma persona cobró con dos legajos (el otro es el $1)', 'Confirmá si tiene dos puestos. Si no, es un pago duplicado.'],
    [/modificado el (\S+)/, 'Cambió la cuenta el $1', 'Confirmalo con el empleado por otro canal, no respondiendo el mail que lo pidió.'],
    [/^Cuenta nueva \(termina en (\d+)\)/, 'Cobra en una cuenta nueva, que termina en $1', 'Confirmalo con el empleado por otro canal, no respondiendo el mail que lo pidió.'],
    [/^No está en el Listado/, 'No está en el Listado de Acreditación y tiene neto', 'Fijate si cobra de otra forma o si falta mandarle el pago.'],
    [/^Sin dato de pago/, 'No tiene cargado cómo cobra', 'Cargá la forma de pago y la cuenta antes de acreditar.'],
    [/^CBU con largo/, 'El CBU está mal escrito', 'Pedí el CBU de nuevo y corregilo.'],
    [/^Forma de pago "/, 'La forma de pago no existe', 'Corregí la forma de pago en el legajo.'],
    [/excepciones/, 'Cobra por transferencia y no tiene CBU', 'Está entre las excepciones del cliente: confirmá cómo cobra.'],
    [/cuenta sueldo/, 'No tiene CBU: cobra por número de cuenta sueldo', 'Este mes no hay que hacer nada. Falta cargar el CBU para la migración.'],
    [/sin banco en el maestro/, 'Tiene CBU y le falta el banco', 'Cargá el banco: sin él puede quedar fuera del archivo.'],
    [/distinto de la entidad/, 'El banco cargado no es el del CBU', 'Fijate cuál es el correcto y corregí el otro.'],
    [/transferencia sin CBU/i, 'Cobra por transferencia y no tiene CBU', 'Pedí el CBU y cargalo antes de acreditar.'],
    [/no están en el Listado de Acreditación/, 'Al Listado de Acreditación le falta gente', 'Fijate si falta subir otro listado del mes.'],
    [/legajos sin banco ni CBU/, 'El Tabulado vino sin los datos bancarios', 'Bajalo de nuevo con el banco y el CBU.'],
  ],
  m4p_acreditacion: [
    [/puede ser el archivo de otro mes/, 'El archivo del banco parece de otro mes', 'Fijate si es el que corresponde. Si no, subí el de este mes y volvé a correr.'],
    [/^El registro de control dice/, 'El total del archivo del banco no da con su detalle', 'Generá el archivo de nuevo antes de mandarlo.'],
    [/puede estar cortado/, 'El archivo del banco puede estar cortado', 'Fijate que estén todos. Si falta alguien, bajalo de nuevo.'],
    [/coincide con el neto de la paga del (\S+): ¿pago repetido/, 'Se acreditó otra vez una paga de otro mes', 'Confirmá con el banco si se pagó dos veces.'],
    [/^Renglón \d+: acreditación de un documento o legajo que no está/, 'Se le acreditó a alguien que no está en la base', 'Fijate el legajo y el documento de ese renglón antes de mandar el archivo.'],
    [/el legajo no tiene pagas en el mes y coincide/, 'Se le acreditó una paga de otro mes', 'Fijate si el archivo mezcla dos meses. Si es eso, está bien.'],
    [/no se controló|no reconocido|no se pudo leer/, 'Hay un archivo del banco que no se pudo leer', 'Bajalo de nuevo o subilo como lo pide el banco, y volvé a correr.'],
    [/de un legajo sin paga en el mes/, 'Se le acreditó y no tiene paga este mes', 'Fijate si es de otro mes o de otra empresa. Si no, sacalo del archivo.'],
    [/no está en ninguno de los archivos/, 'Falta el archivo del banco de esta paga', 'Sumá el archivo de esa fecha y volvé a correr. Si se pagó por otro medio, respondelo.'],
    [/sin acreditación/, 'Cobró y no está en el archivo del banco', 'Fijate si se le pagó por otro medio. Si no, falta acreditarle.'],
    [/^Acreditado -?[\d.,]+ .*contra neto/, (f) => `Se le acreditó de ${f.diferencia < 0 ? 'menos' : 'más'}`, 'Fijate si se le pagó en dos partes o si falta un archivo del banco. Si no, corregí la acreditación.'],
    [/sin una paga del legajo con ese neto/, 'Está en el banco y no coincide con ningún neto', 'Fijate si es un pago partido en dos cuentas, de otra liquidación o de más.'],
    [/^Acreditado en la cuenta en dólares/, 'El sueldo en pesos fue a la cuenta en dólares', CBU],
    [/no es la del Tabulado/, 'El sueldo fue a una cuenta que no es la suya', CBU],
    [/no es ninguno de los/, 'El CBU del archivo no es el del legajo', CBU],
  ],
  m4p_netos_imposibles: [
    [/^Neto mayor/, 'Cobró más que sus haberes', 'Suele ser una devolución de Ganancias. Confirmalo en el recibo.'],
    [/^Neto negativo/, 'El neto quedó en negativo', 'Buscá qué descuento lo dejó así y si va un sobregiro.'],
    [/^Neto en cero/, 'Tuvo haberes y cobró cero', 'Buscá qué descuento se llevó todo y si corresponde.'],
  ],
  m4p_dotacion: [
    [/^Sin baja/, 'Cobró el mes anterior y este no, y no tiene baja', 'Fijate si está de licencia. Si no, falta liquidarlo.'],
    [/^Tiene baja este mes/, 'Se fue este mes y falta la liquidación final', 'Confirmá si la final sale el mes que viene. Si no, liquidala.'],
    [/^Tiene alta el (\S+)/, 'Entró el $1 y no cobró', 'Confirmá si se liquida el mes que viene. Si no, falta liquidarlo.'],
    [/^Tuvo una baja/, 'Se fue, volvió a entrar y no cobró', 'Confirmá si le corresponde cobrar este mes.'],
    [/^Probable liquidación final/, 'Cobró la final después del mes de la baja', 'Confirmá la fecha de baja. Si es la final, está bien.'],
    [/historia de empresas/, 'Pasó a otra empresa', 'Confirmá el pase y que cobre en la nueva.'],
  ],
  m4p_sobregiros: [
    [/^Sobregiro del mes/, 'Sobregiro de este mes, todavía sin recuperar', 'No hay nada para corregir ahora. Fijate el mes que viene que se haya descontado.'],
    [/lo cierra un sobregiro de (\S+), recuperado hasta \S+ \((\d+) meses/, 'Terminó de devolver un sobregiro de $1, en $2 meses', PLAN],
    [/guardado en negativo/, 'Se le descontó de más, o el sobregiro está con el signo al revés', 'Miralo en el recibo de ese mes.'],
    [/^Se recuperó # de más/, 'Se le descontaron $1 de más', 'Buscá si hay un sobregiro más viejo. Si no, hay que devolvérselo.'],
    [/^Queda deuda.*de (\S+) \(.*recuperar #/, 'Del sobregiro de $1 falta recuperar $2', PLAN],
    [/^Saldo a favor de la empresa/, 'Hay un sobregiro sin recuperar en 12 meses', PLAN],
  ],
  m4p_vencimientos: [
    [/^Fin de contrato el (\S+?),/, 'El contrato vence el $1', 'Avisale al cliente: tiene que decidir si renueva o da de baja.'],
    [/^Modalidad a plazo fijo/, 'Es a plazo fijo y no tiene fecha de fin', 'Pedí la fecha y cargala.'],
    [/^Sigue con modalidad/, 'Pasó los 6 meses y sigue como período de prueba', 'Pasalo a la modalidad definitiva.'],
    [/^Modalidad de período de prueba.*termina el (\S+)/, 'Está a prueba y no tiene fecha de fin', 'Cargá la fecha. Por el alta, sería el $1.'],
    [/termina el (\S+) \(/, 'El período de prueba termina el $1, contando 6 meses', 'Confirmá la fecha y avisale al cliente.'],
    [/^Fin del período de prueba el (\S+?),/, 'El período de prueba termina el $1', 'Avisale al cliente: tiene que decidir si lo confirma.'],
    [/no se puede leer/, 'La fecha está mal cargada', 'Corregí la fecha en el legajo.'],
  ],
  m4p_novedades: [
    [/sin ninguna paga/, 'Tiene una novedad y no cobró en el mes', 'Confirmá si había que liquidarlo. Si no, sacá la novedad.'],
    [/última vez el (\S+); el último pago/, 'La novedad se cargó el $1 y no se liquidó', 'Compará con la fecha del pago: si se cargó después, tiene que salir en la próxima liquidación.'],
    [/como no procesada/, 'La novedad está cargada y el sistema no la procesó', 'Volvé a liquidar el legajo para que la tome. Si no va, sacala.'],
    [/no liquidada/, 'La novedad está cargada y no se liquidó', 'Fijate en el recibo si salió con otro concepto. Si no, falta liquidarla.'],
    [/liquidada con otro valor/, 'Se liquidó un valor distinto del cargado', 'Compará la novedad con el recibo y corregí la que esté mal.'],
    [/ilegible/, 'La novedad tiene un valor que no se puede leer', 'Corregila en el sistema, bajá el reporte de nuevo y volvé a correr.'],
    [/en ninguno se liquidó con el valor cargado/, 'A nadie se le liquidó con el valor cargado', SE_CALCULA],
    [/no trae la columna/, 'No se sabe si se liquidó', FALTA_TOTALES],
  ],
  m4p_forzados: [
    [/vacío o ilegible/, 'El valor cargado no se puede leer', 'Corregilo en el legajo y volvé a correr.'],
    [/distinto de lo liquidado/, 'Se liquidó un valor distinto del cargado', 'Fijate si el valor cargado quedó viejo o si hubo días de menos.'],
    [/^Tiene fijo (.+?) y no se liquidó/, 'Tiene fijo $1 y no se liquidó', 'Fijate si le corresponde este mes. Si no, sacalo del legajo.'],
    [/en ninguno se liquidó con el valor cargado/, 'A nadie se le liquidó con el valor cargado', SE_CALCULA],
    [/no se le liquidó a ninguno/, 'Está fijo y no se le liquidó a nadie', 'Confirmá si se sigue usando. Si no, sacalo de los legajos.'],
    [/no trae la columna/, 'No se sabe si se liquidó', FALTA_TOTALES],
  ],
  m4p_desglosada: [
    [/no coincide con el neto.*La diferencia está en (.+)\.$/, 'El neto contable no es el que cobró: está en $1', 'Fijate si se recalculó después de contabilizar. Si es así, generá el asiento de nuevo.'],
    [/no coincide con el neto/, 'El neto contable no es el que cobró', 'Fijate si se recalculó después de contabilizar. Si es así, contabilizá de nuevo.'],
    [/sin línea de neto/, 'Cobró y falta en la contabilidad', 'Contabilizá esa paga de nuevo.'],
    [/sí balancea/, 'El debe y el haber no dan, por una línea sin legajo', 'Poné el legajo en esa línea o confirmá que va así.'],
    [/no balancea: debe #, haber #\. La diferencia está en (.+)\.$/, 'El debe ($1) y el haber ($2) no dan igual', 'Está en $3: buscá el concepto que está de un solo lado.'],
    [/no balancea: debe #, haber #/, 'El debe ($1) y el haber ($2) no dan igual', 'Buscá el concepto que está de un solo lado.'],
    [/sin ninguna paga/, 'Está contabilizado y no hay ninguna paga', 'Fijate si la paga se anuló. Si es así, sacala del asiento.'],
  ],
  m4p_aportes_sac: [
    [/vienen en 2 pagas/, 'Los días del semestre suman más de 180', 'Fijate cuál de las dos pagas tiene los días de más.'],
    [/de un ajuste de (\S+) pagado/, 'La base cierra si se cuenta un ajuste de $1', 'Confirmá si el tope va por semestre pagado o por semestre trabajado.'],
    [/Imputado a (\S+), Meta4 lo tomó entero/, 'Un SAC de $1 pasó el tope de ese semestre', 'Confirmá con qué semestre se topea ese ajuste.'],
    [/sin días del semestre/, 'Cobró SAC y no tiene los días del semestre', 'Cargá los días y pedí el paquete de nuevo.'],
    [/Aportes SAC liquidados/, 'Los aportes del SAC no son los que corresponden', 'Primero confirmá los días del semestre. Si están bien, no se aplicó el tope.'],
    [/esperada # y Meta4 tomó #/, 'Los aportes del SAC se calcularon sobre $2 y van sobre $1', 'Primero confirmá los días del semestre. Si están bien, no se aplicó bien el tope.'],
  ],
  m4p_sac: [
    [/liquidación final sale en la próxima/, 'Se fue y no cobró el SAC', 'Confirmá si sale en la final o si pasó a otra empresa.'],
    [/^No tiene SAC pagado/, 'No cobró el SAC', 'Fijate por qué quedó afuera. Si le corresponde, falta liquidarlo.'],
    [/antigüedad reconocida/, 'Se le contó el SAC desde la antigüedad reconocida', 'Está bien si viene de otra empresa que no se lo pagó.'],
    [/no están sumando a esa base/, 'Se pagó con haberes que no están en la base del SAC', 'Confirmá si esos haberes suman para el SAC.'],
    [/A otro legajo de este mes/, 'Se pagó sin contar un concepto que a otro legajo sí se le contó', 'Confirmá el criterio: tiene que ser el mismo para todos.'],
    [/se saca lo que suman/, 'Se pagó sin contar un concepto que está en la base', SAC_MES],
    [/no remunerativo/, 'No se tomó el mejor mes', SAC_MES],
    [/no se le descuentan los (\d+) días/, 'No se le descontaron $1 días que tiene cargados', 'Confirmá si esos días descuentan aguinaldo.'],
    [/falta un ajuste de #/, 'Después de pagar el SAC tuvo un mes mejor: faltan $1', 'Fijate que el ajuste salga en la próxima liquidación.'],
    [/^Trabajó (\d+) días/, 'Trabajó $1 días y se le pagó un mes entero de SAC', 'Confirmá si el cliente paga ese mínimo. El aguinaldo es proporcional a lo trabajado (ley 23.041).'],
    [/^Coincide con (\d+) días/, 'Se contaron $1 días del semestre', DIAS],
    [/descuento de aguinaldo/, (f) => `Se pagaron ${plata(f.dif)} de ${f.dif < 0 ? 'menos' : 'más'}, por los días de descuento`, DIAS],
    [/^Se pagó # de (más|menos)/, 'Se pagaron $1 de $2', 'Revisá el mejor mes y los días del semestre.'],
  ],
  m4p_aumento_sin_retro: [
    [/después de la paga del/, 'El aumento se cargó después de pagar', 'La diferencia tiene que salir como retroactivo en la próxima liquidación.'],
    [/^Aumento con vigencia (\S+?):/, 'Tuvo un aumento desde el $1 y falta el retroactivo', 'Calculá la diferencia de esos meses y liquidala.'],
  ],
  m4p_ausentismo: [
    [/entre los dos coincide/, 'La licencia cruza de mes y en total da bien', 'No hay nada para corregir.'],
    [/¿se pagó dos veces\?/, 'La licencia cruza de mes y se liquidaron días de más', 'Fijate si se pagó dos veces.'],
    [/falta liquidar la diferencia/, 'La licencia cruza de mes y faltan días por liquidar', 'Liquidá los que faltan.'],
    [/No se pudo confirmar/, 'La licencia cruza de mes y falta ver el otro mes', 'Mirá el recibo del otro mes.'],
    [/no tiene pagas imputadas/, 'Tiene una ausencia cargada y no cobró en el mes', 'Confirmá si había que liquidarlo.'],
    [/no lo tomó/, 'La ausencia está cargada y no se liquidó', LICENCIA],
    [/no se puede saber si/, 'No se puede saber si la ausencia se liquidó', 'Miralo en el recibo: el paquete no trae ese concepto.'],
    [/sin novedad cargada/, 'Se liquidó una ausencia que no está cargada', 'Buscá la licencia. Si existe, cargala; si no, sobra en el recibo.'],
    [/no se puede leer/, 'La cantidad cargada no se puede leer', 'Corregí la novedad y volvé a correr.'],
    [/tomó #/, 'Se liquidaron días distintos de los cargados', LICENCIA],
  ],
  m4p_parametros_vigencia: [
    [/^Dos filas/, 'Hay dos valores cargados para las mismas fechas', 'Dejá el que vale y borrá el otro.'],
    [/^Vigencias superpuestas/, 'Hay dos valores que se pisan en algunas fechas', 'Cerrá la vigencia del viejo el día antes de que empiece el nuevo.'],
    [/A nadie le cambió la cuenta/, 'No tuvo valor en algunas fechas y nadie lo usó', 'No hay nada que corregir. Cargalo antes de volver a usarlo.'],
    [/^Sin valor .+; ninguna paga/, 'No tuvo valor en algunas fechas y ningún pago lo necesitó', 'No hay nada que corregir.'],
    [/^Sin valor/, 'Hubo pagos en fechas sin ningún valor cargado', 'Cargá el valor de esas fechas y revisá los recibos.'],
  ],
  m4p_cargas_familia: [
    [/^No quedó importado/, 'Declaró cargas de familia y no se importaron', F572],
    [/número de ARCA/, 'La carga se importó mal y no se va a deducir', 'Reimportá el F.572.'],
    [/^Carga no importada/, 'Falta importar una carga que declaró', F572],
    [/^Carga en Meta4 que no está/, 'Tiene en Meta4 una carga que no declaró', 'Pedile que la declare en ARCA, o sacala de Meta4.'],
    [/^Carga distinta/, 'La carga no es igual en ARCA y en Meta4', 'Compará los meses y el porcentaje. Vale lo de ARCA: reimportá.'],
    [/no está en ningún ZIP/, 'Se le dedujeron cargas y no está en el F.572 que subiste', 'Buscá su F.572 y sumalo.'],
    [/tabla ARCA del año/, 'Falta la tabla de ARCA de ese año', 'Avisá para que se cargue en la app.'],
    [/Presentaciones distintas/, 'El F.572 que subiste no es el que se importó', F572],
    [/^Deducción por (cónyuge|hijos)/, 'La deducción por $1 no es la que corresponde', 'Compará los meses declarados con los que tomó Meta4.'],
  ],
  m4p_siradig: [
    [/^Cambió contra el F\.572 bajado el \S+: (.+)\.$/, 'Cambió su F.572 desde el mes anterior', 'Contra el ZIP anterior: $1.'],
    [/misma: puede ser una rectificación/, 'Mismo día y otro importe: puede haber rectificado', F572],
    [/Falta (reimportar|importar la última)|aunque se importó después/, 'Presentó un F.572 más nuevo que el importado', 'Importá el último.'],
    [/no tiene nada importado/, 'Presentó el F.572 y no se importó', 'Importalo antes de liquidar.'],
    [/era del/, 'Se importó un F.572 más viejo que el anterior', 'Volvé a importar el último.'],
    [/CUIL que no es de ningún/, 'Hay un F.572 de alguien que no está en la nómina', 'Fijate si es de otra empresa o si el CUIL está mal.'],
    [/otro empleador como agente/, 'Eligió que le retenga otro empleador', 'Confirmalo y sacale las deducciones importadas.'],
    [/no está en ningún ZIP/, 'Tiene deducciones importadas y falta su F.572', 'Buscá su F.572 y sumalo.'],
    [/ZIP es anterior|anterior a la importación/, 'El F.572 que subiste es más viejo que el importado', 'Bajá el ZIP de nuevo.'],
    [/^Sin comparar/, 'No se pudo comparar esta deducción', 'Miralo a mano en el F.572 y en Meta4.'],
    [/declarado en ARCA/, 'Lo que declaró no es lo que se importó', F572],
  ],
  m4p_ganancias: [
    [/^Ganancias tomó.*no traen? sus conceptos|^Ganancias tomó.*no tiene ningún recibo/, 'Ganancias tomó importes de un pago que no está en los archivos', 'Sumá ese pago y volvé a correr.'],
    [/no suman lo que dice|no traen? sus conceptos/, 'No coincide, y al archivo le faltan conceptos', 'Bajá de nuevo el archivo y volvé a correr.'],
    [/^Coincide con el importe de (.+?):.*no lo tomó/, 'Ganancias no tomó $1', GAN_CONF],
    [/^Coincide con el importe de (.+?):.*no está en el Reporte/, 'Ganancias tomó $1, que no está en el reporte', 'Bajá de nuevo el Reporte de conceptos ganancias.'],
    [/^Coincide con el importe de (.+?):.*lo tomó acá/, 'Ganancias tomó $1, y no debería', GAN_CONF],
    [/^Coincide con el importe de (.+?), que está/, 'Se tomó $1, que no sale en el recibo', 'Fijate si es un concepto que no se imprime o si falta liquidarlo.'],
    [/entra a Ganancias en cuotas/, 'Cobró un bono que va en cuotas y no figura ninguna', 'Revisá que se haya armado el prorrateo.'],
    [/no lo tomó en ningún pago del año/, 'Ganancias no dedujo los aportes del SAC en todo el año', GAN_ANIO],
    [/en el año no es lo que se le descontó/, 'Los aportes del SAC que se dedujeron no son los descontados', GAN_ANIO],
    [/aporte sobre el SAC/, 'Ganancias no dedujo todo el aporte del SAC', GAN_ANIO],
    [/no figura/, 'Cobró conceptos con Ganancias y no se le calculó', 'Fijate si le corre Ganancias este mes. Si le corre, falta el cálculo.'],
    [/no entra, no está/, 'Ganancias tomó un importe que no sale de lo que cobró', 'Bajá de nuevo el Reporte de conceptos ganancias.'],
    [/^A este renglón van/, 'No coincide, y ningún concepto solo lo explica', 'Sumá los conceptos de abajo y compará con el papel de trabajo.'],
    [/^No se le liquidó/, 'Ganancias tomó algo que no se le liquidó', 'Fijate si viene de otro pago del mes.'],
  ],
  m4p_ganancias_impuesto: [
    [/^Para Ganancias el pago es de/, 'Se le dedujo un año entero en un pago que ya es del año que viene', 'Revisá el mes de Ganancias con que se calculó ese pago.'],
    [/^Sin comparar: el F\.572|más nuevo, del/, 'El F.572 que subiste es más viejo que el importado', 'Bajá el ZIP de nuevo.'],
    [/^Sin comparar: tiene pagos a cuenta/, 'Tiene percepciones o pagos a cuenta', 'Este control no los mira: revisalo a mano.'],
    [/^Sin comparar: el sistema no le hizo/, 'Por lo que cobró le correspondería impuesto y no se calculó', 'Fijate si le corre Ganancias.'],
    [/^Sin comparar: (sólo|para|no se sabe a qué)/, 'Ese pago va con otra cuenta', 'Miralo cuando esté la mensual.'],
    [/^Sin comparar: la misma persona/, 'La misma persona tiene Ganancias en dos legajos', 'Confirmá que se le retenga en uno solo por el total.'],
    [/^Sin comparar/, 'Falta un dato para rehacer la cuenta', 'Miralo a mano en el papel de trabajo.'],
    [/otro empleador como agente/, 'Eligió que le retenga otro empleador, y acá se le retuvo', 'Confirmalo. Si es así, no hay que retenerle.'],
    [/^Volvió a entrar/, 'Volvió a entrar y no se contó lo que cobró antes de la baja', 'Cargá el período anterior como de otro empleador.'],
    [/^La retención se cargó a mano/, 'La retención se cargó a mano y no es la que calculó el sistema', 'Confirmá que el importe forzado (609996) sea a propósito.'],
    [/no se devolvió/, 'Hay que devolverle Ganancias y no se devolvió', 'Fijate si el sistema está configurado para no devolver.'],
    [/^No contó el pago del (\S+?):/, 'La cuenta no incluye el pago del $1', 'Recalculá Ganancias con ese pago adentro.'],
    [/contar # como ya retenido, y contó #/, 'Contó $2 como ya retenido, y son $1', 'Recalculá Ganancias. Si el archivo del mes anterior es viejo, bajalo de nuevo.'],
    [/tope es #, el 35 %/, 'Se retuvo más del 35 % de lo que cobró', 'Bajá la retención al tope de $1.'],
    [/^Tomó una deducción especial/, 'Usó una deducción especial que no es la del mes', 'Fijate que las tablas del mes estén cargadas y recalculá.'],
    [/^Tomó un mínimo no imponible/, 'Usó un mínimo no imponible que no es el del mes', 'Fijate que las tablas del mes estén cargadas y recalculá.'],
    [/^Hijos|^Cónyuge/, 'La deducción por familia no es la declarada', 'Compará con el F.572 y reimportá si hace falta.'],
    [/^Prepaga/, 'La deducción de prepaga no es la declarada', 'Compará con el F.572 y reimportá si hace falta.'],
    [/^(Aportes de o|O)tros empleos|^Retención del otro empleo/, 'Lo del otro empleo no es lo declarado', 'Compará con el F.572 y reimportá si hace falta.'],
    [/no se retiene, así que/, 'Un pago del mes no da, pero no cambia la retención', 'No hay nada para corregir este mes.'],
    [/no se llega a su ganancia/, 'No se llega a la ganancia que guardó el sistema', 'Revisá en el papel de trabajo qué deducción cambia.'],
    [/la escala de (\S+) da #/, 'El impuesto de la escala no es el que corresponde: da $2', 'Fijate que la escala de $1 esté cargada y recalculá.'],
    [/corresponde (-?[\d.]+,\d+) y se retuvo -#/, 'Había que retener $1 y se devolvieron $2', 'Recalculá Ganancias. Si sigue igual, miralo en el papel de trabajo.'],
    [/corresponde (-?[\d.]+,\d+) y se retuvo #/, 'Había que retener $1 y se retuvo $2', 'Recalculá Ganancias. Si sigue igual, miralo en el papel de trabajo.'],
  ],
  m4p_ganancias_variaciones: [
    [/No se encontró una causa/, (f) => `Cambió ${pct(f)} y no se ve por qué`, 'Mirá el recibo de los dos meses.'],
    [/Puede ser porque (.+?)[.;](?:\s|$)/, (f) => `Cambió ${pct(f)}`, 'Puede ser porque $1. Confirmalo en el recibo.'],
    [/./, (f) => `Cambió ${pct(f)}`, 'Mirá el recibo de los dos meses.'],
  ],
  m4p_planilla_novedades: [
    [/No aplica a esta liquidación/, 'El cliente lo pidió para alguien que ya se fue', 'Confirmá con el cliente si va en la liquidación final.'],
    [/otro mes/, 'El cliente lo pidió para otro mes', 'Confirmá en qué mes hay que liquidarlo.'],
    [/^En la planilla y no liquidado/, 'El cliente informó un retroactivo y no se liquidó', 'Fijate que el sueldo esté cargado con la fecha del aumento.'],
    [/^Liquidado con otro valor/, 'El retroactivo liquidado no es el que informó el cliente', 'Compará el sueldo de los dos meses con la planilla.'],
    [/^En la planilla y no cargado/, 'El cliente lo pidió y no está cargado', PLANILLA],
    [/texto libre/, 'Está cargado y el cliente lo pidió en una nota', 'Leé la nota y confirmá el importe.'],
    [/^Cargado en Meta4 sin estar/, 'Está cargado y el cliente no lo pidió', 'Confirmá con el cliente. Si no va, sacalo.'],
    [/^Cargado con otro valor/, 'El valor cargado no es el que pidió el cliente', 'Corregí el valor en Meta4, o confirmá cuál vale.'],
    [/no figura en los datos/, 'El cliente pide algo para un legajo que no está en Meta4', 'Fijate si el número de legajo está mal o si falta el alta.'],
    [/./, 'Hay algo de la planilla que no se pudo leer', 'Miralo en la planilla del cliente.'],
  ],
  m4p_contribuciones: [
    [/puede ser que los reportes no traigan/, 'Faltan las contribuciones de casi todos', 'Bajá de nuevo el Totales de Concepto con las contribuciones.'],
    [/^Sin seguro de vida/, 'No tiene seguro de vida obligatorio', 'Falta liquidarlo, salvo que esté exceptuado.'],
    [/sin el concepto/, 'El mes anterior lo tenía y este no', 'Fijate si le corresponde. Si es así, falta liquidarlo.'],
    [/sin convenio|sin valor vigente|no tiene valor de/, 'Falta un valor o el convenio para poder comparar', 'Cargalo en el sistema y volvé a correr.'],
    [/excepción/, 'Tiene cargada una excepción y se le liquidó igual', 'Confirmá si la excepción sigue vigente.'],
    [/cierra exacto/, 'El porcentaje que se usó no es el del convenio', CONFIRMAR_VALOR],
    [/ninguna de las|en ninguna/, 'A nadie le da con el porcentaje cargado', 'Confirmá sobre qué base se calcula en este cliente.'],
    [/sólo repite o suma/, 'El total no es la suma de sus partes', 'Fijate si uno de los conceptos se recalculó y el total no.'],
    [/(?:daría|dice) #(?:.*diferencia)?/, 'Se liquidó un importe y lo cargado da $1', CONFIRMAR_VALOR],
    [/sigue en .*cargado en Meta4/, 'Sigue con el valor del mes anterior y el cargado es otro', CONFIRMAR_VALOR],
    [/sigue en/, 'Al resto le cambió el valor y a este no', CONFIRMAR_VALOR],
    [/como el resto, pero|entra este mes|\(\d+ legajos\)|pasó de/, 'Cambió el valor de un mes al otro', CONFIRMAR_VALOR],
    [/el mes anterior y/, 'Cambió el valor de un mes al otro', CONFIRMAR_VALOR],
    [/./, 'Lo liquidado no es lo que da su cálculo', CONFIRMAR_VALOR],
  ],
};
REGLAS.m4p_planilla_ausencias = REGLAS.m4p_planilla_novedades;

const plata = (v) => Math.abs(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (f) => (f.variacion === null || f.variacion === undefined ? '' : `${f.variacion > 0 ? '+' : ''}${Math.round(f.variacion * 100)} %`);
/** En Axton no hay paquete: se suben reportes. */
const deAxton = (t) => t.replace(/\bMeta4\b/g, 'Axton').replace(/pedí el paquete de nuevo/, 'bajá los reportes de nuevo').replace(/el paquete no trae/, 'los reportes no traen');
/** 2026-11-28 → 28/11/2026 · 2026-11 → 11/2026. */
export const fechasLlanas = (t) => String(t ?? '').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1').replace(/\b(\d{4})-(\d{2})\b(?!-)/g, '$2/$1');

/**
 * En una corrida de Axton la observación ya nombra a Axton (`resultadoEnAxton`): se reconoce con las mismas reglas y lo que
 * sale también nombra a Axton.
 * @returns {{ que: string, hacer: string, conRegla: boolean }}
 */
export function enCriollo(controlId, fila, sistema = 'meta4') {
  if (sistema === 'axton') {
    const x = enCriollo(controlId, { ...fila, obs: String(fila.obs || '').replace(/\bAxton\b/g, 'Meta4') });
    return { ...x, que: deAxton(x.que), hacer: deAxton(x.hacer) };
  }
  const obs = String(fila.obs || '');
  for (const [re, que, hacer] of REGLAS[controlId] || []) {
    const m = (typeof re.source === 'string' && re.source.includes('#') ? r(re.source) : re).exec(obs);
    if (!m) continue;
    const pone = (t) => fechasLlanas((typeof t === 'function' ? t(fila) : t).replace(/\$(\d)/g, (_, i) => m[i] ?? ''));
    return { que: pone(que), hacer: pone(hacer), conRegla: true };
  }
  // Sin regla va el texto del control; quien agrupa usa el caso sin importes ni fechas, para no armar un motivo por legajo.
  return { que: fechasLlanas(obs), hacer: '', conRegla: false };
}

/** Lo que cambia de un legajo a otro adentro del mismo motivo (días, importes, fechas) no separa motivos: el título lo dice
 *  en general y el dato queda en el renglón de cada legajo. Un concepto sí separa: es otra causa. */
const EN_GENERAL = [
  [/^El aporte del SAC cierra con \d+ días/, 'El aporte del SAC cierra con menos días'],
  [/^Se usó un tope de \d+ días/, 'Se usó un tope de menos días'],
  [/^Se (pagaron|descontaron) \d+ días más/, 'Se $1 más días'],
  [/^Comparte el CBU con .+, y son personas distintas/, 'Comparten el CBU y son personas distintas'],
  [/^Comparte el CBU con .+/, 'Comparten el CBU'],
  [/^Cambió la cuenta el .+/, 'Cambió la cuenta este mes'],
  [/^Cobra en una cuenta nueva, que termina en \d+/, 'Cobra en una cuenta nueva'],
  [/ \(el otro es el .+\)$/, ''],
  [/: da [\d.,]+$/, ''],
  [/^Había que retener .+ y se retuvo .+/, 'La retención no es la que corresponde'],
  [/^Había que retener .+ y se devolvieron .+/, 'Se devolvió y había que retener'],
  [/^Contó .+ como ya retenido, y son .+/, 'Lo que contó como ya retenido no es lo que se retuvo'],
  [/^La cuenta no incluye el pago del .+/, 'La cuenta no incluye uno de los pagos del mes'],
  [/^Cambió [+-]?\d* ?% y no se ve por qué/, 'Cambió mucho y no se ve por qué'],
  [/^Cambió [+-]?\d* ?%$/, 'Cambió mucho contra los meses anteriores'],
  [/^Se liquidó un importe y lo cargado da .+/, 'Lo liquidado no es lo cargado'],
  [/^Entró el .+ y no cobró/, 'Entró este mes y no cobró'],
  [/^Se le descontaron .+ de más/, 'Se le descontó de más'],
  [/^Terminó de devolver un sobregiro de .+/, 'Terminó de devolver un sobregiro de hace más de 12 meses'],
  [/^Del sobregiro de .+ falta recuperar .+/, 'Falta recuperar una parte de un sobregiro viejo'],
  [/^El contrato vence el .+/, 'Se vence el contrato'],
  [/^El período de prueba termina el .+, contando 6 meses/, 'Termina el período de prueba, contando 6 meses'],
  [/^El período de prueba termina el .+/, 'Termina el período de prueba'],
  [/^La novedad se cargó el .+ y no se liquidó/, 'La novedad se cargó tarde y no se liquidó'],
  [/^El neto contable no es el que cobró: .+/, 'El neto contable no es el que cobró'],
  [/^El debe .+ y el haber .+/, 'El debe y el haber no dan igual'],
  [/ se calcularon sobre .+ y van sobre .+/, ' se calcularon sobre otra base'],
  [/un ajuste de \d\d\/\d{4}/, 'un ajuste de otro semestre'],
  [/^Un SAC de \d\d\/\d{4}/, 'Un SAC de otro mes'],
  [/^No se le descontaron \d+ días/, 'No se le descontaron los días'],
  [/^Se pagaron [\d.,]+ de (más|menos)/, 'Se pagó de $1'],
  [/: faltan [\d.,]+$/, ''],
  [/^Trabajó \d+ días y se le pagó/, 'Trabajó unos días y se le pagó'],
  [/^Se contaron \d+ días del semestre/, 'Se contaron otros días del semestre'],
  [/^Tuvo un aumento desde el \S+/, 'Tuvo un aumento'],
];
const HACER_EN_GENERAL = [
  [/^Puede ser porque .+/, 'En cada legajo está la causa probable. Confirmala en el recibo.'],
  [/^Bajá la retención al tope de .+/, 'Bajá la retención al tope.'],
  [/ Por el alta, sería .+/, ''],
  [/^Contra el ZIP anterior: .+/, 'Fijate que el cambio sea el que esperás.'],
];
const general = (t, reglas) => { for (const [re, por] of reglas) if (re.test(t)) return t.replace(re, por); return t; };

/** Qué hay que hacer con la novedad, según de qué lado está (Guille, 28/12): los motivos de adentro quedan como subtítulo. */
const LADO = {
  planilla: [[/no está cargado$/, 'Falta cargar'], [/no se liquidó$/, 'Falta liquidar'], [/no es el que (?:pidió|informó)/, 'El valor no coincide'], [/^Está cargado y/, 'Está cargado y el cliente no lo pidió'], [/./, 'Para confirmar con el cliente']],
  m4p_novedades: [[/distinto|valor cargado/, 'El valor no coincide'], [/no se puede leer|No se sabe/, 'No se pudo comparar'], [/./, 'Falta liquidar']],
  m4p_ausentismo: [[/no está cargada$/, 'Falta cargar'], [/días distintos|días de más/, 'El valor no coincide'], [/en total da bien/, 'Cierra entre los dos meses'], [/no se liquidó$|no cobró en el mes|faltan días/, 'Falta liquidar'], [/./, 'No se pudo comparar']],
};
LADO.m4p_planilla_novedades = LADO.m4p_planilla_ausencias = LADO.planilla;
const ORDEN = ['Falta cargar', 'Falta liquidar', 'El valor no coincide', 'Está cargado y el cliente no lo pidió'];
export const ordenDeLado = (t) => (ORDEN.includes(t) ? ORDEN.indexOf(t) : ORDEN.length);

/** El motivo de una fila: `grupo` es el título de la tarjeta; `que` y `hacer`, lo mismo para todos los legajos de adentro. */
export function motivoDe(controlId, fila, sistema) {
  const x = enCriollo(controlId, fila, sistema);
  if (!x.conRegla) { const caso = casoDeTexto(fila.obs) || 'Para revisar'; return { grupo: caso, que: caso, hacer: '', propio: [x.que] }; }
  const que = general(x.que, EN_GENERAL), hacer = general(x.hacer, HACER_EN_GENERAL);
  const lado = LADO[controlId]?.find(([re]) => re.test(que));
  return { grupo: lado ? lado[1] : que, que, hacer, propio: [x.que !== que ? x.que : '', x.hacer !== hacer ? x.hacer : ''].filter(Boolean) };
}
