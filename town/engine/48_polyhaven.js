// ---- Poly Haven models (free, CC0): const chair = await poly('ArmChair_01', { at: [x, y, z], ry, size: 4, res: '1k', parent }) ----
// size = longest side in studs (default: real size x 3 studs per metre). The model stands on at[1], centred on at x/z. Find ids with the polyhaven_search tool.
const polyCache = new Map();
async function polyLoad(id, res) {
  const r = await fetch('https://api.polyhaven.com/files/' + encodeURIComponent(id)); if (!r.ok) throw new Error('Poly Haven: unknown asset "' + id + '"');
  const f = await r.json(), e = (f.gltf && (f.gltf[res] || f.gltf['1k']) || {}).gltf; if (!e) throw new Error('Poly Haven: "' + id + '" is not a model');
  const inc = Object.entries(e.include || {}), mgr = new THREE.LoadingManager();
  mgr.setURLModifier(u => { const hit = inc.find(([p]) => decodeURI(u).endsWith(p)); return hit ? hit[1].url : u; });
  return (await new GLTFLoader(mgr).loadAsync(e.url)).scene;
}
async function poly(id, o = {}) {
  const k = id + '|' + (o.res || '1k'); if (!polyCache.has(k)) polyCache.set(k, polyLoad(id, o.res || '1k'));
  const model = (await polyCache.get(k)).clone(true), bb = new THREE.Box3().setFromObject(model), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  model.position.set(-c.x, -bb.min.y, -c.z); model.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  const g = new THREE.Group(); g.add(model); g.scale.setScalar(o.size ? o.size / (Math.max(sz.x, sz.y, sz.z) || 1) : 3);
  g.position.set(...(o.at || [0, 0, 0])); g.rotation.y = o.ry || 0; (o.parent || scene).add(g); return g;
}
