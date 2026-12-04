Su equipo ya tiene un agente de programación. Probablemente más de uno. Alguien jura por Claude Code, otra persona vive en Codex, una tercera se pasó a Kimi el mes pasado, y la CLI de Gemini está instalada "por si acaso".

Cada uno vive en su propia terminal, con su propio historial, su propia idea del proyecto y sin memoria del plan que acordó el resto del equipo. Pregunte "¿qué decidimos sobre el flujo de inicio de sesión?" y la respuesta dependerá de la ventana que esté mirando.

Los agentes son buenos. El problema es que ninguno está *en la misma sala* que todo lo demás.

## Un grupo nuevo en el selector

En la aplicación de escritorio, el cuadro de chat tiene un selector **Actuar como**. Hasta ahora listaba los agentes que BuilderForce asignaba a su trabajo. Ahora tiene un segundo grupo debajo: **Agentes locales**.

```bf-figure
{
  "kind": "screen",
  "frame": "El selector Actuar como",
  "ratio": 1.62,
  "regions": [
    { "label": "Agentes de BuilderForce", "note": "Los agentes asignados a este proyecto, como antes", "x": 4, "y": 8, "w": 44, "h": 34, "hue": "idea" },
    { "label": "Agentes locales", "note": "Claude Code, Codex, Kimi, Gemini CLI: encontrados en su equipo, sin configuración", "x": 4, "y": 46, "w": 44, "h": 28, "hue": "make" },
    { "label": "Añada el suyo", "note": "Cualquier agente con Agent Client Protocol: un comando y sus argumentos", "x": 4, "y": 78, "w": 44, "h": 14, "hue": "accent" },
    { "label": "El chat", "note": "Respuestas, llamadas a herramientas y aprobaciones del agente que actúa", "x": 52, "y": 8, "w": 44, "h": 84, "hue": "run" }
  ],
  "caption": "Los agentes instalados se detectan automáticamente. Si el suyo no aparece, regístrelo una vez con un comando y aparecerá junto a los demás."
}
```

No hay nada que instalar ni conectar para los más comunes: si Claude Code, Codex, Kimi o la CLI de Gemini está en su equipo, aparece en la lista. Si usa otro, cualquier agente que hable el Agent Client Protocol se puede añadir con un comando y argumentos en los ajustes.

Elija uno y los turnos del chat pasan a ese agente.

## Cómo es un turno

```bf-figure
{
  "kind": "flow",
  "title": "Un turno, con un agente local actuando",
  "steps": [
    { "label": "Chat", "note": "Usted escribe la petición donde ya están el plan y el tablero.", "hue": "idea" },
    { "label": "Agente local", "note": "El agente elegido responde en su equipo. Su respuesta llega al chat en directo y sus llamadas a herramientas aparecen en el seguimiento.", "hue": "make", "tag": "en su equipo" },
    { "label": "Tarjeta de aprobación", "note": "Cuando quiere ejecutar algo o cambiar un archivo, recibe la tarjeta de siempre para aprobar u omitir. En modo Auto continúa.", "hue": "run" },
    { "label": "Resultado", "note": "El resultado llega a la misma conversación, y el chat recuerda la sesión del agente para el siguiente turno.", "hue": "measure" }
  ],
  "caption": "Detener cancela al agente a mitad de turno. Volver a un agente de BuilderForce es un clic, y el historial sigue en un solo sitio."
}
```

Tres detalles hacen que se sienta como una sola herramienta y no como una terminal añadida a la fuerza:

**Es el mismo chat.** Las respuestas llegan a la conversación en la que ya está. Las llamadas a herramientas aparecen en el seguimiento como las de cualquier otro agente. No hay una segunda ventana que mantener sincronizada.

**Usted mantiene el control.** Las solicitudes de permiso llegan como la tarjeta de aprobar u omitir que ya conoce. ¿Prefiere dejarlo correr? El modo Auto aprueba por usted. En cualquier caso, Detener cancela al agente.

**Recuerda.** Cada chat conserva su propia sesión de agente entre turnos, de modo que "ahora haz lo mismo para la página de registro" funciona, porque el agente aún sabe qué era "lo mismo".

El agente se ejecuta en su equipo con su propio inicio de sesión, y la conversación queda en su historial de chat de BuilderForce.

```bf-figure
{
  "kind": "compare",
  "title": "Terminales separadas, o un solo chat",
  "columns": [
    { "title": "Cada agente en su propia terminal", "hue": "muted", "items": ["Un historial por herramienta", "Copiar el plan a mano", "Aprobaciones enterradas en avisos de terminal", "Cambiar de agente es cambiar de ventana", "Nada se conecta con el tablero"] },
    { "title": "Un chat, cualquier agente", "hue": "make", "items": ["Una conversación, actúe quien actúe", "El plan y el tablero ya están ahí", "Aprobar u omitir con una tarjeta", "Cambiar de agente en el selector", "El trabajo sigue unido al proyecto"] }
  ],
  "caption": "Los agentes no cambian. Lo que cambia es que ahora trabajan dentro del lugar donde ya viven el plan, el tablero y la prueba."
}
```

## Dónde encaja en el método

El método de BuilderForce es un ciclo: [Leer, Probar, Construir](/blog/read-prove-build-the-inner-loop) para pasar de una idea a hacer algo, y luego ejecutarlo y medirlo. Leer y probar son baratos a propósito, para que la decisión de construir sea una decisión real.

Esto desbloquea la etapa **Hacer**, en concreto el paso **Construir**. Construir es donde está el trabajo caro, y también donde las preferencias son más fuertes: el agente en el que confía, ajustado a sus hábitos, con su propia cuenta. Ya no tiene que elegir entre ese agente y un espacio de trabajo compartido.

Use el agente en el que confía para construir. BuilderForce se queda con todo lo que lo rodea: el plan que dice qué construir, el tablero que lo sigue y la prueba que dice si funcionó.

## Qué puede hacer hoy con esto

- **Construir con el agente en el que confía** y mantener el plan, el tablero y la prueba en el mismo lugar.
- **Cambiar de agente a mitad de proyecto** sin perder la conversación: probar la misma tarea con un segundo agente y comparar.
- **Aprobar cambios con una tarjeta** en lugar de responder a avisos de terminal, o activar el modo Auto cuando prefiera no hacerlo.
- **Traer un agente que no conocemos**: si habla el Agent Client Protocol, basta un comando y argumentos.
- **Su inicio de sesión sigue siendo suyo**: el agente se ejecuta en su equipo con su propio inicio de sesión, y la conversación queda en su historial de chat de BuilderForce.

---

**Lecturas relacionadas:** [Leer, Probar, Construir: el bucle interno](/blog/read-prove-build-the-inner-loop) · [Ejecute la app que su tablero acaba de construir](/blog/run-your-app-on-the-canvas)

Abra la aplicación de escritorio, elija **Agentes locales** en el selector Actuar como y encárguele su próxima tarea.
