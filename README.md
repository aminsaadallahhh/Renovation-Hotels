# Rénovation hôtel — version web (Next.js + Neon)

Nouvelle version de l'application « Rénovation hôtel » : mêmes fonctions que l'application de bureau
(`../renovation hotel`), réécrite en **Next.js 15 / React 19 / TypeScript**, base **Postgres (Neon)**.

## Démarrer en local (sans Neon)

Il faut **Node.js 22 ou plus récent**.

```powershell
npm install
npm run dev
```

Ouvrez http://localhost:3000. Sans `DATABASE_URL`, l'application utilise une base Postgres embarquée (PGlite)
dans `.data/` : l'écran « Bienvenue » crée l'hôtel et le compte administrateur.

## Brancher Neon

1. https://console.neon.tech → nouveau projet → **Connection string** (« Pooled connection »).
2. Copiez `.env.example` en `.env.local` et collez la chaîne dans `DATABASE_URL`.
3. Créez les tables :

```powershell
npm run db:migrate
```

4. `npm run dev` : l'application travaille maintenant sur Neon.

## Reprendre les données de l'application de bureau

Arrêtez l'application de bureau (fermez la fenêtre noire), puis, avec `DATABASE_URL` réglé sur une base **vide** :

```powershell
npm run migrate:sqlite -- "..\renovation hotel\data\renovation.db"
```

Tout est copié : hôtels, étages, chambres, relevés, défauts, photos (dossier `uploads`), plans, phases, comptes
**avec leurs mots de passe**, journal d'activité, réglages Google Sheet. Chacun se reconnecte comme avant.

## Photos

Les photos sont enregistrées **dans la base Neon** (table `file_blobs`, jamais effacées), à côté de leur fiche :
tout est au même endroit, sauvegardé avec la base, et fonctionne aussi en ligne. Chaque photo est réduite à 1600 px
(~250 Ko) : l'offre gratuite de Neon (0,5 Go) contient environ 2 000 photos. Option : `STORAGE_DRIVER=local`
(dossier `.data/uploads`, seulement sur un PC ou un serveur avec disque permanent).

## Mise en ligne (Vercel)

1. Poussez le dossier sur un dépôt GitHub **privé**, importez-le dans Vercel.
2. Variables : `DATABASE_URL`, `SECURE_COOKIES=1`, `CRON_SECRET`, `APP_URL`.
3. La synchronisation Google Sheet automatique tourne une fois par jour à 3 h (`vercel.json`), la limite de l'offre
   gratuite Hobby ; le bouton « Synchroniser maintenant » (Paramètres) synchronise à tout moment. Avec l'offre Pro,
   mettez `"* * * * *"` dans `vercel.json` pour une synchro chaque minute.
   Ailleurs (Railway, VPS…), appelez cette adresse chaque minute avec l'en-tête `Authorization: Bearer <CRON_SECRET>`.
4. Sauvegardes : Neon garde l'historique (restauration à un instant donné). Paramètres → Google Sheet → « Exporter tout »
   télécharge aussi toutes les données en JSON.

## Architecture

```
src/
  app/                 Pages (App Router). (auth) = connexion ; (app) = application avec menu.
    api/               Fichiers (photos), export, modèle d'import, cron Google Sheet.
  domain/              Règles métier pures (serveur + navigateur) : libellés, fiche de relevé, droits, hébergement, catalogue.
  server/              Côté serveur uniquement : base (Drizzle), session, contexte hôtel, journal, stockage, import Excel,
                       synchronisation Google Sheet, fichier d'hébergement.
  features/<module>/   Un dossier par fonction : actions serveur (« use server ») + composants d'écran.
  components/ui/       Boutons, champs, dialogues, pastilles.
  lib/                 Textes (i18n/fr.ts), utilitaires, hook useAction.
drizzle/               Migrations SQL (0001_triggers.sql : journal et inspections non modifiables, défauts/photos jamais effacés,
                       lignes de Sheet « à renvoyer »).
scripts/               db:migrate, reprise SQLite.
google-sheet/Code.gs   Script à installer dans la Google Sheet (inchangé).
```

- **Lecture** : composants serveur qui interrogent la base directement. **Écriture** : Server Actions (`features/*/actions.ts`),
  chacune vérifie les droits (`domain/permissions.ts`, mêmes règles que `permissions.js`) et écrit dans le journal.
- **Hôtel en cours** : `server/context.ts` (sélecteur d'hôtel, zones des managers, hôtel archivé en lecture seule).
- **Mots de passe** : scrypt, même format que l'application de bureau. Blocage après 8 essais ratés (partagé entre serveurs).

Commandes utiles : `npm run typecheck`, `npm run lint`, `npm run build`, `npm run db:generate` (après un changement de
`src/server/db/schema.ts`), `npm run db:studio` (explorer la base).

## Pas encore repris de l'application de bureau

- **Détection automatique des chambres dans un plan PDF** (bouton « Importer un plan PDF ») : en attendant, utilisez l'outil
  `outils/detection-plans.html` puis importez son fichier `.json` dans Paramètres → Plans d'étage (numérotation, fusion,
  suppression et image de fond fonctionnent).
- Clôture d'une phase en un clic (l'écran de bureau ne l'utilisait plus : « Terminée » chambre par chambre ou par sélection fonctionne).
- Écran « Partager sur le même Wi-Fi » (inutile en ligne).
