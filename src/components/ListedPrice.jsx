import React from 'react';
import { Info } from 'lucide-react';
import { calendarDate, money } from '../utils/formatters.js';

const SOURCE_URL = 'https://afdc.energy.gov/stations/';

// Listed prices come from a government directory, not from Tesla, and are never mixed into
// observed prices, cost estimates, comparisons or predictions.
export function ListedPriceNotice({ listed }) {
  if (!listed) return null;
  return <div className="listedNotice" role="note" aria-label="Listed price, not live">
    <Info size={20} aria-hidden="true" />
    <div>
      <strong>Listed, not live: {money(listed.pricePerKwh)}/kWh</strong>
      <p>From the US Department of Energy <a href={SOURCE_URL} target="_blank" rel="noreferrer">station directory</a>, {listed.confirmedOn ? `last confirmed ${calendarDate(listed.confirmedOn)}` : 'with no confirmation date'}. It does not say whether this is the member or non-Tesla rate. Check Tesla for the price before you charge.</p>
    </div>
  </div>;
}
