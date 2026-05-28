export type WorkspaceMemberItem = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: "OWNER" | "MEMBER";
};
