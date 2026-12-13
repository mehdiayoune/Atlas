import json
import os
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

STORE = {}


def dispatch(command):
    cmd = str(command[0]).upper()
    args = command[1:]
    if cmd == 'SET':
        STORE[args[0]] = {'type': 'string', 'value': args[1], 'ttl': -1}
        return 'OK'
    if cmd == 'GET':
        entry = STORE.get(args[0], {})
        return entry.get('value') if entry.get('type') == 'string' else None
    if cmd == 'SADD':
        entry = STORE.setdefault(args[0], {'type': 'set', 'value': [], 'ttl': -1})
        for member in args[1:]:
            if member not in entry['value']:
                entry['value'].append(member)
        return len(args) - 1
    if cmd == 'SMEMBERS':
        return STORE.get(args[0], {}).get('value') or []
    if cmd == 'TYPE':
        return STORE.get(args[0], {}).get('type', 'none')
    if cmd == 'PTTL':
        return STORE.get(args[0], {}).get('ttl', -2)
    if cmd == 'EXPIRE':
        if args[0] in STORE:
            STORE[args[0]]['ttl'] = int(args[1]) * 1000
            return 1
        return 0
    if cmd == 'DEL':
        return 1 if STORE.pop(args[0], None) is not None else 0
    if cmd == 'SCAN':
        return ['0', list(STORE.keys())]
    raise AssertionError('commande non gérée : ' + cmd)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get('Content-Length') or 0)
        command = json.loads(self.rfile.read(length).decode() or '[]')
        body = json.dumps({'result': dispatch(command)}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        return


server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
os.environ['ATLAS_REDIS_URL'] = f'http://127.0.0.1:{server.server_address[1]}'
os.environ['ATLAS_REDIS_TOKEN'] = 'test'

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import upstash_backup  # noqa: E402

STORE.clear()
upstash_backup.redis('SET', 'atlas:dev:d1', '{"id":"d1"}')
upstash_backup.redis('SADD', 'atlas:devices', 'd1')
upstash_backup.redis('SET', 'atlas:rl:ai:x', '5')
upstash_backup.redis('SET', 'atlas:tmp', 'v')
upstash_backup.redis('EXPIRE', 'atlas:tmp', 120)

with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / 'backup.json'
    result = upstash_backup.export_to(path)
    assert result['keys'] == 3, result
    payload = json.loads(path.read_text(encoding='utf-8'))
    assert 'atlas:rl:ai:x' not in payload['data'], payload['data'].keys()
    assert payload['data']['atlas:tmp']['ttlMs'] > 0, payload['data']['atlas:tmp']

    STORE.clear()
    restored = upstash_backup.restore_from(path, replace=True)
    assert restored['keys'] == 3, restored
    assert STORE['atlas:dev:d1']['value'] == '{"id":"d1"}'
    assert 'd1' in STORE['atlas:devices']['value']
    assert STORE['atlas:tmp']['ttl'] > 0

server.shutdown()
print('BACKUP OK')
