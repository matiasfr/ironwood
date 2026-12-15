"""Project-local offline art entry point. Nothing here is needed by Vite."""
from pathlib import Path
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / ".local"
PLANNER = LOCAL / "planner"
REVISION = "66352363ba101004d0d538bbc868c8fd72385903"  # 0.2.2
ENV = LOCAL / "art-venv"
PYTHON = ENV / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")


def check_pin():
    if not PYTHON.exists() or not (PLANNER / ".git").exists():
        raise SystemExit("Run npm run art:setup first.")
    current = subprocess.check_output(["git", "-C", PLANNER, "rev-parse", "HEAD"], text=True)
    if current.strip() != REVISION:
        raise SystemExit(f"Expected Planner {REVISION} in {PLANNER}.")
    subprocess.run(["git", "-C", PLANNER, "diff", "--exit-code", "HEAD", "--", "planner"], check=True)


def setup():
    LOCAL.mkdir(exist_ok=True)
    if not PLANNER.exists():
        subprocess.run(["git", "clone", "--no-checkout", "https://github.com/wrong-nebula/planner.git", PLANNER], check=True)
        subprocess.run(["git", "-C", PLANNER, "switch", "--detach", REVISION], check=True)
    if not PYTHON.exists():
        venv.create(ENV, with_pip=True)
    check_pin()
    subprocess.run([PYTHON, "-m", "pip", "install", "--disable-pip-version-check", "-r",
                    ROOT / "tools/art-requirements.txt"], check=True)


if __name__ == "__main__":
    if sys.argv[1:] == ["setup"]:
        setup()
    else:
        check_pin()
        sys.exit(subprocess.call([PYTHON, ROOT / "tools/bake_table.py", *sys.argv[1:]], cwd=ROOT))
