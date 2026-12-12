import test from 'node:test';
import assert from 'node:assert/strict';

await import('../rich-content.js');
const Rich=globalThis.NimRichContent;

test('complete interactive widget becomes a closed widget block',()=>{
  const source='Before\n<kotoha-widget title="Range calculator"><div><input type="range"></div></kotoha-widget>\nAfter';
  const blocks=Rich.parseBlocks(source);
  assert.deepEqual(blocks.map(item=>item.kind),['markdown','widget','markdown']);
  assert.equal(blocks[1].title,'Range calculator');
  assert.match(blocks[1].content,/<input type="range">/);
});

test('streaming widget is held as a placeholder until its close tag arrives',()=>{
  const partial=Rich.parseBlocks('Start<kotoha-widget title="Loading"><button>Run</button>',{streaming:true});
  assert.deepEqual(partial.map(item=>item.kind),['markdown','pending']);
  assert.equal(partial[1].type,'widget');
  const complete=Rich.parseBlocks('Start<kotoha-widget title="Loading"><button>Run</button></kotoha-widget>',{streaming:true});
  assert.equal(complete[1].kind,'widget');
});

test('partial opening tags are treated as pending during streaming',()=>{
  const blocks=Rich.parseBlocks('Text <kotoha-canvas title="Report', {streaming:true});
  assert.equal(blocks.at(-1).kind,'pending');
  assert.equal(blocks.at(-1).type,'canvas');
});

test('canvas type and title are parsed and invalid types safely fall back to code',()=>{
  const markdown=Rich.parseBlocks('<kotoha-canvas type="markdown" title="Notes.md"># Title</kotoha-canvas>');
  assert.equal(markdown[0].type,'markdown');
  assert.equal(markdown[0].title,'Notes.md');
  const invalid=Rich.parseBlocks('<kotoha-canvas type="javascript">alert(1)</kotoha-canvas>');
  assert.equal(invalid[0].type,'code');
});

test('custom tags inside fenced code examples remain ordinary Markdown',()=>{
  const tick=String.fromCharCode(96).repeat(3);
  const source=tick+'html\n<kotoha-widget title="example">not live</kotoha-widget>\n'+tick;
  const blocks=Rich.parseBlocks(source);
  assert.equal(blocks.length,1);
  assert.equal(blocks[0].kind,'markdown');
  assert.equal(blocks[0].content,source);
});

test('custom tags inside inline code remain ordinary Markdown',()=>{
  const tick=String.fromCharCode(96);
  const source='Example: '+tick+'<kotoha-widget title="inline">x</kotoha-widget>'+tick;
  const blocks=Rich.parseBlocks(source);
  assert.equal(blocks.length,1);
  assert.equal(blocks[0].kind,'markdown');
});

test('sandboxed document uses an opaque-origin-compatible CSP and dark surface',()=>{
  const html=Rich.buildSrcdoc('<main>Widget</main>','nonce-test');
  assert.match(html,/background:#18181b/);
  assert.match(html,/connect-src 'none'/);
  assert.match(html,/kotoha:frame-resize/);
  assert.equal(Rich.frameSandbox,'allow-scripts');
  assert.doesNotMatch(Rich.frameSandbox,/allow-same-origin/);
});

test('unfinished tags in a completed answer remain escaped Markdown, not executable UI',()=>{
  const blocks=Rich.parseBlocks('<kotoha-widget title="broken"><script>alert(1)</script>');
  assert.equal(blocks[0].kind,'markdown');
});
test('Canvas can be opened by artifact viewers without parsing a chat message',()=>{
  assert.equal(typeof Rich.openCanvas,'function');
});
