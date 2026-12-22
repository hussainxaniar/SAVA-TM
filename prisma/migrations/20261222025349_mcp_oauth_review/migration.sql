/*
  Warnings:

  - You are about to drop the column `previousRefreshHash` on the `OAuthGrant` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "OAuthGrant_previousRefreshHash_key";

-- AlterTable
ALTER TABLE "OAuthGrant" DROP COLUMN "previousRefreshHash";

-- CreateTable
CREATE TABLE "OAuthUsedRefresh" (
    "tokenHash" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "rotatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OAuthUsedRefresh_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateIndex
CREATE INDEX "OAuthUsedRefresh_grantId_idx" ON "OAuthUsedRefresh"("grantId");

-- CreateIndex
CREATE INDEX "OAuthGrant_clientId_idx" ON "OAuthGrant"("clientId");

-- AddForeignKey
ALTER TABLE "OAuthUsedRefresh" ADD CONSTRAINT "OAuthUsedRefresh_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "OAuthGrant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
