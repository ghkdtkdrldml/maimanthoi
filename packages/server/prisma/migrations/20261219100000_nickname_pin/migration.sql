-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "lockedName" TEXT,
ADD COLUMN     "pinHash" TEXT;

-- CreateTable
CREATE TABLE "PlayerToken" (
    "hash" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerToken_pkey" PRIMARY KEY ("hash")
);

-- CreateIndex
CREATE INDEX "PlayerToken_playerId_idx" ON "PlayerToken"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "Player_lockedName_key" ON "Player"("lockedName");

-- AddForeignKey
ALTER TABLE "PlayerToken" ADD CONSTRAINT "PlayerToken_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

