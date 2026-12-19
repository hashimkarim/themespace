import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// Better Auth's core schema. Auth owns credentials, cookies, and session lifecycle.
export const user = sqliteTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});
export const session = sqliteTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("idx_auth_session_user").on(table.userId)],
);
export const account = sqliteTable(
  "auth_account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", {
      mode: "timestamp_ms",
    }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", {
      mode: "timestamp_ms",
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_auth_account_user").on(table.userId),
    uniqueIndex("idx_auth_account_provider").on(
      table.providerId,
      table.accountId,
    ),
  ],
);
export const verification = sqliteTable(
  "auth_verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_auth_verification_identifier").on(table.identifier)],
);
export const rateLimit = sqliteTable("auth_rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: integer("last_request").notNull(),
});

/** A device asking to sign in with a code (Better Auth's device authorization). */
export const deviceCode = sqliteTable("auth_device_code", {
  id: text("id").primaryKey(),
  deviceCode: text("device_code").notNull().unique(),
  userCode: text("user_code").notNull().unique(),
  userId: text("user_id"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  status: text("status").notNull(),
  lastPolledAt: integer("last_polled_at", { mode: "timestamp_ms" }),
  pollingInterval: integer("polling_interval"),
  clientId: text("client_id"),
  scope: text("scope"),
});

export const drafts = sqliteTable("theme_drafts", {
  ownerId: text("owner_id").primaryKey(),
  body: text("body").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const publishedThemes = sqliteTable(
  "published_themes",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    sourceId: text("source_id").notNull(),
    body: text("body").notNull(),
    version: integer("version").notNull(),
    publishedAt: text("published_at").notNull(),
  },
  (table) => [
    index("idx_themes_published_at").on(table.publishedAt),
    uniqueIndex("idx_themes_owner_source_version").on(
      table.ownerId,
      table.sourceId,
      table.version,
    ),
  ],
);
/** Each saved theme's code, and who else it opens for. */
export const themeSharing = sqliteTable(
  "theme_sharing",
  {
    code: text("code").primaryKey(),
    ownerId: text("owner_id").notNull(),
    itemId: text("item_id").notNull(),
    access: text("access").notNull(),
    /** The version last shared; none while private. */
    body: text("body"),
  },
  (table) => [
    uniqueIndex("idx_sharing_owner_item").on(table.ownerId, table.itemId),
  ],
);
/** Private presets a person edits on any of their devices. */
export const libraryItems = sqliteTable(
  "library_items",
  {
    ownerId: text("owner_id").notNull(),
    kind: text("kind").notNull(),
    itemId: text("item_id").notNull(),
    body: text("body").notNull(),
    revision: integer("revision").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.kind, table.itemId] }),
  ],
);
export const publishedFonts = sqliteTable(
  "published_fonts",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    sourceId: text("source_id").notNull(),
    body: text("body").notNull(),
    version: integer("version").notNull(),
    publishedAt: text("published_at").notNull(),
  },
  (table) => [
    index("idx_fonts_published_at").on(table.publishedAt),
    uniqueIndex("idx_fonts_owner_source_version").on(
      table.ownerId,
      table.sourceId,
      table.version,
    ),
  ],
);
