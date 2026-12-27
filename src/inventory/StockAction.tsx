import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { localDate } from "../ledger/format";
type Option = [string, number, string];
export default function StockAction({
  product,
  base,
  saved,
}: {
  product: number;
  base: string;
  saved: (message: string) => void;
}) {
  const [kind, setKind] = useState("adjustment");
  const [options, setOptions] = useState<Option[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [request, setRequest] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let active = true;
    invoke<Option[]>("stock_options", { product })
      .then((rows) => {
        if (active) setOptions(rows);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [product]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      if (kind === "unit") {
        await invoke("add_product_unit", {
          product,
          name: data.get("name"),
          numerator: Number(data.get("ratio")),
          denominator: 1,
        });
        saved("Unit added.");
      } else {
        const id = await invoke<number>("post_stock_change", {
          change: {
            kind,
            request_id: request,
            date: data.get("date"),
            reason: data.get("reason"),
            document: Number(data.get("document")) || null,
            items: [
              {
                product,
                quantity: Number(data.get("qty")),
                unit: Number(data.get("unit")) || null,
                unit_cost: data.get("cost"),
              },
            ],
          },
        });
        saved("Posted journal #" + id);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <details>
      <summary>Adjust stock, record a return or add a unit</summary>
      <form
        className="settings-form"
        onSubmit={submit}
        onChange={() => setRequest(crypto.randomUUID())}
      >
        <fieldset disabled={pending}>
          <label>
            Action
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="adjustment">Stock adjustment</option>
              <option value="sales_return">Sales return</option>
              <option value="purchase_return">Purchase return</option>
              <option value="unit">Add unit</option>
            </select>
          </label>
          {kind === "unit" ? (
            <>
              <label>
                Unit name
                <input required name="name" maxLength={24} />
              </label>
              <label>
                {base} per new unit
                <input
                  required
                  type="number"
                  min="1"
                  max="999999999"
                  name="ratio"
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Date
                <input
                  required
                  type="date"
                  name="date"
                  defaultValue={localDate()}
                  max={localDate()}
                />
              </label>
              {kind !== "adjustment" && (
                <label>
                  Original document
                  <select key={kind} required name="document">
                    <option value="">Select document</option>
                    {options
                      .filter(([k]) => k === kind)
                      .map(([, id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label>
                Unit
                <select name="unit">
                  {options
                    .filter(([k]) => k === "unit")
                    .map(([, id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Quantity {kind === "adjustment" ? "(negative for loss)" : ""}
                <input
                  type="number"
                  name="qty"
                  required
                  min={kind === "adjustment" ? -999999999 : 1}
                  max="999999999"
                />
              </label>
              {kind === "adjustment" && (
                <label>
                  Gain cost per {base} in NPR
                  <input name="cost" inputMode="decimal" />
                </label>
              )}
              <label>
                Reason
                <input required maxLength={150} name="reason" />
              </label>
            </>
          )}
          <button>{kind === "unit" ? "Save unit" : "Post change"}</button>
        </fieldset>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}
