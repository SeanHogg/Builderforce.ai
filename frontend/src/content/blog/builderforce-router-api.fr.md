# Ne payez plus le prix fort pour des appels qui n’en ont pas besoin : l’API Builderforce Router

Regardez ce que votre application envoie réellement à un modèle de langage un jour ordinaire. Un titre à raccourcir. Un e-mail de support à classer. Un champ à extraire d’un formulaire. Un paragraphe à traduire. Tout cela part vers le même modèle haut de gamme, parce que c’est le seul nom dans le fichier de configuration, et tout est facturé au prix fort.

Personne n’a décidé cela. C’est ce qui arrive quand le choix du modèle est une décision prise une fois pour toutes, à l’avance, pour tout le trafic.

## Le routeur, en point d’accès public

Builderforce route des appels de modèles depuis un moment : il lit la tâche, vérifie le contexte dont elle a besoin, se souvient des modèles qui ont bien fait sur un travail similaire, et pèse le prix. Vous pouvez maintenant l’appeler depuis votre propre application, avec la même clé `bfk_` et n’importe quel client OpenAI.

```bf-figure
{
  "kind": "flow",
  "title": "Ce qui arrive à une requête envoyée à builderforce/auto",
  "steps": [
    { "label": "Classer", "note": "Une lecture rapide, fondée sur des règles, de la tâche et du contexte nécessaire. Aucun appel de modèle supplémentaire.", "hue": "idea" },
    { "label": "Choisir", "note": "Le modèle le moins cher qui a bien réussi ce type de travail, en essayant d’abord le pool gratuit quand il convient.", "hue": "make" },
    { "label": "Répondre", "note": "Le modèle choisi répond. Les en-têtes indiquent de quel modèle il s’agit et ce qu’il a économisé par rapport à votre référence.", "hue": "run" },
    { "label": "Régler", "note": "Votre solde prépayé est débité du coût facturé par le fournisseur plus les lignes de frais, en une seule étape avec l’enregistrement d’usage.", "hue": "measure", "tag": "plafonné à la référence" }
  ],
  "caption": "Vous indiquez une référence, le modèle que vous auriez utilisé de toute façon. Le total ne dépasse jamais ce que cette référence aurait coûté, donc le routage ne peut que vous faire économiser."
}
```

Vous pouvez aussi vous passer du routeur. Nommez un modèle et activez `strict` : c’est exactement ce modèle qui répond, facturé au coût du fournisseur plus les frais. Apportez vos propres clés de fournisseur et les tokens ne coûtent plus rien ici.

## Payez à l’usage, sans rien de caché

Il n’y a aucune offre à acheter. Vous prépayez un solde dans Facturation, chaque appel le débite au moment où il est enregistré, et un appel est refusé quand le solde est épuisé. Le rechargement automatique existe, il est désactivé tant que vous ne l’activez pas, et il s’arrête à un plafond mensuel que vous fixez.

```bf-figure
{
  "kind": "compare",
  "title": "Deux façons de dépenser le même trafic",
  "columns": [
    { "title": "Un seul modèle pour tout", "hue": "muted", "items": ["Le modèle le plus puissant répond à chaque requête", "Les appels courts et faciles coûtent autant que les difficiles", "Une facture que vous ne comprenez qu’en fin de mois", "Une clé divulguée peut dépenser sans limite"] },
    { "title": "Le routeur, avec une référence", "hue": "make", "items": ["Un modèle adapté répond à chaque requête", "Les appels faciles vont vers des modèles moins chers, les difficiles gardent le plus fort", "Chaque appel affiche son coût fournisseur, ses frais et ce qu’il a économisé", "Chaque clé a son propre budget mensuel et sa propre limite de débit"] }
  ],
  "caption": "Les tarifs actuels sont sur la page des tarifs, dans l’onglet API, lus dans les mêmes données que celles qui débitent votre solde."
}
```

Chaque appel facturé apparaît sur votre page d’usage avec le modèle, les tokens, ce que le fournisseur a facturé et chaque ligne de frais. Les mêmes chiffres arrivent en en-têtes de réponse, de sorte que vos propres journaux peuvent aussi les porter.

## Où cela s’inscrit dans la méthode

Construire une application est l’acte coûteux, et la faire tourner est l’acte long. Un produit qui appelle un modèle à chaque action de l’utilisateur fait de sa facture une fonction du trafic, et l’écart entre ce dont un appel a besoin et ce qui est facturé devient un coût que vous portez pour toujours. Le routage referme cet écart là où il s’ouvre : à chaque requête, avec la référence comme plafond et les économies visibles.

Il garde aussi la boucle honnête. Un budget et une limite de débit sur chaque clé font d’un bogue ou d’une fuite un événement borné, pas une surprise.

---

**À lire aussi :** [Exécutez l’app que votre tableau vient de construire](/blog/run-your-app-on-the-canvas) · [Faites entrer dans le chat l’agent de code auquel vous faites déjà confiance](/blog/bring-your-own-coding-agent)

[Lisez la documentation de l’API](/docs/llm-api/quickstart) et faites votre premier appel.
