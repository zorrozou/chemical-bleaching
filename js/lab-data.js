const oxidationState = {
  label: 'IUPAC · 氧化态定义',
  url: 'https://goldbook.iupac.org/terms/view/O04365',
};

const role = (role, name, detail, tone = 'neutral') => ({ role, name, detail, tone });
const entry = (label, change, detail, tone = 'neutral') => ({ label, change, detail, tone });
const label = (text, x, y, tone = 'neutral') => ({ text, at: [x, y, 0], tone });

function molecule(positions, bonds) {
  return { positions, bonds };
}

function scene(parts, labels) {
  return {
    positions: Object.assign({}, ...parts.map(part => part.positions)),
    bonds: parts.flatMap(part => part.bonds),
    labels,
  };
}

function step(title, caption, detail, equation, scene, flows = []) {
  return { title, caption, detail, equation, scene, flows };
}

function namedAtoms(ids, symbol) {
  return Object.fromEntries(ids.map(id => [id, symbol]));
}

function translated(prefix, origin, coordinates, bonds) {
  return molecule(
    Object.fromEntries(Object.entries(coordinates).map(([id, position]) => [
      prefix + id,
      origin.map((value, axis) => value + position[axis]),
    ])),
    bonds.map(([a, b, order = 1]) => [prefix + a, prefix + b, order]),
  );
}

// The labels used by the existing camera and tracking cues are internal IDs.
// "c3" denotes indigo C-2 (the central alkene), "c2" denotes C-3 (the ketone).
// The two copies are related by inversion, giving the E form of indigo.
const indigoPositions = {
  c3: [0, 0, 0], c2: [0.39, 0.557, 0], n: [0.36, -0.537, 0],
  c7a: [0.99, -0.355, 0], c3a: [1.012, 0.308, 0], c4: [1.58, 0.623, 0],
  c5: [2.14, 0.282, 0], c6: [2.13, -0.374, 0], c7: [1.56, -0.696, 0],
  carbonyl: [0.235, 1.126, 0], nh: [0.163, -0.984, 0], h4: [1.59, 1.129, 0],
  h5: [2.579, 0.527, 0], h6: [2.563, -0.631, 0], h7: [1.55, -1.207, 0],
};

const indigoBonds = [
  ['c3', 'n'], ['n', 'c7a'], ['c7a', 'c3a', 2], ['c3a', 'c2'], ['c2', 'c3'],
  ['c3a', 'c4'], ['c4', 'c5', 2], ['c5', 'c6'], ['c6', 'c7', 2], ['c7', 'c7a'],
  ['c2', 'carbonyl', 2], ['n', 'nh'], ['c4', 'h4'], ['c6', 'h6'], ['c7', 'h7'],
];

function indigoHalf(prefix, direction, center, sulfonated) {
  const coordinates = { ...indigoPositions };
  const bonds = [...indigoBonds];
  if (sulfonated) {
    delete coordinates.h5;
    Object.assign(coordinates, {
      sul: [2.805, 0.65, 0.09], sulO1: [3.296, 0.213, 0.302],
      sulO2: [2.721, 1.231, 0.472], sulO3: [3.037, 0.847, -0.557],
    });
    bonds.push(['c5', 'sul'], ['sul', 'sulO1', 2], ['sul', 'sulO2', 2], ['sul', 'sulO3']);
  } else {
    bonds.push(['c5', 'h5']);
  }
  const positions = Object.fromEntries(Object.entries(coordinates).map(([id, point]) => [
    id, point.map(value => value * direction),
  ]));
  return translated(prefix, center, positions, bonds);
}

function indigoFamily(sulfonated, split = false) {
  const center = split ? 1.23 : 0.36;
  const left = indigoHalf('l-', -1, [-center, 0, 0], sulfonated);
  const right = indigoHalf('r-', 1, [center, 0, 0], sulfonated);
  const joined = scene([left, right], []);
  if (!split) joined.bonds.push(['l-c3', 'r-c3', 2]);
  return joined;
}

function indigoAtoms(sulfonated) {
  return Object.fromEntries(['l-', 'r-'].flatMap(prefix => {
    const carbons = ['c3', 'c2', 'c7a', 'c3a', 'c4', 'c5', 'c6', 'c7'];
    const hydrogens = sulfonated ? ['nh', 'h4', 'h6', 'h7'] : ['nh', 'h4', 'h5', 'h6', 'h7'];
    const atoms = {
      ...namedAtoms(carbons, 'C'), ...namedAtoms(hydrogens, 'H'), n: 'N', carbonyl: 'O',
    };
    if (sulfonated) Object.assign(atoms, { sul: 'S', ...namedAtoms(['sulO1', 'sulO2', 'sulO3'], 'O') });
    return Object.entries(atoms).map(([id, element]) => [prefix + id, element]);
  }));
}

const bleachApproach = { distance: 1.17, height: 1.93 };

function bleachReactants(sulfonated, approach = false) {
  const distance = approach ? bleachApproach.distance : 3.68;
  const height = approach ? bleachApproach.height : 1.89;
  const depth = approach ? 0.88 : 0.22;
  const dye = indigoFamily(sulfonated);
  const oxidants = ['l-', 'r-'].map((prefix, index) => {
    const sign = index === 0 ? -1 : 1;
    if (sulfonated) {
      return translated(prefix, [sign * distance, -sign * height, depth], {
        addedO: [-sign * 0.36, 0, 0], chlorine: [sign * 0.39, -sign * 0.22, 0.06],
      }, [['addedO', 'chlorine']]);
    }
    return translated(prefix, [sign * distance, -sign * height, depth], {
      addedO: [-sign * 0.36, 0, 0], waterO: [sign * 0.36, 0, 0],
      movingH: [-sign * 0.45, -sign * 0.48, 0.03], waterH: [sign * 0.45, sign * 0.21, 0.43],
    }, [['addedO', 'waterO'], ['addedO', 'movingH'], ['waterO', 'waterH']]);
  });
  const abbreviation = sulfonated ? 'ClO⁻' : 'H₂O₂';
  const dyeLabel = sulfonated ? '靛蓝胭脂红²⁻' : '靛蓝';
  return scene([dye, ...oxidants], [
    label(abbreviation, -distance, height + 0.88, 'acceptor'),
    label(abbreviation, distance, -height - 0.88, 'acceptor'),
    label(dyeLabel, 0, -1.78, 'donor'),
  ]);
}

function bleachProducts(sulfonated) {
  const dye = indigoFamily(sulfonated, true);
  const byproducts = ['l-', 'r-'].map((prefix, index) => {
    const sign = index === 0 ? -1 : 1;
    const c = dye.positions[prefix + 'c3'];
    dye.positions[prefix + 'addedO'] = [c[0] - 0.594 * sign, 0, 0];
    dye.bonds.push([prefix + 'c3', prefix + 'addedO', 2]);
    if (sulfonated) {
      return translated(prefix, [sign * 3.95, -sign * 1.98, 0.18], {
        chlorine: [0, 0, 0],
      }, []);
    }
    return translated(prefix, [sign * 3.75, -sign * 1.99, 0.24], {
      waterO: [0, 0, 0], movingH: [-sign * 0.36, -sign * 0.35, 0.04], waterH: [sign * 0.32, sign * 0.11, 0.39],
    }, [['waterO', 'movingH'], ['waterO', 'waterH']]);
  });

  const product = sulfonated ? '靛红-5-磺酸根' : '靛红';
  const sideProduct = sulfonated ? 'Cl⁻' : 'H₂O';
  return scene([dye, ...byproducts], [
    label(product, -2.5, -1.87), label(product, 2.5, 1.87),
    label(sideProduct, -3.82, 2.72), label(sideProduct, 3.82, -2.72),
  ]);
}

const hypochloriteEquation = '靛蓝胭脂红²⁻ + 2 ClO⁻ → 2 靛红-5-磺酸根⁻ + 2 Cl⁻';
const peroxideEquation = '靛蓝 + 2 H₂O₂ → 2 靛红 + 2 H₂O';

const hypochlorite = {
  id: 'naclo',
  name: '次氯酸钠',
  formula: 'NaClO',
  type: '氧化漂白',
  summary: '用靛蓝胭脂红作例子，追踪蓝色发色中心的两个碳原子，以及接收电子的氯。',
  equation: hypochloriteEquation,
  atoms: { ...indigoAtoms(true), 'l-addedO': 'O', 'r-addedO': 'O', 'l-chlorine': 'Cl', 'r-chlorine': 'Cl' },
  roles: [
    role('电子给体', '靛蓝胭脂红', '中央 C=C 上的两个 C 各形式失去 2e⁻。', 'donor'),
    role('电子受体', '次氯酸根 ClO⁻', '两个 Cl 各形式得到 2e⁻，最后成为 Cl⁻。', 'acceptor'),
  ],
  ledger: [
    entry('两个发色中心碳', '+1 → +3', '各失 2e⁻，合计 4e⁻。', 'donor'),
    entry('两个次氯酸根的氯', '+1 → −1', '各得 2e⁻，合计 4e⁻。', 'acceptor'),
    entry('钠离子', '+1 → +1', '水中的旁观离子，净离子式中省略。'),
  ],
  visual: {
    phases: ['看蓝色', '分子靠近', '电子去哪', '蓝色变淡'],
    macro: ['蓝色', '蓝色', '蓝色', '蓝色减退'],
    equations: ['NaClO → Na⁺ + ClO⁻', null, null, null],
    badges: [
      { id: 'l-c3', from: '+1', to: '+3', tone: 'donor' },
      { id: 'l-chlorine', from: '+1', to: '−1', tone: 'acceptor' },
    ],
  },
  guide: { step: 2, from: '靛蓝胭脂红的两个中央碳', to: '两个 ClO⁻ 中的氯', amount: '4e⁻', kind: 'electron' },
  tracks: [
    { id: 'l-c3', short: '发色碳', path: ['靛蓝胭脂红²⁻', '靛红-5-磺酸根'], before: '靛蓝胭脂红中央双键的碳', after: '靛红-5-磺酸根的羰基碳', change: '+1 → +3' },
    { id: 'l-addedO', short: '转移氧', path: ['ClO⁻', '靛红-5-磺酸根'], before: '次氯酸根的氧', after: '靛红-5-磺酸根的羰基氧', change: '−2 → −2' },
    { id: 'l-chlorine', short: '氯', path: ['ClO⁻', 'Cl⁻'], before: '次氯酸根的氯', after: '游离氯离子 Cl⁻', change: '+1 → −1' },
  ],
  color: {
    before: '#2456ac',
    after: '#e8cea0',
    description: '中央共轭连接被切断，溶液的蓝色显著减弱。',
  },
  sources: [
    { label: '靛蓝胭脂红的结构和光谱', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9369777/' },
    { label: '靛蓝胭脂红与次氯酸根的产物和计量', url: 'https://pubmed.ncbi.nlm.nih.gov/12774908/' },
    { label: '质谱追踪次氯酸根脱色', url: 'https://doi.org/10.1002/rcm.3037' },
    oxidationState,
  ],
  steps: [
    step('辨认反应物', '找到连接两半色素的 C=C。',
      '蓝色来自横跨中央双键的共轭发色结构。模型采用碱性水溶液中的 ClO⁻，省略旁观离子 Na⁺。',
      'NaClO(aq) → Na⁺(aq) + ClO⁻(aq)', bleachReactants(true)),
    step('定位氧化位点', '两侧 ClO⁻ 靠近中央双键。',
      '接下来只比较起点和终点的结构。靠近的方向用于呈现净变化，真实反应可经过中间体。',
      hypochloriteEquation, bleachReactants(true, true)),
    step('追踪电子归属', '从两个中央 C 分别记 2e⁻ 到两个 Cl。',
      '每个中央碳原本连着氮，氧化数为 +1。形成新羰基后升至 +3，氯由 +1 降至 −1。箭头表示形式电子收支。',
      '2 × (C：+1 → +3)　｜　2 × (Cl：+1 → −1)', bleachReactants(true, true), [
        { from: 'l-c3', to: 'l-chlorine', label: '2e⁻', kind: 'electron' },
        { from: 'r-c3', to: 'r-chlorine', label: '2e⁻', kind: 'electron' },
      ]),
    step('查看断键与产物', '一个蓝色发色结构分成两个靛红-5-磺酸根。',
      '中央 C=C 消失，每个中央 C 都成为羰基碳。图中氧的去向是符合守恒的净映射，两个氯最终形成 Cl⁻。',
      hypochloriteEquation, bleachProducts(true)),
  ],
};

const hydrogenPeroxide = {
  id: 'h2o2',
  name: '过氧化氢',
  formula: 'H₂O₂',
  type: '氧化漂白',
  summary: '比较靛蓝氧化前后，观察双氧水的 O–O 键怎样消失，以及两个氧各接收多少电子。',
  equation: peroxideEquation,
  atoms: {
    ...indigoAtoms(false),
    'l-addedO': 'O', 'l-waterO': 'O', 'l-movingH': 'H', 'l-waterH': 'H',
    'r-addedO': 'O', 'r-waterO': 'O', 'r-movingH': 'H', 'r-waterH': 'H',
  },
  roles: [
    role('电子给体', '靛蓝', '两个中央碳各形式失去 2e⁻。', 'donor'),
    role('电子受体', '过氧化氢 H₂O₂', '每个分子的两个氧各形式得到 1e⁻。', 'acceptor'),
  ],
  ledger: [
    entry('两个发色中心碳', '+1 → +3', '各失 2e⁻，合计 4e⁻。', 'donor'),
    entry('四个过氧化氢氧', '−1 → −2', '各得 1e⁻，合计 4e⁻。', 'acceptor'),
    entry('氢', '+1 → +1', '过氧化氢的氢最终进入水分子。'),
  ],
  visual: {
    phases: ['双氧水', '两个氧', '电子去哪', '氧去哪了'],
    macro: ['蓝色', '蓝色', '蓝色', '蓝色减退'],
    equations: [null, null, null, peroxideEquation],
    badges: [
      { id: 'l-c3', from: '+1', to: '+3', tone: 'donor' },
      { id: 'l-waterO', from: '−1', to: '−2', tone: 'acceptor' },
    ],
  },
  guide: { step: 2, from: '靛蓝的两个中央碳', to: '两个 H₂O₂ 中的四个氧', amount: '4e⁻', kind: 'electron' },
  tracks: [
    { id: 'l-c3', short: '发色碳', path: ['靛蓝', '靛红'], before: '靛蓝中央双键的碳', after: '靛红的羰基碳', change: '+1 → +3' },
    { id: 'l-addedO', short: '成羰基的氧', path: ['H₂O₂', '靛红'], before: '左侧 H₂O₂ 的第一个氧', after: '靛红的羰基氧', change: '−1 → −2' },
    { id: 'l-waterO', short: '成水的氧', path: ['H₂O₂', 'H₂O'], before: '左侧 H₂O₂ 的另一个氧', after: '水分子的氧', change: '−1 → −2' },
  ],
  color: {
    before: '#344798',
    after: '#c39357',
    description: '靛蓝的蓝色消退。生成的靛红可有自身颜色。',
  },
  sources: [
    { label: 'PubChem · 靛蓝分子结构', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/10215' },
    { label: '过氧化氢氧化靛蓝生成靛红的研究', url: 'https://doi.org/10.1016/j.dyepig.2026.113858' },
    oxidationState,
  ],
  steps: [
    step('辨认反应物', '找到靛蓝的 C=C 和双氧水的 O–O。',
      '选取靛蓝氧化成靛红这一条途径。方程式只表示净计量，产物和转化程度受条件影响。双氧水中氧的氧化数为 −1。',
      peroxideEquation, bleachReactants(false)),
    step('对准要追踪的键', '每个双氧水分子用一个 O–O 单键连着两个氧。',
      '画面把两个过氧化氢分子放在色素两侧，以便逐个检查它们的氧和氢在净反应中的去向。',
      'H–O–O–H　　靛蓝 C=C　　H–O–O–H', bleachReactants(false, true)),
    step('追踪电子归属', '每个 C 对应两个过氧氧，总计交出 4e⁻。',
      '原本和氮相连的两个中央碳各由 +1 升至 +3。每个 H₂O₂ 共得到 2e⁻，两个氧各从 −1 降到 −2。',
      '2 × (C：+1 → +3)　｜　4 × (O：−1 → −2)', bleachReactants(false, true), [
        { from: 'l-c3', to: { atoms: ['l-addedO', 'l-waterO'] }, label: '2e⁻ / 2 O', kind: 'electron' },
        { from: 'r-c3', to: { atoms: ['r-addedO', 'r-waterO'] }, label: '2e⁻ / 2 O', kind: 'electron' },
      ]),
    step('查看断键与产物', 'C=C 和 O–O 消失，两个新羰基和两分子水出现。',
      '颜色变化来自靛蓝的发色结构被打断。图中氧原子的去向表示一种符合守恒的净映射。',
      peroxideEquation, bleachProducts(false)),
  ],
};

function fuchsinSkeleton(adduct) {
  const center = [-1.5, 0, 0];
  const positions = { 'f-center': center };
  const bonds = [];

  // The three para-aminophenyl groups show the chromophore. Their H atoms are implicit.
  // Rotate the three aryl arms from a trigonal plane to a tetrahedral
  // arrangement. The fourth direction, towards sulfur, is (0.8, 0, 0.6).
  const radius = 0.584;
  const stem = 0.664 + radius;
  const spread = adduct ? Math.sqrt(8 / 9) : 1;
  for (const [ring, angle] of [Math.PI, Math.PI / 3, -Math.PI / 3].entries()) {
    const x = Math.cos(angle), y = Math.sin(angle);
    const along = adduct ? [0.6 * spread * x - 0.8 / 3, spread * y, -0.8 * spread * x - 0.6 / 3] : [x, y, 0];
    const across = adduct ? [-0.6 * y, x, 0.8 * y] : [-y, x, 0];
    const point = (distance, offset = 0) => center.map((v, i) => v + along[i] * distance + across[i] * offset);
    const prefix = 'f-' + ring;
    for (let index = 0; index < 6; index += 1) {
      const phi = Math.PI + index * Math.PI / 3;
      positions[prefix + 'c' + index] = point(stem + radius * Math.cos(phi), radius * Math.sin(phi));
      bonds.push([prefix + 'c' + index, prefix + 'c' + (index + 1) % 6, index % 2 === 0 ? 2 : 1]);
    }
    positions[prefix + 'n'] = point(stem + radius + 0.59);
    bonds.push(['f-center', prefix + 'c0'], [prefix + 'c3', prefix + 'n']);
  }
  return molecule(positions, bonds);
}

function fuchsinAtoms() {
  return Object.fromEntries(Object.keys(fuchsinSkeleton(false).positions).map(id => [
    id, id.endsWith('n') ? 'N' : 'C',
  ]));
}

function water(prefix, origin, extraHydrogen = null) {
  const positions = { o: [0, 0, 0], h1: [-0.46, 0.31, 0.03], h2: [0.43, 0.32, 0.05] };
  const bonds = [['o', 'h1'], ['o', 'h2']];
  const model = translated(prefix, origin, positions, bonds);
  if (extraHydrogen) {
    model.positions[extraHydrogen] = [origin[0], origin[1] - 0.47, origin[2] + 0.31];
    model.bonds.push([prefix + 'o', extraHydrogen]);
  }
  return model;
}

function sulfurScene(state) {
  const adduct = state === 'adduct';
  const hydrated = state !== 'dissolved';
  const dye = fuchsinSkeleton(adduct);
  const sulfur = translated('s-', adduct ? [-0.812, 0, 0.516] : [2.05, 0.23, 0.12], {
    center: [0, 0, 0], o1: [0.39, 0.59, -0.12], o2: [0.40, -0.61, -0.13],
  }, [['center', 'o1', 2], ['center', 'o2', hydrated && !adduct ? 1 : 2]]);

  const waterThatAdds = molecule({
    's-o3': [1.24, -1.3, 0.05], 's-h3': [1.06, -0.99, 0.42], 's-h4': [1.67, -1.12, -0.08],
  }, [['s-o3', 's-h3'], ['s-o3', 's-h4']]);
  if (hydrated) {
    const [x, y, z] = sulfur.positions['s-center'];
    waterThatAdds.positions['s-o3'] = [x - 0.22, y, z + 0.715];
    waterThatAdds.bonds = [['s-center', 's-o3']];
    delete waterThatAdds.positions['s-h4'];
    if (adduct) {
      delete waterThatAdds.positions['s-h3'];
      sulfur.bonds.push(['f-center', 's-center']);
    } else {
      waterThatAdds.positions['s-h3'] = [x - 0.25, y + 0.452, z + 0.94];
      waterThatAdds.bonds.push(['s-o3', 's-h3']);
    }
  }

  const firstWater = water('w-', [3.96, -1.06, -0.06], hydrated ? 's-h4' : null);
  const secondWater = water('v-', [3.69, 1.7, 0.12], adduct ? 's-h3' : null);
  return scene([dye, sulfur, waterThatAdds, firstWater, secondWater], [
    label(adduct ? '无色品红加合物' : '品红发色离子', -1.73, -2.14, adduct ? 'neutral' : 'acceptor'),
    ...(adduct ? [] : [label(hydrated ? 'HSO₃⁻' : 'SO₂(aq)', 2.51, -0.74, 'donor')]),
    label(hydrated ? 'H₃O⁺' : 'H₂O', 3.96, -1.95),
    label(adduct ? 'H₃O⁺' : 'H₂O', 3.69, 0.93),
    ...(hydrated ? [] : [label('H₂O', 1.24, -1.93)]),
  ]);
}

const bisulfiteEquation = '品红⁺ + HSO₃⁻ + H₂O ⇌ 品红–SO₃⁻ + H₃O⁺';
const sulfurOverall = '品红⁺ + SO₂(aq) + 3 H₂O ⇌ 品红–SO₃⁻ + 2 H₃O⁺';
const sulfurDioxide = {
  id: 'so2',
  name: '二氧化硫',
  formula: 'SO₂',
  type: '可逆加成',
  summary: '追踪亚硫酸氢根与品红发色中心形成的新键，再逆向查看颜色恢复。',
  equation: sulfurOverall,
  atoms: {
    ...fuchsinAtoms(), 's-center': 'S', 's-o1': 'O', 's-o2': 'O', 's-o3': 'O',
    's-h3': 'H', 's-h4': 'H', 'w-o': 'O', 'w-h1': 'H', 'w-h2': 'H',
    'v-o': 'O', 'v-h1': 'H', 'v-h2': 'H',
  },
  roles: [
    role('供出成键电子对', '亚硫酸氢根 HSO₃⁻', '硫端参与生成连接品红的 C–S 键。', 'donor'),
    role('接受成键电子对', '品红中央碳', '中心碳改变几何构型，原来的发色共轭被打断。', 'acceptor'),
  ],
  ledger: [
    entry('硫', '+4 → +4', '从 SO₂ 到亚硫酸氢根，再到加合物。'),
    entry('中央碳', '+1 → +1', '按图中共振式记账，C–S 键的电子对归给硫，中央碳的氧化数不变。'),
  ],
  visual: {
    phases: ['品红色', '遇到水', '褪色', '颜色回来'],
    macro: ['品红色', '品红色', '褪色', '复色'],
    equations: [null, 'SO₂ + 2 H₂O ⇌ HSO₃⁻ + H₃O⁺', null, null],
    badges: [
      { id: 's-center', from: '+4', to: '+4', tone: 'neutral' },
      { id: 'f-center', from: '+1', to: '+1', tone: 'neutral' },
    ],
  },
  guide: { step: 2, from: 'HSO₃⁻ 的硫', to: '品红中央碳', amount: '1 对成键电子', kind: 'pair' },
  tracks: [
    { id: 'f-center', short: '发色碳', path: ['品红⁺', '加合 → 复色'], before: '品红的中央碳', after: '暂时与硫成键，解离后恢复发色结构', change: '+1 → +1' },
    { id: 's-center', short: '硫', path: ['SO₂', 'HSO₃⁻ ↔ 加合物'], before: '溶解的 SO₂ 中的硫', after: '进入 HSO₃⁻，与品红形成可逆的 C–S 键', change: '+4 → +4' },
    { id: 's-h3', short: '转移氢', path: ['H₂O', 'HSO₃⁻ ↔ H₂O'], before: '参与水合的水分子中的氢', after: '在 HSO₃⁻ 与水之间往返转移', change: '+1 → +1' },
  ],
  color: {
    before: '#bd3682',
    after: '#e9e4e3',
    description: '加成时褪色。加合物解离后，发色结构可恢复。',
  },
  sources: [
    { label: 'NIST · 二氧化硫在水中的物种与平衡', url: 'https://doi.org/10.6028/jres.090.024' },
    { label: '水中亚硫酸氢根 O–H 结构的红外光谱证据', url: 'https://pubmed.ncbi.nlm.nih.gov/12212735/' },
    { label: '品红和无色加合物的结构研究', url: 'https://doi.org/10.1179/his.1986.9.2.119' },
    oxidationState,
  ],
  steps: [
    step('辨认发色中心', '三组芳环围绕品红中央的碳。',
      '以对品红离子的一种共振式为例。正电荷可沿共轭结构离域，图中省略芳环和氨基上的氢。',
      '品红⁺、SO₂(aq)、H₂O', sulfurScene('dissolved')),
    step('建立水中平衡', '一部分溶解的 SO₂ 成为亚硫酸氢根。',
      '画面采用 HSO₃⁻ 的 O–H 结构。一个质子由参与水合的水分子转给另一分子水，形成 H₃O⁺。',
      'SO₂(aq) + 2 H₂O ⇌ HSO₃⁻ + H₃O⁺', sulfurScene('hydrated'), [
        { from: 's-o3', to: 'w-o', label: 'H⁺', kind: 'proton' },
      ]),
    step('生成 C–S 键', '亚硫酸氢根的硫与中央碳成键。',
      '中央碳由平面三配位变为四配位，跨环共轭中断。箭头表示共用电子对。图中画出一种质子化状态，实际随酸碱度而变。',
      bisulfiteEquation, sulfurScene('adduct'), [
        { from: 's-center', to: 'f-center', label: '1 对 e⁻', kind: 'pair' },
        { from: 's-o3', to: 'v-o', label: 'H⁺', kind: 'proton' },
      ]),
    step('解离并复色', '逆转加成，恢复品红的共轭发色结构。',
      '当平衡向解离方向移动，C–S 键断开。磺酸基的氧接受 H₃O⁺ 提供的质子，重新形成 HSO₃⁻，品红可复色。',
      '品红–SO₃⁻ + H₃O⁺ ⇌ 品红⁺ + HSO₃⁻ + H₂O', sulfurScene('hydrated'), [
        { from: 'v-o', to: 's-o3', label: 'H⁺', kind: 'proton' },
      ]),
  ],
};

const peroxideHydrolysis = 'O₂²⁻ + 2 H₂O → H₂O₂ + 2 OH⁻';
const disproportionation = '2 H₂O₂ → 2 H₂O + O₂';
const sodiumOverall = '2 Na₂O₂ + 2 H₂O → 4 NaOH + O₂';

function sodiumPeroxideScene(state) {
  const hydrated = state !== 'ions';
  const products = state === 'products';
  const cells = ['a-', 'b-'].map((prefix, index) => {
    const x = index === 0 ? -2.3 : 2.3;
    const upperWater = water(prefix + 'w-', [x - 0.75, 1.57, 0.24]);
    const lowerWater = water(prefix + 'v-', [x + 0.67, -1.1, 0.08]);
    // Orient the waters so their departing protons face the peroxide.
    upperWater.positions[prefix + 'w-h2'] = [x - 0.73, 1.10, 0.39];
    lowerWater.positions[prefix + 'v-h1'] = [x + 0.40, -0.68, 0.12];
    lowerWater.positions[prefix + 'v-h2'] = [x + 1.15, -0.96, 0.03];
    const split = products && index === 1;
    const halfBond = products ? 0.315 : 0.38;
    const peroxide = translated(prefix, [x, 0.4, 0], {
      o1: split ? [-0.83, 0, -0.255] : [-halfBond, 0, 0],
      o2: split ? [0.79, 0, 0] : [halfBond, 0, 0],
    }, split ? [] : [['o1', 'o2', products ? 2 : 1]]);
    const upperH = prefix + 'w-h2';
    const lowerH = prefix + 'v-h1';

    if (hydrated) {
      delete upperWater.positions[upperH];
      delete lowerWater.positions[lowerH];
      upperWater.bonds.pop();
      lowerWater.bonds.shift();

      if (!products) {
        peroxide.positions[upperH] = [x - 0.477, 0.924, 0.096];
        peroxide.positions[lowerH] = [x + 0.475, 0.203, 0.471];
        peroxide.bonds.push([prefix + 'o1', upperH], [prefix + 'o2', lowerH]);
      } else if (index === 1) {
        peroxide.positions['a-w-h2'] = [x - 1.284, 0.619, -0.204];
        peroxide.positions[upperH] = [x - 0.504, 0.808, -0.215];
        peroxide.positions['a-v-h1'] = [x + 0.424, 0.436, 0.355];
        peroxide.positions[lowerH] = [x + 1.122, 0.099, 0.215];
        peroxide.bonds.push(
          [prefix + 'o1', 'a-w-h2'], [prefix + 'o1', upperH],
          [prefix + 'o2', 'a-v-h1'], [prefix + 'o2', lowerH],
        );
      }
    }
    return [peroxide, upperWater, lowerWater];
  });
  const waterLabel = hydrated ? 'OH⁻' : 'H₂O';
  const speciesLabels = products
    ? [label('O₂', -2.3, -0.34, 'donor'), label('2 H₂O', 2.3, -0.4, 'acceptor')]
    : [
      label(hydrated ? 'H₂O₂' : 'O₂²⁻', -2.3, -0.41, 'donor'),
      label(hydrated ? 'H₂O₂' : 'O₂²⁻', 2.3, -0.41, 'acceptor'),
    ];
  return scene(cells.flat(), [
    ...speciesLabels,
    label(waterLabel, -3.05, 1.03), label(waterLabel, 1.55, 1.03),
    label(waterLabel, -1.63, -1.73), label(waterLabel, 2.97, -1.73),
  ]);
}

const sodiumPeroxide = {
  id: 'na2o2',
  name: '过氧化钠',
  formula: 'Na₂O₂',
  type: '水解与歧化',
  summary: '先看过氧根如何生成过氧化氢，再看生成的过氧化氢如何各自走向水和氧气。',
  equation: sodiumOverall,
  atoms: Object.fromEntries(['a-', 'b-'].flatMap(prefix => [
    ...['o1', 'o2', 'w-o', 'v-o'].map(id => [prefix + id, 'O']),
    ...['w-h1', 'w-h2', 'v-h1', 'v-h2'].map(id => [prefix + id, 'H']),
  ])),
  roles: [
    role('电子给体', '左侧 H₂O₂', '在歧化的总计量中，左侧两个氧形式失去各 1e⁻，形成 O₂。', 'donor'),
    role('电子受体', '右侧 H₂O₂', '右侧两个氧形式得到各 1e⁻，分别形成一分子水。', 'acceptor'),
  ],
  ledger: [
    entry('生成 O₂ 的两个氧', '−1 → 0', '各失 1e⁻，合计 2e⁻。', 'donor'),
    entry('生成 H₂O 的两个氧', '−1 → −2', '各得 1e⁻，合计 2e⁻。', 'acceptor'),
    entry('水解阶段的氧', '−1 → −1', '由过氧根进入过氧化氢。旁观离子 Na⁺ 在图中省略。'),
  ],
  visual: {
    phases: ['过氧根', '氢搬家', '电子去哪', '冒气泡'],
    macro: ['澄清', '澄清', '澄清', 'O₂↑'],
    equations: [null, peroxideHydrolysis, null, disproportionation],
    badges: [
      { id: 'a-o1', from: '−1', to: '0', tone: 'donor' },
      { id: 'b-o1', from: '−1', to: '−2', tone: 'acceptor' },
    ],
  },
  guide: { step: 2, from: '左侧 H₂O₂ 的两个氧', to: '右侧 H₂O₂ 的两个氧', amount: '2e⁻', kind: 'electron' },
  tracks: [
    { id: 'a-o1', short: '成氧气的氧', path: ['O₂²⁻', 'O₂'], before: '左侧过氧根的氧', after: '氧气 O₂ 中的氧', change: '−1 → 0' },
    { id: 'b-o1', short: '成水的氧', path: ['O₂²⁻', 'H₂O'], before: '右侧过氧根的氧', after: '水分子的氧', change: '−1 → −2' },
    { id: 'a-w-h2', short: '转移氢', path: ['左侧 H₂O', '右侧 H₂O'], before: '左侧水分子的氢', after: '先转到过氧根，最终进入右侧的水分子', change: '+1 → +1' },
  ],
  color: {
    before: '#deede8',
    after: '#deede8',
    description: '反应放出氧气，液体保持澄清。色素氧化可在过氧化氢演示中观察。',
  },
  sources: [
    { label: 'PubChem · 过氧化钠在水中的产物', url: 'https://pubchem.ncbi.nlm.nih.gov/compound/14803' },
    { label: '碱性溶液中过氧化氢分解的研究', url: 'https://doi.org/10.1039/F19827802349' },
    oxidationState,
  ],
  steps: [
    step('辨认过氧根', '每个过氧根都含一条 O–O 单键。',
      '固体过氧化钠由钠离子和过氧根组成。这里画两份过氧根，便于接着比较两份过氧化氢的去向。',
      'Na₂O₂：2 Na⁺ 与 O₂²⁻', sodiumPeroxideScene('ions')),
    step('水解与质子转移', '每个过氧根从两分子水各接受一个 H⁺。',
      '按净计量写成 H₂O₂ 和 OH⁻，碱性水溶液中还存在 HO₂⁻。过氧根的两个氧仍为 −1，O–O 键仍在。',
      peroxideHydrolysis, sodiumPeroxideScene('hydrated'), [
        { from: 'a-w-o', to: 'a-o1', label: 'H⁺', kind: 'proton' },
        { from: 'a-v-o', to: 'a-o2', label: 'H⁺', kind: 'proton' },
        { from: 'b-w-o', to: 'b-o1', label: 'H⁺', kind: 'proton' },
        { from: 'b-v-o', to: 'b-o2', label: 'H⁺', kind: 'proton' },
      ]),
    step('比较同种分子的两种去向', '左侧形式失 2e⁻，右侧形式得 2e⁻。',
      '同一种物质同时发生氧化和还原称为歧化。箭头汇总反应前后的氧化态变化。',
      disproportionation, sodiumPeroxideScene('hydrated'), [
        { from: { atoms: ['a-o1', 'a-o2'] }, to: { atoms: ['b-o1', 'b-o2'] }, label: '2e⁻', kind: 'electron' },
      ]),
    step('识别氧气和水', '左侧形成 O₂，右侧形成两分子 H₂O。',
      '图中左侧 O–O 变成 O=O，右侧 O–O 断开，生成两分子水。这是一种原子配对示意。将水解式乘二再加上歧化式，消去两分子水可得总反应。',
      disproportionation, sodiumPeroxideScene('products')),
  ],
};

export const REACTIONS = [hypochlorite, hydrogenPeroxide, sulfurDioxide, sodiumPeroxide];
