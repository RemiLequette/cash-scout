import { describe, expect, it } from "vitest";
import { labelTree } from "./project.js";

describe("labelTree", () => {
  it("adds costs up by category and sub-category, heaviest first", () => {
    const tree = labelTree(
      [
        { categoryId: "travel", subCategoryId: "car", columns: [0, 2], total: -100n },
        { categoryId: "travel", subCategoryId: "car", columns: [1, 2], total: -50n },
        { categoryId: "home", subCategoryId: "rent", columns: [1, 2], total: -500n },
        { categoryId: "travel", subCategoryId: "refund", columns: [1, 2], total: 20n },
      ],
      3,
      2,
    );
    expect(tree.amounts).toEqual([100n, 530n, 630n]);
    expect(tree.categories.map((c) => [c.id, c.amounts])).toEqual([
      ["home", [0n, 500n, 500n]],
      ["travel", [100n, 30n, 130n]],
    ]);
    expect(tree.categories[1]!.subCategories.map((s) => s.id)).toEqual(["car", "refund"]);
  });
});
