# Tarifs des API de LLM comparés — passerelles de transit contre un routeur avec plafond

Deux produits peuvent tous deux s'appeler « passerelle LLM » et se comporter à l'opposé l'un de l'autre. L'un transmet le modèle que vous avez nommé. L'autre décide quel modèle doit répondre. Ils ne se situent pas au même endroit de la facture, et les comparer sur un seul chiffre par token masque la différence.

## Deux produits sous un même nom

Une **passerelle de transit** vous donne une clé et un point d'accès pour de nombreux fournisseurs. Vous nommez le modèle, elle transmet l'appel et vit d'une commission : une majoration, des frais sur les recharges, un abonnement ou un mélange. C'est pratique, presque une commodité, et le coût de votre trafic reste décidé par le modèle que vous avez figé.

Un **routeur** retire la décision du fichier de configuration. Il lit chaque requête et choisit le modèle ; il peut donc changer ce que coûte le trafic, et pas seulement la façon de le payer.

```bf-figure
{
  "kind": "compare",
  "title": "Transit ou routage",
  "columns": [
    { "title": "Passerelle de transit", "hue": "muted", "items": ["Vous choisissez le modèle, une fois, pour tout le trafic", "La passerelle transmet l'appel tel que nommé", "Le revenu vient d'une commission ajoutée au prix du fournisseur", "Les économies dépendent de vous qui changez le modèle"] },
    { "title": "Routeur par tâche", "hue": "make", "items": ["Le routeur choisit un modèle par requête", "Les appels simples vont vers des modèles moins chers, les difficiles gardent le plus puissant", "Le revenu vient d'une commission plus une part de ce qui a été économisé", "Les économies se mesurent par rapport à une référence que vous nommez"] }
  ],
  "caption": "Les deux peuvent être justes. La question est de savoir si la décision du modèle qui répond doit être prise une fois par vous, ou requête par requête."
}
```

## L'API Builderforce fait les deux

Vous appelez l'API Builderforce avec une clé `bfk_` et n'importe quel client OpenAI. Le nom du modèle décide du produit.

Nommez un modèle d'un fournisseur et activez `strict` : elle se comporte en transit, c'est exactement ce modèle qui répond, facturé au montant du fournisseur plus les frais publiés. Appelez `builderforce/auto` et le routeur choisit le modèle par requête, éventuellement par rapport à une référence que vous nommez. Si vous apportez vos propres clés de fournisseur, les tokens ne coûtent rien ici.

Lisez [le routeur en détail](/blog/builderforce-router-api) pour voir comment une requête est classée puis réglée. Cet article explique comment le comparer aux alternatives.

## La garantie : jamais plus que votre référence

La référence est le modèle que vous auriez utilisé de toute façon. Le montant facturé par le routeur est le coût facturé du modèle choisi, les frais et une part de l'économie réalisée par rapport à cette référence, et le total est plafonné à ce que la référence aurait coûté.

```bf-figure
{
  "kind": "flow",
  "title": "Pourquoi le routage ne peut que vous faire économiser",
  "steps": [
    { "label": "Nommer une référence", "note": "Le modèle que vous auriez appelé sans routeur. Chaque clé porte une valeur par défaut.", "hue": "idea" },
    { "label": "Router la requête", "note": "Une lecture de la tâche fondée sur des règles choisit le modèle le moins cher qui a bien réussi sur des travaux similaires.", "hue": "make" },
    { "label": "Comparer le coût", "note": "L'appel est comparé à ce que la référence aurait facturé pour les mêmes tokens.", "hue": "run" },
    { "label": "Plafonner le total", "note": "Ce que vous payez ne dépasse jamais le coût de la référence, et l'économie est affichée à chaque appel.", "hue": "measure", "tag": "plafond" }
  ],
  "caption": "Les frais d'une passerelle s'ajoutent à un prix que vous ne contrôlez pas. Ceux d'un routeur sont prélevés sur une économie, sous un plafond que vous fixez."
}
```

C'est la propriété à tester chez tout routeur que vous évaluez. Demandez quel est le plafond, qui fixe la référence et si l'économie apparaît à chaque appel pour que vous puissiez la vérifier vous-même.

## Prix

Les frais et les majorations varient selon le fournisseur et changent souvent ; ce tableau est donc lu dans un fichier de données où chaque chiffre porte sa source et la date de vérification. Rien dans cet article n'est saisi à la main.

```bf-price-table
{"arena":"gateway"}
```

Lisez les colonnes comme un ensemble. Comparez ensemble la majoration par token, les frais de recharge, les frais pour apporter vos propres clés et d'éventuels frais de routage, car une passerelle qui semble gratuite sur un point peut facturer sur un autre.

## Sa place dans la méthode

Construire une app est l'acte coûteux, l'exécuter est l'acte long. Un produit qui appelle un modèle à chaque action de l'utilisateur fait de sa facture une fonction du trafic. Dans la boucle qui va de l'idée au résultat mesuré, la passerelle relève d'Exécuter : elle décide ce que coûte chaque action de l'utilisateur tant que le produit est en ligne.

Un transit laisse ce coût là où il est et ajoute des frais. Un routeur avec référence comble l'écart entre ce dont un appel a besoin et ce qui lui est facturé, et montre l'économie, ce dont Mesurer a besoin pour la rendre à Idée. Lisez la [méthodologie opérationnelle](/blog/idea-to-real-the-operating-methodology) pour l'arc complet.

---

**Lectures associées :** [Arrêtez de payer le prix fort pour chaque appel : l'API de routage Builderforce](/blog/builderforce-router-api) · [De l'idée au réel : la méthodologie opérationnelle](/blog/idea-to-real-the-operating-methodology)

[Lire la documentation de l'API](/docs/llm-api/quickstart) · [Ouvrir les critères de comparaison](/compare) · [Voir les tarifs actuels](/pricing)
