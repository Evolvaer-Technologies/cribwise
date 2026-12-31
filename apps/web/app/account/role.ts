"use client";

import { createContext, useContext } from "react";
import type { AccessFailure } from "./contributor-reader";
import type { ContributorProfile } from "../profile/contributor-role";

export type Role = ContributorProfile["role"];
export const Experience = createContext<Role | "pending" | AccessFailure>("renter");
export function useExperience() { return useContext(Experience); }

export const RefreshContributor = createContext<() => void>(() => {});
export function useRefreshContributor() { return useContext(RefreshContributor); }
