// Shared lightweight registry of real 3D flower head positions so butterflies
// can pick actual blooms to approach, land on, rest, and sway with.
const registry = {
  anchors: [],
};

export function setFlowerAnchors(list) {
  registry.anchors = list;
}

export function getFlowerAnchors() {
  return registry.anchors;
}
