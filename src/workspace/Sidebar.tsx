import { useState } from "react";
import "./sidebar.css";
export type Page =
  | "Home"
  | "Transactions"
  | "Payments"
  | "Sales"
  | "Purchases"
  | "Accounts"
  | "Inventory"
  | "Contacts"
  | "Balance Sheet"
  | "Income Statement"
  | "Reports"
  | "NFRS"
  | "Settings"
  | "About";

const paths = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  payments: "M3 6h18v12H3zM3 10h18M7 14h3",
  sales: "M3 4h3l3 12h10l2-8H7M11 20h.01M18 20h.01",
  purchases: "M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h6",
  settings: "M4 7h6m4 0h6M4 17h10m4 0h2M10 4v6h4V4zM14 14v6h4v-6z",
  transactions: "M4 5h16M4 10h16M4 15h10M4 20h7",
  accounts: "M4 5h16v14H4zM8 9h8M8 13h5",
  inventory: "m4 7 8-4 8 4-8 4-8-4Zm0 0v10l8 4 8-4V7M12 11v10",
  contacts: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  reports: "M5 19V9M12 19V5M19 19v-7",
  nfrs: "M6 3h9l3 3v15H6zM9 11h6M9 15h6M9 7h3",
  about: "M12 2L2 7l10 5 10-5L12 2zm0 22l-10-5 10-5 10 5L12 22z",
} as const;

export function NavigationIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      className="shortcut-icon-svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
    >
      <path d={paths[name]} />
    </svg>
  );
}

// Keep the same destination names as homepage search and the module routes.
const sections = [
  {
    title: "Accounting",
    links: [
      ["Accounts", "accounts"],
      ["Transactions", "transactions"],
      ["Payments", "payments"],
    ],
  },
  {
    title: "Business",
    links: [
      ["Sales", "sales"],
      ["Purchases", "purchases"],
      ["Inventory", "inventory"],
      ["Contacts", "contacts"],
    ],
  },
  {
    title: "Reporting",
    links: [
      ["Reports", "reports"],
      ["NFRS", "nfrs"],
    ],
  },
  {
    title: "About",
    links: [["About", "about"]],
  },
] as const;

export function Sidebar({
  page,
  navigate,
}: {
  page: Page;
  navigate: (page: Page) => void;
}) {
  // Start compact on the default 800px desktop window and allow manual expansion.
  const [compact, setCompact] = useState(() => window.innerWidth < 960);
  function link(target: Page, icon: keyof typeof paths) {
    const title = target;
    const active =
      page === target ||
      (target === "Reports" &&
        (page === "Balance Sheet" || page === "Income Statement"));
    return (
      <button
        key={target}
        aria-label={title}
        title={title}
        aria-current={active ? "page" : undefined}
        onClick={() => {
          if (window.innerWidth <= 600) setCompact(true);
          navigate(target);
        }}
      >
        <NavigationIcon name={icon} />
        <span>{title}</span>
      </button>
    );
  }
  return (
    <nav
      className={"workspace-sidebar" + (compact ? " compact" : "")}
      aria-label="Workspace navigation"
    >
      <div className="sidebar-brand">
        <strong>Hisabiya</strong>
        <button
          aria-expanded={!compact}
          title={compact ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => setCompact(!compact)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M9 4v16" />
          </svg>
        </button>
      </div>
      {link("Home", "home")}
      {sections.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2>{group.title}</h2>
          {group.links.map(([name, icon]) => link(name, icon))}
        </section>
      ))}
      <div className="sidebar-end">{link("Settings", "settings")}</div>
    </nav>
  );
}
