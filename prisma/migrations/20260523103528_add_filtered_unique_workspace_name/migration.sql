/*
  Warnings:

  - A unique constraint covering the columns `[ownerId,name]` on the table `workspaces` will be added. 
  - We are manually modifying this to be a FILTERED index (WHERE "deletedAt" IS NULL) 
    to allow name reuse after soft-deletion while maintaining race-condition safety.

*/
-- CreateIndex
CREATE UNIQUE INDEX "workspaces_ownerId_name_key" ON "workspaces"("ownerId", "name") WHERE "deletedAt" IS NULL;
