Imagina que revisas un cambio en el proceso de pago. El carrito y el recibo calculan los descuentos con bloques casi idénticos, y la prueba para un cupón caducado está marcada como `todo`. ESLint también señala una declaración que podría usar `const`. Los tres puntos merecen atención y, para la declaración, la herramienta ya sabe qué cambio aplicar.

## Empieza por la carpeta

En la próxima versión de la extensión BuilderForce para VS Code, abre un espacio de trabajo de confianza y escribe `/scan` en el compositor. Si hay varias carpetas, elige la que quieres revisar. El comando ejecuta el mismo análisis que alimenta el visualizador, sin llamar a un modelo ni editar el código fuente. Puedes ver duplicados, ciclos de dependencias e indicios de problemas de mantenimiento o seguridad junto con los avisos de las reglas de ESLint configuradas en el proyecto.

## Interpreta los resultados de las pruebas

La prueba pendiente del cupón plantea una pregunta concreta. ¿Qué precio debería pagar el cliente después de la fecha de caducidad? El análisis también señala pruebas omitidas y casos en los que no reconoce ninguna aserción. Puede que la comprobación esté en una función auxiliar. Los informes existentes aportan más datos. LCOV o Istanbul proporcionan la cobertura de líneas, y el archivo `coverage-summary.json` aporta los totales de ramas. El informe distingue entre la ausencia de mediciones y una cobertura medida del cero por ciento.

## Aplica la corrección y verifica el resultado

Guarda los cambios abiertos y ejecuta `/scan-fix` para aplicar las correcciones que ofrece ESLint. El comando vuelve a ejecutar ESLint, indica cuántos hallazgos se resolvieron y actualiza el visualizador. En el ejemplo, puedes inspeccionar el cambio a `const` y dedicar la revisión a decidir si conviene compartir las reglas de descuento y qué debería comprobar la prueba de caducidad. Cuando recibas la actualización, encontrarás ambos comandos con `/help`.
