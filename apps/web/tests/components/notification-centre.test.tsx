// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NotificationCentre } from "@/app/notifications/notification-centre";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-browser", () => ({ supabase: { rpc } }));
vi.mock("@/app/account-session", () => ({ useAccount: () => ({ profile: { userId: "person" } }) }));

const readIds = new Set<string>();
const alerts = [
    {
        id: "10000000-0000-4000-8000-000000000001",
        category: "listing",
        title: "Rent changed",
        summary: "A followed listing changed.",
        deep_link: "/houses",
        created_at: "2026-12-24T12:00:00Z",
        occurred_at: "2026-12-24T12:00:00Z",
        read_at: null,
    },
    {
        id: "10000000-0000-4000-8000-000000000002",
        category: "evidence",
        title: "Evidence updated",
        summary: "A supporting record changed.",
        deep_link: "/houses",
        created_at: "2026-12-24T11:00:00Z",
        occurred_at: "2026-12-24T11:00:00Z",
        read_at: null,
    },
];

function response(name: string) {
    if (name === "list_cribwise_monitor_alerts")
        return {
            data: alerts.map((alert) => ({
                ...alert,
                read_at: readIds.has(alert.id) ? "2026-12-24T12:30:00Z" : null,
            })), error: null
        };
    if (name === "get_cribwise_notification_preferences")
        return {
            data: {
                categories: ["listing", "evidence"], emailEnabled: false, pushEnabled: false,
                emailFrequency: "weekly", quietStart: null, quietEnd: null, timezone: "UTC",
                digestTime: "09:00:00", financialThresholdPercent: 10,
            }, error: null
        };
    if (name === "list_cribwise_monitor_subscriptions")
        return { data: [], error: null };
    if (name === "list_cribwise_monitor_profile_subscriptions")
        return { data: [], error: null };
    if (name === "mark_cribwise_monitor_alert_read")
        return { data: null, error: null };
    return { data: null, error: { message: `Unexpected RPC ${name}` } };
}

afterEach(() => {
    cleanup();
    rpc.mockReset();
    readIds.clear();
});

it("marks every unread notification read and reloads the inbox", async () => {
    rpc.mockImplementation(async (name: string, args?: { p_id?: string }) => {
        if (name === "mark_cribwise_monitor_alert_read" && args?.p_id)
            readIds.add(args.p_id);
        return response(name);
    });

    render(<NotificationCentre />);

    await screen.findByText("2 unread");
    const markAll = screen.getByRole("button", { name: "Mark all read" });
    fireEvent.click(markAll);

    await waitFor(() => expect(screen.getByText("0 unread")).toBeTruthy());
    expect(readIds.size).toBe(2);
    expect(rpc.mock.calls.filter(([name]) => name === "mark_cribwise_monitor_alert_read")).toHaveLength(2);
    expect(screen.getByText("All notifications marked as read.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Mark all read" }) as HTMLButtonElement).disabled).toBe(true);
});

it("filters the timeline without marking other categories or changing delivery preferences", async () => {
    rpc.mockImplementation(async (name: string, args?: { p_id?: string }) => {
        if (name === "mark_cribwise_monitor_alert_read" && args?.p_id) readIds.add(args.p_id);
        return response(name);
    });
    render(<NotificationCentre />);
    fireEvent.click(await screen.findByText("2 unread"));
    const filter = screen.getByLabelText("Filter by category");
    fireEvent.change(filter, { target: { value: "listing" } });
    expect(screen.queryByText("Evidence updated")).toBeNull();
    fireEvent.click(screen.getByText("Mark matching read"));
    await screen.findByText("No updates match these filters.");
    expect([...readIds]).toEqual([alerts[0].id]);
    fireEvent.change(filter, { target: { value: "all" } });
    expect(screen.getByText("Evidence updated")).toBeTruthy();
    expect(screen.getByText("1 unread")).toBeTruthy();
    expect(screen.queryByText("Rent changed")).toBeNull();
    fireEvent.click(screen.getByText("All"));
    expect(screen.getByText("Rent changed")).toBeTruthy();
    expect(rpc.mock.calls.some(([name]) => name === "set_cribwise_notification_preferences")).toBe(false);
});

it("preserves an email draft while reading updates and discards it without saving", async () => {
    rpc.mockImplementation(async (name: string, args?: { p_id?: string }) => {
        if (name === "mark_cribwise_monitor_alert_read" && args?.p_id) readIds.add(args.p_id);
        return response(name);
    });
    render(<NotificationCentre />);
    fireEvent.click(await screen.findByText("Delivery and alert preferences"));
    const email = screen.getByLabelText("Send email notifications") as HTMLInputElement;
    expect(screen.queryByLabelText("Digest delivery time")).toBeNull();
    fireEvent.click(email);
    fireEvent.change(screen.getByLabelText("Digest delivery time"), { target:{ value:"08:30" } });
    fireEvent.click(screen.getByText("Mark all read"));
    await screen.findByText("0 unread");
    expect(email.checked).toBe(true);
    expect((screen.getByLabelText("Digest delivery time") as HTMLInputElement).value).toBe("08:30");
    fireEvent.click(screen.getByText("Discard"));
    expect(email.checked).toBe(false);
    expect(rpc.mock.calls.some(([name]) => name === "set_cribwise_notification_preferences")).toBe(false);
});

it("validates quiet hours and keeps an overnight schedule available after a network failure", async () => {
    rpc.mockImplementation(async (name: string) => {
        if (name === "set_cribwise_notification_preferences") throw Error("Offline");
        return response(name);
    });
    render(<NotificationCentre />);
    fireEvent.click(await screen.findByText("Delivery and alert preferences"));
    const save = screen.getByText("Save preferences") as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText("Quiet hours start"), { target:{ value:"22:00" } });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Quiet hours end"), { target:{ value:"22:00" } });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Quiet hours end"), { target:{ value:"07:00" } });
    fireEvent.click(save);
    await screen.findByText(/Could not confirm the save/);
    expect(save.disabled).toBe(false);
    expect(rpc).toHaveBeenCalledWith("set_cribwise_notification_preferences", expect.objectContaining({
        p_quiet_start:"22:00:00", p_quiet_end:"07:00:00", p_email_enabled:false,
    }));
});

it("only updates the saved category count after the service confirms the preference", async () => {
    let saved = false;
    rpc.mockImplementation(async (name: string) => {
        if (name === "set_cribwise_notification_preferences") saved = true;
        if (saved && ["set_cribwise_notification_preferences", "get_cribwise_notification_preferences"].includes(name)) {
            return { data:{ ...response("get_cribwise_notification_preferences").data, categories:["listing"] }, error:null };
        }
        return response(name);
    });
    render(<NotificationCentre />);
    fireEvent.click(await screen.findByText("Delivery and alert preferences"));
    fireEvent.click(screen.getByText("Alert categories (2)"));
    fireEvent.click(screen.getByRole("checkbox", { name:"Evidence updates" }));
    expect(screen.getByText("2/13")).toBeTruthy();
    fireEvent.click(screen.getByText("Save preferences"));
    await screen.findByText("Notification preferences saved.");
    expect(screen.getByText("1/13")).toBeTruthy();
    expect(screen.queryByText("Discard")).toBeNull();
    expect(rpc).toHaveBeenCalledWith("set_cribwise_notification_preferences", expect.objectContaining({
        p_categories:["listing"],
    }));
});

it("opens My Home reminders and the cost checkbox without changing delivery or read state", async () => {
    const previous = location.href;
    try {
        history.replaceState(null, "", "#reminders");
        rpc.mockImplementation(async (name: string) => {
            if (name === "list_cribwise_monitor_alerts") return {data: [
                alerts[0], {...alerts[1], category:"financial", title:"Household expense due", deep_link:"/my-home"}
            ], error:null};
            return response(name);
        });
        render(<NotificationCentre />);
        const filter = await screen.findByLabelText("Filter by category") as HTMLSelectElement;
        await waitFor(() => expect(filter.value).toBe("financial"));
        expect(document.activeElement).toBe(filter);
        expect(screen.getByText("Household expense due")).toBeTruthy();
        expect(screen.queryByText("Rent changed")).toBeNull();
        history.replaceState(null, "", "#cost-changes");
        fireEvent(window, new HashChangeEvent("hashchange"));
        const checkbox = screen.getByRole("checkbox", {name:"Cost changes"}) as HTMLInputElement;
        expect(document.activeElement).toBe(checkbox);
        expect(checkbox.checked).toBe(false);
        expect(rpc).toHaveBeenCalledTimes(4);
    } finally {
        history.replaceState(null, "", previous);
    }
});

it("opens and focuses delivery preferences from professional settings without saving", async () => {
    window.history.replaceState(null,"","/notifications#delivery-settings");
    try {
        rpc.mockImplementation(async (name:string)=>response(name));
        render(<NotificationCentre />);
        const summary = await screen.findByText("Delivery and alert preferences");
        await waitFor(()=>expect(summary.closest("details")?.open).toBe(true));
        expect(document.activeElement).toBe(summary);
        expect(rpc.mock.calls.some(([name])=>name.includes("set_cribwise_notification"))).toBe(false);
    } finally {
        window.history.replaceState(null,"","/");
    }
});
