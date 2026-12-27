(() => {
  const root = document.querySelector('[data-hogsback-results]');
  if (!root) return;

  const find = (name) => root.querySelector(`[data-hb-${name}]`);
  const search = find('search');
  const yearSelect = find('year');
  const order = find('order');
  const clear = find('clear');
  const names = find('names');
  const chart = find('chart');
  const status = find('status');
  const detail = find('detail');
  const head = find('head');
  const body = find('body');
  const table = find('table');
  let years = [];
  let runners = [];

  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  const plain = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase().trim();

  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  const ordinal = (number) => {
    const tens = number % 100;
    if (tens > 10 && tens < 14) return `${number}th`;
    return `${number}${{ 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] || 'th'}`;
  };

  // Joins runs in a row, for example "1999, 2001 to 2004".
  const yearRanges = (list) => {
    const groups = [];
    list.forEach((index) => {
      const last = groups[groups.length - 1];
      if (last && index === last[1] + 1) last[1] = index;
      else groups.push([index, index]);
    });
    return groups.map(([from, to]) => {
      if (from === to) return years[from].label;
      return `${years[from].label}${to === from + 1 ? ', ' : ' to '}${years[to].label}`;
    }).join(', ');
  };

  const nameButton = (runner) => {
    const button = element('button', runner.name, 'hb-name');
    button.type = 'button';
    button.addEventListener('click', () => {
      search.value = runner.name;
      yearSelect.value = 'all';
      render();
      status.scrollIntoView({ block: 'center' });
    });
    return button;
  };

  const showDetail = (runner) => {
    detail.replaceChildren();
    detail.hidden = !runner;
    if (!runner) return;
    detail.append(element('h3', runner.name));
    detail.append(element('p', `${plural(runner.years.length, 'Hogsback run')}, first in ${years[runner.years[0]].label}${runner.years.length > 1 ? ` and most recently in ${years[runner.years[runner.years.length - 1]].label}` : ''}. Choose a year to see who else ran.`));
    const list = element('div', undefined, 'hb-years');
    runner.years.forEach((index) => {
      const button = element('button', years[index].label);
      button.type = 'button';
      button.addEventListener('click', () => {
        search.value = '';
        yearSelect.value = String(index);
        render();
      });
      list.append(button);
    });
    detail.append(list);
    Object.entries(runner.laps || {}).forEach(([index, laps]) => {
      detail.append(element('p', `Ran ${laps} laps in ${years[index].label}.`, 'hb-laps'));
    });
  };

  const showYear = (index) => {
    detail.replaceChildren();
    detail.hidden = false;
    const edition = years[index];
    const firsts = runners.filter((runner) => runner.years[0] === index).length;
    detail.append(element('h3', `Hogsback ${edition.label}`));
    const first = index === 0 ? 'the first year on record' : `${firsts} for the first time`;
    detail.append(element('p', `${plural(edition.runners, 'runner')}, ${first}${edition.note ? `. ${edition.note.charAt(0).toUpperCase()}${edition.note.slice(1)}` : ''}.`));
    if (edition.page) {
      const link = element('a', 'Open this year’s record →');
      link.href = edition.page;
      detail.append(link);
    }
  };

  const updateAddress = () => {
    const query = new URLSearchParams();
    if (search.value.trim()) query.set('runner', search.value.trim());
    if (yearSelect.value !== 'all') query.set('year', years[Number(yearSelect.value)].label);
    const text = query.toString();
    history.replaceState(null, '', `${location.pathname}${text ? `?${text}` : ''}`);
  };

  const render = () => {
    const query = plain(search.value);
    const words = query.split(/\s+/).filter(Boolean);
    const year = yearSelect.value === 'all' ? null : Number(yearSelect.value);
    const exact = runners.find((runner) => plain(runner.name) === query);
    const visible = runners.filter((runner) => (exact ? runner === exact : words.every((word) => plain(runner.name).includes(word)))
      && (year === null || runner.years.includes(year)));

    const bySurname = (a, b) => a.surname.localeCompare(b.surname) || a.name.localeCompare(b.name);
    const sorters = {
      runs: (a, b) => b.years.length - a.years.length || bySurname(a, b),
      name: bySurname,
      first: (a, b) => a.years[0] - b.years[0] || bySurname(a, b),
      recent: (a, b) => b.years[b.years.length - 1] - a.years[a.years.length - 1] || bySurname(a, b)
    };
    visible.sort(sorters[order.value]);

    chart.querySelectorAll('button').forEach((button, index) => button.setAttribute('aria-pressed', String(index === year)));
    if (exact && year === null) showDetail(exact);
    else if (year !== null) showYear(year);
    else showDetail(null);

    status.textContent = `Showing ${visible.length} of ${plural(runners.length, 'runner')}${year === null ? '' : ` for ${years[year].label}`}`;
    clear.hidden = !query && year === null;
    table.hidden = !visible.length;
    find('empty').hidden = Boolean(visible.length);

    const lapsIn = (runner) => (runner.laps && runner.laps[year]) || 0;
    const lapsKnown = year !== null && runners.some(lapsIn);
    const columns = year === null
      ? ['Runner', 'Runs', 'Years']
      : ['Runner', `Run number in ${years[year].label}`, 'Runs to date', ...(lapsKnown ? ['More than one lap'] : [])];
    head.replaceChildren(...columns.map((text) => {
      const cell = element('th', text);
      cell.scope = 'col';
      return cell;
    }));
    body.replaceChildren(...visible.map((runner) => {
      const row = element('tr');
      const name = element('td');
      name.append(nameButton(runner));
      row.append(name);
      if (year === null) {
        row.append(element('td', runner.years.length), element('td', yearRanges(runner.years)));
      } else {
        const number = runner.years.indexOf(year) + 1;
        row.append(element('td', number === 1 ? '1st (first Hogsback)' : ordinal(number)), element('td', runner.years.length));
        if (lapsKnown) row.append(element('td', lapsIn(runner) ? `${lapsIn(runner)} laps` : ''));
      }
      return row;
    }));
    updateAddress();
  };

  const buildChart = () => {
    const most = Math.max(...years.map((edition) => edition.runners));
    chart.replaceChildren(...years.map((edition, index) => {
      const button = element('button');
      button.type = 'button';
      button.setAttribute('aria-label', `${edition.label}: ${plural(edition.runners, 'runner')}`);
      const bar = element('i');
      bar.style.height = `${Math.round((edition.runners / most) * 100)}px`;
      button.append(element('b', edition.runners), bar, element('span', edition.label));
      button.addEventListener('click', () => {
        yearSelect.value = yearSelect.value === String(index) ? 'all' : String(index);
        search.value = '';
        render();
      });
      return button;
    }));
  };

  fetch(root.dataset.source, { cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error(`Hogsback register returned ${response.status}`);
      return response.json();
    })
    .then((data) => {
      years = data.years;
      runners = data.runners;
      const most = Math.max(...runners.map((runner) => runner.years.length));
      find('total-runners').textContent = runners.length;
      find('total-years').textContent = years.length;
      find('total-runs').textContent = years.reduce((sum, edition) => sum + edition.runners, 0);
      find('most').textContent = most;
      find('most-name').textContent = `Most runs: ${runners.filter((runner) => runner.years.length === most).map((runner) => runner.name).join(', ')}`;
      years.map((edition, index) => [edition, index]).reverse().forEach(([edition, index]) => {
        yearSelect.add(new Option(`${edition.label}${edition.note ? ` (${edition.note})` : ''}`, String(index)));
      });
      names.append(...runners.map((runner) => new Option(runner.name)));
      buildChart();

      const query = new URLSearchParams(location.search);
      search.value = query.get('runner') || '';
      const wanted = years.findIndex((edition) => edition.label === query.get('year'));
      if (wanted >= 0) yearSelect.value = String(wanted);

      search.addEventListener('input', render);
      yearSelect.addEventListener('change', render);
      order.addEventListener('change', render);
      clear.addEventListener('click', () => {
        search.value = '';
        yearSelect.value = 'all';
        render();
      });
      render();
      chart.scrollLeft = chart.scrollWidth;
    })
    .catch(() => {
      status.textContent = 'The Hogsback results could not be loaded. Please try again later.';
    });
})();
