# bcc-terminal

Terminal rétro interactif avec effets CRT, système de fichiers virtuel et gestion de sessions.

Le style et l'emblème CRT sont documentés dans [DOCUMENTATION.md](DOCUMENTATION.md), la structure dans [ARCHITECTURE.md](ARCHITECTURE.md), et les versions dans [CHANGELOG.md](CHANGELOG.md).

## Commandes disponibles

| Commande   | Usage                          | Description                                      |
|------------|--------------------------------|--------------------------------------------------|
| `help`     | `help [commande]`              | Lister les commandes ou détailler une commande   |
| `login`    | `login [utilisateur]`          | Se connecter (liste les comptes enregistrés)     |
| `logout`   | `logout`                       | Fermer la session courante                       |
| `accounts` | `accounts [remove <nom>]`      | Lister / supprimer les comptes enregistrés       |
| `whoami`   | `whoami`                       | Afficher l'utilisateur et le groupe courant      |
| `ls`       | `ls [chemin]`                  | Lister le contenu d'un répertoire                |
| `cd`       | `cd <chemin>`                  | Changer de répertoire courant                    |
| `cat`      | `cat <fichier>`                | Afficher le contenu d'un fichier                 |
| `clear`    | `clear`                        | Effacer l'écran terminal                         |
| `palette`  | `palette [list \| set <nom>]`  | Changer la palette de couleurs                   |
| `crt`      | `crt [on \| off]`              | Activer/désactiver les effets écran cathodique   |

### accounts — détail

```
accounts               → liste les comptes enregistrés, puis demande un numéro à supprimer
accounts remove <nom>  → supprime directement le compte <nom> de la liste
```

## Utilitaires partagés

- `src/utils/promptInput.js` — attend une saisie clavier dans le terminal (phase capture, bloque le dispatcher)
- `src/utils/typewriter.js` — effets d'écriture et délais
- `src/utils/storage.js`    — abstraction localStorage

## Développement et tests

Utiliser Node.js 22 ou 24. Depuis la racine du dépôt, installer les dépendances et lancer les vérifications.

```sh
npm ci
npx playwright install chromium
npm run check
```

- `npm test` lance les tests Vitest.
- `npm run build` construit l’interface dans `dist/`.
- `npm run test:e2e` lance Vite sur le port 5173 et exécute les parcours Chromium. Fermer tout serveur utilisant ce port. La variable facultative `CHROMIUM_PATH` permet d’utiliser un Chromium installé localement.
- `npm run dev` permet de travailler sur l’interface. L’authentification, les dialogues système et la mise à jour native nécessitent Tauri.
- `npm run tauri:dev` nécessite les [prérequis Tauri 2](https://v2.tauri.app/start/prerequisites/) et la variable de compilation Rust `GITHUB_READONLY_TOKEN`. La lecture des documents utilise `VITE_GITHUB_READONLY_TOKEN`. Limiter ces accès à la lecture des contenus du dépôt documentaire. Ces valeurs sont distribuées avec le client.
- Après la compilation web, `cargo test --locked --manifest-path src-tauri/Cargo.toml` vérifie le code Rust. Pour les tests hors ligne, utiliser une valeur fictive pour `GITHUB_READONLY_TOKEN`, comme dans [la CI](.github/workflows/check.yml).

Les tests automatisés utilisent des données fictives. Ils ne nécessitent aucune écriture sur le dépôt de jeu.

## Phase 0

Voir le [diagnostic initial](docs/fiabilisation.md), les [choix techniques](ARCHITECTURE.md) et les [consignes de sauvegarde et de reprise](DOCUMENTATION.md). Cette étape conserve les notes locales et le dépôt documentaire existant. Le futur serveur est une étape distincte.
