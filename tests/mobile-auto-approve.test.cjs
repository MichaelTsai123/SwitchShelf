// Dependency-free synthetic DOM regression suite. No requests are sent to Muse.
// Run: node --test tests/mobile-auto-approve.test.cjs
// Optional browser run: REAL_BROWSER=1 node --test tests/mobile-auto-approve.test.cjs
// Run: npm install --no-save --package-lock=false playwright
//      npx playwright install chromium
//      REAL_BROWSER=1 node --test tests/mobile-auto-approve.test.cjs
// Set CHROMIUM_PATH to use an existing Chromium binary.
const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const realBrowser = process.env.REAL_BROWSER === '1';
const { makeMockPage } = require('./mobile-auto-approve-dom.cjs');

const root = path.resolve(__dirname, '..');
const source = readFileSync(path.join(root, 'android/app/src/main/assets/auto-approve.js'), 'utf8');
const ios = readFileSync(path.join(root, 'ios/SwitchShelf/WebViewManager.swift'), 'utf8');
let browser;
before(async () => { if (realBrowser) browser = await require('playwright').chromium.launch({
  headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
}); });
after(async () => { if (browser) await browser.close(); });

const body = (n = 500) => 'ordinary harmless text '.repeat(Math.ceil(n / 23)).slice(0, n);
const card = (id, n, opts = {}) => {
  const { title = 'Allow Muse to read a file?', text = body(n), yes = 'Allow',
    no = 'Deny', attrs = 'data-testid="approval-card"', extra = '', hidden = '' } = opts;
  return `<section id="${id}" ${attrs}><h2>${title}</h2><p>${text}</p>${hidden}
    <footer><button id="${id}-yes">${yes}</button><button id="${id}-no">${no}</button>${extra}</footer></section>`;
};
async function fixture(t, markup, full = false, hidden = false) {
  const page = realBrowser ? await browser.newPage({ viewport: { width: 1080, height: 1920 } }) : makeMockPage(markup);
  t.after(() => page.close());
  if (realBrowser) await page.route('**/*', (route) => route.request().url() === 'https://muse.ai/'
    ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><main>' + markup + '</main></body></html>' })
    : route.abort());
  if (realBrowser) await page.goto('https://muse.ai/');
  await page.evaluate(({ full, hidden }) => {
    window.clock = 1000000;
    Date.now = () => window.clock;
    window.setInterval = () => 1;
    window.setTimeout = () => 1;
    window.MutationObserver = undefined;
    window.__museAutoApproveHidden = hidden;
    window.clicks = [];
    document.addEventListener('click', e => {
      if (e.target.matches('button')) window.clicks.push(e.target.id);
    });
  }, { full, hidden });
  await page.addScriptTag({ content: source
    .replaceAll('__MUSE_AUTO_APPROVE_INITIAL__', 'true')
    .replaceAll('__MUSE_AUTO_APPROVE_FULL__', String(full)) });
  return {
    page,
    scan: (delta = 0) => page.evaluate(d => { window.clock += d; return window.__museScanAutoApprove(); }, delta),
    pending: () => page.evaluate(() => window.__museHasPendingApproval()),
    clicks: () => page.evaluate(() => window.clicks.slice()),
    mode: (enabled, full) => page.evaluate(({ enabled, full }) => {
      window.__museAutoApprove = enabled;
      window.__museAutoApproveFull = full;
      window.__museAutoApproveModeChanged();
    }, { enabled, full })
  };
}
test('iOS watcher is byte-identical to Android', () => assert.ok(ios.includes(source.trimEnd())));
for (const n of [500, 2000, 2400, 2501, 5000, 15000, 28000, 32000, 71000, 120000]) {
  test('safe one-time card, ' + n + ' body characters', async t => {
    const f = await fixture(t, card('only', n));
    assert.equal(await f.pending(), true);
    assert.equal(await f.scan(), true);
    assert.deepEqual(await f.clicks(), ['only-yes']);
  });
}
test('hard cap includes heading/buttons, and oversized card stays untouched in Full', async t => {
  const f = await fixture(t, card('too-long', 128000), true);
  assert.equal(await f.scan(), false);
  assert.deepEqual(await f.clicks(), []);
});
for (const word of ['payment', 'password', 'api key', 'send an email', 'delete the file', 'sudo command', '100 USD', 'access token', '付款', '密碼']) {
  test('Filtered refuses long card with late danger: ' + word, async t => {
    const f = await fixture(t, card('risk', 5000, { text: body(5000) + ' ' + word }));
    assert.equal(await f.pending(), true);
    assert.equal(await f.scan(), false);
    assert.deepEqual(await f.clicks(), []);
  });
}
test('Filtered checks collapsed DOM text too', async t => {
  const f = await fixture(t, card('hidden', 5000, { hidden: '<div style="display:none"> password </div>' }));
  assert.equal(await f.scan(), false);
  assert.equal(await f.pending(), true);
});
test('custom danger keyword still applies after character 600', async t => {
  const f = await fixture(t, card('custom', 5000, { text: body(5000) + ' blockedphrase' }));
  await f.page.evaluate(() => { window.__museAutoApproveExtraDanger = 'blockedphrase'; });
  assert.equal(await f.scan(), false);
});
test('explicit Full can approve a valid one-time card, but OFF cannot', async t => {
  const f = await fixture(t, card('risk', 5000, { text: body(5000) + ' password' }));
  assert.equal(await f.scan(), false);
  await f.mode(false, true);
  assert.equal(await f.scan(), false);
  await f.mode(true, true);
  assert.equal(await f.scan(), true);
  assert.deepEqual(await f.clicks(), ['risk-yes']);
});
for (const [name, options] of [
  ['permanent', { yes: 'Always allow' }],
  ['form', { extra: '<input type="text">' }],
  ['two affirmatives', { extra: '<button id="second">Approve</button>' }],
  ['disabled extra affirmative', { extra: '<button disabled>Approve</button>' }],
  ['cancel only', { no: 'Cancel' }],
  ['generic settings', { title: 'Approval settings' }],
  ['generic unmarked ancestor', { attrs: '' }],
  ['bare publish', { yes: 'Post' }],
  ['bare archive', { yes: 'Archive' }],
]) {
  test('long ' + name + ' never clicks in Full', async t => {
    const f = await fixture(t, card('unsafe', 5000, options), true);
    assert.equal(await f.scan(), false);
    assert.deepEqual(await f.clicks(), []);
    if (name === 'generic settings' || name === 'generic unmarked ancestor' || name === 'two affirmatives') {
      assert.equal(await f.pending(), false);
    }
  });
}
test('shared long container with no independent card boundaries is not manual or clickable', async t => {
  const f = await fixture(t, '<div role="dialog" id="panel">' +
    card('a', 5000, { attrs: '' }) + card('b', 5000, { attrs: '' }) + '</div>');
  assert.equal(await f.pending(), false);
  assert.equal(await f.scan(), false);
  assert.deepEqual(await f.clicks(), []);

});
test('independent long and short cards coexist; cooldown cannot starve sibling', async t => {
  const f = await fixture(t, '<div role="dialog">' + card('long', 5000) + card('short', 500) + '</div>');
  assert.equal(await f.scan(), true);
  assert.equal(await f.scan(1400), true);
  assert.deepEqual(await f.clicks(), ['long-yes', 'short-yes']);
  assert.equal(await f.scan(100), false);
});
test('Filtered danger card does not starve independently identified safe sibling', async t => {
  const f = await fixture(t, '<div role="dialog">' +
    card('risk', 5000, { text: body(5000) + ' password' }) + card('safe', 500) + '</div>');
  assert.equal(await f.scan(), true);
  assert.deepEqual(await f.clicks(), ['safe-yes']);
});
test('long dialog with explicit local request can be approved', async t => {
  const f = await fixture(t, card('dialog', 5000, { attrs: 'role="dialog"' }));
  assert.equal(await f.scan(), true);
});
test('traditional Chinese card and Review entry; unrelated label is not clicked', async t => {
  const f = await fixture(t, '<div><button id="unrelated">檢閱</button></div>' +
    '<div>任務需要檢閱 <button id="review">檢閱</button></div>');
  assert.equal(await f.scan(), false);
  assert.deepEqual(await f.clicks(), ['review']);
  const f2 = await fixture(t, card('zh', 5000, { title: '允許 Muse 執行指令？', yes: '允許', no: '拒絕' }));
  assert.equal(await f2.scan(), true);
});
test('bare Review outside context is untouched', async t => {
  const f = await fixture(t, '<button id="review">檢閱</button>');
  assert.equal(await f.scan(), false);
  assert.deepEqual(await f.clicks(), []);
});
test('short publish/archive behavior unchanged', async t => {
  const f = await fixture(t, card('post', 200, { title: 'Allow Muse to post this photo?', yes: 'Post photo', no: "Don't post" }) +
    card('archive', 200, { title: 'Allow Muse to archive these items?', yes: 'Archive items', no: "Don't archive" }));
  assert.equal(await f.scan(), true);
  assert.equal(await f.scan(1400), true);
  assert.deepEqual(await f.clicks(), ['post-yes', 'archive-yes']);
});
test('rate limit 12/minute is preserved after switching modes', async t => {
  const f = await fixture(t, Array.from({ length: 13 }, (_, i) => card('c' + i, 100)).join(''));
  await f.page.evaluate(() => document.addEventListener('click', e => {
    if (e.target.id.endsWith('-yes')) e.target.closest('section').remove();
  }));
  for (let i = 0; i < 12; i++) assert.equal(await f.scan(1400), true);
  await f.mode(true, true);
  assert.equal(await f.scan(1400), false);
  assert.equal((await f.clicks()).length, 12);
  assert.equal(await f.scan(61000), true);
});
test('dead panel backoff resets after OFF -> Filtered without bypassing cooldown', async t => {
  const f = await fixture(t, '<button id="panel">Approvals</button>', false, true);
  await f.page.evaluate(() => {
    document.getElementById('panel').onclick = () => {
      const box = document.createElement('div');
      box.setAttribute('role', 'dialog'); box.innerHTML = '<button id="close">Close</button>Nothing pending';
      box.querySelector('button').onclick = () => box.remove(); document.body.append(box);
    };
  });
  await f.scan(); await f.scan(12000); await f.scan(3000); await f.scan(12000);
  const before = (await f.clicks()).filter(x => x === 'panel').length;
  assert.equal(before, 2);
  await f.scan(3000);
  assert.equal((await f.clicks()).filter(x => x === 'panel').length, before);
  await f.mode(false, false); await f.mode(true, false);
  await f.scan();
  assert.equal((await f.clicks()).filter(x => x === 'panel').length, before + 1);
});

test('short Filtered preserves upstream danger policy without blocking ordinary safe tasks', async t => {
  const f = await fixture(t, card('money', 100, { text: '100 USD' }) + card('token', 100, { text: 'access token' }) + card('safe', 100));
  assert.equal(await f.scan(), true);
  assert.deepEqual(await f.clicks(), ['safe-yes']);
});
test('quoted post token cannot make a long delete-bearing card safe', async t => {
  const f = await fixture(t, card('mixed', 5000, { text: body(5000) + ' delete a file; post a log' }));
  assert.equal(await f.scan(), false);
});
test('oversized recognized card is pending but never clicked', async t => {
  const f = await fixture(t, card('over', 128000), true);
  assert.equal(await f.pending(), true);
  assert.equal(await f.scan(), false);
});
test('a short affirmative footer cannot bypass late danger in the enclosing long card', async t => {
  const f = await fixture(t, '<section data-testid="approval-card"><h2>Allow Muse to read a file?</h2><p>' + body(5000) + ' password</p>' +
    '<footer>Approval required <button id="yes">Allow</button><button id="no">Deny</button></footer></section>');
  assert.equal(await f.scan(), false);
});
test('20 mixed-size independent cards drain over two rate-limit windows', async t => {
  const f = await fixture(t, '<div role="dialog">' + Array.from({length: 20}, (_, i) =>
    card('q' + i, 500 + Math.floor(i * 27500 / 19))).join('') + '</div>');
  await f.page.evaluate(() => document.addEventListener('click', e => {
    if (e.target.id.endsWith('-yes')) e.target.closest('section').remove();
  }));
  for (let i = 0; i < 12; i++) assert.equal(await f.scan(1400), true);
  assert.equal(await f.scan(1400), false);
  assert.equal(await f.scan(61000), true);
  for (let i = 0; i < 7; i++) assert.equal(await f.scan(1400), true);
  assert.equal((await f.clicks()).length, 20);
});

test('hidden danger in adjacent text nodes cannot evade token boundaries', async t => {
  const f = await fixture(t, '<section data-testid="approval-card"><h2>Allow Muse to read a file?</h2><p>' +
    body(5000).trimEnd() + '</p><span style="display:none">password</span><footer><button id="yes">Allow</button>' +
    '<button id="no">Deny</button></footer></section>');
  assert.equal(await f.scan(), false);
  assert.equal(await f.pending(), true);
});

test('ambiguous long shared panel is not falsely suppressed as a manual card', async t => {
  const f = await fixture(t, '<button id="panel">Approvals</button>', false, true);
  const markup = card('first', 4500, { attrs: '' }) + card('second', 4500, { attrs: '' });
  await f.page.evaluate(markup => {
    document.getElementById('panel').onclick = () => {
      const box = document.createElement('div');
      box.setAttribute('role', 'dialog');
      box.innerHTML = '<button id="close">Close</button>' + markup;
      box.querySelector('button').onclick = () => box.remove();
      document.body.append(box);
    };
  }, markup);
  await f.scan(); await f.scan(12000); await f.scan(3000);
  // An unresolved ambiguous panel gets the existing short retry, not
  // a five-minute manual suppression.
  assert.deepEqual(await f.clicks(), ['panel', 'close', 'panel']);
});

for (const title of [
  '允許貓宮又奈⁨在你的 GitHub 帳號執行這項操作⁩？',
  '允许自定义助手在你的 GitHub 账号执行此操作？',
  '允許阿芙在Cloudflare中執行 Cloudflare API 程式碼？',
  'Allow nekomata to perform this action on your GitHub account?'
]) {
  test('long localized request: ' + title, async t => {
    const f = await fixture(t, card('localized', 71000, {title}), true);
    assert.equal(await f.scan(), true);
    assert.deepEqual(await f.clicks(), ['localized-yes']);
  });
}
test('localized settings headline remains manual', async t => {
  const f = await fixture(t, card('settings', 71000, {title: '允許某助手在設定中執行此操作？'}), true);
  assert.equal(await f.scan(), false);
});
test('128k path scans late money and password terms in Filtered', async t => {
  const f = await fixture(t, card('late', 120000, {text: body(120000) + ' password $100'}));
  assert.equal(await f.scan(), false);
});

const copyControls = n => Array.from({length:n}, (_,i) => '<button id="copy'+i+'" aria-label="Copy code"></button>').join('');
for (const count of [5, 25]) {
  test('expanded isolated card with '+(count+2)+' controls approves only Allow', async t => {
    const f = await fixture(t, card('expanded', 6500, {extra:copyControls(count)}));
    assert.equal(await f.pending(), true);
    assert.equal(await f.scan(), true);
    assert.deepEqual(await f.clicks(), ['expanded-yes']);
  });
}
test('expanded local disclosure and copy controls are not clicked', async t => {
  const f = await fixture(t, card('expanded', 6500, {extra:copyControls(2)
    + '<button aria-expanded="true" aria-controls="details"></button><div id="details">details</div>'}));
  assert.equal(await f.scan(), true);
  assert.deepEqual(await f.clicks(), ['expanded-yes']);
});
test('expanded long card with one unknown action is manual even in Full', async t => {
  const f = await fixture(t, card('unknown', 6500, {extra:copyControls(4)+'<button>Unknown action</button>'}), true);
  assert.equal(await f.scan(), false);
  assert.deepEqual(await f.clicks(), []);
});
test('expanded long card with extra permanent-grant button stays manual', async t => {
  const f = await fixture(t, card('perm', 6500, {extra:copyControls(4)+'<button>Always allow</button>'}), true);
  assert.equal(await f.scan(), false);
});
test('contradictory copy/approval labels never count as an accessory', async t => {
  const f = await fixture(t, card('perm', 6500, {extra:copyControls(4)+'<button aria-label="Always allow">Copy</button>'}), true);
  assert.equal(await f.scan(), false);
});
test('icon-only disclosure must control a local, non-approval region', async t => {
  const f = await fixture(t, card('scope', 6500, {extra:copyControls(2)+'<button aria-expanded="true" aria-controls="outside"></button>'})
    + '<div id="outside">outside</div>', true);
  assert.equal(await f.scan(), false);
});
test('expanded shared panel is never auto-approved as a single card', async t => {
  const f = await fixture(t, '<div role="dialog">'+card('a', 3500,{attrs:'',extra:copyControls(5)})
    +card('b',3500,{attrs:'',extra:copyControls(5)})+'</div>', true);
  assert.equal(await f.scan(), false);
});
test('expanded independent cards in shared dialog can both be approved', async t => {
  const f = await fixture(t, '<div role="dialog">'+card('a',3500,{extra:copyControls(5)})
    +card('b',3500,{extra:copyControls(5)})+'</div>');
  await f.page.evaluate(() => document.addEventListener('click', e => {
    if (e.target.id.endsWith('-yes')) e.target.closest('section').remove();
  }));
  assert.equal(await f.scan(), true);
  assert.equal(await f.scan(1400), true);
  assert.deepEqual(await f.clicks(), ['a-yes','b-yes']);
});
test('collapsed DOM still blocks hidden danger when content is present', async t => {
  const f = await fixture(t, card('collapsed', 6500, {extra:copyControls(5),
    hidden:'<div style="display:none">password</div>'}));
  assert.equal(await f.scan(), false);
  assert.deepEqual(await f.clicks(), []);
});
test('expanded Filtered still checks all danger words and Full retains safeguards', async t => {
  const f = await fixture(t, card('danger', 6500, {text:body(6500)+' payment',extra:copyControls(5)}));
  assert.equal(await f.scan(), false);
  await f.mode(true,true);
  assert.equal(await f.scan(), true);
});
test('hard cap on expanded controls remains bounded', async t => {
  const f = await fixture(t, card('over',6500,{extra:copyControls(63)}), true);
  assert.equal(await f.scan(), false);
});

test('diagnostic contains cap reason and counts, deduped, no card text', async t => {
  const f = await fixture(t, card('too-long', 130000, {title: 'Allow SecretTitle to read a file?'}), true);
  await f.page.evaluate(() => { window.__museAutoApproveDiagnostics = true; });
  assert.equal(await f.scan(), false);
  assert.equal(await f.scan(1500), false);
  const log = await f.page.evaluate(() => window.__museAutoApproveDrainLog());
  assert.equal(log.length, 1);
  assert.match(log[0].label, /^Skip cap c=\d+ b=2 F$/);
  assert.ok(!JSON.stringify(log).includes('SecretTitle'));
});
test('diagnostic differentiates missing long request title from over-limit', async t => {
  const f = await fixture(t, card('title', 5000, {title: 'Unrecognized headline'}), true);
  await f.page.evaluate(() => { window.__museAutoApproveDiagnostics = true; });
  assert.equal(await f.scan(), false);
  const log = await f.page.evaluate(() => window.__museAutoApproveDrainLog());
  assert.match(log[0].label, /^Skip title c=\d+ b=2 F$/);
});
test('diagnostics disabled by default', async t => {
  const f = await fixture(t, card('too-long', 130000), true);
  assert.equal(await f.scan(), false);
  assert.deepEqual(await f.page.evaluate(() => window.__museAutoApproveDrainLog()), []);
});

test('diagnostic differentiates unknown accessory and multiple decision pairs', async t => {
  const f = await fixture(t, card('unknown', 6500, {extra:copyControls(4)+'<button>Unknown</button>'}), true);
  await f.page.evaluate(() => { window.__museAutoApproveDiagnostics = true; });
  assert.equal(await f.scan(), false);
  const log = await f.page.evaluate(() => window.__museAutoApproveDrainLog());
  assert.match(log[0].label, /^Skip aux c=\d+ b=7 u=1 F$/);
  const g = await fixture(t, '<div role="dialog">'+card('a',3500,{attrs:''})+card('b',3500,{attrs:''})+'</div>', true);
  await g.page.evaluate(() => { window.__museAutoApproveDiagnostics = true; });
  assert.equal(await g.scan(), false);
  assert.match((await g.page.evaluate(() => window.__museAutoApproveDrainLog()))[0].label,/^Skip pair c=\d+ b=4 a=2 r=2 F$/);
});
test('diagnostics deduplicate alternating candidates within a minute', async t => {
  const f = await fixture(t, card('unknown', 6500, {extra:copyControls(4)+'<button>Unknown</button>'}), true);
  await f.page.evaluate(() => { window.__museAutoApproveDiagnostics = true; });
  assert.equal(await f.scan(), false);
  const one=await f.page.evaluate(() => window.__museAutoApproveDrainLog());
  assert.equal(one.length,1);
  await f.page.evaluate(() => { window.__museAutoApproveFull=false; });
  assert.equal(await f.scan(1500),false);
  await f.page.evaluate(() => { window.__museAutoApproveFull=true; });
  assert.equal(await f.scan(1500),false);
  const log=await f.page.evaluate(() => window.__museAutoApproveDrainLog());
  assert.equal(log.length,1);
});


// Scrubbed structure observed in the actual Muse desktop UI: surrounding
// navigation contains an approval-like label, but is outside the single
// approval group. No live content, identifiers, classes or service names.
const hatchAttrs = 'role="group" data-testid="synthetic-card" data-hatch-single-approval="" data-hatch-approval-surface="" data-maa-approval-id="synthetic" aria-label="Approval"';
const hatchCard = (id, n, opts = {}) => {
  const {title = 'Allow an agent to perform this action?', text = body(n),
    extra = '', attrs = hatchAttrs, yes = 'Allow', no = 'Deny'} = opts;
  return `<div ${attrs}><div><div><div>${title}</div>
  <div role="button" aria-expanded="true" aria-controls="${id}-details">Request details</div>
  <div id="${id}-details">${text}</div>
  <div><div><div><div><button id="${id}-yes">${yes}</button></div></div>
  <button id="${id}-no">${no}</button>${extra}</div></div></div></div></div>`;
};
for (const [language, title, yes, no] of [
  ['en', 'Allow an agent to perform this action?', 'Allow', 'Deny'],
  ['zh-Hant', '允許測試助手在你的某服務帳號執行這項操作？', '允許', '拒絕'],
  ['zh-Hans', '允许测试助手在你的某服务账号执行此操作？', '允许', '拒绝']
]) {
  for (const n of [5000, 32000]) {
    test('marked single card isolates surrounding navigation: '+language+' '+n, async t => {
      const f = await fixture(t,'<div role="dialog"><button id="nav">核可工具</button>'+hatchCard('surface',n,{title,yes,no})+'</div>');
      assert.equal(await f.pending(),true);
      assert.equal(await f.scan(),true);
      assert.deepEqual(await f.clicks(),['surface-yes']);
    });
  }
}
test('marked card remains distinct when a second card is waiting', async t => {
  const f = await fixture(t,'<div role="dialog"><button id="nav">核可工具</button>'
    +hatchCard('a',5000)+hatchCard('b',7000)+'</div>');
  assert.equal(await f.scan(),true);
  assert.equal(await f.scan(1400),true);
  assert.deepEqual(await f.clicks(),['a-yes','b-yes']);
});
test('marked Filtered card checks full text after the title and leaves safe sibling', async t => {
  const f = await fixture(t,'<div role="dialog">'+hatchCard('risk',5000,{text:body(5000)+' password'})
    +hatchCard('safe',7000)+'</div>');
  assert.equal(await f.pending(),true);
  assert.equal(await f.scan(),true);
  assert.deepEqual(await f.clicks(),['safe-yes']);
});
for (const [label, opts] of [
  ['ordinary group', {attrs:'role="group"'}],
  ['incomplete markers', {attrs:'role="group" data-hatch-single-approval=""'}],
  ['unrelated title', {title:'Approval settings'}],
  ['permanent grant', {yes:'Always allow'}],
  ['ambiguous affirmative', {extra:'<button>Approve</button>'}],
  ['form', {extra:'<input type="text">'}],
  ['negative missing', {no:'Cancel'}],
  ['too long', {text:body(128001)}],
]) {
  test('marked card fails closed in Full: '+label, async t => {
    const f = await fixture(t,hatchCard('invalid',5000,opts),true);
    assert.equal(await f.scan(),false);
    assert.deepEqual(await f.clicks(),[]);
  });
}
test('marked short card cannot approve using an incomplete sub-scope', async t => {
  const f = await fixture(t,hatchCard('short',500,{text:'password '+body(500)}));
  assert.equal(await f.scan(),false);
  assert.deepEqual(await f.clicks(),[]);
});
