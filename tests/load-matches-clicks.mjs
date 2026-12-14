// Checks that loading a saved build gives the same point totals as the button presses that made it.
//
// Run from ICCPlus/ or ICCPlus_Viewer/ after `npm install`:
//   node ../tests/load-matches-clicks.mjs
//
// For each project below, the script tries every sequence of up to MAX_STEPS actions from a state
// with nothing selected. After each sequence it records the point totals and counts, takes the save
// string the app would write, loads that string into a newly built copy of the project, and
// compares the totals and counts.
// For sequences of up to CONTINUE_AFTER actions it also presses on after the load: it applies every
// further sequence of 1 or 2 actions both to the project the buttons were pressed in and to the
// loaded copy, and compares again. This finds state that loading restores differently from the
// button presses even when the totals agree at the moment of loading.
// A project can also list the exact result it expects after some sequences, under `expect`.
// It exits with code 1 if any sequence gives a different result after loading, except in the
// projects marked `known`, where loading is already known to differ. Those are reported only.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { createServer } = await load('vite');
const { svelte } = await load('@sveltejs/vite-plugin-svelte');

// The store reads these browser globals when it is imported.
globalThis.window ??= { innerWidth: 1280, addEventListener() {}, removeEventListener() {} };
globalThis.document ??= { createElement: () => ({ innerHTML: '', textContent: '' }), activeElement: null };
globalThis.CSS ??= { supports: () => false, escape: (v) => String(v) };

const MAX_STEPS = Number(process.env.MAX_STEPS ?? 5);
const CONTINUE_AFTER = Number(process.env.CONTINUE_AFTER ?? 3);

const point = (id, start, extra = {}) => ({ id, name: id, startingSum: start, initValue: start, activatedId: '', beforeText: '', afterText: '', ...extra });
const score = (pointId, value, extra = {}) => ({ id: pointId, idx: `s-${Math.random()}`, value, type: '', requireds: [], beforeText: '', afterText: '', showScore: true, ...extra });
const base = (id) => ({ id, title: id, text: '', image: '', template: 1, objectWidth: '', isActive: false, multipleUseVariable: 0, selectedThisManyTimesProp: 0, requireds: [], addons: [], groups: [], scores: [] });
// A choice with "Can Be Selected Multiple Times" and "Use a Simple Variable" that can go from -3 to 3.
const multi = (id, scores, extra = {}) => ({ ...base(id), isSelectableMultiple: true, isMultipleUseVariable: true, numMultipleTimesMinus: -3, numMultipleTimesPluss: 3, initMultipleTimesMinus: -3, scores, ...extra });
const plain = (id, scores = [], extra = {}) => ({ ...base(id), scores, ...extra });
const req = (fields) => ({ required: true, requireds: [], orRequired: [], id: '', reqId: '', reqId1: '', reqId2: '', reqId3: '', reqPoints: 0, showRequired: false, beforeText: '', afterText: '', ...fields });
const needsChoice = (id) => ({ requireds: [req({ type: 'id', reqId: id })] });
// operator '2' is "greater than or equal", '4' is "less than or equal".
const needsPoints = (pointId, operator, n) => ({ requireds: [req({ type: 'points', reqId: pointId, cmpType: 0, operator, reqPoints: n })] });

// Each project has one multi-select choice, A, and ordinary choices B and sometimes C.
const projects = [
    {
        name: 'score with no requirement',
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10)]), plain('B')] }),
    },
    {
        name: 'multiplied score with no requirement',
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10, { multiplyByTimes: true })]), plain('B')] }),
    },
    {
        name: 'score that requires B',
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10, needsChoice('B'))]), plain('B')] }),
    },
    {
        name: 'multiplied score that requires B',
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10, { ...needsChoice('B'), multiplyByTimes: true })]), plain('B')] }),
    },
    {
        name: 'score that requires B, point type cannot go under 0, C costs 25',
        build: () => ({ points: [point('pt', 20, { belowZeroNotAllowed: true })], choices: [multi('A', [score('pt', 10, needsChoice('B'))]), plain('B'), plain('C', [score('pt', 25)])] }),
    },
    {
        name: 'score with the expression {pt2} + 10, where B adds 5 to pt2',
        // The expression is worth 10 before B is selected and 15 after.
        expect: {
            'A- B': 'pt=115 pt2=5 A:-1 B:1',
            'B A-': 'pt=115 pt2=5 A:-1 B:1',
            'A- A- B': 'pt=130 pt2=5 A:-2 B:1',
            'A- B B': 'pt=110 pt2=0 A:-1 B:0',
            'A- B A+': 'pt=100 pt2=5 A:0 B:1',
            'A+ B': 'pt=85 pt2=5 A:1 B:1',
        },
        build: () => ({ points: [point('pt', 100), point('pt2', 0)], choices: [multi('A', [score('pt', 10, { useExpression: true, expValue: '{pt2} + 10' })]), plain('B', [score('pt2', -5)])] }),
    },
    {
        // The value stored with the score is 0, as it can be in a project where only the expression was filled in.
        name: 'score with the expression {pt2} + 10 and a stored value of 0',
        expect: { 'A-': 'pt=110 pt2=0 A:-1 B:0', 'A- A+': 'pt=100 pt2=0 A:0 B:0' },
        build: () => ({ points: [point('pt', 100), point('pt2', 0)], choices: [multi('A', [score('pt', 0, { useExpression: true, expValue: '{pt2} + 10' })]), plain('B', [score('pt2', -5)])] }),
    },
    {
        name: 'multiplied score with the expression {pt2} + 10, where B adds 5 to pt2',
        // Reaching -1 gives 1 times the value and reaching -2 gives 2 times the value.
        expect: { 'A- A-': 'pt=130 pt2=0 A:-2 B:0', 'A- A- B': 'pt=145 pt2=5 A:-2 B:1', 'A- A- B A+': 'pt=115 pt2=5 A:-1 B:1' },
        build: () => ({ points: [point('pt', 100), point('pt2', 0)], choices: [multi('A', [score('pt', 10, { useExpression: true, expValue: '{pt2} + 10', multiplyByTimes: true })]), plain('B', [score('pt2', -5)])] }),
    },
    {
        name: 'score that B discounts by 5',
        // The score is worth 10 without the discount and 5 with it, on both sides of 0.
        expect: {
            'A+ B': 'pt=95 A:1 B:1',
            'B A-': 'pt=105 A:-1 B:1',
            'A- B': 'pt=105 A:-1 B:1',
            'A- A- B': 'pt=110 A:-2 B:1',
            'A- B B': 'pt=110 A:-1 B:0',
            'A- B A+': 'pt=100 A:0 B:1',
            'B A- B': 'pt=110 A:-1 B:0',
        },
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10)]), plain('B', [], { discountOther: true, isDisChoices: true, discountChoices: ['A'], discountOperator: '1', discountValue: 5 })] }),
    },
    {
        name: 'multiplied score that B discounts by 5',
        expect: { 'A- A-': 'pt=130 A:-2 B:0', 'A- A- B': 'pt=115 A:-2 B:1', 'B A- A-': 'pt=115 A:-2 B:1', 'B A- A- B': 'pt=130 A:-2 B:0' },
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10, { multiplyByTimes: true })]), plain('B', [], { discountOther: true, isDisChoices: true, discountChoices: ['A'], discountOperator: '1', discountValue: 5 })] }),
    },
    // Scores whose requirement depends on their own point type. Each press is decided against the total
    // without that press and any later press of the same score, so an earlier press still counts.
    {
        name: 'score that costs 10 and requires its own point type to be 10 or more, starting at 25',
        // The first two presses can be paid for. The third cannot, because only 5 points are left.
        expect: {
            'A+': 'pt=15 A:1 B:0',
            'A+ A+': 'pt=5 A:2 B:0',
            'A+ A+ A+': 'pt=5 A:3 B:0',
            'A+ A+ A+ B': 'pt=5 A:3 B:1',
            'B A+ A+ A+': 'pt=5 A:3 B:1',
            'A+ A+ A+ B B': 'pt=5 A:3 B:0',
        },
        build: () => ({ points: [point('pt', 25)], choices: [multi('A', [score('pt', 10, needsPoints('pt', '2', 10))]), plain('B', [score('pt', -10)])] }),
    },
    {
        name: 'multiplied score that costs 10 and requires its own point type to be 10 or more, starting at 25',
        // The first press costs 10. The second would cost 20 and is decided against the 15 points left.
        expect: { 'A+ A+': 'pt=-5 A:2 B:0', 'A+ A+ A+': 'pt=-5 A:3 B:0', 'B A+ A+ A+': 'pt=5 A:3 B:1' },
        build: () => ({ points: [point('pt', 25)], choices: [multi('A', [score('pt', 10, { ...needsPoints('pt', '2', 10), multiplyByTimes: true })]), plain('B', [score('pt', -10)])] }),
    },
    {
        name: 'the same multiplied score in a point type that cannot go under 0',
        // The second press would take the total under 0, so the app refuses it and the count stays at 1.
        expect: { 'A+ A+': 'pt=15 A:1 B:0', 'B A+ A+': 'pt=5 A:2 B:1' },
        build: () => ({ points: [point('pt', 25, { belowZeroNotAllowed: true })], choices: [multi('A', [score('pt', 10, { ...needsPoints('pt', '2', 10), multiplyByTimes: true })]), plain('B', [score('pt', -10)])] }),
    },
    {
        name: 'score that requires its own point type to be 95 or more',
        expect: { 'A+': 'pt=90 A:1 B:0', 'A+ B B': 'pt=90 A:1 B:0', 'A+ A+': 'pt=90 A:2 B:0', 'B A+': 'pt=90 A:1 B:1', 'A+ B': 'pt=90 A:1 B:1' },
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10, needsPoints('pt', '2', 95))]), plain('B', [score('pt', 10)])] }),
    },
    {
        name: 'score that requires its own point type to be 105 or less',
        expect: { 'A-': 'pt=110 A:-1 B:0', 'A- A-': 'pt=110 A:-2 B:0', 'B A- A- B': 'pt=110 A:-2 B:0', 'A- A- B': 'pt=110 A:-2 B:1' },
        build: () => ({ points: [point('pt', 100)], choices: [multi('A', [score('pt', 10, needsPoints('pt', '4', 105))]), plain('B', [score('pt', -10)])] }),
    },
    {
        name: 'ordinary choice whose score costs 10 and requires its own point type to be 95 or more',
        expect: { 'A': 'pt=90 A:1 B:0', 'A B': 'pt=90 A:1 B:1', 'B A': 'pt=90 A:1 B:1', 'A B B': 'pt=90 A:1 B:0', 'A A': 'pt=100 A:0 B:0' },
        build: () => ({ points: [point('pt', 100)], choices: [plain('A', [score('pt', 10, needsPoints('pt', '2', 95))]), plain('B', [score('pt', 10)])] }),
    },
];

const server = await createServer({
    configFile: false,
    root,
    logLevel: 'error',
    plugins: [svelte()],
    resolve: { alias: { $lib: path.join(root, 'src/lib') } },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
});

let failedProjects = 0;
try {
    const store = await server.ssrLoadModule('/src/lib/store/store.svelte.ts');
    const { app, choiceMap, pointTypeMap, activatedMap, rowMap, selectedOneMore, selectedOneLess, selectObject, deselectObject, loadActivated, getSelectedObjectId } = store;

    const setUp = (project) => {
        const world = project.build();
        const row = { id: 'r1', title: '', objects: world.choices, allowedChoices: 0, currentChoices: 0, requireds: [] };
        for (const [id] of rowMap) if (id === 'r1') rowMap.delete(id);
        app.rows.length = 0;
        app.pointTypes.length = 0;
        choiceMap.clear();
        pointTypeMap.clear();
        activatedMap.clear();
        app.rows.push(row);
        rowMap.set(row.id, row);
        for (const p of world.points) { app.pointTypes.push(p); pointTypeMap.set(p.id, p); }
        for (const c of world.choices) choiceMap.set(c.id, { choice: c, row });
        return { ...world, row };
    };
    // Actions: 'A+' and 'A-' press the multi-select's buttons. 'B' and 'C' click an ordinary choice.
    const actionsFor = (world) => world.choices.flatMap(c => c.isSelectableMultiple ? [`${c.id}+`, `${c.id}-`] : [c.id]);
    const act = async (world, action) => {
        const choice = world.choices.find(c => c.id === action[0]);
        const options = { linkedObjects: [] };
        if (action.endsWith('+')) await selectedOneMore(choice, world.row, options);
        else if (action.endsWith('-')) await selectedOneLess(choice, world.row, options);
        else if (choice.isActive) await deselectObject(choice, world.row, options);
        else await selectObject(choice, world.row, options);
    };
    const snapshot = (world) => [
        ...world.points.map(p => `${p.id}=${p.startingSum}`),
        ...world.choices.map(c => `${c.id}:${c.isSelectableMultiple ? c.multipleUseVariable : Number(c.isActive)}`),
    ].join(' ');

    for (const project of projects) {
        const actions = actionsFor(setUp(project));
        let tried = 0;
        const mismatches = { above: [], below: [], later: [] };
        const continuations = [...actions.map(a => [a]), ...actions.flatMap(a => actions.map(b => [a, b]))];
        let continued = 0;
        const unexpected = [];
        const expected = { ...project.expect };

        let sequences = [[]];
        for (let length = 1; length <= MAX_STEPS; length++) {
            sequences = sequences.flatMap(seq => actions.map(a => [...seq, a]));
            for (const seq of sequences) {
                const world = setUp(project);
                let wentBelow = false;
                for (const action of seq) {
                    await act(world, action);
                    if (world.choices[0].multipleUseVariable < 0) wentBelow = true;
                }
                const clicked = snapshot(world);
                if (process.env.TRACE && seq.join(' ') === process.env.TRACE) console.log(`      TRACE ${project.name}: ${clicked}`);
                const want = expected[seq.join(' ')];
                if (typeof want !== 'undefined') {
                    delete expected[seq.join(' ')];
                    if (want !== clicked) unexpected.push({ seq: seq.join(' '), want, clicked });
                }
                const saved = getSelectedObjectId();
                // Load into a newly built copy of the project, as opening the page and loading a save does.
                const fresh = setUp(project);
                await loadActivated(saved);
                const loaded = snapshot(fresh);
                tried += 1;
                if (clicked !== loaded) (wentBelow ? mismatches.below : mismatches.above).push({ seq: seq.join(' '), saved, clicked, loaded });

                if (clicked !== loaded || seq.length > CONTINUE_AFTER) continue;
                for (const more of continuations) {
                    const pressed = setUp(project);
                    for (const action of [...seq, ...more]) await act(pressed, action);
                    const afterPresses = snapshot(pressed);
                    const reloaded = setUp(project);
                    await loadActivated(saved);
                    for (const action of more) await act(reloaded, action);
                    const afterLoad = snapshot(reloaded);
                    continued += 1;
                    if (afterPresses !== afterLoad) mismatches.later.push({ seq: `${seq.join(' ')}, save and load, then ${more.join(' ')}`, saved, clicked: afterPresses, loaded: afterLoad });
                }
            }
        }

        for (const seq of Object.keys(expected)) unexpected.push({ seq, want: expected[seq], clicked: '(sequence longer than MAX_STEPS, not run)' });
        const total = mismatches.above.length + mismatches.below.length + mismatches.later.length + unexpected.length;
        if ((total > 0 && !project.known) || unexpected.length > 0) failedProjects += 1;
        console.log(`${total === 0 ? 'PASS ' : project.known ? 'KNOWN' : 'FAIL '}  ${project.name}: ${tried} sequences, ${mismatches.below.length} differ after loading where A went below 0, ${mismatches.above.length} differ where it did not, ${mismatches.later.length} of ${continued} continuations differ`);
        for (const u of unexpected) {
            console.log(`      wrong result after: ${u.seq}`);
            console.log(`        expected: ${u.want}`);
            console.log(`        actual:   ${u.clicked}`);
        }
        for (const [label, list] of [['A went below 0', mismatches.below], ['A stayed at 0 or above', mismatches.above], ['the totals matched at loading and differed after more presses', mismatches.later]]) {
            if (list.length === 0) continue;
            const first = list[0];
            console.log(`      shortest case where ${label}: ${first.seq}`);
            console.log(`        after the presses: ${first.clicked}`);
            console.log(`        save string:       ${first.saved || '(empty)'}`);
            console.log(`        after loading:     ${first.loaded}`);
            // SHOW_ALL=1 lists every sequence that differs, for working on a fix.
            if (process.env.SHOW_ALL) for (const m of list.slice(1)) console.log(`      ${m.seq.padEnd(18)} presses: ${m.clicked}   loaded: ${m.loaded}`);
        }
    }
} finally {
    await server.close();
}

console.log(failedProjects === 0 ? '\nLoading matched the button presses in every project that is not marked known, and every expected result was right.' : `\n${failedProjects} project(s) failed.`);
process.exit(failedProjects === 0 ? 0 : 1);
