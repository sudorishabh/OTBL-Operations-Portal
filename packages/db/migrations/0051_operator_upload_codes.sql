-- Operators' uploads get codes, such as UPL-0031, so each can be told apart
-- and found. Existing uploads are numbered in the order they were added.
ALTER TABLE `wo_site_oprtr_docs` ADD `code` varchar(20);--> statement-breakpoint
UPDATE `wo_site_oprtr_docs` AS `t`
JOIN (
  SELECT `id`, ROW_NUMBER() OVER (ORDER BY `id`) AS `serial` FROM `wo_site_oprtr_docs`
) AS `numbered` ON `numbered`.`id` = `t`.`id`
SET `t`.`code` = CONCAT('UPL-', IF(`numbered`.`serial` < 10000, LPAD(`numbered`.`serial`, 4, '0'), `numbered`.`serial`));--> statement-breakpoint
ALTER TABLE `wo_site_oprtr_docs` MODIFY COLUMN `code` varchar(20) NOT NULL;--> statement-breakpoint
ALTER TABLE `wo_site_oprtr_docs` ADD CONSTRAINT `wo_site_oprtr_docs_code_unique` UNIQUE(`code`);
