# BCC Terminal — documentation

Base 0.3.3 avec les changements de la phase 0, en attente de publication.

Application desktop Tauri 2 avec interface Vite et JavaScript. Les commandes du terminal et de développement figurent dans `README.md`. Les conventions sont décrites dans `ARCHITECTURE.md`.

## Notes sur le style

- Fond presque noir `#080808`, surfaces `#0d0d0d`, traits verts discrets.
- Texte phosphore `#33ff33`, texte lumineux `#66ff66`, accent `#00ff88`.
- Police Share Tech Mono, capitales espacées, messages BIOS et séparateurs fins.
- Effets CRT : scanlines, halo diffus, scintillement et transitions au noir.
- Composition sobre, beaucoup d'espace vide et hiérarchie de luminosité.

## Identité visuelle

`public/logo.png` est l'emblème officiel adapté au terminal : vert phosphore sur fond transparent, sablier, horloge, engrenages, lauriers, étoile, globe et devise « ORDO TEMPORIS ». Il est utilisé sur l'écran titre, le splash accessible depuis le menu. Le logo reste vert dans les palettes alternatives ; le halo suit la palette.

`public/logo.svg` est une enveloppe de compatibilité qui référence ce même PNG, sans ancien dessin.

`public/logo-small.png` est la variante pour les petites tailles : un sablier plein dans un cercle épais, sans inscriptions ni ornements, en vert phosphore sur fond transparent. Elle est utilisée dans l'en-tête (32 px), comme favicon et pour toutes les icônes natives. Régénérer ces dernières avec `npx tauri icon public/logo-small.png`. Une recompilation de l'application est nécessaire pour voir la nouvelle icône dans Windows.

### Génération

Outil intégré imagegen, à partir de l'emblème fourni. Prompt : adapter le sceau circulaire BCC en édition CRT monochrome vert `#33ff33`, préserver ses symboles et les textes « BUREAU DE CONTROLE DES CHRONOLOGIES », « ORDO TEMPORIS », « BCC », utiliser des contours lumineux sur fond transparent, simplifier les détails pour un affichage à 200 px, halo modéré et texture CRT subtile.

Prompt de la variante miniature (outil intégré imagegen) : simplifier radicalement l'emblème de référence en un sablier plein au centre d'un cercle épais, monochrome vert phosphore `#33ff33`, fond transparent, lisible à 16 et 32 px, sans texte, engrenages, lauriers, étoiles, grain, scanlines ou halo ; composition carrée centrée avec marge de sécurité.

La séquence BIOS affiche le logo BCC ASCII historique défini dans `src/boot/bootFrames.js`, animé caractère par caractère par `src/boot/bootSequence.js`. Une touche permet de passer cette animation.

## Sauvegarder et restaurer ses notes

**SAUVEGARDER TOUT** produit un fichier `.bccnotes` version 3 avec les pages, la page active, les positions, les textes, les images, les liens et leurs points de passage. **EXPORTER** dans la barre de sélection conserve le format version 2 pour les seules notes sélectionnées. Un client ancien ne sait pas lire la sauvegarde complète version 3.

**IMPORTER** ajoute les pages d’une sauvegarde complète au classeur actuel et ouvre la page qui était active. Une unique page vide est remplacée. Importer deux fois le même classeur ajoute deux copies. Les fichiers de notes v1 et v2 rejoignent la page active. Les identifiants déjà présents sur cette page sont ignorés. Une structure invalide est refusée avant modification.

Les notes et images occupent le stockage local du profil. En cas d’alerte **NON ENREGISTRÉ**, conserver l’application ouverte, sauvegarder tout dans un fichier indépendant puis vérifier ce fichier. Libérer de la place et cliquer sur l’alerte pour réessayer. Les changements en mémoire ne survivent pas à un arrêt forcé. Si la lecture d’un classeur est impossible, conserver les données locales pour récupération avant toute réinitialisation.

## Documents et comptes

L’accès administrateur est à saisir à chaque session. Le client retire l’ancienne clé locale au démarrage et oublie le jeton en mémoire à la déconnexion. Le jeton doit permettre la lecture et l’écriture des contenus du dépôt documentaire. Les protections de sa branche par défaut restent applicables.

En cas d’indisponibilité du réseau, la liste des archives peut être ancienne. En cas de conflit, conserver une copie du texte saisi puis rouvrir les archives et comparer avec la version publiée. Renommer vers un chemin déjà occupé est refusé. La lecture par l’API Contents est limitée aux contenus encodés en base64, avec une limite de 1 Mio appliquée aux nouvelles écritures par fichier.

## Fenêtre Notes

Après le démarrage, utiliser **F2** ou le bouton **NOTES** en bas à droite depuis n’importe quelle vue, y compris le lecteur d’archives. Le menu principal conserve son raccourci **2**.

- Déplacer la fenêtre par la barre de titre et ajuster sa taille par le coin inférieur droit. Le terminal mémorise ces dimensions et la position sur ce poste.
- Double-cliquer sur la barre de titre ou utiliser **□** pour agrandir les notes. Répéter pour restaurer la taille précédente.
- Utiliser **─** ou **F2** pour réduire la fenêtre en conservant la page, la sélection et la saisie. Le carré du bouton NOTES reste allumé. Cliquer sur ce bouton pour la retrouver.
- **Échap** quitte d’abord la saisie ou le mode actif, puis réduit les notes. **×** enregistre les changements et ferme la fenêtre. Si le stockage est saturé, rouvrir les notes et exporter le classeur avant de quitter BCC.
