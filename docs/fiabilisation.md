# BCC Terminal — diagnostic initial avant la phase 0

> Ce rapport décrit la version antérieure. Consulter [l’architecture actuelle](../ARCHITECTURE.md) et les [tests](../tests/) pour les corrections.

État étudié au commit `8358b87` (0.3.3). Ce document propose un ordre de travail. Aucun correctif applicatif n’est inclus.

L’objectif immédiat est de pouvoir interrompre une écriture, perdre le réseau ou changer de vue en cours de chargement sans perdre les données ni le contrôle du terminal. Ces garanties serviront aussi à la messagerie.

## Résultats reproduits

Les cinq scénarios ci-dessous ont été exécutés sous Node 24 sur les modules du projet empaquetés en mémoire avec esbuild. Le stockage, le réseau et le DOM du routeur étaient simulés. Les scénarios décrivent le comportement actuel et les tests à conserver après correction. Aucun appel à un dépôt distant.

### 1. Migration des notes avec stockage saturé — critique

`src/utils/storage.js` (set) et `src/ui/NotesView.js` (loadData, persist).

- Placer une note dans `bcc_notes`, faire échouer setItem et laisser removeItem fonctionner. Appeler loadData.
- La note est en mémoire, mais les deux clés sont absentes du stockage. Au redémarrage, la note est perdue. En usage courant, le même échec silencieux peut laisser une ancienne version sur disque.
- Faire remonter les erreurs d’écriture. Valider le nouveau format, écrire, relire et vérifier avant de retirer la source. Si les deux versions existent, préserver la version la plus récente et proposer une récupération en cas de doute. Distinguer une lecture corrompue d’une première ouverture.
- **Test attendu** — après échec puis redémarrage, l’original reste lisible. L’interface indique les changements non enregistrés et permet de réessayer ou d’exporter les données en mémoire.

### 2. Écrasement de l’index documentaire après panne transitoire — critique

`src/utils/githubDocs.js` (fetchIndex, createGithubDoc, pushIndex, deleteGithubDoc).

- Partir d’un index contenant A. Faire échouer sa première lecture, puis rétablir les requêtes suivantes et créer B.
- La simulation capture un PUT contenant uniquement B avec le SHA de l’index existant. L’opération annonce un succès. A disparaît du catalogue, son fichier peut toujours exister dans Git.
- Séparer l’état « indisponible » d’un index vide valide. Refuser toute mutation sans lecture validée. Conserver ensemble les données et le SHA de cette lecture. En cas de conflit, recharger et demander une nouvelle décision si le même document a changé. Appliquer le même principe au couple fetchUsersIndex/pushUsersIndex de `src/utils/githubUsers.js`, qui relit aussi le SHA séparément.
- **Tests attendus** — après panne, JSON invalide ou refus d’accès, aucune écriture. Si deux clients partent de la même version, aucun ne remplace silencieusement les modifications de l’autre.

### 3. Catalogue et arborescence désynchronisés — élevé

`src/utils/githubDocs.js` (injectGithubDocs, injectSingleGithubDoc), `src/commands/ls.js` et `src/ui/DocumentList.js`.

- Injecter un document distant, puis synchroniser un index vide valide. Le fichier reste dans le système de fichiers virtuel (VFS).
- Construire le prochain ensemble de documents distants séparément. Remplacer ensemble le cache et les entrées distantes du VFS après validation. Préserver les documents locaux. En cas d’échec, signaler que le dernier état connu est affiché.
- **Test attendu** — suppression et déplacement sont visibles de façon identique dans les archives et dans ls. Une réponse ancienne ne remplace jamais une synchronisation plus récente.

### 4. Une vue lente peut reprendre la main — élevé

`src/core/router.js` (_navigate), `src/ui/DocumentList.js` (mountDocumentList) et `src/core/focusManager.js`.

- Enregistrer une vue A suspendue sur une promesse, ouvrir B, puis libérer A. Les écritures arrivent dans l’ordre B puis A. Le routeur a annoncé la fin du montage avant la résolution de A.
- La liste des documents attend le réseau et au moins 700 ms avant d’ajouter son contenu et de réclamer le clavier. Le test a reproduit la course dans le routeur avec deux vues factices. L’effet visuel reste à vérifier dans Tauri.
- Donner à chaque vue un conteneur dédié, un signal d’annulation et une fonction de nettoyage. Ignorer les résultats périmés avant toute action globale. Remplacer le propriétaire clavier de la page et réserver la pile aux éléments temporaires, comme le lecteur et le terminal.
- **Test attendu** — ouvrir les archives puis revenir immédiatement à l’accueil. Même après la réponse, seul l’accueil reste visible et reçoit les touches. Après 50 allers-retours, aucune ancienne vue ne reste dans la pile du focus.

### 5. Une exception de montage bloque les navigations suivantes — élevé

`src/core/router.js` (push, pop, _navigate).

- Faire lever une exception synchrone au montage puis demander une vue valide. La vue en erreur reste courante et la demande suivante est ignorée.
- Libérer le verrou et retirer le voile de transition dans finally. Gérer aussi les rejets asynchrones. Modifier l’historique uniquement pour une navigation acceptée et réussie. Prévoir un écran de secours utilisable au clavier.
- **Tests attendus** — après une exception ou un rejet, le retour à l’accueil fonctionne. Un double clic ou un retour pendant la transition ne crée ni doublon ni perte dans l’historique.

## Risques repérés à la lecture

| Priorité | Parcours et preuve dans le code | Changement et vérification |
|---|---|---|
| Critique | `src/ui/DocImportView.js` lignes 227–244 supprime la source avant de créer la destination. Le contenu vide est refusé plus tard dans createGithubDoc. | Valider le contenu et les collisions avant mutation. Créer et vérifier la destination, publier le nouvel index, puis retirer la source. En cas de panne à chaque étape, garder au moins une copie et rendre la reprise explicite. |
| Élevée | `src/main.js` attend restore puis injectGithubDocs avant l’écran de démarrage. `src/core/session.js` retire la session sur toute erreur. | Borner les attentes réseau, distinguer panne temporaire et compte supprimé côté Rust et JS. Rendre les notes locales accessibles hors ligne sans accorder de droits distants non vérifiés. Tester réseau lent, erreur serveur et reconnexion. |
| Élevée | `src/ui/NotesView.js` lignes 105–170 et 1227–1247 exporte les notes d’une page ou d’une sélection. Les liens et autres pages ne sont pas inclus. L’import filtre les identifiants déjà présents avant l’opération, sans dédoublonner le fichier lui-même. | Identifier clairement l’export partiel. Prévoir une sauvegarde complète versionnée avant de changer de stockage. Tester aller-retour pages, images, liens, doublons et fichiers v1/v2. Valider avant toute mutation. |
| Avant diffusion élargie | `src-tauri/src/main.rs`, `src/utils/githubDocs.js` et `src/core/session.js` reposent sur des accès GitHub distribués avec le client, un jeton administrateur dans localStorage et une restauration par identifiant. | Réduire les accès distribués, sortir les secrets administratifs du stockage web et prévoir leur révocation lors de la bascule. Confier sessions et autorisations au serveur avant les transmissions confidentielles. Tester déconnexion et changement de compte sur une machine partagée. |

## Ordre de livraison proposé

1. **Filet de tests et protection des données.** Ajouter une commande de test Node et une CI sur les changements, avant publication. Commencer par les scénarios 1 et 2 et le renommage. Utiliser uniquement des données fictives. Vérifier la restauration d’une sauvegarde sur une copie.
2. **Synchronisation et navigation.** Couvrir les scénarios 3 à 5. Unifier la synchronisation utilisée par ls, les archives et le démarrage. Tester les retours rapides et les erreurs réseau dans une WebView Windows.
3. **Isoler les responsabilités.** Dans les 1 442 lignes de NotesView, extraire d’abord migration, validation, persistance et import/export. Garder le rendu et les interactions du canvas en place. Tester les écritures différées de 300 ms à la fermeture. Mesurer la taille des données avant de choisir entre IndexedDB et stockage natif pour les images.
4. **Préparer le serveur.** Définir les opérations de session et de documents utilisées par les vues. Conserver un adaptateur GitHub temporaire et vérifier ses résultats avec des tests réutilisables pour la future API. Garder les particularités GitHub hors des vues. Décider si les notes restent liées au poste ou au compte avant toute synchronisation.

Les correctifs d’intégrité et de navigation sont prioritaires. Le remplacement de GitHub, la refonte du stockage et le découpage complet de l’interface peuvent avancer séparément. Le client Tauri, le style CRT et le registre de commandes peuvent être conservés.

## Limites de la vérification

La compilation Vite réussit, avec un avertissement sur les imports statiques et dynamiques de githubDocs. Aucun script de test dans package.json au moment de la revue. Le workflow observé concerne la publication Windows. Cargo est absent de cet environnement. Les dialogues natifs, le rendu WebView, les mises à jour signées et le comportement de GitHub en production restent à vérifier. Les simulations ponctuelles ne constituent pas encore une suite de régression.
