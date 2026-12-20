### 1. Plan Mode Default
- Enter plan mode for ANY non-trivial task (3+ steps or architectural decisions)
- If something goes sideways, STOP and re-plan immediately — don't keep pushing
- Use plan mode for verification steps, not just building
- Write detailed specs upfront to reduce ambiguity

### 2. Subagent Strategy
- Use subagents liberally to keep main context window clean
- Offload research, exploration, and parallel analysis to subagents
- For complex problems, throw more compute at it via subagents
- One task per subagent for focused execution

### 3. Self-Improvement Loop
- After ANY correction from the user: update `tasks/lessons.md` with the pattern
- Write rules for yourself that prevent the same mistake
- Ruthlessly iterate on these lessons until mistake rate drops
- Review lessons at session start for relevant project

### 4. Verification Before Done
- Never mark a task complete without proving it works
- Diff behavior between main and your changes when relevant
- Ask yourself: "Would a staff engineer approve this?"
- Run tests, check logs, demonstrate correctness

### 5. Demand Elegance (Balanced)
- For non-trivial changes: pause and ask "is there a more elegant way?"
- If a fix feels hacky: "Knowing everything I know now, implement the elegant solution"
- Skip this for simple, obvious fixes — don't over-engineer
- Challenge your own work before presenting it

### 6. Autonomous Bug Fixing
- When given a bug report: just fix it. Don't ask for hand-holding
- Point at logs, errors, failing tests — then resolve them
- Zero context switching required from the user
- Go fix failing CI tests without being told how

### 7. CLAUDE.md — Mise à jour systématique
- **Après chaque session de travail : mettre à jour CLAUDE.md.**
- Toute nouvelle convention, pattern architectural, règle UI ou leçon apprise doit être documentée ici.
- Ne jamais terminer une session sans vérifier si CLAUDE.md est à jour.

## Task Management

1. **Plan First**: Write plan to `tasks/todo.md` with checkable items
2. **Verify Plan**: Check in before starting implementation
3. **Track Progress**: Mark items complete as you go
4. **Explain Changes**: High-level summary at each step
5. **Document Results**: Add review section to `tasks/todo.md`
6. **Capture Lessons**: Update `tasks/lessons.md` after corrections

## Core Principles

- **Simplicity First**: Make every change as simple as possible. Impact minimal code.
- **No Laziness**: Find root causes. No temporary fixes. Senior developer standards.

## Architecture — Points clés

### Saisie interactive dans le terminal
Toute commande qui doit attendre une saisie utilisateur (ex : login, accounts) doit utiliser
`src/utils/promptInput.js` au lieu d'attacher directement un listener sur `#terminal-input`.
Cette fonction utilise la phase capture + `stopImmediatePropagation` pour intercepter l'Entrée
avant le handler du terminal, évitant ainsi le double-dispatch ("commande inconnue").

### Navigation et focus

Voir `ARCHITECTURE.md`. Une vue dispose de son propre conteneur et de son signal d’annulation. Le terminal et le lecteur sont les deux propriétaires temporaires du clavier. Le montage d’une page remplace le propriétaire précédent. La navigation émet `bcc:route-changed` après validation.

### Header — boutons de navigation contextuels
- **← ACCUEIL** : `router.replace('main-menu')` — visible sur toutes les vues sauf main-menu.
- **↩ RETOUR** : `router.pop()` — visible sur toutes les vues sauf main-menu.
- Le Header se re-rend sur `bcc:session-changed` ET `bcc:route-changed`.

### Notes — canvas infini (NotesView)
- **Modèle de données** : `notes-data` → `{ activePageId, pages: [{ id, name, notes, connections, panX, panY }] }`
  - Chaque note a un tableau `blocks: [{type:'text', value:''}, {type:'image', dataUrl, width, height}, ...]`
  - Migration automatique : `content` string → `blocks: [{type:'text', value: content}]`
  - Migration automatique depuis l'ancien format `notes` (tableau plat) → PAGE 1.
- **Canvas world** : un élément `.canvas-world` (`pointer-events: none`) est enfant de `.notes-canvas`.
  Les notes ont `pointer-events: auto` (restauré explicitement). Cela permet :
  - clics fond vide → passent au canvas (rubber-band / panning)
  - clics notes → reçus par les notes
- **Panning** : clic droit (button 2) OU clic molette (button 1) + drag sur `.notes-canvas`.
  Implémenté avec **Pointer Events** (`pointerdown` / `pointermove` / `pointerup`) + `canvas.setPointerCapture(e.pointerId)`
  pour neutraliser les gestures navigateur (Vivaldi, Opera) et bloquer l'auto-scroll molette.
  Ne pas revenir à `mousedown` / document events.
  Position sauvegardée par page au `pointerup`.
- **Nouvelle note** : position calculée en world-coords = `(-panX + marge, -panY + marge)` pour apparaître
  dans le coin haut-gauche visible, peu importe le pan courant.
- **Repère origine** : div `.canvas-center-marker` créé dynamiquement dans `renderPage()` comme
  PREMIER enfant de `.canvas-world` (donc derrière les notes en DOM order, pas de z-index).
  Positionné à `left:0; top:0; transform:translate(-50%,-50%)` → centré sur le world origin (0,0).
  Bouge avec le pan. Reset = `panX = canvas.offsetWidth/2, panY = canvas.offsetHeight/2`
  pour centrer l'origine dans le viewport.
- **Fond défilant** : grille répétée sur `.notes-canvas` (pas sur `#notes-view`).
  `applyPan()` met à jour `canvas.style.backgroundPosition` en même temps que le transform du world.
  La vignette radiale reste sur `#notes-view` (fixe, non scrollable).
- **Arrêt pan molette** : le handler `onUp` vérifie `e.button !== startButton` (bouton capturé au départ),
  pas `e.button !== 2` en dur, pour arrêter correctement sur button 1 ou 2.
- **Déselection** : `pointerdown` sur fond canvas (button 0, e.target === canvas) → `clearSelection()` immédiat.
- **Multi-drag** : `makeDraggable` accepte un callback `getSelection(noteId)` défini dans `mountNotesView`.
  Si la note draguée est dans `selectedIds` → toutes les notes sélectionnées bougent ensemble (delta depuis positions initiales).
  Sinon → drag de la note seule. `createNoteEl` et `addNote` passent le callback.
- **Reset vue** : bouton `⌖ VUE` dans la toolbar → recentre l’origine.
- **Rubber-band** : coordonnées converties en world-space en soustrayant le pan
  (`e.clientX - canvasRect.left - page.panX`).
- **Drag des notes** : formule `noteData.x = e.clientX - startX` — intègre naturellement le pan
  car `startX` capture l'offset viewport au départ du drag.
- **Pages** : onglets dans la toolbar, add/delete, chaque page a son pan indépendant.

### Notes — images dans les post-its (block-based)
- **Modèle bloc** : chaque note contient un tableau `blocks[]` au lieu d'un simple `content` string.
  - Bloc texte : `{ type: 'text', value: '' }` → rendu comme `<textarea>` auto-resize.
  - Bloc image : `{ type: 'image', dataUrl: 'data:...', width, height }` → rendu comme `<img>` avec resize handle.
- **Insertion** : bouton `IMG` dans le header de la note OU coller une image depuis le presse-papier (`paste` event).
  L'image est insérée après le bloc texte focus, un nouveau bloc texte vide est ajouté après.
- **Resize image** : handle bas-droite avec drag, maintient le ratio d'aspect. Min 50px.
- **Déplacement** : boutons ↑/↓ (hover) pour réordonner les blocs dans `blocks[]`.
- **Suppression** : bouton ✕ (hover). Les blocs texte adjacents sont fusionnés (`mergeAdjacentTextBlocks`).
- **Single-text mode** : quand un seul bloc texte sans image → le textarea reprend `flex: 1` (comportement original).
- **Helpers** : `readImageFile(file)` → Promise<{dataUrl, width, height}>, `normalizeNotes(notes)`, `mergeAdjacentTextBlocks(blocks)`.
- **Stockage** : images en base64 dans localStorage. Attention à la limite ~5-10MB.

### Notes et documents

Le modèle, le stockage, l’import et le rendu des notes sont répartis dans `src/features/notes/`. Les fichiers complets utilisent la version 3 et les sélections la version 2. Un pan nul explicite est conservé. Voir `DOCUMENTATION.md` pour la récupération des données.

Les mutations des documents et des comptes utilisent les services et adaptateurs décrits dans `ARCHITECTURE.md`. Le renommage et la mise à jour de l’index sont publiés ensemble. Le jeton administrateur reste en mémoire. Les paramètres du routeur transportent le document à modifier.

### Menu principal — items conditionnels
- `ALL_ITEMS` contient un champ `minGroup` optionnel.
- `getVisibleItems()` filtre avec `session.hasGroup(minGroup)` avant de rendre.
- Les touches numériques sont remappées dynamiquement (`key: String(i+1)`) après filtrage.
- L'item `doc-import` (IMPORTER) est réservé aux `directeur` et `admin`.

### GithubLoader — chargement de fichier distant
- `showGithubLoader(message)` : affiche l'overlay avec barre de progression animée + ticks sonores.
- La barre monte à ~85% en ~1.2s (fausse progression), puis saute à 100% au `hideGithubLoader()`.
- Son : `soundManager.playLoadTick()` en boucle (setInterval 120ms), `soundManager.playLoadDone()` à la fin.
- **Temps minimum — liste documents** : `Promise.allSettled([documents.sync(), delay(700)])` → 700ms.
- **Temps minimum — ouverture fichier** : `Promise.allSettled([loadDocument(...), delay(400)])` → 400ms.
- Le loader n'est PAS affiché au démarrage de l'app (`documents.sync` est silencieux).
- `ls` et `cat` (console) affichent aussi le loader lors d'un accès GitHub.

### Boot sequence — masquage UI
- `#app.boot-active #terminal-bar { display: none }` et `#app.boot-active #header { display: none }`.
- La classe `boot-active` est ajoutée au début de `runBootSequence` et retirée à la fin (après `finalPause`).
- **Logo personnalisé** : `tryLoadLogo()` tente `/logo.svg`, `/logo.png`, `/logo.webp` dans `public/`. Si trouvé → affiché avec `mix-blend-mode: screen` + glow thème. Sinon → diamant `◈` par défaut.
- Format recommandé : SVG (prioritaire) ou PNG 512×512px fond transparent.

### Authentification — architecture Tauri (desktop)
- **App desktop Tauri 2.x** — plus de serveur Express ni de version web.
- **Utilisateurs** stockés dans `_users.json` à la racine du repo privé `kissh2021/bcc-docs` (même repo que les documents).
- **Commandes Rust** dans `src-tauri/src/main.rs` :
  - `login(username, password)` — fetch `_users.json` avec le token readonly embarqué, compare SHA-256, retourne `{ id, username, group }`.
  - `restore_session(user_id)` — vérifie que l'utilisateur existe toujours dans `_users.json`.
  - `hash_password(password)` — retourne le SHA-256 hex (utilisé par AccountsView pour créer/resetter les mots de passe).
- **Token readonly** : embarqué dans le binaire Rust via `env!("GITHUB_READONLY_TOKEN")`. Défini dans `.cargo/config.toml` en local (gitignored), et comme secret GitHub en CI.
- **`session.restore()`** est `async` — appelle `invoke('restore_session')` au démarrage. `main.js` l'attend avec `await`.
- **Stockage client** : `localStorage` clé `bcc_session` → `{ id }` pour les nouvelles sessions.
- **Gestion des comptes** : `src/ui/AccountsView.js` — vue admin (minGroup: 'admin') pour créer/éditer/supprimer des utilisateurs via l'API GitHub admin. Même token admin que pour les documents.
- `src/services/accounts.js` gère les mutations de `_users.json`.
- **Persistance fenêtre** : `tauri-plugin-window-state` sauvegarde automatiquement taille/position/maximisé de la fenêtre entre les sessions. Configuré dans `main.rs` + `capabilities/default.json` (`window-state:default`).
- **Auto-updater** : `tauri-plugin-updater` + `src/utils/updater.js`. Vérifie les MAJ au démarrage via le manifeste `latest.json` des releases GitHub. Déclencher une release : `git tag v1.x.x && git push --tags`.
- **Versioning automatique** : le workflow CI lit le tag Git (`v0.1.2` → `0.1.2`) et met à jour `package.json` + `src-tauri/tauri.conf.json` avant le build. Ne jamais modifier la version manuellement dans ces fichiers.

### Tauri — configuration et build
- `src-tauri/tauri.conf.json` — config fenêtre, bundle NSIS Windows, endpoint updater.
- `src-tauri/capabilities/default.json` — permissions `core:default` + `updater:default`.
- `.cargo/config.toml` — variables d'env Rust locales (gitignored). Y mettre `GITHUB_READONLY_TOKEN`.
- **Dev** : `npm run tauri:dev` — lance Vite + WebView Tauri simultanément.
- **Build** : `npm run tauri:build` — produit `src-tauri/target/release/bundle/nsis/*.exe`.
- **Release CI** : push un tag `v*` → `.github/workflows/release.yml` build et publie sur GitHub Releases.
- **Icônes** : générer avec `npx tauri icon public/logo.png` → popule `src-tauri/icons/`.
- **Clé de signature updater** : générer avec `npm run tauri -- signer generate`, stocker la clé privée dans le secret GitHub `TAURI_SIGNING_PRIVATE_KEY`, et la clé publique dans `tauri.conf.json` → `plugins.updater.pubkey`.

### Variables d'environnement Vite
- Préfixe obligatoire : `VITE_` pour que la variable soit injectée dans le bundle côté client.
- En local : fichier `.env` à la racine (gitignored).
- En production (GitHub Actions) : secret repo → injecté via `env:` dans le step `Build` du workflow.
- Ne jamais committer `.env`. Ne jamais hardcoder de token dans le code.

### Ajouter une commande
1. Créer `src/commands/<nom>.js` avec `{ name, description, usage, secret, handler }`
2. L'importer et l'enregistrer dans `src/commands/index.js`
3. Mettre à jour `README.md` (tableau des commandes)
4. Mettre à jour `CLAUDE.md` si la commande introduit un nouveau pattern

## Git Rules — IMPÉRATIF

- **JAMAIS de commit sans accord explicite du propriétaire du projet.** Avant tout `git commit`, demander confirmation directe. Pas d'implicite, pas de "je suppose que c'est ok".
- **JAMAIS de push.** Le push ne vient QUE du propriétaire. Ne jamais exécuter `git push` sous aucun prétexte, même si demandé dans un contexte ambigu. Si la demande est explicite et directe, confirmer une dernière fois avant d'agir.
