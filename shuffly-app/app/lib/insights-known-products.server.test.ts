import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  createMany: vi.fn(),
  update: vi.fn((args: unknown) => args),
  transaction: vi.fn(async (ops: unknown[]) => ops),
}));

vi.mock("../db.server", () => ({
  default: {
    productExposure: { findMany: mocks.findMany, createMany: mocks.createMany, update: mocks.update },
    $transaction: mocks.transaction,
  },
}));

import { recordKnownProducts } from "./insights.server";

const product = (n: number, title = `P${n}`) => ({ id: `gid://shopify/Product/${n}`, title, isSoldOut: false });

describe("recordKnownProducts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("only writes new products, page-1 products and renamed titles", async () => {
    const order = Array.from({ length: 1_000 }, (_, i) => product(i));
    // Everything but the last product is already known with its current title,
    // except product 500 which was renamed.
    mocks.findMany.mockResolvedValue(
      order.slice(0, 999).map((p) => ({
        productGid: p.id,
        productTitle: p.id.endsWith("/500") ? "old name" : p.title,
        lastSeenPage1At: new Date("2026-11-01"),
      })),
    );

    await recordKnownProducts("s.myshopify.com", "c1", order, 24);

    const created = mocks.createMany.mock.calls.flatMap(([arg]) => arg.data);
    expect(created.map((r: { productGid: string }) => r.productGid)).toEqual([order[999].id]);

    const updated = mocks.update.mock.calls.map(([arg]) => (arg as { where: { shop_collectionId_productGid: { productGid: string } } }).where.shop_collectionId_productGid.productGid);
    expect(updated).toHaveLength(25); // 24 on page 1 + the renamed one
    expect(updated).toContain(order[500].id);
  });

  it("splits a huge first run into small writes instead of one giant transaction", async () => {
    mocks.findMany.mockResolvedValue([]);
    const order = Array.from({ length: 10_000 }, (_, i) => product(i));

    await recordKnownProducts("s.myshopify.com", "c1", order, 24);

    expect(mocks.createMany.mock.calls.length).toBe(50);
    for (const [arg] of mocks.createMany.mock.calls) expect(arg.data.length).toBeLessThanOrEqual(200);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
