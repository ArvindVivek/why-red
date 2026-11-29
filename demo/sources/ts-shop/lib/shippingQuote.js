'use strict';

const RATES_BY_ZONE = { 9: 799, 1: 1299 };

// Stands in for the shipping partner's quote API. Its answer time varies from call to call,
// the way the real partner's does, which is what makes a tight deadline in a test fail at random.
function fetchShippingQuote(zip) {
  const zone = Number(String(zip)[0]);
  const latencyMs = 25 + Math.random() * 40;
  return new Promise((resolve) => {
    setTimeout(() => resolve({ zip, cents: RATES_BY_ZONE[zone] ?? 999 }), latencyMs);
  });
}

module.exports = { fetchShippingQuote };
