-- Job orders get the portal's own code, such as JOB-0004, apart from the job
-- number the client gives them. Existing job orders are numbered in the order
-- they were added.
ALTER TABLE `job_orders` ADD `code` varchar(20);--> statement-breakpoint
UPDATE `job_orders` AS `t`
JOIN (
  SELECT `id`, ROW_NUMBER() OVER (ORDER BY `id`) AS `serial` FROM `job_orders`
) AS `numbered` ON `numbered`.`id` = `t`.`id`
SET `t`.`code` = CONCAT('JOB-', IF(`numbered`.`serial` < 10000, LPAD(`numbered`.`serial`, 4, '0'), `numbered`.`serial`));--> statement-breakpoint
ALTER TABLE `job_orders` MODIFY COLUMN `code` varchar(20) NOT NULL;--> statement-breakpoint
ALTER TABLE `job_orders` ADD CONSTRAINT `job_orders_code_unique` UNIQUE(`code`);
