Hasta ahora, BuilderForce se negaba a ejecutar un modelo que no cabía en la memoria de tu equipo. Tenías que elegir uno más pequeño o un modelo en la nube.

Es una mala elección cuando se trata de un contrato, de código sin publicar o de un plan que aún no has contado a nadie. Son las tareas para las que quieres un modelo más grande, y también las que menos te apetece subir.

Ahora BuilderForce ejecuta modelos más grandes que tu memoria en tu propio equipo: en la extensión de BuilderForce para VS Code, en BuilderForce Desktop (la aplicación de escritorio) y con la línea de comandos `bfi`.

**Es lento, así que úsalo para trabajo que pueda esperar.** GLM 4.5 Air, una descarga de 73 GB, escribe cerca de un token por segundo en nuestro PC de pruebas, y un token es una palabra corta o parte de una. Una respuesta de 1000 tokens tarda más o menos entre 14 y 19 minutos. Está bien para una revisión, un plan o un borrador que recoges por la mañana. Es demasiado lento para un chat en directo.

## Cómo funciona un modelo de 73 GB con menos memoria

Esto funciona con un tipo de modelo llamado mezcla de expertos. Un modelo así está dividido en muchos «expertos» y usa solo unos pocos para cada token que escribe. Los demás no tienen que estar en memoria en ese momento.

```bf-figure
{
  "kind": "flow",
  "title": "Qué ocurre con cada token",
  "steps": [
    { "label": "El modelo se queda en su archivo", "note": "bfi, nuestro propio motor, deja los expertos en tu disco cuando no caben todos en memoria.", "hue": "make" },
    { "label": "Un token necesita unos pocos expertos", "note": "bfi los lee del archivo, salvo que ya estén en memoria.", "hue": "run" },
    { "label": "Los más usados se quedan en memoria", "note": "El siguiente token que los necesite no espera al disco.", "hue": "run" },
    { "label": "Recibes la misma respuesta", "note": "Cuánto hay en memoria cambia la velocidad, no el texto.", "hue": "good" }
  ],
  "caption": "El disco hace parte del trabajo que haría la memoria. Por eso funciona un modelo más grande, y por eso va más lento."
}
```

## Qué hemos medido

Hemos ejecutado dos de estos modelos a tamaño completo, en un PC con un Ryzen 7 7735HS, 62,8 GiB de memoria y un disco NVMe.

```bf-figure
{
  "kind": "bars",
  "title": "Tokens por segundo en nuestro PC de pruebas (más es mejor)",
  "max": 6,
  "rows": [
    { "label": "GLM 4.5 Air, 73 GB, más grande que la memoria", "value": 0.9, "note": "0,9 a 1,2", "hue": "accent" },
    { "label": "Qwen3 30B-A3B, 18,6 GB, todo en memoria", "value": 5.6, "note": "5,6 a 5,9", "hue": "run" },
    { "label": "Qwen3 30B-A3B, expertos limitados a 8 GiB, primera respuesta", "value": 3.4, "note": "3,4 a 3,7", "hue": "make" },
    { "label": "Qwen3 30B-A3B, expertos limitados a 8 GiB, segunda respuesta", "value": 3.1, "note": "3,1 a 3,3", "hue": "make" }
  ],
  "caption": "Ambos modelos son archivos Q4_K_M y se ejecutaron en la CPU. Cada barra marca el extremo inferior de su intervalo."
}
```

Con GLM 4.5 Air, el primer token de un prompt corto llegó entre 25 y 28 segundos después de la carga. Un prompt largo tarda mucho más: con uno de unos 1100 tokens, más o menos dos páginas de texto, el primer token tardó tres minutos.

El gráfico muestra la línea de comandos `bfi`. En el motor que usa la extensión de VS Code, GLM 4.5 Air escribió de 0,9 a 1,1 tokens por segundo, y Qwen3 30B-A3B de 4,4 a 5,4 con todo en memoria.

Las filas de Qwen3 muestran un segundo uso. Con sus expertos limitados a 8 GiB, ese modelo de 18,6 GB ocupó 9,3 GB de memoria en total. Así que, aunque un modelo quepa, puedes darle menos y guardar el resto para tus otros programas.

## Tus otros programas van primero

No tienes que calcular ningún tamaño de memoria. El motor toma lo que está libre, menos 2 GiB. Mientras el modelo está cargado, devuelve memoria en pocos segundos cuando otros programas la necesitan, y la vuelve a tomar más tarde. Lo probamos iniciando un programa que ocupó 6 GB en mitad de una respuesta. El modelo mantuvo su velocidad.

Para elegir tú el tamaño, usa el ajuste `builderforce.localModels.expertMemory` en la extensión, o la variable de entorno `BFI_EXPERT_MEMORY` con la línea de comandos, también para `bfi serve`. Un valor tiene la forma `24GiB`. En un Mac, el sistema indica más memoria libre de la que hay en realidad, así que fija un tamaño si tu Mac empieza a usar la memoria de intercambio.

## Qué darle y qué no

```bf-figure
{
  "kind": "compare",
  "title": "GLM 4.5 Air a cerca de un token por segundo",
  "columns": [
    { "title": "Trabajo que puede esperar", "hue": "good", "items": ["Revisar un documento que no puedes subir", "Una segunda opinión sobre un plan", "Un primer borrador, iniciado por la noche", "Trabajo en un tren o en una red cerrada"] },
    { "title": "Usa un modelo más pequeño o en la nube", "hue": "muted", "items": ["Un chat en directo", "Cambios rápidos mientras miras", "Un agente que da muchos pasos", "Lo que necesites en el próximo minuto"] }
  ],
  "caption": "Inícialo, haz otra cosa y vuelve cuando esté la respuesta."
}
```

**Privado y sin conexión.** Una vez descargado el modelo, no necesita conexión. Tu prompt y la respuesta se procesan en tu equipo y no llegan a ningún proveedor de modelos. Si has iniciado sesión en la extensión, los chats terminados pueden sincronizarse con tu cuenta de BuilderForce. Elige el modo **Solo local** para que el historial también se quede en tu equipo.

**No cuenta para tu plan.** Los turnos en el dispositivo se ejecutan en tu equipo, así que no gastan la cuota de ningún plan.

## Dónde encaja en el método

Builderforce sigue un arco, Idea → Crear → Operar → Medir → Alcance. Dentro hay un ciclo para pasar de Idea a Crear: Leer → Probar → Construir. Leer y Probar no gastan nada, para que la decisión de construir sea una decisión de verdad.

Lo que esto desbloquea es **Probar**. En ese paso ordenas las formas de poner a prueba una idea, de la más barata a la más cara, y anotas el número que te haría parar. Merece una segunda opinión meditada, y ocurre cuando la idea todavía es confidencial. Hasta ahora, BuilderForce solo podía darte esa opinión con un modelo que cupiera en tu memoria, o desde la nube.

Ahora también puede ejecutar un modelo más grande en tu propio equipo. Probar también admite la espera: veinte minutos son poco frente a semanas construyendo lo que no era. Después construyes con modelos más rápidos, y en Medir comparas el resultado con el número que anotaste.

## Pruébalo

Necesitas un modelo de mezcla de expertos, un disco rápido y espacio libre suficiente para la descarga. Empieza por Qwen3 30B-A3B: con 18,6 GB, es el más sencillo de los dos.

```sh
bfi fit Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi serve
```

`bfi fit` te dice antes de la descarga si el modelo puede funcionar en tu equipo. Mientras `bfi serve` está en marcha, la extensión y BuilderForce Desktop lo encuentran y muestran sus modelos en **En este dispositivo**. Para GLM 4.5 Air, usa `unsloth/GLM-4.5-Air-GGUF:Q4_K_M` en los dos primeros comandos. Necesitas bfi 2026.12.33 o posterior.

Tiene dos límites. Se ejecuta en la CPU, no en la tarjeta gráfica. Y no funciona en el navegador, donde una página dispone como máximo de 4 GiB de memoria.

```bf-figure
{
  "kind": "launch",
  "title": "Consíguelo",
  "links": [
    { "label": "Descarga BuilderForce Desktop o bfi", "href": "/download", "note": "La aplicación de escritorio para tu equipo y la línea de comandos para desarrolladores", "hue": "make" },
    { "label": "Lee sobre el motor", "href": "/open-source/builderforce-inference", "note": "Qué es bfi, qué admite y con qué licencia se distribuye", "hue": "build" }
  ]
}
```

---

**Lecturas relacionadas:** [Tus propios modelos de IA, en tu propio equipo](/blog/local-models-in-the-desktop-app) · [Leer, probar, construir: por qué leer una idea no debería costar nada](/blog/read-prove-build-the-inner-loop)

[Descárgalo](/download), hazle una pregunta que pueda esperar y lee la respuesta por la mañana.
