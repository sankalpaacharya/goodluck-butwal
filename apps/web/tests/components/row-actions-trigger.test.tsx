import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { RowActionsTrigger } from "@/components/shared/admin/list-ui";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/admin/dropdown-menu";

test("the asset actions button renders as the dropdown menu trigger", () => {
  const html = renderToStaticMarkup(
    <DropdownMenu>
      <DropdownMenuTrigger render={<RowActionsTrigger label="Actions for logo.png" />} />
    </DropdownMenu>,
  );

  expect(html).toContain('aria-haspopup="menu"');
});
