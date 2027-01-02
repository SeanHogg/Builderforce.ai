Vous avez une campagne sur votre canevas. Elle a un titre, un statut et une image. Est-elle prête à partir ?

Jusqu’ici, la carte ne pouvait pas vous le dire. L’audience était dans un panneau, l’expéditeur dans un autre et la page de destination dans un troisième. Un agent pouvait y travailler, mais c’était à vous de découvrir si le travail était bon. Et le World en 3D, où vous pouviez suivre vos agents, servait à regarder le travail, alors que vous l’organisiez sur un tableau séparé.

Désormais, c’est dans le World que vous travaillez. Vous posez des choses sur son sol, vous y entrez, vous les confiez à des agents et vous vérifiez ce qui revient.

## Disposez votre travail là où vous le voyez

Appuyez sur **Ajouter un objet**, choisissez ce qu’il vous faut et cliquez à l’endroit du sol où il doit se trouver. Faites-le glisser pour le déplacer. Faites glisser depuis sa poignée de connexion vers un autre objet pour relier les deux. Sélectionnez plusieurs objets, dessinez sur le sol ou regardez le tout d’en haut. Tout cela se fait dans le World, sans passer à un tableau séparé.

```bf-figure
{
  "kind": "screen",
  "frame": "Le World, avec une campagne sélectionnée",
  "ratio": 1.62,
  "regions": [
    { "label": "Le sol", "note": "Vos objets se trouvent là où vous les avez mis, reliés par les connexions que vous avez tracées", "x": 4, "y": 8, "w": 62, "h": 72, "hue": "make" },
    { "label": "Campagne e-mail", "note": "Sélectionnée : déplacer, redimensionner, relier ou entrer", "x": 22, "y": 42, "w": 28, "h": 24, "hue": "accent" },
    { "label": "Panneau latéral", "note": "Les agents, l’aménagement du bureau ou l’intérieur de l’objet où vous êtes entré", "x": 69, "y": 8, "w": 27, "h": 72, "hue": "idea" },
    { "label": "Construire · Ajouter · Systèmes · Carte · Relier · Outils", "x": 4, "y": 86, "w": 62, "h": 9, "hue": "make" }
  ],
  "caption": "Un dessin de l’idée, pas une capture d’écran. L’endroit où vous regardez le travail est celui où vous le modifiez."
}
```

## Entrez dans une campagne

Sélectionnez la campagne et appuyez sur **Entrer**. Ses parties vous entourent maintenant comme des pièces : audience, e-mail, expéditeur, marque, offre, page de destination et résultats. Il y a trois façons de la lire.

- **Parties** montre ce que contient chaque pièce. Modifiez-y un champ, ou ouvrez l’objet auquel il appartient.
- **Flux** montre ce qui passe d’une partie à la suivante. Lancez la lecture pour le suivre étape par étape.
- **Contrôles** énumère les règles que la campagne doit respecter, par exemple la présence d’un expéditeur. Quand l’une échoue, **Corriger** vous mène à la partie à reprendre.

```bf-figure
{
  "kind": "flow",
  "title": "Le flux à l’intérieur d’une campagne e-mail",
  "steps": [
    { "label": "De l’audience à l’e-mail", "note": "Combien de messages ont été envoyés.", "hue": "run", "tag": "compté" },
    { "label": "De l’e-mail au clic", "note": "Combien de personnes ont cliqué.", "hue": "run", "tag": "compté" },
    { "label": "Du clic à la page de destination", "note": "Rien ne relie aujourd’hui un clic à une visite de page, donc aucun chiffre n’est affiché.", "hue": "muted", "tag": "non mesuré" },
    { "label": "De la page au prospect, puis au revenu", "note": "Pas mesuré non plus, et dessiné comme tel.", "hue": "muted", "tag": "non mesuré" }
  ],
  "caption": "Une étape que personne ne compte n’apparaît jamais comme un zéro. Vous voyez où s’arrêtent vos chiffres."
}
```

Dix types d’objets ont leurs propres parties, leur flux et leurs contrôles. On y trouve les campagnes, les workflows, les sites web, les jeux de données, les pipelines de vente, les cours et les plans de test. Vous pouvez aussi entrer dans les autres et voir leurs champs et leurs connexions.

## Confiez une tâche à un agent et vérifiez qu’elle est faite

Ouvrez **Agents** et choisissez qui doit faire le travail. Le panneau vous guide en cinq étapes, et le grand bouton indique la suivante.

```bf-figure
{
  "kind": "flow",
  "title": "D’une phrase à un résultat vérifié",
  "steps": [
    { "label": "Décrire", "note": "Ce que l’agent fait ici, quels objets il peut lire ou modifier, quand il doit d’abord vous demander et quand le travail est terminé.", "hue": "idea" },
    { "label": "Enregistrer", "note": "La tâche reste dans la session, pour que vous puissiez la relancer.", "hue": "make" },
    { "label": "Exécuter", "note": "L’agent travaille dans l’application de la session. Si elle ne tourne pas, elle démarre d’abord.", "hue": "run" },
    { "label": "Suivre", "note": "Voyez sur quel objet il travaille et les étapes qu’il franchit. Guidez-le par un message, ou arrêtez-le.", "hue": "run" },
    { "label": "Valider", "note": "Chacun de vos points « Terminé quand » est marqué réussi, échoué ou non vérifié.", "hue": "measure" }
  ],
  "caption": "La vérification est faite par un autre modèle que celui qui a fait le travail, et il doit montrer des preuves. Sans preuve, la réponse est « non vérifié »."
}
```

Les limites que vous fixez sont appliquées. Un agent qui peut seulement lire un objet ne peut pas le modifier.

Deux choses à savoir avant de commencer. La session doit être enregistrée dans votre espace de travail, et il lui faut une application où les agents travaillent. Si vous lancez vous-même une exécution, sa fenêtre doit rester ouverte. Pour que des agents travaillent en votre absence, [exécutez la session selon une planification](/blog/your-board-works-while-you-sleep), ce qui demande une offre payante.

## Aménagez le bureau où tout se passe

Votre World a un bureau, et vous pouvez le faire ressembler au vôtre. Réglez la hauteur de n’importe quel élément au-dessus de son sol. Ajoutez des étages au-dessus et au-dessous du rez-de-chaussée. Placez des éléments sur des calques que vous pouvez masquer ou verrouiller ensemble. Mettez un élément dans un autre, puis entrez-y.

Si vous avez un modèle 3D, apportez-le. L’outil d’aménagement lit les fichiers GLB, glTF, OBJ, STL et STEP jusqu’à 50 Mo, et vous montre la taille réelle avant que vous placiez quoi que ce soit. Vous pouvez aussi emporter votre bureau dans un fichier **GLB**, un format standard que d’autres outils 3D savent ouvrir. Rouvrez ce fichier ici plus tard, et il redevient le bureau. Avant de l’enregistrer, vous voyez ce qui est laissé de côté parce que c’est privé.

Attribuez ensuite les postes. Un élément peut appartenir à une personne, à un agent, à une réunion ou à une session, et c’est là qu’ils se tiennent quand ils n’ont pas à être ailleurs.

Vous pouvez maintenant revenir en arrière. Choisissez aujourd’hui, hier, cette semaine ou un jour précis, et le World rejoue ce qui a été enregistré : agents au travail, tâches déplacées, modifications, réunions et commits. Vous ne voyez que ce à quoi vous avez déjà accès. Les appels d’outils d’un agent sont conservés un par un pendant 30 jours, puis sous forme de totaux quotidiens.

## Ce qui change pour vous

```bf-figure
{
  "kind": "compare",
  "title": "« La campagne est-elle prête ? »",
  "columns": [
    { "title": "Avant", "hue": "muted", "items": ["Ouvrir la carte", "Chercher l’audience, l’expéditeur et la page à différents endroits", "Demander à un agent de la terminer", "Lire tout ce qu’il a fait pour voir si c’est juste"] },
    { "title": "Dans le World", "hue": "make", "items": ["Entrer dans la campagne", "Lire ses contrôles", "Appuyer sur Corriger, ou confier la tâche à un agent", "Voir quels points sont réussis, avec les preuves"] }
  ],
  "caption": "La question est la même. La réponse se trouve maintenant à un seul endroit."
}
```

## Sa place dans la méthode

Builderforce suit un arc : Idea → Make → Run → Measure → Reach. À l’intérieur, une boucle vous mène d’Idea à Make : [Read → Prove → Build](/blog/read-prove-build-the-inner-loop). Read et Prove ne dépensent rien, pour que la décision de construire soit une vraie décision.

Entrer dans un objet, c’est la même habitude, appliquée au travail que vous avez déjà. Vous lisez ses parties et son flux, et ses contrôles montrent ce qui manque avant que vous payiez quoi que ce soit.

La liste « Terminé quand » fait pour une tâche ce que Prove fait pour une idée. Vous écrivez ce qui compterait comme une réussite avant que le travail commence, pour que le résultat puisse échouer. **Run** est l’endroit où l’agent travaille, et **Measure** celui où son résultat rencontre votre liste. Une étape non mesurée dans un flux y est utile aussi : elle vous montre ce qu’il faut commencer à compter.

## Essayez dès aujourd’hui

- **Entrez dans quelque chose que vous avez déjà fait.** Commencez par une campagne ou un site web, et lisez ses contrôles.
- **Écrivez un point « Terminé quand »** et confiez la tâche à un agent.
- **Placez votre propre poste dans le bureau**, et attribuez-le-vous.
- **Rejouez la journée d’hier.**

Vous disposez, modifiez et exportez dans le même World : sur le web, dans BuilderForce Desktop et dans notre extension pour éditeur. Une session enregistrée dans votre espace de travail s’ouvre dans les trois, et ce que vous changez à un endroit se retrouve donc aux autres. Dans BuilderForce Desktop et dans l’extension, une seule icône ouvre le World et le chat ensemble.

---

**À lire aussi :** [Concevez la salle où vous vous réunissez](/blog/design-the-room-you-meet-in) · [Mettez un agent en pause, puis reprenez là où il s’est arrêté](/blog/pause-an-agent-and-pick-up-where-it-left-off) · [Lancez l’application que votre tableau vient de construire](/blog/run-your-app-on-the-canvas)

[Ouvrez un canevas](/create), posez quelque chose sur le sol et entrez.
