Votre app a un serveur. Quelque part dans le projet se trouve un `server.js` qui démarre Express, ou une petite app Hono, avec `GET /api/todos`, `POST /api/todos` et un `/api/todos/:id` pour l'élément que vous modifiez. Dans l'aperçu, tout fonctionnait : la page appelait l'API, et l'API répondait.

Puis vous avez appuyé sur Publier, et jusqu'ici la seule chose mise en ligne était le site statique. Les pages se chargeaient. Derrière les appels à `/api`, il n'y avait rien. La liste revenait vide, le formulaire envoyait ses données dans le vide, et rien à l'écran n'expliquait pourquoi. L'issue habituelle consistait à louer un serveur, à le maintenir en marche et à y faire pointer le site, ou à réécrire le backend à la main.

Vous n'avez plus à faire ni l'un ni l'autre. Builderforce lit désormais votre serveur et, quand vous appliquez la conversion dans le panneau Publier, met son API en ligne avec le site.

## Ce qui se passe quand vous appliquez la conversion

```bf-figure
{
  "kind": "flow",
  "title": "D'un serveur écrit à la main à une API hébergée",
  "steps": [
    { "label": "Lire", "note": "Builderforce trouve le serveur Express ou Hono de votre projet et liste les routes qu'il déclare, routeurs montés et chemins de base compris.", "hue": "read" },
    { "label": "Convertir", "note": "Chaque route qu'il peut convertir sans risque devient un handler hébergé. Les chemins avec paramètres comme /todos/:id fonctionnent.", "hue": "make" },
    { "label": "Approuver", "note": "Chaque route convertie vous est présentée sous la forme du handler qu'elle est devenue, avec les vérifications de connexion trouvées devant elle. Elle est mise en ligne dès que vous l'approuvez.", "hue": "prove", "tag": "vous décidez" },
    { "label": "En ligne", "note": "Votre site publié répond à ses propres appels d'API, sans aucun serveur à vous derrière.", "hue": "run", "tag": "sur la plateforme" }
  ],
  "caption": "La conversion a lieu quand vous l'appliquez dans le panneau Publier, sur le code que vous avez réellement. Rien dans votre projet ne doit changer avant."
}
```

**Vos données ont leurs propres collections.** Quand une route lit ou enregistre des données, son handler utilise les collections `srv-` propres et distinctes de votre site, que la conversion crée. Ce ne sont pas les collections où écrivent les formulaires de votre site, mais elles ont les mêmes limites que les formulaires : la même taille maximale pour ce qui est enregistré et le même quota quotidien d'écritures par collection. Un handler ne peut pas épuiser le budget d'une collection plus vite qu'un formulaire, et il n'atteint que les collections de son propre site.

**Vous approuvez chaque route convertie avant qu'elle s'exécute.** Aucune route convertie n'est mise en ligne sur parole, pas même une route statique qui se contente de répondre. Le panneau Publier affiche le handler généré pour chaque route et les vérifications de connexion trouvées devant elle. Une route qui n'en a aucune est signalée, car une fois en ligne elle est publique. Les handlers écrits par un agent attendent aussi votre approbation. Vous appliquez vous-même la conversion en cliquant sur Appliquer (et publier) dans le panneau Publier ; rien n'est converti tout seul.

## Les routes non converties sont listées, avec la raison

Une règle ne peut pas transformer tout code serveur en handler hébergé, et certains codes ne peuvent pas du tout s'exécuter sur un site hébergé. Builderforce ne devine dans aucun des deux cas. Chacune de ces routes est listée dans le panneau Publier avec sa raison, et aucune n'empêche le reste de votre app d'être publié.

```bf-figure
{
  "kind": "screen",
  "frame": "Panneau Publier — serveur",
  "ratio": 1.5,
  "regions": [
    { "label": "Converties par règle", "note": "GET /api/todos et POST /api/todos, chacune sous forme de handler, ainsi qu'un GET /api/health statique", "x": 4, "y": 8, "w": 58, "h": 36, "hue": "make" },
    { "label": "En attente de votre approbation", "note": "Chaque route convertie, comme GET et POST /api/todos, avec le handler généré à côté et un avertissement sur chaque route qui sera publique", "x": 66, "y": 8, "w": 30, "h": 36, "hue": "prove" },
    { "label": "Non converties, avec la raison", "note": "Websocket, minuteur en arrière-plan, pilote de base de données : elles ne vont jamais à l'agent", "x": 4, "y": 50, "w": 58, "h": 34, "hue": "muted" },
    { "label": "Convertir avec un agent", "note": "Propose des handlers pour ce qu'une règle n'a pas pu convertir, comme GET /api/todos/:id, un middleware ou des calculs", "x": 66, "y": 50, "w": 30, "h": 34, "hue": "idea" },
    { "label": "Publier", "x": 4, "y": 88, "w": 92, "h": 8, "hue": "accent" }
  ],
  "caption": "Tout ce qui concerne votre serveur se trouve au même endroit, à côté du bouton Publier. Une route non convertie est une ligne avec une raison, pas une publication ratée."
}
```

Les raisons sont simples. Une route qui exécute d'abord un **middleware**, comme une vérification d'authentification ou la validation de la requête, n'est pas convertie par une règle, car convertir seulement la dernière fonction publierait une route protégée comme une route publique. Un appel à un autre service n'est converti par une règle que s'il vise une action d'un connecteur que votre espace de travail a connecté : il devient un appel via ce compte connecté et, comme toute route convertie, il attend votre approbation. Un appel vers toute autre adresse ou vers une URL construite pendant l'exécution de la route, de vrais calculs ou un flux de contrôle qu'une règle ne peut pas suivre ne sont pas convertis par une règle ; cette route est laissée à l'agent. Certains codes ne pourront jamais s'exécuter sur un site hébergé, quoi qu'on en fasse : les **websockets**, les **minuteurs en arrière-plan**, les **processus enfants**, les **modules natifs** et les **pilotes de base de données**. Ces routes ne vont jamais à l'agent. Elles restent dans la liste, pour que vous sachiez toujours ce que votre API publiée ne fait pas.

## Convertir avec un agent

Pour les routes qu'une règle n'a pas pu convertir, appuyez sur **Convertir avec un agent**. Une exécution d'agent lit ces routes et propose un handler pour chacune. Vous examinez chaque proposition et approuvez celles que vous voulez. Rien de ce qu'écrit l'agent n'est mis en ligne sans cette approbation, et ce que vous refusez reste dans la liste avec sa raison, comme avant. Les routes qui ne pourront jamais s'exécuter sur un site hébergé ne sont pas envoyées à l'agent, et **Convertir avec un agent** n'est pas disponible pour les projets adossés à un dépôt.

```bf-figure
{
  "kind": "compare",
  "title": "Publier une app qui a un serveur",
  "columns": [
    { "title": "Jusqu'ici", "hue": "muted", "items": ["L'aperçu exécute votre serveur", "Publier met en ligne le site statique", "Chaque appel d'API sur le site en ligne échoue", "Vous louez un serveur ou réécrivez le backend", "Rien ne vous dit quelle partie manque"] },
    { "title": "Désormais", "hue": "run", "items": ["Le panneau Publier lit votre serveur Express ou Hono", "Les routes convertibles deviennent des handlers hébergés quand vous les appliquez", "Les données vivent dans les collections `srv-` propres à votre site, avec les mêmes limites que ses formulaires", "Vous approuvez chaque route convertie et voyez lesquelles seront publiques", "Le reste est listé avec sa raison, et un agent peut le proposer"] }
  ],
  "caption": "La différence que voit un visiteur, c'est que l'app publiée fait ce que faisait l'aperçu."
}
```

## Ce que cela vous coûte

Rien de plus. Pas de serveur séparé à louer, pas de conteneur à garder éveillé, pas de déploiement par app à payer. Votre API s'exécute sous forme de handlers sur la plateforme qui héberge déjà votre site : l'app de l'aperçu et l'app à votre adresse ne font qu'une, au prix d'un site statique.

Et ce n'est pas un aller simple. Les handlers convertis s'exportent avec votre app vers des cibles auto-hébergées : si vous emmenez le projet sur votre propre infrastructure, l'API que vous avez approuvée part avec lui.

## Sa place dans la méthode

Builderforce propose un arc : **Idée → Créer → Piloter → Mesurer → Portée**. La boucle qui mène de l'Idée à Créer est [Lire, Prouver, Construire](/blog/read-prove-build-the-inner-loop) : lire l'idée, choisir la preuve la moins chère qui pourrait l'invalider, et seulement ensuite construire. Ce changement concerne l'étape suivante. Il débloque **Piloter** pour chaque app qui a son propre serveur.

```bf-figure
{
  "kind": "flow",
  "title": "L'étape que cela débloque",
  "steps": [
    { "label": "Idée", "note": "Lire l'idée et choisir la preuve", "hue": "idea" },
    { "label": "Créer", "note": "Construire l'app, serveur compris, et la voir fonctionner dans l'aperçu", "hue": "make" },
    { "label": "Piloter", "note": "La publier, et l'API tourne avec elle", "hue": "run", "tag": "débloqué" },
    { "label": "Mesurer", "note": "Évaluer la preuve au regard du chiffre qui l'arrêterait", "hue": "measure" }
  ],
  "caption": "Avant cela, une app avec un serveur s'arrêtait à Créer dès qu'elle quittait l'aperçu."
}
```

Le catalogue des preuves montre pourquoi Piloter compte ici. Sur les huit façons de prouver une idée, six publient quelque chose à une adresse que l'on peut ouvrir : un test de fumée, un Magicien d'Oz, une preuve de concept, un pilote, une ligne téléphonique et un système en production. La plupart sont une app avec un backend. Une inscription qui n'enregistre rien, ou un pilote dont la liste est vide, ne prouve rien, et une preuve qui n'atteint jamais de vraies personnes n'atteint jamais [Mesurer](/blog/grade-the-proof-and-close-the-loop), où sa condition d'arrêt est évaluée. Mettre le serveur en ligne est ce qui permet à ces six preuves de fonctionner vraiment.

## Ce que vous pouvez faire dès aujourd'hui

- **Publier une app Express ou Hono telle quelle** et voir son API répondre sur votre site publié.
- **Utiliser des paramètres de route** comme `/api/todos/:id` ; une recherche par identifiant comme celle-ci va à l'agent.
- **Enregistrer et lire des données** via les collections `srv-` propres à votre site, avec les limites que vous connaissez déjà de ses formulaires.
- **Approuver chaque route convertie** après avoir vu le handler qu'elle est devenue et si une vérification de connexion la protège.
- **Voir ce qui n'a pas été converti et pourquoi**, sans que cela bloque la publication.
- **Laisser un agent proposer le reste**, en gardant le dernier mot sur chaque proposition.
- **L'emporter avec vous** : les handlers convertis s'exportent vers des cibles auto-hébergées.

---

**À lire aussi :** [Exécutez l'app que votre tableau vient de construire](/blog/run-your-app-on-the-canvas) · [L'App de votre canevas est désormais un vrai projet](/blog/your-canvas-app-is-a-real-project) · [Lire, Prouver, Construire](/blog/read-prove-build-the-inner-loop)

[Ouvrez un canevas](/create), construisez quelque chose qui a un serveur, et publiez-le.
