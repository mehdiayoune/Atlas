"""Sauvegarde et restauration de la base Upstash utilisée par Atlas.

Usage :
  python scripts/upstash_backup.py export [fichier.json]
  python scripts/upstash_backup.py restore fichier.json [--replace]

Les identifiants sont lus dans ATLAS_REDIS_URL / ATLAS_REDIS_TOKEN,
ou dans le fichier .env.local du projet s’ils ne sont pas définis.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DEFAULT_ENV_FILE = Path(__file__).resolve().parents[2] / '.env.local'
SKIP_PREFIXES = ('atlas:rl:', 'atlas:2fa:')


def load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding='utf-8', errors='replace').splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        name, _, value = line.partition('=')
        name = name.strip()
        if name and name not in os.environ:
            os.environ[name] = value.strip().strip('"').strip("'")


def redis(*command):
    url = os.environ.get('ATLAS_REDIS_URL', '')
    token = os.environ.get('ATLAS_REDIS_TOKEN', '')
    if not url or not token:
        raise SystemExit('ATLAS_REDIS_URL / ATLAS_REDIS_TOKEN manquants.')
    request = urllib.request.Request(
        url.rstrip('/'), data=json.dumps(list(command)).encode(), method='POST',
        headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        payload = json.loads(response.read().decode() or '{}')
    if payload.get('error'):
        raise RuntimeError(str(payload['error']))
    return payload.get('result')


def scan_keys() -> list:
    keys, cursor = [], '0'
    while True:
        result = redis('SCAN', cursor, 'COUNT', 200)
        cursor = str(result[0])
        keys.extend(result[1])
        if cursor == '0':
            return keys


def export_to(path: Path) -> dict:
    data = {}
    skipped = 0
    for key in scan_keys():
        if str(key).startswith(SKIP_PREFIXES):
            skipped += 1
            continue
        kind = redis('TYPE', key)
        if kind == 'string':
            value = redis('GET', key)
        elif kind == 'set':
            value = redis('SMEMBERS', key)
        elif kind == 'list':
            value = redis('LRANGE', key, 0, -1)
        elif kind == 'hash':
            flat = redis('HGETALL', key)
            value = {flat[i]: flat[i + 1] for i in range(0, len(flat), 2)}
        else:
            skipped += 1
            continue
        ttl = int(redis('PTTL', key) or -1)
        data[str(key)] = {'type': kind, 'value': value, 'ttlMs': ttl}
    payload = {'app': 'atlas', 'exportedAt': datetime.now(timezone.utc).isoformat(), 'source': os.environ.get('ATLAS_REDIS_URL', ''), 'data': data}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding='utf-8')
    return {'keys': len(data), 'skipped': skipped, 'path': str(path)}


def restore_from(path: Path, replace: bool = False) -> dict:
    payload = json.loads(path.read_text(encoding='utf-8'))
    data = payload.get('data') or {}
    restored = 0
    for key, entry in data.items():
        kind = entry.get('type')
        value = entry.get('value')
        if replace:
            redis('DEL', key)
        if kind == 'string':
            redis('SET', key, value)
        elif kind == 'set':
            if value:
                redis('SADD', key, *value)
        elif kind == 'list':
            if value:
                redis('RPUSH', key, *value)
        elif kind == 'hash':
            for field, field_value in (value or {}).items():
                redis('HSET', key, field, field_value)
        else:
            continue
        ttl = int(entry.get('ttlMs') or -1)
        if ttl > 0:
            redis('EXPIRE', key, max(1, ttl // 1000))
        restored += 1
    return {'keys': restored, 'path': str(path)}


def main(argv) -> None:
    load_env_file(Path(os.environ.get('ATLAS_ENV_FILE') or DEFAULT_ENV_FILE))
    if len(argv) < 2 or argv[1] not in ('export', 'restore'):
        print(__doc__)
        raise SystemExit(1)
    if argv[1] == 'export':
        stamp = datetime.now().strftime('%Y-%m-%d-%H%M')
        path = Path(argv[2]) if len(argv) > 2 else Path(f'atlas-upstash-{stamp}.json')
        print(export_to(path))
    else:
        if len(argv) < 3:
            raise SystemExit('Fichier de sauvegarde manquant.')
        print(restore_from(Path(argv[2]), replace='--replace' in argv[3:]))


if __name__ == '__main__':
    main(sys.argv)
