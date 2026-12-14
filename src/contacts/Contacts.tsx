import { money } from "../ledger/format";
import { useState, useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import ContactForm from "./ContactForm";
import { roleOf, type Contact } from "./model";
import "../ledger/ledger.css";
import "./contacts.css";

// Keep the register compact. Show business terms only when a row is expanded.
function ContactRow({
  contact: c,
  edit,
}: {
  contact: Contact;
  edit: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr>
        <td>
          <button
            className="name"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
          >
            {open ? "▾" : "▸"} {c.name}
          </button>
        </td>
        <td>{roleOf(c)}</td>
        <td>{c.phone || "—"}</td>
        <td>{c.email || "—"}</td>
        <td>
          <button onClick={edit} aria-label={"Edit " + c.name}>
            Edit
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5}>
            <dl>
              <div>
                <dt>Address</dt>
                <dd>{c.address || "—"}</dd>
              </div>
              <div>
                <dt>PAN/VAT</dt>
                <dd>{c.tax_number || "—"}</dd>
              </div>
              {c.customer && (
                <div>
                  <dt>Credit sales due</dt>
                  <dd>NPR {money(c.receivable)}</dd>
                  <dt>Credit limit</dt>
                  <dd>
                    {c.credit_limit ? "NPR " + c.credit_limit : "Not set"}
                  </dd>
                </div>
              )}
              {c.supplier && (
                <div>
                  <dt>Credit purchases due</dt>
                  <dd>NPR {money(c.payable)}</dd>
                  <dt>Payment terms</dt>
                  <dd>{c.terms || "Not set"}</dd>
                </div>
              )}
            </dl>
          </td>
        </tr>
      )}
    </>
  );
}

const groups = ["All", "Customers", "Suppliers"] as const;
export default function Contacts({ back }: { back: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>();
  const [group, setGroup] = useState<(typeof groups)[number]>("All");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Contact | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Reload saved records from SQLite, ignoring responses after navigation.
  useEffect(() => {
    let active = true;
    if (isTauri())
      invoke<Contact[]>("list_contacts")
        .then((rows) => {
          if (active) setContacts(rows);
        })
        .catch((reason) => {
          if (active) setError(String(reason));
        });
    return () => {
      active = false;
    };
  }, [revision]);
  function reload() {
    setError("");
    setContacts(undefined);
    setRevision((n) => n + 1);
  }
  function saved(name: string) {
    setEditing(null);
    setGroup("All");
    setQuery("");
    setMessage(name + " saved.");
    reload();
  }
  function edit(value: Contact | "new") {
    setMessage("");
    setEditing(value);
  }
  const term = query.toLowerCase().trim();
  const visible = contacts?.filter(
    (c) =>
      (group === "All" || (group === "Customers" ? c.customer : c.supplier)) &&
      [c.name, c.phone, c.email, c.address, c.tax_number].some((text) =>
        text.toLowerCase().includes(term),
      ),
  );
  return (
    <div className="content-page ledger contacts">
      <nav>
        <button disabled={busy} onClick={back}>
          ← Workspace
        </button>
      </nav>
      <header>
        <div>
          <h1>Contacts</h1>
          <span>Customers and suppliers</span>
        </div>
        {contacts && !editing && (
          <button className="primary" onClick={() => edit("new")}>
            ＋ Add contact
          </button>
        )}
      </header>
      {message && <p role="status">{message}</p>}
      {!isTauri() ? (
        <p>Open HISABIYA on your desktop to access your contacts.</p>
      ) : error ? (
        <p role="alert">
          {error} <button onClick={reload}>Retry</button>
        </p>
      ) : !contacts ? (
        <p>Loading contacts…</p>
      ) : editing ? (
        <ContactForm
          contact={editing === "new" ? null : editing}
          initial={group === "Suppliers" ? "Supplier" : "Customer"}
          busy={busy}
          setBusy={setBusy}
          cancel={() => setEditing(null)}
          saved={saved}
        />
      ) : (
        <>
          <div className="tools">
            <div className="groups" role="group" aria-label="Contact role">
              {groups.map((label) => (
                <button
                  key={label}
                  aria-pressed={group === label}
                  onClick={() => setGroup(label)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="Search contacts"
              placeholder="Search name, phone, email or PAN"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {visible?.length ? (
            <>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Role</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((c) => (
                      <ContactRow key={c.id} contact={c} edit={() => edit(c)} />
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                <small>
                  {visible.length} of {contacts.length} contacts · Select a name
                  to see details
                </small>
              </p>
            </>
          ) : (
            <div className="empty">
              {contacts.length
                ? "No contacts match these filters."
                : "Add your first customer or supplier. Choose both roles if you trade with them in both directions."}
            </div>
          )}
        </>
      )}
    </div>
  );
}
