import React from 'react';
import { assessPrice, heatmapSlots } from '../dataQuality.js';
import { money, slotLabel } from '../utils/formatters.js';

export function QualitySummary({ predictions }) {
  const results = predictions.map(p => assessPrice(p));
  const counts = new Map();
  for (const result of results) for (const flag of result.flags) counts.set(flag, (counts.get(flag) || 0) + 1);
  return <section className="qualityPanel" aria-label="Price quality diagnostics">
    <h3>Price quality review</h3>
    <p>Observation-level diagnostics, not proof of bad pricing. Flags do not automatically remove data.</p>
    <p>{results.length} rate records · {results.filter(r => r.fresh).length} recent observations</p>
    {counts.size ? <ul>{[...counts].map(([flag, count]) => <li key={flag}>{flag}: {count}</li>)}</ul> : <p>No diagnostic flags.</p>}
  </section>;
}

export function PriceHeatmap({ prediction }) {
  const rows = heatmapSlots(prediction);
  if (!rows.length) return <p>No modeled time-slot data available.</p>;
  const bySlot = new Map(rows.map(row => [row.slot, row]));
  const low = Math.min(...rows.map(r => r.price));
  const high = Math.max(...rows.map(r => r.price));
  return <section className="qualityPanel" aria-label="Modeled daily price heatmap">
    <h3>Daily price heatmap</h3>
    <p>Modeled rates for the selected membership tier, not live quotes. Times follow the model's station schedule.</p>
    <div className="qualityHeatmap">
      {Array.from({ length: 48 }, (_, slot) => {
        const row = bySlot.get(slot);
        const level = row ? (high === low ? 0 : (row.price - low) / (high - low)) : null;
        const label = slotLabel(slot);
        return <div key={slot} className="qualitySlot" style={{ borderColor: row ? 'hsl(' + (120 - level * 120) + ' 55% 42%)' : undefined }} aria-label={label + ': ' + (row ? money(row.price) + ' per kWh, ' + row.samples + ' samples' : 'no estimate')}>
          <small>{label}</small><strong>{row ? money(row.price) : '—'}</strong>
        </div>;
      })}
    </div>
    <p>Lower to higher modeled prices: green to red. Missing slots have no estimate.</p>
  </section>;
}
