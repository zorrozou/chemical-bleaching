// Run from the project root: node tests/models.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REACTIONS } from '../js/lab-data.js';
import { LESSONS } from '../js/lab-lesson.js';

// Read the display radii without requiring WebGL or a browser import map.
const optics = readFileSync(new URL('../js/optics.js', import.meta.url), 'utf8');
const radii = Object.fromEntries(Array.from(
  optics.matchAll(/(\w+):\s*\{[^{}]*?\bradius:\s*([\d.]+)/g), match => [match[1], Number(match[2])],
));
const pair = (a, b) => [a, b].sort().join('|');
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const oxidation = value => Number(value.replace('−', '-'));
const counts = {
  // Explicit atoms in the snapshots. The two sodium salts omit their counterions.
  naclo: { C: 16, H: 8, N: 2, O: 10, S: 2, Cl: 2 },
  h2o2: { C: 16, H: 14, N: 2, O: 6 },
  so2: { C: 19, N: 3, S: 1, O: 5, H: 6 },
  na2o2: { O: 8, H: 8 },
};
const netCharge = { naclo: -4, h2o2: 0, so2: 1, na2o2: -4 };
const transferred = { naclo: 4, h2o2: 4, so2: 0, na2o2: 2 };

// Check the displayed Lewis structures. Only the fuchsin scaffold has implicit H.
// Assign each heteronuclear bond to the more electronegative atom (Allen scale).
function ledger({ atoms, id }, scene) {
  const en = { H: 2.30, C: 2.544, S: 2.589, Cl: 2.869, N: 3.066, O: 3.610 };
  const valences = { H: [1], N: [3], C: [4], O: [1, 2, 3], S: [4, 6], Cl: [0, 1] };
  const os = {}, valence = {}, bonds = new Map();
  for (const atom of Object.keys(atoms)) {
    const hydrogens = /^f-\dn$/.test(atom) ? 2 : /^f-\dc[1245]$/.test(atom) ? 1 : 0;
    os[atom] = 0 - hydrogens;
    valence[atom] = hydrogens;
  }
  for (const [a, b, order = 1] of scene.bonds) {
    const key = pair(a, b);
    assert.ok(a !== b && atoms[a] && atoms[b] && !bonds.has(key) && [1, 2].includes(order), key);
    bonds.set(key, order);
    const shift = order * Math.sign(en[atoms[b]] - en[atoms[a]]);
    os[a] += shift;
    os[b] -= shift;
    valence[a] += order;
    valence[b] += order;
  }
  let charge = 0;
  for (const [atom, element] of Object.entries(atoms)) {
    const n = valence[atom];
    const cation = atom === 'f-center' && n === 3;
    assert.ok(cation || valences[element].includes(n), `${id}: valence of ${atom} = ${n}`);
    const formal = cation ? 1 : element === 'O' ? n - 2 : element === 'Cl' ? n - 1 : 0;
    os[atom] += formal;
    charge += formal;
  }
  assert.equal(charge, netCharge[id]);
  return { os, bond: (a, b) => bonds.get(pair(a, b)) ?? 0 };
}

// For synchronized interpolation, the relative position also follows a line.
// Check its closest point, including any overlap between animation frames.
function clearance(atoms, before, after) {
  let min = Infinity;
  for (const a of Object.keys(atoms)) for (const b of Object.keys(atoms)) {
    if (a >= b) continue;
    const start = subtract(before[a], before[b]);
    const delta = subtract(subtract(after[a], after[b]), start);
    const t = Math.max(0, Math.min(1, -dot(start, delta) / (dot(delta, delta) || 1)));
    const closest = start.map((v, i) => v + t * delta[i]);
    const gap = Math.hypot(...closest) - radii[atoms[a]] - radii[atoms[b]];
    assert.ok(gap > 0, `${a} and ${b} overlap at blend ${t}`);
    min = Math.min(min, gap);
  }
  return min;
}

assert.deepEqual(REACTIONS.map(r => r.id), Object.keys(counts));
for (const reaction of REACTIONS) {
  const { id, atoms, steps } = reaction;
  const names = Object.keys(atoms).sort();
  const actual = {};
  for (const symbol of Object.values(atoms)) actual[symbol] = (actual[symbol] ?? 0) + 1;
  assert.deepEqual(actual, counts[id]);
  assert.equal(steps.length, 4);
  let minGap = Infinity;
  const states = steps.map(({ scene, flows }, index) => {
    assert.deepEqual(Object.keys(scene.positions).sort(), names);
    for (const coords of Object.values(scene.positions)) assert.ok(coords.length === 3 && coords.every(Number.isFinite));
    for (const cue of LESSONS[id][index].focus?.flat() ?? []) assert.ok(atoms[cue], cue);
    for (const { from, to } of flows) for (const end of [from, to]) {
      for (const atom of end.atoms ?? [end]) assert.ok(atoms[atom], atom);
    }
    const previous = steps[Math.max(0, index - 1)].scene;
    minGap = Math.min(minGap, clearance(atoms, previous.positions, scene.positions));
    return ledger(reaction, scene);
  });
  const first = states[0], product = states[id === 'so2' ? 2 : 3];
  const changes = names.map(atom => product.os[atom] - first.os[atom]);
  assert.equal(changes.reduce((sum, d) => sum + d, 0), 0);
  assert.equal(changes.reduce((sum, d) => sum + Math.max(0, d), 0), transferred[id]);
  for (const badge of reaction.visual.badges) {
    assert.equal(first.os[badge.id], oxidation(badge.from));
    assert.equal(product.os[badge.id], oxidation(badge.to));
  }
  for (const track of reaction.tracks) {
    assert.deepEqual(track.change.split(' → ').map(oxidation), [first.os[track.id], product.os[track.id]]);
  }
  if (id === 'naclo' || id === 'h2o2') {
    // Distinguish indigo (C2=C2') from isoindigo, even though the formula is identical.
    const p = steps[0].scene.positions;
    assert.ok(p['l-n'][1] * p['r-n'][1] < 0);
    for (const [index, state] of states.entries()) {
      assert.equal(state.bond('l-c3', 'r-c3'), index < 3 ? 2 : 0);
      for (const side of ['l-', 'r-']) {
        const bond = (a, b) => state.bond(side + a, side + b);
        assert.equal(bond('c3', 'n'), 1);
        assert.equal(bond('c2', 'c3a'), 1);
        assert.equal(bond('c2', 'carbonyl'), 2);
        assert.equal(bond('c3', 'addedO'), index < 3 ? 0 : 2);
        assert.equal(bond('addedO', id === 'naclo' ? 'chlorine' : 'waterO'), index < 3 ? 1 : 0);
        if (id === 'naclo') assert.equal(bond('c5', 'sul'), 1);
        assert.equal(state.os[side + 'c3'], index < 3 ? 1 : 3);
      }
    }
  } else if (id === 'so2') {
    assert.deepEqual(states.map(s => s.bond('s-center', 'f-center')), [0, 0, 1, 0]);
    assert.deepEqual(states.map(s => s.bond('s-o3', 's-h3')), [1, 1, 0, 1]);
    assert.deepEqual(steps[1].scene, steps[3].scene);
    const p = steps[2].scene.positions;
    const arms = ['f-0c0', 'f-1c0', 'f-2c0', 's-center'].map(a => subtract(p[a], p['f-center']));
    for (const a of arms) for (const b of arms) if (a !== b) {
      assert.ok(Math.abs(dot(a, b) / (Math.hypot(...a) * Math.hypot(...b)) + 1 / 3) < 1e-6);
    }
  } else {
    assert.deepEqual(states.map(s => s.bond('a-o1', 'a-o2')), [1, 1, 1, 2]);
    assert.deepEqual(states.map(s => s.bond('b-o1', 'b-o2')), [1, 1, 1, 0]);
    assert.deepEqual(states[1].os, first.os);
    assert.deepEqual(steps[1].scene, steps[2].scene);
  }
  console.log(`${id}: charge ${netCharge[id]}, redox ${transferred[id]} e-, minimum clearance ${minGap.toFixed(3)}`);
}
