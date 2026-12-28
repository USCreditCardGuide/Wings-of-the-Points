/* Render the same two-sided transfer graph without a browser or CDN requests. */
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const programs = [
  ['chase', 'Chase UR', '#1565C0'],
  ['amex', 'AmEx MR', '#2E7D32'],
  ['citi', 'Citi TYP', '#F4C51C'],
  ['c1', 'Capital One', '#003365'],
  ['bilt', 'Bilt Rewards', '#15171B'],
  ['marriott', 'Marriott Bonvoy', '#D32F2F'],
  ['none', 'N/A', '#94A1B0']
];
const alliances = [['oneworld','skyteam'], ['starAlliance','nonAliance']];
const width = 2400, height = 1512, top = 116, bottom = height - 28;
const edge = 622, center = 1080, bar = 14;
const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

async function render(rows) {
  const codes = new Set();
  const labels = [], bands = [], bars = [];
  const sides = alliances.map(groups => groups.flatMap(group => rows.filter(row => row.alliance === group)));
  if (sides.flat().length !== rows.length || sides.some(side => !side.length)) throw Error('Invalid airline groups');
  const counts = programs.map(() => [0, 0]);
  let transfers = 0;
  for (const row of rows) {
    if (!/^[A-Z0-9]{2}$/.test(row.code) || codes.has(row.code) || !row.name.trim()) {
      throw Error('Missing or duplicate airline: ' + row.code);
    }
    codes.add(row.code);
    // Measure the label with the same font used by the SVG renderer.
    const { width: ink } = await sharp({ text: { text: xml(row.name), font: 'Liberation Sans 20', dpi: 72 } }).metadata();
    row.font = Math.min(20, 20 * (edge - 184) / ink);
    row.ink = Math.ceil(ink * row.font / 20);
    row.routes = programs.filter(([key]) => key !== 'none' && row[key].trim());
    transfers += row.routes.length;
    if (!row.routes.length) row.routes = [programs.at(-1)];
    const side = alliances.findIndex(group => group.includes(row.alliance));
    for (const program of row.routes) counts[programs.indexOf(program)][side] += 1 / row.routes.length;
  }
  if (!transfers) throw Error('No transfers to draw');
  const sizes = counts.map(pair => Math.max(...pair));
  const gap = 8;
  const unit = (bottom - top - gap * (sizes.filter(Boolean).length - 1)) / sizes.reduce((a, b) => a + b);
  const mirror = x => width - x;
  const line = (x1, y, x2) => '<path d="M' + x1 + ' ' + y + 'H' + x2 + '" stroke="#D6DFEA" stroke-width="2"/>';
  function text(x, y, label, size, anchor='start', color='#142840', weight='normal') {
    labels.push(`<text x="${x}" y="${y + size * .34}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${color}">${xml(label)}</text>`);
  }
  function logo(name, x, y) {
    const src = fs.readFileSync(path.join(__dirname, 'logos', name + '.png')).toString('base64');
    labels.push(`<image x="${x - 15}" y="${y - 15}" width="30" height="30" xlink:href="data:image/png;base64,${src}"/>`);
  }
  text(width/2, 55, 'Wings of the Points', 56, 'middle', '#102C4B', 'bold');
  text(30, 57, 'US Credit Card Guide', 28, 'start', '#375B80', 'bold');
  text(width-30, 57, `${rows.length} airlines   /   ${transfers} transfers`, 26, 'end', '#375B80');
  bars.push(line(30, 97, width-30));
  let start = top;
  const cursor = sizes.map((size, i) => {
    const h = size * unit, mid = start + h/2;
    if (!h) return null;
    const [, name, color] = programs[i];
    for (const x of [center, mirror(center+bar)]) {
      bars.push(`<rect x="${x}" y="${start}" width="${bar}" height="${h}" fill="${color}"/>`);
    }
    text(width/2, mid, name, 23, 'middle', '#102C4B', 'bold');
    start += h + gap;
    return counts[i].map(count => mid - count * unit / 2);
  });
  sides.forEach((airlines, side) => {
    const X = x => side ? mirror(x) : x;
    const anchor = side ? 'end' : 'start';
    const step = (bottom - top) / airlines.length;
    airlines.forEach((row, index) => {
      const y = top + step * (index + .5);
      if (index && row.alliance !== airlines[index-1].alliance) {
        bars.push(line(X(28), y-step/2, X(edge-10)));
      }
      logo(row.alliance, X(42), y);
      logo(row.code, X(79), y);
      text(X(105), y, row.code, 21, anchor, '#17385A', 'bold');
      text(X(151), y, row.name, row.font, anchor);
      if (151 + row.ink < edge - 52) {
        bars.push(`<path d="M${X(164 + row.ink)} ${y}H${X(edge-17)}" stroke="#CFD9E4" stroke-width="1.5" stroke-dasharray="3 5"/>`);
      }
      const thickness = unit / row.routes.length;
      row.routes.forEach((program, j) => {
        const i = programs.indexOf(program), color = program[2];
        const a = y - unit/2 + (j+.5)*thickness;
        const b = cursor[i][side] + thickness/2;
        cursor[i][side] += thickness;
        const mid = X((edge + center)/2);
        const d = `M${X(edge)} ${a} C${mid} ${a} ${mid} ${b} ${X(center)} ${b}`;
        bands.push([thickness, `<path d="${d}" stroke="${color}" stroke-width="${thickness}" opacity="${program[0]==='none' ? .22 : .30}"/>`]);
        bars.push(`<path d="M${X(edge - 9)} ${a}H${X(edge)}" stroke="${color}" stroke-width="${thickness}"/>`);
      });
    });
  });
  const paths = bands.sort((a,b) => b[0]-a[0]).map(pair => pair[1]);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" font-family="Liberation Sans, Arial, sans-serif">
    <rect width="100%" height="100%" fill="#fff"/>
    <g fill="none">${paths.join('')}</g>${bars.join('')}${labels.join('')}</svg>`;
}

async function main() {
  const svg = await render(JSON.parse(fs.readFileSync(0, 'utf8')));
  const output = path.join(__dirname, 'wings-of-the-points.png');
  const { size } = await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, dither: 0, effort: 7 }).toFile(output);
  console.log(`Wings PNG: ${width}x${height}, ${size} bytes`);
}

main().catch(err => { console.error(err); process.exitCode = 1; });
