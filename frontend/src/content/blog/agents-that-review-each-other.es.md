Le pides a un agente que haga un cambio. Escribe el código, dice que el cambio está bien y cierra la tarea. ¿Quién lo revisó?

Si la respuesta es «el mismo modelo que lo escribió», no ha habido una revisión. Ha habido una segunda lectura del autor, con los mismos puntos ciegos que la primera. El arreglo habitual es copiar el diff a otra herramienta y pedir una segunda opinión. Funciona, pero es una tarea pesada que dejas de hacer los días con prisa, que son justo los días en que importa.

Hay un hueco menor al lado. Cuando un agente explica algo, a menudo recibes un muro de texto. Un flujo de peticiones o un conjunto de cifras se lee mejor como imagen que como seis párrafos.

## Una pestaña para tus agentes

En el chat de VS Code, abre las opciones y elige la pestaña **Agentes**. Tres cosas están juntas ahí.

```bf-figure
{
  "kind": "screen",
  "frame": "La pestaña Agentes en las opciones del chat de VS Code",
  "ratio": 1.62,
  "regions": [
    { "label": "Modo", "note": "Chat o Trabajo", "x": 4, "y": 8, "w": 28, "h": 24, "hue": "idea" },
    { "label": "Modelo del coordinador", "note": "El modelo que decide quién hace qué", "x": 35, "y": 8, "w": 61, "h": 24, "hue": "idea" },
    { "label": "Flujo automático", "note": "Activado por defecto. Elige un constructor y un revisor distinto para cada tarea", "x": 4, "y": 36, "w": 92, "h": 20, "hue": "make" },
    { "label": "Constructor", "note": "Solo se fija en Manual", "x": 4, "y": 60, "w": 44, "h": 20, "hue": "make" },
    { "label": "Revisor", "note": "Solo se fija en Manual", "x": 52, "y": 60, "w": 44, "h": 20, "hue": "prove" },
    { "label": "Agentes instalados en tu máquina", "note": "Claude Code, Codex, Kimi, Gemini CLI y el runtime de BuilderForce, en un solo lugar", "x": 4, "y": 84, "w": 92, "h": 12, "hue": "accent" }
  ],
  "caption": "El modo, el modelo del coordinador y cada agente instalado están en una sola pestaña, así que ya no hay que buscarlos entre los ajustes."
}
```

- **Modo** es Chat o Trabajo.
- **El modelo del coordinador** es el modelo que decide quién hace qué.
- **Los agentes instalados en tu máquina** (Claude Code, Codex, Kimi, Gemini CLI y el runtime de BuilderForce) aparecen en un solo lugar.

## El flujo automático elige al revisor

El **flujo automático** es la opción por defecto. El coordinador decide qué agente activo construye y cuál revisa. La regla es simple: el revisor nunca es el modelo que escribió el cambio.

```bf-figure
{
  "kind": "flow",
  "title": "Qué le pasa a una petición en el flujo automático",
  "steps": [
    { "label": "Petición", "note": "Describes el cambio en el chat.", "hue": "idea" },
    { "label": "Constructor", "note": "El coordinador elige un agente activo para escribirlo.", "hue": "make" },
    { "label": "Revisor", "note": "Un modelo distinto lee el cambio. Nunca es el que lo escribió.", "hue": "prove" },
    { "label": "Hecho", "note": "La tarea se cierra después de la revisión, no antes.", "hue": "make", "tag": "revisado" }
  ],
  "caption": "La revisión está entre el cambio y el final de la tarea. Un cambio que un agente sube se revisa antes de cerrar su tarea."
}
```

Si quieres tener el control, cambia a **Manual**. Entonces fijas tú mismo el constructor y el revisor. Úsalo cuando ya sabes en qué agente confías para una parte del código.

```bf-figure
{
  "kind": "compare",
  "title": "Un agente, o dos que se comprueban entre sí",
  "columns": [
    { "title": "Un agente", "hue": "muted", "items": ["Escribe el cambio", "Lee su propio cambio", "Dice que está bien", "Cierra la tarea", "Copias el diff a otro sitio para una segunda opinión"] },
    { "title": "Flujo automático", "hue": "make", "items": ["El coordinador elige un constructor", "Un modelo distinto revisa el cambio", "La revisión llega antes de cerrar la tarea", "Fijas tú los dos roles si eliges Manual"] }
  ],
  "caption": "La segunda opinión es parte del flujo, así que también ocurre los días con prisa."
}
```

## Funciona con tu cuenta, y sin ella

La pestaña Agentes se adapta a cómo has iniciado sesión.

- **De pago:** puedes fijar modelos de Builderforce.
- **Gratis:** funcionas con el grupo gratuito de Builderforce, y cada tarea se enruta por ti.
- **Sin sesión:** sigue funcionando. Usa tu propio inicio de sesión de proveedor, un modelo en tu propia máquina o un agente que ya tengas instalado.

El flujo automático también funciona en el lienzo web y en Studio, con la misma pestaña. Allí, los agentes a los que puede pasar trabajo son los agentes del equipo de tu aplicación, y el revisor es otra ejecución con un modelo distinto. Los agentes instalados en tu equipo siguen en VS Code.

## Respuestas que se leen de un vistazo

Las respuestas ahora pueden incluir **diagramas Mermaid** y **gráficos 2D y 3D**, dibujados en el chat. Cada uno tiene un botón **Copiar**, para pegarlo en un documento o una incidencia.

Un detalle pequeño para el uso diario: pulsa **Arriba** o **Abajo** en un cuadro de mensaje vacío para recuperar mensajes anteriores, como en una terminal.

## Dónde encaja en el método

El arco va de Idea a Make, Run y Measure. Dentro, el bucle interno es Read, Prove, Build. Si aún no lo has leído, empieza por el [bucle interno](/blog/read-prove-build-the-inner-loop).

Esta versión refuerza sobre todo dos pasos.

- **Make, el paso Build.** Construir es donde los agentes gastan esfuerzo. Un revisor independiente en el flujo significa que el cambio lo comprueba un modelo sin ningún interés en haberlo escrito.
- **Prove.** Una revisión independiente es evidencia. No es una de las ocho formas de prueba, como un prototipo clicable o un piloto, que ponen a prueba una idea con personas. Es evidencia de que lo que construiste hace lo que pedía la petición, reunida antes de cerrar la tarea.

Los diagramas y gráficos ayudan en el otro extremo. Un diagrama Mermaid de un flujo, o un gráfico de un conjunto de cifras, acelera Read e Idea, porque ves la forma antes de leer los detalles.

## Qué puedes hacer hoy

- **Abrir una pestaña Agentes** y ver juntos tu modo, el modelo del coordinador y cada agente instalado.
- **Dejar activado el flujo automático** y tener un revisor que nunca es el modelo que escribió el cambio.
- **Cambiar a Manual** y fijar tú el constructor y el revisor.
- **Usarlo con cualquier cuenta:** fijar modelos de Builderforce con el plan de pago, usar el grupo gratuito, o cerrar sesión y traer tu propio inicio de sesión, modelo local o agente instalado.
- **Pedir un diagrama o un gráfico** y copiarlo desde el chat.
- **Pulsar Arriba** en un cuadro de mensaje vacío para recuperar lo que preguntaste antes.

---

**Lecturas relacionadas:** [Trae tu propio agente de programación](/blog/bring-your-own-coding-agent) · [Mira lo que cambiaron tus agentes](/blog/see-what-your-agents-changed-on-the-canvas) · [Read, prove, build: el bucle interno](/blog/read-prove-build-the-inner-loop)

Actualiza la extensión de VS Code a la versión 2026.11.263 o posterior, abre las opciones del chat y prueba la pestaña Agentes.
