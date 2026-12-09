Si querías empezar desde un kit inicial, o ejecutar un comando, tenías que cambiar a la aplicación de escritorio. En la web, escribir `/` en el compositor no hacía nada. La idea estaba en tu lienzo, el kit que querías existía, y el camino más corto entre ambos pasaba por otra ventana.

Esa brecha está cerrada. Los comandos `/` ya funcionan en el compositor web: en el panel del Brain, en Studio y en el lienzo de creación.

## Escribe `/` y mira qué puedes hacer

Escribe `/` y se abre una lista de sugerencias con los comandos disponibles. Las opciones del prompt también tienen una pestaña **Acciones**, así que puedes encontrar un comando sin recordar su nombre. `/help` lo lista todo.

```bf-figure
{
  "kind": "screen",
  "frame": "El lienzo de creación, con / escrito en el prompt",
  "ratio": 1.62,
  "regions": [
    { "label": "Tu tablero", "note": "La idea en la que trabajas, intacta", "x": 4, "y": 8, "w": 92, "h": 52, "hue": "idea" },
    { "label": "Sugerencias de comandos", "note": "/starter-kit, /help y el resto, filtrados mientras escribes", "x": 22, "y": 50, "w": 56, "h": 26, "hue": "make" },
    { "label": "Prompt", "note": "/ starter-kit react-node", "x": 22, "y": 82, "w": 56, "h": 12, "hue": "accent" }
  ],
  "caption": "El prompt está abajo y centrado en el lienzo. La lista de comandos se abre justo encima, así que el tablero sigue a la vista mientras eliges."
}
```

## De la idea a un inicio en marcha, en una línea

El primer comando disponible en la web es `/starter-kit <kit>`. En un tablero vacío, `/starter-kit react-node` crea una aplicación nueva a partir de ese kit y la abre. No le pide a un modelo que escriba nada: es determinista, así que es instantáneo y te da la misma aplicación cada vez.

```bf-figure
{
  "kind": "flow",
  "title": "De una línea a una aplicación abierta",
  "steps": [
    { "label": "Escribe", "note": "/starter-kit react-node en el prompt, sobre un tablero vacío", "hue": "idea" },
    { "label": "Crea", "note": "Se crea una aplicación nueva desde el kit. Sin viaje de ida y vuelta al modelo: sin esperas y sin variaciones.", "hue": "make" },
    { "label": "Abre", "note": "La aplicación se abre en el tablero, lista para tu primer cambio.", "hue": "make", "tag": "en el tablero" }
  ],
  "caption": "El comando y su resultado aparecen en el historial del chat, así que ves lo que ha pasado. Ninguno de los dos se envía nunca al modelo."
}
```

Como el comando nunca llega al modelo, no gastas un turno, ni esperas uno, para algo que tiene una única respuesta correcta. Guarda el modelo para lo que requiere criterio: qué debería hacer la aplicación a continuación.

## No todo está en la web todavía

Algunos comandos aún no están disponibles en la web. Siguen apareciendo en la lista, atenuados, con el motivo al lado, por ejemplo “Disponible por ahora en la aplicación de escritorio”. Nunca te quedas dudando de si un comando existe.

`/launch`, `/manifest`, `/loc` y `/scan` llegarán a la web. Hasta entonces, siguen en la aplicación de escritorio.

```bf-figure
{
  "kind": "compare",
  "title": "Escritorio y web, los mismos comandos",
  "columns": [
    { "title": "Aplicación de escritorio", "hue": "muted", "items": ["Escribe / y elige un comando", "/starter-kit crea y abre una aplicación", "/help lo lista todo", "Comando y resultado visibles en el chat"] },
    { "title": "En la web", "hue": "make", "items": ["Escribe / y elige un comando", "/starter-kit crea y abre una aplicación", "/help lo lista todo", "Comando y resultado visibles en el chat", "Funciona en el panel del Brain, Studio y el lienzo"] }
  ],
  "caption": "Los mismos comandos, el mismo comportamiento, donde sea que converses con el Brain. Los comandos que aún no están en la web lo dicen, en lugar de desaparecer."
}
```

## Dónde encaja en el método

Esto encaja en **Make**, el paso de Idea a Make. Es el movimiento inicial de construir. Read y Prove te dicen si una idea merece construirse; los primeros minutos de Build son donde más impulso se pierde, porque entre una idea en el lienzo y una aplicación en marcha hay un tramo de preparación: elegir una pila tecnológica, montar la estructura, encontrar el lugar desde el que empezar a cambiar cosas.

`/starter-kit` elimina ese tramo. Tienes una idea en el tablero, escribes una línea y se abre una aplicación en marcha en el mismo tablero. A partir de ahí no estás preparando, estás haciendo: pide el primer cambio, míralo y sigue. Esa es la brecha de preparación, y en la web ahora mide una sola línea.

## Qué puedes hacer hoy

- **Empezar desde un kit sin salir del navegador.** `/starter-kit react-node` en un tablero vacío te da una aplicación nueva, abierta y lista.
- **Encontrar comandos sin memorizarlos.** Escribe `/`, o usa la pestaña Acciones en las opciones del prompt.
- **Obtener el mismo comportamiento en todas partes.** Panel del Brain, Studio, lienzo: los mismos comandos, con los mismos resultados.
- **Conservar un registro claro.** El comando y su resultado quedan en el historial del chat.

---

**Lecturas relacionadas:** [Empieza un equipo de agentes desde un kit inicial](/blog/start-an-agent-team-from-a-starter-kit) · [Ejecuta la aplicación que tu tablero acaba de construir](/blog/run-your-app-on-the-canvas) · [Read, Prove, Build: el bucle interior](/blog/read-prove-build-the-inner-loop)

[Abre un lienzo](/create) y escribe `/`.
