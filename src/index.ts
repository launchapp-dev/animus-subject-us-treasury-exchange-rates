import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-us-treasury-exchange-rates";
const VERSION = "0.1.0";
const SUBJECT_KIND = "us_treasury.exchange_rate";
const DEFAULT_API_URL = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange";
const DEFAULT_FIELDS = "record_date,country,currency,country_currency_desc,exchange_rate,effective_date,src_line_nbr";
const DEFAULT_SORT = "-record_date,country";
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 10_000;

interface Config {
  apiUrl: string;
  fields: string;
  filter?: string;
  sort: string;
  query?: string;
  country?: string;
  currency?: string;
  recordDate?: string;
  limit: number;
}

interface RawExchangeRate {
  record_date?: string | null;
  country?: string | null;
  currency?: string | null;
  country_currency_desc?: string | null;
  exchange_rate?: string | number | null;
  effective_date?: string | null;
  src_line_nbr?: string | number | null;
  [key: string]: unknown;
}

interface FiscalDataResponse {
  data?: RawExchangeRate[];
  meta?: {
    count?: number;
    labels?: Record<string, string>;
    dataTypes?: Record<string, string>;
    dataFormats?: Record<string, string>;
    "total-count"?: number;
    "total-pages"?: number;
    [key: string]: unknown;
  };
  links?: Record<string, string>;
  [key: string]: unknown;
}

interface ExchangeRateRecord {
  id: string;
  recordDate: string;
  effectiveDate?: string;
  country: string;
  currency: string;
  countryCurrencyDescription: string;
  exchangeRate: number;
  sourceLineNumber?: number;
  raw: RawExchangeRate;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: optionalEnv("US_TREASURY_EXCHANGE_RATES_API_URL") ?? DEFAULT_API_URL,
    fields: optionalEnv("US_TREASURY_EXCHANGE_RATES_FIELDS") ?? DEFAULT_FIELDS,
    filter: optionalEnv("US_TREASURY_EXCHANGE_RATES_FILTER"),
    sort: optionalEnv("US_TREASURY_EXCHANGE_RATES_SORT") ?? DEFAULT_SORT,
    query: optionalEnv("US_TREASURY_EXCHANGE_RATES_QUERY"),
    country: optionalEnv("US_TREASURY_EXCHANGE_RATES_COUNTRY"),
    currency: optionalEnv("US_TREASURY_EXCHANGE_RATES_CURRENCY"),
    recordDate: optionalEnv("US_TREASURY_EXCHANGE_RATES_RECORD_DATE"),
    limit: readPositiveInt(optionalEnv("US_TREASURY_EXCHANGE_RATES_LIMIT"), DEFAULT_LIMIT, MAX_LIMIT),
  };
}

function normalized(value: string | number | undefined | null, maxLength = 80): string | undefined {
  const label = String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return label ? label.slice(0, maxLength).replace(/-+$/g, "") : undefined;
}

function compactText(value: string | undefined, maxLength = 320): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trim()}...` : text;
}

function parseNumber(value: string | number | null | undefined): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (value === null || value === undefined) return undefined;
  const parsed = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseDate(value: string | null | undefined, fallback = "1970-01-01T00:00:00.000Z"): string {
  const text = value?.trim();
  if (!text) return fallback;
  const isoDate = text.match(/^\d{4}-\d{2}-\d{2}$/) ? `${text}T00:00:00.000Z` : text;
  const millis = Date.parse(isoDate);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : fallback;
}

function dateLabel(iso: string | undefined): string | undefined {
  return iso?.slice(0, 10);
}

function exchangeRatesUrl(config: Config, pageNumber = 1): URL {
  const url = new URL(config.apiUrl);
  url.searchParams.set("fields", config.fields);
  url.searchParams.set("sort", config.sort);
  url.searchParams.set("page[size]", String(config.limit));
  if (pageNumber > 1) url.searchParams.set("page[number]", String(pageNumber));
  if (config.filter) url.searchParams.set("filter", config.filter);
  return url;
}

function encodePayload(record: ExchangeRateRecord): string {
  return Buffer.from(JSON.stringify(record), "utf8").toString("base64url");
}

function decodePayload(payload: string): ExchangeRateRecord {
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as ExchangeRateRecord;
}

function exchangeRateSubjectId(record: ExchangeRateRecord): string {
  return `${SUBJECT_KIND}:${encodeURIComponent(record.recordDate)}:${encodeURIComponent(record.id)}:${encodePayload(record)}`;
}

function parseExchangeRateSubjectId(id: string): ExchangeRateRecord {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const parts = raw.split(":");
  if (parts.length < 3) throw new Error(`expected id '${SUBJECT_KIND}:<record-date>:<rate-id>:<payload>', got '${id}'`);
  const payload = parts.slice(2).join(":");
  if (!payload) throw new Error(`expected id '${SUBJECT_KIND}:<record-date>:<rate-id>:<payload>', got '${id}'`);
  return decodePayload(payload);
}

function datasetUrl(): string {
  return "https://fiscaldata.treasury.gov/datasets/treasury-reporting-rates-exchange/treasury-reporting-rates-of-exchange";
}

function nativeStatus(_record: ExchangeRateRecord): string {
  return "published";
}

function statusFromRecord(_record: ExchangeRateRecord): SubjectStatus {
  return "done";
}

function priorityFromRecord(_record: ExchangeRateRecord): number {
  return 1;
}

function labelsFromRecord(record: ExchangeRateRecord): string[] {
  const labels = new Set<string>(["treasury", "fiscal-data", "exchange-rate", "status:published"]);
  const country = normalized(record.country);
  if (country) labels.add(`country:${country}`);
  const currency = normalized(record.currency);
  if (currency) labels.add(`currency:${currency}`);
  const recordDate = dateLabel(record.recordDate);
  if (recordDate) labels.add(`record-date:${recordDate}`);
  return [...labels];
}

function subjectFromRecord(record: ExchangeRateRecord): Subject {
  return {
    id: exchangeRateSubjectId(record),
    kind: SUBJECT_KIND,
    title: `${record.countryCurrencyDescription}: ${record.exchangeRate}`,
    description: compactText(`${record.exchangeRate} ${record.currency} per 1 U.S. dollar for ${dateLabel(record.recordDate)}.`),
    status: statusFromRecord(record),
    created_at: record.recordDate,
    updated_at: record.effectiveDate ?? record.recordDate,
    labels: labelsFromRecord(record),
    assignee: undefined,
    url: datasetUrl(),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      record_date: record.recordDate,
      effective_date: record.effectiveDate,
      country: record.country,
      currency: record.currency,
      country_currency_desc: record.countryCurrencyDescription,
      exchange_rate: record.exchangeRate,
      source_line_number: record.sourceLineNumber,
      raw: record.raw,
    },
  };
}

function recordFromRaw(raw: RawExchangeRate, index: number): ExchangeRateRecord {
  const recordDate = parseDate(raw.record_date);
  const exchangeRate = parseNumber(raw.exchange_rate);
  const sourceLineNumber = parseNumber(raw.src_line_nbr);
  const country = raw.country?.trim() || "Unknown";
  const currency = raw.currency?.trim() || "Unknown";
  const description = raw.country_currency_desc?.trim() || `${country}-${currency}`;
  return {
    id: `${dateLabel(recordDate) ?? "unknown"}:${description}:${sourceLineNumber ?? index + 1}`,
    recordDate,
    effectiveDate: raw.effective_date ? parseDate(raw.effective_date, recordDate) : undefined,
    country,
    currency,
    countryCurrencyDescription: description,
    exchangeRate: exchangeRate ?? 0,
    sourceLineNumber,
    raw,
  };
}

function recordsFromResponse(response: FiscalDataResponse): ExchangeRateRecord[] {
  if (!Array.isArray(response.data)) return [];
  return response.data.map(recordFromRaw);
}

function matchesConfiguredFilters(config: Config, record: ExchangeRateRecord): boolean {
  if (config.country && normalized(config.country) !== normalized(record.country)) return false;
  if (config.currency && normalized(config.currency) !== normalized(record.currency)) return false;
  if (config.recordDate && config.recordDate !== dateLabel(record.recordDate)) return false;
  if (config.query) {
    const needle = config.query.toLowerCase();
    const haystack = [record.country, record.currency, record.countryCurrencyDescription, record.exchangeRate, record.sourceLineNumber, dateLabel(record.recordDate)].join(" ").toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function matchesFilters(config: Config, record: ExchangeRateRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function sortRecords(records: ExchangeRateRecord[]): ExchangeRateRecord[] {
  return [...records].sort((left, right) => right.recordDate.localeCompare(left.recordDate) || left.country.localeCompare(right.country) || left.currency.localeCompare(right.currency));
}

function listWindow<T>(items: T[], params: SubjectListParams, fallbackLimit: number): { items: T[]; nextCursor: string | null } {
  const offset = params.cursor ? Math.max(0, Number.parseInt(params.cursor, 10) || 0) : 0;
  const requestedLimit = params.limit && Number.isFinite(params.limit) && params.limit > 0 ? Math.trunc(params.limit) : fallbackLimit;
  const limit = Math.min(requestedLimit, fallbackLimit);
  const page = items.slice(offset, offset + limit);
  const nextOffset = offset + page.length;
  return { items: page, nextCursor: nextOffset < items.length ? String(nextOffset) : null };
}

class TreasuryExchangeRatesClient {
  constructor(private readonly config: Config) {}

  async requestJson(url: URL): Promise<FiscalDataResponse> {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME})`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Treasury Fiscal Data API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as FiscalDataResponse).data)) {
      throw new Error("Treasury Fiscal Data API returned an unexpected JSON payload");
    }
    return parsed as FiscalDataResponse;
  }

  async list(): Promise<ExchangeRateRecord[]> {
    const records = recordsFromResponse(await this.requestJson(exchangeRatesUrl(this.config)));
    return sortRecords(records.filter((record) => matchesConfiguredFilters(this.config, record)));
  }

  async get(id: string): Promise<ExchangeRateRecord> {
    return parseExchangeRateSubjectId(id);
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: TreasuryExchangeRatesClient; config: Config } | null = null;
  const runtime = (): { client: TreasuryExchangeRatesClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new TreasuryExchangeRatesClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = (await client.list()).filter((record) => matchesFilters(config, record, params));
      const page = listWindow(records, params, config.limit);
      return {
        subjects: page.items.map(subjectFromRecord),
        next_cursor: page.nextCursor,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      return subjectFromRecord(await client.get(params.id));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: true,
        native_status_values: ["published"],
        status_dispatch_hints: [{ native_status: "published", status: "done" }],
        custom_fields: ["record_date", "effective_date", "country", "currency", "country_currency_desc", "exchange_rate", "source_line_number", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  TreasuryExchangeRatesClient,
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
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "U.S. Treasury Fiscal Data exchange rates subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "US_TREASURY_EXCHANGE_RATES_API_URL", description: `Optional Treasury Fiscal Data API URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_FIELDS", description: "Optional comma-separated Fiscal Data fields to request.", required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_FILTER", description: "Optional Fiscal Data filter expression, such as country:eq:Canada.", required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_SORT", description: `Optional Fiscal Data sort expression. Defaults to ${DEFAULT_SORT}.`, required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_QUERY", description: "Optional local text query over rate metadata.", required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_COUNTRY", description: "Optional local country filter such as Canada.", required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_CURRENCY", description: "Optional local currency filter such as Dollar.", required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_RECORD_DATE", description: "Optional local record date filter in YYYY-MM-DD format.", required: false },
    { name: "US_TREASURY_EXCHANGE_RATES_LIMIT", description: `Optional list page size from 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`, required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
