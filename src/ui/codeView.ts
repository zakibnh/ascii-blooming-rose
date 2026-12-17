import type { FrameTelemetry } from '../rose/renderer.ts';

export type CodeTab = 'reveal' | 'lighting' | 'petals';

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function kw(s: string): string {
  return `<span class="tok-kw">${s}</span>`;
}
function fn(s: string): string {
  return `<span class="tok-fn">${s}</span>`;
}
function num(s: string): string {
  return `<span class="tok-num">${s}</span>`;
}
function str(s: string): string {
  return `<span class="tok-str">${escapeHtml(s)}</span>`;
}
function cmt(s: string): string {
  return `<span class="tok-cmt">${escapeHtml(s)}</span>`;
}
function live(s: string): string {
  return `<span class="tok-live">${escapeHtml(s)}</span>`;
}
function cmtWithLive(prefix: string, liveValue: string, suffix = ''): string {
  return `<span class="tok-cmt">${escapeHtml(prefix)}${live(liveValue)}${escapeHtml(suffix)}</span>`;
}

export function renderCodeSnippet(tab: CodeTab, tel: FrameTelemetry): string {
  const t = tel.elapsedSec.toFixed(2);
  const frontier = tel.frontierVal.toFixed(2);
  const bloom = (tel.bloomPct / 100).toFixed(3);
  const [rx, ry, rz] = tel.rimLight.map((v) => v.toFixed(2));
  const sway = tel.swayDeg.toFixed(2);

  if (tab === 'reveal') {
    return [
      cmt('// Progressive upward draw-in reveal (0.30s -> 5.40s)'),
      `${kw('const')} progress = ${fn('clamp')}((${live(`t=${t}`)} - ${num('0.30')}) / ${num('5.10')}, ${num('0')}, ${num('1')});`,
      `${kw('const')} frontier = progress * ${num('1.78')};  ${cmtWithLive('// active head_y = ', frontier, ' / 1.66')}`,
      `${kw('const')} vis = ${fn('smoothstep')}(pt.reveal - ${num('0.09')}, pt.reveal + ${num('0.04')}, frontier);`,
      `${kw('if')} (vis > ${num('0.08')} && vis < ${num('0.88')}) ${fn('emitFrontierSpark')}(screenX, screenY);`,
      `${kw('const')} bloom = ${fn('easeOutCubic')}(${fn('clamp')}((t - ${num('1.1')}) / ${num('5.4')}, ${num('0')}, ${num('1')})); ${cmtWithLive('// bloom = ', bloom)}`,
    ].join('\n');
  }

  if (tab === 'lighting') {
    return [
      cmt('// Orbiting rim light + Z-buffered ASCII luminance ramp'),
      `${kw('const')} rim = ${fn('normalize')}([${fn('cos')}(t * ${num('0.8')}), ${num('0.40')}, ${fn('sin')}(t * ${num('0.8')})]); ${cmtWithLive('// [', `${rx}, ${ry}, ${rz}`, ']')}`,
      `${kw('const')} fresnel = ${fn('pow')}(${num('1')} - ${fn('abs')}(N.z), ${num('1.75')});`,
      `${kw('const')} rimSpec = ${fn('pow')}(${fn('max')}(${num('0')}, ${fn('dot')}(N, rim)), ${num('1.25')}) * (${num('0.36')} + ${num('0.84')} * fresnel);`,
      `${kw('const')} lum = ${fn('clamp')}(ambient + (keyDiff * ${num('0.54')} + rimSpec * ${num('0.56')}) * ao, ${num('0.06')}, ${num('1')});`,
      `${kw('const')} glyph = ${str('.:-~=+*/\\o08#$@')}[${fn('floor')}(lum * ${num('15')})]; ${cmtWithLive('// letters: ', tel.renderedLetters.toLocaleString())}`,
    ].join('\n');
  }

  return [
    cmt('// Golden-angle Fibonacci rose petals + breeze sway'),
    `${kw('const')} GOLDEN_ANGLE = ${num('2.399963')}; ${cmt('// 137.508° phyllotaxis')}`,
    `${kw('const')} phi = k * GOLDEN_ANGLE + u * halfAngle * ${fn('widthEnv')}(v) + spiralTwist;`,
    `${kw('const')} lipCurl = ${fn('pow')}(t, ${num('1.05')}) * ${num('0.175')} * ${live(`bloom=${bloom}`)} * tipT * tipT;`,
    `${kw('const')} swayRoll = ${fn('sin')}(t * ${num('0.72')}) * ${num('0.062')} + ${fn('sin')}(t * ${num('1.31')}) * ${num('0.022')}; ${cmtWithLive('// ', `${sway}°`)}`,
    cmt('// Owner: by zakaria bnh • 2026'),
  ].join('\n');
}
