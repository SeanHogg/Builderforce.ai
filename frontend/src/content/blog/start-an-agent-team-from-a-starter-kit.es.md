# Pon en marcha un equipo de agentes desde un kit de inicio y trabaja con él en la sala

[Los agentes ya se ejecutan dentro de tu app](/blog/agents-that-run-inside-your-app) y [aparecen en la sala](/blog/your-agents-join-the-room). Hasta ahora tenías que escribir el equipo tú mismo: los roles, las herramientas, el presupuesto, quién informa a quién. La mayoría de la gente quiere ver un equipo trabajando antes de diseñar uno.

**Desde esta versión, un equipo es un kit de inicio.** Pide uno, lánzalo y cinco agentes empiezan a trabajar en la pestaña de tu navegador con reglas que puedes leer antes de que se ejecute nada.

## Lo que te da el kit

`growth-workforce` es un pequeño equipo de salida al mercado:

| Agente | Rol | Qué hace |
|---|---|---|
| executive | supervisor | Lee las fuentes, detecta una oportunidad y se la pasa al equipo |
| research | researcher | Busca en lo leído y registra hallazgos con una confianza honesta |
| content | writer | Redacta una publicación y la publica, citando sus fuentes |
| sales | sales | Registra un lead y su motivo. Contactar con alguien es un paso aparte |
| knowledge | librarian | Mantiene ordenados los registros de conocimiento del equipo |

Incluye dos objetivos semanales (leads cualificados y publicaciones publicadas), un presupuesto diario de 2,00 $ para todo el equipo, límites por agente de tokens, dólares y pasos, y autonomía **supervisada**. Sus tres fuentes de información son datos de prueba, etiquetados como tales, así que puedes ver el ciclo completo sin conectar nada. Uno de esos elementos incluso lleva una instrucción inyectada que se indica a los agentes que ignoren.

También hay un kit `agents` con un equipo de programación: un coordinador, un desarrollador y un tester que trabajan en tu app desde dentro de su entorno. Ambos kits se pueden componer por sí solos, sin frontend, o unirse a una app que ya tengas.

## Pídelo en cualquier chat

Di «créame un equipo de agentes y ponlo en marcha» allí donde hables con BuilderForce:

| Dónde lo pides | Qué ocurre |
|---|---|
| Creation Canvas | El modelo crea el kit, o añade el equipo a la app que estás construyendo, reinicia la ejecución de la app y lanza el equipo |
| Studio | Lo mismo, en la vista previa del proyecto |
| El chat de la app web | El modelo añade el equipo a tu proyecto y te dice que abras su vista previa, donde se lanza |
| VS Code | El modelo añade el equipo a tu espacio de trabajo y, con tu aprobación, ejecuta `/launch` por ti |

También puedes hacerlo a mano: `/starter-kit growth-workforce` y luego `/launch` en VS Code, o Run en la vista previa de Studio. Una app formada solo por agentes ahora se ejecuta en la vista previa del navegador, y la vista previa se abre en su Mundo de agentes.

Empieces como empieces, el modelo te dice el único paso que te corresponde: aceptar lo que pide el equipo.

## Nada se ejecuta hasta que aceptas

Lanzar un equipo no lo pone en marcha. El Mundo de agentes muestra primero lo que pide el equipo: cada agente con sus herramientas y su presupuesto, el nivel de autonomía, las acciones externas que puede realizar y las fuentes que lee. No se ejecuta nada, ni se gasta nada, hasta que una persona pulsa **Aceptar y activar**. Si lo rechazas, no se ha iniciado nada.

```bf-figure
{
  "kind": "flow",
  "title": "Del kit a un equipo trabajando",
  "steps": [
    { "label": "Lanzar", "note": "El equipo se carga junto a tu app. Todavía no se ejecuta nada.", "hue": "make" },
    { "label": "Revisar y aceptar", "note": "Agentes, herramientas, presupuestos, autonomía y acciones externas, antes de gastar nada.", "hue": "make" },
    { "label": "Iniciar", "note": "El líder del equipo recibe los objetivos y reparte el trabajo entre los demás.", "hue": "run" },
    { "label": "Aprobar", "note": "Con autonomía supervisada, cada acción externa espera a una persona.", "hue": "measure" }
  ],
  "caption": "Los mismos pasos en el lanzador de VS Code, en la vista previa de Studio y en la sala 3D."
}
```

Cada acción externa que realizan los agentes del kit, una publicación, un lead en el CRM, un mensaje, es **simulada**: se registra con sus fuentes y no se envía nada al exterior. Con autonomía supervisada, además, cada una espera primero tu aprobación.

## Trabaja con ellos desde la sala

Abre la mesa de un agente en la sala 3D del Creation Canvas y podrás hacerlo todo allí, sin cambiar a la vista previa:

- **Lanzar** el equipo en la ejecución de la app en el navegador.
- **Revisar y aceptar** lo que pide ese agente: sus herramientas, las externas entre ellas, y la autonomía del equipo.
- **Iniciar el equipo.**
- **Responder a las aprobaciones de ese agente.** Cada mesa muestra solo las acciones pendientes de su propio agente, con el motivo que dio.
- **Orientar o cancelar** al agente, y hablar de ello en el chat del lienzo.

La mesa y el Mundo de agentes son dos vistas de un mismo equipo. Aprueba una acción en la mesa y desaparece del Mundo de agentes, y al revés.

## Si cierras la pestaña

El historial y el conocimiento del equipo se guardan como punto de control en tu navegador. Vuelve a abrir el proyecto, acepta de nuevo el equipo y [vuelve desde su punto de control](/blog/close-the-tab-your-app-is-still-there) con los mismos registros. Nada se ejecuta dos veces y ninguna acción se registra dos veces.

## Lo que todavía no hace

- **Se ejecuta en la pestaña de tu navegador.** Cierra el proyecto y el equipo se detiene. Un alojamiento duradero en la nube para agentes está en la hoja de ruta.
- **En un destino de despliegue en la nube, los agentes todavía no tienen modelo.** Por ahora, ejecuta el equipo localmente en el navegador.
- **Las fuentes son datos de prueba.** Existe un conector en vivo para Hacker News, desactivado por defecto. Otras fuentes llegarán con el Source SDK.

Pon en marcha el kit, lee lo que pide y pulsa Aceptar cuando estés conforme.
