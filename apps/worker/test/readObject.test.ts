import { expect, it } from "vitest";
import { readObject } from "../src/lib/readObject";

it("retains JSON object fields", async () => {
  const body = { name: "Demo", active: false };
  expect(await readObject(Response.json(body))).toEqual(body);
});

it.each(["null", "[]", "false", "42", "invalid", ""])("handles non-object input %j", async (text) => {
  expect(await readObject(new Response(text))).toEqual({});
});
