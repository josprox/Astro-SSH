"""Submit a single desktop MSIX bundle through the Microsoft Store submission API."""
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

RESOURCE = "https://manage.devcenter.microsoft.com"
PRODUCT = "9P99DR6HQPC8"
IDENTITY = "JOSPROXMX.AstroSSHDesktop"


def request(action, url, method="GET", headers=None, body=None):
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            return json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as error:
        # Never log response bodies, credentials or signed blob URLs.
        raise SystemExit(f"{action}: HTTP {error.code}") from None
    except OSError:
        raise SystemExit(f"{action}: error de conexión") from None


def connect():
    tenant = os.environ["MS_STORE_TENANT_ID"]
    if not re.fullmatch(r"[a-fA-F0-9-]{36}", tenant) or os.environ["MS_STORE_PRODUCT_ID"] != PRODUCT:
        raise SystemExit("Revisa Tenant ID y Product ID de AstroSSH")
    form = urllib.parse.urlencode({
        "grant_type": "client_credentials", "resource": RESOURCE,
        "client_id": os.environ["MS_STORE_CLIENT_ID"],
        "client_secret": os.environ["MS_STORE_CLIENT_SECRET"],
    }).encode()
    auth = request("Autenticación Entra", f"https://login.microsoftonline.com/{tenant}/oauth2/token",
                   "POST", body=form)
    headers = {"Authorization": "Bearer " + auth["access_token"], "Content-Type": "application/json"}

    def api(path="", method="GET", data=None):
        url = f"{RESOURCE}/v1.0/my/applications/{PRODUCT}{path}"
        body = None if data is None else json.dumps(data).encode()
        return request(f"{method} {path or 'producto'}", url, method, headers, body)
    return api


def bundle_for(tag):
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise SystemExit("Etiqueta inválida")
    major, minor, patch = map(int, tag[1:].split("."))
    version = (major + 1, minor, patch, 0)
    file = Path("bundle") / f"AstroSSH-{tag[1:]}.msixbundle"
    with zipfile.ZipFile(file) as bundle:
        root = ET.fromstring(bundle.read("AppxMetadata/AppxBundleManifest.xml"))
    packages = root.findall("./{*}Packages/{*}Package")
    if (root.find("{*}Identity").get("Name") != IDENTITY
            or {p.get("Architecture") for p in packages} != {"x64", "arm64"}
            or any(p.get("Version") != ".".join(map(str, version)) for p in packages)):
        raise SystemExit("La identidad, arquitectura o versión del MSIX no coincide")
    return file, version


def submit(api, tag, previous):
    file, version = bundle_for(tag)
    packages = previous["applicationPackages"]
    if not packages or any(not p.get("version") for p in packages):
        raise SystemExit("No se pudo verificar la versión publicada")
    if version <= max(tuple(map(int, p["version"].split("."))) for p in packages):
        raise SystemExit("La versión debe superar a la publicada")
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as z:
        z.write(file, file.name)

    draft = api("/submissions", "POST")
    path = "/submissions/" + draft["id"]
    print("Envío creado:", draft["id"], flush=True)
    sas = draft["fileUploadUrl"]
    if not re.match(r"^https://[a-z0-9]+\.blob\.core\.windows\.net/", sas):
        raise SystemExit("Destino de carga inesperado")
    for package in draft["applicationPackages"]:
        package["fileStatus"] = "PendingDelete"
    draft["applicationPackages"].append({"fileName": file.name, "fileStatus": "PendingUpload"})
    draft["targetPublishMode"] = "Immediate"
    api(path, "PUT", draft)
    request("Carga del MSIX", sas, "PUT",
            {"x-ms-blob-type": "BlockBlob", "Content-Type": "application/zip"}, archive.getvalue())
    api(path + "/commit", "POST")
    for _ in range(40):
        time.sleep(12)
        result = api(path + "/status")
        status = result["status"]
        print("Partner Center:", status, flush=True)
        if status in ("PreProcessing", "Certification", "Publishing", "Published", "Release"):
            return
        if status != "CommitStarted":
            raise SystemExit("Revisa el estado del envío en Partner Center")
    raise SystemExit("El envío sigue en proceso. Consulta Partner Center antes de reintentar.")


def run(api, mode):
    app = api()
    if app.get("packageIdentityName") != IDENTITY:
        raise SystemExit("El producto no corresponde a AstroSSH Desktop")
    print("Acceso a AstroSSH Desktop confirmado.")
    last = app.get("lastPublishedApplicationSubmission")
    if not last:
        raise SystemExit("Falta la primera publicación manual")
    previous = api("/submissions/" + last["id"])
    print("Versiones publicadas:", [p.get("version") for p in previous["applicationPackages"]])
    pending = bool(app.get("pendingApplicationSubmission"))
    print("Envío pendiente:", pending)
    if mode == "check":
        return
    if mode != "submit" or pending:
        raise SystemExit("No se modificará ningún envío pendiente. Revisa Partner Center.")
    submit(api, os.environ["STORE_TAG"], previous)


if __name__ == "__main__":
    run(connect(), sys.argv[1])
