import Link from "next/link";

// Brand mark - always links to the site home (/). Used in the console brand cell,
// the mobile top bar, and the landing nav.
export function Brand({ size = "md", className = "" }) {
  return (
    <Link href="/" className={`brandmark ${className}`} aria-label="Parkalore - home"
      style={{ textDecoration: "none", color: "inherit", ...(size === "lg" ? { fontSize: "1.2rem" } : {}) }}>
      <span className="dotmark" />
      <span className="name">Park<span className="pk">alore</span></span>
    </Link>
  );
}
