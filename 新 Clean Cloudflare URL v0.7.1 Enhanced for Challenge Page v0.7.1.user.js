// ==UserScript==
// @name               清理Cloudflare生成的URL参数（增强版）
// @name:zh-CN         清理 Cloudflare 生成的 URL 参数（等待验证增强版）
// @namespace          https://github.com/andylizi
// @version            0.7.1
// @author             andylizi / 浪进_
// @homepage           https://scriptcat.org/zh-CN/users/224033
// @homepageURL        https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B
// @supportURL         https://github.com/langjin-langjin/Clean-Cloudflare-URL-Params---Enhanced-for-Challenge-Page
// @source             https://github.com/langjin-langjin/Clean-Cloudflare-URL-Params---Enhanced-for-Challenge-Page
// @original-author    andylizi
// @original-script    Clean Cloudflare URL
// @original-url       https://greasyfork.org/scripts/425855-Clean-Cloudflare-URL
// @description        检测到 __cf_chl_ 参数后不提前删除，等待设定时间（默认2分钟）后再清理，避免 Cloudflare 验证循环。带可拖动设置面板、顶部提示、运行日志、手动清理。
// @description:zh-CN  检测到 __cf_chl_ 参数后不提前删除，等待设定时间（默认2分钟）后再清理，避免 Cloudflare 验证循环。带可拖动设置面板、顶部提示、运行日志、手动清理。
// @icon               https://www.cloudflare.com/favicon.ico
// @match              *://*/*
// @include            *
// @run-at             document-start
// @grant              GM_registerMenuCommand
// @grant              GM_getValue
// @grant              GM_setValue
// @license            MIT
// @tag                cloudflare url clean enhance
// ==/UserScript==

(function () {
    'use strict';

    const VERSION = '0.7.1';
    const CF_PARAMS = [
        '__cf_chl_jschl_tk__',
        '__cf_chl_managed_tk__',
        '__cf_chl_captcha_tk__',
        '__cf_chl_tk',
        '__cf_chl_rt_tk',
        '__cf_chl_f_tk'
    ];

    const defaultConfig = {
        enableClean: true,
        showToast: true,
        showLog: false,
        waitMinutes: 2,
        checkUrlInterval: 500,
        panelX: null,
        panelY: null
    };

    let cfg = Object.assign({}, defaultConfig);
    let logBox = null;
    let settingPanel = null;
    let currentTip = null;
    let lastCheckedUrl = location.href;
    let hasCleaned = false;
    let waitTimer = null;
    let tickTimer = null;
    let deadline = 0;

    function loadConfig() {
        try {
            let saved = '{}';
            if (typeof GM_getValue !== 'undefined') {
                saved = GM_getValue('cfCleanConfig', '{}');
            } else {
                saved = localStorage.getItem('cfCleanConfig') || '{}';
            }
            cfg = Object.assign({}, defaultConfig, JSON.parse(saved));
            cfg.waitMinutes = Math.min(10, Math.max(1, Number(cfg.waitMinutes) || 2));
        } catch (err) {
            console.warn('[CF-Clean] 配置读取失败：', err);
            cfg = Object.assign({}, defaultConfig);
        }
    }

    function saveConfig() {
        try {
            const data = JSON.stringify(cfg);
            if (typeof GM_setValue !== 'undefined') {
                GM_setValue('cfCleanConfig', data);
            } else {
                localStorage.setItem('cfCleanConfig', data);
            }
        } catch (err) {
            console.warn('[CF-Clean] 配置保存失败：', err);
        }
    }

    function log(msg) {
        const line = `[${new Date().toLocaleTimeString()}] ${msg}`;
        console.log('[CF-Clean]', line);

        if (logBox) {
            try {
                const p = document.createElement('div');
                p.textContent = line;
                logBox.appendChild(p);
                logBox.scrollTop = logBox.scrollHeight;
            } catch (e) {}
        }
    }

    function waitBody() {
        return new Promise((resolve) => {
            if (document.body) return resolve(document.body);
            const ob = new MutationObserver(() => {
                if (document.body) {
                    ob.disconnect();
                    resolve(document.body);
                }
            });
            ob.observe(document.documentElement, { childList: true, subtree: true });
        });
    }

    async function showTip(text) {
        if (!cfg.showToast) return;
        try {
            const body = await waitBody();
            if (currentTip) {
                try { currentTip.remove(); } catch (e) {}
                currentTip = null;
            }

            const tip = document.createElement('div');
            tip.textContent = text;
            Object.assign(tip.style, {
                position: 'fixed',
                top: '0',
                left: '0',
                right: '0',
                zIndex: '2147483647',
                pointerEvents: 'none',
                background: 'rgba(30,136,229,0.94)',
                color: '#fff',
                textAlign: 'center',
                padding: '10px',
                fontSize: '15px',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                transition: 'opacity .3s ease',
                opacity: '0'
            });

            body.appendChild(tip);
            currentTip = tip;
            requestAnimationFrame(() => { tip.style.opacity = '1'; });

            setTimeout(() => {
                tip.style.opacity = '0';
                setTimeout(() => {
                    try { tip.remove(); } catch (e) {}
                    if (currentTip === tip) currentTip = null;
                }, 300);
            }, 3000);
        } catch (err) {
            console.warn('[CF-Clean] 提示创建失败：', err);
        }
    }

    function clampPanelPosition(x, y, panel) {
        const rect = panel.getBoundingClientRect();
        const maxX = Math.max(0, window.innerWidth - rect.width);
        const maxY = Math.max(0, window.innerHeight - rect.height);
        return {
            x: Math.min(Math.max(0, x), maxX),
            y: Math.min(Math.max(0, y), maxY)
        };
    }

    function createSettingPanel() {
        if (settingPanel) return;

        try {
            const panel = document.createElement('div');
            Object.assign(panel.style, {
                position: 'fixed',
                zIndex: '2147483646',
                width: '300px',
                maxHeight: '72vh',
                overflowY: 'auto',
                background: 'rgba(255,255,255,0.98)',
                border: '1px solid #e5e7eb',
                borderRadius: '12px',
                padding: '12px',
                boxShadow: '0 4px 20px rgba(0,0,0,.18)',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '14px',
                color: '#1f2937',
                display: 'none'
            });

            panel.innerHTML = `
                <div id="cf-panel-header" style="display:flex;align-items:center;justify-content:space-between;margin:-12px -12px 12px;padding:10px 12px;background:#f3f4f6;border-bottom:1px solid #e5e7eb;border-radius:12px 12px 0 0;cursor:move;user-select:none;">
                    <div style="font-weight:700;font-size:15px;">CF清理设置</div>
                    <button id="cf-close-panel" title="关闭面板" style="border:none;background:transparent;cursor:pointer;font-size:20px;line-height:1;color:#6b7280;padding:2px 8px;border-radius:6px;">×</button>
                </div>

                <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:10px;margin-bottom:12px;">
                    <div style="font-weight:600;font-size:13px;margin-bottom:8px;color:#374151;">功能开关</div>

                    <label style="display:flex;align-items:center;gap:8px;margin:8px 0;cursor:pointer;">
                        <input type="checkbox" id="cf-set-enable" style="transform:scale(1.05);">
                        <div>
                            <div style="font-weight:500;">自动清理 CF 参数</div>
                            <div style="font-size:12px;color:#6b7280;">等待结束后自动删除验证参数</div>
                        </div>
                    </label>

                    <label style="display:flex;align-items:center;gap:8px;margin:8px 0;cursor:pointer;">
                        <input type="checkbox" id="cf-set-toast" style="transform:scale(1.05);">
                        <div>
                            <div style="font-weight:500;">顶部提示</div>
                            <div style="font-size:12px;color:#6b7280;">显示正在等待与清理完成提示</div>
                        </div>
                    </label>

                    <label style="display:flex;align-items:center;gap:8px;margin:8px 0;cursor:pointer;">
                        <input type="checkbox" id="cf-set-log" style="transform:scale(1.05);">
                        <div>
                            <div style="font-weight:500;">显示运行日志</div>
                            <div style="font-size:12px;color:#6b7280;">在面板中展示脚本执行记录</div>
                        </div>
                    </label>
                </div>

                <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:10px;margin-bottom:12px;">
                    <div style="font-weight:600;font-size:13px;margin-bottom:8px;color:#374151;">等待策略</div>
                    <div style="display:flex;align-items:center;gap:8px;">
                        <input type="number" id="cf-set-min" min="1" max="10" step="1" style="flex:1;padding:8px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:14px;">
                        <div style="color:#6b7280;font-size:13px;">分钟后自动删除</div>
                    </div>
                    <div style="font-size:12px;color:#6b7280;margin-top:8px;">
                        前 <span id="cf-wait-text">2</span> 分钟内不会主动删除 CF 验证参数，避免验证循环。
                    </div>
                </div>

                <div id="cf-log-wrap" style="margin-bottom:12px;">
                    <div style="font-weight:600;font-size:13px;margin-bottom:8px;color:#374151;">运行日志</div>
                    <div id="cf-log-box" style="height:160px;overflow:auto;background:#f5f5f5;border:1px solid #dddfe2;border-radius:6px;padding:8px;font-family:Consolas,Monospace;font-size:12px;line-height:1.5;"></div>
                </div>

                <button id="cf-manual" style="width:100%;border:none;background:#1e88e5;color:#fff;padding:10px 12px;border-radius:8px;font-size:14px;font-weight:500;cursor:pointer;">立即手动清理</button>
            `;

            document.body.appendChild(panel);
            settingPanel = panel;
            logBox = panel.querySelector('#cf-log-box');

            const header = panel.querySelector('#cf-panel-header');
            const enable = panel.querySelector('#cf-set-enable');
            const toast = panel.querySelector('#cf-set-toast');
            const log = panel.querySelector('#cf-set-log');
            const min = panel.querySelector('#cf-set-min');
            const waitText = panel.querySelector('#cf-wait-text');
            const closeBtn = panel.querySelector('#cf-close-panel');
            const manualBtn = panel.querySelector('#cf-manual');

            enable.checked = cfg.enableClean;
            toast.checked = cfg.showToast;
            log.checked = cfg.showLog;
            min.value = cfg.waitMinutes;
            waitText.textContent = cfg.waitMinutes;
            logBox.style.display = cfg.showLog ? 'block' : 'none';

            if (typeof cfg.panelX === 'number' && typeof cfg.panelY === 'number') {
                const pos = clampPanelPosition(cfg.panelX, cfg.panelY, panel);
                panel.style.left = pos.x + 'px';
                panel.style.top = pos.y + 'px';
            } else {
                panel.style.right = '16px';
                panel.style.bottom = '16px';
            }

            let dragging = false;
            let startX = 0;
            let startY = 0;
            let originX = 0;
            let originY = 0;

            header.addEventListener('mousedown', (e) => {
                if (e.target === closeBtn) return;
                dragging = true;
                const rect = panel.getBoundingClientRect();
                startX = e.clientX;
                startY = e.clientY;
                originX = rect.left;
                originY = rect.top;
                panel.style.right = 'auto';
                panel.style.bottom = 'auto';
                e.preventDefault();
            });

            document.addEventListener('mousemove', (e) => {
                if (!dragging) return;
                const next = clampPanelPosition(
                    originX + e.clientX - startX,
                    originY + e.clientY - startY,
                    panel
                );
                panel.style.left = next.x + 'px';
                panel.style.top = next.y + 'px';
            });

            document.addEventListener('mouseup', () => {
                if (!dragging) return;
                dragging = false;
                const rect = panel.getBoundingClientRect();
                cfg.panelX = rect.left;
                cfg.panelY = rect.top;
                saveConfig();
            });

            enable.onchange = () => {
                cfg.enableClean = enable.checked;
                saveConfig();
                log('自动清理：' + (cfg.enableClean ? '开启' : '关闭'));
            };

            toast.onchange = () => {
                cfg.showToast = toast.checked;
                saveConfig();
            };

            log.onchange = () => {
                cfg.showLog = log.checked;
                saveConfig();
                logBox.style.display = cfg.showLog ? 'block' : 'none';
            };

            min.onchange = () => {
                cfg.waitMinutes = Math.min(10, Math.max(1, Number(min.value) || 2));
                min.value = cfg.waitMinutes;
                waitText.textContent = cfg.waitMinutes;
                saveConfig();
                log('等待时间改为 ' + cfg.waitMinutes + ' 分钟，重新计时');
                scheduleClean();
            };

            closeBtn.onclick = () => {
                settingPanel.style.display = 'none';
                log('设置面板已关闭');
            };

            manualBtn.onclick = () => {
                cleanCfParams(true);
            };
        } catch (err) {
            console.warn('[CF-Clean] 设置面板创建失败：', err);
        }
    }

    function hasCfParam() {
        try {
            const sp = new URL(location.href).searchParams;
            return CF_PARAMS.some(key => sp.has(key));
        } catch (err) {
            return false;
        }
    }

    function clearTimers() {
        if (waitTimer) clearTimeout(waitTimer);
        if (tickTimer) clearInterval(tickTimer);
        waitTimer = null;
        tickTimer = null;
    }

    function scheduleClean() {
        clearTimers();
        hasCleaned = false;

        if (!cfg.enableClean || !hasCfParam()) {
            log('不满足自动清理条件，不计时');
            return;
        }

        const ms = cfg.waitMinutes * 60 * 1000;
        deadline = Date.now() + ms;
        log(`开始等待，${cfg.waitMinutes} 分钟后才允许清理`);
        showTip(`正在验证，${cfg.waitMinutes}分钟后自动删除CF参数`);

        tickTimer = setInterval(() => {
            if (!hasCfParam()) {
                log('CF 参数已随重定向消失，取消本次清理');
                clearTimers();
                return;
            }

            const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
            if (left > 0 && left % 30 === 0) {
                log(`仍在等待，剩余 ${left} 秒`);
            }
        }, 1000);

        waitTimer = setTimeout(() => {
            log('到达设定等待时间，执行清理');
            cleanCfParams(false);
        }, ms);
    }

    function cleanCfParams(manual) {
        if (hasCleaned) return;
        if (!manual && !cfg.enableClean) return;

        const oldUrl = location.href;
        try {
            const url = new URL(oldUrl);
            CF_PARAMS.forEach(key => url.searchParams.delete(key));
            const newUrl = url.toString();

            if (newUrl !== oldUrl) {
                history.replaceState(history.state, '', newUrl);
                hasCleaned = true;
                clearTimers();
                log('清理完成：' + oldUrl + ' -> ' + newUrl);
                showTip('删除CloudFlare验证时的__cf_chl_参数');
                lastCheckedUrl = newUrl;
            } else {
                log('URL 中没有可删除的 CF 参数');
            }
        } catch (err) {
            log('清理失败：' + err.message);
        }
    }

    function toggleSettingPanel() {
        createSettingPanel();
        if (!settingPanel) return;

        const show = settingPanel.style.display !== 'block';
        settingPanel.style.display = show ? 'block' : 'none';

        if (show) {
            log('设置面板已打开');
        } else {
            log('设置面板已关闭');
        }
    }

    function registerMenu() {
        if (typeof GM_registerMenuCommand === 'undefined') return;
        try {
            GM_registerMenuCommand('CF清理：显示/隐藏设置面板', toggleSettingPanel);
            GM_registerMenuCommand('CF清理：立即手动清理当前页面', () => cleanCfParams(true));
        } catch (err) {
            console.warn('[CF-Clean] 菜单注册失败：', err);
        }
    }

    function main() {
        loadConfig();
        log('脚本运行 v' + VERSION + '，URL：' + location.href);

        if (!cfg.enableClean) {
            log('自动清理已关闭');
            return;
        }

        if (!hasCfParam()) {
            log('未检测到 CF 参数');
            return;
        }

        scheduleClean();
    }

    function checkUrlChange() {
        if (location.href !== lastCheckedUrl) {
            lastCheckedUrl = location.href;
            log('检测到 URL 变化');
            main();
        }
    }

    loadConfig();
    registerMenu();

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', main);
    } else {
        main();
    }

    window.addEventListener('popstate', () => setTimeout(checkUrlChange, 100));
    setInterval(checkUrlChange, cfg.checkUrlInterval);
})();
