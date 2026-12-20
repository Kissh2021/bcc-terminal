# BCC Terminal — architecture

Base 0.3.3 avec les changements de la phase 0, en attente de publication.

`src/main.js` initialise l'interface et le routeur. `src/core/` gère les sessions, le terminal et le système de fichiers virtuel ; `src/commands/` expose les commandes ; `src/ui/` contient les vues ; `src/styles/` les styles et palettes. `src-tauri/` héberge le backend Rust et le packaging natif.

## Logos

`public/logo.png` est l'emblème détaillé. `src/boot/bootSequence.js` le charge pour l'écran titre et le splash. `public/logo.svg` référence le même fichier pour compatibilité.

`public/logo-small.png` est la variante simplifiée pour les petites tailles. `src/ui/Header.js` l'affiche dans l'en-tête ; `index.html` la déclare comme favicon. Elle sert de source à `npx tauri icon public/logo-small.png` pour régénérer `src-tauri/icons/`, y compris le fichier ICO multirésolution utilisé par Windows.

Les tailles et effets sont définis dans `src/styles/boot.css` et `src/styles/header.css`. `src-tauri/icons/` contient les déclinaisons générées pour les plateformes natives ; la configuration de packaging sélectionne les fichiers Windows PNG et ICO.

La séquence BIOS affiche le logo BCC ASCII historique défini dans `src/boot/bootFrames.js`, animé caractère par caractère par `src/boot/bootSequence.js`. Une touche permet de passer cette animation.

## Phase 0 — responsabilités et limites

### Cycle de vie

Le routeur appelle chaque montage avec un conteneur propre et un objet de paramètres contenant un `AbortSignal`. Une navigation acceptée annule la vue précédente. Tout effet global lancé par une vue doit écouter ce signal et vérifier son état après une attente. L’historique est validé après le montage. Un échec propose le retour à l’accueil. Les vues permanentes remplacent le propriétaire du clavier. La barre terminal et le lecteur de documents le suspendent temporairement.

### Notes

- `src/ui/NotesView.js` orchestre les pages, les raccourcis et les actions de la barre d’outils.
- `src/features/notes/model.js` valide les données avant import et convertit les anciens blocs. Les identifiants sont uniques par page et les liens doivent désigner deux notes présentes.
- `repository.js` vérifie les écritures. La saisie se sauvegarde après 300 ms de pause. Une sortie de vue déclenche la dernière écriture. Si elle échoue, le classeur reste disponible en mémoire pendant la session.
- `files.js` gère les dialogues et les sauvegardes. `Note.js`, `images.js`, `canvas.js` et `connections.js` isolent les interactions graphiques.

### Accès aux données

Les vues et les commandes utilisent `src/services/`. Les fonctions de transport GitHub se trouvent dans `src/adapters/`. Pour une future API, conserver les contrats de lecture, modification, suppression et gestion de session, puis remplacer les adaptateurs et rejouer les tests.

Les documents de `_index.json` sont chargés à la demande. Les commandes et les archives partagent le VFS et `src/ui/loadDocument.js`. Une synchronisation validée remplace les seules entrées distantes. Une erreur laisse la dernière liste en mémoire. Le cache ne garantit pas la disponibilité du contenu hors ligne.

Pour une mutation, le client lit la branche par défaut, fixe son commit de départ et lit l’index à cette révision. Il prépare un arbre Git unique avec le contenu, le retrait éventuel de l’ancien chemin et le nouvel index. Un commit enfant est publié par avance rapide sans forçage. Un changement concurrent de la branche empêche la publication. Le même mécanisme sert aux comptes dans `_users.json`. Une coupure après envoi de la dernière requête laisse le résultat incertain. Recharger la liste avant de renouveler une opération.

Le transport borne chaque requête GitHub JS à 10 secondes. Le client Rust borne la lecture des comptes à 8 secondes. L’écran titre démarre en parallèle. Une panne de restauration laisse l’utilisateur en mode public et conserve l’identifiant pour une tentative ultérieure. Seule une absence vérifiée ou une déconnexion explicite efface la session.

### Limites avant migration serveur

Le client actuel vérifie encore les droits localement. Un identifiant restauré ne constitue pas une preuve d’identité pour un futur serveur. Le jeton de lecture intégré au client, le stockage historique des mots de passe dans le dépôt et les contrôles côté client devront être remplacés avant les transmissions confidentielles. Les notes restent communes au profil local de l’application.

## Fenêtre Notes

`src/ui/NotesWindow.js` monte une seule fenêtre dans `#app`, indépendante du conteneur du routeur. Le bouton permanent, F2 et l’événement `bcc:show-notes` du menu utilisent la même instance. La réduction termine l’écriture différée et masque le contenu. La fermeture annule son signal, détache les écouteurs et libère la vue. Les touches de la fenêtre sont traitées localement pour préserver la navigation et le clavier du lecteur sous-jacent. Seule la géométrie normale est enregistrée dans `bcc_notes-window`.
