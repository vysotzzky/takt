"""Prywatny HTTPS w sieci lokalnej. Klucz urzędu istnieje wyłącznie w pamięci."""
import ipaddress
import os
import secrets
from datetime import datetime, timedelta, timezone

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID


def make_certificates(folder, address):
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    ca_path, cert_path, key_path = (folder / name for name in ("TAKT-CA.crt", "serwer.pem", "serwer-klucz.pem"))
    now = datetime.now(timezone.utc)
    if all(p.is_file() for p in (ca_path, cert_path, key_path)):
        cert = x509.load_pem_x509_certificate(cert_path.read_bytes())
        ca = x509.load_der_x509_certificate(ca_path.read_bytes())
        if cert.not_valid_after_utc > now + timedelta(days=7):
            return ca_path, cert_path, key_path, ca.fingerprint(hashes.SHA256())
    ca_key = ec.generate_private_key(ec.SECP256R1())
    server_key = ec.generate_private_key(ec.SECP256R1())
    suffix = secrets.token_hex(3).upper()
    ca_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Takt lokalny CA " + suffix)])
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Takt " + str(address))])
    def builder(name, key, days):
        return (x509.CertificateBuilder().subject_name(name).issuer_name(ca_name)
                .public_key(key.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(now - timedelta(days=1)).not_valid_after(now + timedelta(days=days))
                .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False))
    ca = (builder(ca_name, ca_key, 730)
          .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
          .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False), critical=True)
          .sign(ca_key, hashes.SHA256()))
    cert = (builder(subject, server_key, 365)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(address))]), critical=False)
            .add_extension(x509.KeyUsage(True, False, False, False, False, False, False, False, False), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
            .sign(ca_key, hashes.SHA256()))
    files = [(ca_path, ca.public_bytes(serialization.Encoding.DER)),
             (key_path, server_key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())),
             (cert_path, cert.public_bytes(serialization.Encoding.PEM))]
    for path, content in files:
        temp = path.with_suffix("." + suffix + ".tmp")
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as out:
            out.write(content)
        os.replace(temp, path)
    return ca_path, cert_path, key_path, ca.fingerprint(hashes.SHA256())
