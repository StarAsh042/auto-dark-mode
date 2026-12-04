;(function () {
    'use strict';

    const LABELS = {
        auto: '自动：暗色页面自动跳过',
        on: '本页强制开启夜间模式',
        off: '本页已关闭夜间模式'
    };

    function render(state) {
        document.getElementById('status').textContent = LABELS[state] || LABELS.auto;
        document.querySelectorAll('.seg button').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.state === state);
        });
    }

    function send(msg, callback) {
        chrome.runtime.sendMessage(msg, (res) => callback(res));
    }

    (async function init() {
        let tab = null;
        try {
            const tabs = await new Promise((resolve) => chrome.tabs.query({ active: true, currentWindow: true }, resolve));
            tab = tabs[0];
        } catch (e) {
            /* ignore */
        }

        if (!tab || tab.id == null) {
            document.getElementById('status').textContent = '无法获取当前标签页';
            return;
        }

        send({ type: 'adm-get-tab-state', tabId: tab.id }, (res) => {
            render(res && res.state ? res.state : 'auto');
        });

        document.querySelectorAll('.seg button').forEach((btn) => {
            btn.addEventListener('click', () => {
                const state = btn.dataset.state;
                send({ type: 'adm-set-state', tabId: tab.id, state }, () => {});
                try {
                    const pending = chrome.tabs.sendMessage(tab.id, { type: 'adm-set-state', state });
                    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
                } catch (e) {
                    /* ignore */
                }
                render(state);
            });
        });

        document.getElementById('settings').addEventListener('click', () => {
            chrome.runtime.openOptionsPage();
        });
    })();
})();
