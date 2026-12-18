/*
 * The notebook KERNEL worker (src/lib/canvasNotebook.ts runs every `js` cell here).
 *
 * SEC-G019: this file is served from the app's own origin rather than built into a
 * `blob:` URL, so it can carry its OWN Content-Security-Policy. A dedicated worker
 * created from a `blob:` (local-scheme) URL inherits its creator's policy, so the
 * kernel's `new Function` used to force `'unsafe-eval'` into the whole page's
 * script-src. A worker created from an http(s) URL instead takes its policy from its
 * script's response headers (CSP3 "Initialize a global object's CSP list"; MDN,
 * "CSP in workers"), so `'unsafe-eval'` is granted to this one path and nowhere else:
 * `public/_headers` (production, where Cloudflare's asset layer answers the file
 * without running the Worker) and the matching `headers()` rule in `next.config.js`
 * (next dev). The page's own `worker-src 'self'` is what admits loading it.
 *
 * The protocol is unchanged: the page posts `{ source, frame }` and gets back
 * `{ ok: true, result, runtimeMs }` or `{ ok: false, error, runtimeMs }`.
 *
 * The sequence inside matters: the network globals are deleted BEFORE the helper
 * library is installed and before any cell source is compiled, so there is no window
 * in which a cell could capture a reference to `fetch`. The worker's CSP
 * (`default-src 'none'`) refuses any fetch as well, as a second wall.
 */
self.fetch = undefined; self.XMLHttpRequest = undefined; self.importScripts = undefined;
self.WebSocket = undefined; self.EventSource = undefined; self.Worker = undefined;

function makeStats() {
  const sorted = (v) => [...v].sort((a, b) => a - b);
  const round = (v) => Number(v.toFixed(6));
  const mean = (v) => v.length ? round(v.reduce((t, x) => t + x, 0) / v.length) : null;
  const percentile = (v, p) => {
    if (!v.length) return null;
    const l = sorted(v);
    if (l.length === 1) return round(l[0]);
    const f = Math.min(1, Math.max(0, p));
    const pos = f * (l.length - 1);
    const lo = Math.floor(pos), hi = Math.ceil(pos);
    return lo === hi ? round(l[lo]) : round(l[lo] + (l[hi] - l[lo]) * (pos - lo));
  };
  const variance = (v) => {
    if (v.length < 2) return null;
    const m = v.reduce((t, x) => t + x, 0) / v.length;
    return round(v.reduce((t, x) => t + (x - m) ** 2, 0) / (v.length - 1));
  };
  const stddev = (v) => { const s = variance(v); return s == null ? null : round(Math.sqrt(s)); };
  const correlation = (xs, ys) => {
    const n = Math.min(xs.length, ys.length);
    if (n < 2) return null;
    const mx = xs.slice(0, n).reduce((t, x) => t + x, 0) / n;
    const my = ys.slice(0, n).reduce((t, y) => t + y, 0) / n;
    let cov = 0, vx = 0, vy = 0;
    for (let i = 0; i < n; i += 1) {
      const dx = xs[i] - mx, dy = ys[i] - my;
      cov += dx * dy; vx += dx * dx; vy += dy * dy;
    }
    return vx <= 0 || vy <= 0 ? null : round(cov / Math.sqrt(vx * vy));
  };
  const summarize = (v) => {
    if (!v.length) return null;
    const l = sorted(v);
    const q1 = percentile(l, 0.25), q3 = percentile(l, 0.75);
    const iqr = round(q3 - q1);
    return { count: l.length, mean: mean(l), stddev: stddev(l), min: round(l[0]), q1,
      median: percentile(l, 0.5), q3, max: round(l[l.length - 1]), iqr,
      outlierLow: round(q1 - 1.5 * iqr), outlierHigh: round(q3 + 1.5 * iqr) };
  };
  const zScores = (v) => {
    const m = mean(v), s = stddev(v);
    return m == null || s == null || s === 0 ? v.map(() => 0) : v.map((x) => round((x - m) / s));
  };
  const linearFit = (v) => {
    if (v.length < 2) return null;
    const n = v.length;
    const mx = (n - 1) / 2;
    const my = v.reduce((t, x) => t + x, 0) / n;
    let cov = 0, vx = 0;
    for (let i = 0; i < n; i += 1) { cov += (i - mx) * (v[i] - my); vx += (i - mx) ** 2; }
    if (vx <= 0) return null;
    const slope = cov / vx, intercept = my - slope * mx;
    let res = 0, tot = 0;
    for (let i = 0; i < n; i += 1) { res += (v[i] - (intercept + slope * i)) ** 2; tot += (v[i] - my) ** 2; }
    return { slope: round(slope), intercept: round(intercept), r2: tot <= 0 ? 1 : round(Math.max(0, 1 - res / tot)) };
  };
  const histogram = (v, maxBins) => {
    if (!v.length) return [];
    const l = sorted(v), min = l[0], max = l[l.length - 1];
    if (min === max) return [{ start: min, end: max, count: l.length, label: String(round(min)) }];
    const iqr = (percentile(l, 0.75) ?? 0) - (percentile(l, 0.25) ?? 0);
    const width = iqr > 0 ? 2 * iqr / Math.cbrt(l.length) : 0;
    const suggested = width > 0 ? Math.ceil((max - min) / width) : Math.ceil(Math.log2(l.length) + 1);
    const bins = Math.max(1, Math.min(maxBins || 20, suggested));
    const step = (max - min) / bins;
    const out = Array.from({ length: bins }, (_, i) => ({
      start: round(min + i * step), end: round(i === bins - 1 ? max : min + (i + 1) * step), count: 0, label: '',
    }));
    out.forEach((b) => { b.label = b.start + ' – ' + b.end; });
    for (const x of l) out[Math.min(bins - 1, Math.floor((x - min) / step))].count += 1;
    return out;
  };
  const median = (v) => percentile(v, 0.5);
  const mode = (v) => {
    if (!v.length) return null;
    const counts = new Map();
    for (const x of v) counts.set(x, (counts.get(x) || 0) + 1);
    let best = null, bestCount = 0;
    for (const [x, c] of counts) if (c > bestCount || (c === bestCount && best != null && x < best)) { best = x; bestCount = c; }
    return best == null ? null : round(best);
  };
  return { mean, median, percentile, variance, stddev, correlation, summarize, zScores, linearFit, histogram, mode };
}

function makeInfer() {
  const round = (v) => Number(v.toFixed(6));
  const Z = { 0.8: 1.281552, 0.9: 1.644854, 0.95: 1.959964, 0.99: 2.575829 };
  const crit = (l) => Z[l] || Z[0.95];
  const normalCdf = (z) => {
    const sign = z < 0 ? -1 : 1, x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
    const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return 0.5 * (1 + sign * erf);
  };
  const proportionInterval = (s, n, level) => {
    if (!(n > 0) || s < 0 || s > n) return null;
    const l = level || 0.95, z = crit(l), p = s / n, d = 1 + z * z / n;
    const c = (p + z * z / (2 * n)) / d;
    const m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return { low: round(Math.max(0, c - m)), high: round(Math.min(1, c + m)), level: l };
  };
  const meanInterval = (v, level) => {
    if (v.length < 2) return null;
    const l = level || 0.95;
    const m = v.reduce((t, x) => t + x, 0) / v.length;
    const sd = Math.sqrt(v.reduce((t, x) => t + (x - m) ** 2, 0) / (v.length - 1));
    const margin = crit(l) * sd / Math.sqrt(v.length);
    return { mean: round(m), sampleSize: v.length, low: round(m - margin), high: round(m + margin), level: l };
  };
  const twoProportionTest = (bs, bn, vs, vn, level) => {
    if (!(bn > 0) || !(vn > 0)) return null;
    const l = level || 0.95, br = bs / bn, vr = vs / vn, lift = vr - br;
    const pooled = (bs + vs) / (bn + vn);
    const pe = Math.sqrt(pooled * (1 - pooled) * (1 / bn + 1 / vn));
    const z = pe > 0 ? lift / pe : 0;
    const p = round(2 * (1 - normalCdf(Math.abs(z))));
    const zc = crit(l);
    const ue = Math.sqrt(br * (1 - br) / bn + vr * (1 - vr) / vn);
    return { baseRate: round(br), variantRate: round(vr), absoluteLift: round(lift),
      relativeLift: br > 0 ? round(lift / br) : null, zScore: round(z), pValue: p,
      interval: { low: round(lift - zc * ue), high: round(lift + zc * ue), level: l },
      significant: p < 1 - l };
  };
  return { normalCdf, proportionInterval, meanInterval, twoProportionTest };
}

self.onmessage = (event) => {
  const { source, frame } = event.data;
  const started = Date.now();
  try {
    const stats = makeStats();
    const infer = makeInfer();
    const df = {
      columns: frame.columns,
      rows: frame.rows,
      get length() { return frame.rows.length; },
      col(name) { return frame.rows.map((r) => r[name]); },
      nums(name) {
        return frame.rows.map((r) => {
          const raw = r[name];
          if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
          if (typeof raw !== 'string') return null;
          const cleaned = raw.trim().replace(/[$£€¥,\s]/g, '').replace(/%$/, '');
          if (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(cleaned)) return null;
          const n = Number(cleaned);
          return Number.isFinite(n) ? n : null;
        }).filter((n) => n != null);
      },
      where(fn) { return { columns: frame.columns, rows: frame.rows.filter(fn), col: df.col, nums: df.nums, where: df.where, groupBy: df.groupBy }; },
      groupBy(name) {
        const out = new Map();
        for (const r of frame.rows) {
          const k = String(r[name] ?? '');
          if (!out.has(k)) out.set(k, []);
          out.get(k).push(r);
        }
        return out;
      },
    };
    // The trailing expression is the result. A cell that is pure statements does not
    // parse as a return, so the plain body is run instead and reports undefined —
    // rather than failing with a syntax error the author did not write.
    let fn;
    try { fn = new Function('df', 'stats', 'infer', 'return (' + source + '\n);'); }
    catch { fn = new Function('df', 'stats', 'infer', source); }
    let result;
    try { result = fn(df, stats, infer); }
    catch (inner) {
      // A wrapped expression can compile and then throw for a reason that is really a
      // syntax problem: a cell of pure statements parses as a comma expression and
      // fails at runtime. Retry it as a plain body before reporting the error.
      fn = new Function('df', 'stats', 'infer', source);
      result = fn(df, stats, infer);
    }
    self.postMessage({ ok: true, result, runtimeMs: Date.now() - started });
  } catch (error) {
    self.postMessage({ ok: false, error: String(error && error.message ? error.message : error), runtimeMs: Date.now() - started });
  }
};
