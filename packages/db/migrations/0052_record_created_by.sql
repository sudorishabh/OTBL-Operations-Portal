-- Records that had no creator get one: the user who added each client, main
-- client, office, site, vendor, work order site, site document and
-- bioremediation record, so the app can show who added it. Rows added before
-- this have no creator.
ALTER TABLE `bio_oil_zapping` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `bio_samples` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `biorem_cont_soil` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `clients` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `contractors` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `offices` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `parent_clients` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `sites` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `work_order_site_docs` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `work_order_sites` ADD `created_by` int;--> statement-breakpoint
ALTER TABLE `bio_oil_zapping` ADD CONSTRAINT `bio_oil_zapping_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `bio_samples` ADD CONSTRAINT `bio_samples_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `biorem_cont_soil` ADD CONSTRAINT `biorem_cont_soil_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `clients` ADD CONSTRAINT `clients_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `contractors` ADD CONSTRAINT `contractors_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `offices` ADD CONSTRAINT `offices_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `parent_clients` ADD CONSTRAINT `parent_clients_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sites` ADD CONSTRAINT `sites_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `work_order_site_docs` ADD CONSTRAINT `work_order_site_docs_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `work_order_sites` ADD CONSTRAINT `work_order_sites_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;