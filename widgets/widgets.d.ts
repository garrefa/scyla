// `@personal-widgets` is widgets/personal/index.tsx when it exists, else widgets/empty.ts (set in next.config.ts); both export this.
declare module "@personal-widgets" {
  export const widgets: import("./types").Widget[];
}
