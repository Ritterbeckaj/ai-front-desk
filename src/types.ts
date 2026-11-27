export interface Env {
  AI: Ai;
  DB: D1Database;
  ASSETS: Fetcher;
  FRONT_DESK: DurableObjectNamespace;
  NOTIFICATIONS: Queue<NotificationMessage>;

  ADMIN_TOKEN?: string;

  BUSINESS_NAME: string;
  BUSINESS_CITY: string;
  BUSINESS_TIMEZONE: string;
  BUSINESS_HOURS: string;
  BUSINESS_SERVICES: string;
  BUSINESS_FAQ: string;
  SLOT_MINUTES: string;
  MODEL_ID: string;
  GATEWAY_ID: string;

  // SMS (Twilio)
  SMS_ACCOUNT_SID?: string;
  SMS_AUTH_TOKEN?: string;
  SMS_FROM_NUMBER?: string;

  // Calendar (Google)
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_CALENDAR_ID?: string;

  // Payments (Stripe)
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  PUBLIC_BASE_URL?: string;
  PAYMENT_AMOUNT_CENTS?: string;
  PAYMENT_CURRENCY?: string;
}

export type NotificationMessage =
  | {
      type: "sms";
      kind: "confirmation" | "reminder";
      bookingId: string;
      phone: string;
      body: string;
    }
  | {
      type: "calendar";
      bookingId: string;
    };
