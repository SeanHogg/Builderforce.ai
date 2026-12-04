Los productos reales rara vez viven en un solo repositorio. Hay una API aquí, una app web allá, una biblioteca compartida al lado, y los errores interesantes son los que cruzan esos huecos.

Un agente no lo veía así. Abierto sobre un repositorio, no sabía nada de los demás: ni sus reglas, ni su arquitectura, ni cómo debían encajar. Abierto sobre la carpeta superior, no veía ninguno, porque esa carpeta no es un repositorio y no tiene nada que leer. Y las notas que habías escrito para remediarlo, las reglas del equipo y la descripción de la arquitectura, vivían en una carpeta oculta de un solo portátil.

```bf-figure
{
  "kind": "compare",
  "title": "Lo que sabe el agente al empezar",
  "columns": [
    { "title": "Antes", "hue": "muted", "items": ["Abierto en el repo de la API: conoce sus reglas, nada de la app web", "Abierto en la carpeta superior: no conoce las reglas de ningún repo", "Los hooks solo se ejecutan para el único repo abierto", "Las reglas del equipo y las notas de arquitectura viven en un portátil"] },
    { "title": "Ahora", "hue": "make", "items": ["Abre la carpeta que contiene tus repos", "Las reglas de cada repo llegan al agente, etiquetadas con el nombre del repo", "Los hooks de cada repo se ejecutan dentro de ese repo", "Las notas viajan con git clone"] }
  ],
  "caption": "El cambio no es un agente más listo. Es un agente que por fin empieza con todo el producto delante."
}
```

## Una carpeta, todos los repositorios

Abre la carpeta que contiene tus repositorios, por ejemplo una carpeta `code/` con una API, una app web y una biblioteca. La extensión de BuilderForce encuentra cada repositorio dentro, hasta tres niveles de profundidad, y trata a cada uno como lo que es.

```bf-figure
{
  "kind": "flow",
  "title": "De una carpeta de repos a un solo agente",
  "steps": [
    { "label": "Tu carpeta", "note": "No es un repositorio. Solo contiene varios.", "hue": "idea" },
    { "label": "Cada repo", "note": "Encontrados hasta tres niveles abajo, cada uno con su propia carpeta .builderforce.", "hue": "read" },
    { "label": "Sus propias reglas, hooks y arquitectura", "note": "Reglas permanentes, hooks de ciclo de vida y el contexto, las notas de arquitectura y el mapa del proyecto del repo.", "hue": "make" },
    { "label": "Un solo agente", "note": "Apoyado en una imagen combinada de todos, con cada regla ligada al repo del que viene.", "hue": "run", "tag": "una imagen" }
  ],
  "caption": "Nada se funde en una masa única. Cada repositorio conserva su voz y el agente los ve uno junto a otro."
}
```

## Lo que ahora puedes hacer

- **Pedir un cambio que cruza repositorios** y que el agente trabaje con todos en una sola conversación: añadir un campo en la API, usarlo en la app web, actualizar la biblioteca de la que ambas dependen.
- **Mantener las reglas de cada repo en ese repo.** Las reglas permanentes llegan al agente bajo un encabezado con el nombre del repo, así que las convenciones de la API no se aplican por accidente a la app web y nadie tiene que copiarlas a una carpeta superior.
- **Confiar en que los hooks se ejecutan donde corresponde.** Los hooks de ciclo de vida de un repo se ejecutan dentro de ese repo, y la solicitud de aprobación muestra de qué repo viene cada comando antes de que digas que sí.
- **Refrescarlo todo con un solo escaneo.** El escaneo del espacio de trabajo actualiza el contexto, las notas de arquitectura y el mapa del proyecto de cada repo, y el agente se apoya en la imagen combinada.
- **Entregar tu configuración al equipo.** La carpeta `.builderforce` ahora está pensada para confirmarse en git. Solo queda fuera lo que es local a la máquina: cachés, índices, registros, trazas y notas de sesión. Tus reglas, hooks, diseños y la arquitectura, el contexto y el mapa del proyecto viajan con un `git clone` a la máquina de cada desarrollador, de modo que quien se incorpora empieza con lo que el resto del equipo ya enseñó al agente.

Abre un solo repositorio y nada cambia. Esto solo añade el caso que antes no tenía respuesta.

## Dónde encaja en el método

El arco es Idea, Make, Run, Measure, y dentro de Make el bucle es [Leer, probar, construir](/blog/read-prove-build-the-inner-loop). Esto desbloquea **Leer**, el primero. Leer solo vale algo si el agente lee el sistema real, y un sistema real son varios repositorios. Un agente que solo ha leído uno construirá con total seguridad lo equivocado en el hueco entre ellos.

Cuando Leer cubre todo el producto, Probar y Construir también mejoran: el plan nombra los repos que toca y un cambio se comprueba contra las reglas del repo donde aterriza. Como las notas están confirmadas en git, esa lectura se comparte: la siguiente persona que abra la carpeta, en cualquier máquina, parte del mismo terreno.

---

**Lecturas relacionadas:** [Ve tu código como una imagen 3D, con el código al lado](/blog/see-your-code-as-a-3d-picture) · [Leer, probar, construir: el bucle interior](/blog/read-prove-build-the-inner-loop)

[Abre un lienzo](/create) y empieza con el producto completo.
