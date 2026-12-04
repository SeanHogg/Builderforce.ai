Les vrais produits vivent rarement dans un seul dépôt. Il y a une API ici, une application web là, une bibliothèque partagée à côté, et les bugs intéressants sont ceux qui traversent ces frontières.

Un agent ne voyait pas les choses ainsi. Ouvert sur un dépôt, il ne savait rien des autres : ni leurs règles, ni leur architecture, ni la façon dont tout doit s'assembler. Ouvert sur le dossier parent, il n'en voyait aucun, car ce dossier n'est pas un dépôt et n'a rien à lire. Et les notes que vous aviez écrites pour y remédier, les règles de l'équipe et la description de l'architecture, vivaient dans un dossier caché sur un seul ordinateur portable.

```bf-figure
{
  "kind": "compare",
  "title": "Ce que l'agent sait au démarrage",
  "columns": [
    { "title": "Avant", "hue": "muted", "items": ["Ouvert sur le dépôt de l'API : connaît ses règles, rien de l'application web", "Ouvert sur le dossier parent : ne connaît les règles d'aucun dépôt", "Les hooks ne s'exécutent que pour le seul dépôt ouvert", "Règles d'équipe et notes d'architecture sur un seul portable"] },
    { "title": "Maintenant", "hue": "make", "items": ["Ouvrez le dossier qui contient vos dépôts", "Les règles de chaque dépôt parviennent à l'agent, étiquetées du nom du dépôt", "Les hooks de chaque dépôt s'exécutent dans ce dépôt", "Les notes voyagent avec git clone"] }
  ],
  "caption": "Le changement n'est pas un agent plus malin. C'est un agent qui démarre enfin avec tout le produit sous les yeux."
}
```

## Un dossier, tous les dépôts

Ouvrez le dossier qui contient vos dépôts, par exemple un dossier `code/` avec une API, une application web et une bibliothèque. L'extension BuilderForce trouve chaque dépôt à l'intérieur, jusqu'à trois niveaux de profondeur, et traite chacun pour ce qu'il est.

```bf-figure
{
  "kind": "flow",
  "title": "D'un dossier de dépôts à un seul agent",
  "steps": [
    { "label": "Votre dossier", "note": "Pas un dépôt lui-même. Il en contient simplement plusieurs.", "hue": "idea" },
    { "label": "Chaque dépôt", "note": "Trouvés jusqu'à trois niveaux plus bas, chacun avec son propre dossier .builderforce.", "hue": "read" },
    { "label": "Leurs propres règles, hooks et architecture", "note": "Règles permanentes, hooks de cycle de vie, et le contexte, les notes d'architecture et la carte du projet du dépôt.", "hue": "make" },
    { "label": "Un seul agent", "note": "Appuyé sur une image combinée de tous, chaque règle restant liée au dépôt dont elle vient.", "hue": "run", "tag": "une image" }
  ],
  "caption": "Rien n'est fondu en un bloc unique. Chaque dépôt garde son mot à dire, et l'agent les voit côte à côte."
}
```

## Ce que vous pouvez faire maintenant

- **Demander un changement qui traverse plusieurs dépôts** et laisser l'agent travailler avec tous dans une seule conversation : ajouter un champ dans l'API, l'utiliser dans l'application web, mettre à jour la bibliothèque dont les deux dépendent.
- **Garder les règles de chaque dépôt dans ce dépôt.** Les règles permanentes parviennent à l'agent sous un titre portant le nom du dépôt, de sorte que les conventions de l'API ne s'appliquent pas par erreur à l'application web et que personne n'a à les copier dans un dossier parent.
- **Compter sur les hooks pour s'exécuter là où ils doivent.** Les hooks de cycle de vie d'un dépôt s'exécutent dans ce dépôt, et la demande d'approbation montre de quel dépôt vient chaque commande avant que vous disiez oui.
- **Tout rafraîchir en une analyse.** L'analyse de l'espace de travail met à jour le contexte, les notes d'architecture et la carte du projet de chaque dépôt, et l'agent s'appuie sur l'image combinée.
- **Transmettre votre configuration à l'équipe.** Le dossier `.builderforce` est désormais fait pour être versionné. Seule la production propre à la machine reste hors de git : caches, index, journaux, traces et notes de session. Vos règles, hooks, conceptions, ainsi que l'architecture, le contexte et la carte du projet suivent un `git clone` jusqu'à la machine de chaque développeur, si bien qu'un nouveau venu démarre avec ce que le reste de l'équipe a déjà appris à l'agent.

Ouvrez un seul dépôt et rien ne change. Cela ajoute seulement le cas qui n'avait pas de réponse.

## Où cela se place dans la méthode

L'arc est Idée, Make, Run, Measure, et au sein de Make la boucle est [Lire, prouver, construire](/blog/read-prove-build-the-inner-loop). Cela débloque **Lire**, le premier. Lire n'a de valeur que si l'agent lit le vrai système, et un vrai système compte plusieurs dépôts. Un agent qui n'en a lu qu'un construira avec assurance la mauvaise chose dans l'espace entre eux.

Quand Lire couvre tout le produit, Prouver et Construire s'améliorent aussi : le plan nomme les dépôts qu'il touche et un changement est vérifié selon les règles du dépôt où il atterrit. Comme les notes sont versionnées, cette lecture est partagée : la prochaine personne qui ouvre le dossier, sur n'importe quelle machine, part du même terrain.

---

**À lire aussi :** [Voyez votre code comme une image 3D, avec le code à côté](/blog/see-your-code-as-a-3d-picture) · [Lire, prouver, construire : la boucle interne](/blog/read-prove-build-the-inner-loop)

[Ouvrez un canevas](/create) et partez du produit entier.
