Vous examinez une modification du parcours de paiement. Le panier et le reçu calculent les remises avec deux blocs de code presque identiques. Le test du coupon expiré porte la mention `todo`. ESLint signale aussi une déclaration qui pourrait utiliser `const`. Les trois constats méritent votre attention. Pour la déclaration, l’outil connaît déjà la modification à appliquer.

## Commencer par le dossier

Dans la prochaine version de l’extension BuilderForce pour VS Code, ouvrez un espace de travail approuvé et saisissez `/scan` dans le composeur. Si plusieurs dossiers sont ouverts, choisissez celui à examiner. La commande exécute l’analyse qui alimente le visualiseur, sans appel à un modèle ni modification du code source. Les doublons, cycles de dépendances et indices de problèmes de maintenance ou de sécurité figurent aux côtés des résultats des règles ESLint configurées pour le projet.

## Interpréter les indices fournis par les tests

Le test du coupon soulève une question précise. Quel prix le client doit-il payer après la date d’expiration ? L’analyse signale aussi les tests ignorés et les cas où elle ne reconnaît aucune assertion. La vérification peut se trouver dans une fonction auxiliaire. Les rapports existants apportent un éclairage supplémentaire. Les données LCOV ou Istanbul fournissent la couverture des lignes, et le fichier `coverage-summary.json` fournit le décompte des branches. Une mesure manquante est signalée séparément d’une couverture mesurée à zéro.

## Appliquer une correction et la vérifier

Enregistrez vos modifications puis lancez `/scan-fix` pour appliquer les corrections proposées par ESLint. La commande relance ESLint, indique combien de constats ont disparu et actualise le visualiseur. Dans cet exemple, vous pouvez examiner le passage à `const` dans le diff, puis décider en revue si les règles de remise doivent être partagées et ce que doit vérifier le test d’expiration. Dès que la mise à jour sera disponible dans votre éditeur, saisissez `/help` pour retrouver les deux commandes.
