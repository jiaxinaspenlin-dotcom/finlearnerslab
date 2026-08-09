-- AlterTable
ALTER TABLE "learning_sessions" ALTER COLUMN "ludwittUserId" SET DATA TYPE TEXT,
ALTER COLUMN "ludwittAppId" SET DATA TYPE TEXT;

-- AlterTable
ALTER TABLE "ludwitt_identities" ALTER COLUMN "ludwittUserId" SET DATA TYPE TEXT;
