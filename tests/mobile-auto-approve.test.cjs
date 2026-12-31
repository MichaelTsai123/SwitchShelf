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
// Fixtures use the DOM contract observed in muse-auto-approve-android,
// plus the user's sanitized desktop card/group structure. No private API.
const markedAttrs = 'data-testid="hatch-inline-approval-card" data-hatch-approval-surface="panel"';
const nativeCard = (id, n, opts = {}) => card(id, n, {
  attrs: markedAttrs, ...opts
}).replace('id="'+id+'-yes"', 'id="'+id+'-yes" data-hatch-approval-primary-action="true"');
const detailControls = '<div role="button" aria-expanded="true" aria-controls="details">Code details and content preview</div><div id="details">' +
  '<button aria-label="Copy">Copy</button>'.repeat(24) + '</div>';
for (const [title, yes, no] of [
  ['Allow nekomata to perform this action on your GitHub account?', 'Allow', 'Deny'],
  ['允許貓宮又奈在你的 GitHub 帳號執行這項操作？', '允許', '拒絕'],
  ['允許阿芙在 Cloudflare 中執行 Cloudflare API 程式碼？', '允許', '拒絕'],
  ['Allow Muse to use a new connected service?', 'Allow', 'Deny'],
]) {
  test('native expanded: '+title, async t => {
    const f = await fixture(t, '<div role="dialog"><button>核可工具</button>' +
      nativeCard('actual', 5500, {title, yes, no, extra:detailControls}) +
      '<button>Review history</button></div>');
    assert.equal(await f.pending(), true);
    assert.equal(await f.scan(), true);
    assert.deepEqual(await f.clicks(), ['actual-yes']);
  });
}
test('native group does not require data-maa attributes or hardcoded provider', async t => {
  const f = await fixture(t, nativeCard('group', 5500, {
    title: '允許代理人在新服務中執行這項操作？', yes: '允許', no: '拒絕',
    attrs: 'role="group" data-hatch-single-approval data-hatch-approval-surface="panel"', extra:detailControls
  }));
  assert.equal(await f.scan(), true);
  assert.deepEqual(await f.clicks(), ['group-yes']);
});
test('native exact card without primary marker still requires unique pair', async t => {
  const f = await fixture(t, card('mark', 5000, { attrs:markedAttrs, extra:detailControls }));
  assert.equal(await f.scan(), true);
  assert.deepEqual(await f.clicks(), ['mark-yes']);
});
test('multiple independently marked cards are evaluated separately in both modes', async t => {
  const f = await fixture(t, '<div role="dialog"><button>核可工具</button>' +
    nativeCard('risk', 6000,{text:body(6000)+' password'}) +
    nativeCard('safe', 4500,{extra:detailControls}) + '</div>');
  assert.equal(await f.scan(), true);
  assert.deepEqual(await f.clicks(), ['safe-yes']);
  await f.mode(true,true);
  assert.equal(await f.scan(1400),true);
  assert.deepEqual(await f.clicks(), ['safe-yes','risk-yes']);
});
for (const [name, options] of [
  ['two once actions', {extra:'<button>Approve</button>'}],
  ['permanent option', {extra:'<button>Always allow</button>'}],
  ['permanent primary', {yes:'Always allow'}],
  ['unknown primary', {yes:'Submit'}],
  ['second deny', {extra:'<button>Reject</button>'}],
  ['form', {extra:'<input type="text">'}],
  ['no denial', {no:'Other'}],
  ['contradictory aria', {extra:'<button aria-label="Always allow">Copy</button>'}],
  ['disabled alternative', {extra:'<button disabled>Approve</button>'}],
  ['known hidden duplicate', {attrs:markedAttrs+' data-hatch-background-approval-surface="true"'}],
  ['oversized', {text:body(128000)}],
]) {
  test('native rejects '+name+' even in Full', async t => {
    const f = await fixture(t, nativeCard('unsafe', 5000,options),true);
    assert.equal(await f.scan(),false);
    assert.deepEqual(await f.clicks(),[]);
  });
}
for (const word of ['payment','password','api key','send an email','delete the file','sudo command','100 USD','access token','$','付款','密碼']) {
  test('native Filtered preserves blocked term '+word, async t => {
    const f = await fixture(t, nativeCard('risk', 5500,{text:body(5500)+' '+word,extra:detailControls}));
    assert.equal(await f.scan(),false);
    assert.equal(await f.pending(),true);
  });
}
test('native Filtered scans hidden details even on short cards', async t => {
  const f = await fixture(t, nativeCard('risk', 500,{hidden:'<div style="display:none"> password </div>'}));
  assert.equal(await f.scan(),false);
  assert.equal(await f.pending(),true);
});
test('native form cannot evade validation through nested tiny ancestor', async t => {
  const f = await fixture(t, '<div role="dialog">'+nativeCard('risk',500,{extra:'<input type="text">'})+'</div>',true);
  assert.equal(await f.scan(),false);
});
test('hidden ancestor cannot be clicked even if WebView has no geometry', async t => {
  const f = await fixture(t, '<div aria-hidden="true">'+nativeCard('hidden',5000)+'</div>',true);
  await f.page.evaluate(()=>{Object.defineProperty(window,'innerWidth',{value:0,configurable:true});});
  assert.equal(await f.scan(),false);
});
test('identical nested marker wrappers are accepted as one card', async t => {
  const f = await fixture(t, '<div '+markedAttrs+'>'+nativeCard('nested',5000,{attrs:'role="group" data-hatch-single-approval data-hatch-approval-surface="panel"'})+'</div>');
  assert.equal(await f.scan(),true);
  assert.deepEqual(await f.clicks(),['nested-yes']);
});
test('nested batch with shared context stays manual until independently understood', async t => {
  const f = await fixture(t, '<div '+markedAttrs+'><p>password</p>'+nativeCard('nested',5000)+'</div>',true);
  assert.equal(await f.scan(),false);
  assert.deepEqual(await f.clicks(),[]);
});
test('native card with no body cannot approve', async t => {
  const f = await fixture(t, '<div '+markedAttrs+'><button>Allow</button> <button>Deny</button></div>',true);
  assert.equal(await f.scan(),false);
});
test('native diagnostic exposes reason and counts only', async t => {
  const f = await fixture(t,nativeCard('risk',5000,{text:body(5000)+' password privatepayload'}));
  await f.page.evaluate(()=>{window.__museAutoApproveDiagnostics=true;});
  assert.equal(await f.scan(),false);
  const entries = await f.page.evaluate(()=>window.__museAutoApproveLog);
  assert.ok(entries.some(e=>/^Skip native-danger c=\d+ b=\d+ f$/.test(e.label)));
  assert.ok(!JSON.stringify(entries).includes('privatepayload'));
});

// Native V3: only dismiss the same visible sheet after it drains.
// The fixture removes cards in response to a dispatched approval;
// this models successful DOM transition, not a real server response.
const reviewSheet = (cards, close = '<button id="dismiss" aria-label="Close">Close</button>', attrs = 'role="dialog"') =>
  '<div id="review-sheet" '+attrs+'>'+close+'<div id="pending-section"><h2 id="pending-title">需要檢閱</h2>'+cards+
  '</div><h2 id="approval-history">核可紀錄</h2></div>';
const removeApproved = async f => f.page.evaluate(() => {
  document.addEventListener('click', e => {
    if (e.target.id.endsWith('-yes')) {
      e.target.closest('section').remove();
      if (!document.querySelector('[data-testid="hatch-inline-approval-card"]')) document.getElementById('pending-title')?.remove();
    }
    if (e.target.id==='dismiss' || e.target.id==='toggle') document.getElementById('review-sheet')?.remove();
  });
});
const settle = async f => { await f.scan(750); await f.scan(1200); };
test('completed user-opened native sheet closes only after stable empty history', async t => {
  const f = await fixture(t,reviewSheet(nativeCard('first',5000)));
  await removeApproved(f);
  assert.equal(await f.scan(),true);
  assert.deepEqual(await f.clicks(),['first-yes']);
  await f.scan(750);assert.deepEqual(await f.clicks(),['first-yes']);
  await f.scan(1200);assert.deepEqual(await f.clicks(),['first-yes','dismiss']);
  await f.scan(2000);assert.deepEqual(await f.clicks(),['first-yes','dismiss']);
});
test('native V3 drains two independent requests before collapse', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('first',5000)+nativeCard('second',6000)));
  await removeApproved(f);
  assert.equal(await f.scan(),true);
  assert.equal(await f.scan(750),true);
  assert.deepEqual(await f.clicks(),['first-yes','second-yes']);
  await settle(f);
  assert.deepEqual(await f.clicks(),['first-yes','second-yes','dismiss']);
});
test('manual Filtered card stays visible even after another request is allowed', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('safe',500)+nativeCard('risk',5000,{text:body(5000)+' password'})));
  await removeApproved(f);
  assert.equal(await f.scan(),true);
  await settle(f);await f.scan(16000);
  assert.deepEqual(await f.clicks(),['safe-yes']);
});
test('an unresolved card, including disabled decision buttons, never dismisses', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('safe',500)+nativeCard('hold',5000,{extra:'<button disabled>Approve</button>'})));
  await removeApproved(f);
  assert.equal(await f.scan(),true);
  await settle(f);await f.scan(16000);
  assert.deepEqual(await f.clicks(),['safe-yes']);
});
test('a newly arrived request resets the quiet interval', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('first',5000)));
  await removeApproved(f);
  assert.equal(await f.scan(),true);
  await f.scan(750);
  await f.page.evaluate(markup=>{document.getElementById('pending-section').innerHTML='<h2 id="pending-title">需要檢閱</h2>'+markup;},nativeCard('second',5000));
  assert.equal(await f.scan(1200),true);
  assert.deepEqual(await f.clicks(),['first-yes','second-yes']);
  await settle(f);assert.deepEqual(await f.clicks(),['first-yes','second-yes','dismiss']);
});
test('no approval dispatch means no dismissal even with only history', async t => {
  const f=await fixture(t,reviewSheet(''));
  await f.page.evaluate(()=>document.getElementById('pending-title')?.remove());
  await settle(f);assert.deepEqual(await f.clicks(),[]);
});
test('off cancels a pending close', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('first',5000)));
  await removeApproved(f); await f.scan();
  await f.mode(false,false);
  await settle(f);await f.mode(true,false);await settle(f);
  assert.deepEqual(await f.clicks(),['first-yes']);
});
test('sheet cannot dismiss a different modal or click an unrelated Close', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('first',5000), '')+'<div id="other" role="dialog"><button id="other-close">Close</button></div>');
  await removeApproved(f);
  await f.scan();await settle(f);
  assert.deepEqual(await f.clicks(),['first-yes']);
});
test('missing completion evidence does not dismiss', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('first',5000)));
  await removeApproved(f);await f.page.evaluate(()=>document.getElementById('approval-history').remove());
  await f.scan();await settle(f);await f.scan(16000);
  assert.deepEqual(await f.clicks(),['first-yes']);
});
test('verified exact expanded toggle for the same sheet can close it', async t => {
  const f=await fixture(t,'<button id="toggle" aria-controls="review-sheet" aria-expanded="true">核可</button>'+reviewSheet(nativeCard('first',5000),''));
  await removeApproved(f);await f.scan();await settle(f);
  assert.deepEqual(await f.clicks(),['first-yes','toggle']);
});
test('no close or toggle: request one Escape only on the isolated sheet', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('first',5000),'','role="dialog" data-vaul-drawer'));
  await removeApproved(f);
  await f.page.evaluate(()=>{
    const sheet=document.getElementById('review-sheet');
    window.escapes=[];
    if (typeof sheet.addEventListener==='function') sheet.addEventListener('keydown',e=>{if(e.key==='Escape')window.escapes.push(e.key);});
    else {
      window.KeyboardEvent=function(type,params){Object.assign(this,params,{type});};
      sheet.dispatchEvent=e=>{if(e.key==='Escape')window.escapes.push(e.key);};
    }
  });
  await f.scan();await settle(f);await f.scan(2500);
  assert.deepEqual(await f.clicks(),['first-yes']);
  assert.deepEqual(await f.page.evaluate(()=>window.escapes),['Escape']);
});
test('two competing close controls fail closed', async t => {
  const f=await fixture(t,reviewSheet(nativeCard('first',5000),'<button id="a">Close</button><button id="b">Dismiss</button>'));
  await removeApproved(f);await f.scan();await settle(f);
  assert.deepEqual(await f.clicks(),['first-yes']);
});
