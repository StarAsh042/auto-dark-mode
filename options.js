;(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);

    function renderHosts(map) {
        const list = $('hostList');
        list.innerHTML = '';
        const entries = Object.entries(map || {}).sort((a, b) => a[0].localeCompare(b[0]));
        if (!entries.length) {
            const li = document.createElement('li');
            li.className = 'empty';
            li.textContent = '尚无记录';
            list.appendChild(li);
            return;
        }
        entries.forEach(([host, value]) => {
            const li = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = host;
            const badge = document.createElement('span');
            badge.className = 'badge ' + (value === 'dark' ? 'dark' : 'light');
            badge.textContent = value === 'dark' ? '暗色' : '浅色';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'remove';
            btn.title = '删除记录';
            btn.textContent = '✕';
            btn.addEventListener('click', () => {
                chrome.storage.local.get('hostResults', (obj) => {
                    const current = obj.hostResults || {};
                    delete current[host];
                    chrome.storage.local.set({ hostResults: current });
                });
            });
            li.append(name, badge, btn);
            list.appendChild(li);
        });
    }

    function loadHosts() {
        chrome.storage.local.get('hostResults', (obj) => renderHosts(obj.hostResults));
    }

    function renderTint(value) {
        $('darkTint').value = value;
        $('darkTintValue').textContent = value;
        document.querySelector('.tint-preview').style.background = value;
    }

    (async function init() {
        const cfg = await DMConfig.load();
        $('enabled').checked = cfg.enabled !== false;
        $('skipWhenDark').checked = cfg.skipWhenDark !== false;
        $('excludeList').value = (cfg.excludeList || []).join('\n');
        renderTint(cfg.darkTint || DMConfig.DEFAULTS.darkTint);
        $('darkTint').addEventListener('input', (e) => renderTint(e.target.value));

        $('save').addEventListener('click', async () => {
            await DMConfig.save({
                enabled: $('enabled').checked,
                skipWhenDark: $('skipWhenDark').checked,
                darkTint: $('darkTint').value,
                excludeList: DMConfig.normalizeList($('excludeList').value)
            });
            $('excludeList').value = DMConfig.normalizeList($('excludeList').value).join('\n');
            $('saved').textContent = '已保存';
            setTimeout(() => { $('saved').textContent = ''; }, 2000);
        });

        loadHosts();
        $('clearHosts').addEventListener('click', () => {
            chrome.storage.local.set({ hostResults: {} });
        });
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes.hostResults) {
                renderHosts(changes.hostResults.newValue);
            }
        });
    })();
})();
