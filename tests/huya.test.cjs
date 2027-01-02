// node --test tests/huya.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../huya/huyaex.user.js'), 'utf8');

function boot({ pathname = '/room-alias', settings = {}, theater = false } = {}) {
    const handlers = {}, styles = [], intervals = new Set();
    let now = 0;
    const video = { readyState: 0, volume: 0.5, muted: true, parentElement: {},
        removeAttribute() {}, style: { removeProperty() {} } };
    const button = {
        clicks: 0,
        classList: { contains: name => name === (theater ? 'player-narrowpage' : 'player-fullpage-btn') },
        click() { button.clicks++; theater = !theater; },
    };
    const close = { clicks: 0, visible: false, getClientRects: () => close.visible ? [1] : [],
        click() { close.clicks++; close.visible = false; } };
    const items = [];
    const preroll = { button: null, preview: null };
    let notify = () => {};
    const player = {
        closest: () => null,
        querySelector(selector) {
            if (selector === ':is(.pre-ab-new-wrap, .pre-ab-wrap) .ab-skip-group > .ab-skip') return preroll.button;
            if (selector === '#pre-ab-video') return preroll.preview;
            if (selector.includes('#hy-video')) return video;
            if (selector === '#player-fullpage-btn') return button;
            return null;
        },
        querySelectorAll(selector) {
            if (selector.includes('player-live-recommend-card-countdown')) return [close];
            return selector === '.player-videotype-list > li' ? items : [];
        },
    };
    const document = {
        head: { appendChild: node => styles.push(node.textContent) },
        body: { matches: selector => theater && selector.includes('.mode-page-theater') },
        createElement: () => ({}),
        addEventListener: (name, fn) => { handlers[name] = fn; },
        getElementById: id => id === 'liveRoomObj' ? player : null,
    };
    vm.runInNewContext(source, {
        document, window: { addEventListener: document.addEventListener }, location: { pathname },
        AbortController, MutationObserver: class {
            constructor(callback) { this.callback = callback; }
            observe(target) { if (target === player) notify = this.callback; }
            disconnect() { if (notify === this.callback) notify = () => {}; }
        },
        ResizeObserver: class { observe() {} disconnect() {} },
        MouseEvent: class { constructor(type) { this.type = type; } },
        GM_getValue: (k, d) => settings[k] ?? (k === 'barrageResize.enabled' ? false : d),
        GM_setValue() {}, GM_registerMenuCommand: (title, fn) => { handlers[title] = fn; },
        Date: { now: () => now },
        setInterval(fn) { intervals.add(fn); return fn; }, clearInterval: fn => intervals.delete(fn),
    });
    function addQuality(textContent, { locked = false, active = false, disabled = false } = {}) {
        const option = { textContent, active, clicks: 0, matches: () => disabled,
            querySelector: selector => locked && selector === '.bitrate-right-btn',
            classList: { contains: name => name === 'on' && option.active },
            click() { option.clicks++; } };
        items.push(option);
        return option;
    }
    return { styles, intervals, handlers, button, close, video, addQuality, preroll, notify: () => notify(),
        exit() { theater = false; },
        tick() { now += 1000; for (const fn of intervals) fn(); } };
}

test('HuyaEx 只进入一次剧场模式，手动退出后不恢复', () => {
    for (const theater of [false, true]) {
        const room = boot({ theater });
        assert.equal(typeof room.handlers['HuyaEx 设置'], 'function');
        room.tick();
        room.exit();
        room.tick();
        assert.equal(room.button.clicks, theater ? 0 : 1);
    }
});

test('画质等待视频就绪，跳过自动、受限和禁用档，手动选择优先', () => {
    const room = boot();
    const skip = [room.addQuality('自动(超清)'), room.addQuality('4K', { locked: true }),
        room.addQuality('2K 请先登录'), room.addQuality('蓝光10M', { disabled: true })];
    const best = room.addQuality('超清');
    room.addQuality('流畅', { active: true });
    room.tick();
    assert.equal(best.clicks, 0);
    room.video.readyState = 4;
    room.tick();
    assert.equal(best.clicks, 1);
    best.active = true;
    for (let i = 0; i < 5; i++) room.tick();
    assert.equal(best.clicks, 1);
    best.active = false;
    room.tick();
    assert.equal(best.clicks, 2);
    room.handlers.click({ isTrusted: true, target: { closest: s => s.includes('videotype') || s === '#liveRoomObj' } });
    for (let i = 0; i < 20; i++) room.tick();
    assert.equal(best.clicks, 2);
    assert.ok(skip.every(item => !item.clicks));
});

test('已有更高画质不降档，失败最多点击五次，离页清理', () => {
    const room = boot();
    room.video.readyState = 4;
    const vip = room.addQuality('蓝光', { locked: true, active: true });
    const available = room.addQuality('超清');
    room.tick();
    assert.equal(available.clicks, 0);
    vip.active = false;
    for (let i = 0; i < 40; i++) room.tick();
    assert.equal(available.clicks, 5);
    room.handlers.pagehide({ persisted: false });
    assert.equal(room.intervals.size, 0);
});

test('滚轮通过虎牙滑条同步百分比，保留页面滚动和缩放', () => {
    const { handlers, video } = boot();
    const slider = {
        getBoundingClientRect: () => ({ left: 10, top: 100, height: 12 }),
        dispatchEvent(e) {
            if (e.type === 'mousedown') video.volume = Math.floor((e.offsetX - 4) / 83 * 100) / 100;
        },
    };
    const bar = { querySelector: () => slider, closest: () => ({ querySelector: () => video }) };
    const target = { closest: () => ({ closest: () => bar }) };
    function wheel(deltaY, extra) {
        let prevented = false;
        handlers.wheel({ deltaY, target, preventDefault() { prevented = true; }, stopPropagation() {}, ...extra });
        return prevented;
    }
    assert.equal(wheel(0), false);
    assert.equal(wheel(1, { target: {} }), false);
    assert.equal(wheel(-1, { metaKey: true }), false);
    assert.equal(wheel(-1, { ctrlKey: true }), false);
    assert.equal(wheel(-1), true);
    assert.equal(video.volume, 0.55);
    assert.equal(video.muted, false);
    for (let i = 0; i < 25; i++) wheel(-1);
    assert.equal(video.volume, 1);
    for (let i = 0; i < 25; i++) wheel(1);
    assert.equal(video.volume, 0);
});

test('只关闭可见的下播推荐，简洁模式可独立关闭', () => {
    const room = boot({ settings: { 'simpleMode.enabled': false } });
    room.tick();
    assert.equal(room.close.clicks, 0);
    room.close.visible = true;
    room.tick();
    room.tick();
    assert.equal(room.close.clicks, 1);
    assert.ok(!room.styles.join('').includes('#player-gift-wrap'));
    assert.ok(room.styles.join('').includes('#player-ext-wrap'));
    const off = boot({ settings: { 'player.noCloseJump': false, 'player.volumeWheel': false,
        'autoPlayer.fullscreen': false, 'autoPlayer.highestQuality': false, 'dotaHelper.blocked': false } });
    off.close.visible = true;
    off.video.readyState = 4;
    const hd = off.addQuality('超清');
    off.tick();
    assert.equal(off.close.clicks + hd.clicks + off.button.clicks, 0);
    assert.equal(off.handlers.wheel, undefined);
    assert.ok(!off.styles.join('').includes('#player-ext-wrap'));
});

test('仅我的关注页注入状态过滤，不启动播放器任务', () => {
    const follow = boot({ pathname: '/myfollow/' });
    assert.match(follow.styles.join(''), /\.subscribe-live-item:has\(\.item-mask\.off, \.tag-replay, \.schedule-box\.top\)/);
    assert.equal(follow.intervals.size, 0);
    assert.equal(boot({ pathname: '/myfollow', settings: { 'followPage.filter': false } }).styles.length, 0);
    assert.ok(!boot().styles.join('').includes('.subscribe-live-item'));
});

test('虎牙沿用本地版身份并从最新正式 Release 的同名附件更新', () => {
    const header = source.split('// ==/UserScript==')[0];
    const values = key => header.split('\n').filter(line => line.startsWith('// @' + key + ' '))
        .map(line => line.replace(/^\/\/ @\w+\s+/, ''));
    assert.deepEqual(values('name'), ['HuyaEx 精简版']);
    assert.deepEqual(values('namespace'), ['huyaex-simplified']);
    const asset = 'https://github.com/wyq81956/douyuEx_simplified/releases/latest/download/huyaex.user.js';
    for (const key of ['updateURL', 'downloadURL']) assert.deepEqual(values(key), [asset]);
});

test('弹幕滚动区仅在自定义宽度时跟随右栏，独立于简洁模式', () => {
    for (const simple of [true, false]) {
        const settings = { 'barrageResize.enabled': true, 'simpleMode.enabled': simple };
        const css = boot({ settings }).styles.join('');
        assert.match(css, /\.room-core\[data-huyaex-width\] > \.room-core-r \.chat-room__scroll\s*\{\s*width:\s*100%/);
        settings['barrageResize.enabled'] = false;
        assert.doesNotMatch(boot({ settings }).styles.join(''), /\.chat-room__scroll/);
    }
});

function showPreroll(room, { transition = true, containsLive = false } = {}) {
    const ad = { style: {}, querySelector: () => containsLive ? room.video : null };
    const preview = { isConnected: true, expanding: false, matches: () => preview.expanding };
    const button = {
        textContent: '跳过', clicks: 0, visible: true, disabled: false,
        getClientRects: () => button.visible ? [1] : [],
        closest: () => ad, matches: () => button.disabled,
        click() { button.clicks++; preview.expanding = transition; },
    };
    Object.assign(room.preroll, { button, preview });
    return { button, ad };
}

test('片头跳过独立于简洁模式，按钮出现即处理，退场只隐藏广告', () => {
    const room = boot({ settings: { 'simpleMode.enabled': false } });
    const { button, ad } = showPreroll(room);
    room.notify();
    assert.equal(button.clicks, 1);
    assert.equal(ad.style.visibility, 'hidden');
    room.tick();
    assert.equal(button.clicks, 1);
    const next = showPreroll(room, { containsLive: true });
    room.tick();
    assert.equal(next.button.clicks, 1);
    assert.equal(next.ad.style.visibility, undefined);
});

test('没有可用的片头跳过按钮时不点击，不重复点击无响应按钮', () => {
    const room = boot();
    const { button, ad } = showPreroll(room, { transition: false });
    button.visible = false;
    room.notify();
    button.visible = true;
    button.disabled = true;
    room.tick();
    button.disabled = false;
    button.textContent = '开通VIP免广告';
    room.tick();
    button.textContent = '跳过';
    const preview = room.preroll.preview;
    room.preroll.preview = null;
    room.notify();
    assert.equal(button.clicks, 0);
    room.preroll.preview = preview;
    room.notify();
    room.notify();
    room.tick();
    assert.equal(button.clicks, 1);
    assert.equal(ad.style.visibility, undefined);
});

test('关闭自动跳过或离页后不再处理片头', () => {
    for (const enabled of [true, false]) {
        const room = boot({ settings: { 'player.skipPreroll': enabled } });
        if (enabled) room.handlers.pagehide({ persisted: false });
        const { button } = showPreroll(room);
        room.notify();
        room.tick();
        assert.equal(button.clicks, 0);
    }
});
