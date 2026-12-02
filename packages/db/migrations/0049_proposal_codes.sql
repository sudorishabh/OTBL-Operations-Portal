-- Proposals get codes numbered as they are added, such as PRP-0005, in place
-- of a typed code. Existing proposals are numbered in the order they were
-- added and keep their typed code as a reference number.
ALTER TABLE `proposals` ADD `reference_number` varchar(255);--> statement-breakpoint
UPDATE `proposals` SET `reference_number` = `code`;--> statement-breakpoint
-- A typed code could already read like a new one, so every code is cleared
-- to a placeholder first, keeping the unique index happy along the way.
UPDATE `proposals` SET `code` = CONCAT('tmp-', `id`);--> statement-breakpoint
UPDATE `proposals` AS `t`
JOIN (
  SELECT `id`, ROW_NUMBER() OVER (ORDER BY `id`) AS `serial` FROM `proposals`
) AS `numbered` ON `numbered`.`id` = `t`.`id`
SET `t`.`code` = CONCAT('PRP-', IF(`numbered`.`serial` < 10000, LPAD(`numbered`.`serial`, 4, '0'), `numbered`.`serial`));--> statement-breakpoint
ALTER TABLE `proposals` MODIFY COLUMN `code` varchar(20) NOT NULL;
