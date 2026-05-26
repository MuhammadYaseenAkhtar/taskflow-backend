import type { User, WorkspaceMember } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      user?: Pick<User, "id" | "email" | "name">;
      workspaceMember?: Pick<
        WorkspaceMember,
        "id" | "workspaceId" | "userId" | "role"
      >;
    }
  }
}
