// ==UserScript==
// @name         HuyaEx 精简版
// @namespace    huyaex-simplified
// @version      1.0.3
// @updateURL    https://github.com/wyq81956/douyuEx_simplified/releases/latest/download/huyaex.user.js
// @downloadURL  https://github.com/wyq81956/douyuEx_simplified/releases/latest/download/huyaex.user.js
// @description  自动跳过片头广告、自动剧场模式、最高可用画质、简洁模式、屏蔽刀塔助手、弹幕池拖动、滚轮音量、关闭下播推荐、关注页过滤、右键镜像和旋转。
// @match        *://www.huya.com/*
// @run-at       document-end
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

// 基于本项目 DouyuEx 精简版 1.5.11 的设置面板、弹幕池拖动与画面变换逻辑。
// 原版 DouyuEx 作者：小淳。虎牙部分只使用网页现有控件和 DOM。
(function () {
    "use strict";

    const SETTINGS = {
        fullscreen: "autoPlayer.fullscreen",
        quality: "autoPlayer.highestQuality",
        skipPreroll: "player.skipPreroll",
        simpleMode: "simpleMode.enabled",
        blockDotaHelper: "dotaHelper.blocked",
        resizeBarrage: "barrageResize.enabled",
        barrageWidth: "barrageResize.width",
        volumeWheel: "player.volumeWheel",
        noCloseJump: "player.noCloseJump",
        followFilter: "followPage.filter",
    };

    const MAIN_VIDEO = "#player-video video#hy-video, #player-video > video";
    let settingsDialog = null;
    let resetBarrageWidth = () => GM_setValue(SETTINGS.barrageWidth, null);
    GM_registerMenuCommand("HuyaEx 设置", openSettings);

    if (/^\/myfollow\/?$/i.test(location.pathname)) {
        if (enabled("followFilter")) addStyle(`
            .sidebar-banner, #J_MOD_LIST .banner,
            .subscribe-live-item:has(.item-mask.off, .tag-replay, .schedule-box.top) {
                display: none !important;
            }
        `);
        return;
    }

    // 以直播容器识别数字房号、别名和赛事页，兼容异步挂载。
    if (document.getElementById("liveRoomObj")) startRoom();
    else {
        const observer = new MutationObserver(() => {
            if (!document.getElementById("liveRoomObj")) return;
            observer.disconnect();
            clearTimeout(timeout);
            startRoom();
        });
        const timeout = setTimeout(() => observer.disconnect(), 100000);
        observer.observe(document.body, { childList: true, subtree: true });
    }

    function enabled(key) {
        return GM_getValue(SETTINGS[key], true);
    }

    function addStyle(css) {
        const style = document.createElement("style");
        style.textContent = css;
        document.head.appendChild(style);
    }

    function openSettings() {
        if (settingsDialog?.open) { settingsDialog.focus(); return; }
        // 按需创建，Shadow DOM 隔离网站样式；原生 dialog 负责置顶、焦点和 Esc。
        const host = document.createElement("div");
        host.id = "huyaex-settings-host";
        const shadow = host.attachShadow({ mode: "open" });
        shadow.innerHTML = `
            <style>
                :host { all: initial; }
                * { box-sizing: border-box; }
                dialog {
                    padding: 0; border: 1px solid #e5e7eb; border-radius: 16px;
                    width: min(440px, calc(100vw - 24px)); max-height: calc(100dvh - 32px);
                    margin: auto; background: #fff; color: #202124;
                    font: 14px/1.5 system-ui, "Microsoft YaHei", sans-serif;
                    box-shadow: 0 16px 60px #0004; color-scheme: light;
                }
                dialog::backdrop { background: #0007; }
                .panel { display: flex; flex-direction: column; max-height: calc(100dvh - 34px); }
                header { padding: 22px 24px 14px; flex-shrink: 0; }
                h2 { margin: 0 0 4px; font-size: 20px; font-weight: 650; }
                p { margin: 0; color: #687078; font-size: 12px; }
                .options { padding: 0 24px; overflow-y: auto; overscroll-behavior: contain; }
                .option {
                    display: flex; align-items: center; justify-content: space-between;
                    gap: 20px; padding: 12px 0; border-bottom: 1px solid #f0f1f2; cursor: pointer;
                }
                .name { display: block; font-weight: 550; }
                .hint { display: block; margin-top: 2px; color: #687078; font-size: 12px; }
                input {
                    appearance: none; flex: 0 0 38px; width: 38px; height: 22px;
                    margin: 0; border: 0; border-radius: 12px; background: #c6cbd0;
                    position: relative; cursor: pointer;
                }
                input::after {
                    content: ''; position: absolute; width: 16px; height: 16px;
                    top: 3px; left: 3px; border-radius: 50%; background: #fff;
                }
                input:checked { background: #e95018; }
                input:checked::after { left: 19px; }
                :focus-visible { outline: 2px solid #d7440d; outline-offset: 3px; }
                .tools { padding: 14px 24px 0; flex-shrink: 0; }
                .reset { color: #b43d12; background: transparent; border: 0; padding: 0; }
                .status { min-height: 20px; margin-top: 4px; }
                footer {
                    display: flex; justify-content: flex-end; gap: 10px;
                    padding: 12px 24px 20px; flex-shrink: 0;
                }
                button { font: inherit; cursor: pointer; border-radius: 8px; padding: 8px 14px; }
                .cancel { border: 1px solid #d9dde1; color: #40454a; background: #fff; }
                .save { border: 1px solid #e95018; color: #fff; background: #e95018; }
            </style>
            <dialog aria-labelledby="settings-title" aria-describedby="settings-description">
                <div class="panel">
                    <header>
                        <h2 id="settings-title">HuyaEx 设置</h2>
                        <p id="settings-description">调整后点击“保存并刷新”，使开关生效。</p>
                    </header>
                    <div class="options"></div>
                    <div class="tools">
                        <button type="button" class="reset">恢复弹幕池默认宽度</button>
                        <p class="status" role="status" aria-live="polite"></p>
                    </div>
                    <footer>
                        <button type="button" class="cancel">取消</button>
                        <button type="button" class="save">保存并刷新</button>
                    </footer>
                </div>
            </dialog>
        `;
        const options = [
            ["自动网页全屏", SETTINGS.fullscreen, "进入直播间时开启虎牙剧场模式"],
            ["自动最高画质", SETTINGS.quality, "选择最高可用档，手动切换后停止"],
            ["自动跳过片头广告", SETTINGS.skipPreroll, "进入直播间时自动点击广告的“跳过”按钮"],
            ["简洁模式", SETTINGS.simpleMode, "隐藏礼物、广告与弹幕装饰"],
            ["屏蔽刀塔助手", SETTINGS.blockDotaHelper, "在 DOTA2 直播间隐藏画面上的互动扩展"],
            ["拖动调整弹幕池", SETTINGS.resizeBarrage, "拖动分隔线，松手保存宽度"],
            ["滚轮调音量", SETTINGS.volumeWheel, "音量控件上滚动，每次增减 5%"],
            ["下播不跳转", SETTINGS.noCloseJump, "关闭下播推荐，尝试取消倒计时跳转"],
            ["关注页过滤", SETTINGS.followFilter, "隐藏横幅及未开播、预告、重播卡片"],
        ];
        const inputs = new Map();
        const list = shadow.querySelector(".options");
        for (const [label, key, hint] of options) {
            const row = document.createElement("label");
            row.className = "option";
            const text = document.createElement("span");
            const name = document.createElement("span");
            name.className = "name";
            name.textContent = label;
            const detail = document.createElement("span");
            detail.className = "hint";
            detail.textContent = hint;
            text.append(name, detail);
            const input = document.createElement("input");
            input.type = "checkbox";
            input.setAttribute("role", "switch");
            input.setAttribute("aria-label", label);
            input.checked = !!GM_getValue(key, true);
            row.append(text, input);
            list.appendChild(row);
            inputs.set(key, input);
        }
        const dialog = shadow.querySelector("dialog");
        const status = shadow.querySelector(".status");
        settingsDialog = dialog;
        function dismiss() { dialog.close(); }
        dialog.addEventListener("close", () => {
            settingsDialog = null;
            window.removeEventListener("pagehide", dismiss);
            host.remove();
        }, { once: true });
        // Esc 关闭面板时不要同时触发虎牙的退出剧场快捷键。
        for (const key of ["keydown", "keyup"]) {
            dialog.addEventListener(key, event => event.stopPropagation());
        }
        dialog.addEventListener("click", event => {
            if (event.target !== dialog) return;
            const rect = dialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right
                || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
        });
        shadow.querySelector(".cancel").addEventListener("click", dismiss);
        shadow.querySelector(".reset").addEventListener("click", () => {
            resetBarrageWidth();
            status.textContent = "弹幕池宽度已恢复；开关仍需保存。";
        });
        shadow.querySelector(".save").addEventListener("click", () => {
            for (const [key, input] of inputs) GM_setValue(key, input.checked);
            window.location.reload();
        });
        window.addEventListener("pagehide", dismiss, { once: true });
        document.body.appendChild(host);
        dialog.showModal();
    }

    function startRoom() {
        const controller = new AbortController();
        const { signal } = controller;
        if (enabled("simpleMode")) applySimpleMode();
        if (enabled("blockDotaHelper")) blockDotaHelper();
        if (enabled("volumeWheel")) {
            document.addEventListener("wheel", onWheel, { capture: true, passive: false, signal });
        }
        const skipPreroll = enabled("skipPreroll") ? prerollSkipper(signal) : null;
        const playback = autoPlayback(signal);
        const transform = videoMenu(signal);
        const resize = enabled("resizeBarrage") ? barrageResize(signal) : null;
        if (resize) resetBarrageWidth = resize.reset;
        const closeRecommendations = enabled("noCloseJump");
        if (closeRecommendations) addStyle(`
            #liveRoomObj #player-recommend .player-recommend-list,
            #liveRoomObj #player-recommend .player-recommend-big-video[yyid],
            #liveRoomObj #player-recommend .end-ab-container { display: none !important; }
        `);

        // 共用一次低频检查，避免监听每条飘屏弹幕引起的 DOM 变动。
        function check() {
            const player = document.getElementById("liveRoomObj");
            const video = player?.querySelector(MAIN_VIDEO);
            resize?.check(player);
            transform(video);
            if (!player) return;
            skipPreroll?.(player);
            playback(player, video);
            if (closeRecommendations) dismissRecommendation(player);
        }
        const timer = setInterval(check, 1000);
        window.addEventListener("pagehide", event => {
            if (event.persisted) return;
            clearInterval(timer);
            controller.abort();
        }, { signal });
        check();
    }

    function prerollSkipper(signal) {
        const selector = ":is(.pre-ab-new-wrap, .pre-ab-wrap) .ab-skip-group > .ab-skip";
        const clicked = new WeakSet();
        let player, deadline;

        function skip() {
            const button = player.querySelector(selector);
            if (!button || clicked.has(button) || button.textContent.trim() !== "跳过"
                || button.matches("[disabled], [aria-disabled='true'], .disabled")
                || !button.getClientRects().length
                || button.checkVisibility?.({ visibilityProperty: true }) === false) return;
            const preview = player.querySelector("#pre-ab-video");
            if (!preview || preview.matches(".change-big-effect, .vertical-effect")) return;

            // 让虎牙自己结束倒计时、恢复直播声音并将小窗切回主画面。
            clicked.add(button);
            button.click();
            if (preview.isConnected && !preview.matches(".change-big-effect, .vertical-effect")) return;
            observer.disconnect();
            // 只隐藏已开始退场的广告，勿隐藏仍包含直播视频的小窗。
            const ad = button.closest(".pre-ab-new-wrap, .pre-ab-wrap");
            if (ad && !ad.querySelector("#hy-video")) ad.style.visibility = "hidden";
        }

        // 入场时尽量在广告首帧前响应。超时、跳过或离页后停止观察。
        const observer = new MutationObserver(skip);
        signal.addEventListener("abort", () => observer.disconnect());
        return function check(next) {
            if (player !== next) {
                observer.disconnect();
                player = next;
                deadline = Date.now() + 30000;
                observer.observe(player, { childList: true, subtree: true });
            } else if (Date.now() >= deadline) {
                observer.disconnect();
                deadline = Infinity;
            }
            skip();
        };
    }

    function applySimpleMode() {
        addStyle(`
            #J_roomGgTop, #J_roomGg1, #J_roomGg2, #J_roomGamePromote, #room-hd-banner, .sidebar-banner,
            #J_roomHourRank, #J_roomFansRank, #J_roomSideTop, #J_roomSideHd,
            #J_playerMain .room-player-gift-placeholder, #liveRoomObj #player-gift-wrap,
            #liveRoomObj #gift-show-btn, #liveRoomObj #player-guess-wrap,
            #liveRoomObj #player-nobel-open, #liveRoomObj .player-gift-anim,
            #liveRoomObj .player-banner-gift, #liveRoomObj .player-danmu-ab,
            #liveRoomObj .player-marquee-item, #liveRoomObj #player-pc-watch-btn,
            #liveRoomObj #player-login-guide-tip, #liveRoomObj #ext-ab,
            #chatRoom :is(#wrap-income, #wrap-guide, #J_treasureChestContainer, #J_bigStreamerStage),
            #chat-room__list :is([class*="-decorationPrefix"], [class*="-decorationSuffix"],
                [data-decoration-app-id], .J_CustomFansBadge, .msg-bubble-icon,
                .msg-platformVipIcon, .msg-bubble-fansnum, .noble-icon, .fans-icon) {
                display: none !important;
            }
            #chat-room__list :is(.msg-bubble, .msg-nobleSpeak, .msg-watchTogetherVip),
            #danmuwrap :is(.danmu-item, .danmu-item-effect) {
                background: none !important; border-image: none !important;
            }
            #chat-room__list .msg-bubble { padding-right: 9px !important; }
            #chat-room__list .msg-bubble :is(.name, .msg, .colon) { color: #333 !important; }

            /* 礼物栏占 60px。跟随原生显隐类移动控制条，保留自动收起。 */
            #liveRoomObj #player-wrap { height: 100% !important; }
            #liveRoomObj #player-ctrl-wrap.player-ctrl-wrap-show { bottom: 0 !important; }
            #liveRoomObj #player-ctrl-wrap.player-ctrl-wrap-hidden { bottom: -44px !important; }
        `);
    }

    function blockDotaHelper() {
        // 互动层在跨域 iframe 中，按游戏分类限定，保留原生弹幕及播放器控件。
        addStyle(`
            #J_roomHeader:has(#J_hostChannel a:is([href$="/dota2" i], [href$="/7"])) ~ .room-player-wrap
            :is(#player-ext-wrap, #player-ext-wrap-under-barrage) [data-ext-uuid] {
                display: none !important;
            }
        `);
    }

    function autoPlayback(signal) {
        let theater = enabled("fullscreen"), quality = enabled("quality");
        let theaterClicks = 0, nextTheater = 0;
        let attempts = 0, nextQuality = 0;
        const qualitySelector = ".player-videotype-list > li";
        document.addEventListener("click", event => {
            if (!event.isTrusted || !event.target.closest?.("#liveRoomObj")) return;
            if (event.target.closest("#player-fullpage-btn, #player-fullscreen-btn, #player-fullpage-right-btn")) theater = false;
            if (event.target.closest(qualitySelector)) quality = false;
        }, { capture: true, signal });

        return function check(player, video) {
            const now = Date.now();
            if (theater && player.querySelector("#hy-video")) {
                const button = player.querySelector("#player-fullpage-btn");
                if (document.fullscreenElement || document.body.matches(".mode-page-theater, .mode-page-full")
                    || button?.classList.contains("player-narrowpage")) {
                    theater = false;
                } else if (button?.classList.contains("player-fullpage-btn") && now >= nextTheater) {
                    nextTheater = now + 2000;
                    if (++theaterClicks >= 5) theater = false;
                    button.click();
                }
            }
            // 虎牙在悬停之前就已填充画质列表。等待主视频离开前贴片小窗。
            if (!quality || !video || video.readyState < 1 || now < nextQuality || attempts >= 5) return;
            const items = player.querySelectorAll(qualitySelector);
            const best = highestAvailable(items);
            if (!best || best.classList.contains("on")) return;
            attempts++;
            nextQuality = now + 3000;
            best.click();
        };
    }

    function highestAvailable(items) {
        // 网站按清晰度降序排列。跳过登录、扫码、VIP 或试用入口，不覆盖已选的更高档。
        for (const item of items) {
            const text = item.textContent.trim();
            if (!text || /^自动|^音频/.test(text)) continue;
            if (item.classList.contains("on")) return item;
            if (item.matches(".disabled, [aria-disabled='true'], [hidden]")
                || item.querySelector(".bitrate-right-btn")
                || /登录|扫码|开通|试看|体验|付费|会员|VIP/i.test(text)) continue;
            return item;
        }
        return null;
    }

    function dismissRecommendation(player) {
        // 不拦截导航，且不点击推荐卡片本身（卡片链接会打开其他房间）。
        const buttons = player.querySelectorAll(".player-live-recommend-card .player-live-recommend-card-countdown,"
            + " #player-recommend .cancel-jump, #player-recommend [title='取消跳转']");
        for (const button of buttons) {
            if (!button.disabled && button.getClientRects().length) button.click();
        }
    }

    function onWheel(event) {
        if (!event.deltaY || event.ctrlKey || event.metaKey) return;
        const control = event.target.closest?.("#player-sound-btn, .sound-progress");
        const bar = control?.closest("#liveRoomObj #player-ctrl-wrap");
        const slider = bar?.querySelector(".sound-progress");
        const video = bar?.closest("#liveRoomObj").querySelector("video#hy-video");
        if (!video || !slider) return;
        event.preventDefault();
        event.stopPropagation();
        const percent = Math.round(video.volume * 100);
        const target = Math.max(0, Math.min(100, percent + (event.deltaY < 0 ? 5 : -5)));
        // 原生滑条将 (offsetX - 4) / 83 换算成百分比并向下取整。
        // 保留小数以免连续滚动累积舍入误差，同时让播放器更新图标和音量记忆。
        const offset = 4 + 83 * target / 100;
        const rect = slider.getBoundingClientRect();
        const options = { bubbles: true, cancelable: true, view: window,
            clientX: rect.left + offset, clientY: rect.top + rect.height / 2 };
        const press = new MouseEvent("mousedown", { ...options, buttons: 1 });
        Object.defineProperty(press, "offsetX", { value: offset + 0.00001 });
        slider.dispatchEvent(press);
        slider.dispatchEvent(new MouseEvent("mouseup", options));
        if (target > 0) video.muted = false;
    }

    function videoMenu(signal) {
        let angle = 0, mirrored = false, video = null;
        const observer = new ResizeObserver(apply);
        addStyle(`
            video[data-huyaex-transform] {
                rotate: var(--huyaex-rotate) !important;
                scale: var(--huyaex-scale) !important;
                transform-origin: center !important;
            }
            #smartMenu_videoMenu .huyaex-item { cursor: pointer; white-space: nowrap; }
        `);

        function clear() {
            if (!video) return;
            video.removeAttribute("data-huyaex-transform");
            video.style.removeProperty("--huyaex-rotate");
            video.style.removeProperty("--huyaex-scale");
        }

        function apply() {
            if (!video) return;
            if (!angle && !mirrored) return clear();
            const { clientWidth: width, clientHeight: height } = video;
            const box = video.parentElement;
            const fit = angle % 180 && width && height && box
                ? Math.min(1, box.clientHeight / width, box.clientWidth / height) : 1;
            // 不改写虎牙原有 transform；尺寸基于旋转前的布局，避免连续旋转逐次缩小。
            video.style.setProperty("--huyaex-rotate", angle + "deg");
            video.style.setProperty("--huyaex-scale", (mirrored ? -fit : fit) + " " + fit);
            video.setAttribute("data-huyaex-transform", "");
        }

        function addItem(menu, list, id, action) {
            const item = document.createElement("li");
            item.className = "smart_menu_li";
            const link = document.createElement("a");
            link.className = "smart_menu_a huyaex-item";
            link.id = id;
            link.tabIndex = 0;
            link.setAttribute("role", "menuitem");
            link.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                action();
                apply();
                menu.style.display = "none";
                updateMenu();
            });
            link.addEventListener("keydown", event => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                event.stopPropagation();
                link.click();
            });
            item.appendChild(link);
            list.appendChild(item);
            return link;
        }

        function updateMenu() {
            const menu = document.getElementById("smartMenu_videoMenu");
            const list = menu?.querySelector(".smart_menu_ul");
            if (!list || !video) return;
            const mirror = list.querySelector("#huyaex-mirror")
                || addItem(menu, list, "huyaex-mirror", () => { mirrored = !mirrored; });
            const rotate = list.querySelector("#huyaex-rotate")
                || addItem(menu, list, "huyaex-rotate", () => { angle = (angle + 90) % 360; });
            mirror.setAttribute("role", "menuitemcheckbox");
            mirror.setAttribute("aria-checked", String(mirrored));
            mirror.textContent = mirrored ? "取消镜像" : "镜像画面";
            rotate.textContent = "旋转画面（当前 " + angle + "°）";
            // 首次右键时，原生菜单已经按旧高度定位，底部需要为新增的两行留出空间。
            const rect = menu.getBoundingClientRect();
            const bottom = Math.min(innerHeight, menu.parentElement.getBoundingClientRect().bottom);
            if (rect.height && rect.bottom > bottom) {
                menu.style.top = Math.max(0, menu.offsetTop - (rect.bottom - bottom)) + "px";
            }
        }

        function sync(next) {
            if (video === next) return;
            observer.disconnect();
            clear();
            video = next;
            if (video) {
                observer.observe(video);
                observer.observe(video.parentElement);
                apply();
            }
        }

        document.addEventListener("contextmenu", event => {
            const player = event.target.closest?.("#liveRoomObj");
            if (!player) return;
            // 虎牙在本次事件中创建或重建菜单。
            requestAnimationFrame(() => {
                sync(player.querySelector(MAIN_VIDEO));
                updateMenu();
            });
        }, { capture: true, signal });
        signal.addEventListener("abort", () => { observer.disconnect(); clear(); });
        return sync;
    }

    function barrageResize(signal) {
        const WIDTH_VAR = "--huyaex-width";
        const MIN_WIDTH = 220;
        const MAX_WIDTH = 600;
        const stored = GM_getValue(SETTINGS.barrageWidth, null);
        let wanted = typeof stored === "number" && Number.isFinite(stored) && stored > 0 ? stored : null;
        let binding = null;
        let drag = null;
        let frame = null;
        let stopped = false;
        const style = document.createElement("style");
        style.id = "huyaex-barrage-resize-style";
        style.textContent = `
            .room-core[data-huyaex-width] > .room-core-r { width: var(--huyaex-width) !important; }
            .room-core[data-huyaex-width] > .room-core-l { margin-right: calc(var(--huyaex-width) + 10px) !important; }
            /* 虎牙将消息滚动区固定为 338px，侧栏变窄时会裁掉右侧文字。 */
            .room-core[data-huyaex-width] > .room-core-r .chat-room__scroll { width: 100% !important; }
            #huyaex-barrage-resize-handle {
                position: absolute; width: 10px; padding: 0; margin: 0;
                border: 0; background: transparent; z-index: 200;
                transform: translateX(-50%); cursor: col-resize;
                touch-action: none; user-select: none; outline-offset: -2px;
            }
            #huyaex-barrage-resize-handle::after {
                content: ""; position: absolute; top: 0; bottom: 0;
                left: 4px; width: 2px; background: rgba(128,128,128,.3);
            }
            #huyaex-barrage-resize-handle:hover::after,
            #huyaex-barrage-resize-handle:focus-visible::after,
            #huyaex-barrage-resize-handle[data-dragging]::after {
                background: #ff5d23;
            }
            html.huyaex-barrage-dragging,
            html.huyaex-barrage-dragging * {
                cursor: col-resize !important; user-select: none !important;
            }
        `;
        document.head.appendChild(style);

        function limits() {
            // 原生布局在视频和右栏之间留 10px。
            const max = Math.min(MAX_WIDTH, binding.stage.clientWidth - 658 - 10);
            return { min: MIN_WIDTH, max };
        }

        function restoreWidth() {
            binding.stage.removeAttribute("data-huyaex-width");
            binding.stage.style.removeProperty(WIDTH_VAR);
        }

        function notifyPlayer() {
            if (frame !== null || stopped) return;
            frame = requestAnimationFrame(() => {
                frame = null;
                if (!stopped) window.dispatchEvent(new Event("resize"));
            });
        }

        function update() {
            if (!binding) return;
            const { stage, sidebar, handle } = binding;
            const { min, max } = limits();
            const before = stage.style.getPropertyValue(WIDTH_VAR);
            // 窄窗口优先保留网站响应式布局，宽窗口恢复用户之前的偏好。
            const hidden = max < min || !sidebar.clientWidth || !sidebar.clientHeight
                || document.body.matches(".mode-page-full") || !!document.fullscreenElement;
            handle.hidden = hidden;
            if (wanted === null || hidden) restoreWidth();
            else {
                stage.style.setProperty(WIDTH_VAR, Math.round(Math.max(min, Math.min(max, wanted))) + "px");
                stage.setAttribute("data-huyaex-width", "");
            }
            if (before !== stage.style.getPropertyValue(WIDTH_VAR)) notifyPlayer();
            if (hidden) return;
            const sr = stage.getBoundingClientRect();
            const br = sidebar.getBoundingClientRect();
            handle.style.left = (br.left - sr.left - 5 + stage.scrollLeft) + "px";
            handle.style.top = (br.top - sr.top + stage.scrollTop) + "px";
            handle.style.height = br.height + "px";
            handle.setAttribute("aria-valuemin", min);
            handle.setAttribute("aria-valuemax", Math.max(min, max));
            handle.setAttribute("aria-valuenow", Math.round(br.width));
            handle.setAttribute("aria-valuetext", Math.round(br.width) + " 像素");
        }

        function finishDrag(commit) {
            if (!drag || !binding) return;
            const current = drag;
            drag = null;
            document.documentElement.classList.remove("huyaex-barrage-dragging");
            binding.handle.removeAttribute("data-dragging");
            if (binding.handle.hasPointerCapture(current.id)) binding.handle.releasePointerCapture(current.id);
            if (commit && !binding.handle.hidden) {
                wanted = Math.round(binding.sidebar.getBoundingClientRect().width);
                GM_setValue(SETTINGS.barrageWidth, wanted);
            } else {
                wanted = current.previous;
            }
            update();
            notifyPlayer();
        }

        function reset() {
            finishDrag(false);
            wanted = null;
            GM_setValue(SETTINGS.barrageWidth, null);
            update();
            notifyPlayer();
        }

        function detach() {
            if (!binding) return;
            finishDrag(false);
            binding.observer.disconnect();
            restoreWidth();
            binding.handle.remove();
            binding = null;
        }

        function bind(layout) {
            detach();
            const handle = document.createElement("div");
            handle.id = "huyaex-barrage-resize-handle";
            handle.tabIndex = 0;
            handle.title = "拖动调整弹幕池宽度；双击恢复默认；方向键微调";
            handle.setAttribute("role", "separator");
            handle.setAttribute("aria-label", "调整弹幕池宽度");
            handle.setAttribute("aria-orientation", "vertical");
            handle.setAttribute("aria-controls", "chatRoom");
            binding = { ...layout, handle, observer: new ResizeObserver(update) };
            layout.stage.appendChild(handle);
            binding.observer.observe(layout.stage);
            binding.observer.observe(layout.sidebar);
            handle.addEventListener("pointerdown", event => {
                if (event.button !== 0 || !event.isPrimary || drag || handle.hidden) return;
                event.preventDefault();
                event.stopPropagation();
                drag = { id: event.pointerId, x: event.clientX,
                    width: binding.sidebar.getBoundingClientRect().width, previous: wanted };
                handle.setPointerCapture(event.pointerId);
                handle.setAttribute("data-dragging", "");
                document.documentElement.classList.add("huyaex-barrage-dragging");
            });
            handle.addEventListener("pointermove", event => {
                if (!drag || event.pointerId !== drag.id) return;
                const { min, max } = limits();
                wanted = Math.max(min, Math.min(max, drag.width + drag.x - event.clientX));
                update();
            });
            handle.addEventListener("pointerup", event => {
                if (drag?.id === event.pointerId) finishDrag(true);
            });
            for (const type of ["pointercancel", "lostpointercapture"]) {
                handle.addEventListener(type, event => {
                    if (drag?.id === event.pointerId) finishDrag(false);
                });
            }
            handle.addEventListener("dblclick", reset);
            handle.addEventListener("keydown", event => {
                if (handle.hidden) return;
                if (event.key === "Home") { event.preventDefault(); reset(); return; }
                if (!["ArrowLeft", "ArrowRight"].includes(event.key) || drag) return;
                event.preventDefault();
                event.stopPropagation();
                const { min, max } = limits();
                const step = (event.shiftKey ? 50 : 10) * (event.key === "ArrowLeft" ? 1 : -1);
                wanted = Math.max(min, Math.min(max, binding.sidebar.getBoundingClientRect().width + step));
                update();
                GM_setValue(SETTINGS.barrageWidth, wanted);
            });
            update();
        }

        function check(player) {
            const stage = player?.closest(".room-core");
            const sidebar = stage?.querySelector(":scope > .room-core-r");
            if (!sidebar || !stage.querySelector(":scope > .room-core-l")) return detach();
            if (binding?.stage !== stage || binding.sidebar !== sidebar || !binding.handle.isConnected) {
                bind({ stage, sidebar });
            }
        }

        const modeObserver = new MutationObserver(update);
        modeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
        window.addEventListener("resize", update, { signal });
        window.addEventListener("blur", () => finishDrag(false), { signal });
        document.addEventListener("fullscreenchange", update, { signal });
        signal.addEventListener("abort", () => {
            stopped = true;
            modeObserver.disconnect();
            if (frame !== null) cancelAnimationFrame(frame);
            detach();
            style.remove();
        });
        return { check, reset };
    }
})();
