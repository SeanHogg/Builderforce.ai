Tu app tiene un servidor. En algún lugar del proyecto hay un `server.js` que arranca Express, o una pequeña app de Hono, con `GET /api/todos`, `POST /api/todos` y un `/api/todos/:id` para el elemento que estás editando. En la vista previa todo funcionaba: la página llamaba a la API y la API respondía.

Luego pulsabas Publicar y, hasta ahora, lo único que se ponía en línea era el sitio estático. Las páginas cargaban. Las llamadas que hacían a `/api` no tenían nada detrás. La lista volvía vacía, el formulario enviaba los datos a ninguna parte y nada en la pantalla explicaba por qué. La salida habitual era alquilar un servidor, mantenerlo encendido y apuntar el sitio hacia él, o reescribir el backend a mano.

Ya no tienes que hacer ninguna de las dos cosas. Builderforce ahora lee tu servidor y, cuando aplicas la conversión en el panel Publicar, pone su API en línea junto con el sitio.

## Qué pasa cuando aplicas la conversión

```bf-figure
{
  "kind": "flow",
  "title": "De un servidor escrito a mano a una API alojada",
  "steps": [
    { "label": "Leer", "note": "Builderforce encuentra el servidor de Express o Hono de tu proyecto y enumera las rutas que declara, con los routers montados y las rutas base ya resueltos.", "hue": "read" },
    { "label": "Convertir", "note": "Cada ruta que puede convertir con seguridad se convierte en un handler alojado. Las rutas con parámetros como /todos/:id funcionan.", "hue": "make" },
    { "label": "Aprobar", "note": "Cada ruta convertida se te muestra como el handler en el que se ha convertido, junto con las comprobaciones de inicio de sesión encontradas delante de ella. Se publica en cuanto la apruebas.", "hue": "prove", "tag": "tú decides" },
    { "label": "En línea", "note": "Tu sitio publicado responde a sus propias llamadas a la API, sin ningún servidor tuyo detrás.", "hue": "run", "tag": "en la plataforma" }
  ],
  "caption": "La conversión ocurre cuando la aplicas en el panel Publicar, sobre el código que realmente tienes. No hay que cambiar nada del proyecto antes."
}
```

**Tus datos tienen colecciones propias.** Cuando una ruta lee o guarda registros, su handler usa las colecciones `srv-` propias y separadas de tu sitio, que crea la conversión. No son las colecciones en las que escriben los formularios de tu sitio, pero tienen los mismos límites que los formularios: el mismo tamaño máximo para lo que se guarda y el mismo cupo diario de escrituras por colección. Un handler no puede gastar el presupuesto de una colección más rápido que un formulario, y solo puede llegar a las colecciones de su propio sitio.

**Apruebas cada ruta convertida antes de que se ejecute.** Ninguna ruta convertida se publica a ciegas, ni siquiera una estática que se limita a responder. El panel Publicar muestra el handler que se generó para cada ruta y las comprobaciones de inicio de sesión encontradas delante de ella. Una ruta sin ninguna se marca, porque una vez publicada es pública. Los handlers que escribe un agente también esperan tu aprobación. La conversión la aplicas tú al pulsar Aplicar (y publicar) en el panel Publicar; nada se convierte por sí solo.

## Las rutas que no se convirtieron aparecen en una lista, con el motivo

Hay código de servidor que una regla no puede convertir en un handler alojado, y hay código que no puede ejecutarse en un sitio alojado de ninguna manera. Builderforce no adivina en ninguno de los dos casos. Cada una de esas rutas aparece en el panel Publicar con su motivo, y ninguna impide que el resto de tu app se publique.

```bf-figure
{
  "kind": "screen",
  "frame": "Panel Publicar — servidor",
  "ratio": 1.5,
  "regions": [
    { "label": "Convertidas por regla", "note": "GET /api/todos y POST /api/todos, cada una como su handler, y también un GET /api/health estático", "x": 4, "y": 8, "w": 58, "h": 36, "hue": "make" },
    { "label": "Pendientes de tu aprobación", "note": "Cada ruta convertida, como GET y POST /api/todos, con el handler generado al lado y un aviso en cada ruta que será pública", "x": 66, "y": 8, "w": 30, "h": 36, "hue": "prove" },
    { "label": "Sin convertir, con el motivo", "note": "Websocket, temporizador en segundo plano, driver de base de datos: nunca van al agente", "x": 4, "y": 50, "w": 58, "h": 34, "hue": "muted" },
    { "label": "Convertir con agente", "note": "Propone handlers para lo que una regla no pudo convertir, como GET /api/todos/:id, middleware o cálculos", "x": 66, "y": 50, "w": 30, "h": 34, "hue": "idea" },
    { "label": "Publicar", "x": 4, "y": 88, "w": 92, "h": 8, "hue": "accent" }
  ],
  "caption": "Todo lo relativo a tu servidor está en un solo lugar, junto al botón Publicar. Una ruta sin convertir es una línea con un motivo, no una publicación fallida."
}
```

Los motivos son claros. Una ruta que ejecuta **middleware** primero, como una comprobación de autenticación o la validación de la petición, no se convierte mediante una regla, porque convertir solo la función final publicaría una ruta protegida como si fuera pública. Una llamada a otro servicio solo se convierte mediante una regla cuando va a una acción de un conector que tu espacio de trabajo tiene conectado: pasa a ser una llamada a través de esa cuenta conectada y, como toda ruta convertida, espera tu aprobación. Una llamada a cualquier otra dirección o a una URL que se construye mientras se ejecuta la ruta, los cálculos reales o un flujo de control que una regla no puede seguir no se convierten mediante una regla; esa ruta queda para el agente. Hay código que nunca podrá ejecutarse en un sitio alojado, se haga lo que se haga: **websockets**, **temporizadores en segundo plano**, **procesos hijo**, **módulos nativos** y **drivers de base de datos**. Esas rutas nunca se envían al agente. Siguen en la lista, para que siempre sepas qué no hace tu API publicada.

## Convertir con agente

Para las rutas que una regla no pudo convertir, pulsa **Convertir con agente**. Una ejecución de agente lee esas rutas y propone un handler para cada una. Tú revisas cada propuesta y apruebas las que quieras. Nada de lo que escribe el agente se publica sin esa aprobación, y lo que rechaces sigue en la lista con su motivo, igual que antes. Las rutas que nunca pueden ejecutarse en un sitio alojado no se envían al agente, y **Convertir con agente** no está disponible para proyectos respaldados por un repositorio.

```bf-figure
{
  "kind": "compare",
  "title": "Publicar una app que tiene servidor",
  "columns": [
    { "title": "Hasta ahora", "hue": "muted", "items": ["La vista previa ejecuta tu servidor", "Publicar pone en línea el sitio estático", "Cada llamada a la API en el sitio publicado falla", "Alquilas un servidor o reescribes el backend", "Nada te dice qué parte falta"] },
    { "title": "Ahora", "hue": "run", "items": ["El panel Publicar lee tu servidor de Express o Hono", "Las rutas que puede convertir pasan a ser handlers alojados cuando las aplicas", "Los datos viven en las colecciones `srv-` propias de tu sitio, con los mismos límites que sus formularios", "Apruebas cada ruta convertida y ves cuáles serán públicas", "El resto aparece con su motivo, y un agente puede proponerlo"] }
  ],
  "caption": "La diferencia que ve un visitante es que la app publicada hace lo que hacía la vista previa."
}
```

## Lo que te cuesta

Nada adicional. No hay que alquilar un servidor aparte, ni mantener despierto un contenedor, ni pagar un despliegue por app. Tu API se ejecuta como handlers en la plataforma que ya aloja tu sitio, así que la app de la vista previa y la app en tu dirección son una sola app, al precio de un sitio estático.

Y no es un camino sin retorno. Los handlers convertidos se exportan con tu app a destinos autoalojados, de modo que si llevas el proyecto a tu propia infraestructura, la API que aprobaste se va con él.

## Dónde encaja en el método

Builderforce ofrece un arco: **Idea → Crear → Operar → Medir → Alcance**. El ciclo que lleva de Idea a Crear es [Leer, Probar, Construir](/blog/read-prove-build-the-inner-loop): leer la idea, elegir la prueba más barata que podría descartarla y solo entonces construir. Este cambio trata del paso siguiente. Desbloquea **Operar** para cada app que tiene su propio servidor.

```bf-figure
{
  "kind": "flow",
  "title": "La etapa que esto desbloquea",
  "steps": [
    { "label": "Idea", "note": "Leer la idea y elegir la prueba", "hue": "idea" },
    { "label": "Crear", "note": "Construir la app, servidor incluido, y verla funcionar en la vista previa", "hue": "make" },
    { "label": "Operar", "note": "Publicarla, y la API funciona con ella", "hue": "run", "tag": "desbloqueado" },
    { "label": "Medir", "note": "Evaluar la prueba frente a la cifra que la detendría", "hue": "measure" }
  ],
  "caption": "Antes de esto, una app con servidor se quedaba en Crear en cuanto salía de la vista previa."
}
```

Por qué Operar importa aquí se ve en el catálogo de pruebas. De las ocho formas de probar una idea, seis publican algo en una dirección que la gente puede abrir: una prueba de humo, un Mago de Oz, una prueba de concepto, un piloto, una línea telefónica y un sistema en producción. La mayoría son una app con backend. Un registro que no guarda nada, o un piloto con la lista vacía, no prueba nada, y una prueba que nunca llega a personas reales nunca llega a [Medir](/blog/grade-the-proof-and-close-the-loop), donde se evalúa su condición de descarte. Poner el servidor en línea es lo que permite que esas seis pruebas funcionen de verdad.

## Qué puedes hacer hoy

- **Publicar una app de Express o Hono tal como está** y que su API responda en tu sitio publicado.
- **Usar parámetros de ruta** como `/api/todos/:id`; una búsqueda por id como esa va al agente.
- **Guardar y leer datos** a través de las colecciones `srv-` propias de tu sitio, con los límites que ya conoces de sus formularios.
- **Aprobar cada ruta convertida** después de ver el handler en el que se convirtió y si una comprobación de inicio de sesión la protege.
- **Ver qué no se convirtió y por qué**, sin que eso bloquee la publicación.
- **Dejar que un agente proponga el resto**, y tener la última palabra en cada propuesta.
- **Llevártelo contigo**: los handlers convertidos se exportan a destinos autoalojados.

---

**Lecturas relacionadas:** [Ejecuta la app que tu tablero acaba de construir](/blog/run-your-app-on-the-canvas) · [La App de tu lienzo ahora es un proyecto real](/blog/your-canvas-app-is-a-real-project) · [Leer, Probar, Construir](/blog/read-prove-build-the-inner-loop)

[Abre un lienzo](/create), construye algo que tenga un servidor y publícalo.
