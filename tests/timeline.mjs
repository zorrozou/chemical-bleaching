// Run with node tests/timeline.mjs. No WebGL, audio device or wall clock needed.
import assert from 'node:assert/strict';
import { REACTIONS } from '../js/lab-data.js';
import { CLIPS } from '../js/lab-clips.js';
import { bondState, changes, chapterAt, pairKey, positionAt, secondsAt, timeline } from '../js/choreography.js';

const near = (a, b, tolerance = 1e-10) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} differs from ${b} by more than ${tolerance}`);
const unit = x => assert.ok(x >= 0 && x <= 1, `${x} outside [0, 1]`);
const lerp = (a, b, t) => a.map((v, axis) => v + t * (b[axis] - v));

function checkClock(id) {
  const clips = CLIPS[id];
  assert.equal(clips.length, 4);
  let end = 0, maxError = 0;
  for (const [i, { start, duration, cue }] of clips.entries()) {
    near(start, end);
    assert.ok(duration > 0 && cue > 0 && cue < duration);
    end = start + duration;
    assert.equal(positionAt(clips, start), i);
    near(secondsAt(clips, i + cue / duration), start + cue);
    // Include half-steps of p.toFixed(4), especially just before a chapter cut.
    const offsets = [0, .000049, .00005, ...Array.from({ length: 799 }, (_, j) => (j + 1) / 800), .99995, .999951];
    let previous = -Infinity;
    for (const f of offsets) {
      const p = i + f, seconds = secondsAt(clips, p);
      assert.equal(chapterAt(p), i);
      assert.ok(seconds > previous);
      previous = seconds;
      near(seconds, start + f * duration);
      near(positionAt(clips, seconds), p);
      const query = new URLSearchParams({ r: id, p: p.toFixed(4) });
      const read = Number(new URLSearchParams(query.toString()).get('p'));
      near(read, p, .00005 + 1e-12);
      const error = Math.abs(secondsAt(clips, read) - seconds);
      assert.ok(error <= .00005 * duration + 1e-12);
      maxError = Math.max(maxError, error);
    }
  }
  assert.equal(chapterAt(4), 3);
  near(secondsAt(clips, 4), end);
  near(positionAt(clips, end), 4);
  assert.equal(positionAt(clips, -1), 0);
  assert.equal(positionAt(clips, end + 1), 4);
  return maxError;
}

function checkBonds({ pairs, prev, next }, before, after) {
  // Use an independent undirected key to catch reversed or duplicate entries.
  const bonds = scene => new Map(scene.bonds.map(([a, b, n = 1]) => [[a, b].sort().join('|'), n]));
  const from = bonds(before), to = bonds(after);
  const unseen = new Set([...from.keys(), ...to.keys()]);
  for (const pair of pairs) {
    const { a, b } = pair, key = pairKey(a, b);
    assert.equal(key, pairKey(b, a));
    assert.ok(unseen.delete(key), key);
    assert.deepEqual([pair.from, pair.to], [from.get(key) ?? 0, to.get(key) ?? 0]);
    const sign = Math.sign(pair.to - pair.from);
    let last = pair.from, lastHot = 0, peak = 0;
    for (let j = 0; j <= 100; j++) {
      const t = j / 100, { order, reach, hot } = bondState(pair, t);
      unit(reach);
      unit(Math.abs(hot));
      assert.ok(hot * sign >= 0);
      near(hot, lastHot, .15);
      lastHot = hot;
      peak = Math.max(peak, Math.abs(hot));
      const visible = order * reach;
      near(visible, last, .1);
      if (!j) near(visible, pair.from);
      if (j === 0 || j === 100) near(hot, 0);
      if (!sign) near(visible, pair.from);
      else assert.ok((visible - last) * sign >= -1e-12, key);
      last = visible;
      if (pair.from && pair.to) assert.equal(reach, 1);
      else if ((!pair.to && t >= .5) || (!pair.from && t <= .5)) assert.equal(reach, 0);
      // The two half-rods together must stay within one model unit as atoms move.
      const A = lerp(prev[a], next[a], t), B = lerp(prev[b], next[b], t);
      assert.ok(reach * Math.hypot(...A.map((v, axis) => v - B[axis])) < 1, key);
    }
    near(last, pair.to);
    assert.ok(sign ? peak > .99 : peak === 0);
  }
  assert.equal(unseen.size, 0);
}

// Chapter-local mix resets to zero. Compare the rendered pose, not the raw mix.
function pose(reaction, stages, p) {
  const { i, mix, dye, close, detail, charge } = changes(reaction, p);
  const { prev, next, pairs } = stages[i];
  const atoms = Object.keys(reaction.atoms).flatMap(id => lerp(prev[id], next[id], mix));
  const bonds = pairs.map(pair => {
    const { order, reach } = bondState(pair, mix);
    return [pairKey(pair.a, pair.b), order * reach];
  }).filter(([, n]) => n > 0).sort();
  return { atoms, bonds, dye, close, detail, charge };
}

for (const reaction of REACTIONS) {
  const { id, steps, atoms } = reaction, original = structuredClone(reaction);
  const maxError = checkClock(id), stages = timeline(reaction);
  assert.equal(stages.length, 4);
  const colors = id === 'so2' ? [1, 1, 1, 0, 1] : [1, 1, 1, 1, 0];
  for (const [i, stage] of stages.entries()) {
    const before = steps[Math.max(0, i - 1)].scene, after = steps[i].scene;
    assert.deepEqual(stage.prev, before.positions);
    assert.deepEqual(stage.next, after.positions);
    assert.deepEqual(Object.keys(stage.next).sort(), Object.keys(atoms).sort());
    assert.deepEqual(stage.flows, steps[i].flows);
    checkBonds(stage, before, after);
    if (i) {
      const cut = pose(reaction, stages, i);
      for (const delta of [-1e-7, 1e-7]) {
        const { atoms, bonds, ...effects } = pose(reaction, stages, i + delta);
        assert.deepEqual(bonds, cut.bonds);
        atoms.forEach((x, j) => near(x, cut.atoms[j]));
        for (const [name, x] of Object.entries(effects)) near(x, cut[name], 1e-6);
      }
    }
    let previous = changes(reaction, i);
    assert.equal(previous.dye, colors[i]);
    assert.equal(previous.mix, 0);
    assert.equal(previous.charge, 0);
    for (let j = 1; j < 200; j++) {
      const state = changes(reaction, i + j / 200);
      const { mix, charge, dye } = state;
      for (const name of ['mix', 'charge', 'dye', 'close', 'detail']) {
        unit(state[name]);
        near(state[name], previous[name], .07);
      }
      assert.ok(mix >= previous.mix);
      assert.ok(j <= 100 ? charge >= previous.charge : charge <= previous.charge);
      if (j === 100) assert.equal(charge, 1);
      if (colors[i] === colors[i + 1]) assert.equal(dye, colors[i]);
      else assert.ok((dye - previous.dye) * (colors[i + 1] - colors[i]) >= 0);
      previous = state;
    }
    assert.equal(previous.dye, colors[i + 1]);
    assert.equal(previous.mix, 1);
  }
  assert.equal(changes(reaction, 1.2).close, 1);
  assert.equal(changes(reaction, 3).detail, 1);
  const end = changes(reaction, 4);
  assert.deepEqual([end.mix, end.charge, end.dye, end.close, end.detail], [1, 0, colors[4], 0, 0]);
  assert.deepEqual(reaction, original);
  console.log(`${id}: 4 chapters, maximum URL timing error ${(maxError * 1000).toFixed(5)} ms`);
}
