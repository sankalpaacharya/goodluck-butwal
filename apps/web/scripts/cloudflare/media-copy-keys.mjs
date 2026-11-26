import { createHash } from "node:crypto";

function legacyKey(asset) {
  if (!asset || !["image", "video"].includes(asset.resourceType)
    || typeof asset.publicId !== "string" || !asset.publicId
    || typeof asset.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(asset.sha256)) {
    throw new Error("Invalid media asset identity or digest");
  }
  return `originals/${asset.resourceType}/${asset.sha256}`;
}

function distinctKey(asset, legacy) {
  return `${legacy}-${createHash("sha256").update(asset.publicId).digest("hex")}`;
}

export function originalKey(asset) {
  const legacy = legacyKey(asset);
  if (!Object.hasOwn(asset, "destinationOriginalKey")) return legacy;
  if (asset.destinationOriginalKey !== distinctKey(asset, legacy)) {
    throw new Error("Unexpected destination original key");
  }
  return asset.destinationOriginalKey;
}

export function prepareMediaKeys(assets) {
  if (!Array.isArray(assets)) throw new Error("Media assets must be an array");
  const identities = new Set();
  const counts = new Map();
  for (const asset of assets) {
    const key = legacyKey(asset);
    const identity = JSON.stringify([asset.resourceType, asset.publicId]);
    if (identities.has(identity)) throw new Error("Duplicate media asset identity");
    identities.add(identity);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return assets.map((asset) => {
    const legacy = legacyKey(asset);
    if (counts.get(legacy) === 1) {
      if (Object.hasOwn(asset, "destinationOriginalKey")) throw new Error("Unexpected key pin for an unshared original");
      return { ...asset };
    }
    const key = distinctKey(asset, legacy);
    if (Object.hasOwn(asset, "destinationOriginalKey") && asset.destinationOriginalKey !== key) {
      throw new Error("Unexpected destination original key");
    }
    return { ...asset, destinationOriginalKey: key };
  });
}
