import fs from "node:fs";

const FITS_PATH = "data/50mgc_catalog_short.fits";
const OUT_PATH = "src/galaxy-data.js";
const MPC_TO_MLY = 3.261563777;

function parseHeader(buffer, offset) {
  const cards = [];
  let cursor = offset;
  let foundEnd = false;

  while (!foundEnd) {
    const block = buffer.subarray(cursor, cursor + 2880).toString("ascii");
    for (let i = 0; i < 2880; i += 80) {
      const card = block.slice(i, i + 80);
      cards.push(card);
      if (card.startsWith("END")) {
        foundEnd = true;
        break;
      }
    }
    cursor += 2880;
  }

  const values = {};
  for (const card of cards) {
    const key = card.slice(0, 8).trim();
    if (card[8] !== "=") continue;
    let raw = card.slice(10, 30).trim();
    if (raw.startsWith("'")) raw = raw.slice(1, raw.lastIndexOf("'")).trim();
    values[key] = raw;
  }

  return { values, nextOffset: cursor };
}

function fitsString(buffer, offset, length) {
  return buffer
    .subarray(offset, offset + length)
    .toString("ascii")
    .replace(/\0/g, "")
    .trim();
}

function validNumber(value) {
  return Number.isFinite(value) && Math.abs(value) < 1e100 ? value : null;
}

function tTypeCategory(tType, bestType) {
  if (tType === null) {
    if (bestType === "early") return { category: "early-type galaxy", family: "early" };
    if (bestType === "late") return { category: "late-type galaxy", family: "late" };
    return { category: "unclassified galaxy", family: "unknown" };
  }
  if (tType <= -3.5) return { category: "elliptical galaxy", family: "elliptical" };
  if (tType <= 0) return { category: "lenticular galaxy", family: "lenticular" };
  if (tType < 4) return { category: "early spiral galaxy", family: "spiral" };
  if (tType < 8) return { category: "late spiral galaxy", family: "spiral" };
  if (tType < 10) return { category: "irregular galaxy", family: "irregular" };
  return { category: "dwarf irregular galaxy", family: "irregular" };
}

function hubbleLabel(tType) {
  if (tType === null) return "unknown";
  if (tType <= -5) return "E";
  if (tType <= -3) return "E/S0";
  if (tType <= 0) return "S0";
  if (tType <= 1) return "Sa";
  if (tType <= 3) return "Sb";
  if (tType <= 5) return "Sc";
  if (tType <= 7) return "Sd";
  if (tType <= 9) return "Irr";
  return "dIrr";
}

function cartesian(raDeg, decDeg, distanceMpc) {
  const ra = (raDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const cosDec = Math.cos(dec);
  return {
    xMpc: distanceMpc * cosDec * Math.cos(ra),
    yMpc: distanceMpc * cosDec * Math.sin(ra),
    zMpc: distanceMpc * Math.sin(dec),
  };
}

const buffer = fs.readFileSync(FITS_PATH);
const primary = parseHeader(buffer, 0);
const table = parseHeader(buffer, primary.nextOffset);
const rowLength = Number(table.values.NAXIS1);
const rowCount = Number(table.values.NAXIS2);
const dataOffset = table.nextOffset;

const rows = [];
for (let row = 0; row < rowCount; row += 1) {
  const offset = dataOffset + row * rowLength;
  const name = fitsString(buffer, offset, 29);
  const ra = validNumber(buffer.readDoubleBE(offset + 29));
  const dec = validNumber(buffer.readDoubleBE(offset + 37));
  const velocity = validNumber(buffer.readDoubleBE(offset + 45));
  const tType = validNumber(buffer.readDoubleBE(offset + 53));
  const bestType = fitsString(buffer, offset + 61, 6).toLowerCase() || "notype";
  const distanceMpc = validNumber(buffer.readDoubleBE(offset + 67));
  const distanceErrorMpc = validNumber(buffer.readDoubleBE(offset + 75));
  const logMass = validNumber(buffer.readDoubleBE(offset + 83));
  const logMassError = validNumber(buffer.readDoubleBE(offset + 91));
  const logMassSource = fitsString(buffer, offset + 99, 64);

  if (!name || ra === null || dec === null || distanceMpc === null || distanceMpc <= 0) continue;

  const type = tTypeCategory(tType, bestType);
  const coords = cartesian(ra, dec, distanceMpc);
  rows.push({
    id: `gal-${row}`,
    name,
    ra,
    dec,
    distanceMpc,
    distanceMly: distanceMpc * MPC_TO_MLY,
    distanceErrorMpc,
    velocity,
    tType,
    hubbleType: hubbleLabel(tType),
    bestType,
    category: type.category,
    family: type.family,
    logMass,
    logMassError,
    logMassSource,
    ...coords,
  });
}

const galaxies = rows
  .sort((a, b) => a.distanceMpc - b.distanceMpc)
  .slice(0, 2000)
  .map((galaxy, index) => ({
    ...galaxy,
    rank: index + 1,
    ra: Number(galaxy.ra.toFixed(5)),
    dec: Number(galaxy.dec.toFixed(5)),
    distanceMpc: Number(galaxy.distanceMpc.toFixed(4)),
    distanceMly: Number(galaxy.distanceMly.toFixed(4)),
    distanceErrorMpc: galaxy.distanceErrorMpc === null ? null : Number(galaxy.distanceErrorMpc.toFixed(4)),
    xMpc: Number(galaxy.xMpc.toFixed(4)),
    yMpc: Number(galaxy.yMpc.toFixed(4)),
    zMpc: Number(galaxy.zMpc.toFixed(4)),
    velocity: galaxy.velocity === null ? null : Number(galaxy.velocity.toFixed(1)),
    tType: galaxy.tType === null ? null : Number(galaxy.tType.toFixed(2)),
    logMass: galaxy.logMass === null ? null : Number(galaxy.logMass.toFixed(3)),
    logMassError: galaxy.logMassError === null ? null : Number(galaxy.logMassError.toFixed(3)),
  }));

const familyCounts = galaxies.reduce((counts, galaxy) => {
  counts[galaxy.category] = (counts[galaxy.category] || 0) + 1;
  return counts;
}, {});

const metadata = {
  generatedAt: new Date().toISOString(),
  count: galaxies.length,
  sourceRows: rows.length,
  maxDistanceMpc: Math.max(...galaxies.map((galaxy) => galaxy.distanceMpc)),
  maxDistanceMly: Math.max(...galaxies.map((galaxy) => galaxy.distanceMly)),
  familyCounts,
  sources: [
    "50 Mpc Galaxy Catalog: https://github.com/davidohlson/50MGC",
    "Ohlson et al. 2024, AJ, 167, 31: https://cdsarc.cds.unistra.fr/viz-bin/ReadMe/J/AJ/167/31",
  ],
};

fs.writeFileSync(
  OUT_PATH,
  `export const metadata = ${JSON.stringify(metadata, null, 2)};\n\nexport const galaxies = ${JSON.stringify(galaxies, null, 2)};\n`,
);

console.log(`Wrote ${galaxies.length} nearest galaxies to ${OUT_PATH}`);
console.log(familyCounts);
