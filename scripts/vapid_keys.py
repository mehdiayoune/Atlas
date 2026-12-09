"""Génère les clés VAPID et le secret de cron pour le backend Atlas.

Prérequis (une fois) : python -m pip install cryptography
Usage : python scripts/vapid_keys.py

Ne colle jamais ces valeurs dans un dépôt public : elles vont dans les
variables d'environnement de Vercel.
"""
import base64
import os

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode()


key = ec.generate_private_key(ec.SECP256R1())
private = key.private_numbers().private_value.to_bytes(32, 'big')
public = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)

print(f'ATLAS_VAPID_PRIVATE={b64(private)}')
print(f'ATLAS_VAPID_PUBLIC={b64(public)}')
print('ATLAS_VAPID_SUBJECT=mailto:ton-email@example.com')
print(f'ATLAS_CRON_SECRET={b64(os.urandom(32))}')
