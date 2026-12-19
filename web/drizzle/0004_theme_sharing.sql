CREATE TABLE `theme_sharing` (
	`code` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`item_id` text NOT NULL,
	`access` text NOT NULL,
	`body` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_sharing_owner_item` ON `theme_sharing` (`owner_id`,`item_id`);