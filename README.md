# TIME

Une horloge sombre et épurée, avec des alarmes pour se réveiller en douceur.

L’interface reprend le style d’une horloge murale LED : grands chiffres blancs à sept segments, boîtier noir, secondes et date sur le côté. Les alarmes et le lecteur Nocturne partagent le même espace de travail sur ordinateur et s’empilent sur mobile. **Animations actives** permet de supprimer les transitions sans couper la musique ni arrêter l’horloge. Le réglage système de réduction des animations est respecté automatiquement ; le mode nuit atténue les chiffres.

## Démarrer avec Docker

```sh
docker compose up -d --build
```

Ouvrez **http://localhost:5173** dans n’importe quel navigateur de ce PC. L’API et la page sont servies par le même conteneur. Le port est limité à ce PC.

Les alarmes et les réglages sont enregistrés dans SQLite, sur le volume nommé `time_time-data` monté dans `/data`. Fermer un navigateur, changer de navigateur, redémarrer ou recréer le conteneur ne les efface pas. La politique `restart: always` relance TIME quand Docker démarre, conformément à la [documentation Docker](https://docs.docker.com/engine/containers/start-containers-automatically/). Docker doit lui-même être configuré pour démarrer automatiquement sur la machine.

```sh
docker compose ps              # état et santé
docker compose logs --tail=50  # journaux
docker compose restart app    # redémarrer en conservant les données
docker compose up -d --build  # appliquer une mise à jour
docker compose stop           # arrêt manuel (restart always relancera au prochain démarrage de Docker)
```

`docker compose down` conserve le volume. **Ne pas utiliser `docker compose down -v`** : l’option `-v` supprime les alarmes enregistrées.

La première ouverture sur l’ancienne adresse `http://localhost:5173` récupère les alarmes du stockage de ce navigateur et les fusionne dans la base partagée. Répétez l’ouverture dans les anciens navigateurs pour récupérer leurs alarmes. Les identifiants existants ne sont jamais écrasés et un marqueur empêche de réimporter les alarmes supprimées. Les anciennes données locales sont conservées. Les réglages de la nouvelle installation sont communs à tous les navigateurs ; l’autorisation audio reste propre à chaque session de navigateur.

Le fuseau de programmation est `Africa/Sao_Tome`, configuré dans `compose.yaml`. Les chiffres de l’horloge suivent votre appareil. Pour changer de fuseau, modifiez `TZ` puis recréez le conteneur.

## Installer TIME sur la machine

Pour ajouter TIME au menu des applications Linux avec son icône :

```sh
bash scripts/install-desktop.sh
```

Cherchez ensuite **TIME** dans vos applications. Le lanceur vérifie le conteneur puis ouvre une fenêtre dédiée dans Chrome/Chromium. Docker doit être démarré. Le lanceur utilise ce dossier de projet ; conservez-le à son emplacement après installation.

L’installateur ajoute uniquement `time-clock.desktop` et son icône dans les répertoires de l’utilisateur, sans `sudo`. Pour retirer le lanceur : supprimez `~/.local/share/applications/time-clock.desktop` et `~/.local/share/icons/hicolor/512x512/apps/time-clock.png`. Les alarmes dans Docker sont indépendantes.

TIME est aussi une [application web installable](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable). Dans Chrome/Edge, le bouton **Installer TIME** propose l’installation lorsque le navigateur l’autorise ; sinon il indique comment utiliser son menu. L’installation PWA crée sa propre fenêtre. Elle ne remplace pas le serveur Docker.

## Musique et grand écran

**Nocturne** est une composition instrumentale originale, générée localement puis livrée avec l’application. Une boucle stéréo de 64 secondes joue sans téléchargement externe, avec une jonction continue. Le fichier est régénérable par `node scripts/generate-ambience.mjs`.

- Choisissez **30 min, 1 h, 2 h, 4 h ou 8 h**, puis **Écouter**. Le volume par défaut est 25 %.
- **Pause** fige le temps restant ; **Reprendre** conserve ce temps. **Arrêter** termine la session. Arrêtez la session pour modifier sa durée.
- Le volume baisse pendant la dernière minute, puis la lecture s’arrête automatiquement.
- Une alarme réduit la musique à 10 % du volume choisi. Le volume revient après l’arrêt de la sonnerie.
- **Grand écran** agrandit l’horloge et conserve les commandes musicales. **Quitter le grand écran** ou Échap rétablit l’interface.
- La lecture demande le maintien de l’écran éveillé lorsqu’il est disponible. Vous pouvez le désactiver avec la commande existante.

La durée et le volume sont sauvegardés dans SQLite et partagés entre navigateurs. Chaque fenêtre lance sa propre lecture après un clic : aucun démarrage automatique du son à l’ouverture ou après rechargement.

Après un premier chargement complet, le service worker conserve l’interface, les polices et la musique. L’horloge et la musique restent utilisables si le serveur devient indisponible, mais les alarmes et réglages ne peuvent être modifiés sans connexion à Docker. L’API n’est jamais mise en cache. Les requêtes audio partielles sont prises en charge en ligne et hors connexion.

## Développement et vérification

Node.js 24 et npm. Pour développer sans Docker, lancez les deux processus dans des terminaux séparés :

```sh
npm ci
npm run server  # API sur 127.0.0.1:5174, base ./data/time.sqlite
npm run dev     # Vite sur 5173, proxy /api vers le serveur
```

Arrêtez d’abord le conteneur pour libérer le port 5173. La base de développement est indépendante du volume Docker.

```sh
npm test             # programmation, SQLite, concurrence, migrations et redémarrage
npm run build        # vérification TypeScript et build
npm run test:browser # serveur de test isolé + deux profils Chrome indépendants
node scripts/docker-smoke.mjs # vérification du conteneur actif : redémarrage puis recréation
```

Le test Docker utilise une alarme temporaire désactivée, puis la supprime. Il conserve les données existantes. Les tests navigateur utilisent leur propre base temporaire et ne modifient pas le volume Docker.

## Utilisation

- L’heure et le fuseau suivent votre appareil. Formats 12 h et 24 h.
- **Nouvelle alarme** : heure, nom, jours de répétition, sonnerie et volume maximal.
- Trois sonneries synthétisées sur l’appareil : Aube, Cristal et Pluie légère. Le bouton Écouter joue un aperçu de 8 secondes.
- Le réveil progressif monte de 2,5 % du volume choisi à son maximum pendant 60 secondes.
- À la sonnerie : **Je suis réveillé** arrête le son ; **Encore 5 minutes** programme un rappel indépendant sans modifier la répétition de l’alarme.
- Le bouton lune active une horloge discrète ; Échap ou **Quitter le mode nuit** revient à l’interface.
- **Garder l’écran éveillé** demande un verrouillage d’écran si le navigateur le prend en charge.

## Limites du navigateur

La page doit rester ouverte, le son autorisé et l’appareil éveillé. Cette application web ne peut pas réveiller un appareil en veille ou sonner après fermeture du navigateur. Le volume système et le mode silencieux restent à votre charge. Le maintien de l’écran éveillé dépend du navigateur, de l’état de la batterie et de la visibilité de la page.

Les alarmes sont enregistrées sur le PC et synchronisées entre navigateurs chaque seconde. Après un rechargement, cliquez sur **Activer le son** pour autoriser l’audio de cette session. Une alarme passée depuis plus de 5 minutes sans navigateur prêt à jouer le son est signalée comme manquée, puis désactivée ou reprogrammée. SQLite attribue chaque sonnerie à un seul navigateur prêt à jouer le son. Une modification périmée est refusée : elle n’écrase pas une modification effectuée ailleurs. Un rappel de 5 minutes reste unique même si la requête est réessayée après une coupure.

L’audio est déverrouillé pendant une action utilisateur conformément aux [règles Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices). Aucun compte, piste audio distante ni outil de suivi. Le serveur est local au PC. Les polices sont intégrées au build.

## Choix techniques

Vite, TypeScript strict, CSS avec variables sémantiques et Web Audio API. Un serveur Node.js 24 sert l’API et le build ; le module SQLite intégré évite d’ajouter un serveur de base de données. `server/store.ts` gère les transactions, versions et déclenchements ; `server/http.ts` expose l’API et les fichiers ; `src/api.ts` connecte l’interface au stockage partagé.

L’application affiche les erreurs de connexion et n’annonce une sauvegarde réussie qu’après confirmation du serveur. Les créations, imports et rappels sont idempotents. Le son reste désactivé tant que ce navigateur n’a pas reçu de geste utilisateur.

Les tests Chrome utilisent une base isolée, des profils indépendants, une horloge de test, une vraie chaîne Web Audio et un lecteur audio avec sortie muette. L’installabilité est contrôlée dans un profil Chrome normal. Une session de huit heures est vérifiée avec une horloge accélérée, sans attendre huit heures réelles. Ils vérifient le déclenchement logiciel, pas le volume réellement entendu sur les haut-parleurs. `CHROME_PATH` permet de choisir le chemin du navigateur.
