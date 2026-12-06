# Precios de las API de LLM comparados — pasarelas de paso directo frente a un enrutador con techo

Dos productos pueden llamarse «pasarela de LLM» y comportarse de forma opuesta. Uno reenvía el modelo que nombraste. El otro decide qué modelo debe responder. Están en lugares distintos de la factura, y compararlos con una sola cifra por token oculta la diferencia.

## Dos productos con un mismo nombre

Una **pasarela de paso directo** te da una clave y un punto de acceso para muchos proveedores. Tú nombras el modelo, ella reenvía la llamada y gana dinero con una tarifa: un recargo, un cargo sobre las recargas, una suscripción o una mezcla. Es cómoda, casi una commodity, y el coste de tu tráfico sigue decidido por el modelo que dejaste fijo.

Un **enrutador** saca la decisión del archivo de configuración. Lee cada petición y elige el modelo, así que puede cambiar lo que cuesta el tráfico y no solo cómo se paga.

```bf-figure
{
  "kind": "compare",
  "title": "Paso directo o enrutamiento",
  "columns": [
    { "title": "Pasarela de paso directo", "hue": "muted", "items": ["Tú eliges el modelo, una vez, para todo el tráfico", "La pasarela reenvía la llamada tal como se nombró", "Los ingresos vienen de una tarifa sobre el precio del proveedor", "El ahorro depende de que tú cambies el modelo"] },
    { "title": "Enrutador por tarea", "hue": "make", "items": ["El enrutador elige un modelo por petición", "Las llamadas fáciles van a modelos más baratos, las difíciles conservan el potente", "Los ingresos vienen de una tarifa más una parte de lo ahorrado", "El ahorro se mide contra una referencia que tú nombras"] }
  ],
  "caption": "Ambos pueden ser correctos. La pregunta es si la decisión de qué modelo responde debe tomarla una vez tú o petición a petición."
}
```

## La API de Builderforce hace ambas cosas

Llamas a la API de Builderforce con una clave `bfk_` y cualquier cliente de OpenAI. El nombre del modelo decide el producto.

Nombra un modelo de un proveedor y activa `strict`, y se comporta como paso directo: responde exactamente ese modelo, facturado a lo que cobró el proveedor más las tarifas publicadas. Llama a `builderforce/auto` y el enrutador elige el modelo por petición, opcionalmente frente a una referencia que nombres. Si traes tus propias claves de proveedor, los tokens aquí no cuestan nada.

Lee [el enrutador completo](/blog/builderforce-router-api) para ver cómo se clasifica y se liquida una petición. Este artículo trata de cómo compararlo con las alternativas.

## La garantía: nunca más que tu referencia

La referencia es el modelo que habrías usado de todos modos. El cargo del enrutador es el coste facturado del modelo elegido, las tarifas y una parte de lo ahorrado frente a esa referencia, y el total está limitado a lo que habría costado la referencia.

```bf-figure
{
  "kind": "flow",
  "title": "Por qué el enrutamiento solo puede ahorrarte dinero",
  "steps": [
    { "label": "Nombra una referencia", "note": "El modelo que habrías llamado sin enrutador. Cada clave tiene una por defecto.", "hue": "idea" },
    { "label": "Enruta la petición", "note": "Una lectura basada en reglas de la tarea elige el modelo más barato que ha funcionado bien en trabajos similares.", "hue": "make" },
    { "label": "Compara el coste", "note": "La llamada se compara con lo que habría facturado la referencia por los mismos tokens.", "hue": "run" },
    { "label": "Limita el total", "note": "Lo que pagas nunca supera el coste de la referencia, y el ahorro se muestra en cada llamada.", "hue": "measure", "tag": "techo" }
  ],
  "caption": "La tarifa de una pasarela se suma a un precio que no controlas. La tarifa de un enrutador se toma de un ahorro, bajo un techo que tú fijas."
}
```

Esa es la propiedad que hay que comprobar en cualquier enrutador que evalúes. Pregunta cuál es el techo, quién fija la referencia y si el ahorro aparece en cada llamada para que puedas verificarlo tú mismo.

## Precio

Las tarifas y los recargos varían según el proveedor y cambian a menudo, por eso esta tabla se lee de un archivo de datos donde cada cifra lleva su fuente y la fecha de comprobación. Nada de este artículo está escrito a mano.

```bf-price-table
{"arena":"gateway"}
```

Lee las columnas como un conjunto. Compara juntos el recargo por token, la tarifa de recarga, la tarifa por traer tus propias claves y cualquier tarifa de enrutamiento, ya que una pasarela que parece gratuita en una cosa puede cobrar en otra.

## Dónde encaja en el método

Crear una app es el acto caro, y ejecutarla es el largo. Un producto que llama a un modelo en cada acción del usuario convierte su factura en una función del tráfico. En el ciclo que va de la idea al resultado medido, la pasarela forma parte de Ejecutar: decide cuánto cuesta cada acción del usuario mientras el producto esté activo.

Un paso directo deja ese coste donde está y añade una tarifa. Un enrutador con referencia cierra la brecha entre lo que una llamada necesita y lo que se le factura, y muestra el ahorro, que es lo que Medir necesita para devolver a Idea. Lee la [metodología operativa](/blog/idea-to-real-the-operating-methodology) para ver el arco completo.

---

**Lecturas relacionadas:** [Deja de pagar precios de vanguardia en cada llamada: la API del enrutador de Builderforce](/blog/builderforce-router-api) · [De la idea a lo real: la metodología operativa](/blog/idea-to-real-the-operating-methodology)

[Leer la documentación de la API](/docs/llm-api/quickstart) · [Abrir los criterios de comparación](/compare) · [Ver los precios actuales](/pricing)
