// Written by scripts/photos/export.mjs from photos/exports.json. Do not edit: change the export and run `npm run photos`.

export type Photo = {
  /** One file, for anything that does not read srcSet. */
  src: string;
  /** Every width, for the srcSet attribute. The slot gives its own sizes. */
  srcSet: string;
  /** Pixel size of the widest file. Its shape holds the room before the bytes arrive. */
  width: number;
  height: number;
  /** A flat colour for the slot while the file loads. null for a cut-out: it has no ground. */
  hold: string | null;
  /** Where the subject sits, for object-position when the slot cuts the photo. */
  position: string;
  cutout: boolean;
  alt: string;
};

export const PHOTOS = {
  "garden": {
    src: "/images/p/garden-800.b70acd8291.webp",
    srcSet: "/images/p/garden-240.39b068972d.webp 240w, /images/p/garden-416.77f02e2219.webp 416w, /images/p/garden-800.b70acd8291.webp 800w",
    width: 800,
    height: 800,
    hold: "#5f6457",
    position: "50% 50%",
    cutout: false,
    alt: "",
  },
  "hands": {
    src: "/images/p/hands-800.6933bd2054.webp",
    srcSet: "/images/p/hands-240.9b7d6433cc.webp 240w, /images/p/hands-420.016e05eb5b.webp 420w, /images/p/hands-800.6933bd2054.webp 800w",
    width: 800,
    height: 800,
    hold: "#8e4941",
    position: "50% 50%",
    cutout: false,
    alt: "Ripe red coffee cherry held in a farmer's two cupped hands.",
  },
  "heap": {
    src: "/images/p/heap-768.7013fc6078.webp",
    srcSet: "/images/p/heap-256.c95c435263.webp 256w, /images/p/heap-512.5fac5d7335.webp 512w, /images/p/heap-768.7013fc6078.webp 768w",
    width: 768,
    height: 586,
    hold: null,
    position: "50% 50%",
    cutout: true,
    alt: "",
  },
  "branch": {
    src: "/images/p/branch-640.900dc88fb6.webp",
    srcSet: "/images/p/branch-320.2d1bea8928.webp 320w, /images/p/branch-640.900dc88fb6.webp 640w, /images/p/branch-960.b037d8154a.webp 960w",
    width: 960,
    height: 933,
    hold: null,
    position: "50% 50%",
    cutout: true,
    alt: "",
  },
  "seedling": {
    src: "/images/p/seedling-640.01a43a55f4.webp",
    srcSet: "/images/p/seedling-200.c4b4f77326.webp 200w, /images/p/seedling-400.4c1bbb8de2.webp 400w, /images/p/seedling-640.01a43a55f4.webp 640w",
    width: 640,
    height: 1469,
    hold: null,
    position: "50% 50%",
    cutout: true,
    alt: "",
  },
  "hills": {
    src: "/images/p/hills-640.5b60e342fb.webp",
    srcSet: "/images/p/hills-240.790b79f745.webp 240w, /images/p/hills-480.fc4c103820.webp 480w, /images/p/hills-640.5b60e342fb.webp 640w, /images/p/hills-864.86d6fecae0.webp 864w",
    width: 864,
    height: 1080,
    hold: "#727177",
    position: "50% 50%",
    cutout: false,
    alt: "",
  },
  "basket": {
    src: "/images/p/basket-420.4704171b44.webp",
    srcSet: "/images/p/basket-240.5bcd5205ec.webp 240w, /images/p/basket-420.4704171b44.webp 420w",
    width: 420,
    height: 420,
    hold: "#b88c58",
    position: "50% 50%",
    cutout: false,
    alt: "",
  },
  "cluster": {
    src: "/images/p/cluster-420.608d38a9f5.webp",
    srcSet: "/images/p/cluster-240.722a8d74ce.webp 240w, /images/p/cluster-420.608d38a9f5.webp 420w",
    width: 420,
    height: 420,
    hold: "#a69a61",
    position: "50% 50%",
    cutout: false,
    alt: "",
  },
} as const satisfies Record<string, Photo>;

export type PhotoId = keyof typeof PHOTOS;

/** One line of the credits page for each photograph that is shipped, in the order of the register. */
export type Credit = {
  title: string;
  author: string;
  source: string;
  sourcePage: string;
  licence: string;
  licenceUrl: string | null;
  /** The licence asks for the author to be named. The page names every author all the same. */
  required: boolean;
  /** What was done to the photograph, as the licences ask to be stated. */
  changes: string;
};

export const CREDITS: readonly Credit[] = [
  {
    "title": "Coffee beans in a farmer's hands",
    "author": "Jameswasswa",
    "source": "Wikimedia Commons",
    "sourcePage": "https://commons.wikimedia.org/wiki/File:Coffee_beans_in_a_farmer%27s_hands.jpg",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    "required": true,
    "changes": "cropped to a square"
  },
  {
    "title": "Ripe Ugandan coffee 3",
    "author": "Denis Kasozi",
    "source": "Wikimedia Commons",
    "sourcePage": "https://commons.wikimedia.org/wiki/File:Ripe_Ugandan_coffee_3.jpg",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    "required": true,
    "changes": "background removed, cropped"
  },
  {
    "title": "Ripe Ugandan coffee 4",
    "author": "Denis Kasozi",
    "source": "Wikimedia Commons",
    "sourcePage": "https://commons.wikimedia.org/wiki/File:Ripe_Ugandan_coffee_4.jpg",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    "required": true,
    "changes": "cropped to a square"
  },
  {
    "title": "Well dry coffee beans in a locally woven basket",
    "author": "Jameswasswa",
    "source": "Wikimedia Commons",
    "sourcePage": "https://commons.wikimedia.org/wiki/File:Well_dry_coffee_beans_in_a_locally_woven_basket.jpg",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    "required": true,
    "changes": "cropped to a square"
  },
  {
    "title": "Coffee seedlings ready for planting 02",
    "author": "Geossegawa",
    "source": "Wikimedia Commons",
    "sourcePage": "https://commons.wikimedia.org/wiki/File:Coffee_seedlings_ready_for_planting_02.jpg",
    "licence": "CC BY 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
    "required": true,
    "changes": "background removed, cropped"
  },
  {
    "title": "Coffee and banana plantation in Uganda",
    "author": "Kateregga1",
    "source": "Wikimedia Commons",
    "sourcePage": "https://commons.wikimedia.org/wiki/File:Coffee_and_banana_plantation_in_Uganda.jpg",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    "required": true,
    "changes": "cropped to a square"
  },
  {
    "title": "Landscape near Sipi Falls in Kapchorwa",
    "author": "Kateregga1",
    "source": "Wikimedia Commons",
    "sourcePage": "https://commons.wikimedia.org/wiki/File:Landscape_near_Sipi_Falls_in_Kapchorwa.jpg",
    "licence": "CC BY-SA 4.0",
    "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
    "required": true,
    "changes": "cropped to an upright shape"
  },
  {
    "title": "Coffee cherries on a branch",
    "author": "tristantan",
    "source": "Pixabay",
    "sourcePage": "https://pixabay.com/photos/coffee-harvest-agriculture-beans-6526354/",
    "licence": "Pixabay Content License",
    "licenceUrl": "https://pixabay.com/service/license-summary/",
    "required": false,
    "changes": "background removed, cropped"
  }
];
