import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { QueryResultTable } from "./QueryResultTable";

it("retains headers for an empty result", () => {
  const html = renderToStaticMarkup(
    <QueryResultTable result={{ columns: ["id"], rows: [] }} />,
  );
  expect(html).toContain(">id</th>");
  expect(html).toContain("0행");
});

it("renders null, zero and false and escapes HTML", () => {
  const html = renderToStaticMarkup(
    <QueryResultTable
      result={{
        columns: ["a", "b", "c", "d"],
        rows: [[null, 0, false, "<script>alert(1)</script>"]],
      }}
    />,
  );
  for (const value of ["NULL", "0", "false"]) {
    expect(html).toContain(`>${value}</td>`);
  }
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  expect(html.includes("<script>")).toBe(false);
});
