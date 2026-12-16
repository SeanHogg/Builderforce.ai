Un agente va por la mitad de un cambio. Ya ha leído los archivos que necesita y ha planificado la edición, y está a punto de ejecutar tu batería de pruebas. Tú quieres un minuto para revisar lo que lleva hecho. Hasta hoy había un solo botón para eso, **Detener**, y Detener termina la ejecución. El plan, el contexto que había construido y su lugar en el trabajo desaparecían, y recuperarlos significaba empezar de nuevo.

La maqueta del Agent World siempre había dibujado un chip de Pausar junto a Seguir en cada agente. Lo habíamos dejado fuera del producto a propósito, porque ningún host podía retener de verdad una ejecución, y no mostramos un botón que no hace nada. Esa carencia ya está resuelta.

## Qué hace Pausar

Pausar retiene una ejecución en su **siguiente límite de paso seguro**: el hueco entre un turno del modelo y el siguiente, o entre una llamada a herramienta y la siguiente. Nunca corta por la mitad una llamada a herramienta ni una respuesta en streaming. Si hay un comando en marcha cuando pulsas Pausar, el comando termina, y la ejecución espera antes de iniciar el siguiente. **Reanudar** continúa exactamente desde ese punto, sin repetir nada y sin perder nada.

```bf-figure
{
  "kind": "flow",
  "title": "Dónde se puede retener una ejecución",
  "steps": [
    { "label": "Turno del modelo", "note": "El modelo responde o pide herramientas. Una pausa pulsada ahora surte efecto cuando la respuesta ha terminado.", "hue": "idea" },
    { "label": "Límite de paso", "note": "No hay nada en curso, así que la ejecución espera aquí hasta que pulses Reanudar.", "hue": "accent", "tag": "retenida aquí" },
    { "label": "Llamada a herramienta", "note": "Una herramienta se ejecuta hasta completarse. La ejecución vuelve a comprobar antes de que empiece la siguiente herramienta.", "hue": "make" },
    { "label": "Límite de paso", "note": "La misma comprobación, antes de cada herramienta y antes de cada turno del modelo.", "hue": "accent", "tag": "o aquí" }
  ],
  "caption": "La ejecución comprueba si hay una pausa en un solo lugar: el bucle del agente que usan todas las superficies. El chat web, el Canvas y la extensión de VS Code se comportan igual, porque todos pasan por ese bucle."
}
```

Dos reglas hacen que sea seguro usarlo:

- **Detener siempre gana.** Una ejecución en pausa que detienes termina limpiamente. No se queda esperando un Reanudar que nunca llegará, y cada llamada a herramienta que tenía planificada recibe una respuesta de "detenida", así que el historial de la conversación queda completo.
- **Una pausa se aplica a todo el equipo.** Un agente que ha delegado trabajo en subagentes se pausa junto con ellos, y Reanudar los libera a la vez. Un subagente que arranca mientras su agente propietario está en pausa arranca también en pausa.

## Dónde lo encontrarás

```bf-figure
{
  "kind": "compare",
  "title": "Un solo control, en cada superficie que muestra un agente en marcha",
  "columns": [
    { "title": "Cuadro de chat y del Canvas", "hue": "make", "items": ["Pausar aparece junto a Detener mientras hay una ejecución en curso", "Cambia a Reanudar mientras la ejecución está retenida", "El mismo botón en el chat de VS Code"] },
    { "title": "Agent World", "hue": "idea", "items": ["Un chip de Pausar / Reanudar en la barra de acciones de cada agente que trabaja", "Un agente en pausa se queda quieto, con la cabeza inclinada y una etiqueta de En pausa", "Su carril en la línea de tiempo muestra cuándo se pausó"] }
  ],
  "caption": "Todas las superficies llaman al mismo verbo de pausa del almacén de ejecuciones. En VS Code, el panel lo envía al host de la extensión, que es donde realmente se ejecuta la ejecución, igual que hace con Detener."
}
```

No verás Pausar en una ejecución que no puede retener. Un turno respondido por un agente local externo (un agente ACP como Claude Code ejecutándose en tu máquina) no pasa por nuestro bucle, así que su cuadro de chat solo ofrece Detener. Los agentes de Workforce del lanzador tampoco tienen el chip.

## Dónde encaja en el método

Pausar pertenece al tercer acto, **Construir**. [Leer y Probar](/blog/read-prove-build-the-inner-loop) no cuestan nada y deciden qué merece la pena construir. Construir es donde los agentes gastan tu presupuesto. Ver cómo construyen los agentes solo es útil si puedes intervenir sin tirar lo que ya han hecho. Antes de este cambio, las únicas opciones eran dejar que una ejecución terminara o acabar con ella. Ahora hay una tercera: retenerla, mirar lo que ha hecho y decidir.

## Qué puedes hacer con él hoy

- **Revisar el trabajo a mitad de camino.** Pausa antes de que el agente ejecute tus pruebas o haga push, lee el diff y luego Reanuda.
- **Pausar a todo un equipo de revisión a la vez.** Pausar al agente propietario retiene a cada revisor que inició, y Reanudar los libera a la vez.
- **Pausar desde el mundo 3D.** Selecciona un agente en el Agent World, pulsa Pausar en su barra de acciones y su carril en la línea de tiempo mostrará cuánto tiempo estuvo retenido.

---

**Lecturas relacionadas:** [El Canvas es el Agent World](/blog/the-canvas-is-the-agent-world) · [Ejecuta la app que tu tablero acaba de construir](/blog/run-your-app-on-the-canvas)

[Abre un canvas](/create), inicia un agente y pulsa Pausar mientras trabaja.
