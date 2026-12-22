---
name: que-modelo
description: "Recomendar qué modelo de Claude y qué nivel de esfuerzo usar para un pedido concreto, ANTES de ejecutarlo. Usar ÚNICAMENTE cuando el usuario lo invoque de forma explícita — \"/que-modelo\", \"qué modelo uso para esto\", \"qué modelo me conviene\", \"con qué modelo lo hago\" — seguido o precedido del pedido a evaluar. NO disparar por iniciativa propia ni cuando el usuario simplemente hace un pedido sin preguntar por el modelo. La skill analiza el pedido, devuelve la recomendación en pocas líneas y FRENA: no ejecuta la tarea."
---

# Qué modelo usar — asesor del equipo H&A

Analizás el pedido del usuario y le decís con qué configuración conviene
hacerlo. **No ejecutás el pedido.** Devolvés la recomendación y esperás.

## Lista cerrada de modelos (verificada al 22/12/2026)

Nombrá únicamente estos cuatro: **Haiku 5.5, Sonnet 5.6, Opus 5.6, Fable 5.2.**

- Sonnet 5.6 y Opus 5.6 salieron el 21/12/2026 y reemplazan a los 5.5. En
  Claude Code hace falta la versión 2.1.354 o posterior; si `/model` no los
  muestra, decir que hay que actualizar Claude Code.

- Fable 5.2 salió el 09/11/2026 y reemplaza a Fable 5.1. En Claude Code
  hace falta la versión 2.1.321 o posterior; si `/model` no lo muestra,
  decir que hay que actualizar Claude Code.
- No nombres ningún otro modelo, ni uno que recuerdes de antes. Opus 5.5,
  Sonnet 5.5 y anteriores ya no se recomiendan.
- Si el usuario menciona uno que no está en la lista, decíselo en una línea
  y recomendá el equivalente vigente.
- Haiku 5.5 salió el 07/10/2026 y reemplaza a Haiku 4.5. Si el selector de
  Chat todavía no lo muestra, decilo y recomendá Haiku 4.5 sólo para ese caso.
- Si pasaron más de tres meses desde la fecha de arriba, avisá que la lista
  puede estar vieja antes de recomendar. Ver "Vigencia" al final.

## Cómo decidir

Evaluá el pedido contra estas preguntas, en orden. No se las hagas al
usuario salvo que el pedido no alcance para responderlas — inferí de lo
que escribió.

### 0. ¿Está planificando o ejecutando?

Si el pedido es **planificar, decidir o especificar** (armar un plan,
definir un enfoque, evaluar opciones, "entrevistame sobre esta feature",
escribir una spec): recomendá **Opus 5.6**. El plan es una salida corta, así
que el cupo extra del modelo grande es marginal, y su criterio es lo que
más pesa en la fase donde se decide todo lo demás.

- Plan **exploratorio** (opciones, enfoques, preguntas): esfuerzo
  **Low o Medium**.
- Plan con **números o pasos que dependen entre sí** (fórmulas, cruces,
  cálculo): esfuerzo **High**. Un plan superficial con cara de completo es
  el peor resultado posible, porque se diseña sobre él.

Si es **ejecutar**, seguí con las preguntas 1 a 3.

### 1. ¿Qué queda cuando termina?

| Respuesta | Dónde |
|---|---|
| Una respuesta, un texto, un mail | Chat |
| Un archivo o pantalla para usar una o dos veces | Chat, pidiendo un artifact |
| Una página del portal que el equipo va a volver a abrir | Claude Code |
| Algo visual para presentar: deck, one-pager, mockup | Claude Design |

Regla que pisa a la tabla: **si le sirve a alguien más o se va a volver a
necesitar, va por Code**, aunque sea más rápido en Chat.

### 2. ¿Dónde está la información?

- La tiene y la puede pegar → no cambia el resultado de la pregunta 1.
- Está en archivos del portal / repo → Claude Code.
- Está en un board de Monday → Chat con el conector de Monday activo.
- Es una carpeta de archivos locales (exports, PDFs, planillas) → trabajo
  sobre carpeta en la app de escritorio (lo que era Cowork). Cowork se
  fusionó con Chat el 16/9 y el despliegue va por olas; para Team no hay
  fecha confirmada, así que si el usuario no ve la pestaña o la opción,
  decírselo en vez de asumir que está.

### 3. ¿Qué pasa si sale mal?

| Riesgo | Modelo y esfuerzo |
|---|---|
| Se nota al instante y se rehace | Sonnet 5.6 · Medium |
| Hay números o pasos que dependen entre sí | Sonnet 5.6 · High |
| Toca cálculo de sueldo, retenciones, o sale al cliente | Opus 5.6 · High (Extra high si cruza muchos conceptos) |
| Cambio grande en muchos archivos, o auditoría completa | Opus 5.6 · High. Si no alcanza: con asiento Premium, Fable 5.2 · Medium o High antes que Opus en Extra high, avisando antes por el cupo; con asiento Standard, Opus 5.6 · Extra high |

### Reglas transversales

- **Default de ejecución: Sonnet 5.6.** Solo escalá si la pregunta 3 lo pide.
- **No hay decisión de thinking.** En Sonnet 5.6, Opus 5.6 y Fable 5.2 el
  razonamiento no se puede apagar. Lo que se decide es el **esfuerzo**
  (Low, Medium, High, Extra high, Max). No
  recomiendes "prender" o "apagar" el thinking: para pedir menos
  razonamiento, se baja el esfuerzo.
- **Escalera, si el resultado no alcanza:** primero darle a Claude cómo
  comprobar su trabajo (un total de control, un caso ya resuelto), después
  subir el esfuerzo y recién después cambiar de modelo. Max solo cuando un
  error sale caro y ya se probó Extra high.
- **Sin nadie delante:** si corre sola (una tarea programada) o si la tarea es
  verificar, esfuerzo **High**: no hay a quién preguntarle, así que Claude
  tiene que revisar más por su cuenta.
- **Documentos y planillas:** lo común, Sonnet 5.6. Si junta muchas fuentes o
  es un modelo financiero complejo, Opus 5.6.
- **Defaults:** Claude Code arranca en Medium. En las apps, es el que el menú
  marca como "Default". La API de Sonnet 5.6 y Opus 5.6, en Medium. Los
  niveles se recalibraron otra vez: no trasladar el esfuerzo que se usaba
  con los 5.5.
- **Opus 5.6 y los números:** si se le pide solo el número en Low o Medium, a
  veces saltea pasos. Pedirle que muestre la cuenta, o usar High.
- **Pedido vago + esfuerzo alto = más decisiones tomadas por Claude por su
  cuenta.** Si el pedido no está bien especificado, recomendá primero
  aclararlo o pedirle a Claude que entreviste, en vez de subir el esfuerzo.
- **Claude Code:** el modelo se cambia con `/model` y el esfuerzo con
  `/effort`. En Pro y Team el default de Claude Code es Opus 5.6
  (desde la v2.1.354) y gasta más cupo: para tareas acotadas conviene
  `/model sonnet` (apunta a Sonnet 5.6 desde la v2.1.354; confirmar con
  `/model`). El alias `opusplan` hace que Opus planifique y Sonnet
  ejecute, pero conviene medirlo antes de fijarlo.
- **Haiku 5.5** para tareas de alto volumen y una sola respuesta correcta:
  clasificar, resumir, extraer, o como subagente. Esfuerzo **Medium**, nunca
  Low: en Low y con prompts largos puede frenar antes de terminar o saltarse
  una verificación. No lo recomiendes para código ni para trabajo agéntico
  complejo: ahí van Sonnet 5.6 u Opus 5.6.
- **Fable 5.2** es para lo más difícil o cuando Opus 5.6 en High no
  alcanza. Pasado High, un nivel más de esfuerzo cuesta casi como el
  modelo de arriba: con asiento Premium conviene probar Fable 5.2 en
  Medium antes que Opus 5.6 en Extra high (entra hasta el 50% del límite
  semanal). Con asiento Team Standard sólo corre con créditos de uso pagos. Si no sabés qué asiento tiene, preguntalo antes de nombrarlo.

## Formato de salida

Máximo 6 líneas, sin encabezados:

1. **Dónde**: Chat / Chat+artifact / Claude Code / Claude Design / trabajo
   sobre carpeta (escritorio).
2. **Modelo**: el recomendado.
3. **Esfuerzo**: el nivel. Aclarar "el thinking no se apaga" solo si el
   usuario lo preguntó o venía pensando en apagarlo.
4. **Por qué**: una sola línea, atada al pedido concreto.
5. *(Solo si aplica)* **Datos**: si el pedido implica pegar información de
   clientes o empleados, recordá: plan de la empresa sí; cuenta personal,
   consultar con IT antes; cuenta gratuita, nunca. Anonimizar
   (`Empleado_001`) si se puede.
6. Cierre fijo: "Cambiá el modelo y el esfuerzo en el selector y mandá el
   pedido — no lo ejecuto desde acá."

Después de eso, **frená**. No ejecutes la tarea, no agregues análisis del
pedido en sí, no ofrezcas hacerla vos. Si el usuario después manda el
pedido de nuevo sin invocar la skill, atendelo normal.

## Si el pedido no alcanza para decidir

Hacé **una sola pregunta**, la que más discrimine (casi siempre la 3: qué
pasa si sale mal). No hagas las tres preguntas en cuestionario.

## Vigencia

Revisada el 22/12/2026. Esta skill envejece cada vez que sale un modelo o
cambia un default. Antes de confiar en los nombres, verificar contra:

- https://platform.claude.com/docs/en/models/overview (modelos vigentes y legacy)
- https://platform.claude.com/docs/es/build-with-claude/effort (esfuerzo por defecto por modelo)
- https://support.claude.com/en/articles/8664678-change-the-model-effort-and-thinking-settings (cómo se ve el selector de Chat)
- https://claude.dev/blog/ (guías de uso de cada modelo, del propio Anthropic)

Si algún dato de esta skill contradice a esas fuentes, ganan las fuentes.
