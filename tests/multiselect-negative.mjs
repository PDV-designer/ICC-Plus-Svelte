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

// steps: '+' presses plus, '-' presses minus. totals: expected point total after each step.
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
    // 'Multiply by number of selections': the step that reaches count n is worth n times the score,
    // on both sides of 0. Reaching 1 or -1 moves 10 points, reaching 2 or -2 moves 20.
    { name: 'multiplied score, above 0', steps: '++--', totals: [90, 70, 90, 100], score: { multiplyByTimes: true } },
    { name: 'multiplied score, below 0', steps: '--++', totals: [110, 130, 110, 100], score: { multiplyByTimes: true } },
    // The point type cannot go below 0. Going from -1 to 0 takes back 150 of the 250 points, which is
    // allowed. The check must not treat the step as costing 300.
    { name: 'multiplied score, point type cannot go below 0', steps: '-+', totals: [250, 100], score: { multiplyByTimes: true, value: 150 }, point: { belowZeroNotAllowed: true } },
    // Loading a saved build has to give the same total as pressing the buttons.
    { name: 'multiplied score, saved build loaded at -2', load: 'c1/ON#-2', steps: '', totals: [], total: 130, score: { multiplyByTimes: true } },
    { name: 'multiplied score, saved build loaded at -2, then up 2', load: 'c1/ON#-2', steps: '++', totals: [110, 100], score: { multiplyByTimes: true } },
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
    const { app, choiceMap, pointTypeMap, activatedMap, selectedOneMore, selectedOneLess, loadActivated } = store;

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
        const row = { id: 'r1', title: '', objects: [choice], allowedChoices: 0, currentChoices: 0, requireds: [] };
        app.pointTypes.push(point);
        app.rows.push(row);
        pointTypeMap.set(point.id, point);
        choiceMap.set(choice.id, { choice, row });

        if (scenario.load) await loadActivated(scenario.load);
        const loadedTotal = point.startingSum;

        const seen = [];
        for (const step of scenario.steps) {
            if (step === '+') await selectedOneMore(choice, row, { linkedObjects: [] });
            else await selectedOneLess(choice, row, { linkedObjects: [] });
            seen.push(point.startingSum);
        }

        const loadOk = typeof scenario.total === 'undefined' || loadedTotal === scenario.total;
        const ok = loadOk && seen.length === scenario.totals.length && seen.every((v, i) => v === scenario.totals[i]);
        if (!ok) failures += 1;
        console.log(`${ok ? 'PASS' : 'FAIL'}  ${scenario.name}${scenario.steps ? ` (${scenario.steps})` : ''}`);
        if (!loadOk) {
            console.log(`      expected total after loading: ${scenario.total}`);
            console.log(`      actual total after loading:   ${loadedTotal}`);
        }
        if (!ok && scenario.totals.length > 0) {
            console.log(`      expected totals: ${scenario.totals.join(', ')}`);
            console.log(`      actual totals:   ${seen.join(', ')}`);
        }
    }
} finally {
    await server.close();
}

console.log(failures === 0 ? '\nAll scenarios passed.' : `\n${failures} scenario(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
