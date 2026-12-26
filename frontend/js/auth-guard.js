(function () {
    'use strict';
    var hasUser = false;
    var storages = [window.localStorage, window.sessionStorage];
    for (var i = 0; i < storages.length; i++) {
        try {
            var parsed = JSON.parse(storages[i].getItem('user') || 'null');
            if (parsed && parsed.username) {
                hasUser = true;
                break;
            }
        } catch (e) { /* ignore */ }
    }
    if (!hasUser) {
        window.location.replace('login.html');
    }
})();
