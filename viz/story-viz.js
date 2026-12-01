// The six-chart story (charts 01–06 under "The Story, in Six Charts").
// All charts use the same CMIP6 files as the main chart. Values are the
// per-model anomalies exactly as published (vs. each model's pre-industrial
// control), and the multi-model mean ignores missing (999999) cells.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm';

const MISSING = 999999;
const TODAY = 2025;
const LAST_HIST = 2014;
const SCEN = [
  { key: 'ssp126', file: 'SSP126', code: 'SSP1-2.6', name: 'Low emissions', color: 'var(--low)' },
  { key: 'ssp585', file: 'SSP585', code: 'SSP5-8.5', name: 'Very high emissions', color: 'var(--high)' },
];
const fmt1 = d3.format('.1f');
const fmt2 = d3.format('.2f');
const fmtS1 = d3.format('+.1f');
const W = 820; // all charts share one viewBox width so text scales together

// ------------------------------------------------------------------ data

async function loadScenario(file) {
  const [modelsTxt, valuesTxt] = await Promise.all([
    d3.text(`data/models_CMIP6_hist_${file}.csv`),
    d3.text(`data/gsat_anom_model_ensemble_means_CMIP6_hist_${file}.csv`),
  ]);
  const models = modelsTxt.trim().split(/\r?\n/).map((s) => s.trim());
  const rows = d3.csvParseRows(valuesTxt.trim(), (r) =>
    r.map((v) => {
      const n = +v;
      return !Number.isFinite(n) || n >= MISSING ? NaN : n;
    })
  );
  const series = models.map((_, j) => rows.map((r) => r[j])); // per model
  const mean = rows.map((r) => d3.mean(r.filter(Number.isFinite)));
  return { models, rows, series, mean };
}

async function loadAll() {
  const years = (await d3.text('data/years.csv')).trim().split(/\s+/).map(Number);
  const loaded = await Promise.all(SCEN.map((s) => loadScenario(s.file)));
  const data = { years, idx: new Map(years.map((y, i) => [y, i])) };
  SCEN.forEach((s, i) => (data[s.key] = loaded[i]));
  return data;
}

// Centered moving mean over `win` years (shrinks at the ends; ignores NaN).
function centered(values, win) {
  const h = Math.floor(win / 2);
  return values.map((_, i) => d3.mean(values.slice(Math.max(0, i - h), i + h + 1).filter(Number.isFinite)));
}

// Least-squares slope (per year) over a centered window of `win` years.
function slopeWindow(values, win) {
  const h = Math.floor(win / 2);
  return values.map((_, i) => {
    if (i - h < 0 || i + h >= values.length) return NaN;
    const ys = values.slice(i - h, i + h + 1);
    const xs = d3.range(-h, h + 1);
    const ym = d3.mean(ys);
    return d3.sum(xs, (x, k) => x * (ys[k] - ym)) / d3.sum(xs, (x) => x * x);
  });
}

// ------------------------------------------------------------------ shared helpers

const tip = d3.select('body').append('div').attr('class', 'sv-tip').style('opacity', 0);
function showTip(event, html) {
  tip.html(html).style('opacity', 1);
  const pad = 14;
  const { innerWidth: vw } = window;
  const box = tip.node().getBoundingClientRect();
  let x = event.clientX + pad;
  if (x + box.width > vw - 8) x = event.clientX - box.width - pad;
  tip.style('left', `${x + window.scrollX}px`).style('top', `${event.clientY + window.scrollY - box.height - 10}px`);
}
const hideTip = () => tip.style('opacity', 0);

function frame(selector, height, margin) {
  const root = d3.select(selector);
  root.select('.placeholder').remove();
  root.selectAll('svg').remove();
  const svg = root.append('svg').attr('viewBox', `0 0 ${W} ${height}`).attr('class', 'sv-svg');
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
  return { root, svg, g, iw: W - margin.left - margin.right, ih: height - margin.top - margin.bottom };
}

function controls(root, html) {
  return root.insert('div', ':first-child').attr('class', 'sv-controls').html(html);
}

const degTick = (d) => `${d3.format('~g')(d)}°`;

// ------------------------------------------------------------------ 01 warming stripes

function drawStripes(data) {
  const m = { top: 24, right: 110, bottom: 56, left: 10 };
  const { g, iw, svg } = frame('#viz-stripes', 280, m);
  const { years } = data;
  const rowH = 82, gap = 40;
  const x = d3.scaleBand().domain(years).range([0, iw]).paddingInner(0);
  const xl = d3.scaleLinear().domain([1850, 2101]).range([0, iw]);
  const color = d3.scaleDiverging([-1, 0, 6.5], (t) => d3.interpolateRdBu(1 - t)).clamp(true);

  SCEN.forEach((s, r) => {
    const y0 = r * (rowH + gap);
    const row = g.append('g').attr('transform', `translate(0,${y0})`);
    row.append('text').attr('class', 'sv-row-label').attr('y', -8)
      .html(`<tspan font-weight="700" fill="${s.color}">${s.code}</tspan> · ${s.name.toLowerCase()}`);
    row.selectAll('rect').data(years).join('rect')
      .attr('x', (d) => x(d)).attr('width', x.bandwidth() + 0.6).attr('height', rowH)
      .attr('fill', (d, i) => (Number.isFinite(data[s.key].mean[i]) ? color(data[s.key].mean[i]) : '#eee'));
    const end = data[s.key].mean.at(-1);
    row.append('text').attr('class', 'sv-end-label').attr('x', iw + 8).attr('y', rowH / 2 - 4)
      .text(`${fmt1(end)} °C`);
    row.append('text').attr('class', 'sv-end-sub').attr('x', iw + 8).attr('y', rowH / 2 + 14).text('in 2100');
  });

  const totalH = 2 * rowH + gap;
  g.append('line').attr('class', 'sv-today').attr('x1', xl(TODAY)).attr('x2', xl(TODAY)).attr('y1', -4).attr('y2', totalH + 4);
  g.append('text').attr('class', 'sv-today-label').attr('x', xl(TODAY) + 4).attr('y', rowH + gap / 2 + 4).text('today →');
  g.append('g').attr('class', 'sv-axis').attr('transform', `translate(0,${totalH + 6})`)
    .call(d3.axisBottom(xl).tickValues(d3.range(1850, 2101, 25)).tickFormat(d3.format('d')).tickSizeOuter(0));

  // Krakatoa annotation
  const kx = xl(1883.5);
  g.append('path').attr('class', 'sv-anno-line').attr('d', `M${kx},${totalH + 28} L${kx + 24},${totalH + 38}`);
  g.append('text').attr('class', 'sv-anno').attr('x', kx + 28).attr('y', totalH + 42).text('1883: Krakatoa eruption briefly cools the planet');

  // hover: one vertical cursor through both rows
  const cursor = g.append('rect').attr('class', 'sv-cursor').attr('y', -4).attr('height', totalH + 8)
    .attr('width', Math.max(2, x.bandwidth())).style('opacity', 0);
  g.append('rect').attr('width', iw).attr('height', totalH).attr('fill', 'transparent')
    .on('mousemove', (event) => {
      const [mx] = d3.pointer(event);
      const i = Math.max(0, Math.min(years.length - 1, Math.floor(mx / x.step())));
      const yr = years[i];
      cursor.attr('x', x(yr)).style('opacity', 1);
      const v = SCEN.map((s) => `<div><span class="sv-sw" style="background:${s.color}"></span>${s.code}: <b>${fmtS1(data[s.key].mean[i])} °C</b></div>`).join('');
      showTip(event, `<b>${yr}</b>${yr <= LAST_HIST ? ' · simulated past' : ''}${v}`);
    })
    .on('mouseleave', () => { cursor.style('opacity', 0); hideTip(); });
  svg.attr('aria-label', 'Warming stripes for two scenarios from 1850 to 2100');
}

// ------------------------------------------------------------------ 02 threshold crossings

function crossingYears(data, key, level) {
  const s = data[key];
  return s.models.map((name, j) => {
    const sm = centered(s.series[j], 11);
    const i = sm.findIndex((v) => v >= level);
    return { name, key, year: i < 0 ? null : data.years[i], j };
  });
}

function drawThresholds(data) {
  const box = d3.select('#viz-thresholds');
  const ctl = controls(box, `
    <div class="sv-btns" role="group" aria-label="Paris thresholds">
      <button data-t="1.5">1.5 °C <small>Paris goal</small></button>
      <button data-t="2">2 °C <small>Paris limit</small></button>
      <button data-t="3">3 °C</button>
    </div>
    <label class="sv-slider">Or pick any threshold
      <input type="range" min="1" max="5" step="0.1" value="2" id="sv-thr">
      <output id="sv-thr-out">2.0 °C</output>
    </label>`);
  const m = { top: 20, right: 30, bottom: 46, left: 120 };
  const { g, iw, ih } = frame('#viz-thresholds', 300, m);
  const neverW = 70;
  const x = d3.scaleLinear().domain([2000, 2100]).range([0, iw - neverW - 10]);
  const xNever = iw - neverW / 2;
  const rows = d3.scaleBand().domain(SCEN.map((s) => s.key)).range([0, ih]).padding(0.25);

  g.append('g').attr('class', 'sv-axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format('d')).tickSizeOuter(0));
  g.append('text').attr('class', 'sv-axis-title').attr('x', x(2050)).attr('y', ih + 38).attr('text-anchor', 'middle')
    .text('Year each model first crosses the threshold (11-year average)');
  g.append('rect').attr('class', 'sv-never-zone').attr('x', iw - neverW).attr('width', neverW).attr('y', 0).attr('height', ih);
  g.append('text').attr('class', 'sv-never-label').attr('x', xNever).attr('y', 14).attr('text-anchor', 'middle').text('not by 2100');
  g.append('line').attr('class', 'sv-today').attr('x1', x(TODAY)).attr('x2', x(TODAY)).attr('y1', 0).attr('y2', ih);
  g.append('text').attr('class', 'sv-today-label').attr('x', x(TODAY) + 4).attr('y', ih - 6).text('today');

  SCEN.forEach((s) => {
    g.append('text').attr('class', 'sv-row-label').attr('x', -12).attr('y', rows(s.key) + rows.bandwidth() / 2 - 4)
      .attr('text-anchor', 'end').attr('fill', s.color).attr('font-weight', 700).text(s.code);
    g.append('text').attr('class', 'sv-row-sub').attr('x', -12).attr('y', rows(s.key) + rows.bandwidth() / 2 + 13)
      .attr('text-anchor', 'end').text(s.name.toLowerCase());
  });
  const medians = g.append('g');
  const dots = g.append('g');
  const notes = g.append('g');

  function update(level) {
    d3.select('#sv-thr').property('value', level);
    d3.select('#sv-thr-out').text(`${fmt1(level)} °C`);
    ctl.selectAll('button').classed('active', function () { return +this.dataset.t === +level; });
    const all = SCEN.flatMap((s) => crossingYears(data, s.key, level));
    const jitter = (d) => ((d.j * 37) % 11) / 10 - 0.5; // deterministic vertical jitter
    const cx = (d) => (d.year === null ? xNever + (((d.j * 53) % 7) / 6 - 0.5) * 36 : x(d.year));
    const cy = (d) => rows(d.key) + rows.bandwidth() / 2 + jitter(d) * rows.bandwidth() * 0.6;

    dots.selectAll('circle').data(all, (d) => d.key + d.name).join('circle')
      .attr('r', 6.5)
      .attr('class', (d) => (d.year === null ? 'sv-dot never' : 'sv-dot'))
      .attr('stroke', (d) => SCEN.find((s) => s.key === d.key).color)
      .attr('fill', (d) => (d.year === null ? '#fff' : SCEN.find((s) => s.key === d.key).color))
      .on('mouseenter', (event, d) => showTip(event,
        `<b>${d.name}</b><br>${d.year === null ? `never reaches ${fmt1(level)} °C by 2100` : `crosses ${fmt1(level)} °C in <b>${d.year}</b>`}`))
      .on('mouseleave', hideTip)
      .transition().duration(600)
      .attr('cx', cx).attr('cy', cy);

    const summary = SCEN.map((s) => {
      // Median over ALL models; a model that never crosses counts as "after 2100".
      const own = all.filter((d) => d.key === s.key);
      const med = d3.median(own, (d) => (d.year === null ? Infinity : d.year));
      const never = own.filter((d) => d.year === null).length;
      return { key: s.key, med: Number.isFinite(med) ? Math.round(med) : null, never, n: own.length };
    });
    medians.selectAll('line').data(summary.filter((d) => d.med !== null), (d) => d.key).join('line')
      .attr('class', 'sv-median')
      .attr('y1', (d) => rows(d.key) + 4).attr('y2', (d) => rows(d.key) + rows.bandwidth() - 4)
      .transition().duration(600)
      .attr('x1', (d) => x(d.med)).attr('x2', (d) => x(d.med));
    notes.selectAll('text').data(summary, (d) => d.key).join('text')
      .attr('class', 'sv-note-text').attr('x', 4).attr('y', (d) => rows(d.key) - 6)
      .text((d) => {
        const tail = d.never === 0 ? 'every model crosses'
          : d.never === d.n ? `no model reaches ${fmt1(level)} °C before 2100`
          : `${d.never} of ${d.n} models never cross`;
        return d.med === null ? `Median model: not by 2100 · ${tail}` : `Median model: ${d.med} · ${tail}`;
      });
  }

  ctl.selectAll('button').on('click', function () { update(+this.dataset.t); });
  d3.select('#sv-thr').on('input', function () { update(+this.value); });
  update(2);
}

// ------------------------------------------------------------------ 03 warming rate

function drawRate(data) {
  const m = { top: 20, right: 90, bottom: 44, left: 56 };
  const { g, iw, ih } = frame('#viz-rate', 360, m);
  const { years } = data;
  const series = SCEN.map((s) => ({
    ...s,
    pts: slopeWindow(data[s.key].mean, 21).map((v, i) => ({ year: years[i], v: v * 10 })).filter((d) => Number.isFinite(d.v)),
  }));
  const x = d3.scaleLinear().domain([1850, 2100]).range([0, iw]);
  const y = d3.scaleLinear().domain([-0.2, 0.8]).range([ih, 0]);

  g.append('rect').attr('class', 'sv-hist-zone').attr('width', x(LAST_HIST)).attr('height', ih);
  g.append('text').attr('class', 'sv-zone-label').attr('x', 8).attr('y', 16).text('Simulated past');
  g.append('g').attr('class', 'sv-grid').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
  g.append('g').attr('class', 'sv-axis').call(d3.axisLeft(y).ticks(5).tickFormat((d) => `${d3.format('~g')(d)}°`));
  g.append('g').attr('class', 'sv-axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('d')).tickSizeOuter(0));
  g.append('text').attr('class', 'sv-axis-title').attr('transform', 'rotate(-90)').attr('x', -ih / 2).attr('y', -42)
    .attr('text-anchor', 'middle').text('Warming per decade (°C)');
  g.append('line').attr('class', 'sv-zero').attr('x1', 0).attr('x2', iw).attr('y1', y(0)).attr('y2', y(0));

  const line = d3.line().x((d) => x(d.year)).y((d) => y(d.v)).curve(d3.curveMonotoneX);
  g.selectAll('.sv-rate-line').data(series).join('path').attr('class', 'sv-rate-line')
    .attr('stroke', (d) => d.color).attr('d', (d) => line(d.pts));
  series.forEach((s) => {
    const last = s.pts.at(-1);
    g.append('text').attr('class', 'sv-line-label').attr('x', x(last.year) + 8).attr('y', y(last.v) + 4)
      .attr('fill', s.color).text(s.code);
  });

  // computed annotations
  const hi = series[1].pts, lo = series[0].pts;
  const now = { year: 2020, v: d3.mean(series, (s) => s.pts.find((d) => d.year === 2020).v) };
  const peak = hi.reduce((a, b) => (b.v > a.v ? b : a));
  const stop = lo.find((d) => d.year > 2030 && d.v < 0.05);
  const anno = (px, py, tx, ty, text, anchor = 'start') => {
    g.append('path').attr('class', 'sv-anno-line').attr('d', `M${x(px)},${y(py)} L${tx},${ty}`);
    const t = g.append('text').attr('class', 'sv-anno').attr('x', tx + (anchor === 'end' ? -4 : 4)).attr('y', ty + 4).attr('text-anchor', anchor);
    text.split('\n').forEach((l, k) => t.append('tspan').attr('x', tx + (anchor === 'end' ? -4 : 4)).attr('dy', k ? 15 : 0).text(l));
  };
  anno(now.year, now.v, x(1985), y(0.5), `Today: about ${fmt2(now.v)} °C / decade`, 'end');
  anno(peak.year, peak.v, x(2040), y(0.72), `Peaks near ${fmt2(peak.v)} °C / decade (~${peak.year})`, 'end');
  if (stop) anno(stop.year, stop.v, x(2050), y(-0.12), `Warming nearly stops by ~${stop.year}`, 'end');

  // hover crosshair
  const cross = g.append('line').attr('class', 'sv-cross').attr('y1', 0).attr('y2', ih).style('opacity', 0);
  const marks = g.selectAll('.sv-mark').data(series).join('circle').attr('class', 'sv-mark').attr('r', 5)
    .attr('fill', (d) => d.color).style('opacity', 0);
  g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
    .on('mousemove', (event) => {
      const yr = Math.round(x.invert(d3.pointer(event)[0]));
      const vals = series.map((s) => s.pts.find((d) => d.year === yr));
      if (!vals[0]) return;
      cross.attr('x1', x(yr)).attr('x2', x(yr)).style('opacity', 1);
      marks.attr('cx', x(yr)).attr('cy', (_, k) => y(vals[k].v)).style('opacity', 1);
      showTip(event, `<b>${yr}</b>${series.map((s, k) => `<div><span class="sv-sw" style="background:${s.color}"></span>${s.code}: <b>${fmt2(vals[k].v)} °C</b> / decade</div>`).join('')}`);
    })
    .on('mouseleave', () => { cross.style('opacity', 0); marks.style('opacity', 0); hideTip(); });
}

// ------------------------------------------------------------------ 04 model distributions

function drawDistributions(data) {
  const periods = [
    { label: '1995–2014', sub: 'recent past', a: 1995, b: 2014 },
    { label: '2021–2040', sub: 'near term', a: 2021, b: 2040 },
    { label: '2041–2060', sub: 'mid-century', a: 2041, b: 2060 },
    { label: '2081–2100', sub: 'long term', a: 2081, b: 2100 },
  ];
  const m = { top: 16, right: 24, bottom: 46, left: 120 };
  const { g, iw, ih } = frame('#viz-distributions', 460, m);
  const x = d3.scaleLinear().domain([-0.5, 8.5]).range([0, iw]);
  const band = d3.scaleBand().domain(periods.map((p) => p.label)).range([0, ih]).paddingInner(0.05);
  const peakH = band.bandwidth() * 0.92;
  const grid = d3.range(-0.5, 8.51, 0.05);
  const bw = 0.35;
  const kde = (vals) => grid.map((t) => [t, d3.mean(vals, (v) => Math.exp(-0.5 * ((t - v) / bw) ** 2)) / (bw * Math.sqrt(2 * Math.PI))]);

  g.append('g').attr('class', 'sv-grid').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(9).tickSize(-ih).tickFormat(''));
  g.append('g').attr('class', 'sv-axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(9).tickFormat(degTick).tickSizeOuter(0));
  g.append('text').attr('class', 'sv-axis-title').attr('x', iw / 2).attr('y', ih + 38).attr('text-anchor', 'middle')
    .text('Each model’s average warming over the period (°C)');

  const per = periods.map((p) => ({
    ...p,
    scen: SCEN.map((s) => {
      const i0 = data.idx.get(p.a), i1 = data.idx.get(p.b);
      const vals = data[s.key].series.map((ser, j) => ({ name: data[s.key].models[j], v: d3.mean(ser.slice(i0, i1 + 1).filter(Number.isFinite)) }));
      return { ...s, vals, density: kde(vals.map((d) => d.v)) };
    }),
  }));
  const ymax = d3.max(per, (p) => d3.max(p.scen, (s) => d3.max(s.density, (d) => d[1])));
  const yd = d3.scaleLinear().domain([0, ymax]).range([0, peakH]);

  per.forEach((p) => {
    const base = band(p.label) + band.bandwidth();
    const row = g.append('g');
    row.append('text').attr('class', 'sv-row-label').attr('x', -12).attr('y', base - 22).attr('text-anchor', 'end').text(p.label);
    row.append('text').attr('class', 'sv-row-sub').attr('x', -12).attr('y', base - 6).attr('text-anchor', 'end').text(p.sub);
    const area = d3.area().x((d) => x(d[0])).y0(base).y1((d) => base - yd(d[1])).curve(d3.curveBasis);
    p.scen.forEach((s) => {
      row.append('path').attr('class', 'sv-ridge').attr('d', area(s.density)).attr('fill', s.color).attr('stroke', s.color);
      row.selectAll(null).data(s.vals.filter((d) => Number.isFinite(d.v))).join('line').attr('class', 'sv-rug')
        .attr('x1', (d) => x(d.v)).attr('x2', (d) => x(d.v)).attr('y1', base - 10).attr('y2', base).attr('stroke', s.color)
        .on('mouseenter', (event, d) => showTip(event, `<b>${d.name}</b> · ${s.code}<br>${p.label} average: <b>${fmtS1(d.v)} °C</b>`))
        .on('mouseleave', hideTip);
    });
    row.append('line').attr('class', 'sv-baseline').attr('x1', 0).attr('x2', iw).attr('y1', base).attr('y2', base);
  });

  // computed annotations
  const near = per[1].scen, late = per[3].scen;
  const lateLoMax = d3.max(late[0].vals, (d) => d.v), lateHiMin = d3.min(late[1].vals, (d) => d.v);
  g.append('text').attr('class', 'sv-anno').attr('x', x(4)).attr('y', band(per[1].label) + band.bandwidth() * 0.45)
    .text('2021–2040: the two futures are nearly indistinguishable');
  if (lateHiMin > lateLoMax) {
    const t = g.append('text').attr('class', 'sv-anno').attr('x', x(4.2)).attr('y', band(per[2].label) + band.bandwidth() * 0.35);
    t.append('tspan').text('2081–2100: the coolest SSP5-8.5 model');
    t.append('tspan').attr('x', x(4.2)).attr('dy', 15).text(`(${fmt1(lateHiMin)} °C) is warmer than the hottest`);
    t.append('tspan').attr('x', x(4.2)).attr('dy', 15).text(`SSP1-2.6 model (${fmt1(lateLoMax)} °C) ↓`);
  }
  void near;
  // legend
  const lg = g.append('g').attr('transform', `translate(${iw - 150},4)`);
  SCEN.forEach((s, k) => {
    lg.append('rect').attr('y', k * 20).attr('width', 14).attr('height', 14).attr('fill', s.color).attr('opacity', 0.6);
    lg.append('text').attr('class', 'sv-legend').attr('x', 20).attr('y', k * 20 + 11).text(s.code);
  });
}

// ------------------------------------------------------------------ 05 birth year

function drawBirthYear(data) {
  const box = d3.select('#viz-birthyear');
  const ctl = controls(box, `
    <label class="sv-slider sv-birth">Your birth year
      <input type="number" id="sv-by-num" min="1950" max="${TODAY}" value="2005" aria-label="Birth year">
      <input type="range" id="sv-by" min="1950" max="${TODAY}" step="1" value="2005" aria-label="Birth year slider">
    </label>
    <div class="sv-btns" role="group" aria-label="Example birth years">
      <button data-y="1960">1960</button><button data-y="1980">1980</button>
      <button data-y="2005">2005</button><button data-y="${TODAY}">Born today</button>
    </div>
    <div class="sv-readout" id="sv-by-readout" aria-live="polite"></div>`);
  const m = { top: 24, right: 100, bottom: 40, left: 50 };
  const { g, iw, ih } = frame('#viz-birthyear', 340, m);
  const { years } = data;
  const x = d3.scaleLinear().domain([1850, 2100]).range([0, iw]);
  const y = d3.scaleLinear().domain([-0.5, 6.5]).range([ih, 0]);
  g.append('g').attr('class', 'sv-grid').call(d3.axisLeft(y).ticks(7).tickSize(-iw).tickFormat(''));
  g.append('g').attr('class', 'sv-axis').call(d3.axisLeft(y).ticks(7).tickFormat(degTick));
  g.append('g').attr('class', 'sv-axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(6).tickFormat(d3.format('d')).tickSizeOuter(0));

  const life = g.append('rect').attr('class', 'sv-life').attr('y', 0).attr('height', ih);
  const lifeLabel = g.append('text').attr('class', 'sv-life-label').attr('y', 14);
  const line = d3.line().defined((d) => Number.isFinite(d.v)).x((d) => x(d.year)).y((d) => y(d.v));
  SCEN.forEach((s) => {
    const pts = data[s.key].mean.map((v, i) => ({ year: years[i], v }));
    g.append('path').attr('class', 'sv-mean-line').attr('stroke', s.color).attr('d', line(pts));
    const last = pts.at(-1);
    g.append('text').attr('class', 'sv-line-label').attr('x', x(2100) + 8).attr('y', y(last.v) + 4).attr('fill', s.color).text(s.code);
  });
  const stems = g.append('g');
  const birthDot = g.append('circle').attr('class', 'sv-birth-dot').attr('r', 7);
  const endDots = g.selectAll('.sv-end-dot').data(SCEN).join('circle').attr('class', 'sv-end-dot').attr('r', 7).attr('fill', (d) => d.color);
  const endLabels = g.selectAll('.sv-end-val').data(SCEN).join('text').attr('class', 'sv-end-val').attr('fill', (d) => d.color);

  const val = (key, yr) => data[key].mean[data.idx.get(yr)];
  function update(by) {
    by = Math.max(1950, Math.min(TODAY, Math.round(by) || 2005));
    d3.select('#sv-by').property('value', by);
    d3.select('#sv-by-num').property('value', by);
    ctl.selectAll('button').classed('active', function () { return +this.dataset.y === by; });
    const end = Math.min(by + 75, 2100);
    const start = d3.mean(SCEN, (s) => val(s.key, by));
    const added = SCEN.map((s) => ({ ...s, end: val(s.key, end), add: val(s.key, end) - start }));

    life.transition().duration(400).attr('x', x(by)).attr('width', x(end) - x(by));
    lifeLabel.transition().duration(400).attr('x', x(by) + 6);
    lifeLabel.text(by + 75 > 2100 ? `your lifetime (to 2100)` : `your lifetime (age 75 in ${end})`);
    birthDot.transition().duration(400).attr('cx', x(by)).attr('cy', y(start));
    endDots.data(added).transition().duration(400).attr('cx', x(end)).attr('cy', (d) => y(d.end));
    endLabels.data(added).transition().duration(400).attr('x', x(end) - 12).attr('y', (d) => y(d.end) + (d.key === 'ssp585' ? -8 : 18))
      .attr('text-anchor', 'end').text((d) => `${fmtS1(d.add)} °C`);
    stems.selectAll('line').data(added).join('line').attr('class', 'sv-stem').attr('stroke', (d) => d.color)
      .transition().duration(400)
      .attr('x1', x(end)).attr('x2', x(end)).attr('y1', y(start)).attr('y2', (d) => y(d.end));

    const [lo, hi] = added;
    const ratio = hi.add / Math.max(lo.add, 0.01);
    d3.select('#sv-by-readout').html(`
      <div class="sv-card"><div class="sv-card-k">Born in ${by}</div><div class="sv-card-v">${fmt1(start)} °C</div><div class="sv-card-s">global warming already in place</div></div>
      <div class="sv-card low"><div class="sv-card-k">By ${end} · ${lo.code}</div><div class="sv-card-v">${fmtS1(lo.add)} °C</div><div class="sv-card-s">more in your lifetime</div></div>
      <div class="sv-card high"><div class="sv-card-k">By ${end} · ${hi.code}</div><div class="sv-card-v">${fmtS1(hi.add)} °C</div><div class="sv-card-s">${ratio >= 1.3 ? `${fmt1(ratio)}× as much` : 'about the same'}</div></div>`);
  }
  d3.select('#sv-by').on('input', function () { update(+this.value); });
  d3.select('#sv-by-num').on('change', function () { update(+this.value); });
  ctl.selectAll('button').on('click', function () { update(+this.dataset.y); });
  update(2005);
}

// ------------------------------------------------------------------ 06 uncertainty split

function drawUncertainty(data) {
  const m = { top: 20, right: 60, bottom: 44, left: 56 };
  const { g, iw, ih } = frame('#viz-uncertainty', 340, m);
  const { years } = data;
  // Share of the total variance across all projections that comes from the scenario
  // (between-group) vs. models disagreeing within a scenario (within-group), pooled over all runs.
  const raw = years.map((yr, i) => {
    const groups = SCEN.map((s) => data[s.key].rows[i].filter(Number.isFinite));
    const all = groups.flat();
    const tot = d3.variance(all) * (all.length - 1) / all.length;
    const within = d3.sum(groups, (gr) => gr.length * (d3.variance(gr) * (gr.length - 1) / gr.length)) / all.length;
    return { year: yr, share: tot > 0 ? (tot - within) / tot : 0 };
  });
  // trailing 5-year smoothing
  const sm = raw.map((d, i) => ({ year: d.year, share: d3.mean(raw.slice(Math.max(0, i - 4), i + 1), (e) => e.share) }));
  const pts = sm.filter((d) => d.year >= 2015 && d.year <= 2099);
  const x = d3.scaleLinear().domain([2015, 2099]).range([0, iw]);
  const y = d3.scaleLinear().domain([0, 1]).range([ih, 0]);

  g.append('rect').attr('class', 'sv-model-area').attr('width', iw).attr('height', ih);
  g.append('path').attr('class', 'sv-scen-area').attr('d', d3.area().x((d) => x(d.year)).y0(ih).y1((d) => y(d.share)).curve(d3.curveMonotoneX)(pts));
  g.append('line').attr('class', 'sv-half').attr('x1', 0).attr('x2', iw).attr('y1', y(0.5)).attr('y2', y(0.5));
  g.append('g').attr('class', 'sv-axis').call(d3.axisLeft(y).ticks(5).tickFormat(d3.format('.0%')));
  g.append('g').attr('class', 'sv-axis').attr('transform', `translate(0,${ih})`)
    .call(d3.axisBottom(x).ticks(8).tickFormat(d3.format('d')).tickSizeOuter(0));
  g.append('text').attr('class', 'sv-axis-title').attr('transform', 'rotate(-90)').attr('x', -ih / 2).attr('y', -44)
    .attr('text-anchor', 'middle').text('Share of the spread in projections');
  g.append('text').attr('class', 'sv-area-label dark').attr('x', 14).attr('y', 26).text('Models disagreeing');
  g.append('text').attr('class', 'sv-area-label light').attr('x', x(2088)).attr('y', y(0.18)).attr('text-anchor', 'middle').text('Our emissions choices');

  const cross = pts.find((d) => d.year > 2030 && d.share >= 0.5);
  const last = pts.at(-1);
  if (cross) {
    g.append('line').attr('class', 'sv-cross-line').attr('x1', x(cross.year)).attr('x2', x(cross.year)).attr('y1', 0).attr('y2', ih);
    const t = g.append('text').attr('class', 'sv-area-label light small').attr('x', x(cross.year) + 10).attr('y', y(0.38));
    t.append('tspan').text(`From ~${cross.year}, emissions choices matter`);
    t.append('tspan').attr('x', x(cross.year) + 10).attr('dy', 17).text('more than model disagreement');
  }
  g.append('text').attr('class', 'sv-end-label').attr('x', iw + 6).attr('y', y(last.share) + 5).text(d3.format('.0%')(last.share));

  const cursor = g.append('line').attr('class', 'sv-cross').attr('y1', 0).attr('y2', ih).style('opacity', 0);
  g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent')
    .on('mousemove', (event) => {
      const yr = Math.round(x.invert(d3.pointer(event)[0]));
      const d = pts.find((p) => p.year === yr);
      if (!d) return;
      cursor.attr('x1', x(yr)).attr('x2', x(yr)).style('opacity', 1);
      showTip(event, `<b>${yr}</b><div>Emissions choices: <b>${d3.format('.0%')(d.share)}</b></div><div>Model disagreement: <b>${d3.format('.0%')(1 - d.share)}</b></div>`);
    })
    .on('mouseleave', () => { cursor.style('opacity', 0); hideTip(); });
}

// ------------------------------------------------------------------ boot

export async function drawStory() {
  const data = await loadAll();
  const charts = [drawStripes, drawThresholds, drawRate, drawDistributions, drawBirthYear, drawUncertainty];
  for (const draw of charts) {
    try { draw(data); } catch (err) { console.error(`[story-viz] ${draw.name} failed`, err); }
  }
}
