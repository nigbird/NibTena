-- Keys for YagoutPay's hosted checkout API. The columns for the retired
-- form-post API (yagoutMeId, yagoutEncryptionKey, yagoutPostUrl) are kept but unused.
-- AlterTable
ALTER TABLE "Hospital" ADD COLUMN     "yagoutPublishableKey" TEXT,
ADD COLUMN     "yagoutSecretKey" TEXT,
ADD COLUMN     "yagoutWebhookSecret" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Hospital_yagoutPublishableKey_key" ON "Hospital"("yagoutPublishableKey");
