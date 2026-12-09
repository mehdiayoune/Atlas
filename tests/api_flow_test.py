import base64
import http.client
import json
import os
import sys
from pathlib import Path
import threading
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


def fake_redis(*args):
    command = str(args[0]).upper()
    if command == 'GET':
        return memory.get(args[1])
    if command == 'SET':
        memory[args[1]] = args[2]
        return 'OK'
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
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
    conn.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
    response = conn.getresponse()
    return response.status, json.loads(response.read().decode())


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

server.shutdown()
print('API FLOW OK')


