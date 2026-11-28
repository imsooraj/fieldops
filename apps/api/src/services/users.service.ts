import { prisma } from "../config/database.js";
import type { GetUsersQuery } from "../validators/users.validator.js";

export async function getOrganizationUsers(
  organizationId: string,
  filters: GetUsersQuery
) {
  try {
    const { role, search, page, limit, includeInactive } = filters;

    const where = {
      ...(includeInactive === "true" ? {} : { status: "ACTIVE" }),

      memberships: {
        some: {
          organizationId,
          ...(role ? { role } : {}),
        },
      },

      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
              {
                email: {
                  contains: search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {}),
    };

    const [users, totalRecords] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          createdAt: true,

          memberships: {
            where: {
              organizationId,
              ...(role ? { role } : {}),
            },
            select: {
              role: true,
              organizationId: true,
              teamId: true,
              customerId: true,
            },
          },
        },
        orderBy: {
          name: "asc",
        },
        skip: (page - 1) * limit,
        take: limit,
      }),

      prisma.user.count({ where }),
    ]);

    const totalPages = Math.ceil(totalRecords / limit);

    return {
      users,
      pagination: {
        totalRecords,
        currentPage: page,
        pageSize: limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  } catch (error) {
    console.error("Failed to fetch organization users:", error);
    throw error;
  }
}