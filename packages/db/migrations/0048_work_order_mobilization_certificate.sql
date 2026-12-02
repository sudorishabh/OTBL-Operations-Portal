-- A work order's mobilization certificate, uploaded once it is created, which
-- formally records the authorization to start work. Existing work orders have
-- none until one is uploaded.
ALTER TABLE `work_orders` ADD `mobilization_documents` json;