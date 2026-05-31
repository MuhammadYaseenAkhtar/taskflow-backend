/*
  Warnings:

  - A unique constraint covering the columns `[workspaceId,name]` on the table `projects` will be added. If there are existing duplicate values, this will fail.
  - Following the pattern used for workspaces, this is a FILTERED index (WHERE "deletedAt" IS NULL)
    to allow name reuse after soft-deletion while maintaining race-condition safety.

*/
-- CreateIndex
CREATE UNIQUE INDEX "projects_workspaceId_name_key" ON "projects"("workspaceId", "name") WHERE "deletedAt" IS NULL;
