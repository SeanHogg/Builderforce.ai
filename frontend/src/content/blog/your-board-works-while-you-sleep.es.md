Un tablero lleno de agentes tiene un defecto discreto: solo están despiertos mientras tú lo estás. Cierras la pestaña, cierras el portátil, te vas a casa, y el agente de investigación deja de investigar, el revisor deja de revisar, y la tarjeta que debía estar al día el lunes por la mañana está tan desactualizada como la dejaste.

Eso no es un equipo de trabajo. Es una plantilla muy capaz que solo trabaja mientras tú estás encima.

## El tablero ahora se despierta solo

En los ajustes de un tablero hay ahora una **Programación**. El propietario elige una cadencia, y a esa hora Builderforce despierta el tablero en un contenedor en la nube y los agentes del tablero, los que el equipo de trabajo de tu aplicación ya define, se ponen en marcha por su cuenta. Sin ningún navegador abierto. Sin ningún portátil encendido.

```bf-figure
{
  "kind": "flow",
  "title": "Qué ocurre a la hora que elegiste",
  "steps": [
    { "label": "Programación", "note": "El propietario fija una cadencia para el tablero en sus ajustes de Programación.", "hue": "idea" },
    { "label": "La nube despierta el tablero", "note": "El tablero arranca en un contenedor en la nube, con sus tarjetas y su equipo de trabajo, tal como lo dejaste.", "hue": "run" },
    { "label": "Los agentes se ejecutan", "note": "Cada agente lee su propia memoria de la última ejecución y continúa desde ahí.", "hue": "run" },
    { "label": "Tablero actualizado", "note": "Las tarjetas nuevas y modificadas te esperan la próxima vez que abras el tablero.", "hue": "make", "tag": "mientras no estabas" }
  ],
  "caption": "El mismo tablero, los mismos agentes, las mismas herramientas del lienzo que usas tú. Lo único que falta en la ejecución eres tú."
}
```

Los agentes programados trabajan sobre el propio tablero. Añaden y actualizan tarjetas con las mismas herramientas del lienzo que usas tú, y solo en ese tablero. No pueden irse a editar el de otra persona.

También recuerdan. Cada agente conserva su propia memoria entre ejecuciones, así que la del martes sabe lo que encontró la del lunes. Nada empieza desde una página en blanco.

## Una programación para una sola tarjeta

No solo el tablero puede tener su ritmo. Una tarjeta u objeto concreto puede llevar su propia programación: «cada mañana, el agente de investigación actualiza esta tarjeta».

Esa es la diferencia entre un tablero que se ejecuta y un tablero que se mantiene al día. Un seguimiento de competidores, un resumen semanal de métricas, una lista de lecturas que crece durante la noche: cada tarjeta se mantiene actualizada y el resto del tablero se queda quieto.

## Tú sigues al mando

Dejar que los agentes actúen mientras duermes solo funciona si confías en lo que pueden hacer. Por eso el propietario interviene en dos puntos.

**La programación de cada tarjeta necesita tu aprobación.** Una programación en una tarjeta no arranca en el momento en que alguien la añade. Se ejecuta cuando el propietario del tablero la aprueba en los ajustes de Programación. Y si un colaborador cambia después lo que ejecuta esa tarjeta, la aprobación deja de valer: la tarjeta espera a que vuelvas a revisarla. Nadie puede cambiar en silencio una tarea inofensiva por otra distinta y dejar que se ejecute sin supervisión.

```bf-figure
{
  "kind": "compare",
  "title": "Dos tarjetas en los ajustes de Programación",
  "columns": [
    { "title": "Esperando aprobación", "hue": "muted", "items": ["Actualización de investigación, cada mañana", "Modificada por un colaborador desde la última vez que la viste", "Aún no se ejecuta", "Los ajustes indican el motivo, así sabes qué revisar"] },
    { "title": "Aprobada", "hue": "run", "items": ["Actualización de investigación, cada mañana", "Aprobaste exactamente esta tarea", "Se ejecuta a su hora sin nadie delante", "Si la editas, vuelve a esperar"] }
  ],
  "caption": "Los ajustes enumeran la programación de cada tarjeta con su estado. Si alguna no se ejecuta, se indica el motivo: necesita un plan de pago, necesita un propietario o espera aprobación."
}
```

**Los permisos de los agentes se aprueban de antemano.** Antes de una ejecución programada, el propietario aprueba exactamente lo que los agentes pueden hacer. Si más tarde un agente pide más que eso, la ejecución te espera. No amplía por su cuenta su alcance para seguir adelante. Vuelves a una pregunta clara, no a una sorpresa.

## Qué necesitas

Los agentes programados forman parte de los planes de pago. En una cuenta gratuita o sin sesión iniciada, la programación queda inactiva, y los ajustes lo dicen claramente en lugar de no hacer nada en silencio.

## Dónde encaja en el método

El método de Builderforce es un arco: Idea, Make, Run, Measure. Antes de construir nada, [lees, pruebas y construyes](/blog/read-prove-build-the-inner-loop), y el tablero es donde ocurren las tres cosas.

Pero lo que hiciste solo vale algo cuando **se ejecuta**, y lo que solo se ejecuta mientras lo miras es una demostración. Run es la etapa en la que el trabajo sigue sin ti, y hasta ahora los agentes de un tablero no podían hacerlo. Una programación convierte un tablero que manejas tú en un tablero que opera por sí mismo.

También importa para **Measure**. Una métrica que tienes que acordarte de actualizar es una métrica que se queda obsoleta. Cuando una tarjeta se actualiza sola cada mañana, las cifras con las que decides son las de esta mañana, y la respuesta vuelve a la Idea que inició el ciclo en lugar de esperar a que alguien tenga tiempo.

## Qué puedes hacer hoy

- **Fijar una cadencia en un tablero** y dejar que su equipo de trabajo se ejecute de noche, en la nube, sin nadie con la sesión iniciada.
- **Dar a una sola tarjeta su propia programación**, para que se mantenga al día lo que debe estarlo.
- **Aprobar exactamente lo que se ejecuta**, y ver de un vistazo por qué algo aún no se ejecuta.
- **Dejar que los agentes continúen desde su última ejecución**, porque cada uno conserva su propia memoria.

---

**Lecturas relacionadas:** [Ejecuta la aplicación que tu tablero acaba de construir](/blog/run-your-app-on-the-canvas) · [Agentes que se revisan entre sí](/blog/agents-that-review-each-other) · [El lienzo es el Agent World](/blog/the-canvas-is-the-agent-world)

[Abre un tablero](/create) y fija su primera programación.
