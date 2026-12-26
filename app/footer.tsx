const REPO = "https://github.com/garrefa/scylla";

/** Site footer on every page that uses the shared app chrome. */
export function Footer() {
  return (
    <footer className="site-foot">
      <a href={REPO} target="_blank" rel="noopener noreferrer">
        GitHub
      </a>
    </footer>
  );
}
