import {
  pgTable,
  varchar,
  text,
  timestamp,
  numeric,
  boolean,
  integer,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// 1. Users table
export const users = pgTable(
  "users",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    role: varchar("role", { length: 50 }).notNull().default("USER"), // 'USER' | 'ADMIN'
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_users_role").on(table.role),
  ]
);

// 2. Business Accounts (Tenants)
export const businessAccounts = pgTable(
  "business_accounts",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    businessName: varchar("business_name", { length: 255 }).notNull(),
    ownerName: varchar("owner_name", { length: 255 }).notNull(),
    businessType: varchar("business_type", { length: 100 }).notNull().default("retail"),
    businessEmail: varchar("business_email", { length: 255 }),
    businessPhone: varchar("business_phone", { length: 50 }),
    address: text("address"),
    state: varchar("state", { length: 100 }),
    currency: varchar("currency", { length: 10 }).notNull().default("INR"),
    timezone: varchar("timezone", { length: 100 }).notNull().default("Asia/Kolkata"),
    invoicePrefix: varchar("invoice_prefix", { length: 20 }).notNull().default("BY"),
    receiptPreference: varchar("receipt_preference", { length: 20 }).notNull().default("thermal"), // 'thermal' | 'a4'
    defaultTaxRate: numeric("default_tax_rate", { precision: 5, scale: 2 }).default("0"),
    defaultTaxLabel: varchar("default_tax_label", { length: 50 }).default("GST"),
    gstin: varchar("gstin", { length: 20 }),
    gstRegistrationType: varchar("gst_registration_type", { length: 30 }).notNull().default("REGULAR"), // 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED'
    pan: varchar("pan", { length: 20 }),
    fssai: varchar("fssai", { length: 50 }),
    website: varchar("website", { length: 255 }),
    facebook: varchar("facebook", { length: 100 }),
    instagram: varchar("instagram", { length: 100 }),
    googleReviewLink: varchar("google_review_link", { length: 500 }),
    status: varchar("status", { length: 50 }).notNull().default("ACTIVE"), // 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED'
    subscriptionStatus: varchar("subscription_status", { length: 50 }).notNull().default("TRIAL"), // 'TRIAL' | 'ACTIVE' | 'EXPIRED'
    subscriptionPlan: varchar("subscription_plan", { length: 50 }), // 'MONTHLY' | 'YEARLY'
    billingFrequency: varchar("billing_frequency", { length: 20 }), // 'MONTHLY' | 'YEARLY'
    razorpayCustomerId: varchar("razorpay_customer_id", { length: 100 }),
    razorpaySubscriptionId: varchar("razorpay_subscription_id", { length: 100 }),
    razorpayOrderId: varchar("razorpay_order_id", { length: 100 }),
    razorpayPlanId: varchar("razorpay_plan_id", { length: 100 }),
    razorpaySubscriptionStatus: varchar("razorpay_subscription_status", { length: 50 }), // 'created' | 'authenticated' | 'active' | 'pending' | 'halted' | 'paused' | 'cancelled' | 'completed' | 'expired'
    lastPaymentId: varchar("last_payment_id", { length: 100 }),
    lastPaymentAt: timestamp("last_payment_at", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    trialStartsAt: timestamp("trial_starts_at", { withTimezone: true }).notNull().defaultNow(),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }).notNull(),
    subscriptionStartsAt: timestamp("subscription_starts_at", { withTimezone: true }),
    subscriptionEndsAt: timestamp("subscription_ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_business_accounts_status").on(table.status),
    index("idx_business_accounts_sub_status").on(table.subscriptionStatus),
    index("idx_business_accounts_trial_ends").on(table.trialEndsAt),
    index("idx_business_accounts_rzp_sub").on(table.razorpaySubscriptionId),
  ]
);

// 3. Account Memberships
export const accountMemberships = pgTable(
  "account_memberships",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 50 }).notNull().default("OWNER"), // 'OWNER' | 'STAFF'
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_memberships_account_user").on(table.accountId, table.userId),
    index("idx_memberships_user").on(table.userId),
    index("idx_memberships_account").on(table.accountId),
  ]
);

// 4. Sessions
export const sessions = pgTable(
  "sessions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 255 }).notNull().unique(),
    activeAccountId: varchar("active_account_id", { length: 64 }).references(
      () => businessAccounts.id,
      { onDelete: "set null" }
    ),
    impersonatedByAdminId: varchar("impersonated_by_admin_id", { length: 64 }).references(
      () => users.id,
      { onDelete: "set null" }
    ),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_sessions_token_hash").on(table.tokenHash),
    index("idx_sessions_user").on(table.userId),
    index("idx_sessions_expires_at").on(table.expiresAt),
  ]
);

// 5. Items (Catalog)
export const items = pgTable(
  "items",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    category: varchar("category", { length: 100 }),
    unitLabel: varchar("unit_label", { length: 50 }),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    taxTreatment: varchar("tax_treatment", { length: 30 }).notNull().default("TAXABLE"), // 'TAXABLE' | 'EXEMPT' | 'NIL_RATED' | 'NON_GST'
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 }).notNull().default("0"),
    priceType: varchar("price_type", { length: 20 }).notNull().default("EXCLUSIVE"), // 'EXCLUSIVE' | 'INCLUSIVE'
    hsnSacCode: varchar("hsn_sac_code", { length: 20 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("idx_items_account_id").on(table.accountId, table.id),
    index("idx_items_account_active").on(table.accountId, table.isActive),
    index("idx_items_account_name").on(table.accountId, table.name),
    index("idx_items_account_active_name").on(table.accountId, table.isActive, table.name),
  ]
);

// 6. Customers
export const customers = pgTable(
  "customers",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    phone: varchar("phone", { length: 50 }),
    normalizedPhone: varchar("normalized_phone", { length: 50 }),
    email: varchar("email", { length: 255 }),
    gstin: varchar("gstin", { length: 20 }),
    state: varchar("state", { length: 100 }),
    address: text("address"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("idx_customers_account_id").on(table.accountId, table.id),
    uniqueIndex("idx_customers_account_phone_unique").on(table.accountId, table.normalizedPhone),
    index("idx_customers_account_phone").on(table.accountId, table.normalizedPhone),
    index("idx_customers_account_name").on(table.accountId, table.name),
  ]
);

// 7. Bill Sequences (Atomic number allocator)
export const billSequences = pgTable(
  "bill_sequences",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    currentNumber: integer("current_number").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_bill_sequences_account_year").on(table.accountId, table.year),
  ]
);

// 7b. Staff Members
export const staffMembers = pgTable(
  "staff_members",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 50 }),
    isActive: boolean("is_active").notNull().default(true),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_staff_account_id").on(table.accountId, table.id),
    index("idx_staff_account_active").on(table.accountId, table.isActive),
    index("idx_staff_account_name").on(table.accountId, table.name),
  ]
);

// 8. Bills
export const bills = pgTable(
  "bills",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "restrict" }),
    billNumber: varchar("bill_number", { length: 50 }).notNull(),
    customerId: varchar("customer_id", { length: 64 }).references(() => customers.id, {
      onDelete: "set null",
    }),
    customerNameSnapshot: varchar("customer_name_snapshot", { length: 255 }),
    customerPhoneSnapshot: varchar("customer_phone_snapshot", { length: 50 }),
    staffId: varchar("staff_id", { length: 64 }).references(() => staffMembers.id, {
      onDelete: "set null",
    }),
    staffNameSnapshot: varchar("staff_name_snapshot", { length: 255 }),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
    discountType: varchar("discount_type", { length: 20 }), // 'FIXED' | 'PERCENTAGE'
    discountValue: numeric("discount_value", { precision: 12, scale: 2 }).notNull().default("0"),
    discountAmount: numeric("discount_amount", { precision: 12, scale: 2 }).notNull().default("0"),
    taxEnabled: boolean("tax_enabled").notNull().default(false),
    taxLabel: varchar("tax_label", { length: 50 }).default("GST"),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("0"),
    taxInclusive: boolean("tax_inclusive").notNull().default(false),
    taxableAmount: numeric("taxable_amount", { precision: 12, scale: 2 }).notNull(),
    taxAmount: numeric("tax_amount", { precision: 12, scale: 2 }).notNull().default("0"),
    placeOfSupplyState: varchar("place_of_supply_state", { length: 100 }),
    isInterState: boolean("is_inter_state").notNull().default(false),
    totalCgst: numeric("total_cgst", { precision: 12, scale: 2 }).notNull().default("0"),
    totalSgst: numeric("total_sgst", { precision: 12, scale: 2 }).notNull().default("0"),
    totalIgst: numeric("total_igst", { precision: 12, scale: 2 }).notNull().default("0"),
    totalTax: numeric("total_tax", { precision: 12, scale: 2 }).notNull().default("0"),
    roundOff: numeric("round_off", { precision: 12, scale: 2 }).notNull().default("0"),
    grandTotal: numeric("grand_total", { precision: 12, scale: 2 }).notNull(),
    paymentStatus: varchar("payment_status", { length: 20 }).notNull().default("PAID"), // 'PAID' | 'UNPAID'
    paymentMethod: varchar("payment_method", { length: 20 }).default("CASH"), // 'CASH' | 'UPI' | 'CARD' | 'OTHER'
    amountPaid: numeric("amount_paid", { precision: 12, scale: 2 }).notNull().default("0"),
    status: varchar("status", { length: 20 }).notNull().default("COMPLETED"), // 'COMPLETED' | 'CANCELLED'
    notes: text("notes"),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    payloadHash: varchar("payload_hash", { length: 64 }),
    createdByUserId: varchar("created_by_user_id", { length: 64 }).references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_bills_account_id").on(table.accountId, table.id),
    uniqueIndex("idx_bills_account_number").on(table.accountId, table.billNumber),
    uniqueIndex("idx_bills_account_idempotency").on(table.accountId, table.idempotencyKey),
    index("idx_bills_account_completed").on(table.accountId, table.completedAt),
    index("idx_bills_account_status").on(table.accountId, table.status),
    index("idx_bills_account_completed_status").on(table.accountId, table.completedAt, table.status),
    index("idx_bills_account_customer").on(table.accountId, table.customerId),
    index("idx_bills_account_staff").on(table.accountId, table.staffId),
  ]
);

// 9. Bill Items (Historical Snapshots)
export const billItems = pgTable(
  "bill_items",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    billId: varchar("bill_id", { length: 64 })
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 64 }).references(() => items.id, {
      onDelete: "set null",
    }),
    itemNameSnapshot: varchar("item_name_snapshot", { length: 255 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull(),
    lineSubtotal: numeric("line_subtotal", { precision: 12, scale: 2 }).notNull(),
    hsnSacCode: varchar("hsn_sac_code", { length: 20 }),
    taxTreatment: varchar("tax_treatment", { length: 30 }).default("TAXABLE"),
    priceType: varchar("price_type", { length: 20 }).default("EXCLUSIVE"),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 }).default("0"),
    taxableAmount: numeric("taxable_amount", { precision: 12, scale: 2 }).default("0"),
    cgstRate: numeric("cgst_rate", { precision: 5, scale: 2 }).default("0"),
    cgstAmount: numeric("cgst_amount", { precision: 12, scale: 2 }).default("0"),
    sgstRate: numeric("sgst_rate", { precision: 5, scale: 2 }).default("0"),
    sgstAmount: numeric("sgst_amount", { precision: 12, scale: 2 }).default("0"),
    igstRate: numeric("igst_rate", { precision: 5, scale: 2 }).default("0"),
    igstAmount: numeric("igst_amount", { precision: 12, scale: 2 }).default("0"),
    totalTax: numeric("total_tax", { precision: 12, scale: 2 }).default("0"),
    lineTotal: numeric("line_total", { precision: 12, scale: 2 }).default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_bill_items_account_id").on(table.accountId, table.id),
    index("idx_bill_items_bill").on(table.billId),
    index("idx_bill_items_account").on(table.accountId),
    index("idx_bill_items_account_bill").on(table.accountId, table.billId),
  ]
);

// 10. Shared Bill Links (Public bearer token)
export const sharedBillLinks = pgTable(
  "shared_bill_links",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    billId: varchar("bill_id", { length: 64 })
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 255 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_shared_links_token_hash").on(table.tokenHash),
    index("idx_shared_links_bill").on(table.billId),
  ]
);

// 11. Admin Audit Logs
export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    adminUserId: varchar("admin_user_id", { length: 64 }).references(() => users.id, {
      onDelete: "set null",
    }),
    targetAccountId: varchar("target_account_id", { length: 64 }).references(
      () => businessAccounts.id,
      { onDelete: "set null" }
    ),
    action: varchar("action", { length: 100 }).notNull(),
    details: text("details"),
    impersonationSessionId: varchar("impersonation_session_id", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_audit_logs_target").on(table.targetAccountId),
    index("idx_audit_logs_created").on(table.createdAt),
  ]
);

// 12. Password Resets
export const passwordResets = pgTable(
  "password_resets",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 255 }).notNull().unique(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_pwd_resets_token").on(table.tokenHash),
    index("idx_pwd_resets_user").on(table.userId),
  ]
);

// 13. Paid Setup Requests (Customer onboarding leads)
export const paidSetupRequests = pgTable(
  "paid_setup_requests",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    plan: varchar("plan", { length: 50 }).notNull(),
    businessName: varchar("business_name", { length: 255 }).notNull(),
    contactName: varchar("contact_name", { length: 255 }).notNull(),
    phone: varchar("phone", { length: 50 }).notNull(),
    email: varchar("email", { length: 255 }),
    city: varchar("city", { length: 100 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    index("idx_paid_setup_phone").on(table.phone),
    index("idx_paid_setup_created").on(table.createdAt),
  ]
);

// 14. Billing Spaces (Simultaneous active billing tabs/spaces per account, max 8)
export const billingSpaces = pgTable(
  "billing_spaces",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 80 }).notNull().default("1"),
    position: integer("position").notNull().default(1),
    isDefault: boolean("is_default").notNull().default(false),
    customerName: varchar("customer_name", { length: 255 }),
    customerPhone: varchar("customer_phone", { length: 50 }),
    staffId: varchar("staff_id", { length: 64 }).references(() => staffMembers.id, {
      onDelete: "set null",
    }),
    discountType: varchar("discount_type", { length: 20 }), // 'FIXED' | 'PERCENTAGE'
    discountValue: numeric("discount_value", { precision: 12, scale: 2 }).notNull().default("0"),
    paymentMethod: varchar("payment_method", { length: 20 }).notNull().default("CASH"), // 'CASH' | 'UPI' | 'CARD' | 'OTHER'
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_billing_spaces_account_id").on(table.accountId, table.id),
    index("idx_billing_spaces_account_pos").on(table.accountId, table.position, table.createdAt),
  ]
);

// 15. Billing Space Items (Temporary draft line items per billing space)
export const billingSpaceItems = pgTable(
  "billing_space_items",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    spaceId: varchar("space_id", { length: 64 })
      .notNull()
      .references(() => billingSpaces.id, { onDelete: "cascade" }),
    itemId: varchar("item_id", { length: 64 }).references(() => items.id, {
      onDelete: "set null",
    }),
    itemName: varchar("item_name", { length: 255 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull().default("1"),
    unitLabel: varchar("unit_label", { length: 50 }),
    hsnSacCode: varchar("hsn_sac_code", { length: 20 }),
    taxTreatment: varchar("tax_treatment", { length: 30 }).notNull().default("TAXABLE"),
    gstRate: numeric("gst_rate", { precision: 5, scale: 2 }).notNull().default("0"),
    priceType: varchar("price_type", { length: 20 }).notNull().default("EXCLUSIVE"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_billing_space_items_account_id").on(table.accountId, table.id),
    index("idx_billing_space_items_account_space").on(
      table.accountId,
      table.spaceId,
      table.sortOrder,
      table.createdAt
    ),
  ]
);

// 16. Razorpay Plans (Cached / mapped plan IDs per billing frequency and mode)
export const razorpayPlans = pgTable(
  "razorpay_plans",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    billingFrequency: varchar("billing_frequency", { length: 20 }).notNull(), // 'MONTHLY' | 'YEARLY'
    razorpayPlanId: varchar("razorpay_plan_id", { length: 100 }).notNull().unique(),
    amountPaise: integer("amount_paise").notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("INR"),
    period: varchar("period", { length: 20 }).notNull(), // 'monthly' | 'yearly'
    interval: integer("interval").notNull().default(1),
    isLive: boolean("is_live").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_razorpay_plans_freq_mode").on(table.billingFrequency, table.isLive),
  ]
);

// 17. Account Subscriptions (Full Razorpay subscription records per business account)
export const accountSubscriptions = pgTable(
  "account_subscriptions",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    initiatedByUserId: varchar("initiated_by_user_id", { length: 64 }).references(() => users.id, {
      onDelete: "set null",
    }),
    razorpaySubscriptionId: varchar("razorpay_subscription_id", { length: 100 }).notNull().unique(),
    razorpayPlanId: varchar("razorpay_plan_id", { length: 100 }).notNull(),
    razorpayCustomerId: varchar("razorpay_customer_id", { length: 100 }),
    billingFrequency: varchar("billing_frequency", { length: 20 }).notNull(), // 'MONTHLY' | 'YEARLY'
    amountPaise: integer("amount_paise").notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("INR"),
    status: varchar("status", { length: 50 }).notNull().default("created"),
    currentStart: timestamp("current_start", { withTimezone: true }),
    currentEnd: timestamp("current_end", { withTimezone: true }),
    chargeAt: timestamp("charge_at", { withTimezone: true }),
    lastPaymentId: varchar("last_payment_id", { length: 100 }),
    paidCount: integer("paid_count").notNull().default(0),
    totalCount: integer("total_count"),
    shortUrl: text("short_url"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    metadata: text("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_account_subs_account").on(table.accountId, table.createdAt),
    index("idx_account_subs_status").on(table.accountId, table.status),
  ]
);

// 18. Subscription Payments (Idempotent payment ledger per business account)
export const subscriptionPayments = pgTable(
  "subscription_payments",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    subscriptionId: varchar("subscription_id", { length: 64 }).references(
      () => accountSubscriptions.id,
      { onDelete: "set null" }
    ),
    razorpaySubscriptionId: varchar("razorpay_subscription_id", { length: 100 }),
    razorpayOrderId: varchar("razorpay_order_id", { length: 100 }),
    razorpayPaymentId: varchar("razorpay_payment_id", { length: 100 }).notNull().unique(),
    razorpayInvoiceId: varchar("razorpay_invoice_id", { length: 100 }),
    billingFrequency: varchar("billing_frequency", { length: 20 }),
    amountPaise: integer("amount_paise").notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("INR"),
    status: varchar("status", { length: 50 }).notNull(), // 'captured' | 'authorized' | 'failed' | 'refunded'
    method: varchar("method", { length: 50 }),
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    rawPayload: text("raw_payload"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_sub_payments_account").on(table.accountId, table.createdAt),
    index("idx_sub_payments_rzp_sub").on(table.razorpaySubscriptionId),
  ]
);

// 19. Razorpay Webhook Events (Strict idempotency & audit log)
export const razorpayWebhookEvents = pgTable(
  "razorpay_webhook_events",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    eventKey: varchar("event_key", { length: 255 }).notNull().unique(),
    eventType: varchar("event_type", { length: 100 }).notNull(),
    razorpaySubscriptionId: varchar("razorpay_subscription_id", { length: 100 }),
    razorpayOrderId: varchar("razorpay_order_id", { length: 100 }),
    razorpayPaymentId: varchar("razorpay_payment_id", { length: 100 }),
    accountId: varchar("account_id", { length: 64 }).references(() => businessAccounts.id, {
      onDelete: "set null",
    }),
    processingStatus: varchar("processing_status", { length: 30 }).notNull().default("PROCESSING"),
    errorMessage: text("error_message"),
    payload: text("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_rzp_webhook_event_type").on(table.eventType, table.receivedAt),
    index("idx_rzp_webhook_sub").on(table.razorpaySubscriptionId),
  ]
);

// 20. Subscription Orders (One-time direct pay Razorpay orders per business account)
export const subscriptionOrders = pgTable(
  "subscription_orders",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    initiatedByUserId: varchar("initiated_by_user_id", { length: 64 }).references(() => users.id, {
      onDelete: "set null",
    }),
    razorpayOrderId: varchar("razorpay_order_id", { length: 100 }).notNull().unique(),
    razorpayPaymentId: varchar("razorpay_payment_id", { length: 100 }),
    billingFrequency: varchar("billing_frequency", { length: 20 }).notNull(), // 'MONTHLY' | 'YEARLY'
    durationDays: integer("duration_days").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    currency: varchar("currency", { length: 10 }).notNull().default("INR"),
    status: varchar("status", { length: 30 }).notNull().default("created"), // 'created' | 'paid' | 'failed'
    periodStart: timestamp("period_start", { withTimezone: true }),
    periodEnd: timestamp("period_end", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_sub_orders_account").on(table.accountId, table.createdAt),
    index("idx_sub_orders_status").on(table.accountId, table.status),
  ]
);

// 21. Support Tickets (Customer issues & suggestions raised from Account page)
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    ticketCode: varchar("ticket_code", { length: 32 }).notNull().unique(),
    accountId: varchar("account_id", { length: 64 })
      .notNull()
      .references(() => businessAccounts.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 64 }).references(() => users.id, {
      onDelete: "set null",
    }),
    type: varchar("type", { length: 20 }).notNull().default("ISSUE"), // 'ISSUE' | 'SUGGESTION'
    subject: varchar("subject", { length: 255 }).notNull(),
    message: text("message").notNull(),
    status: varchar("status", { length: 30 }).notNull().default("OPEN"), // 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'
    adminNotes: text("admin_notes"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_support_tickets_account_created").on(table.accountId, table.createdAt),
    index("idx_support_tickets_status_created").on(table.status, table.createdAt),
  ]
);

// Drizzle relations
export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(accountMemberships),
  sessions: many(sessions),
}));

export const businessAccountsRelations = relations(businessAccounts, ({ many }) => ({
  memberships: many(accountMemberships),
  items: many(items),
  customers: many(customers),
  bills: many(bills),
}));

export const billsRelations = relations(bills, ({ one, many }) => ({
  account: one(businessAccounts, {
    fields: [bills.accountId],
    references: [businessAccounts.id],
  }),
  customer: one(customers, {
    fields: [bills.customerId],
    references: [customers.id],
  }),
  items: many(billItems),
  sharedLinks: many(sharedBillLinks),
}));

export const billItemsRelations = relations(billItems, ({ one }) => ({
  bill: one(bills, {
    fields: [billItems.billId],
    references: [bills.id],
  }),
}));

export const billingSpacesRelations = relations(billingSpaces, ({ one, many }) => ({
  account: one(businessAccounts, {
    fields: [billingSpaces.accountId],
    references: [businessAccounts.id],
  }),
  items: many(billingSpaceItems),
}));

export const billingSpaceItemsRelations = relations(billingSpaceItems, ({ one }) => ({
  space: one(billingSpaces, {
    fields: [billingSpaceItems.spaceId],
    references: [billingSpaces.id],
  }),
}));
