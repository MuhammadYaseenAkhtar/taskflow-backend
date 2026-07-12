/**
 * TaskFlow Database Seed Script
 *
 * Comprehensive, idempotent seed script covering happy-path and edge-case data
 * for thorough frontend development and testing.
 *
 * Edge cases covered:
 *   1. Empty state — workspace with no projects, project with no tasks
 *   2. Permission — workspace where user is a member, not owner
 *   3. Pagination — project with 15+ tasks to trigger multiple pages
 *   4. Overdue — task with past due date still marked TODO
 *   5. Soft delete — project and tasks with deletedAt set
 *   6. Expired invite — invite with past expiresAt
 *   7. Long text — task with very long title and description
 *
 * Uses upsert for entities with standard unique constraints, find-or-create
 * for entities with filtered unique indexes (WHERE "deletedAt" IS NULL), and
 * scoped delete+recreate for entities without natural keys.
 *
 * Wrapped in a Prisma transaction for atomicity — partial failures roll back.
 *
 * Usage: npm run seed
 */

import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";

import { prisma } from "../src/config/db.js";

async function main() {
  // ─── Production Guard ──────────────────────────────────────────────────
  if (process.env.NODE_ENV === "production") {
    console.error("❌ ERROR: Seed script cannot be run in production!");
    process.exit(1);
  }

  console.log("🌱 Seeding database...\n");

  // Compute password hash early (CPU-bound, no DB needed)
  const passwordHash = await bcrypt.hash("password123", 12);

  // ─── Transaction — atomic, rolls back on failure ──────────────────────
  await prisma.$transaction(
    async (tx) => {
      // ─── Users (upsert by email) ───────────────────────────────────────────
      console.log("  Upserting users...");

      const yaseen = await tx.user.upsert({
        where: { email: "yaseen@taskflow.dev" },
        create: {
          name: "Yaseen Akhtar",
          email: "yaseen@taskflow.dev",
          passwordHash,
          isActive: true,
        },
        update: { name: "Yaseen Akhtar", passwordHash, isActive: true },
      });

      const zainab = await tx.user.upsert({
        where: { email: "zainab@taskflow.dev" },
        create: {
          name: "Zainab Ali",
          email: "zainab@taskflow.dev",
          passwordHash,
          isActive: true,
        },
        update: { name: "Zainab Ali", passwordHash, isActive: true },
      });

      const hussain = await tx.user.upsert({
        where: { email: "hussain@taskflow.dev" },
        create: {
          name: "Hussain Raza",
          email: "hussain@taskflow.dev",
          passwordHash,
          isActive: true,
        },
        update: { name: "Hussain Raza", passwordHash, isActive: true },
      });

      const sarah = await tx.user.upsert({
        where: { email: "sarah@taskflow.dev" },
        create: {
          name: "Sarah Khan",
          email: "sarah@taskflow.dev",
          passwordHash,
          isActive: true,
        },
        update: { name: "Sarah Khan", passwordHash, isActive: true },
      });

      const ali = await tx.user.upsert({
        where: { email: "ali@taskflow.dev" },
        create: {
          name: "Ali Memon",
          email: "ali@taskflow.dev",
          passwordHash,
          isActive: true,
        },
        update: { name: "Ali Memon", passwordHash, isActive: true },
      });

      console.log(`    ✓ ${5} users upserted (password: password123)`);

      // ─── Workspaces (find-or-create — filtered unique index) ──────────────
      console.log("  Upserting workspaces...");

      async function upsertWorkspace(name: string, ownerId: string) {
        const existing = await tx.workspace.findFirst({
          where: { ownerId, name, deletedAt: null },
        });
        if (existing) return existing;
        return tx.workspace.create({ data: { name, ownerId } });
      }

      const designStudio = await upsertWorkspace("Design Studio", yaseen.id);
      const moonbase = await upsertWorkspace("Moonbase", yaseen.id);
      // Edge case #2: workspace where Yaseen is a member, not owner
      const hobbyProject = await upsertWorkspace("Hobby Project", zainab.id);
      // Edge case #1: empty workspace — no projects at all
      const emptyZone = await upsertWorkspace("Empty Zone", yaseen.id);

      console.log(`    ✓ ${4} workspaces upserted`);

      // ─── Clean dependent data (scoped to seeded workspaces) ──────────────
      const allWorkspaceIds = [
        designStudio.id,
        moonbase.id,
        hobbyProject.id,
        emptyZone.id,
      ];

      // Delete tasks across all seeded workspaces
      await tx.task.deleteMany({
        where: { project: { workspaceId: { in: allWorkspaceIds } } },
      });
      // Delete invites across all seeded workspaces
      await tx.invite.deleteMany({
        where: { workspaceId: { in: allWorkspaceIds } },
      });
      // Delete project members across all seeded workspaces
      await tx.projectMember.deleteMany({
        where: { project: { workspaceId: { in: allWorkspaceIds } } },
      });

      // Clean up soft-deleted projects too so we can recreate them fresh
      const existingDeprecated = await tx.project.findFirst({
        where: {
          workspaceId: moonbase.id,
          name: "Deprecated Module",
          deletedAt: { not: null },
        },
      });
      if (existingDeprecated) {
        await tx.project.delete({ where: { id: existingDeprecated.id } });
      }

      // ─── Workspace Members (upsert) ────────────────────────────────────────
      console.log("  Upserting workspace members...");

      const workspaceMemberData = [
        // Design Studio: Yaseen (owner), Zainab, Hussain
        {
          workspaceId: designStudio.id,
          userId: yaseen.id,
          role: "OWNER" as const,
        },
        {
          workspaceId: designStudio.id,
          userId: zainab.id,
          role: "MEMBER" as const,
        },
        {
          workspaceId: designStudio.id,
          userId: hussain.id,
          role: "MEMBER" as const,
        },
        // Moonbase: Yaseen (owner), Hussain
        { workspaceId: moonbase.id, userId: yaseen.id, role: "OWNER" as const },
        {
          workspaceId: moonbase.id,
          userId: hussain.id,
          role: "MEMBER" as const,
        },
        // Hobby Project: Zainab (owner), Yaseen (member), Hussain (member)
        {
          workspaceId: hobbyProject.id,
          userId: zainab.id,
          role: "OWNER" as const,
        },
        {
          workspaceId: hobbyProject.id,
          userId: yaseen.id,
          role: "MEMBER" as const,
        },
        {
          workspaceId: hobbyProject.id,
          userId: hussain.id,
          role: "MEMBER" as const,
        },
        // Empty Zone: Yaseen (owner) — no other members, no projects
        {
          workspaceId: emptyZone.id,
          userId: yaseen.id,
          role: "OWNER" as const,
        },
        // Design Studio: Sarah (member), Ali (member)
        {
          workspaceId: designStudio.id,
          userId: sarah.id,
          role: "MEMBER" as const,
        },
        {
          workspaceId: designStudio.id,
          userId: ali.id,
          role: "MEMBER" as const,
        },
        // Moonbase: Sarah (member)
        {
          workspaceId: moonbase.id,
          userId: sarah.id,
          role: "MEMBER" as const,
        },
      ];

      for (const wm of workspaceMemberData) {
        await tx.workspaceMember.upsert({
          where: {
            workspaceId_userId: {
              workspaceId: wm.workspaceId,
              userId: wm.userId,
            },
          },
          create: wm,
          update: { role: wm.role },
        });
      }

      console.log(
        `    ✓ ${workspaceMemberData.length} workspace members upserted`,
      );

      // ─── Projects (find-or-create) ─────────────────────────────────────────
      console.log("  Upserting projects...");

      async function upsertProject(
        workspaceId: string,
        name: string,
        createdById: string,
        description: string,
      ) {
        const existing = await tx.project.findFirst({
          where: { workspaceId, name, deletedAt: null },
        });
        if (existing) {
          return tx.project.update({
            where: { id: existing.id },
            data: { createdById, description },
          });
        }
        return tx.project.create({
          data: { workspaceId, createdById, name, description },
        });
      }

      // Design Studio projects
      const brandRefresh = await upsertProject(
        designStudio.id,
        "Brand Refresh 2025",
        yaseen.id,
        "Complete brand identity overhaul including logo, typography, color palette, and brand guidelines.",
      );
      const mobileApp = await upsertProject(
        designStudio.id,
        "Mobile App Redesign",
        yaseen.id,
        "User experience and interface redesign for the flagship mobile application.",
      );
      const website = await upsertProject(
        designStudio.id,
        "Website Overhaul",
        zainab.id,
        "Rebuild the company website with modern design patterns and improved accessibility.",
      );
      // Edge case #1b: project with no tasks (Backlog Ideas)
      const backlogIdeas = await upsertProject(
        designStudio.id,
        "Backlog Ideas",
        yaseen.id,
        "A holding area for future feature requests and brainstorming — currently empty.",
      );

      // Moonbase projects
      const apiGateway = await upsertProject(
        moonbase.id,
        "API Gateway v2",
        yaseen.id,
        "Next-generation API gateway with rate limiting, caching, and improved observability.",
      );
      const cliTool = await upsertProject(
        moonbase.id,
        "CLI Deployment Tool",
        yaseen.id,
        "Internal CLI tool for one-click deployments across staging and production environments.",
      );
      const dataPipeline = await upsertProject(
        moonbase.id,
        "Data Pipeline v3",
        hussain.id,
        "Real-time data ingestion and processing pipeline with fault tolerance and monitoring.",
      );
      // Edge case #3: project with 15 tasks for pagination testing
      const bugBash = await upsertProject(
        moonbase.id,
        "Bug Bash Sprint",
        yaseen.id,
        "A focused sprint to squash bugs across all services before the Q3 release.",
      );

      // Hobby Project (Edge case #2 — Zainab's workspace)
      const gardenPlanner = await upsertProject(
        hobbyProject.id,
        "Garden Planner",
        zainab.id,
        "A community garden plot management app — side project by Zainab.",
      );

      // Edge case #5: soft-deleted project — handled separately after this block

      console.log(`    ✓ ${9} projects upserted`);

      // ─── Soft-deleted Project (Edge case #5) ──────────────────────────────
      // Manually handle since it has deletedAt set — won't match find-or-create
      const now = new Date();
      const daysFromNow = (d: number) =>
        new Date(now.getTime() + d * 24 * 60 * 60 * 1000);

      const deprecatedModule = await tx.project.create({
        data: {
          workspaceId: moonbase.id,
          createdById: yaseen.id,
          name: "Deprecated Module",
          description:
            "Legacy authentication module — replaced by OAuth2. Soft-deleted for audit trail.",
          deletedAt: daysFromNow(-30),
        },
      });

      // ─── Project Members (upsert) ──────────────────────────────────────────
      console.log("  Upserting project members...");

      const projectMemberData = [
        // Brand Refresh: Yaseen, Zainab, Hussain
        { projectId: brandRefresh.id, userId: yaseen.id },
        { projectId: brandRefresh.id, userId: zainab.id },
        { projectId: brandRefresh.id, userId: hussain.id },
        // Mobile App Redesign: Yaseen, Zainab
        { projectId: mobileApp.id, userId: yaseen.id },
        { projectId: mobileApp.id, userId: zainab.id },
        // Website Overhaul: Zainab, Hussain
        { projectId: website.id, userId: zainab.id },
        { projectId: website.id, userId: hussain.id },
        // Backlog Ideas: Yaseen (just the creator, no tasks)
        { projectId: backlogIdeas.id, userId: yaseen.id },
        // API Gateway v2: Yaseen, Hussain
        { projectId: apiGateway.id, userId: yaseen.id },
        { projectId: apiGateway.id, userId: hussain.id },
        // CLI Deployment Tool: Yaseen
        { projectId: cliTool.id, userId: yaseen.id },
        // Data Pipeline v3: Hussain, Yaseen
        { projectId: dataPipeline.id, userId: hussain.id },
        { projectId: dataPipeline.id, userId: yaseen.id },
        // Bug Bash Sprint: Yaseen, Hussain (members assigned to fix bugs)
        { projectId: bugBash.id, userId: yaseen.id },
        { projectId: bugBash.id, userId: hussain.id },
        // Garden Planner: Zainab, Yaseen, Hussain
        { projectId: gardenPlanner.id, userId: zainab.id },
        { projectId: gardenPlanner.id, userId: yaseen.id },
        { projectId: gardenPlanner.id, userId: hussain.id },
        // Brand Refresh: Sarah, Ali
        { projectId: brandRefresh.id, userId: sarah.id },
        { projectId: brandRefresh.id, userId: ali.id },
        // Mobile App Redesign: Sarah
        { projectId: mobileApp.id, userId: sarah.id },
        // Website Overhaul: Ali
        { projectId: website.id, userId: ali.id },
        // API Gateway v2: Sarah
        { projectId: apiGateway.id, userId: sarah.id },
        // Bug Bash Sprint: Sarah
        { projectId: bugBash.id, userId: sarah.id },
        // Garden Planner: Sarah, Ali
        { projectId: gardenPlanner.id, userId: sarah.id },
        { projectId: gardenPlanner.id, userId: ali.id },
      ];

      for (const pm of projectMemberData) {
        await tx.projectMember.upsert({
          where: {
            projectId_userId: {
              projectId: pm.projectId,
              userId: pm.userId,
            },
          },
          create: pm,
          update: {},
        });
      }

      console.log(`    ✓ ${projectMemberData.length} project members upserted`);

      // ─── Tasks ─────────────────────────────────────────────────────────────
      console.log("  Creating tasks...");

      // ─── Brand Refresh (9 tasks — 5 existing + 1 overdue + 3 new) ──────────
      await tx.task.createMany({
        data: [
          // --- existing happy-path tasks ---
          {
            projectId: brandRefresh.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Finalize primary color palette",
            description:
              "Review the 5 primary color options and select the final palette based on stakeholder feedback.",
            status: "DONE",
            priority: "HIGH",
            completedAt: daysFromNow(-5),
            createdAt: daysFromNow(-14),
            updatedAt: daysFromNow(-5),
          },
          {
            projectId: brandRefresh.id,
            createdById: yaseen.id,
            assigneeId: zainab.id,
            assignedById: yaseen.id,
            title: "Design new logo variations",
            description:
              "Create 3 logo variations (primary, secondary, icon-only) based on the approved direction.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(7),
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-2),
          },
          {
            projectId: brandRefresh.id,
            createdById: yaseen.id,
            assigneeId: hussain.id,
            assignedById: yaseen.id,
            title: "Write brand guidelines document",
            description:
              "Document typography, color usage, spacing rules, and logo placement guidelines.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(14),
            createdAt: daysFromNow(-7),
            updatedAt: daysFromNow(-7),
          },
          {
            projectId: brandRefresh.id,
            createdById: zainab.id,
            assigneeId: zainab.id,
            assignedById: zainab.id,
            title: "Prepare client presentation deck",
            description:
              "Compile before/after comparisons, design rationale, and implementation timeline.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(21),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: brandRefresh.id,
            createdById: yaseen.id,
            assigneeId: null,
            assignedById: null,
            title: "Social media kit design",
            description:
              "Create profile pictures, cover images, and template posts for all social platforms.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(30),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          // New: competitive analysis
          {
            projectId: brandRefresh.id,
            createdById: yaseen.id,
            assigneeId: ali.id,
            assignedById: yaseen.id,
            title: "Competitive brand audit",
            description:
              "Analyze top 5 competitors' brand identities, positioning, and visual language. Document gaps and opportunities.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(10),
            createdAt: daysFromNow(-4),
            updatedAt: daysFromNow(-4),
          },
          // New: brand photography guidelines
          {
            projectId: brandRefresh.id,
            createdById: sarah.id,
            assigneeId: sarah.id,
            assignedById: sarah.id,
            title: "Define brand photography style",
            description:
              "Establish guidelines for brand photography including lighting, composition, color grading, and subject matter.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(21),
            createdAt: daysFromNow(-2),
            updatedAt: daysFromNow(-2),
          },
          // New: iconography system
          {
            projectId: brandRefresh.id,
            createdById: yaseen.id,
            assigneeId: zainab.id,
            assignedById: yaseen.id,
            title: "Design iconography system",
            description:
              "Create a cohesive set of icons for the brand including UI icons, social media icons, and favicon variations.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(14),
            createdAt: daysFromNow(-6),
            updatedAt: daysFromNow(-6),
          },
          // Edge case #4: Overdue task — due 3 days ago, still TODO
          {
            projectId: brandRefresh.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Review stakeholder feedback on color palette",
            description:
              "The stakeholders submitted their feedback 5 days ago. This needs immediate attention before the client meeting.",
            status: "TODO",
            priority: "HIGH",
            dueDate: daysFromNow(-3),
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-3),
          },
        ],
      });

      // ─── Mobile App Redesign (8 tasks — 4 existing + 4 new) ───────────────
      await tx.task.createMany({
        data: [
          {
            projectId: mobileApp.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "User research synthesis",
            description:
              "Compile findings from 15 user interviews into actionable insights and prioritised pain points.",
            status: "DONE",
            priority: "HIGH",
            completedAt: daysFromNow(-3),
            createdAt: daysFromNow(-21),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: mobileApp.id,
            createdById: yaseen.id,
            assigneeId: zainab.id,
            assignedById: yaseen.id,
            title: "Wireframe key screens",
            description:
              "Create low-fidelity wireframes for the dashboard, profile, and settings screens.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(5),
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-1),
          },
          {
            projectId: mobileApp.id,
            createdById: zainab.id,
            assigneeId: zainab.id,
            assignedById: zainab.id,
            title: "User flow diagrams",
            description:
              "Map out the complete user journey from onboarding to daily usage.",
            status: "IN_PROGRESS",
            priority: "MEDIUM",
            dueDate: daysFromNow(10),
            createdAt: daysFromNow(-7),
            updatedAt: daysFromNow(-2),
          },
          {
            projectId: mobileApp.id,
            createdById: yaseen.id,
            assigneeId: null,
            assignedById: null,
            title: "Design system audit",
            description:
              "Audit current design system components and identify gaps for the redesign.",
            status: "CANCELLED",
            priority: "LOW",
            cancelledAt: daysFromNow(-2),
            createdAt: daysFromNow(-14),
            updatedAt: daysFromNow(-2),
          },
          // New: interactive prototype
          {
            projectId: mobileApp.id,
            createdById: yaseen.id,
            assigneeId: sarah.id,
            assignedById: yaseen.id,
            title: "Build interactive prototype",
            description:
              "Create a clickable Figma prototype of the key user flows for usability testing.",
            status: "TODO",
            priority: "HIGH",
            dueDate: daysFromNow(14),
            createdAt: daysFromNow(-6),
            updatedAt: daysFromNow(-6),
          },
          // New: usability testing plan
          {
            projectId: mobileApp.id,
            createdById: zainab.id,
            assigneeId: zainab.id,
            assignedById: zainab.id,
            title: "Plan usability testing sessions",
            description:
              "Define test scenarios, recruit participants, and schedule 10 moderated usability testing sessions.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(18),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          // New: design token documentation
          {
            projectId: mobileApp.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Document design tokens",
            description:
              "Formalize spacing, typography, and color tokens into a reusable design token specification for developers.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(20),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          // New: accessibility review
          {
            projectId: mobileApp.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Conduct accessibility review of current designs",
            description:
              "Review all current wireframes and mockups against WCAG 2.1 AA criteria. Document violations and remediation steps.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(12),
            createdAt: daysFromNow(-2),
            updatedAt: daysFromNow(-2),
          },
        ],
      });

      // ─── Website Overhaul (3 tasks — unchanged) ───────────────────────────
      await tx.task.createMany({
        data: [
          {
            projectId: website.id,
            createdById: zainab.id,
            assigneeId: zainab.id,
            assignedById: zainab.id,
            title: "Accessibility audit",
            description:
              "Run WCAG 2.1 AA audit on the current website and document all violations.",
            status: "DONE",
            priority: "HIGH",
            completedAt: daysFromNow(-4),
            createdAt: daysFromNow(-11),
            updatedAt: daysFromNow(-4),
          },
          {
            projectId: website.id,
            createdById: zainab.id,
            assigneeId: hussain.id,
            assignedById: zainab.id,
            title: "Homepage redesign mockup",
            description:
              "Design new homepage layout with improved hero section, navigation, and CTA placement.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(6),
            createdAt: daysFromNow(-8),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: website.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Responsive breakpoint testing",
            description:
              "Test designs on mobile, tablet, and desktop form factors.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(12),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
        ],
      });

      // ─── API Gateway v2 (5 tasks — unchanged) ────────────────────────────
      await tx.task.createMany({
        data: [
          {
            projectId: apiGateway.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Rate limiting module",
            description:
              "Implement sliding window rate limiter with Redis backend.",
            status: "DONE",
            priority: "HIGH",
            completedAt: daysFromNow(-2),
            createdAt: daysFromNow(-16),
            updatedAt: daysFromNow(-2),
          },
          {
            projectId: apiGateway.id,
            createdById: yaseen.id,
            assigneeId: hussain.id,
            assignedById: yaseen.id,
            title: "Caching layer integration",
            description:
              "Integrate Redis caching for frequently accessed endpoints with TTL-based invalidation.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(10),
            createdAt: daysFromNow(-8),
            updatedAt: daysFromNow(-1),
          },
          {
            projectId: apiGateway.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Metrics & observability",
            description:
              "Set up Prometheus metrics, structured logging, and distributed tracing.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(20),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          {
            projectId: apiGateway.id,
            createdById: yaseen.id,
            assigneeId: null,
            assignedById: null,
            title: "Write API documentation",
            description:
              "Document all endpoints with request/response examples and error codes.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(30),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: apiGateway.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Authentication middleware refactor",
            description:
              "Refactor JWT validation into a reusable middleware with support for multiple auth strategies.",
            status: "DONE",
            priority: "MEDIUM",
            completedAt: daysFromNow(-8),
            createdAt: daysFromNow(-20),
            updatedAt: daysFromNow(-8),
          },
        ],
      });

      // ─── CLI Deployment Tool (2 tasks — unchanged) ────────────────────────
      await tx.task.createMany({
        data: [
          {
            projectId: cliTool.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Implement deploy command",
            description:
              "Build the core `deploy` command with environment selection, build, and rollout steps.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(14),
            createdAt: daysFromNow(-10),
            updatedAt: daysFromNow(-2),
          },
          {
            projectId: cliTool.id,
            createdById: yaseen.id,
            assigneeId: null,
            assignedById: null,
            title: "Rollback functionality",
            description:
              "Add `rollback` command to revert to previous stable deployment.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(21),
            createdAt: daysFromNow(-7),
            updatedAt: daysFromNow(-7),
          },
        ],
      });

      // ─── Data Pipeline v3 (3 tasks — unchanged) ──────────────────────────
      await tx.task.createMany({
        data: [
          {
            projectId: dataPipeline.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Kafka consumer implementation",
            description:
              "Implement the Kafka consumer with automatic rebalancing and commit management.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(8),
            createdAt: daysFromNow(-12),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: dataPipeline.id,
            createdById: hussain.id,
            assigneeId: yaseen.id,
            assignedById: hussain.id,
            title: "Dead letter queue",
            description:
              "Implement DLQ for failed messages with retry logic and alerting.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(15),
            createdAt: daysFromNow(-8),
            updatedAt: daysFromNow(-8),
          },
          {
            projectId: dataPipeline.id,
            createdById: yaseen.id,
            assigneeId: null,
            assignedById: null,
            title: "Performance benchmarks",
            description:
              "Run and document throughput and latency benchmarks under various load conditions.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(25),
            createdAt: daysFromNow(-4),
            updatedAt: daysFromNow(-4),
          },
        ],
      });

      // ─── Bug Bash Sprint (Edge case #3: 15 tasks for pagination) ──────────
      await tx.task.createMany({
        data: [
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Fix login page flash on unauthenticated redirect",
            description:
              "When the session expires, the login page briefly flashes before redirecting. Caused by a race condition in the auth guard.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(3),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-1),
          },
          {
            projectId: bugBash.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Fix CSV export encoding for non-ASCII characters",
            description:
              "Exported CSVs show garbled text for names with accented characters. Need UTF-8 BOM in the export stream.",
            status: "TODO",
            priority: "HIGH",
            dueDate: daysFromNow(5),
            createdAt: daysFromNow(-4),
            updatedAt: daysFromNow(-4),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Resolve 405 error on workspace invite resend",
            description:
              "The resend invite button returns a 405 Method Not Allowed. The route is registered as POST but the form sends GET.",
            status: "DONE",
            priority: "HIGH",
            completedAt: daysFromNow(-1),
            createdAt: daysFromNow(-6),
            updatedAt: daysFromNow(-1),
          },
          {
            projectId: bugBash.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Fix timezone offset in task due date display",
            description:
              "Task due dates show UTC instead of the user's local timezone. Need to store tz offset or convert on render.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(7),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Patch XSS vulnerability in task description field",
            description:
              "Unescaped HTML in task descriptions can execute scripts on the dashboard. Sanitize on both input and output.",
            status: "DONE",
            priority: "HIGH",
            completedAt: daysFromNow(-2),
            createdAt: daysFromNow(-7),
            updatedAt: daysFromNow(-2),
          },
          {
            projectId: bugBash.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Correct notification badge count on header",
            description:
              "Badge shows '99+' when there are only 3 unread notifications. The query is counting all notifications instead of unread only.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(4),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: hussain.id,
            assignedById: yaseen.id,
            title: "Fix drag-and-drop task reordering not persisting",
            description:
              "Tasks visually reorder in the UI but revert to the original order on page refresh. The PUT request payload is malformed.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(6),
            createdAt: daysFromNow(-4),
            updatedAt: daysFromNow(-4),
          },
          {
            projectId: bugBash.id,
            createdById: hussain.id,
            assigneeId: yaseen.id,
            assignedById: hussain.id,
            title: "Handle empty state for project member list",
            description:
              "When a project has no members, the members panel shows a blank white box instead of an empty state illustration.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(10),
            createdAt: daysFromNow(-2),
            updatedAt: daysFromNow(-2),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Fix pagination reset on task filter change",
            description:
              "Applying a status filter resets pagination to page 1, but the URL still shows page=3. Cursor mismatch in the state.",
            status: "IN_PROGRESS",
            priority: "MEDIUM",
            dueDate: daysFromNow(5),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-1),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: hussain.id,
            assignedById: yaseen.id,
            title: "Resolve duplicate toast notifications on task creation",
            description:
              "Creating a task fires two success toasts. The effect dependency array in the mutation hook is missing a cleanup.",
            status: "DONE",
            priority: "LOW",
            completedAt: daysFromNow(-1),
            createdAt: daysFromNow(-4),
            updatedAt: daysFromNow(-1),
          },
          {
            projectId: bugBash.id,
            createdById: hussain.id,
            assigneeId: yaseen.id,
            assignedById: hussain.id,
            title: "Fix sidebar collapse state not remembered across sessions",
            description:
              "Collapsing the sidebar persists in localStorage but the app defaults to expanded on cold start due to hydration mismatch.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(14),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: null,
            assignedById: null,
            title: "Optimise dashboard query to reduce load time",
            description:
              "The dashboard endpoint aggregates 6 tables and takes 2.3s to respond. Add composite indexes and eager loading.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(21),
            createdAt: daysFromNow(-6),
            updatedAt: daysFromNow(-6),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: hussain.id,
            assignedById: yaseen.id,
            title: "Fix mobile nav not closing on route change",
            description:
              "On mobile, clicking a nav link closes the menu but the backdrop remains, blocking all interaction until a manual tap.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(7),
            createdAt: daysFromNow(-4),
            updatedAt: daysFromNow(-4),
          },
          {
            projectId: bugBash.id,
            createdById: hussain.id,
            assigneeId: yaseen.id,
            assignedById: hussain.id,
            title: "Correct invite link expiry message shown as generic error",
            description:
              "When an invite link expires, the UI shows 'Something went wrong' instead of 'This invite has expired'. Need to parse the API error code.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(6),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          {
            projectId: bugBash.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Fix dashboard stat cards showing stale cached data",
            description:
              "After creating a new task, the 'Total Tasks' stat card doesn't update until manual page refresh. SWR stale-while-revalidate issue.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(8),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
        ],
      });

      // ─── Garden Planner (5 tasks — 3 existing + 2 new) ────────────────────
      await tx.task.createMany({
        data: [
          {
            projectId: gardenPlanner.id,
            createdById: zainab.id,
            assigneeId: zainab.id,
            assignedById: zainab.id,
            title: "Design plot allocation schema",
            description:
              "Define the data model for garden plots including size, location, assigned gardener, and crop rotation history.",
            status: "IN_PROGRESS",
            priority: "HIGH",
            dueDate: daysFromNow(10),
            createdAt: daysFromNow(-7),
            updatedAt: daysFromNow(-2),
          },
          {
            projectId: gardenPlanner.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Build garden map SVG component",
            description:
              "Create an interactive SVG map of the garden plots with hover states, selection, and zoom controls.",
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(21),
            createdAt: daysFromNow(-5),
            updatedAt: daysFromNow(-5),
          },
          // Edge case #7: Long text task
          {
            projectId: gardenPlanner.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title:
              "Integration with weather API for automated watering schedule recommendations and frost alert notifications to plot holders",
            description: `This task involves integrating a third-party weather API (OpenWeatherMap or similar) to automatically generate watering schedule recommendations based on the following criteria:

1. Daily precipitation forecast — if rain > 5mm, skip watering for that day
2. Temperature highs — if temp > 30°C, add an extra evening watering slot
3. Wind speed — if wind > 20km/h, flag potential wind damage for tall crops
4. Frost alerts — if overnight temp < 2°C, send push notifications to all plot holders via the notification service

The integration should:
- Fetch weather data once daily via a scheduled cron job (or serverless function)
- Cache results in Redis with a 6-hour TTL to avoid hitting API rate limits
- Store historical weather data for analytics and trend visualization on the dashboard
- Handle API failures gracefully with a fallback to historical averages

Expected output:
- A WeatherService module with methods for getForecast, getCurrentConditions, and getHistoricalData
- A scheduled task that runs at 6:00 AM daily
- Notification templates for frost alerts
- A settings page in the garden admin panel to configure the API key and location coordinates

This is a complex, cross-cutting feature that touches the backend service layer, the scheduling system, the notification module, and the frontend settings UI.`,
            status: "TODO",
            priority: "MEDIUM",
            dueDate: daysFromNow(30),
            createdAt: daysFromNow(-3),
            updatedAt: daysFromNow(-3),
          },
          // New: notification preferences UI
          {
            projectId: gardenPlanner.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Design notification preference settings",
            description:
              "Design the UI for plot holders to configure their notification preferences (email, SMS, push) for frost alerts and watering reminders.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(35),
            createdAt: daysFromNow(-1),
            updatedAt: daysFromNow(-1),
          },
          // New: soil sensor integration research
          {
            projectId: gardenPlanner.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Research IoT soil sensor integration options",
            description:
              "Investigate available IoT soil moisture and temperature sensors. Evaluate cost, API availability, and data accuracy for potential integration.",
            status: "TODO",
            priority: "LOW",
            dueDate: daysFromNow(45),
            createdAt: daysFromNow(-1),
            updatedAt: daysFromNow(-1),
          },
        ],
      });

      // ─── Soft-deleted tasks (Edge case #5b) ──────────────────────────────
      await tx.task.createMany({
        data: [
          {
            projectId: deprecatedModule.id,
            createdById: yaseen.id,
            assigneeId: yaseen.id,
            assignedById: yaseen.id,
            title: "Legacy JWT token rotation",
            description:
              "Implement token rotation for the old JWT-based auth system. Cancelled — entire module is being replaced.",
            status: "CANCELLED",
            priority: "MEDIUM",
            cancelledAt: daysFromNow(-35),
            createdAt: daysFromNow(-90),
            updatedAt: daysFromNow(-35),
            deletedAt: daysFromNow(-30),
          },
          {
            projectId: deprecatedModule.id,
            createdById: hussain.id,
            assigneeId: hussain.id,
            assignedById: hussain.id,
            title: "Session store migration guide",
            description:
              "Document the migration from Redis-backed session store to the new tokenless architecture.",
            status: "DONE",
            priority: "LOW",
            completedAt: daysFromNow(-40),
            createdAt: daysFromNow(-60),
            updatedAt: daysFromNow(-40),
            deletedAt: daysFromNow(-30),
          },
        ],
      });

      console.log(`    ✓ ${52} tasks created across 9 projects`);

      // ─── Invites ──────────────────────────────────────────────────────────
      console.log("  Creating sample invites...");

      // Edge case #6: Expired invite (expiresAt = yesterday)
      const expiredToken = randomBytes(32).toString("hex");

      await tx.invite.createMany({
        data: [
          // Pending invite — active
          {
            workspaceId: designStudio.id,
            invitedById: yaseen.id,
            email: "sarah@taskflow.dev",
            token: randomBytes(32).toString("hex"),
            status: "PENDING",
            expiresAt: daysFromNow(7),
          },
          // Pending invite — active (different workspace)
          {
            workspaceId: moonbase.id,
            invitedById: yaseen.id,
            email: "ali@taskflow.dev",
            token: randomBytes(32).toString("hex"),
            status: "PENDING",
            expiresAt: daysFromNow(7),
          },
          // Edge case #6: Expired invite
          {
            workspaceId: hobbyProject.id,
            invitedById: zainab.id,
            email: "fatima@taskflow.dev",
            token: expiredToken,
            status: "PENDING",
            expiresAt: daysFromNow(-1),
          },
        ],
      });

      console.log(`    ✓ ${3} sample invites created`);
    },
    { timeout: 60000 },
  );

  // ─── Summary ────────────────────────────────────────────────────────────
  const totalTasks = 9 + 8 + 3 + 5 + 2 + 3 + 15 + 5 + 2; // = 52
  console.log("\n✅ Seeding complete!");
  console.log(`  Users:        5  (password: password123)`);
  console.log(
    `  Workspaces:   4  (Design Studio, Moonbase, Hobby Project, Empty Zone)`,
  );
  console.log(`  Projects:     10 (incl. 1 empty, 1 soft-deleted)`);
  console.log(`  Tasks:        52 (${totalTasks} total)`);
  console.log(`  Invites:      3  (incl. 1 expired)`);
  console.log(
    `  Active Users: sarah@taskflow.dev, ali@taskflow.dev (password: password123)`,
  );
  console.log(`\n  Edge cases seeded:`);
  console.log(`    • Empty workspace:    Empty Zone (0 projects)`);
  console.log(`    • Empty project:      Backlog Ideas (0 tasks)`);
  console.log(`    • Permission:         Hobby Project (owned by Zainab)`);
  console.log(`    • Pagination:         Bug Bash Sprint (15 tasks)`);
  console.log(`    • Overdue:            Brand Refresh (1 task past due)`);
  console.log(`    • Soft-deleted:       Deprecated Module + 2 tasks`);

  console.log(`\n  Login as yaseen@taskflow.dev / password123 to explore.`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error("❌ Seed failed:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
