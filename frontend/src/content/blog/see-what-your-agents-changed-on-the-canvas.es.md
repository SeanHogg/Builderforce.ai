Le pidió a un agente que arreglara el error de inicio de sesión. Dice que ha terminado. ¿Qué hizo realmente?

Hasta ahora las vías honestas eran una pull request que había que esperar o una copia local que no tenía. Si su equipo trabaja por completo en la nube —un tablero, unos cuantos agentes, un navegador—, no había ninguna pantalla donde la respuesta a «¿qué ha cambiado?» estuviera junto a lo que intentaba entender: el propio código.

## La hoja de Cambios

Abra la superficie de **Conocimiento** de su lienzo. Es la misma imagen viva de su código que ya usa para leer un proyecto: módulos, los archivos que contienen, cómo se conectan. Ahora tiene un control más: un chip de **Cambios** en la cabecera que cuenta los archivos que han tocado sus agentes, y una hoja detrás.

```bf-figure
{
  "kind": "screen",
  "frame": "La imagen del código, con la hoja de Cambios abierta",
  "ratio": 1.62,
  "regions": [
    { "label": "La imagen del código", "note": "Módulos y archivos como ya los conoce", "x": 4, "y": 8, "w": 58, "h": 74, "hue": "idea" },
    { "label": "Cambios", "note": "Cada archivo tocado: estado, ticket, agente, hace cuánto", "x": 65, "y": 8, "w": 31, "h": 74, "hue": "make" },
    { "label": "Chip de la cabecera", "note": "El recuento y si hay un agente en marcha", "x": 4, "y": 88, "w": 30, "h": 8, "hue": "accent" },
    { "label": "Expandir un archivo", "note": "Recuento de líneas y diff, cargados solo cuando lo pide", "x": 38, "y": 88, "w": 58, "h": 8, "hue": "accent" }
  ],
  "caption": "Cada fila se lee como una línea de un registro de cambios: el archivo, si se añadió, modificó o eliminó, «Ticket #42 · coder» y cuándo. El diff solo se carga para el archivo que abre."
}
```

Cada fila le dice cuatro cosas sin abrir nada: **qué archivo**, **qué le pasó**, **qué ticket y qué agente** lo escribió y **hace cuánto**. Expanda una fila y verá el recuento de líneas y el diff: las líneas cambiadas con tres líneas de contexto a cada lado, como se lee una pull request.

## De dónde sale

Conviene decirlo claramente, porque es la razón de que funcione sin copia local.

Los agentes que escriben su código en la nube hacen commit en una rama del ticket en el que trabajan, y cada escritura queda registrada en ese ticket. La hoja de Cambios lee ese registro de todo el proyecto y muestra el último cambio de cada archivo. Cuando expande uno, la plataforma lee ese archivo desde la rama del ticket y desde el punto en que se bifurcó, y el navegador calcula la diferencia.

```bf-figure
{
  "kind": "flow",
  "title": "De la escritura de un agente a la hoja en su navegador",
  "steps": [
    { "label": "Escribir", "note": "Un agente hace commit de un cambio en la rama de su ticket y la plataforma lo registra en ese ticket.", "hue": "make" },
    { "label": "Reunir", "note": "Una lectura recoge el último cambio de cada archivo en todos los tickets del proyecto, el más reciente primero.", "hue": "make" },
    { "label": "Mostrar", "note": "La hoja los lista. Se actualiza más rápido mientras un agente trabaja y más despacio cuando no hay nada en marcha.", "hue": "run", "tag": "en su navegador" }
  ],
  "caption": "Nada de esto necesita su máquina. Es el propio registro de la nube de lo que escribieron sus agentes, mostrado sobre la imagen del código en el que lo escribieron."
}
```

Algunos límites, con franqueza. La hoja se actualiza cada pocos segundos mientras hay una ejecución en curso y cada veinte más o menos cuando no la hay, y se detiene por completo cuando la pestaña está en segundo plano, así que dejarla abierta no cuesta nada. Muestra lo que ha llegado a la rama del ticket, no pulsaciones aún sin commit. Y es una vista: no fusiona nada ni cambia nada por usted.

## De la fila al ticket

Cada fila conoce su ticket. Elija una y el ticket se abre en una pestaña nueva, con su historial, sus ejecuciones y su propia pestaña de Cambios: pasar de «este archivo parece mal» a «díselo al agente» es un clic, no una búsqueda.

## Dónde encaja en el método

El arco va de Idea a Hacer, Ejecutar y Medir, y el bucle interno de Hacer es Leer, Probar, Construir. Leer y probar son gratis, y ese es el punto: deciden si construir merece la pena. Construir es el acto caro y, hasta ahora, su evidencia llegaba tarde, como una pull request ya terminada.

```bf-figure
{
  "kind": "compare",
  "title": "La distancia entre una escritura y un veredicto",
  "columns": [
    { "title": "Antes", "hue": "muted", "items": ["Pedir un cambio al agente", "Esperar a que termine", "Abrir una pull request o una copia local", "Buscar los archivos en una herramienta de diff", "Averiguar a qué ticket pertenecen"] },
    { "title": "En el lienzo", "hue": "make", "items": ["Pedir un cambio al agente", "Ver los archivos aterrizar en la imagen", "Expandir uno y leer el diff", "Abrir su ticket desde la fila"] }
  ],
  "caption": "El cambio se lee donde se entiende el código, en el momento en que llega, que es cuando corregir cuesta menos."
}
```

Así el paso Hacer se vuelve visible mientras aún ocurre, y eso es lo que hace que valga la pena empezar los dos siguientes, Ejecutar y Medir. Usted lee lo construido antes de que se ejecute, no después de que ya haya entregado algo.

## Qué puede hacer hoy

- **Ver aterrizar el trabajo de un agente** en la imagen de su código, desde cualquier navegador, sin instalar nada.
- **Ver quién escribió qué**: cada archivo cambiado lleva su ticket y su agente, así que un proyecto con varios agentes sigue siendo legible.
- **Revisar el diff en el sitio** y abrir el ticket desde la fila cuando haga falta hablar con el agente.
- **Dejarlo abierto en una segunda pantalla** durante una ejecución larga: se actualiza más rápido mientras un agente trabaja y se calla al cambiar de pestaña.

---

**Lecturas relacionadas:** [Apunte a una carpeta y vea qué sabe](/blog/point-it-at-a-folder-and-see-what-it-knows) · [Ejecute la app que su tablero acaba de construir](/blog/run-your-app-on-the-canvas) · [El Creation Canvas no es una ventana de chat](/blog/creation-canvas-beyond-chat)

[Abra un lienzo](/create) y pida a un agente que cambie algo.
