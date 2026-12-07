(function (root) {
  'use strict';

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }

  function safeUrl(value, image) {
    const url = String(value || '').trim().replace(/^<|>$/g, '');
    if (!url || /[\u0000-\u001f]/.test(url) || /^\/\//.test(url)) return null;
    if (/^https?:\/\//i.test(url)) {
      try {
        const parsed = new URL(url);
        return ['http:', 'https:'].includes(parsed.protocol) ? url : null;
      } catch (_) { return null; }
    }
    if (!image && /^mailto:/i.test(url)) return url;
    if (!image && /^(\/(?!\/)|\.\/|\.\.\/|#)/.test(url)) return url;
    return null;
  }

  function renderInline(source, depth) {
    if (depth > 8) return escapeHtml(source);
    let rest = String(source);
    let html = '';

    while (rest.length) {
      // Preserve TeX delimiters before Markdown emphasis and escape processing.
      if (rest.startsWith('\\(')) {
        const close = rest.indexOf('\\)', 2);
        if (close > 2) {
          const formula = rest.slice(2, close);
          html += '<span class="markdown-inline-math">' + escapeHtml('\\(' + formula + '\\)') + '</span>';
          rest = rest.slice(close + 3);
          continue;
        }
      }

      if (rest[0] === '$' && rest[1] !== '$') {
        const close = rest.indexOf('$', 1);
        const formula = close > 1 ? rest.slice(1, close) : '';
        if (formula && !formula.includes('\n') && /[A-Za-z\\^_=+*/{}()[\]]/.test(formula)) {
          html += '<span class="markdown-inline-math">' + escapeHtml('\\(' + formula + '\\)') + '</span>';
          rest = rest.slice(close + 1);
          continue;
        }
      }

      if (rest[0] === '\\' && rest.length > 1 && /[\\*_{}\[\]()#+\-.!>|~]/.test(rest[1])) {
        html += escapeHtml(rest[1]);
        rest = rest.slice(2);
        continue;
      }

      if (rest.charCodeAt(0) === 96) {
        let count = 1;
        while (rest.charCodeAt(count) === 96) count += 1;
        const marker = String.fromCharCode(96).repeat(count);
        const closeAt = rest.indexOf(marker, count);
        if (closeAt > count) {
          const code = rest.slice(count, closeAt).replace(/\r?\n/g, ' ').replace(/^ | $/g, '');
          html += '<code class="markdown-inline-code">' + escapeHtml(code) + '</code>';
          rest = rest.slice(closeAt + count);
          continue;
        }
      }

      let match = rest.match(/^!\[([^\]]*)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], true);
        if (url) {
          html += '<img class="markdown-image" src="' + escapeHtml(url) + '" alt="' + escapeHtml(match[1]) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">';
        } else {
          html += escapeHtml(match[1]);
        }
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^\[([^\]]+)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], false);
        const label = renderInline(match[1], depth + 1);
        html += url
          ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer"' + (match[3] ? ' title="' + escapeHtml(match[3]) + '"' : '') + '>' + label + '</a>'
          : '<span class="markdown-invalid-link">' + label + '</span>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^<((?:https?:\/\/|mailto:)[^ >]+)>/i);
      if (match) {
        const url = safeUrl(match[1], false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(match[1]) + '</a>' : escapeHtml(match[0]);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^https?:\/\/[^\s<]+/i);
      if (match) {
        let rawUrl = match[0];
        let trailing = '';
        while (/[.,!?;:)\]]$/.test(rawUrl)) {
          trailing = rawUrl.slice(-1) + trailing;
          rawUrl = rawUrl.slice(0, -1);
        }
        const url = safeUrl(rawUrl, false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(rawUrl) + '</a>' : escapeHtml(rawUrl);
        html += escapeHtml(trailing);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<strong>' + renderInline(match[2], depth + 1) + '</strong>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/);
      if (match) {
        html += '<del>' + renderInline(match[1], depth + 1) + '</del>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<em>' + renderInline(match[2], depth + 1) + '</em>';
        rest = rest.slice(match[0].length);
        continue;
      }

      const point = Array.from(rest)[0];
      html += escapeHtml(point);
      rest = rest.slice(point.length);
    }
    return html;
  }

  function listMatch(line) {
    return line.match(/^ {0,3}([-+*]|\d+[.)])\s+(.*)$/);
  }

  function isHorizontalRule(line) {
    return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line);
  }

  function splitTableRow(line) {
    let value = line.trim();
    if (value.startsWith('|')) value = value.slice(1);
    if (value.endsWith('|') && !value.endsWith('\\|')) value = value.slice(0, -1);
    const cells = [];
    let current = '';
    let escaped = false;
    for (let i = 0; i < value.length; i += 1) {
      const char = value[i];
      if (char === '|' && !escaped) {
        cells.push(current.trim());
        current = '';
      } else {
        current += char;
      }
      if (char === '\\' && !escaped) escaped = true;
      else escaped = false;
    }
    cells.push(current.trim());
    return cells;
  }

  function isTableSeparator(line) {
    const cells = splitTableRow(line);
    return cells.length > 1 && cells.every(function (cell) {
      return /^:?-{3,}:?$/.test(cell.trim());
    });
  }

  function isBlockStart(lines, index) {
    const line = lines[index] || '';
    return /^ {0,3}#{1,6}\s+/.test(line)
      || new RegExp('^ {0,3}(?:' + String.fromCharCode(96) + '{3,}|~{3,})').test(line)
      || isHorizontalRule(line)
      || /^ {0,3}(?:\$\$|\\\[)/.test(line)
      || /^ {0,3}>/.test(line)
      || !!listMatch(line)
      || (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1]));
  }

  function renderList(lines, start) {
    const first = listMatch(lines[start]);
    const ordered = /^\d/.test(first[1]);
    const tag = ordered ? 'ol' : 'ul';
    const items = [];
    let index = start;
    while (index < lines.length) {
      const current = listMatch(lines[index]);
      if (!current || /^\d/.test(current[1]) !== ordered) break;
      let item = current[2];
      index += 1;
      while (index < lines.length && lines[index].trim()) {
        if (listMatch(lines[index])) break;
        if (/^ {2,}\S/.test(lines[index])) {
          item += ' ' + lines[index].trim();
          index += 1;
          continue;
        }
        break;
      }
      const task = item.match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        const checked = task[1].toLowerCase() === 'x';
        items.push('<li class="task-list-item"><input type="checkbox" disabled' + (checked ? ' checked' : '') + '><span>' + renderInline(task[2], 0) + '</span></li>');
      } else {
        items.push('<li>' + renderInline(item, 0) + '</li>');
      }
    }
    const startNumber = ordered ? Number(first[1].match(/^\d+/)[0]) : 1;
    const startAttr = ordered && startNumber !== 1 ? ' start="' + startNumber + '"' : '';
    return { html: '<' + tag + startAttr + '>' + items.join('') + '</' + tag + '>', next: index };
  }

  function renderTable(lines, start) {
    const headers = splitTableRow(lines[start]);
    const alignments = splitTableRow(lines[start + 1]).map(function (cell) {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      return left && right ? 'center' : (right ? 'right' : (left ? 'left' : ''));
    });
    const makeCell = function (tag, value, alignment) {
      return '<' + tag + (alignment ? ' style="text-align:' + alignment + '"' : '') + '>' + renderInline(value, 0) + '</' + tag + '>';
    };
    let html = '<div class="markdown-table-wrap"><table class="markdown-table"><thead><tr>';
    headers.forEach(function (value, i) { html += makeCell('th', value, alignments[i] || ''); });
    html += '</tr></thead><tbody>';
    let index = start + 2;
    while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
      const cells = splitTableRow(lines[index]);
      html += '<tr>';
      headers.forEach(function (_, i) { html += makeCell('td', cells[i] || '', alignments[i] || ''); });
      html += '</tr>';
      index += 1;
    }
    html += '</tbody></table></div>';
    return { html: html, next: index };
  }

  function renderBlocks(source) {
    const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
    const output = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index += 1; continue; }

      const fence = line.match(new RegExp('^ {0,3}(' + String.fromCharCode(96) + '{3,}|~{3,})(.*)$'));
      if (fence) {
        const marker = fence[1];
        const markerChar = marker[0];
        const markerLength = marker.length;
        const info = fence[2].trim();
        const language = info.split(/\s+/)[0] || 'text';
        const safeLanguage = /^[a-zA-Z0-9_+-]{1,32}$/.test(language) ? language : 'text';
        const filenameMatch = info.match(/(?:^|\s)filename=(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
        const extensionByLanguage = {javascript:'js',js:'js',typescript:'ts',ts:'ts',tsx:'tsx',jsx:'jsx',python:'py',py:'py',json:'json',html:'html',css:'css',markdown:'md',md:'md',yaml:'yaml',yml:'yml',toml:'toml',sql:'sql',bash:'sh',sh:'sh',shell:'sh',powershell:'ps1',ps1:'ps1',java:'java',c:'c',cpp:'cpp',csharp:'cs',go:'go',rust:'rs',ruby:'rb',php:'php',xml:'xml',svg:'svg',text:'txt',txt:'txt'};
        const filenameRaw=filenameMatch?(filenameMatch[1]||filenameMatch[2]||filenameMatch[3]):('generated-file.'+(safeLanguage==='base64'?'bin':(extensionByLanguage[safeLanguage]||'txt')));
        const filename=String(filenameRaw).replace(/\\/g,'/').split('/').pop().replace(/[\u0000-\u001f]/g,'').slice(0,120)||'generated-file.txt';
        const fenceChar = markerChar === '~' ? '~' : String.fromCharCode(96);
        const closePattern = new RegExp('^ {0,3}' + fenceChar + '{' + markerLength + ',}\\s*$');
        index += 1;
        const codeLines = [];
        while (index < lines.length && !closePattern.test(lines[index])) {
          codeLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        const code = codeLines.join('\n');
        output.push('<div class="markdown-code-block"><div class="markdown-code-header"><span>' + escapeHtml(safeLanguage) + '</span><div class="code-actions"><button type="button" class="code-download" data-filename="' + escapeHtml(filename) + '" aria-label="ファイルとして保存">保存</button><button type="button" class="code-copy" aria-label="コードをコピー">コピー</button></div></div><pre><code class="language-' + escapeHtml(safeLanguage) + '">' + escapeHtml(code) + '</code></pre></div>');
        continue;
      }

      const mathStart = line.match(/^ {0,3}(\$\$|\\\[)(.*)$/);
      if (mathStart) {
        const close = mathStart[1] === '$$' ? '$$' : '\\]';
        const body = [];
        const firstPart = mathStart[2] || '';
        const firstClose = firstPart.indexOf(close);
        let closed = false;
        if (firstClose >= 0) {
          if (firstPart.slice(0, firstClose).trim()) body.push(firstPart.slice(0, firstClose));
          closed = true;
          index += 1;
        } else {
          if (firstPart.trim()) body.push(firstPart);
          index += 1;
          while (index < lines.length) {
            const closeAt = lines[index].indexOf(close);
            if (closeAt >= 0) {
              if (lines[index].slice(0, closeAt).trim()) body.push(lines[index].slice(0, closeAt));
              index += 1;
              closed = true;
              break;
            }
            body.push(lines[index]);
            index += 1;
          }
        }
        if (closed) {
          output.push('<div class="markdown-math-block">\\[' + escapeHtml(body.join('\n').trim()) + '\\]</div>');
        } else {
          output.push('<p>' + [line].concat(body).map(escapeHtml).join('<br>') + '</p>');
        }
        continue;
      }

      const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        output.push('<h' + level + '>' + renderInline(heading[2], 0) + '</h' + level + '>');
        index += 1;
        continue;
      }

      if (isHorizontalRule(line)) {
        output.push('<hr class="markdown-rule">');
        index += 1;
        continue;
      }

      if (/^ {0,3}>/.test(line)) {
        const quoteLines = [];
        while (index < lines.length && /^ {0,3}>/.test(lines[index])) {
          quoteLines.push(lines[index].replace(/^ {0,3}> ?/, ''));
          index += 1;
        }
        output.push('<blockquote>' + renderBlocks(quoteLines.join('\n')) + '</blockquote>');
        continue;
      }

      if (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
        const table = renderTable(lines, index);
        output.push(table.html);
        index = table.next;
        continue;
      }

      if (listMatch(line)) {
        const list = renderList(lines, index);
        output.push(list.html);
        index = list.next;
        continue;
      }

      const paragraphLines = [];
      while (index < lines.length && lines[index].trim() && !(paragraphLines.length && isBlockStart(lines, index))) {
        paragraphLines.push(lines[index]);
        index += 1;
      }
      if (paragraphLines.length) {
        let paragraph = '';
        paragraphLines.forEach(function (part, partIndex) {
          const hardBreak = /(?: {2,}|\\)$/.test(part);
          const cleaned = part.replace(/(?: {2,}|\\)$/, '');
          if (partIndex) paragraph += /(?: {2,}|\\)$/.test(paragraphLines[partIndex - 1]) ? '<br>' : ' ';
          paragraph += renderInline(cleaned, 0);
        });
        output.push('<p>' + paragraph + '</p>');
      } else {
        output.push('<p>' + renderInline(line, 0) + '</p>');
        index += 1;
      }
    }
    return output.join('');
  }

  function renderMarkdown(value) {
    return renderBlocks(value == null ? '' : String(value));
  }

  root.NimMarkdown = Object.freeze({ renderMarkdown: renderMarkdown });
})(globalThis);
 && rest[1] !== '
        html += escapeHtml(rest[1]);
        rest = rest.slice(2);
        continue;
      }

      if (rest.charCodeAt(0) === 96) {
        let count = 1;
        while (rest.charCodeAt(count) === 96) count += 1;
        const marker = String.fromCharCode(96).repeat(count);
        const closeAt = rest.indexOf(marker, count);
        if (closeAt > count) {
          const code = rest.slice(count, closeAt).replace(/\r?\n/g, ' ').replace(/^ | $/g, '');
          html += '<code class="markdown-inline-code">' + escapeHtml(code) + '</code>';
          rest = rest.slice(closeAt + count);
          continue;
        }
      }

      let match = rest.match(/^!\[([^\]]*)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], true);
        if (url) {
          html += '<img class="markdown-image" src="' + escapeHtml(url) + '" alt="' + escapeHtml(match[1]) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">';
        } else {
          html += escapeHtml(match[1]);
        }
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^\[([^\]]+)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], false);
        const label = renderInline(match[1], depth + 1);
        html += url
          ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer"' + (match[3] ? ' title="' + escapeHtml(match[3]) + '"' : '') + '>' + label + '</a>'
          : '<span class="markdown-invalid-link">' + label + '</span>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^<((?:https?:\/\/|mailto:)[^ >]+)>/i);
      if (match) {
        const url = safeUrl(match[1], false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(match[1]) + '</a>' : escapeHtml(match[0]);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^https?:\/\/[^\s<]+/i);
      if (match) {
        let rawUrl = match[0];
        let trailing = '';
        while (/[.,!?;:)\]]$/.test(rawUrl)) {
          trailing = rawUrl.slice(-1) + trailing;
          rawUrl = rawUrl.slice(0, -1);
        }
        const url = safeUrl(rawUrl, false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(rawUrl) + '</a>' : escapeHtml(rawUrl);
        html += escapeHtml(trailing);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<strong>' + renderInline(match[2], depth + 1) + '</strong>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/);
      if (match) {
        html += '<del>' + renderInline(match[1], depth + 1) + '</del>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<em>' + renderInline(match[2], depth + 1) + '</em>';
        rest = rest.slice(match[0].length);
        continue;
      }

      const point = Array.from(rest)[0];
      html += escapeHtml(point);
      rest = rest.slice(point.length);
    }
    return html;
  }

  function listMatch(line) {
    return line.match(/^ {0,3}([-+*]|\d+[.)])\s+(.*)$/);
  }

  function isHorizontalRule(line) {
    return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line);
  }

  function splitTableRow(line) {
    let value = line.trim();
    if (value.startsWith('|')) value = value.slice(1);
    if (value.endsWith('|') && !value.endsWith('\\|')) value = value.slice(0, -1);
    const cells = [];
    let current = '';
    let escaped = false;
    for (let i = 0; i < value.length; i += 1) {
      const char = value[i];
      if (char === '|' && !escaped) {
        cells.push(current.trim());
        current = '';
      } else {
        current += char;
      }
      if (char === '\\' && !escaped) escaped = true;
      else escaped = false;
    }
    cells.push(current.trim());
    return cells;
  }

  function isTableSeparator(line) {
    const cells = splitTableRow(line);
    return cells.length > 1 && cells.every(function (cell) {
      return /^:?-{3,}:?$/.test(cell.trim());
    });
  }

  function isBlockStart(lines, index) {
    const line = lines[index] || '';
    return /^ {0,3}#{1,6}\s+/.test(line)
      || new RegExp('^ {0,3}(?:' + String.fromCharCode(96) + '{3,}|~{3,})').test(line)
      || isHorizontalRule(line)
      || /^ {0,3}(?:\$\$|\\\[)/.test(line)
      || /^ {0,3}>/.test(line)
      || !!listMatch(line)
      || (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1]));
  }

  function renderList(lines, start) {
    const first = listMatch(lines[start]);
    const ordered = /^\d/.test(first[1]);
    const tag = ordered ? 'ol' : 'ul';
    const items = [];
    let index = start;
    while (index < lines.length) {
      const current = listMatch(lines[index]);
      if (!current || /^\d/.test(current[1]) !== ordered) break;
      let item = current[2];
      index += 1;
      while (index < lines.length && lines[index].trim()) {
        if (listMatch(lines[index])) break;
        if (/^ {2,}\S/.test(lines[index])) {
          item += ' ' + lines[index].trim();
          index += 1;
          continue;
        }
        break;
      }
      const task = item.match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        const checked = task[1].toLowerCase() === 'x';
        items.push('<li class="task-list-item"><input type="checkbox" disabled' + (checked ? ' checked' : '') + '><span>' + renderInline(task[2], 0) + '</span></li>');
      } else {
        items.push('<li>' + renderInline(item, 0) + '</li>');
      }
    }
    const startNumber = ordered ? Number(first[1].match(/^\d+/)[0]) : 1;
    const startAttr = ordered && startNumber !== 1 ? ' start="' + startNumber + '"' : '';
    return { html: '<' + tag + startAttr + '>' + items.join('') + '</' + tag + '>', next: index };
  }

  function renderTable(lines, start) {
    const headers = splitTableRow(lines[start]);
    const alignments = splitTableRow(lines[start + 1]).map(function (cell) {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      return left && right ? 'center' : (right ? 'right' : (left ? 'left' : ''));
    });
    const makeCell = function (tag, value, alignment) {
      return '<' + tag + (alignment ? ' style="text-align:' + alignment + '"' : '') + '>' + renderInline(value, 0) + '</' + tag + '>';
    };
    let html = '<div class="markdown-table-wrap"><table class="markdown-table"><thead><tr>';
    headers.forEach(function (value, i) { html += makeCell('th', value, alignments[i] || ''); });
    html += '</tr></thead><tbody>';
    let index = start + 2;
    while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
      const cells = splitTableRow(lines[index]);
      html += '<tr>';
      headers.forEach(function (_, i) { html += makeCell('td', cells[i] || '', alignments[i] || ''); });
      html += '</tr>';
      index += 1;
    }
    html += '</tbody></table></div>';
    return { html: html, next: index };
  }

  function renderBlocks(source) {
    const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
    const output = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index += 1; continue; }

      const fence = line.match(new RegExp('^ {0,3}(' + String.fromCharCode(96) + '{3,}|~{3,})(.*)$'));
      if (fence) {
        const marker = fence[1];
        const markerChar = marker[0];
        const markerLength = marker.length;
        const info = fence[2].trim();
        const language = info.split(/\s+/)[0] || 'text';
        const safeLanguage = /^[a-zA-Z0-9_+-]{1,32}$/.test(language) ? language : 'text';
        const filenameMatch = info.match(/(?:^|\s)filename=(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
        const extensionByLanguage = {javascript:'js',js:'js',typescript:'ts',ts:'ts',tsx:'tsx',jsx:'jsx',python:'py',py:'py',json:'json',html:'html',css:'css',markdown:'md',md:'md',yaml:'yaml',yml:'yml',toml:'toml',sql:'sql',bash:'sh',sh:'sh',shell:'sh',powershell:'ps1',ps1:'ps1',java:'java',c:'c',cpp:'cpp',csharp:'cs',go:'go',rust:'rs',ruby:'rb',php:'php',xml:'xml',svg:'svg',text:'txt',txt:'txt'};
        const filenameRaw=filenameMatch?(filenameMatch[1]||filenameMatch[2]||filenameMatch[3]):('generated-file.'+(safeLanguage==='base64'?'bin':(extensionByLanguage[safeLanguage]||'txt')));
        const filename=String(filenameRaw).replace(/\\/g,'/').split('/').pop().replace(/[\u0000-\u001f]/g,'').slice(0,120)||'generated-file.txt';
        const fenceChar = markerChar === '~' ? '~' : String.fromCharCode(96);
        const closePattern = new RegExp('^ {0,3}' + fenceChar + '{' + markerLength + ',}\\s*$');
        index += 1;
        const codeLines = [];
        while (index < lines.length && !closePattern.test(lines[index])) {
          codeLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        const code = codeLines.join('\n');
        output.push('<div class="markdown-code-block"><div class="markdown-code-header"><span>' + escapeHtml(safeLanguage) + '</span><div class="code-actions"><button type="button" class="code-download" data-filename="' + escapeHtml(filename) + '" aria-label="ファイルとして保存">保存</button><button type="button" class="code-copy" aria-label="コードをコピー">コピー</button></div></div><pre><code class="language-' + escapeHtml(safeLanguage) + '">' + escapeHtml(code) + '</code></pre></div>');
        continue;
      }

      const mathStart = line.match(/^ {0,3}(\$\$|\\\[)(.*)$/);
      if (mathStart) {
        const close = mathStart[1] === '$$' ? '$$' : '\\]';
        const body = [];
        const firstPart = mathStart[2] || '';
        const firstClose = firstPart.indexOf(close);
        let closed = false;
        if (firstClose >= 0) {
          if (firstPart.slice(0, firstClose).trim()) body.push(firstPart.slice(0, firstClose));
          closed = true;
          index += 1;
        } else {
          if (firstPart.trim()) body.push(firstPart);
          index += 1;
          while (index < lines.length) {
            const closeAt = lines[index].indexOf(close);
            if (closeAt >= 0) {
              if (lines[index].slice(0, closeAt).trim()) body.push(lines[index].slice(0, closeAt));
              index += 1;
              closed = true;
              break;
            }
            body.push(lines[index]);
            index += 1;
          }
        }
        if (closed) {
          output.push('<div class="markdown-math-block">\\[' + escapeHtml(body.join('\n').trim()) + '\\]</div>');
        } else {
          output.push('<p>' + [line].concat(body).map(escapeHtml).join('<br>') + '</p>');
        }
        continue;
      }

      const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        output.push('<h' + level + '>' + renderInline(heading[2], 0) + '</h' + level + '>');
        index += 1;
        continue;
      }

      if (isHorizontalRule(line)) {
        output.push('<hr class="markdown-rule">');
        index += 1;
        continue;
      }

      if (/^ {0,3}>/.test(line)) {
        const quoteLines = [];
        while (index < lines.length && /^ {0,3}>/.test(lines[index])) {
          quoteLines.push(lines[index].replace(/^ {0,3}> ?/, ''));
          index += 1;
        }
        output.push('<blockquote>' + renderBlocks(quoteLines.join('\n')) + '</blockquote>');
        continue;
      }

      if (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
        const table = renderTable(lines, index);
        output.push(table.html);
        index = table.next;
        continue;
      }

      if (listMatch(line)) {
        const list = renderList(lines, index);
        output.push(list.html);
        index = list.next;
        continue;
      }

      const paragraphLines = [];
      while (index < lines.length && lines[index].trim() && !(paragraphLines.length && isBlockStart(lines, index))) {
        paragraphLines.push(lines[index]);
        index += 1;
      }
      if (paragraphLines.length) {
        let paragraph = '';
        paragraphLines.forEach(function (part, partIndex) {
          const hardBreak = /(?: {2,}|\\)$/.test(part);
          const cleaned = part.replace(/(?: {2,}|\\)$/, '');
          if (partIndex) paragraph += /(?: {2,}|\\)$/.test(paragraphLines[partIndex - 1]) ? '<br>' : ' ';
          paragraph += renderInline(cleaned, 0);
        });
        output.push('<p>' + paragraph + '</p>');
      } else {
        output.push('<p>' + renderInline(line, 0) + '</p>');
        index += 1;
      }
    }
    return output.join('');
  }

  function renderMarkdown(value) {
    return renderBlocks(value == null ? '' : String(value));
  }

  root.NimMarkdown = Object.freeze({ renderMarkdown: renderMarkdown });
})(globalThis);
) {
        const close = rest.indexOf('
        html += escapeHtml(rest[1]);
        rest = rest.slice(2);
        continue;
      }

      if (rest.charCodeAt(0) === 96) {
        let count = 1;
        while (rest.charCodeAt(count) === 96) count += 1;
        const marker = String.fromCharCode(96).repeat(count);
        const closeAt = rest.indexOf(marker, count);
        if (closeAt > count) {
          const code = rest.slice(count, closeAt).replace(/\r?\n/g, ' ').replace(/^ | $/g, '');
          html += '<code class="markdown-inline-code">' + escapeHtml(code) + '</code>';
          rest = rest.slice(closeAt + count);
          continue;
        }
      }

      let match = rest.match(/^!\[([^\]]*)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], true);
        if (url) {
          html += '<img class="markdown-image" src="' + escapeHtml(url) + '" alt="' + escapeHtml(match[1]) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">';
        } else {
          html += escapeHtml(match[1]);
        }
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^\[([^\]]+)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], false);
        const label = renderInline(match[1], depth + 1);
        html += url
          ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer"' + (match[3] ? ' title="' + escapeHtml(match[3]) + '"' : '') + '>' + label + '</a>'
          : '<span class="markdown-invalid-link">' + label + '</span>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^<((?:https?:\/\/|mailto:)[^ >]+)>/i);
      if (match) {
        const url = safeUrl(match[1], false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(match[1]) + '</a>' : escapeHtml(match[0]);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^https?:\/\/[^\s<]+/i);
      if (match) {
        let rawUrl = match[0];
        let trailing = '';
        while (/[.,!?;:)\]]$/.test(rawUrl)) {
          trailing = rawUrl.slice(-1) + trailing;
          rawUrl = rawUrl.slice(0, -1);
        }
        const url = safeUrl(rawUrl, false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(rawUrl) + '</a>' : escapeHtml(rawUrl);
        html += escapeHtml(trailing);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<strong>' + renderInline(match[2], depth + 1) + '</strong>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/);
      if (match) {
        html += '<del>' + renderInline(match[1], depth + 1) + '</del>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<em>' + renderInline(match[2], depth + 1) + '</em>';
        rest = rest.slice(match[0].length);
        continue;
      }

      const point = Array.from(rest)[0];
      html += escapeHtml(point);
      rest = rest.slice(point.length);
    }
    return html;
  }

  function listMatch(line) {
    return line.match(/^ {0,3}([-+*]|\d+[.)])\s+(.*)$/);
  }

  function isHorizontalRule(line) {
    return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line);
  }

  function splitTableRow(line) {
    let value = line.trim();
    if (value.startsWith('|')) value = value.slice(1);
    if (value.endsWith('|') && !value.endsWith('\\|')) value = value.slice(0, -1);
    const cells = [];
    let current = '';
    let escaped = false;
    for (let i = 0; i < value.length; i += 1) {
      const char = value[i];
      if (char === '|' && !escaped) {
        cells.push(current.trim());
        current = '';
      } else {
        current += char;
      }
      if (char === '\\' && !escaped) escaped = true;
      else escaped = false;
    }
    cells.push(current.trim());
    return cells;
  }

  function isTableSeparator(line) {
    const cells = splitTableRow(line);
    return cells.length > 1 && cells.every(function (cell) {
      return /^:?-{3,}:?$/.test(cell.trim());
    });
  }

  function isBlockStart(lines, index) {
    const line = lines[index] || '';
    return /^ {0,3}#{1,6}\s+/.test(line)
      || new RegExp('^ {0,3}(?:' + String.fromCharCode(96) + '{3,}|~{3,})').test(line)
      || isHorizontalRule(line)
      || /^ {0,3}(?:\$\$|\\\[)/.test(line)
      || /^ {0,3}>/.test(line)
      || !!listMatch(line)
      || (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1]));
  }

  function renderList(lines, start) {
    const first = listMatch(lines[start]);
    const ordered = /^\d/.test(first[1]);
    const tag = ordered ? 'ol' : 'ul';
    const items = [];
    let index = start;
    while (index < lines.length) {
      const current = listMatch(lines[index]);
      if (!current || /^\d/.test(current[1]) !== ordered) break;
      let item = current[2];
      index += 1;
      while (index < lines.length && lines[index].trim()) {
        if (listMatch(lines[index])) break;
        if (/^ {2,}\S/.test(lines[index])) {
          item += ' ' + lines[index].trim();
          index += 1;
          continue;
        }
        break;
      }
      const task = item.match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        const checked = task[1].toLowerCase() === 'x';
        items.push('<li class="task-list-item"><input type="checkbox" disabled' + (checked ? ' checked' : '') + '><span>' + renderInline(task[2], 0) + '</span></li>');
      } else {
        items.push('<li>' + renderInline(item, 0) + '</li>');
      }
    }
    const startNumber = ordered ? Number(first[1].match(/^\d+/)[0]) : 1;
    const startAttr = ordered && startNumber !== 1 ? ' start="' + startNumber + '"' : '';
    return { html: '<' + tag + startAttr + '>' + items.join('') + '</' + tag + '>', next: index };
  }

  function renderTable(lines, start) {
    const headers = splitTableRow(lines[start]);
    const alignments = splitTableRow(lines[start + 1]).map(function (cell) {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      return left && right ? 'center' : (right ? 'right' : (left ? 'left' : ''));
    });
    const makeCell = function (tag, value, alignment) {
      return '<' + tag + (alignment ? ' style="text-align:' + alignment + '"' : '') + '>' + renderInline(value, 0) + '</' + tag + '>';
    };
    let html = '<div class="markdown-table-wrap"><table class="markdown-table"><thead><tr>';
    headers.forEach(function (value, i) { html += makeCell('th', value, alignments[i] || ''); });
    html += '</tr></thead><tbody>';
    let index = start + 2;
    while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
      const cells = splitTableRow(lines[index]);
      html += '<tr>';
      headers.forEach(function (_, i) { html += makeCell('td', cells[i] || '', alignments[i] || ''); });
      html += '</tr>';
      index += 1;
    }
    html += '</tbody></table></div>';
    return { html: html, next: index };
  }

  function renderBlocks(source) {
    const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
    const output = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index += 1; continue; }

      const fence = line.match(new RegExp('^ {0,3}(' + String.fromCharCode(96) + '{3,}|~{3,})(.*)$'));
      if (fence) {
        const marker = fence[1];
        const markerChar = marker[0];
        const markerLength = marker.length;
        const info = fence[2].trim();
        const language = info.split(/\s+/)[0] || 'text';
        const safeLanguage = /^[a-zA-Z0-9_+-]{1,32}$/.test(language) ? language : 'text';
        const filenameMatch = info.match(/(?:^|\s)filename=(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
        const extensionByLanguage = {javascript:'js',js:'js',typescript:'ts',ts:'ts',tsx:'tsx',jsx:'jsx',python:'py',py:'py',json:'json',html:'html',css:'css',markdown:'md',md:'md',yaml:'yaml',yml:'yml',toml:'toml',sql:'sql',bash:'sh',sh:'sh',shell:'sh',powershell:'ps1',ps1:'ps1',java:'java',c:'c',cpp:'cpp',csharp:'cs',go:'go',rust:'rs',ruby:'rb',php:'php',xml:'xml',svg:'svg',text:'txt',txt:'txt'};
        const filenameRaw=filenameMatch?(filenameMatch[1]||filenameMatch[2]||filenameMatch[3]):('generated-file.'+(safeLanguage==='base64'?'bin':(extensionByLanguage[safeLanguage]||'txt')));
        const filename=String(filenameRaw).replace(/\\/g,'/').split('/').pop().replace(/[\u0000-\u001f]/g,'').slice(0,120)||'generated-file.txt';
        const fenceChar = markerChar === '~' ? '~' : String.fromCharCode(96);
        const closePattern = new RegExp('^ {0,3}' + fenceChar + '{' + markerLength + ',}\\s*$');
        index += 1;
        const codeLines = [];
        while (index < lines.length && !closePattern.test(lines[index])) {
          codeLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        const code = codeLines.join('\n');
        output.push('<div class="markdown-code-block"><div class="markdown-code-header"><span>' + escapeHtml(safeLanguage) + '</span><div class="code-actions"><button type="button" class="code-download" data-filename="' + escapeHtml(filename) + '" aria-label="ファイルとして保存">保存</button><button type="button" class="code-copy" aria-label="コードをコピー">コピー</button></div></div><pre><code class="language-' + escapeHtml(safeLanguage) + '">' + escapeHtml(code) + '</code></pre></div>');
        continue;
      }

      const mathStart = line.match(/^ {0,3}(\$\$|\\\[)(.*)$/);
      if (mathStart) {
        const close = mathStart[1] === '$$' ? '$$' : '\\]';
        const body = [];
        const firstPart = mathStart[2] || '';
        const firstClose = firstPart.indexOf(close);
        let closed = false;
        if (firstClose >= 0) {
          if (firstPart.slice(0, firstClose).trim()) body.push(firstPart.slice(0, firstClose));
          closed = true;
          index += 1;
        } else {
          if (firstPart.trim()) body.push(firstPart);
          index += 1;
          while (index < lines.length) {
            const closeAt = lines[index].indexOf(close);
            if (closeAt >= 0) {
              if (lines[index].slice(0, closeAt).trim()) body.push(lines[index].slice(0, closeAt));
              index += 1;
              closed = true;
              break;
            }
            body.push(lines[index]);
            index += 1;
          }
        }
        if (closed) {
          output.push('<div class="markdown-math-block">\\[' + escapeHtml(body.join('\n').trim()) + '\\]</div>');
        } else {
          output.push('<p>' + [line].concat(body).map(escapeHtml).join('<br>') + '</p>');
        }
        continue;
      }

      const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        output.push('<h' + level + '>' + renderInline(heading[2], 0) + '</h' + level + '>');
        index += 1;
        continue;
      }

      if (isHorizontalRule(line)) {
        output.push('<hr class="markdown-rule">');
        index += 1;
        continue;
      }

      if (/^ {0,3}>/.test(line)) {
        const quoteLines = [];
        while (index < lines.length && /^ {0,3}>/.test(lines[index])) {
          quoteLines.push(lines[index].replace(/^ {0,3}> ?/, ''));
          index += 1;
        }
        output.push('<blockquote>' + renderBlocks(quoteLines.join('\n')) + '</blockquote>');
        continue;
      }

      if (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
        const table = renderTable(lines, index);
        output.push(table.html);
        index = table.next;
        continue;
      }

      if (listMatch(line)) {
        const list = renderList(lines, index);
        output.push(list.html);
        index = list.next;
        continue;
      }

      const paragraphLines = [];
      while (index < lines.length && lines[index].trim() && !(paragraphLines.length && isBlockStart(lines, index))) {
        paragraphLines.push(lines[index]);
        index += 1;
      }
      if (paragraphLines.length) {
        let paragraph = '';
        paragraphLines.forEach(function (part, partIndex) {
          const hardBreak = /(?: {2,}|\\)$/.test(part);
          const cleaned = part.replace(/(?: {2,}|\\)$/, '');
          if (partIndex) paragraph += /(?: {2,}|\\)$/.test(paragraphLines[partIndex - 1]) ? '<br>' : ' ';
          paragraph += renderInline(cleaned, 0);
        });
        output.push('<p>' + paragraph + '</p>');
      } else {
        output.push('<p>' + renderInline(line, 0) + '</p>');
        index += 1;
      }
    }
    return output.join('');
  }

  function renderMarkdown(value) {
    return renderBlocks(value == null ? '' : String(value));
  }

  root.NimMarkdown = Object.freeze({ renderMarkdown: renderMarkdown });
})(globalThis);
, 1);
        if (close > 1 && !rest.slice(1, close).includes('\\n')
          && /[A-Za-z\\^_=+*/{}()[\]]/.test(rest.slice(1, close))) {
          const formula = rest.slice(1, close);
          html += '<span class="markdown-inline-math">' + escapeHtml('\\(' + formula + '\\)') + '</span>';
          rest = rest.slice(close + 1);
          continue;
        }
      }

      if (rest[0] === '\\' && rest.length > 1 && /[\\*_{}\[\]()#+\-.!>|~]/.test(rest[1])) {
        html += escapeHtml(rest[1]);
        rest = rest.slice(2);
        continue;
      }

      if (rest.charCodeAt(0) === 96) {
        let count = 1;
        while (rest.charCodeAt(count) === 96) count += 1;
        const marker = String.fromCharCode(96).repeat(count);
        const closeAt = rest.indexOf(marker, count);
        if (closeAt > count) {
          const code = rest.slice(count, closeAt).replace(/\r?\n/g, ' ').replace(/^ | $/g, '');
          html += '<code class="markdown-inline-code">' + escapeHtml(code) + '</code>';
          rest = rest.slice(closeAt + count);
          continue;
        }
      }

      let match = rest.match(/^!\[([^\]]*)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], true);
        if (url) {
          html += '<img class="markdown-image" src="' + escapeHtml(url) + '" alt="' + escapeHtml(match[1]) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">';
        } else {
          html += escapeHtml(match[1]);
        }
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^\[([^\]]+)\]\((<[^>]+>|(?:\\.|[^)\s])+)(?:\s+"([^"]*)")?\)/);
      if (match) {
        const url = safeUrl(match[2], false);
        const label = renderInline(match[1], depth + 1);
        html += url
          ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer"' + (match[3] ? ' title="' + escapeHtml(match[3]) + '"' : '') + '>' + label + '</a>'
          : '<span class="markdown-invalid-link">' + label + '</span>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^<((?:https?:\/\/|mailto:)[^ >]+)>/i);
      if (match) {
        const url = safeUrl(match[1], false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(match[1]) + '</a>' : escapeHtml(match[0]);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^https?:\/\/[^\s<]+/i);
      if (match) {
        let rawUrl = match[0];
        let trailing = '';
        while (/[.,!?;:)\]]$/.test(rawUrl)) {
          trailing = rawUrl.slice(-1) + trailing;
          rawUrl = rawUrl.slice(0, -1);
        }
        const url = safeUrl(rawUrl, false);
        html += url ? '<a href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(rawUrl) + '</a>' : escapeHtml(rawUrl);
        html += escapeHtml(trailing);
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<strong>' + renderInline(match[2], depth + 1) + '</strong>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/);
      if (match) {
        html += '<del>' + renderInline(match[1], depth + 1) + '</del>';
        rest = rest.slice(match[0].length);
        continue;
      }

      match = rest.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1/);
      if (match) {
        html += '<em>' + renderInline(match[2], depth + 1) + '</em>';
        rest = rest.slice(match[0].length);
        continue;
      }

      const point = Array.from(rest)[0];
      html += escapeHtml(point);
      rest = rest.slice(point.length);
    }
    return html;
  }

  function listMatch(line) {
    return line.match(/^ {0,3}([-+*]|\d+[.)])\s+(.*)$/);
  }

  function isHorizontalRule(line) {
    return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line);
  }

  function splitTableRow(line) {
    let value = line.trim();
    if (value.startsWith('|')) value = value.slice(1);
    if (value.endsWith('|') && !value.endsWith('\\|')) value = value.slice(0, -1);
    const cells = [];
    let current = '';
    let escaped = false;
    for (let i = 0; i < value.length; i += 1) {
      const char = value[i];
      if (char === '|' && !escaped) {
        cells.push(current.trim());
        current = '';
      } else {
        current += char;
      }
      if (char === '\\' && !escaped) escaped = true;
      else escaped = false;
    }
    cells.push(current.trim());
    return cells;
  }

  function isTableSeparator(line) {
    const cells = splitTableRow(line);
    return cells.length > 1 && cells.every(function (cell) {
      return /^:?-{3,}:?$/.test(cell.trim());
    });
  }

  function isBlockStart(lines, index) {
    const line = lines[index] || '';
    return /^ {0,3}#{1,6}\s+/.test(line)
      || new RegExp('^ {0,3}(?:' + String.fromCharCode(96) + '{3,}|~{3,})').test(line)
      || isHorizontalRule(line)
      || /^ {0,3}(?:\$\$|\\\[)/.test(line)
      || /^ {0,3}>/.test(line)
      || !!listMatch(line)
      || (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1]));
  }

  function renderList(lines, start) {
    const first = listMatch(lines[start]);
    const ordered = /^\d/.test(first[1]);
    const tag = ordered ? 'ol' : 'ul';
    const items = [];
    let index = start;
    while (index < lines.length) {
      const current = listMatch(lines[index]);
      if (!current || /^\d/.test(current[1]) !== ordered) break;
      let item = current[2];
      index += 1;
      while (index < lines.length && lines[index].trim()) {
        if (listMatch(lines[index])) break;
        if (/^ {2,}\S/.test(lines[index])) {
          item += ' ' + lines[index].trim();
          index += 1;
          continue;
        }
        break;
      }
      const task = item.match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        const checked = task[1].toLowerCase() === 'x';
        items.push('<li class="task-list-item"><input type="checkbox" disabled' + (checked ? ' checked' : '') + '><span>' + renderInline(task[2], 0) + '</span></li>');
      } else {
        items.push('<li>' + renderInline(item, 0) + '</li>');
      }
    }
    const startNumber = ordered ? Number(first[1].match(/^\d+/)[0]) : 1;
    const startAttr = ordered && startNumber !== 1 ? ' start="' + startNumber + '"' : '';
    return { html: '<' + tag + startAttr + '>' + items.join('') + '</' + tag + '>', next: index };
  }

  function renderTable(lines, start) {
    const headers = splitTableRow(lines[start]);
    const alignments = splitTableRow(lines[start + 1]).map(function (cell) {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      return left && right ? 'center' : (right ? 'right' : (left ? 'left' : ''));
    });
    const makeCell = function (tag, value, alignment) {
      return '<' + tag + (alignment ? ' style="text-align:' + alignment + '"' : '') + '>' + renderInline(value, 0) + '</' + tag + '>';
    };
    let html = '<div class="markdown-table-wrap"><table class="markdown-table"><thead><tr>';
    headers.forEach(function (value, i) { html += makeCell('th', value, alignments[i] || ''); });
    html += '</tr></thead><tbody>';
    let index = start + 2;
    while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
      const cells = splitTableRow(lines[index]);
      html += '<tr>';
      headers.forEach(function (_, i) { html += makeCell('td', cells[i] || '', alignments[i] || ''); });
      html += '</tr>';
      index += 1;
    }
    html += '</tbody></table></div>';
    return { html: html, next: index };
  }

  function renderBlocks(source) {
    const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
    const output = [];
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index += 1; continue; }

      const fence = line.match(new RegExp('^ {0,3}(' + String.fromCharCode(96) + '{3,}|~{3,})(.*)$'));
      if (fence) {
        const marker = fence[1];
        const markerChar = marker[0];
        const markerLength = marker.length;
        const info = fence[2].trim();
        const language = info.split(/\s+/)[0] || 'text';
        const safeLanguage = /^[a-zA-Z0-9_+-]{1,32}$/.test(language) ? language : 'text';
        const filenameMatch = info.match(/(?:^|\s)filename=(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
        const extensionByLanguage = {javascript:'js',js:'js',typescript:'ts',ts:'ts',tsx:'tsx',jsx:'jsx',python:'py',py:'py',json:'json',html:'html',css:'css',markdown:'md',md:'md',yaml:'yaml',yml:'yml',toml:'toml',sql:'sql',bash:'sh',sh:'sh',shell:'sh',powershell:'ps1',ps1:'ps1',java:'java',c:'c',cpp:'cpp',csharp:'cs',go:'go',rust:'rs',ruby:'rb',php:'php',xml:'xml',svg:'svg',text:'txt',txt:'txt'};
        const filenameRaw=filenameMatch?(filenameMatch[1]||filenameMatch[2]||filenameMatch[3]):('generated-file.'+(safeLanguage==='base64'?'bin':(extensionByLanguage[safeLanguage]||'txt')));
        const filename=String(filenameRaw).replace(/\\/g,'/').split('/').pop().replace(/[\u0000-\u001f]/g,'').slice(0,120)||'generated-file.txt';
        const fenceChar = markerChar === '~' ? '~' : String.fromCharCode(96);
        const closePattern = new RegExp('^ {0,3}' + fenceChar + '{' + markerLength + ',}\\s*$');
        index += 1;
        const codeLines = [];
        while (index < lines.length && !closePattern.test(lines[index])) {
          codeLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        const code = codeLines.join('\n');
        output.push('<div class="markdown-code-block"><div class="markdown-code-header"><span>' + escapeHtml(safeLanguage) + '</span><div class="code-actions"><button type="button" class="code-download" data-filename="' + escapeHtml(filename) + '" aria-label="ファイルとして保存">保存</button><button type="button" class="code-copy" aria-label="コードをコピー">コピー</button></div></div><pre><code class="language-' + escapeHtml(safeLanguage) + '">' + escapeHtml(code) + '</code></pre></div>');
        continue;
      }

      const mathStart = line.match(/^ {0,3}(\$\$|\\\[)(.*)$/);
      if (mathStart) {
        const close = mathStart[1] === '$$' ? '$$' : '\\]';
        const body = [];
        const firstPart = mathStart[2] || '';
        const firstClose = firstPart.indexOf(close);
        let closed = false;
        if (firstClose >= 0) {
          if (firstPart.slice(0, firstClose).trim()) body.push(firstPart.slice(0, firstClose));
          closed = true;
          index += 1;
        } else {
          if (firstPart.trim()) body.push(firstPart);
          index += 1;
          while (index < lines.length) {
            const closeAt = lines[index].indexOf(close);
            if (closeAt >= 0) {
              if (lines[index].slice(0, closeAt).trim()) body.push(lines[index].slice(0, closeAt));
              index += 1;
              closed = true;
              break;
            }
            body.push(lines[index]);
            index += 1;
          }
        }
        if (closed) {
          output.push('<div class="markdown-math-block">\\[' + escapeHtml(body.join('\n').trim()) + '\\]</div>');
        } else {
          output.push('<p>' + [line].concat(body).map(escapeHtml).join('<br>') + '</p>');
        }
        continue;
      }

      const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        const level = heading[1].length;
        output.push('<h' + level + '>' + renderInline(heading[2], 0) + '</h' + level + '>');
        index += 1;
        continue;
      }

      if (isHorizontalRule(line)) {
        output.push('<hr class="markdown-rule">');
        index += 1;
        continue;
      }

      if (/^ {0,3}>/.test(line)) {
        const quoteLines = [];
        while (index < lines.length && /^ {0,3}>/.test(lines[index])) {
          quoteLines.push(lines[index].replace(/^ {0,3}> ?/, ''));
          index += 1;
        }
        output.push('<blockquote>' + renderBlocks(quoteLines.join('\n')) + '</blockquote>');
        continue;
      }

      if (line.includes('|') && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
        const table = renderTable(lines, index);
        output.push(table.html);
        index = table.next;
        continue;
      }

      if (listMatch(line)) {
        const list = renderList(lines, index);
        output.push(list.html);
        index = list.next;
        continue;
      }

      const paragraphLines = [];
      while (index < lines.length && lines[index].trim() && !(paragraphLines.length && isBlockStart(lines, index))) {
        paragraphLines.push(lines[index]);
        index += 1;
      }
      if (paragraphLines.length) {
        let paragraph = '';
        paragraphLines.forEach(function (part, partIndex) {
          const hardBreak = /(?: {2,}|\\)$/.test(part);
          const cleaned = part.replace(/(?: {2,}|\\)$/, '');
          if (partIndex) paragraph += /(?: {2,}|\\)$/.test(paragraphLines[partIndex - 1]) ? '<br>' : ' ';
          paragraph += renderInline(cleaned, 0);
        });
        output.push('<p>' + paragraph + '</p>');
      } else {
        output.push('<p>' + renderInline(line, 0) + '</p>');
        index += 1;
      }
    }
    return output.join('');
  }

  function renderMarkdown(value) {
    return renderBlocks(value == null ? '' : String(value));
  }

  root.NimMarkdown = Object.freeze({ renderMarkdown: renderMarkdown });
})(globalThis);
