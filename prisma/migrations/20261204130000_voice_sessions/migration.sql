-- CreateTable
CREATE TABLE "VoiceSession" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'local',
    "mode" TEXT NOT NULL DEFAULT 'intake',
    "sectionKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "roomName" TEXT,
    "transcript" JSONB NOT NULL DEFAULT '[]',
    "summary" JSONB,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VoiceSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VoiceSession_roomName_key" ON "VoiceSession"("roomName");

-- CreateIndex
CREATE INDEX "VoiceSession_caseId_createdAt_idx" ON "VoiceSession"("caseId", "createdAt");

-- AddForeignKey
ALTER TABLE "VoiceSession" ADD CONSTRAINT "VoiceSession_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
