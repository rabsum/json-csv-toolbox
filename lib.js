/* Pure data helpers for the JSON/CSV Toolbox. No DOM, no dependencies. */
(function (global) {
  'use strict';

  var hasOwn = Object.prototype.hasOwnProperty;

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function byteLength(text) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(String(text)).length;
    }
    return String(text).length;
  }

  function formatBytes(n) {
    if (!n) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  /* ------------------------------------------------------------------ *
   * JSON parsing, formatting and statistics
   * ------------------------------------------------------------------ */

  function lineColFromOffset(text, offset) {
    offset = Math.max(0, Math.min(offset, text.length));
    var line = 1;
    var lastBreak = -1;
    for (var i = 0; i < offset; i++) {
      if (text.charCodeAt(i) === 10) {
        line++;
        lastBreak = i;
      }
    }
    return { line: line, col: offset - lastBreak };
  }

  function offsetFromLineCol(text, line, col) {
    var current = 1;
    var i = 0;
    while (i < text.length && current < line) {
      if (text.charCodeAt(i) === 10) current++;
      i++;
    }
    return Math.min(text.length, i + Math.max(0, col - 1));
  }

  function cleanMessage(message) {
    return String(message)
      .replace(/\s*in JSON at position \d+(?:\s*\(line \d+ column \d+\))?/i, '')
      .replace(/\s+at line \d+ column \d+ of the JSON data.*$/i, '')
      .replace(/\s+in JSON.*$/i, '')
      .trim() || 'Could not parse JSON';
  }

  /* A small recursive-descent scanner used only after JSON.parse fails, so
     we can report an exact line and column on every engine. */
  function locateJsonError(text) {
    var i = 0;
    var n = text.length;
    var failure = null;

    function fail(message, at) {
      if (failure) return;
      failure = { message: message, position: typeof at === 'number' ? at : i };
      throw failure;
    }

    function ws() {
      while (i < n) {
        var c = text.charCodeAt(i);
        if (c === 32 || c === 9 || c === 10 || c === 13) i++;
        else break;
      }
    }

    function delimiter() {
      if (i >= n) return true;
      var c = text.charAt(i);
      return c === ',' || c === ']' || c === '}' || c === ' ' || c === '\t' || c === '\n' || c === '\r';
    }

    function parseString() {
      var start = i;
      i++;
      while (i < n) {
        var c = text.charCodeAt(i);
        if (c === 34) {
          i++;
          return;
        }
        if (c === 92) {
          i++;
          if (i >= n) break;
          var esc = text.charAt(i);
          if (esc === '"' || esc === '\\' || esc === '/' || esc === 'b' || esc === 'f' || esc === 'n' || esc === 'r' || esc === 't') {
            i++;
            continue;
          }
          if (esc === 'u') {
            var hex = text.slice(i + 1, i + 5);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              fail('Invalid unicode escape in string', i);
              return;
            }
            i += 5;
            continue;
          }
          fail('Invalid escape sequence in string', i - 1);
          return;
        }
        if (c < 32) {
          fail('Unescaped control character in string', i);
          return;
        }
        i++;
      }
      fail('Unterminated string', start);
    }

    function parseNumber() {
      var m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i));
      if (!m) {
        fail('Invalid number', i);
        return;
      }
      i += m[0].length;
      if (!delimiter()) fail('Unexpected token ' + JSON.stringify(text.charAt(i)), i);
    }

    function parseLiteral(word) {
      if (text.slice(i, i + word.length) !== word) {
        fail('Unexpected token ' + JSON.stringify(text.charAt(i)), i);
        return;
      }
      i += word.length;
      if (!delimiter()) fail('Unexpected token ' + JSON.stringify(text.charAt(i)), i);
    }

    function parseObject(depth) {
      i++;
      ws();
      if (text.charAt(i) === '}') {
        i++;
        return;
      }
      while (true) {
        ws();
        if (text.charAt(i) !== '"') {
          fail(i >= n ? 'Unexpected end of JSON input' : 'Expected a quoted property name', i);
          return;
        }
        parseString();
        if (failure) return;
        ws();
        if (text.charAt(i) !== ':') {
          fail('Expected ":" after property name', i);
          return;
        }
        i++;
        parseValue(depth + 1);
        if (failure) return;
        ws();
        var c = text.charAt(i);
        if (c === ',') {
          i++;
          ws();
          if (text.charAt(i) === '}') {
            fail('Trailing comma before "}"', i);
            return;
          }
          continue;
        }
        if (c === '}') {
          i++;
          return;
        }
        fail(i >= n ? 'Unexpected end of JSON input' : 'Expected "," or "}"', i);
        return;
      }
    }

    function parseArray(depth) {
      i++;
      ws();
      if (text.charAt(i) === ']') {
        i++;
        return;
      }
      while (true) {
        parseValue(depth + 1);
        if (failure) return;
        ws();
        var c = text.charAt(i);
        if (c === ',') {
          i++;
          ws();
          if (text.charAt(i) === ']') {
            fail('Trailing comma before "]"', i);
            return;
          }
          continue;
        }
        if (c === ']') {
          i++;
          return;
        }
        fail(i >= n ? 'Unexpected end of JSON input' : 'Expected "," or "]"', i);
        return;
      }
    }

    function parseValue(depth) {
      if (depth > 500) {
        fail('JSON is nested too deeply', i);
        return;
      }
      ws();
      if (i >= n) {
        fail('Unexpected end of JSON input', i);
        return;
      }
      var c = text.charAt(i);
      if (c === '{') return parseObject(depth);
      if (c === '[') return parseArray(depth);
      if (c === '"') return parseString();
      if (c === 't') return parseLiteral('true');
      if (c === 'f') return parseLiteral('false');
      if (c === 'n') return parseLiteral('null');
      if (c === '-' || (c >= '0' && c <= '9')) return parseNumber();
      fail('Unexpected token ' + JSON.stringify(c), i);
    }

    try {
      parseValue(0);
      if (failure) throw failure;
      ws();
      if (i < n) fail('Unexpected text after the JSON value', i);
    } catch (err) {
      if (!failure) failure = { message: 'Could not parse JSON', position: 0 };
    }
    return failure || { message: 'Could not parse JSON', position: 0 };
  }

  function describeJsonError(text, err) {
    var message = String((err && err.message) || err);
    var located = locateJsonError(text);
    var position = located.position;
    var line = null;
    var col = null;
    var m = /position\s+(\d+)/i.exec(message);
    if (m && (position === 0 || position === null)) position = Number(m[1]);
    m = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message);
    if (m && line === null) {
      line = Number(m[1]);
      col = Number(m[2]);
    }
    if (line === null) {
      var lc = lineColFromOffset(text, position);
      line = lc.line;
      col = lc.col;
    } else {
      position = offsetFromLineCol(text, line, col);
    }
    var lines = text.split('\n');
    return {
      message: cleanMessage(located.message || message),
      position: position,
      line: line,
      col: col,
      lineText: lines[line - 1] || ''
    };
  }

  function parseJson(text) {
    try {
      return { ok: true, value: JSON.parse(text) };
    } catch (err) {
      return { ok: false, error: describeJsonError(text, err) };
    }
  }

  function sortKeysDeep(value) {
    if (Array.isArray(value)) return value.map(sortKeysDeep);
    if (!isPlainObject(value)) return value;
    var out = {};
    Object.keys(value).sort(function (a, b) {
      return a.localeCompare(b);
    }).forEach(function (key) {
      out[key] = sortKeysDeep(value[key]);
    });
    return out;
  }

  function jsonStats(value) {
    var keys = 0;
    var nodes = 0;
    var depth = 0;
    function walk(v, d) {
      nodes++;
      if (d > depth) depth = d;
      if (d > 500) return;
      if (Array.isArray(v)) {
        for (var i = 0; i < v.length; i++) walk(v[i], d + 1);
      } else if (v && typeof v === 'object') {
        var names = Object.keys(v);
        keys += names.length;
        for (var j = 0; j < names.length; j++) walk(v[names[j]], d + 1);
      }
    }
    walk(value, 0);
    return { keys: keys, nodes: nodes, depth: depth };
  }

  function highlightJson(src) {
    var re = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\btrue\b|\bfalse\b|\bnull\b|[{}\[\],:]/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(src))) {
      out += escapeHtml(src.slice(last, m.index));
      var tok = m[0];
      if (tok.charAt(0) === '"') {
        var isKey = /^\s*:/.test(src.slice(re.lastIndex));
        out += '<span class="tok-' + (isKey ? 'key' : 'str') + '">' + escapeHtml(tok) + '</span>';
      } else if (tok === 'true' || tok === 'false') {
        out += '<span class="tok-bool">' + tok + '</span>';
      } else if (tok === 'null') {
        out += '<span class="tok-null">' + tok + '</span>';
      } else if (/^[-\d]/.test(tok)) {
        out += '<span class="tok-num">' + tok + '</span>';
      } else {
        out += '<span class="tok-punct">' + escapeHtml(tok) + '</span>';
      }
      last = re.lastIndex;
    }
    out += escapeHtml(src.slice(last));
    return out;
  }

  function jsonErrorHtml(text, error) {
    var lines = text.split('\n');
    var lineNo = error.line || 1;
    var col = error.col || 1;
    var start = Math.max(0, lineNo - 3);
    var end = Math.min(lines.length, lineNo + 2);
    var html = '<div class="error-card">';
    html += '<div class="error-head"><span class="error-dot" aria-hidden="true"></span>Parse error</div>';
    html += '<p class="error-msg">' + escapeHtml(error.message) + '</p>';
    html += '<div class="error-context">';
    for (var i = start; i < end; i++) {
      var n = i + 1;
      var isErr = n === lineNo;
      html += '<div class="err-line' + (isErr ? ' is-error' : '') + '">' +
        '<span class="ln" aria-hidden="true">' + n + '</span>' +
        '<span class="lc">' + escapeHtml(lines[i] === undefined ? '' : lines[i]) + '</span></div>';
      if (isErr) {
        html += '<div class="err-line err-caret" aria-hidden="true">' +
          '<span class="ln"></span>' +
          '<span class="lc" style="--col:' + Math.max(1, col) + '">^</span></div>';
      }
    }
    html += '</div>';
    html += '<p class="error-loc">Line ' + lineNo + ', column ' + col + '</p>';
    html += '</div>';
    return html;
  }

  /* ------------------------------------------------------------------ *
   * Flattening JSON into rows and writing CSV
   * ------------------------------------------------------------------ */

  function cellValue(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') {
      try {
        return JSON.stringify(v);
      } catch (e) {
        return '';
      }
    }
    return String(v);
  }

  function flattenInto(value, key, out) {
    if (value === null || value === undefined) {
      out[key] = '';
      return;
    }
    if (Array.isArray(value)) {
      if (!value.length) {
        out[key] = '';
        return;
      }
      for (var i = 0; i < value.length; i++) {
        flattenInto(value[i], key + '.' + i, out);
      }
      return;
    }
    if (typeof value === 'object') {
      var names = Object.keys(value);
      if (!names.length) {
        out[key] = '';
        return;
      }
      for (var j = 0; j < names.length; j++) {
        flattenInto(value[names[j]], key + '.' + names[j], out);
      }
      return;
    }
    out[key] = cellValue(value);
  }

  function flattenObject(obj) {
    var out = {};
    var names = Object.keys(obj);
    for (var i = 0; i < names.length; i++) {
      flattenInto(obj[names[i]], names[i], out);
    }
    return out;
  }

  function flattenValue(value) {
    var rows = [];
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) {
        var item = value[i];
        if (isPlainObject(item)) rows.push(flattenObject(item));
        else if (Array.isArray(item)) rows.push(flattenObject({ value: item }));
        else rows.push({ value: cellValue(item) });
      }
    } else if (isPlainObject(value)) {
      rows.push(flattenObject(value));
    } else {
      rows.push({ value: cellValue(value) });
    }
    var headers = [];
    var seen = Object.create(null);
    for (var r = 0; r < rows.length; r++) {
      var keys = Object.keys(rows[r]);
      for (var k = 0; k < keys.length; k++) {
        if (!seen[keys[k]]) {
          seen[keys[k]] = true;
          headers.push(keys[k]);
        }
      }
    }
    return { rows: rows, headers: headers };
  }

  function rowsToCsv(rows, headers, delimiter) {
    delimiter = delimiter || ',';
    function escapeCell(value) {
      var s = value === null || value === undefined ? '' : String(value);
      if (s.indexOf('"') !== -1 || s.indexOf(delimiter) !== -1 || /[\r\n]/.test(s) || /^\s|\s$/.test(s)) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    }
    var lines = [];
    lines.push(headers.map(escapeCell).join(delimiter));
    for (var i = 0; i < rows.length; i++) {
      var line = [];
      for (var h = 0; h < headers.length; h++) {
        var key = headers[h];
        line.push(escapeCell(hasOwn.call(rows[i], key) ? rows[i][key] : ''));
      }
      lines.push(line.join(delimiter));
    }
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ *
   * CSV parsing and conversion back to JSON
   * ------------------------------------------------------------------ */

  function detectDelimiter(text) {
    var source = String(text).replace(/^\uFEFF/, '');
    var lines = source.split(/\r\n|\n|\r/);
    var first = '';
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].trim() !== '') {
        first = lines[i];
        break;
      }
    }
    var candidates = [',', ';', '\t', '|'];
    var best = ',';
    var bestCount = -1;
    for (var c = 0; c < candidates.length; c++) {
      var ch = candidates[c];
      var count = 0;
      var inQuotes = false;
      for (var j = 0; j < first.length; j++) {
        var cur = first.charAt(j);
        if (cur === '"') {
          if (inQuotes && first.charAt(j + 1) === '"') {
            j++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (cur === ch && !inQuotes) {
          count++;
        }
      }
      if (count > bestCount) {
        bestCount = count;
        best = ch;
      }
    }
    return best;
  }

  function delimiterName(ch) {
    if (ch === '\t') return 'tab';
    if (ch === ';') return 'semicolon';
    if (ch === '|') return 'pipe';
    return 'comma';
  }

  function parseCsv(text, delimiter) {
    var source = String(text).replace(/^\uFEFF/, '');
    delimiter = delimiter || ',';
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    var i = 0;
    var len = source.length;
    while (i < len) {
      var ch = source.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (source.charAt(i + 1) === '"') {
            field += '"';
            i += 2;
            continue;
          }
          inQuotes = false;
          i++;
          continue;
        }
        field += ch;
        i++;
        continue;
      }
      if (ch === '"' && field === '') {
        inQuotes = true;
        i++;
        continue;
      }
      if (ch === delimiter) {
        row.push(field);
        field = '';
        i++;
        continue;
      }
      if (ch === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        if (source.charAt(i + 1) === '\n') i += 2;
        else i++;
        continue;
      }
      if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
        i++;
        continue;
      }
      field += ch;
      i++;
    }
    if (field !== '' || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    var cleaned = [];
    for (var r = 0; r < rows.length; r++) {
      var cells = rows[r];
      var empty = true;
      for (var c = 0; c < cells.length; c++) {
        if (String(cells[c]).trim() !== '') {
          empty = false;
          break;
        }
      }
      if (!empty) cleaned.push(cells);
    }
    return cleaned;
  }

  function coerceValue(raw) {
    var s = String(raw).trim();
    if (s === '') return '';
    if (s === 'null') return null;
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)) {
      var n = Number(s);
      if (isFinite(n)) return n;
    }
    return raw;
  }

  function unflattenRow(flat) {
    var out = {};
    var keys = Object.keys(flat);
    for (var i = 0; i < keys.length; i++) {
      var parts = keys[i].split('.');
      var cur = out;
      for (var p = 0; p < parts.length; p++) {
        var part = parts[p];
        if (p === parts.length - 1) {
          cur[part] = flat[keys[i]];
          break;
        }
        var nextIsIndex = /^\d+$/.test(parts[p + 1]);
        if (cur[part] === null || cur[part] === undefined) {
          cur[part] = nextIsIndex ? [] : {};
        }
        cur = cur[part];
      }
    }
    return out;
  }

  function rowsToObjects(rows, options) {
    options = options || {};
    if (!rows.length) return { objects: [], headers: [] };
    var rawHeaders = rows[0];
    var headers = [];
    var used = Object.create(null);
    for (var i = 0; i < rawHeaders.length; i++) {
      var name = String(rawHeaders[i]).trim();
      if (name === '') name = 'column_' + (i + 1);
      if (used[name]) {
        used[name]++;
        name = name + '_' + used[name];
      } else {
        used[name] = 1;
      }
      headers.push(name);
    }
    var objects = [];
    for (var r = 1; r < rows.length; r++) {
      var cells = rows[r];
      var obj = {};
      var any = false;
      for (var c = 0; c < headers.length; c++) {
        var raw = c < cells.length ? cells[c] : '';
        var value = options.infer ? coerceValue(raw) : raw;
        obj[headers[c]] = value;
        if (String(raw).trim() !== '') any = true;
      }
      if (!any) continue;
      objects.push(options.unflatten ? unflattenRow(obj) : obj);
    }
    return { objects: objects, headers: headers };
  }

  /* ------------------------------------------------------------------ *
   * Line diff
   * ------------------------------------------------------------------ */

  function splitLines(text) {
    var normalized = String(text).replace(/\r\n?/g, '\n');
    var lines = normalized.split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  function myersCore(a, b) {
    var n = a.length;
    var m = b.length;
    if (!n) return b.map(function (t) { return { type: 'add', text: t }; });
    if (!m) return a.map(function (t) { return { type: 'del', text: t }; });

    var max = n + m;
    var v = new Map();
    v.set(1, 0);
    var trace = [];
    var foundD = -1;
    for (var d = 0; d <= max; d++) {
      trace.push(new Map(v));
      for (var k = -d; k <= d; k += 2) {
        var x;
        var down = v.has(k + 1) ? v.get(k + 1) : -Infinity;
        var right = v.has(k - 1) ? v.get(k - 1) : -Infinity;
        if (k === -d || (k !== d && right < down)) x = down === -Infinity ? 0 : down;
        else x = (right === -Infinity ? 0 : right) + 1;
        var y = x - k;
        while (x < n && y < m && a[x] === b[y]) {
          x++;
          y++;
        }
        v.set(k, x);
        if (x >= n && y >= m) {
          foundD = d;
          break;
        }
      }
      if (foundD !== -1) break;
    }

    var ops = [];
    var cx = n;
    var cy = m;
    for (var step = foundD; step > 0; step--) {
      var prev = trace[step];
      var ck = cx - cy;
      var downVal = prev.has(ck + 1) ? prev.get(ck + 1) : -Infinity;
      var rightVal = prev.has(ck - 1) ? prev.get(ck - 1) : -Infinity;
      var prevK;
      if (ck === -step || (ck !== step && rightVal < downVal)) prevK = ck + 1;
      else prevK = ck - 1;
      var prevX = prev.has(prevK) ? prev.get(prevK) : 0;
      var prevY = prevX - prevK;
      while (cx > prevX && cy > prevY) {
        ops.push({ type: 'same', text: a[cx - 1] });
        cx--;
        cy--;
      }
      if (cx === prevX) {
        ops.push({ type: 'add', text: b[cy - 1] });
        cy--;
      } else {
        ops.push({ type: 'del', text: a[cx - 1] });
        cx--;
      }
    }
    while (cx > 0 && cy > 0) {
      ops.push({ type: 'same', text: a[cx - 1] });
      cx--;
      cy--;
    }
    while (cx > 0) {
      ops.push({ type: 'del', text: a[cx - 1] });
      cx--;
    }
    while (cy > 0) {
      ops.push({ type: 'add', text: b[cy - 1] });
      cy--;
    }
    ops.reverse();
    return ops;
  }

  function diffLines(aText, bText) {
    var a = splitLines(aText);
    var b = splitLines(bText);
    var start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    var endA = a.length;
    var endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
      endA--;
      endB--;
    }
    var ops = [];
    for (var i = 0; i < start; i++) ops.push({ type: 'same', text: a[i] });
    var midA = a.slice(start, endA);
    var midB = b.slice(start, endB);
    if (midA.length + midB.length > 6000 || midA.length * midB.length > 4000000) {
      for (var x = 0; x < midA.length; x++) ops.push({ type: 'del', text: midA[x] });
      for (var y = 0; y < midB.length; y++) ops.push({ type: 'add', text: midB[y] });
    } else {
      ops = ops.concat(myersCore(midA, midB));
    }
    for (var t = endA; t < a.length; t++) ops.push({ type: 'same', text: a[t] });
    return ops;
  }

  function buildSideBySide(ops) {
    var rows = [];
    var aNo = 1;
    var bNo = 1;
    var i = 0;
    while (i < ops.length) {
      if (ops[i].type === 'same') {
        rows.push({
          left: { n: aNo++, text: ops[i].text },
          right: { n: bNo++, text: ops[i].text },
          type: 'same'
        });
        i++;
        continue;
      }
      var dels = [];
      var adds = [];
      while (i < ops.length && ops[i].type !== 'same') {
        if (ops[i].type === 'del') dels.push(ops[i].text);
        else adds.push(ops[i].text);
        i++;
      }
      var len = Math.max(dels.length, adds.length);
      for (var j = 0; j < len; j++) {
        var left = j < dels.length ? { n: aNo++, text: dels[j] } : null;
        var right = j < adds.length ? { n: bNo++, text: adds[j] } : null;
        rows.push({
          left: left,
          right: right,
          type: left && right ? 'change' : left ? 'del' : 'add'
        });
      }
    }
    return rows;
  }

  function diffStats(ops) {
    var added = 0;
    var removed = 0;
    var unchanged = 0;
    for (var i = 0; i < ops.length; i++) {
      if (ops[i].type === 'add') added++;
      else if (ops[i].type === 'del') removed++;
      else unchanged++;
    }
    return { added: added, removed: removed, unchanged: unchanged };
  }

  function unifiedDiff(ops) {
    var out = [];
    for (var i = 0; i < ops.length; i++) {
      var prefix = ops[i].type === 'add' ? '+' : ops[i].type === 'del' ? '-' : ' ';
      out.push(prefix + ops[i].text);
    }
    return out.join('\n');
  }

  var api = {
    isPlainObject: isPlainObject,
    escapeHtml: escapeHtml,
    byteLength: byteLength,
    formatBytes: formatBytes,
    lineColFromOffset: lineColFromOffset,
    offsetFromLineCol: offsetFromLineCol,
    parseJson: parseJson,
    describeJsonError: describeJsonError,
    sortKeysDeep: sortKeysDeep,
    jsonStats: jsonStats,
    highlightJson: highlightJson,
    jsonErrorHtml: jsonErrorHtml,
    flattenValue: flattenValue,
    rowsToCsv: rowsToCsv,
    detectDelimiter: detectDelimiter,
    delimiterName: delimiterName,
    parseCsv: parseCsv,
    coerceValue: coerceValue,
    unflattenRow: unflattenRow,
    rowsToObjects: rowsToObjects,
    splitLines: splitLines,
    diffLines: diffLines,
    buildSideBySide: buildSideBySide,
    diffStats: diffStats,
    unifiedDiff: unifiedDiff
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.Toolbox = api;
})(typeof window !== 'undefined' ? window : globalThis);
