import base64
import http.client
import json
import os
import sys
from pathlib import Path
import threading
import time
from http.server import HTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'api'))

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

private = ec.generate_private_key(ec.SECP256R1())
d = private.private_numbers().private_value.to_bytes(32, 'big')
pub = private.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=').decode()
os.environ['ATLAS_VAPID_PRIVATE'] = b64(d)
os.environ['ATLAS_VAPID_PUBLIC'] = b64(pub)
os.environ['ATLAS_CRON_SECRET'] = 'cron-secret-test'

import atlas  # noqa: E402

memory = {}
counters = {}


def fake_redis(*args):
    command = str(args[0]).upper()
    if command == 'GET':
        return memory.get(args[1])
    if command == 'SET':
        memory[args[1]] = args[2]
        return 'OK'
    if command == 'INCR':
        counters[args[1]] = counters.get(args[1], 0) + 1
        return counters[args[1]]
    if command in ('EXPIRE', 'SADD', 'SREM'):
        return 1
    if command == 'SMEMBERS':
        return []
    raise AssertionError(f'commande inattendue {command}')


atlas.redis = fake_redis

server = HTTPServer(('127.0.0.1', 0), atlas.handler)
port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()


def call(path, method='GET', body=None, token=None):
    headers = {'Content-Type': 'application/json', 'Connection': 'close'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    # Le serveur de test mono-thread peut abandonner une connexion ; on réessaie une fois.
    for attempt in range(2):
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=15)
        try:
            conn.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
            response = conn.getresponse()
            status, data = response.status, json.loads(response.read().decode())
            return status, data
        except (ConnectionAbortedError, ConnectionResetError, http.client.RemoteDisconnected):
            if attempt:
                raise
            time.sleep(0.15)
        finally:
            conn.close()


device = 'dev_testdevice01'
secret = 'a' * 64
token = f'{device}.{secret}'

status, data = call('/api/atlas?action=sync', 'POST', {'reminders': [{'id': 'r1', 'title': 'Test', 'at': '2026-12-09T08:00:00Z'}], 'feedUrl': ''}, token)
assert status == 200 and data['ok'] is True, (status, data)
assert ('atlas:dev:' + device) in memory and 'secretHash' in json.loads(memory['atlas:dev:' + device]), 'appareil non enregistre'
assert secret not in memory['atlas:dev:' + device], 'secret stocke en clair'

status, data = call('/api/atlas?action=sync', 'POST', {}, f'{device}.{"b" * 64}')
assert status == 401, (status, data)

status, data = call('/api/atlas?action=feed', token=token)
assert status == 200, (status, data)

status, data = call('/api/atlas?action=test', 'POST', token=token)
assert status == 200 and data['ok'] is False, (status, data)  # aucun abonnement push

status, data = call('/api/atlas', token='cron-secret-test')
assert status == 200 and data['devices'] == 0, (status, data)

status, data = call('/api/atlas')
assert status == 400, (status, data)

# --- assistant IA : le fournisseur est simulé, la clé ne quitte pas le serveur ---
os.environ['ATLAS_AI_URL'] = 'https://ai.example/v1/chat/completions'
os.environ['ATLAS_AI_KEY'] = 'cle-de-test'
os.environ['ATLAS_AI_MODEL'] = 'modele-de-test'


def fake_ai(url, key, payload):
    return {'choices': [{'message': {'content': '{"action":"add_event","title":"Cours de maths","date":"2026-12-15","startTime":"14:00","endTime":"15:00","repeat":"weekly"}'}}]}


atlas.call_ai = fake_ai
status, data = call('/api/atlas?action=assistant', 'POST', {'text': 'cours de maths mardi 14h'}, token)
assert status == 200 and data['action'] == 'add_event' and data['title'] == 'Cours de maths' and data['repeat'] == 'weekly', (status, data)

atlas.call_ai = lambda url, key, payload: {'choices': [{'message': {'content': 'pas du json'}}]}
status, data = call('/api/atlas?action=assistant', 'POST', {'text': 'n’importe quoi'}, token)
assert status == 200 and data['action'] == 'none', (status, data)

atlas.call_ai = lambda url, key, payload: {'choices': [{'message': {'content': '{"action":"add_event","title":"X","date":"hier"}'}}]}
status, data = call('/api/atlas?action=assistant', 'POST', {'text': 'date invalide'}, token)
assert status == 200 and data['action'] == 'none', (status, data)

# --- assistant : première erreur 429 puis succès (démarrage à froid) ---
attempts = {'n': 0}


def flaky_ai(url, key, payload):
    attempts['n'] += 1
    if attempts['n'] == 1:
        raise atlas.AIError(429)
    return {'choices': [{'message': {'content': '{"action":"add_event","title":"Après retry","date":"2026-12-15"}'}}]}


atlas.call_ai = flaky_ai
# Sans modèle de secours : un 429 ne doit pas être réessayé (ça consomme le quota).
status, data = call('/api/atlas?action=assistant', 'POST', {'text': 'test retry'}, token)
assert status == 502 and 'quota' in data['error'] and attempts['n'] == 1, (status, data, attempts)

# Avec un modèle de secours : le second modèle prend le relais.
os.environ['ATLAS_AI_MODEL_FALLBACK'] = 'modele-secours'
attempts['n'] = 0
status, data = call('/api/atlas?action=assistant', 'POST', {'text': 'test retry'}, token)
assert status == 200 and data['action'] == 'add_event' and data['title'] == 'Après retry' and attempts['n'] == 2, (status, data, attempts)
os.environ.pop('ATLAS_AI_MODEL_FALLBACK', None)

# Validation : fin incohérente retirée, jours hors 0-6 filtrés.
atlas.call_ai = lambda url, key, payload: {'choices': [{'message': {'content': '{"action":"add_event","title":"Weird","date":"2026-12-15","startTime":"14:00","endTime":"08:00","repeat":"weekly","repeatDays":[6,0,9]}'}}]}
status, data = call('/api/atlas?action=assistant', 'POST', {'text': 'test validation'}, token)
assert status == 200 and data['endTime'] == '' and data['repeatDays'] == [0, 6], (status, data)

# Plafond global : même en changeant d’appareil, la clé gratuite reste bornée.
os.environ['ATLAS_AI_DAILY_CAP'] = '2'
counters.clear()
atlas.call_ai = lambda url, key, payload: {'choices': [{'message': {'content': '{"action":"none"}'}}]}
s1, _ = call('/api/atlas?action=assistant', 'POST', {'text': 'un'}, token)
s2, _ = call('/api/atlas?action=assistant', 'POST', {'text': 'deux'}, token)
s3, d3 = call('/api/atlas?action=assistant', 'POST', {'text': 'trois'}, token)
assert (s1, s2, s3) == (200, 200, 429), (s1, s2, s3, d3)
os.environ.pop('ATLAS_AI_DAILY_CAP', None)
counters.clear()

# --- charge utile des notifications : route hash, tag aligné, reminderId ---
payload = atlas.push_payload({'id': 'r1', 'title': 'Test', 'message': ''}, 0)
assert payload['url'] == '/reminders' and payload['tag'] == 'atlas-reminder-r1' and payload['reminderId'] == 'r1', payload
assert atlas.push_payload({'id': 'r1', 'title': 'Test'}, 2)['title'] == 'Dernier rappel'
assert atlas.push_payload({'id': 'r1', 'title': 'Test'}, 1)['title'] == 'Toujours à faire ?'

cleaned = atlas.clean_reminders([{'id': 'r1', 'title': 'x', 'at': '2026-12-15T08:00:00Z', 'snoozeUntil': '2026-12-15T09:00:00Z'}])
assert cleaned[0]['snoozeUntil'].startswith('2026-12-15T09:00'), cleaned
assert atlas.effective_at(cleaned[0]) == cleaned[0]['snoozeUntil'], cleaned

# --- rappels insistants : QStash simulé ---
from datetime import datetime, timedelta, timezone  # noqa: E402
from urllib.parse import parse_qs, urlparse  # noqa: E402

os.environ['QSTASH_TOKEN'] = 'qstash-test'
os.environ['ATLAS_PUBLIC_URL'] = 'https://atlas.example'
os.environ['ATLAS_CRON_SECRET'] = 'cron-secret-test'

published = []
cancelled = []
atlas.qstash_publish = lambda destination, payload=None, not_before=None, dedup_id='': (published.append({'destination': destination, 'payload': payload, 'not_before': not_before}) or f'msg_{len(published)}')
atlas.qstash_cancel = lambda message_id: cancelled.append(message_id)

future = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
status, data = call('/api/atlas?action=sync', 'POST', {'reminders': [{'id': 'r-max', 'title': 'Max', 'at': future, 'insistence': 'max'}]}, token)
assert status == 200 and len(published) == 3, (status, data, published)

call('/api/atlas?action=sync', 'POST', {'reminders': [{'id': 'r-max', 'title': 'Max', 'at': future, 'insistence': 'max'}]}, token)
assert len(published) == 3, 'une synchro identique ne doit pas replanifier'

assert '?' not in published[0]['destination'], published[0]['destination']
assert published[0]['payload']['job'] == 'push-due'
status, data = call('/api/atlas', 'POST', published[0]['payload'])
assert status == 200, (status, data)

status, _ = call('/api/atlas', 'POST', {**published[0]['payload'], 't': 'mauvais-jeton'})
assert status == 401, status

call('/api/atlas?action=sync', 'POST', {'reminders': [{'id': 'r-max', 'title': 'Max', 'at': future, 'insistence': 'max', 'enabled': False}]}, token)
assert len(cancelled) == 3, cancelled

# --- briefing quotidien programme meme application fermee ---
published.clear()
cancelled.clear()
# Heure dynamique : le test doit passer à n’importe quelle heure de la journée.
briefing_at = (datetime.now(timezone.utc) + timedelta(hours=2)).replace(minute=30, second=0, microsecond=0)
briefing_key = briefing_at.strftime('%Y-%m-%dT%H:%M')
status, data = call('/api/atlas?action=sync', 'POST', {'digest': {'enabled': True, 'time': briefing_key[11:], 'at': briefing_key, 'nextAt': briefing_at.isoformat()}}, token)
assert status == 200, (status, data)
briefing = next((p for p in published if p['payload'].get('job') == 'briefing'), None)
assert briefing is not None, published
assert briefing['destination'].endswith('/api/atlas')
# Le briefing est bien programmé à l’heure demandée.
assert int(briefing['not_before']) == int(briefing_at.timestamp()), (briefing, briefing_at)
status, _ = call('/api/atlas', 'POST', {**briefing['payload'], 't': 'mauvais-jeton'})
assert status == 401, status

# --- test ferme : programmer un job, vérifier le jeton puis l’exécuter ---
published.clear()
status, data = call('/api/atlas?action=schedule-test', 'POST', {}, token)
assert status == 200 and data.get('at'), (status, data)
test_job = next((p['payload'] for p in published if p['payload'].get('job') == 'test'), None)
assert test_job, published
status, _ = call('/api/atlas', 'POST', {**test_job, 't': 'mauvais'})
assert status == 401, status
status, data = call('/api/atlas', 'POST', test_job)
assert status == 200, (status, data)
status, data = call('/api/atlas?action=device-status', token=token)
assert status == 200 and 'jobs' in data, (status, data)

# --- rappel lointain : pas programmé trop tôt (limite QStash 7 j), puis programmé à l’approche ---
far = (datetime.now(timezone.utc) + timedelta(days=180)).isoformat()
far_device = {'id': 'dev_far', 'publicUrl': 'https://atlas.example', 'reminders': [{'id': 'far1', 'title': 'Loin', 'at': far, 'enabled': True, 'insistence': 'normal'}], 'jobs': {}, 'jobsHash': ''}
published.clear()
atlas.refresh_jobs(far_device)
assert not any(p['payload'].get('job') == 'push-due' for p in published), published
real_now = atlas.now_utc
try:
    atlas.now_utc = lambda: real_now() + timedelta(days=176)
    added = atlas.ensure_reminder_jobs(far_device, 'https://atlas.example')
finally:
    atlas.now_utc = real_now
assert added == 1, (added, published)

server.shutdown()
print('API FLOW OK')


