Exécuter un modèle d’IA sur son propre ordinateur a toujours demandé des devoirs. Trouver un environnement d’exécution. L’installer. Savoir si un modèle tient dans sa mémoire avant de passer vingt minutes à le télécharger. Puis le brancher sur ce qu’on voulait vraiment construire, en espérant que les deux s’accordent sur un format.

La plupart des gens ne dépassent jamais la première étape, et « l’IA locale » reste une affaire d’autres.

Cet écart est comblé. BuilderForce Desktop exécute les modèles sur bfi, notre propre moteur, et le moteur est intégré aux types de projets IA de l’application. Vous téléchargez une application, vous choisissez ce que vous voulez faire, et un modèle adapté à votre machine tourne déjà.

## Du téléchargement à un modèle qui fonctionne hors ligne

```bf-figure
{
  "kind": "flow",
  "title": "Ce qui se passe après le téléchargement de BuilderForce Desktop",
  "steps": [
    { "label": "Télécharger BuilderForce Desktop", "note": "Un programme d’installation pour Windows, macOS ou Linux. bfi, le moteur, est inclus.", "hue": "idea" },
    { "label": "Choisir un type de projet IA", "note": "Créer un modèle de zéro, ajuster un modèle existant ou faire un pack de connaissances.", "hue": "make" },
    { "label": "Un modèle à la taille de votre machine", "note": "BuilderForce Desktop vérifie ce que votre ordinateur peut contenir et télécharge un modèle qui tient.", "hue": "make" },
    { "label": "Il tourne hors ligne, sans décompte", "note": "Les échanges locaux s’exécutent sur votre ordinateur et ne sont pas imputés à votre offre.", "hue": "run", "tag": "sur votre machine" }
  ],
  "caption": "Aucun environnement d’exécution à installer à part, et plus besoin de deviner si un modèle tiendra avant de le télécharger."
}
```

Les familles de modèles sont Qwen3 et Bonsai 1 bit. Sur une machine plus modeste, BuilderForce Desktop télécharge l’un des petits modèles Bonsai 1 bit, de 248 Mo, 572 Mo ou 1,16 Go, selon ce que votre appareil peut contenir. Vous ne choisissez pas de quantification et ne lisez aucun tableau de mémoire. L’application fait le calcul avant de télécharger quoi que ce soit.

Vous pouvez discuter avec un modèle sur l’appareil sans compte. Créer un projet nécessite un compte gratuit.

## C’est plus rapide, et nous l’avons mesuré

Un modèle local n’est utile que s’il répond à la vitesse de lecture sur un portable ordinaire. Cette version s’est donc attaquée au chemin CPU, celui où tournent la plupart des modèles.

```bf-figure
{
  "kind": "bars",
  "title": "Vitesse de génération avant et après ce travail, en tokens par seconde (plus c’est haut, mieux c’est)",
  "max": 20,
  "rows": [
    { "label": "Qwen3-0.6B Q4_K_M, avant", "value": 12.6, "note": "12,6", "hue": "muted" },
    { "label": "Qwen3-0.6B Q4_K_M, après", "value": 18.5, "note": "18,5 (1,47×)", "hue": "run" },
    { "label": "Qwen3-0.6B Q8_0, avant", "value": 7.2, "note": "7,2", "hue": "muted" },
    { "label": "Qwen3-0.6B Q8_0, après", "value": 12.2, "note": "12,2 (1,71×)", "hue": "run" },
    { "label": "Bonsai-1.7B 1 bit, avant", "value": 6.3, "note": "6,3", "hue": "muted" },
    { "label": "Bonsai-1.7B 1 bit, après", "value": 11.1, "note": "11,1 (1,76×)", "hue": "run" }
  ],
  "caption": "Ryzen 7 7735HS, 8 threads, CPU uniquement. Médianes de séries entrelacées."
}
```

La lecture de votre prompt est plus rapide aussi : sur Qwen3-0.6B Q4_K_M, le traitement d’un prompt de 512 tokens est passé de 53,7 à 86,9 tokens par seconde, soit 1,62 fois plus vite. C’est l’attente avant le premier mot, et elle compte surtout quand vous collez un long document.

Pour les modèles plus grands, il existe un autre levier. Avec le décodage spéculatif, un petit modèle brouillon propose les tokens suivants et le grand modèle les vérifie. Qwen3-4B avec un brouillon de 0,6B est 1,41 fois plus rapide que le décodage simple, et la sortie est identique : le brouillon change la vitesse à laquelle vous obtenez la réponse, jamais la réponse elle-même.

**Comment nous avons mesuré.** Chaque chiffre ci-dessus provient de nos propres notes de benchmark dans le dépôt builderforce-inference, relevées le 23 décembre 2026 sur un portable Ryzen 7 7735HS avec 8 threads. La machine était occupée par d’autres tâches : nous avons donc exécuté les versions avant et après en séries entrelacées et retenu la médiane de chacune, pour que la charge de fond touche les deux de la même façon. Les mêmes séries ont aussi fait tourner llama.cpp et ik_llama.cpp. Nous n’affirmons pas que bfi est plus rapide que l’un ou l’autre : une machine occupée convient pour comparer l’avant et l’après d’un même moteur, pas pour classer des moteurs entre eux. Une comparaison propre sur une machine au repos est la prochaine étape.

## Deux façons de l’obtenir

La plupart des gens veulent l’application de bureau. Les développeurs qui ont déjà leurs outils voudront peut-être seulement le moteur. Les deux sont le même bfi, et les deux se trouvent sur une seule page de téléchargement.

```bf-figure
{
  "kind": "compare",
  "title": "Dans l’application de bureau, ou en ligne de commande",
  "columns": [
    { "title": "BuilderForce Desktop", "hue": "make", "items": ["Un programme d’installation, rien d’autre à configurer", "Choisit et télécharge un modèle adapté à votre machine", "Types de projets IA et packs de connaissances", "Fonctionne hors ligne ; échanges locaux non décomptés"] },
    { "title": "La ligne de commande bfi", "hue": "build", "items": ["Un binaire de version, ou cargo install depuis le code source", "bfi fit vérifie qu’un modèle tient avant de le télécharger", "bfi serve répond aux clients OpenAI, Anthropic et Ollama", "Open source sous licence MIT"] }
  ],
  "caption": "Les programmes d’installation de BuilderForce Desktop incluent aussi la ligne de commande : choisir l’application ne vous prive jamais de la CLI."
}
```

En ligne de commande, c’est trois étapes : vérifier qu’un modèle tient, le télécharger, le servir.

```sh
bfi fit Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi serve
```

Pointez ensuite vers lui les outils que vous utilisez déjà. Les clients de style OpenAI et Anthropic utilisent `http://127.0.0.1:11434/v1` ; les clients de style Ollama utilisent `http://127.0.0.1:11434`. C’est le port par défaut, et le port sur lequel bfi écoute réellement est écrit dans `~/.builderforce/bfi.json`.

## Sa place dans la méthode

Builderforce suit un arc, Idée → Créer → Piloter → Mesurer → Portée, et une boucle pour passer de l’Idée à Créer : Lire → Prouver → Construire. Lire et Prouver ne coûtent rien, volontairement, pour que la décision de construire soit une vraie décision.

Un modèle local déplace la partie bon marché de cette boucle sur votre propre machine. Quand vous lisez une idée ou prouvez une direction avec un modèle sur l’appareil, cela ne coûte rien sur aucune offre et fonctionne dans un train. Puis, dans Créer, les types de projets IA sont l’endroit où vous construisez : votre propre modèle, un modèle ajusté ou un pack de connaissances dont votre modèle tire ses réponses. Dans Piloter, il continue de tourner sur la même machine, sans connexion et sans compteur.

## Ce que vous pouvez en faire dès aujourd’hui

- **Télécharger BuilderForce Desktop et exécuter un modèle dans l’après-midi**, sans environnement d’exécution à installer ni tableau de mémoire à lire.
- **Lancer un type de projet IA** qui crée un modèle de zéro, ajuste un modèle existant ou transforme vos propres contenus en pack de connaissances.
- **Travailler hors ligne.** Les échanges sur l’appareil s’exécutent sur votre ordinateur et ne sont jamais imputés à votre offre, Free, Pro ou Teams.
- **Entraîner votre propre modèle** avec les offres Pro et Teams.
- **Utiliser le moteur seul.** Installez la ligne de commande bfi, vérifiez qu’un modèle tient et servez-le aux clients et scripts que vous avez déjà.
- **Lire le code source.** bfi est sous licence MIT, dans le dépôt builderforce-inference.

```bf-figure
{
  "kind": "launch",
  "title": "L’obtenir",
  "links": [
    { "label": "Télécharger BuilderForce Desktop", "href": "/download", "note": "Le programme d’installation pour votre ordinateur, plus la ligne de commande bfi pour les développeurs", "hue": "make" },
    { "label": "En savoir plus sur le moteur", "href": "/open-source/builderforce-inference", "note": "Ce qu’est bfi, ce qu’il prend en charge et sous quelle licence", "hue": "build" }
  ]
}
```

Une remarque honnête avant de cliquer : les programmes d’installation ne sont pas encore signés, donc le premier lancement affiche un avertissement de votre système d’exploitation. La page de téléchargement indique l’option à choisir.

---

**À lire aussi :** [BuilderForce Desktop exécute désormais les modèles lui-même](/blog/synapse-runs-models-itself) · [Votre modèle privé, sur votre machine](/blog/your-private-evermind-on-your-machine)

[Téléchargez BuilderForce Desktop](/download) et exécutez votre premier modèle sur votre propre machine.
