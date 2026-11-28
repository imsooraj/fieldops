import { prisma } from "../config/database.js";
import { hashPassword } from "../utils/password.js";
import { ROLES } from "../constants/roles.js";

async function createTestTechnician(): Promise<void> {
  try {
    const name = "Test Technician";
    const email = "technician.test@fieldops.local";
    const organizationId = "cbcda276-86fd-4838-94f6-dfecc99f48e0";
    const password = process.env.TEST_TECHNICIAN_PASSWORD;

    if (!password) {
      throw new Error("TEST_TECHNICIAN_PASSWORD is not configured");
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      console.log("Test technician already exists:", existingUser.email);
      return;
    }

    const passwordHash = await hashPassword(password);

    const technician = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        status: "ACTIVE",
        memberships: {
          create: {
            organizationId,
            role: ROLES.TECHNICIAN,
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
    });

    console.log("Technician created successfully:");
    console.log(JSON.stringify(technician, null, 2));
  } catch (error) {
    console.error("Failed to create test technician:", error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

createTestTechnician().catch(() => {
  process.exitCode = 1;
});