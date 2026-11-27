export interface Env {
  AI: Ai;
  DB: D1Database;
  ASSETS: Fetcher;
  FRONT_DESK: DurableObjectNamespace;

  ADMIN_TOKEN?: string;

  BUSINESS_NAME: string;
  BUSINESS_CITY: string;
  BUSINESS_HOURS: string;
  BUSINESS_SERVICES: string;
  BUSINESS_FAQ: string;
  SLOT_MINUTES: string;
  MODEL_ID: string;
  GATEWAY_ID: string;
}
