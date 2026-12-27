import { guideFrame } from './posts/report.js';
import { brand } from './theme.js';

const paper = '#fff9ff',
  pink = '#ff8ec0',
  gold = '#ffe0aa',
  muted = '#d8cfe8';
const serif = 'Georgia,serif',
  mono = 'Menlo,monospace';
const spans = (line) => (Array.isArray(line) ? line : [line]);
const plain = (line) =>
  spans(line)
    .map((v) => (typeof v === 'string' ? v : v.text))
    .join('');

export async function drawGuide(d, handle) {
  const { canvas, issues } = await guideFrame(d, handle);
  const c = canvas.getContext('2d');
  const jp = d.locale === 'ja-JP',
    kr = d.locale === 'ko-KR',
    en = d.locale === 'en';
  const sans = jp
    ? '"Hiragino Sans",sans-serif'
    : kr
      ? '"Apple SD Gothic Neo",sans-serif'
      : 'Arial,sans-serif';
  const styles = {
    bold: [paper, sans, 'bold'],
    accent: [pink, sans, 'bold'],
    choice: ['#c5afff', sans, 'bold'],
    code: [gold, mono],
  };
  const gradient = c.createLinearGradient(54, 0, 1026, 0);
  gradient.addColorStop(0, brand.purple);
  gradient.addColorStop(1, pink);
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const rule = (y) => rect(54, y, 972, 1.5, '#453653');
  function row(field, x, y, size, line, min, base = [paper, sans], max = 1026) {
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    const parts = spans(line);
    function measure(part) {
      const [color, font, weight = 'normal'] = typeof part === 'string' ? base : styles[part.style];
      c.font = weight + ' ' + size + 'px ' + font;
      c.fillStyle = color;
      return c.measureText(typeof part === 'string' ? part : part.text).width;
    }
    const width = () => parts.reduce((total, part) => total + measure(part), 0);
    while (size > min && width() > max - x) size--;
    if (width() > max - x) {
      issues.push('Shorten ' + field + ' or split the guide');
      return;
    }
    for (const part of parts) {
      const w = measure(part);
      c.fillText(typeof part === 'string' ? part : part.text, x, y);
      x += w;
    }
  }
  row(
    'headline',
    51,
    116,
    jp ? 65 : kr ? 70 : 76,
    d.headline,
    50,
    [paper, jp || kr ? sans : serif, 'bold'],
    720,
  );
  row('subtitle', 52, 200, 63, d.subtitle, 38, [pink, serif, 'italic bold'], 738);
  rect(0, 259, 1080, 1019, '#100e1b');
  rect(0, 259, 1080, 3, gradient);
  d.summary.forEach((line, i) =>
    row('summary line ' + (i + 1), 54, 300 + i * 40, en && i === 2 ? 31 : 32, line, 29),
  );
  rule(417);
  rule(598);
  rule(780);
  rule(1169);
  const alt = [d.kicker, d.headline + ' ' + d.subtitle, ...d.summary.map(plain)];
  d.steps.forEach(({ title, lines, code }, i) => {
    const name = 'step ' + (i + 1);
    const y = [467, 647, 831, en && lines?.length === 1 ? 1081 : 1069][i];
    c.beginPath();
    c.arc(82, y - 2, 28, 0, Math.PI * 2);
    c.fillStyle = pink;
    c.fill();
    c.font = 'bold 35px ' + (en ? sans : 'Arial');
    c.textAlign = 'center';
    c.fillStyle = '#160e20';
    c.fillText(i + 1, 82, y);
    row(name + ' title', 135, y, 38, title, 33, styles.bold);
    alt.push(i + 1 + '. ' + title);
    if (code) {
      rect(135, 871, 891, 157, '#241b34');
      rect(135, 871, 5, 157, pink);
      code.forEach((line, j) => {
        const pos = line.indexOf(' ') + 1;
        const parts = pos ? [{ style: 'code', text: line.slice(0, pos) }, line.slice(pos)] : [line];
        row(name + ' code line ' + (j + 1), 163, 905 + j * 46, 38, parts, 30, [paper, mono], 1010);
      });
      alt.push(...code);
    } else {
      const last = lines.length === 1 ? [en ? 1132 : 1126] : [1112, 1149];
      const positions = [[519, 560], [697, 741], [901, 955], last][i];
      lines.forEach((line, j) => {
        const size = [
          [32, 32],
          [32, 34],
          [32, 32],
          [en ? 30 : 31, 32],
        ][i][j];
        row(name + ' line ' + (j + 1), 135, positions[j], size, line, i === 3 ? 27 : 28);
        alt.push(plain(line));
      });
    }
  });
  d.note.forEach((line, i) => row('note line ' + (i + 1), 54, 1206 + 39 * i, en ? 29 : 30, line, 27));
  rect(54, 1278, 972, 2, gradient);
  row('footer', 54, 1301, 25, d.footer, 23, [muted, sans], 764);
  row('source', 54, 1331, 25, d.source, 23, [muted, 'Arial'], 764);
  alt.push(...d.note.map(plain), d.footer, d.source);
  return { canvas, issues, alt: alt.join('\n') };
}
