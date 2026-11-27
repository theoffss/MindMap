# MindMap : sortie de PM2 vers systemd

Préparé le 27/11/2026 (v0.0.13). Unité : `deploy/mindmap.service`. Dépôt **public** : ce document ne contient ni
adresse, ni nom de serveur, ni secret.

## Ce qui change

| | PM2 (avant) | systemd (après) |
|---|---|---|
| Compte du process | compte d'administration, propriétaire de toutes les applications du serveur | `mindmap`, compte de service sans shell ; dans `/var/www`, il ne voit que son dossier, en lecture seule |
| Écriture | partout où écrit le compte d'administration | nulle part |
| Mémoire | redémarrage au-delà de 1 Go | 128 Mo avant ralentissement, 256 Mo au plus |
| Écoute | n'importe quel port | port 5010 seulement |
| Journaux | `pm2 logs MindMap` | `sudo journalctl -u mindmap` |
| Redémarrage | `pm2 restart MindMap` | `sudo systemctl restart mindmap` |

Correctifs de `server.cjs` livrés avec la v0.0.13, à appliquer **avant** la bascule :
- une requête contenant un octet nul (`/%00`) arrêtait le process. Sous systemd, dix requêtes en cinq minutes auraient
  laissé le service arrêté (`StartLimitBurst`) ;
- le contrôle de chemin acceptait un dossier voisin dont le nom commence par `dist` (`dist-ssr`, `dist.old`…).

## 0. Prérequis (lecture seule)

```bash
id mindmap ; pm2 describe MindMap | grep -E 'status|script path|exec cwd' ; readlink -f "$(command -v node)"
```
Attendu : `id` répond que l'utilisateur n'existe pas ; `script path` = `/var/www/mindmap/server.cjs` ; Node =
`/usr/bin/node`.

## 1. Préparation, sans coupure (PM2 tourne toujours)

Code (compte d'administration, sans `sudo`) :
```bash
cd /var/www/mindmap && git checkout -- package-lock.json && git pull origin dev && npm install && npm run build
```
Le process PM2 sert aussitôt le nouveau `dist/` ; `server.cjs` corrigé ne sera chargé qu'à la bascule.

Compte, droits et unité :
```bash
sudo useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin mindmap
```
```bash
sudo chgrp -R mindmap /var/www/mindmap && sudo chmod -R g+rX,g-w /var/www/mindmap && sudo find /var/www/mindmap -type d -exec chmod g+s {} + && sudo chmod o-rwx /var/www/mindmap
```
```bash
cd /var/www/mindmap && sudo cp deploy/mindmap.service /etc/systemd/system/mindmap.service && sudo systemd-analyze verify /etc/systemd/system/mindmap.service && sudo systemctl daemon-reload
```

## 2. Bascule (coupure d'une seconde)

```bash
sudo -v && pm2 stop MindMap && sudo systemctl enable --now mindmap && pm2 delete MindMap && pm2 save
```
Si `systemctl` échoue, la chaîne s'arrête avant `pm2 delete` : `pm2 restart MindMap` remet l'ancien process.
Ne jamais lancer `sudo pm2`.

## 3. Vérifications

```bash
systemctl status mindmap --no-pager ; sudo journalctl -u mindmap -n 5 --no-pager
```
Attendu : `active (running)` et `Server is running on port 5010`.

```bash
systemd-analyze security mindmap --no-pager | tail -1 ; systemctl show mindmap -p MemoryHigh -p MemoryMax -p MemorySwapMax -p LimitCORE ; sudo awk '$5 == "/var/www/mindmap" {print $5, $6}' /proc/"$(systemctl show -p MainPID --value mindmap)"/mountinfo
```
Attendu : note d'environ 1,5 ; `134217728`, `268435456`, `134217728`, `LimitCORE=0` ; `/var/www/mindmap ro,…`.

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5010/ ; curl -s --path-as-is -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5010/%00 ; systemctl is-active mindmap
```
Attendu : `200`, `400`, `active`.

```bash
sudo systemd-run --wait --pipe --quiet -p User=mindmap -p SocketBindAllow=tcp:5010 -p SocketBindDeny=any /usr/bin/python3 -I -c "import socket; socket.socket().bind(('0.0.0.0', 5011)); print('ECHEC : écoute sur 5011 permise')"
```
Attendu : `PermissionError: [Errno 1] Operation not permitted`.

## 4. Déploiements suivants

```bash
cd /var/www/mindmap ; npm run deploy
```
Si `deploy/mindmap.service` a changé, avant le redémarrage :
`sudo cp deploy/mindmap.service /etc/systemd/system/mindmap.service ; sudo systemctl daemon-reload`.

## 5. Retour arrière

```bash
sudo systemctl disable --now mindmap ; cd /var/www/mindmap ; pm2 start ecosystem.config.cjs ; pm2 save
```

## Tests

**Vérifié le 27/11/2026 sur le poste** (Node, `dist/` factice et dossier voisin `dist-ssr/`) :
- version d'avant : `/../dist-ssr/secret.txt` renvoyait le fichier (200), et `/%00` arrêtait le process
  (`ERR_INVALID_ARG_VALUE`, plus aucune réponse ensuite) ;
- v0.0.13 : `/`, `/index.html` et une route inconnue en 200 (page de l'application) ; `/../dist-ssr/…`,
  `/%2e%2e/dist-ssr/…`, `/%2e%2e/server.cjs` en 403 ; `/%00`, `/a%00b` et un encodage invalide en 400 ; le process
  répond toujours ensuite.
