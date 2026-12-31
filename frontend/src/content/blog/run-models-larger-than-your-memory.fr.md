Jusqu’ici, BuilderForce refusait d’exécuter un modèle qui ne tenait pas dans la mémoire de votre ordinateur. Il fallait en prendre un plus petit, ou un modèle dans le cloud.

C’est un mauvais choix quand il s’agit d’un contrat, d’un code non publié ou d’un projet dont vous n’avez encore parlé à personne. Ce sont les tâches pour lesquelles vous voulez un modèle plus grand, et aussi celles que vous avez le moins envie de téléverser.

BuilderForce exécute maintenant des modèles plus grands que votre mémoire sur votre propre ordinateur : dans l’extension BuilderForce pour VS Code, dans BuilderForce Desktop (l’application de bureau) et avec la ligne de commande `bfi`.

**C’est lent : réservez-le au travail qui peut attendre.** GLM 4.5 Air, un téléchargement de 73 Go, écrit environ un token par seconde sur notre PC de test, et un token est un mot court ou un morceau de mot. Une réponse de 1 000 tokens prend à peu près 14 à 19 minutes. Cela convient pour une relecture, un plan ou un brouillon que vous récupérez le lendemain matin. C’est trop lent pour une discussion en direct.

## Comment un modèle de 73 Go tourne avec moins de mémoire

Cela fonctionne avec un type de modèle appelé « mélange d’experts ». Un tel modèle est divisé en de nombreux « experts » et n’en utilise que quelques-uns pour chaque token qu’il écrit. Les autres n’ont pas besoin d’être en mémoire à ce moment-là.

```bf-figure
{
  "kind": "flow",
  "title": "Ce qui se passe à chaque token",
  "steps": [
    { "label": "Le modèle reste dans son fichier", "note": "bfi, notre propre moteur, laisse les experts sur votre disque quand ils ne tiennent pas tous en mémoire.", "hue": "make" },
    { "label": "Un token a besoin de quelques experts", "note": "bfi les lit dans le fichier, sauf s’ils sont déjà en mémoire.", "hue": "run" },
    { "label": "Les plus utilisés restent en mémoire", "note": "Le prochain token qui en a besoin n’attend pas le disque.", "hue": "run" },
    { "label": "Vous obtenez la même réponse", "note": "La quantité gardée en mémoire change la vitesse, pas le texte.", "hue": "good" }
  ],
  "caption": "Le disque fait une partie du travail de la mémoire. C’est pourquoi un modèle plus grand tourne, et pourquoi il tourne plus lentement."
}
```

## Ce que nous avons mesuré

Nous avons exécuté deux de ces modèles en taille réelle, sur un PC équipé d’un Ryzen 7 7735HS, de 62,8 Gio de mémoire et d’un disque NVMe.

```bf-figure
{
  "kind": "bars",
  "title": "Tokens par seconde sur notre PC de test (plus c’est haut, mieux c’est)",
  "max": 6,
  "rows": [
    { "label": "GLM 4.5 Air, 73 Go, plus grand que la mémoire", "value": 0.9, "note": "0,9 à 1,2", "hue": "accent" },
    { "label": "Qwen3 30B-A3B, 18,6 Go, tout en mémoire", "value": 5.6, "note": "5,6 à 5,9", "hue": "run" },
    { "label": "Qwen3 30B-A3B, experts limités à 8 Gio, première réponse", "value": 3.4, "note": "3,4 à 3,7", "hue": "make" },
    { "label": "Qwen3 30B-A3B, experts limités à 8 Gio, deuxième réponse", "value": 3.1, "note": "3,1 à 3,3", "hue": "make" }
  ],
  "caption": "Les deux modèles sont des fichiers Q4_K_M exécutés sur le CPU. Chaque barre est tracée au bas de sa fourchette."
}
```

Avec GLM 4.5 Air, le premier token d’un prompt court est arrivé 25 à 28 secondes après le chargement. Un prompt long prend beaucoup plus de temps : avec environ 1 100 tokens, soit à peu près deux pages de texte, il a fallu trois minutes avant le premier token.

Le graphique montre la ligne de commande `bfi`. Dans le moteur qu’utilise l’extension VS Code, GLM 4.5 Air a écrit 0,9 à 1,1 token par seconde, et Qwen3 30B-A3B 4,4 à 5,4 avec tout en mémoire.

Les lignes Qwen3 montrent un second usage. Avec ses experts limités à 8 Gio, ce modèle de 18,6 Go a occupé 9,3 Go de mémoire au total. Même si un modèle tient en mémoire, vous pouvez donc lui en donner moins et garder le reste pour vos autres programmes.

## Vos autres programmes passent en premier

Vous n’avez pas de taille de mémoire à calculer. Le moteur prend ce qui est libre, moins 2 Gio. Tant que le modèle est chargé, il rend de la mémoire en quelques secondes quand d’autres programmes en ont besoin, puis la reprend plus tard. Pour le tester, nous avons lancé un programme qui a pris 6 Go au milieu d’une réponse. Le modèle a gardé sa vitesse.

Pour choisir vous-même une taille, utilisez le réglage `builderforce.localModels.expertMemory` dans l’extension, ou la variable d’environnement `BFI_EXPERT_MEMORY` avec la ligne de commande, y compris pour `bfi serve`. Une valeur s’écrit comme `24GiB`. Sur un Mac, le système annonce plus de mémoire libre qu’il n’y en a vraiment : fixez une taille si votre Mac commence à utiliser le fichier d’échange.

## Ce qu’il faut lui confier, et ce qu’il vaut mieux éviter

```bf-figure
{
  "kind": "compare",
  "title": "GLM 4.5 Air à environ un token par seconde",
  "columns": [
    { "title": "Le travail qui peut attendre", "hue": "good", "items": ["La relecture d’un document que vous ne pouvez pas téléverser", "Un second avis sur un plan", "Un premier brouillon, lancé le soir", "Du travail dans un train ou sur un réseau fermé"] },
    { "title": "Prenez un modèle plus petit ou dans le cloud", "hue": "muted", "items": ["Une discussion en direct", "Des retouches rapides sous vos yeux", "Un agent qui enchaîne de nombreuses étapes", "Ce dont vous avez besoin dans la minute"] }
  ],
  "caption": "Lancez-le, faites autre chose, puis revenez lire la réponse."
}
```

**Privé et hors ligne.** Une fois le modèle téléchargé, aucune connexion n’est nécessaire. Votre prompt et la réponse sont traités sur votre machine et ne vont chez aucun fournisseur de modèles. Si vous êtes connecté à votre compte dans l’extension, les discussions terminées peuvent être synchronisées avec ce compte BuilderForce. Choisissez le mode **Local uniquement** pour garder aussi l’historique sur votre machine.

**Non imputé à votre offre.** Les échanges sur l’appareil s’exécutent sur votre ordinateur : ils n’entament le quota d’aucune offre.

## Sa place dans la méthode

Builderforce suit un arc, Idée → Créer → Piloter → Mesurer → Portée. Il contient une boucle pour passer de l’Idée à Créer : Lire → Prouver → Construire. Lire et Prouver ne coûtent rien, pour que la décision de construire soit une vraie décision.

L’étape débloquée ici est **Prouver**. Vous y classez les façons de tester une idée, de la moins chère à la plus chère, et vous notez le chiffre qui vous ferait arrêter. Cela mérite un second avis réfléchi, et cela se passe quand l’idée est encore confidentielle. Jusqu’ici, BuilderForce ne pouvait vous donner cet avis qu’avec un modèle qui tenait dans votre mémoire, ou depuis le cloud.

Il peut maintenant aussi exécuter un modèle plus grand sur votre propre machine. Prouver supporte aussi l’attente : vingt minutes sont peu de chose face à des semaines passées à construire ce qu’il ne fallait pas. Ensuite, vous construisez avec des modèles plus rapides, et dans Mesurer vous comparez le résultat au chiffre que vous aviez noté.

## Essayez-le

Il vous faut un modèle à mélange d’experts, un disque rapide et assez d’espace libre pour le téléchargement. Commencez par Qwen3 30B-A3B : avec ses 18,6 Go, c’est le plus simple des deux.

```sh
bfi fit Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi serve
```

`bfi fit` indique avant le téléchargement si le modèle peut tourner sur votre machine. Pendant que `bfi serve` fonctionne, l’extension et BuilderForce Desktop le trouvent et affichent ses modèles sous **Sur cet appareil**. Pour GLM 4.5 Air, mettez `unsloth/GLM-4.5-Air-GGUF:Q4_K_M` dans les deux premières commandes. Il vous faut bfi 2026.12.33 ou une version plus récente.

Il y a deux limites. L’exécution se fait sur le CPU, pas sur la carte graphique. Et cela ne fonctionne pas dans le navigateur, où une page dispose d’au plus 4 Gio de mémoire.

```bf-figure
{
  "kind": "launch",
  "title": "L’obtenir",
  "links": [
    { "label": "Télécharger BuilderForce Desktop ou bfi", "href": "/download", "note": "L’application de bureau pour votre ordinateur, et la ligne de commande pour les développeurs", "hue": "make" },
    { "label": "En savoir plus sur le moteur", "href": "/open-source/builderforce-inference", "note": "Ce qu’est bfi, ce qu’il prend en charge et sous quelle licence", "hue": "build" }
  ]
}
```

---

**À lire aussi :** [Vos propres modèles d’IA, sur votre propre machine](/blog/local-models-in-the-desktop-app) · [Lire, prouver, construire : pourquoi lire une idée ne devrait rien coûter](/blog/read-prove-build-the-inner-loop)

[Téléchargez-le](/download), posez-lui une question qui peut attendre et lisez la réponse demain matin.
