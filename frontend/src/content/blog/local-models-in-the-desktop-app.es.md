Ejecutar un modelo de IA en tu propio equipo siempre ha venido con deberes. Encontrar un runtime. Instalarlo. Averiguar si un modelo cabe en tu memoria antes de pasar veinte minutos descargándolo. Después conectarlo con lo que de verdad querías construir, y esperar que ambos se pongan de acuerdo en un formato.

La mayoría nunca pasa del primer paso, así que la «IA local» sigue siendo algo que hacen otros.

Esa brecha ya está cerrada. BuilderForce Desktop ejecuta los modelos en bfi, nuestro propio motor, y el motor está integrado en los tipos de proyecto de IA de la aplicación. Descargas una aplicación, eliges qué quieres hacer y un modelo que cabe en tu equipo ya está funcionando.

## De la descarga a un modelo que funciona sin conexión

```bf-figure
{
  "kind": "flow",
  "title": "Qué pasa después de descargar BuilderForce Desktop",
  "steps": [
    { "label": "Descarga BuilderForce Desktop", "note": "Un instalador para Windows, macOS o Linux. bfi, el motor, viene incluido.", "hue": "idea" },
    { "label": "Elige un tipo de proyecto de IA", "note": "Crea un modelo desde cero, ajusta uno existente o haz un paquete de conocimiento.", "hue": "make" },
    { "label": "Un modelo a la medida de tu equipo", "note": "BuilderForce Desktop comprueba lo que tu equipo puede manejar y descarga un modelo que cabe.", "hue": "make" },
    { "label": "Funciona sin conexión y sin medición", "note": "Los turnos locales se ejecutan en tu equipo y no cuentan para tu plan.", "hue": "run", "tag": "en tu equipo" }
  ],
  "caption": "Ningún runtime aparte que instalar, y nada de adivinar si un modelo cabe antes de descargarlo."
}
```

Las familias de modelos son Qwen3 y Bonsai de 1 bit. En un equipo más pequeño, BuilderForce Desktop descarga uno de los pequeños modelos Bonsai de 1 bit, de 248 MB, 572 MB o 1,16 GB, el que tu dispositivo pueda manejar. No eliges una cuantización ni lees una tabla de memoria. La aplicación hace las cuentas antes de descargar nada.

Puedes chatear con un modelo en el dispositivo sin cuenta. Para crear un proyecto necesitas una cuenta gratuita.

## Es más rápido, y lo hemos medido

Un modelo local solo sirve si responde a velocidad de lectura en un portátil normal. Por eso esta versión se centró en la ruta de CPU, donde se ejecutan los modelos de la mayoría.

```bf-figure
{
  "kind": "bars",
  "title": "Velocidad de generación antes y después de este trabajo, tokens por segundo (más es mejor)",
  "max": 20,
  "rows": [
    { "label": "Qwen3-0.6B Q4_K_M, antes", "value": 12.6, "note": "12,6", "hue": "muted" },
    { "label": "Qwen3-0.6B Q4_K_M, después", "value": 18.5, "note": "18,5 (1,47×)", "hue": "run" },
    { "label": "Qwen3-0.6B Q8_0, antes", "value": 7.2, "note": "7,2", "hue": "muted" },
    { "label": "Qwen3-0.6B Q8_0, después", "value": 12.2, "note": "12,2 (1,71×)", "hue": "run" },
    { "label": "Bonsai-1.7B de 1 bit, antes", "value": 6.3, "note": "6,3", "hue": "muted" },
    { "label": "Bonsai-1.7B de 1 bit, después", "value": 11.1, "note": "11,1 (1,76×)", "hue": "run" }
  ],
  "caption": "Ryzen 7 7735HS, 8 hilos, solo CPU. Medianas de rondas intercaladas."
}
```

Leer tu prompt también es más rápido: con Qwen3-0.6B Q4_K_M, el procesamiento de un prompt de 512 tokens pasó de 53,7 a 86,9 tokens por segundo, 1,62 veces más rápido. Es la espera antes de que aparezca la primera palabra, y es la que más importa cuando pegas un documento largo.

Para modelos más grandes hay una palanca más. Con la decodificación especulativa, un modelo borrador pequeño propone los siguientes tokens y el modelo grande los comprueba. Qwen3-4B con un borrador de 0,6B es 1,41 veces más rápido que la decodificación normal, y la salida es idéntica: el borrador cambia lo rápido que obtienes la respuesta, nunca cuál es.

**Cómo lo medimos.** Cada cifra de arriba sale de nuestras propias notas de benchmark en el repositorio builderforce-inference, registradas el 23 de diciembre de 2026 en un portátil con Ryzen 7 7735HS y 8 hilos. El equipo estaba ocupado con otras tareas, así que ejecutamos las versiones de antes y de después en rondas intercaladas y damos la mediana de cada una, para que la carga de fondo afecte a ambas por igual. En las mismas rondas también se ejecutaron llama.cpp e ik_llama.cpp. No afirmamos que bfi sea más rápido que ninguno de ellos: un equipo ocupado sirve para comparar el antes y el después de un mismo motor, pero no para clasificar motores entre sí. Una comparación limpia en un equipo en reposo es lo siguiente.

## Dos formas de conseguirlo

La mayoría quiere la aplicación de escritorio. Los desarrolladores que ya tienen sus propias herramientas quizá solo quieran el motor. Ambas son el mismo bfi, y ambas están en una sola página de descarga.

```bf-figure
{
  "kind": "compare",
  "title": "En la aplicación de escritorio o en la línea de comandos",
  "columns": [
    { "title": "BuilderForce Desktop", "hue": "make", "items": ["Un instalador, nada más que configurar", "Elige y descarga un modelo que cabe en tu equipo", "Tipos de proyecto de IA y paquetes de conocimiento", "Funciona sin conexión; los turnos locales no se miden"] },
    { "title": "La línea de comandos bfi", "hue": "build", "items": ["Un binario de la versión, o cargo install desde el código fuente", "bfi fit comprueba que un modelo cabe antes de descargarlo", "bfi serve responde a clientes de OpenAI, Anthropic y Ollama", "Código abierto con licencia MIT"] }
  ],
  "caption": "Los instaladores de BuilderForce Desktop también incluyen la línea de comandos, así que elegir la aplicación nunca te deja sin la CLI."
}
```

En la línea de comandos son tres pasos: comprobar que un modelo cabe, descargarlo y servirlo.

```sh
bfi fit Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi serve
```

Después apunta a él las herramientas que ya usas. Los clientes de estilo OpenAI y Anthropic usan `http://127.0.0.1:11434/v1`; los de estilo Ollama usan `http://127.0.0.1:11434`. Ese es el puerto predeterminado, y el puerto en el que bfi escucha realmente se guarda en `~/.builderforce/bfi.json`.

## Dónde encaja en el método

Builderforce sigue un arco, Idea → Crear → Operar → Medir → Alcance, y un ciclo para pasar de Idea a Crear: Leer → Probar → Construir. Leer y Probar no cuestan nada a propósito, para que la decisión de construir sea una decisión de verdad.

Un modelo local lleva la parte barata de ese ciclo a tu propio equipo. Cuando lees una idea o pruebas una dirección con un modelo en el dispositivo, no cuesta nada en ningún plan y funciona en un tren. Luego, en Crear, los tipos de proyecto de IA son donde construyes: un modelo propio, un modelo ajustado o un paquete de conocimiento del que responde tu modelo. En Operar, sigue funcionando en el mismo equipo, sin conexión y sin contador.

## Qué puedes hacer con ello hoy

- **Descargar BuilderForce Desktop y ejecutar un modelo esa misma tarde**, sin runtime aparte que instalar ni tabla de memoria que leer.
- **Empezar un tipo de proyecto de IA** que crea un modelo desde cero, ajusta uno existente o convierte tu propio material en un paquete de conocimiento.
- **Trabajar sin conexión.** Los turnos en el dispositivo se ejecutan en tu equipo y nunca cuentan para tu plan, sea Free, Pro o Teams.
- **Entrenar tu propio modelo** en Pro y Teams.
- **Usar el motor por separado.** Instala la línea de comandos bfi, comprueba que un modelo cabe y sírvelo a los clientes y scripts que ya tienes.
- **Leer el código fuente.** bfi tiene licencia MIT y está en el repositorio builderforce-inference.

```bf-figure
{
  "kind": "launch",
  "title": "Consíguelo",
  "links": [
    { "label": "Descarga BuilderForce Desktop", "href": "/download", "note": "El instalador para tu equipo, más la línea de comandos bfi para desarrolladores", "hue": "make" },
    { "label": "Lee sobre el motor", "href": "/open-source/builderforce-inference", "note": "Qué es bfi, qué admite y con qué licencia se distribuye", "hue": "build" }
  ]
}
```

Una nota honesta antes de hacer clic: los instaladores aún no están firmados, así que el primer inicio muestra un aviso del sistema operativo. La página de descarga indica qué opción elegir.

---

**Lecturas relacionadas:** [BuilderForce Desktop ahora ejecuta los modelos por sí mismo](/blog/synapse-runs-models-itself) · [Tu modelo privado, en tu equipo](/blog/your-private-evermind-on-your-machine)

[Descarga BuilderForce Desktop](/download) y ejecuta tu primer modelo en tu propio equipo.
