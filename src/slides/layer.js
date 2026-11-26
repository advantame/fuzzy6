import * as THREE from 'three';

export function layer2d(owner, { w = 1920, h = 1080, x = 0, y = 0 } = {}) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false,
      side: THREE.DoubleSide, forceSinglePass: true }));
  mesh.rotation.x = Math.PI;
  mesh.position.set(x + w / 2, y + h / 2, 0);
  let painter;
  function repaint() {
    if (!painter) return;
    g.save();
    try {
      g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      g.clearRect(0, 0, w, h);
      painter(g, owner.state);
    } finally { g.restore(); }
    texture.needsUpdate = true;
  }
  function resize() {
    const width = Math.max(1, Math.round(w * owner.view.scale)), height = Math.max(1, Math.round(h * owner.view.scale));
    if (width === canvas.width && height === canvas.height) return;
    canvas.width = width; canvas.height = height;
    // The GPU copy has a fixed size; a resized canvas needs a new one, or the old
    // picture stays around the new, smaller one.
    texture.dispose();
    repaint();
  }
  owner.layers.push(resize);
  resize();
  mesh.draw = fn => { painter = fn; repaint(); return mesh; };
  return mesh;
}
