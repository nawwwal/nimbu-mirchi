CREATE TABLE `visit_log` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`visitor` text NOT NULL,
	`user_id` text,
	`channel` text NOT NULL,
	`method` text NOT NULL,
	`path` text NOT NULL,
	`detail` text,
	`status` integer NOT NULL,
	`duration_ms` integer,
	`is_agent` integer NOT NULL,
	`agent_id` text,
	`agent_label` text,
	`agent_confidence` text,
	`user_agent` text,
	`country` text,
	`referer` text
);
--> statement-breakpoint
CREATE INDEX `visit_log_visitor_idx` ON `visit_log` (`visitor`,`seq`);--> statement-breakpoint
CREATE INDEX `visit_log_created_idx` ON `visit_log` (`created_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_addresses` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`full_name` text NOT NULL,
	`line1` text NOT NULL,
	`line2` text,
	`city` text NOT NULL,
	`region` text NOT NULL,
	`postal_code` text NOT NULL,
	`country` text DEFAULT 'IN' NOT NULL,
	`phone` text,
	`is_default` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_addresses`("id", "user_id", "full_name", "line1", "line2", "city", "region", "postal_code", "country", "phone", "is_default", "created_at") SELECT "id", "user_id", "full_name", "line1", "line2", "city", "region", "postal_code", "country", "phone", "is_default", "created_at" FROM `addresses`;--> statement-breakpoint
DROP TABLE `addresses`;--> statement-breakpoint
ALTER TABLE `__new_addresses` RENAME TO `addresses`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `addresses_user_idx` ON `addresses` (`user_id`);