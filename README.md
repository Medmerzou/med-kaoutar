# 🧩 Med & Kaoutar — puzzles à deux en temps réel

Deux joueurs se retrouvent dans une salle privée et assemblent un puzzle ensemble (mode **Coopératif**) ou l'un contre l'autre (mode **Course**), avec leurs propres photos. On communique uniquement par émojis et messages prédéfinis. Le site est pensé d'abord pour le **smartphone** (tactile, pincer pour zoomer), mais il marche aussi sur tablette et ordinateur.

## Fonctionnalités

| | |
|---|---|
| **Salles** | Code aléatoire de 6 caractères (≈ 887 millions de combinaisons), lien d'invitation (partage natif ou copie), 2 joueurs maximum, indicateur « en attente / connecté ». |
| **Sans compte** | Pseudo + avatar émoji + couleur, enregistrés sur l'appareil. Un identifiant secret local permet de **revenir dans la partie** avec le même lien après une déconnexion. |
| **Coopératif** | Plateau commun synchronisé en direct. Une pièce tenue est **verrouillée** pour l'autre et entourée de la couleur de celui qui la tient. |
| **Course** | Même puzzle de départ, plateau séparé, barre de progression de l'adversaire, le premier qui termine gagne. |
| **Réglages** | 16 / 36 / 64 / 100 pièces, rotation (toucher une pièce = +90°), aperçu de l'image modèle. |
| **Jeu** | Vraies formes de pièces, aimantation sur le plateau et entre pièces voisines (elles forment un groupe qui se déplace d'un bloc), chrono, compteur de coups, confettis, « Rejouer ». |
| **Images** | Téléversement JPG/PNG/WEBP (10 Mo max), recadrage carré, compression WEBP 1200×1200 sur l'appareil, URL privée liée à la salle, suppression automatique après 24 h ou avec le bouton « Supprimer mon image », « Mes images » sur l'appareil (IndexedDB), galerie par défaut. |
| **Messages** | 10 émojis + 7 messages prédéfinis, bulles animées près de l'avatar, historique repliable, 1 message par seconde maximum (vérifié par le serveur), bouton pour couper les réactions de l'autre. |
| **Confort** | Mode clair/sombre, sons discrets générés (sans fichier audio) avec bouton muet, interface en français, pages Conditions et Confidentialité. |

## Architecture

```
├── shared/protocol.ts      Types, constantes et listes de messages communs au client et au serveur
├── server/                 Node.js + Express + Socket.io (TypeScript, exécuté avec tsx)
│   ├── src/index.ts        Sockets temps réel, envoi d'images, galerie, nettoyage automatique
│   ├── src/rooms.ts        Salles, joueurs, création et mélange des parties
│   └── gallery/            ← LES IMAGES DE LA GALERIE (un sous-dossier = une catégorie)
└── client/                 React 19 + TypeScript + Vite + Tailwind CSS 4
    └── src/
        ├── lib/engine.ts   Moteur du puzzle (découpe, glisser-déposer, aimantation, zoom)
        ├── components/     Salle d'attente, jeu, recadrage, messages, victoire…
        └── pages/          Accueil, salle, pages légales
```

**Choix techniques :** le serveur Socket.io fait autorité (verrous, positions, progression, victoire). Les images sont stockées **sur ce même serveur** (dossier `server/uploads/`) plutôt que sur Supabase ou Firebase : on n'a besoin d'aucun compte externe et les règles (validation, URL privée, expiration à 24 h) restent simples à contrôler. Les salles vivent en mémoire : un redémarrage du serveur les efface, ce qui convient à des parties éphémères.

## Ajouter tes photos

- **Dans la galerie (pour toutes les parties)** : dépose tes images dans `server/gallery/<catégorie>/`, par exemple `server/gallery/souvenirs/plage-2024.jpg`. Les formats acceptés sont `.jpg`, `.png`, `.webp` et `.svg`. Le nom du fichier sert de titre (`-` et `_` deviennent des espaces). Les images sont découpées en carré centré : de préférence, utilise des photos carrées d'au moins 1200 px. Aucun redémarrage n'est nécessaire. Les six images fournies (paysages, art, animaux) sont de simples illustrations d'exemple que tu peux supprimer.
- **Pendant une partie** : dans la salle d'attente, choisis *📸 Ma photo*, recadre-la, puis valide. Elle est aussi gardée dans *💾 Mes images* sur ton téléphone pour la réutiliser plus tard.

## Installation locale

Prérequis : **Node.js 20 ou plus récent**.

```bash
npm install
npm run dev
```

- Client : http://localhost:5173 (le serveur tourne sur le port 3001 ; Vite lui transmet `/api`, `/gallery` et `/socket.io`).
- **Sur ton téléphone** (même Wi-Fi) : ouvre l'adresse « Network » affichée par Vite, par exemple `http://192.168.x.x:5173`.
- Pour tester à deux sur un seul ordinateur, ouvre `http://localhost:5173` et `http://127.0.0.1:5173` : ce sont deux origines différentes, donc deux profils différents.

Vérification des types : `npm run typecheck`.

## Variables d'environnement

| Variable | Où | Rôle |
|---|---|---|
| `PORT` | serveur | Port d'écoute (par défaut 3001 ; fourni automatiquement par Render). |
| `CLIENT_ORIGIN` | serveur | Origines autorisées (CORS), séparées par des virgules, si le client est hébergé ailleurs. Exemple : `https://med-kaoutar.vercel.app`. Sans valeur, toutes les origines sont acceptées. |
| `VITE_SERVER_URL` | client (au build) | URL du serveur si le client est hébergé séparément. Exemple : `https://med-kaoutar.onrender.com`. Laisser vide si le serveur sert aussi le client. |

Des modèles sont fournis dans `server/.env.example` et `client/.env.example`.

## Déploiement

### Option A : un seul service sur Render (le plus simple)

Le serveur sert automatiquement le client compilé (`client/dist`) s'il existe.

1. Pousse le projet sur GitHub, puis crée un **Web Service** sur [Render](https://render.com) (le fichier `render.yaml` fourni le configure).
2. Commande de build : `npm install && npm run build`
3. Commande de démarrage : `npm start`
4. Pas de variable obligatoire. Ouvre l'URL Render : c'est fini.

> Le disque de Render est éphémère : les images envoyées disparaissent au redémarrage (elles expirent de toute façon après 24 h). Les images de `server/gallery/` font partie du dépôt et restent. L'offre gratuite met le service en veille après 15 min d'inactivité : le premier chargement prend alors quelques secondes.

### Option B : Vercel (client) + Render (serveur)

1. **Render** : même service que ci-dessus (build `npm install`, start `npm start`), avec `CLIENT_ORIGIN=https://<ton-site>.vercel.app`.
2. **Vercel** : importe le dépôt avec comme *Root Directory* `client`, le preset Vite et la variable `VITE_SERVER_URL=https://<ton-service>.onrender.com`. Le fichier `client/vercel.json` fourni fait fonctionner les liens `/salle/CODE` :
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```

## Sécurité et confidentialité

- Le serveur vérifie le type des images par leurs **octets de signature** (pas seulement l'extension), refuse au-delà de 10 Mo et n'accepte l'envoi que de la part du créateur de la salle.
- Chaque image a une URL aléatoire de 48 caractères, valable uniquement avec le code de sa salle, et elle est supprimée après 24 h, au remplacement de l'image ou au redémarrage du serveur.
- Les joueurs ne voient que l'identifiant **public** de l'autre ; l'identifiant secret qui permet de se reconnecter ne quitte jamais l'appareil, sauf vers le serveur.
- Les messages sont envoyés sous forme d'index dans une liste fixe : aucun texte libre ne transite. Le pseudo est limité à 16 caractères et nettoyé.
- Toutes les positions et rotations reçues sont validées et bornées par le serveur.
