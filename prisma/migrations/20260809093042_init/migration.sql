-- CreateEnum
CREATE TYPE "EventDeliveryStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED');

-- CreateEnum
CREATE TYPE "LudwittEventType" AS ENUM ('lesson_started', 'lesson_completed', 'quiz_submitted', 'session_heartbeat');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ludwitt_identities" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "ludwittUserId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ludwitt_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "ludwittUserId" UUID NOT NULL,
    "ludwittAppId" UUID NOT NULL,
    "sessionTokenHash" TEXT NOT NULL,
    "launchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "learning_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "labs" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "labs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scenarios" (
    "id" UUID NOT NULL,
    "labId" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "scenarioData" JSONB NOT NULL,
    "order" INTEGER NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attempts" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "learningSessionId" UUID NOT NULL,
    "scenarioId" UUID NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "responseData" JSONB NOT NULL,
    "resultData" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reflections" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "labId" UUID NOT NULL,
    "response" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reflections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lab_progress" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "labId" UUID NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "currentScenarioId" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ludwitt_event_records" (
    "id" UUID NOT NULL,
    "learningSessionId" UUID NOT NULL,
    "eventType" "LudwittEventType" NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "deliveryStatus" "EventDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastHttpStatus" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "ludwitt_event_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "internal_activity" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "learningSessionId" UUID,
    "activityType" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "internal_activity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ludwitt_identities_userId_key" ON "ludwitt_identities"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ludwitt_identities_ludwittUserId_key" ON "ludwitt_identities"("ludwittUserId");

-- CreateIndex
CREATE UNIQUE INDEX "learning_sessions_sessionTokenHash_key" ON "learning_sessions"("sessionTokenHash");

-- CreateIndex
CREATE INDEX "learning_sessions_userId_lastActiveAt_idx" ON "learning_sessions"("userId", "lastActiveAt");

-- CreateIndex
CREATE INDEX "learning_sessions_ludwittUserId_ludwittAppId_idx" ON "learning_sessions"("ludwittUserId", "ludwittAppId");

-- CreateIndex
CREATE UNIQUE INDEX "labs_slug_key" ON "labs"("slug");

-- CreateIndex
CREATE INDEX "labs_order_idx" ON "labs"("order");

-- CreateIndex
CREATE INDEX "scenarios_labId_order_idx" ON "scenarios"("labId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "scenarios_labId_slug_key" ON "scenarios"("labId", "slug");

-- CreateIndex
CREATE INDEX "attempts_userId_scenarioId_idx" ON "attempts"("userId", "scenarioId");

-- CreateIndex
CREATE INDEX "attempts_learningSessionId_idx" ON "attempts"("learningSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "attempts_userId_scenarioId_attemptNumber_key" ON "attempts"("userId", "scenarioId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "reflections_userId_labId_key" ON "reflections"("userId", "labId");

-- CreateIndex
CREATE INDEX "lab_progress_userId_idx" ON "lab_progress"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "lab_progress_userId_labId_key" ON "lab_progress"("userId", "labId");

-- CreateIndex
CREATE INDEX "ludwitt_event_records_learningSessionId_createdAt_idx" ON "ludwitt_event_records"("learningSessionId", "createdAt");

-- CreateIndex
CREATE INDEX "ludwitt_event_records_deliveryStatus_createdAt_idx" ON "ludwitt_event_records"("deliveryStatus", "createdAt");

-- CreateIndex
CREATE INDEX "internal_activity_userId_createdAt_idx" ON "internal_activity"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "internal_activity_activityType_createdAt_idx" ON "internal_activity"("activityType", "createdAt");

-- AddForeignKey
ALTER TABLE "ludwitt_identities" ADD CONSTRAINT "ludwitt_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_sessions" ADD CONSTRAINT "learning_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_labId_fkey" FOREIGN KEY ("labId") REFERENCES "labs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_learningSessionId_fkey" FOREIGN KEY ("learningSessionId") REFERENCES "learning_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "scenarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reflections" ADD CONSTRAINT "reflections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reflections" ADD CONSTRAINT "reflections_labId_fkey" FOREIGN KEY ("labId") REFERENCES "labs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_progress" ADD CONSTRAINT "lab_progress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_progress" ADD CONSTRAINT "lab_progress_labId_fkey" FOREIGN KEY ("labId") REFERENCES "labs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_progress" ADD CONSTRAINT "lab_progress_currentScenarioId_fkey" FOREIGN KEY ("currentScenarioId") REFERENCES "scenarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ludwitt_event_records" ADD CONSTRAINT "ludwitt_event_records_learningSessionId_fkey" FOREIGN KEY ("learningSessionId") REFERENCES "learning_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_activity" ADD CONSTRAINT "internal_activity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "internal_activity" ADD CONSTRAINT "internal_activity_learningSessionId_fkey" FOREIGN KEY ("learningSessionId") REFERENCES "learning_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
