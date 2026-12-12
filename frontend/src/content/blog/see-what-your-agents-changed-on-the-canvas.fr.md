Vous avez demandé à un agent de corriger le bug de connexion. Il dit avoir terminé. Qu'a-t-il réellement fait ?

Jusqu'ici, les seules voies honnêtes étaient une pull request qu'il fallait attendre, ou une copie locale que vous n'aviez pas. Si votre équipe travaille entièrement dans le cloud — un board, quelques agents, un navigateur —, aucun écran ne mettait la réponse à « qu'est-ce qui a changé ? » à côté de ce que vous cherchiez à comprendre : le code lui-même.

## La feuille Modifications

Ouvrez la surface **Connaissance** de votre canevas. C'est la même image vivante de votre code que vous utilisez déjà pour lire un projet : les modules, les fichiers qu'ils contiennent, la façon dont ils se relient. Elle a désormais un contrôle de plus : une pastille **Modifications** dans l'en-tête qui compte les fichiers touchés par vos agents, et une feuille derrière.

```bf-figure
{
  "kind": "screen",
  "frame": "L'image du code, feuille Modifications ouverte",
  "ratio": 1.62,
  "regions": [
    { "label": "L'image du code", "note": "Modules et fichiers tels que vous les connaissez déjà", "x": 4, "y": 8, "w": 58, "h": 74, "hue": "idea" },
    { "label": "Modifications", "note": "Chaque fichier touché : statut, ticket, agent, il y a combien de temps", "x": 65, "y": 8, "w": 31, "h": 74, "hue": "make" },
    { "label": "Pastille d'en-tête", "note": "Le nombre, et si un agent est en cours d'exécution", "x": 4, "y": 88, "w": 30, "h": 8, "hue": "accent" },
    { "label": "Déplier un fichier", "note": "Nombre de lignes et diff, chargés seulement à la demande", "x": 38, "y": 88, "w": 58, "h": 8, "hue": "accent" }
  ],
  "caption": "Chaque ligne se lit comme une entrée de journal des modifications : le fichier, s'il a été ajouté, modifié ou supprimé, « Ticket #42 · coder » et quand. Le diff n'est chargé que pour le fichier que vous ouvrez."
}
```

Chaque ligne vous dit quatre choses sans rien ouvrir : **quel fichier**, **ce qui lui est arrivé**, **quel ticket et quel agent** l'ont écrit, et **il y a combien de temps**. Dépliez une ligne et vous obtenez le nombre de lignes et le diff : les lignes modifiées avec trois lignes de contexte de chaque côté, comme dans une pull request.

## D'où cela vient

Cela mérite d'être dit clairement, car c'est la raison pour laquelle cela fonctionne sans copie locale.

Les agents qui écrivent votre code dans le cloud font un commit sur une branche du ticket sur lequel ils travaillent, et chaque écriture est enregistrée sur ce ticket. La feuille Modifications lit cet enregistrement pour l'ensemble du projet et affiche la dernière modification de chaque fichier. Quand vous en dépliez un, la plateforme lit ce fichier sur la branche du ticket et au point où elle a bifurqué, et le navigateur calcule la différence.

```bf-figure
{
  "kind": "flow",
  "title": "De l'écriture d'un agent à la feuille dans votre navigateur",
  "steps": [
    { "label": "Écrire", "note": "Un agent commit une modification sur la branche de son ticket et la plateforme l'enregistre sur ce ticket.", "hue": "make" },
    { "label": "Rassembler", "note": "Une seule lecture réunit la dernière modification de chaque fichier sur tous les tickets du projet, la plus récente d'abord.", "hue": "make" },
    { "label": "Afficher", "note": "La feuille les liste. Actualisation plus rapide pendant qu'un agent travaille, plus lente sinon.", "hue": "run", "tag": "dans votre navigateur" }
  ],
  "caption": "Rien de tout cela n'a besoin de votre machine. C'est l'enregistrement propre du cloud de ce que ses agents ont écrit, affiché sur l'image du code dans lequel ils l'ont écrit."
}
```

Quelques limites, dites franchement. La feuille se met à jour toutes les quelques secondes pendant une exécution et environ toutes les vingt secondes sinon, et elle s'arrête complètement quand l'onglet est en arrière-plan : la laisser ouverte ne coûte rien. Elle montre ce qui est arrivé sur la branche du ticket, pas les frappes pas encore commitées. Et c'est une vue : elle ne fusionne rien et ne change rien à votre place.

## De la ligne au ticket

Chaque ligne connaît son ticket. Choisissez-en une et le ticket s'ouvre dans un nouvel onglet, avec son historique, ses exécutions et son propre onglet Modifications : passer de « ce fichier a l'air faux » à « dis-le à l'agent » prend un clic, pas une recherche.

## Où cela se place dans la méthode

L'arc va de l'Idée au Faire, au Lancer et au Mesurer, et la boucle interne du Faire est Lire, Prouver, Construire. Lire et prouver sont gratuits, et c'est tout l'intérêt : ils décident si construire en vaut la peine. Construire est l'acte coûteux, et jusqu'ici la preuve arrivait tard, sous la forme d'une pull request terminée.

```bf-figure
{
  "kind": "compare",
  "title": "La distance entre une écriture et un verdict",
  "columns": [
    { "title": "Avant", "hue": "muted", "items": ["Demander une modification à l'agent", "Attendre qu'il ait fini", "Ouvrir une pull request ou une copie locale", "Retrouver les fichiers dans un outil de diff", "Deviner à quel ticket ils appartiennent"] },
    { "title": "Sur le canevas", "hue": "make", "items": ["Demander une modification à l'agent", "Voir les fichiers arriver dans l'image", "En déplier un et lire le diff", "Ouvrir son ticket depuis la ligne"] }
  ],
  "caption": "La modification se lit là où le code se comprend, au moment où elle arrive, c'est-à-dire quand la corriger coûte le moins."
}
```

Le Faire devient ainsi visible pendant qu'il se produit encore, ce qui donne tout son sens aux deux étapes suivantes, Lancer et Mesurer. Vous lisez ce qui a été construit avant son exécution, et non après qu'il a déjà livré quelque chose.

## Ce que vous pouvez faire dès aujourd'hui

- **Voir le travail d'un agent arriver** dans l'image de votre code, depuis n'importe quel navigateur, sans rien installer.
- **Voir qui a écrit quoi** : chaque fichier modifié porte son ticket et son agent, ce qui garde lisible un projet à plusieurs agents.
- **Relire le diff sur place** et ouvrir le ticket depuis la ligne quand il faut en parler à l'agent.
- **Le laisser ouvert sur un second écran** pendant une longue exécution : il s'actualise plus vite pendant qu'un agent travaille et se tait quand vous changez d'onglet.

---

**À lire aussi :** [Pointez un dossier et voyez ce qu'il sait](/blog/point-it-at-a-folder-and-see-what-it-knows) · [Exécutez l'application que votre board vient de construire](/blog/run-your-app-on-the-canvas) · [Le Creation Canvas n'est pas une fenêtre de chat](/blog/creation-canvas-beyond-chat)

[Ouvrez un canevas](/create) et demandez à un agent de changer quelque chose.
