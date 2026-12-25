"""Where things lie. Samples and renderings stay outside the repository."""

import os
from pathlib import Path

CACHE = Path(os.environ.get("RR_MUSIC_CACHE", Path.home() / ".cache" / "rr-music"))
REPO = Path(__file__).resolve().parents[3]
WEB = REPO / "apps" / "web"
