# Marketplace collection

ValueFindr ships with seven independently controlled connector registrations. Each uses the authorised JSON feed adapter. The connector status page shows enablement, static source quality, collection attempts, last success and errors. Live credentials and approved endpoints must be supplied by the operator before enabling any of the seven sources.

| Source | Feed environment prefix | Allowed use to confirm with the provider |
| --- | --- | --- |
| Cash Converters South Africa | FEED_CASH_CONVERTERS | Arrange an approved feed with Cash Converters. Its [webshop terms](https://www.cashconverters.co.za/shop/terms) require written consent for this kind of automated monitoring. |
| Cash Crusaders | FEED_CASH_CRUSADERS | Arrange an approved second-hand retail feed. [Cash Crusaders terms](https://cashcrusaders.co.za/termsandconditions) |
| Facebook Marketplace | FEED_FACEBOOK | Obtain express permission and an endpoint covering the intended collection and reuse. [Meta automated collection guidance](https://about.fb.com/news/2021/04/how-we-combat-scraping/) |
| Gumtree South Africa | FEED_GUMTREE | Arrange a licence or approved feed for extraction. [Gumtree terms](https://support.gumtree.co.za/portal/en/kb/articles/gumtree-terms-of-use) |
| Bob Shop | FEED_BOB_SHOP | Confirm access scope. The documented Tools API lets sellers manage their own listings and paid orders. [Bob Shop Tools API](https://api-docs.bob.co.za/bst) |
| Takealot | FEED_TAKEALOT | Obtain an approved retail benchmark feed. The documented Marketplace API covers seller offers, orders and related merchant operations. [Takealot Marketplace API](https://marketplace-api.takealot.com/v1/docs) |
| Makro | FEED_MAKRO | Arrange an approved retail benchmark feed. [Makro Marketplace Seller Centre](https://seller.makro.co.za/) |

## Set up a feed

1. Agree the source’s collection and reuse scope with the provider. Obtain an HTTPS URL returning the schema below. Use a provider-owned endpoint or a normaliser that you operate with approved upstream access.
2. Set the prefix followed by _URL in .env. If needed, also set _TOKEN for a bearer credential. Keep both available to the app and worker. Update the app and worker after configuration changes.
3. Create the relevant products in the live catalogue. In Data sources, enable the connector as an admin or select **Enable configured feeds** to enable all available sources.
4. Switch to the live workspace and select **Collect now**, or wait for the configured interval. You can also run **docker compose exec worker node server/worker.mjs --once** or, for the local Node launch, **node --env-file-if-exists=.env server/worker.mjs --once**. Inspect collection status in Data sources.
5. Check an imported listing’s provenance, price history and matching variant before using it for buying decisions.

## Feed format

Return an object containing a listings array with at most 1,000 rows and 2 MB per request. Money is in ZAR. Use stable external IDs per source. For variants with storage, give the capacity along with the manufacturer model number or send an exact EAN. Brand, model and capacity can also yield a match if they identify one product. Include supported South African province and condition labels as shown in the app.

    {
      "listings": [{
        "external_id": "provider-sku-123",
        "title": "Apple iPhone 14 128 GB",
        "brand": "Apple",
        "model": "iPhone 14",
        "model_number": "A2882",
        "storage": "128 GB",
        "price": "6500.00",
        "province": "Gauteng",
        "city": "Springs",
        "suburb": "",
        "condition": "Used – Good",
        "status": "active",
        "url": "https://feed.example.test/listing/provider-sku-123",
        "image_url": ""
      }]
    }

Supported feed statuses are active, removed, expired, unavailable and unknown. Omitted rows keep their prior recorded status. The collector never creates transactions from listing metadata. Enter sales with transaction evidence in Verified sales. The app stores the observation time on each approved-feed fetch, and conditional requests reuse the provider’s ETag. Invalid or unmatched rows are skipped and counted on the source page. A feed with skipped rows is re-evaluated on its next run so that catalogue additions can resolve a match.

For a new source, add its definition in server/store.mjs. For a different upstream format, register an adapter in server/connectors.mjs whose collect method returns normalised rows or an unchanged response. Add fixture tests and only enable a real feed after checking it with provider-approved credentials.
