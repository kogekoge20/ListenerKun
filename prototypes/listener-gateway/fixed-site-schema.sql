CREATE TABLE `listener_bridge` (
	`slot` text PRIMARY KEY NOT NULL,
	`origin` text NOT NULL,
	`lease` text NOT NULL,
	`lease_until` integer NOT NULL,
	`end_at` integer NOT NULL
);
