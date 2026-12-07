;(function (global) {
    'use strict';

    const DEFAULTS = {
        enabled: true,
        skipWhenDark: true,
        darkTint: '#1a1a1a',
        excludeList: [
            'youku.com',
            'v.youku.com',
            'www.douyu.com',
            'www.iqiyi.com',
            'vip.iqiyi.com',
            'mail.qq.com',
            'live.kuaishou.com'
        ]
    };

    const DMConfig = {
        DEFAULTS,

        load(extra) {
            const defaults = Object.assign({}, DEFAULTS, extra || {});
            return new Promise((resolve) => {
                chrome.storage.local.get(defaults, (obj) => resolve(obj));
            });
        },

        save(patch) {
            return new Promise((resolve) => {
                chrome.storage.local.set(patch, () => resolve());
            });
        },

        normalizeList(text) {
            return Array.from(new Set(
                String(text || '')
                    .split('\n')
                    .map((line) => line.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, ''))
                    .filter(Boolean)
            ));
        },

        isExcluded(host, list) {
            return Array.isArray(list) && list.indexOf(host) !== -1;
        }
    };

    global.DMConfig = DMConfig;
})(globalThis);
