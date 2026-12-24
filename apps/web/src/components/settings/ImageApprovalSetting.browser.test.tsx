import "~/index.css";
import { render } from "../../../test/render";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

const { runSetApproval, refresh, toastAdd, queryState } = vi.hoisted(() => ({
  runSetApproval: vi.fn(),
  refresh: vi.fn(),
  toastAdd: vi.fn(),
  queryState: {
    data: { required: true, seen: false } as { required: boolean; seen: boolean } | null,
  },
}));

vi.mock("~/state/environments", () => ({
  usePrimaryEnvironmentId: () => "env-1",
}));
vi.mock("~/state/images", () => ({
  imagesAgentApproval: vi.fn((args: unknown) => args),
  imagesSetAgentApproval: Symbol("imagesSetAgentApproval"),
}));
vi.mock("~/state/query", () => ({
  useEnvironmentQuery: () => ({
    data: queryState.data,
    dataUpdatedAt: 1,
    error: null,
    failure: null,
    isPending: false,
    isSuccess: queryState.data !== null,
    refresh,
  }),
}));
vi.mock("~/state/use-atom-command", () => ({
  useAtomCommand: () => runSetApproval,
}));
vi.mock("~/components/ui/toast", () => ({
  toastManager: { add: toastAdd },
}));
vi.mock("./settingsLayout", () => ({
  SettingsRow: ({
    id,
    title,
    description,
    control,
  }: {
    id?: string;
    title?: string;
    description?: string;
    control?: React.ReactNode;
  }) => (
    <div data-setting-id={id}>
      <span>{title}</span>
      <span>{description}</span>
      {control}
    </div>
  ),
}));

import { ImageApprovalSetting } from "./ImageApprovalSetting";
import { searchSettings } from "./settingsSearch";

function setup() {
  queryState.data = { required: true, seen: false };
  runSetApproval.mockReset().mockResolvedValue({
    _tag: "Success",
    value: { required: false, seen: true },
  });
  refresh.mockReset();
  toastAdd.mockReset();
}

describe("ImageApprovalSetting", () => {
  it("renders the saved approval toggle and updates it through RPC", async () => {
    setup();
    await using screen = await render(<ImageApprovalSetting />);
    const toggle = page.getByRole("switch", { name: "Ask before an agent makes an image" });
    await expect.element(toggle).toHaveAttribute("aria-checked", "true");

    await userEvent.click(toggle);

    expect(runSetApproval).toHaveBeenCalledWith({
      environmentId: "env-1",
      input: { required: false },
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("finds Image approval under Agents in settings search", () => {
    expect(
      searchSettings("image approval").map((item) => ({ id: item.id, to: item.to })),
    ).toContainEqual({
      id: "image-approval",
      to: "/settings/agents",
    });
  });
});
