Tienes una campaña en tu lienzo. Tiene un título, un estado y una imagen. ¿Está lista para enviarse?

Hasta ahora, la tarjeta no podía decírtelo. La audiencia estaba en un panel, el remitente en otro y la página de destino en un tercero. Un agente podía trabajar en ella, pero averiguar si el trabajo era bueno te tocaba a ti. Y el World en 3D, donde podías ver a tus agentes, era un lugar para mirar el trabajo, mientras lo organizabas en un tablero aparte.

Ahora el World es donde haces el trabajo. Pones cosas en su suelo, entras en ellas, se las entregas a los agentes y compruebas lo que vuelve.

## Organízalo donde puedas verlo

Pulsa **Añadir objeto**, elige lo que quieras y haz clic en el punto del suelo donde debe estar. Arrástralo para moverlo. Arrastra desde su conector hasta otro objeto para unir los dos. Selecciona varios objetos, dibuja en el suelo o míralo todo desde arriba. Todo esto se hace en el World, sin cambiar a un tablero aparte.

```bf-figure
{
  "kind": "screen",
  "frame": "El World, con una campaña seleccionada",
  "ratio": 1.62,
  "regions": [
    { "label": "El suelo", "note": "Tus objetos están donde los pusiste, unidos por las conexiones que trazaste", "x": 4, "y": 8, "w": 62, "h": 72, "hue": "make" },
    { "label": "Campaña de correo", "note": "Seleccionada: mover, cambiar el tamaño, conectar o entrar", "x": 22, "y": 42, "w": 28, "h": 24, "hue": "accent" },
    { "label": "Panel lateral", "note": "Los agentes, el diseño de la oficina o el interior del objeto en el que entraste", "x": 69, "y": 8, "w": 27, "h": 72, "hue": "idea" },
    { "label": "Construir · Añadir · Sistemas · Mapa · Conectar · Herramientas", "x": 4, "y": 86, "w": 62, "h": 9, "hue": "make" }
  ],
  "caption": "Un dibujo de la idea, no una captura. El lugar donde miras el trabajo es el lugar donde lo cambias."
}
```

## Entra en una campaña

Selecciona la campaña y pulsa **Entrar**. Sus partes están ahora a tu alrededor como salas: audiencia, correo, remitente, marca, oferta, página de destino y resultados. Hay tres formas de leerla.

- **Partes** muestra lo que contiene cada sala. Cambia un campo ahí o abre el objeto al que pertenece.
- **Flujo** muestra lo que pasa de una parte a la siguiente. Reprodúcelo para seguirlo paso a paso.
- **Comprobaciones** enumera las reglas que debe cumplir la campaña, por ejemplo, que haya un remitente. Cuando una falla, **Corregir** te lleva a la parte que necesita trabajo.

```bf-figure
{
  "kind": "flow",
  "title": "El flujo dentro de una campaña de correo",
  "steps": [
    { "label": "De la audiencia al correo", "note": "Cuántos mensajes se enviaron.", "hue": "run", "tag": "contado" },
    { "label": "Del correo al clic", "note": "Cuántas personas hicieron clic.", "hue": "run", "tag": "contado" },
    { "label": "Del clic a la página de destino", "note": "Hoy nada relaciona un clic con una visita a la página, así que no se muestra ningún número.", "hue": "muted", "tag": "sin medir" },
    { "label": "De la página al contacto y a los ingresos", "note": "Tampoco se mide, y así se dibuja.", "hue": "muted", "tag": "sin medir" }
  ],
  "caption": "Un paso que nadie cuenta nunca aparece como cero. Ves dónde terminan tus números."
}
```

Diez tipos de objeto tienen partes, flujo y comprobaciones propias. Entre ellos están las campañas, los flujos de trabajo, los sitios web, los conjuntos de datos, los embudos de ventas, los cursos y los planes de pruebas. También puedes entrar en los demás y ver sus campos y conexiones.

## Dale una tarea a un agente y comprueba que la hizo

Abre **Agentes** y elige quién debe hacer el trabajo. El panel te guía por cinco pasos, y el botón grande muestra el siguiente.

```bf-figure
{
  "kind": "flow",
  "title": "De una frase a un resultado comprobado",
  "steps": [
    { "label": "Describir", "note": "Qué hace aquí el agente, qué objetos puede leer o editar, cuándo debe preguntarte antes y cuándo está terminado el trabajo.", "hue": "idea" },
    { "label": "Guardar", "note": "La tarea se queda en la sesión, para que puedas ejecutarla de nuevo.", "hue": "make" },
    { "label": "Ejecutar", "note": "El agente trabaja dentro de la aplicación de la sesión. Si no está en marcha, primero se inicia.", "hue": "run" },
    { "label": "Observar", "note": "Mira en qué objeto trabaja y qué pasos da. Oriéntalo con un mensaje o detenlo.", "hue": "run" },
    { "label": "Validar", "note": "Cada uno de tus puntos de «Terminado cuando» queda como superado, no superado o sin comprobar.", "hue": "measure" }
  ],
  "caption": "Comprueba un modelo distinto del que hizo el trabajo, y tiene que mostrar pruebas. Sin pruebas, la respuesta es «sin comprobar»."
}
```

Los límites que pones se hacen cumplir. Un agente que solo puede leer un objeto no puede cambiarlo.

Dos cosas que conviene saber antes. La sesión tiene que estar guardada en tu espacio de trabajo, y necesita una aplicación en la que trabajen los agentes. Si inicias tú la ejecución, su ventana debe seguir abierta. Para que los agentes trabajen cuando no estás, [ejecuta la sesión con una programación](/blog/your-board-works-while-you-sleep), que requiere un plan de pago.

## Diseña la oficina donde ocurre

Tu World tiene una oficina, y puedes hacer que se parezca a la tuya. Define la altura de cualquier pieza sobre su suelo. Añade plantas por encima y por debajo de la planta baja. Pon piezas en capas que puedes ocultar o bloquear juntas. Coloca una pieza dentro de otra y luego entra en ella.

Si tienes un modelo 3D, tráelo. El diseñador lee archivos GLB, glTF, OBJ, STL y STEP de hasta 50 MB y te muestra el tamaño real antes de colocar nada. También puedes llevarte tu oficina como archivo **GLB**, un formato estándar que otras herramientas 3D pueden abrir. Abre ese archivo aquí más adelante y volverá a ser la oficina. Antes de guardarlo, ves lo que se deja fuera por ser privado.

Después, asigna los escritorios. Una pieza puede pertenecer a una persona, un agente, una reunión o una sesión, y ahí es donde están cuando no tienen otro sitio en el que estar.

Ahora puedes mirar atrás. Elige hoy, ayer, esta semana o un solo día, y el World reproduce lo que quedó registrado: agentes trabajando, tareas que se movieron, ediciones, reuniones y commits. Solo ves aquello a lo que ya tienes acceso. Las llamadas a herramientas de un agente se guardan una a una durante 30 días y, después, como totales diarios.

## Qué cambia para ti

```bf-figure
{
  "kind": "compare",
  "title": "«¿Está lista la campaña?»",
  "columns": [
    { "title": "Antes", "hue": "muted", "items": ["Abrir la tarjeta", "Buscar la audiencia, el remitente y la página en sitios distintos", "Pedir a un agente que la termine", "Leer todo lo que hizo para ver si está bien"] },
    { "title": "En el World", "hue": "make", "items": ["Entrar en la campaña", "Leer sus comprobaciones", "Pulsar Corregir o dar la tarea a un agente", "Ver qué puntos se superaron, con las pruebas"] }
  ],
  "caption": "La pregunta es la misma. La respuesta está ahora en un solo lugar."
}
```

## Dónde encaja en el método

Builderforce sigue un arco: Idea → Make → Run → Measure → Reach. Dentro hay un ciclo que te lleva de Idea a Make: [Read → Prove → Build](/blog/read-prove-build-the-inner-loop). Read y Prove no gastan nada, para que decidir construir sea una decisión de verdad.

Entrar en un objeto es el mismo hábito, aplicado al trabajo que ya tienes. Lees sus partes y su flujo, y sus comprobaciones muestran lo que falta antes de que pagues por nada.

La lista «Terminado cuando» hace por una tarea lo que Prove hace por una idea. Escribes qué contaría como éxito antes de que empiece el trabajo, para que el resultado pueda fallar. **Run** es donde trabaja el agente, y **Measure** es donde su resultado se encuentra con tu lista. Un paso sin medir en un flujo también es útil ahí: te muestra qué empezar a contar.

## Pruébalo hoy

- **Entra en algo que ya hiciste.** Empieza por una campaña o un sitio web y lee sus comprobaciones.
- **Escribe un punto de «Terminado cuando»** y dale la tarea a un agente.
- **Pon tu propio escritorio en la oficina** y asígnatelo.
- **Reproduce el día de ayer.**

Organizas, editas y exportas en el mismo World: en la web, en BuilderForce Desktop y en nuestra extensión para editores. Una sesión guardada en tu espacio de trabajo se abre en los tres, así que lo que cambias en uno está también en los otros. En BuilderForce Desktop y en la extensión, un solo icono abre el World y el chat juntos.

---

**Lecturas relacionadas:** [Diseña la sala en la que te reúnes](/blog/design-the-room-you-meet-in) · [Pausa un agente y continúa donde lo dejó](/blog/pause-an-agent-and-pick-up-where-it-left-off) · [Ejecuta la aplicación que tu tablero acaba de construir](/blog/run-your-app-on-the-canvas)

[Abre un lienzo](/create), pon algo en el suelo y entra.
