"""Downloads the samples the music needs into the cache (never into the repository).

Both sources are CC0 1.0 (public domain), see README.md. The commits are pinned, and every file is
checked against the checksum git keeps of it.
"""

import hashlib
import json
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from rr_music.paths import CACHE

SAMPLES = CACHE / "samples"

SOURCES = {
    "VSCO-2-CE": (
        "440300901dfe9275fd84e0b7763af1f8443ae62e",
        [
            "Brass/F Horn/stac",
            "Brass/F Horn/sus",
            "Brass/Tenor Trombone/stac",
            "Brass/Tenor Trombone/sus",
            "Brass/Trumpet/stac",
            "Brass/Trumpet/sus",
            "Brass/Tuba/stac",
            "Brass/Tuba/sus",
            "Percussion/Timpani",
            "Percussion/Timpani/Rolls",
            "Strings/Cello Section/spic",
            "Strings/Cello Section/susvib",
            "Strings/Cello Section/trem",
            "Strings/Harp",
            "Strings/Solo Contrabass/Spic",
            "Strings/Solo Contrabass/SusVib",
            "Strings/Viola Section/spic",
            "Strings/Viola Section/susvib",
            "Strings/Viola Section/trem",
            "Strings/Violin Section/Spic",
            "Strings/Violin Section/Trem",
            "Strings/Violin Section/susVib",
            "VSCO 1 Percussion/drums/other/ethnic/giant/mallet",
            "VSCO 1 Percussion/drums/other/ethnic/giant/sticks",
            "VSCO 1 Percussion/drums/tenor/tenor_lower",
            "Woodwinds/Flute/susvib",
        ],
    ),
    "VCSL": (
        "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e",
        [
            "Idiophones/Struck Idiophones/Anvil",
            "Idiophones/Struck Idiophones/Clash Cymbals 1",
            "Idiophones/Struck Idiophones/Glockenspiel",
            "Idiophones/Struck Idiophones/Gong 1",
            "Idiophones/Struck Idiophones/Suspended Cymbal 1",
            "Idiophones/Struck Idiophones/Tubular Bells 1",
            "Membranophones/Struck Membranophones/Bass Drum 1",
            "Membranophones/Struck Membranophones/Bass Drum 2",
            "Membranophones/Struck Membranophones/Tom 1/Mallet",
        ],
    ),
}


def blob_sha(data: bytes) -> str:
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def fetch(job: tuple[str, str, str, str]) -> int:
    repo, commit, path, sha = job
    target = SAMPLES / repo / path
    if target.exists():
        return 0
    url = f"https://raw.githubusercontent.com/sgossner/{repo}/{commit}/{urllib.parse.quote(path)}"
    for attempt in range(4):
        try:
            data = urllib.request.urlopen(url, timeout=60).read()
            if blob_sha(data) != sha:
                raise OSError("wrong checksum")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
            return len(data)
        except OSError as error:
            if attempt == 3:
                raise SystemExit(f"{path}: {error}") from error
    return 0


def main() -> None:
    jobs = []
    for repo, (commit, folders) in SOURCES.items():
        url = f"https://api.github.com/repos/sgossner/{repo}/git/trees/{commit}?recursive=1"
        tree = json.load(urllib.request.urlopen(url, timeout=60))["tree"]
        for entry in tree:
            folder, _, name = entry["path"].rpartition("/")
            if folder in folders and name.lower().endswith(".wav"):
                jobs.append((repo, commit, entry["path"], entry["sha"]))
    with ThreadPoolExecutor(6) as pool:
        total = sum(pool.map(fetch, jobs))
    print(f"{len(jobs)} files, {total / 1e6:.0f} MB fetched", file=sys.stderr)


if __name__ == "__main__":
    main()
