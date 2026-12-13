Un tableau plein d'agents a un défaut discret : ils ne sont éveillés que lorsque vous l'êtes. Vous fermez l'onglet, vous fermez l'ordinateur, vous rentrez chez vous, et l'agent de recherche cesse de chercher, le relecteur cesse de relire, et la carte qui devait être à jour lundi matin est exactement aussi périmée que vous l'avez laissée.

Ce n'est pas une équipe. C'est un équipage très capable qui ne travaille que tant que vous restez derrière lui.

## Le tableau se réveille désormais tout seul

Dans les paramètres d'un tableau, il y a maintenant une **Planification**. Le propriétaire choisit une cadence, et à l'heure dite Builderforce réveille le tableau dans un conteneur dans le cloud, et les agents du tableau, ceux que l'équipe de travail de votre application définit déjà, se mettent au travail d'eux-mêmes. Aucun navigateur ouvert. Aucun ordinateur allumé.

```bf-figure
{
  "kind": "flow",
  "title": "Ce qui se passe à l'heure choisie",
  "steps": [
    { "label": "Planification", "note": "Le propriétaire fixe une cadence pour le tableau dans ses paramètres de Planification.", "hue": "idea" },
    { "label": "Le cloud réveille le tableau", "note": "Le tableau démarre dans un conteneur dans le cloud, avec ses cartes et son équipe de travail, exactement comme vous l'avez laissé.", "hue": "run" },
    { "label": "Les agents s'exécutent", "note": "Chaque agent lit sa propre mémoire de la dernière exécution et reprend à partir de là.", "hue": "run" },
    { "label": "Tableau mis à jour", "note": "Les cartes nouvelles et modifiées vous attendent à la prochaine ouverture du tableau.", "hue": "make", "tag": "pendant votre absence" }
  ],
  "caption": "Le même tableau, les mêmes agents, les mêmes outils du canevas que ceux que vous utilisez. La seule chose qui manque à l'exécution, c'est vous."
}
```

Les agents planifiés travaillent sur le tableau lui-même. Ils ajoutent et mettent à jour des cartes avec les mêmes outils du canevas que vous, et uniquement sur ce tableau. Ils ne peuvent pas aller modifier celui d'un autre.

Ils se souviennent aussi. Chaque agent conserve sa propre mémoire entre les exécutions, de sorte que celle de mardi sait ce que celle de lundi a trouvé. Rien ne repart d'une page blanche.

## Une planification pour une seule carte

Le tableau n'est pas le seul à pouvoir avoir un rythme. Une carte ou un objet peut porter sa propre planification : « chaque matin, l'agent de recherche actualise cette carte ».

C'est la différence entre un tableau qui tourne et un tableau qui reste à jour. Un suivi de concurrents, une synthèse hebdomadaire d'indicateurs, une liste de lectures qui s'allonge pendant la nuit : chaque carte se tient à jour et le reste du tableau ne bouge pas.

## Vous gardez la main

Laisser des agents agir pendant que vous dormez ne fonctionne que si vous faites confiance à ce qu'ils ont le droit de faire. Le propriétaire intervient donc à deux endroits.

**La planification de chaque carte demande votre approbation.** Une planification sur une carte ne démarre pas au moment où quelqu'un l'ajoute. Elle s'exécute une fois que le propriétaire du tableau l'a approuvée dans les paramètres de Planification. Et si un collaborateur modifie ensuite ce que la carte exécute, l'approbation ne vaut plus : la carte attend que vous la regardiez à nouveau. Personne ne peut remplacer discrètement une tâche anodine par une autre et la laisser tourner sans surveillance.

```bf-figure
{
  "kind": "compare",
  "title": "Deux cartes dans les paramètres de Planification",
  "columns": [
    { "title": "En attente d'approbation", "hue": "muted", "items": ["Actualisation de la recherche, chaque matin", "Modifiée par un collaborateur depuis votre dernier regard", "Ne s'exécute pas encore", "Les paramètres en donnent la raison, pour que vous sachiez quoi regarder"] },
    { "title": "Approuvée", "hue": "run", "items": ["Actualisation de la recherche, chaque matin", "Vous avez approuvé précisément cette tâche", "S'exécute à son heure sans personne devant", "Si vous la modifiez, elle repasse en attente"] }
  ],
  "caption": "Les paramètres listent la planification de chaque carte avec son état. Si l'une ne s'exécute pas, la raison est indiquée : elle nécessite une offre payante, elle nécessite un propriétaire, ou elle attend une approbation."
}
```

**Les autorisations des agents sont approuvées à l'avance.** Avant une exécution planifiée, le propriétaire approuve précisément ce que les agents ont le droit de faire. Si un agent demande plus par la suite, l'exécution vous attend. Elle n'élargit pas d'elle-même son périmètre pour continuer. Vous retrouvez une question claire, pas une surprise.

## Ce qu'il vous faut

Les agents planifiés font partie des offres payantes. Avec un compte gratuit ou sans connexion, la planification reste inactive, et les paramètres le disent clairement au lieu de ne rien faire en silence.

## Sa place dans la méthode

La méthode de Builderforce est un arc : Idée, Make, Run, Measure. Avant de construire quoi que ce soit, vous [lisez, prouvez, puis construisez](/blog/read-prove-build-the-inner-loop), et le tableau est l'endroit où les trois se déroulent.

Mais ce que vous avez fait ne vaut quelque chose que lorsque cela **s'exécute**, et ce qui ne tourne que tant que vous le regardez n'est qu'une démonstration. Run est l'étape où le travail continue sans vous, et jusqu'ici les agents d'un tableau ne pouvaient pas le faire. Une planification transforme un tableau que vous manœuvrez en un tableau qui fonctionne par lui-même.

Cela compte aussi pour **Measure**. Un indicateur qu'il faut penser à actualiser est un indicateur qui se périme. Quand une carte s'actualise toute seule chaque matin, les chiffres sur lesquels vous décidez sont ceux de ce matin, et la réponse remonte vers l'Idée qui a lancé la boucle au lieu d'attendre que quelqu'un ait le temps.

## Ce que vous pouvez faire dès aujourd'hui

- **Fixer une cadence sur un tableau** et laisser son équipe de travail s'exécuter la nuit, dans le cloud, sans personne de connecté.
- **Donner à une seule carte sa propre planification**, pour que ce qui doit rester frais le reste.
- **Approuver précisément ce qui s'exécute**, et voir d'un coup d'œil pourquoi quelque chose ne tourne pas encore.
- **Laisser les agents prolonger leur dernière exécution**, parce que chacun garde sa propre mémoire.

---

**Lectures associées :** [Exécutez l'application que votre tableau vient de construire](/blog/run-your-app-on-the-canvas) · [Des agents qui se relisent entre eux](/blog/agents-that-review-each-other) · [Le canevas est l'Agent World](/blog/the-canvas-is-the-agent-world)

[Ouvrez un tableau](/create) et fixez sa première planification.
