Un agent est à mi-chemin d'une modification. Il a lu les fichiers dont il a besoin et planifié l'édition, et il s'apprête maintenant à lancer votre suite de tests. Vous voulez une minute pour regarder ce qu'il a fait jusqu'ici. Jusqu'à aujourd'hui, il n'y avait qu'un bouton pour cela, **Arrêter**, et Arrêter met fin à l'exécution. Le plan, le contexte qu'il avait construit et sa place dans le travail disparaissaient, et les retrouver voulait dire tout recommencer.

La maquette de l'Agent World avait toujours dessiné une puce Pause à côté de Suivre sur chaque agent. Nous l'avions volontairement laissée hors du produit, parce qu'aucun hôte ne pouvait réellement retenir une exécution, et nous n'affichons pas un bouton qui ne fait rien. Ce manque est désormais comblé.

## Ce que fait Pause

Pause retient une exécution à sa **prochaine frontière d'étape sûre** : l'intervalle entre un tour du modèle et le suivant, ou entre un appel d'outil et le suivant. Elle ne coupe jamais en deux un appel d'outil ni une réponse en streaming. Si une commande est en cours quand vous appuyez sur Pause, la commande se termine, et l'exécution attend avant de lancer la suivante. **Reprendre** continue exactement à partir de ce point, sans rien rejouer et sans rien perdre.

```bf-figure
{
  "kind": "flow",
  "title": "Où une exécution peut être retenue",
  "steps": [
    { "label": "Tour du modèle", "note": "Le modèle répond ou demande des outils. Une pause demandée à ce moment prend effet une fois la réponse terminée.", "hue": "idea" },
    { "label": "Frontière d'étape", "note": "Rien n'est en cours, donc l'exécution attend ici jusqu'à ce que vous appuyiez sur Reprendre.", "hue": "accent", "tag": "retenue ici" },
    { "label": "Appel d'outil", "note": "Un outil s'exécute jusqu'au bout. L'exécution vérifie de nouveau avant que l'outil suivant ne démarre.", "hue": "make" },
    { "label": "Frontière d'étape", "note": "La même vérification, avant chaque outil et avant chaque tour du modèle.", "hue": "accent", "tag": "ou ici" }
  ],
  "caption": "L'exécution vérifie la présence d'une pause à un seul endroit : la boucle d'agent qu'utilisent toutes les surfaces. Le chat web, le Canvas et l'extension VS Code se comportent tous de la même façon, parce qu'ils passent tous par cette boucle."
}
```

Deux règles permettent de l'utiliser en toute sécurité :

- **Arrêter l'emporte toujours.** Une exécution en pause que vous arrêtez se termine proprement. Elle n'attend pas un Reprendre qui ne viendra jamais, et chaque appel d'outil qu'elle avait prévu reçoit une réponse « arrêté », si bien que l'historique de la conversation reste complet.
- **Une pause s'applique à toute l'équipe.** Un agent qui a délégué du travail à des sous-agents est mis en pause avec eux, et Reprendre les libère ensemble. Un sous-agent qui démarre pendant que son agent propriétaire est en pause démarre lui aussi en pause.

## Où le trouver

```bf-figure
{
  "kind": "compare",
  "title": "Un seul contrôle, sur chaque surface qui affiche un agent en cours",
  "columns": [
    { "title": "Zone de saisie du chat et du Canvas", "hue": "make", "items": ["Pause se trouve à côté d'Arrêter pendant qu'une exécution est en cours", "Il devient Reprendre tant que l'exécution est retenue", "Le même bouton dans le chat de VS Code"] },
    { "title": "Agent World", "hue": "idea", "items": ["Une puce Pause / Reprendre dans la barre d'actions de chaque agent au travail", "Un agent en pause reste immobile, tête baissée, avec une étiquette En pause", "Son couloir sur la frise chronologique indique quand il a été mis en pause"] }
  ],
  "caption": "Chaque surface appelle le même verbe de pause sur le magasin des exécutions. Dans VS Code, le panneau l'envoie à l'hôte de l'extension, là où l'exécution a réellement lieu, exactement comme pour Arrêter."
}
```

Vous ne verrez pas Pause sur une exécution qu'elle ne peut pas retenir. Un tour traité par un agent local externe (un agent ACP comme Claude Code exécuté sur votre machine) ne passe pas par notre boucle, donc sa zone de saisie ne propose qu'Arrêter. Les agents Workforce du lanceur n'ont pas non plus la puce.

## Sa place dans la méthode

Pause appartient au troisième acte, **Construire**. [Lire et Prouver](/blog/read-prove-build-the-inner-loop) ne coûtent rien et décident de ce qui vaut la peine d'être construit. Construire, c'est là que les agents dépensent votre budget. Regarder des agents construire n'est utile que si vous pouvez intervenir sans jeter ce qu'ils ont déjà fait. Avant ce changement, les seuls choix étaient de laisser une exécution aller au bout ou d'y mettre fin. Il y en a maintenant un troisième : la retenir, regarder ce qu'elle a fait, et décider.

## Ce que vous pouvez en faire dès aujourd'hui

- **Vérifier le travail en cours de route.** Mettez en pause avant que l'agent ne lance vos tests ou ne pousse, lisez le diff, puis Reprenez.
- **Mettre en pause toute une équipe de revue d'un coup.** Mettre en pause l'agent propriétaire retient chaque relecteur qu'il a lancé, et Reprendre les libère ensemble.
- **Mettre en pause depuis le monde 3D.** Sélectionnez un agent dans l'Agent World, appuyez sur Pause dans sa barre d'actions, et son couloir sur la frise chronologique indique combien de temps il a été retenu.

---

**À lire aussi :** [Le Canvas est l'Agent World](/blog/the-canvas-is-the-agent-world) · [Lancez l'application que votre tableau vient de construire](/blog/run-your-app-on-the-canvas)

[Ouvrez un canvas](/create), lancez un agent et appuyez sur Pause pendant qu'il travaille.
