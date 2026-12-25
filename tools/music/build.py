"""Renders the music: `build.py menu battle final win lose [--preview] [--publish]`. See README.md."""

import argparse

from rr_music import produce


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pieces", nargs="*", default=list(produce.PIECES), help=", ".join(produce.PIECES))
    parser.add_argument("--groups", help="render only these groups again, e.g. choir,drums")
    parser.add_argument("--mix", action="store_true", help="keep the tracks, only mix again")
    parser.add_argument("--publish", action="store_true", help="encode and write files and manifest into the app")
    args = parser.parse_args()
    groups = set(args.groups.split(",")) if args.groups else None
    for piece in args.pieces or produce.PIECES:
        if not args.mix:
            produce.record(piece, groups)
        produce.master(piece)
    if args.publish:
        produce.publish()


if __name__ == "__main__":
    main()
