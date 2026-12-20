import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import Markdown from "./Markdown";

it("keeps GFM previews inert and preserves task lists and tables", () => {
  const { container: c } = render(
    <Markdown
      body={
        '# Plan\n\n- [x] **Done**\n\nA|B\n-| -\n1|2\n\n![local](https://example.test) [url](file:///secret) <img src="x">\n\n<script>alert(1)</script>'
      }
    />,
  );
  expect(c.querySelector("strong")?.textContent).toBe("Done");
  expect(c.querySelector<HTMLInputElement>("input:disabled")?.checked).toBe(true);
  expect(c.querySelectorAll("td")).toHaveLength(2);
  expect(c.querySelector("script,img,a,[src],[href]")).toBeNull();
});
