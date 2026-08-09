-- CreateTable
CREATE TABLE "ludwitt_oauth_tokens" (
    "id" UUID NOT NULL,
    "identityId" UUID NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "scope" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ludwitt_oauth_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ludwitt_oauth_tokens_identityId_key" ON "ludwitt_oauth_tokens"("identityId");

-- AddForeignKey
ALTER TABLE "ludwitt_oauth_tokens" ADD CONSTRAINT "ludwitt_oauth_tokens_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "ludwitt_identities"("id") ON DELETE CASCADE ON UPDATE CASCADE;
