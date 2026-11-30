Un entorno de ejecución en el navegador siempre ha tenido una dependencia silenciosa: la Internet pública. Cada vista previa descarga sus paquetes de una CDN. Cada recarga vuelve a preguntar. Para un equipo en una red regulada, en un tren o en una demo en un pabellón de congresos, «funciona en tu pestaña» llevaba una nota al pie: «si esm.sh está accesible».

Esta versión quita la nota al pie. También adelanta más problemas a antes de la vista previa, en lugar de mostrarlos después, y arranca un proyecto desde una carpeta de tu equipo con un único archivo de ajustes.

Si aún no conoces el entorno, empieza por [BuilderForce WebContainers es de código abierto](/blog/builderforce-webcontainers-open-source). Lo que sigue supone que construyes con Builderforce o que integras el entorno en tu propio producto.

## Recargar sin red

Una vez que una vista previa se ha cargado, recargarla ya no hace ninguna petición de red. El entorno resuelve cada rango de dependencia a una versión exacta (`react@^18` pasa a ser `react@18.3.1`) y guarda en la caché del propio navegador cada respuesta de paquete cuya dirección nombra una versión exacta. Un rango, `latest` o una dirección sin versión nunca se guarda, así que nada puede quedar obsoleto. Si la caché no está disponible, por ejemplo en una ventana privada, el entorno recurre a la red.

Las demos sin conexión dejan de ser una apuesta. Carga el proyecto mientras tengas conexión, cierra el portátil en el tren y ábrelo de nuevo.

## Paquetes desde tu propia infraestructura

Para algunos equipos la caché no basta. La primera carga sigue siendo una petición a una CDN pública, y en una red aislada o regulada esa petición es justo el problema.

El entorno incluye ahora un proxy de paquetes de referencia. Obtiene los paquetes del registro de npm (o de tu propio espejo), convierte cada uno en un módulo ES y lo sirve desde un servidor que tú operas. Apunta el entorno hacia él y nada llega a una CDN pública.

```bf-figure
{
  "kind": "compare",
  "title": "De dónde viene un paquete",
  "columns": [
    { "title": "Por defecto", "hue": "muted", "items": ["La vista previa consulta una CDN pública", "Rápido y sin configuración", "Requiere acceso de salida a esa CDN", "No es una opción tras un cortafuegos estricto"] },
    { "title": "Tu propio proxy", "hue": "run", "items": ["La vista previa consulta tu servidor", "Los paquetes se guardan en tu disco", "Solo tu servidor habla con el registro", "Nada llega a una CDN pública"] }
  ],
  "caption": "Misma vista previa, mismos paquetes. Lo único que cambia es la dirección que consulta el entorno. Ejecuta el servidor de referencia con bfwc-package-proxy, o llámalo desde tu propio framework."
}
```

Es la misma idea de caché de paquetes que antes, trasladada al interior de tu perímetro.

## Los problemas aparecen antes de que se ejecute la vista previa

La comprobación de tipos ya se ejecutaba en el navegador. Cambian dos cosas.

**Lint.** Actívalo en el worker de comprobación y ESLint se ejecuta tras la comprobación de tipos con la configuración flat de tu proyecto. Sus mensajes llegan en la misma lista que los errores de tipos, etiquetados con la regla, de modo que un panel y un bucle de agente cubren ambos.

**Componentes.** Un archivo `.vue` o `.svelte` con script en TypeScript también se comprueba ahora. Los errores se informan en la línea y la columna dentro del componente, y una importación del componente se tipa con sus props reales en lugar de `any`. (Las plantillas de Vue aún no se comprueban a nivel de tipos.)

```bf-figure
{
  "kind": "flow",
  "title": "Lo que te llega antes de pulsar Run",
  "steps": [
    { "label": "Tipos", "note": "TypeScript sobre tu tsconfig, ahora también con los scripts dentro de archivos .vue y .svelte.", "hue": "prove" },
    { "label": "Lint", "note": "ESLint con tu configuración flat, en el mismo worker. Desactivado hasta que lo actives.", "hue": "prove" },
    { "label": "Vista previa", "note": "Solo entonces se ejecuta la aplicación, y un fallo que quede es de ejecución.", "hue": "make" }
  ],
  "caption": "Un informe, un solo lugar para leerlo, y el mismo informe vuelve al agente que escribió el código."
}
```

De paso se cierran dos huecos de compilación. Un proyecto que lista varias páginas en su configuración de Vite ahora las compila todas en una sola pasada, incluidos los scripts de módulo en línea, con el código compartido en fragmentos compartidos. Y los módulos de runas de Svelte 5 (`counter.svelte.ts`, `store.svelte.js`) se compilan.

## Un entorno Node más completo

Algunos programas se detenían por una limitación, no por un error del programa. Varias de esas limitaciones han desaparecido.

- **Los programas Node pueden abrir WebSockets.** Funcionan el cliente `ws` y el `WebSocket` global, contra servidores que se ejecutan en el mismo entorno.
- **Los ciclos de importación se comportan como en Node.** Las importaciones de módulos ES son enlaces vivos, así que un ciclo que lee un valor antes de que el otro módulo termine ya no ve `undefined`.
- **`execSync` y `spawnSync` funcionan** cuando tu página anfitriona está aislada de origen cruzado. Es opcional. El entorno sigue sin exigir nunca el aislamiento y sin establecer nunca esas cabeceras por ti. En una página no aislada, las llamadas lanzan un error claro que dice qué falta.
- **Los scripts de instalación pueden ejecutarse.** `npm install --no-ignore-scripts` ejecuta `postinstall`, limitado si quieres a los paquetes que nombres. Siguen desactivados salvo que lo pidas.
- **Un paquete solo nativo te dice qué hacer.** Instalar `sharp` o `better-sqlite3` te dejaba con algo roto. Ahora el mensaje nombra el paquete y sugiere una alternativa en WebAssembly.

El shell gana `fg` y `bg` (control de trabajos) y aritmética `$(( ))`, para que los scripts de un README se ejecuten tal como están escritos.

## Arrancar un proyecto local desde un solo manifiesto

`bfwc-launch` ejecuta un proyecto desde una carpeta de tu equipo, dirigido por `.builderforce/builderforce.json`:

```json
{
  "version": 1,
  "name": "shop",
  "services": { "web": { "runtime": "node", "command": "npm run dev" } },
  "setup": ["npm install"],
  "startPage": "/index.html",
  "ingress": { "proxies": [{ "path": "/api", "target": "http://127.0.0.1:4000" }] },
  "egress": ["https://api.example.com"],
  "cdnPins": ["react@^18.3.0"]
}
```

```bf-figure
{
  "kind": "screen",
  "frame": "Lo que prepara el manifiesto",
  "ratio": 1.7,
  "regions": [
    { "label": "Pasos de preparación", "note": "Se ejecutan en orden antes de arrancar nada; el primer fallo detiene el lanzamiento", "x": 3, "y": 8, "w": 30, "h": 36, "hue": "build" },
    { "label": "Tu aplicación", "note": "Se abre en la página de inicio que elegiste", "x": 36, "y": 8, "w": 36, "h": 36, "hue": "make" },
    { "label": "Proxy /api", "note": "Mismo origen, hacia un servicio de tu equipo", "x": 75, "y": 8, "w": 22, "h": 36, "hue": "run" },
    { "label": "Controles de salida y versiones fijadas", "note": "Solo los orígenes que enumeras; las versiones que fijas", "x": 3, "y": 50, "w": 94, "h": 18, "hue": "prove" },
    { "label": "Respaldo estático", "note": "¿Sin manifiesto? La carpeta se sirve como un sitio", "x": 3, "y": 74, "w": 94, "h": 18, "hue": "muted", "style": "ghost" }
  ],
  "caption": "Preparación, página de inicio, proxy de API, lista de salida y versiones fijadas caben en un solo archivo. Sin ningún archivo, la carpeta se abre igualmente como sitio estático."
}
```

Por defecto, el lanzador solo escucha en tu propio equipo, y sus puntos de control exigen un token generado en cada lanzamiento. Añade `--lan` y podrás abrir la aplicación en tu teléfono, en la misma red. Es la prueba real de un diseño, y ahora es una sola opción. Al activarla se muestra una advertencia, y a partir de ahí cada petición, en cada origen, debe llevar el token de lanzamiento. Cualquier otra recibe un 403.

## Lo que cuesta arrancar

Un proceso en un proyecto grande costaba más cuantos más archivos tenía el proyecto. Medido en un Ryzen 7 7735HS, con el worker de reserva precalentado activado:

```bf-figure
{
  "kind": "compare",
  "title": "Un arranque repetido de proceso, según el tamaño del proyecto",
  "columns": [
    { "title": "Sin el worker de reserva", "hue": "muted", "items": ["100 archivos: 3 ms", "1.000 archivos: 19 ms", "10.000 archivos: 199 ms"] },
    { "title": "Con el worker de reserva", "hue": "good", "items": ["100 archivos: 0,39-0,66 ms", "1.000 archivos: 0,39-0,66 ms", "10.000 archivos: 0,39-0,66 ms"] }
  ],
  "caption": "Constante respecto al tamaño del proyecto. Una petición de la página a un servidor del entorno tarda menos de 1 ms de ida y vuelta, y una vuelta de WebSocket de 16 bytes 0,18 ms. Medido con los scripts de benchmark del propio proyecto; tu hardware dará otras cifras."
}
```

No hemos medido el tiempo de la primera página de Next.js, así que no damos ninguno.

## Dónde encaja en el método

Builderforce sigue un arco, **Idea → Make → Run → Measure**, y cada fase recorre [Leer, Probar, Construir](/blog/read-prove-build-the-inner-loop).

```bf-figure
{
  "kind": "flow",
  "title": "Dónde cae cada capacidad",
  "steps": [
    { "label": "Probar", "note": "El lint y la comprobación de componentes adelantan los fallos a antes de la vista previa, para que una prueba falle rápido y barato.", "hue": "prove" },
    { "label": "Construir", "note": "Compilaciones multipágina, módulos de runas y un entorno Node más completo hacen que la aplicación construida sea la que querías.", "hue": "build" },
    { "label": "Run", "note": "Las recargas sin conexión, tu propio proxy de paquetes y el lanzador local llevan el entorno adonde están tus restricciones.", "hue": "run" }
  ],
  "caption": "El entorno es una capacidad de Make y Run. Estos cambios amplían dónde puede ejecutarse y lo que detecta por el camino."
}
```

El trabajo cae sobre todo en **Run**, la fase en que una idea se encuentra con las restricciones de otros: un cortafuegos, un teléfono, una conexión inestable, una revisión de seguridad. Un entorno que necesita la Internet pública falla esa fase antes que el producto. Las comprobaciones pertenecen a **Probar**, porque la prueba más barata es la que falla antes de que nada se ejecute. Las correcciones de compilación y de Node son **Construir**, y eliminan las sorpresas de «funciona en Node, no en la pestaña» que minaban la confianza en la vista previa.

## Qué puedes hacer hoy con esto

- **Hacer una demo sin conexión**, tras una sola carga.
- **Ejecutar el entorno dentro de tu red** apuntándolo a tu propio proxy de paquetes.
- **Ver los errores de lint y de componentes** en el mismo informe que tus errores de tipos y en el bucle del agente.
- **Construir un sitio multipágina** y usar módulos de runas de Svelte 5.
- **Abrir un proyecto en tu teléfono** con `bfwc-launch --lan`.

Los artículos anteriores cubren el resto: [una aplicación full-stack en una pestaña](/blog/your-full-stack-app-now-runs-in-your-browser-tab), [por qué una vista previa en blanco ahora se explica](/blog/a-blank-preview-now-tells-you-why), [agentes que ejecutan su propio código](/blog/agents-that-run-their-own-code), [agentes que se ejecutan dentro de tu aplicación](/blog/agents-that-run-inside-your-app) y [el IDE en el navegador](/blog/in-browser-ide-and-collaboration).

---

[Ver la página del entorno](/open-source/builderforce-webcontainers) o [abre un lienzo](/create) y ejecuta algo.
