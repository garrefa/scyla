import type { ComponentType } from "react";

/** A header menu button: its folder name (`2-unreleased`) and the component that folder's index.tsx exports by default. */
export type MenuItem = { id: string; Button: ComponentType };
