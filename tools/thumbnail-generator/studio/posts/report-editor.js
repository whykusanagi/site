import { schema } from './contract.js';

const $ = (id) => document.getElementById(id);
const fields = schema.properties.report.properties;
const types = {
  horizontal: 'Horizontal bars',
  vertical: 'Vertical bars',
  line: 'Line chart',
  comparison: 'Comparison bars',
};

function button(text, title, click) {
  const b = document.createElement('button');
  b.textContent = text;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.onclick = click;
  return b;
}

export function reportEditor(refresh) {
  let charts, metrics, selected;
  $('reportStyle').onchange = refresh;
  function rows(root, list, spec, name, redraw) {
    const head = document.createElement('div');
    head.className = 'section-head';
    const add = button('+ Add', 'Add ' + name, () => {
      list.push({ label: '', value: '' });
      redraw();
      root.querySelector('.data-row:last-child input').focus();
      refresh();
    });
    add.disabled = list.length >= spec.maxItems;
    head.append(name.toUpperCase() + 'S  /  ' + list.length, add);
    root.append(head);
    const paired = name === 'Point' && charts[selected].type === 'comparison';
    if (paired) {
      const hint = document.createElement('p');
      hint.className = 'help';
      hint.textContent = 'Label · Previous count · Current count. Change is calculated automatically.';
      root.append(hint);
    }
    list.forEach((row, i) => {
      const box = document.createElement('div');
      box.className = 'data-row';
      for (const [key, rule] of Object.entries(spec.items.properties)) {
        if (key === (paired ? 'detail' : 'previous')) continue;
        const input = document.createElement('input');
        input.placeholder = {
          label: 'Label',
          previous: 'Previous',
          value: paired ? 'Current' : 'Value',
          detail: 'Detail',
        }[key];
        input.setAttribute('aria-label', name + ' ' + (i + 1) + ' ' + key);
        if (rule.type === 'number' || rule.type === 'integer') {
          input.type = 'number';
          input.step = paired ? '1' : 'any';
          if (paired) input.min = 0;
        } else input.maxLength = rule.maxLength;
        input.value = row[key] ?? '';
        input.oninput = () => {
          if (key === 'detail' && !input.value) delete row.detail;
          else row[key] = input.type === 'number' ? input.valueAsNumber : input.value;
          refresh();
        };
        box.append(input);
      }
      box.append(
        button('×', 'Remove ' + name + ' ' + (i + 1), () => {
          list.splice(i, 1);
          redraw();
          refresh();
        }),
      );
      root.append(box);
    });
  }
  function showMetrics() {
    $('metrics').replaceChildren();
    rows($('metrics'), metrics, fields.metrics, 'Metric', showMetrics);
  }
  function showChart() {
    const tabs = $('chartTabs'),
      root = $('chartFields');
    tabs.replaceChildren();
    charts.forEach((chart, i) => {
      const tab = button(String(i + 1), 'Edit chart ' + (i + 1), () => {
        selected = i;
        showChart();
      });
      tab.setAttribute('aria-pressed', selected === i);
      tabs.append(tab);
    });
    if (charts.length < fields.charts.maxItems)
      tabs.append(
        button('+ Chart', 'Add chart', () => {
          selected = charts.length;
          charts.push({ type: 'horizontal', title: '', points: [{ label: '', value: '' }] });
          showChart();
          $('chartTitle').focus();
          refresh();
        }),
      );
    const chart = charts[selected];
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Chart type');
    for (const [id, label] of Object.entries(types)) select.add(new Option(label, id));
    select.value = chart.type;
    select.onchange = () => {
      chart.type = select.value;
      showChart();
      refresh();
    };
    const title = document.createElement('input');
    title.id = 'chartTitle';
    title.placeholder = 'Chart title';
    title.setAttribute('aria-label', 'Chart title');
    title.value = chart.title;
    title.maxLength = 60;
    title.oninput = () => {
      chart.title = title.value;
      refresh();
    };
    root.replaceChildren(select, title);
    if (chart.type === 'comparison') {
      for (const [key, name] of [
        ['previousLabel', 'Previous period'],
        ['currentLabel', 'Current period'],
      ]) {
        const input = document.createElement('input');
        input.placeholder = name;
        input.setAttribute('aria-label', name);
        input.maxLength = fields.charts.items.properties[key].maxLength;
        input.value = chart[key] || '';
        input.oninput = () => {
          chart[key] = input.value;
          refresh();
        };
        root.append(input);
      }
    }
    if (selected)
      root.append(
        button('Move up', 'Move chart up', () => {
          charts.splice(selected, 1);
          charts.splice(--selected, 0, chart);
          showChart();
          refresh();
        }),
      );
    if (charts.length > 1)
      root.append(
        button('Remove', 'Remove chart', () => {
          charts.splice(selected, 1);
          selected = Math.min(selected, charts.length - 1);
          showChart();
          refresh();
        }),
      );
    rows(root, chart.points, fields.charts.items.properties.points, 'Point', showChart);
  }
  for (const key of ['date', 'kicker', 'badge', 'noteTitle', 'noteText']) $(key).oninput = refresh;
  return {
    load(data) {
      selected = 0;
      charts = structuredClone(data.charts);
      metrics = structuredClone(data.metrics || []);
      $('reportStyle').value = data.style || '';
      $('artwork').value = data.artwork || 'seal';
      $('date').value = data.date || '';
      $('badge').value = data.badge || '';
      $('kicker').value = data.kicker || '';
      $('finding').open = !!data.note;
      $('noteTitle').value = data.note?.title || '';
      $('noteText').value = data.note?.text || '';
      showChart();
      showMetrics();
    },
    read() {
      // Preserve in-progress fields when switching types, but only export visible columns.
      const result = { artwork: $('artwork').value, charts: structuredClone(charts) };
      if ($('reportStyle').value) result.style = $('reportStyle').value;
      for (const chart of result.charts) {
        if (chart.type === 'comparison') {
          for (const p of chart.points) delete p.detail;
        } else {
          delete chart.previousLabel;
          delete chart.currentLabel;
          for (const p of chart.points) delete p.previous;
        }
      }
      if (metrics.length) result.metrics = structuredClone(metrics);
      for (const k of ['kicker', 'date', 'badge']) if ($(k).value) result[k] = $(k).value;
      const title = $('noteTitle').value,
        text = $('noteText').value.trim().replace(/\s+/g, ' ');
      if (title || text) result.note = { title, text };
      return result;
    },
  };
}
