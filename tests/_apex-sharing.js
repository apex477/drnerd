'use strict';

// Replace only the decision UI in suites that intercept model requests.
// verify-boundary exercises both real buttons with a synthetic bank.
function approveMockSharing(page) {
  return page.addInitScript(() => {
    window.addEventListener('load', () => {
      if (window.ApexPanel) window.ApexPanel.reviewSharing = (message, decide) => {
        if (!message.startsWith('Share study data with ')) return false;
        decide(true);
        return true;
      };
    });
  });
}
module.exports = { approveMockSharing };
