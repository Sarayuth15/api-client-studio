import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { MethodBadge } from "@/components/shared/method-badge";
import { SecretInput } from "@/components/shared/secret-input";
import { StatusBadge } from "@/components/shared/status-badge";
import { KeyValueEditor } from "@/components/workspace/key-value-editor";
import { createKeyValue } from "@/lib/request/factory";
import type { KeyValue } from "@/lib/types";

function Harness({
  initial,
  isSecret,
}: {
  initial: KeyValue[];
  isSecret?: (row: KeyValue) => boolean;
}) {
  const [rows, setRows] = useState(initial);
  return (
    <>
      <KeyValueEditor
        name="Headers"
        rows={rows}
        onChange={setRows}
        isSecret={isSecret}
        addLabel="Add header"
      />
      <output data-testid="state">
        {JSON.stringify(rows.map(({ key, value, enabled }) => ({ key, value, enabled })))}
      </output>
    </>
  );
}

const state = () =>
  JSON.parse(screen.getByTestId("state").textContent ?? "[]") as Array<{
    key: string;
    value: string;
    enabled: boolean;
  }>;

describe("KeyValueEditor", () => {
  it("adds, edits, disables and deletes rows", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[]} />);
    expect(screen.getByText("No headers yet.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add header" }));
    await user.type(screen.getByLabelText("Headers key 1"), "Accept");
    await user.type(screen.getByLabelText("Headers value 1"), "application/json");
    expect(state()).toEqual([{ key: "Accept", value: "application/json", enabled: true }]);

    await user.click(screen.getByRole("checkbox", { name: "Enable Accept" }));
    expect(state()[0]!.enabled).toBe(false);
    expect(screen.getByText("0 of 1 enabled")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete Accept" }));
    expect(state()).toEqual([]);
  });

  it("masks secret values", () => {
    render(
      <Harness
        initial={[createKeyValue({ key: "Authorization", value: "Bearer abc" })]}
        isSecret={(r) => r.key === "Authorization"}
      />,
    );
    expect(screen.getByLabelText("Headers value 1")).toHaveAttribute("type", "password");
  });

  it("supports bulk editing", async () => {
    const user = userEvent.setup();
    render(<Harness initial={[createKeyValue({ key: "A", value: "1" })]} />);
    await user.click(screen.getByRole("button", { name: "Bulk edit" }));
    const textarea = screen.getByLabelText("Headers bulk editor");
    expect(textarea).toHaveValue("A: 1");
    await user.clear(textarea);
    await user.type(textarea, "X-One: 1{enter}// X-Two: 2");
    await user.click(screen.getByRole("button", { name: "Key-value edit" }));
    expect(state()).toEqual([
      { key: "X-One", value: "1", enabled: true },
      { key: "X-Two", value: "2", enabled: false },
    ]);
  });
});

describe("SecretInput", () => {
  it("is masked by default and can be revealed", async () => {
    const user = userEvent.setup();
    render(<SecretInput aria-label="Token" defaultValue="s3cret" />);
    const input = screen.getByLabelText("Token");
    expect(input).toHaveAttribute("type", "password");
    expect(input).toHaveAttribute("autocomplete", "off");
    await user.click(screen.getByRole("button", { name: "Show value" }));
    expect(input).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: "Hide value" }));
    expect(input).toHaveAttribute("type", "password");
  });
});

describe("badges", () => {
  it("renders method and status badges", () => {
    render(
      <>
        <MethodBadge method="DELETE" short />
        <StatusBadge status={404} text="Not Found" />
      </>,
    );
    expect(screen.getByText("DEL")).toHaveClass("method-DELETE");
    expect(screen.getByText("404")).toHaveTextContent("404Not Found");
  });
});
