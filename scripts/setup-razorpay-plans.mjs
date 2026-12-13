import fs from "fs";
import crypto from "crypto";
import { neon, neonConfig } from "@neondatabase/serverless";

if (fs.existsSync(".env")) {
  const envContent = fs.readFileSync(".env", "utf8");
  for (const line of envContent.split("\n")) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2]?.trim();
    }
  }
}

const keyId = process.env.RAZORPAY_KEY_ID?.trim();
const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
const rawDbUrl = process.env.DATABASE_URL?.trim();

if (!keyId || !keySecret) {
  console.error("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required.");
  process.exit(1);
}

const isLive = keyId.startsWith("rzp_live_");
const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;

const PLANS = [
  {
    frequency: "MONTHLY",
    name: "BillYours Monthly Plan",
    description: "BillYours Monthly Subscription (₹299/month)",
    amountPaise: 29900,
    currency: "INR",
    period: "monthly",
    interval: 1,
  },
  {
    frequency: "YEARLY",
    name: "BillYours Yearly Plan",
    description: "BillYours Yearly Subscription (₹2,999/year)",
    amountPaise: 299900,
    currency: "INR",
    period: "yearly",
    interval: 1,
  },
];

async function razorpayFetch(path, options = {}) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: options.method || "GET",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.description || `Razorpay error ${res.status}`);
  }
  return data;
}

async function main() {
  console.log(`Checking Razorpay plans (${isLive ? "LIVE" : "TEST"} mode)...`);
  const existing = await razorpayFetch("/plans?count=100");
  const items = existing.items || [];

  let sql = null;
  if (rawDbUrl) {
    const dbUrl = rawDbUrl
      .replace(/&channel_binding=require/g, "")
      .replace(/\?channel_binding=require&?/g, "?");
    neonConfig.fetchEndpoint = (h) => `https://${h}/sql`;
    sql = neon(dbUrl);
  }

  const results = {};

  for (const def of PLANS) {
    let matched = items.find(
      (p) =>
        p.period === def.period &&
        Number(p.interval) === def.interval &&
        Number(p.item?.amount) === def.amountPaise &&
        String(p.item?.currency || "").toUpperCase() === def.currency &&
        (p.notes?.app === "billyours" || p.item?.name === def.name)
    );

    if (!matched) {
      console.log(`Creating ${def.frequency} plan in Razorpay...`);
      matched = await razorpayFetch("/plans", {
        method: "POST",
        body: {
          period: def.period,
          interval: def.interval,
          item: {
            name: def.name,
            amount: def.amountPaise,
            currency: def.currency,
            description: def.description,
          },
          notes: {
            app: "billyours",
            billing_frequency: def.frequency,
          },
        },
      });
    } else {
      console.log(`Reusing existing ${def.frequency} plan: ${matched.id}`);
    }

    results[def.frequency] = matched.id;

    if (sql) {
      const rowId = "rpl_" + crypto.randomBytes(8).toString("hex");
      await sql`
        INSERT INTO razorpay_plans (
          id, billing_frequency, razorpay_plan_id, amount_paise, currency, period, interval, is_live, created_at, updated_at
        )
        VALUES (
          ${rowId}, ${def.frequency}, ${matched.id}, ${def.amountPaise}, ${def.currency}, ${def.period}, ${def.interval}, ${isLive}, NOW(), NOW()
        )
        ON CONFLICT (billing_frequency, is_live)
        DO UPDATE SET
          razorpay_plan_id = EXCLUDED.razorpay_plan_id,
          updated_at = NOW();
      `;
    }
  }

  console.log("\nAdd these to your .env / Vercel environment variables:");
  console.log(`RAZORPAY_PLAN_ID_MONTHLY=${results.MONTHLY}`);
  console.log(`RAZORPAY_PLAN_ID_YEARLY=${results.YEARLY}`);
}

main().catch((err) => {
  console.error("Setup failed:", err);
  process.exit(1);
});
