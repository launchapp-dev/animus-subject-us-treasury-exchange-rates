import { describe, expect, it } from "vitest";
import {
  datasetUrl,
  exchangeRateSubjectId,
  exchangeRatesUrl,
  labelsFromRecord,
  listWindow,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseDate,
  parseExchangeRateSubjectId,
  priorityFromRecord,
  recordFromRaw,
  recordsFromResponse,
  sortRecords,
  statusFromRecord,
  subjectFromRecord,
} from "./index";

const config = {
  apiUrl: "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange",
  fields: "record_date,country,currency,country_currency_desc,exchange_rate,effective_date,src_line_nbr",
  sort: "-record_date,country",
  limit: 100,
};

const raw = {
  record_date: "2026-03-31",
  country: "Canada",
  currency: "Dollar",
  country_currency_desc: "Canada-Dollar",
  exchange_rate: "1.438",
  effective_date: "2026-03-31",
  src_line_nbr: "28",
};

const record = {
  id: "2026-03-31:Canada-Dollar:28",
  recordDate: "2026-03-31T00:00:00.000Z",
  effectiveDate: "2026-03-31T00:00:00.000Z",
  country: "Canada",
  currency: "Dollar",
  countryCurrencyDescription: "Canada-Dollar",
  exchangeRate: 1.438,
  sourceLineNumber: 28,
  raw,
};

describe("U.S. Treasury exchange rate helpers", () => {
  it("parses dates, ids, and payloads", () => {
    expect(parseDate("2026-03-31")).toBe("2026-03-31T00:00:00.000Z");
    expect(parseDate("bad", "2026-01-01T00:00:00.000Z")).toBe("2026-01-01T00:00:00.000Z");
    const id = exchangeRateSubjectId(record);
    expect(id.startsWith("us_treasury.exchange_rate:2026-03-31T00%3A00%3A00.000Z:2026-03-31%3ACanada-Dollar%3A28:")).toBe(true);
    expect(parseExchangeRateSubjectId(id)).toEqual(record);
  });

  it("builds URLs and maps raw API records", () => {
    expect(exchangeRatesUrl(config).toString()).toBe(
      "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange?fields=record_date%2Ccountry%2Ccurrency%2Ccountry_currency_desc%2Cexchange_rate%2Ceffective_date%2Csrc_line_nbr&sort=-record_date%2Ccountry&page%5Bsize%5D=100",
    );
    expect(exchangeRatesUrl({ ...config, filter: "country:eq:Canada" }, 2).toString()).toContain("page%5Bnumber%5D=2");
    expect(exchangeRatesUrl({ ...config, filter: "country:eq:Canada" }, 2).toString()).toContain("filter=country%3Aeq%3ACanada");
    expect(datasetUrl()).toBe("https://fiscaldata.treasury.gov/datasets/treasury-reporting-rates-exchange/treasury-reporting-rates-of-exchange");
    expect(recordFromRaw(raw, 0)).toEqual(record);
    expect(recordsFromResponse({ data: [raw] })).toEqual([record]);
  });

  it("maps status, priority, labels, and subjects", () => {
    expect(nativeStatus(record)).toBe("published");
    expect(statusFromRecord(record)).toBe("done");
    expect(priorityFromRecord(record)).toBe(1);
    expect(labelsFromRecord(record)).toEqual(["treasury", "fiscal-data", "exchange-rate", "status:published", "country:canada", "currency:dollar", "record-date:2026-03-31"]);
    const subject = subjectFromRecord(record);
    expect(subject.id).toBe(exchangeRateSubjectId(record));
    expect(subject.kind).toBe("us_treasury.exchange_rate");
    expect(subject.title).toBe("Canada-Dollar: 1.438");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("published");
    expect(subject.priority).toBe(1);
    expect(subject.custom?.exchange_rate).toBe(1.438);
  });

  it("filters configured records and Animus subject filters", () => {
    expect(matchesConfiguredFilters({ ...config, country: "Canada" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, country: "Mexico" }, record)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, currency: "Dollar" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, recordDate: "2026-03-31" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, query: "canada" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, query: "missing" }, record)).toBe(false);
    expect(matchesFilters(config, record, { labels_all: ["country:canada", "currency:dollar"] })).toBe(true);
  });

  it("sorts and windows records", () => {
    expect(sortRecords([{ ...record, country: "Albania" }, record])[0]?.country).toBe("Albania");
    expect(sortRecords([{ ...record, recordDate: "2025-12-31T00:00:00.000Z" }, record])[0]?.country).toBe("Canada");
    expect(listWindow([1, 2, 3, 4], { cursor: "1", limit: 2 }, 50)).toEqual({ items: [2, 3], nextCursor: "3" });
  });
});
