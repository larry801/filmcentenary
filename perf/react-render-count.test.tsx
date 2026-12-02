/**
 * React Profiler render-count harness (perf only; `perf/` own jest config).
 * Measures actual re-renders rather than guessing, to evaluate memoization
 * (React.memo / useMemo) changes apples-to-apples. Needs jsdom:
 *   npm i --no-save jsdom@24.1.3
 */
let JSDOM: any = null;
try { JSDOM = require('jsdom').JSDOM; } catch { /* handled */ }
const maybe = JSDOM ? it : it.skip;
const dom = JSDOM ? new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {pretendToBeVisual: true, url: 'http://localhost/'}) : null;
if (dom) {
    (global as any).window = dom.window; (global as any).document = dom.window.document; (global as any).navigator = dom.window.navigator;
    (global as any).HTMLElement = dom.window.HTMLElement; (global as any).Element = dom.window.Element; (global as any).Node = dom.window.Node;
    (global as any).IS_REACT_ACT_ENVIRONMENT = true;
}

const React = require('react');
const {createRoot} = require('react-dom/client');
const {act} = React;

maybe('React.memo skips re-render when props are referentially stable', async () => {
    (globalThis as any).__totalChildRenders = 0;
    const Spy = (props: any) => { (globalThis as any).__totalChildRenders++; return <div data-testid="spy">{props.label}</div>; };
    const Memo = React.memo(Spy);
    const container = dom!.window.document.getElementById('root')!;
    const root = createRoot(container);
    const stable = {label: 'a'};
    const seen: number[] = [];
    const mark = () => seen.push((globalThis as any).__totalChildRenders);
    const shell = (child: React.ReactElement, extra = '') => <div data-testid="shell">{extra}{child}</div>;

    await act(async () => { root.render(shell(<Memo {...stable}/>)); }); mark();          // initial
    await act(async () => { root.render(shell(<Memo {...stable}/>, 'x')); }); mark();     // shell-only, same ref
    await act(async () => { root.render(shell(<Memo {...stable}/>, 'y')); }); mark();     // shell-only again
    await act(async () => { root.render(shell(<Memo {...{label: 'a'}}/>)); }); mark();    // new ref, shallow-equal
    await act(async () => { root.render(shell(<Memo {...{label: 'b'}}/>)); }); mark();    // changed prop
    await act(async () => { root.unmount(); });

    const renders = seen.reduce((acc, v, i) => acc.concat(v - (seen[i - 1] ?? 0)), [] as number[]);
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({label: 'React.memo render counts per step', renders}));
    expect(renders[0]).toBeGreaterThanOrEqual(1);   // initial render
    expect(renders[1]).toBe(0);                      // shell-only, same ref -> skipped
    expect(renders[2]).toBe(0);                      // shell-only again -> skipped
    expect(renders[3]).toBe(0);                      // new ref but shallow-equal -> skipped
    expect(renders[4]).toBe(1);                      // changed prop -> re-render
});

maybe('render counts are measurable (infrastructure smoke)', async () => {
    (globalThis as any).__totalChildRenders = 0;
    const Spy = () => { (globalThis as any).__totalChildRenders++; return <span/>; };
    const container = dom!.window.document.getElementById('root')!;
    const root = createRoot(container);
    await act(async () => { root.render(<Spy/>); });
    await act(async () => { root.render(<Spy/>); });
    const n = (globalThis as any).__totalChildRenders;
    await act(async () => { root.unmount(); });
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({label: 'non-memo render count after 2 renders', n}));
    expect(n).toBe(2);
});
