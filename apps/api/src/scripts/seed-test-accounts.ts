import { prisma } from "../config/database.js";
import { ROLES, type Role } from "../constants/roles.js";
import { hashPassword } from "../utils/password.js";

const TEST_ACCOUNTS: Array<{ name: string; email: string; role: Role }> = [
  {
    name: "SimpliField Admin",
    email: "admin@fieldops.local",
    role: ROLES.ADMIN,
  },
  {
    name: "SimpliField Dispatcher",
    email: "dispatcher@fieldops.local",
    role: ROLES.DISPATCHER,
  },
  {
    name: "SimpliField Manager",
    email: "manager@fieldops.local",
    role: ROLES.MANAGER,
  },
  {
    name: "SimpliField Technician",
    email: "technician@fieldops.local",
    role: ROLES.TECHNICIAN,
  },
];

async function seedTestAccounts(): Promise<void> {
  try {
    const password = process.env.FIELDOPS_TEST_PASSWORD;

    if (!password || password.length < 12) {
      throw new Error(
        "Set FIELDOPS_TEST_PASSWORD to a password of at least 12 characters before running this script.",
      );
    }

    // The current database has one organization. Refuse to guess if that changes.
    const organizations = await prisma.organization.findMany({
      select: { id: true, name: true },
      orderBy: { createdAt: "asc" },
      take: 2,
    });

    if (organizations.length !== 1) {
      throw new Error(
        `Expected exactly one existing organization, but found ${organizations.length}. Refusing to assign test accounts to an ambiguous organization.`,
      );
    }

    const organization = organizations[0];

    if (!organization) {
      throw new Error("No organization was found.");
    }

    const existingUsers = await prisma.user.findMany({
      where: {
        email: {
          in: TEST_ACCOUNTS.map((account) => account.email),
        },
      },
      select: { email: true },
    });

    if (existingUsers.length > 0) {
      const existingEmails = existingUsers.map((user) => user.email).join(", ");
      throw new Error(
        `These test emails already exist: ${existingEmails}. No users were changed. Choose new emails or inspect those records before proceeding.`,
      );
    }

    const passwordHash = await hashPassword(password);

    const createdAccounts = await prisma.$transaction(
      TEST_ACCOUNTS.map((account) =>
        prisma.user.create({
          data: {
            name: account.name,
            email: account.email,
            passwordHash,
            status: "ACTIVE",
            memberships: {
              create: {
                organizationId: organization.id,
                role: account.role,
              },
            },
          },
          select: {
            id: true,
            name: true,
            email: true,
            memberships: {
              select: {
                role: true,
                organizationId: true,
              },
            },
          },
        }),
      ),
    );

    console.log(`Created ${createdAccounts.length} SimpliField test accounts.`);
    console.log(`Organization: ${organization.name} (${organization.id})`);
    console.table(
      createdAccounts.map((account) => ({
        name: account.name,
        email: account.email,
        role: account.memberships[0]?.role ?? "UNKNOWN",
      })),
    );
    console.log("Password: supplied through FIELDOPS_TEST_PASSWORD (not printed).");
  } catch (error) {
    console.error("Failed to seed SimpliField test accounts:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

seedTestAccounts().catch(() => {
  process.exitCode = 1;
});
