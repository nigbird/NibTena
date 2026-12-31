-- YagoutPay is now set up by the bank's admins with maker/checker approval,
-- so hospitals no longer have a permission for it.
DELETE FROM "RolePermission" WHERE "permissionId" IN (SELECT "id" FROM "Permission" WHERE "key" = 'PaymentSettings:Manage');
DELETE FROM "Permission" WHERE "key" = 'PaymentSettings:Manage';
