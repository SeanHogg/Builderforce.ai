Si vous vouliez partir d'un kit de démarrage, ou lancer une commande, il fallait passer à l'application de bureau. Sur le web, taper `/` dans le compositeur ne faisait rien. L'idée était sur votre canevas, le kit voulu existait, et le chemin le plus court entre les deux passait par une autre fenêtre.

Cet écart est comblé. Les commandes `/` fonctionnent désormais dans le compositeur web : dans le panneau du Brain, dans Studio et sur le canevas de création.

## Tapez `/` et voyez ce que vous pouvez faire

Tapez `/` et une liste de suggestions s'ouvre avec les commandes disponibles. Les options du prompt ont aussi un onglet **Actions**, pour trouver une commande sans en retenir le nom. `/help` liste tout.

```bf-figure
{
  "kind": "screen",
  "frame": "Le canevas de création, avec / tapé dans le prompt",
  "ratio": 1.62,
  "regions": [
    { "label": "Votre tableau", "note": "L'idée sur laquelle vous travaillez, inchangée", "x": 4, "y": 8, "w": 92, "h": 52, "hue": "idea" },
    { "label": "Suggestions de commandes", "note": "/starter-kit, /help et les autres, filtrées au fil de la frappe", "x": 22, "y": 50, "w": 56, "h": 26, "hue": "make" },
    { "label": "Prompt", "note": "/ starter-kit react-node", "x": 22, "y": 82, "w": 56, "h": 12, "hue": "accent" }
  ],
  "caption": "Le prompt est en bas et centré sur le canevas. La liste des commandes s'ouvre juste au-dessus, de sorte que le tableau reste visible pendant que vous choisissez."
}
```

## D'une idée à un départ qui tourne, en une ligne

La première commande disponible sur le web est `/starter-kit <kit>`. Sur un tableau vide, `/starter-kit react-node` crée une nouvelle application à partir de ce kit et l'ouvre. Elle ne demande à aucun modèle d'écrire quoi que ce soit : elle est déterministe, donc instantanée, et vous donne la même application à chaque fois.

```bf-figure
{
  "kind": "flow",
  "title": "D'une ligne à une application ouverte",
  "steps": [
    { "label": "Tapez", "note": "/starter-kit react-node dans le prompt, sur un tableau vide", "hue": "idea" },
    { "label": "Créez", "note": "Une nouvelle application est créée à partir du kit. Pas d'aller-retour avec le modèle : pas d'attente, pas de variation.", "hue": "make" },
    { "label": "Ouvrez", "note": "L'application s'ouvre sur le tableau, prête pour votre premier changement.", "hue": "make", "tag": "sur le tableau" }
  ],
  "caption": "La commande et son résultat apparaissent dans l'historique du chat, vous voyez donc ce qui s'est passé. Aucun des deux n'est jamais envoyé au modèle."
}
```

Comme la commande n'atteint jamais le modèle, vous ne dépensez pas un tour, ni n'en attendez un, pour une chose qui n'a qu'une bonne réponse. Gardez le modèle pour ce qui demande du jugement : ce que l'application doit faire ensuite.

## Tout n'est pas encore sur le web

Certaines commandes ne sont pas encore disponibles sur le web. Elles figurent quand même dans la liste, grisées, avec la raison à côté, par exemple « Disponible pour l'instant dans l'application de bureau ». Vous n'avez jamais à vous demander si une commande existe.

`/launch`, `/manifest`, `/loc` et `/scan` arrivent sur le web. D'ici là, elles restent dans l'application de bureau.

```bf-figure
{
  "kind": "compare",
  "title": "Bureau et web, mêmes commandes",
  "columns": [
    { "title": "Application de bureau", "hue": "muted", "items": ["Tapez / et choisissez une commande", "/starter-kit crée et ouvre une application", "/help liste tout", "Commande et résultat affichés dans le chat"] },
    { "title": "Sur le web", "hue": "make", "items": ["Tapez / et choisissez une commande", "/starter-kit crée et ouvre une application", "/help liste tout", "Commande et résultat affichés dans le chat", "Fonctionne dans le panneau du Brain, Studio et le canevas"] }
  ],
  "caption": "Mêmes commandes, même comportement, où que vous discutiez avec le Brain. Les commandes pas encore disponibles sur le web le disent, au lieu de disparaître."
}
```

## Où cela s'inscrit dans la méthode

Cela s'inscrit dans **Make**, l'étape de Idea vers Make. C'est le geste de départ de la construction. Read et Prove vous disent si une idée mérite d'être construite ; les premières minutes de Build sont celles où l'on perd le plus d'élan, car entre une idée sur le canevas et une application qui tourne, il y a une étape de mise en place : choisir une pile technique, monter l'échafaudage, trouver l'endroit où l'on peut commencer à modifier.

`/starter-kit` supprime cette étape. Vous avez une idée sur le tableau, vous tapez une ligne, et une application qui tourne s'ouvre sur le même tableau. À partir de là, vous ne préparez plus, vous fabriquez : demandez le premier changement, voyez-le, continuez. C'est l'écart de mise en place, et sur le web il tient désormais en une ligne.

## Ce que vous pouvez faire dès aujourd'hui

- **Partir d'un kit sans quitter le navigateur.** `/starter-kit react-node` sur un tableau vide vous donne une nouvelle application, ouverte et prête.
- **Trouver les commandes sans les mémoriser.** Tapez `/`, ou utilisez l'onglet Actions dans les options du prompt.
- **Obtenir le même comportement partout.** Panneau du Brain, Studio, canevas : mêmes commandes, mêmes résultats.
- **Garder une trace claire.** La commande et son résultat restent dans l'historique du chat.

---

**Lectures associées :** [Démarrez une équipe d'agents à partir d'un kit de démarrage](/blog/start-an-agent-team-from-a-starter-kit) · [Exécutez l'application que votre tableau vient de construire](/blog/run-your-app-on-the-canvas) · [Read, Prove, Build : la boucle interne](/blog/read-prove-build-the-inner-loop)

[Ouvrez un canevas](/create) et tapez `/`.
