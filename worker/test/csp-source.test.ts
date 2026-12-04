import { expect, it } from "vitest";

const sources = {
  ...import.meta.glob<string>("../src/**/*.{ts,tsx}", { eager: true, query: "?raw", import: "default" }),
  ...import.meta.glob<string>("../public/*.js", { eager: true, query: "?raw", import: "default" }),
};

// The Content-Security-Policy blocks these in the browser without any error on the server (ADR 0032).
it("has no inline event handlers or javascript: URLs, which the Content-Security-Policy blocks", () => {
  const found = Object.entries(sources).flatMap(([file, text]) =>
    text.split("\n").flatMap((line, i) => (/\son[a-z]+=["'{]|(href|src|action)=["']javascript:/i.test(line) ? [`${file}:${i + 1}`] : [])),
  );
  expect(found, "Use addEventListener, or data-confirm on a <form>, instead").toEqual([]);
});
