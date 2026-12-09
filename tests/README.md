# Tests du backend Atlas

Ces tests tournent sans Redis et sans Vercel : ils importent `api/atlas.py` et remplacent la fonction `redis` par une mémoire simulée.

```powershell
python -m venv .venv-tests
.\.venv-tests\Scripts\python.exe -m pip install -r requirements.txt
.\.venv-tests\Scripts\python.exe tests\account_test.py
.\.venv-tests\Scripts\python.exe tests\api_flow_test.py
.\.venv-tests\Scripts\python.exe tests\handler_test.py
```

- `account_test.py` : inscription, doublon, connexion, sessions, synchronisation, conflit de révision, code de secours, vérification d’e-mail (SMTP simulé), révocation après changement de mot de passe, aucun secret en clair.
- `api_flow_test.py` : premier appareil, auth du push, lecture du feed, test sans abonnement, cron avec et sans secret.
- `handler_test.py` : le handler HTTP Vercel (`health`, `config`, refus d’auth, 404), testé sur un serveur local en mémoire.

Les tests front restent dans `js/tests.js` (page `tests.html`).
