"""Otwiera lokalną, skompilowaną wersję Takt. Wymaga wyłącznie Pythona 3.8+."""
import argparse
import hashlib
import ipaddress
import os
import socket
import ssl
import threading
import mimetypes
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

HOST, PORT = "127.0.0.1", 8785
ROOT = Path(__file__).resolve().parent / "aplikacja"
URL = "http://{}:{}".format(HOST, PORT)
MARKER = "/takt-wersja"


class TaktHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        # Old service workers cache the root and /index.html. Keep the same
        # origin (session and offline queue) when opening an updated build.
        if self.path == "/telefon.html":
            self.path = "/index.html"
        if self.path == MARKER:
            body = self.server.build_id
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


def choose_address():
    try:
        values = socket.getaddrinfo(socket.gethostname(), None, family=socket.AF_INET)
    except OSError:
        values = []
    networks = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
    candidates = sorted({v[4][0] for v in values if any(ipaddress.ip_address(v[4][0]) in n for n in networks)})
    print("IPv4 komputera: " + (", ".join(candidates) or "sprawdz ipconfig"))
    default = candidates[0] if len(candidates) == 1 else ""
    raw = input("Adres Wi-Fi / Ethernet [" + default + "]: ").strip() or default
    ip = ipaddress.IPv4Address(raw)
    if not any(ip in network for network in networks):
        raise ValueError("Wybierz prywatny adres IPv4 karty Wi-Fi lub Ethernet.")
    return str(ip)


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--telefon", action="store_true")
    args = options.parse_args()
    index = ROOT / "index.html"
    if not index.is_file():
        print("Rozpakuj caly ZIP i uruchom START_TAKT.cmd z rozpakowanego folderu.")
        return 1
    build_id = hashlib.sha256(index.read_bytes()).hexdigest().encode("ascii")
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    handler = partial(TaktHandler, directory=str(ROOT))
    host = choose_address() if args.telefon else HOST
    port = 8443 if args.telefon else PORT
    if args.telefon:
        from local_tls import make_certificates
        private_dir = Path(os.getenv("LOCALAPPDATA") or Path.home()) / "Takt" / "https" / host
        ca, cert, key, fingerprint = make_certificates(private_dir, host)
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.minimum_version = ssl.TLSVersion.TLSv1_2
        tls.load_cert_chain(cert, key)
    try:
        server = ThreadingHTTPServer((host, port), handler)
    except OSError:
        if args.telefon:
            print("Nie mozna otworzyc portu 8443 na tym adresie. Sprawdz IPv4 i poprzednie okno Takt.")
            return 1
        try:
            opener = build_opener(ProxyHandler({}))
            with opener.open(URL + MARKER, timeout=2) as response:
                same = response.read(65) == build_id
        except (URLError, OSError):
            same = False
        if same:
            print("Takt juz dziala. Otwieram aplikacje.")
            webbrowser.open(URL)
            return 0
        print("Port 8785 jest zajety. Zamknij poprzednia wersje Takt lub program uzywajacy portu.")
        return 1
    with server:
        server.build_id = build_id
        if args.telefon:
            server.socket = tls.wrap_socket(server.socket, server_side=True)
            print("Skopiuj na telefon publiczny certyfikat: " + str(ca))
            print("SHA-256: " + fingerprint.hex(":").upper())
            print("Adres na telefonie (ta sama siec Wi-Fi): https://" + host + ":" + str(port), flush=True)
        else:
            print("Takt dziala na tym komputerze: " + URL, flush=True)
        print("Zostaw to okno otwarte. Aby zatrzymac serwer, nacisnij Ctrl+C.", flush=True)
        if not args.telefon:
            threading.Thread(target=webbrowser.open, args=(URL,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, ImportError) as exc:
        print("Blad uruchomienia: " + str(exc))
        raise SystemExit(1)
