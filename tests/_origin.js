'use strict';
/* Whether a request is for exactly one origin: scheme, host and port.
 *
 * A test that intercepts a provider's requests used to ask whether the URL
 * CONTAINS the provider's host name (CodeQL js/incomplete-url-substring-
 * sanitization, alert 97 on tests/verify-backup.js). That is also true of
 * https://generativelanguage.googleapis.com.example.invalid/, of the name in a
 * path or a query, of another port and of plain http, so a request it was meant
 * to stub could be passed through to the network, or one it was not meant to
 * could be stubbed. This parses instead, and anything that is not a URL is no
 * match. It takes a string, a URL or a Request, and is self-contained so a
 * suite can hand its source to a page (atOrigin.toString()).
 * tests/verify-bankidentity-pure.js holds it to each of those cases. */
function atOrigin(input, origin) {
  let href;
  try {
    href = typeof input === 'string' ? input
      : input && typeof input.url === 'string' ? input.url
      : input && typeof input.href === 'string' ? input.href : null;
  } catch (_) { return false; }
  if (typeof href !== 'string') return false;
  let u, want;
  try { u = new URL(href); want = new URL(origin); } catch (_) { return false; }
  return want.origin !== 'null' && u.origin === want.origin;
}
module.exports = { atOrigin };
