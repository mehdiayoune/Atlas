"""Serveur local Atlas avec repli SPA (les URLs propres comme /tasks fonctionnent aussi).

Usage : python serve.py [port]   (depuis le dossier app/)
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class SpaHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split('?')[0].split('#')[0]
        target = self.translate_path(path)
        # Une route sans extension qui n'existe pas sur le disque renvoie index.html.
        if not os.path.exists(target) and not os.path.splitext(path)[1]:
            self.path = '/index.html'
        return super().do_GET()

    def log_message(self, fmt, *args):
        return


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f'Atlas local sur http://localhost:{port}')
    ThreadingHTTPServer(('', port), SpaHandler).serve_forever()
