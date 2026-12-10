import os
import sys
from pathlib import Path
import json
import threading
import http.client
from http.server import HTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'api'))

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization
import base64

private = ec.generate_private_key(ec.SECP256R1())
d = private.private_numbers().private_value.to_bytes(32, 'big')
pub = private.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=').decode()
os.environ['ATLAS_VAPID_PRIVATE'] = b64(d)
os.environ['ATLAS_VAPID_PUBLIC'] = b64(pub)

import atlas  # noqa: E402

server = HTTPServer(('127.0.0.1', 0), atlas.handler)
port = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()


def call(path, method='GET', body=None, headers=None):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=15)
    conn.request(method, path, body=body, headers={**(headers or {}), 'Connection': 'close'})
    response = conn.getresponse()
    status, data = response.status, json.loads(response.read().decode())
    conn.close()
    return status, data


status, data = call('/api/atlas?action=health')
assert status == 200 and data == {'ok': True}, (status, data)

status, data = call('/api/atlas?action=config')
assert status == 200 and data['push'] is True and len(data['vapidPublicKey']) > 60, (status, data)

# feed exige un appareil déjà connu (aucun jeton ici).
status, data = call('/api/atlas?action=feed')
assert status == 401, (status, data)

status, data = call('/api/atlas?action=cron')
assert status == 401, (status, data)

status, data = call('/api/atlas?action=inconnu')
assert status == 404, (status, data)

server.shutdown()
print('HANDLER OK')
