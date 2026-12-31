// Shared lightweight registry of near-path flower heads (both 3D mesh & PhotoFlowers)
// so butterflies, bees, and hiding rabbits share live wind-matched targets.
const buckets = {
  mesh: [],
  photo: [],
};

let combined = [];

function rebuild() {
  combined = [...buckets.mesh, ...buckets.photo];
}

export function setFlowerAnchors(anchors, bucket = 'mesh') {
  buckets[bucket] = Array.isArray(anchors) ? anchors : [];
  rebuild();
}

export function getFlowerAnchors() {
  return combined;
}
