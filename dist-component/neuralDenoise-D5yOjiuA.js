import { I as e, o as t, t as n, wt as r } from "./onnxRuntime-tz5zU-Rv.js";
// src/neuralDenoise.ts
var i = 44100, a = {
	label: "Resemble denoiser",
	url: "https://raw.githubusercontent.com/skeskinen/resemble-denoise-onnx-inference/577726152f06c8d8d6a4137371a5bd29a9936a87/denoiser.onnx",
	bytes: 42661638
}, o = 420, s = 4 * o, c = 841, l = 12, u = .5, d = class {
	n;
	factors = [];
	cos;
	sin;
	tmpRe = /* @__PURE__ */ new Float64Array(16);
	tmpIm = /* @__PURE__ */ new Float64Array(16);
	constructor(e) {
		this.n = e;
		let t = e;
		for (let e of [
			4,
			2,
			3,
			5,
			7
		]) for (; t % e === 0;) this.factors.push(e), t /= e;
		for (let e = 11; t > 1; e += 2) for (; t % e === 0;) this.factors.push(e), t /= e;
		if (this.factors.some((e) => e > 16)) throw Error(`Unsupported FFT size ${e}`);
		this.cos = new Float64Array(e), this.sin = new Float64Array(e);
		for (let t = 0; t < e; t++) this.cos[t] = Math.cos(2 * Math.PI * t / e), this.sin[t] = -Math.sin(2 * Math.PI * t / e);
	}
	forward(e, t, n, r) {
		this.rec(e, t, 0, 1, n, r, 0, this.n, 0);
	}
	rec(e, t, n, r, i, a, o, s, c) {
		if (s === 1) {
			i[o] = e[n], a[o] = t[n];
			return;
		}
		let l = this.factors[c], u = s / l;
		for (let s = 0; s < l; s++) this.rec(e, t, n + s * r, r * l, i, a, o + s * u, u, c + 1);
		let { cos: d, sin: f, tmpRe: p, tmpIm: m } = this, h = this.n / s, g = this.n / l;
		for (let e = 0; e < u; e++) {
			for (let t = 0; t < l; t++) {
				let n = o + t * u + e, r = t * e * h, s = d[r], c = f[r];
				p[t] = i[n] * s - a[n] * c, m[t] = i[n] * c + a[n] * s;
			}
			for (let t = 0; t < l; t++) {
				let n = 0, r = 0;
				for (let e = 0; e < l; e++) {
					let i = e * t % l * g;
					n += p[e] * d[i] - m[e] * f[i], r += p[e] * f[i] + m[e] * d[i];
				}
				i[o + e + t * u] = n, a[o + e + t * u] = r;
			}
		}
	}
}, f = new Float64Array(s);
for (let e = 0; e < s; e++) f[e] = .5 - .5 * Math.cos(2 * Math.PI * e / s);
function p(e, t) {
	let n = 2 * (t - 1), r = (e % n + n) % n;
	return r >= t && (r = n - r), r;
}
function m(e, t) {
	let n = Math.floor(e.length / o), r = new Float32Array(c * n), i = new Float32Array(c * n), a = new Float32Array(c * n), l = new Float64Array(s), u = new Float64Array(s), d = new Float64Array(s), m = new Float64Array(s), h = s / 2;
	for (let g = 0; g < n; g++) {
		let _ = g * o - h;
		for (let t = 0; t < s; t++) {
			let n = _ + t, r = n >= 0 && n < e.length ? e[n] : e[p(n, e.length)];
			l[t] = r * f[t], u[t] = 0;
		}
		t.forward(l, u, d, m);
		for (let e = 0; e < c; e++) {
			let t = d[e], o = m[e], s = Math.hypot(t, o), c = e * n + g;
			r[c] = s, i[c] = s > 0 ? t / s : 1, a[c] = s > 0 ? o / s : 0;
		}
	}
	return {
		mag: r,
		cos: i,
		sin: a,
		frames: n
	};
}
function h(e, t, n) {
	let r = e.frames + 1, i = s + o * (r - 1), a = new Float64Array(i), l = new Float64Array(i), u = new Float64Array(s), d = new Float64Array(s), p = new Float64Array(s), m = new Float64Array(s);
	for (let t = 0; t < r; t++) {
		let r = Math.min(t, e.frames - 1);
		for (let t = 0; t < c; t++) {
			let n = t * e.frames + r, i = e.mag[n] * e.cos[n], a = e.mag[n] * e.sin[n];
			(t === 0 || t === 840) && (a = 0), u[t] = i, d[t] = -a, t > 0 && t < 840 && (u[s - t] = i, d[s - t] = a);
		}
		n.forward(u, d, p, m);
		let i = t * o;
		for (let e = 0; e < s; e++) a[i + e] += p[e] / s * f[e], l[i + e] += f[e] * f[e];
	}
	let h = new Float32Array(t), g = s / 2;
	for (let e = 0; e < t; e++) {
		let t = e + g;
		if (t >= i) break;
		h[e] = l[t] > 1e-11 ? a[t] / l[t] : a[t];
	}
	return h;
}
async function g(e, t, n) {
	let { ort: r, session: i } = e, a = new Float32Array(n.length + 441);
	a.set(n);
	let o = m(a, t), s = [
		1,
		c,
		o.frames
	], l = await i.run({
		mag: new r.Tensor("float32", o.mag, s),
		cos: new r.Tensor("float32", o.cos, s),
		sin: new r.Tensor("float32", o.sin, s)
	}), [u, d, f] = i.outputNames.map((e) => l[e].data);
	return h({
		mag: u,
		cos: d,
		sin: f,
		frames: o.frames
	}, a.length, t).subarray(0, n.length);
}
async function _(e, t, r) {
	t("Loading AI denoiser…");
	let o = await n(a, t), c = new d(s), f = l * i, p = Math.round(u * i), m = 507150, h = new Float32Array(e.length), _ = Math.max(1, Math.ceil(Math.max(0, e.length - p) / m));
	for (let n = 0, i = 0; i < e.length; n++, i += m) {
		if (r()) return h;
		t(`Reducing noise… ${Math.round(n / _ * 100)}%`, n / _);
		let a = Math.min(e.length, i + f), s = e.slice(i, a), l = 1e-7;
		for (let e of s) l = Math.max(l, Math.abs(e));
		for (let e = 0; e < s.length; e++) s[e] /= l;
		let u = await g(o, c, s), d = a === e.length;
		for (let e = 0; e < u.length; e++) {
			let t = 1;
			i > 0 && e < p && (t = e / p), !d && e >= u.length - p && (t = Math.min(t, (u.length - e) / p)), h[i + e] += u[e] * l * t;
		}
		if (d) break;
	}
	return t("Reducing noise… 100%", 1), h;
}
async function v(e, t, n) {
	if (t === n || !e.length) return e;
	let r = new OfflineAudioContext(1, Math.ceil(e.length * n / t), n), i = r.createBuffer(1, e.length, t);
	i.copyToChannel(e, 0);
	let a = r.createBufferSource();
	return a.buffer = i, a.connect(r.destination), a.start(), (await r.startRendering()).getChannelData(0);
}
async function y(t, n, r, a) {
	r("Decoding audio…");
	let o = new e(t), s = [], c = 0, l = i, u = null;
	for await (let e of o.samples(n?.start, n?.end)) {
		if (a()) return e.close(), null;
		l = e.sampleRate;
		let t = 0, r = e.numberOfFrames;
		if (n && e.timestamp < n.start && (t = Math.round((n.start - e.timestamp) * e.sampleRate)), n && e.timestamp + e.duration > n.end && (r = Math.round((n.end - e.timestamp) * e.sampleRate)), t < r) {
			let n = e.timestamp + t / e.sampleRate;
			u ??= n;
			let i = Math.max(0, Math.round((n - u) * e.sampleRate)), a = r - t, o = new Float32Array(a), l = new Float32Array(e.numberOfFrames);
			for (let n = 0; n < e.numberOfChannels; n++) {
				e.copyTo(l, {
					planeIndex: n,
					format: "f32-planar"
				});
				for (let n = 0; n < a; n++) o[n] += l[t + n] / e.numberOfChannels;
			}
			s.push({
				pos: i,
				data: o
			}), c = Math.max(c, i + a);
		}
		e.close();
	}
	if (!c) return null;
	let d = new Float32Array(c);
	for (let e of s) d.set(e.data, e.pos);
	s.length = 0;
	let f = await _(await v(d, l, i), r, a);
	return a() ? null : {
		pcm: f,
		start: u ?? 0
	};
}
function b(e, n) {
	let a = null, o = !1;
	return (s) => {
		a ??= s.timestamp;
		let c = Math.max(0, Math.round((s.timestamp - a) * i)), l = s.numberOfFrames, u = s.numberOfChannels;
		if (s.sampleRate !== 44100) return o || t.warn(`AI denoise skipped: audio is ${s.sampleRate} Hz, expected ${i} Hz.`), o = !0, s.clone();
		let d = new Float32Array(l * u), f = new Float32Array(l);
		for (let t = 0; t < u; t++) {
			s.copyTo(f, {
				planeIndex: t,
				format: "f32-planar"
			});
			let r = t * l;
			for (let t = 0; t < l; t++) {
				let i = e.pcm[c + t] ?? 0;
				d[r + t] = n * i + (1 - n) * f[t];
			}
		}
		return new r({
			data: d,
			format: "f32-planar",
			numberOfChannels: u,
			sampleRate: s.sampleRate,
			timestamp: s.timestamp
		});
	};
}
async function* x(e, t) {
	let n = 4096, a = t.length ? t : [{
		start: e.start,
		end: e.start + e.pcm.length / i
	}];
	for (let t of a) {
		let a = Math.max(0, Math.round((t.start - e.start) * i)), o = Math.min(e.pcm.length, Math.round((t.end - e.start) * i));
		for (let t = a; t < o; t += n) {
			let a = e.pcm.slice(t, Math.min(o, t + n));
			yield new r({
				data: a,
				format: "f32-planar",
				numberOfChannels: 1,
				sampleRate: i,
				timestamp: t / i
			});
		}
	}
}
export { a as DENOISER_MODEL, i as DENOISER_SAMPLE_RATE, b as createDenoiseSubstitute, _ as denoiseMono, x as denoisedSamples, y as prepareDenoisedAudio };
