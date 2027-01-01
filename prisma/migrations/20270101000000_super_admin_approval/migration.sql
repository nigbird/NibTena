-- New super admin accounts wait for a second super admin to approve them.
-- Existing accounts stay approved.
ALTER TABLE "SuperAdmin" ADD COLUMN "approvalStatus" TEXT NOT NULL DEFAULT 'approved',
ADD COLUMN "createdById" INTEGER;

ALTER TABLE "SuperAdmin" ADD CONSTRAINT "SuperAdmin_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "SuperAdmin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
