CREATE TABLE `library_items` (
	`owner_id` text NOT NULL,
	`kind` text NOT NULL,
	`item_id` text NOT NULL,
	`body` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`owner_id`, `kind`, `item_id`)
);
--> statement-breakpoint
CREATE TABLE `published_fonts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`source_id` text NOT NULL,
	`body` text NOT NULL,
	`version` integer NOT NULL,
	`published_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_fonts_published_at` ON `published_fonts` (`published_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_fonts_owner_source_version` ON `published_fonts` (`owner_id`,`source_id`,`version`);