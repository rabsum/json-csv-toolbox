/* UI wiring for the JSON/CSV Toolbox. Depends only on lib.js. */
(function () {
  'use strict';

  var T = window.Toolbox;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  };

  var TAB_ORDER = ['json', 'j2c', 'c2j', 'table', 'diff'];
  var outputs = Object.create(null);
  var state = {
    tab: 'json',
    theme: 'dark',
    table: { headers: [], rows: [], sortCol: -1, sortDir: 1, query: '', delim: ',' }
  };

  var JSON_SAMPLE = {
    workspace: 'Field Notes',
    generated: '2026-12-18T09:30:00Z',
    owner: { name: 'Ada Lumen', role: 'data editor', verified: true },
    records: [
      {
        id: 1042,
        title: 'Tide charts',
        tags: ['coast', 'charts'],
        metrics: { rows: 128, nulls: 3 },
        notes: null
      },
      {
        id: 1043,
        title: 'Moss survey',
        tags: ['field', 'botany'],
        metrics: { rows: 96, nulls: 0 },
        notes: 'needs review'
      },
      {
        id: 1044,
        title: 'Signal log',
        tags: ['radio'],
        metrics: { rows: 210, nulls: 7 },
        notes: null
      }
    ]
  };

  var J2C_SAMPLE = [
    { id: 1, name: 'Ada Lumen', team: { name: 'Field', floor: 2 }, tags: ['editor', 'maps'], active: true },
    { id: 2, name: 'Bo Ferrer', team: { name: 'Archive', floor: 1 }, tags: ['index'], active: false },
    { id: 3, name: 'Cy Nara', team: { name: 'Field', floor: 2 }, tags: [], active: true }
  ];

  var C2J_SAMPLE = [
    'id,name,team.name,tags.0,tags.1,active',
    '1,Ada Lumen,Field,editor,maps,true',
    '2,"Ferrer, Bo",Archive,index,,false',
    '3,Cy Nara,Field,,,true'
  ].join('\n');

  var CSV_SAMPLE = [
    'station,region,readings,status,updated',
    'Tide gauge 04,North coast,128,ok,2026-12-12',
    'Moss plot B2,Inland,96,review,2026-12-11',
    'Signal tower K,East ridge,210,ok,2026-12-10',
    'Rain gauge 17,North coast,64,ok,2026-12-12',
    'Soil probe 03,Inland,41,offline,2026-12-09',
    'Tide gauge 11,South coast,132,ok,2026-12-13',
    'Moss plot C7,Inland,88,review,2026-12-08',
    'Signal tower R,East ridge,199,ok,2026-12-13',
    'Rain gauge 22,South coast,58,ok,2026-12-11',
    'Soil probe 09,Inland,37,offline,2026-12-07',
    'Wind mast 02,East ridge,174,ok,2026-12-12'
  ].join('\n');

  var DIFF_A = [
    '{',
    '  "name": "tide-chart",',
    '  "version": 2,',
    '  "tags": ["coast", "charts"],',
    '  "rows": 128',
    '}'
  ].join('\n');

  var DIFF_B = [
    '{',
    '  "name": "tide-chart",',
    '  "version": 3,',
    '  "tags": ["coast", "charts", "review"],',
    '  "rows": 130,',
    '  "owner": "Ada"',
    '}'
  ].join('\n');

  /* ------------------------------------------------------------------ *
   * Small UI helpers
   * ------------------------------------------------------------------ */

  function debounce(fn, ms) {
    var timer;
    return function () {
      var args = arguments;
      var ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, ms);
    };
  }

  function lineCount(text) {
    if (!text) return 0;
    return String(text).replace(/\r\n?/g, '\n').split('\n').length;
  }

  function setMeta(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function setStatus(id, kind, text) {
    var el = document.getElementById(id);
    if (!el) return;
    el.className = 'status ' + kind;
    el.textContent = text;
  }

  function setTextOutput(id, text) {
    outputs[id] = text;
    var el = document.getElementById(id);
    if (el && el.tagName === 'TEXTAREA') el.value = text;
  }

  function outputText(id) {
    if (Object.prototype.hasOwnProperty.call(outputs, id)) return outputs[id];
    var el = document.getElementById(id);
    if (!el) return '';
    if (el.tagName === 'TEXTAREA') return el.value;
    return el.textContent || '';
  }

  var emptyArt = '<svg class="empty-art" viewBox="0 0 120 76" aria-hidden="true">' +
    '<path d="M26 16c-6 0-9 3-9 9v6c0 4-2 6-5 6 3 0 5 2 5 6v6c0 6 3 9 9 9"/>' +
    '<path d="M94 16c6 0 9 3 9 9v6c0 4 2 6 5 6-3 0-5 2-5 6v6c0 6-3 9-9 9"/>' +
    '<path d="M60 24v28M52 38h16"/></svg>';

  function emptyState(message) {
    return '<div class="empty">' + emptyArt + '<p>' + T.escapeHtml(message) + '</p></div>';
  }

  var toastTimer;
  function toast(message) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function copyText(text, label) {
    if (!text) {
      toast('Nothing to copy yet');
      return;
    }
    var done = function () { toast(label + ' copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    if (ok) done();
    else toast('Copy failed — select the text manually');
  }

  function downloadText(filename, text, mime) {
    if (!text) {
      toast('Nothing to download yet');
      return;
    }
    var blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename || 'download.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast(filename + ' downloaded');
  }

  /* ------------------------------------------------------------------ *
   * Theme and tabs
   * ------------------------------------------------------------------ */

  function applyTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;
    var btn = $('#theme-toggle');
    if (btn) {
      btn.setAttribute('aria-label', state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      btn.setAttribute('title', state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0d1411' : '#f2ecdf');
    try { localStorage.setItem('jt.theme', state.theme); } catch (err) { /* ignore */ }
  }

  function activateTab(name, options) {
    if (TAB_ORDER.indexOf(name) === -1) name = 'json';
    options = options || {};
    state.tab = name;
    $$('.tab').forEach(function (tab) {
      var on = tab.dataset.tab === name;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
    });
    $$('.panel').forEach(function (panel) {
      var on = panel.id === 'panel-' + name;
      panel.hidden = !on;
      panel.classList.remove('panel-in');
      if (on) {
        void panel.offsetWidth;
        panel.classList.add('panel-in');
      }
    });
    try { localStorage.setItem('jt.tab', name); } catch (err) { /* ignore */ }
    if (options.focus) {
      var btn = $('.tab[data-tab="' + name + '"]');
      if (btn) btn.focus();
    }
  }

  function initTabs() {
    $$('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () { activateTab(tab.dataset.tab); });
      tab.addEventListener('keydown', function (e) {
        var index = TAB_ORDER.indexOf(tab.dataset.tab);
        var next = null;
        if (e.key === 'ArrowRight') next = (index + 1) % TAB_ORDER.length;
        else if (e.key === 'ArrowLeft') next = (index - 1 + TAB_ORDER.length) % TAB_ORDER.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = TAB_ORDER.length - 1;
        if (next !== null) {
          e.preventDefault();
          activateTab(TAB_ORDER[next], { focus: true });
        }
      });
    });
    var saved = null;
    try { saved = localStorage.getItem('jt.tab'); } catch (err) { saved = null; }
    activateTab(saved && TAB_ORDER.indexOf(saved) !== -1 ? saved : 'json');
  }

  /* ------------------------------------------------------------------ *
   * Tool 01 — JSON formatter and validator
   * ------------------------------------------------------------------ */

  function renderJsonError(text, error) {
    var el = $('#json-output');
    el.innerHTML = T.jsonErrorHtml(text, error);
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function runJson(manual) {
    var input = $('#json-input');
    var output = $('#json-output');
    var text = input.value;
    setMeta('json-input-meta', lineCount(text) + ' lines');
    if (!text.trim()) {
      output.innerHTML = emptyState('Paste JSON, drop a file, or load the sample.');
      outputs['json-output'] = '';
      setStatus('json-status', 'idle', 'Waiting for input');
      setMeta('json-output-meta', 'idle');
      return;
    }
    var parsed = T.parseJson(text);
    if (!parsed.ok) {
      outputs['json-output'] = '';
      renderJsonError(text, parsed.error);
      setStatus('json-status', 'bad', 'Invalid JSON · line ' + parsed.error.line + ', column ' + parsed.error.col);
      setMeta('json-output-meta', 'invalid');
      return;
    }
    var value = parsed.value;
    if ($('#json-sort').checked) value = T.sortKeysDeep(value);
    var indentOption = $('#json-indent').value;
    var indent = indentOption === 'tab' ? '\t' : indentOption === 'min' ? 0 : Number(indentOption);
    var pretty = JSON.stringify(value, null, indent);
    outputs['json-output'] = pretty;
    if (pretty.length > 200000) {
      output.innerHTML = '<pre class="code-block"><code>' + T.escapeHtml(pretty) + '</code></pre>';
    } else {
      output.innerHTML = '<pre class="code-block"><code>' + T.highlightJson(pretty) + '</code></pre>';
    }
    var stats = T.jsonStats(value);
    setStatus(
      'json-status',
      'ok',
      'Valid JSON · ' + stats.keys + ' keys · depth ' + stats.depth + ' · ' + T.formatBytes(T.byteLength(pretty))
    );
    setMeta('json-output-meta', lineCount(pretty) + ' lines');
    if (manual) output.scrollTop = 0;
  }

  function runMinify() {
    var text = $('#json-input').value;
    if (!text.trim()) {
      toast('Paste some JSON first');
      return;
    }
    var parsed = T.parseJson(text);
    if (!parsed.ok) {
      renderJsonError(text, parsed.error);
      setStatus('json-status', 'bad', 'Invalid JSON · line ' + parsed.error.line + ', column ' + parsed.error.col);
      return;
    }
    var value = parsed.value;
    if ($('#json-sort').checked) value = T.sortKeysDeep(value);
    var minified = JSON.stringify(value);
    outputs['json-output'] = minified;
    $('#json-output').innerHTML = '<pre class="code-block"><code>' + T.highlightJson(minified) + '</code></pre>';
    setStatus('json-status', 'ok', 'Minified · ' + T.formatBytes(T.byteLength(minified)));
    setMeta('json-output-meta', '1 line');
  }

  function initJson() {
    var input = $('#json-input');
    var auto = debounce(function () { runJson(false); }, 320);

    input.addEventListener('input', function () {
      setMeta('json-input-meta', lineCount(input.value) + ' lines');
      if (input.value.length > 500000) {
        setStatus('json-status', 'warn', 'Large input · press Format to render');
        return;
      }
      auto();
    });

    $('#json-format').addEventListener('click', function () { runJson(true); });
    $('#json-minify').addEventListener('click', runMinify);
    $('#json-indent').addEventListener('change', function () { runJson(false); });
    $('#json-sort').addEventListener('change', function () { runJson(false); });
    $('#json-sample').addEventListener('click', function () {
      input.value = JSON.stringify(JSON_SAMPLE, null, 2);
      activateTab('json');
      runJson(true);
      toast('Sample JSON loaded');
    });
    $('#json-clear').addEventListener('click', function () {
      input.value = '';
      outputs['json-output'] = '';
      $('#json-output').innerHTML = emptyState('Paste JSON, drop a file, or load the sample.');
      setMeta('json-input-meta', '0 lines');
      setMeta('json-output-meta', 'idle');
      setStatus('json-status', 'idle', 'Waiting for input');
      input.focus();
    });
  }

  /* ------------------------------------------------------------------ *
   * Tool 02 — JSON to CSV
   * ------------------------------------------------------------------ */

  function runJ2C() {
    var input = $('#j2c-input');
    var text = input.value;
    setMeta('j2c-input-meta', lineCount(text) + ' lines');
    if (!text.trim()) {
      setTextOutput('j2c-output', '');
      setStatus('j2c-status', 'idle', 'Waiting for input');
      setMeta('j2c-output-meta', 'idle');
      return;
    }
    var parsed = T.parseJson(text);
    if (!parsed.ok) {
      setTextOutput('j2c-output', '');
      setStatus('j2c-status', 'bad', 'Invalid JSON · line ' + parsed.error.line + ', column ' + parsed.error.col);
      setMeta('j2c-output-meta', 'invalid');
      return;
    }
    var flat = T.flattenValue(parsed.value);
    if (!flat.rows.length) {
      setTextOutput('j2c-output', '');
      setStatus('j2c-status', 'warn', 'No rows found in this JSON');
      setMeta('j2c-output-meta', 'empty');
      return;
    }
    var csv = T.rowsToCsv(flat.rows, flat.headers);
    setTextOutput('j2c-output', csv);
    setMeta('j2c-output-meta', lineCount(csv) + ' lines');
    setStatus(
      'j2c-status',
      'ok',
      flat.rows.length + ' rows × ' + flat.headers.length + ' columns · ' + T.formatBytes(T.byteLength(csv))
    );
  }

  function initJ2C() {
    var input = $('#j2c-input');
    var auto = debounce(runJ2C, 340);
    input.addEventListener('input', function () {
      setMeta('j2c-input-meta', lineCount(input.value) + ' lines');
      auto();
    });
    $('#j2c-run').addEventListener('click', runJ2C);
    $('#j2c-sample').addEventListener('click', function () {
      input.value = JSON.stringify(J2C_SAMPLE, null, 2);
      activateTab('j2c');
      runJ2C();
      toast('Nested sample loaded');
    });
    $('#j2c-clear').addEventListener('click', function () {
      input.value = '';
      setTextOutput('j2c-output', '');
      setMeta('j2c-input-meta', '0 lines');
      setMeta('j2c-output-meta', 'idle');
      setStatus('j2c-status', 'idle', 'Waiting for input');
      input.focus();
    });
  }

  /* ------------------------------------------------------------------ *
   * Tool 03 — CSV to JSON
   * ------------------------------------------------------------------ */

  function runC2J() {
    var input = $('#c2j-input');
    var text = input.value;
    setMeta('c2j-input-meta', lineCount(text) + ' lines');
    if (!text.trim()) {
      setTextOutput('c2j-output', '');
      setStatus('c2j-status', 'idle', 'Waiting for input');
      setMeta('c2j-output-meta', 'idle');
      return;
    }
    var delimiter = T.detectDelimiter(text);
    var rows = T.parseCsv(text, delimiter);
    if (!rows.length) {
      setTextOutput('c2j-output', '');
      setStatus('c2j-status', 'warn', 'No rows found in this CSV');
      setMeta('c2j-output-meta', 'empty');
      return;
    }
    var options = {
      infer: $('#c2j-infer').checked,
      unflatten: $('#c2j-unflatten').checked
    };
    var result = T.rowsToObjects(rows, options);
    var json = JSON.stringify(result.objects, null, 2);
    setTextOutput('c2j-output', json);
    setMeta('c2j-output-meta', lineCount(json) + ' lines');
    setStatus(
      'c2j-status',
      'ok',
      result.objects.length + ' records · ' + T.delimiterName(delimiter) + ' separated' +
        (options.unflatten ? ' · unflattened' : '')
    );
  }

  function initC2J() {
    var input = $('#c2j-input');
    var auto = debounce(runC2J, 340);
    input.addEventListener('input', function () {
      setMeta('c2j-input-meta', lineCount(input.value) + ' lines');
      auto();
    });
    $('#c2j-run').addEventListener('click', runC2J);
    $('#c2j-infer').addEventListener('change', runC2J);
    $('#c2j-unflatten').addEventListener('change', runC2J);
    $('#c2j-sample').addEventListener('click', function () {
      input.value = C2J_SAMPLE;
      activateTab('c2j');
      runC2J();
      toast('CSV sample loaded');
    });
    $('#c2j-clear').addEventListener('click', function () {
      input.value = '';
      setTextOutput('c2j-output', '');
      setMeta('c2j-input-meta', '0 lines');
      setMeta('c2j-output-meta', 'idle');
      setStatus('c2j-status', 'idle', 'Waiting for input');
      input.focus();
    });
  }

  /* ------------------------------------------------------------------ *
   * Tool 04 — table preview
   * ------------------------------------------------------------------ */

  function tableRows() {
    var headers = state.table.headers;
    var rows = state.table.rows;
    var query = state.table.query.trim().toLowerCase();
    var view = rows;
    if (query) {
      view = rows.filter(function (cells) {
        for (var i = 0; i < cells.length; i++) {
          if (String(cells[i]).toLowerCase().indexOf(query) !== -1) return true;
        }
        return false;
      });
    }
    if (state.table.sortCol >= 0 && state.table.sortCol < headers.length) {
      var col = state.table.sortCol;
      var dir = state.table.sortDir;
      view = view.slice().sort(function (a, b) {
        var av = a[col] === undefined ? '' : a[col];
        var bv = b[col] === undefined ? '' : b[col];
        var an = av === '' ? NaN : Number(av);
        var bn = bv === '' ? NaN : Number(bv);
        var cmp;
        if (!isNaN(an) && !isNaN(bn)) cmp = an - bn;
        else cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
        return cmp * dir;
      });
    }
    return { rows: view, total: rows.length, query: query };
  }

  function renderTable() {
    var host = $('#table-host');
    var headers = state.table.headers;
    var view = tableRows();
    host.innerHTML = '';
    if (!headers.length) {
      host.innerHTML = emptyState('Paste CSV to build a sortable table.');
      setStatus('table-status', 'idle', 'No table yet');
      outputs['table-csv'] = '';
      return;
    }

    var table = document.createElement('table');
    table.className = 'data-table';

    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    headers.forEach(function (header, index) {
      var th = document.createElement('th');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'th-btn';
      btn.dataset.col = String(index);
      var mark = state.table.sortCol === index ? (state.table.sortDir === 1 ? '▲' : '▼') : '↕';
      btn.innerHTML = '<span>' + T.escapeHtml(header) + '</span><span class="sort-mark" aria-hidden="true">' + mark + '</span>';
      th.appendChild(btn);
      if (state.table.sortCol === index) {
        th.setAttribute('aria-sort', state.table.sortDir === 1 ? 'ascending' : 'descending');
      }
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    var limit = 500;
    var shown = view.rows.slice(0, limit);
    shown.forEach(function (cells) {
      var tr = document.createElement('tr');
      headers.forEach(function (header, index) {
        var td = document.createElement('td');
        var value = cells[index] === undefined ? '' : cells[index];
        td.textContent = value;
        if (value !== '' && /^-?\d+(?:\.\d+)?$/.test(String(value).trim())) td.className = 'is-num';
        if (String(value).length > 40) td.title = String(value);
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    if (!shown.length) {
      var emptyRow = document.createElement('tr');
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = headers.length;
      emptyCell.className = 'table-empty-cell';
      emptyCell.textContent = 'No rows match “' + state.table.query + '”.';
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
    } else if (view.rows.length > limit) {
      var moreRow = document.createElement('tr');
      var moreCell = document.createElement('td');
      moreCell.colSpan = headers.length;
      moreCell.className = 'table-empty-cell';
      moreCell.textContent = 'Showing the first ' + limit + ' of ' + view.rows.length + ' matching rows.';
      moreRow.appendChild(moreCell);
      tbody.appendChild(moreRow);
    }

    table.appendChild(tbody);
    host.appendChild(table);

    var status = view.query
      ? view.rows.length + ' of ' + view.total + ' rows · ' + headers.length + ' columns'
      : view.total + ' rows · ' + headers.length + ' columns';
    setStatus('table-status', 'ok', status);
    setMeta('table-input-meta', view.total + ' rows');

    var objects = view.rows.map(function (cells) {
      var obj = {};
      headers.forEach(function (header, index) {
        obj[header] = cells[index] === undefined ? '' : cells[index];
      });
      return obj;
    });
    outputs['table-csv'] = T.rowsToCsv(objects, headers, state.table.delim);
  }

  function runTable() {
    var input = $('#table-input');
    var text = input.value;
    if (!text.trim()) {
      state.table = { headers: [], rows: [], sortCol: -1, sortDir: 1, query: '', delim: ',' };
      $('#table-search').value = '';
      setMeta('table-input-meta', '0 rows');
      renderTable();
      return;
    }
    var delimiter = T.detectDelimiter(text);
    var rows = T.parseCsv(text, delimiter);
    if (!rows.length) {
      state.table = { headers: [], rows: [], sortCol: -1, sortDir: 1, query: state.table.query, delim: delimiter };
      renderTable();
      setStatus('table-status', 'warn', 'No rows found in this CSV');
      return;
    }
    var headers = rows[0].map(function (header, index) {
      var name = String(header).trim();
      return name || 'Column ' + (index + 1);
    });
    var body = rows.slice(1);
    var maxCells = headers.length;
    body.forEach(function (cells) {
      if (cells.length > maxCells) maxCells = cells.length;
    });
    for (var i = headers.length; i < maxCells; i++) headers.push('Column ' + (i + 1));
    if (state.table.sortCol >= headers.length) {
      state.table.sortCol = -1;
      state.table.sortDir = 1;
    }
    state.table.headers = headers;
    state.table.rows = body;
    state.table.delim = delimiter;
    renderTable();
  }

  function initTable() {
    var input = $('#table-input');
    var auto = debounce(runTable, 280);
    input.addEventListener('input', function () {
      setMeta('table-input-meta', lineCount(input.value) + ' lines');
      auto();
    });

    var search = $('#table-search');
    var searchAuto = debounce(function () {
      state.table.query = search.value;
      if (state.table.headers.length) renderTable();
    }, 140);
    search.addEventListener('input', searchAuto);

    $('#table-host').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.th-btn') : null;
      if (!btn) return;
      var col = Number(btn.dataset.col);
      if (state.table.sortCol === col) state.table.sortDir *= -1;
      else {
        state.table.sortCol = col;
        state.table.sortDir = 1;
      }
      renderTable();
    });

    $('#table-sample').addEventListener('click', function () {
      input.value = CSV_SAMPLE;
      activateTab('table');
      runTable();
      toast('Station sample loaded');
    });
    $('#table-clear').addEventListener('click', function () {
      input.value = '';
      search.value = '';
      runTable();
      input.focus();
    });
  }

  /* ------------------------------------------------------------------ *
   * Tool 05 — diff
   * ------------------------------------------------------------------ */

  function runDiff() {
    var a = $('#diff-a').value;
    var b = $('#diff-b').value;
    setMeta('diff-a-meta', lineCount(a) + ' lines');
    setMeta('diff-b-meta', lineCount(b) + ' lines');
    var host = $('#diff-output');
    if (!a && !b) {
      host.innerHTML = emptyState('Paste two drafts, then compare them.');
      outputs['diff-report'] = '';
      $('#diff-report').value = '';
      setStatus('diff-status', 'idle', 'Nothing compared yet');
      return;
    }
    var ops = T.diffLines(a, b);
    var rows = T.buildSideBySide(ops);
    var stats = T.diffStats(ops);
    var report = T.unifiedDiff(ops);
    outputs['diff-report'] = report;
    $('#diff-report').value = report;

    host.innerHTML = '';
    var table = document.createElement('table');
    table.className = 'diff-table';
    var colgroup = document.createElement('colgroup');
    ['c-ln', 'c-code', 'c-ln', 'c-code'].forEach(function (cls) {
      var col = document.createElement('col');
      col.className = cls;
      colgroup.appendChild(col);
    });
    table.appendChild(colgroup);

    var thead = document.createElement('thead');
    thead.innerHTML = '<tr><th colspan="2">original</th><th colspan="2">revised</th></tr>';
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.className = 'row-' + row.type;
      var leftLn = document.createElement('td');
      leftLn.className = 'ln';
      leftLn.textContent = row.left ? String(row.left.n) : '';
      var leftCode = document.createElement('td');
      leftCode.className = 'code' + (row.left ? (row.type === 'del' || row.type === 'change' ? ' is-del' : '') : ' is-void');
      leftCode.textContent = row.left ? (row.left.text === '' ? ' ' : row.left.text) : '';
      var rightLn = document.createElement('td');
      rightLn.className = 'ln';
      rightLn.textContent = row.right ? String(row.right.n) : '';
      var rightCode = document.createElement('td');
      rightCode.className = 'code' + (row.right ? (row.type === 'add' || row.type === 'change' ? ' is-add' : '') : ' is-void');
      rightCode.textContent = row.right ? (row.right.text === '' ? ' ' : row.right.text) : '';
      tr.appendChild(leftLn);
      tr.appendChild(leftCode);
      tr.appendChild(rightLn);
      tr.appendChild(rightCode);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    host.appendChild(table);

    if (stats.added === 0 && stats.removed === 0) {
      setStatus('diff-status', 'ok', 'No changes · ' + stats.unchanged + ' lines identical');
    } else {
      setStatus('diff-status', 'ok', '+' + stats.added + ' added · −' + stats.removed + ' removed · ' + stats.unchanged + ' unchanged');
    }
  }

  function initDiff() {
    var a = $('#diff-a');
    var b = $('#diff-b');
    a.addEventListener('input', function () { setMeta('diff-a-meta', lineCount(a.value) + ' lines'); });
    b.addEventListener('input', function () { setMeta('diff-b-meta', lineCount(b.value) + ' lines'); });
    $('#diff-run').addEventListener('click', runDiff);
    $('#diff-swap').addEventListener('click', function () {
      var tmp = a.value;
      a.value = b.value;
      b.value = tmp;
      runDiff();
      toast('Sides swapped');
    });
    $('#diff-sample').addEventListener('click', function () {
      a.value = DIFF_A;
      b.value = DIFF_B;
      activateTab('diff');
      runDiff();
      toast('Two drafts loaded');
    });
    $('#diff-clear').addEventListener('click', function () {
      a.value = '';
      b.value = '';
      runDiff();
      a.focus();
    });
  }

  /* ------------------------------------------------------------------ *
   * File loading, drag and drop
   * ------------------------------------------------------------------ */

  function fillAndRun(input, text) {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    var panel = input.closest('.panel');
    var tab = panel ? panel.id.replace('panel-', '') : 'json';
    activateTab(tab);
    if (tab === 'json') runJson(true);
    else if (tab === 'j2c') runJ2C();
    else if (tab === 'c2j') runC2J();
    else if (tab === 'table') runTable();
    else if (tab === 'diff') runDiff();
  }

  function loadFile(file, targetInput) {
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      var name = (file.name || 'file').toLowerCase();
      if (targetInput) {
        fillAndRun(targetInput, text);
      } else if (name.slice(-5) === '.json') {
        fillAndRun($('#json-input'), text);
      } else if (name.slice(-4) === '.csv' || name.slice(-4) === '.tsv') {
        fillAndRun($('#table-input'), text);
      } else {
        fillAndRun($('#json-input'), text);
      }
      toast((file.name || 'File') + ' loaded');
    };
    reader.onerror = function () { toast('Could not read that file'); };
    reader.readAsText(file);
  }

  function initFileAndDrop() {
    $('#open-file-btn').addEventListener('click', function () { $('#file-input').click(); });
    $('#file-input').addEventListener('change', function () {
      if (this.files && this.files[0]) loadFile(this.files[0]);
      this.value = '';
    });

    var dragDepth = 0;
    function hasFiles(e) {
      return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') !== -1;
    }
    document.addEventListener('dragenter', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      document.body.classList.add('is-dragging');
    });
    document.addEventListener('dragover', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    document.addEventListener('dragleave', function (e) {
      if (!hasFiles(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) document.body.classList.remove('is-dragging');
    });
    document.addEventListener('drop', function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      document.body.classList.remove('is-dragging');
      var file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      var panel = e.target.closest ? e.target.closest('.panel') : null;
      var target = panel ? panel.querySelector('[data-primary-input]') : null;
      loadFile(file, target);
    });
  }

  /* ------------------------------------------------------------------ *
   * Global actions and shortcuts
   * ------------------------------------------------------------------ */

  var RUNNERS = {
    json: function () { runJson(true); },
    j2c: runJ2C,
    c2j: runC2J,
    table: runTable,
    diff: runDiff
  };

  var COPY_TARGETS = {
    json: 'json-output',
    j2c: 'j2c-output',
    c2j: 'c2j-output',
    table: 'table-csv',
    diff: 'diff-report'
  };

  function isTyping(target) {
    if (!target) return false;
    var tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function initGlobal() {
    document.addEventListener('click', function (e) {
      var copyBtn = e.target.closest ? e.target.closest('[data-copy]') : null;
      if (copyBtn) {
        e.preventDefault();
        copyText(outputText(copyBtn.dataset.copy), 'Result');
        return;
      }
      var dlBtn = e.target.closest ? e.target.closest('[data-download]') : null;
      if (dlBtn) {
        e.preventDefault();
        downloadText(dlBtn.dataset.filename, outputText(dlBtn.dataset.download), dlBtn.dataset.mime);
        return;
      }
      var goto = e.target.closest ? e.target.closest('[data-goto]') : null;
      if (goto) {
        e.preventDefault();
        activateTab(goto.dataset.goto);
        var workspace = $('#workspace');
        if (workspace) workspace.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    $('#theme-toggle').addEventListener('click', function () {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    var dialog = $('#shortcuts-dialog');
    function openShortcuts() {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    $('#shortcuts-btn').addEventListener('click', openShortcuts);
    $$('[data-close-dialog]').forEach(function (btn) {
      btn.addEventListener('click', function () { dialog.close(); });
    });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (dialog.open) dialog.close();
        var toastEl = $('#toast');
        if (toastEl) toastEl.classList.remove('show');
        return;
      }
      if (isTyping(e.target)) return;
      if (/^[1-5]$/.test(e.key)) {
        e.preventDefault();
        activateTab(TAB_ORDER[Number(e.key) - 1]);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        openShortcuts();
        return;
      }
      if (e.key === '/') {
        if (state.tab === 'table') {
          e.preventDefault();
          $('#table-search').focus();
        }
        return;
      }
      var mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        RUNNERS[state.tab]();
        return;
      }
      if (mod && e.shiftKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        copyText(outputText(COPY_TARGETS[state.tab]), 'Result');
      }
    });

    var year = $('#year');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */

  applyTheme(document.documentElement.dataset.theme || 'dark');
  initTabs();
  initJson();
  initJ2C();
  initC2J();
  initTable();
  initDiff();
  initFileAndDrop();
  initGlobal();
  renderTable();
})();
