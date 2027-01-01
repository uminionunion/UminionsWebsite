import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

// Quest 25 (README 13.038): the Admin Hub and its editors moved to AdminHub.tsx, so the checks read both files (and UmiMatchView.tsx, 13.040).
const source = [
  // 13.041: the hub file plus the files moved out of it (carousels, 10,000 buttons, BroadcastView, …).
  await (await import('./hub-source.mjs')).hubSource(),
  await readFile(new URL('../../includes/uhub/src/features/profile/AdminHub.tsx', import.meta.url), 'utf8'),
  // Quest 62 (README 13.040): UmiMatch moved to its own folder.
  await readFile(new URL('../../includes/uhub/src/features/umimatch/UmiMatchView.tsx', import.meta.url), 'utf8'),
].join('\n');
const tree = ts.createSourceFile('hub.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function declaration(name) {
  let result;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === name) result = node.getText(tree);
    else ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.ok(result, `Missing declaration ${name}`);
  return `const ${result};`;
}
function compile(text, globals) {
  return vm.runInNewContext(ts.transpileModule(text, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
  } }).outputText, globals);
}
const React = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), Fragment: 'fragment' };
function nodes(node) {
  return !node || typeof node !== 'object' ? [] : Array.isArray(node)
    ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
}
function hooks() {
  const values = [], deps = [];
  let cursor = 0;
  return {
    render: callback => { cursor = 0; return callback(); },
    useState: initial => {
      const index = cursor++;
      if (!(index in values)) values[index] = typeof initial === 'function' ? initial() : initial;
      return [values[index], value => { values[index] = typeof value === 'function' ? value(values[index]) : value; }];
    },
    useRef: initial => {
      const index = cursor++;
      return values[index] ||= { current: initial };
    },
    useEffect: (callback, next) => {
      const index = cursor++;
      if (!deps[index] || next.some((value, i) => value !== deps[index][i])) {
        deps[index] = next;
        callback();
      }
    },
    useMemo: (callback, next) => {
      const index = cursor++;
      if (!deps[index] || next.some((value, i) => value !== deps[index][i])) {
        deps[index] = next;
        values[index] = callback();
      }
      return values[index];
    },
    useId: () => 'fixture',
  };
}

test('ads invoke the actual shared button dispatcher independently of the visible button page', () => {
  const events = [], errors = [], flags = { heart: false, palm: false, lion: false, microphone: false };
  const open = { millionPixel: false, gardenBux: false }; // 22.042: lib/features-open.ts stand-in (the Million-Pixel switch)
  const globals = {
    customizableButtonPage: 715, user: { id: 3, is_high_high_high_admin: 0 }, isMobile: false,
    areFeatureIconsActive: flags,
    setAreFeatureIconsActive: update => Object.assign(flags, update(flags)),
    setMobileSection: value => events.push(['mobile', value]),
    setCenterView: value => events.push(['center', value]),
    setBroadcastView: value => events.push(['broadcast', value]),
    setOpenSitePage: value => events.push(['page', value]),
    setAreProfileSurfacesOpaque: value => events.push(['opacity', value]),
    setCustomizableButtonPage: value => events.push(['buttons', value]),
    customButtonPager: { goTo: value => events.push(['buttons', value]) }, // W.011 (README-UnionWaterfall11.md): the page buttons go through the pager
    handleTopLeftButtonClick: value => events.push(['account', value]),
    setIsButton18Active: update => update(false), setIsSnakeModalOpen: value => events.push(['snake', value]),
    setIsQuadrantsModalOpen: value => events.push(['quadrants', value]),
    openRadio: tab => events.push(['radio', tab]), // 13.059: the projector (slot 15) opens UnionRadio's upload form
    onClose: () => events.push(['close hub']), // 22.071: button 25 closes the uHub before it opens umiRO
    aboutPage: { page: { enabled: false } }, termsPage: { page: { enabled: false } },
    window: { open: (...args) => events.push(['external', ...args]) }, console: { error: (...args) => errors.push(args) },
    // 13.047: lib/ban-status.ts stand-ins (not banned unless a check below says so).
    getBanState: () => banState, showBanNotice: text => events.push(['notice', text]), UMIMATCH_BAN_TEXT: 'banned from UmiMatch',
    hasNoUmiMatch: user => Number(user?.is_limited_admin) === 1, // 22.039: lib/umimatch-access.ts stand-in
    featuresOpenNow: () => open, mayUseMillionPixel: (id, o) => id === 1 || o.millionPixel, mayUseGardenBux: (id, o) => id === 1 || (Boolean(id) && o.gardenBux),
    refreshFeaturesOpen: async () => open, setIsGardenBuxOpen: value => events.push(['gardenbux', value]), setIsWaterfallOpen: value => events.push(['waterfall', value]), // README-UnionWaterfall11.md
    ownButtonPress: () => undefined, // 22.060: no button file (10,000buttons/) has its own job yet
  };
  const banState = { umimatchBanned: false };
  // 13.041: the button actions live in custom-buttons/custom-button-actions.ts (runCustomButton) and custom-button-pages.ts.
  const helpers = ['CUSTOM_BUTTON_PAGE_COUNT', 'isPreviousPageButton', 'isNextPageButton', 'pageOfButton', 'runCustomButton'].map(declaration).join('');
  const actions = compile(`${helpers}${declaration('activateCustomButton')}${declaration('activateBannerButton')}({ button: activateCustomButton, banner: activateBannerButton })`, globals);
  // 22.039 (Salem): uA (a limited admin) never opens UmiMatch, from the heart or from a banner.
  const before = globals.user;
  globals.user = { id: 10, is_limited_admin: 1 };
  actions.banner(3); actions.button(3, 1);
  assert.deepEqual(events, [], 'UmiMatch does not launch for uA');
  globals.user = before;
  actions.banner(3);
  assert.deepEqual(events, [['mobile', 'front'], ['center', 'broadcasts'], ['broadcast', 'UmiMatch#22']]);
  assert.equal(flags.heart, true);
  events.length = 0;
  actions.button(3, 1);
  assert.equal(events.at(-1)[1], 'UnionNews#14', 'Normal heart button toggles the same state back off');
  actions.banner(5);
  assert.equal(events.at(-1)[1], 'Find-a-Pantry#13');
  assert.equal(flags.heart, false);
  assert.equal(flags.lion, true);
  actions.banner(5);
  assert.equal(events.at(-1)[1], 'UnionNews#14');
  events.length = 0;
  for (const disabled of [4, 6, 9998, 9999]) actions.banner(disabled);
  assert.deepEqual(events, [], 'Ads cannot bypass disabled features or page visibility');
  actions.banner(14);
  assert.deepEqual(events, [], 'the bee stays shut while the switch is off');
  // 22.042 (Salem): the Million-Pixel switch opens the palm tree (4) and the bee (14) for everyone, banners too; the wrench is button 24.
  open.millionPixel = true; open.gardenBux = true;
  actions.banner(20); // README-UnionWaterfall11.md (v5.01.02): button 20 on page 2 = TheWaterfallButton (it was 24 in V5.01.01)
  assert.deepEqual(events.at(-1), ['waterfall', true]);
  actions.banner(4);
  assert.equal(events.at(-1)[1], 'Million-Pixel#23');
  actions.banner(4);
  assert.equal(events.at(-1)[1], 'UnionNews#14');
  actions.banner(14);
  assert.deepEqual(events.at(-1), ['gardenbux', true]);
  const eventsBefore24 = events.length;
  actions.banner(24);
  // ~~assert.deepEqual(events.at(-1), ['external', 'https://github.com/uminionunion/UminionsWebsite', '_blank', 'noopener,noreferrer']);~~
  // (out of date, umiRO 2026-12-23: Salem turned button 24 into the umiRO window, so banners to 24 open it too)
  // ~~assert.deepEqual(events.at(-1), ['umiro', true]);~~ (out of date, Salem 2026-12-25: umiRO is not part of the uHub; it opens
  // from the front page's "Play umiRO?" button, and button 24 is a plain button that opens nothing)
  assert.equal(events.length, eventsBefore24, 'a banner to button 24 opens nothing now');
  open.millionPixel = false; open.gardenBux = false;
  events.length = 0;
  globals.user = null;
  actions.banner(1);
  actions.banner(7);
  assert.deepEqual(events, [], 'Visitor Friends/Settings restrictions remain enforced');
  globals.user = { id: 1, is_high_high_high_admin: 1 };
  actions.banner(1); actions.banner(7); actions.banner(9998); actions.banner(9999); actions.banner(10000); actions.banner(2); actions.banner(18);
  assert.deepEqual(events.slice(0, 4), [['account', 'friends'], ['account', 'settings'], ['page', 'about'], ['page', 'terms']]);
  assert.equal(events[4][1], 'https://www.uminion.com');
  assert.match(events[5][1], /discussions\/13$/);
  assert.deepEqual(events[6], ['snake', true]);
  for (const invalid of [0, 10001, 1.5, '3']) actions.banner(invalid);
  assert.equal(errors.length, 4);
  // ~~onClick={() => activateCustomButton(buttonNumber)}~~ out of date (13.041): the grid moved to CustomButtonGrid.tsx.
  // ~~onActivate={slot => activateCustomButton(slot)}~~ out of date (W.011, README-UnionWaterfall11.md): it passes the page on screen.
  assert.ok(source.includes('onActivate={slot => activateCustomButton(slot, page)'));
  assert.ok(source.includes('onClick={() => p.onActivate(slot)}'));
  assert.equal((source.match(/onButtonClick=\{activateBannerButton\}/g) || []).length, 2, 'Both cover layouts use the same action');
  // Final lag batch (2026-12-12): the bottom promo is its own component and calls the same dispatcher through a ref.
  // ~~activateBannerButton(activeBottomPromo.button_number)~~ out of date.
  assert.ok(source.includes('onButtonRef.current(activeBottomPromo.button_number)'));
  assert.ok(source.includes('activateBannerButtonRef.current = activateBannerButton;'));
  // 13.047 (Salem): a member removed from UmiMatch gets the notice instead of UmiMatch; the other features still open.
  events.length = 0; Object.assign(flags, { heart: false, palm: false, lion: false });
  banState.umimatchBanned = true;
  actions.banner(3);
  assert.deepEqual(events, [['notice', 'banned from UmiMatch']], 'UmiMatch does not open for a removed member');
  actions.banner(5);
  assert.equal(events.at(-1)[1], 'Find-a-Pantry#13', 'the rest of the uHub still works');
  banState.umimatchBanned = false;
  // 22.060: a button file's own job (export const press) goes first, after the switched-off rules.
  events.length = 0;
  globals.ownButtonPress = n => (n === 13 ? () => { events.push(['own', 13]); return true; } : undefined);
  actions.banner(13);
  assert.deepEqual(events, [['own', 13]], 'the button file handled it; the shared link did not open');
  globals.ownButtonPress = () => undefined;
});

test('cover starts with the personal cover, then the pantry image opens button 5', () => {
  const h = hooks(), clicks = [], registered = [];
  const items = [{ image_url: '/default.jpg' }, { image_url: '/blue.jpg', button_number: 5 }];
  const render = compile(`${declaration('ManagedCoverImageSlot')} ManagedCoverImageSlot`, {
    ...h, React, defaultCoverImageUrl: '/default.jpg',
    useManagedCarouselItems: () => ({ items }),
    useQueuedImageSlot: options => { registered.push(options); return true; },
    QueuedImage: 'image', IMAGE_LOAD_PRIORITY: { critical: 0 }, pictureAsset: url => url,
  });
  const props = { userCoverUrl: '/personal.jpg', opacity: 1, fallbackToDefault: false, onButtonClick: number => clicks.push(number) };
  let result = h.render(() => render(props));
  assert.equal(result.type, 'image');
  assert.equal(result.props.src, '/personal.jpg');
  assert.ok(result.props.className.includes('object-contain'), 'Personal covers retain their original fitting');
  assert.equal(registered[0].firstNextIndex, 1);
  registered[0].setIndex(1);
  result = h.render(() => render(props));
  assert.equal(result.type, 'button');
  assert.equal(result.props['aria-label'], 'Open button 5');
  result.props.onClick();
  assert.deepEqual(clicks, [5]);
  assert.equal(nodes(result).find(node => node.type === 'image').props.src, '/blue.jpg');
  assert.ok(nodes(result).find(node => node.type === 'image').props.className.includes('object-cover'), 'Saved top banners retain their original full-slot crop');
});

test('bottom banner row is 2.5x taller (40px to 100px) while keeping width limits and cover fitting', () => {
  const linked = source.slice(source.indexOf('? <button type="button" className={`uhub-banner-action relative h-[100px]'));
  const image = linked.slice(0, linked.indexOf('</button>'));
  assert.ok(image.includes("activeBottomPromo.title ? 'max-w-[50%]' : 'w-full max-w-none'"));
  assert.ok(image.includes("'h-[100px] max-w-full rounded object-cover' : 'h-[100px] w-full max-w-none rounded object-cover'"));
  assert.ok(!image.includes('object-contain'));
  assert.ok(!image.includes("'w-1/2'"));
  assert.ok(source.includes('<div className="flex h-[100px] w-full items-center justify-center gap-2 px-9">'));
  assert.ok(!/activeBottomPromo[^\n]*\bh-10\b/.test(source), 'No bottom banner element keeps the old 40px height');
  assert.ok(source.includes('id="MainUhubFeatureV001ForMyProfileSettingsTopMiddleSection" className="md:w-2/5 h-32 md:h-40 '), 'Desktop top banner stays 160px');
});

test('mobile cover appends bottom banner images after the top entries and plays them in order', () => {
  const h = hooks(), clicks = [], registered = [];
  const items = [{ image_url: '/top-a.jpg' }, { image_url: '/blue.jpg', button_number: 5 }];
  const bottom = [{ image_url: '/red.jpg', button_number: 3 }, { image_url: '/bottom-b.jpg' }];
  const render = compile(`${declaration('ManagedCoverImageSlot')} ManagedCoverImageSlot`, {
    ...h, React, defaultCoverImageUrl: '/default.jpg',
    useManagedCarouselItems: () => ({ items }),
    useQueuedImageSlot: options => { registered.push(options); return true; },
    QueuedImage: 'image', IMAGE_LOAD_PRIORITY: { critical: 0 }, pictureAsset: url => url,
  });
  const props = { userCoverUrl: null, opacity: 1, fallbackToDefault: true, onButtonClick: number => clicks.push(number), appendedItems: bottom };
  h.render(() => render(props));
  assert.deepEqual([...registered[0].urls], ['/top-a.jpg', '/blue.jpg', '/red.jpg', '/bottom-b.jpg']);
  assert.equal(registered[0].sequential, true);
  registered[0].setIndex(2);
  const result = h.render(() => render(props));
  assert.equal(result.props['aria-label'], 'Open button 3');
  result.props.onClick();
  assert.deepEqual(clicks, [3]);
  registered.length = 0;
  h.render(() => render({ ...props, appendedItems: undefined }));
  assert.equal(registered[0].sequential, false, 'Desktop cover keeps random rotation');
  // 13.056: Advertise-downBottom off drops the bottom images from the phone cover; Advertise-upTop off freezes the cover.
  // ~~appendedItems={mobileBottomBannerItems}~~ / ~~… onButtonClick={activateBannerButton} />}~~ (out of date)
  // 13.058 (Salem E): ~~appendedItems={siteSettings.advertiseDownBottom ? mobileBottomBannerItems : undefined}~~ (out of date): the phone has
  // its own upTop switch and its own extra banners, then the bottom banner's pictures (still only with downBottom on).
  assert.ok(source.includes('appendedItems={mobileTopBannerItems} frozen={!siteSettings.advertiseUpTopMobile} />'));
  assert.ok(source.includes('...(siteSettings.advertiseDownBottom ? mobileBottomBannerItems : [])'));
  assert.ok(source.includes('{!isMobile && <CoverImageRotator userCoverUrl={user?.cover_photo_url || null} opacity={areProfileSurfacesOpaque ? 1 : 0.5} onButtonClick={activateBannerButton} frozen={!siteSettings.advertiseUpTop} />}'));
});

// Final lag batch (2026-12-12): the rotation hook was rewritten (own timer per carousel, random start offset, no flushSync
// hide/show, startTransition switch). These two tests check the same intentions against the new hook.
function rotationContext(h, timers, extra = {}) {
  return {
    exports: {},
    require: name => name === 'react' ? { ...h, startTransition: callback => callback() }
      : name === './picture-assets' ? { pictureAsset: url => url }
      : { IMAGE_LOAD_PRIORITY: { carousel: 1 }, preloadQueuedImage: extra.preload || (async () => {}) },
    window: { setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; }, clearTimeout: () => {} },
    document: { hidden: false },
    Math: Object.assign(Object.create(Math), { random: () => 0.99 }),
  };
}
const nextStep = timers => { const timer = timers.filter(entry => entry.delay >= 5000).at(-1); timers.splice(timers.indexOf(timer), 1); return timer; };

test('sequential rotation walks top then bottom entries and loops', async () => {
  const rotationSource = await readFile(new URL('../../includes/uhub/src/lib/carousel-rotation-queue.ts', import.meta.url), 'utf8');
  const h = hooks(), timers = [], moves = [];
  const context = rotationContext(h, timers);
  compile(rotationSource, context);
  let index = 0;
  const options = { carouselId: 'cover', urls: ['/t1.jpg', '/t2.jpg', '/b1.jpg'], firstNextIndex: 1, sequential: true, setIndex: next => { moves.push(next); index = next; } };
  for (let step = 0; step < 4; step++) {
    h.render(() => context.exports.useQueuedImageSlot({ ...options, index }));
    await nextStep(timers).callback();
  }
  assert.deepEqual(moves, [1, 2, 0, 1]);
});

test('on mobile, banner features replace the MemeBox until closed, then it restarts on a random unseen entry', async () => {
  assert.ok(source.includes("const MOBILE_MEMEBOX_REPLACEMENT_VIEWS = ['UmiMatch#22', 'Find-a-Pantry#13', 'Million-Pixel#23', 'Beta-Button-10,011'];"));
  assert.ok(source.includes("renderTheMemeBox(broadcasts['UnionNews#14'], { randomStart: (isMobile && memeBoxReplacedByFeatureRef.current) || memeBoxRandomAfterCartRef.current });"));
  assert.ok(source.includes('isOpen && !isDesktopCartOpen && centerView === \'broadcasts\''), 'The desktop Main Cart replaces the MemeBox while open');
  assert.match(source, /<div className="mb-2 flex justify-end">\s*<Button[^>]*size="icon" className="uhub-mobile-memebox-return" aria-label="Close &amp; back to MemeBox"[\s\S]{0,260}><X className="h-4 w-4" \/><\/Button>/, 'The return control is an X-only button at the top right');
  const renderer = await readFile(new URL('../../includes/uhub/src/TheMemeBoxRenderer.tsx', import.meta.url), 'utf8');
  assert.ok(renderer.includes('showExternalUploadButton hideFooter randomStart={randomStart}'));
  const memeBox = await readFile(new URL('../../includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx', import.meta.url), 'utf8');
  assert.ok(memeBox.includes('const mainMemeBoxShownPostIds = new Set();'));
  assert.ok(memeBox.includes('filteredPosts.filter((post) => !mainMemeBoxShownPostIds.has(post.id))'));
});

test('Up and Down editors persist, change and clear optional button associations', async () => {
  for (const slot of ['cover', 'bottom']) {
    const h = hooks(), saved = [], alerts = [];
    const render = compile(`${declaration('ManagedCarouselAdminModal')} ManagedCarouselAdminModal`, {
      ...h, React, Button: 'button', FormData, CustomEvent: class {},
      getManagedCarouselLimit: () => 10, parseCaptionStyle: () => ({}), normalizeCaptionUrl: value => value,
      isAcceptedCaptionUrl: () => true, alert: message => alerts.push(message),
      window: { dispatchEvent() {} },
      fetch: async (url, options) => {
        if (options?.method === 'POST') saved.push(JSON.parse(options.body.get('items')));
        return { ok: true, json: async () => ({ items: [{ id: 1, image_url: '/ad.jpg', button_number: 3 }] }) };
      },
    });
    const draw = () => h.render(() => render({ slot, onClose() {} }));
    draw();
    await new Promise(resolve => setImmediate(resolve));
    let result = draw();
    let numberInput = nodes(result).find(node => node.type === 'input' && node.props.type === 'number');
    assert.equal(numberInput.props.value, 3);
    assert.equal(numberInput.props.min, 1);
    assert.equal(numberInput.props.max, 10000);
    numberInput.props.onChange({ target: { value: '10000' } });
    result = draw();
    await nodes(result).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(saved[0][0].button_number, 10000);
    numberInput = nodes(result).find(node => node.type === 'input' && node.props.type === 'number');
    numberInput.props.onChange({ target: { value: '10001' } });
    await nodes(draw()).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(saved.length, 1);
    assert.equal(alerts.length, 1);
    const choice = nodes(draw()).find(node => node.type === 'label' && nodes(node).some(child => child.type === 'input' && child.props.type === 'checkbox') && JSON.stringify(node).includes('Would you like'));
    nodes(choice).find(node => node.type === 'input').props.onChange({ target: { checked: false } });
    result = draw();
    assert.ok(!nodes(result).some(node => node.type === 'input' && node.props.type === 'number' && node.props.max === 10000));
    await nodes(result).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(saved[1][0].button_number, null);
  }
});

test('shared rotation prioritizes the first cover change once, then resumes random choices at unchanged timing', async () => {
  const rotationSource = await readFile(new URL('../../includes/uhub/src/lib/carousel-rotation-queue.ts', import.meta.url), 'utf8');
  const h = hooks(), timers = [], loads = [], moves = [];
  let latest;
  const context = rotationContext(h, timers, { preload: async src => loads.push(src) });
  compile(rotationSource, context);
  const options = { carouselId: 'cover', urls: ['/cover.jpg', '/blue.jpg', '/other.jpg'], index: 0,
    firstNextIndex: 1, setIndex: index => { moves.push(index); latest = index; } };
  const visible = h.render(() => context.exports.useQueuedImageSlot(options));
  assert.equal(visible, true, 'The picture is never hidden between switches any more');
  assert.ok(timers[0].delay >= 5000 && timers[0].delay < 10000, 'First switch after 5 s plus a random offset');
  await nextStep(timers).callback();
  assert.deepEqual(moves, [1]);
  assert.deepEqual(loads, ['/blue.jpg']);
  h.render(() => context.exports.useQueuedImageSlot({ ...options, index: latest }));
  await nextStep(timers).callback();
  assert.deepEqual(moves, [1, 2], 'Second change is random, not pinned to the pantry');
  h.render(() => context.exports.useQueuedImageSlot({ ...options, index: latest, paused: true }));
  await nextStep(timers).callback();
  assert.deepEqual(moves, [1, 2], 'Paused carousels still skip their normal scheduled visit');
  h.render(() => context.exports.useQueuedImageSlot({ ...options, index: 0, urls: ['/new.jpg', '/new-blue.jpg'] }));
  await nextStep(timers).callback();
  assert.equal(loads.at(-1), '/new-blue.jpg', 'A new saved image collection gets its own first transition');
  assert.ok(timers.every(timer => timer.delay === 4000 || (timer.delay >= 5000 && timer.delay < 10000)));
  assert.ok(!rotationSource.includes('flushSync('), 'No forced synchronous redraws');
});

test('mobile cover overlay lets taps reach linked banner images', async () => {
  const css = await readFile(new URL('../../includes/uhub/src/index.css', import.meta.url), 'utf8');
  assert.match(css, /\.uhub-mobile-cover::after \{[^}]*pointer-events: none;/, 'The decorative ::after layer must not block banner taps on mobile');
});

test('30BKG admin button edits uHome-Hub titles and backgrounds', () => {
  assert.equal((source.match(/<UHomeHubButtonsAdminButton( small)? \/>/g) || []).length, 1, '30BKG lives in the Admin Hub');
  assert.match(source, /backgroundColor: '#FFDAB9', color: '#0B1F4D' \}\}[\s\S]{0,200}>30BKG<\/Button>/, '30BKG is peach with dark blue text');
  assert.match(source, /<span className="truncate">\{hubTitle \|\| hubLabel\}<\/span>/, 'Blank titles keep the #NN label');
  assert.match(source, /hubButton\?\.image_url \? \{ backgroundImage:/, 'Saved background images show on the hub buttons');
});

test('Admin Hub holds every admin editor button and opens from the top-left quadrant', () => {
  const hub = declaration('AdminHubModal');
  for (const label of ['>Add Images?</Button>', '>L</Button>', '>C</Button>', '>R</Button>', '>Up</Button>', '>Down</Button>', '{welcomeButton}', '<UHomeHubButtonsAdminButton />']) {
    assert.ok(hub.includes(label), `Admin Hub contains ${label}`);
  }
  for (const slot of ['left', 'center', 'right', 'cover', 'bottom']) assert.ok(hub.includes(`onOpenManagedCarouselAdmin('${slot}')`));
  assert.ok(hub.includes('uhub-admin-button-row flex min-w-0 flex-wrap'), 'Admin Hub buttons wrap on narrow screens');
  assert.ok(!/onOpenManagedCarouselAdmin\('left'\)/.test(declaration('BroadcastView')), 'Broadcast rows no longer carry the admin buttons');
  // ~~isAdmin~~ (22.034: canAdminHub, so uA's Traffic + Admin Hub buttons fit too)
  assert.match(source, /canAdminHub \? 'uhub-top-left-admin md:grid-rows-3 md:gap-1' : 'md:grid-rows-2'/, 'Admins get a third quadrant row in the same height');
  // ~~Admin Coming Soon (disabled) in the sixth slot~~ — out of date (13.042 round 2, Salem): the TrafficButton took that slot.
  assert.match(source, /\{canAdminHub && <>[^\n]*\n\s*<AdminHubButton[^>]*onClick=\{\(\) => setIsAdminHubOpen\(true\)\} \/>[\s\S]{0,200}\{canTraffic && <TrafficButton onClick=\{\(\) => setIsTrafficOpen\(true\)\} \/>\}/); // 22.034 (~~isAdmin~~)
  assert.ok(source.includes('<AdminHubButton className="text-xs h-8" onClick={onOpenAdminHub} />'), 'Mobile admins reach the Admin Hub from the front page');
  assert.match(source, /\{canAdminHub && isAdminHubOpen && \( \/\* 22\.034: ~~is_high_high_high_admin === 1~~ \*\/\s*<React\.Suspense fallback=\{null\}>\s*<AdminHubModal\s*limited=\{!isAdmin\}[^\n]*\n\s*welcomeButton=\{<WelcomeTitleButton fallback=\{broadcasts\['UnionNews#14'\]\.description\} \/>\}/);
});

test('logged-out UmiMatch prompt is centered with the new wording', () => {
  assert.ok(source.includes('flex h-full min-h-[50vh] items-center justify-center p-6 text-center text-muted-foreground">Log-in or SignUp to use UmiMatch</div>'));
});

test('mobile Pantry Finder puts actions in one row and Find a / Country / States side by side', async () => {
  const feature = await readFile(new URL('../../includes/pantry-finder/src/pages/pantry-feature/the-food-pantry-feature.tsx', import.meta.url), 'utf8');
  const view = await readFile(new URL('../../includes/pantry-finder/src/pages/pantry-feature/find-pantry-view.tsx', import.meta.url), 'utf8');
  assert.ok(feature.includes('pantry-finder-actions grid grid-cols-3 gap-2 md:flex md:flex-col md:gap-3'));
  assert.ok(feature.includes('grid grid-cols-1 gap-2 border-b p-2 md:grid-cols-[26%_74%]'));
  assert.ok(view.includes('pantry-finder-filters grid grid-cols-3 gap-2 md:grid-cols-[1.35fr_0.9fr_0.9fr]'));
  assert.ok(view.includes('grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3'), 'Find a: is a vertical list on mobile and 2x2 on desktop');
});

test('mobile anvils alternate with the heart and lion buttons, feature first', () => {
  const h = hooks();
  const timers = [];
  const useSlot = compile(`${declaration('useAlternatingFeatureSlot')} useAlternatingFeatureSlot`, {
    ...h, window: { setInterval: (callback, delay) => { timers.push({ callback, delay }); return timers.length; }, clearInterval: () => {} },
  });
  assert.equal(h.render(() => useSlot(6700, true)), true, 'The feature button shows first');
  assert.equal(timers[0].delay, 6700);
  timers[0].callback();
  assert.equal(h.render(() => useSlot(6700, true)), false, 'Then Coming Soon');
  timers[0].callback();
  assert.equal(h.render(() => useSlot(6700, true)), true, 'Then the feature again');
  assert.ok(source.includes('const MOBILE_TOP_ANVIL_ROTATE_MS = 6700;'));
  assert.ok(source.includes('const MOBILE_BOTTOM_ANVIL_ROTATE_MS = 7600;'));
  assert.ok(source.includes("style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} onClick={() => activateBannerButton(3)}><Heart fill=\"currentColor\" />"));
  assert.ok(source.includes("style={{ backgroundColor: '#2563eb', borderColor: '#2563eb', color: '#ffffff' }} onClick={() => activateBannerButton(5)}><span className=\"uhub-mobile-lion-icon\" aria-hidden=\"true\">𓃮</span>"));
});
