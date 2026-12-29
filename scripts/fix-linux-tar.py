"""Reescribe un tar.gz de Linux generado en Windows para restaurar los permisos.

Uso:
  python scripts/fix-linux-tar.py release/lucerna-0.1.0.tar.gz
  python scripts/fix-linux-tar.py release
"""
import glob
import os
import sys
import tarfile

EXECUTABLES = {"lucerna", "chrome_crashpad_handler", "instalar.sh"}
SETUID = {"chrome-sandbox"}


def resolve(path: str) -> str:
    if os.path.isdir(path):
        candidates = glob.glob(os.path.join(path, "lucerna-*.tar.gz"))
        if not candidates:
            raise SystemExit(f"No hay tar.gz de Lucerna en: {path}")
        return max(candidates, key=os.path.getmtime)
    return path


def main(path: str) -> None:
    path = resolve(path)
    tmp = path + ".tmp"
    with tarfile.open(path, "r:gz") as src, tarfile.open(tmp, "w:gz") as dst:
        for member in src:
            base = os.path.basename(member.name)
            if member.isdir():
                member.mode = 0o755
            elif member.isfile():
                if base in SETUID:
                    member.mode = 0o4755
                elif base in EXECUTABLES:
                    member.mode = 0o755
                else:
                    member.mode = 0o644
            data = src.extractfile(member) if member.isfile() else None
            dst.addfile(member, data)

    os.replace(tmp, path)
    print(f"Permisos corregidos: {path}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
