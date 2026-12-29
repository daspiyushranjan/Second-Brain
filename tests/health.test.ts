import { describe, it, expect, vi } from "vitest";
import { GET } from "../src/app/api/health/route";
import { prisma } from "../src/db/prisma";

describe("Health Route API", () => {
  it("returns healthy response when database query succeeds", async () => {
    // Mock prisma.$queryRaw for isolation in unit test
    const spy = vi.spyOn(prisma, "$queryRaw").mockImplementation(((query: any) => {
      const q = String(query?.[0] || "");
      if (q.includes("pg_extension")) {
        return Promise.resolve([{ extname: "vector" }]);
      }
      return Promise.resolve([{ healthy: 1 }]);
    }) as any);

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.status).toBe("healthy");
    expect(data.services.database.status).toBe("connected");
    expect(data.services.database.pgvector).toBe("enabled");

    spy.mockRestore();
  });

  it("returns degraded status when database is unreachable", async () => {
    const spy = vi.spyOn(prisma, "$queryRaw").mockRejectedValue(new Error("Connection refused"));

    const response = await GET();
    const data = await response.json();

    expect(response.status).toBe(503);
    expect(data.status).toBe("degraded");
    expect(data.services.database.status).toBe("error");

    spy.mockRestore();
  });
});
