"""Remove the background from a photograph with rembg.

Usage (from frontend/, with the Python environment described in photos/README.md):

    python -I scripts/photos/cut.py <in.jpg> <out.png> [--matting] [--model NAME]

The model is always named. rembg's own default (bria-rmbg) is a 977 MB download under a
non-commercial licence, so it must never be picked by leaving the name out.

--matting  uses alpha matting instead of colour decontamination. Try it when an edge is
           fuzzy (jute fibre, fine roots). It is slower and can fail on some photos.

The result is a raw PNG. Run it through clean-cutout.cjs before it is used anywhere.
"""

import argparse

from PIL import Image
from rembg import new_session, remove

MODEL = "isnet-general-use"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("target")
    parser.add_argument("--model", default=MODEL)
    parser.add_argument("--matting", action="store_true")
    args = parser.parse_args()

    session = new_session(args.model)
    image = Image.open(args.source).convert("RGB")
    if args.matting:
        result = remove(
            image,
            session=session,
            alpha_matting=True,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=10,
            alpha_matting_erode_size=10,
        )
    else:
        result = remove(image, session=session)
    result.save(args.target)
    print(f"cut {args.source} to {args.target} with {args.model}")


if __name__ == "__main__":
    main()
