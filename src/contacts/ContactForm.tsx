import { useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { roleOf, type Contact, type Role } from "./model";

type Props = {
  contact: Contact | null;
  initial: Role;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  cancel: () => void;
  saved: (name: string) => void;
};
export default function ContactForm({
  contact,
  initial,
  busy,
  setBusy,
  cancel,
  saved,
}: Props) {
  const [role, setRole] = useState<Role>(contact ? roleOf(contact) : initial);
  const [error, setError] = useState("");
  const customer = role !== "Supplier";
  const supplier = role !== "Customer";
  // A role change may clear previously saved settings. Explain it before saving.
  const clears =
    (!customer && contact?.credit_limit) || (!supplier && contact?.terms);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await invoke("save_contact", {
        contact: { ...values, id: contact?.id ?? null, customer, supplier },
      });
      saved(String(values.name).trim());
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-editor="" onSubmit={submit}>
      <h2 className="wide">{contact ? "Edit contact" : "New contact"}</h2>
      <label>
        Business or personal name
        <input
          name="name"
          required
          maxLength={120}
          autoFocus
          defaultValue={contact?.name}
        />
      </label>
      <label>
        Role
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option>Customer</option>
          <option>Supplier</option>
          <option value="Both">Customer and supplier</option>
        </select>
      </label>
      <label>
        Phone
        <input
          name="phone"
          type="tel"
          maxLength={40}
          defaultValue={contact?.phone}
        />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          maxLength={254}
          defaultValue={contact?.email}
        />
      </label>
      <label>
        Address
        <input name="address" maxLength={300} defaultValue={contact?.address} />
      </label>
      <label>
        PAN/VAT number
        <input
          name="tax_number"
          maxLength={32}
          defaultValue={contact?.tax_number}
        />
      </label>
      {/* Keep values while switching roles. Only applicable fields are saved. */}
      <label hidden={!customer}>
        Credit limit (NPR)
        <input
          name="credit_limit"
          inputMode="decimal"
          pattern={customer ? "[0-9]{1,12}([.][0-9]{1,2})?" : undefined}
          defaultValue={contact?.credit_limit}
          placeholder="No limit specified"
        />
      </label>
      <label hidden={!supplier}>
        Payment terms
        <input
          name="terms"
          maxLength={120}
          defaultValue={contact?.terms}
          placeholder="e.g. Due in 30 days"
        />
      </label>
      {clears && (
        <small className="wide">
          Saving this role will remove the{" "}
          {customer ? "supplier payment terms" : "customer credit limit"}.
        </small>
      )}
      {error && (
        <p role="alert" className="wide">
          {error}
        </p>
      )}
      <div className="buttons wide">
        <button type="button" disabled={busy} onClick={cancel}>
          Cancel
        </button>
        <button disabled={busy} className="primary">
          {busy ? "Saving…" : "Save contact"}
        </button>
      </div>
    </form>
  );
}
