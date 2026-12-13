import http.client
import json
import os
import sys
import time
from pathlib import Path
import threading
from http.server import HTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'api'))

import atlas  # noqa: E402

# Le HTML du mail échappe tout ce qu’on y injecte.
assert '<script>' not in atlas.render_email_html('<script>alert(1)</script>', 'intro', '123456', 'note')

memory = {}
counters = {}
sets = {}


def fake_redis(*args):
    command = str(args[0]).upper()
    if command == 'GET':
        return memory.get(args[1])
    if command == 'SET':
        memory[args[1]] = args[2]
        return 'OK'
    if command == 'EXISTS':
        return 1 if args[1] in memory else 0
    if command == 'DEL':
        return 1 if memory.pop(args[1], None) is not None else 0
    if command == 'INCR':
        counters[args[1]] = counters.get(args[1], 0) + 1
        return counters[args[1]]
    if command == 'EXPIRE':
        return 1
    if command == 'SADD':
        sets.setdefault(args[1], set()).add(args[2])
        return 1
    if command == 'SREM':
        sets.get(args[1], set()).discard(args[2])
        return 1
    if command == 'SMEMBERS':
        return list(sets.get(args[1], set()))
    raise AssertionError(f'commande inattendue {command}')


atlas.redis = fake_redis

server = HTTPServer(('127.0.0.1', 0), atlas.handler)
port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()


def call(path, method='GET', body=None, token=None):
    headers = {'Content-Type': 'application/json', 'Connection': 'close'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    for attempt in range(2):
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=15)
        try:
            conn.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
            response = conn.getresponse()
            return response.status, json.loads(response.read().decode())
        except (ConnectionAbortedError, ConnectionResetError, http.client.RemoteDisconnected):
            if attempt:
                raise
            time.sleep(0.15)
        finally:
            conn.close()


email = 'mehdi@example.com'
password = 'motdepasse-solide'

status, data = call('/api/atlas?action=register', 'POST', {'email': email, 'password': password})
assert status == 200 and data['token'] and data['recoveryCode'], (status, data)
token = data['token']
recovery = data['recoveryCode']

# Régression : un compte déjà vérifié ne doit jamais rendre une session via /verify.
status, _ = call('/api/atlas?action=verify', 'POST', {'email': email, 'code': '000000'})
assert status == 401, status

status, _ = call('/api/atlas?action=register', 'POST', {'email': email, 'password': password})
assert status == 409, status

status, _ = call('/api/atlas?action=login', 'POST', {'email': email, 'password': 'mauvais-mot-de-passe'})
assert status == 401, status

status, data = call('/api/atlas?action=login', 'POST', {'email': email, 'password': password})
assert status == 200 and data['token'], (status, data)

status, data = call('/api/atlas?action=me', token=token)
assert status == 200 and data['id'].startswith('usr_'), (status, data)

snapshot = {'tasks': [{'id': 't1', 'title': 'Test'}], 'projects': []}
status, data = call('/api/atlas?action=sync-state', 'POST', {'state': snapshot, 'baseRevision': 0}, token)
assert status == 200 and data['revision'] == 1, (status, data)

status, data = call('/api/atlas?action=state', token=token)
assert status == 200 and data['revision'] == 1 and data['state'] == snapshot, (status, data)

status, data = call('/api/atlas?action=sync-state', 'POST', {'state': snapshot, 'baseRevision': 0}, token)
assert status == 409, (status, data)

snapshot2 = {'tasks': [{'id': 't1', 'title': 'Test'}, {'id': 't2', 'title': 'Deux'}], 'projects': []}
status, data = call('/api/atlas?action=sync-state', 'POST', {'state': snapshot2, 'baseRevision': 1}, token)
assert status == 200 and data['revision'] == 2, (status, data)

# historique : la version 1 est conservée, puis restaurée
status, data = call('/api/atlas?action=history', token=token)
assert status == 200 and len(data['versions']) == 1 and data['versions'][0]['revision'] == 1, (status, data)
status, data = call('/api/atlas?action=restore', 'POST', {'index': 0}, token)
assert status == 200 and data['revision'] == 3, (status, data)
status, data = call('/api/atlas?action=state', token=token)
assert status == 200 and data['revision'] == 3 and data['state'] == snapshot, (status, data)

status, _ = call('/api/atlas?action=reset', 'POST', {'email': email, 'recoveryCode': 'faux', 'password': 'nouveau-mot-de-passe'})
assert status == 401, status

status, _ = call('/api/atlas?action=reset', 'POST', {'email': email, 'recoveryCode': recovery, 'password': 'nouveau-mot-de-passe'})
assert status == 200, status

# le reset doit révoquer les sessions existantes
status, _ = call('/api/atlas?action=me', token=token)
assert status == 401, status

status, _ = call('/api/atlas?action=login', 'POST', {'email': email, 'password': password})
assert status == 401, status
status, data = call('/api/atlas?action=login', 'POST', {'email': email, 'password': 'nouveau-mot-de-passe'})
assert status == 200, (status, data)

status, _ = call('/api/atlas?action=logout', 'POST', token=token)
assert status == 200, status
status, _ = call('/api/atlas?action=me', token=token)
assert status == 401, status

stored = memory['atlas:user:' + atlas.hashlib.sha256(email.encode()).hexdigest()]
assert password not in stored and 'recoveryCode' not in stored, 'secret en clair'

# --- phase 2 : vérification d’e-mail quand SMTP est configuré ---
import re  # noqa: E402

os.environ['ATLAS_SMTP_HOST'] = 'smtp.example.com'
os.environ['ATLAS_SMTP_FROM'] = 'atlas@example.com'
sent = {}


def fake_send(to, subject, text, html=''):
    sent['to'] = to
    sent['text'] = text
    sent['html'] = html
    match = re.search(r'(\d{6})', text)
    sent['code'] = match.group(1) if match else ''


atlas.send_email = fake_send
email2 = 'nouveau@example.com'
status, data = call('/api/atlas?action=register', 'POST', {'email': email2, 'password': password})
assert status == 200 and data.get('needsVerification') is True and 'token' not in data, (status, data)
assert sent.get('to') == email2 and sent.get('code'), sent
assert sent.get('html') and sent['code'] in sent['html'], 'mail HTML attendu'

status, data = call('/api/atlas?action=login', 'POST', {'email': email2, 'password': password})
assert status == 403 and data.get('needsVerification') is True, (status, data)

wrong = '000000' if sent['code'] != '000000' else '111111'
for _ in range(5):
    status, _ = call('/api/atlas?action=verify', 'POST', {'email': email2, 'code': wrong})
    assert status == 401, status

# le code est invalidé après 5 essais
status, _ = call('/api/atlas?action=verify', 'POST', {'email': email2, 'code': sent['code']})
assert status == 401, status

status, _ = call('/api/atlas?action=resend', 'POST', {'email': email2})
assert status == 200, status

status, data = call('/api/atlas?action=verify', 'POST', {'email': email2, 'code': sent['code']})
assert status == 200 and data.get('token'), (status, data)

# Une fois vérifié, /verify refuse : plus de session sans preuve.
status, _ = call('/api/atlas?action=verify', 'POST', {'email': email2, 'code': sent['code']})
assert status == 401, status

status, data = call('/api/atlas?action=login', 'POST', {'email': email2, 'password': password})
assert status == 200 and data.get('token'), (status, data)

stored2 = memory['atlas:user:' + atlas.hashlib.sha256(email2.encode()).hexdigest()]
assert sent['code'] not in stored2, 'code de vérification stocké en clair'

# --- réinitialisation par e-mail (SMTP simulé) ---
status, _ = call('/api/atlas?action=request-reset', 'POST', {'email': email})
assert status == 200, status
reset_code = sent.get('code')
assert reset_code, sent

wrong_reset = '000000' if reset_code != '000000' else '111111'
status, _ = call('/api/atlas?action=reset-email', 'POST', {'email': email, 'code': wrong_reset, 'password': 'encore-un-autre-mot-de-passe'})
assert status == 401, status

status, _ = call('/api/atlas?action=reset-email', 'POST', {'email': email, 'code': reset_code, 'password': 'encore-un-autre-mot-de-passe'})
assert status == 200, status

status, data = call('/api/atlas?action=login', 'POST', {'email': email, 'password': 'encore-un-autre-mot-de-passe'})
assert status == 200 and data.get('token'), (status, data)
last_token = data['token']

# --- rapport d’erreurs par e-mail vers l’adresse choisie côté serveur ---
device_token = 'dev_report.' + 'a' * 64
status, _ = call('/api/atlas?action=sync', 'POST', {}, device_token)
assert status == 200, status
os.environ['ATLAS_REPORT_EMAIL'] = 'rapports@example.com'
sent.clear()
status, _ = call('/api/atlas?action=report-error', 'POST', {'errors': [{'message': 'Boum', 'stack': 'ligne 1', 'route': '/x', 'at': '2026-12-12T10:00:00Z'}]}, device_token)
assert status == 200, status
assert sent.get('to') == 'rapports@example.com' and 'Boum' in sent.get('text', ''), sent

# --- alerte de supervision : envoyée à l’adresse choisie, avec anti-spam ---
sent.clear()
assert atlas.notify_admin('Alerte test', 'corps alerte') is True
assert sent.get('to') == 'rapports@example.com' and 'corps alerte' in sent.get('text', ''), sent
assert atlas.notify_admin('Alerte test', 'corps alerte') is False  # throttlée

# --- double authentification TOTP ---
status, data = call('/api/atlas?action=enable-2fa', 'POST', {}, last_token)
assert status == 200 and data.get('secret'), (status, data)
totp_secret = data['secret']
totp_code = atlas.totp_code(totp_secret)
wrong_code = '000000' if totp_code != '000000' else '111111'

status, _ = call('/api/atlas?action=confirm-2fa', 'POST', {'code': wrong_code}, last_token)
assert status == 401, status
status, _ = call('/api/atlas?action=confirm-2fa', 'POST', {'code': totp_code}, last_token)
assert status == 200, status

status, data = call('/api/atlas?action=login', 'POST', {'email': email, 'password': 'encore-un-autre-mot-de-passe'})
assert status == 200 and data.get('needs2fa') and data.get('challenge') and not data.get('token'), (status, data)
challenge = data['challenge']

status, _ = call('/api/atlas?action=verify-2fa', 'POST', {'challenge': challenge, 'code': wrong_code})
assert status == 401, status
status, data = call('/api/atlas?action=verify-2fa', 'POST', {'challenge': challenge, 'code': atlas.totp_code(totp_secret)})
assert status == 200 and data.get('token'), (status, data)

status, _ = call('/api/atlas?action=disable-2fa', 'POST', {'password': 'encore-un-autre-mot-de-passe'}, last_token)
assert status == 200, status

# --- anti-spam et sessions ---
status, _ = call('/api/atlas?action=register', 'POST', {'email': 'robot@example.com', 'password': 'motdepasse-solide', 'website': 'http://spam'})
assert status == 400, status
assert ('atlas:user:' + atlas.hashlib.sha256(b'robot@example.com').hexdigest()) not in memory

for attempt in range(6):
    status, _ = call('/api/atlas?action=register', 'POST', {'email': 'limite@example.com', 'password': 'motdepasse-solide'})
    if attempt == 5:
        assert status == 429, status

second_status, second = call('/api/atlas?action=login', 'POST', {'email': email, 'password': 'encore-un-autre-mot-de-passe'})
assert second_status == 200 and second.get('token'), (second_status, second)
status, data = call('/api/atlas?action=sessions', token=last_token)
assert status == 200 and len(data['sessions']) >= 2 and any(x['current'] for x in data['sessions']), (status, data)
status, _ = call('/api/atlas?action=revoke-others', 'POST', token=last_token)
assert status == 200, status
status, _ = call('/api/atlas?action=me', token=second['token'])
assert status == 401, status
status, _ = call('/api/atlas?action=me', token=last_token)
assert status == 200, status

# --- suppression du compte et des données ---
status, _ = call('/api/atlas?action=delete-account', 'POST', {'email': email, 'password': 'mauvais'}, last_token)
assert status == 401, status

status, _ = call('/api/atlas?action=delete-account', 'POST', {'email': email, 'password': 'encore-un-autre-mot-de-passe'}, last_token)
assert status == 200, status
assert ('atlas:user:' + atlas.hashlib.sha256(email.encode()).hexdigest()) not in memory
assert not any(k.startswith('atlas:state:') for k in memory), [k for k in memory if k.startswith('atlas:state:')]
status, _ = call('/api/atlas?action=login', 'POST', {'email': email, 'password': 'encore-un-autre-mot-de-passe'})
assert status == 401, status
status, _ = call('/api/atlas?action=me', token=last_token)
assert status == 401, status

server.shutdown()
print('ACCOUNT FLOW OK (avec et sans vérification e-mail)')
