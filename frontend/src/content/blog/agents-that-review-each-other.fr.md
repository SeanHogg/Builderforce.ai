Vous demandez à un agent de faire une modification. Il écrit le code, dit que le changement est bon et clôt la tâche. Qui l'a vérifié ?

Si la réponse est « le modèle même qui l'a écrit », il n'y a pas eu de relecture. Il y a eu une seconde lecture par l'auteur, avec les mêmes angles morts que la première. Le contournement habituel consiste à copier le diff dans un autre outil et à demander un second avis. Cela marche, mais c'est une corvée que vous cessez de faire les jours chargés, qui sont justement ceux où elle compte.

Il y a une lacune plus petite à côté. Quand un agent explique quelque chose, vous recevez souvent un mur de texte. Un flux de requêtes ou une série de chiffres se lit mieux en image qu'en six paragraphes.

## Un seul onglet pour vos agents

Dans le chat de VS Code, ouvrez les options et choisissez l'onglet **Agents**. Trois éléments y sont réunis.

```bf-figure
{
  "kind": "screen",
  "frame": "L'onglet Agents dans les options du chat de VS Code",
  "ratio": 1.62,
  "regions": [
    { "label": "Mode", "note": "Chat ou Travail", "x": 4, "y": 4, "w": 92, "h": 14, "hue": "idea" },
    { "label": "Flux automatique", "note": "Activé par défaut. Choisit un constructeur et un relecteur différent pour chaque tâche", "x": 4, "y": 21, "w": 92, "h": 16, "hue": "make" },
    { "label": "Une ligne par agent", "note": "BuilderForce, Claude Code, Codex, Kimi et les autres : qui dirige le chat et qui aide", "x": 4, "y": 40, "w": 92, "h": 18, "hue": "accent" },
    { "label": "Modèle", "note": "S'ouvre sous BuilderForce, l'agent dont vous choisissez le modèle", "x": 4, "y": 61, "w": 92, "h": 14, "hue": "idea" },
    { "label": "Exécute", "note": "Le constructeur, choisi en Manuel", "x": 4, "y": 78, "w": 44, "h": 18, "hue": "make" },
    { "label": "Relit", "note": "Le relecteur, choisi en Manuel", "x": 52, "y": 78, "w": 44, "h": 18, "hue": "prove" }
  ],
  "caption": "Le mode, chaque agent installé et le modèle de BuilderForce sont sur un seul onglet, donc plus besoin de les chercher dans les réglages."
}
```

- **Le mode** est Chat ou Travail.
- **La liste des agents** a une ligne pour BuilderForce et une pour chaque agent installé sur votre machine (Claude Code, Codex, Kimi, Gemini CLI et le runtime BuilderForce). **Dirige** indique qui répond dans le chat. **Aide** indique à qui BuilderForce peut confier du travail.
- **Le modèle** s'ouvre sous BuilderForce. Les autres agents utilisent leur propre abonnement.

## Le flux automatique choisit le relecteur

Le **flux automatique** est le réglage par défaut. Le coordinateur décide quel agent actif construit et lequel relit. La règle est simple : le relecteur n'est jamais le modèle qui a écrit le changement.

```bf-figure
{
  "kind": "flow",
  "title": "Ce qui arrive à une demande en flux automatique",
  "steps": [
    { "label": "Demande", "note": "Vous décrivez le changement dans le chat.", "hue": "idea" },
    { "label": "Constructeur", "note": "Le coordinateur choisit un agent actif pour l'écrire.", "hue": "make" },
    { "label": "Relecteur", "note": "Un autre modèle lit le changement. Ce n'est jamais celui qui l'a écrit.", "hue": "prove" },
    { "label": "Terminé", "note": "La tâche se clôt après la relecture, pas avant.", "hue": "make", "tag": "relu" }
  ],
  "caption": "La relecture se place entre le changement et la fin de la tâche. Un changement qu'un agent pousse est relu avant que sa tâche soit clôturée."
}
```

Si vous voulez garder la main, passez en **Manuel**. Vous fixez alors vous-même le constructeur et le relecteur. Utilisez-le quand vous savez déjà à quel agent vous faites confiance pour une partie du code.

```bf-figure
{
  "kind": "compare",
  "title": "Un agent, ou deux qui se vérifient",
  "columns": [
    { "title": "Un agent", "hue": "muted", "items": ["Écrit le changement", "Relit son propre changement", "Dit que c'est bon", "Clôt la tâche", "Vous copiez le diff ailleurs pour un second avis"] },
    { "title": "Flux automatique", "hue": "make", "items": ["Le coordinateur choisit un constructeur", "Un autre modèle relit le changement", "La relecture vient avant la clôture de la tâche", "Vous fixez les deux rôles vous-même en Manuel"] }
  ],
  "caption": "Le second avis fait partie du flux, donc il a lieu aussi les jours chargés."
}
```

## Cela marche avec votre compte, et sans

L'onglet Agents s'adapte à votre état de connexion.

- **Payant :** vous pouvez fixer des modèles Builderforce.
- **Gratuit :** vous utilisez le pool gratuit Builderforce, et chaque tâche est routée pour vous.
- **Déconnecté :** cela fonctionne quand même. Utilisez votre propre connexion fournisseur, un modèle sur votre machine ou un agent déjà installé.

Le flux automatique fonctionne aussi sur le canevas web et dans Studio, avec le même onglet. Là, les agents auxquels il peut confier du travail sont les agents de l'équipe de votre application, et le relecteur est une autre exécution sur un modèle différent. Les agents installés sur votre machine restent dans VS Code.

## Des réponses lisibles d'un coup d'œil

Les réponses peuvent désormais inclure des **diagrammes Mermaid** et des **graphiques 2D et 3D**, dessinés dans le chat. Chacun a un bouton **Copier**, pour le coller dans un document ou un ticket.

Un petit détail du quotidien : appuyez sur **Haut** ou **Bas** dans une zone de saisie vide pour rappeler vos messages précédents, comme dans un terminal.

## Sa place dans la méthode

L'arc va d'Idea à Make, Run et Measure. À l'intérieur, la boucle interne est Read, Prove, Build. Lisez d'abord la [boucle interne](/blog/read-prove-build-the-inner-loop) si ce n'est pas fait.

Cette version renforce surtout deux étapes.

- **Make, l'étape Build.** Construire est le moment où les agents dépensent de l'effort. Un relecteur indépendant dans le flux signifie que le changement est vérifié par un modèle qui n'a aucun intérêt à l'avoir écrit.
- **Prove.** Une relecture indépendante est une preuve. Ce n'est pas l'une des huit formes de preuve, comme un prototype cliquable ou un pilote, qui testent une idée auprès de personnes. C'est la preuve que ce que vous avez construit fait ce que la demande disait, réunie avant la clôture de la tâche.

Les diagrammes et graphiques aident à l'autre bout. Un diagramme Mermaid d'un flux, ou un graphique d'une série de chiffres, accélère Read et Idea, car vous voyez la forme avant de lire les détails.

## Ce que vous pouvez faire dès aujourd'hui

- **Ouvrir un seul onglet Agents** et voir ensemble votre mode, chaque agent installé et le modèle de BuilderForce.
- **Laisser le flux automatique activé** et obtenir un relecteur qui n'est jamais le modèle ayant écrit le changement.
- **Passer en Manuel** et fixer vous-même le constructeur et le relecteur.
- **L'utiliser avec n'importe quel compte :** fixer des modèles Builderforce en payant, utiliser le pool gratuit, ou vous déconnecter et apporter votre propre connexion, modèle local ou agent installé.
- **Demander un diagramme ou un graphique** et le copier depuis le chat.
- **Appuyer sur Haut** dans une zone de saisie vide pour rappeler ce que vous avez demandé avant.

---

**Lectures associées :** [Apportez votre propre agent de code](/blog/bring-your-own-coding-agent) · [Voyez ce que vos agents ont modifié](/blog/see-what-your-agents-changed-on-the-canvas) · [Read, prove, build : la boucle interne](/blog/read-prove-build-the-inner-loop)

Mettez l'extension VS Code à jour vers la version 2026.11.263 ou plus récente, ouvrez les options du chat et essayez l'onglet Agents.
