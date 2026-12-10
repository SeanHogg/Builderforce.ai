# El Canvas es el Mundo de agentes: lo que funciona hoy y hacia dónde vamos

Ayer mostramos cómo [iniciar un equipo de agentes a partir de un kit de inicio](/blog/start-an-agent-team-from-a-starter-kit). Esta entrada es para equipos que están evaluando si BuilderForce encaja con su forma de trabajar con agentes: lo que puedes hacer hoy, el modelo hacia el que avanzamos y lo que viene después. La última parte es una hoja de ruta, no funciones disponibles, y lo decimos en cada lugar donde aparece.

## Lo que puedes hacer hoy

Estos pasos funcionan ya, en builderforce.ai (Studio y Creation Canvas) y en VS Code.

1. **Crea el equipo.** Ejecuta `/starter-kit growth-workforce`. Escribe un equipo de crecimiento de cinco agentes: executive, research, content, sales y knowledge. El equipo tiene un presupuesto diario, autonomía supervisada y fuentes de prueba, así que puedes ver el ciclo completo sin conectar nada. En la web, la respuesta propone `/launch` como siguiente paso.
2. **Lánzalo.** Ejecuta `/launch`. En la web inicia o reinicia la ejecución de la app en la pestaña de tu navegador. En VS Code abre el lanzador. Si el manifiesto declara agentes, el equipo se carga junto a la app.
3. **Abre el Mundo de agentes.** Una app formada solo por agentes no tiene página que previsualizar, así que la vista previa ahora se abre en su Mundo de agentes. En una app que también tiene página, aparece un selector **Agentes** a su lado.
4. **Acepta y luego inicia.** El Mundo de agentes muestra lo que pide el equipo: las herramientas y el presupuesto de cada agente, el nivel de autonomía, las acciones externas que puede realizar y las fuentes que lee. Nada se ejecuta ni se gasta hasta que pulsas **Aceptar y activar**. Después inicia el equipo. El gasto se muestra mientras trabaja.
5. **Trabaja desde la sala.** En la sala 3D del Canvas, cada agente tiene un escritorio. Desde él puedes lanzar el equipo, revisar lo que pide ese agente, responder a sus aprobaciones y orientarlo o cancelarlo.

Cada acción externa de los agentes del kit, como una publicación o un lead en el CRM, es simulada y se registra con sus fuentes. Con autonomía supervisada, cada una espera primero a una persona.

Por el camino también corregimos algunas cosas. El editor de código vuelve a cargar (se quedaba en «Cargando…»), la pestaña activa del editor se lee bien en el tema claro, y el diagnóstico ahora registra los comandos `/` que ejecutaste, con su resultado o el motivo por el que se rechazaron.

## El modelo de trabajo, en palabras sencillas

Las piezas de hoy funcionan, pero algunas están una al lado de la otra en lugar de unidas: la vista previa, la sala y el chat muestran cada uno el equipo a su manera. Este es el modelo hacia el que avanzamos:

- **Un manifiesto define la app y sus agentes.** `/starter-kit` lo escribe. El manifiesto dice qué agentes existen, qué puede usar cada uno, cuánto pueden gastar y cuándo se ejecutan.
- **Un manifiesto se ejecuta en cualquier lugar.** El mismo archivo, con el mismo comportamiento, en una pestaña del navegador, en VS Code o en un contenedor en la nube. El host aporta una página, una conexión al modelo y almacenamiento. El runtime hace el resto.
- **El Canvas es el Mundo de agentes.** El tablero, el chat, la app y la sala 3D son vistas de un mismo mundo. Un agente es un único registro, que se muestra como una tarjeta en el tablero, una figura en la sala, un participante en el chat y una fila en el Mundo de agentes.
- **Un agente es una «persona informática».** Tiene una personalidad, reglas, acciones y memoria, y cumple órdenes. La personalidad y la memoria son las mismas que ya usan tus agentes registrados en la nube, no un segundo sistema.
- **El chat dirige al equipo.** Los agentes escriben en el chat del canvas. El propio chat (el Brain) es un agente coordinador: menciona a un agente con `@` para asignarle trabajo u orientarlo, y el Brain cambia el tablero y la sala por ti.
- **Play ejecuta el canvas.** Un solo botón inicia los servicios de la app, el equipo y sus programaciones, con la revisión de permisos integrada. `/launch` y los demás botones pasan a ser nombres de la misma acción.

## Lo que viene después

El trabajo llega por fases, y no prometemos fechas. Las primeras fases van antes porque eliminan duplicaciones que las siguientes multiplicarían.

```bf-figure
{
  "kind": "flow",
  "title": "Hoja de ruta: de las piezas de hoy a un solo Mundo de agentes",
  "steps": [
    { "label": "Un agente, cualquier host", "note": "Los agentes del manifiesto reciben la personalidad y la memoria que ya tienen los agentes registrados. El equipo pasa al runtime, así que todos los hosts ejecutan el mismo código.", "hue": "make" },
    { "label": "Un mundo, un Play", "note": "Los agentes se convierten en nodos del canvas, entran en el chat, y Play inicia la app, el equipo y las programaciones a la vez.", "hue": "run" },
    { "label": "Los agentes construyen el canvas", "note": "A un agente se le pueden conceder acciones del canvas para que añada los componentes que su tarea necesita.", "hue": "run" },
    { "label": "Ejecuciones programadas en la nube", "note": "Los planes de pago programan un canvas para que se ejecute en un contenedor en la nube, con el cómputo de su plan.", "hue": "measure" }
  ],
  "caption": "Planificado, no disponible. Cada fase se apoya en la anterior."
}
```

- **Una especificación de agente y una memoria.** Un agente del manifiesto, una tarjeta del tablero y un agente registrado en la nube pasan a ser la misma persona, con una personalidad y una memoria que mejora con lo que hace.
- **El equipo dentro del runtime.** Hoy el navegador y VS Code montan el equipo cada uno a su manera. Después, el equipo, su programador de tareas y sus herramientas pasan al propio runtime, para que todos los hosts tengan el mismo comportamiento. Eso incluye las programaciones en VS Code, que hoy no se ejecutan allí.
- **Agentes en el canvas y en el chat.** El equipo pasa a formar parte del canvas, y la sala, el tablero y el chat lo leen. Los mensajes de los agentes aparecen en el chat, y `@agente` asigna u orienta.
- **Agentes que añaden lo que necesitan.** Un kit, o tu propio manifiesto, puede permitir que un agente añada los componentes del tablero que pide su tarea.
- **Canvas programados en la nube.** Los planes de pago podrán programar un canvas para que se ejecute en la nube con un temporizador, usando el cómputo de su plan. Los planes gratuitos se ejecutan mientras el canvas está abierto, o con «Ejecutar ahora».

## Lo que todavía no hace

- **El equipo se ejecuta en la pestaña de tu navegador o en el lanzador de VS Code.** Si la cierras, el equipo se detiene. Su historial se guarda, así que continúa cuando vuelves a abrir el proyecto y aceptas de nuevo.
- **Todavía nada ejecuta agentes del manifiesto en la nube,** y allí nada se ejecuta según una programación.
- **Los agentes todavía no escriben en el chat,** y no pueden añadir componentes al canvas.

Para probar lo que funciona hoy, ejecuta `/starter-kit growth-workforce` y luego `/launch`, lee lo que pide el equipo y pulsa Aceptar cuando estés listo.
