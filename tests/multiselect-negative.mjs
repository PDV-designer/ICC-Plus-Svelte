// Regression checks for multi-select choices that use a simple variable and can go below 0.
//
// Run from ICCPlus/ or ICCPlus_Viewer/ after `npm install`:
//   node ../tests/multiselect-negative.mjs
//
// The script loads src/lib/store/store.svelte.ts through Vite's SSR loader, builds one choice
// with one score, presses plus and minus in a given order, and compares the point total after
// every step with the expected total. It exits with code 1 if any scenario fails.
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

const START = 100;
const VALUE = 10;

// A score requirement that is met only while the second choice, c2, is selected.
const NEEDS_C2 = { requireds: [{ required: true, requireds: [], orRequired: [], id: '', type: 'id', reqId: 'c2', reqId1: '', reqId2: '', reqId3: '', reqPoints: 0, showRequired: false, beforeText: '', afterText: '' }] };

// steps: '+' presses plus and '-' presses minus on the multi-select choice, c1. 'S' selects and 'D'
// deselects a second, ordinary choice, c2. totals: expected point total after each step.
// finalTotal: expected point total after the last step, for scenarios that do not check every step.
// load: a saved build to load before the steps. total: expected point total after loading.
const scenarios = [
    { name: 'above 0 only: up 2, down 2', steps: '++--', totals: [90, 80, 90, 100] },
    { name: 'down 1, up 1', steps: '-+', totals: [110, 100] },
    { name: 'down 2, up 2', steps: '--++', totals: [110, 120, 110, 100] },
    { name: 'up 1, down 2, up 1', steps: '+--+', totals: [90, 100, 110, 100] },
    { name: 'down 2, up 2, repeated', steps: '--++--++', totals: [110, 120, 110, 100, 110, 120, 110, 100] },
    { name: 'down 2, up 3, down 1', steps: '--+++-', totals: [110, 120, 110, 100, 90, 100] },
    // The score requires the point total to be 105 or more, which is never true here, so a minus
    // press below 0 gives no points.
    { name: 'down 1, up 1, score requirement not met', steps: '-+', totals: [100, 100], score: { requireds: [{ required: true, requireds: [], orRequired: [], id: '', type: 'points', reqId: 'pt', reqId1: '', reqId2: '', reqId3: '', reqPoints: 105, cmpType: 0, operator: '2', showRequired: false, beforeText: '', afterText: '' }] } },
    // The score requires the point total to be 105 or less. The first minus press gives 10 points.
    // The second gives none, because the total is then 110.
    { name: 'down 2, up 2, score requirement met for the first press only', steps: '--++', totals: [110, 110, 110, 100], score: { requireds: [{ required: true, requireds: [], orRequired: [], id: '', type: 'points', reqId: 'pt', reqId1: '', reqId2: '', reqId3: '', reqPoints: 105, cmpType: 0, operator: '4', showRequired: false, beforeText: '', afterText: '' }] } },
    {
        // The score requires the point total to be 105 or less. That is true before the minus step
        // and false after it, and the plus step still has to take the 10 points back.
        name: 'down 1, up 1, score requirement stops being met below 0',
        steps: '-+',
        totals: [110, 100],
        score: { requireds: [{ required: true, requireds: [], orRequired: [], id: '', type: 'points', reqId: 'pt', reqId1: '', reqId2: '', reqId3: '', reqPoints: 105, cmpType: 0, operator: '4', showRequired: false, beforeText: '', afterText: '' }] },
    },
    // Above 0, a score follows its requirement after the presses were made. Selecting c2 charges
    // the two earlier presses, and deselecting it gives the points back.
    { name: 'above 0, requirement met after the presses', steps: '++SD--', totals: [100, 100, 80, 100, 100, 100], score: NEEDS_C2 },
    { name: 'above 0, requirement stops being met after the presses', steps: 'S++D--', totals: [100, 90, 80, 100, 100, 100], score: NEEDS_C2 },
    // Below 0 does the same with the points that the minus presses give.
    { name: 'below 0, requirement met after the presses', steps: '--SD++', totals: [100, 100, 120, 100, 100, 100], score: NEEDS_C2 },
    { name: 'below 0, requirement stops being met after the presses', steps: 'S--D++', totals: [100, 110, 120, 100, 100, 100], score: NEEDS_C2 },
    { name: 'below 0, requirement met after the presses, then up 2', steps: '--S++D', totals: [100, 100, 120, 110, 100, 100], score: NEEDS_C2 },
    { name: 'below 0, requirement changes twice', steps: 'S--DSD++', totals: [100, 110, 120, 100, 120, 100, 100, 100], score: NEEDS_C2 },
    // With a multiplied score, the points taken back when the requirement stops being met have to
    // equal the points that the minus presses gave.
    { name: 'below 0, multiplied score, requirement stops being met', steps: 'S--D', finalTotal: 100, score: { ...NEEDS_C2, multiplyByTimes: true } },
    { name: 'below 0, multiplied score, requirement met and then not met', steps: '--SD++', finalTotal: 100, score: { ...NEEDS_C2, multiplyByTimes: true } },
    // Loading a saved build gives the same total whichever choice is loaded first.
    { name: 'below 0, saved build with c1 at -2 loaded before c2', load: 'c1/ON#-2,c2', steps: '', total: 120, score: NEEDS_C2 },
    { name: 'below 0, saved build with c2 loaded before c1 at -2', load: 'c2,c1/ON#-2', steps: '', total: 120, score: NEEDS_C2 },
    // 'Multiply by number of selections': the step that reaches count n is worth n times the score,
    // on both sides of 0. Reaching 1 or -1 moves 10 points, reaching 2 or -2 moves 20.
    { name: 'multiplied score, above 0', steps: '++--', totals: [90, 70, 90, 100], score: { multiplyByTimes: true } },
    { name: 'multiplied score, below 0', steps: '--++', totals: [110, 130, 110, 100], score: { multiplyByTimes: true } },
    // The point type cannot go below 0. Going from -1 to 0 takes back 150 of the 250 points, which is
    // allowed. The check must not treat the step as costing 300.
    { name: 'multiplied score, point type cannot go below 0', steps: '-+', totals: [250, 100], score: { multiplyByTimes: true, value: 150 }, point: { belowZeroNotAllowed: true } },
    // Loading a saved build has to give the same total as pressing the buttons.
    { name: 'multiplied score, saved build loaded at -2', load: 'c1/ON#-2', steps: '', total: 130, score: { multiplyByTimes: true } },
    { name: 'multiplied score, saved build loaded at -2, then up 2', load: 'c1/ON#-2', steps: '++', totals: [110, 100], score: { multiplyByTimes: true } },
    // A requirement that becomes met after two minus presses gives 10 for the first press and 20 for the second.
    { name: 'multiplied score, below 0, requirement met after the presses', steps: '--SD', totals: [100, 100, 130, 100], score: { ...NEEDS_C2, multiplyByTimes: true } },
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

let failures = 0;
try {
    const store = await server.ssrLoadModule('/src/lib/store/store.svelte.ts');
    const { app, choiceMap, pointTypeMap, activatedMap, selectedOneMore, selectedOneLess, selectObject, deselectObject, loadActivated } = store;

    for (const scenario of scenarios) {
        app.rows.length = 0;
        app.pointTypes.length = 0;
        choiceMap.clear();
        pointTypeMap.clear();
        activatedMap.clear();

        const point = { id: 'pt', name: 'Points', startingSum: START, initValue: START, activatedId: '', beforeText: '', afterText: '', ...scenario.point };
        const score = { id: 'pt', idx: 's1', value: VALUE, type: '', requireds: [], beforeText: '', afterText: '', showScore: true, ...scenario.score };
        const choice = {
            id: 'c1', title: 'Choice', text: '', image: '', template: 1, objectWidth: '',
            isActive: false, multipleUseVariable: 0, selectedThisManyTimesProp: 0,
            isSelectableMultiple: true, isMultipleUseVariable: true,
            numMultipleTimesMinus: -5, numMultipleTimesPluss: 5,
            requireds: [], addons: [], groups: [], scores: [score],
        };
        const choice2 = {
            id: 'c2', title: 'Second choice', text: '', image: '', template: 1, objectWidth: '',
            isActive: false, multipleUseVariable: 0, selectedThisManyTimesProp: 0,
            requireds: [], addons: [], groups: [], scores: [],
        };
        const row = { id: 'r1', title: '', objects: [choice, choice2], allowedChoices: 0, currentChoices: 0, requireds: [] };
        app.pointTypes.push(point);
        app.rows.push(row);
        pointTypeMap.set(point.id, point);
        choiceMap.set(choice.id, { choice, row });
        choiceMap.set(choice2.id, { choice: choice2, row });

        if (scenario.load) await loadActivated(scenario.load);
        const loadedTotal = point.startingSum;

        const seen = [];
        for (const step of scenario.steps) {
            if (step === '+') await selectedOneMore(choice, row, { linkedObjects: [] });
            else if (step === '-') await selectedOneLess(choice, row, { linkedObjects: [] });
            else if (step === 'S') await selectObject(choice2, row, { linkedObjects: [] });
            else await deselectObject(choice2, row, { linkedObjects: [] });
            seen.push(point.startingSum);
        }

        const loadOk = typeof scenario.total === 'undefined' || loadedTotal === scenario.total;
        const stepsOk = typeof scenario.totals === 'undefined' || (seen.length === scenario.totals.length && seen.every((v, i) => v === scenario.totals[i]));
        const finalOk = typeof scenario.finalTotal === 'undefined' || point.startingSum === scenario.finalTotal;
        const ok = loadOk && stepsOk && finalOk;
        if (!ok) failures += 1;
        console.log(`${ok ? 'PASS' : 'FAIL'}  ${scenario.name}${scenario.steps ? ` (${scenario.steps})` : ''}`);
        if (!loadOk) {
            console.log(`      expected total after loading: ${scenario.total}`);
            console.log(`      actual total after loading:   ${loadedTotal}`);
        }
        if (!stepsOk) {
            console.log(`      expected totals: ${scenario.totals.join(', ')}`);
            console.log(`      actual totals:   ${seen.join(', ')}`);
        }
        if (!finalOk) {
            console.log(`      expected final total: ${scenario.finalTotal}`);
            console.log(`      actual totals:        ${seen.join(', ')}`);
        }
    }
} finally {
    await server.close();
}

console.log(failures === 0 ? '\nAll scenarios passed.' : `\n${failures} scenario(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
