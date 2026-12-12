// Timeline expressed in chapters. Nothing here depends on wall clock time.
export function smooth(x, a = 0, b = 1) {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
export const chapterAt = (p) => Math.min(3, Math.floor(p));
export function changes(reaction, p) {
  const i = chapterAt(p),
    f = p - i;
  const sulfur = reaction.id === 'so2',
    soda = reaction.id === 'na2o2';
  const mix = smooth(f, 0.11, 0.82);
  const fade = smooth(p, 3.17, 3.81);
  const dye = sulfur ? 1 - smooth(p, 2.17, 2.81) + fade : 1 - fade;
  // Narrow the field of view in the continuous shot, then reveal the products.
  const close = smooth(p, 0.46, 1.18) - smooth(p, 1.26, 1.96);
  const detail = smooth(p, 1.65, 2.58) - smooth(p, 3.17, 3.91);
  const charge = smooth(f, 0.04, 0.24) * (1 - smooth(f, 0.88, 1));
  return { i, f, mix, sulfur, soda, dye, close, detail, charge };
}
export function pairKey(a, b) {
  return a < b ? a + '|' + b : b + '|' + a;
}
export function timeline(reaction) {
  return reaction.steps.map(({ scene, flows }, i) => {
    const prev = reaction.steps[Math.max(0, i - 1)].scene;
    const union = new Map();
    for (const [a, b, n = 1] of prev.bonds) union.set(pairKey(a, b), { a, b, from: n, to: 0 });
    for (const [a, b, n = 1] of scene.bonds) {
      const key = pairKey(a, b);
      if (!union.has(key)) union.set(key, { a, b, from: 0 });
      union.get(key).to = n;
    }
    return { prev: prev.positions, next: scene.positions, flows, pairs: [...union.values()] };
  });
}

// Retraction happens while atoms are still near each other. New bonds only
// grow once the new partners are in range. No rods spanning the whole stage.
export function bondState(pair, t) {
  const { from, to } = pair;
  const sever = 1 - smooth(t, 0.01, 0.34),
    join = smooth(t, 0.65, 0.99);
  if (!to) return { order: from, reach: sever, hot: -Math.sin(Math.PI * sever) };
  if (!from) return { order: to, reach: join, hot: Math.sin(Math.PI * join) };
  if (from === to) return { order: to, reach: 1, hot: 0 };
  return {
    order: from + (to - from) * smooth(t, 0.28, 0.72),
    reach: 1,
    hot: Math.sin(Math.PI * t) * Math.sign(to - from),
  };
}
export function secondsAt(clips, p) {
  const i = chapterAt(p);
  return clips[i].start + clips[i].duration * (p - i);
}
export function positionAt(clips, s) {
  let i = 3;
  while (i && s < clips[i].start) i--;
  return Math.max(0, Math.min(4, i + (s - clips[i].start) / clips[i].duration));
}
