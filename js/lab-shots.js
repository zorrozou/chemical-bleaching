import { CLIPS } from './lab-clips.js?v=mandarin-2';

// Times are in chapters: 2.5 is the middle of the third chapter.
function lineTwo(reaction, chapter) {
  const clip = CLIPS[reaction][chapter];
  return clip.cue / clip.duration;
}

const nacloApproach = lineTwo('naclo', 1);
const nacloTransfer = lineTwo('naclo', 2);
const peroxideOxygen = lineTwo('h2o2', 1);
const peroxideTransfer = lineTwo('h2o2', 2);
const sulfurProton = lineTwo('so2', 1);
const sulfurFade = lineTwo('so2', 2);
const sulfurReturn = lineTwo('so2', 3);
const sodiumProton = lineTwo('na2o2', 1);
const sodiumTransfer = lineTwo('na2o2', 2);
const sodiumBubbles = lineTwo('na2o2', 3);

export const SHOTS = {
  naclo: [
    { at: 0, azimuth: -0.19, tilt: 0.21 },
    { at: 0.62, azimuth: -0.10, tilt: 0.10 },
    { at: 1.16, atoms: ['l-c3', 'r-c3'], zoom: 1.10, azimuth: 0.04, tilt: 0.07 },
    { at: 1 + Math.max(0.38, nacloApproach - 0.08), atoms: ['l-c3', 'r-c3'], azimuth: 0.14, tilt: 0.10 },
    { at: 1 + Math.min(0.85, nacloApproach + 0.28), atoms: ['l-chlorine', 'l-c3', 'r-c3', 'r-chlorine'], azimuth: 0.22, tilt: 0.15 },
    { at: 2.06, atoms: ['l-c3', 'r-c3'], zoom: 1.07, azimuth: 0.18, tilt: 0.07 },
    { at: 2 + Math.min(0.55, Math.max(0.29, nacloTransfer - 0.17)), atoms: ['l-c3', 'r-c3'], zoom: 1.13, azimuth: 0.07, tilt: 0.06 },
    { at: 2 + Math.max(0.60, Math.min(0.74, nacloTransfer + 0.08)), atoms: ['l-c3', 'l-chlorine'], flow: [2, 0, 'bead'], azimuth: -0.15, tilt: 0.19 },
    { at: 2.87, atoms: ['l-chlorine', 'l-addedO'], zoom: 1.05, azimuth: -0.27, tilt: 0.16 },
    { at: 3.27, atoms: ['l-c3', 'r-c3', 'l-addedO', 'r-addedO'], azimuth: -0.10, tilt: 0.09 },
    { at: 3.66, azimuth: 0.05, tilt: 0.15 },
    { at: 4, azimuth: 0.12, tilt: 0.18 },
  ],
  h2o2: [
    { at: 0, azimuth: 0.23, tilt: 0.23 },
    { at: 0.66, azimuth: 0.09, tilt: 0.14 },
    { at: 1.13, atoms: ['l-addedO', 'l-waterO'], zoom: 1.11, azimuth: -0.18, tilt: 0.17 },
    { at: 1 + Math.max(0.35, peroxideOxygen - 0.10), atoms: ['l-addedO', 'l-waterO'], azimuth: -0.24, tilt: 0.13 },
    { at: 1 + Math.min(0.86, peroxideOxygen + 0.23), atoms: ['l-c3', 'r-c3'], zoom: 1.11, azimuth: 0.04, tilt: 0.08 },
    { at: 2 + Math.min(0.56, Math.max(0.28, peroxideTransfer - 0.18)), atoms: ['l-c3', 'r-c3'], zoom: 1.12, azimuth: 0.14, tilt: 0.06 },
    { at: 2 + Math.max(0.62, Math.min(0.79, peroxideTransfer + 0.07)), atoms: ['r-c3', 'r-addedO', 'r-waterO'], flow: [2, 1, 'bead'], azimuth: 0.26, tilt: 0.15 },
    { at: 2.92, atoms: ['r-addedO', 'r-waterO'], zoom: 1.13, azimuth: 0.30, tilt: 0.16 },
    { at: 3.18, atoms: ['r-c3', 'r-addedO', 'r-waterO'], azimuth: 0.13, tilt: 0.15 },
    { at: 3.48, atoms: ['r-c3', 'r-addedO', 'r-waterO'], azimuth: -0.16, tilt: 0.11 },
    { at: 3.84, azimuth: -0.13, tilt: 0.21 },
    { at: 4, azimuth: -0.09, tilt: 0.23 },
  ],
  so2: [
    { at: 0, azimuth: -0.23, tilt: 0.24 },
    { at: 0.68, atoms: ['f-center', 'f-0c3', 'f-1c3', 'f-2c3'], azimuth: -0.13, tilt: 0.13 },
    { at: 0.89, atoms: ['f-center', 'f-0c3', 'f-1c3', 'f-2c3'], zoom: 1.07, azimuth: -0.09, tilt: 0.16 },
    { at: 1.20, atoms: ['s-center', 's-o3'], azimuth: 0.13, tilt: 0.20 },
    { at: 1 + Math.min(0.86, sulfurProton + 0.17), atoms: ['s-o3', 'w-o', 's-h4'], flow: [1, 0, 'bead'], azimuth: 0.29, tilt: 0.17 },
    { at: 2.11, atoms: ['s-center', 'f-center'], flow: [2, 0, 'bead'], azimuth: 0.10, tilt: 0.14 },
    { at: 2 + Math.min(0.71, sulfurFade + 0.15), atoms: ['s-center', 'f-center'], zoom: 1.13, azimuth: -0.15, tilt: 0.07 },
    { at: 2.95, atoms: ['s-center', 'f-center', 'f-0c3', 'f-1c3', 'f-2c3'], azimuth: -0.21, tilt: 0.13 },
    { at: 3.20, atoms: ['f-center', 's-center'], zoom: 1.08, azimuth: -0.09, tilt: 0.08 },
    { at: 3 + Math.max(0.42, sulfurReturn - 0.04), atoms: ['f-center', 's-center', 'f-0c3'], azimuth: 0.03, tilt: 0.14 },
    { at: 3.78, azimuth: 0.10, tilt: 0.19 },
    { at: 4, azimuth: 0.17, tilt: 0.23 },
  ],
  na2o2: [
    { at: 0, azimuth: 0.24, tilt: 0.24 },
    { at: 0.59, atoms: ['a-o1', 'a-o2', 'b-o1', 'b-o2'], azimuth: 0.11, tilt: 0.14 },
    { at: 0.87, atoms: ['a-o1', 'a-o2'], zoom: 1.05, azimuth: -0.14, tilt: 0.17 },
    { at: 1.20, atoms: ['a-w-o', 'a-w-h2', 'a-o1'], flow: [1, 0, 'bead'], azimuth: -0.25, tilt: 0.19 },
    { at: 1 + Math.min(0.86, sodiumProton + 0.22), atoms: ['a-o1', 'a-o2', 'a-w-h2', 'a-v-h1'], azimuth: -0.12, tilt: 0.07 },
    { at: 2.13, atoms: ['a-o1', 'a-o2'], zoom: 1.11, azimuth: -0.14, tilt: 0.11 },
    { at: 2 + Math.min(0.61, Math.max(0.37, sodiumTransfer - 0.05)), atoms: ['a-o2', 'b-o1'], flow: [2, 0, 'bead'], azimuth: 0.02, tilt: 0.19 },
    { at: 2 + Math.max(0.67, Math.min(0.88, sodiumTransfer + 0.27)), atoms: ['b-o1', 'b-o2'], zoom: 1.10, azimuth: 0.23, tilt: 0.12 },
    { at: 3.24, atoms: ['a-o1', 'a-o2', 'b-o1', 'b-o2'], azimuth: 0.10, tilt: 0.13 },
    { at: 3.48, atoms: ['a-o1', 'a-o2', 'b-o1', 'b-o2'], azimuth: -0.09, tilt: 0.17 },
    { at: 3.74, azimuth: -0.15, tilt: 0.20 },
    { at: 4, azimuth: -0.17, tilt: 0.24 },
  ],
};

// Camera dominance of the beaker; the stage still shows the molecular scene.
export const MACRO_SHOTS = {
  naclo: [[0, 1], [0.16, 0.96], [0.68, 0], [3.40, 0], [3.78, 0.69], [4, 0.23]],
  h2o2: [[0, 1], [0.19, 0.98], [0.73, 0], [3.54, 0], [3.82, 0.68], [4, 0.20]],
  so2: [
    [0, 1], [0.14, 0.96], [0.66, 0],
    [2 + Math.min(0.73, Math.max(0.56, sulfurFade + 0.06)), 0], [2.84, 0.63], [3.10, 0],
    [3 + Math.min(0.72, Math.max(0.47, sulfurReturn - 0.02)), 0], [3.79, 0.74], [4, 0.24],
  ],
  na2o2: [[0, 1], [0.18, 0.96], [0.69, 0], [3 + Math.min(0.72, Math.max(0.46, sodiumBubbles - 0.05)), 0], [3.80, 0.80], [4, 0.25]],
};
