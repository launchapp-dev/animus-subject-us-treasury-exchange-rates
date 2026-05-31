# animus-subject-us-treasury-exchange-rates

U.S. Treasury Fiscal Data exchange rates subject backend for Animus.

## Install

```bash
animus plugin install launchapp-dev/animus-subject-us-treasury-exchange-rates --require-signature
```

## Configuration

Optional environment:

- `US_TREASURY_EXCHANGE_RATES_API_URL` defaults to `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange`.
- `US_TREASURY_EXCHANGE_RATES_FIELDS` overrides the comma-separated Fiscal Data field list.
- `US_TREASURY_EXCHANGE_RATES_FILTER` passes an optional Fiscal Data filter expression, such as `country:eq:Canada`.
- `US_TREASURY_EXCHANGE_RATES_SORT` passes an optional Fiscal Data sort expression. Defaults to `-record_date,country`.
- `US_TREASURY_EXCHANGE_RATES_QUERY` applies a local text query to returned rate metadata.
- `US_TREASURY_EXCHANGE_RATES_COUNTRY` filters locally by country, such as `Canada`.
- `US_TREASURY_EXCHANGE_RATES_CURRENCY` filters locally by currency, such as `Dollar`.
- `US_TREASURY_EXCHANGE_RATES_RECORD_DATE` filters locally by record date in `YYYY-MM-DD` format.
- `US_TREASURY_EXCHANGE_RATES_LIMIT` caps each list page between 1 and 10000 rates. Defaults to `100`.

## Subject Kind

This plugin serves `us_treasury.exchange_rate` subjects. Subject ids are shaped as:

```text
us_treasury.exchange_rate:2026-03-31T00%3A00%3A00.000Z:2026-03-31%3ACanada-Dollar%3A28:<encoded-rate-payload>
```

The plugin maps public Treasury Reporting Rates of Exchange records to Animus
subjects. Record date, effective date, country, currency, country-currency
description, exchange rate, source line number, and raw decoded metadata are
preserved in `custom`.

## Source

The default source is the public U.S. Treasury Fiscal Data API:

- `https://fiscaldata.treasury.gov/api-documentation/`
- `https://fiscaldata.treasury.gov/datasets/treasury-reporting-rates-exchange/treasury-reporting-rates-of-exchange`
- `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange`
