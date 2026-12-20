// ==UserScript==
// @name               Clean Cloudflare URL
// @name:zh-CN         清理 Cloudflare 生成的 URL 参数（等待验证增强版）
// @namespace          https://github.com/andylizi
// @version            0.6.0
// @author             andylizi / 浪进_
// @homepage        https://scriptcat.org/zh-CN/users/224033
// @homepageURL     https://greasyfork.org/zh-CN/users/1673002-%E6%B5%AA%E8%BF%9B
// @supportURL      https://github.com/langjin-langjin/Clean-Cloudflare-URL-Params---Enhanced-for-Challenge-Page
// @source          https://github.com/langjin-langjin/Clean-Cloudflare-URL-Params---Enhanced-for-Challenge-Page
// @original-author    andylizi
// @original-script    Clean Cloudflare URL
// @original-url       https://greasyfork.org/scripts/425855-Clean-Cloudflare-URL
// @description        等待 Cloudflare 验证完成后，再清除 URL 中的 __cf_chl_ 系列参数，避免验证参数被提前删除导致验证异常。
// @description:zh-CN  等待 Cloudflare 验证完成后，再清除 URL 中的 __cf_chl_ 系列参数，避免验证参数被提前删除导致验证异常。新增顶部提示、运行日志、手动清理、开关配置；提示强制顶层，增加两分钟兜底清理。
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

    const VERSION = '0.6.0';

    const defaultConfig = {
        enableClean: true,
        showToast: true,
        showLog: false,
        waitLoadMs: 1800,
        checkUrlInterval: 500,
        maxWaitMs: 120000
    };

    let cfg = Object.assign({}, defaultConfig);
    let logBox = null;
    let currentTip = null;
    let lastCheckedUrl = location.href;
    let hasCleaned = false;
    let cleanTimer = null;
    let maxTimer = null;

    function loadConfig() {
        try {
            if (typeof GM_getValue !== 'undefined') {
                const saved = GM_getValue('cfCleanConfig', '{}');
                cfg = Object.assign({}, defaultConfig, JSON.parse(saved));
                return;
            }
            const saved = localStorage.getItem('cfCleanConfig') || '{}';
            cfg = Object.assign({}, defaultConfig, JSON.parse(saved));
        } catch (err) {
            console.warn('[CF-Clean] 配置读取失败，使用默认配置：', err);
            cfg = defaultConfig;
        }
    }

    function saveConfig() {
        try {
            const data = JSON.stringify(cfg);
            if (typeof GM_setValue !== 'undefined') {
                GM_setValue('cfCleanConfig', data);
                return;
            }
            localStorage.setItem('cfCleanConfig', data);
        } catch (err) {
            console.warn('[CF-Clean] 配置保存失败：', err);
        }
    }

    function log(msg) {
        const time = new Date().toLocaleTimeString();
        const line = `[${time}] ${msg}`;
        console.log('[CF-Clean]', line);

        if (logBox && cfg.showLog) {
            try {
                const p = document.createElement('div');
                p.style.fontSize = '12px';
                p.style.color = '#222';
                p.style.margin = '2px 0';
                p.textContent = line;
                logBox.appendChild(p);
                logBox.scrollTop = logBox.scrollHeight;
            } catch (err) {
                console.warn('[CF-Clean] 日志面板写入失败：', err);
            }
        }
    }

    function waitBody() {
        return new Promise((resolve) => {
            if (document.body) {
                resolve(document.body);
                return;
            }
            const observer = new MutationObserver(() => {
                if (document.body) {
                    observer.disconnect();
                    resolve(document.body);
                }
            });
            observer.observe(document.documentElement, {
                childList: true,
                subtree: true
            });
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
            tip.style.position = 'fixed';
            tip.style.top = '0';
            tip.style.left = '0';
            tip.style.right = '0';
            tip.style.zIndex = '2147483647';
            tip.style.pointerEvents = 'none';
            tip.style.background = 'rgba(30, 136, 229, 0.92)';
            tip.style.color = '#ffffff';
            tip.style.textAlign = 'center';
            tip.style.padding = '10px';
            tip.style.fontSize = '15px';
            tip.style.fontFamily = 'system-ui, -apple-system, sans-serif';
            tip.style.transition = 'opacity 0.3s ease';
            tip.style.opacity = '0';
            body.appendChild(tip);
            currentTip = tip;
            requestAnimationFrame(() => tip.style.opacity = '1');
            setTimeout(() => {
                tip.style.opacity = '0';
                setTimeout(() => {
                    try { tip.remove(); } catch (e) {}
                    if (currentTip === tip) currentTip = null;
                }, 300);
            }, 3000);
        } catch (err) {
            console.warn('[CF-Clean] 提示框创建失败：', err);
        }
    }

    function createLogPanel() {
        if (logBox) return;
        try {
            const body = document.body;
            if (!body) return;
            const panel = document.createElement('div');
            panel.style.position = 'fixed';
            panel.style.bottom = '10px';
            panel.style.right = '10px';
            panel.style.width = '320px';
            panel.style.height = '200px';
            panel.style.overflowY = 'auto';
            panel.style.background = 'rgba(255, 255, 255, 0.94)';
            panel.style.border = '1px solid #cccccc';
            panel.style.padding = '8px';
            panel.style.fontFamily = 'monospace, Consolas, system-ui';
            panel.style.fontSize = '12px';
            panel.style.color = '#222222';
            panel.style.zIndex = '2147483646';
            panel.style.display = cfg.showLog ? 'block' : 'none';
            body.appendChild(panel);
            logBox = panel;
        } catch (err) {
            console.warn('[CF-Clean] 日志面板创建失败：', err);
        }
    }

    function hasCfParam() {
        const paramList = [
            '__cf_chl_jschl_tk__',
            '__cf_chl_managed_tk__',
            '__cf_chl_captcha_tk__',
            '__cf_chl_tk',
            '__cf_chl_rt_tk',
            '__cf_chl_f_tk'
        ];
        try {
            const sp = new URL(location.href).searchParams;
            return paramList.some((key) => sp.has(key));
        } catch (err) {
            console.warn('[CF-Clean] URL 参数检测失败：', err);
            return false;
        }
    }

    function cleanCfParams() {
        if (hasCleaned) return;
        const oldUrl = location.href;
        try {
            const url = new URL(oldUrl);
            const params = url.searchParams;
            const paramList = [
                '__cf_chl_jschl_tk__',
                '__cf_chl_managed_tk__',
                '__cf_chl_captcha_tk__',
                '__cf_chl_tk',
                '__cf_chl_rt_tk',
                '__cf_chl_f_tk'
            ];
            paramList.forEach((key) => params.delete(key));
            const newUrl = url.toString();
            if (newUrl !== oldUrl) {
                history.replaceState(history.state, '', newUrl);
                log(`清理完成：${oldUrl} -> ${newUrl}`);
                showTip('删除CloudFlare验证时的__cf_chl_参数');
                lastCheckedUrl = newUrl;
                hasCleaned = true;
                clearTimeout(cleanTimer);
                clearTimeout(maxTimer);
            } else {
                log('无需修改，URL 无变化');
            }
        } catch (err) {
            console.error('[CF-Clean] 清理参数失败：', err);
            log('清理参数失败：' + err.message);
        }
    }

    function toggleAutoClean() {
        cfg.enableClean = !cfg.enableClean;
        saveConfig();
        alert('自动清理：' + (cfg.enableClean ? '已开启' : '已关闭'));
        log('自动清理状态：' + (cfg.enableClean ? '开启' : '关闭'));
    }

    function toggleLogPanel() {
        cfg.showLog = !cfg.showLog;
        saveConfig();
        createLogPanel();
        if (logBox) logBox.style.display = cfg.showLog ? 'block' : 'none';
        log('日志面板：' + (cfg.showLog ? '显示' : '隐藏'));
    }

    function manualClean() {
        createLogPanel();
        log('手动执行清理');
        cleanCfParams();
    }

    function registerMenu() {
        if (typeof GM_registerMenuCommand === 'undefined') {
            console.warn('[CF-Clean] 当前环境不支持 GM_registerMenuCommand，菜单项不可用');
            return;
        }
        try {
            GM_registerMenuCommand('CF清理：开启/关闭自动清理', toggleAutoClean);
            GM_registerMenuCommand('CF清理：显示/隐藏日志面板', toggleLogPanel);
            GM_registerMenuCommand('CF清理：立即手动清理当前页面', manualClean);
        } catch (err) {
            console.warn('[CF-Clean] 菜单注册失败：', err);
        }
    }

    async function main() {
        loadConfig();
        hasCleaned = false;
        clearTimeout(cleanTimer);
        clearTimeout(maxTimer);

        log('脚本运行，版本：' + VERSION);
        log('当前页面 URL：' + location.href);

        if (!cfg.enableClean) {
            log('自动清理已关闭，跳过');
            return;
        }
        if (!hasCfParam()) {
            log('未检测到 CF 参数，跳过');
            return;
        }

        createLogPanel();
        log('检测到 CF 参数，等待验证加载');
        await showTip('正在CloudFlare验证中');

        // 基础延时清理
        cleanTimer = setTimeout(() => {
            cleanCfParams();
        }, cfg.waitLoadMs);

        // 两分钟兜底强制清理
        maxTimer = setTimeout(() => {
            if (!hasCleaned) {
                log('到达最长等待时间，执行兜底清理');
                cleanCfParams();
            }
        }, cfg.maxWaitMs);
    }

    function checkUrlChange() {
        const currentUrl = location.href;
        if (currentUrl !== lastCheckedUrl) {
            lastCheckedUrl = currentUrl;
            log('检测到 URL 变化：' + currentUrl);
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

    window.addEventListener('popstate', () => {
        log('popstate 事件触发');
        setTimeout(checkUrlChange, 100);
    });
    setInterval(checkUrlChange, cfg.checkUrlInterval);
})();
