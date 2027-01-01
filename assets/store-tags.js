// Counts which post or ad an Android install came from, with Google Play's own "referrer".
// Only when the page address has utm tags: Google Play links get them, and links inside the site keep them, so they
// are still there after opening another page. Nothing is stored and nothing is sent anywhere else.
// Without tags, or if this file fails, every link stays as it is in the page.
(function () {
  try {
    var PLAY = 'https://play.google.com/store/apps/details?id=com.foodscanrate.app';
    var here = new URLSearchParams(location.search);
    var tags = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']
      .filter(function (name) { return /^[A-Za-z0-9._-]{1,64}$/.test(here.get(name) || ''); })
      .map(function (name) { return [name, here.get(name)]; });
    if (!tags.length) return;
    var referrer = '&referrer=' + encodeURIComponent(tags.map(function (t) { return t.join('='); }).join('&'));

    var tag = function (link) {
      var href = link.getAttribute('href') || '';
      if (href === PLAY) {
        link.setAttribute('href', PLAY + referrer);
      } else if (href.indexOf('intent:') === 0) {
        // "Open in Truth" on a shared product: the address used when Truth is not installed.
        link.setAttribute('href', href.replace('=' + encodeURIComponent(PLAY) + ';', '=' + encodeURIComponent(PLAY + referrer) + ';'));
      } else if (href && href.charAt(0) !== '#') {
        var url = new URL(href, location.href);
        if (url.origin !== location.origin || url.searchParams.has(tags[0][0])) return;
        tags.forEach(function (t) { url.searchParams.set(t[0], t[1]); });
        link.setAttribute('href', url.pathname + url.search + url.hash);
      }
    };
    var tagAll = function () {
      document.querySelectorAll('a[href]').forEach(function (link) {
        try { tag(link); } catch (e) { /* this link stays as it is */ }
      });
    };
    tagAll();
    // Links that a page adds or changes later (help search, My Truth).
    document.addEventListener('click', function (event) {
      try {
        var link = event.target.closest && event.target.closest('a[href]');
        if (link) tag(link);
      } catch (e) { /* the link still works */ }
    }, true);
  } catch (e) { /* the page works without this */ }
})();
