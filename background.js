;(function () {
    'use strict';

    const STATE_KEY = 'tabStates';

    function getStates() {
        return new Promise((resolve) => {
            chrome.storage.session.get(STATE_KEY, (obj) => resolve(obj[STATE_KEY] || {}));
        });
    }

    function saveStates(states) {
        return new Promise((resolve) => {
            chrome.storage.session.set({ [STATE_KEY]: states }, () => resolve());
        });
    }

    async function updateBadge(tabId, state) {
        try {
            const text = state === 'on' ? 'ON' : state === 'off' ? 'OFF' : '';
            await chrome.action.setBadgeText({ tabId, text });
            if (text) {
                await chrome.action.setBadgeBackgroundColor({
                    tabId,
                    color: state === 'on' ? '#2e7d32' : '#b71c1c'
                });
            }
        } catch (e) {
            /* tab may be gone */
        }
    }

    async function setTabState(tabId, state) {
        const states = await getStates();
        states[String(tabId)] = { state };
        await saveStates(states);
        await updateBadge(tabId, state);
    }

    async function getTabState(tabId) {
        const states = await getStates();
        const record = states[String(tabId)];
        return record ? record.state || 'auto' : 'auto';
    }

    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
        if (changeInfo.status === 'loading') {
            setTabState(tabId, 'auto').catch(() => {});
        }
    });

    chrome.tabs.onRemoved.addListener((tabId) => {
        getStates()
            .then(async (states) => {
                delete states[String(tabId)];
                await saveStates(states);
            })
            .catch(() => {});
    });

    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
        if (!msg) return;

        if (msg.type === 'adm-get-state') {
            const tabId = sender.tab && sender.tab.id;
            if (!tabId) {
                reply({ state: 'auto' });
                return;
            }
            getTabState(tabId)
                .then((state) => reply({ state }))
                .catch(() => reply({ state: 'auto' }));
            return true;
        }

        if (msg.type === 'adm-get-tab-state') {
            getTabState(msg.tabId)
                .then((state) => reply({ state }))
                .catch(() => reply({ state: 'auto' }));
            return true;
        }

        if (msg.type === 'adm-set-state') {
            setTabState(msg.tabId, msg.state)
                .then(() => reply({ ok: true }))
                .catch(() => reply({ ok: false }));
            return true;
        }
    });

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        // 站点检测缓存的变化不需要通知页面重载配置
        const relevant = Object.keys(changes).some((key) => key !== 'hostResults');
        if (!relevant) return;
        chrome.tabs.query({}, (tabs) => {
            tabs.forEach((tab) => {
                try {
                    const pending = chrome.tabs.sendMessage(tab.id, { type: 'adm-config-changed' });
                    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
                } catch (e) {
                    /* no content script on this tab */
                }
            });
        });
    });
})();
