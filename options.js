;(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);

    (async function init() {
        const cfg = await DMConfig.load();
        $('enabled').checked = cfg.enabled !== false;
        $('skipWhenDark').checked = cfg.skipWhenDark !== false;
        $('excludeList').value = (cfg.excludeList || []).join('\n');

        $('save').addEventListener('click', async () => {
            await DMConfig.save({
                enabled: $('enabled').checked,
                skipWhenDark: $('skipWhenDark').checked,
                excludeList: DMConfig.normalizeList($('excludeList').value)
            });
            $('excludeList').value = DMConfig.normalizeList($('excludeList').value).join('\n');
            $('saved').textContent = '已保存';
            setTimeout(() => { $('saved').textContent = ''; }, 2000);
        });
    })();
})();
