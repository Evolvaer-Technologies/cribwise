"use client";

import { createContext, useContext } from "react";
import type { ContributorProfile } from "../profile/contributor-role";

export type Role = ContributorProfile["role"];
export const Experience = createContext<Role | "pending" | "unavailable">("renter");
export function useExperience() { return useContext(Experience); }
