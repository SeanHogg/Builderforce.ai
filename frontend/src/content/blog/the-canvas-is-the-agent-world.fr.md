# Le Canvas est le Monde des agents : ce qui fonctionne aujourd’hui, et où nous allons

Hier, nous avons montré comment [lancer une équipe d’agents à partir d’un kit de démarrage](/blog/start-an-agent-team-from-a-starter-kit). Cet article s’adresse aux équipes qui se demandent si BuilderForce convient à leur façon de travailler avec des agents : ce que vous pouvez faire aujourd’hui, le modèle vers lequel nous avançons, et la suite. La dernière partie est une feuille de route, pas des fonctionnalités disponibles, et nous le précisons partout où elle apparaît.

## Ce que vous pouvez faire aujourd’hui

Ces étapes fonctionnent dès maintenant, sur builderforce.ai (Studio et Creation Canvas) et dans VS Code.

1. **Créez l’équipe.** Lancez `/starter-kit growth-workforce`. La commande écrit une équipe de croissance de cinq agents : executive, research, content, sales et knowledge. L’équipe dispose d’un budget quotidien, d’une autonomie supervisée et de sources de test, pour que vous puissiez suivre toute la boucle sans rien connecter. Sur le web, la réponse propose `/launch` comme étape suivante.
2. **Lancez-la.** Lancez `/launch`. Sur le web, la commande démarre ou redémarre l’exécution de l’app dans l’onglet de votre navigateur. Dans VS Code, elle ouvre le lanceur. Si le manifeste déclare des agents, l’équipe est chargée à côté de l’app.
3. **Ouvrez le Monde des agents.** Une app composée uniquement d’agents n’a pas de page à prévisualiser : l’aperçu s’ouvre donc désormais sur son Monde des agents. Dans une app qui a aussi une page, un sélecteur **Agents** se trouve à côté.
4. **Acceptez, puis démarrez.** Le Monde des agents liste ce que l’équipe demande : les outils et le budget de chaque agent, le niveau d’autonomie, les actions externes qu’elle peut effectuer et les sources qu’elle lit. Rien ne s’exécute et rien n’est dépensé tant que vous n’appuyez pas sur **Accepter et activer**. Démarrez ensuite l’équipe. Les dépenses s’affichent pendant qu’elle travaille.
5. **Travaillez depuis la salle.** Dans la salle 3D du Canvas, chaque agent a un bureau. De là, vous pouvez lancer l’équipe, examiner ce que cet agent demande, répondre à ses demandes d’approbation, et l’orienter ou l’annuler.

Chaque action externe des agents du kit, comme une publication ou un lead CRM, est simulée et enregistrée avec ses sources. En autonomie supervisée, chacune attend d’abord une personne.

Nous avons aussi corrigé quelques points en chemin. L’éditeur de code se charge de nouveau (il restait bloqué sur « Chargement… »), l’onglet actif de l’éditeur est lisible avec le thème clair, et les diagnostics enregistrent désormais les commandes `/` que vous avez lancées, avec leur résultat ou la raison de leur refus.

## Le modèle de fonctionnement, en termes simples

Les éléments d’aujourd’hui fonctionnent, mais certains sont posés côte à côte plutôt que reliés : l’aperçu, la salle et le chat montrent chacun l’équipe à leur manière. Voici le modèle vers lequel nous avançons :

- **Un manifeste définit l’app et ses agents.** `/starter-kit` l’écrit. Le manifeste indique quels agents existent, ce que chacun peut utiliser, ce qu’ils peuvent dépenser et quand ils s’exécutent.
- **Un manifeste s’exécute partout.** Le même fichier, avec le même comportement, dans un onglet de navigateur, dans VS Code ou dans un conteneur cloud. L’hôte fournit une page, une connexion au modèle et du stockage. Le runtime fait le reste.
- **Le Canvas est le Monde des agents.** Le tableau, le chat, l’app et la salle 3D sont des vues d’un même monde. Un agent est un seul enregistrement, affiché comme une carte sur le tableau, un personnage dans la salle, un participant dans le chat et une ligne dans le Monde des agents.
- **Un agent est une « personne informatique ».** Il a une personnalité, des règles, des actions et une mémoire, et il exécute des ordres. La personnalité et la mémoire sont celles qu’utilisent déjà vos agents cloud enregistrés, pas un second système.
- **Le chat dirige l’équipe.** Les agents écrivent dans le chat du canvas. Le chat lui-même (le Brain) est un agent coordinateur : mentionnez un agent avec `@` pour lui confier une tâche ou l’orienter, et le Brain modifie le tableau et la salle pour vous.
- **Play exécute le canvas.** Un seul bouton démarre les services de l’app, l’équipe et ses planifications, avec l’examen des autorisations intégré. `/launch` et les autres boutons deviennent des noms pour la même action.

## Ce qui vient ensuite

Le travail se fera par phases, et nous ne promettons pas de dates. Les premières phases passent d’abord parce qu’elles suppriment des doublons que les suivantes multiplieraient sinon.

```bf-figure
{
  "kind": "flow",
  "title": "Feuille de route : des éléments d’aujourd’hui à un seul Monde des agents",
  "steps": [
    { "label": "Un agent, chaque hôte", "note": "Les agents du manifeste reçoivent la personnalité et la mémoire qu’ont déjà les agents enregistrés. L’équipe passe dans le runtime, pour que chaque hôte exécute le même code.", "hue": "make" },
    { "label": "Un monde, un Play", "note": "Les agents deviennent des nœuds du canvas, rejoignent le chat, et Play démarre ensemble l’app, l’équipe et les planifications.", "hue": "run" },
    { "label": "Les agents construisent le canvas", "note": "Un agent peut recevoir des actions du canvas pour ajouter les composants dont sa tâche a besoin.", "hue": "run" },
    { "label": "Exécutions planifiées dans le cloud", "note": "Les offres payantes planifient l’exécution d’un canvas dans un conteneur cloud, avec la puissance de calcul de leur offre.", "hue": "measure" }
  ],
  "caption": "Prévu, pas encore disponible. Chaque phase s’appuie sur la précédente."
}
```

- **Une spécification d’agent et une mémoire.** Un agent du manifeste, une carte du tableau et un agent cloud enregistré deviennent la même personne, avec une personnalité et une mémoire qui s’améliore à partir de ce qu’il fait.
- **L’équipe dans le runtime.** Aujourd’hui, le navigateur et VS Code assemblent chacun l’équipe à leur manière. Ensuite, l’équipe, son planificateur et ses outils passent dans le runtime lui-même, pour que chaque hôte ait le même comportement. Cela inclut les planifications dans VS Code, qui ne s’y exécutent pas aujourd’hui.
- **Les agents sur le canvas et dans le chat.** L’équipe fait partie du canvas, et la salle, le tableau et le chat la lisent tous. Les messages des agents apparaissent dans le chat, et `@agent` confie une tâche ou oriente.
- **Des agents qui ajoutent ce dont ils ont besoin.** Un kit, ou votre propre manifeste, peut permettre à un agent d’ajouter les composants du tableau que sa tâche demande.
- **Des canvas planifiés dans le cloud.** Les offres payantes pourront planifier l’exécution d’un canvas dans le cloud avec un minuteur, en utilisant la puissance de calcul de leur offre. Les offres gratuites s’exécutent tant que le canvas est ouvert, ou avec « Exécuter maintenant ».

## Ce que cela ne fait pas encore

- **L’équipe s’exécute dans l’onglet de votre navigateur ou dans le lanceur VS Code.** Fermez-le et l’équipe s’arrête. Son historique est sauvegardé, elle reprend donc quand vous rouvrez le projet et acceptez de nouveau.
- **Rien n’exécute encore les agents du manifeste dans le cloud,** et rien ne s’y exécute selon une planification.
- **Les agents n’écrivent pas encore dans le chat,** et ils ne peuvent pas ajouter de composants au canvas.

Pour essayer ce qui fonctionne aujourd’hui, lancez `/starter-kit growth-workforce`, puis `/launch`, lisez ce que l’équipe demande et appuyez sur Accepter quand vous êtes prêt.
