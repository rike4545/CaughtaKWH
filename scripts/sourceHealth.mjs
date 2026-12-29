// Build an explicit inventory of price sources without conflating unlike evidence.
export function buildSourceHealth({ scrape = {}, listedPrices = {}, ocpi = {}, generatedAt = new Date().toISOString() } = {}) {
  const number = key => Number.isFinite(Number(scrape?.[key])) ? Number(scrape[key]) : 0;
  const attempted = number('attempted');
  const validPages = number('validPages');
  const savedHeadlinePrices = number('savedHeadlinePrices');
  const blocked = number('blocked');
  const listed = listedPrices?.prices && typeof listedPrices.prices === 'object'
    ? Object.keys(listedPrices.prices).length : 0;

  let teslaStatus = 'not_attempted';
  if (attempted > 0 && blocked > 0 && validPages === 0) teslaStatus = 'blocked';
  else if (savedHeadlinePrices > 0) teslaStatus = 'observations_saved';
  else if (validPages > 0) teslaStatus = 'pages_reachable_no_price';
  else if (attempted > 0) teslaStatus = 'no_usable_response';

  return {
    schemaVersion: 1,
    generatedAt,
    summary: {
      status: teslaStatus,
      liveTeslaPricesCaptured: savedHeadlinePrices,
      attemptedStations: attempted,
      validTeslaPages: validPages
    },
    sources: {
      teslaPublicPages: {
        kind: 'live_station_observation',
        status: teslaStatus,
        lastCheckedAt: scrape?.generatedAt ?? null,
        attemptedStations: attempted,
        validPages,
        savedObservations: number('savedObservations'),
        savedHeadlinePrices,
        blockedStations: blocked,
        eligibleForLivePriceDisplay: true
      },
      communityReports: {
        kind: 'human_submitted_observation',
        status: 'enabled_pending_review_pipeline',
        workflow: '.github/workflows/ingest-price-report.yml',
        eligibleForLivePriceDisplay: 'only_after_validation_and_approval',
        note: 'Community reports are observations with reporter and review provenance; never silently treated as automated Tesla captures.'
      },
      afdcListedPrices: {
        kind: 'directory_listed_reference',
        status: listed > 0 ? 'available_reference_only' : 'not_available',
        listedStationCount: listed,
        sourceGeneratedAt: listedPrices?.generatedAt ?? null,
        eligibleForLivePriceDisplay: false,
        note: 'AFDC-listed prices are not live Tesla quotes and may not distinguish member from non-member rates.'
      },
      ocpiPublishedTariffs: {\n        kind: 'provider_published_tariff',\n        status: ocpiConfigured ? (ocpiTariffCount > 0 ? 'snapshot_available' : 'snapshot_empty') : 'not_configured',\n        provider: ocpiConfigured ? ocpi.provider : null,\n        sourceFetchedAt: ocpi?.sourceFetchedAt ?? null,\n        importedAt: ocpi?.importedAt ?? null,\n        tariffCount: ocpiTariffCount,\n        connectorLinkCount: ocpiConnectorLinkCount,\n        eligibleForPublishedTariffDisplay: ocpiConfigured && ocpiTariffCount > 0,\n        eligibleForCurrentPriceDisplay: false,\n        note: 'OCPI tariffs are provider-published terms, not independent Tesla observations. Current-price display requires a fresh authorized fetch, station identity mapping, and tariff applicability evaluation.'\n      },\n      teslaFleetApi: {
        kind: 'authorized_account_session_history',
        status: 'not_configured',
        eligibleForNetworkWideLivePriceDisplay: false,
        note: 'Tesla documents charging-session pricing for business accounts that own a vehicle fleet; this is not a public network-wide station tariff feed.'
      }
    },
    safeguards: {
      neverPromoteListedPricesToObservations: true,\n      neverPromoteOcpiTariffsToIndependentObservations: true,
      neverPromotePredictionsToObservedPrices: true,
      retainHistoricalObservationsWhenSourcesFail: true,
      showSourceAndTimestampWithEveryObservation: true
    }
  };
}
