# Deja de pagar precios de modelo puntero en llamadas que no los necesitan: la API del Builderforce Router

Mira lo que tu aplicación envía de verdad a un modelo de lenguaje en un día normal. Un título que acortar. Un correo de soporte que clasificar. Un campo que extraer de un formulario. Un párrafo que traducir. Todo eso va al mismo modelo puntero, porque es el único nombre del archivo de configuración, y todo se factura a precio de modelo puntero.

Nadie lo decidió. Es lo que pasa cuando elegir modelo es una decisión que se toma una sola vez, por adelantado, para todo el tráfico.

## El router, como endpoint público

Builderforce lleva tiempo enrutando llamadas a modelos: lee la tarea, comprueba cuánto contexto necesita, recuerda qué modelos funcionaron bien en trabajos parecidos y pondera el precio. Ahora puedes llamarlo desde tu propia aplicación, con la misma clave `bfk_` y cualquier cliente de OpenAI.

```bf-figure
{
  "kind": "flow",
  "title": "Qué le pasa a una solicitud enviada a builderforce/auto",
  "steps": [
    { "label": "Clasificar", "note": "Una lectura rápida, basada en reglas, de la tarea y del contexto que necesita. Sin una llamada extra a un modelo.", "hue": "idea" },
    { "label": "Elegir", "note": "El modelo más barato que ha funcionado bien en este tipo de trabajo, probando primero el grupo gratuito cuando encaja.", "hue": "make" },
    { "label": "Responder", "note": "El modelo elegido responde. Las cabeceras indican qué modelo fue y cuánto ahorró frente a tu referencia.", "hue": "run" },
    { "label": "Liquidar", "note": "Tu saldo prepagado se debita con el coste facturado por el proveedor más las líneas de comisión, en un solo paso con el registro de uso.", "hue": "measure", "tag": "limitado a la referencia" }
  ],
  "caption": "Indicas una referencia, el modelo que habrías usado de todos modos. El total nunca supera lo que habría costado esa referencia, así que el enrutado solo puede ahorrarte dinero."
}
```

También puedes saltarte el router. Indica un modelo y activa `strict`, y responde exactamente ese modelo, facturado al coste del proveedor más las comisiones. Si traes tus propias claves de proveedor, los tokens no cuestan nada aquí.

## Paga por uso, sin nada oculto

No hay ningún plan que comprar. Prepagas un saldo en Facturación, cada llamada lo debita en el momento en que se registra y una llamada se rechaza cuando el saldo se agota. La recarga automática existe, está desactivada hasta que la actives y se detiene en un tope mensual que tú fijas.

```bf-figure
{
  "kind": "compare",
  "title": "Dos formas de gastar el mismo tráfico",
  "columns": [
    { "title": "Un modelo para todo", "hue": "muted", "items": ["El modelo más potente responde a cada solicitud", "Las llamadas cortas y fáciles cuestan lo mismo que las difíciles", "Una factura que solo entiendes a fin de mes", "Una clave filtrada puede gastar sin límite"] },
    { "title": "El router, con una referencia", "hue": "make", "items": ["Un modelo adecuado responde a cada solicitud", "Las llamadas fáciles van a modelos más baratos y las difíciles conservan el potente", "Cada llamada muestra su coste de proveedor, sus comisiones y lo que ahorró", "Cada clave tiene su propio presupuesto mensual y su propio límite de frecuencia"] }
  ],
  "caption": "Las tarifas actuales están en la página de precios, en la pestaña API, leídas de los mismos datos que cobran tu saldo."
}
```

Cada llamada cobrada aparece en tu página de uso con el modelo, los tokens, lo que facturó el proveedor y cada línea de comisión. Las mismas cifras llegan como cabeceras de respuesta, de modo que tus propios registros también pueden llevarlas.

## Dónde encaja en el método

Construir una aplicación es el acto caro, y ejecutarla es el largo. Un producto que llama a un modelo en cada acción del usuario convierte su factura en función del tráfico, y la distancia entre lo que una llamada necesita y lo que se factura se convierte en un coste que cargas para siempre. El enrutado cierra esa distancia donde se abre: por solicitud, con la referencia como techo y el ahorro a la vista.

También mantiene honesto el ciclo. Un presupuesto y un límite de frecuencia en cada clave hacen que un fallo o una fuga sea un suceso acotado y no una sorpresa.

---

**Lecturas relacionadas:** [Ejecuta la aplicación que tu tablero acaba de construir](/blog/run-your-app-on-the-canvas) · [Lleva al chat el agente de código en el que ya confías](/blog/bring-your-own-coding-agent)

[Lee la documentación de la API](/docs/llm-api/quickstart) y haz tu primera llamada.
