-- A history of every change made in the app: who made it, what they did to
-- which record, and for edits the values that changed.
CREATE TABLE `activity_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int,
	`user_name` varchar(255),
	`action` varchar(20) NOT NULL,
	`entity` varchar(50) NOT NULL,
	`entity_id` int,
	`entity_label` varchar(255),
	`work_order_id` int,
	`summary` varchar(255) NOT NULL,
	`procedure` varchar(120) NOT NULL,
	`changes` json,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `activity_log` ADD CONSTRAINT `activity_log_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `activity_created_idx` ON `activity_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `activity_entity_idx` ON `activity_log` (`entity`,`entity_id`);--> statement-breakpoint
CREATE INDEX `activity_user_idx` ON `activity_log` (`user_id`);--> statement-breakpoint
CREATE INDEX `activity_work_order_idx` ON `activity_log` (`work_order_id`);