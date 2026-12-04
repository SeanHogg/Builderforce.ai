Votre équipe a déjà un agent de programmation. Probablement plusieurs. Quelqu'un ne jure que par Claude Code, un autre vit dans Codex, une troisième personne est passée à Kimi le mois dernier, et la CLI Gemini est installée « au cas où ».

Chacun vit dans son propre terminal, avec son propre historique, sa propre idée du projet et aucun souvenir du plan sur lequel le reste de l'équipe s'est accordé. Demandez « qu'avons-nous décidé pour le parcours de connexion ? » et la réponse dépend de la fenêtre que vous regardez.

Les agents sont bons. Le problème, c'est qu'aucun n'est *dans la même pièce* que le reste.

## Un nouveau groupe dans le sélecteur

Dans l'application de bureau, la zone de saisie du chat a un sélecteur **Agir en tant que**. Jusqu'ici, il listait les agents que BuilderForce avait affectés à votre travail. Il a maintenant un second groupe en dessous : **Agents locaux**.

```bf-figure
{
  "kind": "screen",
  "frame": "Le sélecteur Agir en tant que",
  "ratio": 1.62,
  "regions": [
    { "label": "Agents BuilderForce", "note": "Les agents affectés à ce projet, comme avant", "x": 4, "y": 8, "w": 44, "h": 34, "hue": "idea" },
    { "label": "Agents locaux", "note": "Claude Code, Codex, Kimi, Gemini CLI : trouvés sur votre machine, sans configuration", "x": 4, "y": 46, "w": 44, "h": 28, "hue": "make" },
    { "label": "Ajoutez le vôtre", "note": "Tout agent Agent Client Protocol : une commande et ses arguments", "x": 4, "y": 78, "w": 44, "h": 14, "hue": "accent" },
    { "label": "Le chat", "note": "Réponses, appels d'outils et approbations de l'agent qui agit", "x": 52, "y": 8, "w": 44, "h": 84, "hue": "run" }
  ],
  "caption": "Les agents installés sont détectés automatiquement. Si le vôtre n'apparaît pas, enregistrez-le une fois avec une commande et il s'affiche à côté des autres."
}
```

Rien à installer ni à connecter pour les plus courants : si Claude Code, Codex, Kimi ou la CLI Gemini est sur votre machine, il est listé. Si vous en utilisez un autre, tout agent qui parle l'Agent Client Protocol peut être ajouté avec une commande et ses arguments dans les paramètres.

Choisissez-en un et les tours du chat vont à cet agent.

## À quoi ressemble un tour

```bf-figure
{
  "kind": "flow",
  "title": "Un tour, avec un agent local",
  "steps": [
    { "label": "Chat", "note": "Vous écrivez votre demande là où se trouvent déjà le plan et le tableau.", "hue": "idea" },
    { "label": "Agent local", "note": "L'agent choisi répond sur votre machine. Sa réponse arrive en continu dans le chat et ses appels d'outils apparaissent dans la trace.", "hue": "make", "tag": "sur votre machine" },
    { "label": "Carte d'approbation", "note": "Quand il veut exécuter quelque chose ou modifier un fichier, vous recevez la carte habituelle pour approuver ou ignorer. En mode Auto, il continue.", "hue": "run" },
    { "label": "Résultat", "note": "Le résultat arrive dans la même conversation, et le chat retient la session de l'agent pour le tour suivant.", "hue": "measure" }
  ],
  "caption": "Arrêter annule l'agent en plein tour. Revenir à un agent BuilderForce se fait en un clic, et l'historique reste au même endroit."
}
```

Trois détails en font un seul outil plutôt qu'un terminal greffé :

**C'est le même chat.** Les réponses arrivent dans la conversation où vous êtes déjà. Les appels d'outils apparaissent dans la trace comme ceux de n'importe quel autre agent. Il n'y a pas de seconde fenêtre à garder synchronisée.

**Vous gardez la main.** Les demandes d'autorisation arrivent sous la forme de la carte approuver ou ignorer que vous connaissez. Vous préférez laisser faire ? Le mode Auto approuve pour vous. Dans tous les cas, Arrêter annule l'agent.

**Il se souvient.** Chaque chat garde sa propre session d'agent d'un tour à l'autre, si bien que « fais pareil pour la page d'inscription » fonctionne, parce que l'agent sait encore ce qu'était « pareil ».

L'agent s'exécute sur votre machine avec votre propre connexion, et la conversation reste dans votre historique de chat BuilderForce.

```bf-figure
{
  "kind": "compare",
  "title": "Des terminaux séparés, ou un seul chat",
  "columns": [
    { "title": "Chaque agent dans son terminal", "hue": "muted", "items": ["Un historique par outil", "Copier le plan à la main", "Approbations noyées dans les invites du terminal", "Changer d'agent, c'est changer de fenêtre", "Rien ne se relie au tableau"] },
    { "title": "Un chat, n'importe quel agent", "hue": "make", "items": ["Une conversation, quel que soit l'agent", "Le plan et le tableau sont déjà là", "Approuver ou ignorer sur une carte", "Changer d'agent dans le sélecteur", "Le travail reste lié au projet"] }
  ],
  "caption": "Les agents ne changent pas. Ce qui change, c'est qu'ils travaillent désormais là où vivent déjà le plan, le tableau et la preuve."
}
```

## Où cela s'inscrit dans la méthode

La méthode de BuilderForce est une boucle : [Lire, Prouver, Construire](/blog/read-prove-build-the-inner-loop) pour passer d'une idée à la réalisation, puis l'exécuter et la mesurer. Lire et prouver sont peu coûteux volontairement, pour que la décision de construire soit une vraie décision.

Cela débloque l'étape **Faire**, plus précisément le pas **Construire**. Construire, c'est là que se fait le travail coûteux, et aussi là que les préférences sont les plus fortes : l'agent en qui vous avez confiance, réglé sur vos habitudes, connecté avec votre propre compte. Vous n'avez plus à choisir entre cet agent et un espace de travail partagé.

Utilisez pour la construction l'agent en qui vous avez confiance. BuilderForce garde tout ce qui l'entoure : le plan qui dit quoi construire, le tableau qui le suit, et la preuve qui dit si cela a marché.

## Ce que vous pouvez faire dès aujourd'hui

- **Construire avec l'agent en qui vous avez confiance** et garder le plan, le tableau et la preuve au même endroit.
- **Changer d'agent en cours de projet** sans perdre la conversation : essayer la même tâche avec un second agent et comparer.
- **Approuver les changements sur une carte** au lieu de répondre à des invites de terminal, ou activer le mode Auto si vous préférez.
- **Amener un agent que nous ne connaissons pas** : s'il parle l'Agent Client Protocol, une commande et des arguments suffisent.
- **Votre connexion reste la vôtre** : l'agent s'exécute sur votre machine avec votre propre connexion, et la conversation reste dans votre historique de chat BuilderForce.

---

**À lire aussi :** [Lire, Prouver, Construire : la boucle interne](/blog/read-prove-build-the-inner-loop) · [Exécutez l'app que votre tableau vient de construire](/blog/run-your-app-on-the-canvas)

Ouvrez l'application de bureau, choisissez **Agents locaux** dans le sélecteur Agir en tant que, et confiez-lui votre prochaine tâche.
