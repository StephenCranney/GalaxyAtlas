# 2,000-Galaxy 3D Atlas

An interactive Three.js atlas of the nearby extragalactic volume. It shows the nearest 2,000 galaxies from the 50 Mpc Galaxy Catalog using catalog RA, Dec, and best-distance estimates converted into 3D Cartesian coordinates.

## Features

- Real 3D positions in megaparsecs.
- Radius filtering from 1 Mpc through the farthest galaxy in the sample.
- Clickable galaxy-type filters for elliptical, lenticular, spiral, irregular, early-type, late-type, and unclassified galaxies.
- Galaxy sprites with distinct visual styles for the major morphology families.
- Search and click inspection for galaxy name, distance, morphology, Hubble type, sky coordinates, 3D coordinates, and stellar mass estimate.

## Run

No dependency install is required because Three.js is vendored.

```sh
node scripts/server.mjs
```

Open:

```txt
http://localhost:4174
```

## Data

The app data is generated into `src/galaxy-data.js` from:

- `data/50mgc_catalog_short.fits`

Regenerate:

```sh
node scripts/build-galaxy-data.mjs
```

Sources:

- 50 Mpc Galaxy Catalog: https://github.com/davidohlson/50MGC
- Ohlson et al. 2024, AJ, 167, 31: https://cdsarc.cds.unistra.fr/viz-bin/ReadMe/J/AJ/167/31
