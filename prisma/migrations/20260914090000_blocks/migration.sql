-- AlterTable
ALTER TABLE "Case" DROP COLUMN "scratchpadText";

-- CreateTable
CREATE TABLE "Block" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'text',
    "title" TEXT NOT NULL DEFAULT 'Note',
    "text" TEXT NOT NULL DEFAULT '',
    "audioPath" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Block_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Block_caseId_position_idx" ON "Block"("caseId", "position");

-- AddForeignKey
ALTER TABLE "Block" ADD CONSTRAINT "Block_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE CASCADE ON UPDATE CASCADE;
