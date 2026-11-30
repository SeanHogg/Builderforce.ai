Un environnement d'exécution dans le navigateur a toujours eu une dépendance discrète : l'Internet public. Chaque aperçu récupère ses paquets sur un CDN. Chaque rechargement redemande. Pour une équipe sur un réseau réglementé, dans le train ou en démo dans un hall de salon, « tourne dans votre onglet » s'accompagnait d'une note de bas de page : « si esm.sh est joignable ».

Cette version supprime la note. Elle place aussi plus de problèmes avant l'aperçu plutôt qu'après, et elle lance un projet depuis un dossier de votre machine avec un seul fichier de réglages.

Si vous ne connaissez pas encore l'environnement d'exécution, commencez par [BuilderForce WebContainers est open source](/blog/builderforce-webcontainers-open-source). Ce qui suit suppose que vous construisez avec Builderforce ou que vous intégrez l'environnement dans votre propre produit.

## Recharger sans réseau

Une fois qu'un aperçu a été chargé, le recharger ne fait plus aucune requête réseau. L'environnement résout chaque plage de dépendance en une version exacte (`react@^18` devient `react@18.3.1`) et garde dans le cache du navigateur chaque réponse de paquet dont l'adresse nomme une version exacte. Une plage, `latest` ou une adresse sans version n'est jamais mise en cache : rien ne peut devenir périmé. Si le cache est indisponible, par exemple en navigation privée, l'environnement retombe sur le réseau.

Les démos hors ligne cessent d'être un pari. Chargez le projet tant que vous avez une connexion, puis fermez le portable dans le train et rouvrez-le.

## Des paquets issus de votre propre infrastructure

Pour certaines équipes, le cache ne suffit pas. Le premier chargement reste une requête vers un CDN public, et sur un réseau isolé ou réglementé, cette requête est précisément le problème.

L'environnement fournit désormais un proxy de paquets de référence. Il récupère les paquets depuis le registre npm (ou votre propre miroir), transforme chacun en module ES et le sert depuis un serveur que vous exploitez. Pointez l'environnement vers lui, et rien n'atteint un CDN public.

```bf-figure
{
  "kind": "compare",
  "title": "D'où vient un paquet",
  "columns": [
    { "title": "Par défaut", "hue": "muted", "items": ["L'aperçu interroge un CDN public", "Rapide, sans configuration", "Exige un accès sortant vers ce CDN", "Impossible derrière un pare-feu strict"] },
    { "title": "Votre propre proxy", "hue": "run", "items": ["L'aperçu interroge votre serveur", "Les paquets sont mis en cache sur votre disque", "Seul votre serveur parle au registre", "Rien n'atteint un CDN public"] }
  ],
  "caption": "Même aperçu, mêmes paquets. Seule change l'adresse que l'environnement interroge. Lancez le serveur de référence avec bfwc-package-proxy, ou appelez-le depuis votre propre framework."
}
```

C'est la même idée de cache de paquets qu'avant, déplacée à l'intérieur de votre périmètre.

## Les problèmes apparaissent avant que l'aperçu ne tourne

La vérification des types tournait déjà dans le navigateur. Deux choses changent.

**Lint.** Activez-le dans le worker de vérification, et ESLint s'exécute après la vérification des types avec la configuration flat de votre projet. Ses messages arrivent dans la même liste que les erreurs de types, étiquetés avec la règle : un seul panneau et une seule boucle d'agent couvrent les deux.

**Composants.** Un fichier `.vue` ou `.svelte` dont le script est en TypeScript est désormais vérifié lui aussi. Les erreurs sont signalées à la ligne et à la colonne dans le composant, et l'import du composant est typé par ses vraies props au lieu de `any`. (Les templates Vue ne sont pas encore vérifiés au niveau des types.)

```bf-figure
{
  "kind": "flow",
  "title": "Ce qui vous parvient avant d'appuyer sur Run",
  "steps": [
    { "label": "Types", "note": "TypeScript sur votre tsconfig, y compris désormais les scripts des fichiers .vue et .svelte.", "hue": "prove" },
    { "label": "Lint", "note": "ESLint avec votre configuration flat, dans le même worker. Désactivé tant que vous ne l'activez pas.", "hue": "prove" },
    { "label": "Aperçu", "note": "L'application ne s'exécute qu'ensuite, et un échec restant est un échec d'exécution.", "hue": "make" }
  ],
  "caption": "Un seul rapport, un seul endroit pour le lire, et le même rapport retourne à l'agent qui a écrit le code."
}
```

Deux lacunes de build sont comblées au passage. Un projet qui liste plusieurs pages dans sa configuration Vite les construit désormais toutes en une seule passe, scripts de module en ligne compris, avec le code partagé dans des chunks partagés. Et les modules à runes de Svelte 5 (`counter.svelte.ts`, `store.svelte.js`) se compilent.

## Un environnement Node plus complet

Certains programmes s'arrêtaient sur une limite, pas sur un défaut du programme. Plusieurs de ces limites ont disparu.

- **Les programmes Node peuvent ouvrir des WebSockets.** Le client `ws` et le `WebSocket` global fonctionnent, face à des serveurs qui tournent dans le même environnement.
- **Les cycles d'import se comportent comme dans Node.** Les imports de modules ES sont des liaisons dynamiques : un cycle qui lit une valeur avant que l'autre module ait fini ne voit plus `undefined`.
- **`execSync` et `spawnSync` fonctionnent** lorsque votre page hôte est isolée cross-origin. C'est facultatif. L'environnement n'exige toujours jamais l'isolation et ne définit jamais ces en-têtes à votre place. Sur une page non isolée, ces appels lèvent une erreur claire qui dit ce qui manque.
- **Les scripts d'installation peuvent s'exécuter.** `npm install --no-ignore-scripts` exécute `postinstall`, au besoin limité aux paquets que vous nommez. Ils restent désactivés tant que vous ne le demandez pas.
- **Un paquet uniquement natif vous dit quoi faire.** Installer `sharp` ou `better-sqlite3` vous laissait avec quelque chose de cassé. Désormais, le message nomme le paquet et propose une alternative WebAssembly.

Le shell gagne `fg` et `bg` (contrôle des tâches) et l'arithmétique `$(( ))`, pour que les scripts d'un README s'exécutent tels qu'écrits.

## Lancer un projet local depuis un seul manifeste

`bfwc-launch` lance un projet depuis un dossier de votre machine, piloté par `.builderforce/builderforce.json` :

```json
{
  "version": 1,
  "name": "shop",
  "services": { "web": { "runtime": "node", "command": "npm run dev" } },
  "setup": ["npm install"],
  "startPage": "/index.html",
  "ingress": { "proxies": [{ "path": "/api", "target": "http://127.0.0.1:4000" }] },
  "egress": ["https://api.example.com"],
  "cdnPins": ["react@^18.3.0"]
}
```

```bf-figure
{
  "kind": "screen",
  "frame": "Ce que le manifeste met en place",
  "ratio": 1.7,
  "regions": [
    { "label": "Étapes de préparation", "note": "Exécutées dans l'ordre avant tout démarrage ; le premier échec arrête le lancement", "x": 3, "y": 8, "w": 30, "h": 36, "hue": "build" },
    { "label": "Votre application", "note": "S'ouvre sur la page de démarrage choisie", "x": 36, "y": 8, "w": 36, "h": 36, "hue": "make" },
    { "label": "Proxy /api", "note": "Même origine, vers un service de votre machine", "x": 75, "y": 8, "w": 22, "h": 36, "hue": "run" },
    { "label": "Contrôles de sortie et versions épinglées", "note": "Seulement les origines que vous listez ; les versions que vous épinglez", "x": 3, "y": 50, "w": 94, "h": 18, "hue": "prove" },
    { "label": "Repli statique", "note": "Pas de manifeste ? Le dossier est servi comme un site", "x": 3, "y": 74, "w": 94, "h": 18, "hue": "muted", "style": "ghost" }
  ],
  "caption": "Préparation, page de démarrage, proxy d'API, liste de sortie et versions épinglées tiennent dans un seul fichier. Sans aucun fichier, le dossier s'ouvre quand même comme un site statique."
}
```

Par défaut, le lanceur n'écoute que sur votre propre machine, et ses points de contrôle exigent un jeton généré à chaque lancement. Ajoutez `--lan` et vous pouvez ouvrir l'application sur votre téléphone, sur le même réseau. C'est le vrai test d'une mise en page, et c'est maintenant un simple drapeau. L'activer affiche un avertissement, et dès lors chaque requête, sur chaque origine, doit porter le jeton de lancement. Tout le reste reçoit un 403.

## Ce que coûte le démarrage

Un processus dans un gros projet coûtait d'autant plus que le projet avait de fichiers. Mesuré sur un Ryzen 7 7735HS, avec le worker de réserve préchauffé activé :

```bf-figure
{
  "kind": "compare",
  "title": "Un lancement de processus répété, selon la taille du projet",
  "columns": [
    { "title": "Sans le worker de réserve", "hue": "muted", "items": ["100 fichiers : 3 ms", "1 000 fichiers : 19 ms", "10 000 fichiers : 199 ms"] },
    { "title": "Avec le worker de réserve", "hue": "good", "items": ["100 fichiers : 0,39-0,66 ms", "1 000 fichiers : 0,39-0,66 ms", "10 000 fichiers : 0,39-0,66 ms"] }
  ],
  "caption": "Indépendant de la taille du projet. Un aller-retour de la page vers un serveur de l'environnement prend moins de 1 ms, et un aller-retour WebSocket de 16 octets 0,18 ms. Mesuré avec les scripts de benchmark du projet ; votre matériel donnera d'autres chiffres."
}
```

Nous n'avons pas mesuré de temps de première page Next.js ; nous n'en citons donc aucun.

## Où cela se place dans la méthode

Builderforce suit un arc, **Idée → Make → Run → Measure**, et chaque phase traverse [Lire, Prouver, Construire](/blog/read-prove-build-the-inner-loop).

```bf-figure
{
  "kind": "flow",
  "title": "Où atterrit chaque capacité",
  "steps": [
    { "label": "Prouver", "note": "Le lint et la vérification des composants avancent les échecs avant l'aperçu : une preuve échoue vite et à peu de frais.", "hue": "prove" },
    { "label": "Construire", "note": "Builds multi-pages, modules à runes et environnement Node plus complet : l'application construite est celle que vous vouliez.", "hue": "build" },
    { "label": "Run", "note": "Rechargements hors ligne, votre propre proxy de paquets et le lanceur local amènent l'environnement là où sont vos contraintes.", "hue": "run" }
  ],
  "caption": "L'environnement est une capacité de Make et Run. Ces changements élargissent où il peut tourner et ce qu'il détecte en chemin."
}
```

L'essentiel atterrit dans **Run**, la phase où une idée rencontre les contraintes d'autrui : un pare-feu, un téléphone, une connexion capricieuse, une revue de sécurité. Un environnement qui exige l'Internet public échoue à cette phase avant le produit. Les vérifications relèvent de **Prouver**, car la preuve la moins chère est celle qui échoue avant que quoi que ce soit ne s'exécute. Les corrections de build et de Node relèvent de **Construire** : elles suppriment les surprises du type « marche dans Node, pas dans l'onglet » qui entamaient la confiance dans l'aperçu.

## Ce que vous pouvez en faire aujourd'hui

- **Faire une démo sans connexion**, après un seul chargement.
- **Exécuter l'environnement dans votre réseau** en le pointant vers votre propre proxy de paquets.
- **Voir les erreurs de lint et de composants** dans le même rapport que vos erreurs de types, et dans la boucle de l'agent.
- **Construire un site multi-pages** et utiliser les modules à runes de Svelte 5.
- **Ouvrir un projet sur votre téléphone** avec `bfwc-launch --lan`.

Les articles précédents couvrent le reste : [une application full-stack dans un onglet](/blog/your-full-stack-app-now-runs-in-your-browser-tab), [pourquoi un aperçu vide s'explique désormais](/blog/a-blank-preview-now-tells-you-why), [des agents qui exécutent leur propre code](/blog/agents-that-run-their-own-code), [des agents qui tournent dans votre application](/blog/agents-that-run-inside-your-app) et [l'IDE dans le navigateur](/blog/in-browser-ide-and-collaboration).

---

[Voir la page de l'environnement](/open-source/builderforce-webcontainers) ou [ouvrez un canevas](/create) et lancez quelque chose.
