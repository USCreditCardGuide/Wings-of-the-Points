/* Render the two-sided Sankey without a browser or CDN requests. */
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

// Same order, names and colors as the systems in index.html.
const programs = [
  ['chase', 'Chase UR', '#1565C0'],
  ['amex', 'AmEx MR', '#2E7D32'],
  ['citi', 'Citi TYP', '#FDD835'],
  ['c1', 'Capital One', '#003365'],
  ['bilt', 'Bilt Rewards', '#000000'],
  ['marriott', 'Marriott Bonvoy', '#D32F2F'],
  ['none', 'N/A', '#808080']
];
const alliances = [['oneworld', 'skyteam'], ['starAlliance', 'nonAliance']];
const width = 2400, height = 1512, top = 92, bottom = height - 20;
const margin = 20, bar = 28, center = (width - bar) / 2, edge = margin + bar;
const labelX = edge + bar + 9, labelSize = 23;
// Leave room for the longest program label and some visible ribbon.
const maxLabelWidth = center - labelX - 300;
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
    row.routes = programs.filter(([key]) => key !== 'none' && row[key].trim());
    transfers += row.routes.length;
    if (!row.routes.length) row.routes = [programs.at(-1)];
    const side = alliances.findIndex(group => group.includes(row.alliance));
    for (const program of row.routes) counts[programs.indexOf(program)][side] += 1 / row.routes.length;
  }
  if (!transfers) throw Error('No transfers to draw');

  // As in Sankey.Path with spread(true), each airline has unit weight.
  // The larger of the two stacks sets the height of the shared program bar.
  const sizes = counts.map(pair => Math.max(...pair));
  const plot = bottom - top, padding = 5;
  const active = sizes.filter(Boolean).length;
  const total = sizes.reduce((a, b) => a + b);
  const unit = Math.min(
    (plot - padding * (active - 1)) / total,
    ...sides.map(side => (plot - padding * (side.length - 1)) / side.length)
  );
  const gap = (plot - unit * total) / active;
  const mirror = x => width - x;
  function text(x, y, label, size, anchor='start', weight='normal') {
    const attrs = `x="${x}" y="${y + size * .34}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}"`;
    // A light halo keeps text readable where the ribbons cross.
    labels.push(
      `<text ${attrs} fill="none" stroke="white" stroke-width="3" stroke-linejoin="round" opacity=".85">${xml(label)}</text>`,
      `<text ${attrs} fill="#101318">${xml(label)}</text>`
    );
  }
  function logo(name, x, y) {
    const src = fs.readFileSync(path.join(__dirname, 'logos', name + '.png')).toString('base64');
    labels.push(`<image x="${x - bar/2}" y="${y - bar/2}" width="${bar}" height="${bar}" xlink:href="data:image/png;base64,${src}"/>`);
  }
  text(width/2, 43, 'Wings of the Points', 48, 'middle', 'bold');
  let start = top;
  const cursor = sizes.map((size, i) => {
    if (!size) return null;
    const h = size * unit;
    const [, name, color] = programs[i];
    bars.push(`<rect x="${center}" y="${start}" width="${bar}" height="${h}" fill="${color}" fill-opacity=".9"/>`);
    text(center + bar + 9, start + h/2, name, 25, 'start', 'bold');
    // Both sides connect at the top, including when one has fewer links.
    const offsets = [start, start];
    start += h + gap;
    return offsets;
  });
  for (const [side, airlines] of sides.entries()) {
    const X = x => side ? mirror(x) : x;
    const anchor = side ? 'end' : 'start';
    const step = plot / airlines.length;
    for (const [index, row] of airlines.entries()) {
      const y = top + index * step + unit / 2;
      logo(row.alliance, X(margin + bar/2), y);
      logo(row.code, X(edge + bar/2), y);
      const label = `${row.name} [${row.code}]`;
      const { width: ink } = await sharp({
        text: { text: xml(label), font: `Liberation Sans ${labelSize}`, dpi: 72 }
      }).metadata();
      text(X(labelX), y, label, Math.min(labelSize, labelSize * maxLabelWidth / ink), anchor);
      const thickness = unit / row.routes.length;
      row.routes.forEach((program, j) => {
        const i = programs.indexOf(program), color = program[2];
        const a = y - unit/2 + (j+.5)*thickness;
        const b = cursor[i][side] + thickness/2;
        cursor[i][side] += thickness;
        const mid = X((edge + center)/2);
        const d = `M${X(edge)} ${a} C${mid} ${a} ${mid} ${b} ${X(center)} ${b}`;
        bands.push([thickness, `<path d="${d}" stroke="${color}" stroke-width="${thickness}" stroke-opacity=".2"/>`]);
      });
    }
  }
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
