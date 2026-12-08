# Lancer une équipe d’agents à partir d’un kit de démarrage, et travailler avec elle dans la salle

[Les agents s’exécutent déjà dans votre app](/blog/agents-that-run-inside-your-app), et [ils apparaissent dans la salle](/blog/your-agents-join-the-room). Jusqu’ici, il fallait écrire l’équipe vous-même : les rôles, les outils, le budget, qui rend compte à qui. La plupart des gens veulent voir une équipe au travail avant d’en concevoir une.

**À partir de cette version, une équipe est un kit de démarrage.** Demandez-en une, lancez-la, et cinq agents se mettent au travail dans l’onglet de votre navigateur, selon des règles que vous pouvez lire avant que quoi que ce soit ne s’exécute.

## Ce que le kit vous apporte

`growth-workforce` est une petite équipe de mise sur le marché :

| Agent | Rôle | Ce qu’il fait |
|---|---|---|
| executive | supervisor | Lit les sources, repère une opportunité et la transmet à l’équipe |
| research | researcher | Fouille ce qui a été lu et consigne ses conclusions avec un niveau de confiance honnête |
| content | writer | Rédige un article et le publie, en citant ses sources |
| sales | sales | Enregistre un lead et sa raison d’être. Contacter qui que ce soit est une étape distincte |
| knowledge | librarian | Tient en ordre les fiches de connaissances de l’équipe |

Il est fourni avec deux objectifs hebdomadaires (leads qualifiés et articles publiés), un budget quotidien de 2,00 $ pour toute l’équipe, des limites par agent en tokens, en dollars et en étapes, et une autonomie **supervisée**. Ses trois sources d’information sont des jeux de test, signalés comme tels, pour que vous puissiez suivre toute la boucle sans rien connecter. L’un de ces éléments contient même une instruction injectée que les agents ont pour consigne d’ignorer.

Il existe aussi un kit `agents` avec une équipe de développement : un coordinateur, un développeur et un testeur qui travaillent sur votre app depuis son propre environnement. Les deux kits se composent seuls, sans frontend, ou rejoignent une app que vous avez déjà.

## Demandez-le dans n’importe quel chat

Dites « construis-moi une équipe d’agents et lance-la » partout où vous parlez à BuilderForce :

| Où vous le demandez | Ce qui se passe |
|---|---|
| Creation Canvas | Le modèle crée le kit, ou ajoute l’équipe à l’app que vous construisez, relance l’exécution de l’app et lance l’équipe |
| Studio | La même chose, dans l’aperçu du projet |
| Le chat de l’app web | Le modèle ajoute l’équipe à votre projet et vous indique d’ouvrir son aperçu, où elle se lance |
| VS Code | Le modèle ajoute l’équipe à votre espace de travail et, avec votre accord, exécute `/launch` pour vous |

Vous pouvez aussi le faire à la main : `/starter-kit growth-workforce` puis `/launch` dans VS Code, ou Run dans l’aperçu Studio. Une app composée uniquement d’agents s’exécute désormais dans l’aperçu du navigateur, et l’aperçu s’ouvre sur son Monde des agents.

Quelle que soit la manière dont vous commencez, le modèle vous indique la seule étape qui vous revient : accepter ce que l’équipe demande.

## Rien ne s’exécute tant que vous n’avez pas accepté

Lancer une équipe ne la démarre pas. Le Monde des agents montre d’abord ce que l’équipe demande : chaque agent avec ses outils et son budget, le niveau d’autonomie, les actions externes qu’elle peut effectuer et les sources qu’elle lit. Rien ne s’exécute, et rien n’est dépensé, tant qu’une personne n’a pas appuyé sur **Accepter et activer**. Si vous refusez, rien n’a été démarré.

```bf-figure
{
  "kind": "flow",
  "title": "Du kit à une équipe au travail",
  "steps": [
    { "label": "Lancer", "note": "L’équipe est chargée à côté de votre app. Rien ne s’exécute encore.", "hue": "make" },
    { "label": "Examiner et accepter", "note": "Agents, outils, budgets, autonomie et actions externes, avant toute dépense.", "hue": "make" },
    { "label": "Démarrer", "note": "Le chef d’équipe reçoit les objectifs et confie le travail aux autres.", "hue": "run" },
    { "label": "Approuver", "note": "En autonomie supervisée, chaque action externe attend une personne.", "hue": "measure" }
  ],
  "caption": "Les mêmes étapes dans le lanceur VS Code, l’aperçu Studio et la salle 3D."
}
```

Chaque action externe des agents du kit, un article, un lead CRM, un message, est **simulée** : elle est consignée avec ses sources, et rien n’est envoyé à l’extérieur. En autonomie supervisée, chacune attend en plus votre approbation.

## Travaillez avec eux depuis la salle

Ouvrez le bureau d’un agent dans la salle 3D du Creation Canvas et vous pouvez tout faire depuis là, sans passer à l’aperçu :

- **Lancer** l’équipe dans l’exécution de l’app dans le navigateur.
- **Examiner et accepter** ce que cet agent demande : ses outils, les outils externes parmi eux, et l’autonomie de l’équipe.
- **Démarrer l’équipe.**
- **Répondre aux demandes d’approbation de cet agent.** Chaque bureau ne liste que les actions en attente de son propre agent, avec la raison qu’il a donnée.
- **Orienter ou annuler** l’agent, et en parler dans le chat du canevas.

Le bureau et le Monde des agents sont deux vues d’une même équipe. Approuvez une action au bureau et elle disparaît du Monde des agents, et inversement.

## Si vous fermez l’onglet

L’historique et les connaissances de l’équipe sont enregistrés sous forme de point de contrôle dans votre navigateur. Rouvrez le projet, acceptez à nouveau l’équipe, et elle [repart de son point de contrôle](/blog/close-the-tab-your-app-is-still-there) avec les mêmes fiches. Rien ne s’exécute deux fois et aucune action n’est consignée deux fois.

## Ce qu’elle ne fait pas encore

- **Elle s’exécute dans l’onglet de votre navigateur.** Fermez le projet et l’équipe s’arrête. Un hébergement cloud durable pour les agents est sur la feuille de route.
- **Sur une cible de déploiement cloud, les agents n’ont pas encore de modèle.** Pour l’instant, exécutez l’équipe en local dans le navigateur.
- **Les sources sont des jeux de test.** Un connecteur en direct existe pour Hacker News, désactivé par défaut. D’autres sources arriveront avec le Source SDK.

Lancez le kit, lisez ce qu’il demande, et appuyez sur Accepter quand il vous convient.
