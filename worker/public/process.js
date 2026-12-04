// View-only processing for the spectrum page, matching exSpy's results (data/fixtures/process.json) and Larch's
// edge-step normalisation (data/fixtures/preedge.json).

const nearest = (x, v) => {
  let best = 0;
  for (let i = 1; i < x.length; i++) if (Math.abs(x[i] - v) < Math.abs(x[best] - v)) best = i;
  return best;
};

/**
 * Power-law background A·E^-r over the whole energy range, estimated from the window [lo, hi] by the two-area method
 * as exSpy's remove_background(signal_range=(lo, hi)) does. Null when the window is too narrow or the fit fails.
 */
export function powerLaw(x, y, lo, hi) {
  const p = powerLawParams(x, y, lo, hi);
  return p && x.map((e) => p.A * e ** -p.r * p.step);
}

/** The A and r of powerLaw, and the channel width that the binned model is multiplied by. */
function powerLawParams(x, y, lo, hi) {
  let i1 = nearest(x, lo);
  let i4 = nearest(x, hi);
  if ((i1 + i4) % 2) i4--;
  if (i4 === i1) i4 += 2;
  if (i4 <= i1 || i4 >= x.length) return null;
  const i3 = (i1 + i4) / 2;
  let I1 = 0;
  let I2 = 0;
  for (let i = i1; i < i3; i++) I1 += y[i];
  for (let i = i3; i < i4; i++) I2 += y[i];
  const [x1, x2, x3, x4] = [x[i1], x[i3], x[i3], x[i4]];
  const r = (2 * Math.log(((I1 / I2) * (x4 - x3)) / (x2 - x1))) / Math.log((x4 * x3) / x2 / x1);
  const k = 1 - r;
  const A1 = (k * I1) / (x2 ** k - x1 ** k);
  const A2 = (k * I2) / (x4 ** k - x3 ** k);
  const A = (A1 * I1 + A2 * I2) / (I1 + I2);
  if (!Number.isFinite(A) || !Number.isFinite(r)) return null;
  // exSpy treats EELS counts as binned: A comes from plain sums and the model is multiplied by the channel width.
  return { A, r, step: (x.at(-1) - x[0]) / (x.length - 1) };
}

/** Solve a small dense system by Gaussian elimination with partial pivoting. */
function solve(M, b) {
  const n = b.length;
  const a = M.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = c + 1; r < n; r++) {
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  const out = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = a[r][n];
    for (let k = r + 1; k < n; k++) s -= a[r][k] * out[k];
    out[r] = s / a[r][r];
  }
  return out;
}

/** Least-squares polynomial of the given order through (t, v), evaluated (or its first derivative, with deriv) at each of `at`. */
function polyAt(t, v, order, at, deriv = 0) {
  const n = order + 1;
  const M = Array.from({ length: n }, () => new Array(n).fill(0));
  const b = new Array(n).fill(0);
  t.forEach((ti, j) => {
    for (let r = 0; r < n; r++) {
      b[r] += v[j] * ti ** r;
      for (let c = 0; c < n; c++) M[r][c] += ti ** (r + c);
    }
  });
  const coef = solve(M, b);
  return at.map((a) => coef.reduce((s, c, p) => s + (deriv ? (p ? p * c * a ** (p - 1) : 0) : c * a ** p), 0));
}

/** Savitzky–Golay smoothing like scipy's savgol_filter (mode "interp"), which exSpy's smooth_savitzky_golay uses. */
export function savitzkyGolay(y, window, order, deriv = 0, delta = 1) {
  const n = y.length;
  if (window > n || window <= order) return y.slice();
  const h = (window - 1) / 2;
  const t = Array.from({ length: window }, (_, j) => j - h);
  // Fitting a unit impulse at each window position gives the convolution weights for the centre point.
  const weights = t.map((_, j) => polyAt(t, t.map((_, k) => +(k === j)), order, [0], deriv)[0] / delta ** deriv);
  const out = new Array(n);
  for (let i = h; i < n - h; i++) {
    let s = 0;
    for (let j = 0; j < window; j++) s += weights[j] * y[i - h + j];
    out[i] = s;
  }
  const ends = Array.from({ length: h }, (_, j) => j - h);
  polyAt(t, y.slice(0, window), order, ends, deriv).forEach((v, j) => (out[j] = v / delta ** deriv));
  polyAt(t, y.slice(n - window), order, ends.map((e) => -e), deriv).forEach((v, j) => (out[n - 1 - j] = v / delta ** deriv));
  return out;
}

/**
 * Background, then Fourier-ratio deconvolution if a low-loss spectrum { x, y } is given, then smoothing, then
 * normalisation (to the maximum, the area, or the edge step with preEdge's `edge` options). `fit` is the background
 * on the same scale as `y`, for drawing; `frd` is the deconvolution's { fwhm, threshold } or { error }; `edge` is
 * preEdge's result.
 */
export function processSpectrum(x, y, { background, window, smooth, normalise, edge = {}, lowloss = null }) {
  let fit = background ? powerLaw(x, y, window[0], window[1]) : null;
  let out = background === "subtract" && fit ? y.map((v, i) => v - fit[i]) : y.slice();
  let frd = null;
  if (lowloss) {
    const step = (x.at(-1) - x[0]) / (x.length - 1);
    const llStep = (lowloss.x.at(-1) - lowloss.x[0]) / (lowloss.x.length - 1);
    if (background === "subtract" && !fit) frd = { error: "no power law fits the background window. Pick a wider one before the edge." };
    else if (x.some((e, i) => i && Math.abs(e - x[i - 1] - step) > 1e-3 * step)) frd = { error: "the energy channels of this spectrum are not evenly spaced." };
    else {
      const ll = Math.abs(llStep - step) > 1e-6 * step ? resample(lowloss.x, lowloss.y, step) : lowloss;
      frd = fourierRatio(x, out, ll.x, ll.y);
      if (frd.y) [out, fit] = [frd.y, null];
      delete frd.y;
    }
  }
  if (smooth) out = savitzkyGolay(out, smooth, 2);
  if (normalise === "edge") {
    const r = preEdge(x, out, edge);
    return { y: r.y ?? out, fit: null, frd, edge: r };
  }
  const f = normalise === "max" ? Math.max(...out) : normalise === "area" ? out.reduce((s, v) => s + v, 0) : 1;
  if (f !== 1 && f) {
    out = out.map((v) => v / f);
    fit = fit?.map((v) => v / f);
  }
  return { y: out, fit, frd };
}

// ---- Fourier-ratio deconvolution, as exSpy's fourier_ratio_deconvolution ------------------------------------------

/** The smallest length ≥ n with no prime factor above 11, as scipy.fft.next_fast_len(n), which exSpy pads to. */
export function nextFastLen(n) {
  for (let m = n; ; m++) {
    let k = m;
    for (const p of [2, 3, 5, 7, 11]) while (k % p === 0) k /= p;
    if (k === 1) return m;
  }
}

/** In-place radix-2 FFT of (re, im); the length must be a power of two. */
function fft2(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = ((inverse ? 2 : -2) * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const [c, s] = [Math.cos(a * k), Math.sin(a * k)];
        const [p, q] = [i + k, i + k + len / 2];
        const tr = re[q] * c - im[q] * s;
        const ti = re[q] * s + im[q] * c;
        [re[q], im[q]] = [re[p] - tr, im[p] - ti];
        re[p] += tr;
        im[p] += ti;
      }
    }
  }
}

/** Discrete Fourier transform of any length (Bluestein's chirp-z through a power-of-two FFT). Unnormalised both ways. */
function dft(re, im, inverse = false) {
  const n = re.length;
  if (!(n & (n - 1))) {
    const [r, i] = [Float64Array.from(re), Float64Array.from(im)];
    fft2(r, i, inverse);
    return [r, i];
  }
  const m = 2 ** Math.ceil(Math.log2(2 * n - 1));
  const sign = inverse ? 1 : -1;
  // k² mod 2n keeps the chirp's angle small, so it stays exact for long inputs.
  const wr = new Float64Array(n);
  const wi = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const a = (sign * Math.PI * ((k * k) % (2 * n))) / n;
    [wr[k], wi[k]] = [Math.cos(a), Math.sin(a)];
  }
  const [ar, ai, br, bi] = [new Float64Array(m), new Float64Array(m), new Float64Array(m), new Float64Array(m)];
  for (let k = 0; k < n; k++) {
    ar[k] = re[k] * wr[k] - im[k] * wi[k];
    ai[k] = re[k] * wi[k] + im[k] * wr[k];
    br[k] = wr[k];
    bi[k] = -wi[k];
    if (k) [br[m - k], bi[m - k]] = [wr[k], -wi[k]];
  }
  fft2(ar, ai, false);
  fft2(br, bi, false);
  for (let k = 0; k < m; k++) [ar[k], ai[k]] = [ar[k] * br[k] - ai[k] * bi[k], ar[k] * bi[k] + ai[k] * br[k]];
  fft2(ar, ai, true);
  const outR = new Float64Array(n);
  const outI = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const [r, i] = [ar[k] / m, ai[k] / m];
    outR[k] = r * wr[k] - i * wi[k];
    outI[k] = r * wi[k] + i * wr[k];
  }
  return [outR, outI];
}

/** numpy.fft.rfft(y, n): the first n/2 + 1 bins of the transform of y cut or zero-padded to n. */
function rfft(y, n) {
  const re = new Float64Array(n);
  re.set(y.slice(0, n));
  const [r, i] = dft(re, new Float64Array(n));
  const m = Math.floor(n / 2) + 1;
  return [r.slice(0, m), i.slice(0, m)];
}

/** numpy.fft.irfft(Y) with its default length, 2 (m − 1) for m bins; the imaginary parts of the first and last bins are dropped. */
function irfft(yr, yi) {
  const m = yr.length;
  const n = 2 * (m - 1);
  const [re, im] = [new Float64Array(n), new Float64Array(n)];
  for (let k = 0; k < m; k++) [re[k], im[k]] = [yr[k], k === 0 || k === m - 1 ? 0 : yi[k]];
  for (let k = 1; k < m - 1; k++) [re[n - k], im[n - k]] = [yr[k], -yi[k]];
  return Array.from(dft(re, im, true)[0], (v) => v / n);
}

/**
 * exSpy's estimate_elastic_scattering_threshold: the first minimum of the slope of the smoothed low-loss spectrum
 * between 1 and 11 eV, where the zero-loss peak gives way to inelastic scattering. Null if there is none.
 */
export function elasticThreshold(x, y, start = 1, window = 10) {
  const step = (x.at(-1) - x[0]) / (x.length - 1);
  const index = (v) => (v > x[0] && v <= x.at(-1) ? nearest(x, v) : null);
  const i1 = index(start) ?? 0;
  const i2 = index(start + window) ?? x.length - 1;
  if (i2 < i1 + 10) return null;
  const d = savitzkyGolay(y.slice(i1, i2), 5, 3, 1, step).map(Math.abs);
  const k = d.indexOf(Math.min(...d));
  return k > 0 ? x[i1 + k] : null;
}

/** Full width at half maximum of the tallest peak; each crossing from a cubic through the four channels around it, close to HyperSpy's interpolating spline. */
export function peakWidth(x, y) {
  const top = y.indexOf(Math.max(...y));
  const half = y[top] / 2;
  let [l, r] = [top, top];
  while (l > 0 && y[l] > half) l--;
  while (r < y.length - 1 && y[r] > half) r++;
  if (y[l] > half || y[r] > half) return null;
  const cross = (a, b) => {
    const pts = [a - 1, a, b, b + 1].filter((i) => i >= 0 && i < y.length);
    const at = (e) => pts.reduce((sum, i) => sum + y[i] * pts.reduce((w, j) => (j === i ? w : (w * (e - x[j])) / (x[i] - x[j])), 1), 0) - half;
    let [lo, hi] = [x[a], x[b]];
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (Math.sign(at(mid)) === Math.sign(at(lo))) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  return cross(r - 1, r) - cross(l, l + 1);
}

const extrapolate = (x, y, window, extra) => {
  const p = powerLawParams(x, y, x[x.length - window], x.at(-1));
  if (!p) return null;
  const xs = [...x, ...Array.from({ length: extra }, (_, k) => x.at(-1) + p.step * (k + 1))];
  return { x: xs, y: [...y, ...xs.slice(x.length).map((e) => p.A * e ** -p.r * p.step)] };
};

const hanningTaper = (y) => {
  const c = Math.max(20, Math.round(y.length * 0.02));
  const w = (k) => 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (2 * c - 1));
  const out = y.slice();
  for (let k = 0; k < c; k++) {
    out[k] *= w(k);
    out[out.length - c + k] *= w(c + k);
  }
  return out;
};

/**
 * Removes plural scattering from a background-subtracted core-loss spectrum (cx, cy) with a low-loss spectrum of the
 * same area (lx, ly) on channels of the same width, as exSpy's fourier_ratio_deconvolution with its defaults: both
 * extrapolated with a power law and tapered, the ratio of their transforms reconvolved with a Gaussian as wide as the
 * zero-loss peak, and scaled by the zero-loss intensity. Returns { y, fwhm, threshold }, or { error }.
 */
export function fourierRatio(cx, cy, lx, ly, { fwhm = null, threshold = null } = {}) {
  threshold ??= elasticThreshold(lx, ly);
  if (threshold === null) return { error: "no end of the zero-loss peak was found between 1 and 11 eV in the low-loss spectrum." };
  const cl = extrapolate(cx, cy, 20, 100);
  const ll = extrapolate(lx, ly, 100, 100);
  if (!cl || !ll) return { error: "the ends of the spectra could not be extrapolated with a power law." };
  const llTaper = hanningTaper(ll.y);
  const clTaper = hanningTaper(cl.y);
  // Like exSpy, the zero-loss intensity is summed after the taper.
  const iz = nearest(lx, threshold);
  let I0 = 0;
  for (let i = 0; i < iz; i++) I0 += llTaper[i];
  fwhm ??= peakWidth(ll.x, llTaper);
  if (!fwhm) return { error: "the width of the zero-loss peak could not be measured." };
  const size = nextFastLen(llTaper.length + cx.length - 1);
  const sigma = fwhm / 2.3548;
  const step = (lx.at(-1) - lx[0]) / (lx.length - 1);
  const zl = Array.from({ length: size }, (_, k) => Math.exp(-((lx[0] + step * k) ** 2) / (2 * sigma ** 2)) / (sigma * Math.sqrt(2 * Math.PI)));
  const [zr, zi] = rfft(zl, size);
  const [kr, ki] = rfft(clTaper, size);
  const [lr, li] = rfft(llTaper, size);
  const [or, oi] = [new Float64Array(zr.length), new Float64Array(zr.length)];
  for (let k = 0; k < zr.length; k++) {
    const nr = zr[k] * kr[k] - zi[k] * ki[k];
    const ni = zr[k] * ki[k] + zi[k] * kr[k];
    const den = lr[k] ** 2 + li[k] ** 2;
    or[k] = (nr * lr[k] + ni * li[k]) / den;
    oi[k] = (ni * lr[k] - nr * li[k]) / den;
  }
  return { y: irfft(or, oi).slice(0, cx.length).map((v) => v * I0), fwhm, threshold };
}

/** The low-loss spectrum on the core-loss spectrum's channel width, which Fourier-ratio deconvolution needs. */
export function resample(x, y, step) {
  const n = Math.floor((x.at(-1) - x[0]) / step + 1e-9) + 1;
  const xs = Array.from({ length: n }, (_, k) => x[0] + k * step);
  return { x: xs, y: interpAt(x, y, xs) };
}

// ---- Edge-step normalisation, as Larch's pre_edge (xraylarch 2026.3.1) ----------------------------------------------

/** Python's round(): halves go to the even neighbour. Larch rounds its default ranges with it. */
const pyRound = (v) => {
  const r = Math.round(v);
  return Math.abs(v % 1) === 0.5 && r % 2 ? r - 1 : r;
};
/** Larch's index_of: the last index at or below v, or 0. */
const indexOf = (x, v) => {
  if (v < x[0]) return 0;
  let i = x.length - 1;
  while (x[i] > v) i--;
  return i;
};
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const gradient = (f) => f.map((_, i) => (i === 0 ? f[1] - f[0] : i === f.length - 1 ? f[i] - f[i - 1] : (f[i + 1] - f[i - 1]) / 2));
/** Linear interpolation of (x, y) at each of the sorted `at`, held constant beyond the ends, as np.interp. */
const interpAt = (x, y, at) => {
  let j = 0;
  return at.map((e) => {
    if (e <= x[0]) return y[0];
    if (e >= x.at(-1)) return y.at(-1);
    while (x[j + 1] < e) j++;
    return ((y[j + 1] - y[j]) / (x[j + 1] - x[j])) * (e - x[j]) + y[j];
  });
};

/**
 * Larch's remove_dups: a repeated energy is nudged up by 0.5 meV. It is not idempotent, and Larch runs it twice before
 * fitting and a third time inside _finde0, so the page does too.
 */
function removeDups(x, tiny = 5e-4) {
  let step = Infinity;
  for (let i = 1; i < x.length; i++) step = Math.min(step, x[i] - x[i - 1]);
  if (step > 10 * tiny) return x;
  const add = [0];
  for (let i = 1; i < x.length; i++) add[i] = Math.abs(x[i] - x[i - 1]) < tiny ? add[i - 1] + tiny : 0;
  return x.map((v, i) => v + add[i]);
}

/** Larch's smooth(x, y, sigma=step, xstep=step): a Lorentzian convolution on a uniform grid, mirrored at the ends. */
function lorentzSmooth(x, y, step) {
  const xmin = step * Math.trunc((x[0] - 5 * step) / step);
  const xmax = step * Math.trunc((x.at(-1) + 5 * step) / step);
  const n = Math.min(1 + Math.trunc(Math.abs(xmax - xmin + step * 0.1) / step), 50 * x.length);
  const grid = Array.from({ length: n }, (_, i) => (i === n - 1 ? xmax : xmin + i * ((xmax - xmin) / (n - 1))));
  const y0 = interpAt(x, y, grid);
  // Larch's width in grid steps, step * (1 / step), can be a hair under 1.
  const sigma = step * (1 / step);
  const win = Array.from({ length: 2 * n }, (_, i) => 1 / (1 + ((i - n) / sigma) ** 2));
  const total = win.reduce((s, v) => s + v, 0);
  const y1 = [...y0.slice(1).reverse(), ...y0, ...y0.toReversed()];
  const y2 = grid.map((_, k) => {
    let s = 0;
    for (let j = 0; j < 2 * n; j++) s += (win[j] / total) * y1[k + 2 * n - 1 - j];
    return s;
  });
  return interpAt(grid, y2, x);
}

/**
 * Larch's np.where(np.diff(np.argsort(x)) == 1)[0]: the indices i where the sort order steps by one. On a sorted axis
 * this drops the last point; on one that remove_dups left unsorted, it drops more.
 */
function stepsByOne(x) {
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b] || a - b);
  return order.slice(0, -1).flatMap((o, i) => (order[i + 1] - o === 1 ? [i] : []));
}

/** Larch's find_energy_step; NaN for fewer than 100 points, as there. */
function energyStep(x) {
  const skip = Math.floor(0.01 * x.length);
  const kept = stepsByOne(x).map((i) => x[i]).slice(skip, skip ? -skip : 0);
  const diffs = kept.slice(1).map((v, i) => v - kept[i]).sort((a, b) => a - b).slice(skip, skip + 10);
  return diffs.length ? mean(diffs) : NaN;
}

/** Larch's _finde0: the steepest point of mu (optionally smoothed) that has steep neighbours, skipping the ends. */
function steepest(energy, mu, step, smooth) {
  const deduped = removeDups(energy);
  const keep = stepsByOne(deduped);
  const en = keep.map((i) => deduped[i]);
  const m = keep.map((i) => mu[i]);
  step ??= energyStep(en);
  const nmin = Math.max(3, Math.floor(en.length * 0.02));
  const ge = gradient(en);
  let d = gradient(m).map((v, i) => v / ge[i]);
  if (smooth) d = lorentzSmooth(en, d, step);
  d = d.map((v) => (Number.isFinite(v) ? v : -1));
  const mid = d.slice(nmin, -nmin);
  const lo = Math.min(...mid);
  const ptp = Math.max(1e-10, Math.max(...mid) - lo);
  d = d.map((v) => (v - lo) / ptp);
  let high = en.length > 20 ? 0.6 : 0.3;
  const above = () => d.flatMap((v, i) => (v > high ? [i] : []));
  let pts = above();
  if (pts.length < 3)
    for (let k = 0; k < 2 && pts.length <= 3; k++) {
      high *= 0.5;
      pts = above();
    }
  if (pts.length < 3) pts = d.map((_, i) => i);
  const set = new Set(pts);
  let [imax, dmax] = [0, 0];
  for (const i of pts) {
    if (i < nmin || i > en.length - nmin) continue;
    if (d[i] > dmax && set.has(i + 1) && set.has(i - 1)) [imax, dmax] = [i, d[i]];
  }
  return { e: en[imax], i: imax, step };
}

/** Larch's find_e0: E0 is the maximum of dmu/dE, found roughly, then refined on a smoothed derivative near it. */
export function findE0(energy, mu) {
  const n = energy.length;
  let { e: e1, i: ie0, step: step1 } = steepest(energy, mu, null, false);
  let [start, stop] = [Math.max(3, ie0 - 75), Math.min(ie0 + 75, n - 3)];
  // Larch's guard against glitches near the start.
  if (ie0 < 0.05 * n) {
    e1 = mean(energy);
    [start, stop] = [Math.max(3, ie0 - 20), n - 3];
  }
  // Python's min(1.0, nan) is 1.0.
  const clamp = (v) => (Number.isNaN(v) ? 1 : Math.max(0.01, Math.min(1, v)));
  const step = 0.5 * (clamp(step1) + clamp(e1 / 25000));
  const { e, i } = steepest(energy.slice(start, stop), mu.slice(start, stop), step, true);
  return i < 1 ? energy[start + 2] : e;
}

/**
 * Larch's pre_edge with its defaults (npre=1, nvict=0). Null options take Larch's defaults, and the result has the
 * values used. `flat` gives Larch's flattened curve.
 */
export function preEdge(x, mu, { e0 = null, pre1 = null, pre2 = null, norm1 = null, norm2 = null, flat = false } = {}) {
  const energy = removeDups(removeDups(x));
  const n = energy.length;
  if (n < 20) return { error: "too few points." };
  if (e0 === null || !(e0 >= energy[1] && e0 <= energy[n - 2])) e0 = findE0(energy, mu);
  const ie0 = nearest(energy, e0);
  const rel = energy.map((e) => e - e0);
  pre1 ??= ie0 > 20 ? 5 * pyRound((energy[1] - e0) / 5) : 2 * pyRound((energy[1] - e0) / 2);
  pre1 = Math.max(pre1, energy[0] - e0);
  pre2 ??= 0.5 * pre1;
  if (pre1 > pre2) [pre1, pre2] = [pre2, pre1];
  const top = energy[n - 1] - e0;
  norm2 ??= 5 * pyRound(top / 5);
  if (norm2 < 0) norm2 = top - norm2;
  norm2 = Math.min(norm2, top);
  norm1 ??= Math.min(25, 5 * pyRound(norm2 / 15));
  if (norm1 > norm2) [norm1, norm2] = [norm2, norm1];
  norm1 = Math.min(norm1, norm2 - 2);
  let nnorm = norm2 - norm1 < 30 ? 0 : norm2 - norm1 < 300 ? 1 : 2;

  // Fits use energies relative to E0, which gives the same polynomial as Larch's but keeps the sums well conditioned.
  let [p1, p2] = [indexOf(energy, pre1 + e0), nearest(energy, pre2 + e0)];
  let pre;
  if (indexOf(rel, pre2) - indexOf(rel, pre1) < 3) {
    if (p2 === p1) p2++;
    pre = energy.map(() => mean(mu.slice(p1, p2)));
  } else {
    if (p2 - p1 < 2) p2 = Math.min(n, p1 + 2);
    pre = polyAt(rel.slice(p1, p2), mu.slice(p1, p2), 1, rel);
  }
  [p1, p2] = [Math.min(indexOf(energy, norm1 + e0), n - 3), nearest(energy, norm2 + e0)];
  if (p2 - p1 < 2) {
    p1 -= 2;
    nnorm = 0;
  } else if (p2 - p1 < 5) nnorm = Math.min(1, nnorm);
  const above = polyAt(rel.slice(p1, p2), mu.slice(p1, p2).map((v, i) => v - pre[p1 + i]), nnorm, rel);
  const step = Math.max(1e-12, Math.abs(above[ie0]));
  const norm = mu.map((v, i) => (v - pre[i]) / step);
  const y = flat ? norm.map((v, i) => (i < ie0 ? v : v - (above[i] - above[ie0]) / step)) : norm;
  return { y, e0, step, pre1, pre2, norm1, norm2, nnorm };
}
