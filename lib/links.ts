// The page uses this file too, so it imports nothing that runs processes.

/** A GitLab merge request link: [project path, iid]. */
export const MR_URL = /^https:\/\/gitlab\.com\/([\w.-]+(?:\/[\w.-]+)+)\/-\/merge_requests\/(\d+)\/?$/;

// merge request links always read PR#<number>, whatever label the session wrote
export const linkName = (l: { label?: string; url: string }) => {
  const m = l.url.match(MR_URL);
  return m ? `PR#${m[2]}` : l.label || "Open";
};
