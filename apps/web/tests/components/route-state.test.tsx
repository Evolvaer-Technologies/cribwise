// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PageError from "@/app/error";
import CompareLoading from "@/app/compare/loading";
import SavedLoading from "@/app/saved/loading";

afterEach(cleanup);

it("does not expose exception details or retry automatically", () => {
  const retry = vi.fn();
  const reset = vi.fn();
  const error = new Error("private detail");
  const view = render(<PageError error={error} retry={retry} reset={reset} />);
  expect(view.container.textContent).not.toContain(error.message);
  expect(retry).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name:"Try again" }));
  expect(retry).toHaveBeenCalledOnce();
  expect(reset).not.toHaveBeenCalled();
  view.rerender(<PageError error={error} reset={reset} />);
  fireEvent.click(screen.getByRole("button", { name:"Try again" }));
  expect(reset).toHaveBeenCalledOnce();
});

it("announces the pending view without displaying results", () => {
  const view = render(<CompareLoading />);
  expect(screen.getByRole("status").textContent).toBe("Loading comparison…");
  expect(screen.getByRole("status").querySelector("img")?.getAttribute("src")).toBe("/kribwise-logo.png");
  view.rerender(<SavedLoading />);
  expect(screen.getByRole("status").textContent).toBe("Loading saved items…");
  expect(screen.queryByRole("button")).toBeNull();
});
